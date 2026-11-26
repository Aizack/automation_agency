import React from 'react';
import { OrquestadorCitas } from '../modulos/orquestadorClinicaOptica';

export const SaaSErpAppointments: React.FC<React.ComponentProps<typeof OrquestadorCitas>> = (props) => {
  return <OrquestadorCitas {...props} />;
};
