import { authFetch as fetch } from '../../../utils/api';
import type {
  AiChangeRequest,
  CopilotEntityMatch,
  SupportAiQuotaInfo,
  SupportChatMessage,
  SupportTicketRecord,
} from '../types/soporteIA.types';

function foldAccents(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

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

export async function fetchSupportQuotaApi(clientId: string): Promise<SupportAiQuotaInfo | null> {
  try {
    const res = await fetch(`/api/clients/${clientId}/support-ai/quota`);
    const json = await res.json();
    return json.success && json.quota ? json.quota : null;
  } catch {
    return null;
  }
}

export async function sendSupportChatApi(
  clientId: string,
  message: string,
  contextInvoiceNumber?: string | null
): Promise<{
  success: boolean;
  reply: string;
  createdRequests: AiChangeRequest[];
  quota?: SupportAiQuotaInfo;
  quotaExhausted?: boolean;
  error?: string;
}> {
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
      quota: parsed?.quota,
      quotaExhausted: Boolean(parsed?.quotaExhausted || res.status === 429),
      error: parsed?.error || 'Tiempo de espera agotado; verificando si la respuesta se guardó...',
    };
  }
  return parsed;
}

export async function fetchChangeRequestsApi(
  clientId: string,
  status: string = 'all'
): Promise<{ requests: AiChangeRequest[]; pendingCount: number }> {
  const res = await fetch(
    `/api/clients/${clientId}/support-ai/requests?status=${encodeURIComponent(status)}`
  );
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

export async function fetchSupportTicketsApi(clientId: string): Promise<SupportTicketRecord[]> {
  const res = await fetch(`/api/clients/${clientId}/support-tickets`);
  const json = await res.json();
  return json.success ? json.tickets || [] : [];
}

export async function createSupportTicketApi(
  clientId: string,
  payload: {
    title: string;
    description: string;
    category?: string;
    stackTrace?: string;
    contextMeta?: Record<string, any>;
  }
): Promise<{ success: boolean; ticket?: SupportTicketRecord; message?: string; error?: string }> {
  const res = await fetch(`/api/clients/${clientId}/support-tickets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function retryTicketAutoFixApi(
  clientId: string,
  ticketId: string
): Promise<{ success: boolean; result?: any; error?: string }> {
  const res = await fetch(`/api/clients/${clientId}/support-tickets/${ticketId}/autofix`, {
    method: 'POST',
  });
  return res.json();
}

export async function fetchAdminSupportTicketsApi(
  status: string = 'escalated_human'
): Promise<{ success: boolean; tickets: SupportTicketRecord[]; escalatedCount: number }> {
  const res = await fetch(`/api/admin/support-tickets?status=${encodeURIComponent(status)}`);
  const json = await res.json();
  if (json.success) {
    return {
      success: true,
      tickets: json.tickets || [],
      escalatedCount: Number(json.escalatedCount || 0),
    };
  }
  return { success: false, tickets: [], escalatedCount: 0 };
}

export async function resolveAdminSupportTicketApi(
  ticketId: string,
  resolutionNote: string,
  status: 'closed' | 'ai_resolved' | 'escalated_human' = 'closed'
): Promise<{ success: boolean; ticket?: SupportTicketRecord; error?: string }> {
  const res = await fetch(`/api/admin/support-tickets/${ticketId}/resolve`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resolutionNote, status }),
  });
  return res.json();
}

/**
 * Búsqueda determinista ($0 tokens IA) sobre catálogo, clientes y facturas del tenant,
 * estrictamente filtrada por permisos del rol activo.
 */
export async function searchCopilotEntitiesApi(
  clientId: string,
  rawQuery: string,
  perms: { canInventory: boolean; canBilling: boolean; canCustomers: boolean; canAccounting: boolean }
): Promise<CopilotEntityMatch[]> {
  const q = foldAccents(rawQuery);
  if (q.length < 2) return [];

  const tokens = q.split(/\s+/).filter(Boolean);
  const matchesAll = (haystack: string) => {
    const clean = foldAccents(haystack);
    return tokens.every((t) => clean.includes(t));
  };

  const calls: Array<Promise<void>> = [];
  const results: CopilotEntityMatch[] = [];

  if (perms.canInventory || perms.canBilling) {
    calls.push(
      fetch(`/api/clients/${clientId}/products`)
        .then((r) => r.json())
        .then((d) => {
          const list = Array.isArray(d?.products) ? d.products : [];
          for (const p of list) {
            if (matchesAll(`${p.name || ''} ${p.sku || ''} ${p.brand || ''} ${p.category || ''}`)) {
              results.push({
                kind: 'product',
                id: String(p.id),
                title: String(p.name || 'Producto'),
                subtitle: `${p.sku ? `SKU ${p.sku} · ` : ''}Stock: ${p.stock ?? 0} und.`,
                badge: `$${Math.round(Number(p.price || 0)).toLocaleString('es-CO')}`,
                raw: p,
              });
            }
          }
        })
        .catch(() => undefined)
    );
  }

  if (perms.canCustomers || perms.canBilling) {
    calls.push(
      fetch(`/api/clients/${clientId}/crm-customers`)
        .then((r) => r.json())
        .then((d) => {
          const list = Array.isArray(d?.customers) ? d.customers : [];
          for (const c of list) {
            const fullName = `${c.name || ''} ${c.last_name || ''}`.trim();
            if (matchesAll(`${fullName} ${c.document_number || ''} ${c.phone || ''}`)) {
              results.push({
                kind: 'customer',
                id: String(c.id),
                title: fullName || c.full_name || 'Cliente',
                subtitle: `${c.document_type || 'CC'} ${c.document_number || '—'}${c.phone ? ` · ${c.phone}` : ''}`,
                badge: 'Cliente CRM',
                raw: c,
              });
            }
          }
        })
        .catch(() => undefined)
    );
  }

  if (perms.canBilling || perms.canAccounting) {
    calls.push(
      fetch(`/api/clients/${clientId}/invoices`)
        .then((r) => r.json())
        .then((d) => {
          const list = Array.isArray(d?.invoices) ? d.invoices : [];
          for (const inv of list) {
            if (
              matchesAll(
                `${inv.invoice_number || ''} ${inv.customer_name || ''} ${inv.customer_document_number || ''}`
              )
            ) {
              results.push({
                kind: 'invoice',
                id: String(inv.id),
                title: `Factura #${inv.invoice_number || 'S/N'} · ${inv.customer_name || ''}`,
                subtitle: `Total $${Math.round(Number(inv.total_amount || 0)).toLocaleString('es-CO')} · ${inv.payment_method || ''}`,
                badge: String(inv.status || 'active').toUpperCase(),
                raw: inv,
              });
            }
          }
        })
        .catch(() => undefined)
    );
  }

  await Promise.all(calls);
  return results.slice(0, 12);
}
