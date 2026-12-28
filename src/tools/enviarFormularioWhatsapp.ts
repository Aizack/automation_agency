import { sendWhatsappFormToPhone } from '../services/whatsappFormsService';

export const enviarFormularioWhatsappTool = {
  name: 'enviar_formulario_whatsapp',
  execute: async (
    args: { slug_o_id: string; mensaje_intro?: string },
    clientId: string,
    senderPhone: string
  ): Promise<string> => {
    const slugOrId = String(args?.slug_o_id || '').trim();
    if (!slugOrId) {
      return 'ERROR: Debes indicar el slug o ID del formulario a enviar.';
    }
    if (!senderPhone) {
      return 'ERROR: No se detectó el teléfono WhatsApp del cliente.';
    }
    const result = await sendWhatsappFormToPhone({
      clientId,
      formIdOrSlug: slugOrId,
      targetPhone: senderPhone,
      introText: args?.mensaje_intro ? String(args.mensaje_intro).trim() : undefined,
    });
    if (!result.success) {
      return `ERROR enviando formulario: ${result.error || 'Error desconocido'}`;
    }
    return `ÉXITO: Formulario enviado por WhatsApp en modo ${
      result.mode === 'meta_flow' ? 'WhatsApp Flow nativo' : 'enlace móvil'
    } (${result.url}). Confírmale brevemente al cliente que ya puede completarlo.`;
  },
};
