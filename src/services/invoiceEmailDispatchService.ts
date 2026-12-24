import { pool } from '../database/postgres';
import { sendEmailForClient } from './emailService';

export interface InvoiceEmailItemRow {
  product_name?: string | null;
  quantity?: number | string | null;
  price?: number | string | null;
  product_type?: string | null;
  lens_design?: string | null;
  lens_material?: string | null;
}

export interface InvoiceEmailInstallmentRow {
  installment_number: number;
  amount: number | string;
  paid_amount?: number | string | null;
  status: string;
  due_date?: string | Date | null;
}

export interface InvoiceEmailStoreRow {
  name?: string | null;
  nit?: string | null;
  address?: string | null;
  phone_number?: string | null;
  email?: string | null;
  logo_url?: string | null;
  invoice_footer?: string | null;
  gmail_account_email?: string | null;
  has_gmail?: boolean;
}

export interface InvoiceEmailRecord {
  id: string;
  invoice_number: string;
  customer_name?: string | null;
  customer_document?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  total_amount?: number | string | null;
  payment_method?: string | null;
  status?: string | null;
  due_date?: string | Date | null;
  created_at?: string | Date | null;
  cufe?: string | null;
  external_pdf_url?: string | null;
  external_xml_url?: string | null;
}

function formatCop(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value);
}

/**
 * Construye el HTML y versión de texto plano de una factura (incluyendo enlaces PDF/XML DIAN si existen).
 */
export function buildInvoiceEmailContent(
  invoice: InvoiceEmailRecord,
  items: InvoiceEmailItemRow[],
  store: InvoiceEmailStoreRow,
  recipientEmail: string,
  installments: InvoiceEmailInstallmentRow[] = []
) {
  const storeName = store.name || 'Nuestra Tienda';
  const totalAmountNum = parseFloat(String(invoice.total_amount || 0));
  const isFinanced =
    ['credito', 'crédito', 'cuotas'].includes(String(invoice.payment_method || '').toLowerCase()) ||
    installments.length > 0;

  let totalPaidNum = 0;
  if (installments.length > 0) {
    totalPaidNum = installments.reduce((acc, inst) => acc + parseFloat(String(inst.paid_amount || 0)), 0);
  } else if (invoice.status === 'paid') {
    totalPaidNum = totalAmountNum;
  }
  const balanceDueNum = Math.max(0, totalAmountNum - totalPaidNum);

  const formattedTotal = formatCop(totalAmountNum);
  const formattedPaid = formatCop(totalPaidNum);
  const formattedBalance = formatCop(balanceDueNum);

  const nextPendingInst = installments.find((inst) => inst.status === 'pending' && inst.installment_number > 0);
  const nextDueDateFormatted = nextPendingInst?.due_date
    ? new Date(nextPendingInst.due_date).toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' })
    : invoice.due_date
      ? new Date(invoice.due_date).toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' })
      : null;

  const formattedDate = new Date(invoice.created_at || Date.now()).toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const itemsRowsHtml = (items || [])
    .map(
      (item) => `
    <tr style="border-bottom: 1px solid #E2DFD7;">
      <td style="padding: 12px 8px; font-size: 13px; color: #161616;">
        <strong>${item.product_name || 'Producto'}</strong>
        ${item.lens_design || item.lens_material ? `<br><span style="font-size: 11px; color: #6B6862;">${[item.lens_design, item.lens_material].filter(Boolean).join(' • ')}</span>` : ''}
      </td>
      <td style="padding: 12px 8px; font-size: 13px; text-align: center; color: #161616;">${item.quantity}</td>
      <td style="padding: 12px 8px; font-size: 13px; text-align: right; color: #161616; font-family: monospace;">${formatCop(parseFloat(String(item.price || 0)))}</td>
      <td style="padding: 12px 8px; font-size: 13px; text-align: right; color: #161616; font-family: monospace; font-weight: bold;">${formatCop(parseFloat(String(item.price || 0)) * (Number(item.quantity) || 1))}</td>
    </tr>
  `
    )
    .join('');

  const html = `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8">
    <title>Factura #${invoice.invoice_number}</title>
  </head>
  <body style="margin: 0; padding: 20px; background-color: #FAF8F5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #161616;">
    <div style="max-width: 620px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E2DFD7; padding: 32px; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
      
      <!-- Header -->
      <table style="width: 100%; border-bottom: 2px solid #161616; padding-bottom: 20px; margin-bottom: 24px;">
        <tr>
          <td style="vertical-align: top;">
            <h1 style="margin: 0; font-size: 22px; font-weight: 700; color: #161616; font-family: Georgia, serif;">${storeName}</h1>
            ${store.nit ? `<p style="margin: 3px 0 0; font-size: 12px; color: #6B6862;">NIT / CC: ${store.nit}</p>` : ''}
            ${store.address ? `<p style="margin: 2px 0 0; font-size: 12px; color: #6B6862;">${store.address}</p>` : ''}
            ${store.phone_number ? `<p style="margin: 2px 0 0; font-size: 12px; color: #6B6862;">Tel: ${store.phone_number}</p>` : ''}
          </td>
          <td style="text-align: right; vertical-align: top;">
            <div style="display: inline-block; background: #FAF8F5; border: 1px solid #E2DFD7; padding: 8px 14px; text-align: right;">
              <span style="display: block; font-size: 10px; font-weight: bold; text-transform: uppercase; color: #D9381E; letter-spacing: 0.1em;">Comprobante de Venta</span>
              <span style="font-size: 18px; font-weight: bold; color: #161616; font-family: monospace;">#${invoice.invoice_number}</span>
            </div>
            <p style="margin: 6px 0 0; font-size: 11px; color: #6B6862;">Fecha: ${formattedDate}</p>
          </td>
        </tr>
      </table>

      <!-- Cliente & Estado -->
      <table style="width: 100%; background: #FAF8F5; border: 1px solid #E2DFD7; padding: 14px; margin-bottom: 24px;">
        <tr>
          <td style="width: 60%; vertical-align: top;">
            <span style="font-size: 10px; font-weight: bold; text-transform: uppercase; color: #6B6862; letter-spacing: 0.05em; display: block; margin-bottom: 4px;">Facturado a:</span>
            <strong style="font-size: 15px; color: #161616;">${invoice.customer_name || 'Consumidor Final'}</strong>
            ${invoice.customer_document ? `<div style="font-size: 12px; color: #6B6862; margin-top: 2px;">Doc: ${invoice.customer_document}</div>` : ''}
            ${invoice.customer_phone ? `<div style="font-size: 12px; color: #6B6862; margin-top: 2px;">Tel: ${invoice.customer_phone}</div>` : ''}
            <div style="font-size: 12px; color: #6B6862; margin-top: 2px;">Email: ${recipientEmail}</div>
          </td>
          <td style="text-align: right; vertical-align: top;">
            <span style="font-size: 10px; font-weight: bold; text-transform: uppercase; color: #6B6862; letter-spacing: 0.05em; display: block; margin-bottom: 4px;">Estado de Pago:</span>
            <span style="display: inline-block; background: ${invoice.status === 'paid' ? '#E6F4EA' : '#FEF7E0'}; color: ${invoice.status === 'paid' ? '#1E4620' : '#7A5A00'}; border: 1px solid ${invoice.status === 'paid' ? '#A8DADC' : '#FEEFC3'}; font-size: 11px; font-weight: bold; padding: 3px 8px; text-transform: uppercase; font-family: monospace;">
              ${invoice.status === 'paid' ? 'PAGADO' : 'PENDIENTE'}
            </span>
            ${invoice.payment_method ? `<div style="font-size: 11px; color: #6B6862; margin-top: 6px; text-transform: uppercase;">Método: ${invoice.payment_method}</div>` : ''}
          </td>
        </tr>
      </table>

      ${
        isFinanced
          ? `
      <!-- Resumen Financiero de Cuotas / Abonos -->
      <div style="background: #FAF8F5; border: 2px solid #161616; padding: 18px 20px; margin-bottom: 24px;">
        <div style="font-size: 11px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; color: #D9381E; margin-bottom: 12px; border-bottom: 1px solid #E2DFD7; padding-bottom: 6px;">
          Desglose de Pago & Saldo Restante
        </div>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 6px 0; font-size: 13px; color: #6B6862;">Valor Total de la Factura:</td>
            <td style="padding: 6px 0; font-size: 14px; font-weight: bold; color: #161616; text-align: right; font-family: monospace;">${formattedTotal}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; font-size: 13px; color: #1E4620;">Abono Recibido / Pagado a la Fecha:</td>
            <td style="padding: 6px 0; font-size: 14px; font-weight: bold; color: #1E4620; text-align: right; font-family: monospace;">+ ${formattedPaid}</td>
          </tr>
          <tr style="border-top: 1px dashed #E2DFD7;">
            <td style="padding: 8px 0; font-size: 14px; font-weight: bold; color: ${balanceDueNum > 0 ? '#C5221F' : '#1E4620'};">Saldo Restante por Pagar:</td>
            <td style="padding: 8px 0; font-size: 16px; font-weight: bold; color: ${balanceDueNum > 0 ? '#C5221F' : '#1E4620'}; text-align: right; font-family: monospace;">${formattedBalance}</td>
          </tr>
          ${
            nextDueDateFormatted && balanceDueNum > 0
              ? `
          <tr>
            <td colspan="2" style="padding-top: 8px; font-size: 11px; color: #6B6862;">
              * Próximo vencimiento de cuota: <strong style="color: #161616;">${nextDueDateFormatted}</strong>
            </td>
          </tr>
          `
              : ''
          }
        </table>
      </div>
      `
          : ''
      }

      <!-- Detalle de Items -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
        <thead>
          <tr style="border-bottom: 2px solid #161616; background: #FAF8F5;">
            <th style="padding: 10px 8px; text-align: left; font-size: 11px; text-transform: uppercase; color: #6B6862; letter-spacing: 0.05em;">Descripción</th>
            <th style="padding: 10px 8px; text-align: center; font-size: 11px; text-transform: uppercase; color: #6B6862; letter-spacing: 0.05em; width: 50px;">Cant.</th>
            <th style="padding: 10px 8px; text-align: right; font-size: 11px; text-transform: uppercase; color: #6B6862; letter-spacing: 0.05em; width: 100px;">Unitario</th>
            <th style="padding: 10px 8px; text-align: right; font-size: 11px; text-transform: uppercase; color: #6B6862; letter-spacing: 0.05em; width: 110px;">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          ${itemsRowsHtml}
        </tbody>
      </table>

      <!-- Totales -->
      <table style="width: 100%; margin-bottom: 28px;">
        <tr>
          <td style="width: 50%; vertical-align: bottom; font-size: 11px; color: #6B6862;">
            ${store.invoice_footer || '¡Gracias por su compra y confianza!'}
          </td>
          <td style="width: 50%; text-align: right;">
            <table style="width: 100%; border-collapse: collapse;">
              <tr style="border-top: 2px solid #161616;">
                <td style="padding: 10px 0; font-size: 14px; font-weight: bold; color: #161616;">TOTAL:</td>
                <td style="padding: 10px 0; font-size: 18px; font-weight: bold; color: #D9381E; font-family: monospace; text-align: right;">${formattedTotal}</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>

      ${
        invoice.cufe || invoice.external_pdf_url || invoice.external_xml_url
          ? `
      <!-- Validación Electrónica DIAN (PDF & XML) -->
      <div style="background: #F6F4EE; border: 1px solid #E2DFD7; padding: 14px 16px; margin-bottom: 20px; font-size: 12px;">
        <div style="font-size: 10px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.08em; color: #14532D; margin-bottom: 6px;">
          Documento Electrónico Validado (DIAN)
        </div>
        ${invoice.cufe ? `<div style="font-family: monospace; font-size: 11px; color: #4B4843; word-break: break-all; margin-bottom: 8px;"><strong>CUFE:</strong> ${invoice.cufe}</div>` : ''}
        <div>
          ${invoice.external_pdf_url ? `<a href="${invoice.external_pdf_url}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 6px 12px; background: #161616; color: #FFFFFF; text-decoration: none; font-weight: bold; font-size: 11px; margin-right: 8px;">Descargar PDF DIAN</a>` : ''}
          ${invoice.external_xml_url ? `<a href="${invoice.external_xml_url}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 6px 12px; background: #D9381E; color: #FFFFFF; text-decoration: none; font-weight: bold; font-size: 11px;">Descargar XML DIAN</a>` : ''}
        </div>
      </div>
      `
          : ''
      }

      <!-- Footer -->
      <div style="border-top: 1px solid #E2DFD7; padding-top: 14px; text-align: center; font-size: 10px; color: #9E9B95;">
        Comprobante electrónico emitido por la plataforma Frant ERP • ${storeName}
      </div>
    </div>
  </body>
  </html>
  `;

  const subject = `Factura #${invoice.invoice_number} - ${storeName}`;
  const itemsText = (items || [])
    .map(
      (it) =>
        `• ${it.product_name || 'Producto'} (x${it.quantity}): ${formatCop(parseFloat(String(it.price || 0)) * (Number(it.quantity) || 1))}`
    )
    .join('\n');
  const dianLinksText = [
    invoice.cufe ? `CUFE: ${invoice.cufe}` : '',
    invoice.external_pdf_url ? `PDF DIAN: ${invoice.external_pdf_url}` : '',
    invoice.external_xml_url ? `XML DIAN: ${invoice.external_xml_url}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const text = `Comprobante de Venta - ${storeName}\nFactura #${invoice.invoice_number}\nFecha: ${formattedDate}\n\nCliente: ${invoice.customer_name || 'Consumidor Final'}\nEstado: ${invoice.status === 'paid' ? 'PAGADO' : 'PENDIENTE'}${invoice.payment_method ? ` | Método: ${invoice.payment_method}` : ''}\n\nDETALLE DE PRODUCTOS:\n${itemsText || 'Sin items'}\n\nTOTAL: ${formattedTotal}${dianLinksText ? `\n\n${dianLinksText}` : ''}\n\n${store.invoice_footer || '¡Gracias por su compra y confianza!'}\nComprobante electrónico emitido por la plataforma Frant ERP • ${storeName}`;

  return { html, subject, text, formattedTotal, formattedDate, storeName };
}

/**
 * Carga en paralelo ítems, cuotas y datos fiscales/correo de la tienda para despachar factura.
 */
export async function loadInvoiceEmailContext(
  clientId: string,
  invoiceId: string
): Promise<{
  items: InvoiceEmailItemRow[];
  installments: InvoiceEmailInstallmentRow[];
  store: InvoiceEmailStoreRow;
}> {
  const [itemsRes, instRes, clientRes] = await Promise.all([
    pool.query(
      `SELECT ii.product_name, ii.quantity, ii.price, ii.product_type, ii.lens_design, ii.lens_material
       FROM invoice_items ii WHERE ii.invoice_id = $1`,
      [invoiceId]
    ),
    pool.query(
      `SELECT installment_number, amount, paid_amount, status, due_date
       FROM invoice_installments WHERE invoice_id = $1 ORDER BY installment_number ASC`,
      [invoiceId]
    ),
    pool.query(
      `SELECT name, nit, address, phone_number, email, logo_url, invoice_footer, gmail_account_email,
              (gmail_refresh_token IS NOT NULL AND gmail_refresh_token != '') as has_gmail
       FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    ),
  ]);

  return {
    items: itemsRes.rows as InvoiceEmailItemRow[],
    installments: instRes.rows as InvoiceEmailInstallmentRow[],
    store: (clientRes.rows[0] || {}) as InvoiceEmailStoreRow,
  };
}

/**
 * Despacha el correo de la factura usando `sendEmailForClient` y registra el resultado en `invoice_email_logs`.
 */
export async function dispatchAndLogInvoiceEmail(params: {
  clientId: string;
  invoiceId: string;
  invoice: InvoiceEmailRecord;
  recipientEmail: string;
  customSubject?: string;
}): Promise<{
  success: boolean;
  channel?: string;
  sender?: string;
  messageId?: string;
  error?: string;
}> {
  const { clientId, invoiceId, invoice, recipientEmail, customSubject } = params;
  const ctx = await loadInvoiceEmailContext(clientId, invoiceId);
  const emailContent = buildInvoiceEmailContent(invoice, ctx.items, ctx.store, recipientEmail, ctx.installments);
  const finalSubject = customSubject || emailContent.subject;

  const result = await sendEmailForClient(clientId, {
    to: recipientEmail,
    subject: finalSubject,
    html: emailContent.html,
    text: emailContent.text,
  });

  const senderAddr = result.sender || ctx.store.gmail_account_email || '';
  const channelName = result.channel || 'system';

  await pool
    .query(
      `INSERT INTO invoice_email_logs (client_id, invoice_id, recipient_email, sender_email, channel, subject, status, message_id, error_message)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        clientId,
        invoiceId,
        recipientEmail,
        senderAddr,
        channelName,
        finalSubject,
        result.success ? 'sent' : 'error',
        result.messageId || null,
        result.success ? null : result.error || 'Error desconocido',
      ]
    )
    .catch((logErr: unknown) => {
      console.warn('[Invoice Email Log]:', logErr instanceof Error ? logErr.message : String(logErr));
    });

  return {
    success: Boolean(result.success),
    channel: result.channel,
    sender: ctx.store.gmail_account_email || result.sender,
    messageId: result.messageId,
    error: result.error,
  };
}
