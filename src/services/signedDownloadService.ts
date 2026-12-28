import crypto from 'node:crypto';

const DEFAULT_TTL_SECONDS = 15 * 60; // 15 minutos

function getSigningSecret(): string {
  return (
    process.env.JWT_SECRET ||
    process.env.DOWNLOAD_TOKEN_SECRET ||
    process.env.META_APP_SECRET ||
    'frant-erp-ephemeral-download-secret'
  );
}

export interface SignedDownloadPayload {
  clientId: string;
  resourceType: 'invoice_pdf';
  resourceId: string;
  exp: number;
}

export function signTemporaryDownloadToken(params: {
  clientId: string;
  resourceType: 'invoice_pdf';
  resourceId: string;
  ttlSeconds?: number;
}): string {
  const ttl = Math.max(60, Math.min(3600, params.ttlSeconds ?? DEFAULT_TTL_SECONDS));
  const payload: SignedDownloadPayload = {
    clientId: params.clientId,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    exp: Math.floor(Date.now() / 1000) + ttl,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyTemporaryDownloadToken(token: string): SignedDownloadPayload | null {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SignedDownloadPayload;
    if (!parsed?.clientId || !parsed?.resourceId || !parsed?.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildTemporaryInvoicePdfUrl(clientId: string, invoiceId: string, ttlSeconds = DEFAULT_TTL_SECONDS): string {
  const token = signTemporaryDownloadToken({
    clientId,
    resourceType: 'invoice_pdf',
    resourceId: invoiceId,
    ttlSeconds,
  });
  const baseUrl = String(process.env.PUBLIC_APP_URL || process.env.APP_BASE_URL || 'https://frant.app').replace(/\/$/, '');
  return `${baseUrl}/api/public/temp-invoice-pdf/${token}`;
}
