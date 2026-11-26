import React from 'react';
import { LinkAgenteIA } from './Configuracion/linkAgenteIA';
import { LinkConfiguracionTienda } from './Configuracion/linkConfiguracionTienda';

/**
 * * orquestadorConfiguracion
 * -------------------------------------------------------------
 * Embajador y Gateway público de Agente IA y Configuración de Tienda (Nivel 2).
 */
export const OrquestadorAgenteIA: React.FC<React.ComponentProps<typeof LinkAgenteIA>> = (props) => {
  return <LinkAgenteIA {...props} />;
};

export const OrquestadorConfiguracionTienda: React.FC<React.ComponentProps<typeof LinkConfiguracionTienda>> = (props) => {
  return <LinkConfiguracionTienda {...props} />;
};

export * from './Configuracion';
export default OrquestadorConfiguracionTienda;
