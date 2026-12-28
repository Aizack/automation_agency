import { authFetch as fetch } from '../../../utils/api';
import type { WhatsappFormField, WhatsappFormItem, WhatsappFormSubmission } from '../types/whatsappForms.types';

export interface SaveWhatsappFormPayload {
  title: string;
  description: string;
  cta_label: string;
  success_message: string;
  fields_json: WhatsappFormField[];
  ai_trigger_hint: string;
  is_active: boolean;
  sync_to_crm: boolean;
  send_organic_wa_confirmation: boolean;
}

export async function fetchWhatsappForms(clientId: string): Promise<WhatsappFormItem[]> {
  const res = await fetch(`/api/clients/${clientId}/whatsapp-forms`);
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || 'No se pudieron cargar los formularios.');
  }
  return Array.isArray(json.data) ? json.data : [];
}

export async function createWhatsappFormApi(
  clientId: string,
  payload: SaveWhatsappFormPayload
): Promise<WhatsappFormItem> {
  const res = await fetch(`/api/clients/${clientId}/whatsapp-forms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || 'No se pudo crear el formulario.');
  }
  return json.data;
}

export async function updateWhatsappFormApi(
  clientId: string,
  formId: string,
  payload: Partial<SaveWhatsappFormPayload>
): Promise<WhatsappFormItem> {
  const res = await fetch(`/api/clients/${clientId}/whatsapp-forms/${formId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || 'No se pudo actualizar el formulario.');
  }
  return json.data;
}

export async function deleteWhatsappFormApi(clientId: string, formId: string): Promise<void> {
  const res = await fetch(`/api/clients/${clientId}/whatsapp-forms/${formId}`, {
    method: 'DELETE',
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || 'No se pudo eliminar el formulario.');
  }
}

export async function publishWhatsappMetaFlowApi(
  clientId: string,
  formId: string
): Promise<{ success: boolean; flowId?: string; status: string; error?: string }> {
  const res = await fetch(`/api/clients/${clientId}/whatsapp-forms/${formId}/publish-meta-flow`, {
    method: 'POST',
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || 'No se pudo publicar el WhatsApp Flow en Meta.');
  }
  return json;
}

export async function sendWhatsappFormApi(
  clientId: string,
  formId: string,
  phone: string,
  introText?: string
): Promise<{ success: boolean; mode: 'meta_flow' | 'web_link'; url: string }> {
  const res = await fetch(`/api/clients/${clientId}/whatsapp-forms/${formId}/send-whatsapp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, introText }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || 'No se pudo enviar el formulario por WhatsApp.');
  }
  return json;
}

export async function fetchWhatsappFormSubmissionsApi(
  clientId: string,
  formId: string
): Promise<{ form: WhatsappFormItem; submissions: WhatsappFormSubmission[] }> {
  const res = await fetch(`/api/clients/${clientId}/whatsapp-forms/${formId}/submissions`);
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || 'No se pudieron cargar las respuestas.');
  }
  return {
    form: json.form,
    submissions: Array.isArray(json.data) ? json.data : [],
  };
}
