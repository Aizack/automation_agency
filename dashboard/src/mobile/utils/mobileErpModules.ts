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
  | 'modo_guia';

export interface MobileErpModuleDefinition {
  key: MobileErpModuleKey;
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
  {
    key: 'facturacion',
    label: 'Facturación & POS',
    shortLabel: 'Facturar',
    description: 'Emitir ventas POS / DIAN',
    icon: 'receipt_long',
    accentBg: 'bg-[#FEE2E2]',
    accentColor: 'text-[#D9381E]',
    permKeys: ['billing', 'billing_reports'],
  },
  {
    key: 'inventario',
    label: 'Inventario / Stock',
    shortLabel: 'Stock',
    description: 'Catálogo, precios y stock',
    icon: 'inventory_2',
    accentBg: 'bg-[#DBEAFE]',
    accentColor: 'text-[#1D4ED8]',
    permKeys: ['inventory'],
    hideOnRestaurant: true,
  },
  {
    key: 'clientes',
    label: 'Clientes CRM',
    shortLabel: 'CRM',
    description: 'Fichas, compras y contacto',
    icon: 'groups',
    accentBg: 'bg-[#E7F6EC]',
    accentColor: 'text-[#15803D]',
    permKeys: ['crm'],
  },
  {
    key: 'cotizaciones',
    label: 'Cotizaciones',
    shortLabel: 'Cotizar',
    description: 'Presupuestos y conversión',
    icon: 'request_quote',
    accentBg: 'bg-[#FEF3C7]',
    accentColor: 'text-[#B45309]',
    permKeys: ['cotizaciones'],
  },
  {
    key: 'cartera',
    label: 'Cartera & Cobros',
    shortLabel: 'Cartera',
    description: 'Abonos y saldos por cobrar',
    icon: 'account_balance_wallet',
    accentBg: 'bg-[#FEF3C7]',
    accentColor: 'text-[#B45309]',
    permKeys: ['cartera'],
  },
  {
    key: 'arqueo_caja',
    label: 'Arqueo de Caja',
    shortLabel: 'Caja',
    description: 'Turno, cierre y consignar',
    icon: 'point_of_sale',
    accentBg: 'bg-[#E7F6EC]',
    accentColor: 'text-[#15803D]',
    permKeys: ['arqueo_caja'],
  },
  {
    key: 'registro_gastos',
    label: 'Registro de Gastos',
    shortLabel: 'Gastos',
    description: 'Egresos y soporte de pago',
    icon: 'payments',
    accentBg: 'bg-[#FEE2E2]',
    accentColor: 'text-[#D9381E]',
    permKeys: ['registro_gastos'],
  },
  {
    key: 'citas',
    label: 'Agenda & Citas',
    shortLabel: 'Agenda',
    description: 'Citas y disponibilidad',
    icon: 'calendar_month',
    accentBg: 'bg-[#F3E8FF]',
    accentColor: 'text-[#7E22CE]',
    permKeys: ['appointments'],
  },
  {
    key: 'formulas',
    label: 'Fórmulas Ópticas',
    shortLabel: 'Fórmulas',
    description: 'RX visual e historia clínica',
    icon: 'visibility',
    accentBg: 'bg-[#CCFBF1]',
    accentColor: 'text-[#0F766E]',
    permKeys: ['formulas'],
    opticaOnly: true,
  },
  {
    key: 'laboratorio',
    label: 'Laboratorio Óptico',
    shortLabel: 'Lab',
    description: 'Órdenes de lentes y montaje',
    icon: 'biotech',
    accentBg: 'bg-[#E0E7FF]',
    accentColor: 'text-[#4338CA]',
    permKeys: ['lab', 'lab_jobs'],
    opticaOnly: true,
  },
  {
    key: 'domicilios',
    label: 'Domicilios & Envíos',
    shortLabel: 'Envíos',
    description: 'Despachos y entregas activas',
    icon: 'local_shipping',
    accentBg: 'bg-[#E0F2FE]',
    accentColor: 'text-[#0369A1]',
    permKeys: ['domicilios'],
  },
  {
    key: 'contabilidad',
    label: 'Contabilidad & P&L',
    shortLabel: 'Contab.',
    description: 'P&L, PUC, bancos y cierres',
    icon: 'monitoring',
    accentBg: 'bg-[#F1F5F9]',
    accentColor: 'text-[#0F172A]',
    permKeys: ['contabilidad'],
  },
  {
    key: 'documentos_soporte',
    label: 'Documentos Soporte',
    shortLabel: 'Doc. Sop.',
    description: 'CUDS a no obligados a facturar',
    icon: 'assignment',
    accentBg: 'bg-[#F3F4F6]',
    accentColor: 'text-[#374151]',
    permKeys: ['documentos_soporte'],
  },
  {
    key: 'empleados',
    label: 'Empleados & Nómina',
    shortLabel: 'Equipo',
    description: 'Turnos, personal y CUNE',
    icon: 'badge',
    accentBg: 'bg-[#E7F6EC]',
    accentColor: 'text-[#15803D]',
    permKeys: ['employees'],
  },
  {
    key: 'modo_guia',
    label: 'Modo Guía & Práctica',
    shortLabel: 'Guía',
    description: 'Aprende y practica sin riesgo',
    icon: 'school',
    accentBg: 'bg-[#FEF3C7]',
    accentColor: 'text-[#92400E]',
    permKeys: [],
    alwaysVisible: true,
  },
];

export function getPermittedMobileErpModules(
  hasPermission: (permKey: string) => boolean,
  category?: string
): MobileErpModuleDefinition[] {
  const catLower = (category || '').toLowerCase().trim();
  const isRestaurant =
    catLower.includes('restauran') ||
    catLower.includes('gastrono') ||
    catLower.includes('bar') ||
    catLower.includes('cafeteria');
  const isOptica = !catLower || catLower.includes('optica') || catLower.includes('optic') || catLower.includes('salud');

  return MOBILE_ERP_MODULES.filter((mod) => {
    if (mod.opticaOnly && !isOptica) return false;
    if (mod.hideOnRestaurant && isRestaurant) return false;
    if (mod.alwaysVisible) return true;
    return mod.permKeys.some((perm) => hasPermission(perm));
  });
}
