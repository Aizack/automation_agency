import React from 'react';
import { OrquestadorAgenteIA } from '../modulos/orquestadorConfiguracion';

export const SaaSErpAiAgentModule: React.FC<React.ComponentProps<typeof OrquestadorAgenteIA>> = (props) => {
  return <OrquestadorAgenteIA {...props} />;
};
