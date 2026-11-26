import React from 'react';
import { LinkCRM } from './CRM/linkCRM';
import type { CRMModuleProps } from './CRM/types/crm.types';

/**
 * * orquestadorCRM
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo CRM / Clientes (Nivel 2).
 */
export const OrquestadorCRM: React.FC<CRMModuleProps> = (props) => {
  return <LinkCRM {...props} />;
};

export * from './CRM';
export default OrquestadorCRM;
