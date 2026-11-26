import React from 'react';
import { OrquestadorProveedores } from '../modulos/orquestadorOperaciones';

export const SaaSErpSuppliers: React.FC<React.ComponentProps<typeof OrquestadorProveedores>> = (props) => {
  return <OrquestadorProveedores {...props} />;
};
