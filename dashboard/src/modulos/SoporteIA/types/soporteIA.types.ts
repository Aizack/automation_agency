export type SupportActionType =
  | 'update_invoice_amount'
  | 'update_invoice_date'
  | 'annul_invoice'
  | 'split_invoice'
  | 'update_payment_method'
  | 'update_cash_opening_base'
  | 'convert_invoice_to_credit';

export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected' | 'failed';

export interface AiChangeRequest {
  id: string;
  client_id: string;
  requested_by_id?: string | null;
  requested_by_name: string;
  requested_by_role?: string | null;
  action_type: SupportActionType;
  entity_type: string;
  entity_id: string;
  invoice_number?: string | null;
  customer_name?: string | null;
  summary: string;
  reason: string;
  before_snapshot: Record<string, any>;
  proposed_changes: Record<string, any>;
  risk_flags?: string[];
  status: ChangeRequestStatus;
  reviewed_by_id?: string | null;
  reviewed_by_name?: string | null;
  review_notes?: string | null;
  reviewed_at?: string | null;
  applied_result?: Record<string, any> | null;
  created_at: string;
}

export interface SupportChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_request_ids?: string[];
  created_at: string;
}

export interface SoporteIAModuleProps {
  clientId: string;
  initialInvoiceNumber?: string | null;
  onClearInitialInvoice?: () => void;
}
