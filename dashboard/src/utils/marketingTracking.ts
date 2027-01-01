export type MetaPixelStandardEvent = 'Lead' | 'InitiateCheckout' | 'StartTrial' | 'ViewContent';

interface FbqWindow extends Window {
  fbq?: (action: 'track', eventName: string, params?: Record<string, unknown>) => void;
}

export interface CookieConsentPreferences {
  essential: true;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
  version: string;
}

const STORAGE_KEY = 'frant_attribution_params_v1';
const COOKIE_CONSENT_KEY = 'frant_cookie_consent_v2_2027';
const LEGACY_NOTICE_KEY = 'frant_legal_notice_accepted_2026_12';
const COOKIE_CONSENT_VERSION = '2027-01';
const TRACKED_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'ctwa_clid'] as const;

export const COOKIE_PREFERENCES_EVENT = 'frant:open-cookie-preferences';
export const WHATSAPP_SALES_PHONE = '573332792837';
export const WHATSAPP_SALES_DISPLAY = '+57 333 2792837';
export const SUPPORT_EMAIL = 'contacto@diazlab.online';

export function getCookieConsentPreferences(): CookieConsentPreferences | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        essential: true,
        analytics: Boolean(parsed.analytics),
        marketing: Boolean(parsed.marketing),
        updatedAt: String(parsed.updatedAt || ''),
        version: String(parsed.version || COOKIE_CONSENT_VERSION),
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function saveCookieConsentPreferences(prefs: {
  analytics: boolean;
  marketing: boolean;
}): CookieConsentPreferences {
  const saved: CookieConsentPreferences = {
    essential: true,
    analytics: Boolean(prefs.analytics),
    marketing: Boolean(prefs.marketing),
    updatedAt: new Date().toISOString(),
    version: COOKIE_CONSENT_VERSION,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(saved));
      localStorage.setItem(LEGACY_NOTICE_KEY, saved.updatedAt);
      if (!saved.analytics && !saved.marketing) {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors in private browsing.
    }
  }
  return saved;
}

export function hasMarketingOrAnalyticsConsent(): boolean {
  const prefs = getCookieConsentPreferences();
  return Boolean(prefs && (prefs.marketing || prefs.analytics));
}

export function openCookiePreferencesModal(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(COOKIE_PREFERENCES_EVENT));
}

/** Captures and persists UTM / Click-to-WhatsApp attribution params only when consent allows or none was rejected. */
export function captureAttributionParams(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const consent = getCookieConsentPreferences();
  if (consent && !consent.analytics && !consent.marketing) {
    return {};
  }
  const fromUrl = new URLSearchParams(window.location.search);
  let stored: Record<string, string> = {};

  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        stored = { ...(parsed as Record<string, string>) };
      }
    }
  } catch {
    stored = {};
  }

  let updated = false;
  for (const key of TRACKED_KEYS) {
    const val = fromUrl.get(key);
    if (val && val.trim()) {
      stored[key] = val.trim();
      updated = true;
    }
  }

  if (updated) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // Ignore storage quota errors in private browsing.
    }
  }

  return stored;
}

/** Builds a tracked wa.me/573332792837 URL preserving UTM and ctwa_clid parameters when authorized. */
export function buildWhatsAppSalesUrl(message: string): string {
  const attribution = captureAttributionParams();
  const refParts = TRACKED_KEYS
    .map((key) => (attribution[key] ? `${key}:${attribution[key]}` : null))
    .filter((entry): entry is string => Boolean(entry));

  const finalText = refParts.length > 0 ? `${message}\n[Ref: ${refParts.join(' | ')}]` : message;
  const url = new URL(`https://wa.me/${WHATSAPP_SALES_PHONE}`);
  url.searchParams.set('text', finalText.trim());
  return url.toString();
}

/** Fires Meta Pixel standard events ONLY after explicit marketing/analytics cookie consent. */
export function trackMetaPixelEvent(
  eventName: MetaPixelStandardEvent,
  params?: Record<string, unknown>
): void {
  if (typeof window === 'undefined') return;
  if (!hasMarketingOrAnalyticsConsent()) return;
  const fbq = (window as FbqWindow).fbq;
  if (typeof fbq === 'function') {
    fbq('track', eventName, params);
  }
}
