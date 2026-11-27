import React from 'react';
import { LinkCockpit } from './Cockpit/linkCockpit';
import type { CockpitModuleProps } from './Cockpit/linkCockpit';

/**
 * * orquestadorCockpit
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo Todo-en-Uno (Cockpit Mostrador 360°).
 */
export const OrquestadorCockpit: React.FC<CockpitModuleProps> = (props) => {
  return <LinkCockpit {...props} />;
};

export * from './Cockpit';
export default OrquestadorCockpit;
