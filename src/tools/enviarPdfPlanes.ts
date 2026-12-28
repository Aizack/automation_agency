import { MetaWhatsAppService } from '../services/metaWhatsAppService';

export const enviarPdfPlanesTool = {
  execute: async (
    args: { mensaje_corto?: string },
    clientId: string,
    senderPhone: string
  ): Promise<string> => {
    if (!senderPhone) {
      return 'Error: No se detectó el número de WhatsApp del prospecto para enviar el PDF.';
    }

    const baseUrl = String(process.env.PUBLIC_APP_URL || process.env.APP_BASE_URL || 'https://frant.app').replace(/\/$/, '');
    const pdfUrl = `${baseUrl}/api/public/planes-frant-v33.pdf`;
    const caption =
      String(args?.mensaje_corto || '').trim() ||
      'Te comparto el brochure oficial de planes Frant ERP v3.3.';

    const sent = await MetaWhatsAppService.dispatchTenantMessage(clientId, senderPhone, {
      documentUrl: pdfUrl,
      filename: 'Planes_Frant_ERP_v3.3.pdf',
      text: caption,
    });

    if (!sent.success) {
      return `No se pudo adjuntar el PDF automáticamente (${sent.error || 'error de red'}). Comparte este enlace directo al prospecto: ${pdfUrl}`;
    }

    return `PDF oficial Planes_Frant_ERP_v3.3.pdf enviado correctamente al WhatsApp del prospecto (${pdfUrl}). Ahora dale tu recomendación corta en texto sin emojis.`;
  },
};
