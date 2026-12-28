/**
 * Rate Limiter en memoria por (tenantId + senderPhone) para proteger el webhook
 * de Meta WhatsApp contra spam / flood y evitar consumo innecesario de tokens IA.
 */

interface PhoneBucket {
  count: number;
  resetAt: number;
  lastMsgAt: number;
  warnedInWindow: boolean;
}

const MAX_MSGS_PER_MINUTE_CUSTOMER = Number(process.env.WA_RATE_LIMIT_MAX_PER_MIN || 15);
const MAX_MSGS_PER_MINUTE_ADMIN = Number(process.env.WA_RATE_LIMIT_ADMIN_MAX_PER_MIN || 40);
const WINDOW_MS = 60 * 1000;
const MIN_BURST_GAP_MS = 800;

const phoneBuckets = new Map<string, PhoneBucket>();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of phoneBuckets.entries()) {
    if (bucket.resetAt <= now) {
      phoneBuckets.delete(key);
    }
  }
}, 2 * 60 * 1000);
cleanupTimer.unref?.();

export interface WhatsAppRateLimitResult {
  allowed: boolean;
  shouldNotify: boolean;
  retryAfterSeconds: number;
  reason?: 'burst' | 'rate_limit';
}

export function checkWhatsAppPhoneRateLimit(
  tenantId: string,
  senderPhone: string,
  options?: { isAdmin?: boolean; now?: number }
): WhatsAppRateLimitResult {
  const cleanPhone = String(senderPhone || '').trim();
  if (!cleanPhone) return { allowed: true, shouldNotify: false, retryAfterSeconds: 0 };

  const now = options?.now ?? Date.now();
  const key = `${tenantId}:${cleanPhone}`;
  const maxPerMin = options?.isAdmin ? MAX_MSGS_PER_MINUTE_ADMIN : MAX_MSGS_PER_MINUTE_CUSTOMER;
  let bucket = phoneBuckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    bucket = {
      count: 1,
      resetAt: now + WINDOW_MS,
      lastMsgAt: now,
      warnedInWindow: false,
    };
    phoneBuckets.set(key, bucket);
    return { allowed: true, shouldNotify: false, retryAfterSeconds: 0 };
  }

  // Anti-burst silencioso para mensajes duplicados en <800ms
  if (!options?.isAdmin && now - bucket.lastMsgAt < MIN_BURST_GAP_MS && bucket.count >= 3) {
    bucket.lastMsgAt = now;
    return {
      allowed: false,
      shouldNotify: false,
      retryAfterSeconds: 2,
      reason: 'burst',
    };
  }

  bucket.count += 1;
  bucket.lastMsgAt = now;

  if (bucket.count > maxPerMin) {
    const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    const shouldNotify = !bucket.warnedInWindow;
    bucket.warnedInWindow = true;
    return {
      allowed: false,
      shouldNotify,
      retryAfterSeconds,
      reason: 'rate_limit',
    };
  }

  return { allowed: true, shouldNotify: false, retryAfterSeconds: 0 };
}

export function resetWhatsAppRateLimitForTest(): void {
  phoneBuckets.clear();
}
