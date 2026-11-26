import React from 'react';
import { OrquestadorLaboratorio } from '../modulos/orquestadorClinicaOptica';

export const SaaSErpLabJobs: React.FC<React.ComponentProps<typeof OrquestadorLaboratorio>> = (props) => {
  return <OrquestadorLaboratorio {...props} />;
};
