import { pool } from '../database/postgres';
import { activeWaSessions } from './whatsapp';
import {
  findMatchingAgentByPhone,
  MatchedAgentContact,
  normalizePhoneDigits,
  phoneMatchesNormalized,
} from './humanTakeoverContextService';

const OWNER_ROLES = new Set(['admin', 'admin_tenant', 'tenant_admin', 'gerente']);

const DEFAULT_OWNER_SESSION_MINUTES = Number(process.env.WA_OWNER_SESSION_MINUTES || 120);
const DEFAULT_GLOBAL_ADMIN_SESSION_MINUTES = Number(process.env.WA_GLOBAL_ADMIN_SESSION_MINUTES || 720);

let sessionTableReady = false;
export async function ensureWaOwnerSessionsTable(): Promise<void> {
  if (sessionTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS wa_owner_sessions (
      client_id VARCHAR(120) NOT NULL,
      phone_key VARCHAR(40) NOT NULL,
      raw_phone VARCHAR(64),
      user_name VARCHAR(200),
      is_global_admin BOOLEAN NOT NULL DEFAULT FALSE,
      expires_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (client_id, phone_key)
    );
  `);
  sessionTableReady = true;
}

export function buildPhoneSessionKey(rawPhone: string): string {
  const digits = normalizePhoneDigits(rawPhone);
  if (!digits) return String(rawPhone || '').trim();
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function setMemoryWaSession(clientId: string, rawPhone: string, expiresAt: number): void {
  const digits = normalizePhoneDigits(rawPhone);
  const key10 = buildPhoneSessionKey(rawPhone);
  if (digits) activeWaSessions.set(digits, { clientId, expiresAt });
  if (key10 && key10 !== digits) activeWaSessions.set(key10, { clientId, expiresAt });
  if (!digits && rawPhone) activeWaSessions.set(rawPhone, { clientId, expiresAt });
}

function clearMemoryWaSession(rawPhone: string): void {
  const digits = normalizePhoneDigits(rawPhone);
  const key10 = buildPhoneSessionKey(rawPhone);
  if (digits) activeWaSessions.delete(digits);
  if (key10) activeWaSessions.delete(key10);
  if (rawPhone) activeWaSessions.delete(rawPhone);
}

/**
 * Otorga y persiste una sesión administrativa de Modo Dueño (en memoria + PostgreSQL).
 */
export async function grantWaOwnerSession(
  clientId: string,
  phone: string,
  options?: { userName?: string; isGlobalAdmin?: boolean; ttlMinutes?: number }
): Promise<number> {
  const ttlMinutes =
    options?.ttlMinutes ??
    (options?.isGlobalAdmin ? DEFAULT_GLOBAL_ADMIN_SESSION_MINUTES : DEFAULT_OWNER_SESSION_MINUTES);
  const expiresAt = Date.now() + Math.max(5, ttlMinutes) * 60 * 1000;
  const digits = normalizePhoneDigits(phone) || String(phone || '').trim();
  const phoneKey = buildPhoneSessionKey(digits);

  setMemoryWaSession(clientId, digits, expiresAt);

  try {
    await ensureWaOwnerSessionsTable();
    await pool.query(
      `INSERT INTO wa_owner_sessions (client_id, phone_key, raw_phone, user_name, is_global_admin, expires_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0), NOW())
       ON CONFLICT (client_id, phone_key) DO UPDATE
       SET raw_phone = EXCLUDED.raw_phone,
           user_name = COALESCE(EXCLUDED.user_name, wa_owner_sessions.user_name),
           is_global_admin = EXCLUDED.is_global_admin OR wa_owner_sessions.is_global_admin,
           expires_at = EXCLUDED.expires_at,
           updated_at = NOW()`,
      [
        clientId,
        phoneKey,
        digits,
        options?.userName ? String(options.userName).slice(0, 180) : null,
        Boolean(options?.isGlobalAdmin),
        expiresAt,
      ]
    );
  } catch (err: any) {
    console.warn('[WA Owner Session] No se pudo persistir en BD:', err?.message);
  }

  return expiresAt;
}

/**
 * Cierra explícitamente la sesión de Modo Dueño para un teléfono/tenant (ej. comando /cliente).
 */
export async function revokeWaOwnerSession(clientId: string, phone: string): Promise<void> {
  clearMemoryWaSession(phone);
  try {
    await ensureWaOwnerSessionsTable();
    const phoneKey = buildPhoneSessionKey(phone);
    await pool.query(
      `DELETE FROM wa_owner_sessions WHERE client_id = $1 AND phone_key = $2`,
      [clientId, phoneKey]
    );
  } catch {}
}

/**
 * Verifica si el teléfono tiene una sesión administrativa vigente (RAM + recuperación automática desde BD).
 */
export async function hasActiveWaOwnerSession(clientId: string, phone: string): Promise<boolean> {
  const digits = normalizePhoneDigits(phone);
  const phoneKey = buildPhoneSessionKey(digits || phone);
  const now = Date.now();

  const memCandidates = [
    digits ? activeWaSessions.get(digits) : undefined,
    phoneKey ? activeWaSessions.get(phoneKey) : undefined,
    activeWaSessions.get(phone),
  ];

  for (const sess of memCandidates) {
    if (sess && sess.clientId === clientId && sess.expiresAt > now) {
      return true;
    }
  }

  if (!phoneKey) return false;

  try {
    await ensureWaOwnerSessionsTable();
    const dbRes = await pool.query(
      `SELECT EXTRACT(EPOCH FROM expires_at) * 1000 AS expires_ms, is_global_admin
       FROM wa_owner_sessions
       WHERE client_id = $1 AND phone_key = $2 AND expires_at > NOW()
       LIMIT 1`,
      [clientId, phoneKey]
    );
    if (dbRes.rows.length > 0) {
      const expiresMs = Number(dbRes.rows[0].expires_ms || 0);
      if (expiresMs > now) {
        setMemoryWaSession(clientId, digits || phoneKey, expiresMs);
        return true;
      }
    }
  } catch (err: any) {
    console.warn('[WA Owner Session] Error leyendo sesión en BD:', err?.message);
  }

  return false;
}

export interface ResolvedWhatsAppOwner {
  isKnownOwnerOrAdmin: boolean;
  isGlobalAdmin: boolean;
  isVerifiedAgentInDb: boolean;
  matchedAgent: MatchedAgentContact | null;
  name: string;
  canonicalPhone: string;
}

/**
 * Resuelve la identidad administrativa de un remitente de WhatsApp combinando:
 * 1) `agent_contacts` (role = admin/gerente o verificado)
 * 2) `clients.owner_phone` (o `owner_phone` de la matriz si es sucursal)
 * 3) `users` (`is_global_admin = TRUE` o rol `admin`/`admin_tenant`/`gerente` en `user_client_roles`)
 */
export async function resolveAuthorizedWhatsAppOwner(
  clientId: string,
  senderPhone: string
): Promise<ResolvedWhatsAppOwner> {
  const digits = normalizePhoneDigits(senderPhone);
  const matchedAgent = await findMatchingAgentByPhone(clientId, senderPhone);

  if (!digits) {
    return {
      isKnownOwnerOrAdmin: Boolean(matchedAgent && matchedAgent.role === 'admin'),
      isGlobalAdmin: false,
      isVerifiedAgentInDb: Boolean(matchedAgent && matchedAgent.role === 'admin' && matchedAgent.is_verified),
      matchedAgent,
      name: matchedAgent?.name || 'Administrador',
      canonicalPhone: senderPhone,
    };
  }

  let isOwnerPhoneMatch = false;
  let ownerMatchName = '';
  let isGlobalAdmin = false;
  let hasAdminUserRole = false;

  try {
    const clientOwnerRes = await pool.query(
      `SELECT c.name, c.contact_name, c.owner_phone, p.owner_phone AS parent_owner_phone
       FROM clients c
       LEFT JOIN clients p ON c.parent_client_id = p.id
       WHERE c.id = $1
       LIMIT 1`,
      [clientId]
    );
    const cRow = clientOwnerRes.rows[0];
    if (cRow) {
      if (
        (cRow.owner_phone && phoneMatchesNormalized(String(cRow.owner_phone), digits)) ||
        (cRow.parent_owner_phone && phoneMatchesNormalized(String(cRow.parent_owner_phone), digits))
      ) {
        isOwnerPhoneMatch = true;
        ownerMatchName = String(cRow.contact_name || cRow.name || 'Dueño');
      }
    }

    const userRes = await pool.query(
      `SELECT u.id, u.full_name, u.username, u.phone, COALESCE(u.is_global_admin, FALSE) AS is_global_admin,
              r.role AS tenant_role
       FROM users u
       LEFT JOIN user_client_roles r ON u.id = r.user_id AND r.client_id = $1
       WHERE COALESCE(u.phone, '') <> ''
         AND (COALESCE(u.is_global_admin, FALSE) = TRUE OR r.client_id = $1)`,
      [clientId]
    );

    for (const u of userRes.rows) {
      if (!phoneMatchesNormalized(String(u.phone || ''), digits)) continue;
      if (u.is_global_admin) {
        isGlobalAdmin = true;
        hasAdminUserRole = true;
        ownerMatchName = String(u.full_name || u.username || ownerMatchName || 'Super Admin');
        break;
      }
      const roleNorm = String(u.tenant_role || '').trim().toLowerCase();
      if (OWNER_ROLES.has(roleNorm)) {
        hasAdminUserRole = true;
        ownerMatchName = String(u.full_name || u.username || ownerMatchName || 'Administrador');
      }
    }
  } catch (err: any) {
    console.warn('[WA Owner Identity] Error verificando propietario/admin en BD:', err?.message);
  }

  const agentRoleNorm = String(matchedAgent?.role || '').trim().toLowerCase();
  const agentIsAdmin = Boolean(matchedAgent && OWNER_ROLES.has(agentRoleNorm));
  const isVerifiedAgentInDb = Boolean(agentIsAdmin && matchedAgent?.is_verified);
  const isKnownOwnerOrAdmin = isVerifiedAgentInDb || isOwnerPhoneMatch || hasAdminUserRole || isGlobalAdmin;

  return {
    isKnownOwnerOrAdmin,
    isGlobalAdmin,
    isVerifiedAgentInDb,
    matchedAgent,
    name: matchedAgent?.name || ownerMatchName || 'Administrador',
    canonicalPhone: matchedAgent?.phone || digits,
  };
}
