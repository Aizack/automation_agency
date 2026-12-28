import { pool } from '../database/postgres';
import { isFinanceWriteRole } from '../config/rolePermissions';
import { checkElectronicInvoicePermission } from './electronicInvoiceService';
import { emitFactusSupportDocument, resolveFactusSupportDocRangeId } from './factusService';
import { notifyOwnerDianRejection } from './dianAlertService';

function calculateDianNitDv(nitRaw: string): string {
  const digits = String(nitRaw || '').replace(/\D/g, '');
  if (!digits) return '0';
  const weights = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  let sum = 0;
  for (let i = 0; i < digits.length && i < weights.length; i++) {
    sum += Number(digits[digits.length - 1 - i]) * weights[i];
  }
  const rem = sum % 11;
  return String(rem > 1 ? 11 - rem : rem);
}

export interface TransmitSupportDocResult {
  success: boolean;
  statusCode?: number;
  planUpgradeRequired?: boolean;
  dianStatus?: 'accepted' | 'sandbox' | 'rejected';
  cuds?: string | null;
  externalPdfUrl?: string | null;
  externalXmlUrl?: string | null;
  documentNumber?: string;
  fiscalClientId?: string;
  message?: string;
  error?: string;
}

interface SupportDocDbRow {
  id: string;
  document_number: string;
  provider_name: string;
  provider_doc_type?: string | null;
  provider_doc_number?: string | null;
  provider_dv?: string | null;
  provider_address?: string | null;
  provider_email?: string | null;
  provider_phone?: string | null;
  municipality_code?: string | null;
  concept: string;
  description?: string | null;
  subtotal_amount?: string | number | null;
  withholding_rate?: string | number | null;
  withholding_amount?: string | number | null;
  payment_method?: string | null;
  status?: string | null;
  dian_status?: string | null;
  cuds?: string | null;
}

function buildFactusSupportDocPayload(
  doc: SupportDocDbRow,
  supportDocRangeId?: number
): Record<string, unknown> {
  const docNumClean = String(doc.provider_doc_number || '').replace(/\D/g, '') || '222222222222';
  const docTypeUpper = String(doc.provider_doc_type || 'CC').toUpperCase();
  const computedDv = docTypeUpper === 'NIT'
    ? (doc.provider_dv && String(doc.provider_dv).trim() !== '' ? String(doc.provider_dv).trim() : calculateDianNitDv(docNumClean))
    : undefined;
  const subtotalNum = Number(doc.subtotal_amount || 0);
  const wRate = Number(doc.withholding_rate || 0);
  const wAmt = Number(doc.withholding_amount || 0);

  return {
    ...(supportDocRangeId ? { numbering_range_id: supportDocRangeId } : {}),
    reference_code: doc.document_number,
    observation: `${doc.concept}${doc.description ? ` — ${doc.description}` : ''}`,
    payment_method_code: String(doc.payment_method || '').toLowerCase().includes('por_pagar') ? '30' : '10',
    provider: {
      identification_document_id: docTypeUpper === 'NIT' ? '6' : docTypeUpper === 'CE' ? '5' : '3',
      identification: docNumClean,
      ...(computedDv !== undefined ? { dv: computedDv } : {}),
      trade_name: doc.provider_name,
      names: doc.provider_name,
      address: doc.provider_address || 'Colombia',
      email: doc.provider_email || 'sin_correo@proveedor.co',
      phone: doc.provider_phone || '3000000000',
      country_id: '45',
      municipality_id: doc.municipality_code || '11001',
    },
    items: [
      {
        code_reference: doc.document_number,
        name: doc.concept,
        quantity: 1,
        discount_rate: 0,
        price: subtotalNum,
        unit_measure_id: 70,
        standard_code_id: 1,
        ...(wAmt > 0 && wRate > 0 ? { withholding_taxes: [{ code: '06', withholding_tax_rate: wRate }] } : {}),
      },
    ],
  };
}

/**
 * Valida permisos contables, cupo anual Factus y transmite un Documento Soporte (CUDS) ante la DIAN.
 */
export async function transmitSupportDocumentToDian(params: {
  clientId: string;
  docId: string;
  actorUser: unknown;
}): Promise<TransmitSupportDocResult> {
  const { clientId, docId, actorUser } = params;

  if (!isFinanceWriteRole(actorUser)) {
    return {
      success: false,
      statusCode: 403,
      error: 'Solo Administrador o Contabilidad pueden transmitir Documentos Soporte a la DIAN.',
    };
  }

  const docRes = await pool.query(
    `SELECT * FROM support_documents WHERE id = $1 AND client_id = $2 LIMIT 1`,
    [docId, clientId]
  );
  if (docRes.rows.length === 0) {
    return { success: false, statusCode: 404, error: 'Documento Soporte no encontrado.' };
  }

  const doc = docRes.rows[0] as SupportDocDbRow;
  if (doc.status === 'annulled') {
    return { success: false, statusCode: 400, error: 'No puedes transmitir un Documento Soporte anulado.' };
  }
  if (doc.dian_status === 'accepted' && doc.cuds) {
    return {
      success: false,
      statusCode: 400,
      error: `Este Documento Soporte ya fue aceptado ante la DIAN (CUDS: ${doc.cuds}).`,
    };
  }

  const permCheck = await checkElectronicInvoicePermission(clientId);
  if (!permCheck.allowed) {
    return {
      success: false,
      statusCode: 403,
      planUpgradeRequired: Boolean(permCheck.planUpgradeRequired),
      error: permCheck.reason || 'Sin cupo o paquete anual DIAN activo para transmitir CUDS.',
    };
  }

  const fiscalClientId = permCheck.fiscalClientId || clientId;
  const supportDocRangeId = await resolveFactusSupportDocRangeId(fiscalClientId);
  if (!supportDocRangeId) {
    return {
      success: false,
      statusCode: 400,
      error: 'No hay un rango de numeración activo de Documento Soporte configurado en Factus para este NIT. Configura el rango DS (sin mezclarlo con FV) en Facturación Electrónica.',
    };
  }
  const payload = buildFactusSupportDocPayload(doc, supportDocRangeId);
  const factusRes = await emitFactusSupportDocument(fiscalClientId, payload);

  if (!factusRes.success) {
    await pool.query(`UPDATE support_documents SET dian_status = 'rejected' WHERE id = $1`, [docId]);
    notifyOwnerDianRejection({
      clientId: fiscalClientId,
      documentType: 'DS',
      documentNumber: doc.document_number,
      provider: 'factus',
      errorDetail: factusRes.error || 'Factus rechazó la transmisión del Documento Soporte.',
    }).catch(() => {});
    return {
      success: false,
      statusCode: 400,
      dianStatus: 'rejected',
      error: factusRes.error || 'Factus rechazó la transmisión del Documento Soporte.',
    };
  }

  const nextStatus: 'accepted' | 'sandbox' = permCheck.sandboxOnly ? 'sandbox' : 'accepted';
  await pool.query(
    `UPDATE support_documents
     SET cuds = $1,
         external_document_id = $2,
         external_pdf_url = $3,
         external_xml_url = $4,
         qr_code_url = $5,
         dian_status = $6,
         official_dian_number = COALESCE($7, official_dian_number),
         status = CASE WHEN $6 IN ('accepted', 'sandbox') THEN $6 ELSE status END
     WHERE id = $8`,
    [
      factusRes.cuds || null,
      factusRes.externalId || null,
      factusRes.pdfUrl || null,
      factusRes.xmlUrl || null,
      factusRes.qr || null,
      nextStatus,
      factusRes.officialNumber || null,
      docId,
    ]
  );

  // Descontar de la bolsa anual FE/NC/ND/CUDS del NIT emisor únicamente cuando se valida en producción
  if (nextStatus === 'accepted') {
    await pool.query(
      `UPDATE clients
       SET dian_annual_docs_used = COALESCE(dian_annual_docs_used, 0) + 1,
           electronic_invoices_used = COALESCE(electronic_invoices_used, 0) + 1
       WHERE id = $1`,
      [fiscalClientId]
    );
  }

  return {
    success: true,
    statusCode: 200,
    dianStatus: nextStatus,
    cuds: factusRes.cuds || null,
    externalPdfUrl: factusRes.pdfUrl || null,
    externalXmlUrl: factusRes.xmlUrl || null,
    documentNumber: doc.document_number,
    fiscalClientId,
    message:
      nextStatus === 'sandbox'
        ? 'Documento Soporte validado en Sandbox DIAN.'
        : 'Documento Soporte transmitido y aceptado ante la DIAN (CUDS generado).',
  };
}
