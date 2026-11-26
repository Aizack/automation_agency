import React from 'react';
import { LinkCitas } from './ClinicaOptica/linkCitas';
import { LinkFormulas } from './ClinicaOptica/linkFormulas';
import { LinkLaboratorio } from './ClinicaOptica/linkLaboratorio';

/**
 * * orquestadorClinicaOptica
 * -------------------------------------------------------------
 * Embajador y Gateway público de Citas, Fórmulas y Laboratorio (Nivel 2).
 */
export const OrquestadorCitas: React.FC<React.ComponentProps<typeof LinkCitas>> = (props) => {
  return <LinkCitas {...props} />;
};

export const OrquestadorFormulas: React.FC<React.ComponentProps<typeof LinkFormulas>> = (props) => {
  return <LinkFormulas {...props} />;
};

export const OrquestadorLaboratorio: React.FC<React.ComponentProps<typeof LinkLaboratorio>> = (props) => {
  return <LinkLaboratorio {...props} />;
};

export * from './ClinicaOptica';
export default OrquestadorCitas;
