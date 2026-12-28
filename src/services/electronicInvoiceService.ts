import { pool } from '../database/postgres';
import { logAudit } from './auditService';
import {
  emitFactusInvoice,
  encryptSensitiveFeCredentials,
  maskFeCredentialsForUi,
  parseAndDecryptFeCredentials,
  resolveFactusConfigForClient,
} from './factusService';
import {
  AlegraCatalogs,
  AlegraTestConnectionResult,
  emitAlegraInvoice,
  fetchAlegraCatalogs,
  testAlegraConnection,
} from './alegraService';
import { emitSiigoInvoice, SiigoCredentials, testSiigoConnection } from './siigoService';
import { notifyOwnerDianRejection } from './dianAlertService';
import { getEffectiveTenantPlan, resolveFiscalRootId } from './subscriptionService';
import { getTenantLocalDateStr } from '../utils/dateTime';

export type ElectronicProvider = 'factus' | 'alegra' | 'siigo' | 'manual';

export interface ElectronicInvoicingSettingsDTO {
  autoSendOnSale?: boolean;
  stampActive?: boolean;
  numberTemplateId?: string;
  defaultBankAccountId?: string;
  documentTypeId?: number;
}

export interface ElectronicInvoicingConfigResponse {
  success: boolean;
  feProvider?: ElectronicProvider;
  fiscalMode?: string;
  feCredentials?: Record<string, string>;
  feSettings?: ElectronicInvoicingSettingsDTO;
  statusCode?: number;
  error?: string;
  planUpgradeRequired?: boolean;
}

export interface ElectronicInvoiceResult {
  success: boolean;
  cufe?: string;
  qrCodeUrl?: string;
  electronicStatus?: 'accepted' | 'sandbox' | 'pending_dian' | 'rejected' | 'internal_pos';
  externalInvoiceId?: string;
  externalPdfUrl?: string;
  externalXmlUrl?: string;
  providerUsed?: string;
  error?: string;
  planUpgradeRequired?: boolean;
}

/**
 * Verifica los permisos anuales reales de emisión DIAN (`FE + NC/ND + CUDS`) por NIT emisor.
 * - Elimina `limit: 999999` y bloquea producción durante `trialing` o `fiscal_mode = 'disabled'`.
 */
export const checkElectronicInvoicePermission = async (
  clientId: string,
  options?: { isSuperAdminViewer?: boolean }
): Promise<{
  allowed: boolean;
  sandboxOnly?: boolean;
  reason?: string;
  planUpgradeRequired?: boolean;
  currentUsed?: number;
  limit?: number;
  fiscalClientId?: string;
}> => {
  const planState = await getEffectiveTenantPlan(clientId, options);
  const fiscalRootId = await resolveFiscalRootId(clientId, false);

  if (planState.status === 'suspended_readonly' || planState.status === 'cancelled') {
    return {
      allowed: false,
      planUpgradeRequired: true,
      fiscalClientId: fiscalRootId,
      reason: 'Tu cuenta se encuentra suspendida o cancelada. Reactiva tu suscripción para emitir documentos ante la DIAN.',
    };
  }

  // Durante Trial 14 días: solo Sandbox DIAN / POS interno salvo si ya compró bolsa DIAN en producción
  if (
    planState.status === 'trialing' &&
    !planState.isUnlimited &&
    planState.fiscalMode !== 'factus_prod' &&
    planState.fiscalMode !== 'external_sync'
  ) {
    return {
      allowed: true,
      sandboxOnly: true,
      currentUsed: 0,
      limit: 0,
      fiscalClientId: fiscalRootId,
    };
  }

  const fiscalRes = await pool.query(
    `SELECT COALESCE(fiscal_mode, 'disabled') AS fiscal_mode,
            COALESCE(dian_annual_docs_limit, electronic_invoices_limit, 0) AS annual_limit,
            COALESCE(dian_annual_docs_used, electronic_invoices_used, 0) AS annual_used,
            dian_bag_expires_at,
            fe_provider
     FROM clients WHERE id = $1 LIMIT 1`,
    [fiscalRootId]
  );

  const f = fiscalRes.rows[0];
  if (!f) {
    return { allowed: false, reason: 'Emisor fiscal no encontrado.' };
  }

  const mode = String(f.fiscal_mode || 'disabled');
  const provider = String(f.fe_provider || '').toLowerCase();

  if (mode === 'sandbox' && !planState.isUnlimited) {
    return {
      allowed: true,
      sandboxOnly: true,
      currentUsed: Number(f.annual_used || 0),
      limit: Number(f.annual_limit || 0),
      fiscalClientId: fiscalRootId,
    };
  }

  // External sync (Siigo / Alegra) o cuenta Full Cortesía / SuperAdmin sin restricción de bolsas Factus
  if (
    planState.isUnlimited ||
    mode === 'external_sync' ||
    ['alegra', 'siigo'].includes(provider)
  ) {
    return {
      allowed: true,
      currentUsed: Number(f.annual_used || 0),
      limit: planState.isUnlimited ? Math.max(Number(f.annual_limit || 0), 999999) : Number(f.annual_limit || 0),
      fiscalClientId: fiscalRootId,
    };
  }

  if (mode === 'disabled') {
    return {
      allowed: false,
      planUpgradeRequired: !planState.isUnlimited,
      currentUsed: 0,
      limit: 0,
      fiscalClientId: fiscalRootId,
      reason: planState.isUnlimited
        ? 'POS interno activo (conector DIAN aún sin configurar). Activa Factus/Siigo/Alegra en Configuración -> Facturación Electrónica cuando desees transmitir.'
        : 'Tu plan está en modo operativo POS sin bolsa DIAN activa. Adquiere un paquete anual Factus (desde $219.000/año) en Configuración -> Plan y Suscripción para emitir ante la DIAN.',
    };
  }

  const used = Number(f.annual_used || 0);
  const limit = Number(f.annual_limit || 0);

  if (f.dian_bag_expires_at && new Date(f.dian_bag_expires_at).getTime() < Date.now()) {
    return {
      allowed: false,
      planUpgradeRequired: true,
      currentUsed: used,
      limit,
      fiscalClientId: fiscalRootId,
      reason: 'Tu bolsa anual de documentos Factus venció. Renueva tu anualidad o paquete DIAN para seguir transmitiendo.',
    };
  }

  if (limit <= 0 || used >= limit) {
    return {
      allowed: false,
      planUpgradeRequired: true,
      currentUsed: used,
      limit,
      fiscalClientId: fiscalRootId,
      reason: `Has agotado tu bolsa anual de ${limit} documentos DIAN (FE + NC/ND + CUDS) para este NIT. Adquiere un nuevo paquete anual desde Configuración -> Plan y Suscripción.`,
    };
  }

  return {
    allowed: true,
    currentUsed: used,
    limit,
    fiscalClientId: fiscalRootId,
  };
};

/**
 * Transmisión electrónica real ante Factus / Siigo / Alegra sin simular CUFE ni marcar `'accepted'` falso si falla.
 */
export const processElectronicInvoice = async (
  clientId: string,
  invoiceId: string,
  userId?: string,
  userName?: string
): Promise<ElectronicInvoiceResult> => {
  try {
    const permCheck = await checkElectronicInvoicePermission(clientId);
    if (!permCheck.allowed) {
      return {
        success: false,
        electronicStatus: 'pending_dian',
        error: permCheck.reason,
        planUpgradeRequired: permCheck.planUpgradeRequired,
      };
    }

    const fiscalClientId = permCheck.fiscalClientId || (await resolveFiscalRootId(clientId, false));

    const invRes = await pool.query(
      `SELECT i.*, c.name AS business_name, c.nit AS business_nit, c.email AS business_email,
              COALESCE(c.timezone, 'America/Bogota') AS business_timezone,
              COALESCE(fc.fe_provider, c.fe_provider, 'factus') AS fe_provider,
              fc.fe_credentials AS issuer_fe_credentials,
              fc.fe_credentials_enc AS issuer_fe_credentials_enc,
              COALESCE(fc.fe_settings, c.fe_settings) AS fe_settings,
              COALESCE(fc.tax_regime, c.tax_regime, 'no_responsable_iva') AS issuer_tax_regime
       FROM invoices i
       JOIN clients c ON i.client_id = c.id
       LEFT JOIN clients fc ON fc.id = $3
       WHERE i.client_id = $1 AND i.id = $2`,
      [clientId, invoiceId, fiscalClientId]
    );

    if (invRes.rows.length === 0) {
      return { success: false, error: 'Factura no encontrada.' };
    }

    const inv = invRes.rows[0];
    if (String(inv.invoice_number || '').startsWith('DS-') || inv.document_type === 'DS') {
      return {
        success: false,
        error: 'Los Documentos Soporte (CUDS) se transmiten desde el módulo dedicado de Documentos Soporte, no como FV.',
      };
    }

    const localTz = inv.business_timezone || 'America/Bogota';
    const createdDate = new Date(inv.created_at || Date.now());
    const dateStr = getTenantLocalDateStr(localTz, createdDate);
    const dueDateStr = inv.due_date ? getTenantLocalDateStr(localTz, new Date(inv.due_date)) : dateStr;
    const totalAmt = Number(inv.total_amount || 0);
    const isNoIvaRegime = String(inv.issuer_tax_regime || '').includes('no_responsable');
    const customerDoc = String(inv.customer_document_number || '').trim() || '222222222222';
    const customerName =
      customerDoc === '222222222222' && (!inv.customer_name || inv.customer_name === 'Cliente')
        ? 'Consumidor Final'
        : inv.customer_name || 'Consumidor Final';

    const feProvider = String(inv.fe_provider || 'factus').toLowerCase();
    const feCredentials = parseAndDecryptFeCredentials({
      fe_credentials: inv.issuer_fe_credentials,
      fe_credentials_enc: inv.issuer_fe_credentials_enc,
    });
    const feSettings = typeof inv.fe_settings === 'string' ? JSON.parse(inv.fe_settings || '{}') : inv.fe_settings || {};

    const itemsRes = await pool.query(
      `SELECT ii.*, p.name AS inventory_prod_name, p.sku,
              COALESCE(ii.tax_rate, p.tax_rate, 0) AS item_tax_rate,
              COALESCE(ii.tax_amount, 0) AS item_tax_amount
       FROM invoice_items ii
       LEFT JOIN products p ON ii.product_id = p.id
       WHERE ii.invoice_id = $1`,
      [invoiceId]
    );

    const invoiceItems = (itemsRes.rows || []).map((it: any, idx: number) => {
      const rate = Number(it.item_tax_rate || 0);
      const qty = Math.max(1, parseInt(it.quantity || '1', 10));
      const subtotalNum = Number(it.subtotal || 0);
      const unitBasePrice = subtotalNum > 0 ? subtotalNum / qty : Number(it.price || 0);
      return {
        sku: it.sku || `PROD-${idx + 1}`,
        name: it.product_name || it.inventory_prod_name || 'Artículo / Servicio',
        price: Number(it.price || 0),
        unitBasePrice,
        quantity: qty,
        taxRate: rate,
        taxAmount: Number(it.item_tax_amount || 0),
      };
    });

    const payMethodLower = String(inv.payment_method || '').toLowerCase();
    const isCreditInvoice = payMethodLower.includes('credito') || payMethodLower.includes('cuotas') || payMethodLower.includes('por_cobrar');
    let paidNow = !isCreditInvoice || String(inv.status || '').toLowerCase() === 'paid' ? totalAmt : 0;
    if (isCreditInvoice && String(inv.status || '').toLowerCase() !== 'paid') {
      const paidInstRes = await pool.query(
        `SELECT COALESCE(SUM(paid_amount), 0) AS paid_sum FROM invoice_installments WHERE invoice_id = $1 AND status = 'paid'`,
        [invoiceId]
      );
      paidNow = Number(paidInstRes.rows[0]?.paid_sum || 0);
    }

    const feCustomerEmail =
      inv.customer_email && String(inv.customer_email).trim()
        ? String(inv.customer_email).trim()
        : inv.business_email || 'consumidorfinal@cliente.com';

    let cufe = '';
    let qrCodeUrl = '';
    let externalInvoiceId = '';
    let externalPdfUrl = '';
    let externalXmlUrl = '';
    let electronicStatus: ElectronicInvoiceResult['electronicStatus'] = 'rejected';

    if (feProvider === 'alegra') {
      if (!feCredentials.email || !feCredentials.token) {
        return {
          success: false,
          electronicStatus: 'rejected',
          providerUsed: 'alegra',
          error: 'Faltan credenciales de Alegra (Correo o API Token). Configúralas en Configuración -> Facturación Electrónica.',
        };
      }

      const alegraSettings = {
        ...feSettings,
        stampActive: permCheck.sandboxOnly ? false : feSettings.stampActive !== false,
      };

      const alegraRes = await emitAlegraInvoice(feCredentials as any, alegraSettings, {
        invoiceId: String(inv.id),
        invoiceNumber: inv.invoice_number,
        issueDate: dateStr,
        dueDate: dueDateStr,
        customer: {
          name: customerName,
          document: customerDoc,
          documentType: inv.customer_document_type,
          email: feCustomerEmail,
          phone: inv.customer_phone || '3000000000',
        },
        items: invoiceItems,
        totalAmount: totalAmt,
        discountAmount: Number(inv.discount_amount || 0),
        paidAmount: paidNow,
        paymentMethod: inv.payment_method,
        isNoIvaRegime,
      });

      if (!alegraRes.success) {
        await pool.query(`UPDATE invoices SET electronic_status = 'rejected', updated_at = NOW() WHERE id = $1`, [invoiceId]);
        notifyOwnerDianRejection({
          clientId,
          documentType: 'FE',
          documentNumber: inv.invoice_number,
          provider: 'alegra',
          errorDetail: alegraRes.error || 'Alegra rechazó o no pudo timbrar la factura.',
        }).catch(() => {});
        return {
          success: false,
          electronicStatus: 'rejected',
          providerUsed: 'alegra',
          error: alegraRes.error || 'Alegra rechazó o no pudo timbrar la factura.',
        };
      }
      cufe = alegraRes.cufe || '';
      qrCodeUrl = alegraRes.qrCodeUrl || '';
      externalInvoiceId = alegraRes.externalInvoiceId || '';
      externalPdfUrl = alegraRes.externalPdfUrl || '';
      electronicStatus = permCheck.sandboxOnly ? 'sandbox' : (alegraRes.electronicStatus as any) || 'pending_dian';
    } else if (feProvider === 'siigo') {
      if (!feCredentials.username || !feCredentials.access_key) {
        return {
          success: false,
          electronicStatus: 'rejected',
          providerUsed: 'siigo',
          error: 'Faltan credenciales de Siigo (Usuario o Access Key). Configúralas en Configuración -> Facturación Electrónica.',
        };
      }
      const siigoRes = await emitSiigoInvoice(feCredentials as any, feSettings, {
        invoiceNumber: inv.invoice_number,
        issueDate: dateStr,
        dueDate: dueDateStr,
        customer: {
          name: customerName,
          document: customerDoc,
          email: feCustomerEmail,
          phone: inv.customer_phone || '3000000000',
          docType: inv.customer_document_type,
        },
        items: invoiceItems,
        totalAmount: totalAmt,
        paymentMethod: inv.payment_method,
      });

      if (!siigoRes.success) {
        await pool.query(`UPDATE invoices SET electronic_status = 'rejected', updated_at = NOW() WHERE id = $1`, [invoiceId]);
        notifyOwnerDianRejection({
          clientId,
          documentType: 'FE',
          documentNumber: inv.invoice_number,
          provider: 'siigo',
          errorDetail: siigoRes.error || 'Siigo rechazó o no pudo timbrar la factura.',
        }).catch(() => {});
        return {
          success: false,
          electronicStatus: 'rejected',
          providerUsed: 'siigo',
          error: siigoRes.error || 'Siigo rechazó o no pudo timbrar la factura.',
        };
      }
      cufe = siigoRes.cufe || '';
      qrCodeUrl = siigoRes.qrCodeUrl || '';
      externalInvoiceId = siigoRes.externalInvoiceId || '';
      externalPdfUrl = siigoRes.externalPdfUrl || '';
      electronicStatus = permCheck.sandboxOnly ? 'sandbox' : (siigoRes.electronicStatus as any) || 'accepted';
    } else {
      const cfg = await resolveFactusConfigForClient(clientId);

      const factusItems = (invoiceItems.length > 0
        ? invoiceItems
        : [{ sku: 'GEN-001', name: 'Venta General', price: totalAmt, quantity: 1, taxRate: 0 }]
      ).map((it) => {
        const rate = isNoIvaRegime ? 0 : it.taxRate;
        return {
          code_reference: it.sku,
          name: it.name,
          quantity: it.quantity,
          discount_rate: 0,
          price: it.price,
          tax_rate: rate.toFixed(2),
          unit_measure_id: 70,
          standard_code_id: 1,
          is_excluded: rate === 0 ? 1 : 0,
          tribute_id: rate === 8 ? 4 : 1, // 1=IVA, 4=INC
        };
      });

      const factusRes = await emitFactusInvoice(clientId, {
        numbering_range_id: cfg.numberingRangeId || feSettings.numbering_range_id || 8,
        reference_code: inv.invoice_number,
        observation: `Factura ${inv.invoice_number} — ${inv.business_name}`,
        payment_method_code: inv.payment_method === 'credito' ? '30' : '10',
        customer: {
          identification: customerDoc,
          dv: customerDoc === '222222222222' ? '3' : undefined,
          company: customerName,
          trade_name: customerName,
          names: customerName,
          email: feCustomerEmail,
          phone: inv.customer_phone || '3000000000',
          legal_organization_id: inv.customer_document_type === 'NIT' ? '1' : '2',
          tribute_id: '21',
          identification_document_id: inv.customer_document_type === 'NIT' ? '6' : '3',
          municipality_id: feSettings.municipality_id || '980',
        },
        items: factusItems,
      });

      if (!factusRes.success) {
        await pool.query(
          `UPDATE invoices SET electronic_status = 'rejected', fe_provider_used = 'factus', updated_at = NOW() WHERE id = $1`,
          [invoiceId]
        );
        notifyOwnerDianRejection({
          clientId,
          documentType: 'FE',
          documentNumber: inv.invoice_number,
          provider: 'factus',
          errorDetail: factusRes.error || 'Factus no validó el documento ante la DIAN.',
        }).catch(() => {});
        return {
          success: false,
          electronicStatus: 'rejected',
          providerUsed: 'factus',
          error: factusRes.error || 'Factus no validó el documento ante la DIAN.',
        };
      }

      const bill = factusRes.data?.data?.bill || factusRes.data?.data || {};
      cufe = bill.cufe || factusRes.data?.cufe || '';
      qrCodeUrl = bill.qr || factusRes.data?.qr_code_url || '';
      externalInvoiceId = bill.id ? String(bill.id) : '';
      externalPdfUrl = bill.public_url || '';
      const billNum = bill.number || inv.invoice_number;
      externalXmlUrl = bill.xml_url || (billNum ? `${cfg.apiUrl}/v1/bills/download-xml/${encodeURIComponent(String(billNum))}` : '');
      electronicStatus = permCheck.sandboxOnly ? 'sandbox' : factusRes.status;
    }

    await pool.query(
      `UPDATE invoices
       SET cufe = $1, qr_code_url = $2, electronic_status = $3,
           fe_provider_used = $4, external_invoice_id = $5, external_pdf_url = $6, external_xml_url = $7, updated_at = NOW()
       WHERE id = $8`,
      [cufe || null, qrCodeUrl || null, electronicStatus, feProvider, externalInvoiceId || null, externalPdfUrl || null, externalXmlUrl || null, invoiceId]
    );

    // Descontar de la bolsa anual del NIT emisor únicamente cuando se timbra en producción ('accepted') vía Factus
    if (electronicStatus === 'accepted' && feProvider === 'factus') {
      await pool.query(
        `UPDATE clients
         SET dian_annual_docs_used = COALESCE(dian_annual_docs_used, 0) + 1,
             electronic_invoices_used = COALESCE(electronic_invoices_used, 0) + 1
         WHERE id = $1`,
        [fiscalClientId]
      );
    }

    await logAudit({
      clientId,
      userId: userId || null,
      userName: userName || 'Sistema ERP',
      action: 'GENERACION_FACTURA_ELECTRONICA',
      module: 'Facturación',
      description: `Factura #${inv.invoice_number} procesada vía ${feProvider.toUpperCase()} (${electronicStatus}). CUFE: ${cufe || 'N/A'}.`,
      details: { invoiceId, fiscalClientId, cufe, qrCodeUrl, feProvider, electronicStatus, externalInvoiceId },
    });

    return {
      success: true,
      cufe,
      qrCodeUrl,
      electronicStatus,
      externalInvoiceId,
      externalPdfUrl,
      externalXmlUrl,
      providerUsed: feProvider,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Electronic Invoice Service] Error:', err);
    return { success: false, electronicStatus: 'rejected', error: msg };
  }
};

function parseJsonSettings(raw: unknown): ElectronicInvoicingSettingsDTO {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as ElectronicInvoicingSettingsDTO;
    } catch {
      return {};
    }
  }
  return raw as ElectronicInvoicingSettingsDTO;
}

export async function getElectronicInvoicingConfigForClient(clientId: string): Promise<ElectronicInvoicingConfigResponse> {
  const clientRes = await pool.query(
    `SELECT fe_provider, fe_credentials, fe_credentials_enc, fe_settings, COALESCE(fiscal_mode, 'disabled') AS fiscal_mode
     FROM clients WHERE id = $1`,
    [clientId]
  );
  if (clientRes.rows.length === 0) {
    return { success: false, statusCode: 404, error: 'Cliente no encontrado.' };
  }
  const row = clientRes.rows[0] as Record<string, unknown>;
  const plainCreds = parseAndDecryptFeCredentials(row) as Record<string, string>;
  return {
    success: true,
    feProvider: (String(row.fe_provider || 'factus').toLowerCase() as ElectronicProvider),
    fiscalMode: String(row.fiscal_mode || 'disabled'),
    feCredentials: maskFeCredentialsForUi(plainCreds) as Record<string, string>,
    feSettings: parseJsonSettings(row.fe_settings),
  };
}

export async function saveElectronicInvoicingConfigForClient(
  clientId: string,
  payload: {
    feProvider?: string;
    feCredentials?: Record<string, string>;
    feSettings?: ElectronicInvoicingSettingsDTO;
  }
): Promise<ElectronicInvoicingConfigResponse> {
  const validProviders: ElectronicProvider[] = ['factus', 'alegra', 'siigo', 'manual'];
  const provider = String(payload.feProvider || 'factus').toLowerCase() as ElectronicProvider;
  if (!validProviders.includes(provider)) {
    return { success: false, statusCode: 400, error: `Proveedor no válido. Opciones: ${validProviders.join(', ')}` };
  }

  if (provider === 'alegra' || provider === 'siigo') {
    const planState = await getEffectiveTenantPlan(clientId);
    if (!planState.isUnlimited && !planState.features.siigo_alegra_included) {
      return {
        success: false,
        statusCode: 403,
        planUpgradeRequired: true,
        error: `El conector API ${provider.toUpperCase()} requiere Plan Escala o el Add-on Conector Siigo / Alegra ($49.000/mes).`,
      };
    }
  }

  const existingRes = await pool.query(
    `SELECT fe_credentials, fe_credentials_enc, fe_settings, COALESCE(fiscal_mode, 'disabled') AS fiscal_mode
     FROM clients WHERE id = $1 LIMIT 1`,
    [clientId]
  );
  const existingRow = (existingRes.rows[0] || {}) as Record<string, unknown>;
  const existingCreds = parseAndDecryptFeCredentials(existingRow) as Record<string, string>;
  const mergedSettings: ElectronicInvoicingSettingsDTO = {
    autoSendOnSale: false,
    ...parseJsonSettings(existingRow.fe_settings),
    ...(payload.feSettings && typeof payload.feSettings === 'object' ? payload.feSettings : {}),
  };

  const mergedCreds: Record<string, string> = { ...existingCreds };
  for (const [k, v] of Object.entries(payload.feCredentials || {})) {
    if (typeof v === 'string' && v.includes('***')) continue;
    mergedCreds[k] = v;
  }

  const currentMode = String(existingRow.fiscal_mode || 'disabled');
  const nextFiscalMode =
    provider === 'alegra' || provider === 'siigo'
      ? currentMode === 'sandbox' ? 'sandbox' : 'external_sync'
      : provider === 'manual' ? 'disabled' : currentMode;

  await pool.query(
    `UPDATE clients
     SET fe_provider = $1, fe_credentials = $2::jsonb, fe_credentials_enc = $3, fe_settings = $4::jsonb, fiscal_mode = $5
     WHERE id = $6`,
    [provider, JSON.stringify(maskFeCredentialsForUi(mergedCreds)), encryptSensitiveFeCredentials(mergedCreds), JSON.stringify(mergedSettings), nextFiscalMode, clientId]
  );

  return { success: true, feProvider: provider, fiscalMode: nextFiscalMode, feSettings: mergedSettings };
}

async function resolveStoredFeCredentials(clientId: string, includeFiscalRoot: boolean): Promise<Record<string, string>> {
  const ids = includeFiscalRoot
    ? Array.from(new Set([String(clientId), String(await resolveFiscalRootId(String(clientId), false))]))
    : [String(clientId)];
  const rowRes = await pool.query(
    `SELECT fe_credentials, fe_credentials_enc FROM clients WHERE id = ANY($1) ORDER BY CASE WHEN id = $2 THEN 0 ELSE 1 END LIMIT 2`,
    [ids, String(clientId)]
  );
  for (const r of rowRes.rows) {
    const parsed = parseAndDecryptFeCredentials(r) as Record<string, string>;
    if (parsed && Object.keys(parsed).length > 0) return parsed;
  }
  return {};
}

export async function getAlegraResourcesForClient(
  clientId: string
): Promise<({ success: true } & AlegraCatalogs) | { success: false; statusCode: number; error: string }> {
  const creds = await resolveStoredFeCredentials(clientId, true);
  if (!creds.email || !creds.token) {
    return { success: false, statusCode: 400, error: 'Aún no hay credenciales de Alegra guardadas para esta empresa.' };
  }
  const catalogs = await fetchAlegraCatalogs({ email: creds.email, token: creds.token });
  return { success: true, ...catalogs };
}

export async function testElectronicInvoicingConnection(
  clientId: string,
  providerRaw: string,
  rawCredentials?: Record<string, string>
): Promise<(AlegraTestConnectionResult | { success: boolean; message: string }) & { statusCode?: number; planUpgradeRequired?: boolean }> {
  const selectedProvider = (providerRaw || 'factus').toLowerCase();
  if (selectedProvider === 'alegra' || selectedProvider === 'siigo') {
    const planState = await getEffectiveTenantPlan(clientId);
    if (!planState.isUnlimited && !planState.features.siigo_alegra_included) {
      return {
        success: false,
        statusCode: 403,
        planUpgradeRequired: true,
        message: `El conector API ${selectedProvider.toUpperCase()} requiere Plan Escala o el Add-on Conector Siigo / Alegra ($49.000/mes).`,
      };
    }
  }
  const effectiveCreds: Record<string, string> = rawCredentials ? { ...rawCredentials } : {};
  const needsFallback =
    Object.values(effectiveCreds).some((v) => typeof v === 'string' && v.includes('***')) ||
    (selectedProvider === 'alegra' && !effectiveCreds.token) ||
    (selectedProvider === 'siigo' && !effectiveCreds.access_key);

  if (needsFallback) {
    const stored = await resolveStoredFeCredentials(clientId, false);
    for (const [k, v] of Object.entries(stored)) {
      if (!effectiveCreds[k] || effectiveCreds[k].includes('***')) {
        effectiveCreds[k] = v;
      }
    }
  }

  if (selectedProvider === 'alegra') {
    return testAlegraConnection({ email: effectiveCreds.email || '', token: effectiveCreds.token || '' });
  }
  if (selectedProvider === 'siigo') {
    return testSiigoConnection(effectiveCreds as unknown as SiigoCredentials);
  }
  return { success: true, message: 'Proveedor por defecto (Factus / DIAN) activo.' };
}

export async function triggerAutoElectronicInvoiceIfEnabled(params: {
  clientId: string;
  invoiceId: string;
  invoiceCreatedAt: Date | string;
  totalAmount: number;
  userId?: string;
  userName?: string;
}): Promise<boolean> {
  const { clientId, invoiceId, invoiceCreatedAt, totalAmount, userId, userName } = params;
  const todayCol = getTenantLocalDateStr('America/Bogota', new Date());
  const invDateCol = getTenantLocalDateStr('America/Bogota', new Date(invoiceCreatedAt || Date.now()));
  if (invDateCol < todayCol || totalAmount <= 0) return false;

  const fiscalRootId = await resolveFiscalRootId(String(clientId), false);
  const cfgRes = await pool.query(
    `SELECT fe_provider, fe_settings, COALESCE(fiscal_mode, 'disabled') AS fiscal_mode FROM clients WHERE id = $1 LIMIT 1`,
    [fiscalRootId]
  );
  const row = cfgRes.rows[0] as Record<string, unknown> | undefined;
  if (!row) return false;

  const settings = parseJsonSettings(row.fe_settings);
  const prov = String(row.fe_provider || '').toLowerCase();
  const hasProviderReady = String(row.fiscal_mode || 'disabled') !== 'disabled' || prov === 'alegra' || prov === 'siigo';
  if (settings.autoSendOnSale !== true || !hasProviderReady) return false;

  processElectronicInvoice(String(clientId), String(invoiceId), userId, userName).catch((err: unknown) => {
    console.warn('[Auto FE POS Hook]:', err instanceof Error ? err.message : String(err));
  });
  return true;
}
