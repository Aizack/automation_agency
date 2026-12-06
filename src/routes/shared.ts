import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { Request } from 'express';
import { pool } from '../database/postgres';

export const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_fallback_key_123';

export const COUNTRY_PREFIX_MAP: Record<string, string> = {
  'colombia': '57',
  'méxico': '52',
  'mexico': '52',
  'estados unidos / canadá': '1',
  'estados unidos': '1',
  'ee.uu.': '1',
  'españa': '34',
  'argentina': '54',
  'chile': '56',
  'perú': '51',
  'peru': '51',
  'ecuador': '593',
  'venezuela': '58',
  'bolivia': '591',
  'guatemala': '502',
  'costa rica': '506',
  'panamá': '507',
  'panama': '507',
  'uruguay': '598',
  'paraguay': '595',
  'brasil': '55',
};

export const upload = multer({ storage: multer.memoryStorage() });

export const mediaDir = path.join(process.cwd(), 'media', 'clients');
if (!fs.existsSync(mediaDir)) {
  fs.mkdirSync(mediaDir, { recursive: true });
}

export const uploadsDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

/**
 * Registra o actualiza la sesión activa única en la base de datos PostgreSQL.
 * Cualquier sesión previa activa en otro dispositivo para este usuario quedará desautorizada.
 */
export const registerActiveSession = async (
  userType: 'client' | 'user' | 'employee',
  userId: string,
  clientId: string,
  sessionId: string,
  req: Request
) => {
  try {
    const rawIp = ((req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '')
      .split(',')[0]
      .trim();
    const userAgent = req.headers['user-agent'] || '';
    await pool.query(
      `INSERT INTO active_user_sessions (user_type, user_id, client_id, session_id, ip_address, user_agent, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
       ON CONFLICT (user_type, user_id) DO UPDATE SET
         client_id = EXCLUDED.client_id,
         session_id = EXCLUDED.session_id,
         ip_address = EXCLUDED.ip_address,
         user_agent = EXCLUDED.user_agent,
         updated_at = CURRENT_TIMESTAMP`,
      [userType, userId, clientId, sessionId, rawIp, userAgent]
    );
  } catch (err) {
    console.error('[Session Security] Error registrando sesión activa:', err);
  }
};

export const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export function getLocalDateParts(date: Date, timeZone = 'America/Bogota') {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(date)) parts[p.type] = p.value;
  const dayMap: Record<string, (typeof WEEKDAY_KEYS)[number]> = {
    Sun: 'sun', Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat',
  };
  return {
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
    minutesOfDay: parseInt(parts.hour || '0', 10) * 60 + parseInt(parts.minute || '0', 10),
    dayKey: dayMap[parts.weekday] || 'mon',
  };
}

export function parseHmToMinutes(hm?: string | null): number | null {
  if (!hm || typeof hm !== 'string') return null;
  const m = hm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

export const resolveProductClientId = (clientId: string | string[] | undefined): string => {
  const strId = Array.isArray(clientId) ? clientId[0] : (clientId || '');
  if (!strId || strId === 'undefined' || strId === 'admin') {
    return 'client_test_optica';
  }
  return strId;
};
