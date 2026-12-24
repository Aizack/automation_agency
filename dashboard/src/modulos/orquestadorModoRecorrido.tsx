import React from 'react';
import { LinkModoRecorrido } from './ModoRecorrido/linkModoRecorrido';
import type { ModoRecorridoProps } from './ModoRecorrido/types/recorrido.types';

/**
 * Orquestador ModoRecorrido (Nivel 2)
 * Coordina el Demo Space interactivo gamificado tanto dentro del ERP como en /aprende.
 */
export const OrquestadorModoRecorrido: React.FC<ModoRecorridoProps> = (props) => {
  return <LinkModoRecorrido {...props} />;
};

export * from './ModoRecorrido';
export default OrquestadorModoRecorrido;
