import React from 'react';
import { LinkMarketing } from './Marketing/linkMarketing';
import type { MarketingModuleProps } from './Marketing/types/marketing.types';
import { useSubscriptionAccess } from '../utils/subscriptionAccess';
import { PaywallUpgradeBanner, SubscriptionStatusBanner } from '../components/PaywallUpgradeBanner';

/**
 * * orquestadorMarketing
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo 14: Marketing Digital (Nivel 2).
 */
export const OrquestadorMarketing: React.FC<MarketingModuleProps> = (props) => {
  const { loading, subscription, hasFeature, isUnrestricted } = useSubscriptionAccess(props.clientId);
  if (!loading && subscription && !isUnrestricted && !hasFeature('campaigns_capi')) {
    return (
      <PaywallUpgradeBanner
        title="Campañas Meta Ads, Pixel CAPI y Embudo WhatsApp"
        description="El motor de Campañas, Ad Spy y Meta Conversions API (ctwa_clid -> Purchase) está incluido desde el Plan Crecimiento."
        requiredPlanLabel="Crecimiento"
        currentPlanLabel={subscription.planName}
      />
    );
  }
  return (
    <div className="space-y-3">
      <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
      <LinkMarketing {...props} />
    </div>
  );
};

export default OrquestadorMarketing;
