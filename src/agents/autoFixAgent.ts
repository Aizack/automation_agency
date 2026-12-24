import { pool } from '../database/postgres';
import { GoogleGenAI } from '@google/genai';
import { GEMINI_LITE_PRIMARY } from '../config/geminiModels';
import { logAudit } from '../services/auditService';
import { notifySuperAdminEscalatedTicket } from '../services/supportTicketService';

export interface TicketFixResult {
  success: boolean;
  status: 'ai_resolved' | 'escalated_human';
  diagnosis: string;
  actionTaken: string;
}

/**
 * Agente de Diagnóstico y Auto-Fix Seguro (AI Self-Healing Endurecido)
 *
 * Reglas inquebrantables de integridad del sistema y contabilidad:
 * 1. CERO DELETE y CERO cambios a código fuente o esquema SQL.
 * 2. NUNCA confirmar cierres de caja (`pending_confirmation`), cambiar montos, fechas, saldos ni inventarios
 *    desde un ticket técnico (cualquier ajuste operativo se canaliza a Aprobaciones Gerenciales).
 * 3. Única auto-reparación permitida sobre BD: desbloqueo idempotente de un documento electrónico EXACTAMENTE
 *    referenciado cuyo estado esté en `'failed'` sin CUFE y con período contable abierto, dejando auditoría.
 * 4. Para errores técnicos reales o casos complejos, recopila contexto completo y escala a ingeniería humana.
 */
export async function runAutoFixAgent(clientId: string, ticketId: string): Promise<TicketFixResult> {
  try {
    const ticketRes = await pool.query(
      `SELECT * FROM support_tickets WHERE id = $1 AND client_id = $2`,
      [ticketId, clientId]
    );

    if (ticketRes.rows.length === 0) {
      return {
        success: false,
        status: 'escalated_human',
        diagnosis: 'Ticket no encontrado.',
        actionTaken: 'No se realizaron cambios.',
      };
    }

    const ticket = ticketRes.rows[0];
    const combinedText = `${ticket.title || ''} ${ticket.description || ''} ${ticket.stack_trace || ''}`;
    const lowerText = combinedText.toLowerCase();

    // 1. Diagnóstico SOLO LECTURA del entorno real del cliente (nunca muta nada)
    const [auditRes, clientRes, pendingShiftsRes, failedInvRes] = await Promise.all([
      pool.query(
        `SELECT module, action, description, created_at
         FROM system_audit_logs
         WHERE client_id = $1
         ORDER BY created_at DESC
         LIMIT 8`,
        [clientId]
      ),
      pool.query(
        `SELECT name, branch_name, fiscal_mode, whatsapp_status, status, plan_tier
         FROM clients
         WHERE id = $1
         LIMIT 1`,
        [clientId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS cnt
         FROM cash_shifts
         WHERE client_id = $1 AND status = 'pending_confirmation'`,
        [clientId]
      ),
      pool.query(
        `SELECT id, invoice_number, electronic_status, cufe, TO_CHAR(created_at, 'YYYY-MM') AS ym
         FROM invoices
         WHERE client_id = $1 AND electronic_status = 'failed'
         ORDER BY created_at DESC
         LIMIT 3`,
        [clientId]
      ),
    ]);

    const recentAuditLogs = auditRes.rows;
    const storeRow = clientRes.rows[0] || {};
    const pendingShiftsCount = Number(pendingShiftsRes.rows[0]?.cnt || 0);

    // 2. Detección de ajuste operativo de dinero/caja (NUNCA mutar automáticamente; orientar al flujo seguro)
    const isOperationalAdjustmentRequest =
      /(cambiar|corregir|modificar|anular|dividir|convertir|cuota|abono|base inicial|monto|total de factura)/i.test(lowerText) &&
      !/(error|500|404|403|crash|exception|failed|undefined|null|blanco|congel)/i.test(lowerText);

    if (isOperationalAdjustmentRequest) {
      const extraHint =
        pendingShiftsCount > 0 && lowerText.includes('turno')
          ? ` Además, se detectó ${pendingShiftsCount} turno(s) pendiente(s) de confirmación de relevo en Arqueo de Caja.`
          : '';
      const diagnosis = `Solicitud clasificada como ajuste operativo/contable (sin fallo de código).${extraHint} Por seguridad contable e integridad fiscal DIAN, la IA técnica no modifica montos ni confirmaciones directamente.`;
      const actionTaken =
        'Para aplicar cambios en facturas, abonos o base de caja de forma auditada, usa el asistente arriba → pestaña "Preguntar a la IA" para enviar una Solicitud de Cambio con aprobación 1-clic de Gerencia.';

      await pool.query(
        `UPDATE support_tickets
         SET status = 'ai_resolved', ai_diagnosis = $3, ai_action_taken = $4, updated_at = NOW()
         WHERE id = $1 AND client_id = $2`,
        [ticketId, clientId, diagnosis, actionTaken]
      );

      return { success: true, status: 'ai_resolved', diagnosis, actionTaken };
    }

    // 3. Única auto-reparación segura permitida: desbloquear factura con número EXACTO en 'failed' (sin CUFE y período abierto)
    const exactInvoiceMatch = combinedText.match(/#?((?:FV|FE|NC|DS)-?\d{2,}|\bFV-\d+\b)/i);
    if (
      exactInvoiceMatch &&
      /(dian|factus|reintent|failed|fallid|trabad|emitir)/i.test(lowerText)
    ) {
      const targetNum = exactInvoiceMatch[1].replace(/^#/, '').toUpperCase();
      const invMatch = failedInvRes.rows.find(
        (r: any) =>
          String(r.invoice_number || '').replace(/^#/, '').toUpperCase() === targetNum &&
          (!r.cufe || String(r.cufe).trim() === '')
      );

      if (invMatch) {
        const lockRes = await pool
          .query(
            `SELECT is_locked FROM accounting_period_locks WHERE client_id = $1 AND period_month_year = $2 LIMIT 1`,
            [clientId, invMatch.ym]
          )
          .catch(() => ({ rows: [] as any[] }));
        const isLocked = Boolean(lockRes.rows[0]?.is_locked);

        if (!isLocked) {
          await pool.query(
            `UPDATE invoices SET electronic_status = 'draft' WHERE id = $1 AND client_id = $2`,
            [invMatch.id, clientId]
          );

          await logAudit({
            clientId,
            userName: 'Frant AutoFix IA',
            userRole: 'system',
            action: 'AUTOFIX_RESET_DIAN_DRAFT',
            module: 'Facturación',
            entityType: 'invoice',
            entityId: String(invMatch.id),
            description: `[Ticket ${ticket.ticket_code}] Factura #${invMatch.invoice_number} pasada de 'failed' a 'draft' sin CUFE previo para permitir reintento.`,
            details: { ticket_code: ticket.ticket_code },
          });

          const diagnosis = `Se verificó exactamente la factura #${invMatch.invoice_number} en estado 'failed' sin CUFE DIAN y dentro de período contable abierto (${invMatch.ym}).`;
          const actionTaken = `Se restableció únicamente electronic_status='draft' en #${invMatch.invoice_number} dejando rastro en auditoría. Ya puedes reintentar la emisión desde Facturación.`;

          await pool.query(
            `UPDATE support_tickets
             SET status = 'ai_resolved', ai_diagnosis = $3, ai_action_taken = $4, updated_at = NOW()
             WHERE id = $1 AND client_id = $2`,
            [ticketId, clientId, diagnosis, actionTaken]
          );

          return { success: true, status: 'ai_resolved', diagnosis, actionTaken };
        }
      }
    }

    // 4. Caso técnico real o extremo: generar Diagnóstico Estructurado Nivel-3 (solo lectura) y escalar a Ingeniería
    let aiReasoningDiagnosis = '';
    if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'API_KEY_MISSING') {
      try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        const reasoningPrompt = `
Eres un Ingeniero Senior de Soporte Nivel 3 de Frant ERP.
Analiza este ticket técnico junto con el contexto de sesión y logs recientes del tenant SIN suponer ni inventar datos.
Tu reporte será leído directamente por el desarrollador humano para diagnosticar y resolver.

TICKET ${ticket.ticket_code}:
- Sede: ${storeRow.branch_name || storeRow.name || clientId} (Plan: ${storeRow.plan_tier || 'N/A'}, Fiscal: ${storeRow.fiscal_mode || 'N/A'}, Estado: ${storeRow.status || 'N/A'})
- Reportado por: ${ticket.created_by_user_name}
- Categoría: ${ticket.category}
- Título: ${ticket.title}
- Descripción: ${ticket.description}
- Contexto técnico (context_meta): ${JSON.stringify(ticket.context_meta || {}, null, 2)}
- Stack / Error capturado: ${ticket.stack_trace || 'N/A'}

ESTADO OPERATIVO DETECTADO (solo lectura):
- Turnos caja pendientes confirmación: ${pendingShiftsCount}
- Facturas electrónicas failed recientes: ${failedInvRes.rows.map((r: any) => r.invoice_number).join(', ') || 'Ninguna'}
- Últimos logs de auditoría: ${JSON.stringify(recentAuditLogs, null, 2)}

Redacta un diagnóstico técnico breve (máximo 5 líneas) con: (1) Causa raíz probable, (2) Qué pantalla/archivo o módulo revisar, (3) Confirmación de que no se tocaron datos productivos.
        `;

        const result: any = await ai.models.generateContent({
          model: GEMINI_LITE_PRIMARY,
          contents: reasoningPrompt,
        });

        aiReasoningDiagnosis = result.text
          ? `\n\n🔍 Reporte Técnico IA (${GEMINI_LITE_PRIMARY}):\n${result.text.trim()}`
          : '';
      } catch (llmErr) {
        console.warn('[AutoFix Agent] No se pudo obtener diagnóstico LLM:', llmErr);
      }
    }

    const diagnosis = `Ticket analizado de forma segura (solo lectura sobre ${recentAuditLogs.length} logs y estado del tenant). No se modificaron datos productivos ni contables; requiere revisión de ingeniería.${aiReasoningDiagnosis}`;
    const actionTaken = `Ticket escalado al equipo humano con reporte técnico y contexto adjunto (${ticket.ticket_code}).`;

    await pool.query(
      `UPDATE support_tickets
       SET status = 'escalated_human', ai_diagnosis = $3, ai_action_taken = $4, updated_at = NOW()
       WHERE id = $1 AND client_id = $2`,
      [ticketId, clientId, diagnosis, actionTaken]
    );

    await notifySuperAdminEscalatedTicket({
      clientId,
      ticketCode: String(ticket.ticket_code),
      title: String(ticket.title),
      diagnosis,
    });

    return {
      success: true,
      status: 'escalated_human',
      diagnosis,
      actionTaken,
    };
  } catch (err: any) {
    console.error('[AI AutoFix Agent Error]:', err);
    return {
      success: false,
      status: 'escalated_human',
      diagnosis: `Error ejecutando diagnóstico seguro: ${err.message}`,
      actionTaken: 'Escalado automáticamente a soporte humano sin alterar datos.',
    };
  }
}
