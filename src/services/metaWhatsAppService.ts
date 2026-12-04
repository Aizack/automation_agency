import { pool } from '../database/postgres';
import { routeIncomingMessage } from '../core/router';
import { getClientById, updateClient } from '../database/clientsCrud';

export class MetaWhatsAppService {

  /**
   * Envía un mensaje de texto plano a través de la API oficial de Meta Graph API.
   */
  static async sendMetaTextMessage(
    phoneNumberId: string, 
    toPhone: string, 
    text: string, 
    accessToken: string,
    replyToMessageId?: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      if (!toPhone) {
        console.error('[Meta API Sender] ❌ Error: toPhone es undefined o está vacío.');
        return { success: false, error: 'toPhone es invalido' };
      }
      const isBsuid = typeof toPhone === 'string' && /^[A-Za-z]{2}\.[A-Za-z0-9_-]+$/.test(toPhone.trim());
      const destination = isBsuid ? toPhone.trim() : String(toPhone).replace(/[^0-9]/g, '');
      const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;

      const requestBody: any = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: destination,
        type: 'text',
        text: { preview_url: false, body: text }
      };

      // Si el mensaje es una respuesta (crucial para usuarios BSUID/Privacidad de Meta), adjuntar context.message_id
      if (replyToMessageId) {
        requestBody.context = {
          message_id: replyToMessageId
        };
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      });

      const resData: any = await response.json();

      if (!response.ok) {
        console.error(`[Meta API Sender] Error enviando mensaje a ${destination}:`, resData);
        return { success: false, error: resData.error?.message || 'Error en Graph API de Meta' };
      }

      console.log(`[Meta API Sender] ✅ Mensaje enviado exitosamente a ${destination} (ID: ${resData.messages?.[0]?.id})`);
      return { success: true, data: resData };
    } catch (error: any) {
      console.error('[Meta API Sender] Excepción de red:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Envía un código OTP usando la plantilla oficial de autenticación de Meta (frant_auth_otp).
   * Al ser de categoría AUTHENTICATION aprobada por Meta, se entrega SIEMPRE incluso fuera de la ventana de 24h.
   */
  static async sendMetaAuthOtpTemplate(
    phoneNumberId: string, 
    toPhone: string, 
    code: string, 
    accessToken: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      if (!toPhone) {
        return { success: false, error: 'toPhone es invalido' };
      }
      const isBsuid = typeof toPhone === 'string' && /^[A-Za-z]{2}\.[A-Za-z0-9_-]+$/.test(toPhone.trim());
      const destination = isBsuid ? toPhone.trim() : String(toPhone).replace(/[^0-9]/g, '');
      const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: destination,
          type: 'template',
          template: {
            name: 'frant_auth_otp',
            language: { code: 'es' },
            components: [
              {
                type: 'body',
                parameters: [
                  {
                    type: 'text',
                    text: String(code)
                  }
                ]
              },
              {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [
                  {
                    type: 'text',
                    text: String(code)
                  }
                ]
              }
            ]
          }
        })
      });

      const resData: any = await response.json();

      if (!response.ok) {
        console.warn(`[Meta Auth Template Sender] ⚠️ Error enviando plantilla a ${destination}:`, resData);
        return { success: false, error: resData.error?.message || 'Error enviando plantilla en Meta' };
      }

      console.log(`[Meta Auth Template Sender] ✅ Plantilla OTP enviada exitosamente a ${destination} (ID: ${resData.messages?.[0]?.id})`);
      return { success: true, data: resData };
    } catch (error: any) {
      console.error('[Meta Auth Template Sender] Excepción de red:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Procesa la carga útil (Payload) de mensajes entrantes enviados por el Webhook de Meta.
   */
  static async processIncomingMetaWebhook(payload: any): Promise<void> {
    try {
      if (payload.object !== 'whatsapp_business_account') return;

      const entries = payload.entry || [];
      for (const entry of entries) {
        const changes = entry.changes || [];
        for (const change of changes) {
          if (change.field !== 'messages') continue;

          const value = change.value || {};
          const metadata = value.metadata || {};
          const phoneNumberId = metadata.phone_number_id;
          const displayPhoneNumber = metadata.display_phone_number?.replace(/\D/g, '');

          // Registrar estados de entrega de Meta (sent, delivered, read, failed)
          if (value.statuses && Array.isArray(value.statuses)) {
            for (const st of value.statuses) {
              const errInfo = st.errors ? JSON.stringify(st.errors) : '';
              console.log(`[Meta Webhook Status] 📬 Estado: ${st.status} | MsgID: ${st.id} | Destinatario: ${st.recipient_id || st.recipient_user_id} ${errInfo}`);
            }
          }

          const messages = value.messages || [];
          for (const msg of messages) {
            // Ignorar eventos sin contenido conversacional (reacciones, avisos del sistema, mensajes eliminados)
            if (!msg.type || ['reaction', 'system', 'ephemeral', 'revoked'].includes(msg.type)) continue;
            if (msg.type === 'text' && !msg.text?.body) continue;

            // Extraer el remitente real (número telefónico o BSUID de privacidad de Meta como CO.2171768810392841)
            const contact = value.contacts && value.contacts[0] ? value.contacts[0] : null;
            const rawSender = 
              msg.from || 
              msg.from_user_id || 
              msg.author || 
              (contact ? (contact.wa_id || contact.user_id || contact.phone) : null);

            if (!rawSender) {
              console.error(`[Meta Webhook] ❌ Error: No se pudo determinar el remitente del mensaje. Payload:`, JSON.stringify(msg));
              continue;
            }

            const isBsuid = typeof rawSender === 'string' && /^[A-Za-z]{2}\.[A-Za-z0-9_-]+$/.test(rawSender.trim());
            const senderPhone = isBsuid ? rawSender.trim() : String(rawSender).replace(/\D/g, '');

            if (!senderPhone) {
              console.error(`[Meta Webhook] ❌ Error: No se pudo formatear el remitente del mensaje. Raw:`, rawSender);
              continue;
            }

            // Evitar que el bot procese sus propios mensajes salientes o ecos de sincronización móvil
            if (displayPhoneNumber && (senderPhone === displayPhoneNumber || senderPhone.replace(/\D/g, '') === displayPhoneNumber)) {
              console.log(`[Meta Webhook] ℹ️ Ignorando mensaje propio / eco de sincronización móvil (${senderPhone})`);
              continue;
            }

            console.log(`[Meta Webhook] 📩 Mensaje (${msg.type}) recibido de ${senderPhone} para PhoneID: ${phoneNumberId} (Tel: ${displayPhoneNumber})${msg.type === 'text' ? `: "${msg.text.body}"` : ''}`);

            // 1. Buscar qué tenant / cliente posee este phoneNumberId o displayPhoneNumber
            let tenantId = 'admin';
            let metaToken = process.env.META_WA_TOKEN || 'EAAVzPHiUbzkBSo16d1EoBBta7HHnw8gO5ZAlv25tzhZAhdf7gydQM5EUHruHotZCZB9D8ae8V7Le2RE9ZCSmZCDYlKrpl2F7R79ZCSoZCn0SKqBOWo0mKgUZAYR4lA9XHwgGy3s2J1QGGpUZCtDTs59lBghYqbmlYpAFZBEHZBl4bWZC3NAMGS61PoSIR2Q9h1jj8rscYa7XryvKVPrOaRoPcxnqQJZBZCO71AXYHm4RxPsXgYeCS2LmrPwQm3hLZCINsAzLWkHnnjiLCQIGFdkemoWwZAoZBdXEonPUutGFBXusEZD';

            try {
              const tenantRes = await pool.query(
                `SELECT id, meta_wa_token 
                 FROM clients 
                 WHERE meta_phone_number_id = $1 
                    OR ( $2 != '' AND RIGHT(REGEXP_REPLACE(COALESCE(phone_number, ''), '\\D', 'g'), 10) = RIGHT(REGEXP_REPLACE($2, '\\D', 'g'), 10) )
                    OR ( $2 != '' AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', 'g'), 10) = RIGHT(REGEXP_REPLACE($2, '\\D', 'g'), 10) )
                 LIMIT 1`,
                [phoneNumberId, displayPhoneNumber || '']
              );

              if (tenantRes.rows.length > 0) {
                tenantId = tenantRes.rows[0].id;
                metaToken = tenantRes.rows[0].meta_wa_token || metaToken;
              }
            } catch (dbErr: any) {
              console.warn('[Meta Webhook] Error buscando tenant por ID:', dbErr.message);
            }

            if (!metaToken) {
              console.warn(`[Meta Webhook] ⚠️ Token de Meta no configurado para el tenant ${tenantId}. Saltando respuesta.`);
              continue;
            }

            // 1.b Resolver el texto a procesar según el tipo de mensaje (texto, nota de voz, imagen, botones, otros)
            const resolved = await this.resolveIncomingContent(msg, tenantId, senderPhone, metaToken);
            if (resolved.directReply) {
              await this.sendMetaTextMessage(phoneNumberId, senderPhone, resolved.directReply, metaToken, msg.id);
            }
            if (!resolved.text) continue;
            const messageBody = resolved.text;

            // 2. Procesar el mensaje a través del motor de Agentes IA (Gemini 3.8 Flash)
            const botPhone = displayPhoneNumber || phoneNumberId;
            const incomingMessageId = msg.id;

            const responseText = await routeIncomingMessage(
              botPhone,
              senderPhone,
              messageBody,
              async (to, text) => {
                await this.sendMetaTextMessage(phoneNumberId, to || senderPhone, text, metaToken, incomingMessageId);
              },
              async (to, filePath) => {
                await this.sendMetaTextMessage(phoneNumberId, to || senderPhone, `[Nota de voz adjunta]`, metaToken, incomingMessageId);
              },
              tenantId
            );

            // 3. Responder al usuario en WhatsApp vía Meta Graph API
            if (responseText && senderPhone) {
              await this.sendMetaTextMessage(phoneNumberId, senderPhone, responseText, metaToken, incomingMessageId);
            }
          }
        }
      }
    } catch (err: any) {
      console.error('[Meta Webhook Processor] Error procesando webhook:', err);
    }
  }

  /**
   * Determina qué texto debe procesar el agente según el tipo de mensaje entrante.
   * - text: se procesa tal cual.
   * - audio (nota de voz): se transcribe con Gemini (con límites de costo) y se procesa como texto.
   * - interactive / button: se usa el título del botón o lista seleccionada.
   * - image: respuesta fija ($0) + aviso al dueño para revisión humana (posible comprobante).
   * - sticker: se ignora en silencio.
   * - otros (video, documento, ubicación, etc.): respuesta fija ($0).
   */
  static async resolveIncomingContent(
    msg: any,
    tenantId: string,
    senderPhone: string,
    accessToken: string
  ): Promise<{ text?: string; directReply?: string }> {
    const {
      MEDIA_REPLIES,
      transcribeVoiceNote,
      replyForTranscriptionFailure,
      notifyOwnerAboutImage,
      getAudioMaxBytes
    } = await import('./mediaTranscriptionService');

    switch (msg.type) {
      case 'text':
        return { text: msg.text.body };

      case 'interactive': {
        const title =
          msg.interactive?.button_reply?.title ||
          msg.interactive?.list_reply?.title ||
          msg.interactive?.nfm_reply?.body;
        return title ? { text: String(title) } : { directReply: MEDIA_REPLIES.other };
      }

      case 'button':
        return msg.button?.text ? { text: String(msg.button.text) } : { directReply: MEDIA_REPLIES.other };

      case 'audio': {
        const mediaId = msg.audio?.id;
        if (!mediaId) return { directReply: MEDIA_REPLIES.audioDisabled };

        const media = await this.downloadMetaMedia(mediaId, accessToken, getAudioMaxBytes());
        if (!media.ok) {
          return { directReply: replyForTranscriptionFailure(media.reason === 'too_long' ? 'too_long' : 'error') };
        }

        const result = await transcribeVoiceNote(tenantId, media.buffer, media.mimeType || msg.audio?.mime_type);
        if (!result.ok) return { directReply: replyForTranscriptionFailure(result.reason) };
        return { text: result.text };
      }

      case 'image':
        // Aviso al dueño en segundo plano; nunca se confirma un pago automáticamente
        notifyOwnerAboutImage(tenantId, senderPhone, msg.image?.caption).catch(() => {});
        return { directReply: MEDIA_REPLIES.image };

      case 'sticker':
        return {};

      default:
        return { directReply: MEDIA_REPLIES.other };
    }
  }

  /**
   * Descarga un archivo multimedia de Meta Cloud API en memoria (sin guardarlo en disco).
   * Paso 1: GET /{media-id} -> URL temporal + tamaño. Paso 2: GET URL con el token.
   */
  static async downloadMetaMedia(
    mediaId: string,
    accessToken: string,
    maxBytes: number
  ): Promise<{ ok: true; buffer: Buffer; mimeType: string } | { ok: false; reason: 'too_long' | 'error' }> {
    try {
      const metaRes = await fetch(`https://graph.facebook.com/v20.0/${mediaId}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const metaData: any = await metaRes.json();
      if (!metaRes.ok || !metaData?.url) {
        console.warn('[Meta Media] No se pudo obtener la URL del archivo:', metaData?.error?.message || metaData);
        return { ok: false, reason: 'error' };
      }

      if (metaData.file_size && Number(metaData.file_size) > maxBytes) {
        console.log(`[Meta Media] Archivo ${mediaId} excede el límite (${metaData.file_size} > ${maxBytes} bytes).`);
        return { ok: false, reason: 'too_long' };
      }

      const fileRes = await fetch(metaData.url, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      if (!fileRes.ok) {
        console.warn(`[Meta Media] Error descargando archivo ${mediaId}: HTTP ${fileRes.status}`);
        return { ok: false, reason: 'error' };
      }

      const buffer = Buffer.from(await fileRes.arrayBuffer());
      if (buffer.length > maxBytes) return { ok: false, reason: 'too_long' };

      return { ok: true, buffer, mimeType: metaData.mime_type || 'audio/ogg' };
    } catch (err: any) {
      console.error('[Meta Media] Excepción descargando archivo:', err?.message || err);
      return { ok: false, reason: 'error' };
    }
  }

  /**
   * Intercambia el código de autorización de Embedded Signup por un token de acceso permanente de Meta.
   */
  static async exchangeEmbeddedSignupCode(
    clientId: string, 
    code: string,
    phoneNumberId?: string,
    wabaId?: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const appId = process.env.META_APP_ID || '';
      const appSecret = process.env.META_APP_SECRET || '';

      if (!appId || !appSecret) {
        return { success: false, error: 'META_APP_ID o META_APP_SECRET no configurados en el servidor.' };
      }

      const url = `https://graph.facebook.com/v20.0/oauth/access_token?client_id=${appId}&client_secret=${appSecret}&code=${code}`;
      const response = await fetch(url);
      const resData: any = await response.json();

      if (!response.ok || !resData.access_token) {
        return { success: false, error: resData.error?.message || 'Error al intercambiar token OAuth' };
      }

      const accessToken = resData.access_token;

      // Guardar token y credenciales en base de datos para este cliente
      await pool.query(
        `UPDATE clients 
         SET meta_wa_token = $1, 
             meta_phone_number_id = COALESCE($3, meta_phone_number_id),
             meta_waba_id = COALESCE($4, meta_waba_id),
             updated_at = NOW() 
         WHERE id = $2`,
        [accessToken, clientId, phoneNumberId || null, wabaId || null]
      );

      // Auto-registrar número en Meta Cloud API si fue provisto
      if (phoneNumberId) {
        try {
          await this.registerPhoneNumber(phoneNumberId, accessToken);
          console.log(`[Meta Embedded Signup] Número ${phoneNumberId} autoregistrado con éxito.`);
        } catch (regErr) {
          console.warn('[Meta Embedded Signup] Advertencia al autoregistrar número:', regErr);
        }
      }

      // Auto-suscribir app a webhooks de WABA si fue provisto
      if (wabaId) {
        try {
          await fetch(`https://graph.facebook.com/v20.0/${wabaId}/subscribed_apps`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            }
          });
          console.log(`[Meta Embedded Signup] Webhook suscrito a WABA ${wabaId}.`);
        } catch (subErr) {
          console.warn('[Meta Embedded Signup] Advertencia suscribiendo WABA a webhooks:', subErr);
        }
      }

      return { success: true, data: { accessToken, phoneNumberId, wabaId } };
    } catch (err: any) {
      console.error('[Meta Embedded Signup] Error en intercambio de token:', err);
      return { success: false, error: err.message };
    }
  }

  /**
   * Registra oficialmente un número de teléfono en Meta Cloud API (Paso final para pasar de Pendiente a Conectado).
   * Referencia oficial Meta: POST /{PHONE_NUMBER_ID}/register
   */
  static async registerPhoneNumber(
    phoneNumberId: string,
    accessToken: string,
    pin: string = '123456'
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/register`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          pin: pin
        })
      });

      const resData: any = await response.json();
      if (!response.ok) {
        return { success: false, error: resData.error?.message || 'Error registrando número en Meta Graph API' };
      }

      console.log(`[Meta API Register] ✅ Número ${phoneNumberId} registrado exitosamente en Meta Cloud API!`);
      return { success: true, data: resData };
    } catch (error: any) {
      console.error('[Meta API Register] Excepción:', error);
      return { success: false, error: error.message };
    }
  }
}
