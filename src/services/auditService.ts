import { pool } from '../database/postgres';
import { Request } from 'express';

export interface AuditLogOptions {
  clientId: string;
  userId?: string | null;
  userName?: string | null;
  userEmail?: string | null;
  userRole?: string | null;
  action: string;
  module: 'Seguridad' | 'Facturación' | 'Inventario' | 'CRM' | 'Domicilios' | 'IA & WhatsApp' | 'Laboratorio' | 'Configuración' | 'Contabilidad';
  entityType?: string | null; // e.g. 'product', 'invoice', 'customer', 'dispatch', 'auth'
  entityId?: string | null;   // e.g. product UUID, invoice number, customer ID
  description: string;
  details?: any;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Registra una acción en la bitácora unificada de auditoría (system_audit_logs).
 */
export const logAudit = async (options: AuditLogOptions): Promise<void> => {
  try {
    const {
      clientId,
      userId = null,
      userName = 'Sistema / IA',
      userEmail = null,
      userRole = 'operador',
      action,
      module,
      entityType = null,
      entityId = null,
      description,
      details = null,
      ipAddress = null,
      userAgent = null,
    } = options;

    const safeUserId = typeof userId === 'string' && UUID_REGEX.test(userId.trim()) ? userId.trim() : null;

    await pool.query(
      `INSERT INTO system_audit_logs 
        (client_id, user_id, user_name, user_email, user_role, action, module, entity_type, entity_id, description, details, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        clientId,
        safeUserId,
        userName,
        userEmail,
        userRole,
        action,
        module,
        entityType,
        entityId,
        description,
        details ? JSON.stringify(details) : null,
        ipAddress,
        userAgent,
      ]
    );

    console.log(`[Audit Trail 📜] [${module}] [${action}] ${entityType && entityId ? `(${entityType}:${entityId})` : ''} por '${userName}' (Tenant: ${clientId}): ${description}`);
  } catch (error) {
    console.error('[Audit Trail ❌] Error al registrar evento de auditoría:', error);
  }
};

/**
 * Helper para extraer datos de usuario y request de Express y registrar la auditoría.
 */
export const logReqAudit = async (
  req: Request & { user?: any },
  clientId: string,
  action: string,
  module: 'Seguridad' | 'Facturación' | 'Inventario' | 'CRM' | 'Domicilios' | 'IA & WhatsApp' | 'Laboratorio' | 'Configuración' | 'Contabilidad',
  description: string,
  details?: any,
  entityType?: string | null,
  entityId?: string | null
): Promise<void> => {
  const user = req.user;
  const rawIp = (req.headers['x-real-ip'] as string) || (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || null;
  const ipAddress = rawIp ? rawIp.trim().slice(0, 45) : null;
  const userAgent = req.headers['user-agent'] || null;

  await logAudit({
    clientId: clientId,
    userId: user?.id || user?.userId || null,
    userName: user?.name || user?.username || user?.email || 'Usuario Panel',
    userEmail: user?.email || null,
    userRole: user?.role || 'operador',
    action,
    module,
    entityType: entityType || null,
    entityId: entityId || null,
    description,
    details,
    ipAddress,
    userAgent,
  });
};
