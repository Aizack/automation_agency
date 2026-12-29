export type ExpenseKeywordHint =
  | {
      kind: 'transfer_block';
      title: string;
      message: string;
    }
  | {
      kind: 'category_suggestion';
      suggestedCategory: 'nomina_sueldos' | 'honorarios_medicos' | 'arriendo';
      suggestedLabel: string;
      title: string;
      message: string;
    };

const GENERIC_EXPENSE_CATEGORIES = new Set([
  '',
  'otros',
  'transporte',
  'transporte_fletes',
  'insumos',
  'insumos_aseo',
]);

function normalizeText(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Analiza concepto + notas de un gasto para:
 * 1) Detectar consignaciones o traslados entre cuentas propias (no son gasto operativo).
 * 2) Sugerir la categoría NIIF exacta cuando se ha dejado una categoría genérica (otros, transporte, insumos).
 */
export function detectExpenseKeywordHint(
  concept: string,
  notes: string,
  selectedCategory: string
): ExpenseKeywordHint | null {
  const combined = normalizeText(`${concept || ''} ${notes || ''}`).trim();
  if (!combined) return null;

  // 1. Bloqueo/redirección de consignaciones o traslados (aplica en concepto o notas)
  if (/\b(consignacion|consignaciones|traslado|traslados|transferencia\s+bancaria)\b/.test(combined)) {
    return {
      kind: 'transfer_block',
      title: 'Movimiento entre cuentas propias detectado',
      message:
        'Una consignación o traslado bancario NO es un gasto operativo (distorsiona la utilidad y el P&G). Regístralo en Traslado de Tesorería.',
    };
  }

  // 2. Sugerencias inteligentes cuando la categoría seleccionada es genérica o vacía
  if (!GENERIC_EXPENSE_CATEGORIES.has(String(selectedCategory || '').toLowerCase())) {
    return null;
  }

  if (/\b(nomina|sueldo|sueldos|salario|salarios|quincena|prima|liquidacion)\b/.test(combined)) {
    return {
      kind: 'category_suggestion',
      suggestedCategory: 'nomina_sueldos',
      suggestedLabel: 'Nómina y Salarios (510506)',
      title: 'Posible pago de Nómina / Salario detectado',
      message:
        'Cambia la categoría a Nómina y Salarios (510506) para que cruce bien en NIIF. Recuerda que la nómina formal con CUNE DIAN se liquida en Personal & Seguridad.',
    };
  }

  if (/\b(consulta|consultas|optometra|doctor|doctora|cuenta\s+de\s+cobro|honorario|honorarios)\b/.test(combined)) {
    return {
      kind: 'category_suggestion',
      suggestedCategory: 'honorarios_medicos',
      suggestedLabel: 'Honorarios / Consultas Médicas (511030)',
      title: 'Posible Honorario o Consulta detectada',
      message:
        'Te sugerimos clasificarlo en Honorarios / Consultas Médicas (511030) y emitir Documento Soporte DIAN si el profesional es No Responsable de IVA.',
    };
  }

  if (/\b(arriendo|arriendos|alquiler|canon\s+de\s+arrendamiento)\b/.test(combined)) {
    return {
      kind: 'category_suggestion',
      suggestedCategory: 'arriendo',
      suggestedLabel: 'Arriendo / Local (512010)',
      title: 'Posible pago de Arriendo detectado',
      message:
        'Te sugerimos clasificarlo en Arriendo / Local (512010) para reflejar correctamente el gasto fijo en tu Estado de Resultados NIIF.',
    };
  }

  return null;
}
