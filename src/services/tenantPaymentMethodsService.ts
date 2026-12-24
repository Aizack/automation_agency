import { pool } from '../database/postgres';
import { normalizePhoneDigits } from './humanTakeoverContextService';

export interface TenantWaPaymentConfig {
  waPaymentKey: string;
  waPaymentLink: string;
  waPaymentQrUrl: string;
  waPaymentNotes: string;
  bankAccounts: Array<{
    id: string;
    bankName: string;
    accountType: string;
    accountNumber: string;
    accountHolder: string;
  }>;
  boldEnabled: boolean;
}

export interface QueuedCustomerMedia {
  url: string;
  caption: string;
  createdAt: number;
}

let waPaymentColsReady = false;
const pendingCustomerImages = new Map<string, QueuedCustomerMedia[]>();

export async function ensureWaPaymentColumns(): Promise<void> {
  if (waPaymentColsReady) return;
  await pool.query(`
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_payment_key VARCHAR(180);
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_payment_qr_url TEXT;
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_payment_link TEXT;
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_payment_notes TEXT;
  `);
  waPaymentColsReady = true;
}

export function resolvePublicMediaUrl(rawUrl?: string | null): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  const baseUrl = (process.env.APP_URL || 'https://frant.app').replace(/\/$/, '');
  return `${baseUrl}${clean.startsWith('/') ? '' : '/'}${clean}`;
}

export function queueWaCustomerImage(
  clientId: string,
  customerPhone: string,
  rawUrl: string,
  caption: string
): void {
  const publicUrl = resolvePublicMediaUrl(rawUrl);
  const phoneKey = normalizePhoneDigits(customerPhone);
  if (!clientId || !phoneKey || !publicUrl) return;
  const key = `${clientId}:${phoneKey}`;
  const current = pendingCustomerImages.get(key) || [];
  current.push({ url: publicUrl, caption, createdAt: Date.now() });
  pendingCustomerImages.set(key, current);
}

export function consumeWaCustomerImages(
  clientId: string,
  customerPhone: string
): QueuedCustomerMedia[] {
  const phoneKey = normalizePhoneDigits(customerPhone);
  if (!clientId || !phoneKey) return [];
  const key = `${clientId}:${phoneKey}`;
  const list = pendingCustomerImages.get(key) || [];
  pendingCustomerImages.delete(key);
  const now = Date.now();
  return list.filter((item) => now - item.createdAt < 120_000);
}

export async function getTenantWaPaymentConfig(clientId: string): Promise<TenantWaPaymentConfig> {
  await ensureWaPaymentColumns();
  const [clientRes, accountsRes] = await Promise.all([
    pool.query(
      `SELECT wa_payment_key, wa_payment_qr_url, wa_payment_link, wa_payment_notes, COALESCE(bold_enabled, FALSE) AS bold_enabled
       FROM clients
       WHERE id = $1
       LIMIT 1`,
      [clientId]
    ),
    pool.query(
      `SELECT id, bank_name, account_type, account_number, account_holder
       FROM business_bank_accounts
       WHERE client_id = $1 AND is_active = true
       ORDER BY bank_name ASC`,
      [clientId]
    ).catch(() => ({ rows: [] as any[] })),
  ]);

  const row = clientRes.rows[0] || {};
  return {
    waPaymentKey: String(row.wa_payment_key || '').trim(),
    waPaymentLink: String(row.wa_payment_link || '').trim(),
    waPaymentQrUrl: String(row.wa_payment_qr_url || '').trim(),
    waPaymentNotes: String(row.wa_payment_notes || '').trim(),
    boldEnabled: Boolean(row.bold_enabled),
    bankAccounts: accountsRes.rows.map((acc) => ({
      id: String(acc.id),
      bankName: String(acc.bank_name || ''),
      accountType: String(acc.account_type || ''),
      accountNumber: String(acc.account_number || ''),
      accountHolder: String(acc.account_holder || ''),
    })),
  };
}

export async function saveTenantWaPaymentConfig(
  clientId: string,
  payload: {
    waPaymentKey?: string | null;
    waPaymentLink?: string | null;
    waPaymentQrUrl?: string | null;
    waPaymentNotes?: string | null;
  }
): Promise<TenantWaPaymentConfig> {
  await ensureWaPaymentColumns();

  const cleanKey = payload.waPaymentKey !== undefined ? String(payload.waPaymentKey || '').trim().slice(0, 180) : undefined;
  const cleanLink = payload.waPaymentLink !== undefined ? String(payload.waPaymentLink || '').trim() : undefined;
  const cleanQr = payload.waPaymentQrUrl !== undefined ? String(payload.waPaymentQrUrl || '').trim() : undefined;
  const cleanNotes = payload.waPaymentNotes !== undefined ? String(payload.waPaymentNotes || '').trim() : undefined;

  if (cleanLink && !/^https?:\/\//i.test(cleanLink)) {
    throw new Error('El enlace externo de pago debe iniciar por https:// o http://');
  }

  await pool.query(
    `UPDATE clients
     SET wa_payment_key = COALESCE($2, wa_payment_key),
         wa_payment_link = COALESCE($3, wa_payment_link),
         wa_payment_qr_url = COALESCE($4, wa_payment_qr_url),
         wa_payment_notes = COALESCE($5, wa_payment_notes)
     WHERE id = $1`,
    [
      clientId,
      cleanKey === undefined ? null : cleanKey,
      cleanLink === undefined ? null : cleanLink,
      cleanQr === undefined ? null : cleanQr,
      cleanNotes === undefined ? null : cleanNotes,
    ]
  );

  return getTenantWaPaymentConfig(clientId);
}

/**
 * Construye el texto completo de medios de cobro elegidos libremente por el comercio
 * (Llave Bre-B / BanRep, Link externo libre, Cuentas Bancarias y/o QR).
 */
export async function buildCustomerPaymentSummary(params: {
  clientId: string;
  clientName: string;
  customerPhone?: string;
  queueQrIfPresent?: boolean;
}): Promise<{ text: string; qrImageUrl: string; hasCustomMethods: boolean }> {
  const cfg = await getTenantWaPaymentConfig(params.clientId);
  const lines: string[] = [];

  if (cfg.waPaymentKey) {
    lines.push(`🔑 *Llave Bre-B / BanRep / Transferencia:* \`${cfg.waPaymentKey}\``);
  }

  if (cfg.waPaymentLink) {
    lines.push(`🔗 *Link de pago en línea:* ${cfg.waPaymentLink}`);
  }

  if (cfg.bankAccounts.length > 0) {
    lines.push('');
    lines.push('🏦 *Cuentas bancarias disponibles:*');
    for (const acc of cfg.bankAccounts) {
      const holder = acc.accountHolder ? ` · Titular: ${acc.accountHolder}` : '';
      lines.push(`• *${acc.bankName}* (${acc.accountType}): \`${acc.accountNumber}\`${holder}`);
    }
  }

  const publicQrUrl = resolvePublicMediaUrl(cfg.waPaymentQrUrl);
  if (publicQrUrl) {
    lines.push('');
    lines.push('📲 *Código QR de pago:* Te envío la imagen del QR aquí abajo para que lo escanees desde tu app bancaria o billetera.');
    if (params.queueQrIfPresent && params.customerPhone) {
      queueWaCustomerImage(
        params.clientId,
        params.customerPhone,
        publicQrUrl,
        `Código QR de pago — ${params.clientName} 💳`
      );
    }
  }

  if (cfg.boldEnabled && !cfg.waPaymentLink) {
    lines.push('💳 *Link de pago Bold:* Puedes solicitarme un enlace de pago directo con tarjeta, PSE o Nequi.');
  }

  if (cfg.waPaymentNotes) {
    lines.push('');
    lines.push(`📝 *Nota de pago:* ${cfg.waPaymentNotes}`);
  }

  const hasCustomMethods = lines.length > 0;
  const header = `💳 *Medios de Pago - ${params.clientName}*`;
  const body = hasCustomMethods
    ? lines.join('\n')
    : 'Aceptamos efectivo en caja, tarjetas débito/crédito y transferencia bancaria.';
  const footer =
    '\n\nSi pagas por transferencia, llave o QR, envíanos aquí la imagen del comprobante para confirmarlo con el equipo.';

  return {
    text: `${header}\n\n${body}${footer}`,
    qrImageUrl: publicQrUrl,
    hasCustomMethods,
  };
}
