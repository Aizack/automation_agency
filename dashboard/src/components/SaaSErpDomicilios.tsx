import React from 'react';
import { OrquestadorDomicilios } from '../modulos/orquestadorDomicilios';
import type { DomiciliosModuleProps } from '../modulos/Domicilios/types/domicilios.types';

/**
 * SaaSErpDomicilios (Legacy Bridge)
 * -------------------------------------------------------------
 * Conecta las pantallas existentes con el nuevo * orquestadorDomicilios (Nivel 2).
 * Todo el código fue modularizado en:
 * - dashboard/src/modulos/Domicilios/types/domicilios.types.ts
 * - dashboard/src/modulos/Domicilios/functions/domiciliosCalculators.ts
 * - dashboard/src/modulos/Domicilios/functions/domiciliosApi.ts
 * - dashboard/src/modulos/Domicilios/components/DeliveryStopCard.tsx
 * - dashboard/src/modulos/Domicilios/modals/ReagendaDeliveryModal.tsx
 * - dashboard/src/modulos/Domicilios/widgets/TodayDeliveriesWidget.tsx
 * - dashboard/src/modulos/Domicilios/linkDomicilios.tsx
 */
export const SaaSErpDomicilios: React.FC<DomiciliosModuleProps> = (props) => {
  return <OrquestadorDomicilios {...props} />;
};
