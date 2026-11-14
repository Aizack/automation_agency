import type { CarteraInvoice, CarteraInstallment, CarteraKPIs } from '../types/cartera.types';

/**
 * Formatea valores numéricos o strings a Pesos Colombianos (COP).
 */
export const formatCOP = (val: number | string | undefined | null): string => {
    const num = typeof val === 'string' ? parseFloat(val || '0') : (val || 0);
    return new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(isNaN(num) ? 0 : num);
};

/**
 * Determina si una factura es estrictamente de crédito/financiada y no anulada.
 */
export const isCreditInvoice = (inv: CarteraInvoice): boolean => {
    const status = (inv.status || '').toLowerCase();
    if (status === 'annulled' || status === 'anulada' || status === 'cancelled') {
        return false;
    }
    const method = (inv.payment_method || '').toLowerCase();
    return ['credito', 'crédito', 'cuotas', 'financiamiento'].some(keyword => method.includes(keyword));
};

/**
 * Filtra facturas activas excluyendo anuladas o canceladas.
 */
export const filterActiveCreditInvoices = (invoices: CarteraInvoice[]): CarteraInvoice[] => {
    return invoices.filter(inv => {
        const status = (inv.status || '').toLowerCase();
        return status !== 'annulled' && status !== 'anulada' && status !== 'cancelled' && isCreditInvoice(inv);
    });
};

/**
 * Calcula los KPIs consolidados de cartera.
 */
export const calculateCarteraKPIs = (invoices: CarteraInvoice[]): CarteraKPIs => {
    const active = filterActiveCreditInvoices(invoices);
    const pendingInvoices = active.filter(inv => (inv.status || '').toLowerCase() !== 'paid');
    const paidInvoices = active.filter(inv => (inv.status || '').toLowerCase() === 'paid');

    const totalCarteraPendiente = pendingInvoices.reduce((sum, inv) => {
        const balance = parseFloat(String(inv.balance_due ?? inv.total_amount ?? '0'));
        return sum + (isNaN(balance) ? 0 : balance);
    }, 0);

    return {
        totalCarteraPendiente,
        pendingCount: pendingInvoices.length,
        paidCount: paidInvoices.length
    };
};

/**
 * Calcula el abono inicial y saldo pendiente de una lista de cuotas de una factura.
 */
export const calculateInvoiceInstallmentSummary = (installments: CarteraInstallment[]) => {
    const initialAbono = installments.find(i => i.installment_number === 0);
    const initialAbonoAmount = initialAbono ? parseFloat(String(initialAbono.amount || '0')) : 0;

    const pendingBalance = installments
        .filter(i => i.installment_number > 0)
        .reduce((sum, i) => {
            const amount = parseFloat(String(i.amount || '0'));
            const paid = parseFloat(String(i.paid_amount || '0'));
            return sum + (amount - paid);
        }, 0);

    return {
        initialAbonoAmount,
        pendingBalance: Math.max(0, pendingBalance)
    };
};

/**
 * Determina el estado visual de una cuota según su fecha de vencimiento y pagos.
 */
export const getInstallmentVisualState = (inst: CarteraInstallment) => {
    const status = (inst.status || '').toLowerCase();
    if (status === 'paid') {
        return { label: 'PAGADO', className: 'bg-[#E6F4EA] text-[#137333] border-[#137333]/30' };
    }
    if (status === 'partially_paid') {
        return { label: 'ABONADO', className: 'bg-[#FEF7E0] text-[#B06000] border-[#B06000]/30' };
    }
    const isOverdue = new Date(inst.due_date) < new Date();
    if (isOverdue) {
        return { label: 'VENCIDO', className: 'bg-[#FCE8E6] text-[#C5221F] border-[#C5221F]/30' };
    }
    return { label: 'PENDIENTE', className: 'bg-[#FEF7E0] text-[#B06000] border-[#B06000]/30' };
};
