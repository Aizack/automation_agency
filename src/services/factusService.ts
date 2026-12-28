import { pool } from '../database/postgres';
import { decryptToken, encryptToken } from './cryptoService';

const DEFAULT_FACTUS_URL = process.env.FACTUS_API_URL || 'https://api-sandbox.factus.com.co';

export interface ResolvedFactusConfig {
  fiscalClientId: string;
  nit: string;
  apiUrl: string;
  clientIdKey: string;
  clientSecret: string;
  username?: string;
  password?: string;
  numberingRangeId?: number;
  supportDocRangeId?: number;
  payrollRangeId?: number;
  fiscalMode: 'disabled' | 'sandbox' | 'factus_prod' | 'external_sync';
  source: 'tenant_encrypted' | 'tenant_json' | 'env';
}

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

export function parseAndDecryptFeCredentials(row: any): Record<string, any> {
  if (!row) return {};
  if (row.fe_credentials_enc) {
    try {
      const decrypted = decryptToken(String(row.fe_credentials_enc));
      if (decrypted) return JSON.parse(decrypted);
    } catch {
      // Fallback silencioso a fe_credentials si formato difiere
    }
  }
  const raw = row.fe_credentials;
  if (!raw) return {};
  const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw;
  const out: Record<string, any> = { ...parsed };
  for (const key of ['client_secret', 'password', 'token', 'access_key', 'secretKey']) {
    if (typeof out[key] === 'string' && out[key].includes(':')) {
      try {
        out[key] = decryptToken(out[key]) || out[key];
      } catch {}
    }
  }
  return out;
}

export function encryptSensitiveFeCredentials(creds: Record<string, any>): string {
  return encryptToken(JSON.stringify(creds || {}));
}

export function maskFeCredentialsForUi(creds: Record<string, any>): Record<string, any> {
  const masked: Record<string, any> = {};
  for (const [k, v] of Object.entries(creds || {})) {
    if (!v) continue;
    const str = String(v);
    if (/(secret|password|token|access_key|key)/i.test(k) && str.length > 6) {
      masked[k] = `${str.slice(0, 4)}***${str.slice(-3)}`;
    } else {
      masked[k] = v;
    }
  }
  return masked;
}

/**
 * Resuelve credenciales Factus aisladas por NIT emisor:
 * - Si la sede tiene `has_custom_tax_id = TRUE`, usa estrictamente sus credenciales propias.
 * - Si `has_custom_tax_id = FALSE`, hereda las de `parent_client_id` (mismo NIT).
 */
export async function resolveFactusConfigForClient(clientId?: string): Promise<ResolvedFactusConfig> {
  let fiscalClientId = clientId || '';
  let row: any = null;

  if (clientId) {
    const curRes = await pool.query(
      `SELECT id, parent_client_id, COALESCE(has_custom_tax_id, FALSE) AS has_custom_tax_id,
              nit, custom_tax_id, fe_credentials, fe_credentials_enc, fe_settings,
              COALESCE(fiscal_mode, 'disabled') AS fiscal_mode, payroll_numbering_range_id
       FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const cur = curRes.rows[0];
    if (cur) {
      if (cur.has_custom_tax_id || !cur.parent_client_id) {
        row = cur;
        fiscalClientId = cur.id;
      } else {
        const parentRes = await pool.query(
          `SELECT id, nit, custom_tax_id, fe_credentials, fe_credentials_enc, fe_settings,
                  COALESCE(fiscal_mode, 'disabled') AS fiscal_mode, payroll_numbering_range_id
           FROM clients WHERE id = $1 LIMIT 1`,
          [cur.parent_client_id]
        );
        row = parentRes.rows[0] || cur;
        fiscalClientId = row.id;
      }
    }
  }

  const creds = parseAndDecryptFeCredentials(row);
  const settings = row?.fe_settings
    ? typeof row.fe_settings === 'string'
      ? JSON.parse(row.fe_settings || '{}')
      : row.fe_settings
    : {};

  const tenantClientId = String(creds.client_id || creds.factus_client_id || '').trim();
  const tenantSecret = String(creds.client_secret || creds.factus_client_secret || '').trim();
  const hasTenantCreds = Boolean(tenantClientId && tenantSecret);

  const fiscalMode = (row?.fiscal_mode || 'disabled') as ResolvedFactusConfig['fiscalMode'];
  const defaultApiUrl =
    fiscalMode === 'factus_prod'
      ? process.env.FACTUS_PROD_API_URL || process.env.FACTUS_API_URL || 'https://api.factus.com.co'
      : DEFAULT_FACTUS_URL;

  const nit = String(row?.custom_tax_id || row?.nit || '222222222222').replace(/-\d$/, '').trim();

  if (hasTenantCreds) {
    return {
      fiscalClientId,
      nit,
      apiUrl: String(creds.api_url || defaultApiUrl).replace(/\/$/, ''),
      clientIdKey: tenantClientId,
      clientSecret: tenantSecret,
      username: creds.username ? String(creds.username).trim() : undefined,
      password: creds.password ? String(creds.password).trim() : undefined,
      numberingRangeId: Number(settings.numbering_range_id || creds.numbering_range_id || 8),
      supportDocRangeId: settings.support_doc_range_id ? Number(settings.support_doc_range_id) : undefined,
      payrollRangeId: row?.payroll_numbering_range_id ? Number(row.payroll_numbering_range_id) : undefined,
      fiscalMode,
      source: row?.fe_credentials_enc ? 'tenant_encrypted' : 'tenant_json',
    };
  }

  return {
    fiscalClientId,
    nit,
    apiUrl: defaultApiUrl.replace(/\/$/, ''),
    clientIdKey: String(process.env.FACTUS_CLIENT_ID || '').trim(),
    clientSecret: String(process.env.FACTUS_CLIENT_SECRET || '').trim(),
    username: process.env.FACTUS_USERNAME ? String(process.env.FACTUS_USERNAME).trim() : undefined,
    password: process.env.FACTUS_PASSWORD ? String(process.env.FACTUS_PASSWORD).trim() : undefined,
    numberingRangeId: Number(settings.numbering_range_id || 8),
    supportDocRangeId: settings.support_doc_range_id ? Number(settings.support_doc_range_id) : undefined,
    payrollRangeId: row?.payroll_numbering_range_id ? Number(row.payroll_numbering_range_id) : undefined,
    fiscalMode,
    source: 'env',
  };
}

/**
 * Token OAuth2 aislado por NIT / credencial emisor (sin compartir cache global entre distintos NITs).
 */
export async function getFactusAccessToken(clientId?: string): Promise<string> {
  const cfg = await resolveFactusConfigForClient(clientId);
  if (!cfg.clientIdKey || !cfg.clientSecret || cfg.clientIdKey === 'sandbox_client_id') {
    throw new Error('Credenciales Factus API no configuradas para este NIT emisor.');
  }

  const cacheKey = `${cfg.fiscalClientId}:${cfg.nit}:${cfg.apiUrl}:${cfg.clientIdKey}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.token;
  }

  const params = new URLSearchParams({
    grant_type: cfg.username && cfg.password ? 'password' : 'client_credentials',
    client_id: cfg.clientIdKey,
    client_secret: cfg.clientSecret,
  });
  if (cfg.username && cfg.password) {
    params.set('username', cfg.username);
    params.set('password', cfg.password);
  }

  const res = await fetch(`${cfg.apiUrl}/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: params,
  });

  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(json?.message || json?.error_description || `Error autenticando en Factus (${res.status})`);
  }

  const expiresInMs = Math.max(60_000, Number(json.expires_in || 3600) * 1000 - 300_000);
  tokenCache.set(cacheKey, {
    token: String(json.access_token),
    expiresAt: Date.now() + expiresInMs,
  });

  return String(json.access_token);
}

/**
 * Ejecutar Set de Pruebas de Habilitación DIAN (sin aceptar falsamente si Factus rechaza).
 */
export async function runFactusDianTestSet(
  clientId: string,
  testSetId: string
): Promise<{ success: boolean; message: string; status?: string }> {
  try {
    const cfg = await resolveFactusConfigForClient(clientId);
    const token = await getFactusAccessToken(clientId);

    const clientRes = await pool.query('SELECT * FROM clients WHERE id = $1 LIMIT 1', [clientId]);
    const client = clientRes.rows[0];
    if (!client) {
      return { success: false, message: 'Cliente no encontrado.' };
    }

    const res = await fetch(`${cfg.apiUrl}/v1/bills/validate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        numbering_range_id: cfg.numberingRangeId || 8,
        reference_code: `TEST-${Date.now()}`,
        observation: 'Set de Pruebas DIAN Habilitación Frant ERP',
        test_set_id: testSetId,
        customer: {
          identification: client.nit || '222222222222',
          dv: '3',
          company: client.name || 'Cliente Pruebas',
          trade_name: client.name || 'Cliente Pruebas',
          email: client.email || 'pruebas@dian.gov.co',
        },
        items: [
          {
            code_reference: 'PROD-001',
            name: 'Servicio Pruebas Habilitación DIAN',
            quantity: 1,
            discount_rate: 0,
            price: 10000,
            tax_rate: '0.00',
            unit_measure_id: 70,
            standard_code_id: 1,
            is_excluded: 1,
            tribute_id: 1,
          },
        ],
      }),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      await pool.query(
        `UPDATE clients SET dian_status = 'rejected', dian_test_set_id = $1, dian_updated_at = NOW() WHERE id = $2`,
        [testSetId, clientId]
      );
      return {
        success: false,
        status: 'rejected',
        message: data?.message || `Factus rechazó el Test Set (HTTP ${res.status}).`,
      };
    }

    await pool.query(
      `UPDATE clients SET dian_status = 'habilitado', dian_test_set_id = $1, dian_updated_at = NOW() WHERE id = $2`,
      [testSetId, clientId]
    );

    return {
      success: true,
      status: 'habilitado',
      message: 'Set de pruebas validado ante Factus/DIAN.',
    };
  } catch (err: any) {
    return {
      success: false,
      status: 'pending_dian',
      message: `No se pudo completar el Set de Pruebas en Factus: ${err.message}`,
    };
  }
}

export async function emitFactusInvoice(
  clientId: string,
  payload: Record<string, any>
): Promise<{ success: boolean; status: 'accepted' | 'sandbox' | 'rejected'; data?: any; error?: string }> {
  try {
    const cfg = await resolveFactusConfigForClient(clientId);
    const token = await getFactusAccessToken(clientId);

    const res = await fetch(`${cfg.apiUrl}/v1/bills/validate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        status: 'rejected',
        error: json?.message || json?.errors?.[0]?.message || `Factus error (${res.status})`,
        data: json,
      };
    }

    const isSandbox = cfg.apiUrl.includes('sandbox') || cfg.fiscalMode === 'sandbox';
    return {
      success: true,
      status: isSandbox ? 'sandbox' : 'accepted',
      data: json,
    };
  } catch (err: any) {
    return { success: false, status: 'rejected', error: err.message };
  }
}

export async function resolveFactusSupportDocRangeId(clientId: string): Promise<number | null> {
  const cfg = await resolveFactusConfigForClient(clientId);
  if (cfg.supportDocRangeId && Number(cfg.supportDocRangeId) > 0) {
    return Number(cfg.supportDocRangeId);
  }
  try {
    const token = await getFactusAccessToken(clientId);
    const res = await fetch(`${cfg.apiUrl}/v1/numbering-ranges?filter[is_active]=1`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    const json: any = await res.json().catch(() => ({}));
    const list: any[] = Array.isArray(json?.data?.data) ? json.data.data : Array.isArray(json?.data) ? json.data : [];
    const dsRange = list.find((r) => {
      const docName = String(r?.document || r?.name || '').toLowerCase();
      const prefix = String(r?.prefix || '').toUpperCase();
      return (
        (docName.includes('soporte') || docName.includes('support') || prefix.startsWith('DS')) &&
        !docName.includes('ajuste') &&
        !docName.includes('factura') &&
        r?.is_active !== 0 &&
        r?.is_active !== false
      );
    });
    return dsRange?.id ? Number(dsRange.id) : null;
  } catch {
    return null;
  }
}

export async function emitFactusSupportDocument(
  clientId: string,
  payload: Record<string, any>
): Promise<{
  success: boolean;
  status: 'accepted' | 'sandbox' | 'rejected';
  cuds?: string;
  qr?: string;
  externalId?: string;
  officialNumber?: string;
  pdfUrl?: string;
  xmlUrl?: string;
  data?: any;
  error?: string;
}> {
  try {
    const cfg = await resolveFactusConfigForClient(clientId);
    const token = await getFactusAccessToken(clientId);

    const res = await fetch(`${cfg.apiUrl}/v1/support-documents`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const rawErrors = json?.data?.errors || json?.errors;
      let detailStr = '';
      if (rawErrors && typeof rawErrors === 'object') {
        detailStr = Object.entries(rawErrors)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
          .join(' | ');
      }
      const errMsg = [json?.message, detailStr].filter(Boolean).join(' — ') || `Factus Documento Soporte rechazado (${res.status})`;
      return {
        success: false,
        status: 'rejected',
        error: errMsg,
        data: json,
      };
    }

    const isSandbox = cfg.apiUrl.includes('sandbox') || cfg.fiscalMode === 'sandbox';
    const doc = json?.data?.support_document || json?.data || {};
    const officialNumber = doc.number ? String(doc.number) : undefined;
    const docNum = officialNumber || payload.reference_code;
    return {
      success: true,
      status: isSandbox ? 'sandbox' : 'accepted',
      cuds: doc.cuds || json?.cuds || '',
      qr: doc.qr || json?.qr || '',
      externalId: doc.id ? String(doc.id) : '',
      officialNumber,
      pdfUrl: doc.public_url || doc.pdf_url || '',
      xmlUrl: doc.xml_url || (docNum ? `${cfg.apiUrl}/v1/support-documents/download-xml/${encodeURIComponent(String(docNum))}` : ''),
      data: json,
    };
  } catch (err: any) {
    return { success: false, status: 'rejected', error: err.message };
  }
}

export async function emitFactusPayrollDocument(
  clientId: string,
  payload: Record<string, any>,
  isAdjustment: boolean = false
): Promise<{ success: boolean; status: 'accepted' | 'sandbox' | 'rejected'; cune?: string; qr?: string; externalId?: string; data?: any; error?: string }> {
  try {
    const cfg = await resolveFactusConfigForClient(clientId);
    const token = await getFactusAccessToken(clientId);

    const endpoint = isAdjustment ? '/v1/payrolls/adjust-notes' : '/v1/payrolls';
    const res = await fetch(`${cfg.apiUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        status: 'rejected',
        error: json?.message || `Factus Nómina Electrónica rechazada (${res.status})`,
        data: json,
      };
    }

    const isSandbox = cfg.apiUrl.includes('sandbox') || cfg.fiscalMode === 'sandbox';
    const doc = json?.data?.payroll || json?.data || {};
    return {
      success: true,
      status: isSandbox ? 'sandbox' : 'accepted',
      cune: doc.cune || json?.cune || '',
      qr: doc.qr || json?.qr || '',
      externalId: doc.id ? String(doc.id) : '',
      data: json,
    };
  } catch (err: any) {
    return { success: false, status: 'rejected', error: err.message };
  }
}
