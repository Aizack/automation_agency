/**
 * Utilidades para hashing y verificación de contraseñas con bcrypt + Salt & Pepper.
 * - Cada contraseña usa su propio Salt aleatorio de bcrypt (12 rounds).
 * - Cuando `PASSWORD_PEPPER` está configurado en el .env del servidor, aplica
 *   HMAC-SHA256(plainPassword, PASSWORD_PEPPER) antes de bcrypt y prefija el hash con `p2:`.
 * - Mantiene 100% retrocompatibilidad con hashes bcrypt previos (`$2b$` / `$2a$`) y
 *   permite migración transparente al iniciar sesión (`isHashedPassword`).
 */

import bcrypt from 'bcrypt';
import crypto from 'crypto';

const SALT_ROUNDS = 12;
const PEPPER_PREFIX = 'p2:';

function getPepper(): string {
  return (process.env.PASSWORD_PEPPER || '').trim();
}

function applyPepper(plainPassword: string, pepper: string): string {
  return crypto.createHmac('sha256', pepper).update(plainPassword, 'utf8').digest('base64');
}

/**
 * Genera un hash seguro de una contraseña (bcrypt con Salt único + Pepper si está activo).
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  const pepper = getPepper();
  if (pepper) {
    const peppered = applyPepper(plainPassword, pepper);
    const hash = await bcrypt.hash(peppered, SALT_ROUNDS);
    return `${PEPPER_PREFIX}${hash}`;
  }
  return bcrypt.hash(plainPassword, SALT_ROUNDS);
}

/**
 * Verifica una contraseña contra un hash almacenado (soporta p2: Salt+Pepper, bcrypt clásico y legado).
 */
export async function verifyPassword(
  plainPassword: string,
  storedHash: string
): Promise<boolean> {
  if (!storedHash || typeof storedHash !== 'string') return false;

  // Esquema v2: Salt (bcrypt) + Pepper (HMAC-SHA256 con secreto en servidor)
  if (storedHash.startsWith(PEPPER_PREFIX)) {
    const pepper = getPepper();
    if (!pepper) {
      console.error('[Security] Hash con Pepper detectado pero PASSWORD_PEPPER no está configurado.');
      return false;
    }
    const rawBcrypt = storedHash.slice(PEPPER_PREFIX.length);
    return bcrypt.compare(applyPepper(plainPassword, pepper), rawBcrypt);
  }

  // Esquema v1: bcrypt estándar con Salt único
  const isBcryptHash = storedHash.startsWith('$2b$') || storedHash.startsWith('$2a$');
  if (isBcryptHash) {
    return bcrypt.compare(plainPassword, storedHash);
  }

  // Fallback legado (comparación en tiempo constante)
  const a = Buffer.from(plainPassword, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Indica si una contraseña ya cumple con el esquema más fuerte activo.
 * Si PASSWORD_PEPPER está configurado y el hash es bcrypt v1, devuelve false para
 * que el login lo re-hashee automáticamente a Salt + Pepper sin fricción.
 */
export function isHashedPassword(storedValue: string): boolean {
  if (!storedValue) return false;
  if (getPepper()) {
    return storedValue.startsWith(PEPPER_PREFIX);
  }
  return storedValue.startsWith('$2b$') || storedValue.startsWith('$2a$');
}
