export type SubscriptionTier = 'esencial' | 'crecimiento' | 'escala';
export type BillingRail = 'auto' | 'manual';
export type ManualBillingCycle = 'annual' | 'monthly' | 'quarterly';

export interface EpaycoPublicConfig {
  configured: boolean;
  publicKey: string;
  isTest: boolean;
  trialMicroAuthEnabled: boolean;
  microAuthAmountCop: number;
}

export interface TokenizedCardPayload {
  tokenCard: string;
  brand: string;
  last4: string;
  mask: string;
  expMonth: string;
  expYear: string;
}

export interface CardHolderInput {
  name: string;
  lastName: string;
  docType: string;
  docNumber: string;
  email: string;
  phone: string;
}

export interface CompanyBillingDefaults {
  businessName: string;
  contactName: string;
  nit: string;
  email: string;
  phone: string;
  personType: string;
}

export interface PlanCardOption {
  tier: SubscriptionTier;
  name: string;
  tagline: string;
  badge: string;
  featured: boolean;
  monthlyPrice: number;
  annualPrice: number;
  highlights: string[];
}

export interface TrialMicroAuthSummary {
  status: 'approved';
  amountCop: number;
  transactionId: string | null;
  reversed: boolean;
  reversalNote: string | null;
}

export interface StartTrialApiResponse {
  success: boolean;
  error?: string;
  message?: string;
  requires3ds?: boolean;
  status?: 'trialing' | 'pending_3ds';
  referenceCode?: string;
  transactionId?: string | null;
  paymentUrl?: string | null;
  threeDsPayload?: Record<string, unknown> | null;
  rawTransactionData?: Record<string, unknown> | null;
  isTest?: boolean;
  microAuthAmountCop?: number;
  microAuth?: TrialMicroAuthSummary | null;
  subscription?: Record<string, unknown> | null;
}

export interface Verify3dsApiResponse {
  success: boolean;
  error?: string;
  message?: string;
  status: 'trialing' | 'pending_3ds';
  requires3ds: boolean;
  reversed?: boolean;
  reversalNote?: string | null;
}

export interface SubscriptionInvoiceItem {
  id: string;
  reference_code: string;
  concept: string;
  gateway: string;
  amount_cop: number;
  status: string;
  billing_cycle?: string | null;
  created_at?: string;
}

export interface BoldMerchantConfig {
  configured: boolean;
  enabled: boolean;
  webhookUrl?: string;
  maskedIdentityKey?: string;
}

export interface BoldPaymentLinkItem {
  id: string;
  bold_link_id: string;
  payment_url: string;
  description: string;
  amount: number;
  status: string;
}

export interface FeedbackBannerState {
  type: 'ok' | 'err';
  text: string;
  url?: string;
}

export interface ThreeDsChallengeState {
  referenceCode: string;
  transactionId: string | null;
  paymentUrl: string | null;
  rawTransactionData: Record<string, unknown> | null;
  isTest: boolean;
  amountCop: number;
}
