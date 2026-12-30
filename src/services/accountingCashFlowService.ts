import { pool } from '../database/postgres';

const CREDIT_METHODS = ['credito', 'crédito', 'cuotas', 'por_cuotas'];
const CREDIT_METHODS_SQL = `('credito', 'crédito', 'cuotas', 'por_cuotas')`;

const PAYMENT_METHOD_ALIASES: Record<string, string> = {
  efectivo: 'efectivo',
  contado: 'efectivo',
  transferencia: 'transferencia',
  tarjeta: 'tarjeta_credito',
  tarjeta_credito: 'tarjeta_credito',
  tarjeta_debito: 'tarjeta_debito',
  cuotas: 'credito',
  por_cuotas: 'credito',
  credito: 'credito',
  'crédito': 'credito',
  sistecredito: 'sistecredito',
  addi: 'addi',
};

function normalizeChannelKey(rawMethod: string | null | undefined, fallback = 'efectivo'): string {
  const m = String(rawMethod || '').toLowerCase().trim();
  if (!m || CREDIT_METHODS.includes(m)) return fallback;
  return PAYMENT_METHOD_ALIASES[m] || m;
}

const LOCAL_INV_CREATED_EXPR =
  `((i.created_at AT TIME ZONE COALESCE(NULLIF(current_setting('TIMEZONE', true), ''), 'UTC')) AT TIME ZONE COALESCE(c.timezone, 'America/Bogota'))`;
const LOCAL_INST_PAID_EXPR =
  `((COALESCE(ii.paid_at, i.created_at) AT TIME ZONE COALESCE(NULLIF(current_setting('TIMEZONE', true), ''), 'UTC')) AT TIME ZONE COALESCE(c.timezone, 'America/Bogota'))`;

export interface AccountingCashSummaryResult {
  total_revenue: number;
  total_billed_revenue: number;
  credit_financed_pending: number;
  collected_from_current_period: number;
  collected_from_prior_credit: number;
  total_invoices: number;
  average_ticket: number;
  by_payment_method: Array<{ method: string; count: number; total: number }>;
}

/**
 * Calcula el recaudo efectivo real del período (contado + abonos iniciales + cuotas cobradas en rango)
 * evitando inflar ingresos con saldos financiados a crédito/cuotas pendientes por cobrar.
 */
export async function getAccountingCashSummary(params: {
  clientId: string;
  dateFromStr: string;
  dateToStr: string;
}): Promise<AccountingCashSummaryResult> {
  const { clientId, dateFromStr, dateToStr } = params;

  const [directRes, installmentsRes, billedRes] = await Promise.all([
    pool.query(
      `SELECT LOWER(COALESCE(i.payment_method, 'efectivo')) AS method,
              COUNT(*)::int AS count,
              COALESCE(SUM(GREATEST(0, i.total_amount - COALESCE(i.credit_note_total, 0))), 0)::numeric AS total
       FROM invoices i
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.client_id = $1
         AND ${LOCAL_INV_CREATED_EXPR} >= $2::timestamp
         AND ${LOCAL_INV_CREATED_EXPR} <= $3::timestamp
         AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
         AND COALESCE(i.document_type, 'FV') = 'FV'
         AND i.invoice_number NOT LIKE 'DS-%'
         AND (
           LOWER(COALESCE(i.payment_method, 'efectivo')) NOT IN ${CREDIT_METHODS_SQL}
           OR (
             i.status = 'paid'
             AND NOT EXISTS (SELECT 1 FROM invoice_installments ii0 WHERE ii0.invoice_id = i.id)
           )
         )
       GROUP BY LOWER(COALESCE(i.payment_method, 'efectivo'))`,
      [clientId, dateFromStr, dateToStr]
    ),
    pool.query(
      `SELECT LOWER(COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'efectivo')) AS method,
              COUNT(*)::int AS count,
              COALESCE(SUM(ii.paid_amount), 0)::numeric AS total,
              COALESCE(SUM(CASE
                WHEN ${LOCAL_INV_CREATED_EXPR} >= $2::timestamp AND ${LOCAL_INV_CREATED_EXPR} <= $3::timestamp
                THEN ii.paid_amount ELSE 0
              END), 0)::numeric AS current_period_total,
              COALESCE(SUM(CASE
                WHEN ${LOCAL_INV_CREATED_EXPR} < $2::timestamp OR ${LOCAL_INV_CREATED_EXPR} > $3::timestamp
                THEN ii.paid_amount ELSE 0
              END), 0)::numeric AS prior_period_total
       FROM invoice_installments ii
       JOIN invoices i ON i.id = ii.invoice_id
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.client_id = $1
         AND COALESCE(i.document_type, 'FV') = 'FV'
         AND i.invoice_number NOT LIKE 'DS-%'
         AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
         AND LOWER(COALESCE(i.payment_method, 'efectivo')) IN ${CREDIT_METHODS_SQL}
         AND ii.status IN ('paid', 'partially_paid')
         AND COALESCE(ii.paid_amount, 0) > 0
         AND ${LOCAL_INST_PAID_EXPR} >= $2::timestamp
         AND ${LOCAL_INST_PAID_EXPR} <= $3::timestamp
       GROUP BY LOWER(COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'efectivo'))`,
      [clientId, dateFromStr, dateToStr]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total_invoices,
              COALESCE(SUM(GREATEST(0, i.total_amount - COALESCE(i.credit_note_total, 0))), 0)::numeric AS total_billed,
              COALESCE(SUM(
                CASE
                  WHEN LOWER(COALESCE(i.payment_method, 'efectivo')) IN ${CREDIT_METHODS_SQL}
                  THEN GREATEST(
                    0,
                    GREATEST(0, i.total_amount - COALESCE(i.credit_note_total, 0)) - COALESCE((
                      SELECT SUM(COALESCE(ii.paid_amount, 0))
                      FROM invoice_installments ii
                      WHERE ii.invoice_id = i.id AND ii.status IN ('paid', 'partially_paid')
                    ), CASE WHEN i.status = 'paid' THEN GREATEST(0, i.total_amount - COALESCE(i.credit_note_total, 0)) ELSE 0 END)
                  )
                  ELSE 0
                END
              ), 0)::numeric AS credit_pending
       FROM invoices i
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.client_id = $1
         AND ${LOCAL_INV_CREATED_EXPR} >= $2::timestamp
         AND ${LOCAL_INV_CREATED_EXPR} <= $3::timestamp
         AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
         AND COALESCE(i.document_type, 'FV') = 'FV'
         AND i.invoice_number NOT LIKE 'DS-%'`,
      [clientId, dateFromStr, dateToStr]
    ),
  ]);

  const groupedMap = new Map<string, { method: string; count: number; total: number }>();
  let collectedTotal = 0;

  const accumulateRows = (rows: Array<{ method: string; count: number | string; total: string }>, defaultKey: string) => {
    for (const r of rows) {
      const mappedKey = CREDIT_METHODS.includes(String(r.method || '').toLowerCase().trim())
        ? defaultKey
        : normalizeChannelKey(r.method, defaultKey);
      const amt = Math.round(parseFloat(r.total || '0') * 100) / 100;
      const cnt = Number(r.count || 0);
      if (amt <= 0 && cnt <= 0) continue;
      collectedTotal += amt;
      const prev = groupedMap.get(mappedKey);
      if (prev) {
        prev.count += cnt;
        prev.total += amt;
      } else {
        groupedMap.set(mappedKey, { method: mappedKey, count: cnt, total: amt });
      }
    }
  };

  accumulateRows(directRes.rows, 'efectivo');
  accumulateRows(installmentsRes.rows, 'efectivo');

  const directCollected = directRes.rows.reduce(
    (s: number, r: any) => s + Math.round(parseFloat(r.total || '0') * 100) / 100,
    0
  );
  const currentPeriodInstallments = installmentsRes.rows.reduce(
    (s: number, r: any) => s + Math.round(parseFloat(r.current_period_total || '0') * 100) / 100,
    0
  );
  const priorPeriodInstallments = installmentsRes.rows.reduce(
    (s: number, r: any) => s + Math.round(parseFloat(r.prior_period_total || '0') * 100) / 100,
    0
  );

  const billedRow = billedRes.rows[0] || {};
  const totalInvoices = Number(billedRow.total_invoices || 0);
  const totalBilled = Math.round(parseFloat(billedRow.total_billed || '0') * 100) / 100;
  const creditPending = Math.round(parseFloat(billedRow.credit_pending || '0') * 100) / 100;
  const totalRevenue = Math.round(collectedTotal * 100) / 100;
  const collectedFromCurrentPeriod = Math.round((directCollected + currentPeriodInstallments) * 100) / 100;
  const collectedFromPriorCredit = Math.round(priorPeriodInstallments * 100) / 100;

  const byPaymentMethod = Array.from(groupedMap.values()).sort((a, b) => b.total - a.total);
  const averageTicket = totalInvoices > 0 ? totalRevenue / totalInvoices : 0;

  return {
    total_revenue: totalRevenue,
    total_billed_revenue: totalBilled,
    credit_financed_pending: creditPending,
    collected_from_current_period: collectedFromCurrentPeriod,
    collected_from_prior_credit: collectedFromPriorCredit,
    total_invoices: totalInvoices,
    average_ticket: averageTicket,
    by_payment_method: byPaymentMethod,
  };
}

/**
 * Tendencia diaria basada en recaudo real (contado del día + abonos/cuotas cobrados ese día).
 */
export async function getAccountingCashDailyTrend(params: {
  clientId: string;
  dateFromStr: string;
  dateToStr: string;
}): Promise<Array<{ date: string; revenue: number; count: number }>> {
  const { clientId, dateFromStr, dateToStr } = params;
  const res = await pool.query(
    `SELECT day_key AS date,
            COALESCE(SUM(amt), 0)::numeric AS revenue,
            COALESCE(SUM(cnt), 0)::int AS count
     FROM (
       SELECT TO_CHAR(${LOCAL_INV_CREATED_EXPR}, 'YYYY-MM-DD') AS day_key,
              GREATEST(0, i.total_amount - COALESCE(i.credit_note_total, 0)) AS amt,
              1 AS cnt
       FROM invoices i
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.client_id = $1
         AND ${LOCAL_INV_CREATED_EXPR} >= $2::timestamp
         AND ${LOCAL_INV_CREATED_EXPR} <= $3::timestamp
         AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
         AND COALESCE(i.document_type, 'FV') = 'FV'
         AND i.invoice_number NOT LIKE 'DS-%'
         AND (
           LOWER(COALESCE(i.payment_method, 'efectivo')) NOT IN ${CREDIT_METHODS_SQL}
           OR (
             i.status = 'paid'
             AND NOT EXISTS (SELECT 1 FROM invoice_installments ii0 WHERE ii0.invoice_id = i.id)
           )
         )
       UNION ALL
       SELECT TO_CHAR(${LOCAL_INST_PAID_EXPR}, 'YYYY-MM-DD') AS day_key,
              ii.paid_amount AS amt,
              1 AS cnt
       FROM invoice_installments ii
       JOIN invoices i ON i.id = ii.invoice_id
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.client_id = $1
         AND COALESCE(i.document_type, 'FV') = 'FV'
         AND i.invoice_number NOT LIKE 'DS-%'
         AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
         AND LOWER(COALESCE(i.payment_method, 'efectivo')) IN ${CREDIT_METHODS_SQL}
         AND ii.status IN ('paid', 'partially_paid')
         AND COALESCE(ii.paid_amount, 0) > 0
         AND ${LOCAL_INST_PAID_EXPR} >= $2::timestamp
         AND ${LOCAL_INST_PAID_EXPR} <= $3::timestamp
     ) movements
     GROUP BY day_key
     ORDER BY day_key ASC`,
    [clientId, dateFromStr, dateToStr]
  );

  return res.rows.map((r: { date: string; revenue: string; count: string }) => ({
    date: r.date,
    revenue: Math.round(parseFloat(r.revenue || '0') * 100) / 100,
    count: Number(r.count || 0),
  }));
}

/**
 * Listado detallado de facturas de Contabilidad mostrando monto facturado y monto realmente recaudado.
 */
export async function getAccountingInvoicesWithCollected(params: {
  clientId: string;
  dateFromStr: string;
  dateToStr: string;
}) {
  const { clientId, dateFromStr, dateToStr } = params;
  const res = await pool.query(
    `SELECT i.id, i.invoice_number, i.customer_name, i.customer_phone,
            i.total_amount, COALESCE(i.subtotal, i.total_amount) AS subtotal,
            COALESCE(i.tax_amount, 0) AS tax_amount,
            COALESCE(i.credit_note_total, 0) AS credit_note_total,
            i.status, i.payment_method, i.created_at,
            COALESCE(i.seller_name, NULLIF(TRIM(CONCAT(e.name, ' ', e.last_name)), ''), 'Sin asignar') AS seller_name,
            (LOWER(COALESCE(i.payment_method, 'efectivo')) IN ${CREDIT_METHODS_SQL}) AS is_credit_sale,
            CASE
              WHEN LOWER(COALESCE(i.payment_method, 'efectivo')) NOT IN ${CREDIT_METHODS_SQL}
                THEN GREATEST(0, i.total_amount - COALESCE(i.credit_note_total, 0))
              WHEN EXISTS (SELECT 1 FROM invoice_installments ii0 WHERE ii0.invoice_id = i.id)
                THEN LEAST(
                  GREATEST(0, i.total_amount - COALESCE(i.credit_note_total, 0)),
                  COALESCE((
                    SELECT SUM(COALESCE(ii.paid_amount, 0))
                    FROM invoice_installments ii
                    WHERE ii.invoice_id = i.id AND ii.status IN ('paid', 'partially_paid')
                  ), 0)
                )
              WHEN i.status = 'paid'
                THEN GREATEST(0, i.total_amount - COALESCE(i.credit_note_total, 0))
              ELSE 0
            END AS collected_amount
     FROM invoices i
     LEFT JOIN clients c ON c.id = i.client_id
     LEFT JOIN employees e ON i.seller_employee_id = e.id
     WHERE i.client_id = $1
       AND ${LOCAL_INV_CREATED_EXPR} >= $2::timestamp
       AND ${LOCAL_INV_CREATED_EXPR} <= $3::timestamp
       AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
       AND COALESCE(i.document_type, 'FV') = 'FV'
       AND i.invoice_number NOT LIKE 'DS-%'
     ORDER BY i.created_at DESC`,
    [clientId, dateFromStr, dateToStr]
  );

  return res.rows.map((row: Record<string, unknown>) => {
    const netTotal = Math.max(0, Number(row.total_amount || 0) - Number(row.credit_note_total || 0));
    const collected = Math.round(Number(row.collected_amount || 0) * 100) / 100;
    const pendingBalance = Math.max(0, Math.round((netTotal - collected) * 100) / 100);
    return {
      ...row,
      collected_amount: collected,
      pending_balance: pendingBalance,
    };
  });
}
