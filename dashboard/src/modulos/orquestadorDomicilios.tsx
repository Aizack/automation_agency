import React from 'react';
import { LinkDomicilios } from './Domicilios/linkDomicilios';
import type { DomiciliosModuleProps } from './Domicilios/types/domicilios.types';
import { useSubscriptionAccess } from '../utils/subscriptionAccess';
import { SubscriptionStatusBanner } from '../components/PaywallUpgradeBanner';

/**
 * * orquestadorDomicilios
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Domicilios y Rutas (Nivel 2).
 */
export const OrquestadorDomicilios: React.FC<DomiciliosModuleProps> = (props) => {
  const { subscription, hasFeature, isUnrestricted } = useSubscriptionAccess(props.clientId);
  const isPro = isUnrestricted || hasFeature('reparto_pro');

  return (
    <div className="space-y-3">
      <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
      {subscription && !isPro && (
        <div className="p-3 bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-3">
          <span>
            Operando con <strong>Reparto Base ({subscription.planName})</strong>. Lotes de 10 paradas por cercanía y rutas Google Maps IA disponibles en Plan Crecimiento.
          </span>
        </div>
      )}
      <LinkDomicilios {...props} isPro={isPro} currentPlanLabel={subscription?.planName} />
    </div>
  );
};

export * from './Domicilios';
export default OrquestadorDomicilios;
