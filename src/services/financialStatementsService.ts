import { pool } from '../database/postgres';
import { getTenantLocalDateStr, getTenantLocalYearMonth } from '../utils/dateTime';

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export interface CompanyFiscalHeader {
  name: string;
  nit: string;
  address: string;
  phone: string;
  legal_representative_name: string;
  legal_representative_doc: string;
  accountant_name: string;
  accountant_tp: string;
}

export async function getCompanyFiscalHeader(clientId: string): Promise<CompanyFiscalHeader> {
  const res = await pool.query(
    `SELECT c.name, c.legal_name, c.nit, c.custom_tax_id, c.has_custom_tax_id, c.address,
            COALESCE(c.phone, c.phone_number, '') AS phone,
            c.legal_representative_name, c.legal_representative_doc,
            c.accountant_name, c.accountant_tp,
            p.name AS parent_name, p.legal_name AS parent_legal_name, p.nit AS parent_nit,
            p.address AS parent_address, COALESCE(p.phone, p.phone_number, '') AS parent_phone,
            p.legal_representative_name AS parent_rep_name, p.legal_representative_doc AS parent_rep_doc,
            p.accountant_name AS parent_acc_name, p.accountant_tp AS parent_acc_tp
     FROM clients c
     LEFT JOIN clients p ON c.parent_client_id = p.id
     WHERE c.id = $1 LIMIT 1`,
    [clientId]
  );
  const row = res.rows[0] || {};
  const useOwnFiscal = !row.parent_name || Boolean(row.has_custom_tax_id);
  return {
    name: String((useOwnFiscal ? row.legal_name || row.name : row.parent_legal_name || row.parent_name) || 'Empresa').trim(),
    nit: String((useOwnFiscal ? row.custom_tax_id || row.nit : row.parent_nit || row.nit) || '').trim(),
    address: String((useOwnFiscal ? row.address : row.parent_address || row.address) || '').trim(),
    phone: String((useOwnFiscal ? row.phone : row.parent_phone || row.phone) || '').trim(),
    legal_representative_name: String(row.legal_representative_name || row.parent_rep_name || '').trim(),
    legal_representative_doc: String(row.legal_representative_doc || row.parent_rep_doc || '').trim(),
    accountant_name: String(row.accountant_name || row.parent_acc_name || '').trim(),
    accountant_tp: String(row.accountant_tp || row.parent_acc_tp || '').trim(),
  };
}

function isDebitNatureCode(code: string): boolean {
  const c = String(code || '');
  if (c.startsWith('4175')) return true;
  const first = c.charAt(0);
  return first === '1' || first === '5' || first === '6' || first === '7';
}

function getLevelLength(level: string | number | undefined): number | null {
  const n = Number(level);
  if (n === 1) return 1;
  if (n === 2) return 2;
  if (n === 3) return 4;
  if (n === 4) return 6;
  if (n === 5) return 8;
  return null;
}

const CLASS_NAMES: Record<string, string> = {
  '1': 'ACTIVO',
  '2': 'PASIVO',
  '3': 'PATRIMONIO',
  '4': 'INGRESOS',
  '5': 'GASTOS',
  '6': 'COSTOS DE VENTAS',
  '7': 'COSTOS DE PRODUCCIÓN',
};

export async function buildTrialBalance(
  clientId: string,
  opts: {
    dateFrom?: string;
    dateTo?: string;
    includeThirdParties?: boolean;
    level?: string;
    pucPrefix?: string;
  }
) {
  const today = getTenantLocalDateStr('America/Bogota');
  const dateFrom = opts.dateFrom && /^\d{4}-\d{2}-\d{2}/.test(opts.dateFrom)
    ? opts.dateFrom.slice(0, 10)
    : `${today.slice(0, 7)}-01`;
  const dateTo = opts.dateTo && /^\d{4}-\d{2}-\d{2}/.test(opts.dateTo)
    ? opts.dateTo.slice(0, 10)
    : today;
  const includeThirdParties = Boolean(opts.includeThirdParties);
  const pucPrefix = String(opts.pucPrefix || '').trim();
  const maxLen = opts.level && opts.level !== 'all' ? getLevelLength(opts.level) : null;

  const params: any[] = [clientId, dateFrom, dateTo];
  let prefixSql = '';
  if (pucPrefix) {
    params.push(`${pucPrefix}%`);
    prefixSql = `AND l.puc_code LIKE $${params.length}`;
  }

  const groupSql = includeThirdParties
    ? `GROUP BY l.puc_code, COALESCE(NULLIF(TRIM(l.third_party_doc_number), ''), 'SIN-DOC')`
    : `GROUP BY l.puc_code`;

  const thirdSelectSql = includeThirdParties
    ? `, COALESCE(NULLIF(TRIM(l.third_party_doc_number), ''), 'SIN-DOC') AS third_party_doc_number,
         COALESCE(MAX(NULLIF(TRIM(l.third_party_name), '')), 'Sin Tercero') AS third_party_name`
    : `, ''::text AS third_party_doc_number, ''::text AS third_party_name`;

  const [rowsRes, accNamesRes, company] = await Promise.all([
    pool.query(
      `SELECT l.puc_code,
              MAX(l.account_name) AS account_name
              ${thirdSelectSql},
              COALESCE(SUM(CASE WHEN ae.entry_date < $2::date THEN l.debit ELSE 0 END), 0)::numeric AS opening_debit_raw,
              COALESCE(SUM(CASE WHEN ae.entry_date < $2::date THEN l.credit ELSE 0 END), 0)::numeric AS opening_credit_raw,
              COALESCE(SUM(CASE WHEN ae.entry_date >= $2::date AND ae.entry_date <= $3::date THEN l.debit ELSE 0 END), 0)::numeric AS period_debit,
              COALESCE(SUM(CASE WHEN ae.entry_date >= $2::date AND ae.entry_date <= $3::date THEN l.credit ELSE 0 END), 0)::numeric AS period_credit
       FROM accounting_entry_lines l
       JOIN accounting_entries ae ON l.entry_id = ae.id
       WHERE ae.client_id = $1
         AND ae.status = 'posted'
         AND ae.entry_date <= $3::date
         ${prefixSql}
       ${groupSql}
       ORDER BY l.puc_code ASC${includeThirdParties ? ', third_party_doc_number ASC' : ''}`,
      params
    ),
    pool.query(`SELECT puc_code, name FROM accounting_accounts WHERE client_id = $1`, [clientId]),
    getCompanyFiscalHeader(clientId),
  ]);

  const nameByCode = new Map<string, string>();
  for (const a of accNamesRes.rows) nameByCode.set(String(a.puc_code), String(a.name));

  // Si se solicita un nivel agrupado (1..4), truncar y reagrupar en memoria
  interface RawAgg {
    puc_code: string;
    account_name: string;
    third_party_doc_number: string;
    third_party_name: string;
    open_d_raw: number;
    open_c_raw: number;
    period_debit: number;
    period_credit: number;
  }

  const leafMap = new Map<string, RawAgg>();
  for (const r of rowsRes.rows) {
    const rawCode = String(r.puc_code);
    const effCode = maxLen ? rawCode.slice(0, Math.min(maxLen, rawCode.length)) : rawCode;
    const tpDoc = includeThirdParties ? String(r.third_party_doc_number || 'SIN-DOC') : '';
    const key = includeThirdParties ? `${effCode}::${tpDoc}` : effCode;
    const prev = leafMap.get(key) || {
      puc_code: effCode,
      account_name: nameByCode.get(effCode) || String(r.account_name || CLASS_NAMES[effCode] || effCode),
      third_party_doc_number: tpDoc,
      third_party_name: includeThirdParties ? String(r.third_party_name || 'Sin Tercero') : '',
      open_d_raw: 0,
      open_c_raw: 0,
      period_debit: 0,
      period_credit: 0,
    };
    prev.open_d_raw += Number(r.opening_debit_raw || 0);
    prev.open_c_raw += Number(r.opening_credit_raw || 0);
    prev.period_debit += Number(r.period_debit || 0);
    prev.period_credit += Number(r.period_credit || 0);
    leafMap.set(key, prev);
  }

  const toRow = (agg: RawAgg, isSubtotal = false) => {
    const debitNature = isDebitNatureCode(agg.puc_code);
    const openDiff = r2(agg.open_d_raw - agg.open_c_raw);
    const opening_debit = openDiff > 0 ? openDiff : 0;
    const opening_credit = openDiff < 0 ? Math.abs(openDiff) : 0;
    const opening_net = debitNature ? openDiff : r2(-openDiff);

    const period_debit = r2(agg.period_debit);
    const period_credit = r2(agg.period_credit);

    const closeDiff = r2(openDiff + period_debit - period_credit);
    const closing_debit = closeDiff > 0 ? closeDiff : 0;
    const closing_credit = closeDiff < 0 ? Math.abs(closeDiff) : 0;
    const closing_net = debitNature ? closeDiff : r2(-closeDiff);

    return {
      puc_code: agg.puc_code,
      account_name: agg.account_name,
      nature: debitNature ? 'debito' : 'credito',
      third_party_doc_number: agg.third_party_doc_number || null,
      third_party_name: agg.third_party_name || null,
      opening_debit,
      opening_credit,
      opening_net,
      period_debit,
      period_credit,
      closing_debit,
      closing_credit,
      closing_net,
      is_subtotal: isSubtotal,
    };
  };

  const leafRows = Array.from(leafMap.values())
    .sort((a, b) => a.puc_code.localeCompare(b.puc_code) || a.third_party_doc_number.localeCompare(b.third_party_doc_number))
    .map((agg) => toRow(agg, false))
    .filter(
      (row) =>
        Math.abs(row.opening_debit) > 0.005 ||
        Math.abs(row.opening_credit) > 0.005 ||
        Math.abs(row.period_debit) > 0.005 ||
        Math.abs(row.period_credit) > 0.005 ||
        Math.abs(row.closing_debit) > 0.005 ||
        Math.abs(row.closing_credit) > 0.005
    );

  // Totales reales SOLO sobre hojas (sin duplicar subtotales)
  const totals = leafRows.reduce(
    (acc, row) => ({
      openingDebit: r2(acc.openingDebit + row.opening_debit),
      openingCredit: r2(acc.openingCredit + row.opening_credit),
      periodDebit: r2(acc.periodDebit + row.period_debit),
      periodCredit: r2(acc.periodCredit + row.period_credit),
      closingDebit: r2(acc.closingDebit + row.closing_debit),
      closingCredit: r2(acc.closingCredit + row.closing_credit),
    }),
    { openingDebit: 0, openingCredit: 0, periodDebit: 0, periodCredit: 0, closingDebit: 0, closingCredit: 0 }
  );

  // Construir filas jerárquicas con subtotales por Clase (1) y Grupo (2) cuando no está filtrado a nivel 1
  const rowsWithSubtotals: any[] = [];
  if (!maxLen || maxLen > 2) {
    const byClass = new Map<string, typeof leafRows>();
    for (const r of leafRows) {
      const cls = r.puc_code.charAt(0);
      if (!byClass.has(cls)) byClass.set(cls, []);
      byClass.get(cls)!.push(r);
    }
    for (const [cls, clsRows] of Array.from(byClass.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
      const clsAgg: RawAgg = {
        puc_code: cls,
        account_name: nameByCode.get(cls) || CLASS_NAMES[cls] || `CLASE ${cls}`,
        third_party_doc_number: '',
        third_party_name: '',
        open_d_raw: clsRows.reduce((s, x) => s + x.opening_debit, 0),
        open_c_raw: clsRows.reduce((s, x) => s + x.opening_credit, 0),
        period_debit: clsRows.reduce((s, x) => s + x.period_debit, 0),
        period_credit: clsRows.reduce((s, x) => s + x.period_credit, 0),
      };
      rowsWithSubtotals.push(toRow(clsAgg, true));
      rowsWithSubtotals.push(...clsRows);
    }
  } else {
    rowsWithSubtotals.push(...leafRows);
  }

  return {
    success: true,
    dateFrom,
    dateTo,
    includeThirdParties,
    level: opts.level || 'all',
    company,
    rows: rowsWithSubtotals,
    totals: {
      ...totals,
      periodDiff: r2(totals.periodDebit - totals.periodCredit),
      closingDiff: r2(totals.closingDebit - totals.closingCredit),
    },
  };
}

function classifyIncomeParentGroup(code: string): '41' | '4175' | '42' | '51' | '52' | '53' | '61' | '7' {
  if (code.startsWith('4175')) return '4175';
  if (code.startsWith('41')) return '41';
  if (code.startsWith('42')) return '42';
  if (code.startsWith('51')) return '51';
  if (code.startsWith('52')) return '52';
  if (code.startsWith('53')) return '53';
  if (code.startsWith('7')) return '7';
  return '61';
}

async function computeIncomePeriod(clientId: string, dateFrom: string, dateTo: string) {
  const resRows = await pool.query(
    `SELECT l.puc_code, MAX(l.account_name) AS account_name,
            COALESCE(SUM(l.debit), 0)::numeric AS total_debit,
            COALESCE(SUM(l.credit), 0)::numeric AS total_credit
     FROM accounting_entry_lines l
     JOIN accounting_entries ae ON l.entry_id = ae.id
     WHERE ae.client_id = $1
       AND ae.status = 'posted'
       AND ae.entry_date >= $2::date
       AND ae.entry_date <= $3::date
       AND LEFT(l.puc_code, 1) IN ('4', '5', '6', '7')
     GROUP BY l.puc_code
     ORDER BY l.puc_code ASC`,
    [clientId, dateFrom, dateTo]
  );

  let operatingIncome = 0;
  let salesReturns = 0;
  let nonOperatingIncome = 0;
  let costOfSales = 0;
  let costOfProduction = 0;
  let adminExpenses = 0;
  let salesExpenses = 0;
  let financialExpenses = 0;

  const accounts = resRows.rows.map((r) => {
    const code = String(r.puc_code);
    const deb = r2(Number(r.total_debit || 0));
    const cred = r2(Number(r.total_credit || 0));
    const parentGroup = classifyIncomeParentGroup(code);
    const net = code.startsWith('4') && !code.startsWith('4175') ? r2(cred - deb) : r2(deb - cred);

    if (parentGroup === '4175') salesReturns += deb - cred;
    else if (parentGroup === '41') operatingIncome += cred - deb;
    else if (parentGroup === '42') nonOperatingIncome += cred - deb;
    else if (parentGroup === '61') costOfSales += deb - cred;
    else if (parentGroup === '7') costOfProduction += deb - cred;
    else if (parentGroup === '51') adminExpenses += deb - cred;
    else if (parentGroup === '52') salesExpenses += deb - cred;
    else if (parentGroup === '53') financialExpenses += deb - cred;

    return {
      puc_code: code,
      account_name: r.account_name,
      debit_total: deb,
      credit_total: cred,
      net_balance: net,
      parent_group: parentGroup,
    };
  });

  const netOperatingRevenue = r2(operatingIncome - salesReturns);
  const totalCosts = r2(costOfSales + costOfProduction);
  const grossProfit = r2(netOperatingRevenue - totalCosts);
  const totalOpExpenses = r2(adminExpenses + salesExpenses);
  const operatingProfit = r2(grossProfit - totalOpExpenses);
  const netIncomeBeforeTaxes = r2(operatingProfit + nonOperatingIncome - financialExpenses);

  return {
    summary: {
      operatingIncome: r2(operatingIncome),
      salesReturns: r2(salesReturns),
      netOperatingRevenue,
      costOfSales: r2(costOfSales),
      costOfProduction: r2(costOfProduction),
      totalCosts,
      grossProfit,
      grossMarginPct: netOperatingRevenue > 0 ? Math.round((grossProfit / netOperatingRevenue) * 1000) / 10 : 0,
      adminExpenses: r2(adminExpenses),
      salesExpenses: r2(salesExpenses),
      totalOpExpenses,
      operatingProfit,
      nonOperatingIncome: r2(nonOperatingIncome),
      financialExpenses: r2(financialExpenses),
      netIncomeBeforeTaxes,
      netMarginPct: netOperatingRevenue > 0 ? Math.round((netIncomeBeforeTaxes / netOperatingRevenue) * 1000) / 10 : 0,
    },
    accounts,
  };
}

export async function buildIncomeStatement(
  clientId: string,
  opts: {
    dateFrom?: string;
    dateTo?: string;
    year?: string;
    month?: string;
    comparePrevious?: boolean;
  }
) {
  const nowYm = getTenantLocalYearMonth('America/Bogota');
  const [curY] = nowYm.split('-').map((n) => parseInt(n, 10));
  const year = parseInt(String(opts.year || ''), 10) || curY;
  const monthRaw = String(opts.month || '').trim().toLowerCase();
  const monthNum = monthRaw && monthRaw !== 'all' ? parseInt(monthRaw, 10) : null;

  let dateFrom: string;
  let dateTo: string;
  let periodLabel: string;
  let prevFrom: string;
  let prevTo: string;

  if (opts.dateFrom && opts.dateTo && /^\d{4}-\d{2}-\d{2}/.test(opts.dateFrom) && /^\d{4}-\d{2}-\d{2}/.test(opts.dateTo)) {
    dateFrom = opts.dateFrom.slice(0, 10);
    dateTo = opts.dateTo.slice(0, 10);
    periodLabel = `${dateFrom} a ${dateTo}`;
    const d1 = new Date(`${dateFrom}T00:00:00Z`);
    const d2 = new Date(`${dateTo}T00:00:00Z`);
    const spanMs = Math.max(86400000, d2.getTime() - d1.getTime() + 86400000);
    prevTo = new Date(d1.getTime() - 86400000).toISOString().slice(0, 10);
    prevFrom = new Date(d1.getTime() - spanMs).toISOString().slice(0, 10);
  } else if (monthNum && monthNum >= 1 && monthNum <= 12) {
    const lastDay = new Date(year, monthNum, 0).getDate();
    dateFrom = `${year}-${String(monthNum).padStart(2, '0')}-01`;
    dateTo = `${year}-${String(monthNum).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    periodLabel = `${year}-${String(monthNum).padStart(2, '0')}`;
    const prevY = monthNum === 1 ? year - 1 : year;
    const prevM = monthNum === 1 ? 12 : monthNum - 1;
    const prevLast = new Date(prevY, prevM, 0).getDate();
    prevFrom = `${prevY}-${String(prevM).padStart(2, '0')}-01`;
    prevTo = `${prevY}-${String(prevM).padStart(2, '0')}-${String(prevLast).padStart(2, '0')}`;
  } else {
    dateFrom = `${year}-01-01`;
    dateTo = `${year}-12-31`;
    periodLabel = `${year}`;
    prevFrom = `${year - 1}-01-01`;
    prevTo = `${year - 1}-12-31`;
  }

  const [current, company] = await Promise.all([
    computeIncomePeriod(clientId, dateFrom, dateTo),
    getCompanyFiscalHeader(clientId),
  ]);

  let comparison: any = null;
  if (opts.comparePrevious) {
    const prev = await computeIncomePeriod(clientId, prevFrom, prevTo);
    const pct = (cur: number, old: number) => (Math.abs(old) > 0.01 ? Math.round(((cur - old) / Math.abs(old)) * 1000) / 10 : null);
    comparison = {
      previousPeriod: `${prevFrom} a ${prevTo}`,
      previousSummary: prev.summary,
      variations: {
        netOperatingRevenueDiff: r2(current.summary.netOperatingRevenue - prev.summary.netOperatingRevenue),
        netOperatingRevenuePct: pct(current.summary.netOperatingRevenue, prev.summary.netOperatingRevenue),
        grossProfitDiff: r2(current.summary.grossProfit - prev.summary.grossProfit),
        grossProfitPct: pct(current.summary.grossProfit, prev.summary.grossProfit),
        operatingProfitDiff: r2(current.summary.operatingProfit - prev.summary.operatingProfit),
        operatingProfitPct: pct(current.summary.operatingProfit, prev.summary.operatingProfit),
        netIncomeBeforeTaxesDiff: r2(current.summary.netIncomeBeforeTaxes - prev.summary.netIncomeBeforeTaxes),
        netIncomeBeforeTaxesPct: pct(current.summary.netIncomeBeforeTaxes, prev.summary.netIncomeBeforeTaxes),
      },
    };
  }

  return {
    success: true,
    period: periodLabel,
    dateFrom,
    dateTo,
    company,
    summary: current.summary,
    accounts: current.accounts,
    ...(comparison ? { comparison } : {}),
  };
}

async function computeBalanceSheetSnapshot(clientId: string, asOfDate: string) {
  const yearStart = `${asOfDate.slice(0, 4)}-01-01`;

  const resAccs = await pool.query(
    `SELECT l.puc_code, MAX(l.account_name) AS account_name,
            COALESCE(SUM(l.debit), 0)::numeric AS total_debit,
            COALESCE(SUM(l.credit), 0)::numeric AS total_credit,
            COALESCE(SUM(CASE WHEN ae.entry_date >= $3::date THEN l.debit ELSE 0 END), 0)::numeric AS cur_year_debit,
            COALESCE(SUM(CASE WHEN ae.entry_date >= $3::date THEN l.credit ELSE 0 END), 0)::numeric AS cur_year_credit,
            COALESCE(SUM(CASE WHEN ae.entry_date < $3::date THEN l.debit ELSE 0 END), 0)::numeric AS prior_debit,
            COALESCE(SUM(CASE WHEN ae.entry_date < $3::date THEN l.credit ELSE 0 END), 0)::numeric AS prior_credit
     FROM accounting_entry_lines l
     JOIN accounting_entries ae ON l.entry_id = ae.id
     WHERE ae.client_id = $1 AND ae.status = 'posted' AND ae.entry_date <= $2::date
     GROUP BY l.puc_code
     ORDER BY l.puc_code ASC`,
    [clientId, asOfDate, yearStart]
  );

  const assets: any[] = [];
  const liabilities: any[] = [];
  const equity: any[] = [];
  let totalAssets = 0;
  let totalLiabilities = 0;
  let totalEquityAccounts = 0;
  let currentYearResult = 0;
  let priorYearsUnclosedResult = 0;

  for (const r of resAccs.rows) {
    const code = String(r.puc_code);
    const deb = Number(r.total_debit || 0);
    const cred = Number(r.total_credit || 0);
    const curD = Number(r.cur_year_debit || 0);
    const curC = Number(r.cur_year_credit || 0);
    const prevD = Number(r.prior_debit || 0);
    const prevC = Number(r.prior_credit || 0);

    if (code.startsWith('1')) {
      const bal = r2(deb - cred);
      if (Math.abs(bal) > 0.01) {
        assets.push({ puc_code: code, account_name: r.account_name, balance: bal });
        totalAssets += bal;
      }
    } else if (code.startsWith('2')) {
      const bal = r2(cred - deb);
      if (Math.abs(bal) > 0.01) {
        liabilities.push({ puc_code: code, account_name: r.account_name, balance: bal });
        totalLiabilities += bal;
      }
    } else if (code.startsWith('3')) {
      const bal = r2(cred - deb);
      if (Math.abs(bal) > 0.01) {
        equity.push({ puc_code: code, account_name: r.account_name, balance: bal });
        totalEquityAccounts += bal;
      }
    } else if (code.startsWith('4')) {
      currentYearResult += curC - curD;
      priorYearsUnclosedResult += prevC - prevD;
    } else if (code.startsWith('5') || code.startsWith('6') || code.startsWith('7')) {
      currentYearResult -= curD - curC;
      priorYearsUnclosedResult -= prevD - prevC;
    }
  }

  currentYearResult = r2(currentYearResult);
  priorYearsUnclosedResult = r2(priorYearsUnclosedResult);
  const netProfitAccumulated = r2(currentYearResult + priorYearsUnclosedResult);
  const totalEquity = r2(totalEquityAccounts + netProfitAccumulated);

  return {
    asOfDate,
    assets,
    liabilities,
    equity,
    summary: {
      totalAssets: r2(totalAssets),
      totalLiabilities: r2(totalLiabilities),
      totalEquityAccounts: r2(totalEquityAccounts),
      currentYearResult,
      priorYearsResult: priorYearsUnclosedResult,
      netProfitAccumulated,
      totalEquity,
      accountingDifference: r2(totalAssets - (totalLiabilities + totalEquity)),
    },
  };
}

export async function buildBalanceSheet(
  clientId: string,
  opts: { asOfDate?: string; compareAsOfDate?: string }
) {
  const asOfDate = opts.asOfDate && /^\d{4}-\d{2}-\d{2}/.test(opts.asOfDate)
    ? opts.asOfDate.slice(0, 10)
    : getTenantLocalDateStr('America/Bogota');

  const [snapshot, company] = await Promise.all([
    computeBalanceSheetSnapshot(clientId, asOfDate),
    getCompanyFiscalHeader(clientId),
  ]);

  let comparison: any = null;
  if (opts.compareAsOfDate && /^\d{4}-\d{2}-\d{2}/.test(opts.compareAsOfDate)) {
    const compareSnap = await computeBalanceSheetSnapshot(clientId, opts.compareAsOfDate.slice(0, 10));
    comparison = {
      asOfDate: compareSnap.asOfDate,
      summary: compareSnap.summary,
    };
  }

  return {
    success: true,
    company,
    ...snapshot,
    ...(comparison ? { comparison } : {}),
  };
}
