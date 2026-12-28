import { pool } from '../database/postgres';
import { routeIncomingMessage } from '../core/router';
import { consumeWaCustomerImages } from './tenantPaymentMethodsService';
import { handleOwnerLoginFlowSubmission } from './whatsappOwnerFlowService';
import { handleCustomWhatsappFlowReply } from './whatsappFormsService';
import { isBlockedSender } from './whatsappDenylistService';
import { getClientById, updateClient } from '../database/clientsCrud';
import { fetchWithTimeout, withTimeout } from '../utils/withTimeout';

const META_API_TIMEOUT_MS = Number(process.env.META_API_TIMEOUT_MS || 12000);
const WEBHOOK_PIPELINE_TIMEOUT_MS = Number(process.env.WA_PIPELINE_TIMEOUT_MS || 40000);

// Deduplicación de reintentos del webhook de Meta (TTL 10 min)
const processedWebhookMsgIds = new Map<string, number>();
// Cola serializada por remitente (mismo usuario ordenado; distintos usuarios en paralelo sin bloquearse)
const senderProcessingQueues = new Map<string, Promise<void>>();

function isDuplicateWebhookMessage(msgId?: string): boolean {
  if (!msgId) return false;
  const now = Date.now();
  if (processedWebhookMsgIds.size > 2000) {
    for (const [id, exp] of processedWebhookMsgIds.entries()) {
      if (exp <= now) processedWebhookMsgIds.delete(id);
    }
  }
  const existing = processedWebhookMsgIds.get(msgId);
  if (existing && existing > now) return true;
  processedWebhookMsgIds.set(msgId, now + 10 * 60 * 1000);
  return false;
}

function enqueueSenderWebhookTask(queueKey: string, task: () => Promise<void>): Promise<void> {
  const prev = senderProcessingQueues.get(queueKey) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(task)
    .finally(() => {
      if (senderProcessingQueues.get(queueKey) === next) {
        senderProcessingQueues.delete(queueKey);
      }
    });
  senderProcessingQueues.set(queueKey, next);
  return next;
}

function resolveMetaDestination(toPhone: string): string {
  const raw = String(toPhone || '').trim();
  if (!raw) return '';
  const isBsuid = /^[A-Za-z]{2}\.[A-Za-z0-9_-]+$/.test(raw);
  return isBsuid ? raw : raw.replace(/[^0-9]/g, '');
}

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
      const destination = resolveMetaDestination(toPhone);
      if (!destination) {
        console.error('[Meta API Sender] ❌ Error: toPhone es undefined o está vacío.');
        return { success: false, error: 'toPhone es invalido' };
      }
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

      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      }, META_API_TIMEOUT_MS);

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
   * Envía una imagen por Meta Graph API usando un mediaId existente de Meta o una URL pública.
   */
  static async sendMetaImageMessage(
    phoneNumberId: string,
    toPhone: string,
    mediaIdOrUrl: string,
    caption: string,
    accessToken: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const destination = resolveMetaDestination(toPhone);
      if (!destination || !mediaIdOrUrl) {
        return { success: false, error: 'toPhone o mediaIdOrUrl inválido' };
      }
      const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;

      const isUrl = /^https?:\/\//i.test(mediaIdOrUrl);
      const imagePayload: any = isUrl ? { link: mediaIdOrUrl } : { id: mediaIdOrUrl };
      if (caption) imagePayload.caption = caption.slice(0, 1024);

      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: destination,
          type: 'image',
          image: imagePayload
        })
      }, META_API_TIMEOUT_MS);

      const resData: any = await response.json();
      if (!response.ok) {
        console.error(`[Meta API Image Sender] Error enviando imagen a ${destination}:`, resData);
        return { success: false, error: resData.error?.message || 'Error enviando imagen en Meta' };
      }

      console.log(`[Meta API Image Sender] ✅ Imagen enviada exitosamente a ${destination} (ID: ${resData.messages?.[0]?.id})`);
      return { success: true, data: resData };
    } catch (error: any) {
      console.error('[Meta API Image Sender] Excepción de red:', error);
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
      const destination = resolveMetaDestination(toPhone);
      if (!destination) {
        return { success: false, error: 'toPhone es invalido' };
      }
      const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;

      const response = await fetchWithTimeout(url, {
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
   * Envía cualquier plantilla aprobada de Meta WhatsApp Cloud API (MARKETING, UTILITY, Carruseles o Flows).
   */
  static async sendMetaTemplateMessage(
    phoneNumberId: string,
    toPhone: string,
    templateName: string,
    languageCode: string = 'es',
    components: any[] = [],
    accessToken: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      if (!toPhone || !templateName) {
        return { success: false, error: 'toPhone o templateName inválido' };
      }
      const isBsuid = typeof toPhone === 'string' && /^[A-Za-z]{2}\.[A-Za-z0-9_-]+$/.test(toPhone.trim());
      const destination = isBsuid ? toPhone.trim() : String(toPhone).replace(/[^0-9]/g, '');
      const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;

      const templateObj: any = {
        name: templateName,
        language: { code: languageCode || 'es' },
      };
      if (Array.isArray(components) && components.length > 0) {
        templateObj.components = components;
      }

      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: destination,
          type: 'template',
          template: templateObj,
        }),
      }, META_API_TIMEOUT_MS);

      const resData: any = await response.json();
      if (!response.ok) {
        console.warn(`[Meta Template Sender] ⚠️ Error enviando ${templateName} a ${destination}:`, resData);
        return { success: false, error: resData.error?.message || 'Error enviando plantilla en Meta' };
      }
      return { success: true, data: resData };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Envía mensaje interactivo con hasta 3 botones de respuesta ($0 tokens IA).
   */
  static async sendMetaInteractiveButtons(
    phoneNumberId: string,
    toPhone: string,
    bodyText: string,
    buttons: Array<{ id: string; title: string }>,
    accessToken: string,
    headerText?: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      if (!toPhone || !buttons || buttons.length === 0) {
        return { success: false, error: 'Destinatario o botones requeridos' };
      }
      const isBsuid = typeof toPhone === 'string' && /^[A-Za-z]{2}\.[A-Za-z0-9_-]+$/.test(toPhone.trim());
      const destination = isBsuid ? toPhone.trim() : String(toPhone).replace(/[^0-9]/g, '');
      const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;

      const interactive: any = {
        type: 'button',
        body: { text: String(bodyText).slice(0, 1024) },
        action: {
          buttons: buttons.slice(0, 3).map((b) => ({
            type: 'reply',
            reply: { id: String(b.id).slice(0, 256), title: String(b.title).slice(0, 20) },
          })),
        },
      };
      if (headerText) interactive.header = { type: 'text', text: String(headerText).slice(0, 60) };

      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: destination,
          type: 'interactive',
          interactive,
        }),
      }, META_API_TIMEOUT_MS);
      const resData: any = await response.json();
      if (!response.ok) {
        return { success: false, error: resData.error?.message || 'Error enviando botones Meta' };
      }
      return { success: true, data: resData };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Envía mensaje interactivo tipo lista desplegable (ej. menú o sedes, $0 tokens IA).
   */
  static async sendMetaInteractiveList(
    phoneNumberId: string,
    toPhone: string,
    bodyText: string,
    buttonLabel: string,
    sections: Array<{ title: string; rows: Array<{ id: string; title: string; description?: string }> }>,
    accessToken: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      if (!toPhone || !sections?.length) return { success: false, error: 'Destinatario o secciones requeridas' };
      const isBsuid = typeof toPhone === 'string' && /^[A-Za-z]{2}\.[A-Za-z0-9_-]+$/.test(toPhone.trim());
      const destination = isBsuid ? toPhone.trim() : String(toPhone).replace(/[^0-9]/g, '');
      const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;

      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: destination,
          type: 'interactive',
          interactive: {
            type: 'list',
            body: { text: String(bodyText).slice(0, 1024) },
            action: {
              button: String(buttonLabel || 'Opciones').slice(0, 20),
              sections: sections.slice(0, 10).map((sec) => ({
                title: String(sec.title).slice(0, 24),
                rows: sec.rows.slice(0, 10).map((r) => ({
                  id: String(r.id).slice(0, 200),
                  title: String(r.title).slice(0, 24),
                  description: r.description ? String(r.description).slice(0, 72) : undefined,
                })),
              })),
            },
          },
        }),
      }, META_API_TIMEOUT_MS);
      const resData: any = await response.json();
      if (!response.ok) {
        return { success: false, error: resData.error?.message || 'Error enviando lista Meta' };
      }
      return { success: true, data: resData };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Envía un documento PDF/XML por URL pública vía Meta Cloud API ($0 IA).
   */
  static async sendMetaDocumentMessage(
    phoneNumberId: string,
    toPhone: string,
    documentUrl: string,
    filename: string,
    caption: string,
    accessToken: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      if (!toPhone || !documentUrl) return { success: false, error: 'Destinatario o URL inválidos' };
      const isBsuid = typeof toPhone === 'string' && /^[A-Za-z]{2}\.[A-Za-z0-9_-]+$/.test(toPhone.trim());
      const destination = isBsuid ? toPhone.trim() : String(toPhone).replace(/[^0-9]/g, '');
      const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;

      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: destination,
          type: 'document',
          document: {
            link: documentUrl,
            filename: String(filename || 'documento.pdf').slice(0, 120),
            caption: caption ? String(caption).slice(0, 1024) : undefined,
          },
        }),
      }, META_API_TIMEOUT_MS);
      const resData: any = await response.json();
      if (!response.ok) {
        return { success: false, error: resData.error?.message || 'Error enviando documento Meta' };
      }
      return { success: true, data: resData };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Despachador proactivo unificado Multi-Tenant sobre Meta Cloud API:
   * Resuelve credenciales del tenant (o matriz) y envía texto/botones/plantilla UTILITY.
   */
  static async dispatchTenantMessage(
    clientId: string,
    toPhone: string,
    payload: {
      text: string;
      buttons?: Array<{ id: string; title: string }>;
      templateName?: string;
      templateParams?: string[];
      documentUrl?: string;
      filename?: string;
    }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const credRes = await pool.query(
        `SELECT c.meta_phone_number_id, c.meta_wa_token,
                p.meta_phone_number_id AS parent_phone_id, p.meta_wa_token AS parent_wa_token
         FROM clients c
         LEFT JOIN clients p ON c.parent_client_id = p.id
         WHERE c.id = $1 LIMIT 1`,
        [clientId]
      );
      const row = credRes.rows[0] || {};
      const phoneId = row.meta_phone_number_id || row.parent_phone_id || process.env.META_PHONE_NUMBER_ID || '';
      const token = row.meta_wa_token || row.parent_wa_token || process.env.META_WA_TOKEN || '';

      if (!phoneId || !token) {
        return { success: false, error: 'Credenciales Meta Cloud API no configuradas para este tenant.' };
      }

      if (payload.documentUrl) {
        const docRes = await this.sendMetaDocumentMessage(
          phoneId,
          toPhone,
          payload.documentUrl,
          payload.filename || 'comprobante.pdf',
          payload.text,
          token
        );
        if (docRes.success) return { success: true };
      }

      if (payload.buttons && payload.buttons.length > 0) {
        const btnRes = await this.sendMetaInteractiveButtons(phoneId, toPhone, payload.text, payload.buttons, token);
        if (btnRes.success) return { success: true };
      }

      const txtRes = await this.sendMetaTextMessage(phoneId, toPhone, payload.text, token);
      if (txtRes.success) return { success: true };

      // Fallback automático a plantilla UTILITY aprobada si estamos fuera de la ventana de 24h
      if (payload.templateName) {
        const components =
          payload.templateParams && payload.templateParams.length > 0
            ? [{ type: 'body', parameters: payload.templateParams.map((p) => ({ type: 'text', text: String(p) })) }]
            : [];
        const tplRes = await this.sendMetaTemplateMessage(phoneId, toPhone, payload.templateName, 'es', components, token);
        if (tplRes.success) return { success: true };
        return { success: false, error: tplRes.error || txtRes.error };
      }

      return { success: false, error: txtRes.error };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error enviando notificación Meta' };
    }
  }

  /**
   * Despacha mensajes SaaS/legales (Preaviso Día 12 Ley 1480 y ciclo de mora) SIEMPRE desde el
   * WABA oficial maestro de Frant ERP / Diaz Lab, nunca dependiendo de la WABA del tenant.
   */
  static async dispatchPlatformMasterMessage(
    toPhone: string,
    payload: {
      text: string;
      templateName?: string;
      templateParams?: string[];
    }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      let phoneId = String(process.env.PLATFORM_WABA_PHONE_NUMBER_ID || process.env.META_PHONE_NUMBER_ID || '').trim();
      let token = String(process.env.PLATFORM_WABA_ACCESS_TOKEN || process.env.META_WA_TOKEN || '').trim();

      if (!phoneId || !token) {
        const masterRes = await pool.query(
          `SELECT meta_phone_number_id, meta_wa_token
           FROM clients
           WHERE id IN ('admin', 'client_admin')
             AND meta_phone_number_id IS NOT NULL
             AND meta_wa_token IS NOT NULL
           ORDER BY (id = 'admin') DESC
           LIMIT 1`
        );
        const master = masterRes.rows[0];
        if (master) {
          phoneId = String(master.meta_phone_number_id || '').trim();
          token = String(master.meta_wa_token || '').trim();
        }
      }

      if (!phoneId || !token) {
        return { success: false, error: 'WABA maestro de plataforma Frant ERP / Diaz Lab no configurado.' };
      }

      const cleanPhone = String(toPhone || '').replace(/\D/g, '');
      if (!cleanPhone) {
        return { success: false, error: 'Teléfono destino inválido.' };
      }

      const txtRes = await this.sendMetaTextMessage(phoneId, cleanPhone, payload.text, token);
      if (txtRes.success) return { success: true };

      if (payload.templateName) {
        const components =
          payload.templateParams && payload.templateParams.length > 0
            ? [{ type: 'body', parameters: payload.templateParams.map((p) => ({ type: 'text', text: String(p) })) }]
            : [];
        const tplRes = await this.sendMetaTemplateMessage(phoneId, cleanPhone, payload.templateName, 'es', components, token);
        if (tplRes.success) return { success: true };
        return { success: false, error: tplRes.error || txtRes.error };
      }

      return { success: false, error: txtRes.error };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error despachando desde WABA maestro.' };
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
          const messageTasks: Promise<void>[] = [];

          for (const msg of messages) {
            // Ignorar eventos sin contenido conversacional (reacciones, avisos del sistema, mensajes eliminados)
            if (!msg.type || ['reaction', 'system', 'ephemeral', 'revoked'].includes(msg.type)) continue;
            if (msg.type === 'text' && !msg.text?.body) continue;
            if (isDuplicateWebhookMessage(msg.id)) {
              console.log(`[Meta Webhook] ℹ️ Mensaje duplicado ignorado (${msg.id}).`);
              continue;
            }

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

            if (await isBlockedSender(senderPhone)) {
              console.warn(`[Meta Webhook] 🚫 Remitente en lista negra ignorado de raíz: ${senderPhone} (PhoneID: ${phoneNumberId})`);
              continue;
            }

            console.log(`[Meta Webhook] 📩 Mensaje (${msg.type}) recibido de ${senderPhone} para PhoneID: ${phoneNumberId} (Tel: ${displayPhoneNumber})${msg.type === 'text' ? `: "${msg.text.body}"` : ''}`);

            const queueKey = `${phoneNumberId || displayPhoneNumber || 'default'}:${senderPhone}`;
            messageTasks.push(
              enqueueSenderWebhookTask(queueKey, () =>
                this.handleIncomingSingleMetaMessage({
                  msg,
                  contact,
                  phoneNumberId,
                  displayPhoneNumber,
                  senderPhone,
                })
              )
            );
          }

          if (messageTasks.length > 0) {
            await Promise.allSettled(messageTasks);
          }
        }
      }
    } catch (err: any) {
      console.error('[Meta Webhook Processor] Error procesando webhook:', err);
    }
  }

  /**
   * Procesa un único mensaje entrante con timeout estricto y respaldo garantizado para que la IA nunca se cuelgue.
   */
  private static async handleIncomingSingleMetaMessage(params: {
    msg: any;
    contact: any;
    phoneNumberId: string;
    displayPhoneNumber?: string;
    senderPhone: string;
  }): Promise<void> {
    const { msg, contact, phoneNumberId, displayPhoneNumber, senderPhone } = params;
    let tenantId = 'admin';
    let metaToken = process.env.META_WA_TOKEN || '';

    try {
      // Interceptar respuestas de WhatsApp Flows (Login Modo Dueño) antes de cualquier registro de chat o Gemini
      if (msg.type === 'interactive' && msg.interactive?.nfm_reply?.response_json) {
        let flowTenantId = 'admin';
        let flowMetaToken = process.env.META_WA_TOKEN || '';
        try {
          const flowTenantRes = await pool.query(
            `SELECT id, meta_wa_token FROM clients
             WHERE meta_phone_number_id = $1
                OR ( $2 != '' AND RIGHT(REGEXP_REPLACE(COALESCE(phone_number, ''), '\\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE($2, '\\D', '', 'g'), 10) )
                OR ( $2 != '' AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE($2, '\\D', '', 'g'), 10) )
             LIMIT 1`,
            [phoneNumberId, displayPhoneNumber || '']
          );
          if (flowTenantRes.rows.length > 0) {
            flowTenantId = flowTenantRes.rows[0].id;
            flowMetaToken = flowTenantRes.rows[0].meta_wa_token || flowMetaToken;
          }
        } catch {}

        const ownerFlowResult = await handleOwnerLoginFlowSubmission({
          clientId: flowTenantId,
          senderPhone,
          rawResponseJson: String(msg.interactive.nfm_reply.response_json),
        });
        if (ownerFlowResult.handled && ownerFlowResult.directReply && flowMetaToken) {
          await this.sendMetaTextMessage(phoneNumberId, senderPhone, ownerFlowResult.directReply, flowMetaToken, msg.id);
          await pool.query(
            `INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
             VALUES ($1, $2, $3, $4, 0, 0, 0)`,
            [flowTenantId, senderPhone, ownerFlowResult.redactedLogText || '[WhatsApp Flow]', ownerFlowResult.directReply]
          ).catch(() => {});
          return;
        }

        const customFormResult = await handleCustomWhatsappFlowReply({
          clientId: flowTenantId,
          senderPhone,
          rawResponseJson: String(msg.interactive.nfm_reply.response_json),
        });
        if (customFormResult.handled) {
          if (customFormResult.directReply && flowMetaToken) {
            await this.sendMetaTextMessage(phoneNumberId, senderPhone, customFormResult.directReply, flowMetaToken, msg.id);
          }
          return;
        }
      }

      // 1. Buscar qué tenant / cliente posee este phoneNumberId o displayPhoneNumber
      try {
        const tenantRes = await pool.query(
          `SELECT id, meta_wa_token 
           FROM clients 
           WHERE meta_phone_number_id = $1 
              OR ( $2 != '' AND RIGHT(REGEXP_REPLACE(COALESCE(phone_number, ''), '\\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE($2, '\\D', '', 'g'), 10) )
              OR ( $2 != '' AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE($2, '\\D', '', 'g'), 10) )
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
        return;
      }

      // 1.0 Rate limiting por número de teléfono (anti-flood / protección de costos IA)
      const { checkWhatsAppPhoneRateLimit } = await import('./whatsappRateLimitService');
      const rl = checkWhatsAppPhoneRateLimit(tenantId, senderPhone);
      if (!rl.allowed) {
        console.warn(`[Meta Webhook] 🛡️ Rate limit (${rl.reason}) activado para ${tenantId}:${senderPhone} (${rl.retryAfterSeconds}s)`);
        if (rl.shouldNotify) {
          await this.sendMetaTextMessage(
            phoneNumberId,
            senderPhone,
            `⏳ Has enviado muchos mensajes muy rápido. Por favor espera ${rl.retryAfterSeconds} segundos antes de continuar.`,
            metaToken,
            msg.id
          );
        }
        return;
      }

      // 1.a Captura no bloqueante de atribución Click-to-WhatsApp (referral.ctwa_clid)
      if (msg.referral?.ctwa_clid) {
        try {
          const contactName = contact?.profile?.name ? String(contact.profile.name).slice(0, 140) : null;
          const cleanNoCountry = senderPhone.replace(/^57/, '');
          await pool.query(
            `UPDATE crm_customers
             SET last_ctwa_clid = $3,
                 last_ad_source_id = $4,
                 last_ad_headline = $5
             WHERE client_id = $1
               AND (phone = $2 OR phone = $6 OR phone = $7)`,
            [
              tenantId,
              senderPhone,
              String(msg.referral.ctwa_clid),
              msg.referral.source_id ? String(msg.referral.source_id) : null,
              msg.referral.headline ? String(msg.referral.headline) : null,
              cleanNoCountry,
              `+${senderPhone}`,
            ]
          );

          await pool.query(
            `INSERT INTO marketing_leads
             (client_id, customer_name, customer_phone, source_channel, ctwa_clid, ad_source_id, ad_headline, score, stage)
             VALUES ($1, $2, $3, 'whatsapp_ctwa', $4, $5, $6, 55, 'tibio')`,
            [
              tenantId,
              contactName,
              senderPhone,
              String(msg.referral.ctwa_clid),
              msg.referral.source_id ? String(msg.referral.source_id) : null,
              msg.referral.headline ? String(msg.referral.headline) : null,
            ]
          );
        } catch (ctwaErr: any) {
          console.warn('[Meta Webhook CTWA] Error guardando ctwa_clid:', ctwaErr?.message);
        }
      }

      const incomingMessageId = msg.id;

      await withTimeout(
        (async () => {
          // 1.b Resolver el texto a procesar según el tipo de mensaje (texto, nota de voz, imagen, botones, otros)
          const resolved = await this.resolveIncomingContent(msg, tenantId, senderPhone, metaToken, phoneNumberId);
          if (resolved.directReply) {
            await this.sendMetaTextMessage(phoneNumberId, senderPhone, resolved.directReply, metaToken, incomingMessageId);
            const queuedMediaDirect = consumeWaCustomerImages(tenantId, senderPhone);
            for (const media of queuedMediaDirect) {
              await this.sendMetaImageMessage(phoneNumberId, senderPhone, media.url, media.caption, metaToken);
            }
            if (resolved.logMessageText) {
              try {
                await pool.query(
                  `INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
                   VALUES ($1, $2, $3, $4, 0, 0, 0)`,
                  [tenantId, senderPhone, resolved.logMessageText, resolved.directReply]
                );
              } catch (logErr: any) {
                console.warn('[Meta Webhook] No se pudo registrar interacción de medio:', logErr?.message);
              }
            }
          }
          if (!resolved.text) return;
          const messageBody = resolved.text;

          // 1.c Manejo automático de bajas promocionales (Habeas Data: SALIR / STOP)
          if (/^\s*(salir|stop|dar de baja|cancelar suscripcion|no mas)\s*[.!]?\s*$/i.test(messageBody)) {
            try {
              const cleanNoCountry = senderPhone.replace(/^57/, '');
              await pool.query(
                `UPDATE crm_customers
                 SET marketing_unsubscribed = TRUE
                 WHERE client_id = $1 AND (phone = $2 OR phone = $3 OR phone = $4)`,
                [tenantId, senderPhone, cleanNoCountry, `+${senderPhone}`]
              );
            } catch (optErr: any) {
              console.warn('[Meta Webhook Opt-Out] Error actualizando baja:', optErr?.message);
            }
            await this.sendMetaTextMessage(
              phoneNumberId,
              senderPhone,
              'Listo, hemos dado de baja tu número de nuestras comunicaciones promocionales.',
              metaToken,
              incomingMessageId
            );
            return;
          }

          // 2. Procesar el mensaje a través del motor de Agentes IA
          const botPhone = displayPhoneNumber || phoneNumberId;
          const responseText = await routeIncomingMessage(
            botPhone,
            senderPhone,
            messageBody,
            async (to, text) => {
              const target = to || senderPhone;
              const replyContextId = target === senderPhone ? incomingMessageId : undefined;
              await this.sendMetaTextMessage(phoneNumberId, target, text, metaToken, replyContextId);
            },
            async (to, _filePath) => {
              const target = to || senderPhone;
              const replyContextId = target === senderPhone ? incomingMessageId : undefined;
              await this.sendMetaTextMessage(phoneNumberId, target, `[Nota de voz adjunta]`, metaToken, replyContextId);
            },
            tenantId
          );

          // 3. Responder al usuario en WhatsApp vía Meta Graph API
          if (responseText && senderPhone) {
            await this.sendMetaTextMessage(phoneNumberId, senderPhone, responseText, metaToken, incomingMessageId);
            const queuedMedia = consumeWaCustomerImages(tenantId, senderPhone);
            for (const media of queuedMedia) {
              await this.sendMetaImageMessage(phoneNumberId, senderPhone, media.url, media.caption, metaToken);
            }
          }
        })(),
        WEBHOOK_PIPELINE_TIMEOUT_MS,
        `WhatsApp Pipeline (${tenantId}:${senderPhone})`
      );
    } catch (msgErr: any) {
      console.error(`[Meta Webhook Single] ❌ Error/Timeout procesando mensaje de ${senderPhone}:`, msgErr?.message || msgErr);
      if (phoneNumberId && metaToken && senderPhone) {
        await this.sendMetaTextMessage(
          phoneNumberId,
          senderPhone,
          '⏳ Tu mensaje tardó más de lo normal en procesarse por una intermitencia temporal. Por favor envíalo nuevamente en un momento.',
          metaToken,
          msg?.id
        ).catch(() => {});
      }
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
    accessToken: string,
    phoneNumberId?: string
  ): Promise<{ text?: string; directReply?: string; logMessageText?: string }> {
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
        if (msg.interactive?.nfm_reply?.response_json) {
          return { text: `[WhatsApp Flow] ${String(msg.interactive.nfm_reply.response_json)}` };
        }
        const btnId = msg.interactive?.button_reply?.id || msg.interactive?.list_reply?.id;
        const title =
          msg.interactive?.button_reply?.title ||
          msg.interactive?.list_reply?.title ||
          msg.interactive?.nfm_reply?.body;
        if (btnId && /^(?:btn_|owner_approve|owner_reject|owner_confirm)/i.test(String(btnId))) {
          return { text: String(btnId) };
        }
        return title ? { text: String(title) } : { directReply: MEDIA_REPLIES.other, logMessageText: '[Interacción sin texto]' };
      }

      case 'button':
        return msg.button?.text ? { text: String(msg.button.text) } : { directReply: MEDIA_REPLIES.other, logMessageText: '[Botón sin texto]' };

      case 'audio': {
        const mediaId = msg.audio?.id;
        if (!mediaId) return { directReply: MEDIA_REPLIES.audioDisabled, logMessageText: '[Nota de voz no procesada]' };

        const media = await this.downloadMetaMedia(mediaId, accessToken, getAudioMaxBytes());
        if (!media.ok) {
          return {
            directReply: replyForTranscriptionFailure(media.reason === 'too_long' ? 'too_long' : 'error'),
            logMessageText: `[Nota de voz: ${media.reason === 'too_long' ? 'demasiado larga' : 'error de descarga'}]`
          };
        }

        const result = await transcribeVoiceNote(tenantId, media.buffer, media.mimeType || msg.audio?.mime_type);
        if (!result.ok) {
          return {
            directReply: replyForTranscriptionFailure(result.reason),
            logMessageText: `[Nota de voz: ${result.reason}]`
          };
        }
        return { text: result.text };
      }

      case 'image': {
        const mediaId: string | undefined = msg.image?.id;
        const caption: string = msg.image?.caption ? String(msg.image.caption).trim() : '';
        let publicImageUrl = '';
        let pendingInvoice: any = null;

        // 1. Verificar si el cliente tiene una factura pendiente para asociar el comprobante
        try {
          const cleanSender = senderPhone.replace(/[^0-9]/g, '');
          const cleanNoCountry = cleanSender.replace(/^57/, '');
          const pendingInvoiceRes = await pool.query(
            `SELECT id, invoice_number, customer_name, total_amount, client_id
             FROM invoices
             WHERE (customer_phone = $1 OR customer_phone = $2 OR customer_phone = $3)
               AND status = 'pending' AND client_id = $4
             ORDER BY created_at DESC LIMIT 1`,
            [cleanSender, cleanNoCountry, `+${cleanSender}`, tenantId]
          );
          if (pendingInvoiceRes.rows.length > 0) {
            pendingInvoice = pendingInvoiceRes.rows[0];
          }
        } catch (invErr: any) {
          console.warn('[Meta Image] Error consultando facturas pendientes:', invErr?.message);
        }

        // 2. Descargar imagen de Meta, clasificar si es comprobante/factura con Gemini Vision y guardarla vía storageService
        let ocrSummary = '';
        let ocrResult: Awaited<ReturnType<typeof import('./receiptOcrService').analyzePaymentReceiptImage>> = null;
        if (mediaId) {
          try {
            const imgMedia = await this.downloadMetaMedia(mediaId, accessToken, 10 * 1024 * 1024);
            if (imgMedia.ok) {
              const { uploadTenantFile } = await import('./storageService');
              const mime = imgMedia.mimeType || msg.image?.mime_type || 'image/jpeg';
              const ext = mime.includes('png') ? '.png' : mime.includes('webp') ? '.webp' : '.jpg';

              // Clasificar SIEMPRE la imagen antes de decidir si notificar al dueño (evita spam por fotos de productos/memes)
              const { analyzePaymentReceiptImage } = await import('./receiptOcrService');
              ocrResult = await analyzePaymentReceiptImage(
                imgMedia.buffer,
                mime,
                pendingInvoice ? Number(pendingInvoice.total_amount || 0) : null
              );
              if (ocrResult?.analyzed && ocrResult.is_payment_or_invoice_document) {
                ocrSummary = ocrResult.summary;
              }

              const isReceiptOrInvoice = Boolean(ocrResult?.is_payment_or_invoice_document);
              const prefix = pendingInvoice && isReceiptOrInvoice
                ? `receipt_${pendingInvoice.id}`
                : `wa_img_${senderPhone.replace(/[^0-9a-zA-Z]/g, '')}`;
              const fileName = `${prefix}_${Date.now()}${ext}`;

              publicImageUrl = await uploadTenantFile(
                tenantId,
                pendingInvoice && isReceiptOrInvoice ? 'receipts' : 'media',
                fileName,
                imgMedia.buffer,
                mime
              );

              if (pendingInvoice && (isReceiptOrInvoice || !ocrResult?.analyzed)) {
                await pool.query(
                  `UPDATE invoices SET payment_receipt_url = $1, updated_at = NOW() WHERE id = $2`,
                  [publicImageUrl, pendingInvoice.id]
                );
              }
            }
          } catch (dlErr: any) {
            console.warn('[Meta Image] Error guardando imagen entrante:', dlErr?.message);
          }
        }

        const shouldNotifyOwner = Boolean(
          ocrResult?.is_payment_or_invoice_document ||
          (pendingInvoice && !ocrResult?.analyzed)
        );

        const ownerCaption = [caption, ocrSummary ? `[OCR Documento] ${ocrSummary}` : ''].filter(Boolean).join('\n');

        // 3. Reenviar la imagen al dueño SOLO si fue clasificada como comprobante de pago o factura
        // (o si hay factura pendiente y no se pudo ejecutar OCR). Fotos generales NO generan alertas al admin.
        if (shouldNotifyOwner) {
          notifyOwnerAboutImage(tenantId, senderPhone, ownerCaption || undefined, {
            phoneNumberId,
            accessToken,
            mediaId,
            imageUrl: publicImageUrl || undefined,
            invoiceNumber: pendingInvoice?.invoice_number,
            invoiceAmount: pendingInvoice?.total_amount
          }).catch(() => {});
        } else {
          console.log(`[Meta Image] 🔕 Imagen de ${senderPhone} clasificada como "${ocrResult?.document_type || 'no_documento'}" — omitiendo notificación al dueño.`);
        }

        const directReply =
          pendingInvoice && shouldNotifyOwner
            ? `📸 *¡Comprobante de Pago Recibido!*\n\n` +
              `Hemos asociado tu soporte a la *Factura #${pendingInvoice.invoice_number}* por valor de *$${parseFloat(pendingInvoice.total_amount).toLocaleString('es-CO')}*.` +
              (ocrSummary ? `\n🔎 _Lectura preliminar:_ ${ocrSummary}` : '') +
              `\n\nNuestro equipo verificará tu pago en breve.`
            : shouldNotifyOwner
              ? `📸 Recibimos tu documento/comprobante${ocrSummary ? ` (${ocrSummary})` : ''}. Lo revisaremos en breve.`
              : MEDIA_REPLIES.image;

        const imgTag = publicImageUrl ? `[IMG:${publicImageUrl}]` : '[Imagen recibida]';
        const logMessageText = caption ? `${imgTag}\n${caption}` : imgTag;

        return { directReply, logMessageText };
      }

      case 'sticker':
        return {};

      default:
        return { directReply: MEDIA_REPLIES.other, logMessageText: `[Archivo recibido: ${msg.type}]` };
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
      const metaRes = await fetchWithTimeout(`https://graph.facebook.com/v20.0/${mediaId}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      }, META_API_TIMEOUT_MS);
      const metaData: any = await metaRes.json();
      if (!metaRes.ok || !metaData?.url) {
        console.warn('[Meta Media] No se pudo obtener la URL del archivo:', metaData?.error?.message || metaData);
        return { ok: false, reason: 'error' };
      }

      if (metaData.file_size && Number(metaData.file_size) > maxBytes) {
        console.log(`[Meta Media] Archivo ${mediaId} excede el límite (${metaData.file_size} > ${maxBytes} bytes).`);
        return { ok: false, reason: 'too_long' };
      }

      const fileRes = await fetchWithTimeout(metaData.url, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      }, META_API_TIMEOUT_MS);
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
      const response = await fetchWithTimeout(url, {}, META_API_TIMEOUT_MS);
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

      // Auto-suscribir app a webhooks de WABA y aprovisionar plantillas UTILITY esenciales si fue provisto
      if (wabaId) {
        try {
          await fetchWithTimeout(`https://graph.facebook.com/v20.0/${wabaId}/subscribed_apps`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            }
          }, META_API_TIMEOUT_MS);
          console.log(`[Meta Embedded Signup] Webhook suscrito a WABA ${wabaId}.`);
        } catch (subErr) {
          console.warn('[Meta Embedded Signup] Advertencia suscribiendo WABA a webhooks:', subErr);
        }

        try {
          const { ensureTenantOperationalTemplates } = await import('./metaTemplateProvisionerService');
          await ensureTenantOperationalTemplates(clientId);
          console.log(`[Meta Embedded Signup] Plantillas UTILITY sincronizadas para ${clientId}.`);
        } catch (tplErr: any) {
          console.warn('[Meta Embedded Signup] Advertencia aprovisionando plantillas UTILITY:', tplErr?.message);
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
      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          pin: pin
        })
      }, META_API_TIMEOUT_MS);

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
