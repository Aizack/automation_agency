import React from 'react';
import { OrquestadorFacturacion } from '../modulos/orquestadorFacturacion';

export interface SaaSErpInvoicesProps {
    clientId: string;
}

/**
 * SaaSErpInvoices (Legacy Bridge)
 * -------------------------------------------------------------
 * Conecta las pantallas existentes (ClientDashboard, FrantErpMobileView)
 * directamente con el nuevo * orquestadorFacturacion.
 * 
 * Todo el código monolítico de 4.058 líneas fue modularizado en:
 * - dashboard/src/modulos/Facturacion/
 * - dashboard/src/modulos/orquestadorFacturacion.tsx
 */
export const SaaSErpInvoices: React.FC<SaaSErpInvoicesProps> = ({ clientId }) => {
    return <OrquestadorFacturacion clientId={clientId} />;
};

export default SaaSErpInvoices;
