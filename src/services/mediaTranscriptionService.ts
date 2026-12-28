import { GoogleGenAI } from '@google/genai';
import { pool } from '../database/postgres';
import { GEMINI_TRANSCRIPTION_MODELS, buildGeminiConfig } from '../config/geminiModels';
import { withTimeout } from '../utils/withTimeout';

/**
 * Servicio de Medios Entrantes (Notas de voz / Imágenes / Otros)
 * ---------------------------------------------------------------
 * - Transcribe notas de voz con Gemini y devuelve TEXTO para reutilizar el flujo normal
 *   (FastPath $0, Caché Semántica, Guardrails, Herramientas, Traspaso Humano).
 * - Controla costos: límite de tamaño por audio y tope mensual de transcripciones por tenant.
 * - El audio NUNCA se guarda en disco: se procesa en memoria y se descarta.
 *
 * Variables de entorno opcionales:
 *   AUDIO_TRANSCRIPTION_ENABLED = true | false   (default: true)
 *   AUDIO_TRANSCRIPTION_MODEL   = modelo Gemini   (default: gemini-3.5-flash-lite con fallback automático)
 *   AUDIO_MAX_BYTES             = bytes máximos   (default: 1000000 ≈ 4-5 min de nota de voz)
 *   AUDIO_MONTHLY_CAP           = audios/mes por tenant (default: 1000)
 */

export const MEDIA_REPLIES = {
  audioDisabled:
    '🎧 Por ahora solo puedo leer mensajes de texto. ¿Me escribes tu pregunta? Si prefieres, escribe *asesor* y te comunico con una persona.',
  audioTooLong:
    '🎧 Tu nota de voz es un poco larga para procesarla. ¿Me puedes enviar un audio más corto o escribirme tu pregunta? Si prefieres, escribe *asesor*.',
  audioUnclear:
    '🎧 No logré entender bien tu nota de voz. ¿Me la puedes repetir o escribirme tu pregunta?',
  audioCapReached:
    '🎧 En este momento no puedo escuchar notas de voz. ¿Me escribes tu pregunta? Si prefieres, escribe *asesor* y te comunico con una persona.',
  image:
    '📸 ¡Recibido! Le pasé tu imagen a nuestro equipo para que la revise. Si es un comprobante de pago, te confirmamos apenas lo verifiquemos. Mientras tanto, ¿en qué más te puedo ayudar?',
  other:
    '📎 Por ahora solo puedo leer mensajes de texto y notas de voz. ¿Me escribes tu pregunta? Si prefieres, escribe *asesor*.'
};

export type TranscriptionResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'disabled' | 'too_long' | 'cap_reached' | 'unclear' | 'error' };

const isEnabled = () => (process.env.AUDIO_TRANSCRIPTION_ENABLED || 'true').toLowerCase() !== 'false';
export const getAudioMaxBytes = () => parseInt(process.env.AUDIO_MAX_BYTES || '1000000', 10);
const getMonthlyCap = () => parseInt(process.env.AUDIO_MONTHLY_CAP || '1000', 10);

let usageTableReady = false;
const ensureUsageTable = async () => {
  if (usageTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS media_transcription_usage (
      client_id VARCHAR(100) NOT NULL,
      period CHAR(7) NOT NULL,
      audio_count INT NOT NULL DEFAULT 0,
      input_tokens BIGINT NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY (client_id, period)
    );
  `);
  usageTableReady = true;
};

const currentPeriod = () => new Date().toISOString().slice(0, 7); // YYYY-MM

const getMonthlyUsage = async (clientId: string): Promise<number> => {
  await ensureUsageTable();
  const res = await pool.query(
    `SELECT audio_count FROM media_transcription_usage WHERE client_id = $1 AND period = $2`,
    [clientId, currentPeriod()]
  );
  return res.rows[0]?.audio_count || 0;
};

const registerUsage = async (clientId: string, inputTokens: number) => {
  await ensureUsageTable();
  await pool.query(
    `INSERT INTO media_transcription_usage (client_id, period, audio_count, input_tokens, updated_at)
     VALUES ($1, $2, 1, $3, NOW())
     ON CONFLICT (client_id, period)
     DO UPDATE SET audio_count = media_transcription_usage.audio_count + 1,
                   input_tokens = media_transcription_usage.input_tokens + EXCLUDED.input_tokens,
                   updated_at = NOW()`,
    [clientId, currentPeriod(), inputTokens]
  );
};

/**
 * Transcribe una nota de voz (buffer en memoria) a texto.
 */
export async function transcribeVoiceNote(
  clientId: string,
  audio: Buffer,
  mimeType: string
): Promise<TranscriptionResult> {
  try {
    if (!isEnabled()) return { ok: false, reason: 'disabled' };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'API_KEY_MISSING') return { ok: false, reason: 'disabled' };

    if (audio.length > getAudioMaxBytes()) return { ok: false, reason: 'too_long' };

    try {
      const { checkAudioQuotaEligibility } = await import('./aiQuotaService');
      const quotaCheck = await checkAudioQuotaEligibility(clientId);
      if (!quotaCheck.allowed) {
        console.warn(`[Media Transcription] ⚠️ Tenant ${clientId} bloqueado por cupo (${quotaCheck.reason}: ${quotaCheck.usedAudios}/${quotaCheck.limitAudios} audios, ${quotaCheck.usedTurns}/${quotaCheck.limitTurns} turnos IA).`);
        return { ok: false, reason: 'cap_reached' };
      }
    } catch (usageErr: any) {
      // Fallback al contador local de media si la tabla nueva aún está inicializando
      try {
        const used = await getMonthlyUsage(clientId);
        if (used >= getMonthlyCap()) {
          return { ok: false, reason: 'cap_reached' };
        }
      } catch {}
      console.warn('[Media Transcription] No se pudo leer el consumo mensual:', usageErr?.message);
    }

    // WhatsApp envía "audio/ogg; codecs=opus" -> Gemini espera el mime base
    const cleanMime = (mimeType || 'audio/ogg').split(';')[0].trim() || 'audio/ogg';

    const ai = new GoogleGenAI({ apiKey });
    let response: any = null;
    let lastErr: any = null;

    for (const modelName of GEMINI_TRANSCRIPTION_MODELS) {
      try {
        const cfg = buildGeminiConfig(modelName);
        const req: any = {
          model: modelName,
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: cleanMime, data: audio.toString('base64') } },
                {
                  text:
                    'Transcribe literalmente esta nota de voz de WhatsApp de un cliente de un negocio. ' +
                    'Devuelve SOLO el texto transcrito, sin comillas, sin comentarios y sin traducir. ' +
                    'Si no hay voz entendible, responde exactamente: [INAUDIBLE]'
                }
              ]
            }
          ]
        };
        if (Object.keys(cfg).length > 0) req.config = cfg;
        response = await withTimeout(
          ai.models.generateContent(req),
          15000,
          `Gemini audio transcription (${modelName})`
        );
        break;
      } catch (modelErr: any) {
        lastErr = modelErr;
        console.warn(`[Media Transcription] ⚠️ Falló modelo '${modelName}', probando fallback:`, modelErr?.message || modelErr);
      }
    }

    if (!response) throw lastErr || new Error('Sin respuesta de modelos Gemini para transcripción');

    const text = String(response?.text || '').trim();
    const inputTokens = Number(response?.usageMetadata?.promptTokenCount || 0);

    try {
      await registerUsage(clientId, inputTokens);
      const { recordAiQuotaConsumption } = await import('./aiQuotaService');
      await recordAiQuotaConsumption(clientId, { isAudio: true, countTurn: true });
    } catch (regErr: any) {
      console.warn('[Media Transcription] No se pudo registrar el consumo:', regErr?.message);
    }

    if (!text || text.includes('[INAUDIBLE]')) return { ok: false, reason: 'unclear' };

    console.log(`[Media Transcription] 🎤 Audio transcrito para ${clientId} (${inputTokens} tokens): "${text.slice(0, 120)}"`);
    return { ok: true, text };
  } catch (err: any) {
    console.error('[Media Transcription] ❌ Error transcribiendo audio:', err?.message || err);
    return { ok: false, reason: 'error' };
  }
}

/** Mensaje fijo ($0 tokens) para cada motivo de fallo de transcripción. */
export function replyForTranscriptionFailure(reason: string): string {
  switch (reason) {
    case 'too_long': return MEDIA_REPLIES.audioTooLong;
    case 'cap_reached': return MEDIA_REPLIES.audioCapReached;
    case 'unclear': return MEDIA_REPLIES.audioUnclear;
    default: return MEDIA_REPLIES.audioDisabled;
  }
}

export interface OwnerImageNotifyOptions {
  phoneNumberId?: string;
  accessToken?: string;
  mediaId?: string;
  imageUrl?: string;
  invoiceNumber?: string;
  invoiceAmount?: number | string;
}

/**
 * Avisa al dueño del negocio (owner_phone) que un cliente envió una imagen,
 * reenviando la imagen real por Meta Cloud API cuando está disponible.
 * Nunca confirma pagos automáticamente.
 */
export async function notifyOwnerAboutImage(
  clientId: string,
  customerPhone: string,
  caption?: string,
  options?: OwnerImageNotifyOptions
): Promise<void> {
  try {
    const { isBlockedSender } = await import('./whatsappDenylistService');
    if (await isBlockedSender(customerPhone, clientId)) {
      console.warn(`[Media Notify] 🚫 Remitente bloqueado (${customerPhone}) — notificación al dueño cancelada.`);
      return;
    }

    const res = await pool.query(`SELECT owner_phone FROM clients WHERE id = $1 LIMIT 1`, [clientId]);
    const ownerPhone = String(res.rows[0]?.owner_phone || '').replace(/[^0-9]/g, '');
    if (!ownerPhone || ownerPhone === String(customerPhone).replace(/[^0-9]/g, '')) return;

    const header = options?.invoiceNumber
      ? `📸 *Comprobante asociado a Factura #${options.invoiceNumber}*${options.invoiceAmount ? ` ($${parseFloat(String(options.invoiceAmount)).toLocaleString('es-CO')})` : ''}`
      : clientId === 'admin'
        ? `📸 *Imagen recibida de prospecto/visitante en WhatsApp*`
        : `📸 *Imagen recibida de un cliente*`;

    const text =
      `${header}\n\n` +
      `Remitente: +${customerPhone}\n` +
      (caption ? `Mensaje: "${caption.slice(0, 300)}"\n` : '') +
      (clientId === 'admin' && !options?.invoiceNumber
        ? `\nℹ️ No tiene factura pendiente; revísala antes de responder.`
        : `\nRevísala antes de confirmar cualquier pago.`);

    // Si viene por Meta Cloud API, reenviar la foto directamente al WhatsApp del dueño con el caption
    if (options?.phoneNumberId && options?.accessToken && options?.mediaId) {
      const { MetaWhatsAppService } = await import('./metaWhatsAppService');
      const imgRes = await MetaWhatsAppService.sendMetaImageMessage(
        options.phoneNumberId,
        ownerPhone,
        options.mediaId,
        text.slice(0, 1000),
        options.accessToken
      );
      if (imgRes.success) return;
      console.warn('[Media Notify] Reenvío de imagen por Meta falló, usando fallback de texto:', imgRes.error);
    }

    const { sendWhatsAppTextMessage } = await import('./whatsapp');
    const fallbackText = options?.imageUrl ? `${text}\n\n🔗 Ver imagen en el panel.` : text;
    await sendWhatsAppTextMessage(ownerPhone, fallbackText, clientId);
  } catch (err: any) {
    console.warn('[Media Notify] No se pudo avisar al dueño sobre la imagen:', err?.message || err);
  }
}
