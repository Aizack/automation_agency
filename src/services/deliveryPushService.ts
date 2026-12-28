import { pool } from '../database/postgres';
import { MetaWhatsAppService } from './metaWhatsAppService';
import { sanitizeTemplateParamText } from './scheduledMessageService';

const STATUS_META: Record<string, { label: string; emoji: string; detail: string }> = {
  en_preparacion: {
    label: 'En preparación',
    emoji: '👨‍🍳',
    detail: 'Estamos alistando tu pedido con todo el cuidado.',
  },
  preparing: {
    label: 'En preparación',
    emoji: '👨‍🍳',
    detail: 'Estamos alistando tu pedido con todo el cuidado.',
  },
  assigned: {
    label: 'Repartidor asignado',
    emoji: '🚴',
    detail: 'Ya asignamos un domiciliario para llevar tu pedido.',
  },
  asignado: {
    label: 'Repartidor asignado',
    emoji: '🚴',
    detail: 'Ya asignamos un domiciliario para llevar tu pedido.',
  },
  en_camino: {
    label: 'En camino',
    emoji: '🚚',
    detail: 'Tu pedido ya salió rumbo a tu dirección de entrega.',
  },
  in_transit: {
    label: 'En camino',
    emoji: '🚚',
    detail: 'Tu pedido ya salió rumbo a tu dirección de entrega.',
  },
  delivered: {
    label: 'Entregado',
    emoji: '✅',
    detail: '¡Tu pedido fue entregado! Gracias por confiar en nosotros.',
  },
  entregado: {
    label: 'Entregado',
    emoji: '✅',
    detail: '¡Tu pedido fue entregado! Gracias por confiar en nosotros.',
  },
  failed: {
    label: 'Novedad en la entrega',
    emoji: '⚠️',
    detail: 'Tuvimos un inconveniente al entregar tu pedido. Escríbenos para reagendar.',
  },
  fallido: {
    label: 'Novedad en la entrega',
    emoji: '⚠️',
    detail: 'Tuvimos un inconveniente al entregar tu pedido. Escríbenos para reagendar.',
  },
};

/**
 * Envía una notificación push por WhatsApp al cliente cuando cambia el estado de su domicilio.
 * Dentro de 24h usa texto libre; fuera de 24h hace fallback automático a la plantilla UTILITY
 * `frant_delivery_status_update`.
 */
export async function notifyCustomerDeliveryStatusChange(params: {
  clientId: string;
  invoiceId: string;
  newStatus: string;
  notes?: string | null;
}): Promise<void> {
  const cleanStatus = String(params.newStatus || '').trim().toLowerCase();
  const meta = STATUS_META[cleanStatus];
  if (!meta) return;

  try {
    const res = await pool.query(
      `SELECT i.invoice_number, i.customer_name, i.customer_phone, c.name AS business_name
       FROM invoices i
       JOIN clients c ON i.client_id = c.id
       WHERE i.id = $1 AND i.client_id = $2 LIMIT 1`,
      [params.invoiceId, params.clientId]
    );
    const row = res.rows[0];
    const phone = String(row?.customer_phone || '').trim();
    if (!phone) return;

    const customerName = String(row?.customer_name || 'Cliente').trim();
    const invoiceNum = String(row?.invoice_number || 'Pedido').trim();
    const businessName = String(row?.business_name || 'Nuestro equipo').trim();
    const extraNote = params.notes ? `\n📝 *Nota:* ${String(params.notes).trim()}` : '';

    const text =
      `${meta.emoji} *Actualización de tu pedido ${invoiceNum} — ${businessName}*\n\n` +
      `Hola ${customerName}, el estado de tu envío ahora es: *${meta.label}*.\n` +
      `${meta.detail}${extraNote}`;

    await MetaWhatsAppService.dispatchTenantMessage(params.clientId, phone, {
      text,
      templateName: 'frant_delivery_status_update',
      templateParams: [
        customerName,
        businessName,
        invoiceNum,
        sanitizeTemplateParamText(`${meta.label} — ${meta.detail}`, 180),
      ],
    });
  } catch (err: any) {
    console.warn('[Delivery Push] No se pudo notificar estado de entrega:', err?.message);
  }
}
