/**
 * Utilidades compartidas de timeout para evitar bloqueos indefinidos en llamadas LLM o HTTP.
 */

export class TimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label} excedió el límite de ${ms}ms`);
    this.name = 'TimeoutError';
  }
}

/**
 * Envuelve una promesa con un límite estricto de tiempo y limpia siempre el timer al finalizar.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string = 'Operación'
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(label, ms)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Ejecuta `fetch` con AbortSignal.timeout preservando señales externas cuando existan.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = 12000
): Promise<Response> {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = init.signal
    ? AbortSignal.any([init.signal, timeoutSignal])
    : timeoutSignal;

  return fetch(url, {
    ...init,
    signal,
  });
}
