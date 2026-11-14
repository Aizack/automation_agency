import React from 'react';
import { LinkFacturacion } from './Facturacion/linkFacturacion';
import type { FacturacionModuleProps } from './Facturacion/types/invoice.types';

/**
 * * orquestadorFacturacion
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Facturación.
 * Conecta el mundo exterior (ClientDashboard, App, MainOrquestador)
 * con el enlace interno (* linkFacturacion).
 * 
 * Aquí se interceptan permisos de módulo, feature-gating y pasarela de pago
 * antes de permitir el acceso a las funciones internas.
 */
export const OrquestadorFacturacion: React.FC<FacturacionModuleProps> = ({ clientId }) => {
    // Punto de extensión: Feature Gating / Validación de Suscripción
    // const hasActiveSubscription = checkModuleAccess(clientId, 'facturacion');
    // if (!hasActiveSubscription) return <PaywallUpgradeBanner module="facturacion" />;

    return <LinkFacturacion clientId={clientId} />;
};

// Exportar tipos públicos para consumo de otros orquestadores de módulos (ej. Cartera)
export * from './Facturacion/types/invoice.types';
export { formatPrice, calculateInvoiceTotals } from './Facturacion/functions/invoiceCalculators';
