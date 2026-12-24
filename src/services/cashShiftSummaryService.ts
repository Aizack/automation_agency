import { pool } from '../database/postgres';
import { getTenantLocalDateStr } from '../utils/dateTime';

export interface CashShiftComputationInput {
  clientId: string;
  startTime: Date | string;
  endTime?: Date | string | null;
  usePreviousShiftCutoff?: boolean;
  includeDetails?: boolean;
}

export interface CashShiftDetailItem {
  id: string;
  time: string | Date;
  type: string;
  doc_number: string;
  entity_name: string;
  notes?: string | null;
  amount: number;
  payment_method: string;
}

export interface CashShiftTransferDetailItem {
  id: string;
  time: string | Date;
  transfer_date: string | Date;
  destination_label: string;
  destination_puc_code: string;
  reference_number: string | null;
  notes: string | null;
  created_by: string | null;
  amount: number;
}

export interface CashShiftSummaryResult {
  shiftLocalDate: string;
  cashSales: number;
  cardSales: number;
  transferSales: number;
  totalSales: number;
  cashExpenses: number;
  cashTransfers: number;
  cashAdvances: number;
  cashRefundsAndTreasuryOutflows: number;
  totalOutflowsFrom110505: number;
  incomes: CashShiftDetailItem[];
  expenses: CashShiftDetailItem[];
  transfers: CashShiftTransferDetailItem[];
}

function buildShiftWindowClause(colExpr: string, usePreviousShiftCutoff: boolean): string {
  if (!usePreviousShiftCutoff) {
    return `${colExpr} >= $2::timestamp AND ($3::timestamp IS NULL OR ${colExpr} <= $3::timestamp)`;
  }
  return `(${colExpr} >= $2::timestamp OR (${colExpr} >= DATE_TRUNC('day', $2::timestamp) AND NOT EXISTS (
    SELECT 1 FROM cash_shifts prev_cs
    WHERE prev_cs.client_id = $1 AND prev_cs.status = 'closed' AND prev_cs.end_time <= $2::timestamp AND prev_cs.end_time > ${colExpr}
  ))) AND ($3::timestamp IS NULL OR ${colExpr} <= $3::timestamp)`;
}

function classifySaleAmount(
  methodRaw: string,
  amt: number,
  totals: { cash: number; card: number; transfer: number }
): void {
  const m = String(methodRaw || '').toLowerCase().trim();
  if (m === 'efectivo' || m === 'contado') totals.cash += amt;
  else if (m.includes('tarjeta')) totals.card += amt;
  else totals.transfer += amt;
}

async function queryCashAndNonCashSales(
  clientId: string,
  startTime: Date | string,
  endTime: Date | string | null,
  usePreviousShiftCutoff: boolean
): Promise<{ cash: number; card: number; transfer: number }> {
  const timeCond = buildShiftWindowClause('created_at', usePreviousShiftCutoff);

  const res = await pool.query(
    `SELECT LOWER(COALESCE(payment_method, 'efectivo')) AS method,
            COALESCE(SUM(total_amount), 0)::numeric AS total
     FROM invoices
     WHERE client_id = $1
       AND COALESCE(document_type, 'FV') = 'FV'
       AND invoice_number NOT LIKE 'DS-%'
       AND status NOT IN ('cancelled', 'annulled', 'anulada')
       AND LOWER(COALESCE(payment_method, 'efectivo')) NOT IN ('credito', 'crédito', 'cuotas', 'por_cuotas')
       AND ${timeCond}
     GROUP BY LOWER(COALESCE(payment_method, 'efectivo'))`,
    [clientId, startTime, endTime]
  );

  const totals = { cash: 0, card: 0, transfer: 0 };
  for (const row of res.rows as Array<{ method: string; total: string }>) {
    classifySaleAmount(row.method, parseFloat(row.total || '0'), totals);
  }
  return totals;
}

async function queryInstallmentCollections(
  clientId: string,
  startTime: Date | string,
  endTime: Date | string | null,
  usePreviousShiftCutoff: boolean,
  totals: { cash: number; card: number; transfer: number }
): Promise<void> {
  const timeCond = buildShiftWindowClause('ii.paid_at', usePreviousShiftCutoff);

  const res = await pool.query(
    `SELECT LOWER(COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'transferencia')) AS method,
            COALESCE(SUM(ii.paid_amount), 0)::numeric AS total
     FROM invoice_installments ii
     JOIN invoices i ON i.id = ii.invoice_id
     WHERE i.client_id = $1
       AND COALESCE(i.document_type, 'FV') = 'FV'
       AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
       AND ii.status IN ('paid', 'partially_paid')
       AND ${timeCond}
     GROUP BY LOWER(COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'transferencia'))`,
    [clientId, startTime, endTime]
  );

  for (const row of res.rows as Array<{ method: string; total: string }>) {
    classifySaleAmount(row.method, parseFloat(row.total || '0'), totals);
  }
}

async function queryAdvancesOutflow(
  clientId: string,
  startTime: Date | string,
  endTime: Date | string | null,
  usePreviousShiftCutoff: boolean
): Promise<{ total: number; rows: Array<{ id: string; amount: string; delivered_at: string; payment_method: string; notes: string | null; employee_name: string }> }> {
  const timeCond = buildShiftWindowClause('ea.delivered_at', usePreviousShiftCutoff);

  try {
    const res = await pool.query(
      `SELECT ea.id, ea.amount, ea.delivered_at, ea.payment_method, ea.notes,
              COALESCE(NULLIF(TRIM(CONCAT(e.name, ' ', e.last_name)), ''), 'Empleado') AS employee_name
       FROM employee_advances ea
       LEFT JOIN employees e ON ea.employee_id = e.id
       WHERE ea.client_id = $1
         AND ea.status = 'delivered'
         AND LOWER(COALESCE(ea.payment_method, 'transferencia')) IN ('efectivo', 'efectivo_caja')
         AND ${timeCond}
       ORDER BY ea.delivered_at ASC`,
      [clientId, startTime, endTime]
    );
    const total = res.rows.reduce((sum, r: { amount?: string }) => sum + parseFloat(r.amount || '0'), 0);
    return { total, rows: res.rows };
  } catch {
    return { total: 0, rows: [] };
  }
}

async function queryCashLedger110505Outflows(
  clientId: string,
  shiftLocalDate: string
): Promise<{ total: number; rows: Array<{ id: string; created_at: string; source_type: string; entry_number: string; description: string; line_notes: string | null; amount: string; third_party_name: string | null }> }> {
  const res = await pool.query(
    `SELECT l.id, ae.created_at, ae.source_type, ae.entry_number, ae.description, l.line_notes,
            l.credit AS amount, l.third_party_name
     FROM accounting_entry_lines l
     JOIN accounting_entries ae ON ae.id = l.entry_id
     WHERE ae.client_id = $1
       AND ae.status = 'posted'
       AND ae.entry_date = $2::date
       AND ae.source_type IN ('credit_note', 'payable_payment', 'loan_payment')
       AND l.puc_code = '110505'
       AND l.credit > 0
     ORDER BY ae.created_at ASC`,
    [clientId, shiftLocalDate]
  );
  const total = res.rows.reduce((sum, r: { amount?: string }) => sum + parseFloat(r.amount || '0'), 0);
  return { total, rows: res.rows };
}

async function fetchCashAuditDetailItems(params: {
  clientId: string;
  startTime: Date | string;
  endTime: Date | string | null;
  usePreviousShiftCutoff: boolean;
  shiftLocalDate: string;
  advancesRows: Array<{ id: string; amount: string; delivered_at: string; payment_method: string; notes: string | null; employee_name: string }>;
  ledgerOutflowsRows: Array<{ id: string; created_at: string; source_type: string; entry_number: string; description: string; line_notes: string | null; amount: string; third_party_name: string | null }>;
}): Promise<{ incomes: CashShiftDetailItem[]; expenses: CashShiftDetailItem[]; transfers: CashShiftTransferDetailItem[] }> {
  const { clientId, startTime, endTime, usePreviousShiftCutoff, shiftLocalDate, advancesRows, ledgerOutflowsRows } = params;
  const invTimeCond = buildShiftWindowClause('created_at', usePreviousShiftCutoff);
  const instTimeCond = buildShiftWindowClause('ii.paid_at', usePreviousShiftCutoff);
  const [invRes, instRes, expRes, trRes] = await Promise.all([
    pool.query(
      `SELECT id, invoice_number, total_amount, payment_method, created_at, customer_name
       FROM invoices
       WHERE client_id = $1 AND COALESCE(document_type, 'FV') = 'FV' AND invoice_number NOT LIKE 'DS-%'
         AND status NOT IN ('cancelled', 'annulled', 'anulada')
         AND LOWER(COALESCE(payment_method, 'efectivo')) IN ('efectivo', 'contado')
         AND ${invTimeCond}
       ORDER BY created_at ASC`,
      [clientId, startTime, endTime]
    ),
    pool.query(
      `SELECT ii.id, ii.paid_amount, ii.paid_at, ii.payment_method, ii.installment_number, i.invoice_number, i.customer_name
       FROM invoice_installments ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE i.client_id = $1 AND COALESCE(i.document_type, 'FV') = 'FV'
         AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
         AND ii.status IN ('paid', 'partially_paid')
         AND LOWER(COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'transferencia')) IN ('efectivo', 'contado')
         AND ${instTimeCond}
       ORDER BY ii.paid_at ASC`,
      [clientId, startTime, endTime]
    ),
    pool.query(
      `SELECT id, concept, category, GREATEST(0, amount - COALESCE(withholding_amount, 0)) AS net_amount,
              amount, created_at, notes, payment_method, puc_code
       FROM monthly_fixed_expenses
       WHERE client_id = $1 AND COALESCE(status, 'active') = 'active'
         AND LOWER(COALESCE(payment_method, 'transferencia')) IN ('efectivo', 'efectivo_caja')
         AND COALESCE(expense_date, created_at::date) = $2::date
       ORDER BY created_at ASC`,
      [clientId, shiftLocalDate]
    ),
    pool.query(
      `SELECT id, transfer_date, destination_label, destination_puc_code, amount, reference_number, notes, created_by_user_name, created_at
       FROM treasury_transfers
       WHERE client_id = $1 AND status = 'active' AND source_puc_code = '110505' AND transfer_date = $2::date
       ORDER BY created_at ASC`,
      [clientId, shiftLocalDate]
    ),
  ]);

  const incomes: CashShiftDetailItem[] = [
    ...(invRes.rows as Array<{ id: string; created_at: Date; invoice_number: string; customer_name: string | null; total_amount: string; payment_method: string }>).map((inv) => ({
      id: inv.id,
      time: inv.created_at,
      type: 'Factura POS / Venta',
      doc_number: `Factura #${inv.invoice_number}`,
      entity_name: inv.customer_name || 'Cliente Mostrador',
      amount: parseFloat(inv.total_amount || '0'),
      payment_method: inv.payment_method || 'efectivo',
    })),
    ...(instRes.rows as Array<{ id: string; paid_at: Date; installment_number: number; invoice_number: string; customer_name: string | null; paid_amount: string; payment_method: string }>).map((inst) => ({
      id: inst.id,
      time: inst.paid_at,
      type: 'Abono Cuota Crédito',
      doc_number: `Cuota #${inst.installment_number} (Factura #${inst.invoice_number})`,
      entity_name: inst.customer_name || 'Cliente Cartera',
      amount: parseFloat(inst.paid_amount || '0'),
      payment_method: inst.payment_method || 'efectivo',
    })),
  ].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

  const sourceLabels: Record<string, string> = {
    credit_note: 'Devolución Nota Crédito (110505)',
    payable_payment: 'Egreso Pago CxP (110505)',
    loan_payment: 'Pago Cuota Préstamo (110505)',
  };

  const expenses: CashShiftDetailItem[] = [
    ...(expRes.rows as Array<{ id: string; created_at: Date; puc_code?: string; category?: string; concept: string; notes: string | null; net_amount?: string; amount?: string; payment_method: string }>).map((exp) => ({
      id: exp.id,
      time: exp.created_at,
      type: 'Gasto Pagado desde Caja (110505)',
      doc_number: exp.puc_code ? `PUC ${exp.puc_code} · ${exp.category || ''}` : `Categoría: ${exp.category || 'Operativo'}`,
      entity_name: exp.concept,
      notes: exp.notes,
      amount: parseFloat(exp.net_amount ?? exp.amount ?? '0'),
      payment_method: exp.payment_method || 'efectivo',
    })),
    ...advancesRows.map((adv) => ({
      id: adv.id,
      time: adv.delivered_at,
      type: 'Anticipo de Nómina',
      doc_number: 'Anticipo de Sueldo',
      entity_name: adv.employee_name,
      notes: adv.notes,
      amount: parseFloat(adv.amount || '0'),
      payment_method: adv.payment_method || 'efectivo',
    })),
    ...ledgerOutflowsRows.map((lo) => ({
      id: lo.id,
      time: lo.created_at,
      type: sourceLabels[lo.source_type] || 'Salida Caja 110505',
      doc_number: lo.entry_number,
      entity_name: lo.third_party_name || lo.description,
      notes: lo.line_notes || lo.description,
      amount: parseFloat(lo.amount || '0'),
      payment_method: 'efectivo',
    })),
  ].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

  const transfers = (trRes.rows as Array<{ id: string; created_at: Date; transfer_date: Date; destination_label: string; destination_puc_code: string; reference_number: string | null; notes: string | null; created_by_user_name: string | null; amount: string }>).map((tr) => ({
    id: tr.id,
    time: tr.created_at,
    transfer_date: tr.transfer_date,
    destination_label: tr.destination_label,
    destination_puc_code: tr.destination_puc_code,
    reference_number: tr.reference_number,
    notes: tr.notes,
    created_by: tr.created_by_user_name,
    amount: parseFloat(tr.amount || '0'),
  }));

  return { incomes, expenses, transfers };
}

/**
 * Fórmula única unificada de Arqueo de Caja 110505 para `/current`, `/close`, relevo directo y `/audit`.
 */
export async function computeCashShiftSummary(input: CashShiftComputationInput): Promise<CashShiftSummaryResult> {
  const { clientId, startTime, endTime = null, usePreviousShiftCutoff = true, includeDetails = false } = input;
  const shiftLocalDate = getTenantLocalDateStr('America/Bogota', new Date(startTime));

  const totals = await queryCashAndNonCashSales(clientId, startTime, endTime, usePreviousShiftCutoff);
  await queryInstallmentCollections(clientId, startTime, endTime, usePreviousShiftCutoff, totals);

  const [expSumRes, trSumRes, advRes, ledgerOutflows] = await Promise.all([
    pool.query(
      `SELECT COALESCE(SUM(GREATEST(0, amount - COALESCE(withholding_amount, 0))), 0)::numeric AS total_expenses
       FROM monthly_fixed_expenses
       WHERE client_id = $1 AND COALESCE(status, 'active') = 'active'
         AND LOWER(COALESCE(payment_method, 'transferencia')) IN ('efectivo', 'efectivo_caja')
         AND COALESCE(expense_date, created_at::date) = $2::date`,
      [clientId, shiftLocalDate]
    ),
    pool.query(
      `SELECT COALESCE(SUM(amount), 0)::numeric AS total_transfers
       FROM treasury_transfers
       WHERE client_id = $1 AND status = 'active' AND source_puc_code = '110505' AND transfer_date = $2::date`,
      [clientId, shiftLocalDate]
    ),
    queryAdvancesOutflow(clientId, startTime, endTime, usePreviousShiftCutoff),
    queryCashLedger110505Outflows(clientId, shiftLocalDate),
  ]);

  const cashExpenses = parseFloat((expSumRes.rows[0] as { total_expenses?: string } | undefined)?.total_expenses || '0');
  const cashTransfers = parseFloat((trSumRes.rows[0] as { total_transfers?: string } | undefined)?.total_transfers || '0');
  const cashAdvances = advRes.total;
  const cashRefundsAndTreasuryOutflows = ledgerOutflows.total;
  const totalOutflowsFrom110505 = cashExpenses + cashTransfers + cashAdvances + cashRefundsAndTreasuryOutflows;

  const details = includeDetails
    ? await fetchCashAuditDetailItems({
        clientId,
        startTime,
        endTime,
        usePreviousShiftCutoff,
        shiftLocalDate,
        advancesRows: advRes.rows,
        ledgerOutflowsRows: ledgerOutflows.rows,
      })
    : { incomes: [], expenses: [], transfers: [] };

  return {
    shiftLocalDate,
    cashSales: totals.cash,
    cardSales: totals.card,
    transferSales: totals.transfer,
    totalSales: totals.cash + totals.card + totals.transfer,
    cashExpenses,
    cashTransfers,
    cashAdvances,
    cashRefundsAndTreasuryOutflows,
    totalOutflowsFrom110505,
    incomes: details.incomes,
    expenses: details.expenses,
    transfers: details.transfers,
  };
}
