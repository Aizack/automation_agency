/**
 * Fuente única de verdad para permisos por rol en Frant ERP.
 * - Retira `registro_gastos` de `vendedor` y `recepcion` por defecto.
 * - Bloquea privilegios administrativos en roles no mapeados.
 * - Aísla el rol `contabilidad` (1 Contador Gratis): acceso fiscal/contable sin POS/inventario/RRHH/WhatsApp.
 */

export const ALL_OPERATIONAL_MODULES = [
  'inventory',
  'crm',
  'billing',
  'employees',
  'appointments',
  'formulas',
  'lab',
  'campaigns',
  'suppliers',
  'purchase_orders',
  'cartera',
  'domicilios',
  'marketing',
  'settings',
  'contabilidad',
  'registro_gastos',
  'planeacion',
] as const;

export const ACCOUNTANT_MODULES = [
  'contabilidad',
  'registro_gastos',
  'documentos_soporte',
  'cartera',
  'billing_reports',
] as const;

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: [...ALL_OPERATIONAL_MODULES],
  admin_tenant: [...ALL_OPERATIONAL_MODULES],
  gerente: [...ALL_OPERATIONAL_MODULES],
  vendedor: ['crm', 'billing', 'inventory', 'cartera'],
  cajero: ['billing', 'caja', 'cartera', 'crm'],
  optometra: ['appointments', 'formulas', 'crm'],
  laboratorio: ['lab'],
  recepcion: ['appointments', 'crm'],
  contabilidad: [...ACCOUNTANT_MODULES],
  contador: [...ACCOUNTANT_MODULES],
  domicilios: ['domicilios', 'cartera'],
  agent: ['crm'],
};

export function normalizeRoleKey(raw?: string | null): string {
  return String(raw || '').toLowerCase().trim();
}

export function isAccountantRole(rawRole?: string | null): boolean {
  const key = normalizeRoleKey(rawRole);
  return key === 'contabilidad' || key === 'contador';
}

export function isFinanceWriteRole(user: any): boolean {
  if (!user) return false;
  const role = normalizeRoleKey(user.role);
  const tenantRole = normalizeRoleKey(user.tenantRole);
  const empRole = normalizeRoleKey(user.employeeRole || user.empRole);

  if (role === 'superadmin' || role === 'admin' || role === 'client' || role === 'tenant_admin') {
    if (isAccountantRole(tenantRole)) return true;
    return true;
  }
  if (user.is_global_admin) return true;
  if (role === 'employee') {
    return empRole === 'admin' || empRole === 'gerente' || isAccountantRole(empRole);
  }
  return false;
}

export function isSuperAdminUser(user?: any): boolean {
  if (!user) return false;
  const role = normalizeRoleKey(user.role);
  const clientId = normalizeRoleKey(user.clientId || user.id);
  const username = normalizeRoleKey(user.username);
  return Boolean(
    user.is_global_admin ||
      role === 'superadmin' ||
      (role === 'admin' && (clientId === 'admin' || clientId === 'client_admin' || username === 'admin'))
  );
}

export function isAdminOwnerRole(user: any): boolean {
  if (!user) return false;
  if (isSuperAdminUser(user)) return true;
  const role = normalizeRoleKey(user.role);
  const tenantRole = normalizeRoleKey(user.tenantRole);
  const empRole = normalizeRoleKey(user.employeeRole || user.empRole);

  if ((role === 'admin' || role === 'client' || role === 'tenant_admin') && !isAccountantRole(tenantRole)) {
    return true;
  }
  if (role === 'employee' && (empRole === 'admin' || empRole === 'gerente')) {
    return true;
  }
  return false;
}

export function resolveRolePermissions(
  roleRaw?: string | null,
  explicitModules?: any
): string[] {
  const key = normalizeRoleKey(roleRaw);
  const parsed = Array.isArray(explicitModules)
    ? explicitModules
    : typeof explicitModules === 'string'
      ? (() => {
          try {
            const p = JSON.parse(explicitModules);
            return Array.isArray(p) ? p : [];
          } catch {
            return [];
          }
        })()
      : [];

  if (isAccountantRole(key)) {
    // El rol contador nunca hereda módulos de POS, RRHH ni WhatsApp
    return [...ACCOUNTANT_MODULES];
  }

  if (parsed.length > 0) {
    return parsed.map((m: any) => String(m).trim()).filter(Boolean);
  }

  return ROLE_PERMISSIONS[key] ? [...ROLE_PERMISSIONS[key]] : ['crm'];
}
