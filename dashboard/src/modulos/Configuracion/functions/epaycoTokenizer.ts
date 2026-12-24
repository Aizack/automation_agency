import type { TokenizedCardPayload } from '../types/subscription.types';

interface CryptoJsGlobal {
  enc: {
    Utf8: {
      parse: (value: string) => unknown;
    };
  };
  AES: {
    encrypt: (message: unknown, key: string) => { toString: () => string };
  };
}

interface EpaycoBrowserWindow extends Window {
  CryptoJS?: CryptoJsGlobal;
  validate3ds?: (txData: Record<string, unknown>, env?: string, timeoutMs?: number) => Promise<unknown>;
}

const EPAYCO_SCRIPT_URL = 'https://checkout.epayco.co/epayco.min.js';
const THREEDS_SCRIPT_URL = 'https://multimedia.epayco.co/general/3DS/validateThreeds.min.js';
const EPAYCO_API_BASE = 'https://api.secure.payco.co';

const loadedScripts = new Map<string, Promise<void>>();

function loadExternalScript(src: string): Promise<void> {
  const existing = loadedScripts.get(src);
  if (existing) return existing;

  const promise = new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loadedScripts.delete(src);
      reject(new Error(`No se pudo cargar el script oficial de seguridad: ${src}`));
    };
    document.head.appendChild(script);
  });

  loadedScripts.set(src, promise);
  return promise;
}

function detectCardBrand(digits: string): string {
  if (/^4/.test(digits)) return 'VISA';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'MASTERCARD';
  if (/^3[47]/.test(digits)) return 'AMEX';
  if (/^3(?:0[0-5]|[68])/.test(digits)) return 'DINERS';
  return 'TARJETA';
}

function isValidLuhn(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let doubleNext = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (doubleNext) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    doubleNext = !doubleNext;
  }
  return sum % 10 === 0;
}

function normalizeExpYear(rawYear: string): string {
  const clean = rawYear.replace(/\D/g, '');
  if (clean.length === 2) return `20${clean}`;
  return clean;
}

function isValidExpiry(expMonth: string, expYear: string): boolean {
  const m = Number(expMonth);
  const y = Number(normalizeExpYear(expYear));
  if (!Number.isInteger(m) || m < 1 || m > 12) return false;
  if (!Number.isInteger(y) || y < 2024 || y > 2045) return false;
  const expiryEnd = new Date(y, m, 0, 23, 59, 59);
  return expiryEnd.getTime() >= Date.now();
}

function buildMaskedCard(digits: string): string {
  const last4 = digits.slice(-4);
  if (digits.length <= 10) return `******${last4}`;
  return `${digits.slice(0, 6)}******${last4}`;
}

/**
 * Tokeniza la tarjeta DIRECTAMENTE desde el navegador contra ePayco/Davipay usando solo EPAYCO_PUBLIC_KEY.
 * Ningún número de tarjeta ni CVC viaja nunca al backend de Frant ERP (Zero PCI DSS).
 */
export async function tokenizeCardInBrowser(params: {
  publicKey: string;
  cardNumber: string;
  expMonth: string;
  expYear: string;
  cvc: string;
  holderName: string;
  holderEmail: string;
}): Promise<TokenizedCardPayload> {
  const digits = params.cardNumber.replace(/\D/g, '');
  const cleanMonth = params.expMonth.replace(/\D/g, '').padStart(2, '0');
  const cleanYear = normalizeExpYear(params.expYear);
  const cleanCvc = params.cvc.replace(/\D/g, '');
  const holderName = params.holderName.trim();
  const holderEmail = params.holderEmail.trim();

  if (!isValidLuhn(digits)) {
    throw new Error('Número de tarjeta inválido. Verifica los dígitos ingresados.');
  }
  if (!isValidExpiry(cleanMonth, cleanYear)) {
    throw new Error('La fecha de expiración (MM/YYYY) es inválida o está vencida.');
  }
  if (cleanCvc.length < 3 || cleanCvc.length > 4) {
    throw new Error('Código CVC inválido (debe tener 3 o 4 dígitos).');
  }
  if (!holderName || !holderEmail.includes('@')) {
    throw new Error('Ingresa el nombre completo y correo válido del titular.');
  }

  const brand = detectCardBrand(digits);
  const last4 = digits.slice(-4);
  const mask = buildMaskedCard(digits);

  // Modo dev offline sin llave pública configurada: jamás envía PAN/CVV al servidor
  if (!params.publicKey) {
    const suffix = Math.random().toString(16).slice(2, 12);
    return {
      tokenCard: `mock_browser_tok_${Date.now()}_${suffix}`,
      brand,
      last4,
      mask,
      expMonth: cleanMonth,
      expYear: cleanYear,
    };
  }

  await loadExternalScript(EPAYCO_SCRIPT_URL);
  const win = window as EpaycoBrowserWindow;
  const CryptoJS = win.CryptoJS;
  if (!CryptoJS?.AES?.encrypt || !CryptoJS?.enc?.Utf8) {
    throw new Error('No se inicializó CryptoJS del script oficial de Davipay/ePayco.');
  }

  const sessionId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  const encRes = await fetch(`${EPAYCO_API_BASE}/token/encrypt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ public_key: params.publicKey, session: sessionId }),
  });
  const encJson = (await encRes.json().catch(() => ({}))) as { data?: { token?: string }; message?: string };
  const sessionSecret = encJson?.data?.token;
  if (!encRes.ok || !sessionSecret) {
    throw new Error(encJson?.message || 'Davipay no pudo iniciar sesión segura de tokenización.');
  }

  const aesField = (plain: string) =>
    CryptoJS.AES.encrypt(CryptoJS.enc.Utf8.parse(plain), sessionSecret).toString();

  const payload = [
    { type: 'name', value: aesField(holderName) },
    { type: 'email', value: aesField(holderEmail) },
    { type: 'number', value: aesField(digits) },
    { type: 'cvc', value: aesField(cleanCvc) },
    { type: 'date_exp', value: aesField(`${cleanMonth}/${cleanYear}`) },
    { type: 'publicKey', value: params.publicKey },
    { type: 'session', value: sessionId },
  ];

  const tokRes = await fetch(`${EPAYCO_API_BASE}/token/tokenize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ values: JSON.stringify(payload) }),
  });
  const tokJson = (await tokRes.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: { status?: string; token?: string; description?: string };
  };

  const tokenCard = tokJson?.data?.token;
  if (!tokRes.ok || !tokenCard) {
    throw new Error(tokJson?.data?.description || tokJson?.message || 'Davipay rechazó la tokenización de la tarjeta.');
  }

  return {
    tokenCard,
    brand,
    last4,
    mask,
    expMonth: cleanMonth,
    expYear: cleanYear,
  };
}

/**
 * Ejecuta el reto oficial 3DS de ePayco/Davipay (`validateThreeds.min.js`) cuando charge.create devuelve objeto `3DS`.
 */
export async function runEpayco3dsChallenge(params: {
  transactionData: Record<string, unknown>;
  isTest: boolean;
}): Promise<{ completed: boolean; success: boolean; refPayco?: string }> {
  await loadExternalScript(THREEDS_SCRIPT_URL);
  const win = window as EpaycoBrowserWindow;
  if (typeof win.validate3ds !== 'function') {
    throw new Error('No se encontró validate3ds tras cargar validateThreeds.min.js.');
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (outcome: { completed: boolean; success: boolean; refPayco?: string }) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      resolve(outcome);
    };

    const onMessage = (evt: MessageEvent<unknown>) => {
      if (evt.origin !== window.location.origin) return;
      const d = evt.data as { ref_payco?: unknown; success?: boolean } | null;
      if (d && (typeof d.success === 'boolean' || d.ref_payco !== undefined)) {
        finish({
          completed: true,
          success: Boolean(d.success),
          refPayco: d.ref_payco ? String(d.ref_payco) : undefined,
        });
      }
    };

    window.addEventListener('message', onMessage);
    win.validate3ds?.(params.transactionData, params.isTest ? 'test' : 'prod', 300000).catch(() => {
      finish({ completed: false, success: false });
    });

    setTimeout(() => {
      finish({ completed: false, success: false });
    }, 310000);
  });
}
