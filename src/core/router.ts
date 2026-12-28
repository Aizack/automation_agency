import { getClientConfigByPhone } from './config';
import { AIAgent } from '../agents/base';
import { pool } from '../database/postgres';
import { GuardrailsService } from '../services/guardrailsService';
import { FastPathService } from '../services/fastPathService';
import { estimateGeminiCostUsd, GEMINI_TOOLS_MODELS } from '../config/geminiModels';
import { getPlanDefinition } from '../config/planCatalog';
import { getAiQuotaStatus, recordAiQuotaConsumption } from '../services/aiQuotaService';
import { getBoldCredentials } from '../services/boldService';
import { handleOwnerPendingConfirmation } from '../tools/ownerModeTools';
import {
  buildCustomerConversationContext,
  findMatchingAgentByPhone,
  initiateHumanTakeover,
  normalizePhoneDigits,
} from '../services/humanTakeoverContextService';
import { deliverPendingTakeoverOnAdvisorWakeup } from '../services/humanTakeoverWakeupService';
import {
  dispatchOwnerLoginPrompt,
  isOwnerLoginIntent,
  isOwnerLogoutIntent,
} from '../services/whatsappOwnerFlowService';
import {
  grantWaOwnerSession,
  hasActiveWaOwnerSession,
  resolveAuthorizedWhatsAppOwner,
  revokeWaOwnerSession,
} from '../services/whatsappOwnerSessionService';
import {
  cancelPendingSalesNudge,
  scheduleSalesDiagnosticNudgeIfEligible,
} from '../services/salesNudgeService';
import { extractProspectNameFromFirstMessage } from '../config/frantSalesPromptCatalog';

/**
 * Detecta solicitudes EXPLÍCITAS de atención humana. Evita falsos positivos cuando una frase
 * menciona palabras comunes como "la persona que...", "documento soporte" o "agente IA".
 */
export function isExplicitHumanTakeoverRequest(messageText: string): boolean {
  const cleanTrimmed = String(messageText || '').trim();
  if (!cleanTrimmed) return false;
  const isExplicitHumanCommand =
    /^(?:6|6️⃣|asesor|humano|operador|soporte(?:\s+humano)?|hablar\s+con\s+(?:un\s+|una\s+)?(?:humano|asesor|persona|alguien)|atenci[oó]n\s+humana|btn_asesor)$/i.test(
      cleanTrimmed
    );
  const isExplicitHumanRequest =
    /\b(?:quiero|necesito|deseo|puedo|prefiero|comun[ií]ca(?:me)?|p[aá]sa(?:me)?|transfi[eé]re(?:me)?|con[eé]cta(?:me)?|hablar\s+con)\b[^.!?\n]{0,45}\b(?:un\s+|una\s+)?(?:humano|asesor(?:\s+humano)?|persona\s+real|alguien\s+real|agente\s+humano|operador|soporte\s+humano|representante)\b/i.test(
      cleanTrimmed
    );
  return isExplicitHumanCommand || isExplicitHumanRequest;
}

// Mapas en memoria para gestionar confirmaciones pendientes
// 1. Confirmación del Asesor (¿Desea mandar notificación al cliente de que ya está disponible? si/no)
export const pendingAgentConfirmations = new Map<string, { 
    clientId: string; 
    customerPhone: string; 
    customerName: string;
    agentName: string;
}>(); // Clave: agentPhone

// 2. Confirmación del Cliente (¿Deseas que te comunique con Carlos o quieres seguir conmigo? si/no)
export const pendingCustomerConfirmations = new Map<string, {
    clientId: string;
    agentPhone: string;
    agentName: string;
    sessionId: string;
}>(); // Clave: customerPhone

/**
 * El Router es el núcleo del sistema Multi-tenant.
 * Recibe un mensaje entrante (ej. de WhatsApp) e identifica a qué cliente
 * pertenece la conversación, para instanciar el Agente correcto.
 */
export const routeIncomingMessage = async (
  recipientPhone: string, // El número de WhatsApp del bot al que el usuario escribió (Línea del Bot)
  senderPhone: string,    // El número de WhatsApp de la persona que escribe (Cliente o Agente)
  messageText: string,
  sendMessageFn?: (to: string, text: string) => Promise<any>,
  sendVoiceFn?: (to: string, filePath: string) => Promise<any>,
  fallbackTenantId?: string
): Promise<string | undefined> => {
  console.log(`[Router] Nuevo mensaje recibido en la línea: ${recipientPhone} de ${senderPhone} (Tenant: ${fallbackTenantId || 'auto'})`);

  // 1. Identificar el Tenant (Cliente) desde la Base de Datos
  let clientConfig = await getClientConfigByPhone(recipientPhone);

  if (!clientConfig && fallbackTenantId) {
    console.log(`[Router] 🔍 Buscando cliente por fallbackTenantId: ${fallbackTenantId}`);
    const { getClientConfigById } = require('./config');
    clientConfig = await getClientConfigById(fallbackTenantId);
  }

  if (!clientConfig) {
    console.error(`[Router] ❌ No se encontró cliente asociado al número ${recipientPhone} ni ID ${fallbackTenantId}`);
    return;
  }

  // 2. Control de Facturación / Estado de Cuenta
  if (clientConfig.status !== 'active') {
    console.warn(`[Router] ⚠️ El cliente ${clientConfig.name} (ID: ${clientConfig.id}) tiene la cuenta bloqueada (estado: ${clientConfig.status}).`);
    return "Lo siento, este servicio se encuentra suspendido temporalmente por mantenimiento de cuenta.";
  }

  const clientId = clientConfig.id;
  const cleanMessage = messageText.trim().toLowerCase();
  const senderDigits = normalizePhoneDigits(senderPhone) || senderPhone;

  // --- MODELO DE TRASPASO HUMANO (HUMAN TAKEOVER) ---

  // Resolver identidad completa de dueño/admin (agent_contacts, clients.owner_phone, users globales/admin_tenant)
  const ownerIdentity = await resolveAuthorizedWhatsAppOwner(clientId, senderPhone);
  const agentData = ownerIdentity.matchedAgent ?? (await findMatchingAgentByPhone(clientId, senderPhone));
  const isAgent = agentData !== null;
  const canonicalAgentPhone = ownerIdentity.canonicalPhone || agentData?.phone || senderDigits;
  const isSessionActive = ownerIdentity.isKnownOwnerOrAdmin
    ? await hasActiveWaOwnerSession(clientId, senderDigits || senderPhone)
    : false;
  const isAdminSessionReady = ownerIdentity.isKnownOwnerOrAdmin && isSessionActive;

  // ==========================================
  // CASO A: QUIEN ESCRIBE ES ADMIN VERIFICADO O ASESOR HUMANO
  // ==========================================
  if (ownerIdentity.isKnownOwnerOrAdmin || (isAgent && agentData)) {
    const agentName = ownerIdentity.isKnownOwnerOrAdmin
      ? ownerIdentity.name
      : agentData?.name || 'Asesor';

    // Buscar si este contacto está respondiendo activamente como asesor asignado a un cliente
    const adminActiveSessionRes = isAgent
      ? await pool.query(
          `SELECT id, customer_phone, customer_name, interacted_with_agent
           FROM takeover_sessions 
           WHERE client_id = $1 AND current_agent_phone IN ($2, $3, $4) AND status = 'active'
           LIMIT 1`,
          [clientId, canonicalAgentPhone, senderDigits, senderPhone]
        )
      : { rows: [] as any[] };
    const hasActiveTakeover = adminActiveSessionRes.rows.length > 0;

    // A.0 Comandos rápidos para cerrar sesión de Modo Dueño o pasar a vista cliente de prueba
    const ownerLogoutMode = ownerIdentity.isKnownOwnerOrAdmin
      ? isOwnerLogoutIntent(messageText)
      : null;
    if (
      ownerLogoutMode &&
      (cleanMessage.startsWith('/') || isSessionActive)
    ) {
      await revokeWaOwnerSession(clientId, senderDigits || senderPhone);
      const logoutReply =
        ownerLogoutMode === 'client_test'
          ? '🔒 *Sesión de Modo Dueño cerrada* · 👤 *Modo Cliente de Prueba activado.*\nYa puedes probar el bot como un visitante normal. Cuando quieras volver al panel gerencial, escribe */admin*.'
          : isSessionActive
            ? '🔒 *Sesión de Modo Dueño cerrada con éxito.* Ya no tienes privilegios administrativos activos en este chat. Para volver a ingresar, escribe */admin* (se solicitará nuevamente tu usuario, contraseña y MFA).'
            : '🔒 *Sesión cerrada.* No tenías una sesión de Modo Dueño activa en este chat. Cuando quieras entrar al panel gerencial, escribe */admin*.';
      pool.query(
        `INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
         VALUES ($1, $2, $3, $4, 0, 0, 0)`,
        [clientId, senderPhone, messageText, logoutReply]
      ).catch(() => {});
      return logoutReply;
    }

    // A.0.1 Si un Administrador / Dueño conocido tiene sesión activa (y no está respondiendo un traspaso asignado) -> Modo Dueño directo
    if (isAdminSessionReady && !hasActiveTakeover) {
      // Renovar la sesión deslizante en RAM + PostgreSQL
      await grantWaOwnerSession(clientId, senderDigits || senderPhone, {
        userName: agentName,
        isGlobalAdmin: ownerIdentity.isGlobalAdmin,
      });

      // Comandos rápidos de disponibilidad si también figura en agent_contacts
      if (agentData && (cleanMessage === '/out' || cleanMessage === '/busy')) {
        await pool.query(
          `UPDATE agent_contacts SET status = 'offline' WHERE id = $1 AND client_id = $2`,
          [agentData.id, clientId]
        );
        console.log(`[Router] 👤 Administrador ${agentName} (${senderDigits}) se puso ausente.`);
        return `Te has puesto en modo ausente. Ya no recibirás alertas de nuevos clientes. Para ponerte disponible responde /in`;
      }

      if (agentData && (cleanMessage === '/in' || cleanMessage === '/online')) {
        await pool.query(
          `UPDATE agent_contacts SET status = 'online' WHERE id = $1 AND client_id = $2`,
          [agentData.id, clientId]
        );
        console.log(`[Router] 👤 Administrador ${agentName} (${senderDigits}) se puso en línea.`);
        return `Te has puesto en línea. Volverás a recibir alertas de clientes en espera.`;
      }

      // Confirmación SÍ/NO determinista (Costo $0 tokens) — soporta también clicks de botones QUICK_REPLY / button_reply
      const normalizedConfirmText =
        /^(?:owner_approve|owner_confirm|aprobar|confirmar)\b/i.test(cleanMessage)
          ? 'sí'
          : /^(?:owner_reject|rechazar)\b/i.test(cleanMessage)
            ? 'no'
            : messageText;
      const pendingActionRes = await handleOwnerPendingConfirmation(clientId, senderPhone, normalizedConfirmText, agentName);
      if (pendingActionRes.handled && pendingActionRes.response) {
        pool.query(
          `INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
           VALUES ($1, $2, $3, $4, 0, 0, 0)`,
          [clientId, senderPhone, messageText, pendingActionRes.response]
        ).catch(() => {});
        return pendingActionRes.response;
      }

      // Validar cuota IA / suscripción (el Super-Admin en 'admin' no se bloquea por cuota comercial)
      let allowOwnerAdvanced = ownerIdentity.isGlobalAdmin || clientId === 'admin';
      if (clientId !== 'admin') {
        const adminQuota = await getAiQuotaStatus(clientId);
        if (!adminQuota.allowed) {
          const quotaMsg =
            adminQuota.reason === 'subscription_suspended'
              ? `🔒 *Cuenta en Modo Solo Lectura:* la suscripción de *${clientConfig.name}* está vencida. Reactívala desde el panel administrativo para reanudar el asistente IA.`
              : `🛑 *Tope Mensual IA Alcanzado (${adminQuota.usedTurns}/${adminQuota.limitTurns}):* Puedes activar una recarga (+1.000 turnos / +200 audios por $29.900 COP) en tu panel para continuar usando el Modo Dueño.`;
          return quotaMsg;
        }
        const ownerPlan = getPlanDefinition(adminQuota.planTier);
        allowOwnerAdvanced = allowOwnerAdvanced || Boolean(ownerPlan.features.owner_wa_advanced);
      }

      const boldCreds = await getBoldCredentials(clientId).catch(() => null);

      console.log(`[Router] 🛡️ Ejecutando Modo Dueño para +${senderPhone} (${agentName}) en ${clientConfig.name}`);
      const adminClientConfig = {
        ...clientConfig,
        systemPrompt:
          clientId === 'admin'
            ? `Eres el asistente ejecutivo interno (Modo Dueño / Super-Admin) de ${clientConfig.name} (Frant ERP). Hablas con el administrador autorizado ${agentName}. Responde de forma directa, técnica y exacta usando tus herramientas (resumen del negocio y plataforma, stock, cartera, solicitudes IA, cobros, tareas). Nunca lo trates como un prospecto comercial nuevo. Si pregunta cómo cerrar sesión, indícale escribir */salir* (o *cerrar sesión*), o */cliente* para probar el bot como visitante.`
            : `Eres el asistente administrativo interno (Modo Dueño) de ${clientConfig.name}. Tu objetivo es ayudar al equipo autorizado a consultar ventas del día, caja, citas, inventario, estados de cuenta de clientes, cartera, asignaciones de tareas y operaciones gerenciales permitidas en su plan. Escribe siempre de forma corta, ejecutiva, exacta y profesional en español. Si pregunta cómo cerrar sesión, indícale escribir */salir* (o *cerrar sesión*), o */cliente* para probar el bot como visitante.`,
        activeTools: [...clientConfig.activeTools, 'consultarInventario', 'consultarEstadoCuenta', 'reportarPago', 'asignarTarea']
      };

      const agent = new AIAgent(adminClientConfig);
      const agentResponse = await agent.processMessage(messageText, senderPhone, sendVoiceFn, {
        isVerifiedAdmin: true,
        allowOwnerAdvancedTools: allowOwnerAdvanced,
        boldEnabled: Boolean(boldCreds?.enabled),
        sendMessageFn,
        modelOverride: GEMINI_TOOLS_MODELS[0],
      });
      const { text: responseText, inputTokens, outputTokens, modelUsed } = agentResponse;

      if (modelUsed !== 'semantic_cache' && modelUsed !== 'error' && (inputTokens > 0 || outputTokens > 0)) {
        await recordAiQuotaConsumption(clientId, { countTurn: true });
      }

      try {
        const estimatedCost = estimateGeminiCostUsd(modelUsed, inputTokens, outputTokens);
        await pool.query(`
          INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
        `, [clientId, senderPhone, messageText, responseText, inputTokens, outputTokens, estimatedCost]);
      } catch (dbError) {
        console.error('[Router] Error al registrar métricas de interacción admin:', dbError);
      }

      return responseText;
    }

    // A.0.2 Dueño/Admin conocido SIN sesión activa todavía:
    // - Si pide explícitamente Modo Dueño, dice ser el admin o consulta métricas privadas -> enviar Flow / /auth-fast SIEMPRE (incluso en 'admin').
    // - En tenants comerciales (no 'admin') cuyo dueño ya verificó previamente en BD, pedir login ante cualquier mensaje no de prueba.
    const ownerExplicitAuthRequest = isOwnerLoginIntent(messageText);
    if (
      ownerIdentity.isKnownOwnerOrAdmin &&
      !isSessionActive &&
      (ownerExplicitAuthRequest || (clientId !== 'admin' && ownerIdentity.isVerifiedAgentInDb))
    ) {
      const promptIntro =
        `🔐 *Acceso Modo Dueño — ${clientConfig.name}*\nHola *${agentName}*, tu número está reconocido como administrador. Confirma tu usuario y contraseña para activar la sesión gerencial:\n\n_(Si solo estás probando el bot como cliente, ignora este paso o escribe */cliente*.)_`;
      const loginPrompt = await dispatchOwnerLoginPrompt(clientId, senderDigits || senderPhone, promptIntro);
      return loginPrompt.sentNativeFlow ? undefined : loginPrompt.fallbackText;
    }

    // Si es un dueño conocido en 'admin' enviando un mensaje de prueba comercial normal (sin intención admin ni takeover activo), continuar al flujo normal (CASO B) sin atraparlo en A.4 ni en waiting_fallback.
    if (ownerIdentity.isKnownOwnerOrAdmin && !hasActiveTakeover && (!isAgent || ownerIdentity.isGlobalAdmin || agentData?.role === 'admin' || agentData?.role === 'gerente')) {
      // Limpiar cualquier sesión residual de takeover cliente que pudiera haberse creado antes para el dueño
      await pool.query(
        `UPDATE takeover_sessions SET status = 'closed', updated_at = NOW()
         WHERE client_id = $1 AND customer_phone IN ($2, $3) AND status IN ('active', 'waiting_fallback')`,
        [clientId, senderPhone, senderDigits]
      ).catch(() => {});
    } else if (isAgent && agentData) {
      // FLUJO DE ASESOR OPERATIVO (no admin o atendiendo traspasos)

    // A.1 Manejar Comandos de Estado del Asesor (/out y /in)
    if (cleanMessage === '/out' || cleanMessage === '/busy') {
      await pool.query(
        `UPDATE agent_contacts SET status = 'offline' WHERE id = $1 AND client_id = $2`,
        [agentData.id, clientId]
      );
      console.log(`[Router] 👤 Asesor ${agentName} (${senderDigits}) se puso ausente.`);
      return `Te has puesto en modo ausente. Ya no recibirás alertas de nuevos clientes. Para ponerte disponible responde /in`;
    }

    if (cleanMessage === '/in' || cleanMessage === '/online') {
      await pool.query(
        `UPDATE agent_contacts SET status = 'online' WHERE id = $1 AND client_id = $2`,
        [agentData.id, clientId]
      );
      console.log(`[Router] 👤 Asesor ${agentName} (${senderDigits}) se puso en línea.`);
      return `Te has puesto en línea. Volverás a recibir alertas de clientes en espera.`;
    }

    // A.2 Verificar si este asesor tiene una confirmación pendiente (si/no de disponibilidad tardía)
    const pendingConfirm = pendingAgentConfirmations.get(senderDigits) || pendingAgentConfirmations.get(senderPhone);
    if (pendingConfirm) {
      if (cleanMessage === 'si' || cleanMessage === 'sí') {
        // El asesor quiere conectarse tardíamente con el cliente.
        // Primero verificamos si el cliente no ha interactuado ya con otro asesor humano.
        const sessionRes = await pool.query(
          `SELECT id, current_agent_phone, interacted_with_agent 
           FROM takeover_sessions 
           WHERE client_id = $1 AND customer_phone = $2 AND status IN ('active', 'waiting_fallback')
           LIMIT 1`,
          [clientId, pendingConfirm.customerPhone]
        );

        if (sessionRes.rows.length === 0 || sessionRes.rows[0].interacted_with_agent) {
          pendingAgentConfirmations.delete(senderDigits);
          pendingAgentConfirmations.delete(senderPhone);
          return "El cliente ya está siendo atendido por otro asesor.";
        }

        const session = sessionRes.rows[0];

        // Guardamos la confirmación pendiente del cliente
        pendingCustomerConfirmations.set(pendingConfirm.customerPhone, {
          clientId,
          agentPhone: canonicalAgentPhone,
          agentName,
          sessionId: session.id
        });

        // Enviar propuesta al cliente
        if (sendMessageFn) {
          const clientPrompt = `Hola ${pendingConfirm.customerName}, nuestro asesor ${agentName} ya está disponible y quiere atenderte. ¿Deseas que te comunique con ${agentName} o prefieres seguir conmigo? (Responde sí / no)`;
          await sendMessageFn(normalizePhoneDigits(pendingConfirm.customerPhone) || pendingConfirm.customerPhone, clientPrompt);
        }

        pendingAgentConfirmations.delete(senderDigits);
        pendingAgentConfirmations.delete(senderPhone);
        return `Se ha enviado la consulta al cliente. Por favor espera a que confirme si desea hablar contigo.`;
      } 
      
      if (cleanMessage === 'no') {
        pendingAgentConfirmations.delete(senderDigits);
        pendingAgentConfirmations.delete(senderPhone);
        return "Operación cancelada. El cliente continuará con el asistente virtual.";
      }

      return "Por favor responde únicamente SI o NO.";
    }

    // A.3 Verificar si este asesor es el asignado actualmente a una sesión de traspaso activa
    const activeSessionRes = await pool.query(
      `SELECT id, customer_phone, customer_name, interacted_with_agent,
              COALESCE(awaiting_agent_wakeup, FALSE) AS awaiting_agent_wakeup,
              pending_context_summary, department
       FROM takeover_sessions 
       WHERE client_id = $1 AND current_agent_phone IN ($2, $3, $4) AND status = 'active'
       ORDER BY updated_at DESC
       LIMIT 1`,
      [clientId, canonicalAgentPhone, senderDigits, senderPhone]
    );

    if (activeSessionRes.rows.length > 0) {
      const session = activeSessionRes.rows[0];
      const customerPhone = session.customer_phone;

      // Si el asesor venía del enlace despertador (wa.me/<negocio>?text=ok), entregarle el contexto en WhatsApp
      // sin reenviar el "ok" al cliente.
      if (session.awaiting_agent_wakeup && cleanMessage !== '/close' && cleanMessage !== '/terminar') {
        const wakeupResult = await deliverPendingTakeoverOnAdvisorWakeup({
          clientId,
          sessionId: session.id,
          customerName: session.customer_name || 'Cliente',
          customerPhone,
          department: session.department || 'recepcion',
          pendingContextSummary: session.pending_context_summary || null,
          advisorMessageText: messageText,
        });
        if (wakeupResult.interceptMessage) {
          return wakeupResult.advisorReply;
        }
      }

      // Comando especial para cerrar la sesión y reactivar la IA
      if (cleanMessage === '/close' || cleanMessage === '/terminar') {
        await pool.query(
          `UPDATE takeover_sessions 
           SET status = 'closed', updated_at = NOW() 
           WHERE id = $1`,
          [session.id]
        );
        console.log(`[Router] 🔓 Traspaso finalizado por el agente. IA reactivada para el cliente ${customerPhone}.`);
        
        if (sendMessageFn) {
          await sendMessageFn(customerPhone, "El asesor humano ha finalizado la sesión. El Asistente Virtual (IA) vuelve a estar activo para ayudarte.");
        }

        return `[System] Sesión finalizada con el cliente ${customerPhone}. La IA vuelve a estar activa.`;
      }

      // Si es la primera respuesta del asesor al cliente, marcamos que ha interactuado
      if (!session.interacted_with_agent) {
        await pool.query(
          `UPDATE takeover_sessions SET interacted_with_agent = TRUE WHERE id = $1`,
          [session.id]
        );
      }

      // Reenviar mensaje del agente al cliente
      console.log(`[Router] ➡️ AGENTE responde: Reenviando mensaje del Agente (${senderPhone}) al Cliente (${customerPhone}): "${messageText}"`);
      if (sendMessageFn) {
        await sendMessageFn(customerPhone, messageText);
      }
      return `[Proxy para Cliente ${customerPhone}]: ${messageText}`;
    }

    // A.4 Si el asesor escribe un mensaje común (sin tener sesión activa asignada), 
    // asumimos que responde tarde a una alerta anterior.
    const unservedSessionRes = await pool.query(
      `SELECT id, customer_phone, customer_name, updated_at
       FROM takeover_sessions
       WHERE client_id = $1 
         AND status IN ('active', 'waiting_fallback') 
         AND interacted_with_agent = FALSE
       ORDER BY created_at DESC LIMIT 1`
    );

    if (unservedSessionRes.rows.length > 0) {
      const session = unservedSessionRes.rows[0];
      const customerPhone = session.customer_phone;
      const customerName = session.customer_name || 'Cliente';

      // Obtener el último mensaje del cliente para ponérselo en contexto al asesor
      const lastMsgRes = await pool.query(
        `SELECT message_text, timestamp FROM interactions 
         WHERE client_id = $1 AND sender_phone = $2 
         ORDER BY timestamp DESC LIMIT 1`,
        [clientId, customerPhone]
      );
      
      const lastMsgText = lastMsgRes.rows.length > 0 ? lastMsgRes.rows[0].message_text : 'Hola';
      const lastMsgTime = lastMsgRes.rows.length > 0 
        ? new Date(lastMsgRes.rows[0].timestamp).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) 
        : 'hace unos momentos';

      // Registrar la confirmación pendiente del asesor
      pendingAgentConfirmations.set(senderDigits, {
        clientId,
        customerPhone,
        customerName,
        agentName
      });

      return `El cliente no ha interactuado con un agente humano. El último mensaje del cliente fue el ${lastMsgTime} y dijo: "${lastMsgText}". ¿Desea mandar notificación al cliente de que ya estás disponible? si/no`;
    }

    return "No tienes ningún cliente asignado activamente en este momento.";
    }
  }

  // ==========================================
  // CASO B: QUIEN ESCRIBE ES EL CLIENTE FINAL (O DUEÑO PROBANDO COMO CLIENTE)
  // ==========================================

  // B.1 Buscar si el cliente tiene una confirmación pendiente sobre conectar con un asesor rezagado
  const customerConfirm = pendingCustomerConfirmations.get(senderPhone);
  if (customerConfirm) {
    if (cleanMessage === 'si' || cleanMessage === 'sí' || cleanMessage === '1') {
      // El cliente acepta hablar con el asesor rezagado
      await pool.query(
        `UPDATE takeover_sessions 
         SET current_agent_phone = $1, interacted_with_agent = TRUE, status = 'active', assigned_at = NOW() 
         WHERE id = $2`,
        [customerConfirm.agentPhone, customerConfirm.sessionId]
      );

      console.log(`[Router] 👤 Cliente ${senderPhone} conectado con asesor rezagado ${customerConfirm.agentName}.`);

      if (sendMessageFn) {
        await sendMessageFn(customerConfirm.agentPhone, `Has reanudado la conversación con el cliente.`);
      }

      pendingCustomerConfirmations.delete(senderPhone);
      return `Conectado con el asesor ${customerConfirm.agentName}.`;
    }

    if (cleanMessage === 'no' || cleanMessage === '2') {
      // El cliente prefiere seguir con la IA
      await pool.query(
        `UPDATE takeover_sessions SET status = 'closed', updated_at = NOW() WHERE id = $1`,
        [customerConfirm.sessionId]
      );

      if (sendMessageFn) {
        await sendMessageFn(customerConfirm.agentPhone, `El cliente prefirió continuar con el Asistente Virtual.`);
      }

      pendingCustomerConfirmations.delete(senderPhone);
      return "¡Perfecto! Continuaremos con el Asistente Virtual (IA). ¿En qué te puedo colaborar ahora?";
    }

    return "Por favor responde 'si' para hablar con el asesor, o 'no' para seguir conmigo.";
  }

  // Cerrar sesiones fallback antiguas (>30 min) para que ningún contacto quede atrapado indefinidamente
  await pool.query(
    `UPDATE takeover_sessions
     SET status = 'closed', updated_at = NOW()
     WHERE client_id = $1 AND customer_phone = $2 AND status = 'waiting_fallback'
       AND COALESCE(assigned_at, updated_at, created_at) < NOW() - INTERVAL '30 minutes'`,
    [clientId, senderPhone]
  ).catch(() => {});

  // B.2 Buscar si el cliente tiene una sesión de traspaso activa (los dueños conocidos nunca quedan atrapados como cliente)
  const takeoverRes = ownerIdentity.isKnownOwnerOrAdmin
    ? { rows: [] as any[] }
    : await pool.query(
        `SELECT id, status, current_agent_phone, customer_name, interacted_with_agent
         FROM takeover_sessions 
         WHERE client_id = $1 AND customer_phone = $2 AND status IN ('active', 'waiting_fallback') 
         LIMIT 1`,
        [clientId, senderPhone]
      );

  if (takeoverRes.rows.length > 0) {
    const session = takeoverRes.rows[0];
    const customerName = session.customer_name || 'Cliente';

    // B.2.1 El cliente está en el menú de Fallback (nadie contestó en toda la cascada)
    if (session.status === 'waiting_fallback') {
      if (cleanMessage === 'ia') {
        await pool.query(`UPDATE takeover_sessions SET status = 'closed' WHERE id = $1`, [session.id]);
        return "¡Perfecto! He reactivado el Asistente Virtual (IA). ¿En qué te puedo colaborar ahora?";
      }

      if (cleanMessage === 'reintentar' || cleanMessage === 'intentar una vez más' || cleanMessage === 'intentar') {
        // Buscar el primer asesor en línea disponible
        const onlineAgentsRes = await pool.query(
          `SELECT name, phone FROM agent_contacts WHERE client_id = $1 AND status = 'online' ORDER BY priority ASC LIMIT 1`,
          [clientId]
        );

        if (onlineAgentsRes.rows.length > 0) {
          const firstAgent = onlineAgentsRes.rows[0];
          await pool.query(
            `UPDATE takeover_sessions 
             SET status = 'active', current_agent_phone = $1, escalation_index = 0, assigned_at = NOW(), interacted_with_agent = FALSE 
             WHERE id = $2`,
            [firstAgent.phone, session.id]
          );

          if (sendMessageFn) {
            // Enviar alerta al primer asesor con contexto del cliente
            const contextSummary = await buildCustomerConversationContext(clientId, senderPhone, messageText);
            const alertMsg = `⚠️ *REINTENTO DE TRASPASO:* ${customerName} (+${senderPhone}) sigue esperando atención humana.\n\n${contextSummary}\n\n*Instrucciones del Chat:*\n• Escribe cualquier respuesta aquí para contestarle.\n• Responde */close* para cerrar el traspaso.\n• Responde */out* para ponerte ausente.`;
            await sendMessageFn(normalizePhoneDigits(firstAgent.phone) || firstAgent.phone, alertMsg);
          }

          return "Entendido. Intentaré comunicarte de nuevo, por favor dame dos minutos.";
        } else {
          return "Lo siento, parece que no hay asesores en línea en este momento. Escribe 'IA' para seguir conversando conmigo o 'Llamada' para que te contactemos por teléfono.";
        }
      }

      if (cleanMessage === 'llamada') {
        // Enviar alerta de llamada a todos los asesores en línea
        const onlineAgentsRes = await pool.query(
          `SELECT phone FROM agent_contacts WHERE client_id = $1 AND status = 'online'`,
          [clientId]
        );

        if (sendMessageFn) {
          for (const agent of onlineAgentsRes.rows) {
            await sendMessageFn(
              normalizePhoneDigits(agent.phone) || agent.phone,
              `☎️ *SOLICITUD DE LLAMADA:* ${customerName} (+${senderPhone}) solicita que lo llamen por teléfono.`
            );
          }
        }

        await pool.query(`UPDATE takeover_sessions SET status = 'closed' WHERE id = $1`, [session.id]);
        return "Entendido. He registrado tu solicitud de llamada. Un asesor se comunicará contigo lo antes posible. Mientras tanto, he reactivado el Asistente Virtual (IA). ¿Qué deseas consultar?";
      }

      return "El asistente virtual está pausado. Por favor, selecciona una de las opciones: escribe 'IA' para hablar con el bot, 'Reintentar' para intentar de nuevo con un asesor, o 'Llamada' para solicitar que te llamemos.";
    }

    // B.2.2 Sesión de traspaso activa (esperando o platicando con un asesor asignado)
    if (cleanMessage === 'ia') {
      await pool.query(`UPDATE takeover_sessions SET status = 'closed' WHERE id = $1`, [session.id]);
      
      if (sendMessageFn && session.current_agent_phone) {
        await sendMessageFn(session.current_agent_phone, `ℹ️ INFO: El cliente +${senderPhone} ha vuelto a activar el Asistente Virtual (IA) y finalizado la espera.`);
      }

      return "¡Perfecto! He reactivado el Asistente Virtual (IA). ¿En qué te puedo colaborar ahora?";
    }

    // Reenviar el mensaje del cliente al asesor asignado
    if (session.current_agent_phone && sendMessageFn) {
      await sendMessageFn(
        normalizePhoneDigits(session.current_agent_phone) || session.current_agent_phone,
        `[Cliente +${senderPhone}]: ${messageText}`
      );
    }

    // Actualizamos el timestamp de la sesión
    await pool.query(
      `UPDATE takeover_sessions SET updated_at = NOW() WHERE id = $1`,
      [session.id]
    );

    return "🤖 El asistente virtual está pausado y tu conversación fue transferida a un asesor humano. Si deseas hablar con el bot de nuevo en cualquier momento, escribe 'IA'.";
  }

  // B.2.5 Solicitud de Modo Dueño por administrador (ahora habilitado también para 'admin')
  if (isOwnerLoginIntent(messageText)) {
    const loginPrompt = await dispatchOwnerLoginPrompt(
      clientId,
      senderDigits,
      `🔐 *Acceso Modo Dueño — ${clientConfig.name}*\nAutentícate con tu usuario y contraseña de administrador para consultar ventas, caja, DIAN y pedidos en tiempo real.`
    );
    return loginPrompt.sentNativeFlow ? undefined : loginPrompt.fallbackText;
  }

  // B.3 Detectar si el cliente solicita EXPLÍCITAMENTE hablar con un humano (opción 6 / botón asesor / frase explícita)
  const isRequestingHuman =
    !ownerIdentity.isKnownOwnerOrAdmin && isExplicitHumanTakeoverRequest(messageText);
  if (isRequestingHuman) {
    console.log(`[Router] ⚠️ Cliente ${senderPhone} solicita atención humana. Iniciando traspaso con contexto.`);
    return await initiateHumanTakeover({
      clientId,
      senderPhone,
      messageText,
      sendMessageFn,
    });
  }

  // --- FLUJO CONVERSACIONAL DE IA & OPTIMIZACIONES ---

  console.log(`[Router] Mensaje ruteado al cliente: ${clientConfig.name} (ID: ${clientConfig.id})`);

  // 1. Guardrail Perimetral: Bloqueo de Prompt Injection y temas ajenos al negocio (Costo $0 tokens)
  const guardrailCheck = GuardrailsService.validateIncoming(messageText, clientConfig.name, clientConfig.category || 'general');
  if (!guardrailCheck.allowed && guardrailCheck.response) {
    console.log(`[Router] 🛡️ Guardrail activado (${guardrailCheck.reason}). Respondiendo con contención (Costo $0 tokens).`);
    pool.query(`
      INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
      VALUES ($1, $2, $3, $4, 0, 0, 0)
    `, [clientId, senderPhone || 'desconocido', messageText, guardrailCheck.response]).catch(() => {});

    return guardrailCheck.response;
  }

  // 2. Fast-Path Router: Respuestas deterministas a preguntas frecuentes (Horarios, Ubicación, Métodos de Pago, Catálogo) (Costo $0 tokens)
  if (clientId === 'admin') {
    cancelPendingSalesNudge(clientId, senderDigits || senderPhone).catch(() => {});
  }

  const fastPathCheck = await FastPathService.checkFastPath(messageText, clientConfig, senderPhone);
  if (fastPathCheck.handled && fastPathCheck.response) {
    console.log(`[Router] ⚡ Fast-Path activado (${fastPathCheck.intent}). Respondiendo con Costo $0 tokens.`);
    pool.query(`
      INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
      VALUES ($1, $2, $3, $4, 0, 0, 0)
    `, [clientId, senderPhone || 'desconocido', messageText, fastPathCheck.response]).catch(() => {});

    if (clientId === 'admin') {
      scheduleSalesDiagnosticNudgeIfEligible({
        clientId,
        senderPhone: senderDigits || senderPhone,
        prospectName: extractProspectNameFromFirstMessage(messageText),
        botReply: fastPathCheck.response,
      }).catch(() => {});
    }

    return fastPathCheck.response;
  }

  // 2.5 Control estricto de Tope Mensual IA / Degradación Determinista ($0 tokens)
  const quotaStatus = await getAiQuotaStatus(clientId);
  if (!quotaStatus.allowed) {
    console.log(`[Router] 🛑 Tope IA alcanzado (${quotaStatus.reason}) para ${clientConfig.name}. Degradando a menú determinista ($0 tokens).`);
    const fallbackMenu = await FastPathService.checkFastPath('hola', clientConfig, senderPhone);
    const fallbackReply =
      quotaStatus.reason === 'subscription_suspended'
        ? `Hola, gracias por comunicarte con *${clientConfig.name}*. En este momento nuestra línea automática está pausada temporalmente. Puedes comunicarte directamente con un asesor de la tienda.`
        : `${fallbackMenu.response || `¡Hola! Gracias por escribir a *${clientConfig.name}*.`}\n\n_(Responde *1 a 6* para consultas rápidas o *6* para hablar con un asesor humano.)_`;

    pool.query(`
      INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
      VALUES ($1, $2, $3, $4, 0, 0, 0)
    `, [clientId, senderPhone || 'desconocido', messageText, fallbackReply]).catch(() => {});

    return fallbackReply;
  }

  const publicBoldCreds = await getBoldCredentials(clientId).catch(() => null);

  // 3. Instanciar el Agente con la configuración del Cliente
  const agent = new AIAgent(clientConfig);

  // 4. Procesar el mensaje (RAG, LLM, Tools)
  const agentResponse = await agent.processMessage(messageText, senderPhone, sendVoiceFn, {
    isVerifiedAdmin: false,
    allowOwnerAdvancedTools: false,
    boldEnabled: Boolean(publicBoldCreds?.enabled),
    sendMessageFn,
  });
  const { text: responseText, inputTokens, outputTokens, modelUsed } = agentResponse;

  if (modelUsed !== 'semantic_cache' && modelUsed !== 'error' && (inputTokens > 0 || outputTokens > 0)) {
    await recordAiQuotaConsumption(clientId, { countTurn: true });
  }

  console.log(`[Router] Respuesta generada: ${responseText} (Prompt Tokens: ${inputTokens}, Candidate Tokens: ${outputTokens}, Model: ${modelUsed})`);

  if (clientId === 'admin' && responseText) {
    scheduleSalesDiagnosticNudgeIfEligible({
      clientId,
      senderPhone: senderDigits || senderPhone,
      prospectName: extractProspectNameFromFirstMessage(messageText),
      botReply: responseText,
    }).catch(() => {});
  }

  // 5. Registrar Métricas de la Interacción en la Base de Datos
  try {
    const estimatedCost = estimateGeminiCostUsd(modelUsed, inputTokens, outputTokens);

    await pool.query(`
      INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `, [clientId, senderPhone || 'desconocido', messageText, responseText, inputTokens, outputTokens, estimatedCost]);

  } catch (dbError) {
    console.error('[Router] Error al registrar métricas de interacción:', dbError);
  }

  // 6. Si es el primer mensaje del cliente en su bot propio (no admin ni exento VIP), enviamos el gancho de conversión al dueño
  if (
    clientId !== 'admin' &&
    clientId !== 'client_admin' &&
    !clientConfig.isBillingExempt &&
    !clientConfig.firstMessageNotified
  ) {
    try {
      console.log(`[Router] 🎯 ¡Primer mensaje detectado para el cliente ${clientConfig.name}! Activando gancho de conversión...`);
      
      // Actualizar flag en DB para no volver a notificar
      await pool.query(
        `UPDATE clients SET first_message_notified = TRUE WHERE id = $1`,
        [clientId]
      );
      
      // Mandar el mensaje al dueño del negocio (ownerPhone)
      const ownerPhone = clientConfig.ownerPhone || clientConfig.phoneNumber;
      if (ownerPhone && sendMessageFn) {
        const conversionMsg = `🎉 ¡Felicitaciones! Tu agente IA de *${clientConfig.name}* acaba de responder su primera interacción en vivo en Frant ERP.\n\nConoce nuestros planes oficiales para escalar tu operación (todos con 14 días gratis):\n\n1️⃣ *Esencial* ($129.000 COP/mes · 1 sede, POS, inventario y 500 turnos IA)\n2️⃣ *Crecimiento ⭐* ($269.000 COP/mes · 2 sedes, usuarios ilimitados, P&G y Modo Dueño)\n3️⃣ *Escala* ($549.000 COP/mes · 3 sedes, Contabilidad PUC/Exógena, Nómina e IA CFO)\n\nY si emites ante la DIAN directo con Frant, sumas paquetes anuales desde $219.000/año (FE) o $79.000/año (CUNE). Administra todo desde tu panel. 🚀`;
        
        // Esperamos un pequeño delay de 3 segundos para que no se encime con la respuesta del cliente
        setTimeout(async () => {
          try {
            await sendMessageFn(ownerPhone, conversionMsg);
            console.log(`[Router] ✅ Gancho de conversión enviado al dueño: ${ownerPhone}`);
          } catch (sendErr: any) {
            console.error('[Router] Error al enviar mensaje de conversión al dueño:', sendErr.message);
          }
        }, 3000);
      }
    } catch (err: any) {
      console.error('[Router] Error en flujo de gancho de conversión:', err);
    }
  }

  return responseText;
};
