import { Express, Request, Response } from 'express';
import { pool } from '../database/postgres';
import { authenticateToken, authorizeClientAccess } from '../middlewares/authMiddleware';
import { requirePlanFeature } from '../middlewares/planFeatureMiddleware';
import { logReqAudit } from '../services/auditService';
import { isFinanceWriteRole } from '../config/rolePermissions';
import { getTenantLocalDateStr } from '../utils/dateTime';
import {
  isPeriodLocked,
  ensureBankSubaccountForBank,
  createJournalEntry,
  reverseEntryForSource,
  JournalLineInput,
} from '../services/accountingService';
import { seedAccountingAccountsForClient } from '../data/pucColombiaSeed';
import { transmitSupportDocumentToDian } from '../services/supportDocumentService';

/**
 * Rutas modulares de Contabilidad (Árbol PUC/NIIF, Cierres de Período,
 * Traslados de Tesorería Caja -> Banco y Documentos Soporte Res. 000167).
 */
export function registerAccountingPeriodsAndDocsRoutes(app: Express) {
  // ==========================================
  // 1. ÁRBOL DE CUENTAS CONTABLES (PUC / NIIF)
  // ==========================================
  app.get('/api/clients/:clientId/accounting/accounts', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const includeInactive = req.query.include_inactive === 'true';
      const periodRaw = String(req.query.period || '').trim();
      const hasPeriod = /^\d{4}-\d{2}$/.test(periodRaw);

      const countRes = await pool.query(`SELECT COUNT(*)::int as cnt FROM accounting_accounts WHERE client_id = $1`, [clientId]);
      if ((countRes.rows[0]?.cnt || 0) === 0) {
        await seedAccountingAccountsForClient(clientId);
      }

      const clientMetaRes = await pool.query(
        `SELECT parent_client_id, COALESCE(has_custom_tax_id, false) AS has_custom_tax_id FROM clients WHERE id = $1 LIMIT 1`,
        [clientId]
      );
      const cMeta = clientMetaRes.rows[0];
      const isChildSharedNit = Boolean(cMeta?.parent_client_id && !cMeta?.has_custom_tax_id);

      const params: any[] = [clientId];
      let periodSql = '';
      if (hasPeriod) {
        params.push(periodRaw);
        periodSql = `AND e.period_month_year = $${params.length}`;
      }

      const result = await pool.query(
        `SELECT aa.*,
                COALESCE((
                  SELECT SUM(l.debit - l.credit)
                  FROM accounting_entry_lines l
                  JOIN accounting_entries e ON l.entry_id = e.id
                  WHERE e.client_id = aa.client_id
                    AND e.status = 'posted'
                    ${periodSql}
                    AND l.puc_code = aa.puc_code
                ), 0)::numeric as movement_balance
         FROM accounting_accounts aa
         WHERE aa.client_id = $1
           ${includeInactive ? '' : 'AND aa.is_active = true'}
         ORDER BY aa.puc_code ASC`,
        params
      );

      res.json({
        success: true,
        accounts: result.rows,
        period: hasPeriod ? periodRaw : 'all',
        isChildSharedNit,
        fiscalClientId: isChildSharedNit ? cMeta.parent_client_id : clientId,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/clients/:clientId/accounting/accounts', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden crear cuentas contables.' });
      }

      const {
        puc_code, code, name, parent_code, nature, financial_statement,
        tax_category, account_use, niif_reference, allows_entries,
        requires_third_party, dian_exogena_format, dian_exogena_concept,
        deductible_pct
      } = req.body;

      const cleanCode = String(puc_code || code || '').trim();
      if (!cleanCode || !name || !nature) {
        return res.status(400).json({ success: false, error: 'Código PUC, nombre y naturaleza son obligatorios.' });
      }

      const accountClass = parseInt(cleanCode.charAt(0), 10) || 5;
      const level = cleanCode.length <= 1 ? 1 : cleanCode.length <= 2 ? 2 : cleanCode.length <= 4 ? 3 : cleanCode.length <= 6 ? 4 : 5;
      const effAllowsEntries = allows_entries !== undefined ? Boolean(allows_entries) : cleanCode.length >= 6;
      const effStatement = financial_statement || (accountClass <= 3 ? 'balance_general' : 'estado_resultados');

      const existing = await pool.query(`SELECT id FROM accounting_accounts WHERE client_id = $1 AND puc_code = $2`, [clientId, cleanCode]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ success: false, error: `Ya existe una cuenta PUC con el código ${cleanCode}.` });
      }

      // Inferir parent_code (prefijo existente más largo) y heredar exógena DIAN del padre si no se envían
      let resolvedParentCode: string | null = parent_code ? String(parent_code).trim() : null;
      let parentRow: any = null;
      if (!resolvedParentCode && cleanCode.length > 1) {
        const candidates: string[] = [];
        for (let len = cleanCode.length - 1; len >= 1; len--) {
          candidates.push(cleanCode.slice(0, len));
        }
        const parentRes = await pool.query(
          `SELECT puc_code, dian_exogena_format, dian_exogena_concept, deductible_pct
           FROM accounting_accounts
           WHERE client_id = $1 AND puc_code = ANY($2::text[])
           ORDER BY LENGTH(puc_code) DESC
           LIMIT 1`,
          [clientId, candidates]
        );
        if (parentRes.rows.length > 0) {
          parentRow = parentRes.rows[0];
          resolvedParentCode = parentRow.puc_code;
        }
      } else if (resolvedParentCode) {
        const parentRes = await pool.query(
          `SELECT puc_code, dian_exogena_format, dian_exogena_concept, deductible_pct
           FROM accounting_accounts
           WHERE client_id = $1 AND puc_code = $2 LIMIT 1`,
          [clientId, resolvedParentCode]
        );
        parentRow = parentRes.rows[0] || null;
      }

      const effExogFormat = dian_exogena_format !== undefined && dian_exogena_format !== ''
        ? String(dian_exogena_format).trim()
        : (parentRow?.dian_exogena_format || null);
      const effExogConcept = dian_exogena_concept !== undefined && dian_exogena_concept !== ''
        ? String(dian_exogena_concept).trim()
        : (parentRow?.dian_exogena_concept || null);
      const effDeductible = deductible_pct !== undefined && deductible_pct !== null && deductible_pct !== ''
        ? Math.min(100, Math.max(0, Number(deductible_pct) || 0))
        : Number(parentRow?.deductible_pct ?? 100);

      const ins = await pool.query(
        `INSERT INTO accounting_accounts (
           client_id, puc_code, name, account_class, level, allows_entries, nature,
           financial_statement, parent_code, account_use, niif_reference,
           requires_third_party, tax_category, dian_exogena_format, dian_exogena_concept,
           deductible_pct, is_deductible_default, is_system, is_active
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, false, true)
         RETURNING *`,
        [
          clientId, cleanCode, String(name).trim(), accountClass, level, effAllowsEntries, nature,
          effStatement, resolvedParentCode, account_use || 'ninguno', niif_reference || null,
          requires_third_party !== undefined ? Boolean(requires_third_party) : true,
          tax_category || 'no_aplica',
          effExogFormat, effExogConcept, effDeductible, effDeductible > 0
        ]
      );

      await logReqAudit(req, clientId, 'CREAR_CUENTA_PUC', 'Contabilidad', `Cuenta PUC ${cleanCode} - ${name} creada.`, { cleanCode }, 'accounting_account', ins.rows[0].id);
      res.json({ success: true, account: ins.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/clients/:clientId/accounting/accounts/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const id = String(req.params.id);
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden editar cuentas PUC.' });
      }

      const {
        name, tax_category, account_use, niif_reference, allows_entries, is_active,
        deductible_pct, requires_third_party, dian_exogena_format, dian_exogena_concept,
        is_reconcilable, requires_cost_center
      } = req.body;
      const parsedDed = deductible_pct !== undefined && deductible_pct !== null && deductible_pct !== ''
        ? Math.min(100, Math.max(0, Number(deductible_pct) || 0))
        : null;
      const upd = await pool.query(
        `UPDATE accounting_accounts
         SET name = COALESCE($1, name),
             tax_category = COALESCE($2, tax_category),
             account_use = COALESCE($3, account_use),
             niif_reference = COALESCE($4, niif_reference),
             allows_entries = COALESCE($5, allows_entries),
             is_active = COALESCE($6, is_active),
             deductible_pct = COALESCE($7, deductible_pct),
             is_deductible_default = CASE WHEN $7::numeric IS NULL THEN is_deductible_default ELSE ($7::numeric > 0) END,
             requires_third_party = COALESCE($8, requires_third_party),
             dian_exogena_format = CASE WHEN $9::text IS NULL THEN dian_exogena_format ELSE NULLIF($9::text, '') END,
             dian_exogena_concept = CASE WHEN $10::text IS NULL THEN dian_exogena_concept ELSE NULLIF($10::text, '') END,
             is_reconcilable = COALESCE($11, is_reconcilable),
             requires_cost_center = COALESCE($12, requires_cost_center)
         WHERE id = $13 AND client_id = $14
         RETURNING *`,
        [
          name ? String(name).trim() : null,
          tax_category !== undefined ? tax_category : null,
          account_use !== undefined ? account_use : null,
          niif_reference !== undefined ? niif_reference : null,
          allows_entries !== undefined ? Boolean(allows_entries) : null,
          is_active !== undefined ? Boolean(is_active) : null,
          parsedDed,
          requires_third_party !== undefined ? Boolean(requires_third_party) : null,
          dian_exogena_format !== undefined ? String(dian_exogena_format).trim() : null,
          dian_exogena_concept !== undefined ? String(dian_exogena_concept).trim() : null,
          is_reconcilable !== undefined ? Boolean(is_reconcilable) : null,
          requires_cost_center !== undefined ? Boolean(requires_cost_center) : null,
          id,
          clientId
        ]
      );

      if (upd.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Cuenta contable no encontrada.' });
      }

      await logReqAudit(req, clientId, 'EDITAR_CUENTA_PUC', 'Contabilidad', `Cuenta PUC ${upd.rows[0].puc_code} actualizada.`, undefined, 'accounting_account', id);
      res.json({ success: true, account: upd.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 2. BLOQUEO / CIERRE DE PERÍODOS CONTABLES
  // ==========================================
  app.get('/api/clients/:clientId/accounting/period-locks', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('period_locks', 'Cierres y Bloqueos de Períodos (Plan Escala)'), async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const result = await pool.query(
        `SELECT * FROM accounting_period_locks WHERE client_id = $1 ORDER BY period_month_year DESC`,
        [clientId]
      );
      res.json({ success: true, locks: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/clients/:clientId/accounting/period-locks/preview', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('period_locks', 'Cierres y Bloqueos de Períodos (Plan Escala)'), async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const period = String(req.query.period || getTenantLocalDateStr('America/Bogota').slice(0, 7)).trim();
      if (!/^\d{4}-\d{2}$/.test(period)) {
        return res.status(400).json({ success: false, error: 'El parámetro period debe tener formato YYYY-MM.' });
      }

      const [invRes, expRes, payrollRes, transferRes, dsRes, poRes, labRes, totalsRes] = await Promise.all([
        pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'invoice' AND ae.source_id::text = i.id::text AND ae.status = 'posted'))::int AS posted_count,
             COALESCE(SUM(i.total_amount) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'invoice' AND ae.source_id::text = i.id::text AND ae.status = 'posted')), 0)::numeric AS posted_amount,
             COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'invoice' AND ae.source_id::text = i.id::text AND ae.status = 'posted'))::int AS pending_count,
             COALESCE(SUM(i.total_amount) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'invoice' AND ae.source_id::text = i.id::text AND ae.status = 'posted')), 0)::numeric AS pending_amount
           FROM invoices i
           WHERE i.client_id = $1
             AND TO_CHAR(i.created_at AT TIME ZONE 'America/Bogota', 'YYYY-MM') = $2
             AND COALESCE(i.document_type, 'FV') = 'FV'
             AND i.invoice_number NOT LIKE 'DS-%'
             AND i.status NOT IN ('cancelled', 'annulled', 'anulada')`,
          [clientId, period]
        ),
        pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'expense' AND ae.source_id::text = e.id::text AND ae.status = 'posted'))::int AS posted_count,
             COALESCE(SUM(e.amount) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'expense' AND ae.source_id::text = e.id::text AND ae.status = 'posted')), 0)::numeric AS posted_amount,
             COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'expense' AND ae.source_id::text = e.id::text AND ae.status = 'posted'))::int AS pending_count,
             COALESCE(SUM(e.amount) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'expense' AND ae.source_id::text = e.id::text AND ae.status = 'posted')), 0)::numeric AS pending_amount,
             COALESCE(SUM(e.amount) FILTER (WHERE COALESCE(e.puc_code, '') LIKE '5120%'), 0)::numeric AS arriendos_5120,
             COALESCE(SUM(e.amount) FILTER (WHERE COALESCE(e.puc_code, '') LIKE '5135%'), 0)::numeric AS servicios_5135,
             COALESCE(SUM(e.amount) FILTER (WHERE COALESCE(e.puc_code, '') LIKE '5110%'), 0)::numeric AS honorarios_5110,
             COALESCE(SUM(e.amount) FILTER (WHERE COALESCE(e.puc_code, '') LIKE '5105%'), 0)::numeric AS nomina_5105,
             COALESCE(SUM(e.amount) FILTER (WHERE COALESCE(e.puc_code, '') NOT LIKE '5120%' AND COALESCE(e.puc_code, '') NOT LIKE '5135%' AND COALESCE(e.puc_code, '') NOT LIKE '5110%' AND COALESCE(e.puc_code, '') NOT LIKE '5105%'), 0)::numeric AS otros_gastos
           FROM monthly_fixed_expenses e
           WHERE e.client_id = $1
             AND COALESCE(e.status, 'active') != 'annulled'
             AND COALESCE(e.external_source, '') != 'support_document'
             AND TO_CHAR(COALESCE(e.expense_date, e.created_at::date), 'YYYY-MM') = $2`,
          [clientId, period]
        ),
        pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'draft')::int AS draft_count,
             COUNT(*) FILTER (WHERE status IN ('closed', 'completed', 'transmitting') AND EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'payroll_run' AND ae.source_id::text = pr.id::text AND ae.status = 'posted'))::int AS posted_count,
             COALESCE(SUM(total_devengado) FILTER (WHERE status IN ('closed', 'completed', 'transmitting') AND EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'payroll_run' AND ae.source_id::text = pr.id::text AND ae.status = 'posted')), 0)::numeric AS posted_amount,
             COUNT(*) FILTER (WHERE status IN ('closed', 'completed', 'transmitting') AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'payroll_run' AND ae.source_id::text = pr.id::text AND ae.status = 'posted'))::int AS pending_count,
             COALESCE(SUM(total_devengado) FILTER (WHERE status IN ('closed', 'completed', 'transmitting') AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'payroll_run' AND ae.source_id::text = pr.id::text AND ae.status = 'posted')), 0)::numeric AS pending_amount
           FROM payroll_runs pr
           WHERE pr.client_id = $1 AND pr.period_month_year = $2 AND pr.status != 'annulled'`,
          [clientId, period]
        ),
        pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'treasury_transfer' AND ae.source_id::text = tt.id::text AND ae.status = 'posted'))::int AS posted_count,
             COALESCE(SUM(tt.amount) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'treasury_transfer' AND ae.source_id::text = tt.id::text AND ae.status = 'posted')), 0)::numeric AS posted_amount,
             COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'treasury_transfer' AND ae.source_id::text = tt.id::text AND ae.status = 'posted'))::int AS pending_count,
             COALESCE(SUM(tt.amount) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'treasury_transfer' AND ae.source_id::text = tt.id::text AND ae.status = 'posted')), 0)::numeric AS pending_amount
           FROM treasury_transfers tt
           WHERE tt.client_id = $1 AND tt.status = 'active' AND tt.period_month_year = $2`,
          [clientId, period]
        ),
        pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'support_document' AND ae.source_id::text = sd.id::text AND ae.status = 'posted'))::int AS posted_count,
             COALESCE(SUM(COALESCE(sd.subtotal_amount, 0)) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'support_document' AND ae.source_id::text = sd.id::text AND ae.status = 'posted')), 0)::numeric AS posted_amount,
             COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'support_document' AND ae.source_id::text = sd.id::text AND ae.status = 'posted'))::int AS pending_count,
             COALESCE(SUM(COALESCE(sd.subtotal_amount, 0)) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'support_document' AND ae.source_id::text = sd.id::text AND ae.status = 'posted')), 0)::numeric AS pending_amount
           FROM support_documents sd
           WHERE sd.client_id = $1 AND COALESCE(sd.status, 'active') != 'annulled' AND TO_CHAR(sd.issue_date, 'YYYY-MM') = $2`,
          [clientId, period]
        ),
        pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'purchase_order' AND ae.source_id::text = po.id::text AND ae.status = 'posted'))::int AS posted_count,
             COALESCE(SUM(po.total_amount) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'purchase_order' AND ae.source_id::text = po.id::text AND ae.status = 'posted')), 0)::numeric AS posted_amount,
             COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'purchase_order' AND ae.source_id::text = po.id::text AND ae.status = 'posted'))::int AS pending_count,
             COALESCE(SUM(po.total_amount) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'purchase_order' AND ae.source_id::text = po.id::text AND ae.status = 'posted')), 0)::numeric AS pending_amount
           FROM purchase_orders po
           WHERE po.client_id = $1 AND LOWER(po.status) IN ('recibido', 'received') AND TO_CHAR(COALESCE(po.received_at, po.created_at)::date, 'YYYY-MM') = $2`,
          [clientId, period]
        ),
        pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'lab_job' AND ae.source_id::text = lj.id::text AND ae.status = 'posted'))::int AS posted_count,
             COALESCE(SUM(lj.lab_cost) FILTER (WHERE EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'lab_job' AND ae.source_id::text = lj.id::text AND ae.status = 'posted')), 0)::numeric AS posted_amount,
             COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'lab_job' AND ae.source_id::text = lj.id::text AND ae.status = 'posted'))::int AS pending_count,
             COALESCE(SUM(lj.lab_cost) FILTER (WHERE NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'lab_job' AND ae.source_id::text = lj.id::text AND ae.status = 'posted')), 0)::numeric AS pending_amount
           FROM lab_jobs lj
           WHERE lj.client_id = $1 AND COALESCE(lj.lab_cost, 0) > 0 AND COALESCE(lj.status, '') != 'cancelled' AND TO_CHAR(lj.created_at::date, 'YYYY-MM') = $2`,
          [clientId, period]
        ),
        pool.query(
          `SELECT
             COALESCE(SUM(CASE WHEN LEFT(l.puc_code, 1) = '4' THEN l.credit - l.debit ELSE 0 END), 0)::numeric AS total_income,
             COALESCE(SUM(CASE WHEN LEFT(l.puc_code, 1) IN ('5', '6', '7') THEN l.debit - l.credit ELSE 0 END), 0)::numeric AS total_costs_expenses
           FROM accounting_entry_lines l
           JOIN accounting_entries e ON l.entry_id = e.id
           WHERE e.client_id = $1 AND e.status = 'posted' AND e.period_month_year = $2`,
          [clientId, period]
        ),
      ]);

      const totalIncome = Number(totalsRes.rows[0]?.total_income || 0);
      const totalCostsExpenses = Number(totalsRes.rows[0]?.total_costs_expenses || 0);
      const expRow = expRes.rows[0] || {};
      const prRow = payrollRes.rows[0] || {};
      const invRow = invRes.rows[0] || {};
      const trRow = transferRes.rows[0] || {};
      const dsRow = dsRes.rows[0] || {};
      const poRow = poRes.rows[0] || {};
      const labRow = labRes.rows[0] || {};

      const totalPendingCount =
        Number(invRow.pending_count || 0) +
        Number(expRow.pending_count || 0) +
        Number(prRow.pending_count || 0) +
        Number(trRow.pending_count || 0) +
        Number(dsRow.pending_count || 0) +
        Number(poRow.pending_count || 0) +
        Number(labRow.pending_count || 0);

      res.json({
        success: true,
        period,
        totals: {
          income: totalIncome,
          costsAndExpenses: totalCostsExpenses,
          netResult: Math.round((totalIncome - totalCostsExpenses) * 100) / 100,
        },
        totalPendingCount,
        draftPayrollCount: Number(prRow.draft_count || 0),
        modules: {
          invoices: { postedCount: Number(invRow.posted_count || 0), postedAmount: Number(invRow.posted_amount || 0), pendingCount: Number(invRow.pending_count || 0), pendingAmount: Number(invRow.pending_amount || 0) },
          expenses: {
            postedCount: Number(expRow.posted_count || 0),
            postedAmount: Number(expRow.posted_amount || 0),
            pendingCount: Number(expRow.pending_count || 0),
            pendingAmount: Number(expRow.pending_amount || 0),
            breakdown: {
              arriendos_5120: Number(expRow.arriendos_5120 || 0),
              servicios_5135: Number(expRow.servicios_5135 || 0),
              honorarios_5110: Number(expRow.honorarios_5110 || 0),
              nomina_5105: Number(expRow.nomina_5105 || 0),
              otros: Number(expRow.otros_gastos || 0),
            },
          },
          payroll: { draftCount: Number(prRow.draft_count || 0), postedCount: Number(prRow.posted_count || 0), postedAmount: Number(prRow.posted_amount || 0), pendingCount: Number(prRow.pending_count || 0), pendingAmount: Number(prRow.pending_amount || 0) },
          treasuryTransfers: { postedCount: Number(trRow.posted_count || 0), postedAmount: Number(trRow.posted_amount || 0), pendingCount: Number(trRow.pending_count || 0), pendingAmount: Number(trRow.pending_amount || 0) },
          supportDocuments: { postedCount: Number(dsRow.posted_count || 0), postedAmount: Number(dsRow.posted_amount || 0), pendingCount: Number(dsRow.pending_count || 0), pendingAmount: Number(dsRow.pending_amount || 0) },
          purchaseOrders: { postedCount: Number(poRow.posted_count || 0), postedAmount: Number(poRow.posted_amount || 0), pendingCount: Number(poRow.pending_count || 0), pendingAmount: Number(poRow.pending_amount || 0) },
          labJobs: { postedCount: Number(labRow.posted_count || 0), postedAmount: Number(labRow.posted_amount || 0), pendingCount: Number(labRow.pending_count || 0), pendingAmount: Number(labRow.pending_amount || 0) },
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/clients/:clientId/accounting/period-locks', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('period_locks', 'Cierres y Bloqueos de Períodos (Plan Escala)'), async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const reqUser = (req as any).user;
      if (!isFinanceWriteRole(reqUser)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden cerrar o reabrir períodos.' });
      }

      const { period_month_year, action, notes } = req.body;
      if (!period_month_year || !/^\d{4}-\d{2}$/.test(String(period_month_year))) {
        return res.status(400).json({ success: false, error: 'El período debe tener formato YYYY-MM.' });
      }

      const isClosing = action !== 'reopen';
      const userName = reqUser?.full_name || reqUser?.name || reqUser?.username || 'admin';

      const resUpsert = await pool.query(
        `INSERT INTO accounting_period_locks (client_id, period_month_year, is_locked, locked_by, locked_at, notes)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, $5)
         ON CONFLICT (client_id, period_month_year) DO UPDATE SET
           is_locked = EXCLUDED.is_locked,
           locked_by = EXCLUDED.locked_by,
           locked_at = CASE WHEN EXCLUDED.is_locked THEN CURRENT_TIMESTAMP ELSE accounting_period_locks.locked_at END,
           notes = COALESCE(EXCLUDED.notes, accounting_period_locks.notes)
         RETURNING *`,
        [clientId, period_month_year, isClosing, userName, notes || null]
      );

      await logReqAudit(
        req,
        clientId,
        isClosing ? 'CERRAR_PERIODO_CONTABLE' : 'REABRIR_PERIODO_CONTABLE',
        'Contabilidad',
        `Período ${period_month_year} ${isClosing ? 'cerrado' : 'reabierto'} por ${userName}.`,
        { period_month_year, is_locked: isClosing, notes },
        'accounting_period_lock',
        String(period_month_year)
      );

      res.json({ success: true, lock: resUpsert.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 3. TRASLADOS DE TESORERÍA (CAJA -> BANCO, B12)
  // ==========================================
  app.get('/api/clients/:clientId/treasury-transfers', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const month = req.query.month ? parseInt(req.query.month as string, 10) : null;
      const year = req.query.year ? parseInt(req.query.year as string, 10) : null;
      const shiftId = typeof req.query.shiftId === 'string' ? req.query.shiftId.trim() : '';

      const conds: string[] = [`t.client_id = $1`];
      const params: any[] = [clientId];

      if (month && year) {
        const ym = `${year}-${String(month).padStart(2, '0')}`;
        params.push(ym);
        conds.push(`TO_CHAR(t.transfer_date, 'YYYY-MM') = $${params.length}`);
      }
      if (shiftId) {
        params.push(shiftId);
        conds.push(`t.shift_id = $${params.length}`);
      }

      const result = await pool.query(
        `SELECT t.*,
                t.reference_number as reference,
                t.created_by_user_name as created_by,
                t.destination_bank_account_id as bank_account_id,
                b.bank_name, b.account_type, b.account_number, b.puc_code as bank_puc_code
         FROM treasury_transfers t
         LEFT JOIN business_bank_accounts b ON b.id = t.destination_bank_account_id
         WHERE ${conds.join(' AND ')}
         ORDER BY t.transfer_date DESC, t.created_at DESC`,
        params
      );

      res.json({ success: true, transfers: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/clients/:clientId/treasury-transfers', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const {
        amount,
        bank_account_id,
        source_bank_account_id,
        transfer_type,
        cash_target_puc,
        transfer_date,
        reference,
        notes,
        shift_id,
      } = req.body;
      const parsedAmount = parseFloat(amount);
      const flowType = ['caja_a_banco', 'banco_a_banco', 'banco_a_caja'].includes(String(transfer_type || ''))
        ? String(transfer_type)
        : 'caja_a_banco';

      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        return res.status(400).json({ success: false, error: 'El monto debe ser positivo y mayor a cero.' });
      }

      const effDate = transfer_date && /^\d{4}-\d{2}-\d{2}/.test(String(transfer_date))
        ? String(transfer_date).slice(0, 10)
        : getTenantLocalDateStr('America/Bogota');
      const periodMY = effDate.substring(0, 7);

      if (await isPeriodLocked(clientId, periodMY)) {
        return res.status(409).json({ success: false, error: `El período contable ${periodMY} está cerrado.` });
      }

      const resolveBank = async (id: string, roleLabel: string) => {
        const bRes = await pool.query(
          `SELECT * FROM business_bank_accounts WHERE id = $1 AND client_id = $2 AND is_active = true`,
          [id, clientId]
        );
        if (bRes.rows.length === 0) throw new Error(`Cuenta bancaria ${roleLabel} no encontrada.`);
        const b = bRes.rows[0];
        const bPuc =
          b.puc_code ||
          (await ensureBankSubaccountForBank({
            clientId,
            bankAccountId: b.id,
            bankName: b.bank_name,
            accountType: b.account_type,
            accountNumber: b.account_number,
          }));
        if (!b.puc_code) {
          await pool.query(`UPDATE business_bank_accounts SET puc_code = $1 WHERE id = $2`, [bPuc, b.id]);
        }
        return { bank: b, puc: bPuc };
      };

      let sourceTypeDb = 'caja_general';
      let sourcePuc = '110505';
      let sourceBankIdDb: string | null = null;
      let destBankIdDb: string | null = null;
      let destPuc = '112005';
      let destinationLabel = '';
      let description = '';
      let debitNote = '';
      let creditNote = '';
      let effectiveShiftId: string | null = null;

      if (flowType === 'caja_a_banco') {
        if (!bank_account_id) {
          return res.status(400).json({ success: false, error: 'Cuenta bancaria destino es obligatoria.' });
        }
        const dest = await resolveBank(String(bank_account_id), 'destino');
        sourceTypeDb = 'caja_a_banco';
        sourcePuc = '110505';
        destBankIdDb = dest.bank.id;
        destPuc = dest.puc;
        destinationLabel = `${dest.bank.bank_name} (${dest.bank.account_number})`;
        description = `Consignación / Traslado a ${destinationLabel}${reference ? ` Ref: ${reference}` : ''}`;
        debitNote = 'Ingreso traslado desde Caja General';
        creditNote = 'Salida efectivo consignado a banco';

        effectiveShiftId = shift_id || null;
        if (!effectiveShiftId) {
          const openShift = await pool.query(
            `SELECT id FROM cash_shifts WHERE client_id = $1 AND status = 'open' ORDER BY start_time DESC LIMIT 1`,
            [clientId]
          );
          if (openShift.rows.length > 0) effectiveShiftId = openShift.rows[0].id;
        }
      } else if (flowType === 'banco_a_banco') {
        if (!source_bank_account_id || !bank_account_id) {
          return res.status(400).json({ success: false, error: 'Debes seleccionar cuenta bancaria origen y destino.' });
        }
        if (String(source_bank_account_id) === String(bank_account_id)) {
          return res.status(400).json({ success: false, error: 'La cuenta origen y destino no pueden ser la misma.' });
        }
        const src = await resolveBank(String(source_bank_account_id), 'origen');
        const dest = await resolveBank(String(bank_account_id), 'destino');
        sourceTypeDb = 'banco_a_banco';
        sourceBankIdDb = src.bank.id;
        sourcePuc = src.puc;
        destBankIdDb = dest.bank.id;
        destPuc = dest.puc;
        destinationLabel = `${dest.bank.bank_name} (${dest.bank.account_number})`;
        description = `Transferencia ${src.bank.bank_name} → ${destinationLabel}${reference ? ` Ref: ${reference}` : ''}`;
        debitNote = `Ingreso transferencia desde ${src.bank.bank_name}`;
        creditNote = `Salida transferencia hacia ${dest.bank.bank_name}`;
      } else {
        // banco_a_caja
        if (!source_bank_account_id) {
          return res.status(400).json({ success: false, error: 'Debes seleccionar la cuenta bancaria origen.' });
        }
        const src = await resolveBank(String(source_bank_account_id), 'origen');
        const targetCash = cash_target_puc === '110510' ? '110510' : '110505';
        sourceTypeDb = 'banco_a_caja';
        sourceBankIdDb = src.bank.id;
        sourcePuc = src.puc;
        destBankIdDb = null;
        destPuc = targetCash;
        destinationLabel = targetCash === '110510' ? 'Caja Menor (110510)' : 'Caja General (110505)';
        description = `Retiro Bancario ${src.bank.bank_name} → ${destinationLabel}${reference ? ` Ref: ${reference}` : ''}`;
        debitNote = `Ingreso efectivo a ${destinationLabel}`;
        creditNote = `Retiro desde ${src.bank.bank_name}`;
      }

      const reqUser = (req as any).user;
      const createdById = String(reqUser?.userId || reqUser?.employeeId || reqUser?.id || '').slice(0, 100) || null;
      const createdBy = reqUser?.full_name || reqUser?.name || reqUser?.username || 'Cajero/Admin';

      const ins = await pool.query(
        `INSERT INTO treasury_transfers (
           client_id, transfer_date, period_month_year, source_type, source_puc_code,
           source_bank_account_id, destination_bank_account_id, destination_puc_code, destination_label,
           amount, reference_number, notes, shift_id, status,
           created_by_user_id, created_by_user_name
         ) VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'active', $14, $15)
         RETURNING *, reference_number as reference, destination_bank_account_id as bank_account_id, created_by_user_name as created_by`,
        [
          clientId, effDate, periodMY, sourceTypeDb, sourcePuc,
          sourceBankIdDb, destBankIdDb, destPuc, destinationLabel,
          parsedAmount, reference || null, notes || null, effectiveShiftId, createdById, createdBy
        ]
      );
      const transfer = ins.rows[0];

      if (flowType === 'caja_a_banco' && effectiveShiftId) {
        await pool.query(
          `UPDATE cash_shifts SET cash_transfers = COALESCE(cash_transfers, 0) + $1 WHERE id = $2 AND client_id = $3`,
          [parsedAmount, effectiveShiftId, clientId]
        );
      }

      const entry = await createJournalEntry({
        clientId,
        entryDate: effDate,
        sourceType: 'treasury_transfer',
        sourceId: transfer.id,
        description,
        createdBy,
        lines: [
          { puc_code: destPuc, line_notes: debitNote, debit: parsedAmount, credit: 0 },
          { puc_code: sourcePuc, line_notes: creditNote, debit: 0, credit: parsedAmount },
        ],
      });

      const entryId = entry?.id || null;
      if (entryId) {
        await pool.query(`UPDATE treasury_transfers SET accounting_entry_id = $1 WHERE id = $2`, [entryId, transfer.id]);
      }

      await logReqAudit(
        req,
        clientId,
        'TRASLADO_TESORERIA',
        'Contabilidad',
        `${description} por $${parsedAmount.toLocaleString('es-CO')} COP.`,
        { amount: parsedAmount, flowType, sourcePuc, destPuc, sourceBankIdDb, destBankIdDb, effectiveShiftId },
        'treasury_transfer',
        transfer.id
      );

      res.json({ success: true, transfer: { ...transfer, accounting_entry_id: entryId, bank_name: destinationLabel } });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/clients/:clientId/treasury-transfers/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const id = String(req.params.id);
      const reqUser = (req as any).user;
      if (!isFinanceWriteRole(reqUser)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden anular consignaciones.' });
      }

      const reason = String(req.body?.reason || req.query?.reason || '').trim();
      if (reason.length < 5) {
        return res.status(400).json({ success: false, error: 'Debes indicar un motivo de anulación (mínimo 5 caracteres).' });
      }

      const exRes = await pool.query(`SELECT *, TO_CHAR(transfer_date, 'YYYY-MM') as ym FROM treasury_transfers WHERE id = $1 AND client_id = $2`, [id, clientId]);
      if (exRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Traslado no encontrado.' });
      }
      const tr = exRes.rows[0];
      if (tr.status === 'annulled') {
        return res.status(400).json({ success: false, error: 'Este traslado ya fue anulado.' });
      }
      if (await isPeriodLocked(clientId, tr.ym)) {
        return res.status(409).json({ success: false, error: `El período ${tr.ym} está cerrado.` });
      }

      const userName = reqUser?.full_name || reqUser?.name || reqUser?.username || 'admin';
      await pool.query(
        `UPDATE treasury_transfers
         SET status = 'annulled',
             annulled_reason = $2,
             annulled_by = $3,
             annulled_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [id, reason, userName]
      );

      if (tr.shift_id) {
        await pool.query(
          `UPDATE cash_shifts SET cash_transfers = GREATEST(0, COALESCE(cash_transfers, 0) - $1) WHERE id = $2 AND client_id = $3`,
          [parseFloat(tr.amount || '0'), tr.shift_id, clientId]
        );
      }

      await reverseEntryForSource({ clientId, sourceType: 'treasury_transfer', sourceId: id, reason, createdBy: userName });
      await logReqAudit(req, clientId, 'ANULAR_TRASLADO_TESORERIA', 'Contabilidad', `Traslado $${parseFloat(tr.amount).toLocaleString('es-CO')} anulado: ${reason}`, { reason }, 'treasury_transfer', id);

      res.json({ success: true, message: 'Consignación anulada y revertida en contabilidad.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 4. DOCUMENTOS SOPORTE (RES. 000167 — TABLA DEDICADA)
  // ==========================================
  app.get('/api/clients/:clientId/support-documents', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const month = req.query.month ? parseInt(req.query.month as string, 10) : null;
      const year = req.query.year ? parseInt(req.query.year as string, 10) : null;

      const conds: string[] = [`client_id = $1`];
      const params: any[] = [clientId];
      if (month && year) {
        params.push(`${year}-${String(month).padStart(2, '0')}`);
        conds.push(`TO_CHAR(issue_date, 'YYYY-MM') = $${params.length}`);
      }

      const result = await pool.query(
        `SELECT *,
                provider_doc_type as provider_document_type,
                provider_doc_number as provider_document,
                subtotal_amount as subtotal,
                COALESCE(NULLIF(total_amount, 0), net_payable_amount) as total_amount,
                COALESCE(NULLIF(dian_status, ''), CASE WHEN status IN ('accepted', 'sandbox', 'rejected') THEN status ELSE 'pending' END) as dian_status
         FROM support_documents
         WHERE ${conds.join(' AND ')}
         ORDER BY issue_date DESC, created_at DESC`,
        params
      );
      res.json({ success: true, documents: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/clients/:clientId/support-documents', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const {
        supplier_id, provider_name, provider_document_type, provider_document, provider_dv,
        provider_phone, provider_email, provider_address, municipality_code,
        concept, description, issue_date, puc_code,
        subtotal, withholding_rate, withholding_amount, ica_rate, ica_amount,
        payment_method, bank_account_id
      } = req.body;

      const parsedSubtotal = parseFloat(subtotal);
      if (!provider_name || !provider_document || !concept || isNaN(parsedSubtotal) || parsedSubtotal <= 0) {
        return res.status(400).json({ success: false, error: 'Nombre/documento del proveedor, concepto y subtotal mayor a cero son obligatorios.' });
      }

      const effDate = issue_date && /^\d{4}-\d{2}-\d{2}/.test(String(issue_date))
        ? String(issue_date).slice(0, 10)
        : getTenantLocalDateStr('America/Bogota');
      const periodMY = effDate.substring(0, 7);

      if (await isPeriodLocked(clientId, periodMY)) {
        return res.status(409).json({ success: false, error: `El período contable ${periodMY} está cerrado.` });
      }

      const wRate = parseFloat(withholding_rate || '0') || 0;
      const wAmt = withholding_amount !== undefined && withholding_amount !== null && withholding_amount !== ''
        ? Math.max(0, parseFloat(withholding_amount) || 0)
        : Math.round(parsedSubtotal * (wRate / 100));
      const iRate = parseFloat(ica_rate || '0') || 0;
      const iAmt = ica_amount !== undefined && ica_amount !== null && ica_amount !== ''
        ? Math.max(0, parseFloat(ica_amount) || 0)
        : Math.round(parsedSubtotal * (iRate / 1000));
      const totalAmount = Math.max(0, parsedSubtotal - wAmt - iAmt);

      const maxRes = await pool.query(`
        SELECT COALESCE(MAX(num), 0)::int as max_num FROM (
          SELECT NULLIF(regexp_replace(document_number, '[^0-9]', '', 'g'), '')::int as num
          FROM support_documents WHERE client_id = $1
          UNION ALL
          SELECT NULLIF(regexp_replace(invoice_number, '[^0-9]', '', 'g'), '')::int as num
          FROM invoices WHERE client_id = $1 AND invoice_number LIKE 'DS-%'
        ) t
      `, [clientId]);
      const nextNum = (maxRes.rows[0]?.max_num || 0) + 1;
      const documentNumber = `DS-${String(nextNum).padStart(4, '0')}`;

      const reqUser = (req as any).user;
      const createdBy = reqUser?.full_name || reqUser?.name || reqUser?.username || 'admin';
      const resolvedPuc = puc_code || '511030';
      const cleanPayMethod = (payment_method || 'contado').toLowerCase().trim();
      const isPayableCredit = cleanPayMethod === 'credito' || cleanPayMethod === 'por_pagar';
      const initialPaymentStatus = isPayableCredit ? 'por_pagar' : 'pagado';
      const initialPaidAmount = isPayableCredit ? 0 : totalAmount;
      const dianConcept = resolvedPuc.startsWith('6135') ? '5007' : resolvedPuc.startsWith('5135') || resolvedPuc.startsWith('5145') || resolvedPuc.startsWith('5195') ? '5004' : '5002';

      const ins = await pool.query(
        `INSERT INTO support_documents (
           client_id, document_number, supplier_id, provider_name, provider_doc_type, provider_doc_number, provider_dv,
           provider_phone, provider_email, provider_address, municipality_code,
           concept, description, issue_date, puc_code, dian_concept_code,
           subtotal_amount, withholding_rate, withholding_amount, ica_rate, ica_amount,
           net_payable_amount, total_amount, payment_method, bank_account_id,
           payment_status, paid_amount, paid_at,
           status, dian_status, created_by
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, $11,
           $12, $13, $14::date, $15, $16,
           $17, $18, $19, $20, $21,
           $22, $22, $23, $24,
           $25, $26, CASE WHEN $25 = 'pagado' THEN CURRENT_TIMESTAMP ELSE NULL END,
           'registered', 'pending', $27
         ) RETURNING *,
             provider_doc_type as provider_document_type,
             provider_doc_number as provider_document,
             subtotal_amount as subtotal,
             total_amount,
             dian_status`,
        [
          clientId, documentNumber, supplier_id || null, String(provider_name).trim(),
          provider_document_type || 'CC', String(provider_document).trim(), provider_dv || null,
          provider_phone || null, provider_email || null, provider_address || null, municipality_code || '11001',
          String(concept).trim(), description || null, effDate, resolvedPuc, dianConcept,
          parsedSubtotal, wRate, wAmt, iRate, iAmt,
          totalAmount, cleanPayMethod, bank_account_id || null,
          initialPaymentStatus, initialPaidAmount, createdBy
        ]
      );
      const doc = ins.rows[0];

      let creditAccount = isPayableCredit
        ? (resolvedPuc.startsWith('5110') ? '233525' : resolvedPuc.startsWith('5120') ? '233540' : resolvedPuc.startsWith('5135') ? '233550' : '233595')
        : '110505';
      if (cleanPayMethod === 'transferencia' && bank_account_id) {
        const bRes = await pool.query(`SELECT puc_code FROM business_bank_accounts WHERE id = $1 AND client_id = $2`, [bank_account_id, clientId]);
        creditAccount = bRes.rows[0]?.puc_code || '111005';
      } else if (cleanPayMethod === 'transferencia') {
        creditAccount = '111005';
      }

      const cleanDocNum = String(provider_document).trim();
      const cleanName = String(provider_name).trim();
      const cleanDocType = provider_document_type || 'CC';
      const withholdingPuc = resolvedPuc.startsWith('5110')
        ? '236515'
        : resolvedPuc.startsWith('5135') || resolvedPuc.startsWith('5145')
          ? '236525'
          : resolvedPuc.startsWith('5120')
            ? '236530'
            : '236540';

      const lines: JournalLineInput[] = [
        {
          puc_code: resolvedPuc,
          line_notes: `Documento Soporte ${documentNumber}: ${concept}`,
          debit: parsedSubtotal,
          credit: 0,
          third_party_doc_type: cleanDocType,
          third_party_doc_number: cleanDocNum,
          third_party_name: cleanName,
          base_amount: parsedSubtotal,
        },
      ];
      if (wAmt > 0) {
        lines.push({
          puc_code: withholdingPuc,
          line_notes: `Retefuente ${wRate}% DS ${documentNumber}`,
          debit: 0,
          credit: wAmt,
          third_party_doc_type: cleanDocType,
          third_party_doc_number: cleanDocNum,
          third_party_name: cleanName,
          base_amount: parsedSubtotal,
        });
      }
      if (iAmt > 0) {
        lines.push({
          puc_code: '236805',
          line_notes: `ReteICA ${iRate}x1000 DS ${documentNumber}`,
          debit: 0,
          credit: iAmt,
          third_party_doc_type: cleanDocType,
          third_party_doc_number: cleanDocNum,
          third_party_name: cleanName,
          base_amount: parsedSubtotal,
        });
      }
      if (totalAmount > 0) {
        lines.push({
          puc_code: creditAccount,
          line_notes: `Neto a pagar DS ${documentNumber}`,
          debit: 0,
          credit: totalAmount,
          third_party_doc_type: cleanDocType,
          third_party_doc_number: cleanDocNum,
          third_party_name: cleanName,
        });
      }

      const entry = await createJournalEntry({
        clientId,
        entryDate: effDate,
        sourceType: 'support_document',
        sourceId: doc.id,
        description: `Documento Soporte ${documentNumber} - ${cleanName}`,
        createdBy,
        lines,
      });

      const entryId = entry?.id || null;
      if (entryId) {
        await pool.query(`UPDATE support_documents SET accounting_entry_id = $1 WHERE id = $2`, [entryId, doc.id]);
      }

      await logReqAudit(
        req,
        clientId,
        'CREAR_DOCUMENTO_SOPORTE',
        'Contabilidad',
        `Documento Soporte ${documentNumber} creado para ${cleanName} (${cleanDocNum}) por subtotal $${parsedSubtotal.toLocaleString('es-CO')} COP.`,
        { documentNumber, parsedSubtotal, wAmt, iAmt, totalAmount },
        'support_document',
        doc.id
      );

      res.json({ success: true, document: { ...doc, accounting_entry_id: entryId } });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/clients/:clientId/support-documents/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const id = String(req.params.id);
      const reqUser = (req as any).user;
      if (!isFinanceWriteRole(reqUser)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden anular documentos soporte.' });
      }

      const reason = String(req.body?.reason || req.query?.reason || '').trim();
      if (reason.length < 5) {
        return res.status(400).json({ success: false, error: 'Debes indicar el motivo de anulación (mínimo 5 caracteres).' });
      }

      const exRes = await pool.query(`SELECT *, TO_CHAR(issue_date, 'YYYY-MM') as ym FROM support_documents WHERE id = $1 AND client_id = $2`, [id, clientId]);
      if (exRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Documento Soporte no encontrado.' });
      }
      const doc = exRes.rows[0];
      if (doc.status === 'annulled') {
        return res.status(400).json({ success: false, error: 'Este Documento Soporte ya fue anulado.' });
      }
      if (doc.dian_status === 'accepted' || (Boolean(doc.cuds) && doc.dian_status !== 'sandbox')) {
        return res.status(409).json({
          success: false,
          error: 'No se puede anular/borrar localmente un Documento Soporte aceptado ante la DIAN (CUDS). Debes emitir una Nota de Ajuste electrónica al Documento Soporte.',
        });
      }
      if (Number(doc.paid_amount || 0) > 0 && String(doc.payment_method || '').toLowerCase().includes('por_pagar')) {
        return res.status(409).json({
          success: false,
          error: 'No se puede anular un Documento Soporte con abonos o pagos CxP aplicados. Revierte primero el pago en Tesorería.',
        });
      }
      if (await isPeriodLocked(clientId, doc.ym)) {
        return res.status(409).json({ success: false, error: `El período ${doc.ym} está cerrado.` });
      }

      await pool.query(`UPDATE support_documents SET status = 'annulled' WHERE id = $1`, [id]);
      const userName = reqUser?.full_name || reqUser?.name || reqUser?.username || 'admin';
      await reverseEntryForSource({ clientId, sourceType: 'support_document', sourceId: id, reason, createdBy: userName });
      await logReqAudit(req, clientId, 'ANULAR_DOCUMENTO_SOPORTE', 'Contabilidad', `Documento Soporte ${doc.document_number} anulado: ${reason}`, { reason }, 'support_document', id);

      res.json({ success: true, message: 'Documento Soporte anulado y revertido contablemente.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Transmitir Documento Soporte (CUDS) ante DIAN vía Factus
  app.post(
    '/api/clients/:clientId/support-documents/:id/transmit',
    authenticateToken as any,
    authorizeClientAccess as any,
    requirePlanFeature('support_documents_dian', 'Transmisión CUDS DIAN'),
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const id = String(req.params.id);
        const result = await transmitSupportDocumentToDian({
          clientId,
          docId: id,
          actorUser: (req as any).user,
        });
        if (!result.success) {
          return res.status(result.statusCode || 400).json(result);
        }

        await logReqAudit(
          req,
          clientId,
          'TRANSMITIR_DOCUMENTO_SOPORTE_CUDS',
          'Contabilidad',
          `Documento Soporte ${result.documentNumber || id} transmitido a DIAN vía Factus (${result.dianStatus}). CUDS: ${result.cuds || 'N/A'}.`,
          { documentNumber: result.documentNumber, cuds: result.cuds, nextStatus: result.dianStatus, fiscalClientId: result.fiscalClientId },
          'support_document',
          id
        );

        res.json(result);
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );
}
