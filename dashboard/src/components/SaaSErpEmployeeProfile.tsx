import React from 'react';
import { OrquestadorPerfilEmpleado } from '../modulos/orquestadorEmpleados';
import type { EmployeeProfileModuleProps } from '../modulos/Empleados/types/empleados.types';

/**
 * SaaSErpEmployeeProfile (Legacy Bridge)
 * Código modularizado en dashboard/src/modulos/Empleados/.
 */
export const SaaSErpEmployeeProfile: React.FC<EmployeeProfileModuleProps> = (props) => {
  return <OrquestadorPerfilEmpleado {...props} />;
};
