import crypto from 'crypto';
import { pool } from '../database/postgres';
import { fetchWithTimeout } from '../utils/withTimeout';
import { normalizePhoneDigits } from './humanTakeoverContextService';
import { sendEmailForClient, sendPlatformEmail } from './emailService';

let schemaEnsured = false;

export async function ensureTakeoverWakeupSchema(): Promise<void> {
  if (schemaEnsured) return;
  try {
    await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS email VARCHAR(160);`);
    await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS telegram_chat_id VARCHAR(80);`);
    await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS telegram_username VARCHAR(80);`);
    await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS telegram_link_code VARCHAR(16);`);
    await pool.query(`ALTER TABLE takeover_sessions ADD COLUMN IF NOT EXISTS awaiting_agent_wakeup BOOLEAN DEFAULT FALSE;`);
    await pool.query(`ALTER TABLE takeover_sessions ADD COLUMN IF NOT EXISTS pending_context_summary TEXT;`);
    schemaEnsured = true;
  } catch (err: any) {
    console.warn('[Takeover Wakeup] Error asegurando columnas:', err?.message);
  }
}

/**
 * Verifica si el asesor tuvo actividad entrante en WhatsApp con este negocio en las últimas 24h
 * (ventana de servicio abierta = mensajes de texto libre $0 en Meta Cloud API).
 */
export async function hasAdvisorOpenWaWindow24h(clientId: string, agentPhone: string): Promise<boolean> {
  const digits = normalizePhoneDigits(agentPhone);
  const last10 = digits.slice(-10);
  if (!last10) return false;

  try {
    const res = await pool.query(
      `SELECT 1 FROM interactions
       WHERE client_id = $1
         AND RIGHT(REGEXP_REPLACE(COALESCE(sender_phone, ''), '\\D', '', 'g'), 10) = $2
         AND timestamp >= NOW() - INTERVAL '23 hours 50 minutes'
       LIMIT 1`,
      [clientId, last10]
    );
    return res.rows.length > 0;
  } catch {
    return false;
  }
}

/**
 * Construye el enlace directo https://wa.me/<numero_negocio>?text=ok
 * Al tocarlo, el asesor abre WhatsApp oficial del negocio y al pulsar Enviar reabre su ventana de 24h ($0).
 */
export async function buildBusinessWaWakeupLink(
  clientId: string
): Promise<{ storeName: string; storePhone: string | null; storeEmail: string | null; waWakeupUrl: string | null }> {
  try {
    const res = await pool.query(
      `SELECT name, phone_number, phone, email FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const row = res.rows[0] || {};
    const storeName = String(row.name || 'Tu Negocio').trim();
    const rawPhone = String(row.phone_number || row.phone || '').trim();
    const digits = normalizePhoneDigits(rawPhone);
    const e164 = digits.length === 10 ? `57${digits}` : digits;
    const waWakeupUrl = e164.length >= 10 ? `https://wa.me/${e164}?text=ok` : null;
    return {
      storeName,
      storePhone: e164 || null,
      storeEmail: row.email ? String(row.email).trim() : null,
      waWakeupUrl,
    };
  } catch {
    return { storeName: 'Tu Negocio', storePhone: null, storeEmail: null, waWakeupUrl: null };
  }
}

export function getTelegramBotUsername(): string {
  return String(process.env.TELEGRAM_BOT_USERNAME || 'FrantErpBot').replace(/^@/, '').trim();
}

export function isTelegramConfigured(): boolean {
  return Boolean(String(process.env.TELEGRAM_BOT_TOKEN || '').trim());
}

/**
 * Envía un mensaje oficial por Telegram Bot API ($0, sin ventana de 24h) con botón inline opcional a WhatsApp.
 */
export async function sendTelegramMessage(
  chatId: string,
  text: string,
  buttonUrl?: string | null,
  buttonLabel = 'Abrir chat en WhatsApp'
): Promise<{ success: boolean; error?: string }> {
  const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token || !chatId) {
    return { success: false, error: 'Telegram Bot no configurado o chat_id vacío.' };
  }

  try {
    const payload: any = {
      chat_id: chatId,
      text: text.slice(0, 4000),
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    };
    if (buttonUrl) {
      payload.reply_markup = {
        inline_keyboard: [[{ text: buttonLabel, url: buttonUrl }]],
      };
    }

    const res = await fetchWithTimeout(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      10_000
    );
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || !json?.ok) {
      return { success: false, error: json?.description || 'Telegram rechazó el mensaje.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red enviando a Telegram.' };
  }
}

/**
 * Genera código temporal de vinculación de Telegram para un asesor de `agent_contacts`.
 */
export async function generateAgentTelegramLinkCode(
  clientId: string,
  agentId: string
): Promise<{ code: string; botUsername: string; deepLink: string; telegramConfigured: boolean }> {
  await ensureTakeoverWakeupSchema();
  const code = `FR${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const upd = await pool.query(
    `UPDATE agent_contacts
     SET telegram_link_code = $1
     WHERE id = $2 AND client_id = $3
     RETURNING id`,
    [code, agentId, clientId]
  );
  if (upd.rows.length === 0) {
    throw new Error('Asesor no encontrado.');
  }

  const botUsername = getTelegramBotUsername();
  return {
    code,
    botUsername,
    deepLink: `https://t.me/${botUsername}?start=${code}`,
    telegramConfigured: isTelegramConfigured(),
  };
}

export async function updateAgentNotificationChannels(
  clientId: string,
  agentId: string,
  payload: { email?: string | null; unlinkTelegram?: boolean }
): Promise<any> {
  await ensureTakeoverWakeupSchema();
  const sets: string[] = [];
  const vals: any[] = [];
  let idx = 1;

  if (payload.email !== undefined) {
    sets.push(`email = $${idx++}`);
    vals.push(payload.email ? String(payload.email).trim().slice(0, 160) : null);
  }
  if (payload.unlinkTelegram) {
    sets.push(`telegram_chat_id = NULL, telegram_username = NULL, telegram_link_code = NULL`);
  }
  if (sets.length === 0) {
    throw new Error('No se enviaron cambios para actualizar.');
  }

  vals.push(agentId, clientId);
  const res = await pool.query(
    `UPDATE agent_contacts
     SET ${sets.join(', ')}
     WHERE id = $${idx++} AND client_id = $${idx}
     RETURNING id, name, phone, priority, status, email, telegram_chat_id, telegram_username`,
    vals
  );
  if (res.rows.length === 0) throw new Error('Asesor no encontrado.');
  return res.rows[0];
}

/**
 * Procesa actualizaciones del Webhook oficial de Telegram (`/start FRXXXXXX` o código directo).
 */
export async function handleTelegramWebhookUpdate(update: any): Promise<{ handled: boolean; message?: string }> {
  const msg = update?.message;
  const chatId = msg?.chat?.id ? String(msg.chat.id) : '';
  const text = String(msg?.text || '').trim();
  const username = msg?.from?.username ? String(msg.from.username).slice(0, 80) : null;

  if (!chatId || !text) return { handled: false };
  await ensureTakeoverWakeupSchema();

  const codeMatch = text.match(/(?:^\/start\s+|^)(FR[0-9A-F]{6})\b/i);
  if (!codeMatch) {
    if (/^\/start\b/i.test(text)) {
      await sendTelegramMessage(
        chatId,
        'Hola. Para vincular tus alertas de traspaso de Frant ERP, genera tu código en <b>Configuración Agente IA → Asesores Humanos</b> y envíamelo aquí (ej: <code>FR1A2B3C</code>).'
      );
      return { handled: true };
    }
    return { handled: false };
  }

  const code = codeMatch[1].toUpperCase();
  const res = await pool.query(
    `SELECT a.id, a.name, a.client_id, COALESCE(c.name, 'Tu Negocio') AS store_name
     FROM agent_contacts a
     JOIN clients c ON c.id = a.client_id
     WHERE UPPER(COALESCE(a.telegram_link_code, '')) = $1
     LIMIT 1`,
    [code]
  );

  if (res.rows.length === 0) {
    await sendTelegramMessage(
      chatId,
      'Ese código no es válido o ya fue utilizado. Genera un código nuevo desde Frant ERP → Configuración Agente IA.'
    );
    return { handled: true };
  }

  const agent = res.rows[0];
  await pool.query(
    `UPDATE agent_contacts
     SET telegram_chat_id = $1, telegram_username = $2, telegram_link_code = NULL
     WHERE id = $3`,
    [chatId, username, agent.id]
  );

  await sendTelegramMessage(
    chatId,
    `✅ <b>Telegram vinculado correctamente</b>\n\nAsesor: <b>${agent.name}</b>\nNegocio: <b>${agent.store_name}</b>\n\nCuando un cliente solicite atención humana y tu ventana de 24h en WhatsApp esté cerrada, recibirás aquí un aviso instantáneo ($0) con el botón para abrir el chat en WhatsApp.`
  );
  return { handled: true, message: `Linked ${agent.name}` };
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Dispara los canales despertadores $0 (Alerta ERP + Correo + Telegram) con enlace directo wa.me/<negocio>?text=ok
 * cuando el asesor tiene la ventana de 24h de WhatsApp cerrada.
 */
export async function dispatchAdvisorWakeupChannels(params: {
  clientId: string;
  agent: { id?: string; name: string; phone: string; email?: string | null; telegram_chat_id?: string | null };
  customerName: string;
  customerPhone: string;
  targetDepartment: string;
  contextSummary: string;
}): Promise<{ erpAlert: boolean; emailSent: boolean; telegramSent: boolean; waWakeupUrl: string | null }> {
  await ensureTakeoverWakeupSchema();
  const { clientId, agent, customerName, customerPhone, targetDepartment, contextSummary } = params;
  const biz = await buildBusinessWaWakeupLink(clientId);

  let erpAlert = false;
  let emailSent = false;
  let telegramSent = false;

  // 1. Alerta en vivo en el ERP (system_alerts — siempre activa, $0)
  try {
    const alertMsg =
      `Cliente ${customerName} (+${customerPhone}) pidió asesor [${targetDepartment.toUpperCase()}]. ` +
      `Asignado a ${agent.name}. ` +
      (biz.waWakeupUrl ? `Abrir WhatsApp (ok): ${biz.waWakeupUrl} · ` : '') +
      contextSummary.slice(0, 350);

    await pool.query(
      `INSERT INTO system_alerts (client_id, type, message, is_resolved)
       VALUES ($1, 'human_takeover', $2, FALSE)`,
      [clientId, alertMsg.slice(0, 1000)]
    );
    erpAlert = true;
  } catch (err: any) {
    console.warn('[Takeover Wakeup] Error creando system_alert:', err?.message);
  }

  // 2. Telegram Bot ($0, sin ventana de 24h, botón directo wa.me/<negocio>?text=ok)
  if (agent.telegram_chat_id && isTelegramConfigured()) {
    const tgText = [
      `🔔 <b>Cliente esperando atención humana — ${escapeHtml(biz.storeName)}</b>`,
      `<b>Departamento:</b> ${escapeHtml(targetDepartment.toUpperCase())}`,
      `<b>Cliente:</b> ${escapeHtml(customerName)} (+${escapeHtml(customerPhone)})`,
      '',
      `<i>${escapeHtml(contextSummary.slice(0, 600))}</i>`,
      '',
      'Toca el botón de abajo y pulsa <b>Enviar ("ok")</b> en WhatsApp para recibir el caso y contestarle directamente desde el número oficial.',
    ].join('\n');

    const tgRes = await sendTelegramMessage(
      agent.telegram_chat_id,
      tgText,
      biz.waWakeupUrl,
      'Abrir WhatsApp del negocio (ok)'
    );
    telegramSent = tgRes.success;
  }

  // 3. Correo electrónico ($0, al correo del asesor o respaldo del negocio)
  const targetEmail = (agent.email && agent.email.includes('@') ? agent.email : biz.storeEmail) || '';
  if (targetEmail && targetEmail.includes('@')) {
    const subject = `[${biz.storeName}] Cliente esperando asesor: ${customerName}`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 20px; border: 1px solid #E2DFD7; border-radius: 10px; background: #FFFFFF; color: #161616;">
        <p style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #D9381E; font-weight: 700; margin: 0 0 6px;">Traspaso Humano · ${escapeHtml(biz.storeName)}</p>
        <h2 style="margin: 0 0 12px; font-size: 20px;">Un cliente está pidiendo asistencia</h2>
        <p style="margin: 0 0 8px; font-size: 14px;"><strong>Asesor asignado:</strong> ${escapeHtml(agent.name)} (${escapeHtml(targetDepartment.toUpperCase())})</p>
        <p style="margin: 0 0 12px; font-size: 14px;"><strong>Cliente:</strong> ${escapeHtml(customerName)} (+${escapeHtml(customerPhone)})</p>
        <div style="background: #FAF8F3; border: 1px solid #E2DFD7; border-radius: 8px; padding: 12px; font-size: 13px; white-space: pre-line; margin-bottom: 18px;">${escapeHtml(contextSummary.slice(0, 900))}</div>
        ${
          biz.waWakeupUrl
            ? `<p style="margin: 0 0 14px; font-size: 13px; color: #555;">Toca el botón para abrir el WhatsApp del negocio y enviar <strong>ok</strong>; el bot te entregará el chat al instante para responderle:</p>
               <a href="${biz.waWakeupUrl}" style="display: inline-block; padding: 12px 20px; background: #D9381E; color: #FFFFFF; text-decoration: none; font-weight: 700; border-radius: 8px; font-size: 14px;">Abrir WhatsApp y recibir caso</a>`
            : `<p style="font-size: 13px; color: #555;">Escríbele <strong>ok</strong> al WhatsApp oficial de tu negocio para recibir el caso y responderle al cliente.</p>`
        }
      </div>
    `;

    const plainText =
      `Cliente esperando asesor en ${biz.storeName}: ${customerName} (+${customerPhone}). ` +
      `Asesor asignado: ${agent.name} (${targetDepartment.toUpperCase()}).\n\n` +
      `${contextSummary.slice(0, 700)}\n\n` +
      (biz.waWakeupUrl ? `Abrir WhatsApp (ok): ${biz.waWakeupUrl}` : 'Escribe "ok" al WhatsApp del negocio para recibir el caso.');

    try {
      const sent = await sendEmailForClient(clientId, {
        to: targetEmail,
        subject,
        text: plainText,
        html,
      });
      if (sent.success) {
        emailSent = true;
      } else {
        const fallback = await sendPlatformEmail({ to: targetEmail, subject, text: plainText, html });
        emailSent = fallback.success;
      }
    } catch (emailErr: any) {
      console.warn('[Takeover Wakeup] Error enviando correo despertador:', emailErr?.message);
    }
  }

  return { erpAlert, emailSent, telegramSent, waWakeupUrl: biz.waWakeupUrl };
}

const WAKEUP_ACK_REGEX = /^(?:ok|okay|listo|hola|buenas?|\/ver|\/atender|\/online|ver|si|sí|ya|dale|aqui|aquí|presente)[.!?\s]*$/i;

/**
 * Si el asesor tenía una sesión de traspaso esperando despertar (`awaiting_agent_wakeup = TRUE`),
 * limpia la bandera y entrega el contexto completo en WhatsApp oficial (ahora ya en ventana de 24h gratis).
 * Si el asesor solo escribió un saludo/ok de activación, intercepta el mensaje para NO reenviar "ok" al cliente.
 */
export async function deliverPendingTakeoverOnAdvisorWakeup(params: {
  clientId: string;
  sessionId: string;
  customerName: string;
  customerPhone: string;
  department: string;
  pendingContextSummary: string | null;
  advisorMessageText: string;
}): Promise<{ interceptMessage: boolean; advisorReply: string }> {
  await ensureTakeoverWakeupSchema();
  const {
    sessionId,
    customerName,
    customerPhone,
    department,
    pendingContextSummary,
    advisorMessageText,
  } = params;

  await pool.query(
    `UPDATE takeover_sessions
     SET awaiting_agent_wakeup = FALSE, updated_at = NOW()
     WHERE id = $1`,
    [sessionId]
  );

  const brief = [
    `✅ *Ventana activa — Caso asignado [Dpto: ${(department || 'recepcion').toUpperCase()}]:*`,
    `Cliente: *${customerName || 'Cliente'}* (+${customerPhone})`,
    '',
    pendingContextSummary || 'El cliente solicitó atención humana.',
    '',
    '*Instrucciones del Chat:*',
    '• Escribe cualquier respuesta aquí para contestarle directo al cliente.',
    '• Responde */close* para devolver el chat a la IA.',
    '• Responde */out* para ponerte ausente.',
  ].join('\n');

  const isPureWakeupAck = WAKEUP_ACK_REGEX.test(String(advisorMessageText || '').trim());
  return {
    interceptMessage: isPureWakeupAck,
    advisorReply: brief,
  };
}
