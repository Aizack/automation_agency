export interface Invoice {
    id: string;
    invoice_number: string;
    customer_name: string;
    customer_phone: string;
    customer_document_type: string;
    customer_document_number: string;
    customer_email: string;
    customer_address: string | null;
    total_amount: string;
    status: 'pending' | 'paid' | 'overdue';
    due_date: string;
    reminder_sent: boolean;
    overdue_sent: boolean;
    payment_method?: string;
    transfer_bank?: string | null;
    transfer_destination_account?: string | null;
    payment_receipt_url?: string | null;
    installments_count?: number;
    installment_frequency?: string | null;
    delivery_method: string;
    delivery_fee: string;
    delivery_address: string | null;
    delivery_date: string | null;
    delivery_status: string;
    created_at: string;
    cufe?: string | null;
    qr_code_url?: string | null;
    electronic_status?: string | null;
    external_pdf_url?: string | null;
    external_xml_url?: string | null;
    external_invoice_id?: string | null;
    fe_provider_used?: string | null;
    seller_employee_id?: string | null;
    seller_name?: string | null;
    paid_at?: string | null;
    last_email_sent_at?: string | null;
    last_email_recipient?: string | null;
    last_email_message_id?: string | null;
    email_sent_count?: number;
    total_paid?: number | string;
    balance_due?: number | string;
    total_installments_count?: number;
    pending_installments_count?: number;
}

export interface Product {
    id: string;
    name: string;
    price: string;
    stock: number;
    sku?: string | null;
    promo_discount?: string | null;
    category_id?: string | null;
    brand?: string | null;
    model?: string | null;
    color?: string | null;
    material?: string | null;
    style?: string | null;
    description?: string | null;
    variants?: any[] | null;
    tax_type?: string | null;
    tax_rate?: number | string | null;
    tax_included?: boolean | null;
    income_puc_code?: string | null;
}

export interface InvoiceItemInput {
    productId: string;
    variantId?: string;
    variantName?: string;
    categoryId: string;
    productSearch: string;
    quantity: number;
    price: number;
    discountPercentage: number;
    productType: 'inventory' | 'lens';
    productName: string;
    lensDesign: string;
    lensMaterial: string;
    lensTreatment: string;
    taxType?: string;
    taxRate?: number;
    taxIncluded?: boolean;
}

export interface BankAccountOption {
    id: string;
    bank_name: string;
    account_type: string;
    account_number: string;
    puc_code?: string | null;
}

export interface FacturacionModuleProps {
    clientId: string;
    readOnly?: boolean;
    modalOnlyMode?: {
        initialCustomer?: {
            name?: string;
            last_name?: string;
            document_type?: string;
            document_number?: string;
            phone?: string;
            email?: string | null;
            address?: string | null;
        } | null;
        onClose: () => void;
        onCreated?: () => void;
    };
}

export type StoreVertical = 'restaurante' | 'optica' | 'retail';

