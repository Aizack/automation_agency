import { pool } from '../database/postgres';
import { getPlanDefinition, normalizePlanTier } from '../config/planCatalog';
import { resolveRolePermissions } from '../config/rolePermissions';
import { getAiQuotaStatus } from './aiQuotaService';

export interface StoreOperationalContextSummary {
  clientId: string;
  businessName: string;
  category: string;
  taxRegime: string;
  plan: {
    tier: string;
    displayName: string;
    subscriptionStatus: string;
    usedAiTurns: number;
    limitAiTurns: number;
    features: Record<string, boolean>;
  };
  electronicInvoicing: {
    provider: string;
    fiscalMode: string;
    autoSendOnSale: boolean;
  };
  bankAccounts: Array<{
    id: string;
    bankName: string;
    accountType: string;
    pucCode: string | null;
  }>;
  actor: {
    userName: string;
    role: string;
    grantedModules: string[];
  };
}

function parseSettingsObject(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? raw : {};
}

/**
 * Obtiene en solo lectura la configuración real del tenant actual (plan, DIAN/Alegra/Siigo,
 * bancos, régimen tributario y permisos del rol) para evitar suposiciones del asistente IA.
 */
export async function getStoreOperationalContext(params: {
  clientId: string;
  userName: string;
  userRole: string;
}): Promise<StoreOperationalContextSummary> {
  const { clientId, userName, userRole } = params;

  const [clientRes, banksRes, quota] = await Promise.all([
    pool.query(`SELECT * FROM clients WHERE id = $1 LIMIT 1`, [clientId]),
    pool
      .query(
        `SELECT id, bank_name, account_type, puc_code
         FROM business_bank_accounts
         WHERE client_id = $1 AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY bank_name ASC
         LIMIT 20`,
        [clientId]
      )
      .catch(() => ({ rows: [] as any[] })),
    getAiQuotaStatus(clientId).catch(() => null),
  ]);

  const row = (clientRes.rows[0] || {}) as Record<string, any>;
  const feSettings = parseSettingsObject(row.fe_settings);
  const rawTier = quota?.planTier || row.plan_tier || 'esencial';
  const planTier = normalizePlanTier(rawTier);
  const planDef = getPlanDefinition(planTier);

  return {
    clientId,
    businessName: String(row.name || row.company_name || clientId),
    category: String(row.category || 'general'),
    taxRegime: String(row.tax_regime || 'no_responsable_iva'),
    plan: {
      tier: planTier,
      displayName: planDef.displayName,
      subscriptionStatus: quota?.subscriptionStatus || String(row.status || 'active'),
      usedAiTurns: quota?.usedTurns ?? 0,
      limitAiTurns: quota?.limitTurns ?? planDef.monthlyAiTurnsLimit,
      features: planDef.features,
    },
    electronicInvoicing: {
      provider: String(row.fe_provider || 'factus').toLowerCase(),
      fiscalMode: String(row.fiscal_mode || 'disabled').toLowerCase(),
      autoSendOnSale: feSettings.autoSendOnSale === true,
    },
    bankAccounts: banksRes.rows.map((b: any) => ({
      id: String(b.id),
      bankName: String(b.bank_name || ''),
      accountType: String(b.account_type || ''),
      pucCode: b.puc_code ? String(b.puc_code) : null,
    })),
    actor: {
      userName,
      role: userRole,
      grantedModules: resolveRolePermissions(userRole),
    },
  };
}
