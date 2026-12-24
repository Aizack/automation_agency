export interface StoredSessionAccess {
  sessionRole: string | null;
  tenantRole: string;
  actorRole: string;
  isEmployeeSession: boolean;
  isRestrictedTenantRole: boolean;
  employeePermissions: string[];
  tenantPermissions: string[];
  employeeAllowedBranches: string[];
}

function parseJsonStringArray(key: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

const UNRESTRICTED_TENANT_ROLES = new Set([
  'admin',
  'admin_tenant',
  'tenant_admin',
  'gerente',
  'superadmin',
]);

const KITCHEN_ROLES = new Set(['cocinero', 'kitchen', 'bartender', 'bar_kds', 'chef']);
const WAITER_ROLES = new Set(['mesero', 'waiter', 'capitan_meseros']);

/** Reads localStorage RBAC/session role state consistently across ERP modules. */
export function getStoredSessionAccess(): StoredSessionAccess {
  const sessionRole = localStorage.getItem('session_role');
  const tenantRole = (localStorage.getItem('tenant_role') || '').toLowerCase().trim();
  const actorRole = (
    localStorage.getItem('tenant_role') ||
    localStorage.getItem('employee_role') ||
    localStorage.getItem('emp_role') ||
    ''
  )
    .toLowerCase()
    .trim();

  const hasEmpData = Boolean(
    localStorage.getItem('emp_id') ||
      localStorage.getItem('employee_role') ||
      localStorage.getItem('employee_permissions')
  );
  const isEmployeeSession =
    sessionRole === 'employee' || (sessionRole !== 'superadmin' && hasEmpData);

  const employeePermissions = parseJsonStringArray('employee_permissions');
  const tenantPermissions = parseJsonStringArray('tenant_permissions');
  const employeeAllowedBranches = parseJsonStringArray('employee_allowed_branches');

  const isRestrictedTenantRole = Boolean(
    tenantRole &&
      !UNRESTRICTED_TENANT_ROLES.has(tenantRole) &&
      tenantPermissions.length > 0
  );

  return {
    sessionRole,
    tenantRole,
    actorRole,
    isEmployeeSession,
    isRestrictedTenantRole,
    employeePermissions,
    tenantPermissions,
    employeeAllowedBranches,
  };
}

/** Evaluates module access for employee or restricted-tenant sessions. */
export function hasModulePermission(
  access: Pick<
    StoredSessionAccess,
    'isEmployeeSession' | 'employeePermissions' | 'isRestrictedTenantRole' | 'tenantPermissions'
  >,
  moduleKey: string
): boolean {
  if (access.isEmployeeSession) return access.employeePermissions.includes(moduleKey);
  if (access.isRestrictedTenantRole) return access.tenantPermissions.includes(moduleKey);
  return true;
}

/** Resolves the initial dashboard tab based on employee/session role. */
export function getDefaultSessionTab(
  access: Pick<StoredSessionAccess, 'isEmployeeSession'>
): 'cockpit' | 'restaurante_kds' | 'restaurante_mesas' {
  const rawRoleLower = (
    localStorage.getItem('session_role') ||
    localStorage.getItem('emp_role') ||
    localStorage.getItem('employee_role') ||
    ''
  )
    .toLowerCase()
    .trim();
  if (access.isEmployeeSession) {
    if (KITCHEN_ROLES.has(rawRoleLower)) return 'restaurante_kds';
    if (WAITER_ROLES.has(rawRoleLower)) return 'restaurante_mesas';
  }
  return 'cockpit';
}

/** Returns true when propReadOnly or an accounting read-only role disables billing edits. */
export function isBillingReadOnlyRole(propReadOnly?: boolean): boolean {
  if (propReadOnly) return true;
  const { actorRole } = getStoredSessionAccess();
  return actorRole === 'contabilidad' || actorRole === 'contador';
}

const INVENTORY_ADMIN_ROLES = new Set(['admin', 'superadmin', 'client', 'gerente']);

/** Returns true when current session has owner/admin privileges for inventory costs and actions. */
export function isInventoryAdminSession(): boolean {
  const sessionRole = (localStorage.getItem('session_role') || '').toLowerCase();
  const empRole = (
    localStorage.getItem('emp_role') ||
    localStorage.getItem('employee_role') ||
    ''
  ).toLowerCase();
  const hasEmpData = Boolean(
    localStorage.getItem('emp_id') ||
      localStorage.getItem('employee_role') ||
      localStorage.getItem('emp_role') ||
      localStorage.getItem('employee_permissions')
  );
  const isEmployee =
    sessionRole === 'employee' ||
    (sessionRole !== 'superadmin' && hasEmpData) ||
    Boolean(empRole && empRole !== 'admin' && empRole !== 'gerente');
  return (
    !isEmployee &&
    (INVENTORY_ADMIN_ROLES.has(sessionRole) || (!sessionRole && !hasEmpData))
  );
}

