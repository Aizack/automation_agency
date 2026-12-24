import React from 'react';
import { LinkOrdenesCompra } from './Operaciones/linkOrdenesCompra';
import { LinkProveedores } from './Operaciones/linkProveedores';
import { useSubscriptionAccess } from '../utils/subscriptionAccess';
import { PaywallUpgradeBanner, SubscriptionStatusBanner } from '../components/PaywallUpgradeBanner';

/**
 * * orquestadorOperaciones
 * -------------------------------------------------------------
 * Embajador y Gateway público de Órdenes de Compra y Proveedores (Nivel 2).
 */
export const OrquestadorOrdenesCompra: React.FC<React.ComponentProps<typeof LinkOrdenesCompra>> = (props) => {
  const { loading, subscription, hasFeature, isUnrestricted } = useSubscriptionAccess(props.clientId);
  if (!loading && subscription && !isUnrestricted && !hasFeature('operations_purchases')) {
    return (
      <PaywallUpgradeBanner
        title="Órdenes de Compra y Abastecimiento Multi-Sede"
        description="El módulo de Órdenes de Compra, Recepción de Mercancía y Proveedores está habilitado desde el Plan Escala."
        requiredPlanLabel="Escala"
        currentPlanLabel={subscription.planName}
      />
    );
  }
  return (
    <div className="space-y-3">
      <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
      <LinkOrdenesCompra {...props} />
    </div>
  );
};

export const OrquestadorProveedores: React.FC<React.ComponentProps<typeof LinkProveedores>> = (props) => {
  const { loading, subscription, hasFeature, isUnrestricted } = useSubscriptionAccess(props.clientId);
  if (!loading && subscription && !isUnrestricted && !hasFeature('operations_purchases')) {
    return (
      <PaywallUpgradeBanner
        title="Directorio Fiscal de Proveedores y Compras"
        description="La gestión avanzada de Proveedores, NIT/DV y compras está disponible desde el Plan Escala."
        requiredPlanLabel="Escala"
        currentPlanLabel={subscription.planName}
      />
    );
  }
  return (
    <div className="space-y-3">
      <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
      <LinkProveedores {...props} />
    </div>
  );
};

export * from './Operaciones';
export default OrquestadorOrdenesCompra;
