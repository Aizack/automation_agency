import { pool } from '../database/postgres';
import { createBoldPaymentLink, getBoldCredentials } from '../services/boldService';
import { getEffectiveTenantPlan } from '../services/subscriptionService';
import { stagePendingOwnerAction } from './ownerModeTools';

interface GenerarLinkBoldArgs {
  invoiceNumber?: string;
  monto?: number;
  descripcion?: string;
  enviarAlCliente?: boolean;
}

export const generarLinkBoldTool = {
  execute: async (
    args: GenerarLinkBoldArgs,
    clientId: string,
    senderPhone?: string,
    isVerifiedAdmin: boolean = false
  ): Promise<string> => {
    try {
      const creds = await getBoldCredentials(clientId);
      if (!creds || !creds.enabled) {
        return 'La pasarela de pagos Bold aún no está activada para esta tienda.';
      }

      const invoiceRef = String(args.invoiceNumber || '').trim();
      const cleanPhone = String(senderPhone || '').replace(/\D/g, '');
      const cleanLast10 = cleanPhone.length >= 10 ? cleanPhone.slice(-10) : cleanPhone;

      let resolvedInvoice: any = null;
      if (invoiceRef) {
        const invRes = await pool.query(
          `SELECT i.id, i.invoice_number, i.customer_name, i.customer_phone, i.total_amount, i.status,
                  GREATEST(0, i.total_amount - COALESCE((SELECT SUM(ii.paid_amount) FROM invoice_installments ii WHERE ii.invoice_id = i.id), 0))::numeric AS balance_due
           FROM invoices i
           WHERE i.client_id = $1
             AND COALESCE(i.document_type, 'FV') = 'FV'
             AND i.invoice_number NOT LIKE 'DS-%'
             AND LOWER(i.invoice_number) = LOWER($2)
           LIMIT 1`,
          [clientId, invoiceRef]
        );
        if (invRes.rows.length === 0) {
          return `No se encontró la factura ${invoiceRef} en este comercio.`;
        }
        resolvedInvoice = invRes.rows[0];
      }

      // Si quien escribe es cliente final, solo puede generar link para su propia factura pendiente
      if (!isVerifiedAdmin) {
        if (!resolvedInvoice) {
          return 'Para generar tu link de pago necesito el número exacto de tu factura pendiente.';
        }
        const invLast10 = String(resolvedInvoice.customer_phone || '').replace(/\D/g, '').slice(-10);
        if (!cleanLast10 || invLast10 !== cleanLast10) {
          return 'Por seguridad solo puedes generar enlaces de pago para facturas asociadas a tu número de WhatsApp.';
        }
        if (resolvedInvoice.status === 'paid' || resolvedInvoice.status === 'annulled' || resolvedInvoice.status === 'cancelled') {
          return `La factura ${resolvedInvoice.invoice_number} ya se encuentra en estado '${resolvedInvoice.status}'.`;
        }

        const pendingAmount = Math.round(Number(resolvedInvoice.balance_due || resolvedInvoice.total_amount || 0));
        if (pendingAmount < 1000) {
          return `El saldo pendiente de la factura ${resolvedInvoice.invoice_number} es menor al mínimo aceptado por Bold ($1.000 COP).`;
        }

        const link = await createBoldPaymentLink(clientId, {
          amount: pendingAmount,
          description: `Pago Factura ${resolvedInvoice.invoice_number}`,
          targetType: 'invoice',
          invoiceId: resolvedInvoice.id,
          referenceCode: resolvedInvoice.invoice_number,
        });

        const formatted = new Intl.NumberFormat('es-CO', {
          style: 'currency',
          currency: 'COP',
          minimumFractionDigits: 0,
        }).format(pendingAmount);

        return (
          `💳 *Enlace de Pago Bold — Factura ${resolvedInvoice.invoice_number}*\n\n` +
          `💰 Valor a pagar: *${formatted}*\n` +
          `🔗 Pagar aquí: ${link.payment_url}\n\n` +
          `Acepta PSE, Nequi, Bancolombia, Bre-B y tarjetas.`
        );
      }

      // Flujo Administrador Verificado (Modo Dueño: Crecimiento / Escala o Full Cortesía con confirmación SÍ/NO)
      const plan = await getEffectiveTenantPlan(clientId);
      if (!plan.features.owner_wa_advanced) {
        return '⚠️ La creación de links de cobro Bold desde Modo Dueño WhatsApp está disponible desde el plan Crecimiento.';
      }

      const amount = resolvedInvoice
        ? Math.round(Number(args.monto || resolvedInvoice.balance_due || resolvedInvoice.total_amount || 0))
        : Math.round(Number(args.monto || 0));

      if (!Number.isFinite(amount) || amount < 1000) {
        return 'Indica un monto válido igual o superior a $1.000 COP (o el número de una factura con saldo pendiente).';
      }

      const description =
        String(args.descripcion || '').trim() ||
        (resolvedInvoice ? `Cobro Factura ${resolvedInvoice.invoice_number}` : 'Cobro directo Frant ERP');

      const formattedAmt = new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        minimumFractionDigits: 0,
      }).format(amount);

      const willNotify = Boolean(args.enviarAlCliente && resolvedInvoice?.customer_phone);

      stagePendingOwnerAction(clientId, senderPhone || '', {
        type: 'bold_link',
        summary: `Generar link Bold por ${formattedAmt} (${description})`,
        payload: {
          amount,
          description,
          targetType: resolvedInvoice ? 'invoice' : 'custom',
          invoiceId: resolvedInvoice?.id || null,
          referenceCode: resolvedInvoice?.invoice_number || null,
          notifyCustomer: willNotify,
          customerPhone: resolvedInvoice?.customer_phone || null,
          customerName: resolvedInvoice?.customer_name || null,
        },
      });

      return (
        `⚠️ *Confirmación Requerida (Cobro Bold)*\n\n` +
        `• Monto: *${formattedAmt}*\n` +
        `• Concepto: ${description}\n` +
        (willNotify ? `• Destinatario: ${resolvedInvoice.customer_name} (+${resolvedInvoice.customer_phone})\n` : '') +
        `\nResponde *SÍ* para generar el enlace de pago o *NO* para cancelar.`
      );
    } catch (err: any) {
      console.error('[Tool GenerarLinkBold] Error:', err);
      return `Error generando link Bold: ${err?.message || 'Error desconocido'}`;
    }
  },
};
