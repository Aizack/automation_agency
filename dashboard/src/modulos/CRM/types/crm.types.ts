export interface CRMModuleProps {
  clientId: string;
  category?: string;
  modalOnlyMode?: {
    initialName?: string;
    onClose: () => void;
    onCreated?: (customer?: any) => void;
  };
}

export interface CRMCustomer {
  id: string;
  name: string;
  last_name?: string;
  document_type: string;
  document_number: string;
  phone: string;
  email: string | null;
  address: string | null;
  lens_prescription: string | null;
  last_interaction_at: string | null;
  created_at: string;
  customer_type?: 'persona' | 'empresa';
}

export interface CRMInvoice {
  id: string;
  invoice_number: string;
  customer_document_number: string;
  total_amount: number;
  balance_due?: number | string;
  total_paid?: number | string;
  status: string;
  due_date: string;
}
