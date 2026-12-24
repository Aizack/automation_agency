import React from 'react';
import { LinkContabilidad } from './Finanzas/linkContabilidad';
import { LinkGastos } from './Finanzas/linkGastos';
import { LinkCotizaciones } from './Finanzas/linkCotizaciones';
import { LinkDocumentosSoporte } from './Finanzas/linkDocumentosSoporte';
import { useSubscriptionAccess } from '../utils/subscriptionAccess';
import { PaywallUpgradeBanner, SubscriptionStatusBanner } from '../components/PaywallUpgradeBanner';
import type {
  AccountingModuleProps,
  ExpensesModuleProps,
  QuotesModuleProps,
  SupportDocumentsModuleProps,
} from './Finanzas/types/finanzas.types';

/**
 * * orquestadorFinanzas
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Finanzas (Contabilidad, Gastos y Cotizaciones).
 */
export const OrquestadorContabilidad: React.FC<AccountingModuleProps> = (props) => {
  const { loading, subscription, hasFeature, isUnrestricted } = useSubscriptionAccess(props.clientId);
  if (!loading && subscription && !isUnrestricted && !hasFeature('pnl_real')) {
    return (
      <div className="space-y-4">
        <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
        <PaywallUpgradeBanner
          title="Contabilidad, Estado de Resultados Real y Reportes Fiscales"
          description="El P&L real, Cuentas por Pagar y Exportables para Contador están disponibles desde Plan Crecimiento, y el Árbol PUC NIIF + Libro Diario + Exógena DIAN 1001/1007 desde Plan Escala. En tu plan Esencial conservas acceso completo a Caja, Gastos y Documentos Soporte."
          requiredPlanLabel="Crecimiento"
          currentPlanLabel={subscription.planName}
        />
      </div>
    );
  }
  const canFullPuc = isUnrestricted || hasFeature('accounting_full_puc_diario');
  const canExogena = isUnrestricted || hasFeature('exogena_dian');
  const canPeriodLocks = isUnrestricted || hasFeature('period_locks');

  return (
    <div className="space-y-3">
      <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
      <LinkContabilidad
        {...props}
        canFullPuc={canFullPuc}
        canExogena={canExogena}
        canPeriodLocks={canPeriodLocks}
        currentPlanLabel={subscription?.planName}
      />
    </div>
  );
};

export const OrquestadorGastos: React.FC<ExpensesModuleProps> = (props) => {
  const { subscription } = useSubscriptionAccess(props.clientId);
  return (
    <div className="space-y-3">
      <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
      <LinkGastos {...props} />
    </div>
  );
};

export const OrquestadorCotizaciones: React.FC<QuotesModuleProps> = (props) => {
  const { subscription } = useSubscriptionAccess(props.clientId);
  return (
    <div className="space-y-3">
      <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
      <LinkCotizaciones {...props} />
    </div>
  );
};

export const OrquestadorDocumentosSoporte: React.FC<SupportDocumentsModuleProps> = (props) => {
  const { subscription } = useSubscriptionAccess(props.clientId);
  return (
    <div className="space-y-3">
      <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
      <LinkDocumentosSoporte {...props} />
    </div>
  );
};

export * from './Finanzas';
export default OrquestadorContabilidad;
