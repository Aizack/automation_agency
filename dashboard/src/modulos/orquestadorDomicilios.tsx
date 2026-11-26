import React from 'react';
import { LinkDomicilios } from './Domicilios/linkDomicilios';
import type { DomiciliosModuleProps } from './Domicilios/types/domicilios.types';

/**
 * * orquestadorDomicilios
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Domicilios y Rutas (Nivel 2).
 * Conecta ClientDashboard, MobileView y MainOrquestador con * linkDomicilios.
 */
export const OrquestadorDomicilios: React.FC<DomiciliosModuleProps> = (props) => {
  // Punto de extensión: Feature Gating / Paywall del módulo de Logística
  return <LinkDomicilios {...props} />;
};

export * from './Domicilios';
export default OrquestadorDomicilios;
