import { pool } from '../database/postgres';
import { MetaWhatsAppService } from './metaWhatsAppService';
import { sanitizeTemplateParamText } from './scheduledMessageService';

/**
 * Envía una alerta proactiva por WhatsApp al dueño (`owner_phone`) cuando la DIAN
 * o el proveedor tecnológico (Factus/Alegra/Siigo) rechaza una Factura, Nota Crédito o Documento Soporte.
 */
export async function notifyOwnerDianRejection(params: {
  clientId: string;
  documentType: 'FE' | 'NC' | 'DS';
  documentNumber: string;
  provider?: string;
  errorDetail: string;
}): Promise<void> {
  try {
    const res = await pool.query(
      `SELECT c.name, c.owner_phone, p.owner_phone AS parent_owner_phone
       FROM clients c
       LEFT JOIN clients p ON c.parent_client_id = p.id
       WHERE c.id = $1 LIMIT 1`,
      [params.clientId]
    );
    const row = res.rows[0];
    const ownerPhone = String(row?.owner_phone || row?.parent_owner_phone || '').trim();
    if (!ownerPhone) return;

    const businessName = String(row?.name || 'Tu negocio').trim();
    const docLabel =
      params.documentType === 'DS'
        ? 'Documento Soporte'
        : params.documentType === 'NC'
          ? 'Nota Crédito'
          : 'Factura Electrónica';
    const shortErr = sanitizeTemplateParamText(params.errorDetail || 'Rechazo de validación DIAN', 240);

    const text =
      `🚨 *Alerta DIAN — ${businessName}*\n` +
      `Se rechazó el envío de *${docLabel} ${params.documentNumber}*${params.provider ? ` (${params.provider.toUpperCase()})` : ''}.\n\n` +
      `📋 *Motivo:* ${shortErr}\n\n` +
      `💡 Revisa los datos del tercero/numeración en el ERP y vuelve a transmitir.`;

    await MetaWhatsAppService.dispatchTenantMessage(params.clientId, ownerPhone, {
      text,
      templateName: 'frant_dian_rejection_alert',
      templateParams: [businessName, `${docLabel} ${params.documentNumber}`, shortErr],
    });
  } catch (err: any) {
    console.warn('[DIAN Alert] No se pudo enviar alerta push al dueño:', err?.message);
  }
}
