import React from 'react';
import { OrquestadorOrdenesCompra } from '../modulos/orquestadorOperaciones';

export const SaaSErpPurchaseOrders: React.FC<React.ComponentProps<typeof OrquestadorOrdenesCompra>> = (props) => {
  return <OrquestadorOrdenesCompra {...props} />;
};
