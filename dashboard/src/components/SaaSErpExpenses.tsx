import React from 'react';
import { OrquestadorGastos } from '../modulos/orquestadorFinanzas';
import type { ExpensesModuleProps } from '../modulos/Finanzas/types/finanzas.types';

/**
 * SaaSErpExpenses (Legacy Bridge)
 * Código modularizado en dashboard/src/modulos/Finanzas/.
 */
export const SaaSErpExpenses: React.FC<ExpensesModuleProps> = (props) => {
  return <OrquestadorGastos {...props} />;
};
