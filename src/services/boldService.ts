import crypto from 'crypto';
import { pool } from '../database/postgres';
import { encryptToken, decryptToken } from './cryptoService';
import { logAudit } from './auditService';

const BOLD_LINK_API_URL = 'https://integrations.api.bold.co/online/link/v1';

export interface BoldCredentials {
  identityKey: string;
  secretKey: string;
  enabled: boolean;
  source: 'tenant_db' | 'platform_env';
}

export interface CreateBoldLinkInput {
  amount: number;
  description: string;
  targetType?: 'invoice' | 'installment' | 'subscription' | 'custom';
  invoiceId?: string | null;
  installmentId?: string | null;
  referenceCode?: string | null;
  callbackUrl?: string | null;
  expirationMinutes?: number;
}

function isUuid(val?: string | null): boolean {
  return typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
}

/**
 * Obtiene las credenciales de Bold para un tenant específico.
 * - Cada negocio usa exclusivamente sus propias llaves cifradas en `clients`.
 * - Las variables `BOLD_IDENTITY_KEY` / `BOLD_SECRET_KEY` del `.env` solo aplican
 *   para la cuenta propia de la plataforma (`admin` / `client_admin` / Diaz Lab).
 */
export async function getBoldCredentials(clientId: string): Promise<BoldCredentials | null> {
  const res = await pool.query(
    `SELECT bold_identity_key_enc, bold_secret_key_enc, bold_enabled
     FROM clients
     WHERE id = $1
     LIMIT 1`,
    [clientId]
  );

  const row = res.rows[0];
  if (row?.bold_identity_key_enc && row?.bold_secret_key_enc) {
    const identityKey = decryptToken(row.bold_identity_key_enc);
    const secretKey = decryptToken(row.bold_secret_key_enc);
    if (identityKey && secretKey) {
      return {
        identityKey,
        secretKey,
        enabled: Boolean(row.bold_enabled),
        source: 'tenant_db',
      };
    }
  }

  // Fallback exclusivo para la cuenta propia de la plataforma (Diaz Lab)
  if (clientId === 'admin' || clientId === 'client_admin') {
    const envIdentity = (process.env.BOLD_IDENTITY_KEY || '').trim();
    const envSecret = (process.env.BOLD_SECRET_KEY || '').trim();
    if (envIdentity && envSecret) {
      return {
        identityKey: envIdentity,
        secretKey: envSecret,
        enabled: true,
        source: 'platform_env',
      };
    }
  }

  return null;
}

/**
 * Guarda las credenciales de Bold cifradas (AES-256) para un tenant.
 */
export async function saveTenantBoldCredentials(
  clientId: string,
  identityKey: string,
  secretKey: string,
  enabled: boolean = true
): Promise<void> {
  const encIdentity = encryptToken(identityKey.trim());
  const encSecret = encryptToken(secretKey.trim());
  await pool.query(
    `UPDATE clients
     SET bold_identity_key_enc = $1,
         bold_secret_key_enc = $2,
         bold_enabled = $3
     WHERE id = $4`,
    [encIdentity, encSecret, Boolean(enabled), clientId]
  );
}

/**
 * Devuelve resumen seguro (sin exponer llaves secretas) de la configuración de Bold.
 */
export async function getBoldPublicConfig(clientId: string) {
  const creds = await getBoldCredentials(clientId);
  const baseUrl = (process.env.PUBLIC_APP_URL || 'https://frant.app').replace(/\/$/, '');
  if (!creds) {
    return {
      configured: false,
      enabled: false,
      source: null,
      maskedIdentityKey: null,
      webhookUrl: `${baseUrl}/api/webhooks/bold/${encodeURIComponent(clientId)}`,
    };
  }
  const masked =
    creds.identityKey.length > 10
      ? `${creds.identityKey.slice(0, 6)}...${creds.identityKey.slice(-4)}`
      : '***';
  return {
    configured: true,
    enabled: creds.enabled,
    source: creds.source,
    maskedIdentityKey: masked,
    webhookUrl:
      creds.source === 'platform_env'
        ? `${baseUrl}/api/webhooks/bold`
        : `${baseUrl}/api/webhooks/bold/${encodeURIComponent(clientId)}`,
  };
}

/**
 * Crea un Link de Pago cerrado en Bold (`POST https://integrations.api.bold.co/online/link/v1`)
 * y lo registra en `bold_payment_links` para conciliación automática vía webhook.
 */
export async function createBoldPaymentLink(clientId: string, input: CreateBoldLinkInput) {
  const creds = await getBoldCredentials(clientId);
  if (!creds || !creds.enabled) {
    throw new Error('Bold no está configurado o habilitado para esta tienda.');
  }

  const totalAmount = Math.round(Number(input.amount));
  if (!Number.isFinite(totalAmount) || totalAmount < 1000) {
    throw new Error('El monto para un Link de Pago Bold debe ser al menos $1.000 COP.');
  }

  const cleanDesc = String(input.description || 'Pago Frant ERP').trim().slice(0, 100);
  const expMinutes = Math.max(10, Math.min(43200, Number(input.expirationMinutes || 1440)));
  // Bold espera expiration_date en nanosegundos Unix (entero de 64 bits sin pérdida de precisión float64)
  const expirationNs = BigInt(Date.now() + expMinutes * 60 * 1000) * BigInt(1_000_000);

  const payload: Record<string, any> = {
    amount_type: 'CLOSE',
    amount: {
      currency: 'COP',
      total_amount: totalAmount,
      tip_amount: 0,
    },
    description: cleanDesc,
    expiration_date: '__EXPIRATION_NS__',
  };

  if (input.callbackUrl) {
    payload.callback_url = input.callbackUrl;
  }

  const rawRequestBody = JSON.stringify(payload).replace('"__EXPIRATION_NS__"', expirationNs.toString());

  const response = await fetch(BOLD_LINK_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `x-api-key ${creds.identityKey}`,
    },
    body: rawRequestBody,
  });

  const rawText = await response.text();
  let json: any = null;
  try {
    json = rawText ? JSON.parse(rawText) : null;
  } catch {
    json = null;
  }

  if (!response.ok || !json?.payload?.payment_link || !json?.payload?.url) {
    const errMsg =
      json?.errors?.[0]?.message ||
      json?.message ||
      `Bold API error (${response.status}): ${rawText.slice(0, 200)}`;
    throw new Error(errMsg);
  }

  const boldLinkId = String(json.payload.payment_link);
  const paymentUrl = String(json.payload.url);

  const ins = await pool.query(
    `INSERT INTO bold_payment_links (
       client_id, bold_link_id, payment_url, target_type,
       invoice_id, installment_id, reference_code,
       amount, currency, description, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'COP', $9, 'ACTIVE')
     RETURNING *`,
    [
      clientId,
      boldLinkId,
      paymentUrl,
      input.targetType || 'custom',
      isUuid(input.invoiceId) ? input.invoiceId : null,
      isUuid(input.installmentId) ? input.installmentId : null,
      input.referenceCode || boldLinkId,
      totalAmount,
      cleanDesc,
    ]
  );

  return ins.rows[0];
}

/**
 * Valida la firma criptográfica `x-bold-signature` (HMAC-SHA256 en tiempo constante).
 * Soporta tanto firma sobre el rawBody directo como sobre base64(rawBody) según doc Bold.
 */
export function verifyBoldWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secretKey: string
): boolean {
  if (!signatureHeader || !secretKey || !rawBody || rawBody.length === 0) return false;
  const sig = signatureHeader.trim().toLowerCase();

  const candidates = [
    crypto.createHmac('sha256', secretKey).update(rawBody.toString('base64'), 'utf8').digest('hex'),
    crypto.createHmac('sha256', secretKey).update(rawBody).digest('hex'),
  ];

  for (const expected of candidates) {
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected.toLowerCase(), 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

function mapBoldPaymentMethod(raw?: string | null): string {
  const m = String(raw || '').toLowerCase();
  if (m.includes('pse') || m.includes('nequi') || m.includes('bancolombia') || m.includes('daviplata') || m.includes('bre')) {
    return 'transferencia';
  }
  if (m.includes('debit')) return 'tarjeta_debito';
  if (m.includes('credit') || m.includes('card')) return 'tarjeta_credito';
  return 'transferencia';
}

/**
 * Procesa eventos Webhook de Bold (`SALE_APPROVED`, `SALE_REJECTED`, `VOID_APPROVED`)
 * con verificación criptográfica estricta e idempotencia transaccional.
 */
export async function processBoldWebhookEvent(params: {
  clientIdHint?: string;
  rawBody: Buffer;
  body: any;
  signatureHeader?: string;
}) {
  const { clientIdHint, rawBody, body, signatureHeader } = params;
  const eventType = String(body?.type || '').toUpperCase();
  const data = body?.data || {};
  const boldLinkId = String(
    data?.metadata?.reference ||
      data?.payment_link ||
      data?.link_id ||
      body?.subject ||
      ''
  ).trim();
  const transactionId = String(data?.payment_id || body?.id || '').trim();

  // Localizar link registrado en BD (si existe) para saber a qué tenant pertenece
  let linkRow: any = null;
  if (boldLinkId) {
    const linkRes = await pool.query(
      `SELECT * FROM bold_payment_links WHERE bold_link_id = $1 OR reference_code = $1 LIMIT 1`,
      [boldLinkId]
    );
    linkRow = linkRes.rows[0] || null;
  }

  const resolvedClientId = linkRow?.client_id || clientIdHint || 'admin';
  const creds = await getBoldCredentials(resolvedClientId);
  if (!creds) {
    throw new Error(`No hay credenciales Bold configuradas para validar webhook (${resolvedClientId}).`);
  }

  const validSig = verifyBoldWebhookSignature(rawBody, signatureHeader, creds.secretKey);
  if (!validSig) {
    throw new Error('Firma x-bold-signature inválida.');
  }

  if (!linkRow) {
    // Evento legítimo firmado por Bold, pero no asociado a un link creado desde Frant ERP
    await logAudit({
      clientId: resolvedClientId,
      userId: null,
      userName: 'Bold Webhook',
      userRole: 'system',
      action: `BOLD_WEBHOOK_${eventType || 'EVENT'}`,
      module: 'Facturación',
      entityType: 'bold_payment',
      entityId: transactionId || boldLinkId || 'unknown',
      description: `Evento Bold verificado (${eventType}) sin link asociado en Frant ERP.`,
      details: { eventType, boldLinkId, transactionId },
    });
    return { ok: true, reconciled: false, eventType };
  }

  // Idempotencia: si ya estaba pagado, no duplicar conciliación
  if (linkRow.status === 'PAID' && eventType === 'SALE_APPROVED') {
    return { ok: true, reconciled: true, alreadyProcessed: true, linkId: linkRow.bold_link_id };
  }

  if (eventType === 'SALE_APPROVED') {
    const mappedMethod = mapBoldPaymentMethod(data?.payment_method);
    const dbClient = await pool.connect();
    try {
      await dbClient.query('BEGIN');

      await dbClient.query(
        `UPDATE bold_payment_links
         SET status = 'PAID',
             bold_transaction_id = $1,
             payment_method_used = $2,
             webhook_payload = $3::jsonb,
             paid_at = NOW()
         WHERE id = $4`,
        [transactionId || null, mappedMethod, JSON.stringify(body), linkRow.id]
      );

      if (linkRow.installment_id && isUuid(linkRow.installment_id)) {
        await dbClient.query(
          `UPDATE invoice_installments
           SET status = 'paid',
               paid_amount = amount,
               paid_at = NOW(),
               payment_method = $1
           WHERE id = $2`,
          [mappedMethod, linkRow.installment_id]
        );

        if (linkRow.invoice_id && isUuid(linkRow.invoice_id)) {
          const pendRes = await dbClient.query(
            `SELECT COUNT(*)::int AS cnt
             FROM invoice_installments
             WHERE invoice_id = $1 AND status != 'paid'`,
            [linkRow.invoice_id]
          );
          if (Number(pendRes.rows[0]?.cnt || 0) === 0) {
            await dbClient.query(
              `UPDATE invoices SET status = 'paid', updated_at = NOW() WHERE id = $1 AND client_id = $2`,
              [linkRow.invoice_id, resolvedClientId]
            );
          }
        }
      } else if (linkRow.invoice_id && isUuid(linkRow.invoice_id)) {
        await dbClient.query(
          `UPDATE invoices
           SET status = 'paid',
               payment_method = $1,
               updated_at = NOW()
           WHERE id = $2 AND client_id = $3`,
          [mappedMethod, linkRow.invoice_id, resolvedClientId]
        );
        await dbClient.query(
          `UPDATE invoice_installments
           SET status = 'paid',
               paid_amount = amount,
               paid_at = NOW(),
               payment_method = $1
           WHERE invoice_id = $2 AND status NOT IN ('paid', 'cancelled')`,
          [mappedMethod, linkRow.invoice_id]
        );
      }

      await dbClient.query('COMMIT');
    } catch (err) {
      await dbClient.query('ROLLBACK');
      throw err;
    } finally {
      dbClient.release();
    }

    await logAudit({
      clientId: resolvedClientId,
      userId: null,
      userName: 'Bold Webhook',
      userRole: 'system',
      action: 'BOLD_PAYMENT_APPROVED',
      module: 'Facturación',
      entityType: linkRow.invoice_id ? 'invoice' : 'bold_payment',
      entityId: String(linkRow.invoice_id || linkRow.id),
      description: `Pago Bold aprobado automáticamente ($${Number(linkRow.amount).toLocaleString('es-CO')} COP, Link ${linkRow.bold_link_id}, Tx ${transactionId}).`,
      details: {
        bold_link_id: linkRow.bold_link_id,
        bold_transaction_id: transactionId,
        payment_method: mappedMethod,
        invoice_id: linkRow.invoice_id,
        installment_id: linkRow.installment_id,
      },
    });

    // Activar o renovar suscripción / add-on SaaS cuando el link corresponde a 'subscription'
    if (linkRow.target_type === 'subscription') {
      const { applyApprovedSubscriptionPayment } = await import('./subscriptionService');
      await applyApprovedSubscriptionPayment({
        referenceCode: linkRow.reference_code || linkRow.bold_link_id,
        gateway: 'bold',
        transactionId: transactionId || null,
        rawPayload: body,
      });
    } else if (linkRow.invoice_id && isUuid(linkRow.invoice_id)) {
      // Asiento contable automático por recaudo Bold (111505 Pasarelas por conciliar, Evento #1 o #2)
      try {
        const { recordInstallmentPaymentEntry, recordInvoiceAccountingEntry } = await import('./accountingAutomationService');
        const hasInvEntry = await pool.query(
          `SELECT id FROM accounting_entries WHERE client_id = $1 AND source_type = 'invoice' AND source_id = $2 AND status = 'posted' LIMIT 1`,
          [resolvedClientId, linkRow.invoice_id]
        );
        if (linkRow.installment_id || hasInvEntry.rows.length > 0) {
          await recordInstallmentPaymentEntry({
            clientId: resolvedClientId,
            invoiceId: linkRow.invoice_id,
            sourceId: String(linkRow.id),
            amount: Number(linkRow.amount || 0),
            paymentMethod: 'bold',
            createdBy: 'Bold Webhook',
          });
        } else {
          await recordInvoiceAccountingEntry(linkRow.invoice_id, resolvedClientId, 'Bold Webhook');
        }
      } catch (accErr: any) {
        console.warn('[Accounting Hook Bold]:', accErr?.message || accErr);
      }

      // Notificación proactiva por WhatsApp al cliente final ($0 IA)
      try {
        const invInfo = await pool.query(
          `SELECT invoice_number, customer_name, customer_phone FROM invoices WHERE id = $1 AND client_id = $2 LIMIT 1`,
          [linkRow.invoice_id, resolvedClientId]
        );
        const custPhone = invInfo.rows[0]?.customer_phone;
        if (custPhone) {
          const { MetaWhatsAppService } = await import('./metaWhatsAppService');
          await MetaWhatsAppService.dispatchTenantMessage(resolvedClientId, custPhone, {
            text:
              `✅ *¡Pago Confirmado por Bold!*\n\n` +
              `Hola *${invInfo.rows[0].customer_name || 'cliente'}*, recibimos tu pago por *$${Number(linkRow.amount).toLocaleString('es-CO')} COP* para la factura *#${invInfo.rows[0].invoice_number}*.\n` +
              `¡Gracias por tu compra!`,
          });
        }
      } catch {}
    }

    return { ok: true, reconciled: true, eventType, linkId: linkRow.bold_link_id };
  }

  if (eventType === 'SALE_REJECTED' || eventType === 'VOID_APPROVED') {
    const nextStatus = eventType === 'VOID_APPROVED' ? 'CANCELLED' : 'REJECTED';
    await pool.query(
      `UPDATE bold_payment_links
       SET status = $1,
           bold_transaction_id = COALESCE($2, bold_transaction_id),
           webhook_payload = $3::jsonb
       WHERE id = $4`,
      [nextStatus, transactionId || null, JSON.stringify(body), linkRow.id]
    );
  }

  return { ok: true, reconciled: false, eventType, linkId: linkRow.bold_link_id };
}
