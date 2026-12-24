import { authFetch as fetch } from '../../../utils/api';

const getAuthToken = (): string => {
    return localStorage.getItem('auth_token') || localStorage.getItem('token') || localStorage.getItem('emp_token') || '';
};

export const fetchInvoices = async (clientId: string, signal?: AbortSignal) => {
    const res = await fetch(`/api/clients/${clientId}/invoices`, { signal });
    if (!res.ok) throw new Error('Error al cargar facturas');
    return res.json();
};

export const fetchAuxiliaryBillingData = async (clientId: string, signal?: AbortSignal) => {
    return Promise.allSettled([
        fetch(`/api/clients/${clientId}/products`, { signal }).then(r => r.ok ? r.json() : { success: false }),
        fetch(`/api/clients/${clientId}/crm-customers`, { signal }).then(r => r.ok ? r.json() : { success: false }),
        fetch(`/api/clients/${clientId}`, { signal }).then(r => r.ok ? r.json() : { success: false }),
        fetch(`/api/clients/${clientId}/bank-accounts`, { signal }).then(r => r.ok ? r.json() : { success: false }),
        fetch(`/api/clients/${clientId}/employees`, { signal }).then(r => r.ok ? r.json() : { success: false }),
        fetch(`/api/clients/${clientId}/restaurant/tables`, { signal }).then(r => r.ok ? r.json() : { success: false })
    ]);
};

export const fetchPlanStatus = async (clientId: string) => {
    const res = await fetch(`/api/clients/${clientId}/plan-status`);
    return res.json();
};

export const generateElectronicInvoiceApi = async (clientId: string, invoiceId: string) => {
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/electronic`, {
        method: 'POST'
    });
    return res.json();
};

export const assignSellerToInvoiceApi = async (clientId: string, invoiceId: string, sellerEmployeeId: string) => {
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/seller`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seller_employee_id: sellerEmployeeId })
    });
    return res.json();
};

export const annulInvoiceApi = async (clientId: string, invoiceId: string, reason: string, annulledBy: string) => {
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/annul`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim(), annulled_by: annulledBy })
    });
    return res.json();
};

export const fetchInvoiceDetailApi = async (clientId: string, invoiceId: string) => {
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}`);
    return res.json();
};

export const saveReceiptUrlApi = async (clientId: string, invoiceId: string, receiptUrl: string) => {
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/receipt`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payment_receipt_url: receiptUrl })
    });
    return res.json();
};

export const payInvoiceApi = async (
    clientId: string,
    invoiceId: string,
    paidByName: string,
    options?: { paymentMethod?: string; bankAccountId?: string; amount?: number }
) => {
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/pay`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            paid_by_name: paidByName,
            ...(options?.paymentMethod ? { payment_method: options.paymentMethod } : {}),
            ...(options?.bankAccountId ? { bank_account_id: options.bankAccountId } : {}),
            ...(options?.amount !== undefined ? { amount: options.amount } : {}),
        })
    });
    return res.json();
};

export const triggerCollectionApi = async (clientId: string, invoiceId: string) => {
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/trigger-collection`, {
        method: 'POST'
    });
    return res.json();
};

export const fetchEmailPreviewApi = async (clientId: string, invoiceId: string, recipientEmail?: string) => {
    const token = getAuthToken();
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/email-preview?to=${encodeURIComponent(recipientEmail || '')}`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    return res.json();
};

export const sendInvoiceEmailApi = async (clientId: string, invoiceId: string, to: string, customSubject: string) => {
    const token = getAuthToken();
    const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/send-email`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ to: to.trim(), customSubject: customSubject.trim() })
    });
    return res.json();
};

export const fetchEmailLogsApi = async (clientId: string) => {
    const token = getAuthToken();
    const res = await fetch(`/api/clients/${clientId}/invoices-email-logs`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    return res.json();
};

export const createInvoiceApi = async (clientId: string, body: any) => {
    const res = await fetch(`/api/clients/${clientId}/invoices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    return res.json();
};

export const quickCreateCustomerApi = async (clientId: string, customerData: any) => {
    const token = getAuthToken();
    const res = await fetch(`/api/clients/${clientId}/crm-customers`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(customerData)
    });
    return res.json();
};

export const scanSkuApi = async (clientId: string, sku: string) => {
    const res = await fetch(`/api/clients/${clientId}/products/sku/${encodeURIComponent(sku)}`);
    return res.json();
};
