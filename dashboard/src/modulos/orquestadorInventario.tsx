import React from 'react';
import { LinkInventario } from './Inventario/linkInventario';
import type { InventoryModuleProps } from './Inventario/types/inventory.types';

/**
 * * orquestadorInventario
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Inventario (Nivel 2).
 * Conecta ClientDashboard, MobileView y MainOrquestador con * linkInventario.
 */
export const OrquestadorInventario: React.FC<InventoryModuleProps> = (props) => {
  // Punto de extensión: Feature Gating / Paywall del módulo de Inventario
  return <LinkInventario {...props} />;
};

export * from './Inventario';
export default OrquestadorInventario;
