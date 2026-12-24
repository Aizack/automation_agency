import { authFetch as fetch } from '../../../utils/api';
import type { BankAccountOption, CarteraInvoice, CarteraInstallment, PaymentActionType, CarteraPaymentMethod } from '../types/cartera.types';
import { formatCOP } from './carteraCalculators';

/**
 * Obtiene todas las facturas del cliente/tenant.
 */
export const fetchCreditInvoicesApi = async (clientId: string): Promise<CarteraInvoice[]> => {
    const res = await fetch(`/api/clients/${clientId}/invoices`);
    const json = await res.json();
    if (!json.success) {
        throw new Error(json.error || 'Error al obtener facturas.');
    }
    return json.invoices || [];
};

/**
 * Obtiene las cuotas y plan de amortización de una factura específica.
 */
export const fetchInstallmentsApi = async (clientId: string, invoiceId: string): Promise<CarteraInstallment[]> => {
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/installments`);
    const json = await res.json();
    if (!json.success) {
        throw new Error(json.error || 'Error al cargar cuotas.');
    }
    return json.data || [];
};

export interface RegisterPaymentPayload {
    amount: number;
    actionType: PaymentActionType;
    paymentMethod: CarteraPaymentMethod | null;
    bankAccountId?: string | null;
}

export const fetchCarteraBankAccountsApi = async (clientId: string): Promise<BankAccountOption[]> => {
    const res = await fetch(`/api/clients/${clientId}/bank-accounts`);
    const json = await res.json();
    if (!json.success) return [];
    const list: BankAccountOption[] = json.bankAccounts || json.accounts || json.data || [];
    return list.filter((acc) => acc.is_active !== false);
};

export interface PayFullInvoicePayload {
    paid_by_name?: string;
    payment_method?: CarteraPaymentMethod | string;
    bank_account_id?: string | null;
    amount?: number;
}

export const payFullInvoiceDirectApi = async (
    clientId: string,
    invoiceId: string,
    payload: PayFullInvoicePayload
): Promise<{ success: boolean; error?: string; accountingEntryId?: string | null }> => {
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/pay`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!json.success) {
        throw new Error(json.error || 'Error al registrar el pago de la factura.');
    }
    return json;
};

/**
 * Registra un pago, abono, acumulación o refinanciación sobre una cuota.
 */
export const registerInstallmentPaymentApi = async (
    clientId: string,
    invoiceId: string,
    installmentId: string,
    payload: RegisterPaymentPayload
): Promise<any> => {
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/installments/${installmentId}/pay`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (!json.success) {
        throw new Error(json.error || 'Error al procesar la cuota.');
    }
    return json;
};

/**
 * Genera el enlace de cobro de WhatsApp con mensaje personalizado de recordatorio.
 */
export const generateWhatsAppReminderLink = (
    invoice: CarteraInvoice,
    installment?: CarteraInstallment
): string => {
    let rawPhone = (invoice.customer_phone || '').replace(/\D/g, '');
    if (!rawPhone) return '';
    if (rawPhone.length === 10) rawPhone = `57${rawPhone}`;

    const amountFormatted = installment
        ? formatCOP(parseFloat(String(installment.amount)) - parseFloat(String(installment.paid_amount || '0')))
        : formatCOP(invoice.balance_due ?? invoice.total_amount);

    const message = installment
        ? `Hola ${invoice.customer_name}, te saludamos de tu óptica/comercio. Te recordamos que la cuota #${installment.installment_number} de tu factura #${invoice.invoice_number} por valor de ${amountFormatted} vence el ${new Date(installment.due_date).toLocaleDateString('es-CO')}. Si ya realizaste tu pago, por favor envía tu comprobante. ¡Muchas gracias!`
        : `Hola ${invoice.customer_name}, te saludamos cordialmente. Te recordamos tu saldo pendiente de ${amountFormatted} en la factura #${invoice.invoice_number}. ¿Nos confirmas si necesitas apoyo con tus cuotas? ¡Gracias!`;

    return `https://api.whatsapp.com/send?phone=${rawPhone}&text=${encodeURIComponent(message)}`;
};
