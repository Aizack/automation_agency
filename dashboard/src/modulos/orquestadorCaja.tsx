import React from 'react';
import { LinkCaja } from './Caja/linkCaja';
import type { CashShiftsModuleProps } from './Caja/types/caja.types';

/**
 * * orquestadorCaja
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Caja y Arqueos (Nivel 2).
 */
export const OrquestadorCaja: React.FC<CashShiftsModuleProps> = (props) => {
  return <LinkCaja {...props} />;
};

export * from './Caja';
export default OrquestadorCaja;
