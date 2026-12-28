import React, { useEffect, useState } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { getClientTimeZone } from '../../../utils/dateTime';
import { exportDataToExcel, exportMultiSheetExcel } from '../../../utils/exportUtils';
import {
  printBalanceSheetPdf,
  printIncomeStatementPdf,
  printTrialBalancePdf,
} from '../utils/niifPdfExport';
import { ReconciliationBridgeCard, type ReconciliationBridgeData } from './ReconciliationBridgeCard';

interface AccountingFinancialStatementsTabProps {
  clientId: string;
  initialYear?: number;
  initialMonth?: number;
}

type StatementSubTab = 'trial' | 'income' | 'balance';

const MONTHS_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const getLocalToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: getClientTimeZone() }).format(new Date());

const fmtCOP = (v: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(Math.round(Number(v) || 0));

export const AccountingFinancialStatementsTab: React.FC<AccountingFinancialStatementsTabProps> = ({
  clientId,
  initialYear,
  initialMonth,
}) => {
  const today = getLocalToday();
  const [activeReport, setActiveReport] = useState<StatementSubTab>('trial');

  // Filtros Balance de Prueba
  const [tbFrom, setTbFrom] = useState(`${today.slice(0, 7)}-01`);
  const [tbTo, setTbTo] = useState(today);
  const [tbIncludeThird, setTbIncludeThird] = useState(false);
  const [tbPrefix, setTbPrefix] = useState('');
  const [tbData, setTbData] = useState<any | null>(null);
  const [tbLoading, setTbLoading] = useState(false);

  // Filtros Estado de Resultados (P&G)
  const [isYear, setIsYear] = useState<number>(initialYear || Number(today.slice(0, 4)));
  const [isMonth, setIsMonth] = useState<string>(initialMonth ? String(initialMonth) : String(Number(today.slice(5, 7))));
  const [isData, setIsData] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Filtros Balance General
  const [bsAsOf, setBsAsOf] = useState(today);
  const [bsData, setBsData] = useState<any | null>(null);
  const [bsLoading, setBsLoading] = useState(false);

  const [packBusy, setPackBusy] = useState(false);
  const [bridgeData, setBridgeData] = useState<ReconciliationBridgeData | null>(null);
  const [bridgeLoading, setBridgeLoading] = useState(false);
  const [syncingBridge, setSyncingBridge] = useState(false);

  const getActiveBridgeRange = (): { from: string; to: string } => {
    if (activeReport === 'income') {
      if (isMonth === 'all') return { from: `${isYear}-01-01`, to: `${isYear}-12-31` };
      const m = Number(isMonth) || 1;
      const lastDay = new Date(isYear, m, 0).getDate();
      const mm = String(m).padStart(2, '0');
      return { from: `${isYear}-${mm}-01`, to: `${isYear}-${mm}-${String(lastDay).padStart(2, '0')}` };
    }
    if (activeReport === 'balance') {
      return { from: `${bsAsOf.slice(0, 7)}-01`, to: bsAsOf };
    }
    return { from: tbFrom, to: tbTo };
  };

  const loadBridge = async () => {
    try {
      setBridgeLoading(true);
      const { from, to } = getActiveBridgeRange();
      const res = await fetch(
        `/api/clients/${clientId}/accounting/reconciliation-bridge?dateFrom=${encodeURIComponent(from)}&dateTo=${encodeURIComponent(to)}`
      );
      const json = await res.json();
      if (json.success) setBridgeData(json);
    } finally {
      setBridgeLoading(false);
    }
  };

  const handleSyncBackfillFromStatements = async () => {
    try {
      setSyncingBridge(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/backfill`, { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        const posted = Number(json.posted || 0);
        const skipped = Number(json.skippedLocked || 0);
        const errs: string[] = Array.isArray(json.errors) ? json.errors : [];
        const errBlock = errs.length > 0 ? `\n\n⚠️ Errores detectados (${errs.length}):\n• ${errs.join('\n• ')}` : '';
        alert(
          `Sincronización NIIF completada: ${posted} asiento(s) contabilizado(s)${skipped > 0 ? `, ${skipped} omitido(s) por período cerrado` : ''}.${errBlock}`
        );
        await Promise.all([loadBridge(), loadTrialBalance(), loadIncomeStatement(), loadBalanceSheet()]);
      } else {
        alert(json.error || 'No se pudo sincronizar movimientos NIIF.');
      }
    } catch {
      alert('Error de conexión sincronizando movimientos NIIF.');
    } finally {
      setSyncingBridge(false);
    }
  };

  const loadTrialBalance = async () => {
    try {
      setTbLoading(true);
      const qs = new URLSearchParams({
        dateFrom: tbFrom,
        dateTo: tbTo,
        includeThirdParties: String(tbIncludeThird),
        ...(tbPrefix.trim() ? { pucPrefix: tbPrefix.trim() } : {}),
      });
      const res = await fetch(`/api/clients/${clientId}/accounting/trial-balance?${qs.toString()}`);
      const json = await res.json();
      if (json.success) setTbData(json);
    } finally {
      setTbLoading(false);
    }
  };

  const loadIncomeStatement = async () => {
    try {
      setIsLoading(true);
      const qs = new URLSearchParams({
        year: String(isYear),
        month: isMonth,
        comparePrevious: 'true',
      });
      const res = await fetch(`/api/clients/${clientId}/accounting/income-statement?${qs.toString()}`);
      const json = await res.json();
      if (json.success) setIsData(json);
    } finally {
      setIsLoading(false);
    }
  };

  const loadBalanceSheet = async () => {
    try {
      setBsLoading(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/balance-sheet?asOfDate=${encodeURIComponent(bsAsOf)}`);
      const json = await res.json();
      if (json.success) setBsData(json);
    } finally {
      setBsLoading(false);
    }
  };

  useEffect(() => {
    loadTrialBalance();
  }, [clientId, tbFrom, tbTo, tbIncludeThird]);

  useEffect(() => {
    loadIncomeStatement();
  }, [clientId, isYear, isMonth]);

  useEffect(() => {
    loadBalanceSheet();
  }, [clientId, bsAsOf]);

  useEffect(() => {
    loadBridge();
  }, [clientId, activeReport, tbFrom, tbTo, isYear, isMonth, bsAsOf]);

  const handleExportTrialExcel = () => {
    if (!tbData?.rows) return;
    exportDataToExcel(
      `Balance_Prueba_NIIF_${tbFrom}_${tbTo}`,
      [
        { header: 'Cód. NIIF', accessor: (r: any) => r.puc_code },
        { header: 'Cuenta NIIF', accessor: (r: any) => r.account_name },
        ...(tbIncludeThird
          ? [
              { header: 'Doc. Tercero', accessor: (r: any) => r.third_party_doc_number || '' },
              { header: 'Nombre Tercero', accessor: (r: any) => r.third_party_name || '' },
            ]
          : []),
        { header: 'Saldo Inicial', accessor: (r: any) => Number(r.opening_net || 0) },
        { header: 'Débitos', accessor: (r: any) => Number(r.period_debit || 0) },
        { header: 'Créditos', accessor: (r: any) => Number(r.period_credit || 0) },
        { header: 'Saldo Final', accessor: (r: any) => Number(r.closing_net || 0) },
      ],
      tbData.rows
    );
  };

  const handleExportIncomeExcel = () => {
    if (!isData?.accounts) return;
    exportDataToExcel(
      `Estado_Resultados_NIIF_${isData.period || isYear}`,
      [
        { header: 'Grupo NIIF', accessor: (a: any) => a.parent_group },
        { header: 'Cód. NIIF', accessor: (a: any) => a.puc_code },
        { header: 'Cuenta NIIF', accessor: (a: any) => a.account_name },
        { header: 'Débitos', accessor: (a: any) => Number(a.debit_total || 0) },
        { header: 'Créditos', accessor: (a: any) => Number(a.credit_total || 0) },
        { header: 'Saldo Neto', accessor: (a: any) => Number(a.net_balance || 0) },
      ],
      isData.accounts
    );
  };

  const handleExportBalanceExcel = () => {
    if (!bsData) return;
    const rows = [
      ...(bsData.assets || []).map((a: any) => ({ seccion: 'ACTIVO', puc_code: a.puc_code, account_name: a.account_name, balance: a.balance })),
      ...(bsData.liabilities || []).map((l: any) => ({ seccion: 'PASIVO', puc_code: l.puc_code, account_name: l.account_name, balance: l.balance })),
      ...(bsData.equity || []).map((e: any) => ({ seccion: 'PATRIMONIO', puc_code: e.puc_code, account_name: e.account_name, balance: e.balance })),
      { seccion: 'PATRIMONIO', puc_code: '3605', account_name: 'Resultado del Ejercicio Actual', balance: bsData.summary?.currentYearResult ?? bsData.summary?.netProfitAccumulated ?? 0 },
    ];
    exportDataToExcel(
      `Balance_General_NIIF_${bsAsOf}`,
      [
        { header: 'Sección NIIF', accessor: (r: any) => r.seccion },
        { header: 'Cód. NIIF', accessor: (r: any) => r.puc_code },
        { header: 'Cuenta NIIF', accessor: (r: any) => r.account_name },
        { header: 'Saldo al Corte (COP)', accessor: (r: any) => Number(r.balance || 0) },
      ],
      rows
    );
  };

  const handleExportFullPackage = async () => {
    try {
      setPackBusy(true);
      const tbRows = (tbData?.rows || []).map((r: any) => [
        r.puc_code,
        r.account_name,
        Number(r.opening_net || 0),
        Number(r.period_debit || 0),
        Number(r.period_credit || 0),
        Number(r.closing_net || 0),
      ]);
      const isRows = (isData?.accounts || []).map((a: any) => [
        a.parent_group,
        a.puc_code,
        a.account_name,
        Number(a.debit_total || 0),
        Number(a.credit_total || 0),
        Number(a.net_balance || 0),
      ]);
      const bsRows: Array<Array<string | number>> = [
        ...(bsData?.assets || []).map((a: any) => ['ACTIVO', a.puc_code, a.account_name, Number(a.balance || 0)]),
        ...(bsData?.liabilities || []).map((l: any) => ['PASIVO', l.puc_code, l.account_name, Number(l.balance || 0)]),
        ...(bsData?.equity || []).map((e: any) => ['PATRIMONIO', e.puc_code, e.account_name, Number(e.balance || 0)]),
        ['PATRIMONIO', '3605', 'Resultado del Ejercicio Actual', Number(bsData?.summary?.currentYearResult ?? bsData?.summary?.netProfitAccumulated ?? 0)],
      ];

      exportMultiSheetExcel(`Paquete_Estados_Financieros_NIIF_${bsAsOf}`, [
        {
          name: 'Balance Prueba NIIF',
          headers: ['Cód. NIIF', 'Cuenta NIIF', 'Saldo Inicial', 'Débitos', 'Créditos', 'Saldo Final'],
          rows: tbRows,
        },
        {
          name: 'Estado Resultados NIIF',
          headers: ['Grupo NIIF', 'Cód. NIIF', 'Cuenta NIIF', 'Débitos', 'Créditos', 'Saldo Neto'],
          rows: isRows,
        },
        {
          name: 'Balance General NIIF',
          headers: ['Sección NIIF', 'Cód. NIIF', 'Cuenta NIIF', 'Saldo al Corte (COP)'],
          rows: bsRows,
        },
      ]);
    } finally {
      setPackBusy(false);
    }
  };

  const isSum = isData?.summary || {};
  const bsSum = bsData?.summary || {};

  return (
    <div className="space-y-5">
      {/* Tarjeta puente de conciliación POS / Gastos vs NIIF + sincronización directa */}
      <ReconciliationBridgeCard
        data={bridgeData}
        loading={bridgeLoading}
        syncing={syncingBridge}
        onSyncBackfill={handleSyncBackfillFromStatements}
      />

      {/* Encabezado y descarga multi-hoja */}
      <div className="bg-white border border-[#E2DFD7] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'trial', label: '1. Balance de Prueba NIIF' },
            { id: 'income', label: '2. Estado de Resultados (P&G)' },
            { id: 'balance', label: '3. Balance General NIIF' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveReport(tab.id as StatementSubTab)}
              className={`px-3 py-1.5 text-xs font-mono font-bold uppercase cursor-pointer border ${
                activeReport === tab.id
                  ? 'bg-[#161616] text-white border-[#161616]'
                  : 'bg-[#FAF8F5] text-[#6B6862] border-[#E2DFD7] hover:border-[#161616]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleExportFullPackage}
          disabled={packBusy}
          className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-mono font-bold uppercase cursor-pointer border-0 disabled:opacity-50"
        >
          {packBusy ? 'Generando...' : '↓ Descargar Paquete Estados Financieros .XLSX'}
        </button>
      </div>

      {/* 1. BALANCE DE PRUEBA NIIF */}
      {activeReport === 'trial' && (
        <div className="bg-white border border-[#E2DFD7] p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E2DFD7] pb-3">
            <div className="flex flex-wrap items-end gap-3 text-xs font-mono">
              <div>
                <label className="block text-[10px] uppercase text-[#76746E] mb-1">Desde</label>
                <input type="date" value={tbFrom} onChange={(e) => setTbFrom(e.target.value)} className="border border-[#E2DFD7] px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-[#76746E] mb-1">Hasta</label>
                <input type="date" value={tbTo} onChange={(e) => setTbTo(e.target.value)} className="border border-[#E2DFD7] px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-[#76746E] mb-1">Clase / Cód. NIIF</label>
                <input
                  type="text"
                  placeholder="Ej: 11, 5105..."
                  value={tbPrefix}
                  onChange={(e) => setTbPrefix(e.target.value)}
                  className="border border-[#E2DFD7] px-2.5 py-1.5 w-32"
                />
              </div>
              <label className="flex items-center gap-1.5 pb-1.5 cursor-pointer">
                <input type="checkbox" checked={tbIncludeThird} onChange={(e) => setTbIncludeThird(e.target.checked)} />
                Incluir Terceros
              </label>
              <button
                type="button"
                onClick={loadTrialBalance}
                className="px-3 py-1.5 bg-[#161616] text-white font-bold uppercase cursor-pointer border-0"
              >
                Consultar
              </button>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={handleExportTrialExcel} className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E2DFD7] hover:border-[#161616] text-xs font-mono font-bold cursor-pointer">
                ↓ Excel .XLSX
              </button>
              <button type="button" onClick={() => tbData && printTrialBalancePdf(tbData)} className="px-3 py-1.5 bg-[#D9381E] text-white text-xs font-mono font-bold uppercase cursor-pointer border-0">
                🖨️ PDF Formal NIIF
              </button>
            </div>
          </div>

          {tbLoading ? (
            <p className="py-10 text-center text-xs font-mono text-[#76746E]">Calculando Balance de Prueba NIIF...</p>
          ) : (
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full text-left text-xs font-mono border-collapse">
                <thead>
                  <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E] sticky top-0">
                    <th className="p-2">Cód. NIIF</th>
                    <th className="p-2">Cuenta NIIF</th>
                    {tbIncludeThird && <th className="p-2">Tercero</th>}
                    <th className="p-2 text-right">Saldo Inicial</th>
                    <th className="p-2 text-right">Débitos</th>
                    <th className="p-2 text-right">Créditos</th>
                    <th className="p-2 text-right">Saldo Final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {(tbData?.rows || []).map((r: any, idx: number) => (
                    <tr key={`${r.puc_code}_${r.third_party_doc_number || ''}_${idx}`} className={r.is_subtotal ? 'bg-[#FAF8F5] font-bold' : ''}>
                      <td className="p-2">{r.puc_code}</td>
                      <td className="p-2 font-sans">{r.account_name}</td>
                      {tbIncludeThird && (
                        <td className="p-2 font-sans text-[11px] text-[#6B6862]">
                          {r.third_party_name ? `${r.third_party_name} (${r.third_party_doc_number || ''})` : '—'}
                        </td>
                      )}
                      <td className="p-2 text-right">{fmtCOP(r.opening_net)}</td>
                      <td className="p-2 text-right">{fmtCOP(r.period_debit)}</td>
                      <td className="p-2 text-right">{fmtCOP(r.period_credit)}</td>
                      <td className="p-2 text-right font-bold">{fmtCOP(r.closing_net)}</td>
                    </tr>
                  ))}
                  {tbData?.totals && (
                    <tr className="bg-[#161616] text-white font-bold">
                      <td colSpan={tbIncludeThird ? 3 : 2} className="p-2.5">
                        SUMAS IGUALES (Dif. Período: {fmtCOP(tbData.totals.periodDiff || 0)})
                      </td>
                      <td className="p-2.5 text-right">{fmtCOP(tbData.totals.openingDebit)} / {fmtCOP(tbData.totals.openingCredit)}</td>
                      <td className="p-2.5 text-right">{fmtCOP(tbData.totals.periodDebit)}</td>
                      <td className="p-2.5 text-right">{fmtCOP(tbData.totals.periodCredit)}</td>
                      <td className="p-2.5 text-right">{fmtCOP(tbData.totals.closingDebit)} / {fmtCOP(tbData.totals.closingCredit)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. ESTADO DE RESULTADOS (P&G NIIF) */}
      {activeReport === 'income' && (
        <div className="bg-white border border-[#E2DFD7] p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E2DFD7] pb-3">
            <div className="flex flex-wrap items-end gap-3 text-xs font-mono">
              <div>
                <label className="block text-[10px] uppercase text-[#76746E] mb-1">Año</label>
                <select value={isYear} onChange={(e) => setIsYear(Number(e.target.value))} className="border border-[#E2DFD7] px-2.5 py-1.5">
                  {[Number(today.slice(0, 4)) - 1, Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1].map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] uppercase text-[#76746E] mb-1">Mes</label>
                <select value={isMonth} onChange={(e) => setIsMonth(e.target.value)} className="border border-[#E2DFD7] px-2.5 py-1.5">
                  <option value="all">Todo el Año ({isYear})</option>
                  {MONTHS_ES.map((m, i) => (
                    <option key={m} value={String(i + 1)}>{m}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={handleExportIncomeExcel} className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E2DFD7] hover:border-[#161616] text-xs font-mono font-bold cursor-pointer">
                ↓ Excel .XLSX
              </button>
              <button type="button" onClick={() => isData && printIncomeStatementPdf(isData)} className="px-3 py-1.5 bg-[#D9381E] text-white text-xs font-mono font-bold uppercase cursor-pointer border-0">
                🖨️ PDF Formal NIIF
              </button>
            </div>
          </div>

          {isLoading ? (
            <p className="py-10 text-center text-xs font-mono text-[#76746E]">Calculando Estado de Resultados NIIF...</p>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
                <div className="p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
                  <div className="text-[10px] uppercase text-[#76746E]">Ingresos Netos (41)</div>
                  <div className="text-base font-bold text-[#137333]">{fmtCOP(isSum.netOperatingRevenue || 0)}</div>
                </div>
                <div className="p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
                  <div className="text-[10px] uppercase text-[#76746E]">Utilidad Bruta ({isSum.grossMarginPct || 0}%)</div>
                  <div className="text-base font-bold text-[#161616]">{fmtCOP(isSum.grossProfit || 0)}</div>
                </div>
                <div className="p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
                  <div className="text-[10px] uppercase text-[#76746E]">Utilidad Operacional</div>
                  <div className="text-base font-bold text-[#161616]">{fmtCOP(isSum.operatingProfit || 0)}</div>
                </div>
                <div className="p-3 bg-[#161616] text-white">
                  <div className="text-[10px] uppercase text-[#C8C3B8]">Utilidad Antes Imp. ({isSum.netMarginPct || 0}%)</div>
                  <div className="text-base font-bold">{fmtCOP(isSum.netIncomeBeforeTaxes || 0)}</div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E]">
                      <th className="p-2">Grupo</th>
                      <th className="p-2">Cód. NIIF</th>
                      <th className="p-2">Cuenta NIIF</th>
                      <th className="p-2 text-right">Saldo Período</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {(isData?.accounts || []).map((a: any) => (
                      <tr key={a.puc_code}>
                        <td className="p-2 text-[#76746E]">{a.parent_group}</td>
                        <td className="p-2 font-bold">{a.puc_code}</td>
                        <td className="p-2 font-sans">{a.account_name}</td>
                        <td className="p-2 text-right font-bold">{fmtCOP(a.net_balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. BALANCE GENERAL NIIF */}
      {activeReport === 'balance' && (
        <div className="bg-white border border-[#E2DFD7] p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E2DFD7] pb-3">
            <div className="flex items-end gap-3 text-xs font-mono">
              <div>
                <label className="block text-[10px] uppercase text-[#76746E] mb-1">Fecha de Corte (NIIF)</label>
                <input type="date" value={bsAsOf} onChange={(e) => setBsAsOf(e.target.value)} className="border border-[#E2DFD7] px-2.5 py-1.5" />
              </div>
              <div className="pb-1.5 text-[11px]">
                Cuadre Ecuación Patrimonial:{' '}
                <strong className={Math.abs(Number(bsSum.accountingDifference || 0)) < 1 ? 'text-[#137333]' : 'text-[#D9381E]'}>
                  {fmtCOP(bsSum.accountingDifference || 0)}
                </strong>
              </div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={handleExportBalanceExcel} className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E2DFD7] hover:border-[#161616] text-xs font-mono font-bold cursor-pointer">
                ↓ Excel .XLSX
              </button>
              <button type="button" onClick={() => bsData && printBalanceSheetPdf(bsData)} className="px-3 py-1.5 bg-[#D9381E] text-white text-xs font-mono font-bold uppercase cursor-pointer border-0">
                🖨️ PDF Formal NIIF
              </button>
            </div>
          </div>

          {bsLoading ? (
            <p className="py-10 text-center text-xs font-mono text-[#76746E]">Calculando Balance General NIIF...</p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs font-mono">
              <div className="border border-[#E2DFD7] p-4 space-y-2">
                <div className="flex justify-between font-bold border-b border-[#161616] pb-1.5">
                  <span>ACTIVOS (CLASE 1)</span>
                  <span className="text-[#137333]">{fmtCOP(bsSum.totalAssets || 0)}</span>
                </div>
                {(bsData?.assets || []).map((a: any) => (
                  <div key={a.puc_code} className="flex justify-between py-1 border-b border-[#F2EFE9]">
                    <span><strong>{a.puc_code}</strong> <span className="font-sans">{a.account_name}</span></span>
                    <span>{fmtCOP(a.balance)}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-4">
                <div className="border border-[#E2DFD7] p-4 space-y-2">
                  <div className="flex justify-between font-bold border-b border-[#161616] pb-1.5">
                    <span>PASIVOS (CLASE 2)</span>
                    <span className="text-[#D9381E]">{fmtCOP(bsSum.totalLiabilities || 0)}</span>
                  </div>
                  {(bsData?.liabilities || []).map((l: any) => (
                    <div key={l.puc_code} className="flex justify-between py-1 border-b border-[#F2EFE9]">
                      <span><strong>{l.puc_code}</strong> <span className="font-sans">{l.account_name}</span></span>
                      <span>{fmtCOP(l.balance)}</span>
                    </div>
                  ))}
                </div>

                <div className="border border-[#E2DFD7] p-4 space-y-2">
                  <div className="flex justify-between font-bold border-b border-[#161616] pb-1.5">
                    <span>PATRIMONIO (CLASE 3)</span>
                    <span>{fmtCOP(bsSum.totalEquity || 0)}</span>
                  </div>
                  {(bsData?.equity || []).map((e: any) => (
                    <div key={e.puc_code} className="flex justify-between py-1 border-b border-[#F2EFE9]">
                      <span><strong>{e.puc_code}</strong> <span className="font-sans">{e.account_name}</span></span>
                      <span>{fmtCOP(e.balance)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between py-1 bg-[#FAF8F5] px-1 font-bold">
                    <span>3605 <span className="font-sans">Resultado del Ejercicio Actual</span></span>
                    <span>{fmtCOP(bsSum.currentYearResult ?? bsSum.netProfitAccumulated ?? 0)}</span>
                  </div>
                  {Math.abs(Number(bsSum.priorYearsResult || 0)) > 0.01 && (
                    <div className="flex justify-between py-1 bg-[#FAF8F5] px-1">
                      <span>3705 <span className="font-sans">Resultados Ejercicios Anteriores</span></span>
                      <span>{fmtCOP(bsSum.priorYearsResult || 0)}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
