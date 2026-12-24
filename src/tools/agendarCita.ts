import { pool } from '../database/postgres';
import { getAppointmentAvailabilityForDate } from '../services/appointmentAvailabilityService';

export const agendarCitaTool = {
  name: 'agendar_cita',
  description: 'Agenda o reserva una cita en una fecha y hora específicas verificando disponibilidad real.',
  parameters: {
    type: 'object',
    properties: {
      fecha: {
        type: 'string',
        description: 'Fecha de la cita en formato YYYY-MM-DD (ej. 2026-12-20)',
      },
      hora: {
        type: 'string',
        description: 'Hora de la cita en formato HH:MM 24h (ej. 14:30)',
      },
      nombre: {
        type: 'string',
        description: 'Nombre completo del cliente que agenda',
      },
    },
    required: ['fecha', 'hora', 'nombre'],
  },
  execute: async (
    args: { fecha: string; hora: string; nombre: string },
    clientId?: string,
    customerPhone?: string
  ): Promise<string> => {
    if (!clientId) {
      return 'Error: No se pudo identificar la tienda para agendar la cita.';
    }

    const cleanDate = String(args.fecha || '').trim();
    const cleanHour = String(args.hora || '').trim().slice(0, 5);
    const cleanPhone = String(customerPhone || '').replace(/\D/g, '') || '0000000000';

    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || !/^\d{2}:\d{2}$/.test(cleanHour)) {
      return 'Formato inválido. Indica fecha YYYY-MM-DD y hora HH:MM (ej. 2026-12-20 a las 14:30).';
    }

    try {
      const availability = await getAppointmentAvailabilityForDate(clientId, cleanDate);
      if (availability.blocked) {
        return `Lo siento, el día ${cleanDate} no hay atención (${availability.reason || 'día bloqueado'}). Por favor elige otra fecha.`;
      }

      if (!availability.availableSlots.includes(cleanHour)) {
        const nextSlots = availability.availableSlots.slice(0, 5).join(', ');
        return nextSlots
          ? `La franja ${cleanHour} del ${cleanDate} no está disponible. Horarios libres ese día: ${nextSlots}. ¿Cuál prefieres?`
          : `No quedan horarios disponibles el ${cleanDate}. ¿Deseas revisar otro día?`;
      }

      const timestamp = `${cleanDate} ${cleanHour}:00`;
      await pool.query(
        `INSERT INTO appointments (client_id, customer_phone, customer_name, appointment_date, status)
         VALUES ($1, $2, $3, $4::timestamp, 'confirmed')`,
        [clientId, cleanPhone, String(args.nombre || 'Cliente').trim(), timestamp]
      );

      return `✅ Cita confirmada para el *${cleanDate}* a las *${cleanHour}* a nombre de *${args.nombre}*. ¡Te esperamos!`;
    } catch (err: any) {
      console.error('[Tool Agendar Cita] Error insertando cita en BD:', err.message);
      return `No se pudo agendar la cita en este momento: ${err.message}`;
    }
  },
};
