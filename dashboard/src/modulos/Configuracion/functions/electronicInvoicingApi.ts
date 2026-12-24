import { authFetch as fetch } from '../../../utils/api';
import type {
  AlegraResourcesResponse,
  ElectronicInvoicingConfigResponse,
  ElectronicInvoicingCredentials,
  ElectronicInvoicingSettings,
  ElectronicInvoicingTestResponse,
  ElectronicProvider,
} from '../types/electronicInvoicing.types';

export async function fetchElectronicInvoicingConfigApi(
  clientId: string
): Promise<ElectronicInvoicingConfigResponse> {
  const res = await fetch(`/api/clients/${clientId}/electronic-invoicing/config`);
  return (await res.json()) as ElectronicInvoicingConfigResponse;
}

export async function saveElectronicInvoicingConfigApi(
  clientId: string,
  payload: {
    feProvider: ElectronicProvider;
    feCredentials: ElectronicInvoicingCredentials;
    feSettings: ElectronicInvoicingSettings;
  }
): Promise<ElectronicInvoicingConfigResponse> {
  const res = await fetch(`/api/clients/${clientId}/electronic-invoicing/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as ElectronicInvoicingConfigResponse;
}

export async function testElectronicInvoicingConnectionApi(
  clientId: string,
  provider: ElectronicProvider,
  credentials: ElectronicInvoicingCredentials
): Promise<ElectronicInvoicingTestResponse> {
  const res = await fetch(`/api/clients/${clientId}/electronic-invoicing/test-connection`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, credentials }),
  });
  return (await res.json()) as ElectronicInvoicingTestResponse;
}

export async function fetchAlegraResourcesApi(
  clientId: string
): Promise<AlegraResourcesResponse> {
  const res = await fetch(`/api/clients/${clientId}/electronic-invoicing/alegra-resources`);
  return (await res.json()) as AlegraResourcesResponse;
}
