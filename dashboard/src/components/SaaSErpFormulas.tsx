import React from 'react';
import { OrquestadorFormulas } from '../modulos/orquestadorClinicaOptica';

export const SaaSErpFormulas: React.FC<React.ComponentProps<typeof OrquestadorFormulas>> = (props) => {
  return <OrquestadorFormulas {...props} />;
};
