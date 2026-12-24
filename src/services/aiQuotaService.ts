import { pool } from '../database/postgres';
import { getPlanDefinition, normalizePlanTier, CanonicalPlanTier } from '../config/planCatalog';
import { getTenantLocalYearMonth } from '../utils/dateTime';

export interface AiQuotaCheckResult {
  allowed: boolean;
  reason?: 'subscription_suspended' | 'trial_ai_exhausted' | 'monthly_ai_exhausted' | 'audio_cap_reached';
  planTier: CanonicalPlanTier;
  subscriptionStatus: string;
  usedTurns: number;
  limitTurns: number;
  usedAudios: number;
  limitAudios: number;
  period: string;
}

let quotaTableReady = false;
async function ensureQuotaTables(): Promise<void> {
  if (quotaTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_monthly_usage (
      client_id VARCHAR(50) NOT NULL,
      period CHAR(7) NOT NULL,
      ai_turns_used INT NOT NULL DEFAULT 0,
      audio_count_used INT NOT NULL DEFAULT 0,
      extra_turns_purchased INT NOT NULL DEFAULT 0,
      extra_audios_purchased INT NOT NULL DEFAULT 0,
      warned_80_pct BOOLEAN NOT NULL DEFAULT FALSE,
      warned_100_pct BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY (client_id, period)
    );
  `);
  quotaTableReady = true;
}

async function resolveBillingContext(clientId: string): Promise<{
  billingClientId: string;
  planTier: CanonicalPlanTier;
  subscriptionStatus: string;
  timezone: string;
  ownerPhone: string;
  ownerEmail: string;
  businessName: string;
  isBillingExempt: boolean;
}> {
  const res = await pool.query(
    `SELECT c.id, c.parent_client_id, c.plan_tier, c.status, c.timezone, c.owner_phone, c.email, c.name,
            COALESCE(c.is_billing_exempt, FALSE) AS client_exempt,
            COALESCE(rc.is_billing_exempt, FALSE) AS root_exempt,
            COALESCE(ts.is_billing_exempt, FALSE) AS sub_exempt,
            COALESCE(ts.status, CASE WHEN c.status = 'suspended' THEN 'suspended_readonly' ELSE 'active' END) AS sub_status,
            COALESCE(ts.plan_tier, c.plan_tier) AS sub_plan_tier
     FROM clients c
     LEFT JOIN clients rc ON rc.id = COALESCE(c.parent_client_id, c.id)
     LEFT JOIN tenant_subscriptions ts ON ts.client_id = COALESCE(c.parent_client_id, c.id)
     WHERE c.id = $1
     LIMIT 1`,
    [clientId]
  );

  // Compatibilidad si tenant_subscriptions aún no existe antes de initDb
  const row = res.rows[0];
  if (!row) {
    return {
      billingClientId: clientId,
      planTier: 'esencial',
      subscriptionStatus: 'active',
      timezone: 'America/Bogota',
      ownerPhone: '',
      ownerEmail: '',
      businessName: clientId,
      isBillingExempt: clientId === 'admin' || clientId === 'client_admin',
    };
  }

  const rootId = row.parent_client_id || row.id;
  const isBillingExempt = Boolean(
    row.id === 'admin' ||
      row.id === 'client_admin' ||
      rootId === 'admin' ||
      rootId === 'client_admin' ||
      row.client_exempt ||
      row.root_exempt ||
      row.sub_exempt
  );
  const subStatus = isBillingExempt ? 'active' : String(row.sub_status || row.status || 'active').toLowerCase();
  const planTier = isBillingExempt ? 'escala' : normalizePlanTier(subStatus === 'trialing' ? 'trial' : row.sub_plan_tier);
  return {
    billingClientId: rootId,
    planTier,
    subscriptionStatus: subStatus,
    timezone: row.timezone || 'America/Bogota',
    ownerPhone: String(row.owner_phone || '').replace(/\D/g, ''),
    ownerEmail: String(row.email || '').trim(),
    businessName: String(row.name || clientId),
    isBillingExempt,
  };
}

async function safeResolveBillingContext(clientId: string) {
  try {
    return await resolveBillingContext(clientId);
  } catch {
    const res = await pool.query(
      `SELECT id, parent_client_id, plan_tier, status, timezone, owner_phone, email, name
       FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const row = res.rows[0] || {};
    const rootId = row.parent_client_id || row.id || clientId;
    const isExempt = rootId === 'admin' || rootId === 'client_admin';
    return {
      billingClientId: rootId,
      planTier: isExempt ? ('escala' as CanonicalPlanTier) : normalizePlanTier(row.plan_tier),
      subscriptionStatus: isExempt ? 'active' : String(row.status || 'active').toLowerCase(),
      timezone: row.timezone || 'America/Bogota',
      ownerPhone: String(row.owner_phone || '').replace(/\D/g, ''),
      ownerEmail: String(row.email || '').trim(),
      businessName: String(row.name || clientId),
      isBillingExempt: isExempt,
    };
  }
}

export async function getAiQuotaStatus(clientId: string): Promise<AiQuotaCheckResult> {
  await ensureQuotaTables();
  const ctx = await safeResolveBillingContext(clientId);
  const period = ctx.subscriptionStatus === 'trialing'
    ? 'TRIAL'
    : getTenantLocalYearMonth(ctx.timezone);

  const plan = getPlanDefinition(ctx.planTier);
  const isSuspended =
    ctx.subscriptionStatus === 'suspended_readonly' ||
    ctx.subscriptionStatus === 'cancelled' ||
    ctx.subscriptionStatus === 'suspended';

  const usageRes = await pool.query(
    `SELECT ai_turns_used, audio_count_used, extra_turns_purchased, extra_audios_purchased
     FROM ai_monthly_usage
     WHERE client_id = $1 AND period = $2`,
    [ctx.billingClientId, period]
  );

  const row = usageRes.rows[0] || {
    ai_turns_used: 0,
    audio_count_used: 0,
    extra_turns_purchased: 0,
    extra_audios_purchased: 0,
  };

  const usedTurns = Number(row.ai_turns_used || 0);
  const usedAudios = Number(row.audio_count_used || 0);

  if (ctx.isBillingExempt) {
    return {
      allowed: true,
      planTier: 'escala',
      subscriptionStatus: 'active',
      usedTurns,
      limitTurns: 999999,
      usedAudios,
      limitAudios: 999999,
      period,
    };
  }

  const limitTurns = plan.monthlyAiTurnsLimit + Number(row.extra_turns_purchased || 0);
  const limitAudios = plan.monthlyAudioLimit + Number(row.extra_audios_purchased || 0);

  if (isSuspended) {
    return {
      allowed: false,
      reason: 'subscription_suspended',
      planTier: ctx.planTier,
      subscriptionStatus: ctx.subscriptionStatus,
      usedTurns,
      limitTurns,
      usedAudios,
      limitAudios,
      period,
    };
  }

  if (usedTurns >= limitTurns) {
    return {
      allowed: false,
      reason: ctx.subscriptionStatus === 'trialing' ? 'trial_ai_exhausted' : 'monthly_ai_exhausted',
      planTier: ctx.planTier,
      subscriptionStatus: ctx.subscriptionStatus,
      usedTurns,
      limitTurns,
      usedAudios,
      limitAudios,
      period,
    };
  }

  return {
    allowed: true,
    planTier: ctx.planTier,
    subscriptionStatus: ctx.subscriptionStatus,
    usedTurns,
    limitTurns,
    usedAudios,
    limitAudios,
    period,
  };
}

export async function checkAudioQuotaEligibility(clientId: string): Promise<AiQuotaCheckResult> {
  const status = await getAiQuotaStatus(clientId);
  if (!status.allowed) return status;
  if (status.usedAudios >= status.limitAudios) {
    return { ...status, allowed: false, reason: 'audio_cap_reached' };
  }
  return status;
}

async function notifyAdminThreshold(
  clientId: string,
  ctx: Awaited<ReturnType<typeof safeResolveBillingContext>>,
  threshold: 80 | 100,
  used: number,
  limit: number
): Promise<void> {
  if (!ctx.ownerPhone) return;
  try {
    const msg =
      threshold === 80
        ? `⚠️ *Aviso de Consumo IA (${ctx.businessName}):* Ya consumiste el *80%* de tus interacciones IA (${used}/${limit}). Puedes adquirir una recarga (+1.000 turnos / +200 audios por $29.900 COP) desde tu panel para no pasar a modo menú automático.`
        : `🛑 *Tope IA Alcanzado (${ctx.businessName}):* Llegaste al *100%* de tu bolsa mensual IA (${used}/${limit}). Tu bot WhatsApp sigue activo en modo menú automático ($0 tokens) y traspaso humano. Activa una recarga de $29.900 COP desde tu panel cuando desees reactivar Gemini Flash.`;

    const { MetaWhatsAppService } = await import('./metaWhatsAppService');
    const cfgRes = await pool.query(
      `SELECT meta_phone_number_id, meta_wa_token FROM clients WHERE id = $1 LIMIT 1`,
      [ctx.billingClientId]
    );
    const phoneId = cfgRes.rows[0]?.meta_phone_number_id || process.env.META_PHONE_NUMBER_ID;
    const token = cfgRes.rows[0]?.meta_wa_token || process.env.META_WA_TOKEN;
    if (phoneId && token) {
      await MetaWhatsAppService.sendMetaTextMessage(phoneId, ctx.ownerPhone, msg, token);
    }
  } catch (err: any) {
    console.warn('[AI Quota Alert] No se pudo enviar alerta al dueño:', err?.message);
  }
}

/**
 * Registra 1 turno de IA real consumido (NO llamar cuando responde FastPath $0).
 * Si `isAudio` es true, consume simultáneamente 1 audio y 1 turno IA.
 */
export async function recordAiQuotaConsumption(
  clientId: string,
  options: { isAudio?: boolean; countTurn?: boolean } = { countTurn: true }
): Promise<void> {
  try {
    await ensureQuotaTables();
    const ctx = await safeResolveBillingContext(clientId);
    const period = ctx.subscriptionStatus === 'trialing'
      ? 'TRIAL'
      : getTenantLocalYearMonth(ctx.timezone);
    const plan = getPlanDefinition(ctx.planTier);
    const addTurn = options.countTurn !== false ? 1 : 0;
    const addAudio = options.isAudio ? 1 : 0;
    if (addTurn === 0 && addAudio === 0) return;

    const upRes = await pool.query(
      `INSERT INTO ai_monthly_usage (client_id, period, ai_turns_used, audio_count_used, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (client_id, period)
       DO UPDATE SET
         ai_turns_used = ai_monthly_usage.ai_turns_used + EXCLUDED.ai_turns_used,
         audio_count_used = ai_monthly_usage.audio_count_used + EXCLUDED.audio_count_used,
         updated_at = NOW()
       RETURNING ai_turns_used, extra_turns_purchased, warned_80_pct, warned_100_pct`,
      [ctx.billingClientId, period, addTurn, addAudio]
    );

    const row = upRes.rows[0];
    if (!row || ctx.isBillingExempt) return;
    const limit = plan.monthlyAiTurnsLimit + Number(row.extra_turns_purchased || 0);
    const used = Number(row.ai_turns_used || 0);
    if (limit <= 0) return;

    const pct = (used / limit) * 100;
    if (pct >= 100 && !row.warned_100_pct) {
      await pool.query(
        `UPDATE ai_monthly_usage SET warned_100_pct = TRUE, warned_80_pct = TRUE WHERE client_id = $1 AND period = $2`,
        [ctx.billingClientId, period]
      );
      await notifyAdminThreshold(clientId, ctx, 100, used, limit);
    } else if (pct >= 80 && !row.warned_80_pct) {
      await pool.query(
        `UPDATE ai_monthly_usage SET warned_80_pct = TRUE WHERE client_id = $1 AND period = $2`,
        [ctx.billingClientId, period]
      );
      await notifyAdminThreshold(clientId, ctx, 80, used, limit);
    }
  } catch (err: any) {
    console.warn('[AI Quota] Error registrando consumo IA:', err?.message);
  }
}

export async function addAiRechargePackage(clientId: string, packs: number = 1): Promise<void> {
  await ensureQuotaTables();
  const ctx = await safeResolveBillingContext(clientId);
  const period = ctx.subscriptionStatus === 'trialing'
    ? 'TRIAL'
    : getTenantLocalYearMonth(ctx.timezone);
  const turns = Math.max(1, Math.round(packs)) * 1000;
  const audios = Math.max(1, Math.round(packs)) * 200;

  await pool.query(
    `INSERT INTO ai_monthly_usage (client_id, period, extra_turns_purchased, extra_audios_purchased, warned_80_pct, warned_100_pct, updated_at)
     VALUES ($1, $2, $3, $4, FALSE, FALSE, NOW())
     ON CONFLICT (client_id, period)
     DO UPDATE SET
       extra_turns_purchased = ai_monthly_usage.extra_turns_purchased + EXCLUDED.extra_turns_purchased,
       extra_audios_purchased = ai_monthly_usage.extra_audios_purchased + EXCLUDED.extra_audios_purchased,
       warned_100_pct = FALSE,
       updated_at = NOW()`,
    [ctx.billingClientId, period, turns, audios]
  );
}
