import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { pool } from '../database/postgres';
import { JWT_SECRET } from '../routes/shared';

export interface TutorialAuthPayload {
  email: string;
  password: string;
  displayName?: string;
  progress?: Record<string, unknown>;
  sandboxState?: Record<string, unknown>;
}

export interface TutorialTokenClaims {
  scope: 'tutorial';
  ownerKey: string;
  email: string;
  displayName?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function signTutorialToken(claims: TutorialTokenClaims): string {
  return jwt.sign(claims, JWT_SECRET, { expiresIn: '30d' });
}

export function resolveTutorialActorFromAuthHeader(
  authHeader?: string
): { ownerKey: string; email?: string; displayName?: string } | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as Record<string, unknown>;
    if (decoded?.scope === 'tutorial' && typeof decoded.ownerKey === 'string') {
      return {
        ownerKey: decoded.ownerKey,
        email: typeof decoded.email === 'string' ? decoded.email : undefined,
        displayName: typeof decoded.displayName === 'string' ? decoded.displayName : undefined,
      };
    }
    const erpClientId = String(decoded?.clientId || decoded?.id || '').trim();
    const erpActorId = String(decoded?.employeeId || decoded?.userId || decoded?.id || '').trim();
    if (erpClientId || erpActorId) {
      return {
        ownerKey: `erp:${erpClientId || 'root'}:${erpActorId || 'owner'}`,
        displayName: typeof decoded?.username === 'string' ? decoded.username : 'Usuario Frant',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function authenticateOrRegisterTutorialProfile(payload: TutorialAuthPayload) {
  const email = String(payload.email || '').trim().toLowerCase();
  const password = String(payload.password || '');
  const displayName = String(payload.displayName || '').trim() || email.split('@')[0] || 'Aprendiz Frant';

  if (!EMAIL_RE.test(email)) {
    throw new Error('Ingresa un correo electrónico válido.');
  }
  if (password.length < 4) {
    throw new Error('La contraseña debe tener al menos 4 caracteres.');
  }

  const ownerKey = `email:${email}`;
  const existing = await pool.query(
    `SELECT owner_key, email, password_hash, display_name, progress_json, sandbox_state_json
     FROM tutorial_workspaces
     WHERE owner_key = $1 OR LOWER(COALESCE(email, '')) = $2
     LIMIT 1`,
    [ownerKey, email]
  );

  if (existing.rows.length > 0) {
    const row = existing.rows[0];
    const valid = row.password_hash ? await bcrypt.compare(password, row.password_hash) : false;
    if (!valid) {
      throw new Error('Correo ya registrado en el tutorial con otra contraseña.');
    }

    const token = signTutorialToken({
      scope: 'tutorial',
      ownerKey: row.owner_key,
      email,
      displayName: row.display_name || displayName,
    });

    return {
      isNewAccount: false,
      token,
      email,
      displayName: row.display_name || displayName,
      progress: row.progress_json || {},
      sandboxState: row.sandbox_state_json || {},
    };
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const progressObj = payload.progress && typeof payload.progress === 'object' ? payload.progress : {};
  const sandboxObj = payload.sandboxState && typeof payload.sandboxState === 'object' ? payload.sandboxState : {};

  await pool.query(
    `INSERT INTO tutorial_workspaces (
       owner_key, email, password_hash, display_name, progress_json, sandbox_state_json
     ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)`,
    [ownerKey, email, passwordHash, displayName, JSON.stringify(progressObj), JSON.stringify(sandboxObj)]
  );

  const token = signTutorialToken({
    scope: 'tutorial',
    ownerKey,
    email,
    displayName,
  });

  return {
    isNewAccount: true,
    token,
    email,
    displayName,
    progress: progressObj,
    sandboxState: sandboxObj,
  };
}

export async function getTutorialWorkspaceByOwner(ownerKey: string) {
  const res = await pool.query(
    `SELECT owner_key, email, display_name, progress_json, sandbox_state_json, updated_at
     FROM tutorial_workspaces
     WHERE owner_key = $1
     LIMIT 1`,
    [ownerKey]
  );

  if (res.rows.length === 0) {
    return null;
  }
  const row = res.rows[0];
  return {
    ownerKey: row.owner_key,
    email: row.email,
    displayName: row.display_name,
    progress: row.progress_json || {},
    sandboxState: row.sandbox_state_json || {},
    updatedAt: row.updated_at,
  };
}

export async function upsertTutorialWorkspace(params: {
  ownerKey: string;
  email?: string;
  displayName?: string;
  progress?: Record<string, unknown>;
  sandboxState?: Record<string, unknown>;
}) {
  const progressObj = params.progress && typeof params.progress === 'object' ? params.progress : {};
  const sandboxObj = params.sandboxState && typeof params.sandboxState === 'object' ? params.sandboxState : {};

  const res = await pool.query(
    `INSERT INTO tutorial_workspaces (
       owner_key, email, display_name, progress_json, sandbox_state_json, updated_at
     ) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, CURRENT_TIMESTAMP)
     ON CONFLICT (owner_key) DO UPDATE SET
       progress_json = COALESCE(EXCLUDED.progress_json, tutorial_workspaces.progress_json),
       sandbox_state_json = COALESCE(EXCLUDED.sandbox_state_json, tutorial_workspaces.sandbox_state_json),
       display_name = COALESCE(EXCLUDED.display_name, tutorial_workspaces.display_name),
       updated_at = CURRENT_TIMESTAMP
     RETURNING owner_key, email, display_name, progress_json, sandbox_state_json, updated_at`,
    [
      params.ownerKey,
      params.email || null,
      params.displayName || null,
      JSON.stringify(progressObj),
      JSON.stringify(sandboxObj),
    ]
  );

  const row = res.rows[0];
  return {
    ownerKey: row.owner_key,
    email: row.email,
    displayName: row.display_name,
    progress: row.progress_json || {},
    sandboxState: row.sandbox_state_json || {},
    updatedAt: row.updated_at,
  };
}
