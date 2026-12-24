import React from 'react';
import { LinkPlaneacion } from './Planeacion/linkPlaneacion';
import { useSubscriptionAccess } from '../utils/subscriptionAccess';
import { SubscriptionStatusBanner } from '../components/PaywallUpgradeBanner';
import type { PlaneacionModuleProps } from './Planeacion/types/planeacion.types';

/**
 * orquestadorPlaneacion
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Planeación Empresarial,
 * Liquidez Real 30/60/90 y Estrategia IA CFO.
 */
export const OrquestadorPlaneacion: React.FC<PlaneacionModuleProps> = (props) => {
  const { loading, subscription, hasFeature, isUnrestricted } = useSubscriptionAccess(props.clientId);
  const hasPlanningElite = isUnrestricted || loading || !subscription ? true : hasFeature('planning_elite_ai_cfo');

  return (
    <div className="space-y-3">
      <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
      <LinkPlaneacion
        {...props}
        hasPlanningElite={hasPlanningElite}
        currentPlanLabel={subscription?.planName || 'Actual'}
      />
    </div>
  );
};
