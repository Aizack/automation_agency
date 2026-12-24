import React from 'react';
import { LinkFacturacion } from './Facturacion/linkFacturacion';
import type { FacturacionModuleProps } from './Facturacion/types/invoice.types';
import { useSubscriptionAccess } from '../utils/subscriptionAccess';
import { SubscriptionStatusBanner } from '../components/PaywallUpgradeBanner';

/**
 * * orquestadorFacturacion
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Facturación.
 */
export const OrquestadorFacturacion: React.FC<FacturacionModuleProps> = ({ clientId }) => {
    const { subscription } = useSubscriptionAccess(clientId);

    return (
        <div className="space-y-3">
            <SubscriptionStatusBanner clientId={clientId} subscription={subscription} isAdminOrOwner={true} />
            <LinkFacturacion clientId={clientId} />
        </div>
    );
};

// Exportar tipos públicos para consumo de otros orquestadores de módulos (ej. Cartera)
export * from './Facturacion/types/invoice.types';
export { formatPrice, calculateInvoiceTotals } from './Facturacion/functions/invoiceCalculators';
