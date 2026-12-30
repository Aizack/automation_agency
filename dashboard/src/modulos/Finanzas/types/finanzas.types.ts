export interface AccountingModuleProps {
  clientId: string;
  onNavigateTab?: (tab: string) => void;
  canFullPuc?: boolean;
  canExogena?: boolean;
  canPeriodLocks?: boolean;
  currentPlanLabel?: string;
}

export interface AccountingSummary {
  period: string;
  date_range: { from: string; to: string };
  total_revenue: number;
  total_billed_revenue?: number;
  credit_financed_pending?: number;
  collected_from_current_period?: number;
  collected_from_prior_credit?: number;
  total_invoices: number;
  average_ticket: number;
  by_payment_method: Array<{ method: string; count: number; total: number }>;
}

export interface TopProduct {
  product_id: string;
  product_name: string;
  total_sold: number;
  total_revenue: number;
  avg_price: number;
  rotation_rank: number;
}

export interface DailyTrendItem {
  date: string;
  revenue: number;
  count: number;
}

export interface FixedExpense {
  id: string;
  concept: string;
  category: string;
  category_label?: string;
  expense_type?: 'fijo' | 'ocasional';
  expense_date?: string;
  effective_date?: string;
  payment_method?: string;
  amount: string;
  subtotal?: string | number;
  tax_rate?: string | number;
  tax_amount?: string | number;
  withholding_rate?: string | number;
  withholding_amount?: string | number;
  net_paid?: string | number;
  puc_code?: string;
  dian_concept_code?: string;
  supplier_name?: string;
  supplier_document?: string;
  invoice_number?: string;
  bank_account_id?: string;
  bank_name?: string;
  branch_id?: string;
  receipt_url?: string;
  status?: 'active' | 'annulled';
  payment_status?: string;
  paid_at?: string;
  annulled_reason?: string;
  created_by?: string;
  period_month_year?: string;
  notes?: string;
  created_at: string;
}

export interface AccountingInvoiceItem {
  id: string;
  invoice_number: string;
  customer_name: string;
  customer_phone?: string;
  total_amount: string | number;
  collected_amount?: number;
  pending_balance?: number;
  is_credit_sale?: boolean;
  status: string;
  payment_method: string;
  created_at: string;
  seller_name?: string;
}

export interface ExpensesModuleProps {
  clientId: string;
  modalOnlyMode?: {
    onClose: () => void;
    onCreated?: () => void;
  };
}

export interface QuoteItem {
  product_id?: string;
  name: string;
  sku?: string;
  quantity: number;
  unit_price: number;
  discount_pct?: number;
  subtotal: number;
  product_type?: 'inventory' | 'lens';
  lens_design?: string;
  lens_material?: string;
  lens_treatment?: string;
}

export interface Quote {
  id: string;
  client_id: string;
  quote_number: string;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  customer_document: string | null;
  items: QuoteItem[] | string;
  subtotal: string | number;
  discount_amount: string | number;
  tax_amount: string | number;
  total_amount: string | number;
  status: 'pending' | 'converted' | 'expired' | 'cancelled';
  valid_until: string | null;
  notes: string | null;
  seller_name: string | null;
  converted_invoice_id: string | null;
  created_at: string;
}

export interface QuoteProduct {
  id: string;
  name: string;
  sku: string | null;
  price: string;
  stock: number;
  brand?: string | null;
  model?: string | null;
  color?: string | null;
  material?: string | null;
  style?: string | null;
  description?: string | null;
  variants?: any[] | null;
}

export interface QuotesModuleProps {
  clientId: string;
  category?: string;
}

export interface SupportDocument {
  id: string;
  document_number: string;
  provider_name: string;
  provider_document_type?: string;
  provider_document: string;
  provider_phone?: string;
  provider_email?: string;
  concept: string;
  puc_code?: string;
  subtotal: number;
  withholding_rate: number;
  withholding_amount: number;
  ica_amount?: number;
  total_amount: number;
  payment_method?: string;
  issue_date?: string;
  created_at: string;
  cuds?: string;
  external_pdf_url?: string;
  status: string;
  dian_status?: 'pending' | 'accepted' | 'sandbox' | 'rejected';
}

export interface SupportDocumentsModuleProps {
  clientId: string;
}
