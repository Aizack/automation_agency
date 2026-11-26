import React from 'react';
import { LinkOrdenesCompra } from './Operaciones/linkOrdenesCompra';
import { LinkProveedores } from './Operaciones/linkProveedores';

/**
 * * orquestadorOperaciones
 * -------------------------------------------------------------
 * Embajador y Gateway público de Órdenes de Compra y Proveedores (Nivel 2).
 */
export const OrquestadorOrdenesCompra: React.FC<React.ComponentProps<typeof LinkOrdenesCompra>> = (props) => {
  return <LinkOrdenesCompra {...props} />;
};

export const OrquestadorProveedores: React.FC<React.ComponentProps<typeof LinkProveedores>> = (props) => {
  return <LinkProveedores {...props} />;
};

export * from './Operaciones';
export default OrquestadorOrdenesCompra;
