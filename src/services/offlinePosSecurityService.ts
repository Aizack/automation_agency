import crypto from 'crypto';
import { Pool, PoolClient } from 'pg';

export interface OfflineAntiCheatInput {
  offlineClientRef?: string;
  serverAnchorMs?: number;
  offlineClientTs?: number;
  elapsedSinceAnchorMs?: number;
  clockTamperSuspected?: boolean;
  integrityDigest?: string;
}

export interface OfflineValidationResult {
  duplicateInvoice?: any;
  forcedServerTimestamp: boolean;
  driftSeconds: number;
  sanitizedMeta: Record<string, any> | null;
}

/**
 * Valida idempotencia y protección anti-tampering (anti-cheat de reloj) para facturas creadas en modo PWA Offline.
 */
export async function validateOfflineInvoiceSync(
  db: Pool | PoolClient,
  clientId: string,
  totalAmount: number,
  metaInput?: OfflineAntiCheatInput | null
): Promise<OfflineValidationResult> {
  const ref = metaInput?.offlineClientRef ? String(metaInput.offlineClientRef).trim() : '';
  if (!ref) {
    return {
      forcedServerTimestamp: false,
      driftSeconds: 0,
      sanitizedMeta: null,
    };
  }

  // 1. Idempotencia estricta: evitar duplicar facturas ante reintentos de red
  const existingRes = await db.query(
    `SELECT * FROM invoices WHERE client_id = $1 AND offline_client_ref = $2 LIMIT 1`,
    [clientId, ref]
  );
  if (existingRes.rows.length > 0) {
    return {
      duplicateInvoice: existingRes.rows[0],
      forcedServerTimestamp: false,
      driftSeconds: 0,
      sanitizedMeta: null,
    };
  }

  // 2. Validación anti-cheat de reloj usando ancla monotónica servidor + performance.now()
  const serverNow = Date.now();
  const anchorMs = Number(metaInput?.serverAnchorMs || 0);
  const elapsedMs = Number(metaInput?.elapsedSinceAnchorMs || 0);
  const clientTs = Number(metaInput?.offlineClientTs || 0);

  let driftSeconds = 0;
  let forcedServerTimestamp = Boolean(metaInput?.clockTamperSuspected);

  if (clientTs > 0) {
    if (anchorMs > 0 && elapsedMs >= 0) {
      const expectedTs = anchorMs + elapsedMs;
      driftSeconds = Math.round(Math.abs(clientTs - expectedTs) / 1000);
      // Si el reloj fue movido > 5 minutos o aparece en el futuro > 2 minutos respecto al VPS
      if (driftSeconds > 300 || clientTs - serverNow > 120_000) {
        forcedServerTimestamp = true;
      }
    } else if (clientTs - serverNow > 120_000 || serverNow - clientTs > 7 * 24 * 3600 * 1000) {
      driftSeconds = Math.round(Math.abs(serverNow - clientTs) / 1000);
      forcedServerTimestamp = true;
    }
  }

  const serverCheckHash = crypto
    .createHash('sha256')
    .update(`${clientId}:${ref}:${Math.round(totalAmount)}:${clientTs}`)
    .digest('hex')
    .slice(0, 16);

  return {
    forcedServerTimestamp,
    driftSeconds,
    sanitizedMeta: {
      offlineClientRef: ref,
      serverAnchorMs: anchorMs || null,
      offlineClientTs: clientTs || null,
      elapsedSinceAnchorMs: elapsedMs >= 0 ? Math.round(elapsedMs) : null,
      driftSeconds,
      clockTamperDetected: forcedServerTimestamp,
      clientDigest: metaInput?.integrityDigest || null,
      serverVerifyHash: serverCheckHash,
      syncedAt: new Date(serverNow).toISOString(),
    },
  };
}
