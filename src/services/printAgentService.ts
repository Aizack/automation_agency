import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { pool } from '../database/postgres';

export const PRINT_AGENT_VERSION = '1.1.0';
export const PRINT_AGENT_DOWNLOAD_URL = 'https://frant.app/FrantPrintAgent.exe';

export interface TwoColumnLabelLayout {
  pageWidthMm: number;
  stickerWidthMm: number;
  stickerHeightMm: number;
  stickerGapMm: number;
  gapVerticalMm: number;
  paddingLeftMm: number;
  paddingRightMm: number;
  paddingTopExtraMm: number;
  density: number;
  speed: number;
}

export const DEFAULT_TWO_COL_LAYOUT: TwoColumnLabelLayout = {
  pageWidthMm: 70.5,
  stickerWidthMm: 31.5,
  stickerHeightMm: 15.0,
  stickerGapMm: 2.5,
  gapVerticalMm: 2.5,
  paddingLeftMm: 3.0,
  paddingRightMm: 1.0,
  // +1.0 mm de margen superior adicional (+8 dots a 203 DPI => Y: 26, 44, 96)
  paddingTopExtraMm: 1.0,
  density: 8,
  speed: 3,
};

let cachedPrivateKey: crypto.KeyObject | null = null;
let cachedReleaseInfo: {
  mtimeMs: number;
  version: string;
  sha256: string;
  sizeBytes: number;
  downloadUrl: string;
  signature: string;
} | null = null;

function getPrivateKeyObject(): crypto.KeyObject {
  if (cachedPrivateKey) return cachedPrivateKey;

  const rawPem = process.env.PRINT_AGENT_ED25519_PRIVATE_KEY || '';
  if (!rawPem.trim()) {
    throw new Error('PRINT_AGENT_ED25519_PRIVATE_KEY no configurada en el servidor.');
  }
  const normalizedPem = rawPem.replace(/\\n/g, '\n').trim();
  cachedPrivateKey = crypto.createPrivateKey({
    key: normalizedPem,
    format: 'pem',
    type: 'pkcs8',
  });
  return cachedPrivateKey;
}

function signMessageB64Url(message: string): string {
  const sig = crypto.sign(null, Buffer.from(message, 'utf8'), getPrivateKeyObject());
  return sig.toString('base64url');
}

function computePepperTag(jti: string, clientId: string, exp: number): string | undefined {
  const pepper = process.env.PRINT_AGENT_PEPPER;
  if (!pepper) return undefined;
  return crypto
    .createHmac('sha256', pepper)
    .update(`${jti}:${clientId}:${exp}`)
    .digest('hex')
    .slice(0, 16);
}

export type PrintActionType = 'test' | 'print_labels' | 'print_invoice';

export interface SignPrintRequest {
  clientId: string;
  userId: string;
  action: PrintActionType;
  printer?: string;
  items?: Array<{
    name?: string;
    sku?: string;
    price?: number | string;
    quantity?: number;
  }>;
  invoice?: Record<string, any>;
  store?: Record<string, any>;
  copies?: number;
  layoutOverrides?: Partial<TwoColumnLabelLayout>;
  rawTspl?: string;
}

export async function verifyTenantActiveForPrint(clientId: string): Promise<void> {
  if (!clientId || clientId === 'admin') return;
  const res = await pool.query(
    `SELECT status FROM clients WHERE id = $1 LIMIT 1`,
    [clientId]
  );
  if (res.rows.length > 0 && res.rows[0].status && res.rows[0].status !== 'active') {
    throw new Error('Tu cuenta o sede no está activa para impresión remota.');
  }
}

function sanitizeLabelItems(items: SignPrintRequest['items']) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 250).map((it) => ({
    name: String(it?.name || 'Producto').slice(0, 60),
    sku: String(it?.sku || '').slice(0, 40),
    price: Number(it?.price || 0),
    quantity: Math.max(1, Math.min(500, Number(it?.quantity || 1))),
  }));
}

function sanitizeCompactInvoice(invoice: Record<string, any> | undefined) {
  if (!invoice || typeof invoice !== 'object') return {};
  const rawItems = Array.isArray(invoice.items) ? invoice.items : [];
  return {
    invoice_number: String(invoice.invoice_number || '').slice(0, 40),
    customer_name: String(invoice.customer_name || 'Consumidor Final').slice(0, 60),
    customer_document_number: String(
      invoice.customer_document_number || invoice.customer_document || ''
    ).slice(0, 30),
    total_amount: Number(invoice.total_amount || 0),
    items: rawItems.slice(0, 80).map((it: any) => ({
      quantity: Number(it?.quantity || 1),
      product_name: String(it?.product_name || it?.inventory_name || 'Item').slice(0, 40),
      price: Number(it?.price || 0),
    })),
  };
}

function sanitizeCompactStore(store: Record<string, any> | undefined) {
  if (!store || typeof store !== 'object') return {};
  return {
    name: String(store.name || 'Frant ERP').slice(0, 50),
    nit: String(store.nit || '').slice(0, 30),
    address: String(store.address || '').slice(0, 70),
    phoneNumber: String(store.phoneNumber || store.phone_number || '').slice(0, 30),
    invoiceFooter: String(store.invoiceFooter || store.invoice_footer || '').slice(0, 120),
  };
}

export async function signPrintPayload(req: SignPrintRequest): Promise<{
  token: string;
  expiresAt: number;
  layout: TwoColumnLabelLayout;
}> {
  await verifyTenantActiveForPrint(req.clientId);

  const nowSec = Math.floor(Date.now() / 1000);
  const exp = nowSec + 60;
  const jti = crypto.randomBytes(12).toString('hex');

  const layout: TwoColumnLabelLayout = {
    ...DEFAULT_TWO_COL_LAYOUT,
    ...(req.layoutOverrides || {}),
    density: Math.max(1, Math.min(15, Number(req.layoutOverrides?.density ?? DEFAULT_TWO_COL_LAYOUT.density))),
    speed: Math.max(1, Math.min(6, Number(req.layoutOverrides?.speed ?? DEFAULT_TWO_COL_LAYOUT.speed))),
    paddingTopExtraMm: Math.max(
      -2,
      Math.min(4, Number(req.layoutOverrides?.paddingTopExtraMm ?? DEFAULT_TWO_COL_LAYOUT.paddingTopExtraMm))
    ),
  };

  const envelope: Record<string, any> = {
    v: 1,
    iss: 'frant-erp-vps',
    jti,
    iat: nowSec,
    exp,
    cid: String(req.clientId || 'admin').slice(0, 50),
    uid: String(req.userId || 'user').slice(0, 60),
    action: req.action,
    printer: String(req.printer || '').slice(0, 120),
    layout,
  };

  if (req.action === 'print_labels') {
    const cleanItems = sanitizeLabelItems(req.items);
    if (cleanItems.length === 0 && !req.rawTspl) {
      throw new Error('La lista de etiquetas para imprimir está vacía.');
    }
    envelope.items = cleanItems;
    if (req.rawTspl) {
      envelope.rawTspl = String(req.rawTspl);
    }
  } else if (req.action === 'print_invoice') {
    envelope.invoice = sanitizeCompactInvoice(req.invoice);
    envelope.store = sanitizeCompactStore(req.store);
    envelope.copies = Math.max(1, Math.min(20, Number(req.copies || 1)));
  }

  const ptag = computePepperTag(jti, envelope.cid, exp);
  if (ptag) {
    envelope.ptag = ptag;
  }

  const payloadB64 = Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64url');
  const sigB64 = signMessageB64Url(payloadB64);

  return {
    token: `${payloadB64}.${sigB64}`,
    expiresAt: exp,
    layout,
  };
}

export function getPrintAgentReleaseManifest() {
  const candidates = [
    path.join(process.cwd(), 'dashboard/dist/FrantPrintAgent.exe'),
    path.join(process.cwd(), 'dashboard/public/FrantPrintAgent.exe'),
  ];
  const exePath = candidates.find((p) => fs.existsSync(p));
  if (!exePath) {
    throw new Error('Binario FrantPrintAgent.exe no encontrado en el servidor.');
  }

  const stat = fs.statSync(exePath);
  if (cachedReleaseInfo && cachedReleaseInfo.mtimeMs === stat.mtimeMs) {
    return cachedReleaseInfo;
  }

  const fileBuf = fs.readFileSync(exePath);
  const sha256 = crypto.createHash('sha256').update(fileBuf).digest('hex');
  const message = `release|${PRINT_AGENT_VERSION}|${sha256}|${PRINT_AGENT_DOWNLOAD_URL}`;
  const signature = signMessageB64Url(message);

  cachedReleaseInfo = {
    mtimeMs: stat.mtimeMs,
    version: PRINT_AGENT_VERSION,
    sha256,
    sizeBytes: stat.size,
    downloadUrl: PRINT_AGENT_DOWNLOAD_URL,
    signature,
  };
  return cachedReleaseInfo;
}
