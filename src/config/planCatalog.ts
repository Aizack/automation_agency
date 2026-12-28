/**
 * Catálogo Oficial v3.3 — Planes de Software, Paquetes Anuales DIAN/CUNE (Factus) y Add-ons de Frant ERP.
 * Fuente única de verdad para Backend, Landing y ERP. No duplicar cifras fuera de este catálogo.
 */

export type CanonicalPlanTier = 'trial' | 'esencial' | 'crecimiento' | 'escala';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'suspended_readonly' | 'cancelled';
export type FiscalMode = 'disabled' | 'sandbox' | 'factus_prod' | 'external_sync';

export const DEFAULT_CLIENT_ACTIVE_TOOLS: string[] = [
  'consultarInventario',
  'agendarCita',
  'crearPedido',
];

export interface PlanDefinition {
  tier: CanonicalPlanTier;
  displayName: string;
  monthlyPriceCop: number;
  /** Alias retrocompatible de monthlyPriceCop */
  monthlyPriceWithDianCop: number;
  /** Alias retrocompatible de monthlyPriceCop (modelo unificado v3.2) */
  monthlyPriceWithoutDianCop: number | null;
  annualPriceCop: number | null; // -20% OFF
  /** Eliminado en v3.2 (siempre null); se conserva tipado solo por compatibilidad de esquema */
  quarterlyStartupPriceCop: number | null;
  includedBranches: number;
  extraBranchMonthlyCop: number | null;
  /** Eliminado en v3.2 (siempre null) */
  extraBranchCustomNitStartupCop: number | null;
  maxOperationalUsers: number | null; // null = ilimitado
  maxAppEmployees: number | null; // null = ilimitado
  freeAccountantsIncluded: number;
  /** Paquetes DIAN FE/DS se adquieren por aparte en v3.2 */
  annualFeDsLimit: number;
  /** Paquetes Nómina CUNE se adquieren por aparte en v3.2 */
  annualCuneLimit: number;
  monthlyAiTurnsLimit: number;
  monthlyAudioLimit: number;
  features: {
    accounting_basic: boolean;
    support_documents_internal: boolean;
    support_documents_dian: boolean;
    pnl_real: boolean;
    cxp_and_withholdings: boolean;
    accounting_full_puc_diario: boolean;
    exogena_dian: boolean;
    period_locks: boolean;
    payroll_full: boolean;
    payroll_cune_dian: boolean;
    reparto_pro: boolean;
    multi_sede_same_nit: boolean;
    multi_sede_custom_nit: boolean;
    planning_elite_ai_cfo: boolean;
    owner_wa_basic: boolean;
    owner_wa_advanced: boolean;
    siigo_alegra_included: boolean;
    campaigns_capi: boolean;
    operations_purchases: boolean;
  };
}

export interface ElectronicPackageDefinition {
  code: string;
  category: 'fe_ds' | 'cune';
  name: string;
  label: string;
  shortSubtitle: string;
  annualPriceCop: number;
  monthlyEquivCop: number;
  docsAdded: number;
  badge?: string;
  highVolume?: boolean;
}

export const PLAN_CATALOG: Record<CanonicalPlanTier, PlanDefinition> = {
  trial: {
    tier: 'trial',
    displayName: 'Prueba Gratis 14 Días',
    monthlyPriceCop: 0,
    monthlyPriceWithDianCop: 0,
    monthlyPriceWithoutDianCop: 0,
    annualPriceCop: null,
    quarterlyStartupPriceCop: null,
    includedBranches: 1,
    extraBranchMonthlyCop: null,
    extraBranchCustomNitStartupCop: null,
    maxOperationalUsers: 3,
    maxAppEmployees: 5,
    freeAccountantsIncluded: 1,
    annualFeDsLimit: 0, // Solo Sandbox DIAN durante trial ($0)
    annualCuneLimit: 0,
    monthlyAiTurnsLimit: 150,
    monthlyAudioLimit: 30,
    features: {
      accounting_basic: true,
      support_documents_internal: true,
      support_documents_dian: true, // En Trial opera estrictamente en Sandbox
      pnl_real: false,
      cxp_and_withholdings: false,
      accounting_full_puc_diario: false,
      exogena_dian: false,
      period_locks: false,
      payroll_full: false,
      payroll_cune_dian: false,
      reparto_pro: false,
      multi_sede_same_nit: false,
      multi_sede_custom_nit: false,
      planning_elite_ai_cfo: false,
      owner_wa_basic: true,
      owner_wa_advanced: false,
      siigo_alegra_included: false,
      campaigns_capi: false,
      operations_purchases: false,
    },
  },
  esencial: {
    tier: 'esencial',
    displayName: 'Plan Esencial',
    monthlyPriceCop: 129000,
    monthlyPriceWithDianCop: 129000,
    monthlyPriceWithoutDianCop: 129000,
    annualPriceCop: 1238400, // $103.200/mes (-20% OFF)
    quarterlyStartupPriceCop: null,
    includedBranches: 1,
    extraBranchMonthlyCop: 99000,
    extraBranchCustomNitStartupCop: null,
    maxOperationalUsers: 3,
    maxAppEmployees: 5,
    freeAccountantsIncluded: 1,
    annualFeDsLimit: 0,
    annualCuneLimit: 0,
    monthlyAiTurnsLimit: 500,
    monthlyAudioLimit: 100,
    features: {
      accounting_basic: true,
      support_documents_internal: true,
      support_documents_dian: true,
      pnl_real: false,
      cxp_and_withholdings: false,
      accounting_full_puc_diario: false,
      exogena_dian: false,
      period_locks: false,
      payroll_full: false,
      payroll_cune_dian: false,
      reparto_pro: false,
      multi_sede_same_nit: false,
      multi_sede_custom_nit: false,
      planning_elite_ai_cfo: false,
      owner_wa_basic: true,
      owner_wa_advanced: false,
      siigo_alegra_included: false,
      campaigns_capi: false,
      operations_purchases: false,
    },
  },
  crecimiento: {
    tier: 'crecimiento',
    displayName: 'Plan Crecimiento',
    monthlyPriceCop: 269000,
    monthlyPriceWithDianCop: 269000,
    monthlyPriceWithoutDianCop: 269000,
    annualPriceCop: 2582400, // $215.200/mes (-20% OFF)
    quarterlyStartupPriceCop: null,
    includedBranches: 2, // Mismo NIT
    extraBranchMonthlyCop: 99000,
    extraBranchCustomNitStartupCop: null,
    maxOperationalUsers: null,
    maxAppEmployees: null,
    freeAccountantsIncluded: 1,
    annualFeDsLimit: 0,
    annualCuneLimit: 0,
    monthlyAiTurnsLimit: 1500,
    monthlyAudioLimit: 300,
    features: {
      accounting_basic: true,
      support_documents_internal: true,
      support_documents_dian: true,
      pnl_real: true,
      cxp_and_withholdings: true,
      accounting_full_puc_diario: true,
      exogena_dian: false,
      period_locks: true,
      payroll_full: false,
      payroll_cune_dian: false,
      reparto_pro: true,
      multi_sede_same_nit: true,
      multi_sede_custom_nit: false,
      planning_elite_ai_cfo: false,
      owner_wa_basic: true,
      owner_wa_advanced: true,
      siigo_alegra_included: false,
      campaigns_capi: true,
      operations_purchases: false,
    },
  },
  escala: {
    tier: 'escala',
    displayName: 'Plan Escala',
    monthlyPriceCop: 549000,
    monthlyPriceWithDianCop: 549000,
    monthlyPriceWithoutDianCop: 549000,
    annualPriceCop: 5270400, // $439.200/mes (-20% OFF)
    quarterlyStartupPriceCop: null,
    includedBranches: 3, // Mismo NIT o NIT independiente; sede #4+ desde +$99.000/mes
    extraBranchMonthlyCop: 99000,
    extraBranchCustomNitStartupCop: null,
    maxOperationalUsers: null,
    maxAppEmployees: null,
    freeAccountantsIncluded: 1,
    annualFeDsLimit: 0,
    annualCuneLimit: 0,
    monthlyAiTurnsLimit: 4000,
    monthlyAudioLimit: 800,
    features: {
      accounting_basic: true,
      support_documents_internal: true,
      support_documents_dian: true,
      pnl_real: true,
      cxp_and_withholdings: true,
      accounting_full_puc_diario: true,
      exogena_dian: true,
      period_locks: true,
      payroll_full: true,
      payroll_cune_dian: false, // Se habilita al adquirir bolsa CUNE anual
      reparto_pro: true,
      multi_sede_same_nit: true,
      multi_sede_custom_nit: true,
      planning_elite_ai_cfo: true,
      owner_wa_basic: true,
      owner_wa_advanced: true,
      siigo_alegra_included: true,
      campaigns_capi: true,
      operations_purchases: true,
    },
  },
};

export const DIAN_FE_PACKAGES: Record<string, ElectronicPackageDefinition> = {
  dian_fe_150: {
    code: 'dian_fe_150',
    category: 'fe_ds',
    name: 'Inicio · 150 docs/año',
    label: 'Paquete Anual DIAN Inicio · 150 FE/NC/ND/CUDS',
    shortSubtitle: '~12 docs/mes · Vigencia 365 días',
    annualPriceCop: 189000,
    monthlyEquivCop: 15750,
    docsAdded: 150,
  },
  dian_fe_400: {
    code: 'dian_fe_400',
    category: 'fe_ds',
    name: 'Micro · 400 docs/año',
    label: 'Paquete Anual DIAN Micro · 400 FE/NC/ND/CUDS',
    shortSubtitle: '~33 docs/mes · Vigencia 365 días',
    annualPriceCop: 219000,
    monthlyEquivCop: 18250,
    docsAdded: 400,
  },
  dian_fe_1600: {
    code: 'dian_fe_1600',
    category: 'fe_ds',
    name: 'Emprendedor · 1.600 docs/año',
    label: 'Paquete Anual DIAN Emprendedor · 1.600 FE/NC/ND/CUDS',
    shortSubtitle: '~133 docs/mes · Vigencia 365 días',
    annualPriceCop: 259000,
    monthlyEquivCop: 21583,
    docsAdded: 1600,
    badge: '⭐ Recomendado',
  },
  dian_fe_5000: {
    code: 'dian_fe_5000',
    category: 'fe_ds',
    name: 'Comercio · 5.000 docs/año',
    label: 'Paquete Anual DIAN Comercio · 5.000 FE/NC/ND/CUDS',
    shortSubtitle: '~416 docs/mes · Vigencia 365 días',
    annualPriceCop: 339000,
    monthlyEquivCop: 28250,
    docsAdded: 5000,
    badge: '🔥 Más elegido',
  },
  dian_fe_15000: {
    code: 'dian_fe_15000',
    category: 'fe_ds',
    name: 'Cadena · 15.000 docs/año',
    label: 'Paquete Anual DIAN Cadena · 15.000 FE/NC/ND/CUDS',
    shortSubtitle: '~1.250 docs/mes · Vigencia 365 días',
    annualPriceCop: 519000,
    monthlyEquivCop: 43250,
    docsAdded: 15000,
  },
  dian_fe_20000: {
    code: 'dian_fe_20000',
    category: 'fe_ds',
    name: 'Mayorista · 20.000 docs/año',
    label: 'Paquete Anual DIAN Mayorista · 20.000 FE/NC/ND/CUDS',
    shortSubtitle: '~1.666 docs/mes · Vigencia 365 días',
    annualPriceCop: 589000,
    monthlyEquivCop: 49083,
    docsAdded: 20000,
  },
  dian_fe_35000: {
    code: 'dian_fe_35000',
    category: 'fe_ds',
    name: 'Alto Volumen · 35.000 docs/año',
    label: 'Paquete Anual DIAN Alto Volumen · 35.000 FE/NC/ND/CUDS',
    shortSubtitle: '~2.916 docs/mes · Vigencia 365 días',
    annualPriceCop: 949000,
    monthlyEquivCop: 79083,
    docsAdded: 35000,
    highVolume: true,
  },
  dian_fe_50000: {
    code: 'dian_fe_50000',
    category: 'fe_ds',
    name: 'Corporativo · 50.000 docs/año',
    label: 'Paquete Anual DIAN Corporativo · 50.000 FE/NC/ND/CUDS',
    shortSubtitle: '~4.166 docs/mes · Vigencia 365 días',
    annualPriceCop: 1290000,
    monthlyEquivCop: 107500,
    docsAdded: 50000,
    highVolume: true,
  },
  dian_fe_80000: {
    code: 'dian_fe_80000',
    category: 'fe_ds',
    name: 'Gran Superficie · 80.000 docs/año',
    label: 'Paquete Anual DIAN Gran Superficie · 80.000 FE/NC/ND/CUDS',
    shortSubtitle: '~6.666 docs/mes · Vigencia 365 días',
    annualPriceCop: 1950000,
    monthlyEquivCop: 162500,
    docsAdded: 80000,
    highVolume: true,
  },
  dian_fe_120000: {
    code: 'dian_fe_120000',
    category: 'fe_ds',
    name: 'Enterprise · 120.000 docs/año',
    label: 'Paquete Anual DIAN Enterprise · 120.000 FE/NC/ND/CUDS',
    shortSubtitle: '~10.000 docs/mes · Vigencia 365 días',
    annualPriceCop: 2490000,
    monthlyEquivCop: 207500,
    docsAdded: 120000,
    highVolume: true,
  },
};

export const DIAN_CUNE_PACKAGES: Record<string, ElectronicPackageDefinition> = {
  cune_24: {
    code: 'cune_24',
    category: 'cune',
    name: 'Hasta 2 empleados/mes · 24 CUNE/año',
    label: 'Paquete Anual Nómina Electrónica 24 CUNE/año',
    shortSubtitle: 'Hasta 2 empleados/mes · Vigencia 365 días',
    annualPriceCop: 79000,
    monthlyEquivCop: 6583,
    docsAdded: 24,
  },
  cune_60: {
    code: 'cune_60',
    category: 'cune',
    name: 'Hasta 5 empleados/mes · 60 CUNE/año',
    label: 'Paquete Anual Nómina Electrónica 60 CUNE/año',
    shortSubtitle: 'Hasta 5 empleados/mes · Vigencia 365 días',
    annualPriceCop: 99000,
    monthlyEquivCop: 8250,
    docsAdded: 60,
  },
  cune_120: {
    code: 'cune_120',
    category: 'cune',
    name: 'Hasta 10 empleados/mes · 120 CUNE/año',
    label: 'Paquete Anual Nómina Electrónica 120 CUNE/año',
    shortSubtitle: 'Hasta 10 empleados/mes · Vigencia 365 días',
    annualPriceCop: 129000,
    monthlyEquivCop: 10750,
    docsAdded: 120,
    badge: '⭐ Recomendado',
  },
  cune_300: {
    code: 'cune_300',
    category: 'cune',
    name: 'Hasta 25 empleados/mes · 300 CUNE/año',
    label: 'Paquete Anual Nómina Electrónica 300 CUNE/año',
    shortSubtitle: 'Hasta 25 empleados/mes · Vigencia 365 días',
    annualPriceCop: 229000,
    monthlyEquivCop: 19083,
    docsAdded: 300,
  },
  cune_480: {
    code: 'cune_480',
    category: 'cune',
    name: 'Hasta 40 empleados/mes · 480 CUNE/año',
    label: 'Paquete Anual Nómina Electrónica 480 CUNE/año',
    shortSubtitle: 'Hasta 40 empleados/mes · Vigencia 365 días',
    annualPriceCop: 319000,
    monthlyEquivCop: 26583,
    docsAdded: 480,
    highVolume: true,
  },
  cune_780: {
    code: 'cune_780',
    category: 'cune',
    name: 'Hasta 65 empleados/mes · 780 CUNE/año',
    label: 'Paquete Anual Nómina Electrónica 780 CUNE/año',
    shortSubtitle: 'Hasta 65 empleados/mes · Vigencia 365 días',
    annualPriceCop: 439000,
    monthlyEquivCop: 36583,
    docsAdded: 780,
    highVolume: true,
  },
  cune_1200: {
    code: 'cune_1200',
    category: 'cune',
    name: 'Hasta 100 empleados/mes · 1.200 CUNE/año',
    label: 'Paquete Anual Nómina Electrónica 1.200 CUNE/año',
    shortSubtitle: 'Hasta 100 empleados/mes · Vigencia 365 días',
    annualPriceCop: 589000,
    monthlyEquivCop: 49083,
    docsAdded: 1200,
    highVolume: true,
  },
};

export const SAAS_ADDONS = {
  ...DIAN_FE_PACKAGES,
  ...DIAN_CUNE_PACKAGES,
  siigo_alegra: { code: 'siigo_alegra', label: 'Conector API Siigo / Alegra (incluido en Escala)', monthlyPriceCop: 49000 },
  ai_recharge_1000: { code: 'ai_recharge_1000', label: 'Recarga +1.000 Turnos IA / +200 Audios', priceCop: 29900, turnsAdded: 1000, audiosAdded: 200 },
  extra_branch: { code: 'extra_branch', label: 'Sede adicional (+1 sucursal operativa)', monthlyPriceCop: 99000 },
};

const LEGACY_PACKAGE_ALIAS: Record<string, string> = {
  dian_esencial_1600: 'dian_fe_1600',
  dian_crecimiento_5000: 'dian_fe_5000',
  fe_extra_5k: 'dian_fe_5000',
  fe_extra_10k: 'dian_fe_15000',
  dian_cune_120: 'cune_120',
};

export function resolveElectronicPackage(rawCode?: string | null): ElectronicPackageDefinition | null {
  const clean = String(rawCode || '').trim().toLowerCase();
  const mapped = LEGACY_PACKAGE_ALIAS[clean] || clean;
  return DIAN_FE_PACKAGES[mapped] || DIAN_CUNE_PACKAGES[mapped] || null;
}

export function normalizePlanTier(raw?: string | null): CanonicalPlanTier {
  const v = String(raw || '').toLowerCase().trim();
  if (v === 'escala' || v === 'enterprise' || v === 'pro_max') return 'escala';
  if (v === 'crecimiento' || v === 'pro' || v === 'pyme') return 'crecimiento';
  if (v === 'esencial' || v === 'starter' || v === 'basic' || v === 'basico') return 'esencial';
  return 'trial';
}

export function getPlanDefinition(raw?: string | null): PlanDefinition {
  return PLAN_CATALOG[normalizePlanTier(raw)];
}

export function buildUnrestrictedFeatures(): PlanDefinition['features'] {
  return {
    accounting_basic: true,
    support_documents_internal: true,
    support_documents_dian: true,
    pnl_real: true,
    cxp_and_withholdings: true,
    accounting_full_puc_diario: true,
    exogena_dian: true,
    period_locks: true,
    payroll_full: true,
    payroll_cune_dian: true,
    reparto_pro: true,
    multi_sede_same_nit: true,
    multi_sede_custom_nit: true,
    planning_elite_ai_cfo: true,
    owner_wa_basic: true,
    owner_wa_advanced: true,
    siigo_alegra_included: true,
    campaigns_capi: true,
    operations_purchases: true,
  };
}
