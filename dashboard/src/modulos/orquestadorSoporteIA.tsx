import React from 'react';
import { LinkSoporteIA } from './SoporteIA/linkSoporteIA';
import { TopBarCopilot } from './SoporteIA/components/TopBarCopilot';
import { SuperAdminTicketsPanel } from './SoporteIA/components/SuperAdminTicketsPanel';
import type { SoporteIAModuleProps } from './SoporteIA/types/soporteIA.types';

/**
 * orquestadorSoporteIA (Nivel 2)
 * Puerta de entrada del módulo aislado Soporte Operativo IA In-App,
 * Copiloto Unificado en barra superior y Bandeja de Tickets SuperAdmin.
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

export { TopBarCopilot, SuperAdminTicketsPanel };
export * from './SoporteIA/types/soporteIA.types';
export default OrquestadorSoporteIA;
