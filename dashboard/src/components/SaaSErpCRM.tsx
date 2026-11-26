import React from 'react';
import { OrquestadorCRM } from '../modulos/orquestadorCRM';
import type { CRMModuleProps } from '../modulos/CRM/types/crm.types';

/**
 * SaaSErpCRM (Legacy Bridge)
 * -------------------------------------------------------------
 * Conecta las pantallas existentes con * orquestadorCRM (Nivel 2).
 * Código modularizado en dashboard/src/modulos/CRM/.
 */
export const SaaSErpCRM: React.FC<CRMModuleProps> = (props) => {
  return <OrquestadorCRM {...props} />;
};
