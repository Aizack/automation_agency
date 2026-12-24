import React from 'react';
import { OrquestadorPlaneacion } from '../modulos/orquestadorPlaneacion';

interface EnterprisePlanningModuleProps {
  clientId: string;
}

export const EnterprisePlanningModule: React.FC<EnterprisePlanningModuleProps> = ({ clientId }) => {
  return <OrquestadorPlaneacion clientId={clientId} />;
};
