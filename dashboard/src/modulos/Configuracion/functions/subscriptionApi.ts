import { authFetch as fetch } from '../../../utils/api';
import type {
  BoldMerchantConfig,
  BoldPaymentLinkItem,
  CardHolderInput,
  CompanyBillingDefaults,
  EpaycoPublicConfig,
  ManualBillingCycle,
  StartTrialApiResponse,
  SubscriptionInvoiceItem,
  SubscriptionTier,
  TokenizedCardPayload,
  Verify3dsApiResponse,
} from '../types/subscription.types';

export interface BillingOverviewPayload {
  invoices: SubscriptionInvoiceItem[];
  boldConfig: BoldMerchantConfig | null;
  boldLinks: BoldPaymentLinkItem[];
  epaycoPublicConfig: EpaycoPublicConfig | null;
  companyProfile: CompanyBillingDefaults | null;
}

export async function fetchBillingAndBoldOverview(clientId: string): Promise<BillingOverviewPayload> {
  const [invRes, bCfgRes, bLinksRes, epCfgRes, clientRes] = await Promise.all([
    fetch(`/api/clients/${clientId}/subscription/invoices`).then((r) => r.json()).catch(() => null),
    fetch(`/api/clients/${clientId}/bold/config`).then((r) => r.json()).catch(() => null),
    fetch(`/api/clients/${clientId}/bold/payment-links`).then((r) => r.json()).catch(() => null),
    fetch('/api/payments/epayco/public-config').then((r) => r.json()).catch(() => null),
    fetch(`/api/clients/${clientId}`).then((r) => r.json()).catch(() => null),
  ]);

  const cData = clientRes?.success ? clientRes.data : clientRes?.client || null;
  const companyProfile: CompanyBillingDefaults | null = cData
    ? {
        businessName: String(cData.name || '').trim(),
        contactName: String(cData.contactName || cData.contact_name || cData.name || '').trim(),
        nit: String(cData.nit || '').trim(),
        email: String(cData.email || '').trim(),
        phone: String(cData.ownerPhone || cData.owner_phone || cData.phoneNumber || cData.phone_number || '').trim(),
        personType: String(cData.personType || cData.person_type || 'natural').trim().toLowerCase(),
      }
    : null;

  return {
    invoices: invRes?.success ? (invRes.invoices as SubscriptionInvoiceItem[]) || [] : [],
    boldConfig: bCfgRes?.success ? (bCfgRes.config as BoldMerchantConfig) : null,
    boldLinks: bLinksRes?.success ? (bLinksRes.links as BoldPaymentLinkItem[]) || [] : [],
    epaycoPublicConfig: epCfgRes?.success && epCfgRes.config ? (epCfgRes.config as EpaycoPublicConfig) : null,
    companyProfile,
  };
}

export async function startAutoTrialApi(params: {
  clientId: string;
  planTier: SubscriptionTier;
  hasDian?: boolean;
  consentAccepted: boolean;
  tokenizedCard: TokenizedCardPayload;
  holder: CardHolderInput;
}): Promise<StartTrialApiResponse> {
  const res = await fetch(`/api/clients/${params.clientId}/subscription/start-trial`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      planTier: params.planTier,
      hasDian: Boolean(params.hasDian),
      consentAccepted: params.consentAccepted,
      tokenizedCard: params.tokenizedCard,
      holder: params.holder,
    }),
  });
  return (await res.json()) as StartTrialApiResponse;
}

export async function verifyTrial3dsApi(params: {
  clientId: string;
  referenceCode: string;
  transactionId?: string | null;
}): Promise<Verify3dsApiResponse> {
  const res = await fetch(`/api/clients/${params.clientId}/subscription/verify-3ds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      referenceCode: params.referenceCode,
      transactionId: params.transactionId || undefined,
    }),
  });
  return (await res.json()) as Verify3dsApiResponse;
}

export async function createManualCheckoutApi(params: {
  clientId: string;
  planTier: SubscriptionTier;
  hasDian?: boolean;
  billingCycle: ManualBillingCycle;
  consentAccepted: boolean;
}): Promise<{ success: boolean; error?: string; checkout?: { amountCop: number; concept: string; paymentUrl: string } }> {
  const res = await fetch(`/api/clients/${params.clientId}/subscription/checkout-manual`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      planTier: params.planTier,
      hasDian: Boolean(params.hasDian),
      billingCycle: params.billingCycle,
      consentAccepted: params.consentAccepted,
    }),
  });
  return (await res.json()) as {
    success: boolean;
    error?: string;
    checkout?: { amountCop: number; concept: string; paymentUrl: string };
  };
}

export async function rechargeAiApi(clientId: string): Promise<{ success: boolean; error?: string; checkout?: { paymentUrl?: string } }> {
  const res = await fetch(`/api/clients/${clientId}/subscription/recharge-ai`, { method: 'POST' });
  return (await res.json()) as { success: boolean; error?: string; checkout?: { paymentUrl?: string } };
}

export type AddonCheckoutType = string;

export async function createAddonCheckoutApi(params: {
  clientId: string;
  addonType: AddonCheckoutType;
  planTier: SubscriptionTier;
  hasDian?: boolean;
}): Promise<{ success: boolean; error?: string; checkout?: { amountCop: number; concept: string; paymentUrl: string } }> {
  const cycle =
    params.addonType === 'siigo_alegra' || params.addonType === 'extra_branch'
      ? 'monthly'
      : 'annual';
  const res = await fetch(`/api/clients/${params.clientId}/subscription/checkout-manual`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      planTier: params.planTier,
      hasDian: Boolean(params.hasDian),
      billingCycle: cycle,
      consentAccepted: true,
      addonType: params.addonType,
    }),
  });
  return (await res.json()) as {
    success: boolean;
    error?: string;
    checkout?: { amountCop: number; concept: string; paymentUrl: string };
  };
}

export async function purchaseAddonWithSavedCardApi(params: {
  clientId: string;
  addonType: AddonCheckoutType;
}): Promise<{
  success: boolean;
  error?: string;
  requires3ds?: boolean;
  status?: 'approved' | 'pending_3ds';
  referenceCode?: string;
  amountCop?: number;
  concept?: string;
  paymentUrl?: string | null;
}> {
  const res = await fetch(`/api/clients/${params.clientId}/subscription/purchase-addon-card`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      addonType: params.addonType,
      consentAccepted: true,
    }),
  });
  return (await res.json()) as {
    success: boolean;
    error?: string;
    requires3ds?: boolean;
    status?: 'approved' | 'pending_3ds';
    referenceCode?: string;
    amountCop?: number;
    concept?: string;
    paymentUrl?: string | null;
  };
}

export async function cancelSubscriptionApi(clientId: string): Promise<{ success: boolean; error?: string; message?: string }> {
  const res = await fetch(`/api/clients/${clientId}/subscription/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: 'Cancelación en 1 clic desde Configuración' }),
  });
  return (await res.json()) as { success: boolean; error?: string; message?: string };
}

export async function saveBoldConfigApi(params: {
  clientId: string;
  identityKey: string;
  secretKey: string;
  enabled: boolean;
}): Promise<{ success: boolean; error?: string; config?: BoldMerchantConfig }> {
  const res = await fetch(`/api/clients/${params.clientId}/bold/config`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identityKey: params.identityKey,
      secretKey: params.secretKey,
      enabled: params.enabled,
    }),
  });
  return (await res.json()) as { success: boolean; error?: string; config?: BoldMerchantConfig };
}

export async function createQuickBoldLinkApi(params: {
  clientId: string;
  amount: number;
  description: string;
}): Promise<{ success: boolean; error?: string; link?: { payment_url?: string } }> {
  const res = await fetch(`/api/clients/${params.clientId}/bold/payment-link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: params.amount,
      description: params.description,
      targetType: 'custom',
    }),
  });
  return (await res.json()) as { success: boolean; error?: string; link?: { payment_url?: string } };
}
