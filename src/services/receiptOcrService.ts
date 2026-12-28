import { GoogleGenAI } from '@google/genai';
import { GEMINI_TOOLS_MODELS } from '../config/geminiModels';
import { withTimeout } from '../utils/withTimeout';

export interface ReceiptOcrResult {
  analyzed: boolean;
  is_receipt: boolean;
  is_invoice_or_bill: boolean;
  is_payment_or_invoice_document: boolean;
  document_type: string;
  bank: string | null;
  amount: number | null;
  reference: string | null;
  date: string | null;
  matches_expected_amount: boolean;
  summary: string;
}

/**
 * Clasifica y extrae datos clave de una imagen recibida por WhatsApp usando Gemini Vision:
 * - Determina si es un comprobante de pago / transferencia (Nequi, Bancolombia, Daviplata, PSE, Bre-B, datáfono)
 *   o una factura / cuenta de cobro / documento soporte.
 * - Fotos de productos, estanterías, personas, memes o capturas ajenas devuelven is_payment_or_invoice_document = false
 *   para evitar notificaciones innecesarias al dueño/administrador.
 */
export async function analyzePaymentReceiptImage(
  buffer: Buffer,
  mimeType: string,
  expectedAmount?: number | null
): Promise<ReceiptOcrResult | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !buffer || buffer.length === 0) return null;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt =
      'Analiza esta imagen con rigor y clasifícala en dos categorías:\n' +
      '1) is_receipt: true SOLO si es un comprobante de pago, transferencia bancaria, consignación, tirilla de datáfono, Nequi, Daviplata, Bancolombia, Davivienda, PSE o Bre-B.\n' +
      '2) is_invoice_or_bill: true SOLO si es una factura electrónica/POS, cuenta de cobro, recibo de caja, documento soporte o remisión con valores monetarios.\n' +
      'Si la imagen es una foto de productos, estanterías, local comercial, personas, fórmulas sin pago, memes, capturas de catálogo o cualquier otra cosa, AMBOS campos deben ser false.\n' +
      'Responde SOLO con JSON válido con las claves exactas: ' +
      '{"is_receipt": boolean, "is_invoice_or_bill": boolean, "document_type": "comprobante_pago"|"factura"|"foto_producto_o_general"|"otro", "bank": string|null, "amount": number|null, "reference": string|null, "date": string|null}. ' +
      'El campo amount debe ser número puro en COP sin símbolos ni puntos de miles.';

    const resp = await withTimeout(
      ai.models.generateContent({
        model: GEMINI_TOOLS_MODELS[0],
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: mimeType || 'image/jpeg',
                  data: buffer.toString('base64'),
                },
              },
            ],
          },
        ],
        config: { responseMimeType: 'application/json' },
      }),
      12_000,
      'ReceiptOCR'
    );

    const rawText = String(resp.text || '').trim();
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    const isReceipt = Boolean(parsed?.is_receipt);
    const isInvoiceOrBill = Boolean(parsed?.is_invoice_or_bill);
    const isPaymentOrInvoice = isReceipt || isInvoiceOrBill;
    const documentType = String(parsed?.document_type || (isReceipt ? 'comprobante_pago' : isInvoiceOrBill ? 'factura' : 'foto_producto_o_general')).slice(0, 40);
    const amount = parsed?.amount !== null && parsed?.amount !== undefined && !isNaN(Number(parsed.amount))
      ? Math.round(Number(parsed.amount))
      : null;
    const bank = parsed?.bank ? String(parsed.bank).trim().slice(0, 60) : null;
    const reference = parsed?.reference ? String(parsed.reference).trim().slice(0, 80) : null;
    const date = parsed?.date ? String(parsed.date).trim().slice(0, 40) : null;

    const exp = Number(expectedAmount || 0);
    const matches = Boolean(isPaymentOrInvoice && amount !== null && exp > 0 && Math.abs(amount - exp) <= 100);
    const fmt = (n: number) => `$${n.toLocaleString('es-CO')} COP`;
    const summary = isPaymentOrInvoice
      ? `${isReceipt ? 'Comprobante' : 'Factura/Documento'}${bank ? ` · Banco: ${bank}` : ''} · Monto OCR: ${amount !== null ? fmt(amount) : 'N/A'}${reference ? ` · Ref: ${reference}` : ''}${exp > 0 ? (matches ? ' · ✅ Coincide con factura' : ` · ⚠️ Dif. vs factura (${fmt(exp)})`) : ''}`
      : 'Imagen general (no es comprobante de pago ni factura).';

    return {
      analyzed: true,
      is_receipt: isReceipt,
      is_invoice_or_bill: isInvoiceOrBill,
      is_payment_or_invoice_document: isPaymentOrInvoice,
      document_type: documentType,
      bank,
      amount,
      reference,
      date,
      matches_expected_amount: matches,
      summary,
    };
  } catch (err: any) {
    console.warn('[ReceiptOCR] No se pudo analizar comprobante:', err?.message);
    return null;
  }
}
