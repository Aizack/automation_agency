import React from 'react';
import { OrquestadorCaja } from '../modulos/orquestadorCaja';
import type { CashShiftsModuleProps } from '../modulos/Caja/types/caja.types';

/**
 * SaaSErpCashShifts (Legacy Bridge)
 * -------------------------------------------------------------
 * Conecta las pantallas existentes con * orquestadorCaja (Nivel 2).
 * Código modularizado en dashboard/src/modulos/Caja/.
 */
export const SaaSErpCashShifts: React.FC<CashShiftsModuleProps> = (props) => {
  return <OrquestadorCaja {...props} />;
};
