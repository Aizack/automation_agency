import { pool } from '../database/postgres';
import { logAudit } from './auditService';

export interface CreateSupportTicketInput {
  clientId: string;
  userId?: string | null;
  userName: string;
  userRole?: string | null;
  title: string;
  description: string;
  category?: string;
  stackTrace?: string | null;
  contextMeta?: Record<string, any> | null;
}

let ticketSchemaEnsured = false;

async function ensureSupportTicketContextMeta(): Promise<void> {
  if (ticketSchemaEnsured) return;
  try {
    await pool.query(
      `ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS context_meta JSONB DEFAULT '{}'::jsonb;`
    );
    ticketSchemaEnsured = true;
  } catch {
    // Fallback controlado si aún no corre initDb
  }
}

/**
 * Servicio dedicado para Tickets Técnicos (AutoFix seguro + reporte estructurado para SuperAdmin).
 */
export async function createSupportTicketRecord(input: CreateSupportTicketInput) {
  await ensureSupportTicketContextMeta();
  const ticketCode = `TCK-${Date.now().toString().slice(-6)}`;
  const safeMeta = input.contextMeta && typeof input.contextMeta === 'object' ? input.contextMeta : {};

  try {
    const result = await pool.query(
      `INSERT INTO support_tickets
         (client_id, ticket_code, created_by_user_name, title, description, category, status, stack_trace, context_meta)
       VALUES ($1, $2, $3, $4, $5, $6, 'ai_fixing', $7, $8::jsonb)
       RETURNING *`,
      [
        input.clientId,
        ticketCode,
        input.userName,
        input.title.trim().slice(0, 250),
        input.description.trim(),
        input.category || 'general',
        input.stackTrace ? String(input.stackTrace).slice(0, 6000) : null,
        JSON.stringify({
          userId: input.userId || null,
          userRole: input.userRole || null,
          ...safeMeta,
        }),
      ]
    );
    return result.rows[0];
  } catch {
    // Fallback compatible si context_meta aún no existe antes de correr initDb
    const result = await pool.query(
      `INSERT INTO support_tickets
         (client_id, ticket_code, created_by_user_name, title, description, category, status, stack_trace)
       VALUES ($1, $2, $3, $4, $5, $6, 'ai_fixing', $7)
       RETURNING *`,
      [
        input.clientId,
        ticketCode,
        input.userName,
        input.title.trim().slice(0, 250),
        input.description.trim(),
        input.category || 'general',
        input.stackTrace ? String(input.stackTrace).slice(0, 6000) : null,
      ]
    );
    return result.rows[0];
  }
}

export async function listClientSupportTickets(clientId: string) {
  await ensureSupportTicketContextMeta();
  const result = await pool.query(
    `SELECT * FROM support_tickets WHERE client_id = $1 ORDER BY created_at DESC LIMIT 80`,
    [clientId]
  );
  return result.rows;
}

export async function notifySuperAdminEscalatedTicket(params: {
  clientId: string;
  ticketCode: string;
  title: string;
  diagnosis: string;
}): Promise<void> {
  try {
    const cliRes = await pool.query(
      `SELECT name, branch_name FROM clients WHERE id = $1 LIMIT 1`,
      [params.clientId]
    );
    const storeName = cliRes.rows[0]?.branch_name || cliRes.rows[0]?.name || params.clientId;
    const alertKey = `TCK:${params.ticketCode}`.slice(0, 50);

    const existing = await pool.query(
      `SELECT id FROM system_alerts WHERE alert_key = $1 AND status = 'active' LIMIT 1`,
      [alertKey]
    );
    if (existing.rows.length > 0) return;

    const message = `[Ticket Escalado ${params.ticketCode}] ${storeName}: ${params.title} — ${params.diagnosis.slice(0, 220)}`;
    await pool.query(
      `INSERT INTO system_alerts (alert_key, severity, message, status, severity_level)
       VALUES ($1, 'high', $2, 'active', 3)`,
      [alertKey, message]
    );
  } catch (err: any) {
    console.warn('[SupportTicketService] No se pudo emitir system_alert:', err?.message);
  }
}

export async function listAdminSupportTickets(statusFilter: string = 'all') {
  await ensureSupportTicketContextMeta();
  const allowed = new Set(['open', 'ai_fixing', 'ai_resolved', 'escalated_human', 'closed']);
  const params: any[] = [];
  let whereSql = '';
  if (allowed.has(statusFilter)) {
    params.push(statusFilter);
    whereSql = 'WHERE st.status = $1';
  }

  const [rowsRes, countRes] = await Promise.all([
    pool.query(
      `SELECT st.*, COALESCE(c.branch_name, c.name, st.client_id) AS client_display_name, c.name AS root_store_name
       FROM support_tickets st
       LEFT JOIN clients c ON c.id = st.client_id
       ${whereSql}
       ORDER BY
         CASE WHEN st.status = 'escalated_human' THEN 0 ELSE 1 END,
         st.created_at DESC
       LIMIT 120`,
      params
    ),
    pool.query(
      `SELECT COUNT(*)::int AS cnt FROM support_tickets WHERE status = 'escalated_human'`
    ),
  ]);

  return {
    tickets: rowsRes.rows,
    escalatedCount: countRes.rows[0]?.cnt || 0,
  };
}

export async function resolveAdminSupportTicket(
  ticketId: string,
  adminName: string,
  resolutionNote: string,
  nextStatus: 'closed' | 'ai_resolved' | 'escalated_human' = 'closed'
) {
  const curRes = await pool.query(
    `SELECT * FROM support_tickets WHERE id = $1 LIMIT 1`,
    [ticketId]
  );
  if (curRes.rows.length === 0) {
    throw new Error('Ticket de soporte no encontrado.');
  }
  const ticket = curRes.rows[0];
  const noteClean = String(resolutionNote || '').trim() || `Cerrado por ingeniería (${adminName}).`;
  const combinedAction = ticket.ai_action_taken
    ? `${ticket.ai_action_taken}\n[Resolución Humana - ${adminName}]: ${noteClean}`
    : `[Resolución Humana - ${adminName}]: ${noteClean}`;

  const upRes = await pool.query(
    `UPDATE support_tickets
     SET status = $2,
         ai_action_taken = $3,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [ticketId, nextStatus, combinedAction]
  );

  if (nextStatus === 'closed') {
    const alertKey = `TCK:${ticket.ticket_code}`.slice(0, 50);
    await pool
      .query(
        `UPDATE system_alerts
         SET status = 'resolved', resolved_at = NOW(), resolved_by = $2, resolution_notes = $3
         WHERE alert_key = $1 AND status = 'active'`,
        [alertKey, adminName, noteClean]
      )
      .catch(() => undefined);
  }

  await logAudit({
    clientId: String(ticket.client_id),
    userName: adminName,
    userRole: 'superadmin',
    action: 'ADMIN_RESOLVE_SUPPORT_TICKET',
    module: 'Configuración',
    entityType: 'support_ticket',
    entityId: ticketId,
    description: `[Ticket ${ticket.ticket_code}] Estado -> ${nextStatus}: ${noteClean}`,
    details: { ticket_code: ticket.ticket_code, nextStatus },
  });

  return upRes.rows[0];
}
