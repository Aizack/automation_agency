import { pool } from '../database/postgres';
import {
  CanonicalPlanTier,
  DEFAULT_CLIENT_ACTIVE_TOOLS,
  getPlanDefinition,
  normalizePlanTier,
} from '../config/planCatalog';

let trialTablesReady = false;

async function ensureTrialAndAgentTables(): Promise<void> {
  if (trialTablesReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tenant_subscriptions (
      client_id VARCHAR(50) PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
      plan_tier VARCHAR(30) NOT NULL DEFAULT 'trial',
      billing_rail VARCHAR(20) NOT NULL DEFAULT 'manual',
      billing_cycle VARCHAR(20) NOT NULL DEFAULT 'trial',
      has_dian BOOLEAN NOT NULL DEFAULT TRUE,
      status VARCHAR(30) NOT NULL DEFAULT 'trialing',
      gateway_provider VARCHAR(30) DEFAULT 'pending',
      trial_starts_at TIMESTAMP,
      trial_ends_at TIMESTAMP,
      current_period_start TIMESTAMP,
      current_period_end TIMESTAMP,
      addons_json JSONB DEFAULT '{}'::jsonb,
      is_billing_exempt BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
  trialTablesReady = true;
}

export function normalizePhoneForWhatsApp(rawPhone: string, countryCode?: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  const cleanCode = String(countryCode || '57').replace(/\D/g, '') || '57';
  if (digits.length === 10 && digits.startsWith('3') && cleanCode === '57') {
    return `57${digits}`;
  }
  if (cleanCode && !digits.startsWith(cleanCode) && digits.length <= 10) {
    return `${cleanCode}${digits}`;
  }
  return digits;
}

/**
 * Inicializa toda cuenta nueva de Frant ERP en Trial 14 días (modo Sandbox DIAN, $0 folios reales)
 * y registra automáticamente al dueño/administrador en `agent_contacts` para Modo Dueño y soporte.
 */
export async function initializeNewTenantTrial(params: {
  clientId: string;
  contactName: string;
  rawPhone: string;
  countryCode?: string;
  desiredPlan?: string;
  billingCycle?: string;
  hasDian?: boolean;
}): Promise<{ desiredPlan: CanonicalPlanTier; cleanAgentPhone: string }> {
  await ensureTrialAndAgentTables();

  const desiredRaw = String(params.desiredPlan || 'crecimiento').toLowerCase().trim();
  const desiredPlan: CanonicalPlanTier =
    desiredRaw === 'esencial' || desiredRaw === 'crecimiento' || desiredRaw === 'escala'
      ? normalizePlanTier(desiredRaw)
      : 'crecimiento';
  const hasDian = false;
  const billingCycle = params.billingCycle === 'annual' ? 'annual' : 'monthly';
  const trialDef = getPlanDefinition('trial');
  const fullWaPhone = normalizePhoneForWhatsApp(params.rawPhone, params.countryCode);

  await pool.query(
    `UPDATE clients
     SET plan_tier = 'trial',
         fiscal_mode = 'sandbox',
         has_dian_included = $2,
         owner_phone = COALESCE(NULLIF(owner_phone, ''), $3),
         active_tools = CASE
           WHEN active_tools IS NULL OR cardinality(active_tools) = 0 THEN $4::text[]
           ELSE active_tools
         END,
         dian_annual_docs_limit = 0,
         payroll_docs_limit = 0
     WHERE id = $1`,
    [params.clientId, hasDian, fullWaPhone || null, DEFAULT_CLIENT_ACTIVE_TOOLS]
  );

  await pool.query(
    `INSERT INTO tenant_subscriptions (
       client_id, plan_tier, billing_rail, billing_cycle, has_dian, status,
       gateway_provider, trial_starts_at, trial_ends_at, current_period_start,
       current_period_end, addons_json, updated_at
     ) VALUES (
       $1, 'trial', 'manual', 'trial', $2, 'trialing',
       'pending', NOW(), NOW() + INTERVAL '14 days', NOW(),
       NOW() + INTERVAL '14 days', $3::jsonb, NOW()
     )
     ON CONFLICT (client_id) DO NOTHING`,
    [
      params.clientId,
      hasDian,
      JSON.stringify({
        desired_plan: desiredPlan,
        desired_cycle: billingCycle,
        ai_turns_limit: trialDef.monthlyAiTurnsLimit,
        audio_limit: trialDef.monthlyAudioLimit,
      }),
    ]
  );

  if (fullWaPhone.length >= 10) {
    await pool.query(
      `INSERT INTO agent_contacts (
         client_id, name, phone, priority, status, department, is_verified, role
       ) VALUES ($1, $2, $3, 0, 'online', 'administrador', TRUE, 'admin')
       ON CONFLICT (client_id, phone) DO UPDATE
       SET name = EXCLUDED.name, role = 'admin', is_verified = TRUE`,
      [params.clientId, params.contactName.trim() || 'Administrador', fullWaPhone]
    );
  }

  return { desiredPlan, cleanAgentPhone: fullWaPhone };
}
