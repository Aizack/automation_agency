export interface DomiciliosModuleProps {
  clientId: string;
  defaultDeliveryGuyId?: string;
  isPro?: boolean;
  currentPlanLabel?: string;
}

export interface DeliveryInvoice {
  id: string;
  invoice_number: string;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  total_amount: string;
  delivery_method: string;
  delivery_fee: string;
  delivery_address: string;
  delivery_date: string | null;
  delivery_status: string;
  delivery_guy_id?: string | null;
  delivery_guy_name?: string;
  reschedule_notes?: string;
  created_at: string;
}

export interface DeliveryEmployee {
  id: string;
  name: string;
  last_name?: string;
  role?: string;
  branch_name?: string;
}

export type DeliverySortBy = 'distance' | 'date';
