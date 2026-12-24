import { ERPBridgeService } from '../services/erpBridgeService';

interface ReportarPagoArgs {
  invoiceNumber: string;
  montoPagado: number;
}

export const reportarPagoTool = {
  execute: async (
    args: ReportarPagoArgs,
    clientId: string,
    senderPhone?: string,
    isVerifiedAdmin: boolean = false
  ): Promise<string> => {
    try {
      const result = await ERPBridgeService.reportarPago(clientId, {
        ...args,
        senderPhone,
        isVerifiedAdmin,
      });
      if (!result.success) {
        return `Error: ${result.error}`;
      }
      return result.message || 'Solicitud de verificación de pago procesada.';
    } catch (err: any) {
      console.error('[Tool ReportarPago] Error:', err);
      return `Error reportando el pago: ${err.message}`;
    }
  },
};
