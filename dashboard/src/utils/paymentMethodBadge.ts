export interface PaymentMethodMeta {
  label: string;
  shortLabel: string;
  className: string;
}

const PAYMENT_METHOD_MAP: Record<string, PaymentMethodMeta> = {
  efectivo: {
    label: '💵 Efectivo',
    shortLabel: 'Efectivo',
    className: 'bg-[#E6F4EA] text-[#137333] border-[#137333]/30',
  },
  contado: {
    label: '💵 Efectivo',
    shortLabel: 'Efectivo',
    className: 'bg-[#E6F4EA] text-[#137333] border-[#137333]/30',
  },
  transferencia: {
    label: '📲 Transferencia',
    shortLabel: 'Transferencia',
    className: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#60A5FA]/40',
  },
  tarjeta_debito: {
    label: '💳 T. Débito',
    shortLabel: 'T. Débito',
    className: 'bg-[#EEF2FF] text-[#4338CA] border-[#818CF8]/40',
  },
  tarjeta_credito: {
    label: '💳 T. Crédito',
    shortLabel: 'T. Crédito',
    className: 'bg-[#F5F3FF] text-[#6D28D9] border-[#A78BFA]/40',
  },
  tarjeta: {
    label: '💳 T. Crédito',
    shortLabel: 'T. Crédito',
    className: 'bg-[#F5F3FF] text-[#6D28D9] border-[#A78BFA]/40',
  },
  sistecredito: {
    label: '🛍️ Sistecrédito',
    shortLabel: 'Sistecrédito',
    className: 'bg-[#FEF3C7] text-[#B45309] border-[#F59E0B]/40',
  },
  addi: {
    label: '⚡ Addi',
    shortLabel: 'Addi',
    className: 'bg-[#ECFEFF] text-[#0E7490] border-[#22D3EE]/40',
  },
};

/**
 * Devuelve etiqueta y estilo visual consistente para un método de pago de factura o cuota.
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
