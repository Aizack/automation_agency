export interface AccountingModuleProps {
  clientId: string;
  onNavigateTab?: (tab: string) => void;
}

export interface AccountingSummary {
  period: string;
  date_range: { from: string; to: string };
  total_revenue: number;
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
  expense_type?: 'fijo' | 'ocasional';
  expense_date?: string;
  effective_date?: string;
  payment_method?: string;
  amount: string;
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
}
