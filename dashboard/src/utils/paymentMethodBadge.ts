export interface PaymentMethodMeta {
  label: string;
  shortLabel: string;
  className: string;
}

const PAYMENT_METHOD_MAP: Record<string, PaymentMethodMeta> = {
  efectivo: {
    label: 'EFECTIVO',
    shortLabel: 'Efectivo',
    className: 'bg-[#E6F4EA] text-[#1E4620] border-[#A8DADC]',
  },
  contado: {
    label: 'EFECTIVO',
    shortLabel: 'Efectivo',
    className: 'bg-[#E6F4EA] text-[#1E4620] border-[#A8DADC]',
  },
  transferencia: {
    label: 'TRANSFERENCIA',
    shortLabel: 'Transferencia',
    className: 'bg-[#EEF3F7] text-[#1E4E79] border-[#B8CEE0]',
  },
  tarjeta_debito: {
    label: 'T. CRÉDITO / T. DÉBITO',
    shortLabel: 'T. Crédito/T. Débito',
    className: 'bg-[#FAF8F5] text-[#161616] border-[#E2DFD7]',
  },
  tarjeta_credito: {
    label: 'T. CRÉDITO / T. DÉBITO',
    shortLabel: 'T. Crédito/T. Débito',
    className: 'bg-[#FAF8F5] text-[#161616] border-[#E2DFD7]',
  },
  tarjeta: {
    label: 'T. CRÉDITO / T. DÉBITO',
    shortLabel: 'T. Crédito/T. Débito',
    className: 'bg-[#FAF8F5] text-[#161616] border-[#E2DFD7]',
  },
  sistecredito: {
    label: 'SISTECRÉDITO',
    shortLabel: 'Sistecrédito',
    className: 'bg-[#FEF7E0] text-[#7A5A00] border-[#FEEFC3]',
  },
  addi: {
    label: 'ADDI',
    shortLabel: 'Addi',
    className: 'bg-[#FEF7E0] text-[#7A5A00] border-[#FEEFC3]',
  },
};

/**
 * Devuelve etiqueta y estilo visual Wabi-Sabi consistente para un método de pago.
 */
export function getPaymentMethodMeta(method?: string | null): PaymentMethodMeta | null {
  const key = String(method || '').trim().toLowerCase();
  if (!key) return null;
  if (PAYMENT_METHOD_MAP[key]) return PAYMENT_METHOD_MAP[key];
  return {
    label: key.toUpperCase(),
    shortLabel: key.toUpperCase(),
    className: 'bg-[#FAF8F5] text-[#161616] border-[#E2DFD7]',
  };
}
