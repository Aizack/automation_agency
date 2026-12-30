export type StoreVerticalType = 'optica' | 'restaurante' | 'retail';

export function resolveStoreVertical(category?: string | null): StoreVerticalType {
  const catLower = (category || '').toLowerCase().trim();
  if (
    catLower.includes('restauran') ||
    catLower.includes('gastro') ||
    catLower.includes('food') ||
    catLower.includes('bar') ||
    catLower.includes('cafeteria')
  ) {
    return 'restaurante';
  }
  if (catLower.includes('comercio') || catLower.includes('retail') || catLower.includes('moda') || catLower.includes('tienda')) {
    return 'retail';
  }
  return 'optica';
}

export type MobileErpModuleGroup = 'ventas' | 'inventario' | 'sector' | 'empresa';

export type MobileErpModuleKey =
  | 'facturacion'
  | 'inventario'
  | 'clientes'
  | 'cotizaciones'
  | 'cartera'
  | 'arqueo_caja'
  | 'registro_gastos'
  | 'citas'
  | 'formulas'
  | 'laboratorio'
  | 'domicilios'
  | 'contabilidad'
  | 'documentos_soporte'
  | 'empleados'
  | 'marketing_ia'
  | 'soporte_ia'
  | 'configuracion'
  | 'operaciones'
  | 'planeacion'
  | 'modo_guia';

export interface MobileErpModuleDefinition {
  key: MobileErpModuleKey;
  group: MobileErpModuleGroup;
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
  accentBg: string;
  accentColor: string;
  permKeys: string[];
  opticaOnly?: boolean;
  hideOnRestaurant?: boolean;
  alwaysVisible?: boolean;
}

export const MOBILE_ERP_MODULES: MobileErpModuleDefinition[] = [
  // 1. Ventas, Mostrador & Cuentas
  {
    key: 'facturacion',
    group: 'ventas',
    label: 'Facturación & POS',
    shortLabel: 'Facturar',
    description: 'Venta rápida 4 pasos y DIAN',
    icon: 'point_of_sale',
    accentBg: 'mobile-soft-red',
    accentColor: 'text-[#D9381E]',
    permKeys: ['billing', 'billing_reports'],
  },
  {
    key: 'cotizaciones',
    group: 'ventas',
    label: 'Cotizaciones',
    shortLabel: 'Cotizar',
    description: 'Crear y pasar a factura',
    icon: 'request_quote',
    accentBg: 'mobile-soft-amber',
    accentColor: 'text-[#B45309]',
    permKeys: ['cotizaciones'],
  },
  {
    key: 'documentos_soporte',
    group: 'ventas',
    label: 'Documentos Soporte',
    shortLabel: 'Doc. Sop.',
    description: 'CUDS a no obligados',
    icon: 'assignment',
    accentBg: 'mobile-soft-blue',
    accentColor: 'text-[#1E40AF]',
    permKeys: ['documentos_soporte'],
  },
  {
    key: 'cartera',
    group: 'ventas',
    label: 'Cartera & Cobros',
    shortLabel: 'Cartera',
    description: 'Abonos y saldos por cobrar',
    icon: 'account_balance_wallet',
    accentBg: 'mobile-soft-amber',
    accentColor: 'text-[#B45309]',
    permKeys: ['cartera'],
  },
  {
    key: 'arqueo_caja',
    group: 'ventas',
    label: 'Arqueo de Caja',
    shortLabel: 'Caja',
    description: 'Turno, cierre y consignar',
    icon: 'payments',
    accentBg: 'mobile-soft-green',
    accentColor: 'text-[#15803D]',
    permKeys: ['arqueo_caja', 'caja'],
  },
  {
    key: 'registro_gastos',
    group: 'ventas',
    label: 'Registro de Gastos',
    shortLabel: 'Gastos',
    description: 'Egresos con foto soporte',
    icon: 'receipt_long',
    accentBg: 'mobile-soft-red',
    accentColor: 'text-[#D9381E]',
    permKeys: ['registro_gastos'],
  },
  {
    key: 'contabilidad',
    group: 'ventas',
    label: 'Contabilidad & P&L',
    shortLabel: 'Contab.',
    description: 'P&L, NIIF, bancos y cierres',
    icon: 'monitoring',
    accentBg: 'mobile-soft-blue',
    accentColor: 'text-[#1E40AF]',
    permKeys: ['contabilidad'],
  },

  // 2. Inventario & Logística
  {
    key: 'inventario',
    group: 'inventario',
    label: 'Inventario & Stock',
    shortLabel: 'Stock',
    description: 'Tarjetas SKU + wizard 3 pasos',
    icon: 'inventory_2',
    accentBg: 'mobile-soft-blue',
    accentColor: 'text-[#1D4ED8]',
    permKeys: ['inventory'],
    hideOnRestaurant: true,
  },
  {
    key: 'domicilios',
    group: 'inventario',
    label: 'Domicilios & Rutas',
    shortLabel: 'Envíos',
    description: 'Despachos y entregas activas',
    icon: 'local_shipping',
    accentBg: 'mobile-soft-green',
    accentColor: 'text-[#15803D]',
    permKeys: ['domicilios'],
  },
  {
    key: 'operaciones',
    group: 'inventario',
    label: 'Compras & Proveedores',
    shortLabel: 'Compras',
    description: 'Órdenes de compra y recepción',
    icon: 'shopping_bag',
    accentBg: 'mobile-soft-amber',
    accentColor: 'text-[#92400E]',
    permKeys: ['compras', 'suppliers', 'purchase_orders'],
  },

  // 3. Clientes & Sector
  {
    key: 'clientes',
    group: 'sector',
    label: 'Directorio CRM',
    shortLabel: 'CRM',
    description: 'Fichas, saldo y WhatsApp',
    icon: 'groups',
    accentBg: 'mobile-soft-green',
    accentColor: 'text-[#15803D]',
    permKeys: ['crm'],
  },
  {
    key: 'citas',
    group: 'sector',
    label: 'Agenda & Citas',
    shortLabel: 'Agenda',
    description: 'Turnos del día y recordatorios',
    icon: 'calendar_month',
    accentBg: 'mobile-soft-purple',
    accentColor: 'text-[#6B21A8]',
    permKeys: ['appointments'],
  },
  {
    key: 'formulas',
    group: 'sector',
    label: 'Fórmulas Ópticas',
    shortLabel: 'Fórmulas',
    description: 'Historia visual OD / OI',
    icon: 'visibility',
    accentBg: 'mobile-soft-blue',
    accentColor: 'text-[#1E40AF]',
    permKeys: ['formulas'],
    opticaOnly: true,
  },
  {
    key: 'laboratorio',
    group: 'sector',
    label: 'Laboratorio Óptico',
    shortLabel: 'Lab',
    description: 'Órdenes de lentes en proceso',
    icon: 'biotech',
    accentBg: 'mobile-soft-purple',
    accentColor: 'text-[#6B21A8]',
    permKeys: ['lab', 'lab_jobs'],
    opticaOnly: true,
  },

  // 4. Equipo, IA & Empresa
  {
    key: 'empleados',
    group: 'empresa',
    label: 'Equipo & Nómina',
    shortLabel: 'Equipo',
    description: 'Turnos, permisos y CUNE',
    icon: 'badge',
    accentBg: 'mobile-soft-green',
    accentColor: 'text-[#15803D]',
    permKeys: ['employees'],
  },
  {
    key: 'marketing_ia',
    group: 'empresa',
    label: 'Marketing & Difusión',
    shortLabel: 'Marketing',
    description: 'Campañas Meta Ads y WhatsApp',
    icon: 'campaign',
    accentBg: 'mobile-soft-red',
    accentColor: 'text-[#D9381E]',
    permKeys: ['marketing', 'campaigns', 'agent_config'],
  },
  {
    key: 'soporte_ia',
    group: 'empresa',
    label: 'Soporte IA Gerencia',
    shortLabel: 'Soporte IA',
    description: 'Aprobaciones y asistente IA',
    icon: 'smart_toy',
    accentBg: 'mobile-soft-red',
    accentColor: 'text-[#D9381E]',
    permKeys: ['settings'],
  },
  {
    key: 'configuracion',
    group: 'empresa',
    label: 'Tienda, Impresión y Plan',
    shortLabel: 'Config.',
    description: 'Sedes, DIAN, correo y plan',
    icon: 'settings',
    accentBg: 'mobile-soft-blue',
    accentColor: 'text-[#1E40AF]',
    permKeys: ['settings'],
  },
  {
    key: 'planeacion',
    group: 'empresa',
    label: 'Planeación & IA CFO',
    shortLabel: 'Planeación',
    description: 'Liquidez 30/60/90 y metas',
    icon: 'trending_up',
    accentBg: 'mobile-soft-purple',
    accentColor: 'text-[#6B21A8]',
    permKeys: ['planeacion', 'metas_ventas'],
  },
  {
    key: 'modo_guia',
    group: 'empresa',
    label: 'Modo Guía & Práctica',
    shortLabel: 'Guía',
    description: 'Aprende y practica sin riesgo',
    icon: 'school',
    accentBg: 'mobile-soft-amber',
    accentColor: 'text-[#92400E]',
    permKeys: [],
    alwaysVisible: true,
  },
];

const ENABLED_MODULE_FLAG_MAP: Partial<Record<MobileErpModuleKey, string>> = {
  facturacion: 'billing',
  domicilios: 'billing',
  inventario: 'inventory',
  clientes: 'crm',
  citas: 'appointments',
  empleados: 'employees',
  marketing_ia: 'marketing',
};

export function getPermittedMobileErpModules(
  hasPermission: (permKey: string) => boolean,
  category?: string,
  enabledModules?: Record<string, boolean | undefined>
): MobileErpModuleDefinition[] {
  const vertical = resolveStoreVertical(category);
  const isRestaurant = vertical === 'restaurante';
  const isOptica = vertical === 'optica';

  return MOBILE_ERP_MODULES.filter((mod) => {
    if (mod.opticaOnly && !isOptica) return false;
    if (mod.hideOnRestaurant && isRestaurant) return false;
    const flagKey = ENABLED_MODULE_FLAG_MAP[mod.key];
    if (flagKey && enabledModules && enabledModules[flagKey] === false) return false;
    if (mod.alwaysVisible) return true;
    return mod.permKeys.some((perm) => hasPermission(perm));
  });
}

export function getCategorizedMobileHubGroups(
  modules: MobileErpModuleDefinition[],
  category?: string,
  excludeKeys: MobileErpModuleKey[] = []
): Array<{ id: MobileErpModuleGroup; title: string; items: MobileErpModuleDefinition[] }> {
  const vertical = resolveStoreVertical(category);
  const sectorName =
    vertical === 'optica' ? 'Óptica' : vertical === 'restaurante' ? 'Restaurante' : 'Retail';
  const excluded = new Set(excludeKeys);
  const filtered = modules.filter((m) => !excluded.has(m.key));

  const defs: Array<{ id: MobileErpModuleGroup; title: string }> = [
    { id: 'ventas', title: '1. Ventas, Mostrador & Cuentas' },
    { id: 'inventario', title: '2. Inventario & Logística' },
    { id: 'sector', title: `3. Clientes & Sector (${sectorName})` },
    { id: 'empresa', title: '4. Equipo, IA & Empresa' },
  ];

  return defs
    .map((g) => ({
      ...g,
      items: filtered.filter((m) => m.group === g.id),
    }))
    .filter((g) => g.items.length > 0);
}
