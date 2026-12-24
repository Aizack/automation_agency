export interface ExpenseCategoryOption {
  key: string;
  label: string;
  puc_code: string;
  dian_concept: string;
  default_type: 'fijo' | 'ocasional';
  suggest_wh: string | null;
  deductible_pct: number;
}

export const EXPENSE_CATEGORY_OPTIONS: ExpenseCategoryOption[] = [
  { key: 'arriendo', label: 'Arriendo / Local', puc_code: '512010', dian_concept: '5005', default_type: 'fijo', suggest_wh: 'arriendo', deductible_pct: 100 },
  { key: 'servicios_publicos', label: 'Servicios Públicos (Agua/Luz)', puc_code: '513525', dian_concept: '5004', default_type: 'fijo', suggest_wh: null, deductible_pct: 100 },
  { key: 'internet_software', label: 'Internet, Telefonía y Software', puc_code: '513535', dian_concept: '5004', default_type: 'fijo', suggest_wh: 'servicios', deductible_pct: 100 },
  { key: 'nomina_sueldos', label: 'Nómina y Salarios', puc_code: '510506', dian_concept: '5001', default_type: 'fijo', suggest_wh: 'salarios', deductible_pct: 100 },
  { key: 'honorarios_medicos', label: 'Honorarios / Consultas Médicas', puc_code: '511030', dian_concept: '5002', default_type: 'ocasional', suggest_wh: 'honorarios', deductible_pct: 100 },
  { key: 'honorarios_contables', label: 'Honorarios Contables / Legales', puc_code: '511025', dian_concept: '5002', default_type: 'fijo', suggest_wh: 'honorarios', deductible_pct: 100 },
  { key: 'papeleria', label: 'Papelería y Útiles de Oficina', puc_code: '519530', dian_concept: '5016', default_type: 'ocasional', suggest_wh: 'compras', deductible_pct: 100 },
  { key: 'insumos_aseo', label: 'Aseo, Cafetería e Insumos', puc_code: '519525', dian_concept: '5016', default_type: 'ocasional', suggest_wh: 'compras', deductible_pct: 100 },
  { key: 'mantenimiento', label: 'Mantenimiento y Reparaciones', puc_code: '514520', dian_concept: '5004', default_type: 'ocasional', suggest_wh: 'servicios', deductible_pct: 100 },
  { key: 'transporte_fletes', label: 'Transporte, Envíos y Domicilios', puc_code: '519545', dian_concept: '5004', default_type: 'ocasional', suggest_wh: 'servicios', deductible_pct: 100 },
  { key: 'publicidad', label: 'Publicidad y Pauta Digital', puc_code: '529560', dian_concept: '5004', default_type: 'ocasional', suggest_wh: 'servicios', deductible_pct: 100 },
  { key: 'comisiones_ventas', label: 'Comisiones a Vendedores', puc_code: '520518', dian_concept: '5001', default_type: 'ocasional', suggest_wh: 'salarios', deductible_pct: 100 },
  { key: 'impuestos', label: 'Impuestos Asumidos (ICA / Cámara)', puc_code: '511505', dian_concept: '5015', default_type: 'ocasional', suggest_wh: null, deductible_pct: 100 },
  { key: 'gastos_bancarios', label: 'Cuotas de Manejo y Bancarios', puc_code: '530505', dian_concept: '5006', default_type: 'fijo', suggest_wh: null, deductible_pct: 100 },
  { key: 'comisiones_pasarela', label: 'Comisiones Datáfono / Addi / Bold', puc_code: '530515', dian_concept: '5004', default_type: 'ocasional', suggest_wh: null, deductible_pct: 100 },
  { key: 'gmf_4x1000', label: 'GMF 4x1000 Bancario (50% ded.)', puc_code: '530595', dian_concept: '5015', default_type: 'ocasional', suggest_wh: null, deductible_pct: 50 },
  { key: 'no_deducibles', label: 'Multas / Gastos Sin Soporte DIAN', puc_code: '539520', dian_concept: '5016', default_type: 'ocasional', suggest_wh: null, deductible_pct: 0 },
  { key: 'otros', label: 'Otros Gastos Operativos', puc_code: '529595', dian_concept: '5016', default_type: 'ocasional', suggest_wh: null, deductible_pct: 100 },
];

export const LEGACY_CATEGORY_MAP: Record<string, string> = {
  operativo: 'arriendo',
  administrativo: 'otros',
  nomina: 'nomina_sueldos',
  domicilios: 'transporte_fletes',
  marketing: 'publicidad',
  servicios: 'servicios_publicos',
};

export const getCategoryLabel = (rawKey?: string | null): string => {
  const norm = String(rawKey || '').trim().toLowerCase();
  const mapped = LEGACY_CATEGORY_MAP[norm] || norm;
  return EXPENSE_CATEGORY_OPTIONS.find((c) => c.key === mapped)?.label || rawKey || 'Otros Gastos';
};

export const COLOMBIA_TAX_REGIMES = [
  { value: 'no_responsable_iva', label: 'No Responsable de IVA (Antiguo Simplificado / Tarifa 0%)' },
  { value: 'responsable_iva', label: 'Responsable de IVA (Régimen Común)' },
  { value: 'regimen_simple', label: 'Régimen Simple de Tributación (RST)' },
  { value: 'gran_contribuyente', label: 'Gran Contribuyente' },
  { value: 'inc_restaurante', label: 'Responsable de Impoconsumo 8% (INC)' },
] as const;

export const COLOMBIA_PRODUCT_TAX_TYPES = [
  { value: 'IVA', label: 'IVA (Impuesto al Valor Agregado)' },
  { value: 'INC', label: 'INC (Impoconsumo)' },
  { value: 'EXENTO', label: 'Exento (0% con derecho a devolución)' },
  { value: 'EXCLUIDO', label: 'Excluido (0% no gravado)' },
] as const;

export const COLOMBIA_PRODUCT_TAX_RATES = [
  { value: 0, label: '0% (Exento / Excluido)' },
  { value: 5, label: '5% (IVA reducido)' },
  { value: 8, label: '8% (Impoconsumo)' },
  { value: 19, label: '19% (IVA general)' },
] as const;

export const WITHHOLDING_PRESETS = [
  { label: 'Sin Retención (0%)', rate: 0 },
  { label: 'Arriendo Bienes Inmuebles (3.5%)', rate: 3.5 },
  { label: 'Servicios Generales Declarante (4%)', rate: 4 },
  { label: 'Servicios No Declarante (6%)', rate: 6 },
  { label: 'Compras Generales (2.5%)', rate: 2.5 },
  { label: 'Compras No Declarante (3.5%)', rate: 3.5 },
  { label: 'Honorarios Persona Natural (10%)', rate: 10 },
  { label: 'Honorarios Persona Jurídica / Asesoría (11%)', rate: 11 },
] as const;

/**
 * Calcula el Dígito de Verificación (DV) oficial DIAN para un NIT en Colombia.
 */
export function calculateColombiaDv(nitRaw: string): string {
  const clean = String(nitRaw || '').replace(/\D/g, '');
  if (!clean) return '';
  const primes = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  let sum = 0;
  for (let i = 0; i < clean.length && i < primes.length; i++) {
    const digit = parseInt(clean[clean.length - 1 - i], 10);
    sum += digit * primes[i];
  }
  const mod = sum % 11;
  return mod > 1 ? String(11 - mod) : String(mod);
}
