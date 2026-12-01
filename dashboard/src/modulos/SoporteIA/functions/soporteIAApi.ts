import { authFetch as fetch } from '../../../utils/api';
import type { AiChangeRequest, SupportChatMessage } from '../types/soporteIA.types';

export async function fetchSupportMessagesApi(clientId: string): Promise<SupportChatMessage[]> {
  const res = await fetch(`/api/clients/${clientId}/support-ai/messages`);
  const json = await res.json();
  if (json.success) return json.messages || [];
  return [];
}

export async function clearSupportMessagesApi(clientId: string): Promise<boolean> {
  const res = await fetch(`/api/clients/${clientId}/support-ai/messages`, { method: 'DELETE' });
  const json = await res.json();
  return Boolean(json.success);
}

export async function sendSupportChatApi(
  clientId: string,
  message: string,
  contextInvoiceNumber?: string | null
): Promise<{ success: boolean; reply: string; createdRequests: AiChangeRequest[]; error?: string }> {
  const res = await fetch(`/api/clients/${clientId}/support-ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      contextInvoiceNumber: contextInvoiceNumber || undefined,
    }),
  });
  const raw = await res.text();
  let parsed: any = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok || !parsed) {
    return {
      success: false,
      reply: '',
      createdRequests: [],
      error: parsed?.error || 'Tiempo de espera agotado; verificando si la respuesta se guardó...',
    };
  }
  return parsed;
}

export async function fetchChangeRequestsApi(
  clientId: string,
  status: string = 'all'
): Promise<{ requests: AiChangeRequest[]; pendingCount: number }> {
  const res = await fetch(`/api/clients/${clientId}/support-ai/requests?status=${encodeURIComponent(status)}`);
  const json = await res.json();
  if (json.success) {
    return { requests: json.requests || [], pendingCount: Number(json.pendingCount || 0) };
  }
  return { requests: [], pendingCount: 0 };
}

export async function reviewChangeRequestApi(
  clientId: string,
  requestId: string,
  decision: 'approve' | 'reject',
  reviewNotes?: string
): Promise<{ success: boolean; request?: AiChangeRequest; error?: string }> {
  const res = await fetch(`/api/clients/${clientId}/support-ai/requests/${requestId}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision, reviewNotes }),
  });
  return res.json();
}
