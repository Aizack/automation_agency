import { pool } from '../database/postgres';
import {
  dispatchAdvisorWakeupChannels,
  ensureTakeoverWakeupSchema,
  hasAdvisorOpenWaWindow24h,
} from './humanTakeoverWakeupService';

export interface MatchedAgentContact {
  id: string;
  name: string;
  phone: string;
  priority: number;
  status: string;
  department: string | null;
  role: string | null;
  is_verified: boolean;
}

export function normalizePhoneDigits(rawPhone: string): string {
  return String(rawPhone || '').replace(/\D/g, '');
}

/**
 * Compara dos números telefónicos ignorando '+', espacios y diferencias opcionales de indicativo de país (últimos 10 dígitos).
 */
export function phoneMatchesNormalized(a: string, b: string): boolean {
  const digitsA = normalizePhoneDigits(a);
  const digitsB = normalizePhoneDigits(b);
  if (!digitsA || !digitsB) return false;
  if (digitsA === digitsB) return true;
  if (digitsA.length >= 10 && digitsB.length >= 10) {
    return digitsA.slice(-10) === digitsB.slice(-10);
  }
  return false;
}

/**
 * Busca un asesor o dueño en `agent_contacts` tolerando formatos con '+', sin indicativo o con '57'.
 */
export async function findMatchingAgentByPhone(
  clientId: string,
  phone: string
): Promise<MatchedAgentContact | null> {
  const clean = normalizePhoneDigits(phone);
  if (!clean) return null;

  const res = await pool.query(
    `SELECT id, name, phone, priority, status, department, role, COALESCE(is_verified, FALSE) AS is_verified
     FROM agent_contacts
     WHERE client_id = $1
     ORDER BY priority ASC, id ASC`,
    [clientId]
  );

  for (const row of res.rows) {
    if (phoneMatchesNormalized(String(row.phone || ''), clean)) {
      return {
        id: String(row.id),
        name: String(row.name || 'Asesor'),
        phone: String(row.phone || ''),
        priority: Number(row.priority ?? 1),
        status: String(row.status || 'online'),
        department: row.department ? String(row.department) : null,
        role: row.role ? String(row.role) : null,
        is_verified: Boolean(row.is_verified),
      };
    }
  }
  return null;
}

/**
 * Construye un resumen real del contexto reciente del cliente (últimos mensajes + último pedido/factura si existe)
 * para enviarlo al asesor humano al transferir el chat.
 */
export async function buildCustomerConversationContext(
  clientId: string,
  customerPhone: string,
  latestMessage?: string
): Promise<string> {
  const clean = normalizePhoneDigits(customerPhone);
  const last10 = clean.slice(-10);
  const lines: string[] = [];

  try {
    const histRes = await pool.query(
      `SELECT message_text, response_text
       FROM interactions
       WHERE client_id = $1
         AND RIGHT(REGEXP_REPLACE(COALESCE(sender_phone, ''), '\\D', '', 'g'), 10) = $2
       ORDER BY timestamp DESC
       LIMIT 5`,
      [clientId, last10 || clean]
    );

    const chronological = [...histRes.rows].reverse();
    if (chronological.length > 0) {
      lines.push('*Contexto reciente del chat:*');
      for (const item of chronological) {
        const uMsg = String(item.message_text || '').trim().slice(0, 140);
        const bMsg = String(item.response_text || '').trim().slice(0, 140);
        if (uMsg) lines.push(`• Cliente: "${uMsg}"`);
        if (bMsg) lines.push(`  IA: "${bMsg}"`);
      }
    }
  } catch (err: any) {
    console.warn('[HumanTakeover Context] Error leyendo historial interactions:', err?.message);
  }

  try {
    const invRes = await pool.query(
      `SELECT invoice_number, total_amount, status
       FROM invoices
       WHERE client_id = $1
         AND RIGHT(REGEXP_REPLACE(COALESCE(customer_phone, ''), '\\D', '', 'g'), 10) = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [clientId, last10 || clean]
    );
    if (invRes.rows.length > 0) {
      const inv = invRes.rows[0];
      lines.push(
        `*Última operación:* Factura/Pedido *${inv.invoice_number}* ($${Math.round(Number(inv.total_amount || 0)).toLocaleString('es-CO')} COP · ${inv.status})`
      );
    }
  } catch {}

  const cleanLatest = String(latestMessage || '').trim();
  if (cleanLatest) {
    lines.push(`*Último mensaje recibido:* "${cleanLatest.slice(0, 260)}"`);
  }

  return lines.join('\n');
}

export async function initiateHumanTakeover(params: {
  clientId: string;
  senderPhone: string;
  messageText: string;
  targetDepartment?: string;
  sendMessageFn?: (to: string, text: string) => Promise<void>;
}): Promise<string> {
  const { clientId, senderPhone, messageText, sendMessageFn } = params;
  const cleanMsg = String(messageText || '');
  let targetDepartment = params.targetDepartment || 'recepcion';
  if (!params.targetDepartment) {
    if (/\b(pago|pagar|factura|deuda|cobro|cuota|cartera|mora|vencido|comprobante)\b/i.test(cleanMsg)) {
      targetDepartment = 'cartera';
    } else if (/\b(cita|agendar|agenda|turno|calendario|fecha|recepcion|recepcionista)\b/i.test(cleanMsg)) {
      targetDepartment = 'recepcion';
    }
  }

  let customerName = 'Cliente';
  const last10 = normalizePhoneDigits(senderPhone).slice(-10) || senderPhone;
  const apptRes = await pool.query(
    `SELECT customer_name FROM appointments
     WHERE client_id = $1 AND RIGHT(REGEXP_REPLACE(COALESCE(customer_phone, ''), '\\D', '', 'g'), 10) = $2
     ORDER BY created_at DESC LIMIT 1`,
    [clientId, last10]
  );
  if (apptRes.rows.length > 0 && apptRes.rows[0].customer_name) {
    customerName = String(apptRes.rows[0].customer_name);
  }

  await ensureTakeoverWakeupSchema();

  let onlineAgentsRes = await pool.query(
    `SELECT id, name, phone, email, telegram_chat_id FROM agent_contacts
     WHERE client_id = $1 AND status = 'online' AND department = $2
     ORDER BY priority ASC LIMIT 1`,
    [clientId, targetDepartment]
  );

  if (onlineAgentsRes.rows.length === 0) {
    onlineAgentsRes = await pool.query(
      `SELECT id, name, phone, email, telegram_chat_id FROM agent_contacts
       WHERE client_id = $1 AND status = 'online'
       ORDER BY priority ASC LIMIT 1`,
      [clientId]
    );
  }

  const existingSessionRes = await pool.query(
    `SELECT id FROM takeover_sessions WHERE client_id = $1 AND customer_phone = $2 LIMIT 1`,
    [clientId, senderPhone]
  );
  const hasExistingSession = existingSessionRes.rows.length > 0;

  if (onlineAgentsRes.rows.length > 0) {
    const firstAgent = onlineAgentsRes.rows[0];
    const cleanTargetAgentPhone = normalizePhoneDigits(firstAgent.phone) || firstAgent.phone;
    const contextSummary = await buildCustomerConversationContext(
      clientId,
      senderPhone,
      messageText
    );
    const finalSummary = contextSummary || `Mensaje: "${cleanMsg}"`;

    // Verificar si el asesor tiene ventana de 24h abierta en WhatsApp oficial ($0)
    const advisorWindowOpen = await hasAdvisorOpenWaWindow24h(clientId, cleanTargetAgentPhone);
    let deliveredDirectlyByWa = false;

    if (sendMessageFn && advisorWindowOpen) {
      try {
        const alertMsg = [
          `⚠️ *TRASPASO HUMANO [Dpto: ${targetDepartment.toUpperCase()}]:* ${customerName} (+${senderPhone}) solicita atención personalizada.`,
          '',
          finalSummary,
          '',
          '*Instrucciones del Chat:*',
          '• Escribe cualquier respuesta aquí para contestarle directo.',
          '• Responde */close* para devolver el chat a la IA.',
          '• Responde */out* para ponerte ausente.',
        ].join('\n');
        await sendMessageFn(cleanTargetAgentPhone, alertMsg);
        deliveredDirectlyByWa = true;
      } catch (waErr: any) {
        console.warn('[Human Takeover] Falló aviso directo WA (usando despertador $0):', waErr?.message);
        deliveredDirectlyByWa = false;
      }
    }

    const awaitingWakeup = !deliveredDirectlyByWa;

    if (hasExistingSession) {
      await pool.query(
        `UPDATE takeover_sessions
         SET status = 'active', current_agent_phone = $1, escalation_index = 0, assigned_at = NOW(), interacted_with_agent = FALSE, customer_name = $2, department = $3, awaiting_agent_wakeup = $4, pending_context_summary = $5, updated_at = NOW()
         WHERE client_id = $6 AND customer_phone = $7`,
        [firstAgent.phone, customerName, targetDepartment, awaitingWakeup, finalSummary, clientId, senderPhone]
      );
    } else {
      await pool.query(
        `INSERT INTO takeover_sessions (client_id, customer_phone, status, current_agent_phone, escalation_index, assigned_at, interacted_with_agent, customer_name, department, awaiting_agent_wakeup, pending_context_summary)
         VALUES ($1, $2, 'active', $3, 0, NOW(), FALSE, $4, $5, $6, $7)`,
        [clientId, senderPhone, firstAgent.phone, customerName, targetDepartment, awaitingWakeup, finalSummary]
      );
    }

    // Si la ventana de 24h del asesor está cerrada (o falló el envío), disparar canales despertadores $0 (ERP + Correo + Telegram con link wa.me/...?text=ok)
    if (awaitingWakeup) {
      dispatchAdvisorWakeupChannels({
        clientId,
        agent: firstAgent,
        customerName,
        customerPhone: senderPhone,
        targetDepartment,
        contextSummary: finalSummary,
      }).catch((err) => console.warn('[Human Takeover] Error en canales despertadores:', err?.message));
    }

    return "Entendido. He pausado el asistente virtual y transferido tu conversación a un asesor humano con el contexto de tu consulta. En un momento te responderá.\n\n*(Si deseas reactivar la IA para seguir conversando con el bot, escribe 'IA' en cualquier momento)*";
  }

  if (hasExistingSession) {
    await pool.query(
      `UPDATE takeover_sessions
       SET status = 'waiting_fallback', current_agent_phone = NULL, escalation_index = -1, assigned_at = NOW(), interacted_with_agent = FALSE, customer_name = $1, department = $2, updated_at = NOW()
       WHERE client_id = $3 AND customer_phone = $4`,
      [customerName, targetDepartment, clientId, senderPhone]
    );
  } else {
    await pool.query(
      `INSERT INTO takeover_sessions (client_id, customer_phone, status, current_agent_phone, escalation_index, assigned_at, interacted_with_agent, customer_name, department)
       VALUES ($1, $2, 'waiting_fallback', NULL, -1, NOW(), FALSE, $3, $4)`,
      [clientId, senderPhone, customerName, targetDepartment]
    );
  }

  return "Lo siento parece que todos nuestros agentes están ocupados en el momento puedes seguir platicando conmigo o podemos intentarlo una vez más, pero no te preocupes cuando uno de nuestros asesores esté disponible te lo haré saber. ¿Qué deseas hacer? (Responde 'IA', 'Reintentar' o 'Llamada')";
}
