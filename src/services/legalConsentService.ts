import { Request } from 'express';
import { pool } from '../database/postgres';

export const CURRENT_LEGAL_VERSION = '2026-12-04';

// Cuentas de revisión técnica (ej. Google OAuth App Review) que no deben bloquearse con modales de bienvenida
const EXEMPT_CLIENT_IDS = new Set(['client_test_optica', 'admin']);

let columnsReady = false;

export async function ensureLegalConsentColumns(): Promise<void> {
  if (columnsReady) return;
  await pool.query(`
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMP;
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS terms_version VARCHAR(32);
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS terms_accepted_ip VARCHAR(64);
  `);
  columnsReady = true;
}

export function extractClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : (typeof fwd === 'string' ? fwd.split(',')[0] : req.ip || req.socket?.remoteAddress || '');
  return String(raw || '').trim().slice(0, 64);
}

export async function recordLegalConsent(
  clientId: string,
  ip: string,
  version: string = CURRENT_LEGAL_VERSION
): Promise<{ accepted_at: string; version: string }> {
  await ensureLegalConsentColumns();
  const res = await pool.query(
    `UPDATE clients
     SET terms_accepted_at = NOW(),
         terms_version = $2,
         terms_accepted_ip = $3
     WHERE id = $1
     RETURNING terms_accepted_at`,
    [clientId, version, ip || 'unknown']
  );
  const acceptedAt = res.rows[0]?.terms_accepted_at
    ? new Date(res.rows[0].terms_accepted_at).toISOString()
    : new Date().toISOString();
  return { accepted_at: acceptedAt, version };
}

export async function getLegalConsentStatus(clientId: string): Promise<{
  accepted: boolean;
  accepted_at: string | null;
  version: string | null;
  current_version: string;
}> {
  if (!clientId || EXEMPT_CLIENT_IDS.has(clientId)) {
    return {
      accepted: true,
      accepted_at: null,
      version: CURRENT_LEGAL_VERSION,
      current_version: CURRENT_LEGAL_VERSION
    };
  }
  await ensureLegalConsentColumns();
  const res = await pool.query(
    `SELECT terms_accepted_at, terms_version FROM clients WHERE id = $1 LIMIT 1`,
    [clientId]
  );
  if (res.rows.length === 0) {
    return {
      accepted: true,
      accepted_at: null,
      version: null,
      current_version: CURRENT_LEGAL_VERSION
    };
  }
  const row = res.rows[0];
  const accepted = Boolean(row.terms_accepted_at) && row.terms_version === CURRENT_LEGAL_VERSION;
  return {
    accepted,
    accepted_at: row.terms_accepted_at ? new Date(row.terms_accepted_at).toISOString() : null,
    version: row.terms_version || null,
    current_version: CURRENT_LEGAL_VERSION
  };
}
