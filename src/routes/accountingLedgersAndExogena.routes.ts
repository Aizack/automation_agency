import { Express, Request, Response } from 'express';
import { pool } from '../database/postgres';
import { authenticateToken, authorizeClientAccess } from '../middlewares/authMiddleware';
import { requirePlanFeature } from '../middlewares/planFeatureMiddleware';
import { logReqAudit } from '../services/auditService';
import { isFinanceWriteRole } from '../config/rolePermissions';
import { getTenantLocalDateStr, getTenantLocalYearMonth } from '../utils/dateTime';
import { COLOMBIA_PAYROLL_2026 } from '../config/colombiaPayrollConstants';
import {
  createJournalEntry,
  isPeriodLocked,
  JournalLineInput,
} from '../services/accountingService';
import {
  backfillAccountingEntriesForClient,
  recordGatewaySettlementEntry,
  recordLoanPaymentEntry,
  recordPayablePaymentEntry,
} from '../services/accountingAutomationService';

/**
 * Rutas modulares Fase 2 Contable:
 * - Libro Diario y Comprobantes Contables Manuales (/entries, /reverse)
 * - Libro Auxiliar (/ledger), P&G Contable (/income-statement), Balance General (/balance-sheet)
 * - Backfill Histórico (/backfill), Conciliación Pasarelas 1115 (/gateway-settlements, /reconcile)
 * - Conciliación Fiscal y Exógena DIAN Formatos 1001–1009 (/exogena, /conciliacion-fiscal)
 */
export function registerAccountingLedgersAndExogenaRoutes(app: Express) {
  // 1. LISTAR ASIENTOS DEL LIBRO DIARIO
  app.get('/api/clients/:clientId/accounting/entries', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('accounting_full_puc_diario', 'Libro Diario & PUC Completo (Plan Escala)'), async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const month = req.query.month ? parseInt(req.query.month as string, 10) : null;
      const year = req.query.year ? parseInt(req.query.year as string, 10) : null;
      const sourceType = typeof req.query.sourceType === 'string' ? req.query.sourceType.trim() : '';
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const limit = Math.min(300, parseInt(req.query.limit as string, 10) || 120);

      const conds: string[] = [`ae.client_id = $1`];
      const params: any[] = [clientId];

      if (month && year) {
        params.push(`${year}-${String(month).padStart(2, '0')}`);
        conds.push(`ae.period_month_year = $${params.length}`);
      } else if (year) {
        params.push(`${year}-%`);
        conds.push(`ae.period_month_year LIKE $${params.length}`);
      }
      if (sourceType && sourceType !== 'all') {
        params.push(sourceType);
        conds.push(`ae.source_type = $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        conds.push(`(LOWER(ae.entry_number) LIKE $${params.length} OR LOWER(ae.description) LIKE $${params.length})`);
      }
      params.push(limit);

      const resEntries = await pool.query(
        `SELECT ae.*,
                COALESCE(
                  json_agg(
                    json_build_object(
                      'id', l.id,
                      'puc_code', l.puc_code,
                      'account_name', l.account_name,
                      'third_party_name', l.third_party_name,
                      'third_party_doc_type', l.third_party_doc_type,
                      'third_party_doc_number', l.third_party_doc_number,
                      'base_amount', l.base_amount,
                      'tax_amount', l.tax_amount,
                      'debit', l.debit,
                      'credit', l.credit,
                      'is_reconciled', l.is_reconciled,
                      'line_notes', l.line_notes
                    ) ORDER BY l.debit DESC, l.puc_code ASC
                  ) FILTER (WHERE l.id IS NOT NULL),
                  '[]'
                ) as lines
         FROM accounting_entries ae
         LEFT JOIN accounting_entry_lines l ON ae.id = l.entry_id
         WHERE ${conds.join(' AND ')}
         GROUP BY ae.id
         ORDER BY ae.entry_date DESC, ae.created_at DESC
         LIMIT $${params.length}`,
        params
      );

      res.json({ success: true, entries: resEntries.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2. CREAR COMPROBANTE CONTABLE MANUAL
  app.post('/api/clients/:clientId/accounting/entries', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('accounting_full_puc_diario', 'Comprobantes Contables Manuales (Plan Escala)'), async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const reqUser = (req as any).user;
      if (!isFinanceWriteRole(reqUser)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden emitir comprobantes manuales.' });
      }

      const { entry_date, description, cost_center_id, lines } = req.body;
      if (!description || !Array.isArray(lines) || lines.length < 2) {
        return res.status(400).json({ success: false, error: 'Descripción y mínimo 2 líneas contables (partida doble) son requeridas.' });
      }

      const effDate = entry_date && /^\d{4}-\d{2}-\d{2}/.test(String(entry_date))
        ? String(entry_date).slice(0, 10)
        : getTenantLocalDateStr('America/Bogota');

      const parsedLines: JournalLineInput[] = lines.map((l: any) => ({
        puc_code: String(l.puc_code || '').trim(),
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        cost_center_id: l.cost_center_id || cost_center_id || clientId,
        third_party_name: l.third_party_name || null,
        third_party_doc_type: l.third_party_doc_type || null,
        third_party_doc_number: l.third_party_doc_number || null,
        base_amount: Number(l.base_amount || 0),
        tax_amount: Number(l.tax_amount || 0),
        line_notes: l.line_notes || null,
      }));

      const userName = reqUser?.full_name || reqUser?.name || reqUser?.username || 'Contador';
      const entry = await createJournalEntry({
        clientId,
        costCenterId: cost_center_id || clientId,
        entryDate: effDate,
        sourceType: 'manual',
        sourceId: null,
        description: String(description).trim(),
        createdBy: userName,
        lines: parsedLines,
        skipIfExists: false,
      });

      await logReqAudit(req, clientId, 'CREAR_COMPROBANTE_MANUAL', 'Contabilidad', `Comprobante ${entry.entry_number}: ${description}`, { entryId: entry.id }, 'accounting_entry', entry.id);
      res.json({ success: true, entry });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // 3. REVERTIR ASIENTO POR ID (CON CONTRASIENTO AUDITADO)
  app.post('/api/clients/:clientId/accounting/entries/:entryId/reverse', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('accounting_full_puc_diario', 'Reversión de Asientos Contables (Plan Escala)'), async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const entryId = String(req.params.entryId);
      const reqUser = (req as any).user;
      if (!isFinanceWriteRole(reqUser)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden revertir asientos.' });
      }

      const reason = String(req.body?.reason || '').trim();
      if (reason.length < 5) {
        return res.status(400).json({ success: false, error: 'Debes indicar un motivo de reversión (mínimo 5 caracteres).' });
      }

      const origRes = await pool.query(`SELECT * FROM accounting_entries WHERE id = $1 AND client_id = $2`, [entryId, clientId]);
      if (origRes.rows.length === 0) return res.status(404).json({ success: false, error: 'Asiento contable no encontrado.' });
      const orig = origRes.rows[0];
      if (orig.status === 'reversed') return res.status(400).json({ success: false, error: 'Este asiento ya fue revertido previamente.' });

      const today = getTenantLocalDateStr('America/Bogota');
      if (await isPeriodLocked(clientId, today.slice(0, 7))) {
        return res.status(409).json({ success: false, error: `El período vigente ${today.slice(0, 7)} está cerrado.` });
      }

      if (orig.source_type === 'credit_note') {
        return res.status(409).json({
          success: false,
          error: 'Las Notas Crédito no se pueden revertir directamente en contabilidad porque modifican inventario, cuotas de cartera y registro fiscal. Gestiona el ajuste desde Facturación / Cartera.',
        });
      }
      if (orig.source_type === 'payable_payment' && !orig.reference_doc_type) {
        return res.status(409).json({
          success: false,
          error: 'Este pago CxP histórico no tiene enlace directo al gasto u orden origen; ajusta manualmente verificando el saldo pendiente de CxP.',
        });
      }

      const linesRes = await pool.query(`SELECT * FROM accounting_entry_lines WHERE entry_id = $1`, [entryId]);
      const reversedLines: JournalLineInput[] = linesRes.rows.map((l: any) => ({
        puc_code: l.puc_code,
        debit: Number(l.credit || 0),
        credit: Number(l.debit || 0),
        cost_center_id: l.cost_center_id,
        third_party_name: l.third_party_name,
        third_party_doc_type: l.third_party_doc_type,
        third_party_doc_number: l.third_party_doc_number,
        base_amount: Number(l.base_amount || 0),
        tax_amount: Number(l.tax_amount || 0),
        line_notes: `Reversión (${reason}): ${l.line_notes || ''}`.trim(),
      }));

      const userName = reqUser?.full_name || reqUser?.name || reqUser?.username || 'Contador';
      const revEntry = await createJournalEntry({
        clientId,
        costCenterId: orig.cost_center_id,
        entryDate: today,
        sourceType: `${orig.source_type}_reversal`,
        sourceId: null,
        referenceDocType: orig.reference_doc_type || null,
        referenceDocId: orig.reference_doc_id || null,
        description: `Reversión de ${orig.entry_number} (${reason})`,
        createdBy: userName,
        lines: reversedLines,
        skipIfExists: false,
      });

      await pool.query(`UPDATE accounting_entries SET status = 'reversed', reversed_by_entry_id = $1 WHERE id = $2`, [revEntry.id, entryId]);

      if (orig.source_type === 'payable_payment' && orig.reference_doc_id) {
        const revAmount = Math.round(Number(orig.total_debit || 0) * 100) / 100;
        if (orig.reference_doc_type === 'expense') {
          await pool.query(
            `UPDATE monthly_fixed_expenses
             SET paid_amount = GREATEST(0, COALESCE(paid_amount, 0) - $3),
                 payment_status = CASE
                   WHEN GREATEST(0, COALESCE(paid_amount, 0) - $3) >= (GREATEST(0, COALESCE(amount, 0) - COALESCE(withholding_amount, 0)) - 1)
                     THEN 'pagado'
                   ELSE 'por_pagar'
                 END,
                 paid_at = CASE
                   WHEN GREATEST(0, COALESCE(paid_amount, 0) - $3) >= (GREATEST(0, COALESCE(amount, 0) - COALESCE(withholding_amount, 0)) - 1)
                     THEN paid_at
                   ELSE NULL
                 END
             WHERE id = $1 AND client_id = $2`,
            [orig.reference_doc_id, clientId, revAmount]
          );
        } else if (orig.reference_doc_type === 'purchase_order') {
          await pool.query(
            `UPDATE purchase_orders
             SET paid_amount = GREATEST(0, COALESCE(paid_amount, 0) - $3),
                 payment_status = CASE
                   WHEN GREATEST(0, COALESCE(paid_amount, 0) - $3) >= (GREATEST(0, COALESCE(total_amount, 0) - COALESCE(withholding_amount, 0)) - 1)
                     THEN 'pagado'
                   ELSE 'por_pagar'
                 END
             WHERE id = $1 AND client_id = $2`,
            [orig.reference_doc_id, clientId, revAmount]
          );
        }
      }
      await logReqAudit(req, clientId, 'REVERTIR_ASIENTO_CONTABLE', 'Contabilidad', `Asiento ${orig.entry_number} revertido por ${revEntry.entry_number}: ${reason}`, { origId: entryId, revId: revEntry.id }, 'accounting_entry', entryId);

      res.json({ success: true, reversalEntry: revEntry });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. LIBRO AUXILIAR POR CUENTA PUC / TERCERO
  app.get('/api/clients/:clientId/accounting/ledger', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const pucCode = String(req.query.pucCode || '').trim();
      const thirdPartyDoc = String(req.query.thirdPartyDoc || '').trim();
      const rawYear = String(req.query.year || '').trim().toLowerCase();
      const isAllYears = rawYear === 'all';
      const month = !isAllYears && req.query.month ? parseInt(req.query.month as string, 10) : null;
      const year = isAllYears ? null : (parseInt(rawYear, 10) || new Date().getFullYear());

      let dateFrom: string | null = isAllYears || !year ? null : `${year}-01-01`;
      let dateTo: string | null = isAllYears || !year ? null : `${year}-12-31`;
      if (month && year && !isAllYears) {
        const lastDay = new Date(year, month, 0).getDate();
        dateFrom = `${year}-${String(month).padStart(2, '0')}-01`;
        dateTo = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      }

      let nature = 'debito';
      let accountName = pucCode || 'Todas las cuentas';
      let openingBalance = 0;

      if (pucCode) {
        const accRes = await pool.query(`SELECT name, nature FROM accounting_accounts WHERE client_id = $1 AND puc_code = $2 LIMIT 1`, [clientId, pucCode]);
        if (accRes.rows.length > 0) {
          nature = accRes.rows[0].nature || 'debito';
          accountName = accRes.rows[0].name;
        }

        if (!isAllYears && dateFrom) {
          const openRes = await pool.query(
            `SELECT COALESCE(SUM(l.debit), 0)::numeric as deb, COALESCE(SUM(l.credit), 0)::numeric as cred
             FROM accounting_entry_lines l
             JOIN accounting_entries ae ON l.entry_id = ae.id
             WHERE ae.client_id = $1 AND ae.status = 'posted' AND ae.entry_date < $2::date AND l.puc_code LIKE $3`,
            [clientId, dateFrom, `${pucCode}%`]
          );
          const deb = Number(openRes.rows[0]?.deb || 0);
          const cred = Number(openRes.rows[0]?.cred || 0);
          openingBalance = nature === 'credito' ? (cred - deb) : (deb - cred);
        }
      }

      const conds: string[] = [`ae.client_id = $1`, `ae.status = 'posted'`];
      const params: any[] = [clientId];
      if (!isAllYears && dateFrom && dateTo) {
        params.push(dateFrom, dateTo);
        conds.push(`ae.entry_date >= $${params.length - 1}::date`, `ae.entry_date <= $${params.length}::date`);
      }
      if (pucCode) {
        params.push(`${pucCode}%`);
        conds.push(`l.puc_code LIKE $${params.length}`);
      }
      if (thirdPartyDoc) {
        params.push(`%${thirdPartyDoc}%`);
        conds.push(`(l.third_party_doc_number ILIKE $${params.length} OR l.third_party_name ILIKE $${params.length})`);
      }

      const movsRes = await pool.query(
        `SELECT l.*, ae.entry_number, ae.entry_date, ae.source_type, ae.reference_doc_type, ae.reference_doc_id, ae.description
         FROM accounting_entry_lines l
         JOIN accounting_entries ae ON l.entry_id = ae.id
         WHERE ${conds.join(' AND ')}
         ORDER BY ae.entry_date ASC, ae.created_at ASC
         LIMIT ${isAllYears ? 5000 : 500}`,
        params
      );

      let running = openingBalance;
      const movements = movsRes.rows.map((r) => {
        const d = Number(r.debit || 0);
        const c = Number(r.credit || 0);
        running += nature === 'credito' ? (c - d) : (d - c);
        return { ...r, running_balance: Math.round(running * 100) / 100 };
      });

      res.json({
        success: true,
        pucCode,
        accountName,
        nature,
        dateFrom,
        dateTo,
        openingBalance: Math.round(openingBalance * 100) / 100,
        closingBalance: Math.round(running * 100) / 100,
        movements,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 5. ESTADO DE RESULTADOS (P&G CONTABLE REAL CLASES 4, 6, 5)
  app.get('/api/clients/:clientId/accounting/income-statement', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const nowYm = getTenantLocalYearMonth('America/Bogota');
      const [curY, curM] = nowYm.split('-').map((n) => parseInt(n, 10));
      const year = parseInt(req.query.year as string, 10) || curY;
      const month = req.query.month ? parseInt(req.query.month as string, 10) : null;

      const conds = [`ae.client_id = $1`, `ae.status = 'posted'`];
      const params: any[] = [clientId];
      if (month) {
        params.push(`${year}-${String(month).padStart(2, '0')}`);
        conds.push(`ae.period_month_year = $${params.length}`);
      } else {
        params.push(`${year}-%`);
        conds.push(`ae.period_month_year LIKE $${params.length}`);
      }

      const resRows = await pool.query(
        `SELECT l.puc_code, MAX(l.account_name) as account_name,
                COALESCE(SUM(l.debit), 0)::numeric as total_debit,
                COALESCE(SUM(l.credit), 0)::numeric as total_credit
         FROM accounting_entry_lines l
         JOIN accounting_entries ae ON l.entry_id = ae.id
         WHERE ${conds.join(' AND ')}
           AND LEFT(l.puc_code, 1) IN ('4', '5', '6')
         GROUP BY l.puc_code
         ORDER BY l.puc_code ASC`,
        params
      );

      let operatingIncome = 0;
      let salesReturns = 0;
      let nonOperatingIncome = 0;
      let costOfSales = 0;
      let adminExpenses = 0;
      let salesExpenses = 0;
      let financialExpenses = 0;

      const lines = resRows.rows.map((r) => {
        const code = String(r.puc_code);
        const deb = Number(r.total_debit || 0);
        const cred = Number(r.total_credit || 0);
        const net = code.startsWith('4') ? (cred - deb) : (deb - cred);

        if (code.startsWith('4175')) salesReturns += deb - cred;
        else if (code.startsWith('41')) operatingIncome += cred - deb;
        else if (code.startsWith('42')) nonOperatingIncome += cred - deb;
        else if (code.startsWith('6')) costOfSales += deb - cred;
        else if (code.startsWith('51')) adminExpenses += deb - cred;
        else if (code.startsWith('52')) salesExpenses += deb - cred;
        else if (code.startsWith('53')) financialExpenses += deb - cred;

        return { puc_code: code, account_name: r.account_name, net_balance: Math.round(net * 100) / 100 };
      });

      const netOperatingRevenue = Math.round((operatingIncome - salesReturns) * 100) / 100;
      const grossProfit = Math.round((netOperatingRevenue - costOfSales) * 100) / 100;
      const totalOpExpenses = Math.round((adminExpenses + salesExpenses) * 100) / 100;
      const operatingProfit = Math.round((grossProfit - totalOpExpenses) * 100) / 100;
      const netIncomeBeforeTaxes = Math.round((operatingProfit + nonOperatingIncome - financialExpenses) * 100) / 100;

      res.json({
        success: true,
        period: month ? `${year}-${String(month).padStart(2, '0')}` : `${year}`,
        summary: {
          operatingIncome: Math.round(operatingIncome * 100) / 100,
          salesReturns: Math.round(salesReturns * 100) / 100,
          netOperatingRevenue,
          costOfSales: Math.round(costOfSales * 100) / 100,
          grossProfit,
          grossMarginPct: netOperatingRevenue > 0 ? Math.round((grossProfit / netOperatingRevenue) * 1000) / 10 : 0,
          adminExpenses: Math.round(adminExpenses * 100) / 100,
          salesExpenses: Math.round(salesExpenses * 100) / 100,
          totalOpExpenses,
          operatingProfit,
          nonOperatingIncome: Math.round(nonOperatingIncome * 100) / 100,
          financialExpenses: Math.round(financialExpenses * 100) / 100,
          netIncomeBeforeTaxes,
          netMarginPct: netOperatingRevenue > 0 ? Math.round((netIncomeBeforeTaxes / netOperatingRevenue) * 1000) / 10 : 0,
        },
        accounts: lines,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 6. BALANCE GENERAL (ECUACIÓN PATRIMONIAL CLASES 1, 2, 3)
  app.get('/api/clients/:clientId/accounting/balance-sheet', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const asOfDate = typeof req.query.asOfDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(req.query.asOfDate)
        ? req.query.asOfDate.slice(0, 10)
        : getTenantLocalDateStr('America/Bogota');

      const resAccs = await pool.query(
        `SELECT l.puc_code, MAX(l.account_name) as account_name,
                COALESCE(SUM(l.debit), 0)::numeric as total_debit,
                COALESCE(SUM(l.credit), 0)::numeric as total_credit
         FROM accounting_entry_lines l
         JOIN accounting_entries ae ON l.entry_id = ae.id
         WHERE ae.client_id = $1 AND ae.status = 'posted' AND ae.entry_date <= $2::date
         GROUP BY l.puc_code
         ORDER BY l.puc_code ASC`,
        [clientId, asOfDate]
      );

      const assets: any[] = [];
      const liabilities: any[] = [];
      const equity: any[] = [];
      let totalAssets = 0;
      let totalLiabilities = 0;
      let totalEquityAccounts = 0;
      let netProfitYtd = 0;

      for (const r of resAccs.rows) {
        const code = String(r.puc_code);
        const deb = Number(r.total_debit || 0);
        const cred = Number(r.total_credit || 0);
        if (code.startsWith('1')) {
          const bal = Math.round((deb - cred) * 100) / 100;
          if (Math.abs(bal) > 0.01) {
            assets.push({ puc_code: code, account_name: r.account_name, balance: bal });
            totalAssets += bal;
          }
        } else if (code.startsWith('2')) {
          const bal = Math.round((cred - deb) * 100) / 100;
          if (Math.abs(bal) > 0.01) {
            liabilities.push({ puc_code: code, account_name: r.account_name, balance: bal });
            totalLiabilities += bal;
          }
        } else if (code.startsWith('3')) {
          const bal = Math.round((cred - deb) * 100) / 100;
          if (Math.abs(bal) > 0.01) {
            equity.push({ puc_code: code, account_name: r.account_name, balance: bal });
            totalEquityAccounts += bal;
          }
        } else if (code.startsWith('4')) {
          netProfitYtd += cred - deb;
        } else if (code.startsWith('5') || code.startsWith('6')) {
          netProfitYtd -= deb - cred;
        }
      }

      netProfitYtd = Math.round(netProfitYtd * 100) / 100;
      const totalEquity = Math.round((totalEquityAccounts + netProfitYtd) * 100) / 100;

      res.json({
        success: true,
        asOfDate,
        assets,
        liabilities,
        equity,
        summary: {
          totalAssets: Math.round(totalAssets * 100) / 100,
          totalLiabilities: Math.round(totalLiabilities * 100) / 100,
          totalEquityAccounts: Math.round(totalEquityAccounts * 100) / 100,
          netProfitAccumulated: netProfitYtd,
          totalEquity,
          accountingDifference: Math.round((totalAssets - (totalLiabilities + totalEquity)) * 100) / 100,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 7. BACKFILL HISTÓRICO CONTABLE
  app.post('/api/clients/:clientId/accounting/backfill', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const reqUser = (req as any).user;
      if (!isFinanceWriteRole(reqUser)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden ejecutar sincronización contable histórica.' });
      }

      const userName = reqUser?.full_name || reqUser?.name || reqUser?.username || 'Contador';
      const stats = await backfillAccountingEntriesForClient(clientId, userName);
      await logReqAudit(req, clientId, 'BACKFILL_CONTABILIDAD', 'Contabilidad', `Sincronización histórica completada: ${stats.posted} asientos generados (${stats.skippedLocked} omitidos).`, stats, 'accounting_entry', clientId);

      res.json({ success: true, ...stats });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 7.5 CATÁLOGO DINÁMICO DE PASARELAS DE PAGO (CON VALIDACIÓN ESTRICTA EN BD)
  const DEFAULT_PAYMENT_GATEWAYS = [
    { name: 'Bold / Datáfono', gateway_key: 'bold', provider_type: 'datafono', default_commission_pct: 2.99, default_retefuente_pct: 1.5, default_reteica_pct: 0.2 },
    { name: 'Redeban / Credibanco', gateway_key: 'redeban', provider_type: 'datafono', default_commission_pct: 2.5, default_retefuente_pct: 1.5, default_reteica_pct: 0.2 },
    { name: 'Wompi Bancolombia', gateway_key: 'wompi', provider_type: 'pasarela', default_commission_pct: 2.65, default_retefuente_pct: 1.5, default_reteica_pct: 0.2 },
    { name: 'PayU Latam', gateway_key: 'payu', provider_type: 'pasarela', default_commission_pct: 3.49, default_retefuente_pct: 1.5, default_reteica_pct: 0.2 },
    { name: 'MercadoPago', gateway_key: 'mercadopago', provider_type: 'pasarela', default_commission_pct: 3.29, default_retefuente_pct: 1.5, default_reteica_pct: 0.2 },
    { name: 'ePayco', gateway_key: 'epayco', provider_type: 'pasarela', default_commission_pct: 2.99, default_retefuente_pct: 1.5, default_reteica_pct: 0.2 },
    { name: 'Addi', gateway_key: 'addi', provider_type: 'bnpl', default_commission_pct: 5.5, default_retefuente_pct: 0, default_reteica_pct: 0 },
    { name: 'Sistecrédito', gateway_key: 'sistecredito', provider_type: 'bnpl', default_commission_pct: 5.0, default_retefuente_pct: 0, default_reteica_pct: 0 },
    { name: 'Nequi QR / Bre-B', gateway_key: 'nequi_breb', provider_type: 'qr', default_commission_pct: 0, default_retefuente_pct: 0, default_reteica_pct: 0 },
  ];

  app.get('/api/clients/:clientId/accounting/gateways', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM payment_gateways WHERE client_id = $1`, [clientId]);
      if ((cntRes.rows[0]?.cnt || 0) === 0) {
        for (const gw of DEFAULT_PAYMENT_GATEWAYS) {
          await pool.query(
            `INSERT INTO payment_gateways (
               client_id, name, gateway_key, provider_type,
               default_commission_pct, default_retefuente_pct, default_reteica_pct,
               puc_code, is_active, is_system
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, '111505', TRUE, TRUE)
             ON CONFLICT (client_id, LOWER(name)) DO NOTHING`,
            [clientId, gw.name, gw.gateway_key, gw.provider_type, gw.default_commission_pct, gw.default_retefuente_pct, gw.default_reteica_pct]
          );
        }
      }

      const [gwsRes, pendingLinesRes] = await Promise.all([
        pool.query(
          `SELECT * FROM payment_gateways WHERE client_id = $1 AND is_active = TRUE ORDER BY is_system DESC, name ASC`,
          [clientId]
        ),
        pool.query(
          `SELECT l.id, l.puc_code, l.account_name, l.debit, l.credit, l.third_party_name, l.line_notes,
                  TO_CHAR(ae.entry_date, 'YYYY-MM-DD') AS entry_date, ae.entry_number, ae.description
           FROM accounting_entry_lines l
           JOIN accounting_entries ae ON l.entry_id = ae.id
           WHERE ae.client_id = $1
             AND ae.status = 'posted'
             AND l.puc_code LIKE '1115%'
             AND COALESCE(l.is_reconciled, FALSE) = FALSE
             AND l.debit > 0
           ORDER BY ae.entry_date DESC, ae.created_at DESC
           LIMIT 100`,
          [clientId]
        ),
      ]);

      res.json({
        success: true,
        gateways: gwsRes.rows,
        pendingLines: pendingLinesRes.rows,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/clients/:clientId/accounting/gateways', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden registrar pasarelas de pago.' });
      }

      const rawName = String(req.body?.name || '').trim().replace(/\s+/g, ' ');
      const providerType = String(req.body?.provider_type || 'pasarela').trim().toLowerCase();
      const rawPuc = String(req.body?.puc_code || '111505').trim();
      const commPct = Math.min(50, Math.max(0, Number(req.body?.default_commission_pct || 0) || 0));
      const rfPct = Math.min(20, Math.max(0, Number(req.body?.default_retefuente_pct || 0) || 0));
      const ricaPct = Math.min(10, Math.max(0, Number(req.body?.default_reteica_pct || 0) || 0));

      const invalidWords = new Set(['test', 'prueba', 'asdf', 'ninguno', 'none', 'null', 'xxx', 'ejemplo', 'demo', 'abc']);
      if (
        rawName.length < 3 ||
        rawName.length > 60 ||
        !/^[A-Za-zÀ-ÿ0-9\s\/\-\.\&\(\)]+$/.test(rawName) ||
        /^\d+$/.test(rawName) ||
        /(.)\1{3,}/i.test(rawName) ||
        invalidWords.has(rawName.toLowerCase()) ||
        !/[A-Za-zÀ-ÿ]{2,}/.test(rawName)
      ) {
        return res.status(400).json({
          success: false,
          error: 'Nombre de pasarela inválido. Usa un nombre comercial real entre 3 y 60 caracteres (no números solos ni textos de prueba).',
        });
      }

      if (!/^1115\d{2,4}$/.test(rawPuc)) {
        return res.status(400).json({
          success: false,
          error: 'La cuenta PUC de una pasarela debe ubicarse bajo el grupo 1115xx (ej. 111505).',
        });
      }

      const dupRes = await pool.query(
        `SELECT id FROM payment_gateways WHERE client_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
        [clientId, rawName]
      );
      if (dupRes.rows.length > 0) {
        return res.status(409).json({ success: false, error: `La pasarela '${rawName}' ya se encuentra registrada.` });
      }

      // Asegurar que la cuenta PUC 1115xx exista en el catálogo contable del cliente
      const pucCheck = await pool.query(
        `SELECT puc_code FROM accounting_accounts WHERE client_id = $1 AND puc_code = $2 LIMIT 1`,
        [clientId, rawPuc]
      );
      if (pucCheck.rows.length === 0) {
        const parentCheck = await pool.query(
          `SELECT puc_code FROM accounting_accounts WHERE client_id = $1 AND puc_code = '1115' LIMIT 1`,
          [clientId]
        );
        await pool.query(
          `INSERT INTO accounting_accounts (
             client_id, puc_code, name, account_class, level, allows_entries, nature,
             financial_statement, parent_code, account_use, niif_reference, requires_third_party, is_system, is_active
           ) VALUES ($1, $2, $3, 1, $4, TRUE, 'debito', 'balance_general', $5, 'bancos_pasarela', 'Remesas en tránsito / Pasarelas', TRUE, FALSE, TRUE)
           ON CONFLICT (client_id, puc_code) DO NOTHING`,
          [clientId, rawPuc, `Pasarela en Tránsito - ${rawName}`, rawPuc.length <= 6 ? 4 : 5, parentCheck.rows.length > 0 ? '1115' : '11']
        );
      }

      const gwKey = rawName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 50) || 'custom_gateway';

      const ins = await pool.query(
        `INSERT INTO payment_gateways (
           client_id, name, gateway_key, provider_type,
           default_commission_pct, default_retefuente_pct, default_reteica_pct,
           puc_code, is_active, is_system
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, FALSE)
         RETURNING *`,
        [clientId, rawName, gwKey, providerType, commPct, rfPct, ricaPct, rawPuc]
      );

      await logReqAudit(
        req,
        clientId,
        'CREAR_PASARELA_PAGO',
        'Contabilidad',
        `Pasarela '${rawName}' registrada con PUC ${rawPuc}.`,
        { name: rawName, rawPuc },
        'payment_gateway',
        ins.rows[0].id
      );

      res.json({ success: true, gateway: ins.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 8. CONCILIACIÓN DE PASARELAS / DATÁFONOS (EVENTO #10) Y PAGO PRÉSTAMO (EVENTO #12)
  app.post('/api/clients/:clientId/accounting/gateway-settlements', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const reqUser = (req as any).user;
      if (!isFinanceWriteRole(reqUser)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden conciliar pasarelas.' });
      }

      const {
        settlement_date, bank_account_id, gross_amount, net_deposit,
        commission_amount, retefuente_amount, reteiva_amount, reteica_amount,
        gateway_name, gateway_puc_code, reference, line_ids
      } = req.body;

      let resolvedGatewayPuc =
        typeof gateway_puc_code === 'string' && gateway_puc_code.trim() ? gateway_puc_code.trim() : '';

      if (!resolvedGatewayPuc && Array.isArray(line_ids) && line_ids.length > 0) {
        const linePucRes = await pool.query(
          `SELECT DISTINCT puc_code FROM accounting_entry_lines WHERE client_id = $1 AND id = ANY($2::uuid[]) AND puc_code LIKE '1115%' LIMIT 1`,
          [clientId, line_ids]
        );
        if (linePucRes.rows.length > 0) {
          resolvedGatewayPuc = String(linePucRes.rows[0].puc_code || '').trim();
        }
      }
      if (!resolvedGatewayPuc && gateway_name) {
        const gwRes = await pool.query(
          `SELECT puc_code FROM payment_gateways WHERE client_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
          [clientId, String(gateway_name).trim()]
        );
        if (gwRes.rows.length > 0 && gwRes.rows[0].puc_code) {
          resolvedGatewayPuc = String(gwRes.rows[0].puc_code).trim();
        }
      }

      const userName = reqUser?.full_name || reqUser?.name || reqUser?.username || 'Contador';
      const entry = await recordGatewaySettlementEntry({
        clientId,
        settlementDate: settlement_date || getTenantLocalDateStr('America/Bogota'),
        bankAccountId: bank_account_id,
        grossAmount: Number(gross_amount || 0),
        netDeposit: Number(net_deposit || 0),
        commissionAmount: Number(commission_amount || 0),
        retefuenteAmount: Number(retefuente_amount || 0),
        reteivaAmount: Number(reteiva_amount || 0),
        reteicaAmount: Number(reteica_amount || 0),
        gatewayName: gateway_name || 'Bold / Datáfono',
        gatewayPucCode: resolvedGatewayPuc || '111505',
        reference,
        lineIdsToReconcile: Array.isArray(line_ids) ? line_ids : [],
        createdBy: userName,
      });

      await logReqAudit(req, clientId, 'CONCILIAR_PASARELA', 'Contabilidad', `Conciliación pasarela ${gateway_name || 'Bold'} bruto $${Number(gross_amount).toLocaleString('es-CO')} -> neto $${Number(net_deposit).toLocaleString('es-CO')}.`, { entryId: entry.id, gatewayPucCode: resolvedGatewayPuc || '111505' }, 'accounting_entry', entry.id);
      res.json({ success: true, entry });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/clients/:clientId/accounting/loan-payments', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const reqUser = (req as any).user;
      if (!isFinanceWriteRole(reqUser)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden contabilizar abonos a préstamos.' });
      }

      const { loan_id, principal_amount, interest_amount, bank_account_id, payment_date } = req.body;
      const entry = await recordLoanPaymentEntry({
        clientId,
        loanId: loan_id,
        principalAmount: Number(principal_amount || 0),
        interestAmount: Number(interest_amount || 0),
        bankAccountId: bank_account_id || null,
        paymentDate: payment_date || getTenantLocalDateStr('America/Bogota'),
        createdBy: reqUser?.full_name || reqUser?.name || reqUser?.username || 'Tesorería',
      });

      await logReqAudit(req, clientId, 'ABONO_PRESTAMO_CONTABLE', 'Contabilidad', `Pago préstamo contabilizado ($${Number(principal_amount || 0) + Number(interest_amount || 0)} COP).`, { loan_id, entryId: entry.id }, 'accounting_entry', entry.id);
      res.json({ success: true, entry });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/clients/:clientId/accounting/payable-payments', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const reqUser = (req as any).user;
      if (!isFinanceWriteRole(reqUser)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden registrar pagos de Cuentas por Pagar.' });
      }

      const {
        payable_type,
        payable_id,
        puc_code,
        amount,
        payment_method,
        bank_account_id,
        third_party_name,
        third_party_doc_type,
        third_party_doc_number,
        payment_date,
        notes,
      } = req.body;

      const parsedAmt = Number(amount || 0);
      if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
        return res.status(400).json({ success: false, error: 'El monto del pago o abono CxP debe ser mayor a cero.' });
      }

      const normalizedType: 'expense' | 'purchase_order' | 'manual' =
        payable_type === 'expense' || payable_type === 'purchase_order' ? payable_type : 'manual';

      const entry = await recordPayablePaymentEntry({
        clientId,
        payableType: normalizedType,
        payableId: payable_id || null,
        payablePucCode: puc_code || undefined,
        amount: parsedAmt,
        paymentMethod: payment_method || 'transferencia',
        bankAccountId: bank_account_id || null,
        thirdPartyName: third_party_name || null,
        thirdPartyDocType: third_party_doc_type || null,
        thirdPartyDocNumber: third_party_doc_number || null,
        paymentDate: payment_date || getTenantLocalDateStr('America/Bogota'),
        notes: notes || null,
        createdBy: reqUser?.full_name || reqUser?.name || reqUser?.username || 'Tesorería',
      });

      await logReqAudit(
        req,
        clientId,
        'PAGO_CXP_CONTABLE',
        'Contabilidad',
        `Pago CxP contabilizado ($${parsedAmt.toLocaleString('es-CO')} COP) a ${third_party_name || 'Proveedor'}.`,
        { payable_type: normalizedType, payable_id, puc_code, amount: parsedAmt, entryId: entry.id },
        'accounting_entry',
        entry.id
      );

      res.json({ success: true, entry });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.put('/api/clients/:clientId/accounting/reconcile', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden conciliar líneas bancarias.' });
      }
      const { line_ids, is_reconciled } = req.body;
      if (!Array.isArray(line_ids) || line_ids.length === 0) {
        return res.status(400).json({ success: false, error: 'Debes indicar line_ids a actualizar.' });
      }
      await pool.query(
        `UPDATE accounting_entry_lines SET is_reconciled = $1 WHERE client_id = $2 AND id = ANY($3::uuid[])`,
        [is_reconciled !== false, clientId, line_ids]
      );
      res.json({ success: true, updated: line_ids.length });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 9. INFORMACIÓN EXÓGENA DIAN (FORMATOS 1001, 1005, 1006, 1007, 1008, 1009 — RES. 000162/000188)
  app.get('/api/clients/:clientId/accounting/exogena', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('exogena_dian', 'Información Exógena DIAN 1001–1009 (Plan Escala)'), async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const year = parseInt(req.query.year as string, 10) || COLOMBIA_PAYROLL_2026.YEAR;
      const format = String(req.query.format || '1001').trim();
      const minorLimitCop = 3 * COLOMBIA_PAYROLL_2026.UVT;

      const isClosingBalanceFormat = format === '1008' || format === '1009';
      const isTaxNetFormat = format === '1005' || format === '1006';
      const endOfYearDate = `${year}-12-31`;

      const rawRes = isClosingBalanceFormat
        ? await pool.query(
            `SELECT
               COALESCE(l.dian_concept_code, aa.dian_exogena_concept, $4) as concept_code,
               COALESCE(NULLIF(TRIM(l.third_party_doc_type), ''), 'CC') as doc_type,
               COALESCE(NULLIF(TRIM(l.third_party_doc_number), ''), '222222222') as doc_number,
               COALESCE(MAX(l.third_party_dv), '') as dv,
               COALESCE(NULLIF(TRIM(MAX(l.third_party_name)), ''), 'CUANTIAS MENORES / CONSUMIDOR') as third_party_name,
               ${format === '1008' ? 'SUM(l.debit - l.credit)' : 'SUM(l.credit - l.debit)'}::numeric as gross_amount,
               0::numeric as tax_amount,
               0::numeric as deductible_amount,
               0::numeric as non_deductible_amount
             FROM accounting_entry_lines l
             JOIN accounting_entries ae ON l.entry_id = ae.id
             LEFT JOIN accounting_accounts aa ON aa.client_id = l.client_id AND aa.puc_code = l.puc_code
             WHERE ae.client_id = $1
               AND ae.status = 'posted'
               AND ae.entry_date <= $2::date
               AND COALESCE(l.dian_exogena_format, aa.dian_exogena_format) = $3
             GROUP BY 1, 2, 3
             HAVING ${format === '1008' ? 'SUM(l.debit - l.credit)' : 'SUM(l.credit - l.debit)'} > 0.5
             ORDER BY concept_code ASC, gross_amount DESC`,
            [clientId, endOfYearDate, format, format === '1008' ? '1315' : '2201']
          )
        : await pool.query(
            `SELECT
               COALESCE(l.dian_concept_code, aa.dian_exogena_concept, '5016') as concept_code,
               COALESCE(NULLIF(TRIM(l.third_party_doc_type), ''), 'CC') as doc_type,
               COALESCE(NULLIF(TRIM(l.third_party_doc_number), ''), '222222222') as doc_number,
               COALESCE(MAX(l.third_party_dv), '') as dv,
               COALESCE(NULLIF(TRIM(MAX(l.third_party_name)), ''), 'CUANTIAS MENORES / CONSUMIDOR') as third_party_name,
               ${
                 isTaxNetFormat
                   ? format === '1005'
                     ? 'SUM(l.debit - l.credit)'
                     : 'SUM(l.credit - l.debit)'
                   : "SUM(CASE WHEN COALESCE(aa.nature, 'debito') = 'credito' THEN (l.credit - l.debit) ELSE (l.debit - l.credit) END)"
               }::numeric as gross_amount,
               SUM(l.tax_amount)::numeric as tax_amount,
               SUM(CASE WHEN aa.deductible_pct > 0 THEN (l.debit - l.credit) * (aa.deductible_pct / 100.0) ELSE 0 END)::numeric as deductible_amount,
               SUM(CASE WHEN COALESCE(aa.deductible_pct, 100) < 100 THEN (l.debit - l.credit) * ((100 - COALESCE(aa.deductible_pct, 100)) / 100.0) ELSE 0 END)::numeric as non_deductible_amount
             FROM accounting_entry_lines l
             JOIN accounting_entries ae ON l.entry_id = ae.id
             LEFT JOIN accounting_accounts aa ON aa.client_id = l.client_id AND aa.puc_code = l.puc_code
             WHERE ae.client_id = $1
               AND ae.status = 'posted'
               AND ae.period_month_year LIKE $2
               AND COALESCE(l.dian_exogena_format, aa.dian_exogena_format) = $3
             GROUP BY 1, 2, 3
             HAVING ${
               isTaxNetFormat
                 ? format === '1005'
                   ? 'SUM(l.debit - l.credit)'
                   : 'SUM(l.credit - l.debit)'
                 : "SUM(CASE WHEN COALESCE(aa.nature, 'debito') = 'credito' THEN (l.credit - l.debit) ELSE (l.debit - l.credit) END)"
             } > 0.5
             ORDER BY concept_code ASC, gross_amount DESC`,
            [clientId, `${year}-%`, format]
          );

      // Aplicar regla oficial DIAN de Cuantías Menores (<= 3 UVT consolidado en NIT 222222222)
      const majorRows: any[] = [];
      const minorByConcept = new Map<string, { gross: number; tax: number; ded: number; nonDed: number }>();

      for (const r of rawRes.rows) {
        const rawGross = Math.round(Number(r.gross_amount || 0));
        const gross = isClosingBalanceFormat || isTaxNetFormat ? Math.max(0, rawGross) : Math.abs(rawGross);
        if (gross <= 0) continue;
        const tax = Math.abs(Math.round(Number(r.tax_amount || 0)));
        const ded = Math.max(0, Math.round(Number(r.deductible_amount || 0)));
        const nonDed = Math.max(0, Math.round(Number(r.non_deductible_amount || 0)));

        const isAnonymous = r.doc_number === '222222222' || r.doc_number === '222222222222';
        if ((format === '1001' || format === '1007') && (gross < minorLimitCop || isAnonymous)) {
          const cur = minorByConcept.get(r.concept_code) || { gross: 0, tax: 0, ded: 0, nonDed: 0 };
          cur.gross += gross;
          cur.tax += tax;
          cur.ded += ded;
          cur.nonDed += nonDed;
          minorByConcept.set(r.concept_code, cur);
        } else {
          majorRows.push({
            format,
            concept_code: r.concept_code,
            doc_type: r.doc_type,
            doc_number: r.doc_number,
            dv: r.dv,
            third_party_name: r.third_party_name,
            gross_amount: gross,
            deductible_amount: ded,
            non_deductible_amount: nonDed,
            tax_amount: tax,
          });
        }
      }

      for (const [conceptCode, agg] of minorByConcept.entries()) {
        majorRows.push({
          format,
          concept_code: conceptCode,
          doc_type: '43',
          doc_number: '222222222',
          dv: '',
          third_party_name: 'CUANTIAS MENORES (MENORES A 3 UVT)',
          gross_amount: agg.gross,
          deductible_amount: agg.ded,
          non_deductible_amount: agg.nonDed,
          tax_amount: agg.tax,
        });
      }

      res.json({
        success: true,
        year,
        format,
        uvtValue: COLOMBIA_PAYROLL_2026.UVT,
        minorThresholdCop: minorLimitCop,
        rows: majorRows,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 10. CONCILIACIÓN FISCAL & IMPUESTOS DIAN (IVA 2408, INC 2495, RETEFUENTE 2365)
  app.get('/api/clients/:clientId/accounting/conciliacion-fiscal', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const year = parseInt(req.query.year as string, 10) || COLOMBIA_PAYROLL_2026.YEAR;
      const month = req.query.month ? parseInt(req.query.month as string, 10) : null;

      const conds = [`ae.client_id = $1`, `ae.status = 'posted'`];
      const params: any[] = [clientId];
      if (month) {
        params.push(`${year}-${String(month).padStart(2, '0')}`);
        conds.push(`ae.period_month_year = $${params.length}`);
      } else {
        params.push(`${year}-%`);
        conds.push(`ae.period_month_year LIKE $${params.length}`);
      }

      const taxRows = await pool.query(
        `SELECT l.puc_code, MAX(l.account_name) as account_name,
                COALESCE(MAX(aa.deductible_pct), 100)::int as deductible_pct,
                COALESCE(SUM(l.debit), 0)::numeric as debit,
                COALESCE(SUM(l.credit), 0)::numeric as credit
         FROM accounting_entry_lines l
         JOIN accounting_entries ae ON l.entry_id = ae.id
         LEFT JOIN accounting_accounts aa ON aa.client_id = l.client_id AND aa.puc_code = l.puc_code
         WHERE ${conds.join(' AND ')}
         GROUP BY l.puc_code`,
        params
      );

      let incomeTotal = 0;
      let costAndExpenseAccounting = 0;
      let nonDeductibleAdjustment = 0;
      let ivaGenerado = 0;
      let ivaDescontable = 0;
      let impoconsumo = 0;
      let retefuentePorPagar = 0;
      let reteicaPorPagar = 0;
      let anticiposAFavor = 0;

      for (const r of taxRows.rows) {
        const code = String(r.puc_code);
        const deb = Number(r.debit || 0);
        const cred = Number(r.credit || 0);
        const dedPct = Number(r.deductible_pct ?? 100);

        if (code.startsWith('4')) {
          incomeTotal += cred - deb;
        } else if (code.startsWith('5') || code.startsWith('6')) {
          const netExp = deb - cred;
          costAndExpenseAccounting += netExp;
          if (dedPct < 100) {
            nonDeductibleAdjustment += netExp * ((100 - dedPct) / 100);
          }
        } else if (code === '240801') {
          ivaGenerado += cred - deb;
        } else if (code === '240802') {
          ivaDescontable += deb - cred;
        } else if (code.startsWith('2495')) {
          impoconsumo += cred - deb;
        } else if (code.startsWith('2365')) {
          retefuentePorPagar += cred - deb;
        } else if (code.startsWith('2368')) {
          reteicaPorPagar += cred - deb;
        } else if (code.startsWith('1355')) {
          anticiposAFavor += deb - cred;
        }
      }

      const accountingProfit = Math.round((incomeTotal - costAndExpenseAccounting) * 100) / 100;
      const estimatedTaxableIncome = Math.round((accountingProfit + nonDeductibleAdjustment) * 100) / 100;

      res.json({
        success: true,
        period: month ? `${year}-${String(month).padStart(2, '0')}` : `${year}`,
        fiscal: {
          accountingProfit,
          nonDeductibleAdjustment: Math.round(nonDeductibleAdjustment * 100) / 100,
          estimatedTaxableIncome,
          ivaGenerado: Math.round(ivaGenerado * 100) / 100,
          ivaDescontable: Math.round(ivaDescontable * 100) / 100,
          ivaNetoPorPagar: Math.round((ivaGenerado - ivaDescontable) * 100) / 100,
          impoconsumo: Math.round(impoconsumo * 100) / 100,
          retefuentePorPagar: Math.round(retefuentePorPagar * 100) / 100,
          reteicaPorPagar: Math.round(reteicaPorPagar * 100) / 100,
          anticiposAFavor: Math.round(anticiposAFavor * 100) / 100,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
}
