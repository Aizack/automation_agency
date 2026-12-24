export type MetaPixelStandardEvent = 'Lead' | 'InitiateCheckout' | 'StartTrial' | 'ViewContent';

interface FbqWindow extends Window {
  fbq?: (action: 'track', eventName: string, params?: Record<string, unknown>) => void;
}

const STORAGE_KEY = 'frant_attribution_params_v1';
const TRACKED_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'ctwa_clid'] as const;

export const WHATSAPP_SALES_PHONE = '573332792837';
export const WHATSAPP_SALES_DISPLAY = '+57 333 2792837';
export const SUPPORT_EMAIL = 'contacto@diazlab.online';

/** Captures and persists UTM / Click-to-WhatsApp attribution params across SPA navigation. */
export function captureAttributionParams(): Record<string, string> {
  if (typeof window === 'undefined') return {};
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

/** Builds a tracked wa.me/573332792837 URL preserving UTM and ctwa_clid parameters. */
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

/** Safely fires Meta Pixel standard events when fbq is loaded on the page. */
export function trackMetaPixelEvent(
  eventName: MetaPixelStandardEvent,
  params?: Record<string, unknown>
): void {
  if (typeof window === 'undefined') return;
  const fbq = (window as FbqWindow).fbq;
  if (typeof fbq === 'function') {
    fbq('track', eventName, params);
  }
}
