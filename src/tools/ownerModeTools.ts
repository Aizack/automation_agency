import { pool } from '../database/postgres';
import { ERPBridgeService } from '../services/erpBridgeService';
import { SupportAiService } from '../services/supportAiService';
import { createBoldPaymentLink } from '../services/boldService';
import { getEffectiveTenantPlan } from '../services/subscriptionService';
import { MetaWhatsAppService } from '../services/metaWhatsAppService';
import { isWithinLey2300ContactWindow } from '../utils/dateTime';

export interface PendingOwnerAction {
  type: 'approve_ai_request' | 'bold_link' | 'send_cartera_reminders';
  clientId: string;
  senderPhone: string;
  summary: string;
  payload: Record<string, any>;
  expiresAt: number;
}

const pendingOwnerConfirmations = new Map<string, PendingOwnerAction>();

function buildPendingKey(clientId: string, senderPhone: string): string {
  const digits = String(senderPhone || '').replace(/\D/g, '');
  const tail10 = digits.length >= 10 ? digits.slice(-10) : digits;
  return `${clientId}:${tail10}`;
}

export function stagePendingOwnerAction(
  clientId: string,
  senderPhone: string,
  action: Omit<PendingOwnerAction, 'clientId' | 'senderPhone' | 'expiresAt'>
): void {
  const key = buildPendingKey(clientId, senderPhone);
  pendingOwnerConfirmations.set(key, {
    ...action,
    clientId,
    senderPhone,
    expiresAt: Date.now() + 5 * 60 * 1000, // 5 minutos de vigencia
  });
}

export async function handleOwnerPendingConfirmation(
  clientId: string,
  senderPhone: string,
  messageText: string,
  reviewerName: string
): Promise<{ handled: boolean; response?: string }> {
  const key = buildPendingKey(clientId, senderPhone);
  const pending = pendingOwnerConfirmations.get(key);
  if (!pending) return { handled: false };

  if (Date.now() > pending.expiresAt) {
    pendingOwnerConfirmations.delete(key);
    return { handled: false };
  }

  const normalized = String(messageText || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const isYes = /^(si|si[,!\s]+envialos|envialos|confirmar|confirmo|dale|ok|aprobar|aprobado)$/.test(normalized);
  const isNo = /^(no|cancelar|cancelo|rechazar|rechazo)$/.test(normalized);

  if (!isYes && !isNo) {
    return { handled: false };
  }

  pendingOwnerConfirmations.delete(key);

  if (isNo) {
    return {
      handled: true,
      response: `❌ Acción cancelada (${pending.summary}). No se realizó ningún cambio.`,
    };
  }

  try {
    if (pending.type === 'approve_ai_request') {
      const updated = await SupportAiService.applyApprovedChangeRequest(
        clientId,
        pending.payload.requestId,
        {
          userId: null,
          userName: reviewerName || 'Dueño WhatsApp',
          userRole: 'admin',
        },
        'Aprobado mediante confirmación SÍ/NO vía WhatsApp Modo Dueño'
      );

      return {
        handled: true,
        response: `✅ *Solicitud Aprobada y Aplicada*\n\n• ID: \`${updated.id}\`\n• Resumen: ${updated.summary}\n• Auditoría: Registrado a nombre de ${reviewerName}.`,
      };
    }

    if (pending.type === 'bold_link') {
      const linkRow = await createBoldPaymentLink(clientId, {
        amount: Number(pending.payload.amount),
        description: String(pending.payload.description || 'Cobro Frant ERP'),
        targetType: pending.payload.targetType || 'custom',
        invoiceId: pending.payload.invoiceId || null,
        referenceCode: pending.payload.referenceCode || null,
      });

      let sentToCustomer = false;
      if (pending.payload.notifyCustomer && pending.payload.customerPhone) {
        const formattedAmt = new Intl.NumberFormat('es-CO', {
          style: 'currency',
          currency: 'COP',
          minimumFractionDigits: 0,
        }).format(Number(linkRow.amount || pending.payload.amount));

        const custMsg =
          `💳 *Link de Pago Disponible*\n\n` +
          `Hola *${pending.payload.customerName || 'cliente'}*, aquí tienes tu enlace seguro Bold para pagar ${pending.payload.description} por *${formattedAmt}*:\n\n` +
          `🔗 ${linkRow.payment_url}\n\n` +
          `Puedes pagar por PSE, Nequi, Bancolombia, Bre-B o tarjeta.`;

        const sent = await MetaWhatsAppService.dispatchTenantMessage(
          clientId,
          pending.payload.customerPhone,
          { text: custMsg }
        );
        sentToCustomer = sent.success;
      }

      const formatted = new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        minimumFractionDigits: 0,
      }).format(Number(linkRow.amount || pending.payload.amount));

      return {
        handled: true,
        response:
          `✅ *Link Bold Generado*\n\n` +
          `• Monto: *${formatted}*\n` +
          `• Concepto: ${linkRow.description}\n` +
          `• Enlace: ${linkRow.payment_url}` +
          (sentToCustomer ? `\n\n📩 Enviado al WhatsApp del cliente (+${pending.payload.customerPhone}).` : ''),
      };
    }

    if (pending.type === 'send_cartera_reminders') {
      const targets = Array.isArray(pending.payload.targets) ? pending.payload.targets : [];
      const businessName = String(pending.payload.businessName || 'tu comercio');
      let sentCount = 0;
      let failedCount = 0;

      for (const t of targets) {
        const formattedAmt = fmtCop(Number(t.balanceDue || 0));
        const dueLabel = t.dueDateLabel || 'plazo acordado';
        const msg =
          `Hola *${t.customerName || 'cliente'}*, te saludamos de *${businessName}*.\n\n` +
          `Te recordamos el saldo pendiente de tu factura *${t.invoiceNumber}* por valor de *${formattedAmt}* (vencimiento: ${dueLabel}).\n\n` +
          `Responde a este chat con *pagar* o indícanos por qué medio realizarás tu abono. ¡Gracias!`;

        const sent = await MetaWhatsAppService.dispatchTenantMessage(clientId, String(t.customerPhone), {
          text: msg,
          templateName: 'frant_cartera_reminder',
          templateParams: [
            String(t.customerName || 'Cliente'),
            String(t.invoiceNumber || 'Cuenta'),
            formattedAmt,
            String(dueLabel),
          ],
        });

        if (sent.success) {
          sentCount++;
          await pool
            .query(`UPDATE invoices SET reminder_sent = TRUE WHERE id = $1 AND client_id = $2`, [t.invoiceId, clientId])
            .catch(() => {});
        } else {
          failedCount++;
        }
      }

      return {
        handled: true,
        response:
          `📩 *Recordatorios de Cartera Despachados*\n\n` +
          `• Enviados con éxito: *${sentCount}* de ${targets.length}\n` +
          (failedCount > 0 ? `• No entregados (revisa conexión Meta o plantilla UTILITY): *${failedCount}*` : `• Cumplimiento Ley 2300 verificado ✅`),
      };
    }
  } catch (err: any) {
    return {
      handled: true,
      response: `⚠️ No se pudo ejecutar la acción confirmada: ${err?.message || 'Error desconocido'}`,
    };
  }

  return { handled: false };
}

function fmtCop(val: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
  }).format(Math.round(Number(val || 0)));
}

export const consultarResumenNegocioTool = {
  execute: async (
    args: { tipo?: 'ventas_hoy' | 'caja' | 'citas_hoy' | 'cartera_vencida' | 'multisede' | 'general' },
    clientId: string,
    isVerifiedAdmin: boolean = false
  ): Promise<string> => {
    const res = await ERPBridgeService.consultarResumenNegocio(clientId, {
      tipo: args?.tipo || 'general',
      isVerifiedAdmin,
    });
    if (!res.success) {
      return `⚠️ ${res.error}`;
    }

    const lines: string[] = [
      `📊 *Resumen Gerencial — ${res.negocio}* (${res.fecha})`,
      `💰 *Ventas hoy:* ${res.ventasHoy?.cantidad || 0} facturas por *${fmtCop(res.ventasHoy?.totalCop || 0)}*`,
      `🧾 *Facturación DIAN hoy:* ${res.ventasHoy?.dianTransmitidasHoy || 0} transmitidas` +
        (Number(res.ventasHoy?.pendientesDianHoy || 0) > 0
          ? ` | ⚠️ ${res.ventasHoy.pendientesDianHoy} pendientes/rechazadas`
          : ' (0 pendientes)'),
    ];

    if (res.cajaActual) {
      const cashSales = Number(res.cajaActual.total_cash_sales || 0);
      const base = Number(res.cajaActual.initial_cash || 0);
      const expenses = Number(res.cajaActual.cash_expenses || 0);
      const transfers = Number(res.cajaActual.cash_transfers || 0);
      const theoretical = Number(
        res.cajaActual.expected_cash !== null && res.cajaActual.expected_cash !== undefined
          ? res.cajaActual.expected_cash
          : base + cashSales - expenses - transfers
      );
      const diff = Number(res.cajaActual.cash_difference || 0);
      const diffTag =
        res.cajaActual.status === 'open'
          ? ''
          : Math.abs(diff) < 1
            ? ' | ✅ Cuadrada ($0)'
            : diff > 0
              ? ` | ⚠️ Sobrante ${fmtCop(diff)}`
              : ` | 🚨 Faltante ${fmtCop(Math.abs(diff))}`;
      lines.push(
        `🏦 *Caja (${res.cajaActual.status === 'open' ? 'Abierta' : 'Último cierre'}):* Base ${fmtCop(base)} | Ventas efectivo ${fmtCop(cashSales)} | Gastos ${fmtCop(expenses)} | Consignado ${fmtCop(transfers)} | Esperado ${fmtCop(theoretical)}${diffTag}`
      );
    } else {
      lines.push(`🏦 *Caja:* Sin turnos registrados aún.`);
    }

    if (res.pendientesEntrega) {
      lines.push(
        `🚚 *Entregas y Órdenes:* ${res.pendientesEntrega.trabajosListosEntrega || 0} listos para entregar | ${res.pendientesEntrega.domiciliosEnCurso || 0} domicilios en curso`
      );
    }

    const citas = Array.isArray(res.citasHoy) ? res.citasHoy : [];
    lines.push(
      `📅 *Citas hoy:* ${citas.length}` +
        (citas.length > 0
          ? '\n' + citas.slice(0, 5).map((c: any) => `  • ${c.hora} - ${c.customer_name} (${c.status})`).join('\n')
          : '')
    );

    const stockBajo = Array.isArray(res.stockBajo) ? res.stockBajo : [];
    if (stockBajo.length > 0) {
      lines.push(
        `📦 *Alertas de stock bajo:*\n` +
          stockBajo.slice(0, 5).map((p: any) => `  • ${p.name}: ${p.stock} uds (mín ${p.min_stock ?? 5})`).join('\n')
      );
    } else {
      lines.push(`📦 *Inventario:* Sin alertas críticas de stock bajo.`);
    }

    if (res.carteraVencida) {
      lines.push(
        `🧾 *Cartera vencida:* ${res.carteraVencida.facturas || 0} factura(s) por *${fmtCop(res.carteraVencida.saldo_vencido || 0)}*` +
          (Number(res.carteraVencida.facturas || 0) > 0
            ? `\n💡 _¿Quieres que envíe el recordatorio de cobro a estos cliente(s)? Escribe "envía recordatorios de cartera"._`
            : '')
      );
    }

    if (Array.isArray(res.ventasMultiSedeHoy) && res.ventasMultiSedeHoy.length > 1) {
      lines.push(
        `🏪 *Ventas por Sede hoy:*\n` +
          res.ventasMultiSedeHoy.map((b: any) => `  • ${b.sede}: ${b.facturas} fac. (${fmtCop(b.total_hoy)})`).join('\n')
      );
    }

    if (res.plataformaSaaS) {
      lines.push(
        `🛡️ *Plataforma Frant ERP (Super-Admin):*\n` +
          `  • Tiendas activas: ${res.plataformaSaaS.tiendasActivas} / ${res.plataformaSaaS.tiendasTotales}\n` +
          `  • Alertas activas: ${res.plataformaSaaS.alertasSistemaAbiertas} | Tickets abiertos: ${res.plataformaSaaS.ticketsSoporteAbiertos}`
      );
    }

    return lines.join('\n\n');
  },
};

export const listarSolicitudesIaTool = {
  execute: async (clientId: string, isVerifiedAdmin: boolean = false): Promise<string> => {
    if (!isVerifiedAdmin) {
      return '⚠️ Acción exclusiva para dueño o administrador verificado.';
    }

    const plan = await getEffectiveTenantPlan(clientId);
    if (!plan.features.owner_wa_advanced) {
      return '⚠️ La gestión de solicitudes IA por WhatsApp está disponible desde el plan Crecimiento.';
    }

    const reqRes = await pool.query(
      `SELECT id, action_type, invoice_number, summary, requested_by_name, created_at
       FROM ai_change_requests
       WHERE client_id = $1 AND status = 'pending'
       ORDER BY created_at DESC
       LIMIT 8`,
      [clientId]
    );

    if (reqRes.rows.length === 0) {
      return '✅ No tienes solicitudes de cambio de Soporte IA pendientes por aprobar.';
    }

    const items = reqRes.rows.map((r: any, idx: number) => {
      const ref = r.invoice_number ? `Factura ${r.invoice_number}` : r.action_type;
      return `${idx + 1}. *${ref}*\n   • ID: \`${r.id}\`\n   • Cambio: ${r.summary}\n   • Solicitó: ${r.requested_by_name}`;
    });

    return `📝 *Solicitudes Pendientes de Soporte IA:*\n\n${items.join('\n\n')}\n\nPara aprobar alguna indícame su ID o número de factura.`;
  },
};

export const aprobarSolicitudIaTool = {
  execute: async (
    args: { requestId?: string; invoiceNumber?: string },
    clientId: string,
    senderPhone: string,
    isVerifiedAdmin: boolean = false
  ): Promise<string> => {
    if (!isVerifiedAdmin) {
      return '⚠️ Acción exclusiva para dueño o administrador verificado.';
    }

    const plan = await getEffectiveTenantPlan(clientId);
    if (!plan.features.owner_wa_advanced) {
      return '⚠️ La aprobación de solicitudes IA por WhatsApp está disponible desde el plan Crecimiento.';
    }

    let reqRow: any = null;
    if (args.requestId && /^[0-9a-f-]{36}$/i.test(String(args.requestId).trim())) {
      const r = await pool.query(
        `SELECT id, action_type, invoice_number, summary, reason, requested_by_name
         FROM ai_change_requests WHERE id = $1 AND client_id = $2 AND status = 'pending' LIMIT 1`,
        [String(args.requestId).trim(), clientId]
      );
      reqRow = r.rows[0];
    } else if (args.invoiceNumber) {
      const r = await pool.query(
        `SELECT id, action_type, invoice_number, summary, reason, requested_by_name
         FROM ai_change_requests WHERE client_id = $1 AND LOWER(invoice_number) = LOWER($2) AND status = 'pending' ORDER BY created_at DESC LIMIT 1`,
        [clientId, String(args.invoiceNumber).trim()]
      );
      reqRow = r.rows[0];
    }

    if (!reqRow) {
      return 'No encontré una solicitud pendiente con ese ID o número de factura.';
    }

    stagePendingOwnerAction(clientId, senderPhone, {
      type: 'approve_ai_request',
      summary: `Aprobar solicitud ${reqRow.invoice_number || reqRow.id}: ${reqRow.summary}`,
      payload: { requestId: reqRow.id },
    });

    return (
      `⚠️ *Confirmación Requerida (Modo Dueño)*\n\n` +
      `Vas a aprobar y aplicar en base de datos:\n` +
      `• *Cambio:* ${reqRow.summary}\n` +
      `• *Motivo:* ${reqRow.reason}\n` +
      `• *Solicitado por:* ${reqRow.requested_by_name}\n\n` +
      `Responde *SÍ* para ejecutar o *NO* para cancelar.`
    );
  },
};

export const enviarRecordatoriosCarteraTool = {
  execute: async (
    args: { limite?: number },
    clientId: string,
    senderPhone: string,
    isVerifiedAdmin: boolean = false
  ): Promise<string> => {
    if (!isVerifiedAdmin) {
      return '⚠️ Acción exclusiva para dueño o administrador verificado.';
    }

    const plan = await getEffectiveTenantPlan(clientId);
    if (!plan.features.owner_wa_advanced) {
      return '⚠️ El envío masivo de recordatorios de cartera por Modo Dueño está disponible desde el plan Crecimiento.';
    }

    const clRes = await pool.query(
      `SELECT name, COALESCE(timezone, 'America/Bogota') AS timezone FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const businessName = String(clRes.rows[0]?.name || 'Tu comercio');
    const tz = String(clRes.rows[0]?.timezone || 'America/Bogota');

    if (!isWithinLey2300ContactWindow(tz)) {
      return '🕒 Por cumplimiento legal de la Ley 2300/2023 en Colombia, no se pueden despachar cobros de cartera en este horario o día festivo/domingo. Inténtalo en jornada hábil.';
    }

    const maxItems = Math.min(20, Math.max(1, Number(args?.limite || 10)));
    const rowsRes = await pool.query(
      `SELECT i.id, i.invoice_number, i.customer_name, i.customer_phone, i.due_date,
              GREATEST(0, i.total_amount - COALESCE((SELECT SUM(ii.paid_amount) FROM invoice_installments ii WHERE ii.invoice_id = i.id), 0))::numeric AS balance_due
       FROM invoices i
       WHERE i.client_id = $1
         AND COALESCE(i.document_type, 'FV') = 'FV'
         AND i.invoice_number NOT LIKE 'DS-%'
         AND i.status IN ('pending', 'overdue')
         AND i.customer_phone IS NOT NULL
         AND TRIM(i.customer_phone) != ''
         AND GREATEST(0, i.total_amount - COALESCE((SELECT SUM(ii.paid_amount) FROM invoice_installments ii WHERE ii.invoice_id = i.id), 0)) > 0
       ORDER BY i.due_date ASC NULLS LAST
       LIMIT $2`,
      [clientId, maxItems]
    );

    if (rowsRes.rows.length === 0) {
      return '✅ No hay clientes con saldo de cartera pendiente y teléfono válido para cobrar en este momento.';
    }

    const targets = rowsRes.rows.map((r: any) => ({
      invoiceId: r.id,
      invoiceNumber: r.invoice_number,
      customerName: r.customer_name || 'Cliente',
      customerPhone: String(r.customer_phone).replace(/\D/g, ''),
      balanceDue: Number(r.balance_due || 0),
      dueDateLabel: r.due_date
        ? new Date(r.due_date).toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: '2-digit' })
        : 'pendiente',
    }));

    const totalSum = targets.reduce((acc, item) => acc + item.balanceDue, 0);
    const previewList = targets
      .slice(0, 5)
      .map((t) => `• ${t.customerName} (*${t.invoiceNumber}*): ${fmtCop(t.balanceDue)}`)
      .join('\n');

    stagePendingOwnerAction(clientId, senderPhone, {
      type: 'send_cartera_reminders',
      summary: `Enviar recordatorios de cartera a ${targets.length} cliente(s) por ${fmtCop(totalSum)}`,
      payload: { businessName, targets },
    });

    return (
      `⚠️ *Confirmación Requerida (Ley 2300 · Modo Dueño)*\n\n` +
      `Se enviará recordatorio de pago por WhatsApp a *${targets.length}* cliente(s) (cartera por *${fmtCop(totalSum)}*):\n` +
      `${previewList}${targets.length > 5 ? `\n...y ${targets.length - 5} más.` : ''}\n\n` +
      `Responde *SÍ* para enviarlos ahora o *NO* para cancelar.`
    );
  },
};
