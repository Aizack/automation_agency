export interface CarteraModuleProps {
    clientId: string;
}

export interface CarteraInvoice {
    id: string;
    invoice_number: string;
    customer_name: string;
    customer_phone: string;
    customer_document_number: string;
    total_amount: string | number;
    balance_due?: string | number;
    total_paid?: string | number;
    status: string;
    payment_method: string;
    installments_count?: number;
    installment_frequency?: string;
    created_at: string;
    paid_at?: string | null;
    branch_id?: string;
    items?: any[];
}

export interface BankAccountOption {
    id: string;
    bank_name: string;
    account_number: string;
    account_type?: string;
    puc_code?: string;
    is_active?: boolean;
}

export interface CarteraInstallment {
    id: string;
    installment_number: number;
    due_date: string;
    amount: string | number;
    status: string;
    paid_amount: string | number;
    paid_at: string | null;
    payment_method?: string | null;
    bank_account_id?: string | null;
}

export type PaymentActionType = 'pay' | 'refinance' | 'accumulate';

export type CarteraPaymentMethod = 'efectivo' | 'transferencia' | 'tarjeta_debito' | 'tarjeta_credito' | 'sistecredito' | 'addi';

export type CarteraTab = 'pendientes' | 'liquidadas';

export interface CarteraKPIs {
    totalCarteraPendiente: number;
    pendingCount: number;
    paidCount: number;
}
