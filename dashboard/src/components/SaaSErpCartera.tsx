import React from 'react';
import { OrquestadorCartera } from '../modulos/orquestadorCartera';

export interface CarteraProps {
    clientId: string;
}

/**
 * SaaSErpCartera (Legacy Bridge)
 * -------------------------------------------------------------
 * Conecta las pantallas existentes (ClientDashboard, FrantErpMobileView)
 * directamente con el nuevo * orquestadorCartera (Nivel 2).
 * 
 * Todo el código de 581 líneas fue modularizado quirúrgicamente en:
 * - dashboard/src/modulos/Cartera/types/cartera.types.ts
 * - dashboard/src/modulos/Cartera/functions/carteraCalculators.ts
 * - dashboard/src/modulos/Cartera/functions/carteraApi.ts
 * - dashboard/src/modulos/Cartera/modals/PaymentInstallmentModal.tsx
 * - dashboard/src/modulos/Cartera/verticals/ (Optica, Restaurante, Retail)
 * - dashboard/src/modulos/Cartera/linkCartera.tsx
 * - dashboard/src/modulos/orquestadorCartera.tsx
 */
export const SaaSErpCartera: React.FC<CarteraProps> = ({ clientId: rawClientId }) => {
    const clientId = (rawClientId && rawClientId !== 'undefined')
        ? rawClientId
        : (localStorage.getItem('current_client_id') || localStorage.getItem('emp_client_id') || 'client_test_optica');

    return <OrquestadorCartera clientId={clientId} />;
};

export default SaaSErpCartera;
