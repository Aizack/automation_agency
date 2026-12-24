import React from 'react';
import { LinkCartera } from './Cartera/linkCartera';
import type { CarteraModuleProps } from './Cartera/types/cartera.types';
import { useSubscriptionAccess } from '../utils/subscriptionAccess';
import { SubscriptionStatusBanner } from '../components/PaywallUpgradeBanner';

/**
 * * orquestadorCartera
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Cartera y Cobranzas (Nivel 2).
 */
export const OrquestadorCartera: React.FC<CarteraModuleProps> = ({ clientId }) => {
    const { subscription } = useSubscriptionAccess(clientId);

    return (
        <div className="space-y-3">
            <SubscriptionStatusBanner clientId={clientId} subscription={subscription} isAdminOrOwner={true} />
            <LinkCartera clientId={clientId} />
        </div>
    );
};

// Exportar tipos y utilidades públicas para consumo de otros orquestadores (ej. Facturación, CRM)
export * from './Cartera/types/cartera.types';
export { formatCOP, calculateCarteraKPIs } from './Cartera/functions/carteraCalculators';
export default OrquestadorCartera;
