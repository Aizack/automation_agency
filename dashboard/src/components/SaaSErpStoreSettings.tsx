import React from 'react';
import { OrquestadorConfiguracionTienda } from '../modulos/orquestadorConfiguracion';

export const SaaSErpStoreSettings: React.FC<React.ComponentProps<typeof OrquestadorConfiguracionTienda>> = (props) => {
  return <OrquestadorConfiguracionTienda {...props} />;
};
