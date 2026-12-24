/**
 * Configuración centralizada de modelos Gemini (Fuente única de verdad - Dic 2026)
 * -------------------------------------------------------------------------------
 * - Atención al cliente / WhatsApp / Transcripción / Tareas simples:
 *     `gemini-3.5-flash-lite` (~488ms, costo mínimo, 0 tokens de pensamiento)
 *     con fallback automático a `gemini-flash-lite-latest` y `gemini-3.8-flash`.
 * - Soporte IA Operativo (tool-calling financiero multi-paso):
 *     `gemini-3.8-flash` con `thinkingBudget: 0` (~1.3s, máxima precisión en herramientas)
 *     con fallback automático a `gemini-3.5-flash-lite` y `gemini-flash-lite-latest`.
 */

export const GEMINI_LITE_PRIMARY =
  process.env.GEMINI_LITE_MODEL || 'gemini-3.5-flash-lite';

export const GEMINI_DEFAULT_CHAT_MODEL =
  process.env.GEMINI_MODEL || GEMINI_LITE_PRIMARY;

export const GEMINI_LITE_MODELS: string[] = Array.from(
  new Set([
    process.env.GEMINI_LITE_MODEL || 'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3.8-flash',
  ])
);

export const GEMINI_TRANSCRIPTION_MODELS: string[] = Array.from(
  new Set([
    process.env.AUDIO_TRANSCRIPTION_MODEL || 'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3.8-flash',
  ])
);

export const GEMINI_TOOLS_MODELS: string[] = Array.from(
  new Set([
    process.env.GEMINI_TOOLS_MODEL || 'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
  ])
);

/**
 * Construye `config` para `@google/genai` aplicando `thinkingBudget: 0` solo en modelos
 * que lo soportan (`gemini-3.8-flash`). Los modelos `*-flash-lite*` ya operan sin
 * tokens de pensamiento y rechazan `thinkingConfig` con HTTP 400.
 */
export function buildGeminiConfig(
  modelName: string,
  baseConfig: Record<string, any> = {}
): Record<string, any> {
  const cfg: Record<string, any> = { ...baseConfig };
  if (modelName === 'gemini-3.8-flash') {
    cfg.thinkingConfig = { thinkingBudget: 0 };
  }
  return cfg;
}

/**
 * Estima costo en USD según modelo Gemini ejecutado (tarifas por 1M tokens).
 */
export function estimateGeminiCostUsd(
  modelName: string,
  inputTokens: number,
  outputTokens: number
): number {
  const clean = String(modelName || '').toLowerCase();
  let inRatePer1M = 0.25;
  let outRatePer1M = 1.5;

  if (clean.includes('3.8-flash') || clean.includes('4-flash')) {
    inRatePer1M = 0.75;
    outRatePer1M = 3.75;
  } else if (clean.includes('embedding')) {
    inRatePer1M = 0.10;
    outRatePer1M = 0;
  }

  return (
    (Math.max(0, Number(inputTokens || 0)) * inRatePer1M) / 1_000_000 +
    (Math.max(0, Number(outputTokens || 0)) * outRatePer1M) / 1_000_000
  );
}
