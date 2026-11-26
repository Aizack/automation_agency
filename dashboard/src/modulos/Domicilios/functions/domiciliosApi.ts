import { authFetch as fetch } from '../../../utils/api';
import type { DeliveryEmployee, DeliveryInvoice } from '../types/domicilios.types';

export async function fetchDeliveriesApi(clientId: string): Promise<DeliveryInvoice[]> {
  const res = await fetch(`/api/clients/${clientId}/deliveries`);
  const json = await res.json();
  if (json.success) {
    return (json.deliveries || []).map((inv: any) => ({
      ...inv,
      delivery_fee: inv.delivery_fee ?? '0',
      delivery_status: inv.delivery_status ?? 'pending',
      delivery_address: inv.delivery_address || inv.customer_address || '',
    }));
  }

  const fallback = await fetch(`/api/clients/${clientId}/invoices`);
  const fallbackJson = await fallback.json();
  if (fallbackJson.success) {
    return (fallbackJson.invoices || []).filter((inv: any) => inv.delivery_method === 'domicilio');
  }
  return [];
}

export async function fetchDeliveryEmployeesApi(clientId: string): Promise<DeliveryEmployee[]> {
  const res = await fetch(`/api/clients/${clientId}/employees`);
  const json = await res.json();
  if (json.success) {
    return json.employees || json.data || [];
  }
  return [];
}

export async function updateDeliveryStatusApi(
  clientId: string,
  invoiceId: string,
  deliveryStatus: string,
  deliveryDate?: string | null,
  rescheduleNotes?: string | null
): Promise<{ success: boolean; error?: string }> {
  const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/delivery`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deliveryStatus,
      deliveryDate: deliveryDate || null,
      rescheduleNotes: rescheduleNotes || null,
    }),
  });
  return res.json();
}

export async function assignDeliveryGuyApi(
  clientId: string,
  invoiceId: string,
  deliveryGuyId: string | null
): Promise<{ success: boolean; error?: string }> {
  const res = await fetch(`/api/clients/${clientId}/invoices/${invoiceId}/delivery`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deliveryGuyId: deliveryGuyId || null }),
  });
  return res.json();
}

export async function batchAssignDeliveryGuyApi(
  clientId: string,
  invoiceIds: string[],
  deliveryGuyId: string
): Promise<void> {
  await Promise.all(
    invoiceIds.map((id) => assignDeliveryGuyApi(clientId, id, deliveryGuyId))
  );
}
