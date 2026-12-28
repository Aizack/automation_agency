import { pool } from '../database/postgres';

const DEFAULT_HARDCODED_BLOCKED: Array<{ id: string; reason: string }> = [
  {
    id: 'CO.1178707468197291',
    reason: 'Remitente no autorizado / Spam de imágenes y solicitudes al Super-Admin',
  },
];

let schemaReady = false;
let cacheExpiresAt = 0;
let cachedBlockedKeys = new Set<string>();

/**
 * Normaliza un identificador de remitente (E.164 o Meta BSUID como +CO.1178707468197291)
 * para comparar de forma insensible a prefijo `+`, espacios, guiones y mayúsculas.
 */
export function normalizeSenderIdentifier(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^\+/, '')
    .replace(/[\s\-()]/g, '')
    .toUpperCase();
}

export function getEnvBlockedSenders(): string[] {
  const raw = String(process.env.WHATSAPP_BLOCKED_SENDERS || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => normalizeSenderIdentifier(s))
    .filter(Boolean);
}

export async function ensureBlockedSendersSchema(): Promise<void> {
  if (schemaReady) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_blocked_senders (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id VARCHAR(50) NOT NULL DEFAULT '*',
        sender_identifier VARCHAR(120) NOT NULL,
        reason TEXT DEFAULT 'Remitente bloqueado',
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (client_id, sender_identifier)
      );
    `);

    for (const entry of DEFAULT_HARDCODED_BLOCKED) {
      const norm = normalizeSenderIdentifier(entry.id);
      await pool.query(
        `INSERT INTO whatsapp_blocked_senders (client_id, sender_identifier, reason, is_active)
         VALUES ('*', $1, $2, TRUE)
         ON CONFLICT (client_id, sender_identifier) DO UPDATE
           SET is_active = TRUE, reason = EXCLUDED.reason`,
        [norm, entry.reason]
      );
    }

    // Purga inmediata de cualquier solicitud pendiente de remitentes bloqueados
    await purgeBlockedSenderChangeRequests();
    schemaReady = true;
  } catch (err: any) {
    console.warn('[WA Denylist] Error asegurando tabla whatsapp_blocked_senders:', err?.message);
  }
}

export async function purgeBlockedSenderChangeRequests(): Promise<number> {
  try {
    const blockedRes = await pool.query(
      `SELECT sender_identifier FROM whatsapp_blocked_senders WHERE is_active = TRUE`
    );
    const ids = new Set<string>([
      ...DEFAULT_HARDCODED_BLOCKED.map((b) => normalizeSenderIdentifier(b.id)),
      ...getEnvBlockedSenders(),
      ...blockedRes.rows.map((r: any) => normalizeSenderIdentifier(r.sender_identifier)),
    ]);
    if (ids.size === 0) return 0;

    let totalPurged = 0;
    for (const id of ids) {
      const likePattern = `%${id}%`;
      const upd = await pool.query(
        `UPDATE ai_change_requests
         SET status = 'rejected',
             rejection_reason = 'Remitente no autorizado / Bloqueado',
             updated_at = CURRENT_TIMESTAMP
         WHERE status = 'pending'
           AND (
             UPPER(REPLACE(COALESCE(requested_by_id, ''), '+', '')) LIKE $1
             OR UPPER(REPLACE(COALESCE(requested_by_name, ''), '+', '')) LIKE $1
             OR UPPER(REPLACE(COALESCE(customer_name, ''), '+', '')) LIKE $1
             OR UPPER(REPLACE(COALESCE(summary, ''), '+', '')) LIKE $1
           )`,
        [likePattern]
      );
      totalPurged += upd.rowCount || 0;
    }
    return totalPurged;
  } catch (err: any) {
    console.warn('[WA Denylist] Error purgando ai_change_requests bloqueadas:', err?.message);
    return 0;
  }
}

async function refreshBlockedCacheIfNeeded(): Promise<void> {
  const now = Date.now();
  if (now < cacheExpiresAt && cachedBlockedKeys.size > 0) return;

  const nextSet = new Set<string>();
  for (const item of DEFAULT_HARDCODED_BLOCKED) {
    nextSet.add(`*:${normalizeSenderIdentifier(item.id)}`);
  }
  for (const envId of getEnvBlockedSenders()) {
    nextSet.add(`*:${envId}`);
  }

  try {
    await ensureBlockedSendersSchema();
    const res = await pool.query(
      `SELECT client_id, sender_identifier FROM whatsapp_blocked_senders WHERE is_active = TRUE`
    );
    for (const row of res.rows) {
      const cid = String(row.client_id || '*').trim() || '*';
      const norm = normalizeSenderIdentifier(row.sender_identifier);
      if (norm) nextSet.add(`${cid}:${norm}`);
    }
  } catch (err: any) {
    console.warn('[WA Denylist] Usando caché local por error DB:', err?.message);
  }

  cachedBlockedKeys = nextSet;
  cacheExpiresAt = now + 60_000; // Refrescar cada 60s
}

/**
 * Verifica de forma rápida (en memoria + respaldo DB) si un remitente está bloqueado
 * globalmente ('*') o para un tenant específico.
 */
export async function isBlockedSender(senderId: string, clientId?: string): Promise<boolean> {
  const norm = normalizeSenderIdentifier(senderId);
  if (!norm) return false;

  // Comprobación inmediata en memoria contra lista dura/env antes de tocar DB
  for (const item of DEFAULT_HARDCODED_BLOCKED) {
    if (normalizeSenderIdentifier(item.id) === norm) return true;
  }
  if (getEnvBlockedSenders().includes(norm)) return true;

  await refreshBlockedCacheIfNeeded();

  if (cachedBlockedKeys.has(`*:${norm}`)) return true;
  if (clientId && cachedBlockedKeys.has(`${clientId}:${norm}`)) return true;

  return false;
}

export async function blockSender(
  senderId: string,
  reason = 'Bloqueado por administrador',
  clientId = '*'
): Promise<void> {
  await ensureBlockedSendersSchema();
  const norm = normalizeSenderIdentifier(senderId);
  if (!norm) throw new Error('Identificador de remitente inválido.');
  await pool.query(
    `INSERT INTO whatsapp_blocked_senders (client_id, sender_identifier, reason, is_active)
     VALUES ($1, $2, $3, TRUE)
     ON CONFLICT (client_id, sender_identifier) DO UPDATE
       SET is_active = TRUE, reason = EXCLUDED.reason`,
    [clientId, norm, reason]
  );
  cacheExpiresAt = 0;
  await purgeBlockedSenderChangeRequests();
}
