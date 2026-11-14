import React from 'react';
import { LinkCartera } from './Cartera/linkCartera';
import type { CarteraModuleProps } from './Cartera/types/cartera.types';

/**
 * * orquestadorCartera
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Cartera y Cobranzas (Nivel 2).
 * Conecta el mundo exterior (ClientDashboard, App, MainOrquestador)
 * con el enlace interno (* linkCartera).
 * 
 * Aquí se interceptan permisos de módulo, feature-gating y roles de usuario
 * antes de permitir el acceso a las funciones internas de amortización.
 */
export const OrquestadorCartera: React.FC<CarteraModuleProps> = ({ clientId }) => {
    // Punto de extensión: Feature Gating / Validación de Suscripción o Permisos de Cobranza
    // const hasActiveSubscription = checkModuleAccess(clientId, 'cartera');
    // if (!hasActiveSubscription) return <PaywallUpgradeBanner module="cartera" />;

    return <LinkCartera clientId={clientId} />;
};

// Exportar tipos y utilidades públicas para consumo de otros orquestadores (ej. Facturación, CRM)
export * from './Cartera/types/cartera.types';
export { formatCOP, calculateCarteraKPIs } from './Cartera/functions/carteraCalculators';
export default OrquestadorCartera;
