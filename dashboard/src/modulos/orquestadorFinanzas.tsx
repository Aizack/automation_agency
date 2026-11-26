import React from 'react';
import { LinkContabilidad } from './Finanzas/linkContabilidad';
import { LinkGastos } from './Finanzas/linkGastos';
import { LinkCotizaciones } from './Finanzas/linkCotizaciones';
import type {
  AccountingModuleProps,
  ExpensesModuleProps,
  QuotesModuleProps,
} from './Finanzas/types/finanzas.types';

/**
 * * orquestadorFinanzas
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Finanzas (Contabilidad, Gastos y Cotizaciones).
 */
export const OrquestadorContabilidad: React.FC<AccountingModuleProps> = (props) => {
  return <LinkContabilidad {...props} />;
};

export const OrquestadorGastos: React.FC<ExpensesModuleProps> = (props) => {
  return <LinkGastos {...props} />;
};

export const OrquestadorCotizaciones: React.FC<QuotesModuleProps> = (props) => {
  return <LinkCotizaciones {...props} />;
};

export * from './Finanzas';
export default OrquestadorContabilidad;
