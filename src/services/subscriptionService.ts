import crypto from 'crypto';
import { pool } from '../database/postgres';
import {
  buildUnrestrictedFeatures,
  CanonicalPlanTier,
  FiscalMode,
  getPlanDefinition,
  normalizePlanTier,
  PLAN_CATALOG,
  resolveElectronicPackage,
  SAAS_ADDONS,
  SubscriptionStatus,
} from '../config/planCatalog';
import {
  getPrimarySubscriptionAdapter,
  getEpaycoPublicClientConfig,
  BoldSubscriptionAdapter,
  TokenizedCardInput,
} from './subscriptionGatewayService';
import { MetaWhatsAppService } from './metaWhatsAppService';
import { sendPlatformEmail } from './emailService';
import { logAudit } from './auditService';
import { addAiRechargePackage, getAiQuotaStatus } from './aiQuotaService';

async function notifySaaSOwnerMaster(params: {
  ownerPhone?: string | null;
  email?: string | null;
  subject: string;
  text: string;
  templateName?: string;
  templateParams?: string[];
}) {
  const jobs: Promise<any>[] = [];
  if (params.ownerPhone) {
    jobs.push(
      MetaWhatsAppService.dispatchPlatformMasterMessage(params.ownerPhone, {
        text: params.text,
        templateName: params.templateName,
        templateParams: params.templateParams,
      }).catch(() => null)
    );
  }
  if (params.email) {
    jobs.push(
      sendPlatformEmail({
        to: params.email,
        subject: params.subject,
        text: params.text,
      }).catch(() => null)
    );
  }
  await Promise.all(jobs);
}

export interface EffectiveTenantPlanState {
  rootClientId: string;
  planTier: CanonicalPlanTier;
  planName: string;
  actualPlanTier: CanonicalPlanTier;
  actualPlanName: string;
  status: SubscriptionStatus;
  actualStatus: SubscriptionStatus;
  isBillingExempt: boolean;
  billingExemptReason: string | null;
  viewerSuperadminBypass: boolean;
  isUnlimited: boolean;
  billingRail: 'auto' | 'manual';
  billingCycle: 'trial' | 'monthly' | 'quarterly' | 'annual';
  hasDian: boolean;
  fiscalMode: FiscalMode;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  graceStartedAt: string | null;
  dunningStage: number;
  cyclesPaidYear: number;
  month12FreeApplied: boolean;
  cancelAtPeriodEnd: boolean;
  dianAnnualDocsLimit: number;
  dianAnnualDocsUsed: number;
  dianBagExpiresAt: string | null;
  payrollDocsLimit: number;
  payrollDocsUsed: number;
  payrollBagExpiresAt: string | null;
  limits: {
    maxBranches: number;
    currentBranches: number;
    maxOperationalUsers: number | null;
    currentOperationalUsers: number;
    freeAccountantsIncluded: number;
    currentAccountants: number;
    maxAppEmployees: number | null;
    currentAppEmployees: number;
    monthlyAiTurnsLimit: number;
    usedAiTurns: number;
    monthlyAudioLimit: number;
    usedAudios: number;
  };
  features: ReturnType<typeof getPlanDefinition>['features'];
  paymentMethod: {
    brand: string;
    last4: string;
    expMonth: string;
    expYear: string;
  } | null;
}

export async function resolveFiscalRootId(clientId: string, forPayroll: boolean = false): Promise<string> {
  const res = await pool.query(
    `SELECT id, parent_client_id, COALESCE(has_custom_tax_id, FALSE) AS has_custom_tax_id FROM clients WHERE id = $1 LIMIT 1`,
    [clientId]
  );
  const row = res.rows[0];
  if (!row) return clientId;
  if (row.has_custom_tax_id) return row.id;
  void forPayroll;
  return row.parent_client_id || row.id;
}

export async function getEffectiveTenantPlan(
  clientId: string,
  options?: { isSuperAdminViewer?: boolean }
): Promise<EffectiveTenantPlanState> {
  const clRes = await pool.query(
    `SELECT id, parent_client_id, plan_tier, status, COALESCE(fiscal_mode, 'disabled') AS fiscal_mode,
            COALESCE(is_billing_exempt, FALSE) AS is_billing_exempt,
            billing_exempt_reason,
            COALESCE(has_dian_included, TRUE) AS has_dian_included,
            COALESCE(dian_annual_docs_limit, electronic_invoices_limit, 1600) AS dian_annual_docs_limit,
            COALESCE(dian_annual_docs_used, electronic_invoices_used, 0) AS dian_annual_docs_used,
            dian_bag_expires_at,
            COALESCE(payroll_docs_limit, 0) AS payroll_docs_limit,
            COALESCE(payroll_docs_used, 0) AS payroll_docs_used,
            payroll_bag_expires_at,
            COALESCE(has_custom_tax_id, FALSE) AS has_custom_tax_id
     FROM clients WHERE id = $1 LIMIT 1`,
    [clientId]
  );
  const cl = clRes.rows[0];
  const rootId = cl?.parent_client_id || cl?.id || clientId;
  const fiscalOwnerId = cl?.has_custom_tax_id ? cl.id : rootId;

  const [subRes, rootClRes, fiscalClRes, branchCntRes, opUsersRes, acctUsersRes, empCntRes, pmRes, aiQuota] =
    await Promise.all([
      pool.query(`SELECT * FROM tenant_subscriptions WHERE client_id = $1 LIMIT 1`, [rootId]).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT plan_tier, status, COALESCE(is_billing_exempt, FALSE) AS is_billing_exempt, billing_exempt_reason
         FROM clients WHERE id = $1 LIMIT 1`,
        [rootId]
      ),
      pool.query(
        `SELECT COALESCE(fiscal_mode, 'disabled') AS fiscal_mode,
                COALESCE(dian_annual_docs_limit, 0) AS dian_annual_docs_limit,
                COALESCE(dian_annual_docs_used, electronic_invoices_used, 0) AS dian_annual_docs_used,
                dian_bag_expires_at,
                COALESCE(payroll_dian_status, 'disabled') AS payroll_dian_status,
                COALESCE(payroll_docs_limit, 0) AS payroll_docs_limit,
                COALESCE(payroll_docs_used, 0) AS payroll_docs_used,
                payroll_bag_expires_at
         FROM clients WHERE id = $1 LIMIT 1`,
        [fiscalOwnerId]
      ),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM clients WHERE id = $1 OR parent_client_id = $1`, [rootId]),
      pool.query(
        `SELECT COUNT(DISTINCT u.id)::int AS cnt
         FROM user_client_roles r
         JOIN users u ON u.id = r.user_id
         WHERE r.client_id IN (SELECT id FROM clients WHERE id = $1 OR parent_client_id = $1)
           AND LOWER(COALESCE(r.role, '')) NOT IN ('contabilidad', 'contador')`,
        [rootId]
      ),
      pool.query(
        `SELECT COUNT(DISTINCT u.id)::int AS cnt
         FROM user_client_roles r
         JOIN users u ON u.id = r.user_id
         WHERE r.client_id IN (SELECT id FROM clients WHERE id = $1 OR parent_client_id = $1)
           AND LOWER(COALESCE(r.role, '')) IN ('contabilidad', 'contador')`,
        [rootId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS cnt FROM employees WHERE client_id IN (SELECT id FROM clients WHERE id = $1 OR parent_client_id = $1) AND COALESCE(is_active, TRUE) = TRUE`,
        [rootId]
      ),
      pool
        .query(
          `SELECT card_brand, card_last4, card_exp_month, card_exp_year
           FROM tenant_payment_methods WHERE client_id = $1 AND status = 'active' AND is_default = TRUE ORDER BY created_at DESC LIMIT 1`,
          [rootId]
        )
        .catch(() => ({ rows: [] })),
      getAiQuotaStatus(clientId),
    ]);

  const sub = subRes.rows[0];
  const rootRow = rootClRes.rows[0] || {};
  const fiscalRow = fiscalClRes.rows[0] || {};

  const isBillingExempt = Boolean(
    cl?.id === 'admin' ||
      cl?.id === 'client_admin' ||
      rootId === 'admin' ||
      rootId === 'client_admin' ||
      cl?.is_billing_exempt ||
      rootRow?.is_billing_exempt ||
      sub?.is_billing_exempt
  );
  const billingExemptReason =
    cl?.billing_exempt_reason ||
    rootRow?.billing_exempt_reason ||
    (rootId === 'admin' || rootId === 'client_admin'
      ? 'Plataforma Matriz / SuperAdmin'
      : isBillingExempt
      ? 'Cortesía Full Indefinida (Sin Cobro)'
      : null);
  const viewerSuperadminBypass = Boolean(options?.isSuperAdminViewer);
  const isUnlimited = isBillingExempt || viewerSuperadminBypass;

  const actualStatus: SubscriptionStatus = (sub?.status ||
    (rootRow.status === 'suspended' ? 'suspended_readonly' : 'active')) as SubscriptionStatus;
  const actualPlanTier = normalizePlanTier(actualStatus === 'trialing' ? 'trial' : sub?.plan_tier || rootRow.plan_tier);
  const actualDef = getPlanDefinition(actualPlanTier);

  const status: SubscriptionStatus = isUnlimited ? 'active' : actualStatus;
  const planTier: CanonicalPlanTier = isUnlimited ? 'escala' : actualPlanTier;
  const def = getPlanDefinition(planTier);
  const addons = (sub?.addons_json && typeof sub.addons_json === 'object' ? sub.addons_json : {}) as Record<string, any>;
  const extraBranches = Math.max(0, Number(addons.extra_branches || 0));

  const hasActiveFeBag =
    fiscalRow.fiscal_mode === 'factus_prod' && Number(fiscalRow.dian_annual_docs_limit || 0) > 0;
  const hasActiveCuneBag =
    fiscalRow.payroll_dian_status === 'enabled' || Number(fiscalRow.payroll_docs_limit || 0) > 0;
  const resolvedFiscalMode = (
    actualStatus === 'trialing' &&
    !isBillingExempt &&
    fiscalRow.fiscal_mode !== 'factus_prod' &&
    fiscalRow.fiscal_mode !== 'external_sync'
      ? 'sandbox'
      : fiscalRow.fiscal_mode || 'disabled'
  ) as FiscalMode;

  const effectiveFeatures = isUnlimited
    ? buildUnrestrictedFeatures()
    : {
        ...def.features,
        ...(addons.siigo_alegra_addon ? { siigo_alegra_included: true } : {}),
        ...(hasActiveCuneBag ? { payroll_cune_dian: true } : {}),
      };

  const resolvedPlanName = isBillingExempt
    ? 'Full Cortesía (Sin Cobro)'
    : viewerSuperadminBypass && actualPlanTier !== 'escala'
    ? `SuperAdmin Full (${actualDef.displayName})`
    : def.displayName;

  return {
    rootClientId: rootId,
    planTier,
    planName: resolvedPlanName,
    actualPlanTier: isBillingExempt ? 'escala' : actualPlanTier,
    actualPlanName: isBillingExempt ? 'Full Cortesía (Sin Cobro)' : actualDef.displayName,
    status,
    actualStatus: isBillingExempt ? 'active' : actualStatus,
    isBillingExempt,
    billingExemptReason,
    viewerSuperadminBypass,
    isUnlimited,
    billingRail: sub?.billing_rail === 'auto' ? 'auto' : 'manual',
    billingCycle: (sub?.billing_cycle || 'monthly') as any,
    hasDian: Boolean(hasActiveFeBag || resolvedFiscalMode === 'factus_prod' || resolvedFiscalMode === 'external_sync'),
    fiscalMode: resolvedFiscalMode,
    trialEndsAt: sub?.trial_ends_at ? new Date(sub.trial_ends_at).toISOString() : null,
    currentPeriodEnd: sub?.current_period_end ? new Date(sub.current_period_end).toISOString() : null,
    graceStartedAt: sub?.grace_started_at ? new Date(sub.grace_started_at).toISOString() : null,
    dunningStage: Number(sub?.dunning_stage || 0),
    cyclesPaidYear: Number(sub?.cycles_paid_year || 0),
    month12FreeApplied: false,
    cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
    dianAnnualDocsLimit: Number(fiscalRow.dian_annual_docs_limit || 0),
    dianAnnualDocsUsed: Number(fiscalRow.dian_annual_docs_used || 0),
    dianBagExpiresAt: fiscalRow.dian_bag_expires_at ? new Date(fiscalRow.dian_bag_expires_at).toISOString() : null,
    payrollDocsLimit: Number(fiscalRow.payroll_docs_limit || 0),
    payrollDocsUsed: Number(fiscalRow.payroll_docs_used || 0),
    payrollBagExpiresAt: fiscalRow.payroll_bag_expires_at ? new Date(fiscalRow.payroll_bag_expires_at).toISOString() : null,
    limits: {
      maxBranches: isUnlimited ? 9999 : def.includedBranches + extraBranches,
      currentBranches: Number(branchCntRes.rows[0]?.cnt || 1),
      maxOperationalUsers: isUnlimited ? null : def.maxOperationalUsers,
      currentOperationalUsers: Number(opUsersRes.rows[0]?.cnt || 0),
      freeAccountantsIncluded: isUnlimited ? 9999 : def.freeAccountantsIncluded,
      currentAccountants: Number(acctUsersRes.rows[0]?.cnt || 0),
      maxAppEmployees: isUnlimited ? null : def.maxAppEmployees,
      currentAppEmployees: Number(empCntRes.rows[0]?.cnt || 0),
      monthlyAiTurnsLimit: aiQuota.limitTurns,
      usedAiTurns: aiQuota.usedTurns,
      monthlyAudioLimit: aiQuota.limitAudios,
      usedAudios: aiQuota.usedAudios,
    },
    features: effectiveFeatures,
    paymentMethod: pmRes.rows[0]
      ? {
          brand: pmRes.rows[0].card_brand || 'TARJETA',
          last4: pmRes.rows[0].card_last4 || '****',
          expMonth: pmRes.rows[0].card_exp_month || '',
          expYear: pmRes.rows[0].card_exp_year || '',
        }
      : null,
  };
}

interface TrialHolderInput {
  name: string;
  lastName: string;
  email: string;
  phone: string;
  docType: string;
  docNumber: string;
}

interface PendingTrialMeta {
  targetTier: CanonicalPlanTier;
  hasDian: boolean;
  consentIp?: string | null;
  customerGatewayId: string;
  cardTokenId: string;
  brand: string;
  last4: string;
  expMonth: string;
  expYear: string;
  holder: TrialHolderInput;
  microAuthAmountCop?: number;
  threeDsPayload?: Record<string, unknown> | null;
  paymentUrl?: string | null;
  reversalResult?: { success: boolean; error?: string; raw?: unknown };
}

async function persistActiveTrialTx(
  db: any,
  params: {
    rootId: string;
    targetTier: CanonicalPlanTier;
    hasDian: boolean;
    gatewayName: string;
    customerGatewayId: string;
    cardTokenId: string;
    brand: string;
    last4: string;
    expMonth: string;
    expYear: string;
    holder: TrialHolderInput;
    consentIp?: string | null;
  }
) {
  const now = new Date();
  const trialEnds = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

  await db.query(`UPDATE tenant_payment_methods SET is_default = FALSE WHERE client_id = $1`, [params.rootId]);
  await db.query(
    `DELETE FROM tenant_payment_methods WHERE client_id = $1 AND card_token_id = $2 AND status = 'pending_3ds'`,
    [params.rootId, params.cardTokenId]
  );
  await db.query(
    `INSERT INTO tenant_payment_methods (
       client_id, gateway, customer_gateway_id, card_token_id, card_brand, card_last4,
       card_exp_month, card_exp_year, holder_name, holder_doc_type, holder_doc_number, holder_email, is_default, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, TRUE, 'active')`,
    [
      params.rootId,
      params.gatewayName,
      params.customerGatewayId,
      params.cardTokenId,
      params.brand,
      params.last4,
      params.expMonth,
      params.expYear,
      `${params.holder.name} ${params.holder.lastName}`.trim(),
      params.holder.docType,
      params.holder.docNumber,
      params.holder.email,
    ]
  );

  await db.query(
    `INSERT INTO tenant_subscriptions (
       client_id, plan_tier, billing_rail, billing_cycle, has_dian, status, gateway_provider,
       trial_started_at, trial_ends_at, trial_notice_sent, current_period_start, current_period_end,
       cycles_paid_year, startup_90d_paid, consent_accepted_at, consent_ip, updated_at
     ) VALUES ($1, $2, 'auto', 'trial', $3, 'trialing', $4, $5, $6, FALSE, $5, $6, 0, FALSE, NOW(), $7, NOW())
     ON CONFLICT (client_id) DO UPDATE SET
       plan_tier = EXCLUDED.plan_tier,
       billing_rail = 'auto',
       billing_cycle = 'trial',
       has_dian = EXCLUDED.has_dian,
       status = 'trialing',
       gateway_provider = EXCLUDED.gateway_provider,
       trial_started_at = EXCLUDED.trial_started_at,
       trial_ends_at = EXCLUDED.trial_ends_at,
       trial_notice_sent = FALSE,
       current_period_start = EXCLUDED.current_period_start,
       current_period_end = EXCLUDED.current_period_end,
       consent_accepted_at = NOW(),
       consent_ip = EXCLUDED.consent_ip,
       updated_at = NOW()`,
    [params.rootId, params.targetTier, false, params.gatewayName, now, trialEnds, params.consentIp || null]
  );

  // En Trial: DIAN opera en Sandbox ($0) salvo si el comercio ya adquirió paquete anual en producción
  const cleanOwnerPhone = String(params.holder.phone || '').replace(/\D/g, '');
  await db.query(
    `UPDATE clients
     SET plan_tier = $1,
         has_dian_included = CASE WHEN COALESCE(dian_annual_docs_limit, 0) > 0 THEN TRUE ELSE FALSE END,
         fiscal_mode = CASE WHEN COALESCE(fiscal_mode, 'disabled') IN ('factus_prod', 'external_sync') THEN fiscal_mode ELSE 'sandbox' END,
         dian_annual_docs_limit = COALESCE(dian_annual_docs_limit, 0),
         payroll_docs_limit = COALESCE(payroll_docs_limit, 0),
         status = 'active',
         owner_phone = COALESCE(NULLIF($3, ''), owner_phone),
         email = COALESCE(NULLIF($4, ''), email)
     WHERE id = $2`,
    [params.targetTier, params.rootId, cleanOwnerPhone, String(params.holder.email || '').trim()]
  );
}

async function persistPendingTrial3dsTx(
  db: any,
  params: {
    rootId: string;
    gatewayName: string;
    referenceCode: string;
    transactionId?: string | null;
    amountCop: number;
    meta: PendingTrialMeta;
  }
) {
  await db.query(
    `INSERT INTO tenant_payment_methods (
       client_id, gateway, customer_gateway_id, card_token_id, card_brand, card_last4,
       card_exp_month, card_exp_year, holder_name, holder_doc_type, holder_doc_number, holder_email, is_default, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, FALSE, 'pending_3ds')`,
    [
      params.rootId,
      params.gatewayName,
      params.meta.customerGatewayId,
      params.meta.cardTokenId,
      params.meta.brand,
      params.meta.last4,
      params.meta.expMonth,
      params.meta.expYear,
      `${params.meta.holder.name} ${params.meta.holder.lastName}`.trim(),
      params.meta.holder.docType,
      params.meta.holder.docNumber,
      params.meta.holder.email,
    ]
  );

  await db.query(
    `INSERT INTO saas_billing_invoices (
       client_id, gateway, gateway_tx_id, reference_code, concept, amount_cop, billing_cycle, status, raw_response
     ) VALUES ($1, $2, $3, $4, 'Micro-validación 3DS Trial Día 1', $5, 'trial_micro_auth', 'pending', $6::jsonb)`,
    [
      params.rootId,
      params.gatewayName,
      params.transactionId || null,
      params.referenceCode,
      params.amountCop,
      JSON.stringify(params.meta),
    ]
  );
}

/**
 * Regla Ley 1480 + Carril Automático + Zero PCI DSS:
 * Inicia Trial de 14 días a $0 recibiendo únicamente tokenCard generado en navegador (nunca PAN/CVV al backend).
 * Si TRIAL_MICRO_AUTH_ENABLED=true y Davipay solicita 3DS (status === 'pending'), NO activa el trial hasta confirmar 3DS + reverso.
 */
export async function startAutoTrialSubscription(params: {
  clientId: string;
  planTier: CanonicalPlanTier;
  hasDian: boolean;
  consentAccepted: boolean;
  consentIp?: string;
  tokenizedCard: TokenizedCardInput;
  holder: TrialHolderInput;
}) {
  if (!params.consentAccepted) {
    throw new Error('Debes aceptar expresamente los términos de renovación automática (Ley 1480 / SIC).');
  }
  const tokenCard = String(params.tokenizedCard?.tokenCard || '').trim();
  if (!tokenCard) {
    throw new Error('Falta tokenCard generado en el navegador mediante EPAYCO_PUBLIC_KEY.');
  }

  const targetTier = params.planTier === 'trial' ? 'esencial' : normalizePlanTier(params.planTier);
  const rootId = await resolveFiscalRootId(params.clientId);
  const currentState = await getEffectiveTenantPlan(rootId);
  if (currentState.isBillingExempt) {
    throw new Error('Esta cuenta tiene acceso Full Cortesía sin cobro por tiempo indefinido; no requiere Trial ni matrícula de tarjeta.');
  }

  const adapter = getPrimarySubscriptionAdapter();
  const brand = String(params.tokenizedCard.brand || 'TARJETA').toUpperCase();
  const last4 = String(params.tokenizedCard.last4 || '0000').slice(-4);
  const expMonth = String(params.tokenizedCard.expMonth || '').padStart(2, '0');
  const expYear = String(params.tokenizedCard.expYear || '');

  const existingPmRes = await pool.query(
    `SELECT customer_gateway_id FROM tenant_payment_methods
     WHERE client_id = $1 AND gateway = $2 AND status = 'active' AND customer_gateway_id IS NOT NULL
     ORDER BY created_at DESC LIMIT 1`,
    [rootId, adapter.gatewayName]
  );
  const existingCustomerId = existingPmRes.rows[0]?.customer_gateway_id;

  const cus =
    existingCustomerId && adapter.addTokenToCustomer
      ? await adapter.addTokenToCustomer({
          customerId: String(existingCustomerId),
          tokenCard,
          brand,
          last4,
          mask: params.tokenizedCard.mask || last4,
        })
      : await adapter.createCustomer({
          tokenCard,
          name: params.holder.name,
          lastName: params.holder.lastName,
          email: params.holder.email,
          phone: params.holder.phone,
          docType: params.holder.docType,
          docNumber: params.holder.docNumber,
        });

  const epaycoCfg = getEpaycoPublicClientConfig();
  let microAuthSummary: {
    status: 'approved';
    amountCop: number;
    transactionId: string | null;
    reversed: boolean;
    reversalNote: string | null;
  } | null = null;
  let immediateMicroRef: string | null = null;
  let immediateMicroRaw: Record<string, unknown> | null = null;

  // Feature flag v3.1: si el banco/Davipay exige transacción previa presencial 3DS en Día 1 ($5.000 COP min en Explorar)
  if (epaycoCfg.trialMicroAuthEnabled) {
    const microRef = `MICRO-3DS-${rootId.slice(0, 8)}-${Date.now()}`;
    const microRes = await adapter.chargeToken({
      tokenCard,
      customerId: cus.customerGatewayId,
      docType: params.holder.docType || 'CC',
      docNumber: params.holder.docNumber,
      name: params.holder.name,
      lastName: params.holder.lastName,
      email: params.holder.email,
      billCode: microRef,
      description: 'Micro-validación 3DS reembolsable Trial Frant ERP',
      value: epaycoCfg.microAuthAmountCop,
      ip: params.consentIp || '127.0.0.1',
    });

    if (microRes.status === 'rejected') {
      throw new Error(microRes.error || 'La tarjeta no superó la micro-validación 3DS.');
    }

    if (microRes.status === 'pending') {
      const pendingMeta: PendingTrialMeta = {
        targetTier,
        hasDian: Boolean(params.hasDian),
        consentIp: params.consentIp || null,
        customerGatewayId: cus.customerGatewayId,
        cardTokenId: tokenCard,
        brand,
        last4,
        expMonth,
        expYear,
        holder: params.holder,
        microAuthAmountCop: epaycoCfg.microAuthAmountCop,
        threeDsPayload: microRes.threeDsPayload || null,
        paymentUrl: microRes.paymentUrl || null,
      };
      const dbPending = await pool.connect();
      try {
        await dbPending.query('BEGIN');
        await persistPendingTrial3dsTx(dbPending, {
          rootId,
          gatewayName: adapter.gatewayName,
          referenceCode: microRef,
          transactionId: microRes.transactionId || null,
          amountCop: epaycoCfg.microAuthAmountCop,
          meta: pendingMeta,
        });
        await dbPending.query('COMMIT');
      } catch (err) {
        await dbPending.query('ROLLBACK');
        throw err;
      } finally {
        dbPending.release();
      }

      return {
        status: 'pending_3ds' as const,
        requires3ds: true,
        referenceCode: microRef,
        transactionId: microRes.transactionId || null,
        paymentUrl: microRes.paymentUrl || null,
        threeDsPayload: microRes.threeDsPayload || null,
        rawTransactionData: microRes.rawTransactionData || null,
        isTest: epaycoCfg.isTest,
        microAuthAmountCop: epaycoCfg.microAuthAmountCop,
        subscription: null,
      };
    }

    let reversed = false;
    let reversalNote: string | null = null;
    if (microRes.transactionId && adapter.voidOrReverseTransaction) {
      const rev = await adapter.voidOrReverseTransaction(
        microRes.transactionId,
        'Reverso inmediato micro-validación Trial Día 1'
      );
      reversed = rev.success;
      reversalNote = rev.error || null;
    }
    microAuthSummary = {
      status: 'approved',
      amountCop: epaycoCfg.microAuthAmountCop,
      transactionId: microRes.transactionId || null,
      reversed,
      reversalNote,
    };
    immediateMicroRef = microRef;
    immediateMicroRaw = { microRes, microAuthSummary };
  }

  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await persistActiveTrialTx(db, {
      rootId,
      targetTier,
      hasDian: false,
      gatewayName: adapter.gatewayName,
      customerGatewayId: cus.customerGatewayId,
      cardTokenId: tokenCard,
      brand,
      last4,
      expMonth,
      expYear,
      holder: params.holder,
      consentIp: params.consentIp || null,
    });
    if (immediateMicroRef && microAuthSummary) {
      await db.query(
        `INSERT INTO saas_billing_invoices (
           client_id, gateway, gateway_tx_id, reference_code, concept, amount_cop, billing_cycle, status, raw_response, paid_at
         ) VALUES ($1, $2, $3, $4, 'Micro-validación 3DS Trial Día 1', $5, 'trial_micro_auth', $6, $7::jsonb, NOW())`,
        [
          rootId,
          adapter.gatewayName,
          microAuthSummary.transactionId,
          immediateMicroRef,
          microAuthSummary.amountCop,
          microAuthSummary.reversed ? 'reversed' : 'approved',
          JSON.stringify(immediateMicroRaw || {}),
        ]
      );
    }
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }

  const subscription = await getEffectiveTenantPlan(params.clientId);
  return {
    status: 'trialing' as const,
    requires3ds: false,
    microAuth: microAuthSummary,
    subscription,
  };
}

function resolveAddonCheckoutSpec(rawAddonType: string, tier: CanonicalPlanTier, rootId: string) {
  const clean = String(rawAddonType || '').trim().toLowerCase();

  // Compatibilidad retroactiva para dian_fe_activation
  const resolvedCode =
    clean === 'dian_fe_activation'
      ? tier === 'crecimiento'
        ? 'dian_fe_5000'
        : tier === 'escala'
        ? 'dian_fe_15000'
        : 'dian_fe_1600'
      : clean;

  const elecPkg = resolveElectronicPackage(resolvedCode);
  if (elecPkg) {
    return {
      amount: elecPkg.annualPriceCop,
      concept: elecPkg.label,
      refPrefix: elecPkg.category === 'cune' ? 'ADDON-CUNE' : 'ADDON-DIAN',
      cycle: `addon:${elecPkg.code}`,
    };
  }

  if (clean === 'ai_recharge' || clean === 'ai_recharge_1000') {
    return {
      amount: SAAS_ADDONS.ai_recharge_1000.priceCop,
      concept: `Recarga IA +1.000 turnos / +200 audios — ${rootId}`,
      refPrefix: 'ADDON-AI',
      cycle: 'addon:ai_recharge',
    };
  }

  if (clean === 'extra_branch' || clean === 'extra_branch_custom_nit') {
    return {
      amount: SAAS_ADDONS.extra_branch.monthlyPriceCop,
      concept: 'Sede adicional (+1 sucursal operativa · mensual)',
      refPrefix: 'ADDON-BRANCH',
      cycle: 'addon:extra_branch',
    };
  }

  if (clean === 'siigo_alegra') {
    if (tier === 'escala') {
      throw new Error('El conector API Siigo / Alegra ya viene incluido sin costo ($0) en tu Plan Escala.');
    }
    return {
      amount: SAAS_ADDONS.siigo_alegra.monthlyPriceCop,
      concept: 'Conector API Siigo / Alegra (mensual)',
      refPrefix: 'ADDON-SYNC',
      cycle: 'addon:siigo_alegra',
    };
  }

  throw new Error(`Paquete o add-on no reconocido: ${rawAddonType}`);
}

/**
 * Crea enlace de pago manual (Bold PSE / Nequi / Bre-B) v3.2:
 * - Suscripciones de software: permite Mensual ($129k/$269k/$549k) o Anual (-20% OFF) desde el Día 1.
 * - Paquetes DIAN FE/DS y Nómina CUNE: bolsas anuales independientes (vigencia 365 días por NIT).
 */
export async function createManualSubscriptionCheckout(params: {
  clientId: string;
  planTier: CanonicalPlanTier;
  hasDian?: boolean;
  billingCycle: 'monthly' | 'quarterly' | 'annual';
  consentAccepted: boolean;
  addonType?: string;
}) {
  if (!params.consentAccepted) {
    throw new Error('Debes aceptar las condiciones del servicio (Ley 1480 / SIC) antes de generar el enlace de pago.');
  }

  const rootId = await resolveFiscalRootId(params.clientId);
  const currentState = await getEffectiveTenantPlan(rootId);
  if (currentState.isBillingExempt) {
    throw new Error('Esta cuenta tiene acceso Full Cortesía sin cobro por tiempo indefinido y no genera cobros de suscripción.');
  }
  const tier = normalizePlanTier(params.planTier === 'trial' ? 'esencial' : params.planTier);
  const def = getPlanDefinition(tier);

  let amount = 0;
  let concept = '';
  let refPrefix = 'SUB';
  let cycle: string = params.billingCycle === 'annual' ? 'annual' : 'monthly';

  if (params.addonType && params.addonType !== 'none') {
    const spec = resolveAddonCheckoutSpec(params.addonType, tier, rootId);
    amount = spec.amount;
    concept = spec.concept;
    refPrefix = spec.refPrefix;
    cycle = spec.cycle;
  } else if (cycle === 'annual') {
    amount = def.annualPriceCop || def.monthlyPriceCop * 10;
    concept = `Suscripción Anual ${def.displayName} (-20% OFF)`;
    refPrefix = `SUB-YR-${tier.toUpperCase()}`;
  } else {
    amount = def.monthlyPriceCop;
    concept = `Mensualidad ${def.displayName}`;
    refPrefix = `SUB-MO-${tier.toUpperCase()}`;
    cycle = 'monthly';
  }

  const refCode = `${refPrefix}-${rootId.slice(0, 12)}-${Date.now()}`;

  await pool.query(
    `INSERT INTO saas_billing_invoices (
       client_id, gateway, reference_code, concept, amount_cop, billing_cycle, status
     ) VALUES ($1, 'bold', $2, $3, $4, $5, 'pending')`,
    [rootId, refCode, concept, amount, cycle]
  );

  const boldAdapter = new BoldSubscriptionAdapter();
  const link = await boldAdapter.createManualCheckoutLink({
    platformClientId: 'admin',
    amount,
    description: concept.slice(0, 95),
    referenceCode: refCode,
  });

  return {
    referenceCode: refCode,
    amountCop: amount,
    concept,
    paymentUrl: link.payment_url,
    boldLinkId: link.bold_link_id,
  };
}

/**
 * Compra en 1 clic de cualquier paquete DIAN (FE/CUNE) o Add-on usando la tarjeta Davipay matriculada.
 */
export async function purchaseAddonWithSavedCard(params: {
  clientId: string;
  addonType: string;
  consentAccepted?: boolean;
}) {
  if (params.consentAccepted === false) {
    throw new Error('Debes aceptar los términos del servicio antes de autorizar el pago.');
  }

  const rootId = await resolveFiscalRootId(params.clientId);
  const currentState = await getEffectiveTenantPlan(rootId);
  if (currentState.isBillingExempt) {
    throw new Error('Esta cuenta tiene acceso Full Cortesía sin cobro por tiempo indefinido.');
  }

  const tier = currentState.actualPlanTier === 'trial' ? 'esencial' : currentState.actualPlanTier;
  const spec = resolveAddonCheckoutSpec(params.addonType, tier, rootId);

  const pmRes = await pool.query(
    `SELECT customer_gateway_id, card_token_id, holder_name, holder_doc_type, holder_doc_number, holder_email
     FROM tenant_payment_methods
     WHERE client_id = $1 AND status = 'active'
     ORDER BY is_default DESC, created_at DESC LIMIT 1`,
    [rootId]
  );
  const pm = pmRes.rows[0];
  if (!pm?.customer_gateway_id || !pm?.card_token_id) {
    throw new Error(
      'Aún no tienes una tarjeta matriculada en Davipay. Matricula tu tarjeta en un plan (14 días gratis) o paga este paquete al instante con Link Bold (PSE / Nequi / Bre-B).'
    );
  }

  const clientRes = await pool.query(`SELECT name, email FROM clients WHERE id = $1 LIMIT 1`, [rootId]);
  const clientRow = clientRes.rows[0] || {};
  const adapter = getPrimarySubscriptionAdapter();
  const refCode = `${spec.refPrefix}-CARD-${rootId.slice(0, 10)}-${Date.now()}`;

  await pool.query(
    `INSERT INTO saas_billing_invoices (
       client_id, gateway, reference_code, concept, amount_cop, billing_cycle, status
     ) VALUES ($1, $2, $3, $4, $5, $6, 'pending')`,
    [rootId, adapter.gatewayName, refCode, spec.concept, spec.amount, spec.cycle]
  );

  const holderFull = String(pm.holder_name || clientRow.name || 'Titular Frant').trim();
  const parts = holderFull.split(/\s+/).filter(Boolean);
  const firstName = parts[0] || holderFull;
  const lastName = parts.slice(1).join(' ') || 'Empresa';

  const chargeRes = await adapter.chargeToken({
    tokenCard: pm.card_token_id,
    customerId: pm.customer_gateway_id,
    docType: pm.holder_doc_type || 'CC',
    docNumber: pm.holder_doc_number || '222222222',
    name: firstName,
    lastName,
    email: pm.holder_email || clientRow.email || 'facturacion@frant.app',
    billCode: refCode,
    description: spec.concept.slice(0, 95),
    value: spec.amount,
  });

  if (chargeRes.status === 'rejected') {
    await pool.query(
      `UPDATE saas_billing_invoices SET status = 'rejected', raw_response = $1::jsonb WHERE reference_code = $2`,
      [JSON.stringify(chargeRes.raw || {}), refCode]
    );
    throw new Error(chargeRes.error || 'El banco rechazó el cargo del paquete. Intenta con Link Bold (PSE / Nequi / Bre-B).');
  }

  if (chargeRes.status === 'pending') {
    await pool.query(
      `UPDATE saas_billing_invoices SET gateway_tx_id = COALESCE($1, gateway_tx_id), raw_response = $2::jsonb WHERE reference_code = $3`,
      [chargeRes.transactionId || null, JSON.stringify(chargeRes.raw || {}), refCode]
    );
    return {
      status: 'pending_3ds' as const,
      requires3ds: true,
      referenceCode: refCode,
      amountCop: spec.amount,
      concept: spec.concept,
      paymentUrl: chargeRes.paymentUrl || null,
      subscription: null,
    };
  }

  await applyApprovedSubscriptionPayment({
    referenceCode: refCode,
    gateway: adapter.gatewayName,
    transactionId: chargeRes.transactionId,
    rawPayload: chargeRes.raw,
  });

  return {
    status: 'approved' as const,
    requires3ds: false,
    referenceCode: refCode,
    amountCop: spec.amount,
    concept: spec.concept,
    paymentUrl: null,
    subscription: await getEffectiveTenantPlan(params.clientId),
  };
}

/**
 * Aplica atómicamente una factura SaaS aprobada (Davipay token, Davipay webhook o Bold webhook target_type='subscription').
 */
export async function applyApprovedSubscriptionPayment(params: {
  referenceCode: string;
  gateway: string;
  transactionId?: string | null;
  rawPayload?: any;
}) {
  const db = await pool.connect();
  let rootClientId = '';
  let concept = '';
  let amountCop = 0;
  let pendingAiRecharge = false;
  let isTrialMicroAuth = false;
  let microTxIdToReverse: string | null = null;
  let invoiceIdForMicro = '';

  try {
    await db.query('BEGIN');
    const invRes = await db.query(
      `SELECT * FROM saas_billing_invoices WHERE reference_code = $1 FOR UPDATE`,
      [params.referenceCode]
    );
    if (invRes.rows.length === 0) {
      await db.query('ROLLBACK');
      return { ok: false, reason: 'invoice_not_found' };
    }
    const inv = invRes.rows[0];
    if (inv.status === 'approved' || inv.status === 'reversed') {
      await db.query('COMMIT');
      return { ok: true, alreadyProcessed: true, clientId: inv.client_id, reversed: inv.status === 'reversed' };
    }

    rootClientId = inv.client_id;
    concept = inv.concept;
    amountCop = Number(inv.amount_cop || 0);
    const cycle = String(inv.billing_cycle || 'monthly');
    invoiceIdForMicro = inv.id;

    if (cycle === 'trial_micro_auth') {
      isTrialMicroAuth = true;
      microTxIdToReverse = String(params.transactionId || inv.gateway_tx_id || '').trim() || null;
      const meta = (typeof inv.raw_response === 'object' && inv.raw_response ? inv.raw_response : {}) as PendingTrialMeta;

      await db.query(
        `UPDATE saas_billing_invoices
         SET status = 'approved',
             gateway_tx_id = COALESCE($1, gateway_tx_id),
             raw_response = COALESCE(raw_response, '{}'::jsonb) || jsonb_build_object('webhookPayload', $2::jsonb),
             paid_at = NOW()
         WHERE id = $3`,
        [microTxIdToReverse, JSON.stringify(params.rawPayload || {}), inv.id]
      );

      await persistActiveTrialTx(db, {
        rootId: rootClientId,
        targetTier: normalizePlanTier(meta.targetTier || 'esencial'),
        hasDian: meta.hasDian !== false,
        gatewayName: params.gateway || inv.gateway || 'davipay_epayco',
        customerGatewayId: meta.customerGatewayId,
        cardTokenId: meta.cardTokenId,
        brand: meta.brand || 'TARJETA',
        last4: meta.last4 || '0000',
        expMonth: meta.expMonth || '12',
        expYear: meta.expYear || '2028',
        holder: meta.holder || {
          name: 'Titular',
          lastName: 'Frant',
          email: '',
          phone: '',
          docType: 'CC',
          docNumber: '',
        },
        consentIp: meta.consentIp || null,
      });

      await db.query('COMMIT');
    } else {
      await db.query(
        `UPDATE saas_billing_invoices
         SET status = 'approved', gateway_tx_id = COALESCE($1, gateway_tx_id), raw_response = $2::jsonb, paid_at = NOW()
         WHERE id = $3`,
        [params.transactionId || null, JSON.stringify(params.rawPayload || {}), inv.id]
      );

    if (cycle.startsWith('addon:')) {
      const addonKey = cycle.replace('addon:', '');
      const elecPkg = resolveElectronicPackage(addonKey);

      if (addonKey === 'ai_recharge') {
        pendingAiRecharge = true;
      } else if (
        addonKey === 'dian_fe_activation' ||
        (elecPkg && elecPkg.category === 'fe_ds')
      ) {
        const clRes = await db.query(`SELECT plan_tier FROM clients WHERE id = $1`, [rootClientId]);
        const tier = normalizePlanTier(clRes.rows[0]?.plan_tier);
        const docsAdded = elecPkg
          ? elecPkg.docsAdded
          : tier === 'crecimiento'
          ? 5000
          : tier === 'escala'
          ? 15000
          : 1600;
        await db.query(
          `UPDATE clients
           SET has_dian_included = TRUE,
               fiscal_mode = CASE WHEN COALESCE(fiscal_mode, 'disabled') = 'external_sync' THEN 'external_sync' ELSE 'factus_prod' END,
               dian_annual_docs_limit = CASE
                 WHEN dian_bag_expires_at IS NOT NULL AND dian_bag_expires_at >= NOW() AND COALESCE(dian_annual_docs_limit, 0) > 0
                 THEN COALESCE(dian_annual_docs_limit, 0) + $1
                 ELSE $1
               END,
               dian_annual_docs_used = CASE
                 WHEN dian_bag_expires_at IS NOT NULL AND dian_bag_expires_at >= NOW() AND COALESCE(dian_annual_docs_limit, 0) > 0
                 THEN COALESCE(dian_annual_docs_used, 0)
                 ELSE 0
               END,
               dian_bag_start_at = CASE
                 WHEN dian_bag_expires_at IS NOT NULL AND dian_bag_expires_at >= NOW() AND COALESCE(dian_annual_docs_limit, 0) > 0 AND dian_bag_start_at IS NOT NULL
                 THEN dian_bag_start_at
                 ELSE NOW()
               END,
               dian_bag_expires_at = NOW() + INTERVAL '365 days',
               electronic_invoices_limit = CASE
                 WHEN dian_bag_expires_at IS NOT NULL AND dian_bag_expires_at >= NOW() AND COALESCE(dian_annual_docs_limit, 0) > 0
                 THEN COALESCE(dian_annual_docs_limit, 0) + $1
                 ELSE $1
               END
           WHERE id = $2 OR (parent_client_id = $2 AND COALESCE(has_custom_tax_id, FALSE) = FALSE)`,
          [docsAdded, rootClientId]
        );
      } else if (elecPkg && elecPkg.category === 'cune') {
        await db.query(
          `UPDATE clients
           SET payroll_dian_status = 'enabled',
               payroll_docs_limit = CASE
                 WHEN payroll_bag_expires_at IS NOT NULL AND payroll_bag_expires_at >= NOW() AND COALESCE(payroll_docs_limit, 0) > 0
                 THEN COALESCE(payroll_docs_limit, 0) + $1
                 ELSE $1
               END,
               payroll_docs_used = CASE
                 WHEN payroll_bag_expires_at IS NOT NULL AND payroll_bag_expires_at >= NOW() AND COALESCE(payroll_docs_limit, 0) > 0
                 THEN COALESCE(payroll_docs_used, 0)
                 ELSE 0
               END,
               payroll_bag_start_at = CASE
                 WHEN payroll_bag_expires_at IS NOT NULL AND payroll_bag_expires_at >= NOW() AND COALESCE(payroll_docs_limit, 0) > 0 AND payroll_bag_start_at IS NOT NULL
                 THEN payroll_bag_start_at
                 ELSE NOW()
               END,
               payroll_bag_expires_at = NOW() + INTERVAL '365 days'
           WHERE id = $2 OR (parent_client_id = $2 AND COALESCE(has_custom_tax_id, FALSE) = FALSE)`,
          [elecPkg.docsAdded, rootClientId]
        );
      } else if (addonKey === 'siigo_alegra') {
        await db.query(
          `UPDATE tenant_subscriptions
           SET addons_json = COALESCE(addons_json, '{}'::jsonb) || '{"siigo_alegra_addon": true}'::jsonb,
               updated_at = NOW()
           WHERE client_id = $1`,
          [rootClientId]
        );
      } else if (addonKey === 'extra_branch' || addonKey === 'extra_branch_custom_nit') {
        await db.query(
          `UPDATE tenant_subscriptions
           SET addons_json = jsonb_set(
                 COALESCE(addons_json, '{}'::jsonb),
                 '{extra_branches}',
                 to_jsonb(COALESCE((addons_json->>'extra_branches')::int, 0) + 1)
               ),
               updated_at = NOW()
           WHERE client_id = $1`,
          [rootClientId]
        );
      }
    } else {
      // Suscripción principal de software (Mensual o Anual -20%): jamás pisa ni borra bolsas DIAN/CUNE ya adquiridas
      const tierFromRef = cycle.includes('escala') || inv.reference_code.includes('ESCALA')
        ? 'escala'
        : inv.reference_code.includes('CRECIMIENTO')
        ? 'crecimiento'
        : null;

      const curSubRes = await db.query(`SELECT * FROM tenant_subscriptions WHERE client_id = $1`, [rootClientId]);
      const curSub = curSubRes.rows[0];
      const tier = normalizePlanTier(tierFromRef || curSub?.plan_tier || 'esencial');

      const isAnnual = cycle === 'annual';
      const normalizedCycle = isAnnual ? 'annual' : 'monthly';
      const daysToAdd = isAnnual ? 365 : 30;
      const cyclesDelta = isAnnual ? 12 : 1;
      const nextPeriodEnd = new Date(Date.now() + daysToAdd * 24 * 60 * 60 * 1000);

      await db.query(
        `INSERT INTO tenant_subscriptions (
           client_id, plan_tier, billing_rail, billing_cycle, has_dian, status, gateway_provider,
           current_period_start, current_period_end, cycles_paid_year, startup_90d_paid,
           grace_started_at, dunning_stage, cancel_at_period_end, cancelled_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, 'active', $6, NOW(), $7, $8, FALSE, NULL, 0, FALSE, NULL, NOW())
         ON CONFLICT (client_id) DO UPDATE SET
           plan_tier = EXCLUDED.plan_tier,
           billing_cycle = EXCLUDED.billing_cycle,
           has_dian = tenant_subscriptions.has_dian OR EXCLUDED.has_dian,
           status = 'active',
           gateway_provider = COALESCE(EXCLUDED.gateway_provider, tenant_subscriptions.gateway_provider),
           current_period_start = NOW(),
           current_period_end = EXCLUDED.current_period_end,
           cycles_paid_year = CASE
             WHEN tenant_subscriptions.cycles_paid_year >= 12 THEN $8
             ELSE tenant_subscriptions.cycles_paid_year + $8
           END,
           grace_started_at = NULL,
           dunning_stage = 0,
           dunning_day20_sent = FALSE,
           dunning_day45_sent = FALSE,
           cancel_at_period_end = FALSE,
           cancelled_at = NULL,
           updated_at = NOW()`,
        [
          rootClientId,
          tier,
          params.gateway === 'bold' ? 'manual' : curSub?.billing_rail || 'auto',
          normalizedCycle,
          Boolean(curSub?.has_dian),
          params.gateway,
          nextPeriodEnd,
          cyclesDelta,
        ]
      );

      await db.query(
        `UPDATE clients
         SET plan_tier = $1,
             status = 'active'
         WHERE id = $2 OR (parent_client_id = $2 AND COALESCE(has_custom_tax_id, FALSE) = FALSE)`,
        [tier, rootClientId]
      );
    }

      await db.query('COMMIT');
    }
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }

  if (isTrialMicroAuth) {
    let reversed = false;
    let reversalNote: string | null = null;
    if (microTxIdToReverse) {
      const adapter = getPrimarySubscriptionAdapter();
      if (adapter.voidOrReverseTransaction) {
        const rev = await adapter.voidOrReverseTransaction(
          microTxIdToReverse,
          'Reverso inmediato micro-validación 3DS Trial Día 1'
        );
        reversed = rev.success;
        reversalNote = rev.error || null;
      }
    }
    if (invoiceIdForMicro) {
      await pool.query(
        `UPDATE saas_billing_invoices
         SET status = CASE WHEN $1 THEN 'reversed' ELSE status END,
             raw_response = COALESCE(raw_response, '{}'::jsonb) || jsonb_build_object('reversalResult', $2::jsonb)
         WHERE id = $3`,
        [reversed, JSON.stringify({ reversed, reversalNote }), invoiceIdForMicro]
      );
    }

    await logAudit({
      clientId: rootClientId,
      userId: null,
      userName: 'Billing Engine',
      userRole: 'system',
      action: 'SAAS_TRIAL_MICRO_AUTH_APPROVED',
      module: 'Facturación',
      entityType: 'saas_billing_invoice',
      entityId: params.referenceCode,
      description: `Validación 3DS Trial aprobada (${concept}); reverso automático: ${reversed ? 'EXITOSO' : reversalNote || 'pendiente'}.`,
      details: { referenceCode: params.referenceCode, transactionId: microTxIdToReverse, reversed, reversalNote },
    });

    return { ok: true, trialActivated: true, clientId: rootClientId, amountCop, concept, reversed, reversalNote };
  }

  if (pendingAiRecharge && rootClientId) {
    await addAiRechargePackage(rootClientId, 1);
  }

  // Notificación determinista ($0 IA) desde WABA maestro Frant ERP + Email transaccional
  try {
    const clRes = await pool.query(`SELECT name, owner_phone, email FROM clients WHERE id = $1 LIMIT 1`, [rootClientId]);
    const ownerPhone = clRes.rows[0]?.owner_phone;
    const ownerEmail = clRes.rows[0]?.email;
    await notifySaaSOwnerMaster({
      ownerPhone,
      email: ownerEmail,
      subject: `Pago Confirmado (${concept}) — Frant ERP`,
      text:
        `✅ *Pago Confirmado — Frant ERP*\n\n` +
        `Recibimos tu pago de *$${amountCop.toLocaleString('es-CO')} COP* (${concept}).\n` +
        `Tu cuenta está 100% activa y actualizada.`,
    });
  } catch {}

  await logAudit({
    clientId: rootClientId,
    userId: null,
    userName: 'Billing Engine',
    userRole: 'system',
    action: 'SAAS_PAYMENT_APPROVED',
    module: 'Facturación',
    entityType: 'saas_billing_invoice',
    entityId: params.referenceCode,
    description: `Pago SaaS aprobado: ${concept} ($${amountCop.toLocaleString('es-CO')} COP via ${params.gateway}).`,
    details: { referenceCode: params.referenceCode, transactionId: params.transactionId, gateway: params.gateway },
  });

  return { ok: true, clientId: rootClientId, amountCop, concept };
}

/**
 * Verifica el estado real en Davipay de una micro-validación 3DS pendiente tras completar el reto en pantalla.
 * Solo cuando Davipay confirma aprobación ejecuta `applyApprovedSubscriptionPayment` (que reversa + activa Trial).
 */
export async function verifyPendingTrial3ds(params: {
  clientId: string;
  referenceCode: string;
  transactionId?: string;
}) {
  const rootId = await resolveFiscalRootId(params.clientId);
  const invRes = await pool.query(
    `SELECT * FROM saas_billing_invoices
     WHERE client_id = $1 AND reference_code = $2 AND billing_cycle = 'trial_micro_auth'
     LIMIT 1`,
    [rootId, params.referenceCode]
  );
  if (invRes.rows.length === 0) {
    throw new Error('No se encontró una validación 3DS pendiente con esa referencia.');
  }
  const inv = invRes.rows[0];
  if (inv.status === 'approved' || inv.status === 'reversed') {
    const subscription = await getEffectiveTenantPlan(params.clientId);
    return {
      status: 'trialing' as const,
      requires3ds: false,
      reversed: inv.status === 'reversed',
      reversalNote: null,
      subscription,
    };
  }

  const refToCheck = String(params.transactionId || inv.gateway_tx_id || '').trim();
  if (!refToCheck) {
    return { status: 'pending_3ds' as const, requires3ds: true, referenceCode: params.referenceCode, subscription: null };
  }

  const adapter = getPrimarySubscriptionAdapter();
  const txStatus = adapter.getTransactionStatus
    ? await adapter.getTransactionStatus(refToCheck)
    : { status: 'pending' as const, transactionId: refToCheck };

  if (txStatus.status === 'approved') {
    const applied = await applyApprovedSubscriptionPayment({
      referenceCode: params.referenceCode,
      gateway: adapter.gatewayName,
      transactionId: txStatus.transactionId || refToCheck,
      rawPayload: txStatus.raw || {},
    });
    const subscription = await getEffectiveTenantPlan(params.clientId);
    return {
      status: 'trialing' as const,
      requires3ds: false,
      reversed: Boolean((applied as { reversed?: boolean }).reversed),
      reversalNote: (applied as { reversalNote?: string | null }).reversalNote || null,
      subscription,
    };
  }

  if (txStatus.status === 'rejected') {
    await pool.query(
      `UPDATE saas_billing_invoices SET status = 'rejected', raw_response = COALESCE(raw_response, '{}'::jsonb) || $1::jsonb WHERE id = $2`,
      [JSON.stringify({ verify3dsRejected: txStatus.raw || {} }), inv.id]
    );
    await pool.query(
      `UPDATE tenant_payment_methods SET status = 'rejected' WHERE client_id = $1 AND status = 'pending_3ds'`,
      [rootId]
    );
    throw new Error('La autenticación 3D Secure fue rechazada o cancelada por la entidad emisora.');
  }

  return {
    status: 'pending_3ds' as const,
    requires3ds: true,
    referenceCode: params.referenceCode,
    subscription: null,
  };
}

export async function cancelSubscriptionOneClick(clientId: string, reason?: string) {
  const rootId = await resolveFiscalRootId(clientId);
  await pool.query(
    `INSERT INTO tenant_subscriptions (client_id, plan_tier, status, cancel_at_period_end, cancelled_at, cancel_reason, updated_at)
     SELECT $1, COALESCE(plan_tier, 'esencial'), 'cancelled', TRUE, NOW(), $2, NOW()
     FROM clients WHERE id = $1
     ON CONFLICT (client_id) DO UPDATE SET
       cancel_at_period_end = TRUE,
       cancelled_at = NOW(),
       cancel_reason = EXCLUDED.cancel_reason,
       status = CASE WHEN tenant_subscriptions.status = 'trialing' THEN 'cancelled' ELSE tenant_subscriptions.status END,
       updated_at = NOW()`,
    [rootId, reason || 'Cancelación en 1 clic por el titular (Ley 1480)']
  );

  // Conserva los folios anuales DIAN/CUNE ya pagados (solo apaga sandbox si nunca compró paquete)
  await pool.query(
    `UPDATE clients
     SET fiscal_mode = CASE
       WHEN (SELECT status FROM tenant_subscriptions WHERE client_id = $1) = 'cancelled'
         AND COALESCE(fiscal_mode, 'disabled') = 'sandbox'
         AND COALESCE(dian_annual_docs_limit, 0) = 0
       THEN 'disabled'
       ELSE fiscal_mode
     END
     WHERE id = $1`,
    [rootId]
  );

  return getEffectiveTenantPlan(clientId);
}

/**
 * Cron diario de Suscripciones (Trial Day 12 Preaviso, Día 15 Mensualidad Normal, Mora 0/2/5/8/10 -> Solo Lectura).
 * 100% determinista ($0 tokens IA).
 */
export async function runSubscriptionLifecycleCron(): Promise<void> {
  try {
    const adapter = getPrimarySubscriptionAdapter();

    // 1. Preaviso Día 12 del Trial (48h antes del primer débito automático, obligatorio Ley 1480/SIC)
    const day12Trials = await pool.query(`
      SELECT ts.*, c.name, c.owner_phone, c.email
      FROM tenant_subscriptions ts
      JOIN clients c ON c.id = ts.client_id
      WHERE ts.status = 'trialing'
        AND COALESCE(ts.trial_notice_sent, FALSE) = FALSE
        AND COALESCE(ts.is_billing_exempt, FALSE) = FALSE
        AND COALESCE(c.is_billing_exempt, FALSE) = FALSE
        AND c.id NOT IN ('admin', 'client_admin')
        AND ts.trial_ends_at IS NOT NULL
        AND ts.trial_ends_at <= NOW() + INTERVAL '48 hours'
    `);

    for (const row of day12Trials.rows) {
      const tier = normalizePlanTier(row.plan_tier);
      const def = getPlanDefinition(tier);
      const chargeAmount = def.monthlyPriceCop;

      const msg =
        `📣 *Aviso Previo de Renovación (Ley 1480) — ${row.name}*\n\n` +
        `Tu prueba gratuita de 14 días en Frant ERP finaliza en menos de 48 horas.\n` +
        `• Plan: *${def.displayName}* (Mensual)\n` +
        `• Primer cobro automático al Día 15: *$${chargeAmount.toLocaleString('es-CO')} COP/mes*\n\n` +
        `Si no deseas continuar, puedes cancelar en 1 clic desde Configuración -> Plan y Suscripción antes del vencimiento.`;

      await notifySaaSOwnerMaster({
        ownerPhone: row.owner_phone,
        email: row.email,
        subject: 'Aviso previo de fin de Trial - Frant ERP',
        text: msg,
        templateName: 'frant_trial_day12_notice',
        templateParams: [row.name || 'Comercio', def.displayName, chargeAmount.toLocaleString('es-CO')],
      });
      await pool.query(`UPDATE tenant_subscriptions SET trial_notice_sent = TRUE, updated_at = NOW() WHERE client_id = $1`, [
        row.client_id,
      ]);
    }

    // 2. Cobros vencidos: Fin de Trial (Día 15) o Renovaciones Mensuales
    const dueSubs = await pool.query(`
      SELECT ts.*, c.name, c.owner_phone, c.email, pm.customer_gateway_id, pm.card_token_id,
             pm.holder_name, pm.holder_doc_type, pm.holder_doc_number, pm.holder_email
      FROM tenant_subscriptions ts
      JOIN clients c ON c.id = ts.client_id
      LEFT JOIN tenant_payment_methods pm ON pm.client_id = ts.client_id AND pm.is_default = TRUE AND pm.status = 'active'
      WHERE ts.billing_rail = 'auto'
        AND ts.cancel_at_period_end = FALSE
        AND COALESCE(ts.is_billing_exempt, FALSE) = FALSE
        AND COALESCE(c.is_billing_exempt, FALSE) = FALSE
        AND c.id NOT IN ('admin', 'client_admin')
        AND (
          (ts.status = 'trialing' AND ts.trial_ends_at <= NOW())
          OR (ts.status = 'active' AND ts.current_period_end <= NOW())
        )
    `);

    for (const sub of dueSubs.rows) {
      const tier = normalizePlanTier(sub.plan_tier);
      const def = getPlanDefinition(tier);

      const isTrialConversion = sub.status === 'trialing';
      const chargeAmount = def.monthlyPriceCop;
      const cycle = 'monthly';
      const refCode = `AUTO-${tier.toUpperCase()}-${sub.client_id.slice(0, 10)}-${Date.now()}`;

      await pool.query(
        `INSERT INTO saas_billing_invoices (client_id, gateway, reference_code, concept, amount_cop, billing_cycle, status, is_trial_day15_startup)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending', FALSE)`,
        [
          sub.client_id,
          adapter.gatewayName,
          refCode,
          `${isTrialConversion ? 'Mensualidad Día 15' : 'Renovación'} ${def.displayName}`,
          chargeAmount,
          cycle,
        ]
      );

      if (!sub.customer_gateway_id || !sub.card_token_id) {
        await moveToPastDueDay0(sub.client_id, sub.name, sub.owner_phone, sub.email || sub.holder_email, 'No hay tarjeta activa para el débito.');
        continue;
      }

      const chargeRes = await adapter.chargeToken({
        tokenCard: sub.card_token_id,
        customerId: sub.customer_gateway_id,
        docType: sub.holder_doc_type || 'CC',
        docNumber: sub.holder_doc_number || '222222222',
        name: sub.holder_name || sub.name,
        lastName: sub.name,
        email: sub.holder_email || sub.email || 'facturacion@frant.app',
        billCode: refCode,
        description: `Frant ERP ${def.displayName}`,
        value: chargeAmount,
      });

      if (chargeRes.status === 'approved') {
        await applyApprovedSubscriptionPayment({
          referenceCode: refCode,
          gateway: adapter.gatewayName,
          transactionId: chargeRes.transactionId,
          rawPayload: chargeRes.raw,
        });
      } else {
        await pool.query(`UPDATE saas_billing_invoices SET status = 'rejected', raw_response = $1::jsonb WHERE reference_code = $2`, [
          JSON.stringify(chargeRes.raw || { error: chargeRes.error }),
          refCode,
        ]);
        await moveToPastDueDay0(sub.client_id, sub.name, sub.owner_phone, sub.email || sub.holder_email, chargeRes.error || 'Débito automático rechazado.');
      }
    }

    // 3. Cancelaciones programadas al fin de período
    await pool.query(`
      UPDATE tenant_subscriptions
      SET status = 'cancelled', updated_at = NOW()
      WHERE cancel_at_period_end = TRUE AND status = 'active' AND current_period_end <= NOW()
    `);

    // 4. Ciclo de Mora (Días 2, 5, 8 y 10 -> suspended_readonly) + Retención Días 20 y 45
    const pastDueSubs = await pool.query(`
      SELECT ts.*, c.name, c.owner_phone, c.email, pm.customer_gateway_id, pm.card_token_id,
             pm.holder_name, pm.holder_doc_type, pm.holder_doc_number, pm.holder_email,
             EXTRACT(DAY FROM (NOW() - COALESCE(ts.grace_started_at, ts.updated_at)))::int AS grace_days
      FROM tenant_subscriptions ts
      JOIN clients c ON c.id = ts.client_id
      LEFT JOIN tenant_payment_methods pm ON pm.client_id = ts.client_id AND pm.is_default = TRUE AND pm.status = 'active'
      WHERE ts.status IN ('past_due', 'suspended_readonly')
        AND COALESCE(ts.is_billing_exempt, FALSE) = FALSE
        AND COALESCE(c.is_billing_exempt, FALSE) = FALSE
        AND c.id NOT IN ('admin', 'client_admin')
    `);

    for (const row of pastDueSubs.rows) {
      const graceDays = Number(row.grace_days || 0);
      const tier = normalizePlanTier(row.plan_tier);
      const def = getPlanDefinition(tier);

      if (row.status === 'past_due' && graceDays >= 10 && row.dunning_stage < 10) {
        await pool.query(
          `UPDATE tenant_subscriptions SET status = 'suspended_readonly', dunning_stage = 10, last_dunning_at = NOW(), updated_at = NOW() WHERE client_id = $1`,
          [row.client_id]
        );
        await notifySaaSOwnerMaster({
          ownerPhone: row.owner_phone,
          email: row.email || row.holder_email,
          subject: `Cuenta en Solo Lectura (Día 10) — ${row.name}`,
          text:
            `⏸️ *Cuenta en Modo Solo Lectura — ${row.name}*\n\n` +
            `Superaste los 10 días de gracia. Pausamos IA WhatsApp, emisión DIAN y nuevas ventas.\n` +
            `Tus datos históricos siguen intactos y disponibles para descarga. Reactiva en 1 clic desde Configuración -> Plan.`,
          templateName: 'frant_dunning_day10_suspend',
          templateParams: [row.name || 'Comercio'],
        });
        continue;
      }

      if (row.status === 'past_due') {
        const nextStage = graceDays >= 8 ? 8 : graceDays >= 5 ? 5 : graceDays >= 2 ? 2 : 0;
        if (nextStage > Number(row.dunning_stage || 0)) {
          // Reintento automático de cobro en días 2, 5 u 8 si tiene tarjeta
          let recovered = false;
          if (row.billing_rail === 'auto' && row.customer_gateway_id && row.card_token_id) {
            const retryAmt = def.monthlyPriceCop;
            const retryRef = `RETRY-D${nextStage}-${row.client_id.slice(0, 8)}-${Date.now()}`;
            await pool.query(
              `INSERT INTO saas_billing_invoices (client_id, gateway, reference_code, concept, amount_cop, billing_cycle, status)
               VALUES ($1, $2, $3, $4, $5, 'monthly', 'pending')`,
              [row.client_id, adapter.gatewayName, retryRef, `Reintento Mora Día ${nextStage} (${def.displayName})`, retryAmt]
            );
            const resRetry = await adapter.chargeToken({
              tokenCard: row.card_token_id,
              customerId: row.customer_gateway_id,
              docType: row.holder_doc_type || 'CC',
              docNumber: row.holder_doc_number || '222222222',
              name: row.holder_name || row.name,
              lastName: row.name,
              email: row.holder_email || row.email || 'facturacion@frant.app',
              billCode: retryRef,
              description: `Reintento Frant ERP ${def.displayName}`,
              value: retryAmt,
            });
            if (resRetry.status === 'approved') {
              await applyApprovedSubscriptionPayment({
                referenceCode: retryRef,
                gateway: adapter.gatewayName,
                transactionId: resRetry.transactionId,
                rawPayload: resRetry.raw,
              });
              recovered = true;
            }
          }

          if (!recovered) {
            await pool.query(
              `UPDATE tenant_subscriptions SET dunning_stage = $1, last_dunning_at = NOW(), updated_at = NOW() WHERE client_id = $2`,
              [nextStage, row.client_id]
            );
            if (nextStage === 5) {
              const boldRescue = await createManualSubscriptionCheckout({
                clientId: row.client_id,
                planTier: tier,
                hasDian: false,
                billingCycle: 'monthly',
                consentAccepted: true,
              }).catch(() => null);
              await notifySaaSOwnerMaster({
                ownerPhone: row.owner_phone,
                email: row.email || row.holder_email,
                subject: `Aviso de Pago (Día 5) — ${row.name}`,
                text:
                  `⚠️ *Aviso de Pago (Día 5) — ${row.name}*\n\n` +
                  `Puedes regularizar tu suscripción al instante vía PSE, Nequi o Bre-B en este link seguro:\n🔗 ${boldRescue?.paymentUrl || 'https://frant.app/app'}`,
                templateName: 'frant_dunning_day5_rescue',
                templateParams: [row.name || 'Comercio', boldRescue?.paymentUrl || 'https://frant.app/app'],
              });
            } else if (nextStage === 8) {
              await notifySaaSOwnerMaster({
                ownerPhone: row.owner_phone,
                email: row.email || row.holder_email,
                subject: `Último Aviso 48h para pausa — ${row.name}`,
                text:
                  `🚨 *Último Aviso (48 horas para pausa operativa) — ${row.name}*\n\n` +
                  `Si no se confirma el pago en los próximos 2 días, tu cuenta pasará a modo solo lectura (conservando tus datos intactos).`,
                templateName: 'frant_dunning_day8_final',
                templateParams: [row.name || 'Comercio'],
              });
            }
          }
        }
      }

      if (row.status === 'suspended_readonly') {
        if (graceDays >= 20 && !row.dunning_day20_sent) {
          await pool.query(`UPDATE tenant_subscriptions SET dunning_day20_sent = TRUE WHERE client_id = $1`, [row.client_id]);
          await notifySaaSOwnerMaster({
            ownerPhone: row.owner_phone,
            email: row.email || row.holder_email,
            subject: `Recordatorio Día 20 — ${row.name}`,
            text: `📌 *Recordatorio (Día 20) — ${row.name}:* Tu historial contable, facturas DIAN e inventario siguen resguardados en Frant ERP. Reactiva en 1 clic cuando desees retomar.`,
          });
        } else if (graceDays >= 45 && !row.dunning_day45_sent) {
          await pool.query(`UPDATE tenant_subscriptions SET dunning_day45_sent = TRUE WHERE client_id = $1`, [row.client_id]);
          await notifySaaSOwnerMaster({
            ownerPhone: row.owner_phone,
            email: row.email || row.holder_email,
            subject: `Recordatorio Día 45 — ${row.name}`,
            text: `📌 *Recordatorio (Día 45) — ${row.name}:* Tus datos continúan intactos (garantía >=90 días). Descarga tus XML/PDF o reactiva tu plan cuando gustes.`,
          });
        }
      }
    }
  } catch (err: any) {
    console.warn('[Subscription Cron] Error en ciclo de suscripciones:', err?.message || err);
  }
}

async function moveToPastDueDay0(
  clientId: string,
  name: string,
  ownerPhone: string | null,
  ownerEmail: string | null,
  reason: string
) {
  const exemptCheck = await pool.query(
    `SELECT COALESCE(is_billing_exempt, FALSE) AS is_billing_exempt FROM clients WHERE id = $1 LIMIT 1`,
    [clientId]
  );
  if (clientId === 'admin' || clientId === 'client_admin' || exemptCheck.rows[0]?.is_billing_exempt) {
    return;
  }

  await pool.query(
    `UPDATE tenant_subscriptions
     SET status = 'past_due',
         grace_started_at = COALESCE(grace_started_at, NOW()),
         dunning_stage = 0,
         last_dunning_at = NOW(),
         updated_at = NOW()
     WHERE client_id = $1`,
    [clientId]
  );

  // Notificación únicamente al dueño/admin desde WABA maestro Frant ERP + Email
  await notifySaaSOwnerMaster({
    ownerPhone,
    email: ownerEmail,
    subject: `Novedad en tu débito automático (${name}) — Frant ERP`,
    text:
      `⚠️ *Novedad en tu suscripción Frant ERP (${name})*\n\n` +
      `No pudimos procesar el débito automático (${reason}). Tu operación sigue 100% activa durante los próximos 10 días de gracia.\n` +
      `Actualiza tu método de pago o paga con PSE/Nequi desde Configuración -> Plan.`,
    templateName: 'frant_dunning_day0_failed',
    templateParams: [name || 'Comercio', reason],
  });
}

/**
 * Permite al SuperAdmin habilitar o retirar acceso Full Cortesía (Sin Cobro / Tiempo Indefinido)
 * o asignar plan comercial manual sobre una empresa raíz y todas sus sedes hijas.
 */
export async function setTenantBillingAccess(params: {
  clientId: string;
  isBillingExempt?: boolean;
  billingExemptReason?: string | null;
  planTier?: CanonicalPlanTier;
  actorUserId?: string | null;
  actorName?: string | null;
}) {
  const rootId = await resolveFiscalRootId(params.clientId);
  const currentRes = await pool.query(
    `SELECT id, name, plan_tier, COALESCE(is_billing_exempt, FALSE) AS is_billing_exempt, billing_exempt_reason
     FROM clients WHERE id = $1 LIMIT 1`,
    [rootId]
  );
  const current = currentRes.rows[0];
  if (!current) {
    throw new Error('Empresa no encontrada.');
  }

  const nextExempt =
    params.isBillingExempt !== undefined ? Boolean(params.isBillingExempt) : Boolean(current.is_billing_exempt);
  const nextPlan: CanonicalPlanTier = nextExempt
    ? 'escala'
    : params.planTier
    ? normalizePlanTier(params.planTier)
    : normalizePlanTier(current.plan_tier);
  const nextReason = nextExempt
    ? (params.billingExemptReason || current.billing_exempt_reason || 'Cortesía Full Indefinida (Sin Cobro)').trim()
    : null;

  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query(
      `UPDATE clients
       SET is_billing_exempt = $1,
           billing_exempt_reason = $2,
           plan_tier = $3,
           status = 'active'
       WHERE id = $4 OR parent_client_id = $4`,
      [nextExempt, nextReason, nextPlan, rootId]
    );

    if (nextExempt) {
      await db.query(
        `UPDATE tenant_subscriptions
         SET is_billing_exempt = TRUE,
             plan_tier = 'escala',
             status = 'active',
             dunning_stage = 0,
             grace_started_at = NULL,
             cancel_at_period_end = FALSE,
             cancelled_at = NULL,
             updated_at = NOW()
         WHERE client_id = $1`,
        [rootId]
      );
    } else {
      await db.query(
        `UPDATE tenant_subscriptions
         SET is_billing_exempt = FALSE,
             plan_tier = $2,
             updated_at = NOW()
         WHERE client_id = $1`,
        [rootId, nextPlan]
      );
    }
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }

  await logAudit({
    clientId: rootId,
    userId: params.actorUserId || null,
    userName: params.actorName || 'SuperAdmin',
    userRole: 'superadmin',
    action: nextExempt ? 'VIP_BILLING_EXEMPT_ENABLED' : 'VIP_BILLING_EXEMPT_UPDATED',
    module: 'Facturación',
    entityType: 'client',
    entityId: rootId,
    description: nextExempt
      ? `Acceso Full Cortesía sin cobro habilitado para ${current.name}: ${nextReason}`
      : `Plan comercial actualizado a ${nextPlan} para ${current.name}`,
    details: { isBillingExempt: nextExempt, planTier: nextPlan, reason: nextReason },
  }).catch(() => {});

  return getEffectiveTenantPlan(rootId, { isSuperAdminViewer: true });
}
