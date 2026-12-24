export type SupportActionType =
  | 'update_invoice_amount'
  | 'update_invoice_date'
  | 'annul_invoice'
  | 'split_invoice'
  | 'update_payment_method'
  | 'update_cash_opening_base'
  | 'convert_invoice_to_credit';

export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected' | 'failed';

export type SupportTicketStatus =
  | 'open'
  | 'ai_fixing'
  | 'ai_resolved'
  | 'escalated_human'
  | 'closed';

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

export interface CopilotChatActionLink {
  label: string;
  kind: 'erp_tab' | 'tutorial_sandbox' | 'production_guide';
  variant?: 'primary' | 'sandbox' | 'secondary';
  tab?: string;
  subMenu?: string;
  storeSubTab?: string;
  topicId?: string;
}

export interface SupportChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_request_ids?: string[];
  created_at: string;
  localOnly?: boolean;
  actionLinks?: CopilotChatActionLink[];
}

export interface SupportTicketRecord {
  id: string;
  client_id: string;
  ticket_code: string;
  created_by_user_name: string;
  title: string;
  description: string;
  category: string;
  status: SupportTicketStatus;
  ai_diagnosis?: string | null;
  ai_action_taken?: string | null;
  stack_trace?: string | null;
  context_meta?: Record<string, any> | null;
  created_at: string;
  updated_at: string;
  client_display_name?: string;
  root_store_name?: string;
}

export interface SupportAiQuotaInfo {
  allowed: boolean;
  reason?: string;
  planTier: string;
  subscriptionStatus: string;
  usedTurns: number;
  limitTurns: number;
  period: string;
}

export interface CopilotGuideStep {
  id: string;
  title: string;
  instruction: string;
  whatToDo: string;
  selector: string;
  requiredTab?: string;
  subMenu?: string;
  storeSubTab?: string;
}

export interface LocalGuideMatch {
  topicId: string;
  title: string;
  shortTitle: string;
  summary: string;
  startStepIdx: number;
  steps: CopilotGuideStep[];
  defaultTab: string;
  defaultSubMenu?: string;
}

export type PlaybookPermKey =
  | 'cash'
  | 'billing'
  | 'expenses'
  | 'inventory'
  | 'customers'
  | 'accounting'
  | 'settings';

export interface ErpFlowPlaybook {
  id: string;
  title: string;
  routePath: string;
  summary: string;
  intentPhrases: string[];
  keywords: string[];
  permKey?: PlaybookPermKey;
  erpTab: string;
  subMenu?: string;
  storeSubTab?: string;
  topicId: string;
  buildReply: (hasPerm: boolean) => string;
  buildActions: (hasPerm: boolean) => CopilotChatActionLink[];
}

export interface CopilotEntityMatch {
  kind: 'product' | 'customer' | 'invoice';
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  raw: Record<string, any>;
}

export type CopilotDrawerTab = 'menu' | 'chat' | 'approvals' | 'tickets';

export interface SoporteIAModuleProps {
  clientId: string;
  initialInvoiceNumber?: string | null;
  onClearInitialInvoice?: () => void;
}

export interface TopBarCopilotProps {
  clientId: string;
  activeTab: string;
  storeCategory?: string;
  pendingApprovalsCount: number;
  isAdminReviewer: boolean;
  canBilling: boolean;
  canInventory: boolean;
  canCustomers: boolean;
  canAccounting: boolean;
  canCashShift: boolean;
  canSettings: boolean;
  canExpenses: boolean;
  externalOpenRequest?: {
    nonce: number;
    tab?: CopilotDrawerTab;
    invoiceNumber?: string | null;
  } | null;
  onNavigateErp: (opts: {
    tab?: string;
    subMenu?: string;
    storeSubTab?: string;
    inventorySubTab?: 'catalog' | 'purchase-orders' | 'suppliers';
  }) => void;
  onOpenQuickInvoice: (prefill?: {
    customerName?: string;
    customerDocumentNumber?: string;
    customerPhone?: string;
    customerEmail?: string;
    customerAddress?: string;
    productId?: string;
    productName?: string;
  }) => void;
  onOpenTutorialSandbox: (topicId?: string) => void;
  onRefreshPendingCount: () => void;
}
