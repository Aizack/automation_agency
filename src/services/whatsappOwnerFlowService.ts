import { pool } from '../database/postgres';
import { hashPassword, isHashedPassword, verifyPassword } from '../utils/passwordUtils';
import { normalizeRoleKey, isAccountantRole } from '../config/rolePermissions';
import { fetchWithTimeout } from '../utils/withTimeout';
import {
  findMatchingAgentByPhone,
  normalizePhoneDigits,
} from './humanTakeoverContextService';
import { grantWaOwnerSession } from './whatsappOwnerSessionService';

const OWNER_ALLOWED_ROLES = new Set(['admin', 'admin_tenant', 'tenant_admin', 'gerente']);

export const OWNER_LOGIN_INTENT_REGEX =
  /^(?:\/(?:admin|dueno|due[nñ]o)|modo\s+(?:due[nñ]o|admin(?:istrador)?|jefe)|login\s+(?:due[nñ]o|admin)|acceso\s+(?:admin|due[nñ]o)|entrar\s+(?:a\s+)?modo\s+(?:due[nñ]o|admin)|iniciar\s+sesi[oó]n\s+(?:como\s+)?admin)\b|(?:^|\b)(?:yo\s+)?soy\s+(?:el\s+|la\s+|tu\s+)?(?:admin(?:istrador)?|due[nñ]o|creador|jefe)\b/i;

export const OWNER_PRIVATE_METRIC_REGEX =
  /(?:^|\b)(?:cu[aá]nto\s+vend[ií](?:\s+hoy)?|mis\s+ventas\s+(?:de\s+hoy|hoy)?|resumen\s+(?:gerencial|del\s+negocio|de\s+hoy|global|saas)|arqueo\s+de\s+caja|c[oó]mo\s+(?:va|est[aá])\s+(?:la\s+caja|mi\s+negocio|el\s+d[ií]a|la\s+plataforma)|facturas\s+dian\s+(?:de\s+hoy|transmitidas)|solicitudes\s+ia|reporte\s+(?:del\s+d[ií]a|gerencial)|estado\s+de\s+(?:tiendas|tenants))\b/i;

export function isOwnerLoginIntent(text: string): boolean {
  const clean = String(text || '').trim();
  if (!clean || clean.length > 140) return false;
  return OWNER_LOGIN_INTENT_REGEX.test(clean) || OWNER_PRIVATE_METRIC_REGEX.test(clean);
}

export function buildOwnerLoginFlowDefinition() {
  return {
    version: '6.2',
    screens: [
      {
        id: 'OWNER_LOGIN',
        title: 'Modo Dueño — Frant ERP',
        terminal: true,
        layout: {
          type: 'SingleColumnLayout',
          children: [
            {
              type: 'TextHeading',
              text: 'Acceso Seguro para Administradores',
            },
            {
              type: 'TextBody',
              text: 'Ingresa tu usuario y contraseña del ERP. Tu clave viaja cifrada por WhatsApp Flows y nunca queda registrada en la conversación.',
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
              label: 'Activar Modo Dueño',
              'on-click-action': {
                name: 'complete',
                payload: {
                  action: 'owner_login',
                  username: '${form.username}',
                  password: '${form.password}',
                },
              },
            },
          ],
        },
      },
    ],
  };
}

let flowColReady = false;
async function ensureFlowColumn(): Promise<void> {
  if (flowColReady) return;
  await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_login_flow_id VARCHAR(100);`);
  flowColReady = true;
}

/**
 * Crea y publica automáticamente el WhatsApp Flow de Login en la WABA del tenant si aún no existe.
 */
async function ensurePublishedOwnerFlowId(
  clientId: string,
  wabaId: string,
  accessToken: string,
  existingFlowId?: string | null
): Promise<string | null> {
  if (existingFlowId) return existingFlowId;
  if (process.env.FRANT_OWNER_LOGIN_FLOW_ID) {
    return process.env.FRANT_OWNER_LOGIN_FLOW_ID;
  }
  if (!wabaId || !accessToken) return null;

  try {
    const createRes = await fetchWithTimeout(`https://graph.facebook.com/v20.0/${wabaId}/flows`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: `frant_owner_login_${clientId.replace(/[^a-zA-Z0-9_]/g, '_')}`.slice(0, 80),
        categories: ['OTHER'],
      }),
    });
    const createJson: any = await createRes.json();
    const flowId = createJson?.id ? String(createJson.id) : '';
    if (!createRes.ok || !flowId) {
      console.warn('[WA Owner Flow] No se pudo crear Flow en Meta:', createJson?.error?.message || createJson);
      return null;
    }

    const flowJsonBlob = new Blob([JSON.stringify(buildOwnerLoginFlowDefinition())], {
      type: 'application/json',
    });
    const formData = new FormData();
    formData.append('name', 'flow.json');
    formData.append('asset_type', 'FLOW_JSON');
    formData.append('file', flowJsonBlob, 'flow.json');

    const assetRes = await fetchWithTimeout(`https://graph.facebook.com/v20.0/${flowId}/assets`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: formData,
    }, 8000);
    if (!assetRes.ok) {
      const assetErr: any = await assetRes.json().catch(() => ({}));
      console.warn('[WA Owner Flow] Error subiendo flow.json:', assetErr?.error?.message || assetErr);
      return null;
    }

    const pubRes = await fetchWithTimeout(`https://graph.facebook.com/v20.0/${flowId}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }, 8000);
    if (!pubRes.ok) {
      const pubErr: any = await pubRes.json().catch(() => ({}));
      console.warn('[WA Owner Flow] Flow quedó en draft (no publicado):', pubErr?.error?.message || pubErr);
      return null;
    }

    await ensureFlowColumn();
    await pool.query(`UPDATE clients SET wa_login_flow_id = $1 WHERE id = $2`, [flowId, clientId]);
    console.log(`[WA Owner Flow] ✅ Flow de login publicado para ${clientId}: ${flowId}`);
    return flowId;
  } catch (err: any) {
    console.warn('[WA Owner Flow] Excepción aprovisionando Flow:', err?.message);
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
    await ensureFlowColumn();
    const res = await pool.query(
      `SELECT name, meta_phone_number_id, meta_wa_token, meta_waba_id, wa_login_flow_id
       FROM clients
       WHERE id = $1
       LIMIT 1`,
      [clientId]
    );
    const row = res.rows[0];
    const phoneNumberId = row?.meta_phone_number_id ? String(row.meta_phone_number_id) : '';
    const accessToken = String(row?.meta_wa_token || process.env.META_WA_TOKEN || '');
    const wabaId = row?.meta_waba_id ? String(row.meta_waba_id) : '';

    if (!phoneNumberId || !accessToken || !/^\d+$/.test(senderDigits)) {
      return { sentNativeFlow: false, fallbackText };
    }

    const flowId = await ensurePublishedOwnerFlowId(
      clientId,
      wabaId,
      accessToken,
      row?.wa_login_flow_id
    );
    if (!flowId) {
      return { sentNativeFlow: false, fallbackText };
    }

    const flowToken = `owner_${clientId}_${senderDigits}_${Date.now()}`;
    const sendRes = await fetchWithTimeout(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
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
          header: { type: 'text', text: `Modo Dueño · ${row?.name || 'Frant ERP'}` },
          body: { text: introText },
          footer: { text: 'Acceso cifrado · Solo rol administrador' },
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
              },
            },
          },
        },
      }),
    });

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
  storeName: string;
  authorizedName: string;
  isGlobalAdmin?: boolean;
}

/**
 * Fuente única de verdad para validar credenciales de Modo Dueño (tanto desde WhatsApp Flow como /auth-fast):
 * verifica propietario en `clients` o usuarios con rol admin/gerente en `users` + `user_client_roles`.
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

  // 1. Verificar contra `clients`
  const clientQuery = params.clientId
    ? `SELECT id, name, username, password, contact_name FROM clients
       WHERE id = $1 AND (LOWER(REPLACE(COALESCE(username, ''), '@', '')) = $2 OR LOWER(COALESCE(username, '')) = $3)
       LIMIT 1`
    : `SELECT id, name, username, password, contact_name FROM clients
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
      return {
        authorized: true,
        clientId: String(c.id),
        storeName: String(c.name || 'tu negocio'),
        authorizedName: String(c.contact_name || c.name || c.username),
      };
    }
  }

  // 2. Verificar contra usuarios con rol admin/gerente en `users` + `user_client_roles`
  const userQuery = params.clientId
    ? `SELECT u.id, u.username, u.password_hash, u.full_name, u.is_global_admin,
              r.client_id, r.role AS tenant_role, c.name AS client_name
       FROM users u
       INNER JOIN user_client_roles r ON u.id = r.user_id
       INNER JOIN clients c ON r.client_id = c.id
       WHERE r.client_id = $1
         AND (LOWER(REPLACE(u.username, '@', '')) = $2 OR LOWER(u.username) = $3)
       LIMIT 1`
    : `SELECT u.id, u.username, u.password_hash, u.full_name, u.is_global_admin,
              r.client_id, r.role AS tenant_role, c.name AS client_name
       FROM users u
       INNER JOIN user_client_roles r ON u.id = r.user_id
       INNER JOIN clients c ON r.client_id = c.id
       WHERE LOWER(REPLACE(u.username, '@', '')) = $1 OR LOWER(u.username) = $2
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
      return {
        authorized: true,
        clientId: String(u.client_id),
        storeName: String(u.client_name || 'tu negocio'),
        authorizedName: String(u.full_name || u.username),
        isGlobalAdmin: Boolean(u.is_global_admin),
      };
    }
  }

  return null;
}

/**
 * Autentica credenciales enviadas por WhatsApp Flow (`nfm_reply`) sin registrar contraseñas en logs ni BD.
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

  if (!payload || (payload.action !== 'owner_login' && !payload.password)) {
    return { handled: false };
  }

  const rawUser = String(payload.username || '').trim();
  const password = String(payload.password || '');

  if (!rawUser || !password) {
    return {
      handled: true,
      directReply: '❌ Por favor ingresa tu usuario y contraseña completos en el formulario.',
      redactedLogText: '[WhatsApp Flow: Campos incompletos]',
    };
  }

  const verified = await verifyWhatsAppOwnerCredentials({
    clientId: params.clientId,
    username: rawUser,
    password,
  });

  if (!verified) {
    return {
      handled: true,
      directReply:
        '❌ Usuario o contraseña incorrectos, o tu usuario no tiene rol *Administrador / Gerente* para activar Modo Dueño.',
      redactedLogText: '[WhatsApp Flow: Credenciales inválidas]',
    };
  }

  const authorizedName = verified.authorizedName;
  const storeName = verified.storeName;

  const senderDigits = normalizePhoneDigits(params.senderPhone) || params.senderPhone;
  const existingAgent = await findMatchingAgentByPhone(params.clientId, senderDigits);

  if (existingAgent) {
    await pool.query(
      `UPDATE agent_contacts
       SET is_verified = TRUE, role = 'admin', phone = $1
       WHERE id = $2 AND client_id = $3`,
      [senderDigits, existingAgent.id, params.clientId]
    );
  } else {
    await pool.query(
      `INSERT INTO agent_contacts (client_id, name, phone, priority, status, department, is_verified, role)
       VALUES ($1, $2, $3, 0, 'online', 'administrador', TRUE, 'admin')
       ON CONFLICT (client_id, phone) DO UPDATE
       SET name = EXCLUDED.name, is_verified = TRUE, role = 'admin'`,
      [params.clientId, authorizedName, senderDigits]
    );
  }

  await grantWaOwnerSession(params.clientId, senderDigits, {
    userName: authorizedName,
    isGlobalAdmin: Boolean(verified.isGlobalAdmin),
  });

  return {
    handled: true,
    directReply: [
      `🔓 *¡Modo Dueño Activado!* Bienvenido, *${authorizedName}*.`,
      `Tienes sesión segura activa en *${storeName}* (para probar el bot como cliente en cualquier momento, escribe */cliente*).`,
      '',
      'Pregúntame en lenguaje natural por ejemplo:',
      '• _¿Cuánto vendí hoy?_',
      '• _¿Cómo va la caja y DIAN?_',
      '• _¿Qué pedidos o trabajos están listos para entregar?_',
      '• _Resumen completo de hoy_',
    ].join('\n'),
    redactedLogText: '[WhatsApp Flow: Modo Dueño verificado]',
  };
}
