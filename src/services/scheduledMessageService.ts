import { pool, isDbConnectionError } from '../database/postgres';
import { MetaWhatsAppService } from './metaWhatsAppService';
import { normalizePhoneDigits } from './humanTakeoverContextService';

export type ScheduledMessageStatus = 'pending' | 'processing' | 'sent' | 'failed' | 'cancelled';

export interface ScheduleMessageInput {
  clientId: string;
  phoneNumber: string;
  messageBody: string;
  scheduledAt: string | Date;
  templateName?: string | null;
  templateParams?: string[] | null;
  templateLanguage?: string;
  createdBy?: string | null;
  maxRetries?: number;
}

export interface ScheduledMessageRecord {
  id: string;
  client_id: string;
  phone_number: string;
  message_body: string;
  template_name: string | null;
  template_params: string[] | null;
  template_language: string;
  scheduled_at: string;
  status: ScheduledMessageStatus;
  retry_count: number;
  max_retries: number;
  error_log: string | null;
  meta_message_id: string | null;
  delivery_mode: string | null;
  created_by: string | null;
  sent_at: string | null;
}

const DEFAULT_FALLBACK_TEMPLATE = 'frant_scheduled_reminder';
const META_24H_SAFE_WINDOW_INTERVAL = '23 hours 50 minutes';
const RETRY_BACKOFF_MINUTES = [2, 5, 15];

let scheduledTableReady = false;

export async function ensureScheduledMessagesTable(): Promise<void> {
  if (scheduledTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS scheduled_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      client_id VARCHAR(120) NOT NULL,
      phone_number VARCHAR(64) NOT NULL,
      message_body TEXT NOT NULL,
      template_name VARCHAR(120),
      template_params JSONB DEFAULT '[]'::jsonb,
      template_language VARCHAR(16) NOT NULL DEFAULT 'es',
      scheduled_at TIMESTAMPTZ NOT NULL,
      status VARCHAR(24) NOT NULL DEFAULT 'pending',
      retry_count INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 3,
      error_log TEXT,
      meta_message_id VARCHAR(180),
      delivery_mode VARCHAR(24),
      created_by VARCHAR(120),
      sent_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_scheduled_messages_due
      ON scheduled_messages (status, scheduled_at)
      WHERE status = 'pending';
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_scheduled_messages_client
      ON scheduled_messages (client_id, created_at DESC);
  `);
  scheduledTableReady = true;
}

/**
 * Normaliza un número de WhatsApp a formato E.164 sin '+' (ej. 573046247664).
 * Si recibe 10 dígitos colombianos (3XXXXXXXXX), antepone 57.
 */
export function normalizePhoneForSchedule(rawPhone: string): string {
  const trimmed = String(rawPhone || '').trim();
  if (/^[A-Za-z]{2}\.[A-Za-z0-9_-]+$/.test(trimmed)) {
    return trimmed; // Meta BSUID
  }
  const digits = normalizePhoneDigits(trimmed);
  if (!digits) return '';
  if (digits.length === 10 && digits.startsWith('3')) {
    return `57${digits}`;
  }
  return digits;
}

/**
 * Parsea fecha/hora ISO-8601. Si no incluye zona horaria explícita (Z o +/-HH:MM),
 * asume hora oficial de Colombia (America/Bogota, -05:00).
 */
export function parseScheduledDateTimeBogota(raw: string | Date): Date | null {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  const str = String(raw || '').trim();
  if (!str) return null;

  const hasTimezone = /(?:[Zz]|[+-]\d{2}:?\d{2})$/.test(str);
  const normalized = hasTimezone
    ? str
    : /^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(str)
      ? `${str.replace(' ', 'T')}-05:00`
      : str;

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Meta Graph API rechaza saltos de línea, tabs o >4 espacios seguidos dentro de parámetros de plantilla.
 */
export function sanitizeTemplateParamText(raw: string, maxLen = 900): string {
  return String(raw || '')
    .replace(/\r?\n+/g, ' | ')
    .replace(/\t+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Encola un mensaje programado en PostgreSQL.
 */
export async function scheduleWhatsAppMessage(
  input: ScheduleMessageInput
): Promise<ScheduledMessageRecord> {
  await ensureScheduledMessagesTable();

  const normalizedPhone = normalizePhoneForSchedule(input.phoneNumber);
  if (!normalizedPhone) {
    throw new Error('Número de WhatsApp destino inválido.');
  }

  const parsedDate = parseScheduledDateTimeBogota(input.scheduledAt);
  if (!parsedDate) {
    throw new Error(`Fecha/hora programada inválida: "${String(input.scheduledAt)}"`);
  }

  const cleanBody = String(input.messageBody || '').trim();
  if (!cleanBody) {
    throw new Error('El cuerpo del mensaje no puede estar vacío.');
  }

  const templateName = input.templateName ? String(input.templateName).trim() : null;
  const templateParams = Array.isArray(input.templateParams)
    ? input.templateParams.map((p) => sanitizeTemplateParamText(String(p)))
    : [];

  const res = await pool.query(
    `INSERT INTO scheduled_messages (
       client_id, phone_number, message_body,
       template_name, template_params, template_language,
       scheduled_at, status, retry_count, max_retries, created_by
     )
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'pending', 0, $8, $9)
     RETURNING *`,
    [
      input.clientId,
      normalizedPhone,
      cleanBody,
      templateName,
      JSON.stringify(templateParams),
      input.templateLanguage || 'es',
      parsedDate.toISOString(),
      Math.max(1, Math.min(5, Number(input.maxRetries ?? 3))),
      input.createdBy ? String(input.createdBy).slice(0, 120) : null,
    ]
  );

  return res.rows[0] as ScheduledMessageRecord;
}

/**
 * Verifica si existe una interacción reciente (< 23h50m) con ese usuario en este tenant
 * para determinar si está abierta la ventana de servicio de 24 horas de Meta WhatsApp.
 */
export async function isWithinMeta24hWindow(clientId: string, phoneNumber: string): Promise<boolean> {
  const digits = normalizePhoneDigits(phoneNumber);
  const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
  if (!digits && !phoneNumber) return false;

  const res = await pool.query(
    `SELECT 1
     FROM interactions
     WHERE client_id = $1
       AND timestamp >= NOW() - INTERVAL '${META_24H_SAFE_WINDOW_INTERVAL}'
       AND (
         sender_phone = $2
         OR regexp_replace(COALESCE(sender_phone, ''), '[^0-9]', '', 'g') = $3
         OR ($4 <> '' AND RIGHT(regexp_replace(COALESCE(sender_phone, ''), '[^0-9]', '', 'g'), 10) = $4)
       )
     LIMIT 1`,
    [clientId, phoneNumber, digits, last10]
  );

  return res.rows.length > 0;
}

async function resolveMetaCredentials(clientId: string): Promise<{
  phoneId: string;
  token: string;
  businessName: string;
}> {
  const credRes = await pool.query(
    `SELECT c.name, c.meta_phone_number_id, c.meta_wa_token,
            p.meta_phone_number_id AS parent_phone_id, p.meta_wa_token AS parent_wa_token
     FROM clients c
     LEFT JOIN clients p ON c.parent_client_id = p.id
     WHERE c.id = $1 LIMIT 1`,
    [clientId]
  );
  const row = credRes.rows[0] || {};
  const phoneId = String(
    row.meta_phone_number_id || row.parent_phone_id || process.env.META_PHONE_NUMBER_ID || ''
  ).trim();
  const token = String(
    row.meta_wa_token || row.parent_wa_token || process.env.META_WA_TOKEN || ''
  ).trim();
  const businessName = String(row.name || 'Frant ERP').trim();
  return { phoneId, token, businessName };
}

async function dispatchScheduledJob(job: ScheduledMessageRecord): Promise<{
  success: boolean;
  metaMessageId?: string;
  deliveryMode?: 'text_24h' | 'template_fallback';
  error?: string;
}> {
  const { phoneId, token, businessName } = await resolveMetaCredentials(job.client_id);
  if (!phoneId || !token) {
    return {
      success: false,
      error: `Credenciales Meta Cloud API no configuradas para el tenant ${job.client_id}.`,
    };
  }

  const in24hWindow = await isWithinMeta24hWindow(job.client_id, job.phone_number);

  const sendTemplate = async () => {
    const tplName = job.template_name || DEFAULT_FALLBACK_TEMPLATE;
    const rawParams =
      Array.isArray(job.template_params) && job.template_params.length > 0
        ? job.template_params
        : [businessName, sanitizeTemplateParamText(job.message_body)];
    const components =
      rawParams.length > 0
        ? [
            {
              type: 'body',
              parameters: rawParams.map((p) => ({
                type: 'text',
                text: sanitizeTemplateParamText(String(p)),
              })),
            },
          ]
        : [];

    const tplRes = await MetaWhatsAppService.sendMetaTemplateMessage(
      phoneId,
      job.phone_number,
      tplName,
      job.template_language || 'es',
      components,
      token
    );
    if (tplRes.success) {
      return {
        success: true,
        metaMessageId: tplRes.data?.messages?.[0]?.id || undefined,
        deliveryMode: 'template_fallback' as const,
      };
    }
    return { success: false, error: tplRes.error || `Error enviando plantilla ${tplName}` };
  };

  if (in24hWindow) {
    const txtRes = await MetaWhatsAppService.sendMetaTextMessage(
      phoneId,
      job.phone_number,
      job.message_body,
      token
    );
    if (txtRes.success) {
      return {
        success: true,
        metaMessageId: txtRes.data?.messages?.[0]?.id || undefined,
        deliveryMode: 'text_24h',
      };
    }
    // Si falló el texto libre (ej. expiró la ventana justo en el borde), intentar fallback a plantilla aprobada
    const fallbackRes = await sendTemplate();
    if (fallbackRes.success) return fallbackRes;
    return {
      success: false,
      error: `Texto 24h falló (${txtRes.error}); fallback plantilla falló (${fallbackRes.error})`,
    };
  }

  // Fuera de ventana de 24h -> enviar plantilla aprobada directamente
  return sendTemplate();
}

let isWorkerRunning = false;

/**
 * Procesa el lote de mensajes programados vencidos (scheduled_at <= NOW() AND status = 'pending').
 * Usa bloqueo atómico FOR UPDATE SKIP LOCKED para evitar envíos duplicados.
 */
export async function processDueScheduledMessages(batchSize = 25): Promise<{
  claimed: number;
  sent: number;
  failed: number;
}> {
  if (isWorkerRunning) return { claimed: 0, sent: 0, failed: 0 };
  isWorkerRunning = true;

  let claimed = 0;
  let sent = 0;
  let failed = 0;

  try {
    await ensureScheduledMessagesTable();

    // Recuperar jobs atascados en 'processing' por reinicio abrupto (> 5 minutos)
    await pool.query(`
      UPDATE scheduled_messages
      SET status = 'pending', updated_at = NOW()
      WHERE status = 'processing'
        AND updated_at < NOW() - INTERVAL '5 minutes'
    `);

    const client = await pool.connect();
    let jobs: ScheduledMessageRecord[] = [];
    try {
      await client.query('BEGIN');
      const claimRes = await client.query(
        `WITH due AS (
           SELECT id
           FROM scheduled_messages
           WHERE status = 'pending'
             AND scheduled_at <= NOW()
           ORDER BY scheduled_at ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         UPDATE scheduled_messages sm
         SET status = 'processing', updated_at = NOW()
         FROM due
         WHERE sm.id = due.id
         RETURNING sm.*`,
        [batchSize]
      );
      await client.query('COMMIT');
      jobs = claimRes.rows as ScheduledMessageRecord[];
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    claimed = jobs.length;
    if (claimed === 0) return { claimed: 0, sent: 0, failed: 0 };

    for (const job of jobs) {
      const result = await dispatchScheduledJob(job);
      if (result.success) {
        sent++;
        await pool.query(
          `UPDATE scheduled_messages
           SET status = 'sent',
               meta_message_id = $2,
               delivery_mode = $3,
               error_log = NULL,
               sent_at = NOW(),
               updated_at = NOW()
           WHERE id = $1`,
          [job.id, result.metaMessageId || null, result.deliveryMode || 'text_24h']
        );
        console.log(
          `[ScheduledQueue] ✅ Enviado job ${job.id} (${result.deliveryMode}) a ${job.phone_number} | MetaID: ${result.metaMessageId || 'n/a'}`
        );
      } else {
        const nextRetry = Number(job.retry_count || 0) + 1;
        const maxRetries = Number(job.max_retries || 3);
        if (nextRetry < maxRetries) {
          const backoffMin = RETRY_BACKOFF_MINUTES[Math.min(nextRetry - 1, RETRY_BACKOFF_MINUTES.length - 1)];
          await pool.query(
            `UPDATE scheduled_messages
             SET status = 'pending',
                 retry_count = $2,
                 error_log = $3,
                 scheduled_at = NOW() + ($4 || ' minutes')::interval,
                 updated_at = NOW()
             WHERE id = $1`,
            [job.id, nextRetry, String(result.error || 'Error desconocido').slice(0, 1000), String(backoffMin)]
          );
          console.warn(
            `[ScheduledQueue] ⚠️ Fallo temporal job ${job.id} (intento ${nextRetry}/${maxRetries}), reintento en ${backoffMin}m: ${result.error}`
          );
        } else {
          failed++;
          await pool.query(
            `UPDATE scheduled_messages
             SET status = 'failed',
                 retry_count = $2,
                 error_log = $3,
                 updated_at = NOW()
             WHERE id = $1`,
            [job.id, nextRetry, String(result.error || 'Error desconocido').slice(0, 1000)]
          );
          console.error(
            `[ScheduledQueue] ❌ Job ${job.id} marcado como failed tras ${nextRetry} intentos: ${result.error}`
          );
        }
      }
    }
  } catch (err: any) {
    if (!isDbConnectionError(err)) {
      console.error('[ScheduledQueue] Error procesando cola de mensajes programados:', err?.message);
    }
  } finally {
    isWorkerRunning = false;
  }

  return { claimed, sent, failed };
}
