import React, { useState } from 'react';
import { authFetch as fetch } from '../utils/api';
import {
  isSuperAdminBrowserSession,
  openSubscriptionManagerTab,
  type TenantSubscriptionState,
} from '../utils/subscriptionAccess';

interface PaywallUpgradeBannerProps {
  title: string;
  description: string;
  requiredPlanLabel: 'Crecimiento' | 'Escala';
  currentPlanLabel?: string;
}

export const PaywallUpgradeBanner: React.FC<PaywallUpgradeBannerProps> = ({
  title,
  description,
  requiredPlanLabel,
  currentPlanLabel,
}) => {
  return (
    <div className="bg-[#FFFFFF] border border-[#E2DFD7] border-l-4 border-l-[#D9381E] p-6 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[#D9381E]">
            <span className="material-symbols-outlined text-[15px]">workspace_premium</span>
            Disponible desde Plan {requiredPlanLabel}
          </span>
          <h3 className="text-lg font-bold text-[#161616]">{title}</h3>
          <p className="text-xs text-[#6B6862] max-w-2xl leading-relaxed">{description}</p>
          {currentPlanLabel && (
            <p className="text-[11px] text-[#6B6862] pt-1 font-mono">
              Plan actual: <strong className="text-[#161616]">{currentPlanLabel}</strong>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={openSubscriptionManagerTab}
          className="px-5 py-2.5 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-bold uppercase tracking-wider transition cursor-pointer shrink-0 shadow-sm"
        >
          Actualizar Plan
        </button>
      </div>
    </div>
  );
};

interface SubscriptionStatusBannerProps {
  clientId: string;
  subscription: TenantSubscriptionState | null;
  isAdminOrOwner: boolean;
}

export const SubscriptionStatusBanner: React.FC<SubscriptionStatusBannerProps> = ({
  clientId,
  subscription,
  isAdminOrOwner,
}) => {
  const [reactivating, setReactivating] = useState(false);

  if (!subscription) return null;
  if (
    isSuperAdminBrowserSession() ||
    subscription.isBillingExempt ||
    subscription.viewerSuperadminBypass ||
    subscription.isUnlimited
  ) {
    return null;
  }

  const isSuspended = subscription.status === 'suspended_readonly' || subscription.status === 'cancelled';
  const isPastDueNotice = subscription.status === 'past_due' && subscription.dunningStage >= 2 && isAdminOrOwner;

  if (!isSuspended && !isPastDueNotice) return null;

  const handleReactivate = async () => {
    try {
      setReactivating(true);
      const res = await fetch(`/api/clients/${clientId}/subscription/reactivate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (json.success && json.checkout?.paymentUrl) {
        window.open(json.checkout.paymentUrl, '_blank', 'noopener,noreferrer');
      } else {
        openSubscriptionManagerTab();
      }
    } catch {
      openSubscriptionManagerTab();
    } finally {
      setReactivating(false);
    }
  };

  return (
    <div
      className={`px-4 py-3 border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isSuspended
          ? 'bg-red-50 border-red-300 text-red-900'
          : 'bg-amber-50 border-amber-300 text-amber-900'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">
          {isSuspended ? 'lock' : 'warning'}
        </span>
        <div>
          <p className="font-bold">
            {isSuspended
              ? 'Cuenta en Modo Solo Lectura (Mora > 10 días o Suscripción Cancelada)'
              : 'Novedad con tu renovación automática (Período de gracia activo)'}
          </p>
          <p className="text-[11px] opacity-90">
            {isSuspended
              ? 'Tus facturas PDF/XML e historial contable siguen intactos para consulta y descarga, pero la IA WhatsApp, emisión DIAN y nuevas ventas están pausadas.'
              : 'Tu operación sigue 100% activa durante el período de gracia. Actualiza tu tarjeta o paga por PSE/Nequi para evitar interrupciones.'}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleReactivate}
          disabled={reactivating}
          className="px-4 py-2 bg-[#D9381E] hover:bg-[#B82D16] text-white font-bold text-[11px] uppercase tracking-wider cursor-pointer disabled:opacity-50"
        >
          {reactivating ? 'Generando link...' : 'Reactivar en 1 clic'}
        </button>
      </div>
    </div>
  );
};
