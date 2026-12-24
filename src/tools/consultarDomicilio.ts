import { ERPBridgeService } from '../services/erpBridgeService';

interface ConsultarDomicilioArgs {
  invoiceNumber?: string;
  orderId?: string;
}

export const consultarDomicilioTool = {
  execute: async (
    args: ConsultarDomicilioArgs,
    clientId: string,
    senderPhone?: string,
    isVerifiedAdmin: boolean = false
  ): Promise<string> => {
    try {
      const result = await ERPBridgeService.consultarDomicilio(clientId, {
        ...args,
        senderPhone,
        isVerifiedAdmin,
      });
      if (!result.success) {
        return `Error consultando domicilio: ${result.error}`;
      }

      if (result.count === 0 || !result.deliveryId) {
        return result.message || 'No se encontró un registro de envío asociado a tu cuenta.';
      }

      const stateMap: Record<string, string> = {
        pendiente: '⏳ Pendiente de despacho',
        pending: '⏳ Pendiente de despacho',
        assigned: '🚴 Repartidor asignado',
        asignado: '🚴 Repartidor asignado',
        en_camino: '🚚 En camino',
        in_transit: '🚚 En camino',
        entregado: '✅ Entregado',
        delivered: '✅ Entregado',
        fallido: '❌ Intento de entrega fallido',
        failed: '❌ Intento de entrega fallido',
      };

      const estadoLabel = stateMap[String(result.estadoEnvio || '').toLowerCase()] || result.estadoEnvio;
      let response = `🛵 *Estado de Envío / Domicilio:*\n\n`;
      response += `🧾 Factura: *${result.factura || 'N/A'}*\n`;
      response += `📦 Estado: *${estadoLabel}*\n`;
      response += `👤 Repartidor: ${result.repartidor}\n`;
      if (result.telefonoRepartidor && result.telefonoRepartidor !== 'N/A') {
        response += `📞 Teléfono Repartidor: ${result.telefonoRepartidor}\n`;
      }
      if (result.direccion) {
        response += `📍 Dirección de entrega: ${result.direccion}\n`;
      }
      return response;
    } catch (err: any) {
      console.error('[Tool ConsultarDomicilio] Error:', err);
      return `Error consultando domicilio: ${err.message}`;
    }
  },
};
