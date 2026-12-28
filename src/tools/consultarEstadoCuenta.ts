import { ERPBridgeService } from '../services/erpBridgeService';
import { buildTemporaryInvoicePdfUrl } from '../services/signedDownloadService';

interface ConsultarEstadoCuentaArgs {
  clienteName?: string;
  documentNumber?: string;
}

export const consultarEstadoCuentaTool = {
  execute: async (
    args: ConsultarEstadoCuentaArgs,
    clientId: string,
    senderPhone?: string,
    isVerifiedAdmin: boolean = false
  ): Promise<string> => {
    try {
      const result = await ERPBridgeService.consultarEstadoCuenta(clientId, {
        ...args,
        senderPhone,
        isVerifiedAdmin,
      });
      if (!result.success) {
        return `Error consultando estado de cuenta: ${result.error}`;
      }

      if (!result.invoices || result.invoices.length === 0) {
        return 'No se encontraron facturas pendientes o en mora asociadas.';
      }

      const formattedInvoices = result.invoices
        .map((inv) => {
          const formattedDueDate = inv.fechaVencimiento
            ? new Date(inv.fechaVencimiento).toLocaleDateString('es-CO')
            : 'N/A';
          const formattedAmount = new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: 'COP',
            minimumFractionDigits: 0,
          }).format(inv.saldoPendiente > 0 ? inv.saldoPendiente : inv.montoTotal);

          const statusLabel = inv.estado === 'overdue' ? '🔴 MORA' : inv.estado === 'paid' ? '✅ PAGADA' : '🟡 PENDIENTE';
          const tempPdfUrl = inv.id ? buildTemporaryInvoicePdfUrl(clientId, inv.id, 15 * 60) : '';
          return `🧾 *Factura ${inv.numeroFactura}* - ${inv.cliente}\n  💵 Saldo: ${formattedAmount}\n  📅 Vence: ${formattedDueDate}\n  🏷️ Estado: ${statusLabel}${tempPdfUrl ? `\n  📄 Ver/Descargar (válido 15 min): ${tempPdfUrl}` : ''}`;
        })
        .join('\n\n');

      return `📊 *Estado de Cuenta / Cartera:*\n\n${formattedInvoices}`;
    } catch (err: any) {
      console.error('[Tool ConsultarEstadoCuenta] Error:', err);
      return `Error consultando estado de cuenta: ${err.message}`;
    }
  },
};
