import React from 'react';
import { OrquestadorInventario } from '../modulos/orquestadorInventario';
import type { InventoryModuleProps } from '../modulos/Inventario/types/inventory.types';

export { getProductGender } from '../modulos/Inventario/functions/inventoryHelpers';
export { renderGenderBadge } from '../modulos/Inventario/components/GenderBadge';

/**
 * SaaSErpInventory (Legacy Bridge)
 * -------------------------------------------------------------
 * Conecta las pantallas existentes con * orquestadorInventario (Nivel 2).
 * Código modularizado en dashboard/src/modulos/Inventario/.
 */
export const SaaSErpInventory: React.FC<InventoryModuleProps> = (props) => {
  return <OrquestadorInventario {...props} />;
};
