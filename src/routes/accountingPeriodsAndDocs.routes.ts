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

      const countRes = await pool.query(`SELECT COUNT(*)::int as cnt FROM accounting_accounts WHERE client_id = $1`, [clientId]);
      if ((countRes.rows[0]?.cnt || 0) === 0) {
        await seedAccountingAccountsForClient(clientId);
      }

      const result = await pool.query(
        `SELECT aa.*,
                COALESCE((
                  SELECT SUM(l.debit - l.credit)
                  FROM accounting_entry_lines l
                  JOIN accounting_entries e ON l.entry_id = e.id
                  WHERE e.client_id = aa.client_id
                    AND e.status = 'posted'
                    AND l.puc_code = aa.puc_code
                ), 0)::numeric as movement_balance
         FROM accounting_accounts aa
         WHERE aa.client_id = $1
           ${includeInactive ? '' : 'AND aa.is_active = true'}
         ORDER BY aa.puc_code ASC`,
        [clientId]
      );

      res.json({ success: true, accounts: result.rows });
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
      const { amount, bank_account_id, transfer_date, reference, notes, shift_id } = req.body;
      const parsedAmount = parseFloat(amount);

      if (!bank_account_id || isNaN(parsedAmount) || parsedAmount <= 0) {
        return res.status(400).json({ success: false, error: 'Cuenta bancaria destino y monto positivo son obligatorios.' });
      }

      const effDate = transfer_date && /^\d{4}-\d{2}-\d{2}/.test(String(transfer_date))
        ? String(transfer_date).slice(0, 10)
        : getTenantLocalDateStr('America/Bogota');
      const periodMY = effDate.substring(0, 7);

      if (await isPeriodLocked(clientId, periodMY)) {
        return res.status(409).json({ success: false, error: `El período contable ${periodMY} está cerrado.` });
      }

      const bankRes = await pool.query(
        `SELECT * FROM business_bank_accounts WHERE id = $1 AND client_id = $2 AND is_active = true`,
        [bank_account_id, clientId]
      );
      if (bankRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Cuenta bancaria destino no encontrada.' });
      }
      const bank = bankRes.rows[0];
      const bankPuc = bank.puc_code || await ensureBankSubaccountForBank({
        clientId,
        bankAccountId: bank.id,
        bankName: bank.bank_name,
        accountType: bank.account_type,
        accountNumber: bank.account_number,
      });
      if (!bank.puc_code) {
        await pool.query(`UPDATE business_bank_accounts SET puc_code = $1 WHERE id = $2`, [bankPuc, bank.id]);
      }

      let effectiveShiftId = shift_id || null;
      if (!effectiveShiftId) {
        const openShift = await pool.query(
          `SELECT id FROM cash_shifts WHERE client_id = $1 AND status = 'open' ORDER BY start_time DESC LIMIT 1`,
          [clientId]
        );
        if (openShift.rows.length > 0) {
          effectiveShiftId = openShift.rows[0].id;
        }
      }

      const reqUser = (req as any).user;
      const createdById = String(reqUser?.userId || reqUser?.employeeId || reqUser?.id || '').slice(0, 100) || null;
      const createdBy = reqUser?.full_name || reqUser?.name || reqUser?.username || 'Cajero/Admin';
      const destinationLabel = `${bank.bank_name} (${bank.account_number})`;

      const ins = await pool.query(
        `INSERT INTO treasury_transfers (
           client_id, transfer_date, period_month_year, source_type, source_puc_code,
           destination_bank_account_id, destination_puc_code, destination_label,
           amount, reference_number, notes, shift_id, status,
           created_by_user_id, created_by_user_name
         ) VALUES ($1, $2::date, $3, 'caja_general', '110505', $4, $5, $6, $7, $8, $9, $10, 'active', $11, $12)
         RETURNING *, reference_number as reference, destination_bank_account_id as bank_account_id, created_by_user_name as created_by`,
        [
          clientId, effDate, periodMY, bank_account_id, bankPuc, destinationLabel,
          parsedAmount, reference || null, notes || null, effectiveShiftId, createdById, createdBy
        ]
      );
      const transfer = ins.rows[0];

      if (effectiveShiftId) {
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
        description: `Consignación / Traslado a ${bank.bank_name} (${bank.account_number})${reference ? ` Ref: ${reference}` : ''}`,
        createdBy,
        lines: [
          {
            puc_code: bankPuc,
            line_notes: 'Ingreso traslado desde Caja General',
            debit: parsedAmount,
            credit: 0,
          },
          {
            puc_code: '110505',
            line_notes: 'Salida efectivo consignado a banco',
            debit: 0,
            credit: parsedAmount,
          },
        ],
      });

      const entryId = entry?.id || null;
      if (entryId) {
        await pool.query(`UPDATE treasury_transfers SET accounting_entry_id = $1 WHERE id = $2`, [entryId, transfer.id]);
      }

      await logReqAudit(
        req,
        clientId,
        'TRASLADO_CAJA_A_BANCO',
        'Contabilidad',
        `Consignación a ${bank.bank_name} por $${parsedAmount.toLocaleString('es-CO')} COP (descontado de arqueo sin contar como gasto).`,
        { amount: parsedAmount, bank_account_id, bankPuc, effectiveShiftId },
        'treasury_transfer',
        transfer.id
      );

      res.json({ success: true, transfer: { ...transfer, accounting_entry_id: entryId, bank_name: bank.bank_name } });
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
      const dianConcept = resolvedPuc.startsWith('6135') ? '5007' : resolvedPuc.startsWith('5135') || resolvedPuc.startsWith('5145') || resolvedPuc.startsWith('5195') ? '5004' : '5002';

      const ins = await pool.query(
        `INSERT INTO support_documents (
           client_id, document_number, supplier_id, provider_name, provider_doc_type, provider_doc_number, provider_dv,
           provider_phone, provider_email, provider_address, municipality_code,
           concept, description, issue_date, puc_code, dian_concept_code,
           subtotal_amount, withholding_rate, withholding_amount, ica_rate, ica_amount,
           net_payable_amount, total_amount, payment_method, bank_account_id,
           status, dian_status, created_by
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, $11,
           $12, $13, $14::date, $15, $16,
           $17, $18, $19, $20, $21,
           $22, $22, $23, $24,
           'registered', 'pending', $25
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
          totalAmount, cleanPayMethod, bank_account_id || null, createdBy
        ]
      );
      const doc = ins.rows[0];

      let creditAccount = cleanPayMethod === 'credito' || cleanPayMethod === 'por_pagar' ? '233525' : '110505';
      if (cleanPayMethod === 'transferencia' && bank_account_id) {
        const bRes = await pool.query(`SELECT puc_code FROM business_bank_accounts WHERE id = $1 AND client_id = $2`, [bank_account_id, clientId]);
        creditAccount = bRes.rows[0]?.puc_code || '111005';
      } else if (cleanPayMethod === 'transferencia') {
        creditAccount = '111005';
      }

      const cleanDocNum = String(provider_document).trim();
      const cleanName = String(provider_name).trim();
      const cleanDocType = provider_document_type || 'CC';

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
          puc_code: '236515',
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
