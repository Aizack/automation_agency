import React from 'react';
import { OrquestadorEmpleados } from '../modulos/orquestadorEmpleados';
import type { EmployeesModuleProps } from '../modulos/Empleados/types/empleados.types';

/**
 * SaaSErpEmployees (Legacy Bridge)
 * Código modularizado en dashboard/src/modulos/Empleados/.
 */
export const SaaSErpEmployees: React.FC<EmployeesModuleProps> = (props) => {
  return <OrquestadorEmpleados {...props} />;
};
