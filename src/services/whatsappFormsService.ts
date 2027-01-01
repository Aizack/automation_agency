import crypto from 'crypto';
import { pool } from '../database/postgres';
import { fetchWithTimeout } from '../utils/withTimeout';
import { MetaWhatsAppService } from './metaWhatsAppService';
import { normalizePhoneDigits } from './humanTakeoverContextService';

export type WhatsappFormFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'phone'
  | 'email'
  | 'date'
  | 'select'
  | 'radio'
  | 'checkbox';

export interface WhatsappFormField {
  id: string;
  name: string;
  label: string;
  type: WhatsappFormFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface WhatsappFormRecord {
  id: string;
  client_id: string;
  slug: string;
  title: string;
  description: string;
  cta_label: string;
  success_message: string;
  fields_json: WhatsappFormField[];
  ai_trigger_hint: string;
  is_active: boolean;
  sync_to_crm: boolean;
  send_organic_wa_confirmation: boolean;
  meta_flow_id: string | null;
  meta_flow_status: 'none' | 'draft' | 'published' | 'error';
  meta_flow_error: string | null;
  submissions_count: number;
  created_at: string;
  updated_at: string;
}

export interface WhatsappFormSubmissionRecord {
  id: string;
  form_id: string;
  client_id: string;
  source: 'web_link' | 'meta_flow';
  respondent_phone: string | null;
  respondent_name: string | null;
  respondent_email: string | null;
  answers_json: Record<string, any>;
  crm_customer_id: string | null;
  wa_confirmation_sent: boolean;
  created_at: string;
}

const ALLOWED_FIELD_TYPES = new Set<WhatsappFormFieldType>([
  'text',
  'textarea',
  'number',
  'phone',
  'email',
  'date',
  'select',
  'radio',
  'checkbox',
]);

let schemaEnsured = false;

export async function ensureWhatsappFormsSchema(): Promise<void> {
  if (schemaEnsured) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_forms (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
        slug VARCHAR(120) NOT NULL UNIQUE,
        title VARCHAR(160) NOT NULL,
        description TEXT DEFAULT '',
        cta_label VARCHAR(60) DEFAULT 'Abrir formulario',
        success_message TEXT DEFAULT 'Gracias, recibimos tus datos correctamente.',
        fields_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        ai_trigger_hint TEXT DEFAULT '',
        is_active BOOLEAN DEFAULT TRUE,
        sync_to_crm BOOLEAN DEFAULT TRUE,
        send_organic_wa_confirmation BOOLEAN DEFAULT TRUE,
        meta_flow_id VARCHAR(120),
        meta_flow_status VARCHAR(32) DEFAULT 'none',
        meta_flow_error TEXT,
        submissions_count INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_form_submissions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        form_id UUID NOT NULL REFERENCES whatsapp_forms(id) ON DELETE CASCADE,
        client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
        source VARCHAR(32) NOT NULL DEFAULT 'web_link',
        respondent_phone VARCHAR(40),
        respondent_name VARCHAR(160),
        respondent_email VARCHAR(160),
        answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        crm_customer_id TEXT,
        wa_confirmation_sent BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    schemaEnsured = true;
  } catch (err) {
    console.warn('[WA Forms] Error asegurando tablas:', err);
  }
}

function slugifyText(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function sanitizeFieldName(input: string, index: number): string {
  const clean = String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return clean || `campo_${index + 1}`;
}

export function normalizeFormFields(rawFields: any): WhatsappFormField[] {
  if (!Array.isArray(rawFields)) return [];
  const usedNames = new Set<string>();
  const result: WhatsappFormField[] = [];

  for (let i = 0; i < Math.min(rawFields.length, 20); i++) {
    const f = rawFields[i] || {};
    const label = String(f.label || '').trim().slice(0, 80);
    if (!label) continue;

    const rawType = String(f.type || 'text').toLowerCase() as WhatsappFormFieldType;
    const type: WhatsappFormFieldType = ALLOWED_FIELD_TYPES.has(rawType) ? rawType : 'text';

    let name = sanitizeFieldName(f.name || label, i);
    if (usedNames.has(name)) {
      name = `${name}_${i + 1}`;
    }
    usedNames.add(name);

    const options =
      type === 'select' || type === 'radio' || type === 'checkbox'
        ? (Array.isArray(f.options)
            ? f.options
            : String(f.options || '')
                .split(/[\n,]/)
                .map((s) => s.trim()))
            .map((o: any) => String(o || '').trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 20)
        : undefined;

    result.push({
      id: String(f.id || `fld_${i + 1}_${crypto.randomBytes(2).toString('hex')}`),
      name,
      label,
      type,
      required: Boolean(f.required),
      placeholder: f.placeholder ? String(f.placeholder).trim().slice(0, 120) : undefined,
      ...(options && options.length > 0 ? { options } : {}),
    });
  }
  return result;
}

export async function listWhatsappForms(clientId: string): Promise<WhatsappFormRecord[]> {
  await ensureWhatsappFormsSchema();
  const res = await pool.query(
    `SELECT * FROM whatsapp_forms WHERE client_id = $1 ORDER BY updated_at DESC, created_at DESC`,
    [clientId]
  );
  return res.rows;
}

export async function listActiveWhatsappFormsForAi(
  clientId: string
): Promise<Array<{ id: string; slug: string; title: string; ai_trigger_hint: string; meta_flow_status: string }>> {
  await ensureWhatsappFormsSchema();
  const res = await pool.query(
    `SELECT id, slug, title, COALESCE(ai_trigger_hint, '') AS ai_trigger_hint, COALESCE(meta_flow_status, 'none') AS meta_flow_status
     FROM whatsapp_forms
     WHERE client_id = $1 AND is_active = TRUE
     ORDER BY updated_at DESC
     LIMIT 10`,
    [clientId]
  );
  return res.rows;
}

export async function getWhatsappFormById(clientId: string, formId: string): Promise<WhatsappFormRecord | null> {
  await ensureWhatsappFormsSchema();
  const res = await pool.query(
    `SELECT * FROM whatsapp_forms WHERE client_id = $1 AND id = $2 LIMIT 1`,
    [clientId, formId]
  );
  return res.rows[0] || null;
}

export async function getWhatsappFormBySlug(
  slug: string
): Promise<(WhatsappFormRecord & { store_name: string; store_phone: string | null }) | null> {
  await ensureWhatsappFormsSchema();
  const res = await pool.query(
    `SELECT f.*, COALESCE(c.name, 'Negocio') AS store_name, COALESCE(c.phone, c.phone_number) AS store_phone
     FROM whatsapp_forms f
     JOIN clients c ON c.id = f.client_id
     WHERE f.slug = $1
     LIMIT 1`,
    [String(slug || '').trim().toLowerCase()]
  );
  return res.rows[0] || null;
}

export async function createWhatsappForm(
  clientId: string,
  payload: {
    title: string;
    description?: string;
    cta_label?: string;
    success_message?: string;
    fields_json: any[];
    ai_trigger_hint?: string;
    is_active?: boolean;
    sync_to_crm?: boolean;
    send_organic_wa_confirmation?: boolean;
  }
): Promise<WhatsappFormRecord> {
  await ensureWhatsappFormsSchema();
  const title = String(payload.title || '').trim().slice(0, 160);
  if (!title) throw new Error('El título del formulario es obligatorio.');

  const fields = normalizeFormFields(payload.fields_json);
  if (fields.length === 0) throw new Error('Agrega al menos un campo al formulario.');

  const baseSlug = slugifyText(`${clientId}-${title}`) || `form-${Date.now()}`;
  const slug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

  const res = await pool.query(
    `INSERT INTO whatsapp_forms
      (client_id, slug, title, description, cta_label, success_message, fields_json, ai_trigger_hint, is_active, sync_to_crm, send_organic_wa_confirmation)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)
     RETURNING *`,
    [
      clientId,
      slug,
      title,
      String(payload.description || '').trim().slice(0, 600),
      String(payload.cta_label || 'Abrir formulario').trim().slice(0, 30) || 'Abrir formulario',
      String(payload.success_message || 'Gracias, recibimos tus datos correctamente.').trim().slice(0, 400),
      JSON.stringify(fields),
      String(payload.ai_trigger_hint || '').trim().slice(0, 400),
      payload.is_active !== false,
      payload.sync_to_crm !== false,
      payload.send_organic_wa_confirmation !== false,
    ]
  );
  return res.rows[0];
}

export async function updateWhatsappForm(
  clientId: string,
  formId: string,
  payload: {
    title?: string;
    description?: string;
    cta_label?: string;
    success_message?: string;
    fields_json?: any[];
    ai_trigger_hint?: string;
    is_active?: boolean;
    sync_to_crm?: boolean;
    send_organic_wa_confirmation?: boolean;
  }
): Promise<WhatsappFormRecord> {
  await ensureWhatsappFormsSchema();
  const existing = await getWhatsappFormById(clientId, formId);
  if (!existing) throw new Error('Formulario no encontrado.');

  const title = payload.title !== undefined ? String(payload.title).trim().slice(0, 160) : existing.title;
  if (!title) throw new Error('El título del formulario es obligatorio.');

  const fields =
    payload.fields_json !== undefined ? normalizeFormFields(payload.fields_json) : existing.fields_json;
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new Error('El formulario debe tener al menos un campo.');
  }

  // Si cambiaron los campos y ya tenía un Flow publicado, marcamos que requiere republicación si quiere actualizar el Flow nativo
  const fieldsChanged =
    payload.fields_json !== undefined && JSON.stringify(fields) !== JSON.stringify(existing.fields_json);
  const nextFlowStatus =
    fieldsChanged && existing.meta_flow_status === 'published' ? 'draft' : existing.meta_flow_status;

  const res = await pool.query(
    `UPDATE whatsapp_forms
     SET title = $1,
         description = $2,
         cta_label = $3,
         success_message = $4,
         fields_json = $5::jsonb,
         ai_trigger_hint = $6,
         is_active = $7,
         sync_to_crm = $8,
         send_organic_wa_confirmation = $9,
         meta_flow_status = $10,
         updated_at = CURRENT_TIMESTAMP
     WHERE client_id = $11 AND id = $12
     RETURNING *`,
    [
      title,
      payload.description !== undefined ? String(payload.description).trim().slice(0, 600) : existing.description,
      payload.cta_label !== undefined
        ? String(payload.cta_label).trim().slice(0, 30) || 'Abrir formulario'
        : existing.cta_label,
      payload.success_message !== undefined
        ? String(payload.success_message).trim().slice(0, 400)
        : existing.success_message,
      JSON.stringify(fields),
      payload.ai_trigger_hint !== undefined
        ? String(payload.ai_trigger_hint).trim().slice(0, 400)
        : existing.ai_trigger_hint,
      payload.is_active !== undefined ? Boolean(payload.is_active) : existing.is_active,
      payload.sync_to_crm !== undefined ? Boolean(payload.sync_to_crm) : existing.sync_to_crm,
      payload.send_organic_wa_confirmation !== undefined
        ? Boolean(payload.send_organic_wa_confirmation)
        : existing.send_organic_wa_confirmation,
      nextFlowStatus,
      clientId,
      formId,
    ]
  );
  return res.rows[0];
}

export async function deleteWhatsappForm(clientId: string, formId: string): Promise<boolean> {
  await ensureWhatsappFormsSchema();
  const res = await pool.query(`DELETE FROM whatsapp_forms WHERE client_id = $1 AND id = $2 RETURNING id`, [
    clientId,
    formId,
  ]);
  return res.rows.length > 0;
}

export async function listFormSubmissions(
  clientId: string,
  formId: string,
  limit = 200
): Promise<WhatsappFormSubmissionRecord[]> {
  await ensureWhatsappFormsSchema();
  const res = await pool.query(
    `SELECT * FROM whatsapp_form_submissions
     WHERE client_id = $1 AND form_id = $2
     ORDER BY created_at DESC
     LIMIT $3`,
    [clientId, formId, Math.min(Math.max(limit, 1), 1000)]
  );
  return res.rows;
}

/**
 * Construye definición oficial de Meta WhatsApp Flow v6.2 estático (sin endpoint externo requerido).
 * Al completar, Meta envía `nfm_reply.response_json` con `frant_form_id` y cada campo al webhook del bot.
 */
export function buildMetaStaticFlowDefinition(form: WhatsappFormRecord) {
  const children: any[] = [];

  if (form.description) {
    children.push({
      type: 'TextBody',
      text: form.description.slice(0, 300),
    });
  }

  const completePayload: Record<string, string> = {
    frant_form_id: form.id,
  };

  for (const field of (form.fields_json || []).slice(0, 12)) {
    const fieldName = field.name;
    completePayload[fieldName] = `\${form.${fieldName}}`;

    if (field.type === 'textarea') {
      children.push({
        type: 'TextArea',
        name: fieldName,
        label: field.label.slice(0, 60),
        required: field.required,
      });
    } else if (field.type === 'select' && field.options && field.options.length > 0) {
      children.push({
        type: 'Dropdown',
        name: fieldName,
        label: field.label.slice(0, 60),
        required: field.required,
        'data-source': field.options.slice(0, 20).map((opt, idx) => ({
          id: `opt_${idx + 1}_${slugifyText(opt).slice(0, 20) || idx}`,
          title: opt.slice(0, 30),
        })),
      });
    } else if (field.type === 'radio' && field.options && field.options.length > 0) {
      children.push({
        type: 'RadioButtonsGroup',
        name: fieldName,
        label: field.label.slice(0, 60),
        required: field.required,
        'data-source': field.options.slice(0, 20).map((opt, idx) => ({
          id: `opt_${idx + 1}_${slugifyText(opt).slice(0, 20) || idx}`,
          title: opt.slice(0, 30),
        })),
      });
    } else if (field.type === 'checkbox' && field.options && field.options.length > 0) {
      children.push({
        type: 'CheckboxGroup',
        name: fieldName,
        label: field.label.slice(0, 60),
        required: field.required,
        'data-source': field.options.slice(0, 20).map((opt, idx) => ({
          id: `opt_${idx + 1}_${slugifyText(opt).slice(0, 20) || idx}`,
          title: opt.slice(0, 30),
        })),
      });
    } else if (field.type === 'date') {
      children.push({
        type: 'DatePicker',
        name: fieldName,
        label: field.label.slice(0, 60),
        required: field.required,
      });
    } else {
      const inputTypeMap: Record<string, string> = {
        number: 'number',
        phone: 'phone',
        email: 'email',
        text: 'text',
      };
      children.push({
        type: 'TextInput',
        name: fieldName,
        label: field.label.slice(0, 60),
        'input-type': inputTypeMap[field.type] || 'text',
        required: field.required,
      });
    }
  }

  children.push({
    type: 'Footer',
    label: 'Enviar',
    'on-click-action': {
      name: 'complete',
      payload: completePayload,
    },
  });

  return {
    version: '6.2',
    screens: [
      {
        id: 'FORM_SCREEN',
        title: form.title.slice(0, 60),
        terminal: true,
        success: true,
        layout: {
          type: 'SingleColumnLayout',
          children: [
            {
              type: 'Form',
              name: 'frant_custom_form',
              children,
            },
          ],
        },
      },
    ],
  };
}

/**
 * Publica (o re-publica) un formulario como WhatsApp Flow nativo en la WABA del tenant.
 */
export async function publishWhatsappFormToMetaFlow(
  clientId: string,
  formId: string
): Promise<{ success: boolean; flowId?: string; status: string; error?: string }> {
  await ensureWhatsappFormsSchema();
  const form = await getWhatsappFormById(clientId, formId);
  if (!form) throw new Error('Formulario no encontrado.');

  const clientRes = await pool.query(
    `SELECT meta_waba_id, meta_wa_token FROM clients WHERE id = $1 LIMIT 1`,
    [clientId]
  );
  const wabaId = String(clientRes.rows[0]?.meta_waba_id || '').trim();
  const token = String(clientRes.rows[0]?.meta_wa_token || process.env.META_WA_TOKEN || '').trim();

  if (!wabaId || !token) {
    const msg = 'Conecta tu cuenta oficial de WhatsApp Business (WABA) en Configuración del Agente para publicar Flows nativos.';
    await pool.query(
      `UPDATE whatsapp_forms SET meta_flow_status = 'error', meta_flow_error = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [msg, formId]
    );
    return { success: false, status: 'error', error: msg };
  }

  try {
    const safeName = `frant_${slugifyText(clientId).slice(0, 18)}_${slugifyText(form.title).slice(0, 28)}_${Date.now().toString().slice(-5)}`;
    const createRes = await fetchWithTimeout(
      `https://graph.facebook.com/v20.0/${wabaId}/flows`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: safeName,
          categories: ['LEAD_GENERATION'],
        }),
      },
      12000
    );
    const createJson: any = await createRes.json().catch(() => ({}));
    const flowId = createJson?.id ? String(createJson.id) : '';
    if (!createRes.ok || !flowId) {
      const errMsg = createJson?.error?.message || 'Meta rechazó la creación del Flow.';
      await pool.query(
        `UPDATE whatsapp_forms SET meta_flow_status = 'error', meta_flow_error = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [errMsg, formId]
      );
      return { success: false, status: 'error', error: errMsg };
    }

    const flowDef = buildMetaStaticFlowDefinition(form);
    const blob = new Blob([JSON.stringify(flowDef)], { type: 'application/json' });
    const formData = new FormData();
    formData.append('name', 'flow.json');
    formData.append('asset_type', 'FLOW_JSON');
    formData.append('file', blob, 'flow.json');

    const assetRes = await fetchWithTimeout(
      `https://graph.facebook.com/v20.0/${flowId}/assets`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      },
      12000
    );
    const assetJson: any = await assetRes.json().catch(() => ({}));
    if (!assetRes.ok) {
      const errMsg = assetJson?.error?.message || 'Meta rechazó el JSON del formulario.';
      await pool.query(
        `UPDATE whatsapp_forms SET meta_flow_id = $1, meta_flow_status = 'error', meta_flow_error = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3`,
        [flowId, errMsg, formId]
      );
      return { success: false, status: 'error', error: errMsg };
    }

    const pubRes = await fetchWithTimeout(
      `https://graph.facebook.com/v20.0/${flowId}/publish`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
      12000
    );
    const pubJson: any = await pubRes.json().catch(() => ({}));
    if (!pubRes.ok) {
      const errMsg = pubJson?.error?.message || 'El Flow quedó en borrador en Meta y no pudo publicarse.';
      await pool.query(
        `UPDATE whatsapp_forms SET meta_flow_id = $1, meta_flow_status = 'draft', meta_flow_error = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3`,
        [flowId, errMsg, formId]
      );
      return { success: false, flowId, status: 'draft', error: errMsg };
    }

    await pool.query(
      `UPDATE whatsapp_forms SET meta_flow_id = $1, meta_flow_status = 'published', meta_flow_error = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [flowId, formId]
    );
    return { success: true, flowId, status: 'published' };
  } catch (err: any) {
    const errMsg = err?.message || 'Error de red publicando Flow en Meta.';
    await pool.query(
      `UPDATE whatsapp_forms SET meta_flow_status = 'error', meta_flow_error = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [errMsg, formId]
    );
    return { success: false, status: 'error', error: errMsg };
  }
}

export function getPublicFormUrl(slug: string, phone?: string): string {
  const baseUrl = (process.env.APP_URL || 'https://frant.app').replace(/\/$/, '');
  const cleanPhone = normalizePhoneDigits(phone || '');
  return cleanPhone ? `${baseUrl}/f/${slug}?phone=${encodeURIComponent(cleanPhone)}` : `${baseUrl}/f/${slug}`;
}

/**
 * Envía el formulario a un número de WhatsApp:
 * - Si tiene Meta Flow publicado y WABA activa -> envía Flow nativo dentro de WhatsApp.
 * - Si no -> envía mensaje limpio con el link móvil instantáneo (frant.app/f/<slug>?phone=...).
 */
export async function sendWhatsappFormToPhone(params: {
  clientId: string;
  formIdOrSlug: string;
  targetPhone: string;
  introText?: string;
}): Promise<{ success: boolean; mode: 'meta_flow' | 'web_link'; url: string; error?: string }> {
  await ensureWhatsappFormsSchema();
  const { clientId, formIdOrSlug, targetPhone, introText } = params;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(formIdOrSlug);
  const formRes = await pool.query(
    isUuid
      ? `SELECT * FROM whatsapp_forms WHERE client_id = $1 AND id = $2 LIMIT 1`
      : `SELECT * FROM whatsapp_forms WHERE client_id = $1 AND slug = $2 LIMIT 1`,
    [clientId, formIdOrSlug]
  );
  const form: WhatsappFormRecord | undefined = formRes.rows[0];
  if (!form) {
    return { success: false, mode: 'web_link', url: '', error: 'Formulario no encontrado.' };
  }

  const digits = normalizePhoneDigits(targetPhone);
  if (!digits || digits.length < 7) {
    return { success: false, mode: 'web_link', url: '', error: 'Número de WhatsApp inválido.' };
  }
  const toE164 = digits.length === 10 ? `57${digits}` : digits;
  const publicUrl = getPublicFormUrl(form.slug, toE164);

  // 1) Intentar WhatsApp Flow nativo si está publicado
  if (form.meta_flow_id && form.meta_flow_status === 'published') {
    const clientRes = await pool.query(
      `SELECT meta_phone_number_id, meta_wa_token FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const phoneNumberId = String(clientRes.rows[0]?.meta_phone_number_id || '').trim();
    const token = String(clientRes.rows[0]?.meta_wa_token || process.env.META_WA_TOKEN || '').trim();

    if (phoneNumberId && token) {
      try {
        const flowPayload = {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: toE164,
          type: 'interactive',
          interactive: {
            type: 'flow',
            header: { type: 'text', text: form.title.slice(0, 60) },
            body: {
              text: (introText || form.description || `Completa este formulario rápido: ${form.title}`).slice(0, 1024),
            },
            footer: { text: 'Formulario seguro' },
            action: {
              name: 'flow',
              parameters: {
                flow_message_version: '3',
                flow_token: `frant_form:${form.id}:${Date.now()}`,
                flow_id: form.meta_flow_id,
                flow_cta: (form.cta_label || 'Abrir formulario').slice(0, 20),
                flow_action: 'navigate',
                flow_action_payload: {
                  screen: 'FORM_SCREEN',
                },
              },
            },
          },
        };
        const res = await fetchWithTimeout(
          `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(flowPayload),
          },
          10000
        );
        if (res.ok) {
          return { success: true, mode: 'meta_flow', url: publicUrl };
        }
      } catch (err) {
        console.warn('[WA Forms] Falló envío Meta Flow nativo, haciendo fallback a link móvil:', err);
      }
    }
  }

  // 2) Fallback / modo estándar: link móvil instantáneo (orgánico $0 dentro de ventana 24h)
  const bodyMsg = [
    introText ? introText.trim() : `${form.title}${form.description ? `\n${form.description}` : ''}`,
    publicUrl,
  ]
    .filter(Boolean)
    .join('\n\n');

  const dispatch = await MetaWhatsAppService.dispatchTenantMessage(clientId, toE164, {
    text: bodyMsg,
  });

  if (!dispatch.success) {
    return { success: false, mode: 'web_link', url: publicUrl, error: dispatch.error || 'No se pudo enviar por WhatsApp.' };
  }
  return { success: true, mode: 'web_link', url: publicUrl };
}

function extractRespondentMeta(
  fields: WhatsappFormField[],
  answers: Record<string, any>,
  fallbackPhone?: string
): { name: string | null; phone: string | null; email: string | null } {
  let name: string | null = null;
  let phone: string | null = fallbackPhone ? normalizePhoneDigits(fallbackPhone) : null;
  let email: string | null = null;

  for (const field of fields) {
    const val = answers[field.name];
    const strVal = Array.isArray(val) ? val.join(', ') : String(val ?? '').trim();
    if (!strVal) continue;

    if (!email && (field.type === 'email' || /correo|email/i.test(field.label) || /correo|email/i.test(field.name))) {
      email = strVal.slice(0, 160);
    }
    if (!phone && (field.type === 'phone' || /tel[eé]fono|whatsapp|celular/i.test(field.label))) {
      phone = normalizePhoneDigits(strVal);
    }
    if (!name && /nombre|cliente|contacto/i.test(field.label + ' ' + field.name)) {
      name = strVal.slice(0, 160);
    }
  }

  return { name, phone, email };
}

/**
 * Mapea IDs de opciones de Meta Flow (`opt_1_...`) de vuelta a su etiqueta legible.
 */
function resolveOptionLabels(fields: WhatsappFormField[], rawAnswers: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const field of fields) {
    const val = rawAnswers[field.name];
    if (val === undefined || val === null) continue;
    if ((field.type === 'select' || field.type === 'radio' || field.type === 'checkbox') && field.options?.length) {
      const idToLabel = new Map<string, string>();
      field.options.forEach((opt, idx) => {
        idToLabel.set(`opt_${idx + 1}_${slugifyText(opt).slice(0, 20) || idx}`, opt);
      });
      if (Array.isArray(val)) {
        out[field.name] = val.map((v) => idToLabel.get(String(v)) || String(v));
      } else {
        out[field.name] = idToLabel.get(String(val)) || String(val);
      }
    } else {
      out[field.name] = val;
    }
  }
  return out;
}

/**
 * Registra una respuesta de formulario (desde link web móvil o desde Meta Flow nativo),
 * sincroniza opcionalmente con CRM ($0) y envía confirmación orgánica por WhatsApp si está dentro de ventana 24h ($0).
 */
export async function submitWhatsappFormAnswers(params: {
  form: WhatsappFormRecord;
  source: 'web_link' | 'meta_flow';
  rawAnswers: Record<string, any>;
  senderPhone?: string;
}): Promise<{ submission: WhatsappFormSubmissionRecord; confirmationMessage: string }> {
  await ensureWhatsappFormsSchema();
  const { form, source, rawAnswers, senderPhone } = params;

  const cleanAnswers = resolveOptionLabels(form.fields_json || [], rawAnswers || {});
  const { name, phone, email } = extractRespondentMeta(form.fields_json || [], cleanAnswers, senderPhone);

  let crmCustomerId: string | null = null;
  if (form.sync_to_crm && (phone || name || email)) {
    try {
      const docFallback = phone ? `WA-${phone.slice(-10)}` : `FORM-${Date.now().toString().slice(-8)}`;
      const existing = phone
        ? await pool.query(
            `SELECT id FROM crm_customers
             WHERE client_id = $1 AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 10) = RIGHT($2, 10)
             LIMIT 1`,
            [form.client_id, phone]
          )
        : { rows: [] };

      if (existing.rows.length > 0) {
        crmCustomerId = String(existing.rows[0].id);
        await pool.query(
          `UPDATE crm_customers
           SET name = COALESCE(NULLIF($1, ''), name),
               email = COALESCE(NULLIF($2, ''), email),
               last_interaction_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [name || '', email || '', crmCustomerId]
        );
      } else {
        const ins = await pool.query(
          `INSERT INTO crm_customers (client_id, name, document_type, document_number, phone, email, last_interaction_at)
           VALUES ($1, $2, 'CC', $3, $4, $5, CURRENT_TIMESTAMP)
           ON CONFLICT (client_id, document_number) DO UPDATE
             SET name = COALESCE(NULLIF(EXCLUDED.name, ''), crm_customers.name),
                 email = COALESCE(NULLIF(EXCLUDED.email, ''), crm_customers.email),
                 last_interaction_at = CURRENT_TIMESTAMP
           RETURNING id`,
          [form.client_id, name || 'Contacto WhatsApp', docFallback, phone || 'Sin teléfono', email || null]
        );
        crmCustomerId = ins.rows[0]?.id ? String(ins.rows[0].id) : null;
      }
    } catch (crmErr) {
      console.warn('[WA Forms] Error sincronizando CRM:', crmErr);
    }
  }

  const confirmationText =
    form.success_message || 'Gracias, recibimos tus datos correctamente.';

  let waConfirmationSent = false;
  if (form.send_organic_wa_confirmation && phone) {
    try {
      // Garantía de costo $0: solo enviamos texto orgánico si proviene de Meta Flow (ventana 24h activa)
      // o si el teléfono tiene una interacción registrada en las últimas 24 horas.
      let within24h = source === 'meta_flow';
      if (!within24h) {
        const recentRes = await pool.query(
          `SELECT 1 FROM interactions
           WHERE client_id = $1
             AND RIGHT(REGEXP_REPLACE(COALESCE(sender_phone, ''), '\\D', '', 'g'), 10) = RIGHT($2, 10)
             AND timestamp >= NOW() - INTERVAL '24 hours'
           LIMIT 1`,
          [form.client_id, phone]
        );
        within24h = recentRes.rows.length > 0;
      }

      if (within24h) {
        const toE164 = phone.length === 10 ? `57${phone}` : phone;
        const dispatch = await MetaWhatsAppService.dispatchTenantMessage(form.client_id, toE164, {
          text: confirmationText,
        });
        waConfirmationSent = dispatch.success;
      }
    } catch (waErr) {
      console.warn('[WA Forms] No se pudo enviar confirmación orgánica WA:', waErr);
    }
  }

  const insertRes = await pool.query(
    `INSERT INTO whatsapp_form_submissions
      (form_id, client_id, source, respondent_phone, respondent_name, respondent_email, answers_json, crm_customer_id, wa_confirmation_sent)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
     RETURNING *`,
    [
      form.id,
      form.client_id,
      source,
      phone,
      name,
      email,
      JSON.stringify(cleanAnswers),
      crmCustomerId,
      waConfirmationSent,
    ]
  );

  await pool.query(
    `UPDATE whatsapp_forms SET submissions_count = COALESCE(submissions_count, 0) + 1, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
    [form.id]
  );

  // Registrar resumen en interactions para que el Agente IA conozca las respuestas si el cliente sigue chateando
  if (phone) {
    const summaryPairs = (form.fields_json || [])
      .map((f) => {
        const v = cleanAnswers[f.name];
        if (v === undefined || v === null || v === '') return null;
        return `${f.label}: ${Array.isArray(v) ? v.join(', ') : String(v)}`;
      })
      .filter(Boolean)
      .join(' | ');
    await pool
      .query(
        `INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
         VALUES ($1, $2, $3, $4, 0, 0, 0)`,
        [
          form.client_id,
          phone.length === 10 ? `57${phone}` : phone,
          `[Formulario completado: ${form.title}] ${summaryPairs}`.slice(0, 1800),
          confirmationText,
        ]
      )
      .catch(() => {});
  }

  return {
    submission: insertRes.rows[0],
    confirmationMessage: confirmationText,
  };
}

/**
 * Intercepta respuestas `nfm_reply` de formularios personalizados creados por clientes.
 */
export async function handleCustomWhatsappFlowReply(params: {
  clientId: string;
  senderPhone: string;
  rawResponseJson: string;
}): Promise<{ handled: boolean; directReply?: string }> {
  try {
    const parsed = JSON.parse(params.rawResponseJson || '{}');
    const formId = parsed?.frant_form_id ? String(parsed.frant_form_id).trim() : '';
    if (!formId) return { handled: false };

    const form = await getWhatsappFormById(params.clientId, formId);
    if (!form) return { handled: false };

    // En Meta Flow el propio webhook ya envía directReply para evitar duplicar mensajes
    const formNoDoubleWa: WhatsappFormRecord = {
      ...form,
      send_organic_wa_confirmation: false,
    };
    const { confirmationMessage } = await submitWhatsappFormAnswers({
      form: formNoDoubleWa,
      source: 'meta_flow',
      rawAnswers: parsed,
      senderPhone: params.senderPhone,
    });

    return {
      handled: true,
      directReply: form.send_organic_wa_confirmation ? confirmationMessage : undefined,
    };
  } catch (err) {
    console.warn('[WA Forms] Error procesando nfm_reply custom:', err);
    return { handled: false };
  }
}

function escapeHtml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Renderiza la micro-página móvil ultraligera (/f/:slug) para formularios repartidos por WhatsApp.
 */
export function renderPublicWhatsappFormHtml(
  form: WhatsappFormRecord & { store_name: string },
  initialPhone: string
): string {
  const safeStore = escapeHtml(form.store_name);
  const safeTitle = escapeHtml(form.title);
  const safeDesc = escapeHtml(form.description || '');
  const safeSuccess = escapeHtml(form.success_message || 'Gracias, recibimos tus datos correctamente.');
  const safeSlug = escapeHtml(form.slug);
  const safePhone = escapeHtml(initialPhone);

  const fieldsHtml = (form.fields_json || [])
    .map((f) => {
      const reqAttr = f.required ? 'required' : '';
      const reqMark = f.required ? ' <span class="req">*</span>' : '';
      const safeLabel = escapeHtml(f.label);
      const safeName = escapeHtml(f.name);
      const safePh = escapeHtml(f.placeholder || '');

      if (f.type === 'textarea') {
        return `<label for="fld_${safeName}">${safeLabel}${reqMark}</label>
          <textarea id="fld_${safeName}" name="${safeName}" rows="3" placeholder="${safePh}" ${reqAttr}></textarea>`;
      }
      if (f.type === 'select') {
        const opts = (f.options || [])
          .map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`)
          .join('');
        return `<label for="fld_${safeName}">${safeLabel}${reqMark}</label>
          <select id="fld_${safeName}" name="${safeName}" ${reqAttr}>
            <option value="">Selecciona una opción...</option>${opts}
          </select>`;
      }
      if (f.type === 'radio') {
        const opts = (f.options || [])
          .map(
            (o, idx) =>
              `<label class="opt-row"><input type="radio" name="${safeName}" value="${escapeHtml(o)}" ${
                idx === 0 && f.required ? 'required' : ''
              } /> <span>${escapeHtml(o)}</span></label>`
          )
          .join('');
        return `<fieldset class="opt-group"><legend>${safeLabel}${reqMark}</legend>${opts}</fieldset>`;
      }
      if (f.type === 'checkbox') {
        const opts = (f.options || [])
          .map(
            (o) =>
              `<label class="opt-row"><input type="checkbox" name="${safeName}" value="${escapeHtml(o)}" /> <span>${escapeHtml(o)}</span></label>`
          )
          .join('');
        return `<fieldset class="opt-group" data-checkbox-required="${f.required ? '1' : '0'}" data-field-name="${safeName}"><legend>${safeLabel}${reqMark}</legend>${opts}</fieldset>`;
      }
      const htmlType =
        f.type === 'number'
          ? 'number'
          : f.type === 'email'
          ? 'email'
          : f.type === 'date'
          ? 'date'
          : f.type === 'phone'
          ? 'tel'
          : 'text';
      const defaultVal = f.type === 'phone' && safePhone ? `value="${safePhone}"` : '';
      return `<label for="fld_${safeName}">${safeLabel}${reqMark}</label>
        <input id="fld_${safeName}" name="${safeName}" type="${htmlType}" placeholder="${safePh}" ${defaultVal} ${reqAttr} />`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} — ${safeStore}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #F5F2EB; color: #161616; padding: 20px 14px; }
    .card { max-width: 500px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E2DFD7; border-radius: 14px; padding: 24px 20px; box-shadow: 0 10px 28px rgba(0,0,0,0.06); }
    .brand { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #D9381E; font-weight: 700; margin-bottom: 6px; }
    h1 { font-size: 22px; margin: 0 0 8px; line-height: 1.25; }
    p.sub { font-size: 14px; color: #5C5852; margin: 0 0 20px; line-height: 1.5; }
    label { display: block; font-size: 13px; font-weight: 600; margin: 14px 0 6px; color: #1F1E1C; }
    .req { color: #D9381E; }
    input[type="text"], input[type="tel"], input[type="email"], input[type="number"], input[type="date"], select, textarea {
      width: 100%; padding: 11px 12px; border: 1px solid #D5D0C6; border-radius: 9px; font-size: 15px; background: #FAF8F4; color: #161616; font-family: inherit;
    }
    input:focus, select:focus, textarea:focus { outline: none; border-color: #D9381E; background: #FFF; }
    fieldset.opt-group { border: 1px solid #E5E0D6; border-radius: 9px; padding: 10px 12px; margin: 14px 0 0; background: #FAF8F4; }
    fieldset.opt-group legend { font-size: 13px; font-weight: 600; padding: 0 4px; color: #1F1E1C; }
    label.opt-row { display: flex; align-items: center; gap: 8px; font-weight: 400; margin: 7px 0; cursor: pointer; }
    .consent-box { display: flex; align-items: flex-start; gap: 8px; margin-top: 16px; padding: 10px 12px; background: #FAF8F4; border: 1px solid #E5E0D6; border-radius: 9px; font-size: 12px; font-weight: 400; color: #3F3D38; line-height: 1.4; cursor: pointer; }
    .consent-box input { width: auto; margin-top: 2px; accent-color: #D9381E; flex-shrink: 0; }
    .consent-box a { color: #D9381E; font-weight: 700; }
    button { width: 100%; margin-top: 16px; padding: 13px 16px; border: none; border-radius: 10px; background: #D9381E; color: #FFF; font-size: 15px; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.6; cursor: not-allowed; }
    .msg { margin-top: 14px; padding: 12px 14px; border-radius: 9px; font-size: 14px; display: none; line-height: 1.45; }
    .msg.ok { background: #ECFDF3; border: 1px solid #A6F4C5; color: #067647; display: block; }
    .msg.err { background: #FEF3F2; border: 1px solid #FECDCA; color: #B42318; display: block; }
    .foot { text-align: center; font-size: 11px; color: #8A857D; margin-top: 16px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="brand">${safeStore}</div>
    <h1>${safeTitle}</h1>
    ${safeDesc ? `<p class="sub">${safeDesc}</p>` : ''}
    <form id="waForm">
      <input type="hidden" name="__phone" value="${safePhone}" />
      ${fieldsHtml}
      <label class="consent-box">
        <input type="checkbox" id="__habeasConsent" required />
        <span>Autorizo el tratamiento de los datos enviados en este formulario por parte de <strong>${safeStore}</strong> para atender mi solicitud, conforme a la <a href="/privacy" target="_blank" rel="noopener">Política de Privacidad (Ley 1581 / Habeas Data)</a>. *</span>
      </label>
      <button type="submit" id="submitBtn">Enviar respuestas</button>
    </form>
    <div id="statusMsg" class="msg"></div>
    <div class="foot">Formulario seguro · Frant ERP</div>
  </div>
  <script>
    const form = document.getElementById('waForm');
    const btn = document.getElementById('submitBtn');
    const msg = document.getElementById('statusMsg');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      msg.className = 'msg';
      msg.textContent = '';

      // Validar checkbox groups obligatorios
      const reqGroups = form.querySelectorAll('fieldset[data-checkbox-required="1"]');
      for (const grp of reqGroups) {
        const checked = grp.querySelectorAll('input[type="checkbox"]:checked');
        if (checked.length === 0) {
          msg.className = 'msg err';
          msg.textContent = 'Por favor selecciona al menos una opción en los campos obligatorios.';
          return;
        }
      }

      btn.disabled = true;
      btn.textContent = 'Enviando...';
      try {
        const fd = new FormData(form);
        const answers = {};
        const phone = fd.get('__phone') || '';
        fd.delete('__phone');
        for (const [k, v] of fd.entries()) {
          if (answers[k] !== undefined) {
            if (!Array.isArray(answers[k])) answers[k] = [answers[k]];
            answers[k].push(v);
          } else {
            answers[k] = v;
          }
        }
        const res = await fetch('/api/public/f/${safeSlug}/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone, answers }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'No se pudo enviar el formulario.');
        form.style.display = 'none';
        msg.className = 'msg ok';
        msg.textContent = data.message || '${safeSuccess}';
      } catch (err) {
        msg.className = 'msg err';
        msg.textContent = err.message || 'Ocurrió un error al enviar.';
        btn.disabled = false;
        btn.textContent = 'Enviar respuestas';
      }
    });
  </script>
</body>
</html>`;
}
