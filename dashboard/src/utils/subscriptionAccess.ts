import { useEffect, useState, useCallback } from 'react';
import { authFetch as fetch } from './api';

export interface TenantSubscriptionFeatures {
  accounting_basic: boolean;
  support_documents_internal: boolean;
  support_documents_dian: boolean;
  pnl_real: boolean;
  cxp_and_withholdings: boolean;
  accounting_full_puc_diario: boolean;
  exogena_dian: boolean;
  period_locks: boolean;
  payroll_full: boolean;
  payroll_cune_dian: boolean;
  reparto_pro: boolean;
  multi_sede_same_nit: boolean;
  multi_sede_custom_nit: boolean;
  planning_elite_ai_cfo: boolean;
  owner_wa_basic: boolean;
  owner_wa_advanced: boolean;
  siigo_alegra_included: boolean;
  campaigns_capi: boolean;
  operations_purchases: boolean;
}

export interface TenantSubscriptionState {
  rootClientId: string;
  planTier: 'trial' | 'esencial' | 'crecimiento' | 'escala';
  planName: string;
  actualPlanTier?: 'trial' | 'esencial' | 'crecimiento' | 'escala';
  actualPlanName?: string;
  status: 'trialing' | 'active' | 'past_due' | 'suspended_readonly' | 'cancelled';
  actualStatus?: 'trialing' | 'active' | 'past_due' | 'suspended_readonly' | 'cancelled';
  isBillingExempt?: boolean;
  billingExemptReason?: string | null;
  viewerSuperadminBypass?: boolean;
  isUnlimited?: boolean;
  billingRail: 'auto' | 'manual';
  billingCycle: 'trial' | 'monthly' | 'quarterly' | 'annual';
  hasDian: boolean;
  fiscalMode: 'disabled' | 'sandbox' | 'factus_prod' | 'external_sync';
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  graceStartedAt: string | null;
  dunningStage: number;
  cyclesPaidYear: number;
  month12FreeApplied: boolean;
  cancelAtPeriodEnd: boolean;
  dianAnnualDocsLimit: number;
  dianAnnualDocsUsed: number;
  dianBagExpiresAt: string | null;
  payrollDocsLimit: number;
  payrollDocsUsed: number;
  payrollBagExpiresAt: string | null;
  limits: {
    maxBranches: number;
    currentBranches: number;
    maxOperationalUsers: number | null;
    currentOperationalUsers: number;
    freeAccountantsIncluded: number;
    currentAccountants: number;
    maxAppEmployees: number | null;
    currentAppEmployees: number;
    monthlyAiTurnsLimit: number;
    usedAiTurns: number;
    monthlyAudioLimit: number;
    usedAudios: number;
  };
  features: TenantSubscriptionFeatures;
  paymentMethod: {
    brand: string;
    last4: string;
    expMonth: string;
    expYear: string;
  } | null;
}

const subCache = new Map<string, { data: TenantSubscriptionState; fetchedAt: number }>();

export function invalidateSubscriptionCache(clientId?: string) {
  if (clientId) subCache.delete(clientId);
  else subCache.clear();
  window.dispatchEvent(new CustomEvent('frant:subscription-updated', { detail: { clientId } }));
}

export async function fetchSubscriptionStatus(
  clientId: string,
  forceRefresh: boolean = false
): Promise<TenantSubscriptionState | null> {
  if (!clientId) return null;
  const cached = subCache.get(clientId);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < 30_000) {
    return cached.data;
  }
  try {
    const res = await fetch(`/api/clients/${clientId}/subscription`);
    const json = await res.json();
    if (json.success && json.subscription) {
      subCache.set(clientId, { data: json.subscription, fetchedAt: Date.now() });
      return json.subscription;
    }
  } catch (err) {
    console.warn('[SubscriptionAccess] Error cargando estado del plan:', err);
  }
  return cached?.data || null;
}

export function openSubscriptionManagerTab() {
  window.dispatchEvent(new CustomEvent('frant:open-subscription-tab'));
}

export function isSuperAdminBrowserSession(): boolean {
  if (typeof window === 'undefined') return false;
  const role = String(
    sessionStorage.getItem('session_role') || localStorage.getItem('session_role') || ''
  )
    .toLowerCase()
    .trim();
  return role === 'superadmin';
}

export function useSubscriptionAccess(clientId: string) {
  const [subscription, setSubscription] = useState<TenantSubscriptionState | null>(() => {
    return subCache.get(clientId)?.data || null;
  });
  const [loading, setLoading] = useState(!subCache.has(clientId));
  const isSuperAdmin = isSuperAdminBrowserSession();
  const isUnrestricted = Boolean(
    isSuperAdmin ||
      subscription?.isBillingExempt ||
      subscription?.viewerSuperadminBypass ||
      subscription?.isUnlimited
  );

  const refresh = useCallback(
    async (force: boolean = true) => {
      if (!clientId) return;
      const data = await fetchSubscriptionStatus(clientId, force);
      if (data) setSubscription(data);
      setLoading(false);
    },
    [clientId]
  );

  useEffect(() => {
    refresh(false);
    const handler = () => refresh(true);
    window.addEventListener('frant:subscription-updated', handler);
    return () => window.removeEventListener('frant:subscription-updated', handler);
  }, [refresh]);

  const hasFeature = useCallback(
    (key: keyof TenantSubscriptionFeatures): boolean => {
      if (isUnrestricted || !subscription) return true; // Sin candados para SuperAdmin/VIP ni antes de hidratar
      return Boolean(subscription.features?.[key]);
    },
    [isUnrestricted, subscription]
  );

  return { loading, subscription, hasFeature, isUnrestricted, isSuperAdmin, refresh };
}
