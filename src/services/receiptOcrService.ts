import { GoogleGenAI } from '@google/genai';
import { GEMINI_TOOLS_MODELS } from '../config/geminiModels';
import { withTimeout } from '../utils/withTimeout';

export interface ReceiptOcrResult {
  analyzed: boolean;
  is_receipt: boolean;
  bank: string | null;
  amount: number | null;
  reference: string | null;
  date: string | null;
  matches_expected_amount: boolean;
  summary: string;
}

/**
 * Extrae datos clave de un comprobante bancario (Nequi, Bancolombia, Daviplata, PSE, Bre-B)
 * usando Gemini Vision para agilizar la validación humana del dueño sin marcar pagado automáticamente.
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
      'Analiza esta imagen y determina si es un comprobante de pago o transferencia bancaria en Colombia ' +
      '(Nequi, Bancolombia, Daviplata, Davivienda, PSE, Bre-B, datáfono, etc.). ' +
      'Responde SOLO con JSON válido con las claves exactas: ' +
      '{"is_receipt": boolean, "bank": string|null, "amount": number|null, "reference": string|null, "date": string|null}. ' +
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
    const amount = parsed?.amount !== null && parsed?.amount !== undefined && !isNaN(Number(parsed.amount))
      ? Math.round(Number(parsed.amount))
      : null;
    const bank = parsed?.bank ? String(parsed.bank).trim().slice(0, 60) : null;
    const reference = parsed?.reference ? String(parsed.reference).trim().slice(0, 80) : null;
    const date = parsed?.date ? String(parsed.date).trim().slice(0, 40) : null;

    const exp = Number(expectedAmount || 0);
    const matches = Boolean(isReceipt && amount !== null && exp > 0 && Math.abs(amount - exp) <= 100);
    const fmt = (n: number) => `$${n.toLocaleString('es-CO')} COP`;
    const summary = isReceipt
      ? `Banco: ${bank || 'No detectado'} · Monto OCR: ${amount !== null ? fmt(amount) : 'N/A'}${reference ? ` · Ref: ${reference}` : ''}${exp > 0 ? (matches ? ' · ✅ Coincide con factura' : ` · ⚠️ Dif. vs factura (${fmt(exp)})`) : ''}`
      : 'Imagen no identificada como comprobante bancario.';

    return {
      analyzed: true,
      is_receipt: isReceipt,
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
