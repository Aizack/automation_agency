import { GoogleGenAI } from '@google/genai';
import { pool } from '../database/postgres';
import {
  GEMINI_TOOLS_MODELS,
  buildGeminiConfig,
  estimateGeminiCostUsd,
} from '../config/geminiModels';

function getBogotaDateStr(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
}

function getBogotaYearMonth(): string {
  return getBogotaDateStr().slice(0, 7);
}

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export interface DeterministicFinancialModel {
  payroll: {
    basePayroll: number;
    socialBenefitsRate: number;
    totalPayrollCost: number;
    payrollSource: 'payroll_run' | 'estimate_1495';
    lastClosedPeriod: string | null;
  };
  fixedExpenses: {
    totalFixedExpenses: number;
    fixedExpensesAvg3m: number;
  };
  investments: {
    list: any[];
    totalInitialInvestment: number;
  };
  loans: {
    list: any[];
    totalMonthlyDebtService: number;
  };
  metrics: {
    avgMarginRatio: number;
    marginSource: 'real_sales_90d' | 'catalog_fallback';
    ventasNetas90d: number;
    costoProductos90d: number;
    costoLab90d: number;
    totalOperationalFixedCosts: number;
    breakEvenAccounting: number;
    breakEvenFinancialReal: number;
  };
  liquidity: {
    cashAndBanksBalance: number;
    cashOnHand1105: number;
    cashInBanks1110_1120: number;
    gatewayTransit1115: number;
    existingPayablesBalanceToday: number;
    payrollPayableToday: number;
    existing2335CurrentMonth: number;
    avgMonthlyNewCashSales: number;
    receivables30d: number;
    receivables60d: number;
    receivables90d: number;
    projectedCash30d: number;
    projectedCash60d: number;
    projectedCash90d: number;
    runwayMonths: number;
    realMonthlyFreeCash: number;
    paybackMonths: number | null;
    liquidityStatus: 'saludable' | 'alerta' | 'critico';
  };
  context: {
    topExpenseCategories: Array<{ puc_code: string; category: string; current_month: number; previous_month: number }>;
    growthInsights: {
      real_avg_ticket: number;
      total_invoices: number;
      lowest_sales_day: string;
    };
  };
}

/**
 * Fase 4 (Sección 5.1): Cálculo determinístico con cero doble conteo para
 * Punto de Equilibrio Real, Margen Ponderado FV, Payback Real y Liquidez 30/60/90 días.
 */
export async function computeDeterministicFinancialModel(
  clientId: string
): Promise<DeterministicFinancialModel> {
  const currentYm = getBogotaYearMonth();
  const [yNum, mNum] = currentYm.split('-').map(Number);
  const prevDate = new Date(yNum, mNum - 2, 1);
  const prevYm = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  // 1. Gastos Fijos Mensuales Depurados (mes vigente) + promedio 90 días
  const [fixedCurRes, fixed3mRes] = await Promise.all([
    pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS total_fixed
       FROM monthly_fixed_expenses
       WHERE client_id = $1
         AND COALESCE(status, 'active') != 'annulled'
         AND expense_type = 'fijo'
         AND TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM') = $2`,
      [clientId, currentYm]
    ),
    pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS total_fixed_90d
       FROM monthly_fixed_expenses
       WHERE client_id = $1
         AND COALESCE(status, 'active') != 'annulled'
         AND expense_type = 'fijo'
         AND COALESCE(expense_date, created_at::date) >= CURRENT_DATE - INTERVAL '90 days'`,
      [clientId]
    ),
  ]);

  const fixedExpensesCurrentMonth = r2(Number(fixedCurRes.rows[0]?.total_fixed || 0));
  const fixed90d = Number(fixed3mRes.rows[0]?.total_fixed_90d || 0);
  const fixedExpensesAvg3m = r2(fixed90d > 0 ? fixed90d / 3 : fixedExpensesCurrentMonth);

  // 2. Nómina Real del Mes: prioridad payroll_runs cerrada; fallback activos != 'servicios' * 1.495
  const clTaxRes = await pool.query(
    `SELECT COALESCE(NULLIF(custom_tax_id, ''), nit, id) AS eff_nit FROM clients WHERE id = $1 LIMIT 1`,
    [clientId]
  );
  const effNit = String(clTaxRes.rows[0]?.eff_nit || clientId).replace(/-\d$/, '').trim();

  const runRes = await pool.query(
    `SELECT id, period_month_year, total_devengado, total_aportes_empleador, total_provisiones
     FROM payroll_runs
     WHERE (client_id = $1 OR issuer_tax_id = $2)
       AND status IN ('closed', 'transmitting', 'completed')
       AND period_month_year IN ($3, $4)
     ORDER BY period_month_year DESC, created_at DESC
     LIMIT 1`,
    [clientId, effNit, currentYm, prevYm]
  );

  let basePayroll = 0;
  let totalPayrollCost = 0;
  let payrollSource: 'payroll_run' | 'estimate_1495' = 'estimate_1495';
  let lastClosedPeriod: string | null = null;

  if (runRes.rows.length > 0) {
    const run = runRes.rows[0];
    basePayroll = r2(Number(run.total_devengado || 0));
    totalPayrollCost = r2(
      Number(run.total_devengado || 0) +
        Number(run.total_aportes_empleador || 0) +
        Number(run.total_provisiones || 0)
    );
    payrollSource = 'payroll_run';
    lastClosedPeriod = run.period_month_year;
  } else {
    const empRes = await pool.query(
      `SELECT COALESCE(SUM(COALESCE(basic_salary, 0) + COALESCE(allowances, 0) + COALESCE(transport_allowance, 0)), 0) AS total_base
       FROM employees
       WHERE client_id = $1
         AND is_active = TRUE
         AND COALESCE(contract_type, 'indefinido') != 'servicios'`,
      [clientId]
    );
    basePayroll = r2(Number(empRes.rows[0]?.total_base || 0));
    totalPayrollCost = r2(basePayroll * 1.495);
  }

  // 3. Inversiones CAPEX y Deudas (ordenadas por tasa mensual DESC para IA CFO)
  const [invRes, loanRes] = await Promise.all([
    pool.query(`SELECT * FROM enterprise_initial_investment WHERE client_id = $1 ORDER BY created_at ASC`, [clientId]),
    pool.query(
      `SELECT * FROM enterprise_loans WHERE client_id = $1 AND is_active = TRUE ORDER BY monthly_interest_rate DESC, created_at ASC`,
      [clientId]
    ),
  ]);
  const investments = invRes.rows;
  const totalInitialInvestment = r2(investments.reduce((s, item) => s + Number(item.amount || 0), 0));
  const loans = loanRes.rows;
  const totalMonthlyDebtService = r2(loans.reduce((s, item) => s + Number(item.monthly_installment_amount || 0), 0));

  // 4. Margen Bruto Ponderado Real (90 días FV + lab_jobs, descontando Notas Crédito netas y reingresos CMV 1435%)
  const [sales90Res, itemCost90Res, cmvRestock90Res, lab90Res] = await Promise.all([
    pool.query(
      `SELECT COALESCE(SUM(
                GREATEST(0,
                  COALESCE(NULLIF(subtotal, 0), total_amount - COALESCE(tax_amount, 0))
                  - CASE
                      WHEN COALESCE(total_amount, 0) > 0 AND COALESCE(credit_note_total, 0) > 0
                      THEN LEAST(
                        COALESCE(NULLIF(subtotal, 0), total_amount - COALESCE(tax_amount, 0)),
                        COALESCE(credit_note_total, 0) * (COALESCE(NULLIF(subtotal, 0), total_amount - COALESCE(tax_amount, 0)) / total_amount)
                      )
                      ELSE 0
                    END
                )
              ), 0) AS net_sales,
              COALESCE(SUM(COALESCE(total_cost_amount, 0)), 0) AS direct_cost
       FROM invoices
       WHERE client_id = $1
         AND COALESCE(document_type, 'FV') = 'FV'
         AND invoice_number NOT LIKE 'DS-%'
         AND status NOT IN ('cancelled', 'annulled', 'anulada')
         AND created_at >= NOW() - INTERVAL '90 days'`,
      [clientId]
    ),
    pool.query(
      `SELECT COALESCE(SUM(ii.quantity * COALESCE(ii.cost_price, p.cost_price, 0)), 0) AS fallback_cost
       FROM invoice_items ii
       JOIN invoices i ON ii.invoice_id = i.id
       LEFT JOIN products p ON ii.product_id = p.id
       WHERE i.client_id = $1
         AND COALESCE(i.document_type, 'FV') = 'FV'
         AND i.invoice_number NOT LIKE 'DS-%'
         AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
         AND i.created_at >= NOW() - INTERVAL '90 days'`,
      [clientId]
    ),
    pool.query(
      `SELECT COALESCE(SUM(l.debit), 0) AS returned_cost_90d
       FROM accounting_entry_lines l
       JOIN accounting_entries ae ON l.entry_id = ae.id
       WHERE ae.client_id = $1
         AND ae.source_type = 'credit_note'
         AND ae.status = 'posted'
         AND ae.entry_date >= CURRENT_DATE - INTERVAL '90 days'
         AND l.puc_code LIKE '1435%'`,
      [clientId]
    ),
    pool.query(
      `SELECT COALESCE(SUM(lab_cost), 0) AS lab_cost
       FROM lab_jobs
       WHERE client_id = $1
         AND created_at >= NOW() - INTERVAL '90 days'
         AND COALESCE(status, '') NOT IN ('cancelado', 'cancelled')`,
      [clientId]
    ),
  ]);

  const ventasNetas90d = r2(Number(sales90Res.rows[0]?.net_sales || 0));
  const directCost90 = Number(sales90Res.rows[0]?.direct_cost || 0);
  const fallbackCost90 = Number(itemCost90Res.rows[0]?.fallback_cost || 0);
  const returnedCost90 = Number(cmvRestock90Res.rows[0]?.returned_cost_90d || 0);
  const costoProductos90d = r2(Math.max(0, (directCost90 > 0 ? directCost90 : fallbackCost90) - returnedCost90));
  const costoLab90d = r2(Number(lab90Res.rows[0]?.lab_cost || 0));

  let weightedGrossMarginRatio = 0.40;
  let marginSource: 'real_sales_90d' | 'catalog_fallback' = 'catalog_fallback';

  if (ventasNetas90d > 0) {
    const rawMargin = (ventasNetas90d - costoProductos90d - costoLab90d) / ventasNetas90d;
    weightedGrossMarginRatio = Math.max(0.10, Math.min(0.90, Number(rawMargin.toFixed(4))));
    marginSource = 'real_sales_90d';
  } else {
    const prodRes = await pool.query(`SELECT price, cost_price FROM products WHERE client_id = $1 AND price > 0`, [clientId]);
    if (prodRes.rows.length > 0) {
      let sum = 0;
      let cnt = 0;
      for (const p of prodRes.rows) {
        const pr = Number(p.price || 0);
        const co = Number(p.cost_price || 0);
        if (pr > 0 && co >= 0) {
          sum += (pr - co) / pr;
          cnt += 1;
        }
      }
      if (cnt > 0) weightedGrossMarginRatio = Math.max(0.10, Math.min(0.90, Number((sum / cnt).toFixed(4))));
    }
  }

  // 5. Puntos de Equilibrio
  const totalOperationalFixedCosts = r2(totalPayrollCost + fixedExpensesCurrentMonth);
  const breakEvenAccounting = r2(totalOperationalFixedCosts / weightedGrossMarginRatio);
  const breakEvenFinancialReal = r2((totalOperationalFixedCosts + totalMonthlyDebtService) / weightedGrossMarginRatio);

  // 6. Saldos Contables de Tesorería (1105 + Bancos 1110/1120 sin duplicar saldo inicial + Pasarelas 1115) y Pasivos Cero Doble Conteo
  const [ledgerCashRes, unpostedBankInitRes, payablesLedgerRes, unpostedPayableExpRes, exp2335CurMonthRes] =
    await Promise.all([
      pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN l.puc_code LIKE '1105%' THEN (l.debit - l.credit) ELSE 0 END), 0) AS cash_1105,
           COALESCE(SUM(CASE WHEN l.puc_code LIKE '1110%' OR l.puc_code LIKE '1120%' THEN (l.debit - l.credit) ELSE 0 END), 0) AS banks_ledger,
           COALESCE(SUM(CASE WHEN l.puc_code LIKE '1115%' THEN (l.debit - l.credit) ELSE 0 END), 0) AS transit_1115
         FROM accounting_entry_lines l
         JOIN accounting_entries ae ON l.entry_id = ae.id
         WHERE ae.client_id = $1 AND ae.status = 'posted'
           AND (l.puc_code LIKE '1105%' OR l.puc_code LIKE '1110%' OR l.puc_code LIKE '1120%' OR l.puc_code LIKE '1115%')`,
        [clientId]
      ),
      pool.query(
        `SELECT COALESCE(SUM(COALESCE(b.initial_balance, 0)), 0) AS unposted_init
         FROM business_bank_accounts b
         WHERE b.client_id = $1 AND b.is_active = TRUE
           AND NOT EXISTS (
             SELECT 1 FROM accounting_entries ae
             WHERE ae.client_id = $1 AND ae.source_type = 'opening_balance'
               AND ae.source_id::text = b.id::text AND ae.status = 'posted'
           )`,
        [clientId]
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN l.puc_code LIKE '2205%' OR l.puc_code LIKE '2335%' OR l.puc_code LIKE '2365%' OR l.puc_code LIKE '2367%' OR l.puc_code LIKE '2368%' OR l.puc_code LIKE '2408%' OR l.puc_code LIKE '2412%' OR l.puc_code LIKE '2495%' OR l.puc_code LIKE '2505%' OR l.puc_code LIKE '2370%' OR l.puc_code LIKE '2380%' THEN (l.credit - l.debit) ELSE 0 END), 0) AS all_payables,
           COALESCE(SUM(CASE WHEN l.puc_code LIKE '2505%' OR l.puc_code LIKE '2370%' OR l.puc_code LIKE '2380%' THEN (l.credit - l.debit) ELSE 0 END), 0) AS payroll_payables
         FROM accounting_entry_lines l
         JOIN accounting_entries ae ON l.entry_id = ae.id
         WHERE ae.client_id = $1 AND ae.status = 'posted'`,
        [clientId]
      ),
      pool.query(
        `SELECT
           (
             SELECT COALESCE(SUM(GREATEST(0, COALESCE(m.amount, 0) - COALESCE(m.withholding_amount, 0) - COALESCE(m.paid_amount, 0))), 0)
             FROM monthly_fixed_expenses m
             WHERE m.client_id = $1
               AND COALESCE(m.status, 'active') != 'annulled'
               AND COALESCE(
                 m.payment_status,
                 CASE WHEN LOWER(COALESCE(m.payment_method, '')) IN ('por_pagar', 'credito', 'crédito') THEN 'por_pagar' ELSE 'pagado' END
               ) = 'por_pagar'
               AND NOT EXISTS (
                 SELECT 1 FROM accounting_entries ae
                 WHERE ae.client_id = $1 AND ae.source_type IN ('expense', 'support_document')
                   AND ae.source_id::text = m.id::text AND ae.status = 'posted'
               )
           ) + (
             SELECT COALESCE(SUM(GREATEST(0, COALESCE(po.total_amount, 0) - COALESCE(po.withholding_amount, 0) - COALESCE(po.paid_amount, 0))), 0)
             FROM purchase_orders po
             WHERE po.client_id = $1
               AND LOWER(COALESCE(po.status, '')) IN ('recibido', 'received')
               AND COALESCE(po.payment_status, 'por_pagar') = 'por_pagar'
               AND NOT EXISTS (
                 SELECT 1 FROM accounting_entries ae
                 WHERE ae.client_id = $1 AND ae.source_type = 'purchase_order'
                   AND ae.source_id::text = po.id::text AND ae.status = 'posted'
               )
           ) AS unposted_por_pagar`,
        [clientId]
      ),
      pool.query(
        `SELECT COALESCE(SUM(GREATEST(0, COALESCE(amount, 0) - COALESCE(withholding_amount, 0) - COALESCE(paid_amount, 0))), 0) AS bal_2335_cur
         FROM monthly_fixed_expenses
         WHERE client_id = $1
           AND COALESCE(status, 'active') != 'annulled'
           AND expense_type = 'fijo'
           AND TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM') = $2
           AND COALESCE(
             payment_status,
             CASE WHEN LOWER(COALESCE(payment_method, '')) IN ('por_pagar', 'credito', 'crédito') THEN 'por_pagar' ELSE 'pagado' END
           ) = 'por_pagar'`,
        [clientId, currentYm]
      ),
    ]);

  const cashOnHand1105 = r2(Math.max(0, Number(ledgerCashRes.rows[0]?.cash_1105 || 0)));
  const cashInBanks1110_1120 = r2(
    Math.max(0, Number(ledgerCashRes.rows[0]?.banks_ledger || 0) + Number(unpostedBankInitRes.rows[0]?.unposted_init || 0))
  );
  const gatewayTransit1115 = r2(Math.max(0, Number(ledgerCashRes.rows[0]?.transit_1115 || 0)));
  const cashAndBanksBalance = r2(cashOnHand1105 + cashInBanks1110_1120 + gatewayTransit1115);

  const ledgerPayables = Math.max(0, Number(payablesLedgerRes.rows[0]?.all_payables || 0));
  const fallbackPayables = Math.max(0, Number(unpostedPayableExpRes.rows[0]?.unposted_por_pagar || 0));
  const existingPayablesBalanceToday = r2(ledgerPayables + fallbackPayables);
  const payrollPayableToday = r2(Math.max(0, Number(payablesLedgerRes.rows[0]?.payroll_payables || 0)));
  const existing2335CurrentMonth = r2(Math.max(0, Number(exp2335CurMonthRes.rows[0]?.bal_2335_cur || 0)));

  // 7. Cartera Real a 30 / 60 / 90 días y Promedio Mensual de Ventas NUEVAS de Contado (sin abonos de cuotas!)
  const [recRes, newCashSalesRes] = await Promise.all([
    pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN ii.due_date <= (CURRENT_DATE + INTERVAL '30 days') THEN GREATEST(0, ii.amount - COALESCE(ii.paid_amount, 0)) ELSE 0 END), 0) AS rec_30,
         COALESCE(SUM(CASE WHEN ii.due_date <= (CURRENT_DATE + INTERVAL '60 days') THEN GREATEST(0, ii.amount - COALESCE(ii.paid_amount, 0)) ELSE 0 END), 0) AS rec_60,
         COALESCE(SUM(CASE WHEN ii.due_date <= (CURRENT_DATE + INTERVAL '90 days') THEN GREATEST(0, ii.amount - COALESCE(ii.paid_amount, 0)) ELSE 0 END), 0) AS rec_90
       FROM invoice_installments ii
       JOIN invoices i ON ii.invoice_id = i.id
       WHERE i.client_id = $1
         AND ii.status != 'paid'
         AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
         AND COALESCE(i.document_type, 'FV') = 'FV'`,
      [clientId]
    ),
    pool.query(
      `SELECT COALESCE(SUM(
         GREATEST(0,
           CASE
             WHEN LOWER(COALESCE(i.payment_method, 'efectivo')) NOT IN ('credito', 'crédito', 'cuotas', 'por_cuotas')
               THEN COALESCE(NULLIF(i.subtotal, 0), i.total_amount - COALESCE(i.tax_amount, 0))
                    - CASE
                        WHEN COALESCE(i.total_amount, 0) > 0 AND COALESCE(i.credit_note_total, 0) > 0
                        THEN LEAST(
                          COALESCE(NULLIF(i.subtotal, 0), i.total_amount - COALESCE(i.tax_amount, 0)),
                          COALESCE(i.credit_note_total, 0) * (COALESCE(NULLIF(i.subtotal, 0), i.total_amount - COALESCE(i.tax_amount, 0)) / i.total_amount)
                        )
                        ELSE 0
                      END
             ELSE GREATEST(0,
               LEAST(COALESCE(ip.initial_payment, 0), COALESCE(NULLIF(i.subtotal, 0), i.total_amount - COALESCE(i.tax_amount, 0)))
               - CASE
                   WHEN COALESCE(i.total_amount, 0) > 0 AND COALESCE(i.credit_note_total, 0) > 0
                   THEN LEAST(
                     LEAST(COALESCE(ip.initial_payment, 0), COALESCE(NULLIF(i.subtotal, 0), i.total_amount - COALESCE(i.tax_amount, 0))),
                     COALESCE(i.credit_note_total, 0) * (LEAST(COALESCE(ip.initial_payment, 0), COALESCE(NULLIF(i.subtotal, 0), i.total_amount - COALESCE(i.tax_amount, 0))) / i.total_amount)
                   )
                   ELSE 0
                 END
             )
           END
         )
       ), 0) AS cash_sales_90d
       FROM invoices i
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(COALESCE(ii.paid_amount, 0)), 0) AS initial_payment
         FROM invoice_installments ii
         WHERE ii.invoice_id = i.id
           AND ii.installment_number = 0
           AND ii.status IN ('paid', 'partially_paid')
       ) ip ON TRUE
       WHERE i.client_id = $1
         AND COALESCE(i.document_type, 'FV') = 'FV'
         AND i.invoice_number NOT LIKE 'DS-%'
         AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
         AND i.created_at >= NOW() - INTERVAL '90 days'`,
      [clientId]
    ),
  ]);

  const receivables30d = r2(Number(recRes.rows[0]?.rec_30 || 0));
  const receivables60d = r2(Number(recRes.rows[0]?.rec_60 || 0));
  const receivables90d = r2(Number(recRes.rows[0]?.rec_90 || 0));
  const avgMonthlyNewCashSales = r2(Number(newCashSalesRes.rows[0]?.cash_sales_90d || 0) / 3);

  const calcProjectedCash = (days: number) => {
    const months = days / 30;
    const futurePayroll = totalPayrollCost * Math.max(0, months - (payrollPayableToday > 0 ? 1 : 0));
    const futureFixed = Math.max(0, fixedExpensesCurrentMonth * months - existing2335CurrentMonth);
    const futureDebt = totalMonthlyDebtService * months;
    const rec = days <= 30 ? receivables30d : days <= 60 ? receivables60d : receivables90d;
    return r2(
      cashAndBanksBalance +
        rec +
        avgMonthlyNewCashSales * months * weightedGrossMarginRatio -
        existingPayablesBalanceToday -
        futurePayroll -
        futureFixed -
        futureDebt
    );
  };

  const projectedCash30d = calcProjectedCash(30);
  const projectedCash60d = calcProjectedCash(60);
  const projectedCash90d = calcProjectedCash(90);

  const monthlyOutflow = totalOperationalFixedCosts + totalMonthlyDebtService;
  const runwayMonths = monthlyOutflow > 0 ? r2(cashAndBanksBalance / monthlyOutflow) : 0;

  const avgMonthlyGrossMarginReal = (ventasNetas90d - costoProductos90d - costoLab90d) / 3;
  const realMonthlyFreeCash = r2(avgMonthlyGrossMarginReal - fixedExpensesAvg3m - totalPayrollCost - totalMonthlyDebtService);
  const paybackMonths = realMonthlyFreeCash > 0 && totalInitialInvestment > 0
    ? Math.ceil(totalInitialInvestment / realMonthlyFreeCash)
    : null;

  const liquidityStatus: 'saludable' | 'alerta' | 'critico' =
    projectedCash30d < 0 || cashAndBanksBalance <= 0
      ? 'critico'
      : projectedCash60d < monthlyOutflow * 0.5 || runwayMonths < 1.5
      ? 'alerta'
      : 'saludable';

  // 8. Contexto adicional para IA CFO (Top 5 rubros PUC mes actual vs anterior + insights reales)
  const [catCompRes, insightsInvRes, insightsDayRes] = await Promise.all([
    pool.query(
      `SELECT COALESCE(puc_code, '529595') AS puc_code, COALESCE(category, 'otros') AS category,
              COALESCE(SUM(CASE WHEN TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM') = $2 THEN amount ELSE 0 END), 0) AS current_month,
              COALESCE(SUM(CASE WHEN TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM') = $3 THEN amount ELSE 0 END), 0) AS previous_month
       FROM monthly_fixed_expenses
       WHERE client_id = $1 AND COALESCE(status, 'active') != 'annulled'
         AND TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM') IN ($2, $3)
       GROUP BY COALESCE(puc_code, '529595'), COALESCE(category, 'otros')
       ORDER BY current_month DESC
       LIMIT 5`,
      [clientId, currentYm, prevYm]
    ),
    pool.query(
      `SELECT COALESCE(AVG(total_amount), 0) AS avg_ticket, COUNT(*)::int AS total_invoices
       FROM invoices
       WHERE client_id = $1 AND COALESCE(document_type, 'FV') = 'FV' AND invoice_number NOT LIKE 'DS-%'
         AND status NOT IN ('cancelled', 'annulled', 'anulada')`,
      [clientId]
    ),
    pool.query(
      `SELECT EXTRACT(DOW FROM created_at) AS dow, SUM(total_amount) AS total
       FROM invoices
       WHERE client_id = $1 AND COALESCE(document_type, 'FV') = 'FV' AND invoice_number NOT LIKE 'DS-%'
         AND status NOT IN ('cancelled', 'annulled', 'anulada')
       GROUP BY dow ORDER BY total ASC LIMIT 1`,
      [clientId]
    ),
  ]);

  const daysMap: Record<number, string> = {
    0: 'Domingo', 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado',
  };
  const lowestSalesDay = insightsDayRes.rows[0] ? daysMap[Number(insightsDayRes.rows[0].dow)] || 'Martes' : 'Martes';

  return {
    payroll: {
      basePayroll,
      socialBenefitsRate: 0.495,
      totalPayrollCost,
      payrollSource,
      lastClosedPeriod,
    },
    fixedExpenses: {
      totalFixedExpenses: fixedExpensesCurrentMonth,
      fixedExpensesAvg3m,
    },
    investments: {
      list: investments,
      totalInitialInvestment,
    },
    loans: {
      list: loans,
      totalMonthlyDebtService,
    },
    metrics: {
      avgMarginRatio: weightedGrossMarginRatio,
      marginSource,
      ventasNetas90d,
      costoProductos90d,
      costoLab90d,
      totalOperationalFixedCosts,
      breakEvenAccounting,
      breakEvenFinancialReal,
    },
    liquidity: {
      cashAndBanksBalance,
      cashOnHand1105,
      cashInBanks1110_1120,
      gatewayTransit1115,
      existingPayablesBalanceToday,
      payrollPayableToday,
      existing2335CurrentMonth,
      avgMonthlyNewCashSales,
      receivables30d,
      receivables60d,
      receivables90d,
      projectedCash30d,
      projectedCash60d,
      projectedCash90d,
      runwayMonths,
      realMonthlyFreeCash,
      paybackMonths,
      liquidityStatus,
    },
    context: {
      topExpenseCategories: catCompRes.rows.map((r) => ({
        puc_code: String(r.puc_code),
        category: String(r.category),
        current_month: r2(Number(r.current_month || 0)),
        previous_month: r2(Number(r.previous_month || 0)),
      })),
      growthInsights: {
        real_avg_ticket: Math.round(Number(insightsInvRes.rows[0]?.avg_ticket || 0)),
        total_invoices: Number(insightsInvRes.rows[0]?.total_invoices || 0),
        lowest_sales_day: lowestSalesDay,
      },
    },
  };
}

/**
 * Simulador determinístico instantáneo "¿Qué pasa si...?" (< 50ms, sin IA).
 */
export async function simulateFinancialScenario(
  clientId: string,
  params: {
    extraMonthlyPayroll?: number;
    extraMonthlyExpense?: number;
    newLoanAmount?: number;
    newLoanRateMonthly?: number;
    newLoanTermMonths?: number;
    priceIncreasePct?: number;
    capexPurchaseAmount?: number;
  }
) {
  const base = await computeDeterministicFinancialModel(clientId);

  const extraPayroll = Math.max(0, Number(params.extraMonthlyPayroll || 0));
  const extraExpense = Math.max(0, Number(params.extraMonthlyExpense || 0));
  const newLoanAmt = Math.max(0, Number(params.newLoanAmount || 0));
  const newLoanRate = Math.max(0, Number(params.newLoanRateMonthly || 0)) / 100;
  const newLoanTerm = Math.max(1, Math.round(Number(params.newLoanTermMonths || 12)));
  const priceIncPct = Number(params.priceIncreasePct || 0);
  const capexAmt = Math.max(0, Number(params.capexPurchaseAmount || 0));

  let addedInstallment = 0;
  if (newLoanAmt > 0) {
    if (newLoanRate > 0) {
      addedInstallment = newLoanAmt * ((newLoanRate * Math.pow(1 + newLoanRate, newLoanTerm)) / (Math.pow(1 + newLoanRate, newLoanTerm) - 1));
    } else {
      addedInstallment = newLoanAmt / newLoanTerm;
    }
  }

  // Efecto precio en margen: nuevoMargen = 1 - (1 - M_base) / (1 + deltaPrecio)
  const priceFactor = 1 + priceIncPct / 100;
  const newMarginRatio = priceFactor > 0.2
    ? Math.max(0.10, Math.min(0.92, 1 - (1 - base.metrics.avgMarginRatio) / priceFactor))
    : base.metrics.avgMarginRatio;

  const newPayrollCost = base.payroll.totalPayrollCost + extraPayroll * 1.495;
  const newFixedCost = base.fixedExpenses.totalFixedExpenses + extraExpense;
  const newOpFixed = newPayrollCost + newFixedCost;
  const newDebtService = base.loans.totalMonthlyDebtService + addedInstallment;

  const newBreakEvenAccounting = r2(newOpFixed / newMarginRatio);
  const newBreakEvenReal = r2((newOpFixed + newDebtService) / newMarginRatio);

  const newCashNow = base.liquidity.cashAndBanksBalance + newLoanAmt - capexAmt;
  const calcSimCash = (days: number) => {
    const months = days / 30;
    const futurePayroll = newPayrollCost * Math.max(0, months - (base.liquidity.payrollPayableToday > 0 ? 1 : 0));
    const futureFixed = Math.max(0, newFixedCost * months - base.liquidity.existing2335CurrentMonth);
    const futureDebt = newDebtService * months;
    const rec = days <= 30 ? base.liquidity.receivables30d : days <= 60 ? base.liquidity.receivables60d : base.liquidity.receivables90d;
    return r2(
      newCashNow +
        rec +
        base.liquidity.avgMonthlyNewCashSales * months * newMarginRatio -
        base.liquidity.existingPayablesBalanceToday -
        futurePayroll -
        futureFixed -
        futureDebt
    );
  };

  const newCash30d = calcSimCash(30);
  const newCash60d = calcSimCash(60);
  const newCash90d = calcSimCash(90);

  const newMonthlyOutflow = newOpFixed + newDebtService;
  const newRunwayMonths = newMonthlyOutflow > 0 ? r2(newCashNow / newMonthlyOutflow) : 0;
  const deltaRunwayMonths = r2(newRunwayMonths - base.liquidity.runwayMonths);

  const estAvgMonthlySales = base.metrics.ventasNetas90d / 3;
  const newAvgGrossMargin = estAvgMonthlySales * newMarginRatio;
  const newFreeCash = r2(newAvgGrossMargin - (base.fixedExpenses.fixedExpensesAvg3m + extraExpense) - newPayrollCost - newDebtService);
  const totalInvSim = base.investments.totalInitialInvestment + capexAmt;
  const newPaybackMonths = newFreeCash > 0 && totalInvSim > 0 ? Math.ceil(totalInvSim / newFreeCash) : null;

  return {
    baseSnapshot: {
      breakEvenReal: base.metrics.breakEvenFinancialReal,
      paybackMonths: base.liquidity.paybackMonths,
      cash30d: base.liquidity.projectedCash30d,
      cash60d: base.liquidity.projectedCash60d,
      cash90d: base.liquidity.projectedCash90d,
      runwayMonths: base.liquidity.runwayMonths,
    },
    simulated: {
      addedMonthlyInstallment: r2(addedInstallment),
      newMarginRatio: Number(newMarginRatio.toFixed(4)),
      newBreakEvenAccounting,
      newBreakEvenReal,
      newPaybackMonths,
      newCash30d,
      newCash60d,
      newCash90d,
      newRunwayMonths,
      deltaRunwayMonths,
      newFreeCash,
    },
  };
}

/**
 * Fase 4 (Sección 5.2): Plan Estratégico por Etapas con @google/genai (IA CFO).
 */
export async function generateAiCfoStrategy(
  clientId: string,
  params: { desiredMonthlyProfit?: number; focusGoal?: 'equilibrio' | 'liquidez' | 'pagar_deuda' },
  createdBy: string
) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY no configurada en el servidor para IA CFO.');
  }

  const snapshot = await computeDeterministicFinancialModel(clientId);
  const desiredProfit = Math.max(0, Number(params.desiredMonthlyProfit || 0));
  const focusGoal = params.focusGoal || 'equilibrio';
  const currentYm = getBogotaYearMonth();

  const promptPayload = {
    focus_goal: focusGoal,
    desired_monthly_profit_cop: desiredProfit,
    break_even_real_cop: snapshot.metrics.breakEvenFinancialReal,
    break_even_accounting_cop: snapshot.metrics.breakEvenAccounting,
    current_monthly_sales_avg_cop: r2(snapshot.metrics.ventasNetas90d / 3),
    weighted_gross_margin_ratio: snapshot.metrics.avgMarginRatio,
    total_operational_fixed_costs_cop: snapshot.metrics.totalOperationalFixedCosts,
    total_monthly_debt_service_cop: snapshot.loans.totalMonthlyDebtService,
    cash_and_banks_balance_cop: snapshot.liquidity.cashAndBanksBalance,
    receivables_30d_cop: snapshot.liquidity.receivables30d,
    existing_payables_today_cop: snapshot.liquidity.existingPayablesBalanceToday,
    projected_cash_30d_cop: snapshot.liquidity.projectedCash30d,
    projected_cash_60d_cop: snapshot.liquidity.projectedCash60d,
    projected_cash_90d_cop: snapshot.liquidity.projectedCash90d,
    runway_months: snapshot.liquidity.runwayMonths,
    real_monthly_free_cash_cop: snapshot.liquidity.realMonthlyFreeCash,
    payback_months: snapshot.liquidity.paybackMonths,
    top_expense_categories_puc: snapshot.context.topExpenseCategories,
    loans_sorted_by_rate_desc: snapshot.loans.list.map((l) => ({
      bank_name: l.bank_name,
      puc_code: l.puc_code || '210530',
      loan_amount: Number(l.loan_amount || 0),
      monthly_interest_rate: Number(l.monthly_interest_rate || 0),
      monthly_installment_amount: Number(l.monthly_installment_amount || 0),
    })),
    growth_insights: snapshot.context.growthInsights,
  };

  const promptText = `Eres el Director Financiero (CFO) de Frant ERP para pymes en Colombia.
Analiza ÚNICAMENTE este JSON determinístico de métricas reales del negocio (PROHIBIDO inventar cifras fuera de estos datos o cambiar saldos):
${JSON.stringify(promptPayload)}

Devuelve EXCLUSIVAMENTE un objeto JSON válido (sin markdown) con esta estructura exacta:
{
  "diagnostico_ejecutivo": "Resumen directo de máximo 3 líneas basado solo en métricas reales.",
  "semaforo_liquidez": "critico" | "alerta" | "saludable",
  "etapa_1_equilibrio": {
    "meta_venta_mensual": number,
    "meta_venta_diaria_26d": number,
    "brecha_actual_pesos": number,
    "acciones_concretas": [
      { "titulo": string, "detalle": string, "impacto_estimado_mes": number, "modulo_erp": "Cartera" | "Gastos" | "Precios" | "Ventas" }
    ]
  },
  "etapa_2_liquidez_y_deuda": {
    "fondo_reserva_objetivo_3m": number,
    "meses_estimados_para_meta": number,
    "estrategia_excedentes_pct": { "reserva_liquidez": number, "abono_deuda_2105": number, "reinversion_inventario": number },
    "orden_pago_prestamos": [{ "banco": string, "puc_code": string, "tasa_mensual": number, "motivo": string }]
  },
  "alertas_riesgo_puc": [string]
}`;

  const ai = new GoogleGenAI({ apiKey });
  let lastErr: any = null;

  for (const modelName of GEMINI_TOOLS_MODELS) {
    try {
      const config = buildGeminiConfig(modelName, {
        responseMimeType: 'application/json',
        temperature: 0.2,
      });
      const result: any = await ai.models.generateContent({
        model: modelName,
        contents: promptText,
        config,
      });

      const rawText = result.text || result.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
      const aiPlan = JSON.parse(cleaned);
      const promptTokens = Number(result.usageMetadata?.promptTokenCount || 0);
      const outputTokens = Number(result.usageMetadata?.candidatesTokenCount || 0);
      const apiCostUsd = estimateGeminiCostUsd(modelName, promptTokens, outputTokens);

      await pool.query(
        `INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)
         VALUES ($1, 'IA_CFO_PLANNING', $2, $3, $4, $5, $6)`,
        [clientId, `Generar estrategia CFO (${focusGoal})`, cleaned.slice(0, 4000), promptTokens, outputTokens, apiCostUsd]
      );

      const saved = await pool.query(
        `INSERT INTO financial_ai_plans (client_id, period_month_year, model_used, prompt_tokens, output_tokens, snapshot_metrics, ai_plan, created_by)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)
         RETURNING *`,
        [
          clientId,
          currentYm,
          modelName,
          promptTokens,
          outputTokens,
          JSON.stringify(promptPayload),
          JSON.stringify(aiPlan),
          createdBy,
        ]
      );

      return {
        planRecord: saved.rows[0],
        aiPlan,
        modelUsed: modelName,
        tokens: { promptTokens, outputTokens, apiCostUsd },
        snapshotMetrics: promptPayload,
      };
    } catch (err: any) {
      lastErr = err;
      console.warn(`[IA CFO] Fallback desde ${modelName}: ${err?.message}`);
    }
  }

  throw new Error(lastErr?.message || 'No se pudo generar estrategia IA CFO con ninguno de los modelos Gemini.');
}

export async function getLatestAiCfoStrategy(clientId: string) {
  const res = await pool.query(
    `SELECT * FROM financial_ai_plans WHERE client_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [clientId]
  );
  return res.rows[0] || null;
}
