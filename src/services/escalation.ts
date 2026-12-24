import { pool, isDbConnectionError } from '../database/postgres';
import {
    buildCustomerConversationContext,
    normalizePhoneDigits,
} from './humanTakeoverContextService';

let pollerInterval: NodeJS.Timeout | null = null;

export const startEscalationService = (
    sendMessageFn: (to: string, text: string) => Promise<any>
) => {
    if (pollerInterval) return;

    console.log("[Escalation Service] 🕒 Servicio de escalamiento en cascada iniciado.");

    pollerInterval = setInterval(async () => {
        try {
            // Buscar sesiones de traspaso que lleven más de 1 minuto sin interacción del agente
            const sessionsRes = await pool.query(`
                SELECT id, client_id, customer_phone, escalation_index, current_agent_phone, customer_name, department
                FROM takeover_sessions
                WHERE status = 'active'
                  AND interacted_with_agent = FALSE
                  AND assigned_at < NOW() - INTERVAL '1 minute'
            `);

            if (sessionsRes.rows.length === 0) return;

            // Optimización de rendimiento: consultar todos los agentes en línea en una sola consulta por lote
            const clientIds = Array.from(new Set(sessionsRes.rows.map((s: any) => s.client_id)));
            const allAgentsRes = await pool.query(`
                SELECT client_id, department, name, phone, priority 
                FROM agent_contacts
                WHERE client_id = ANY($1::text[]) AND status = 'online'
                ORDER BY priority ASC
            `, [clientIds]);

            const agentsMap = new Map<string, any[]>();
            for (const ag of allAgentsRes.rows) {
                const key = `${ag.client_id}:${ag.department || 'recepcion'}`;
                if (!agentsMap.has(key)) {
                    agentsMap.set(key, []);
                }
                agentsMap.get(key)!.push(ag);
            }

            for (const session of sessionsRes.rows) {
                const clientId = session.client_id;
                const customerPhone = session.customer_phone;
                const customerName = session.customer_name || 'Cliente';
                const currentAgentPhone = session.current_agent_phone;
                const dept = session.department || 'recepcion';

                const onlineAgents = agentsMap.get(`${clientId}:${dept}`) || [];

                if (onlineAgents.length === 0) {
                    // Si no hay asesores en línea, ir a fallback inmediatamente
                    console.log(`[Escalation] ⚠️ No hay asesores en línea para el cliente ${clientId}. Ruteando a fallback.`);
                    const finalMsg = "Lo siento parece que todos nuestros agentes están ocupados en el momento puedes seguir platicando conmigo o podemos intentarlo una vez más, pero no te preocupes cuando uno de nuestros asesores esté disponible te lo haré saber. ¿Qué deseas hacer? (Responde 'IA', 'Reintentar' o 'Llamada')";
                    await sendMessageFn(customerPhone, finalMsg);
                    await pool.query(`
                        UPDATE takeover_sessions 
                        SET status = 'waiting_fallback', current_agent_phone = NULL, escalation_index = -1 
                        WHERE id = $1
                    `, [session.id]);
                    continue;
                }

                // Encontrar la posición del agente actual en la lista en línea (normalizando '+', '57', últimos 10 dígitos)
                const currentDigits = normalizePhoneDigits(String(currentAgentPhone || ''));
                const currentIndex = onlineAgents.findIndex((a: any) => {
                    const aDigits = normalizePhoneDigits(String(a.phone || ''));
                    if (aDigits === currentDigits) return true;
                    return aDigits.length >= 10 && currentDigits.length >= 10 && aDigits.slice(-10) === currentDigits.slice(-10);
                });
                const nextIndex = currentIndex + 1;

                if (nextIndex < onlineAgents.length) {
                    // Hay un siguiente asesor en la lista
                    const nextAgent = onlineAgents[nextIndex];
                    const cleanPrevAgent = normalizePhoneDigits(String(currentAgentPhone || ''));
                    const cleanNextAgent = normalizePhoneDigits(String(nextAgent.phone || ''));
                    
                    console.log(`[Escalation] 🔄 Escalando cliente ${customerPhone} de ${currentAgentPhone || 'Ninguno'} a ${nextAgent.name} (${cleanNextAgent})`);

                    // 1. Notificar al asesor anterior
                    if (cleanPrevAgent) {
                        const alertPrevAgent = `El cliente +${customerPhone} (${customerName}) fue reasignado a ${nextAgent.name} por falta de respuesta. Si quedas libre, puedes responder aquí para retomar cuando esté pendiente.`;
                        await sendMessageFn(cleanPrevAgent, alertPrevAgent).catch(err => 
                            console.error(`[Escalation] Error enviando alerta a asesor anterior ${cleanPrevAgent}:`, err)
                        );
                    }

                    // 2. Notificar al cliente
                    const alertCustomer = "Lo siento, nuestro primer asesor no respondió a tiempo. Te estoy comunicando con el siguiente asesor disponible, por favor espera un momento.";
                    await sendMessageFn(normalizePhoneDigits(customerPhone) || customerPhone, alertCustomer).catch(err => 
                        console.error(`[Escalation] Error enviando alerta al cliente ${customerPhone}:`, err)
                    );

                    // 3. Alertas al nuevo asesor CON CONTEXTO REAL DE CONVERSACIÓN
                    const contextSummary = await buildCustomerConversationContext(clientId, customerPhone);
                    const alertNextAgent = [
                        `⚠️ *TRASPASO ESCALADO:* ${customerName} (+${customerPhone}) requiere atención humana.`,
                        '',
                        contextSummary || 'El cliente solicitó hablar con un asesor humano.',
                        '',
                        '*Instrucciones del Chat:*',
                        '• Escribe cualquier respuesta aquí para contestarle.',
                        '• Responde */close* para devolver el chat a la IA.',
                        '• Responde */out* para ponerte ausente.'
                    ].join('\n');
                    await sendMessageFn(cleanNextAgent || nextAgent.phone, alertNextAgent).catch(err => 
                        console.error(`[Escalation] Error enviando alerta al siguiente asesor ${nextAgent.phone}:`, err)
                    );

                    // 4. Actualizar estado de la sesión en la base de datos
                    await pool.query(`
                        UPDATE takeover_sessions 
                        SET current_agent_phone = $1, escalation_index = $2, assigned_at = NOW()
                        WHERE id = $3
                    `, [nextAgent.phone, nextIndex, session.id]);

                } else {
                    // Se llegó al final de la lista de asesores sin respuesta
                    console.log(`[Escalation] 🏁 Fin de la lista de asesores para el cliente ${customerPhone}. Ofreciendo fallback.`);
                    
                    const finalMsg = "Lo siento parece que todos nuestros agentes están ocupados en el momento puedes seguir platicando conmigo o podemos intentarlo una vez más, pero no te preocupes cuando uno de nuestros asesores esté disponible te lo haré saber. ¿Qué deseas hacer? (Responde 'IA', 'Reintentar' o 'Llamada')";
                    await sendMessageFn(customerPhone, finalMsg).catch(err => 
                        console.error(`[Escalation] Error enviando mensaje de fallback al cliente ${customerPhone}:`, err)
                    );

                    // Poner sesión en estado 'waiting_fallback'
                    await pool.query(`
                        UPDATE takeover_sessions 
                        SET status = 'waiting_fallback', current_agent_phone = NULL, escalation_index = -1
                        WHERE id = $1
                    `, [session.id]);
                }
            }
        } catch (error) {
            if (isDbConnectionError(error)) {
                console.warn("[Escalation Service] ⚠️ Esperando reconexión con PostgreSQL...");
            } else {
                console.error("[Escalation Service] Error en ciclo de escalamiento:", error);
            }
        }
    }, 15000); // Ejecutar cada 15 segundos
};

export const stopEscalationService = () => {
    if (pollerInterval) {
        clearInterval(pollerInterval);
        pollerInterval = null;
        console.log("[Escalation Service] 🛑 Servicio de escalamiento en cascada detenido.");
    }
};
