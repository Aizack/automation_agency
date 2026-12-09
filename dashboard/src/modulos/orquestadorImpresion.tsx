import React from 'react';
import { LinkImpresion } from './Impresion/linkImpresion';
import type { ImpresionModuleProps } from './Impresion/types/printing.types';

/**
 * orquestadorImpresion (Nivel 2)
 * Puerta de entrada del módulo aislado Impresión Térmica & Etiquetas.
 */
export const OrquestadorImpresion: React.FC<ImpresionModuleProps> = (props) => {
  return <LinkImpresion {...props} />;
};

export * from './Impresion/types/printing.types';
export default OrquestadorImpresion;
