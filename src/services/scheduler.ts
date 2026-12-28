import { pool, isDbConnectionError } from '../database/postgres';
import { MetaWhatsAppService } from './metaWhatsAppService';
import {
  getTenantLocalClock,
  getTenantLocalDateStr,
  isWithinLey2300ContactWindow,
} from '../utils/dateTime';
import { runSubscriptionLifecycleCron } from './subscriptionService';
import {
  ensureScheduledMessagesTable,
  processDueScheduledMessages,
} from './scheduledMessageService';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
  }).format(Math.round(Number(amount || 0)));

let schedulerColumnsReady = false;
async function ensureSchedulerColumns(): Promise<void> {
  if (schedulerColumnsReady) return;
  try {
    await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS reminder_sent BOOLEAN DEFAULT FALSE;`);
    await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS last_nightly_summary_date VARCHAR(20);`);
    schedulerColumnsReady = true;
  } catch (err: any) {
    console.warn('[Scheduler] Advertencia verificando columnas de scheduler:', err?.message);
  }
}

/**
 * Envío determinista ($0 tokens IA) de recordatorios de cartera y mora vía Meta Cloud API,
 * respetando estrictamente la franja horaria legal de Ley 2300/2023 en Colombia.
 */
export const checkAndSendReminders = async (): Promise<void> => {
  console.log('[Scheduler] 🕒 Verificando recordatorios de cartera y mora (Meta Cloud API + Ley 2300)...');

  try {
    await ensureSchedulerColumns();

    const remindersRes = await pool.query(`
      SELECT i.id, i.client_id, i.invoice_number, i.customer_name, i.customer_phone,
             i.total_amount, i.due_date, c.name AS business_name,
             COALESCE(c.timezone, 'America/Bogota') AS timezone
      FROM invoices i
      JOIN clients c ON i.client_id = c.id
      WHERE COALESCE(c.status, 'active') = 'active'
        AND COALESCE(i.document_type, 'FV') = 'FV'
        AND i.invoice_number NOT LIKE 'DS-%'
        AND i.status = 'pending'
        AND COALESCE(i.reminder_sent, FALSE) = FALSE
        AND i.customer_phone IS NOT NULL
        AND TRIM(i.customer_phone) != ''
        AND i.due_date <= NOW() + INTERVAL '2 days'
        AND i.due_date > NOW()
      LIMIT 100
    `);

    const overdueRes = await pool.query(`
      SELECT i.id, i.client_id, i.invoice_number, i.customer_name, i.customer_phone,
             i.total_amount, i.due_date, c.name AS business_name,
             COALESCE(c.timezone, 'America/Bogota') AS timezone
      FROM invoices i
      JOIN clients c ON i.client_id = c.id
      WHERE COALESCE(c.status, 'active') = 'active'
        AND COALESCE(i.document_type, 'FV') = 'FV'
        AND i.invoice_number NOT LIKE 'DS-%'
        AND i.status IN ('pending', 'overdue')
        AND COALESCE(i.overdue_sent, FALSE) = FALSE
        AND i.customer_phone IS NOT NULL
        AND TRIM(i.customer_phone) != ''
        AND i.due_date <= NOW() - INTERVAL '2 days'
      LIMIT 100
    `);

    const queue: Array<{
      clientId: string;
      timezone: string;
      invoiceId: string;
      phone: string;
      message: string;
      templateParams: string[];
      type: 'reminder' | 'overdue';
    }> = [];

    for (const row of remindersRes.rows) {
      const formattedDueDate = new Date(row.due_date).toLocaleDateString('es-CO', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
      const formattedAmount = formatCurrency(parseFloat(row.total_amount));
      const message =
        `Hola ${row.customer_name}, te recordamos que tu factura *${row.invoice_number}* por valor de *${formattedAmount}* vence el ${formattedDueDate}.\n\n` +
        `Puedes responder con la palabra *pagar* o escribirnos para recibir tu link de pago en línea.\n\n¡Que tengas un excelente día te desea *${row.business_name}*!`;

      queue.push({
        clientId: row.client_id,
        timezone: row.timezone,
        invoiceId: row.id,
        phone: row.customer_phone,
        message,
        templateParams: [
          String(row.customer_name || 'Cliente'),
          String(row.invoice_number || 'Cuenta'),
          formattedAmount,
          formattedDueDate,
        ],
        type: 'reminder',
      });
    }

    for (const row of overdueRes.rows) {
      const formattedDueDate = new Date(row.due_date).toLocaleDateString('es-CO', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
      const formattedAmount = formatCurrency(parseFloat(row.total_amount));
      const message =
        `Hola ${row.customer_name}, te informamos que tu factura *${row.invoice_number}* por *${formattedAmount}* venció el ${formattedDueDate}.\n\n` +
        `Por favor ponte al día o escríbenos para recibir tu enlace de pago seguro.\n\nAtentamente, *${row.business_name}*.`;

      queue.push({
        clientId: row.client_id,
        timezone: row.timezone,
        invoiceId: row.id,
        phone: row.customer_phone,
        message,
        templateParams: [
          String(row.customer_name || 'Cliente'),
          String(row.invoice_number || 'Cuenta'),
          formattedAmount,
          formattedDueDate,
        ],
        type: 'overdue',
      });
    }

    if (queue.length === 0) {
      return;
    }

    for (const item of queue) {
      // Ley 2300/2023 Colombia: nunca cobrar fuera de horario permitido ni domingos/festivos
      if (!isWithinLey2300ContactWindow(item.timezone)) {
        continue;
      }

      try {
        const res = await MetaWhatsAppService.dispatchTenantMessage(item.clientId, item.phone, {
          text: item.message,
          templateName: 'frant_cartera_reminder',
          templateParams: item.templateParams,
        });
        if (!res.success) continue;

        if (item.type === 'reminder') {
          await pool.query(`UPDATE invoices SET reminder_sent = TRUE WHERE id = $1`, [item.invoiceId]);
        } else {
          await pool.query(
            `UPDATE invoices SET overdue_sent = TRUE, status = 'overdue' WHERE id = $1`,
            [item.invoiceId]
          );
        }
      } catch (err: any) {
        console.warn(`[Scheduler] No se pudo enviar cobro ${item.invoiceId}:`, err?.message);
      }

      await delay(300);
    }
  } catch (error) {
    if (isDbConnectionError(error)) {
      console.warn('[Scheduler] ⚠️ Esperando reconexión con PostgreSQL...');
    } else {
      console.error('[Scheduler] ❌ Error ejecutando recordatorios de cartera:', error);
    }
  }
};

/**
 * Recordatorios automáticos de citas próximas (<24h) con botón interactivo Confirmar ($0 IA).
 */
export const checkAndSendAppointmentReminders = async (): Promise<void> => {
  try {
    await ensureSchedulerColumns();
    const apptsRes = await pool.query(`
      SELECT a.id, a.client_id, a.customer_name, a.customer_phone, a.appointment_date,
             c.name AS business_name, COALESCE(c.timezone, 'America/Bogota') AS timezone,
             c.meta_phone_number_id, c.meta_wa_token
      FROM appointments a
      JOIN clients c ON a.client_id = c.id
      WHERE COALESCE(c.status, 'active') = 'active'
        AND a.status = 'scheduled'
        AND COALESCE(a.reminder_sent, FALSE) = FALSE
        AND a.customer_phone IS NOT NULL
        AND TRIM(a.customer_phone) != ''
        AND a.appointment_date >= NOW()
        AND a.appointment_date <= NOW() + INTERVAL '24 hours'
      LIMIT 80
    `);

    for (const row of apptsRes.rows) {
      if (!isWithinLey2300ContactWindow(row.timezone)) continue;

      const fechaStr = new Date(row.appointment_date).toLocaleString('es-CO', {
        timeZone: row.timezone || 'America/Bogota',
        dateStyle: 'medium',
        timeStyle: 'short',
      });

      const bodyText =
        `📅 *Recordatorio de Cita — ${row.business_name}*\n\n` +
        `Hola *${row.customer_name}*, te recordamos tu cita programada para el *${fechaStr}*.\n\n` +
        `Por favor confirma tu asistencia:`;

      try {
        const disp = await MetaWhatsAppService.dispatchTenantMessage(row.client_id, row.customer_phone, {
          text: bodyText,
          buttons: [
            { id: `btn_confirm_appt:${row.id}`, title: '✅ Confirmar Cita' },
            { id: 'btn_reagendar', title: '🔄 Reagendar' },
          ],
          templateName: 'frant_cita_reminder',
          templateParams: [
            String(row.customer_name || 'Cliente'),
            String(row.business_name || 'nuestro negocio'),
            fechaStr,
            'Sede Principal',
          ],
        });

        if (disp.success) {
          await pool.query(`UPDATE appointments SET reminder_sent = TRUE WHERE id = $1`, [row.id]);
        }
      } catch (err: any) {
        console.warn(`[Scheduler] Error enviando recordatorio cita ${row.id}:`, err?.message);
      }

      await delay(250);
    }
  } catch (err: any) {
    if (!isDbConnectionError(err)) {
      console.error('[Scheduler] Error recordatorios citas:', err?.message);
    }
  }
};

/**
 * Resumen nocturno automático al WhatsApp del dueño ($0 IA — SQL directo) alrededor de las 8:00 p.m. locales.
 */
export const sendNightlyOwnerSummaries = async (): Promise<void> => {
  try {
    await ensureSchedulerColumns();
    const clientsRes = await pool.query(`
      SELECT id, name, owner_phone, COALESCE(timezone, 'America/Bogota') AS timezone,
             last_nightly_summary_date, meta_phone_number_id, meta_wa_token
      FROM clients
      WHERE COALESCE(status, 'active') = 'active'
        AND id != 'admin'
        AND owner_phone IS NOT NULL
        AND TRIM(owner_phone) != ''
        AND meta_phone_number_id IS NOT NULL
        AND meta_wa_token IS NOT NULL
    `);

    for (const cl of clientsRes.rows) {
      const tz = cl.timezone || 'America/Bogota';
      const clock = getTenantLocalClock(tz);
      if (clock.hour !== 20) continue;

      const todayStr = getTenantLocalDateStr(tz);
      if (cl.last_nightly_summary_date === todayStr) continue;

      try {
        const [salesRes, expensesRes, apptsRes, lowStockRes, shiftsRes] = await Promise.all([
          pool.query(
            `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(total_amount), 0)::numeric AS total
             FROM invoices
             WHERE client_id = $1
               AND COALESCE(document_type, 'FV') = 'FV'
               AND invoice_number NOT LIKE 'DS-%'
               AND status NOT IN ('cancelled', 'annulled', 'anulada')
               AND created_at >= ($3::date AT TIME ZONE $2)
               AND created_at < (($3::date + 1) AT TIME ZONE $2)`,
            [cl.id, tz, todayStr]
          ),
          pool.query(
            `SELECT COALESCE(SUM(amount), 0)::numeric AS total
             FROM monthly_fixed_expenses
             WHERE client_id = $1
               AND COALESCE(status, 'active') != 'annulled'
               AND expense_date = $2`,
            [cl.id, todayStr]
          ).catch(() => ({ rows: [{ total: 0 }] })),
          pool.query(
            `SELECT COUNT(*)::int AS cnt
             FROM appointments
             WHERE client_id = $1 AND appointment_date >= ($2::date) AND appointment_date < ($2::date + 1)`,
            [cl.id, todayStr]
          ),
          pool.query(
            `SELECT COUNT(*)::int AS cnt
             FROM products
             WHERE client_id = $1 AND stock <= COALESCE(min_stock, 5)`,
            [cl.id]
          ),
          pool.query(
            `SELECT COUNT(*)::int AS shifts_cnt,
                    COUNT(*) FILTER (WHERE status = 'closed')::int AS closed_cnt,
                    COALESCE(SUM(cash_transfers), 0)::numeric AS cash_transfers,
                    COALESCE(SUM(cash_difference), 0)::numeric AS cash_diff
             FROM cash_shifts
             WHERE client_id = $1
               AND start_time >= ($3::date AT TIME ZONE $2)
               AND start_time < (($3::date + 1) AT TIME ZONE $2)`,
            [cl.id, tz, todayStr]
          ).catch(() => ({ rows: [{ shifts_cnt: 0, closed_cnt: 0, cash_transfers: 0, cash_diff: 0 }] })),
        ]);

        const cnt = Number(salesRes.rows[0]?.cnt || 0);
        const totalSales = Number(salesRes.rows[0]?.total || 0);
        const totalExpenses = Number(expensesRes.rows[0]?.total || 0);
        const apptCnt = Number(apptsRes.rows[0]?.cnt || 0);
        const lowCnt = Number(lowStockRes.rows[0]?.cnt || 0);
        const shiftsCnt = Number(shiftsRes.rows[0]?.shifts_cnt || 0);
        const closedCnt = Number(shiftsRes.rows[0]?.closed_cnt || 0);
        const cashTransfers = Number(shiftsRes.rows[0]?.cash_transfers || 0);
        const cashDiff = Number(shiftsRes.rows[0]?.cash_diff || 0);

        const summaryMsg =
          `🌙 *Cierre Diario Automático — ${cl.name}* (${todayStr})\n\n` +
          `💰 *Ventas hoy:* ${cnt} factura(s) por *${formatCurrency(totalSales)}*\n` +
          `💸 *Gastos registrados hoy:* ${formatCurrency(totalExpenses)}\n` +
          `🧾 *Arqueo de Caja:* ${closedCnt}/${shiftsCnt} turno(s) cerrado(s) · Consignado: ${formatCurrency(cashTransfers)} · Dif.: ${formatCurrency(cashDiff)}\n` +
          `📅 *Citas atendidas/programadas:* ${apptCnt}\n` +
          `📦 *Productos en alerta de stock bajo:* ${lowCnt}\n\n` +
          `💡 _Puedes consultarme por este chat: "¿cómo va la caja?", "¿qué stock queda?" o "ventas por sede"._`;

        const sent = await MetaWhatsAppService.dispatchTenantMessage(cl.id, cl.owner_phone, {
          text: summaryMsg,
          templateName: 'frant_owner_daily_close',
          templateParams: [
            String(cl.name || 'Tu negocio'),
            todayStr,
            `${formatCurrency(totalSales)} (${cnt} fac.)`,
            `Gastos ${formatCurrency(totalExpenses)} · Turnos ${closedCnt}/${shiftsCnt} (Dif ${formatCurrency(cashDiff)}) · Citas ${apptCnt}`,
          ],
        });
        if (sent.success) {
          await pool.query(`UPDATE clients SET last_nightly_summary_date = $1 WHERE id = $2`, [todayStr, cl.id]);
        }
      } catch (err: any) {
        console.warn(`[Scheduler] Error enviando resumen nocturno a ${cl.id}:`, err?.message);
      }
    }
  } catch (err: any) {
    if (!isDbConnectionError(err)) {
      console.error('[Scheduler] Error general en resúmenes nocturnos:', err?.message);
    }
  }
};

export const startScheduler = (): void => {
  console.log('[Scheduler] ⏰ Scheduler Híbrido (Cartera Ley 2300, Citas, Resumen Nocturno, Cola Programada 30s) iniciado.');

  // 0. Worker de mensajes programados (scheduled_messages): poll cada 30 segundos
  ensureScheduledMessagesTable()
    .then(() => {
      setTimeout(() => {
        processDueScheduledMessages().catch(() => {});
      }, 5000);
      setInterval(() => {
        processDueScheduledMessages().catch(() => {});
      }, 30 * 1000);
    })
    .catch((err: any) => {
      console.warn('[Scheduler] No se pudo inicializar tabla scheduled_messages:', err?.message);
    });

  let lastCarteraRunSlot = '';
  let lastApptsRunSlot = '';
  let lastSubCronDate = '';

  setInterval(async () => {
    const bogotaClock = getTenantLocalClock('America/Bogota');
    const dateKey = getTenantLocalDateStr('America/Bogota');
    const hourSlot = `${dateKey}-${bogotaClock.hour}`;

    // 1. Cobros y cartera: corre cada hora dentro de franja horaria hábil (Ley 2300 filtra internamente por tenant)
    if (lastCarteraRunSlot !== hourSlot && bogotaClock.hour >= 8 && bogotaClock.hour <= 18) {
      lastCarteraRunSlot = hourSlot;
      await checkAndSendReminders();
    }

    // 2. Recordatorios de citas: corre cada hora dentro de horario permitido
    if (lastApptsRunSlot !== hourSlot && bogotaClock.hour >= 8 && bogotaClock.hour <= 19) {
      lastApptsRunSlot = hourSlot;
      await checkAndSendAppointmentReminders();
    }

    // 3. Resumen nocturno al dueño (~20:00 por zona horaria del tenant)
    await sendNightlyOwnerSummaries();

    // 4. Ciclo automático de suscripciones (Trial Day 12/15, Dunning Days 0/2/5/8/10)
    if (lastSubCronDate !== dateKey && bogotaClock.hour >= 7) {
      lastSubCronDate = dateKey;
      await runSubscriptionLifecycleCron();
    }
  }, 30 * 60 * 1000);
};
