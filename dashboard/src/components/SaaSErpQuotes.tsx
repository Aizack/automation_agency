import React from 'react';
import { OrquestadorCotizaciones } from '../modulos/orquestadorFinanzas';
import type { QuotesModuleProps } from '../modulos/Finanzas/types/finanzas.types';

/**
 * SaaSErpQuotes (Legacy Bridge)
 * Código modularizado en dashboard/src/modulos/Finanzas/.
 */
export const SaaSErpQuotes: React.FC<QuotesModuleProps> = (props) => {
  return <OrquestadorCotizaciones {...props} />;
};
