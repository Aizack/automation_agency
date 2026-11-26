import React from 'react';
import { OrquestadorContabilidad } from '../modulos/orquestadorFinanzas';
import type { AccountingModuleProps } from '../modulos/Finanzas/types/finanzas.types';

/**
 * SaaSErpAccounting (Legacy Bridge)
 * Código modularizado en dashboard/src/modulos/Finanzas/.
 */
export const SaaSErpAccounting: React.FC<AccountingModuleProps> = (props) => {
  return <OrquestadorContabilidad {...props} />;
};
