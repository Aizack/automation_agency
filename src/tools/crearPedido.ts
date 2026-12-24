import { pool } from '../database/postgres';
import { createCatalogOrder } from '../services/catalogService';
import { buildCustomerPaymentSummary } from '../services/tenantPaymentMethodsService';

export const crearPedidoTool = {
  name: 'crear_pedido',
  description: 'Crea un pedido real en inventario/ventas para el producto y cantidad solicitados.',
  parameters: {
    type: 'object',
    properties: {
      producto: { type: 'string', description: 'Nombre o SKU del producto solicitado' },
      cantidad: { type: 'number', description: 'Cantidad solicitada (>= 1)' },
      nombreCliente: { type: 'string', description: 'Nombre del cliente si ya lo indicó' },
      direccion: { type: 'string', description: 'Dirección de entrega si aplica domicilio' },
    },
    required: ['producto', 'cantidad'],
  },
  execute: async (
    args: { producto: string; cantidad: number; nombreCliente?: string; direccion?: string },
    clientId?: string,
    senderPhone?: string
  ): Promise<string> => {
    if (!clientId) {
      return 'No se pudo identificar el comercio para crear el pedido.';
    }

    const qty = Math.max(1, Math.floor(Number(args.cantidad || 1)));
    const search = String(args.producto || '').trim();
    if (!search) {
      return 'Indícame el nombre o SKU del producto que deseas pedir.';
    }

    try {
      const prodRes = await pool.query(
        `SELECT id, name, stock, price
         FROM products
         WHERE client_id = $1
           AND (LOWER(sku) = LOWER($2) OR LOWER(name) LIKE LOWER($3))
         ORDER BY CASE WHEN LOWER(sku) = LOWER($2) THEN 0 ELSE 1 END, stock DESC
         LIMIT 1`,
        [clientId, search, `%${search}%`]
      );

      if (prodRes.rows.length === 0) {
        return `No encontré "${search}" en el inventario de esta tienda. Puedo enviarte el enlace del catálogo o consultar otra referencia.`;
      }

      const prod = prodRes.rows[0];
      if (Number(prod.stock || 0) < qty) {
        return `Solo quedan *${Number(prod.stock || 0)}* unidad(es) disponibles de *${prod.name}*. ¿Deseas pedir esa cantidad u otra referencia?`;
      }

      const cleanPhone = String(senderPhone || '').replace(/\D/g, '') || '0000000000';
      const order = await createCatalogOrder(clientId, {
        customer_name: String(args.nombreCliente || 'Cliente WhatsApp').trim(),
        customer_phone: cleanPhone,
        customer_address: args.direccion ? String(args.direccion).trim() : '',
        delivery_method: args.direccion ? 'domicilio' : 'pickup',
        items: [{ product_id: prod.id, quantity: qty }],
      });

      const clientRow = await pool.query(`SELECT name FROM clients WHERE id = $1 LIMIT 1`, [clientId]);
      const clientDisplayName = String(clientRow.rows[0]?.name || 'la tienda');

      const paymentSummary = await buildCustomerPaymentSummary({
        clientId,
        clientName: clientDisplayName,
        customerPhone: cleanPhone,
        queueQrIfPresent: true,
      }).catch(() => null);

      const baseConfirmation = `✅ ¡Pedido *${order.invoice_number}* registrado!\n• Producto: ${qty}x *${prod.name}*\n• Total: *$${order.total_amount.toLocaleString('es-CO')} COP*\n• Estado: Pendiente de coordinación/pago.`;
      if (paymentSummary && paymentSummary.hasCustomMethods) {
        return `${baseConfirmation}\n\n${paymentSummary.text}`;
      }
      return baseConfirmation;
    } catch (err: any) {
      console.error('[Tool CrearPedido] Error:', err);
      return `No fue posible crear el pedido: ${err?.message || 'Error interno'}`;
    }
  },
};
