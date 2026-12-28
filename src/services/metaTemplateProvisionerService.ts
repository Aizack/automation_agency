import { pool } from '../database/postgres';

const GRAPH_VERSION = 'v20.0';

export interface MetaTemplateBlueprint {
  name: string;
  category: 'UTILITY';
  language: string;
  bodyText: string;
  exampleValues: string[];
  footerText: string;
  purpose: string;
  buttons?: Array<{ type: 'QUICK_REPLY'; text: string }>;
}

export const TENANT_UTILITY_TEMPLATES: MetaTemplateBlueprint[] = [
  {
    name: 'frant_cartera_reminder',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Hola {{1}}, te saludamos de tu comercio. Te recordamos tu factura {{2}} por valor de {{3}} con fecha {{4}}. Responde a este mensaje si deseas enlace o medio de pago.',
    exampleValues: ['Carlos Pérez', 'FE-1042', '$280.000 COP', '28 de diciembre de 2026'],
    footerText: 'Frant ERP · Recordatorio automático de cartera',
    purpose: 'Cobro de cartera y vencimientos fuera de 24h',
  },
  {
    name: 'frant_cita_reminder',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Hola {{1}}, te recordamos tu cita en {{2}} programada para el {{3}} ({{4}}). Responde a este mensaje para confirmar o reagendar.',
    exampleValues: ['María López', 'Óptica Central', '29 dic 2026, 10:00 a.m.', 'Sede Principal'],
    footerText: 'Frant ERP · Confirmación de agenda',
    purpose: 'Recordatorio automático de citas (<24h antes)',
  },
  {
    name: 'frant_owner_daily_close',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Cierre diario de {{1}} ({{2}}): Ventas del día {{3}}. Resumen operativo y de caja: {{4}}.',
    exampleValues: ['Óptica Central', '2026-12-23', '$3.450.000 COP (14 fac.)', 'Gastos $120.000 · Citas 6 · Stock bajo 2'],
    footerText: 'Frant ERP · Modo Dueño nocturno',
    purpose: 'Resumen gerencial nocturno al WhatsApp del dueño',
  },
  {
    name: 'frant_scheduled_reminder',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Recordatorio programado de {{1}}: {{2}}. Responde a este mensaje si necesitas realizar alguna gestión.',
    exampleValues: ['Diaz Lab', 'Revisar estados financieros, balance de prueba y documento de soporte a las 10:30 AM'],
    footerText: 'Frant ERP · Recordatorio programado',
    purpose: 'Envío proactivo de recordatorios programados fuera de la ventana de 24h',
  },
  {
    name: 'frant_dian_rejection_alert',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Alerta DIAN en {{1}}: el documento {{2}} fue rechazado por validación electrónica. Motivo: {{3}}. Revisa el ERP para corregirlo y retransmitirlo.',
    exampleValues: ['Óptica Central', 'Factura Electrónica FE-1052', 'NIT del adquiriente sin dígito de verificación'],
    footerText: 'Frant ERP · Monitoreo DIAN en tiempo real',
    purpose: 'Alerta inmediata al dueño ante rechazo DIAN (FE/NC/DS)',
  },
  {
    name: 'frant_delivery_status_update',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Hola {{1}}, actualización de tu pedido en {{2}} ({{3}}): {{4}}. Responde a este mensaje si tienes alguna consulta.',
    exampleValues: ['María López', 'Óptica Central', 'FV-1048', 'En camino — Tu pedido ya salió rumbo a tu dirección'],
    footerText: 'Frant ERP · Seguimiento de entregas',
    purpose: 'Notificación push automática de tracking de domicilios',
  },
  {
    name: 'frant_owner_quick_approval',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Solicitud administrativa en {{1}}: {{2}}. Confirma si deseas aprobar o rechazar esta acción usando los botones.',
    exampleValues: ['Óptica Central', 'Ajuste de inventario solicitado por Soporte IA en referencia RB-3025'],
    footerText: 'Frant ERP · Modo Dueño Acción Rápida',
    purpose: 'Aprobación interactiva en 1 toque para el dueño (botones QUICK_REPLY)',
    buttons: [
      { type: 'QUICK_REPLY', text: 'Aprobar' },
      { type: 'QUICK_REPLY', text: 'Rechazar' },
    ],
  },
];

export const PLATFORM_UTILITY_TEMPLATES: MetaTemplateBlueprint[] = [
  {
    name: 'frant_trial_day12_notice',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Aviso previo de renovación (Ley 1480) para {{1}}: tu prueba gratis de 14 días en Frant ERP ({{2}}) finaliza en menos de 48 horas. Tu primer débito mensual será de ${{3}} COP. Puedes cancelar en 1 clic desde Configuración.',
    exampleValues: ['Óptica Central', 'Plan Crecimiento', '269.000'],
    footerText: 'Frant ERP · Transparencia SIC / Ley 1480',
    purpose: 'Preaviso obligatorio Día 12 antes del débito automático',
  },
  {
    name: 'frant_dunning_day0_failed',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Hola {{1}}, no pudimos procesar la renovación automática de tu suscripción en Frant ERP ({{2}}). Por favor actualiza tu tarjeta o genera un link PSE/Nequi desde Configuración -> Plan y Suscripción.',
    exampleValues: ['Óptica Central', 'Reintento programado en 48h'],
    footerText: 'Frant ERP · Facturación y Suscripciones',
    purpose: 'Aviso inmediato Día 0 de fallo de cobro',
  },
  {
    name: 'frant_dunning_day5_rescue',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Aviso de pago (Día 5) para {{1}}: evita la pausa operativa de tu ERP regularizando tu mensualidad al instante vía PSE, Nequi o Bre-B en el enlace {{2}}.',
    exampleValues: ['Óptica Central', 'https://frant.app/app'],
    footerText: 'Frant ERP · Rescate de suscripción',
    purpose: 'Enlace rápido de pago en Día 5 de mora',
  },
  {
    name: 'frant_dunning_day8_final',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Último aviso (48 horas para pausa) para {{1}}: si no confirmamos el pago en los próximos 2 días, tu cuenta pasará a modo solo lectura conservando todos tus datos intactos.',
    exampleValues: ['Óptica Central'],
    footerText: 'Frant ERP · Aviso final preventivo',
    purpose: 'Aviso Día 8 previo al modo solo lectura',
  },
  {
    name: 'frant_dunning_day10_suspend',
    category: 'UTILITY',
    language: 'es',
    bodyText:
      'Tu cuenta {{1}} en Frant ERP pasó temporalmente a modo solo lectura tras 10 días de mora. Tu inventario, contabilidad y clientes siguen resguardados; reactiva en 1 clic al ingresar.',
    exampleValues: ['Óptica Central'],
    footerText: 'Frant ERP · Reactivación inmediata',
    purpose: 'Notificación de paso a solo lectura Día 10',
  },
];

export interface ProvisionedTemplateItem {
  name: string;
  purpose: string;
  status: string;
  action: 'already_exists' | 'created' | 'failed';
  error?: string;
}

async function fetchExistingWabaTemplates(wabaId: string, token: string): Promise<Map<string, string>> {
  const existing = new Map<string, string>();
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${wabaId}/message_templates?fields=name,status,language&limit=100`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const data: any = await res.json().catch(() => ({}));
  if (res.ok && Array.isArray(data?.data)) {
    for (const row of data.data) {
      if (row?.name) {
        existing.set(String(row.name).toLowerCase(), String(row.status || 'UNKNOWN').toUpperCase());
      }
    }
  }
  return existing;
}

export async function ensureWabaTemplatesForCreds(
  wabaId: string,
  accessToken: string,
  specs: MetaTemplateBlueprint[]
): Promise<ProvisionedTemplateItem[]> {
  if (!wabaId || !accessToken) {
    return specs.map((s) => ({
      name: s.name,
      purpose: s.purpose,
      status: 'UNCONFIGURED',
      action: 'failed',
      error: 'Falta meta_waba_id o meta_wa_token.',
    }));
  }

  let existingMap = new Map<string, string>();
  try {
    existingMap = await fetchExistingWabaTemplates(wabaId, accessToken);
  } catch {
    existingMap = new Map();
  }

  const results: ProvisionedTemplateItem[] = [];
  for (const spec of specs) {
    const existingStatus = existingMap.get(spec.name.toLowerCase());
    if (existingStatus) {
      results.push({
        name: spec.name,
        purpose: spec.purpose,
        status: existingStatus,
        action: 'already_exists',
      });
      continue;
    }

    try {
      const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${wabaId}/message_templates`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: spec.name,
          category: spec.category,
          language: spec.language,
          components: [
            {
              type: 'BODY',
              text: spec.bodyText,
              example: { body_text: [spec.exampleValues] },
            },
            {
              type: 'FOOTER',
              text: spec.footerText,
            },
            ...(spec.buttons && spec.buttons.length > 0
              ? [{ type: 'BUTTONS', buttons: spec.buttons }]
              : []),
          ],
        }),
      });
      const json: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        results.push({
          name: spec.name,
          purpose: spec.purpose,
          status: 'FAILED',
          action: 'failed',
          error: json?.error?.message || `HTTP ${res.status}`,
        });
      } else {
        results.push({
          name: spec.name,
          purpose: spec.purpose,
          status: String(json?.status || 'PENDING').toUpperCase(),
          action: 'created',
        });
      }
    } catch (err: any) {
      results.push({
        name: spec.name,
        purpose: spec.purpose,
        status: 'FAILED',
        action: 'failed',
        error: err?.message || 'Error de red',
      });
    }
  }
  return results;
}

export async function ensureTenantOperationalTemplates(clientId: string) {
  const res = await pool.query(
    `SELECT c.meta_waba_id, c.meta_wa_token,
            p.meta_waba_id AS parent_waba_id, p.meta_wa_token AS parent_wa_token
     FROM clients c
     LEFT JOIN clients p ON c.parent_client_id = p.id
     WHERE c.id = $1 LIMIT 1`,
    [clientId]
  );
  const row = res.rows[0] || {};
  const wabaId = String(row.meta_waba_id || row.parent_waba_id || '').trim();
  const token = String(row.meta_wa_token || row.parent_wa_token || '').trim();
  return ensureWabaTemplatesForCreds(wabaId, token, TENANT_UTILITY_TEMPLATES);
}

export async function ensurePlatformMasterTemplates() {
  let wabaId = String(process.env.PLATFORM_WABA_ID || process.env.META_WABA_ID || '').trim();
  let token = String(process.env.PLATFORM_WABA_ACCESS_TOKEN || process.env.META_WA_TOKEN || '').trim();
  if (!wabaId || !token) {
    const masterRes = await pool.query(
      `SELECT meta_waba_id, meta_wa_token
       FROM clients
       WHERE id IN ('admin', 'client_admin') AND meta_waba_id IS NOT NULL AND meta_wa_token IS NOT NULL
       ORDER BY (id = 'admin') DESC LIMIT 1`
    );
    const row = masterRes.rows[0];
    if (row) {
      wabaId = String(row.meta_waba_id || '').trim();
      token = String(row.meta_wa_token || '').trim();
    }
  }
  return ensureWabaTemplatesForCreds(wabaId, token, PLATFORM_UTILITY_TEMPLATES);
}

export async function getTenantTemplateStatuses(clientId: string) {
  const res = await pool.query(
    `SELECT c.meta_waba_id, c.meta_wa_token,
            p.meta_waba_id AS parent_waba_id, p.meta_wa_token AS parent_wa_token
     FROM clients c
     LEFT JOIN clients p ON c.parent_client_id = p.id
     WHERE c.id = $1 LIMIT 1`,
    [clientId]
  );
  const row = res.rows[0] || {};
  const wabaId = String(row.meta_waba_id || row.parent_waba_id || '').trim();
  const token = String(row.meta_wa_token || row.parent_wa_token || '').trim();
  if (!wabaId || !token) {
    return { configured: false, templates: [] as ProvisionedTemplateItem[] };
  }
  const existing = await fetchExistingWabaTemplates(wabaId, token);
  const templates = TENANT_UTILITY_TEMPLATES.map((spec) => {
    const st = existing.get(spec.name.toLowerCase());
    return {
      name: spec.name,
      purpose: spec.purpose,
      status: st || 'MISSING',
      action: st ? ('already_exists' as const) : ('failed' as const),
    };
  });
  return { configured: true, templates };
}
