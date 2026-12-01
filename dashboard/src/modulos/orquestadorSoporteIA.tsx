import React from 'react';
import { LinkSoporteIA } from './SoporteIA/linkSoporteIA';
import type { SoporteIAModuleProps } from './SoporteIA/types/soporteIA.types';

/**
 * orquestadorSoporteIA (Nivel 2)
 * Puerta de entrada del módulo aislado Soporte Operativo IA In-App.
 */
export const OrquestadorSoporteIA: React.FC<SoporteIAModuleProps> = ({
  clientId,
  initialInvoiceNumber,
  onClearInitialInvoice,
}) => {
  return (
    <LinkSoporteIA
      clientId={clientId}
      initialInvoiceNumber={initialInvoiceNumber}
      onClearInitialInvoice={onClearInitialInvoice}
    />
  );
};

export * from './SoporteIA/types/soporteIA.types';
export default OrquestadorSoporteIA;
