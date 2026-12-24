import crypto from 'crypto';
import { pool } from '../database/postgres';

// In-memory cache for active OTPs (code -> { code, expiresAt, userId, clientId, method })
const otpStore = new Map<string, { code: string; expiresAt: number; userId: string; clientId: string; method: string }>();

// Clean up expired OTPs every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of otpStore.entries()) {
    if (value.expiresAt < now) {
      otpStore.delete(key);
    }
  }
}, 5 * 60 * 1000);

export function generate6DigitOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export function generateBackupCodes(): string[] {
  const codes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(code);
  }
  return codes;
}

export function storeOtp(userId: string, clientId: string, method: string, code: string): void {
  const key = `${clientId}:${userId}:${method}`;
  otpStore.set(key, {
    code,
    expiresAt: Date.now() + 10 * 60 * 1000, // Valid for 10 minutes
    userId,
    clientId,
    method
  });
}

export function verifyOtp(userId: string, clientId: string, method: string, inputCode: string): boolean {
  const key = `${clientId}:${userId}:${method}`;
  const record = otpStore.get(key);
  if (!record) return false;
  if (record.expiresAt < Date.now()) {
    otpStore.delete(key);
    return false;
  }
  if (record.code === inputCode.trim()) {
    otpStore.delete(key);
    return true;
  }
  return false;
}

// Base32 helper for TOTP secrets (RFC 4648 / RFC 6238)
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(length = 32): string {
  let secret = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    secret += BASE32_ALPHABET[bytes[i] % 32];
  }
  return secret;
}

function base32Decode(base32: string): Buffer {
  const clean = base32.toUpperCase().replace(/=+$/, '');
  let bits = '';
  for (let i = 0; i < clean.length; i++) {
    const val = BASE32_ALPHABET.indexOf(clean[i]);
    if (val === -1) continue;
    bits += val.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.substring(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

// RFC 6238 TOTP Verification
export function verifyTotp(secret: string, token: string, window = 1): boolean {
  if (!secret || !token || token.trim().length !== 6) return false;
  const key = base32Decode(secret);
  const timeStep = 30;
  const currentTime = Math.floor(Date.now() / 1000);
  const currentCounter = Math.floor(currentTime / timeStep);

  for (let errorWindow = -window; errorWindow <= window; errorWindow++) {
    const counter = currentCounter + errorWindow;
    const buf = Buffer.alloc(8);
    buf.writeBigInt64BE(BigInt(counter), 0);

    const hmac = crypto.createHmac('sha1', key).update(buf).digest();
    const offset = hmac[hmac.length - 1] & 0xf;
    const code =
      ((hmac[offset] & 0x7f) << 24 |
        (hmac[offset + 1] & 0xff) << 16 |
        (hmac[offset + 2] & 0xff) << 8 |
        (hmac[offset + 3] & 0xff)) %
      1000000;

    const formattedCode = code.toString().padStart(6, '0');
    if (formattedCode === token.trim()) {
      return true;
    }
  }
  return false;
}

// Generate OTPauth QR URL for Google Authenticator / Authy / Microsoft Authenticator
export function getTotpUri(label: string, issuer: string, secret: string): string {
  const cleanIssuer = issuer.trim();
  const cleanLabel = label.trim();
  const path = `${encodeURIComponent(cleanIssuer)}:${encodeURIComponent(cleanLabel)}`;
  return `otpauth://totp/${path}?secret=${secret}&issuer=${encodeURIComponent(cleanIssuer)}&algorithm=SHA1&digits=6&period=30`;
}

// Trusted Devices (30-day Remember Device)
export async function createTrustedDevice(clientId: string, userId: string, userAgent?: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
  await pool.query(
    `INSERT INTO trusted_devices (client_id, user_id, device_token, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [clientId, userId, token, userAgent || null, expiresAt]
  );
  return token;
}

export async function isTrustedDevice(clientId: string, userId: string, token: string): Promise<boolean> {
  if (!token || typeof token !== 'string') return false;
  const res = await pool.query(
    `SELECT id FROM trusted_devices 
     WHERE client_id = $1 AND user_id = $2 AND device_token = $3 AND expires_at > NOW()`,
    [clientId, userId, token]
  );
  return res.rows.length > 0;
}

/**
 * Valida un código 2FA (TOTP, OTP email/whatsapp o código de respaldo de un solo uso)
 * en una única ruta compartida entre login web, /auth-fast y WhatsApp Flows.
 */
export async function verifyMfaChallengeCode(params: {
  clientId: string;
  userId: string;
  method?: string;
  code: string;
}): Promise<boolean> {
  const resolvedClientId = params.clientId || 'admin';
  const resolvedUserId = String(params.userId || resolvedClientId);
  const cleanCode = String(params.code || '').trim();
  if (!cleanCode) return false;

  const isUuid = (val: any) =>
    typeof val === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

  const tryTotp = async (): Promise<boolean> => {
    const clientRes = await pool.query(`SELECT mfa_totp_secret FROM clients WHERE id = $1`, [resolvedClientId]);
    let secret = clientRes.rows[0]?.mfa_totp_secret;
    if (!secret && isUuid(resolvedUserId)) {
      const empRes = await pool.query(`SELECT mfa_totp_secret FROM employees WHERE id = $1`, [resolvedUserId]);
      secret = empRes.rows[0]?.mfa_totp_secret;
    }
    if (!secret) {
      const uRes = await pool.query(
        `SELECT mfa_totp_secret FROM users WHERE id::text = $1 OR LOWER(username) = LOWER($1) LIMIT 1`,
        [resolvedUserId]
      );
      secret = uRes.rows[0]?.mfa_totp_secret;
    }
    return Boolean(secret && verifyTotp(secret, cleanCode));
  };

  if (params.method === 'totp') {
    if (await tryTotp()) return true;
  } else if (params.method === 'whatsapp' || params.method === 'email') {
    if (verifyOtp(resolvedUserId, resolvedClientId, params.method, cleanCode)) return true;
  } else {
    // Modo unificado (WhatsApp Flow): acepta TOTP o OTP de correo o código de respaldo
    if (cleanCode.length === 6 && /^\d{6}$/.test(cleanCode)) {
      if (await tryTotp()) return true;
      if (verifyOtp(resolvedUserId, resolvedClientId, 'email', cleanCode)) return true;
    }
  }

  let backupQuery = `SELECT id::text, backup_codes FROM clients WHERE id = $1`;
  const queryParams: any[] = [resolvedClientId];
  if (isUuid(resolvedUserId)) {
    backupQuery += ` UNION SELECT id::text, backup_codes FROM employees WHERE id = $2`;
    queryParams.push(resolvedUserId);
  } else {
    backupQuery += ` UNION SELECT id::text, backup_codes FROM users WHERE LOWER(username) = LOWER($2)`;
    queryParams.push(resolvedUserId);
  }

  const resCheck = await pool.query(backupQuery, queryParams);
  if (resCheck.rows.length > 0) {
    const upperCode = cleanCode.toUpperCase();
    for (const row of resCheck.rows) {
      const rawCodes = row.backup_codes || [];
      const backupList = Array.isArray(rawCodes) ? rawCodes : JSON.parse(rawCodes || '[]');
      const codeIndex = backupList.indexOf(upperCode);
      if (codeIndex !== -1) {
        backupList.splice(codeIndex, 1);
        await pool.query(`UPDATE clients SET backup_codes = $1 WHERE id = $2`, [JSON.stringify(backupList), resolvedClientId]);
        if (isUuid(resolvedUserId)) {
          await pool.query(`UPDATE employees SET backup_codes = $1 WHERE id = $2`, [JSON.stringify(backupList), resolvedUserId]);
          await pool.query(`UPDATE users SET backup_codes = $1 WHERE id::text = $2`, [JSON.stringify(backupList), resolvedUserId]);
        } else {
          await pool.query(`UPDATE users SET backup_codes = $1 WHERE LOWER(username) = LOWER($2)`, [JSON.stringify(backupList), resolvedUserId]);
        }
        return true;
      }
    }
  }

  return false;
}
