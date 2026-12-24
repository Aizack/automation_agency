import crypto from 'crypto';
import { pool } from '../database/postgres';
import { hashPassword, isHashedPassword, verifyPassword } from '../utils/passwordUtils';
import { normalizeRoleKey, isAccountantRole } from '../config/rolePermissions';
import { fetchWithTimeout } from '../utils/withTimeout';
import { generate6DigitOtp, storeOtp, verifyMfaChallengeCode } from './mfaService';
import { sendEmailOtp } from './emailService';
import {
  findMatchingAgentByPhone,
  normalizePhoneDigits,
} from './humanTakeoverContextService';
import { grantWaOwnerSession } from './whatsappOwnerSessionService';
import {
  decryptWhatsAppFlowRequest,
  encryptWhatsAppFlowResponse,
  ensurePhoneFlowEncryptionKeyRegistered,
  ensurePlatformFlowKeyPair,
} from './whatsappFlowCryptoService';

const OWNER_ALLOWED_ROLES = new Set(['admin', 'admin_tenant', 'tenant_admin', 'gerente']);
const OWNER_FLOW_VERSION = 'v3_embedded_email_btn';

export const OWNER_LOGIN_INTENT_REGEX =
  /^(?:\/(?:admin|dueno|due[nñ]o)|modo\s+(?:due[nñ]o|admin(?:istrador)?|jefe)|login\s+(?:due[nñ]o|admin)|acceso\s+(?:admin|due[nñ]o)|entrar\s+(?:a\s+)?modo\s+(?:due[nñ]o|admin)|iniciar\s+sesi[oó]n\s+(?:como\s+)?admin)\b|(?:^|\b)(?:yo\s+)?soy\s+(?:el\s+|la\s+|tu\s+)?(?:admin(?:istrador)?|due[nñ]o|creador|jefe)\b/i;

export const OWNER_PRIVATE_METRIC_REGEX =
  /(?:^|\b)(?:cu[aá]nto\s+vend[ií](?:\s+hoy)?|mis\s+ventas\s+(?:de\s+hoy|hoy)?|resumen\s+(?:gerencial|del\s+negocio|de\s+hoy|global|saas)|arqueo\s+de\s+caja|c[oó]mo\s+(?:va|est[aá])\s+(?:la\s+caja|mi\s+negocio|el\s+d[ií]a|la\s+plataforma)|facturas\s+dian\s+(?:de\s+hoy|transmitidas)|solicitudes\s+ia|reporte\s+(?:del\s+d[ií]a|gerencial)|estado\s+de\s+(?:tiendas|tenants))\b/i;

export function isOwnerLoginIntent(text: string): boolean {
  const clean = String(text || '').trim();
  if (!clean || clean.length > 140) return false;
  return OWNER_LOGIN_INTENT_REGEX.test(clean) || OWNER_PRIVATE_METRIC_REGEX.test(clean);
}

const OWNER_CLIENT_TEST_CMD_REGEX = /^(?:\/cliente|\/test)(?:\s|[.!?])*$/i;
const OWNER_LOGOUT_SLASH_CMD_REGEX =
  /^(?:\/salir|\/logout|\/cerrar(?:[-_\s]?sesi[oó]n)?|\/desconectar)(?:\s|[.!?])*$/i;
const OWNER_LOGOUT_NATURAL_REGEX =
  /^(?:(?:por\s+favor\s+|quiero\s+|necesito\s+)?(?:cerrar|terminar|finalizar|acabar|salir\s+de)\s+(?:la\s+|mi\s+)?(?:sesi[oó]n(?:\s+(?:de\s+)?(?:admin(?:istrador)?|due[nñ]o))?|modo\s+(?:due[nñ]o|admin(?:istrador)?))|(?:cierra|termina|finaliza)\s+(?:la\s+|mi\s+)?sesi[oó]n(?:\s+(?:de\s+)?(?:admin(?:istrador)?|due[nñ]o))?|desconectar(?:me)?(?:\s+de\s+(?:admin|modo\s+due[nñ]o))?)[.!]*$/i;

export function isOwnerLogoutIntent(text: string): 'logout' | 'client_test' | null {
  const clean = String(text || '').trim();
  if (!clean || clean.length > 80) return null;
  if (OWNER_CLIENT_TEST_CMD_REGEX.test(clean)) return 'client_test';
  if (OWNER_LOGOUT_SLASH_CMD_REGEX.test(clean)) return 'logout';
  if (clean.includes('?') || clean.includes('¿')) return null;
  if (OWNER_LOGOUT_NATURAL_REGEX.test(clean)) return 'logout';
  return null;
}

/**
 * Definición oficial WhatsApp Flow v6.2 + Data Exchange 3.0 cifrado:
 * 1) OWNER_LOGIN: usuario y contraseña (input-type: password enviado por endpoint cifrado RSA+AES).
 * 2) OWNER_MFA: código TOTP / Email OTP / respaldo cuando la cuenta tiene 2FA activo.
 * 3) SUCCESS: pantalla terminal cuando cierra el Flow.
 */
export function buildOwnerLoginFlowDefinition() {
  return {
    version: '6.2',
    data_api_version: '3.0',
    routing_model: {
      OWNER_LOGIN: ['OWNER_MFA', 'SUCCESS'],
      OWNER_MFA: ['SUCCESS'],
      SUCCESS: [],
    },
    screens: [
      {
        id: 'OWNER_LOGIN',
        title: 'Modo Dueño — Frant ERP',
        data: {
          status_banner: {
            type: 'string',
            __example__: 'Ingresa tu usuario y contraseña de administrador del ERP.',
          },
        },
        layout: {
          type: 'SingleColumnLayout',
          children: [
            {
              type: 'TextHeading',
              text: 'Acceso Seguro para Administradores',
            },
            {
              type: 'TextBody',
              text: '${data.status_banner}',
            },
            {
              type: 'TextInput',
              name: 'username',
              label: 'Usuario administrador',
              'input-type': 'text',
              required: true,
            },
            {
              type: 'TextInput',
              name: 'password',
              label: 'Contraseña',
              'input-type': 'password',
              required: true,
            },
            {
              type: 'Footer',
              label: 'Continuar',
              'on-click-action': {
                name: 'data_exchange',
                payload: {
                  step: 'login',
                  username: '${form.username}',
                  password: '${form.password}',
                },
              },
            },
          ],
        },
      },
      {
        id: 'OWNER_MFA',
        title: 'Verificación en 2 Pasos',
        data: {
          challenge_id: {
            type: 'string',
            __example__: 'chk_demo_123456',
          },
          mfa_banner: {
            type: 'string',
            __example__: 'Ingresa el código de 6 dígitos de tu app Authenticator o un código de respaldo.',
          },
          has_email: {
            type: 'boolean',
            __example__: true,
          },
        },
        layout: {
          type: 'SingleColumnLayout',
          children: [
            {
              type: 'TextHeading',
              text: 'Segundo Factor (MFA)',
            },
            {
              type: 'TextBody',
              text: '${data.mfa_banner}',
            },
            {
              type: 'TextInput',
              name: 'mfa_code',
              label: 'Código 2FA / Respaldo',
              'input-type': 'text',
              required: false,
            },
            {
              type: 'If',
              condition: '${data.has_email}',
              then: [
                {
                  type: 'EmbeddedLink',
                  text: '✉️ Enviar código OTP a mi correo',
                  'on-click-action': {
                    name: 'data_exchange',
                    payload: {
                      step: 'mfa_send_email',
                      challenge_id: '${data.challenge_id}',
                    },
                  },
                },
              ],
            },
            {
              type: 'Footer',
              label: 'Verificar y Activar',
              'on-click-action': {
                name: 'data_exchange',
                payload: {
                  step: 'mfa',
                  challenge_id: '${data.challenge_id}',
                  mfa_code: '${form.mfa_code}',
                },
              },
            },
          ],
        },
      },
      {
        id: 'SUCCESS',
        title: 'Modo Dueño Activado',
        terminal: true,
        success: true,
        layout: {
          type: 'SingleColumnLayout',
          children: [
            {
              type: 'TextHeading',
              text: 'Acceso Autorizado',
            },
            {
              type: 'TextBody',
              text: 'Tu sesión segura de Modo Dueño quedó activa. Ya puedes volver al chat.',
            },
          ],
        },
      },
    ],
  };
}

let flowSchemaReady = false;
async function ensureFlowSchema(): Promise<void> {
  if (flowSchemaReady) return;
  await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_login_flow_id VARCHAR(100);`);
  await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_login_flow_version VARCHAR(40);`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS wa_flow_sessions (
      flow_token VARCHAR(160) PRIMARY KEY,
      client_id VARCHAR(120) NOT NULL,
      sender_phone VARCHAR(64) NOT NULL,
      challenge_id VARCHAR(80),
      pending_user_id VARCHAR(120),
      pending_authorized_name VARCHAR(200),
      pending_store_name VARCHAR(200),
      pending_user_email VARCHAR(200),
      pending_is_global_admin BOOLEAN NOT NULL DEFAULT FALSE,
      pending_mfa_methods JSONB DEFAULT '[]'::jsonb,
      verified_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  flowSchemaReady = true;
}

/**
 * Activa el contacto como administrador verificado en BD y concede sesión persistente en Modo Dueño.
 */
export async function activateVerifiedWhatsAppOwner(params: {
  clientId: string;
  senderPhone: string;
  authorizedName: string;
  isGlobalAdmin?: boolean;
}): Promise<void> {
  const senderDigits = normalizePhoneDigits(params.senderPhone) || params.senderPhone;
  const existingAgent = await findMatchingAgentByPhone(params.clientId, senderDigits);

  if (existingAgent) {
    await pool.query(
      `UPDATE agent_contacts
       SET is_verified = TRUE, role = 'admin', phone = $1, name = $2
       WHERE id = $3 AND client_id = $4`,
      [senderDigits, params.authorizedName || existingAgent.name, existingAgent.id, params.clientId]
    );
  } else {
    await pool.query(
      `INSERT INTO agent_contacts (client_id, name, phone, priority, status, department, is_verified, role)
       VALUES ($1, $2, $3, 0, 'online', 'administrador', TRUE, 'admin')
       ON CONFLICT (client_id, phone) DO UPDATE
       SET name = EXCLUDED.name, is_verified = TRUE, role = 'admin'`,
      [params.clientId, params.authorizedName, senderDigits]
    );
  }

  await grantWaOwnerSession(params.clientId, senderDigits, {
    userName: params.authorizedName,
    isGlobalAdmin: Boolean(params.isGlobalAdmin),
  });
}

function resolveAvailableMfaMethods(
  rawMethods: any,
  totpSecret?: string | null,
  email?: string | null
): Array<'totp' | 'email'> {
  const parsed = Array.isArray(rawMethods)
    ? rawMethods
    : typeof rawMethods === 'string'
      ? (() => {
          try {
            return JSON.parse(rawMethods || '[]');
          } catch {
            return [];
          }
        })()
      : [];

  const filtered = parsed
    .map((m: any) => String(m || '').trim().toLowerCase())
    .filter((m: string): m is 'totp' | 'email' => m === 'totp' || m === 'email');

  if (filtered.length > 0) return Array.from(new Set(filtered));
  const inferred: Array<'totp' | 'email'> = [];
  if (totpSecret) inferred.push('totp');
  if (email) inferred.push('email');
  return inferred;
}

/**
 * Crea/actualiza y publica el WhatsApp Flow cifrado de Login + MFA en la WABA del tenant.
 */
export async function ensurePublishedOwnerFlowId(
  clientId: string,
  wabaId: string,
  accessToken: string,
  existingFlowId?: string | null,
  phoneNumberId?: string | null,
  existingFlowVersion?: string | null
): Promise<string | null> {
  if (process.env.FRANT_OWNER_LOGIN_FLOW_ID) {
    return process.env.FRANT_OWNER_LOGIN_FLOW_ID;
  }
  if (!wabaId || !accessToken) return null;

  await ensureFlowSchema();
  if (phoneNumberId) {
    await ensurePhoneFlowEncryptionKeyRegistered(phoneNumberId, accessToken);
  }

  if (existingFlowId && existingFlowVersion === OWNER_FLOW_VERSION) {
    return existingFlowId;
  }

  const baseUrl = (process.env.APP_URL || 'https://frant.app').replace(/\/$/, '');
  const endpointUri = `${baseUrl}/api/v1/meta/flow-endpoint`;

  try {
    const safeClient = clientId.replace(/[^a-zA-Z0-9_]/g, '_');
    const createRes = await fetchWithTimeout(
      `https://graph.facebook.com/v20.0/${wabaId}/flows`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: `frant_owner_auth_${safeClient}_${Date.now()}`.slice(0, 80),
          categories: ['OTHER'],
          endpoint_uri: endpointUri,
        }),
      },
      10000
    );
    const createJson: any = await createRes.json().catch(() => ({}));
    const flowId = createJson?.id ? String(createJson.id) : '';
    if (!createRes.ok || !flowId) {
      console.warn('[WA Owner Flow] No se pudo crear Flow cifrado en Meta:', createJson?.error?.message || createJson);
      return null;
    }

    const flowJsonBlob = new Blob([JSON.stringify(buildOwnerLoginFlowDefinition())], {
      type: 'application/json',
    });
    const formData = new FormData();
    formData.append('name', 'flow.json');
    formData.append('asset_type', 'FLOW_JSON');
    formData.append('file', flowJsonBlob, 'flow.json');

    const assetRes = await fetchWithTimeout(
      `https://graph.facebook.com/v20.0/${flowId}/assets`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formData,
      },
      10000
    );
    const assetJson: any = await assetRes.json().catch(() => ({}));
    if (!assetRes.ok || (Array.isArray(assetJson?.validation_errors) && assetJson.validation_errors.length > 0)) {
      console.warn('[WA Owner Flow] Error o validación al subir flow.json:', JSON.stringify(assetJson));
      if (!assetRes.ok) return null;
    }

    const pubRes = await fetchWithTimeout(
      `https://graph.facebook.com/v20.0/${flowId}/publish`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      10000
    );
    if (!pubRes.ok) {
      const pubErr: any = await pubRes.json().catch(() => ({}));
      console.warn('[WA Owner Flow] Flow quedó en draft (no publicado):', pubErr?.error?.message || pubErr);
      return null;
    }

    await pool.query(
      `UPDATE clients SET wa_login_flow_id = $1, wa_login_flow_version = $2 WHERE id = $3`,
      [flowId, OWNER_FLOW_VERSION, clientId]
    );
    console.log(`[WA Owner Flow] ✅ Flow cifrado publicado para ${clientId}: ${flowId}`);
    return flowId;
  } catch (err: any) {
    console.warn('[WA Owner Flow] Excepción aprovisionando Flow cifrado:', err?.message);
    return null;
  }
}

/**
 * Envía el formulario nativo de WhatsApp Flow para Modo Dueño (con fallback seguro a `/auth-fast`).
 */
export async function dispatchOwnerLoginPrompt(
  clientId: string,
  senderPhone: string,
  introText: string
): Promise<{ sentNativeFlow: boolean; fallbackText: string }> {
  const senderDigits = normalizePhoneDigits(senderPhone) || senderPhone;
  const baseUrl = (process.env.APP_URL || 'https://frant.app').replace(/\/$/, '');
  const fastAuthLink = `${baseUrl}/auth-fast?phone=${encodeURIComponent(senderDigits)}&clientId=${encodeURIComponent(clientId)}`;
  const fallbackText = `${introText}\n\n🔗 Toca este enlace rápido para autenticarte con tu usuario y clave de administrador:\n${fastAuthLink}`;

  try {
    await ensureFlowSchema();
    const res = await pool.query(
      `SELECT c.name, c.meta_phone_number_id, c.meta_wa_token, c.meta_waba_id,
              c.wa_login_flow_id, c.wa_login_flow_version,
              p.meta_phone_number_id AS p_phone_id, p.meta_wa_token AS p_token, p.meta_waba_id AS p_waba_id
       FROM clients c
       LEFT JOIN clients p ON c.parent_client_id = p.id
       WHERE c.id = $1
       LIMIT 1`,
      [clientId]
    );
    const row = res.rows[0];
    const phoneNumberId = String(row?.meta_phone_number_id || row?.p_phone_id || process.env.META_PHONE_NUMBER_ID || '');
    const accessToken = String(row?.meta_wa_token || row?.p_token || process.env.META_WA_TOKEN || '');
    const wabaId = String(row?.meta_waba_id || row?.p_waba_id || '');

    if (!phoneNumberId || !accessToken || !/^\d+$/.test(senderDigits)) {
      return { sentNativeFlow: false, fallbackText };
    }

    const flowId = await ensurePublishedOwnerFlowId(
      clientId,
      wabaId,
      accessToken,
      row?.wa_login_flow_id,
      phoneNumberId,
      row?.wa_login_flow_version
    );
    if (!flowId) {
      return { sentNativeFlow: false, fallbackText };
    }

    const flowToken = `owner_${clientId}_${senderDigits}_${crypto.randomBytes(6).toString('hex')}`;
    await pool.query(
      `INSERT INTO wa_flow_sessions (flow_token, client_id, sender_phone, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '20 minutes')`,
      [flowToken, clientId, senderDigits]
    );

    const sendRes = await fetchWithTimeout(
      `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: senderDigits,
          type: 'interactive',
          interactive: {
            type: 'flow',
            header: { type: 'text', text: `Modo Dueño · ${row?.name || 'Frant ERP'}`.slice(0, 60) },
            body: { text: introText.slice(0, 1024) },
            footer: { text: 'Acceso cifrado E2E · Solo administrador' },
            action: {
              name: 'flow',
              parameters: {
                flow_message_version: '3',
                flow_token: flowToken,
                flow_id: flowId,
                flow_cta: 'Iniciar Sesión Segura',
                flow_action: 'navigate',
                flow_action_payload: {
                  screen: 'OWNER_LOGIN',
                  data: {
                    status_banner: `Ingresa usuario y contraseña de ${row?.name || 'Frant ERP'}.`,
                  },
                },
              },
            },
          },
        }),
      },
      10000
    );

    if (!sendRes.ok) {
      const errData: any = await sendRes.json().catch(() => ({}));
      console.warn('[WA Owner Flow] Meta rechazó envío de Flow interactivo:', errData?.error?.message || errData);
      return { sentNativeFlow: false, fallbackText };
    }

    return { sentNativeFlow: true, fallbackText };
  } catch (err: any) {
    console.warn('[WA Owner Flow] Error enviando prompt de login:', err?.message);
    return { sentNativeFlow: false, fallbackText };
  }
}

export interface VerifiedWhatsAppOwnerResult {
  authorized: boolean;
  clientId: string;
  userId: string;
  resolvedType: 'client' | 'user';
  storeName: string;
  authorizedName: string;
  userEmail: string | null;
  isGlobalAdmin: boolean;
  mfaEnabled: boolean;
  mfaMethods: Array<'totp' | 'email'>;
}

/**
 * Fuente única de verdad para validar credenciales y estado MFA de Modo Dueño
 * (compartida por WhatsApp Flow Endpoint cifrado y /auth-fast).
 */
export async function verifyWhatsAppOwnerCredentials(params: {
  clientId?: string;
  username: string;
  password: string;
}): Promise<VerifiedWhatsAppOwnerResult | null> {
  const rawUser = String(params.username || '').trim().toLowerCase();
  const cleanUser = rawUser.replace(/^@/, '');
  const password = String(params.password || '');
  if (!cleanUser || !password) return null;

  // 1. Verificar contra usuarios con rol admin/gerente en `users` + `user_client_roles` primero si pide un cliente concreto o superadmin
  const userQuery = params.clientId
    ? `SELECT u.id, u.username, u.password_hash, u.full_name, u.email,
              COALESCE(u.is_global_admin, FALSE) AS is_global_admin,
              COALESCE(u.mfa_enabled, FALSE) AS mfa_enabled,
              COALESCE(u.mfa_methods, '[]'::jsonb) AS mfa_methods,
              u.mfa_totp_secret,
              r.client_id, r.role AS tenant_role, c.name AS client_name
       FROM users u
       LEFT JOIN user_client_roles r ON u.id = r.user_id AND r.client_id = $1
       JOIN clients c ON c.id = COALESCE(r.client_id, $1)
       WHERE (LOWER(REPLACE(u.username, '@', '')) = $2 OR LOWER(u.username) = $3)
         AND (COALESCE(u.is_global_admin, FALSE) = TRUE OR r.client_id = $1)
       ORDER BY (u.username = $3) DESC, (COALESCE(u.is_global_admin, FALSE)) DESC
       LIMIT 1`
    : `SELECT u.id, u.username, u.password_hash, u.full_name, u.email,
              COALESCE(u.is_global_admin, FALSE) AS is_global_admin,
              COALESCE(u.mfa_enabled, FALSE) AS mfa_enabled,
              COALESCE(u.mfa_methods, '[]'::jsonb) AS mfa_methods,
              u.mfa_totp_secret,
              r.client_id, r.role AS tenant_role, c.name AS client_name
       FROM users u
       INNER JOIN user_client_roles r ON u.id = r.user_id
       INNER JOIN clients c ON r.client_id = c.id
       WHERE LOWER(REPLACE(u.username, '@', '')) = $1 OR LOWER(u.username) = $2
       ORDER BY COALESCE(u.is_global_admin, FALSE) DESC
       LIMIT 1`;
  const userParams = params.clientId
    ? [params.clientId, cleanUser, rawUser]
    : [cleanUser, rawUser];
  const userRes = await pool.query(userQuery, userParams);

  if (userRes.rows.length > 0) {
    const u = userRes.rows[0];
    const roleKey = normalizeRoleKey(u.tenant_role);
    const isAdminRole =
      Boolean(u.is_global_admin) ||
      (!isAccountantRole(roleKey) && OWNER_ALLOWED_ROLES.has(roleKey));

    if (isAdminRole && u.password_hash && (await verifyPassword(password, u.password_hash))) {
      if (!isHashedPassword(u.password_hash)) {
        hashPassword(password)
          .then((h) => pool.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [h, u.id]))
          .catch(() => {});
      }
      const targetClientId = String(u.client_id || params.clientId || 'admin');
      const mfaMethods = resolveAvailableMfaMethods(u.mfa_methods, u.mfa_totp_secret, u.email);
      return {
        authorized: true,
        clientId: targetClientId,
        userId: String(u.id),
        resolvedType: 'user',
        storeName: String(u.client_name || 'tu negocio'),
        authorizedName: String(u.full_name || u.username),
        userEmail: u.email ? String(u.email) : null,
        isGlobalAdmin: Boolean(u.is_global_admin),
        mfaEnabled: Boolean(u.mfa_enabled) && mfaMethods.length > 0,
        mfaMethods,
      };
    }
  }

  // 2. Verificar contra `clients` (dueño directo de tienda)
  const clientQuery = params.clientId
    ? `SELECT id, name, username, password, contact_name, email,
              COALESCE(mfa_enabled, FALSE) AS mfa_enabled,
              COALESCE(mfa_methods, '[]'::jsonb) AS mfa_methods,
              mfa_totp_secret
       FROM clients
       WHERE id = $1 AND (LOWER(REPLACE(COALESCE(username, ''), '@', '')) = $2 OR LOWER(COALESCE(username, '')) = $3)
       LIMIT 1`
    : `SELECT id, name, username, password, contact_name, email,
              COALESCE(mfa_enabled, FALSE) AS mfa_enabled,
              COALESCE(mfa_methods, '[]'::jsonb) AS mfa_methods,
              mfa_totp_secret
       FROM clients
       WHERE LOWER(REPLACE(COALESCE(username, ''), '@', '')) = $1 OR LOWER(COALESCE(username, '')) = $2
       LIMIT 1`;
  const clientParams = params.clientId
    ? [params.clientId, cleanUser, rawUser]
    : [cleanUser, rawUser];
  const clientRes = await pool.query(clientQuery, clientParams);

  if (clientRes.rows.length > 0) {
    const c = clientRes.rows[0];
    if (c.password && (await verifyPassword(password, c.password))) {
      if (!isHashedPassword(c.password)) {
        hashPassword(password)
          .then((h) => pool.query(`UPDATE clients SET password = $1 WHERE id = $2`, [h, c.id]))
          .catch(() => {});
      }

      // Cruzar estado MFA también contra `users` vinculado al mismo username para evitar bypass
      const linkedUserRes = await pool.query(
        `SELECT id, email, COALESCE(is_global_admin, FALSE) AS is_global_admin,
                COALESCE(mfa_enabled, FALSE) AS mfa_enabled,
                COALESCE(mfa_methods, '[]'::jsonb) AS mfa_methods,
                mfa_totp_secret
         FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
        [c.username]
      );
      const linkedUser = linkedUserRes.rows[0];
      const mergedEnabled = Boolean(c.mfa_enabled || linkedUser?.mfa_enabled);
      const mergedEmail = linkedUser?.email || c.email || null;
      const mergedTotpSecret = c.mfa_totp_secret || linkedUser?.mfa_totp_secret || null;
      const methodsFromClient = resolveAvailableMfaMethods(c.mfa_methods, c.mfa_totp_secret, c.email);
      const methodsFromUser = resolveAvailableMfaMethods(
        linkedUser?.mfa_methods,
        linkedUser?.mfa_totp_secret,
        linkedUser?.email
      );
      const mergedMethods = Array.from(new Set([...methodsFromClient, ...methodsFromUser]));
      const finalMethods =
        mergedMethods.length > 0
          ? mergedMethods
          : resolveAvailableMfaMethods([], mergedTotpSecret, mergedEmail);

      const resolvedUserId = String(linkedUser?.id || c.id);
      return {
        authorized: true,
        clientId: String(c.id),
        userId: resolvedUserId,
        resolvedType: linkedUser?.id ? 'user' : 'client',
        storeName: String(c.name || 'tu negocio'),
        authorizedName: String(c.contact_name || c.name || c.username),
        userEmail: mergedEmail ? String(mergedEmail) : null,
        isGlobalAdmin: Boolean(linkedUser?.is_global_admin) || ((c.id === 'admin' || c.id === 'client_admin') && String(c.username).toLowerCase() === 'admin'),
        mfaEnabled: mergedEnabled && finalMethods.length > 0,
        mfaMethods: finalMethods,
      };
    }
  }

  return null;
}

/**
 * Procesa el sobre cifrado de WhatsApp Flows (`POST /api/v1/meta/flow-endpoint`).
 */
export async function processEncryptedOwnerFlowRequest(requestBody: {
  encrypted_aes_key?: string;
  encrypted_flow_data?: string;
  initial_vector?: string;
}): Promise<string> {
  await ensureFlowSchema();
  const keyPair = await ensurePlatformFlowKeyPair();
  const { decryptedBody, aesKeyBuffer, initialVectorBuffer } = decryptWhatsAppFlowRequest(
    requestBody,
    keyPair.privateKeyPem
  );

  const action = String(decryptedBody.action || '').trim();
  const data = (decryptedBody.data || {}) as Record<string, any>;
  const flowToken = String(decryptedBody.flow_token || '').trim();

  let responsePayload: Record<string, any>;

  if (action === 'ping') {
    responsePayload = { data: { status: 'active' } };
    return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
  }

  if (data.error) {
    console.warn('[WA Owner Flow Endpoint] Notificación de error cliente Flow:', data.error, data.error_message);
    responsePayload = { data: { acknowledged: true } };
    return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
  }

  // Cargar contexto vinculado al `flow_token` emitido por nosotros
  const tokenRes = flowToken
    ? await pool.query(
        `SELECT flow_token, client_id, sender_phone, challenge_id, pending_user_id,
                pending_authorized_name, pending_store_name, pending_user_email,
                pending_is_global_admin, pending_mfa_methods, expires_at
         FROM wa_flow_sessions
         WHERE flow_token = $1
         LIMIT 1`,
        [flowToken]
      )
    : { rows: [] as any[] };
  const sessionRow = tokenRes.rows[0];

  if (action === 'INIT') {
    const clientNameRes = sessionRow?.client_id
      ? await pool.query(`SELECT name FROM clients WHERE id = $1 LIMIT 1`, [sessionRow.client_id])
      : { rows: [] as any[] };
    const storeLabel = clientNameRes.rows[0]?.name || 'Frant ERP';
    responsePayload = {
      screen: 'OWNER_LOGIN',
      data: {
        status_banner: `Ingresa usuario y contraseña de ${storeLabel}.`,
      },
    };
    return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
  }

  if (action === 'data_exchange') {
    const step = String(data.step || '').trim();

    if (!sessionRow || new Date(sessionRow.expires_at).getTime() < Date.now()) {
      responsePayload = {
        screen: 'OWNER_LOGIN',
        data: {
          status_banner: '⏳ Esta solicitud expiró. Vuelve al chat y escribe /admin para generar una nueva.',
        },
      };
      return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
    }

    // PASO 1: Validar usuario + contraseña dentro del endpoint cifrado
    if (step === 'login') {
      const username = String(data.username || '').trim();
      const password = String(data.password || '');
      const verified = await verifyWhatsAppOwnerCredentials({
        clientId: sessionRow.client_id,
        username,
        password,
      });

      if (!verified) {
        responsePayload = {
          screen: 'OWNER_LOGIN',
          data: {
            status_banner: '❌ Usuario o contraseña incorrectos, o tu usuario no tiene rol Administrador/Gerente.',
          },
        };
        return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
      }

      // Si NO tiene MFA activo -> activar sesión y cerrar Flow de inmediato
      if (!verified.mfaEnabled) {
        await activateVerifiedWhatsAppOwner({
          clientId: sessionRow.client_id,
          senderPhone: sessionRow.sender_phone,
          authorizedName: verified.authorizedName,
          isGlobalAdmin: verified.isGlobalAdmin,
        });
        await pool.query(
          `UPDATE wa_flow_sessions
           SET verified_at = NOW(), pending_authorized_name = $2, pending_store_name = $3
           WHERE flow_token = $1`,
          [flowToken, verified.authorizedName, verified.storeName]
        );
        responsePayload = {
          screen: 'SUCCESS',
          data: {
            extension_message_response: {
              params: {
                flow_token: flowToken,
                verified: '1',
              },
            },
          },
        };
        return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
      }

      // Si SÍ tiene MFA activo -> guardar reto pendiente y pasar a pantalla OWNER_MFA
      const challengeId = `chk_${crypto.randomBytes(8).toString('hex')}`;
      const hasTotp = verified.mfaMethods.includes('totp');
      const hasEmail = verified.mfaMethods.includes('email') && Boolean(verified.userEmail);

      let mfaBanner =
        'Ingresa el código de 6 dígitos de tu app Authenticator o un código de respaldo.';
      if (!hasTotp && hasEmail && verified.userEmail) {
        const otp = generate6DigitOtp();
        storeOtp(verified.userId, verified.clientId, 'email', otp);
        const mailRes = await sendEmailOtp(verified.userEmail, otp);
        const masked = verified.userEmail.replace(/(.{2})(.*)(@.*)/, '$1***$3');
        mfaBanner = mailRes.success
          ? `✉️ Enviamos un código de 6 dígitos a ${masked}. Escríbelo abajo (o usa un código de respaldo).`
          : `⚠️ No se pudo enviar el correo a ${masked}. Ingresa un código de respaldo.`;
      } else if (hasTotp && hasEmail && verified.userEmail) {
        mfaBanner =
          'Ingresa tu código de Google Authenticator o toca abajo "Enviar código OTP a mi correo".';
      }

      await pool.query(
        `UPDATE wa_flow_sessions
         SET challenge_id = $2,
             pending_user_id = $3,
             pending_authorized_name = $4,
             pending_store_name = $5,
             pending_user_email = $6,
             pending_is_global_admin = $7,
             pending_mfa_methods = $8
         WHERE flow_token = $1`,
        [
          flowToken,
          challengeId,
          verified.userId,
          verified.authorizedName,
          verified.storeName,
          verified.userEmail,
          Boolean(verified.isGlobalAdmin),
          JSON.stringify(verified.mfaMethods),
        ]
      );

      responsePayload = {
        screen: 'OWNER_MFA',
        data: {
          challenge_id: challengeId,
          mfa_banner: mfaBanner,
          has_email: hasEmail,
        },
      };
      return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
    }

    // PASO 2A / 2B: Envío inmediato de OTP al correo al tocar el botón o validación final de código
    if (step === 'mfa_send_email' || step === 'mfa') {
      const incomingChallenge = String(data.challenge_id || '');
      const mfaCode = String(data.mfa_code || '').trim();
      const methods: string[] = Array.isArray(sessionRow.pending_mfa_methods)
        ? sessionRow.pending_mfa_methods
        : ['totp'];
      const hasEmail = methods.includes('email') && Boolean(sessionRow.pending_user_email);

      if (!sessionRow.challenge_id || sessionRow.challenge_id !== incomingChallenge) {
        responsePayload = {
          screen: 'OWNER_LOGIN',
          data: {
            status_banner: '⏳ Sesión de verificación expirada. Ingresa tus credenciales nuevamente.',
          },
        };
        return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
      }

      if (step === 'mfa_send_email') {
        if (!hasEmail || !sessionRow.pending_user_email) {
          responsePayload = {
            screen: 'OWNER_MFA',
            data: {
              challenge_id: incomingChallenge,
              mfa_banner: '⚠️ Tu cuenta no tiene correo MFA configurado. Ingresa código de Authenticator o respaldo.',
              has_email: false,
            },
          };
          return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
        }

        const otp = generate6DigitOtp();
        storeOtp(sessionRow.pending_user_id, sessionRow.client_id, 'email', otp);
        const mailRes = await sendEmailOtp(sessionRow.pending_user_email, otp);
        const masked = String(sessionRow.pending_user_email).replace(/(.{2})(.*)(@.*)/, '$1***$3');

        responsePayload = {
          screen: 'OWNER_MFA',
          data: {
            challenge_id: incomingChallenge,
            mfa_banner: mailRes.success
              ? `✉️ Código OTP enviado a ${masked}. Escríbelo arriba y presiona "Verificar y Activar".`
              : `❌ Error enviando correo OTP: ${mailRes.error || 'intenta de nuevo'}.`,
            has_email: true,
          },
        };
        return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
      }

      if (!mfaCode) {
        responsePayload = {
          screen: 'OWNER_MFA',
          data: {
            challenge_id: incomingChallenge,
            mfa_banner: '⚠️ Ingresa tu código de 6 dígitos (o respaldo) para continuar.',
            has_email: hasEmail,
          },
        };
        return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
      }

      const okMfa = await verifyMfaChallengeCode({
        clientId: sessionRow.client_id,
        userId: sessionRow.pending_user_id,
        code: mfaCode,
      });

      if (!okMfa) {
        responsePayload = {
          screen: 'OWNER_MFA',
          data: {
            challenge_id: incomingChallenge,
            mfa_banner: '❌ Código 2FA incorrecto o expirado. Verifica tu app Authenticator, correo o código de respaldo.',
            has_email: hasEmail,
          },
        };
        return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
      }

      await activateVerifiedWhatsAppOwner({
        clientId: sessionRow.client_id,
        senderPhone: sessionRow.sender_phone,
        authorizedName: sessionRow.pending_authorized_name || 'Administrador',
        isGlobalAdmin: Boolean(sessionRow.pending_is_global_admin),
      });

      await pool.query(
        `UPDATE wa_flow_sessions SET verified_at = NOW() WHERE flow_token = $1`,
        [flowToken]
      );

      responsePayload = {
        screen: 'SUCCESS',
        data: {
          extension_message_response: {
            params: {
              flow_token: flowToken,
              verified: '1',
            },
          },
        },
      };
      return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
    }
  }

  responsePayload = {
    screen: 'OWNER_LOGIN',
    data: {
      status_banner: 'Ingresa tu usuario y contraseña de administrador del ERP.',
    },
  };
  return encryptWhatsAppFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
}

/**
 * Procesa `nfm_reply` cuando el WhatsApp Flow cifrado finaliza exitosamente.
 */
export async function handleOwnerLoginFlowSubmission(params: {
  clientId: string;
  senderPhone: string;
  rawResponseJson: string;
}): Promise<{ handled: boolean; directReply?: string; redactedLogText?: string }> {
  let payload: Record<string, any> | null = null;
  try {
    payload = JSON.parse(String(params.rawResponseJson || '{}'));
  } catch {
    return { handled: false };
  }

  const flowToken = payload?.flow_token ? String(payload.flow_token).trim() : '';
  if (!payload || (!flowToken && payload.action !== 'owner_login')) {
    return { handled: false };
  }

  if (flowToken) {
    await ensureFlowSchema();
    const senderDigits = normalizePhoneDigits(params.senderPhone) || params.senderPhone;
    const sessRes = await pool.query(
      `SELECT client_id, sender_phone, pending_authorized_name, pending_store_name, verified_at
       FROM wa_flow_sessions
       WHERE flow_token = $1
       LIMIT 1`,
      [flowToken]
    );
    const sRow = sessRes.rows[0];
    if (
      sRow &&
      sRow.verified_at &&
      normalizePhoneDigits(sRow.sender_phone) === senderDigits
    ) {
      const authorizedName = sRow.pending_authorized_name || 'Administrador';
      const storeName = sRow.pending_store_name || 'Frant ERP';
      return {
        handled: true,
        directReply: [
          `🔓 *¡Modo Dueño Activado!* Bienvenido, *${authorizedName}*.`,
          `Tienes sesión segura activa en *${storeName}* (escribe */salir* o *cerrar sesión* para terminar, o */cliente* para probar el bot como visitante).`,
          '',
          'Pregúntame por ejemplo:',
          '• _¿Cuánto vendí hoy?_',
          '• _¿Cómo va la caja y DIAN?_',
          '• _Resumen completo de hoy_',
        ].join('\n'),
        redactedLogText: '[WhatsApp Flow Cifrado + MFA: Modo Dueño verificado]',
      };
    }

    return {
      handled: true,
      directReply: '❌ La verificación del formulario expiró o no pudo completarse. Escribe */admin* para intentar de nuevo.',
      redactedLogText: '[WhatsApp Flow: Sesión inválida/expirada]',
    };
  }

  return {
    handled: true,
    directReply: '🔒 Este formulario antiguo fue reemplazado por el acceso cifrado con MFA. Escribe */admin* para recibir el formulario actualizado.',
    redactedLogText: '[WhatsApp Flow legado bloqueado]',
  };
}
