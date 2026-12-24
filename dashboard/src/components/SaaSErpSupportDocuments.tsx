import React from 'react';
import { OrquestadorDocumentosSoporte } from '../modulos/orquestadorFinanzas';

interface SaaSErpSupportDocumentsProps {
  clientId: string;
}

export const SaaSErpSupportDocuments: React.FC<SaaSErpSupportDocumentsProps> = ({ clientId }) => {
  return <OrquestadorDocumentosSoporte clientId={clientId} />;
};
