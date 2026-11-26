import React from 'react';
import { LinkEmpleados } from './Empleados/linkEmpleados';
import { LinkPerfilEmpleado } from './Empleados/linkPerfilEmpleado';
import type {
  EmployeeProfileModuleProps,
  EmployeesModuleProps,
} from './Empleados/types/empleados.types';

/**
 * * orquestadorEmpleados
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Empleados, Nómina y Turnos (Nivel 2).
 */
export const OrquestadorEmpleados: React.FC<EmployeesModuleProps> = (props) => {
  return <LinkEmpleados {...props} />;
};

export const OrquestadorPerfilEmpleado: React.FC<EmployeeProfileModuleProps> = (props) => {
  return <LinkPerfilEmpleado {...props} />;
};

export * from './Empleados';
export default OrquestadorEmpleados;
