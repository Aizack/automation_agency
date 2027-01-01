import { pool } from '../database/postgres';
import {
  ensureScheduledMessagesTable,
  normalizePhoneForSchedule,
  scheduleWhatsAppMessage,
} from './scheduledMessageService';

const NUDGE_CREATOR_PREFIX = 'sales_nudge_5m';

/**
 * Cancela cualquier nudge automático de diagnóstico pendiente si el prospecto responde antes de los 5 minutos.
 */
export async function cancelPendingSalesNudge(clientId: string, senderPhone: string): Promise<void> {
  if (clientId !== 'admin') return;
  const phone = normalizePhoneForSchedule(senderPhone);
  if (!phone) return;
  try {
    await ensureScheduledMessagesTable();
    await pool.query(
      `UPDATE scheduled_messages
       SET status = 'cancelled', updated_at = NOW()
       WHERE client_id = $1
         AND phone_number = $2
         AND status = 'pending'
         AND created_by = $3`,
      [clientId, phone, NUDGE_CREATOR_PREFIX]
    );
  } catch (err: any) {
    console.warn('[SalesNudge] No se pudo cancelar nudge pendiente:', err?.message);
  }
}

/**
 * Programa 1 solo nudge amable (sin emojis) a los 5 minutos cuando Mario ya obtuvo el nombre
 * del prospecto y envió la invitación o primera pregunta del diagnóstico.
 */
export async function scheduleSalesDiagnosticNudgeIfEligible(params: {
  clientId: string;
  senderPhone: string;
  prospectName?: string | null;
  botReply: string;
}): Promise<void> {
  if (params.clientId !== 'admin') return;
  const phone = normalizePhoneForSchedule(params.senderPhone);
  if (!phone) return;

  const reply = String(params.botReply || '');
  const isDiagnosticStep =
    /3 preguntas breves|a qu[eé] se dedica tu negocio|cu[aá]ntos empleados tienes|punto neur[aá]lgico/i.test(reply);
  if (!isDiagnosticStep) return;

  // Extraer nombre si Mario lo saludó en su respuesta ("Listo Carlos, ...") o se pasó explícito
  let name = String(params.prospectName || '').trim();
  if (!name) {
    const m = reply.match(/^(?:Listo|Perfecto|Gracias|Entendido|Excelente)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{1,20})/i);
    if (m) name = m[1];
  }
  if (!name) return;

  try {
    await ensureScheduledMessagesTable();
    // Evitar enviar más de 1 nudge por prospecto en las últimas 24 horas
    const recentRes = await pool.query(
      `SELECT 1 FROM scheduled_messages
       WHERE client_id = $1
         AND phone_number = $2
         AND created_by = $3
         AND created_at >= NOW() - INTERVAL '24 hours'
         AND status IN ('pending', 'processing', 'sent')
       LIMIT 1`,
      [params.clientId, phone, NUDGE_CREATOR_PREFIX]
    );
    if (recentRes.rows.length > 0) return;

    const baseUrl = String(process.env.PUBLIC_APP_URL || process.env.APP_BASE_URL || 'https://frant.app').replace(/\/$/, '');
    const formUrl = `${baseUrl}/diagnostico?name=${encodeURIComponent(name)}&phone=${encodeURIComponent(phone)}`;
    const nudgeText =
      `${name}, seguramente estás ocupado en este momento, tranquilo. ` +
      `Como igual quiero ayudarte sin quitarte tiempo, te dejo este formulario corto para que lo llenes cuando puedas y te paso la recomendación exacta para tu negocio: ${formUrl}`;

    const fiveMinFromNow = new Date(Date.now() + 5 * 60 * 1000);
    await scheduleWhatsAppMessage({
      clientId: params.clientId,
      phoneNumber: phone,
      messageBody: nudgeText,
      scheduledAt: fiveMinFromNow,
      createdBy: NUDGE_CREATOR_PREFIX,
      maxRetries: 2,
    });
  } catch (err: any) {
    console.warn('[SalesNudge] No se pudo programar nudge 5m:', err?.message);
  }
}

const escHtml = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Renderiza la micro-página HTML de diagnóstico express (3 campos) para el nudge de 5 minutos.
 */
export function renderPublicDiagnosticoHtml(preNameRaw: unknown, prePhoneRaw: unknown): string {
  const preName = escHtml(preNameRaw || '');
  const prePhone = escHtml(prePhoneRaw || '');
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Diagnóstico Rápido — Frant ERP</title>
  <style>
    body { margin:0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#F6F4EE; color:#161616; padding:20px; }
    .card { max-width:460px; margin:24px auto; background:#fff; border:1px solid #E2DFD7; border-radius:20px; padding:26px; box-shadow:0 12px 30px rgba(0,0,0,0.06); }
    .tag { font-size:11px; letter-spacing:1.6px; text-transform:uppercase; color:#D9381E; font-weight:700; }
    h1 { font-size:22px; margin:6px 0 8px 0; font-weight:700; }
    p { font-size:13.5px; color:#555; margin:0 0 18px 0; line-height:1.45; }
    label { display:block; font-size:12px; font-weight:700; margin:12px 0 5px 0; color:#2b2b2b; }
    input, select, textarea { width:100%; box-sizing:border-box; padding:11px 12px; border:1px solid #D4CFC5; border-radius:10px; font-size:15px; background:#FAF8F3; color:#161616; }
    .consent-row { display:flex; align-items:flex-start; gap:8px; margin-top:14px; font-size:12px; color:#3F3D38; font-weight:500; line-height:1.45; cursor:pointer; }
    .consent-row input { width:auto; margin-top:2px; accent-color:#D9381E; flex-shrink:0; }
    .consent-row a { color:#D9381E; font-weight:700; }
    button { margin-top:16px; width:100%; padding:13px; border:0; border-radius:12px; background:#D9381E; color:#fff; font-size:15px; font-weight:700; cursor:pointer; }
    button:disabled { opacity:0.6; }
    .msg { margin-top:14px; padding:12px; border-radius:10px; font-size:13.5px; display:none; }
    .ok { background:#E6F4EA; color:#1E4620; border:1px solid #A8DADC; }
    .err { background:#FDECEC; color:#9B1C1C; border:1px solid #F8B4B4; }
  </style>
</head>
<body>
  <div class="card">
    <div class="tag">Frant ERP · Asesoría Express</div>
    <h1>Cuéntanos 3 datos de tu negocio</h1>
    <p>Te toma menos de 30 segundos. Con esto Mario te envía a tu WhatsApp la recomendación exacta y el brochure de planes.</p>
    <form id="diagForm">
      <label for="name">Tu nombre *</label>
      <input id="name" name="name" required value="${preName}" placeholder="Ej: Carlos Pérez" />
      <label for="phone">Tu WhatsApp *</label>
      <input id="phone" name="phone" required value="${prePhone}" placeholder="Ej: 3001234567" />
      <label for="business_type">1. ¿A qué se dedica tu negocio? *</label>
      <select id="business_type" name="business_type" required>
        <option value="">Selecciona una opción...</option>
        <option value="Óptica / Salud Visual">Óptica / Salud Visual</option>
        <option value="Restaurante / Café / Bar">Restaurante / Café / Bar</option>
        <option value="Moda / Calzado / Retail">Moda / Calzado / Retail</option>
        <option value="Servicios / Profesional">Servicios / Profesional</option>
        <option value="Otro comercio">Otro comercio</option>
      </select>
      <label for="employees_range">2. ¿Cuántos empleados tienes más o menos? *</label>
      <select id="employees_range" name="employees_range" required>
        <option value="1 a 3 personas">1 a 3 personas</option>
        <option value="4 a 10 personas">4 a 10 personas</option>
        <option value="Más de 10 personas">Más de 10 personas</option>
      </select>
      <label for="main_pain">3. ¿Cuál es el problema principal que quieres resolver ya? *</label>
      <textarea id="main_pain" name="main_pain" rows="3" required placeholder="Ej: controlar inventario, responder WhatsApp rápido, organizar caja y facturas DIAN..."></textarea>
      <label class="consent-row">
        <input type="checkbox" id="habeas_data_accepted" name="habeas_data_accepted" required />
        <span>Autorizo a <strong>Diaz Lab Automation (Frant ERP)</strong> a tratar estos datos y contactarme por WhatsApp únicamente para esta asesoría, conforme a la <a href="/privacy" target="_blank" rel="noopener">Política de Privacidad (Ley 1581 / Habeas Data)</a> y los <a href="/terms" target="_blank" rel="noopener">Términos</a>. *</span>
      </label>
      <button type="submit" id="btnSubmit">Enviar y recibir mi recomendación</button>
      <div id="statusBox" class="msg"></div>
    </form>
  </div>
  <script>
    const f = document.getElementById('diagForm');
    const box = document.getElementById('statusBox');
    const btn = document.getElementById('btnSubmit');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      btn.disabled = true;
      btn.textContent = 'Enviando...';
      box.style.display = 'none';
      try {
        const res = await fetch('/api/public/diagnostico', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: f.name.value,
            phone: f.phone.value,
            business_type: f.business_type.value,
            employees_range: f.employees_range.value,
            main_pain: f.main_pain.value,
            habeas_data_accepted: Boolean(f.habeas_data_accepted && f.habeas_data_accepted.checked)
          })
        });
        const j = await res.json();
        if (j.success) {
          box.className = 'msg ok';
          box.textContent = 'Listo. Ya te enviamos la recomendación y el PDF de planes a tu WhatsApp.';
          box.style.display = 'block';
          f.reset();
        } else {
          throw new Error(j.error || 'No se pudo procesar tu solicitud.');
        }
      } catch (err) {
        box.className = 'msg err';
        box.textContent = err.message || 'Error de conexión.';
        box.style.display = 'block';
      } finally {
        btn.disabled = false;
        btn.textContent = 'Enviar y recibir mi recomendación';
      }
    });
  </script>
</body>
</html>`;
}
