import {
  normalizePhoneForSchedule,
  parseScheduledDateTimeBogota,
  scheduleWhatsAppMessage,
} from '../services/scheduledMessageService';

export interface ProgramarRecordatorioArgs {
  telefono?: string;
  mensaje: string;
  fecha_hora_programada: string;
  template_name?: string;
}

export const programarRecordatorioTool = {
  execute: async (
    args: ProgramarRecordatorioArgs,
    clientId: string,
    senderPhone: string,
    isVerifiedAdmin: boolean
  ): Promise<string> => {
    if (!isVerifiedAdmin && clientId !== 'admin') {
      return 'Error de Seguridad: Solo administradores verificados en Modo Dueño pueden programar recordatorios proactivos por WhatsApp.';
    }

    const rawTarget = String(args?.telefono || '').trim();
    const targetPhone =
      !isVerifiedAdmin
        ? normalizePhoneForSchedule(senderPhone)
        : !rawTarget || /^(?:yo|mi|m[ií]o|admin|este|mismo)$/i.test(rawTarget)
          ? normalizePhoneForSchedule(senderPhone)
          : normalizePhoneForSchedule(rawTarget);

    if (!targetPhone) {
      return 'Error: Debes indicar un número de teléfono WhatsApp válido en formato E.164 (ej. 573046247664).';
    }

    const mensaje = String(args?.mensaje || '').trim();
    if (!mensaje) {
      return 'Error: El mensaje del recordatorio no puede estar vacío.';
    }

    const parsedDate = parseScheduledDateTimeBogota(args?.fecha_hora_programada);
    if (!parsedDate) {
      return `Error: Fecha/hora inválida ("${String(args?.fecha_hora_programada || '')}"). Usa formato ISO-8601, por ejemplo 2026-12-28T10:30:00-05:00.`;
    }

    try {
      const record = await scheduleWhatsAppMessage({
        clientId,
        phoneNumber: targetPhone,
        messageBody: mensaje,
        scheduledAt: parsedDate,
        templateName: args?.template_name || null,
        createdBy: `wa_admin:${normalizePhoneForSchedule(senderPhone) || senderPhone}`,
      });

      const formattedBogota = new Intl.DateTimeFormat('es-CO', {
        timeZone: 'America/Bogota',
        dateStyle: 'full',
        timeStyle: 'short',
      }).format(new Date(record.scheduled_at));

      return (
        `✅ Recordatorio programado correctamente en la cola autónoma.\n` +
        `• ID Job: ${record.id}\n` +
        `• Destino: +${record.phone_number}\n` +
        `• Fecha/Hora (Colombia): ${formattedBogota}\n` +
        `• Estado: ${record.status}\n` +
        `• Modo de envío: Automático (texto directo si la ventana de 24h está abierta, o plantilla Meta aprobada 'frant_scheduled_reminder' si está fuera de ventana).`
      );
    } catch (err: any) {
      return `Error programando el recordatorio: ${err?.message || 'Error interno'}`;
    }
  },
};
