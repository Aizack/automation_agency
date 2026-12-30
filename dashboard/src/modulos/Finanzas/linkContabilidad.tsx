import React, { useState, useEffect } from 'react';
import { authFetch as fetch } from '../../utils/api';
import { getCategoryLabel } from '../../data/pucExpenseCategories';
import type { AccountingModuleProps, AccountingSummary, TopProduct, DailyTrendItem, FixedExpense, AccountingInvoiceItem } from './types/finanzas.types';
import { AccountingLedgersTab } from './components/AccountingLedgersTab';
import { AccountingTaxExogenaTab } from './components/AccountingTaxExogenaTab';
import { AccountingTreasuryBalanceTab } from './components/AccountingTreasuryBalanceTab';
import { AccountingPucTreeAndLocksTab } from './components/AccountingPucTreeAndLocksTab';
import { AccountingFinancialStatementsTab } from './components/AccountingFinancialStatementsTab';
import { PaywallUpgradeBanner } from '../../components/PaywallUpgradeBanner';

export const LinkContabilidad: React.FC<AccountingModuleProps> = ({
  clientId,
  onNavigateTab,
  canFullPuc = true,
  canExogena = true,
  canPeriodLocks = true,
  currentPlanLabel,
}) => {
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'quarter' | 'semester' | 'year'>('month');
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1); // 1-12
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [isSpecificMonthMode, setIsSpecificMonthMode] = useState<boolean>(true);

  const [summary, setSummary] = useState<AccountingSummary | null>(null);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [dailyTrend, setDailyTrend] = useState<DailyTrendItem[]>([]);
  const [fixedExpenses, setFixedExpenses] = useState<FixedExpense[]>([]);
  const [invoicesList, setInvoicesList] = useState<AccountingInvoiceItem[]>([]);
  const [activeTableTab, setActiveTableTab] = useState<'incomes' | 'expenses'>('incomes');
  const [tableSearch, setTableSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<'resumen' | 'libros' | 'impuestos' | 'balance' | 'puc' | 'estados'>('resumen');
  const [incomeStatement, setIncomeStatement] = useState<{
    operatingIncome: number;
    salesReturns: number;
    netOperatingRevenue: number;
    costOfSales: number;
    grossProfit: number;
    grossMarginPct: number;
    totalOpExpenses: number;
    operatingProfit: number;
    financialExpenses: number;
    netIncomeBeforeTaxes: number;
    netMarginPct: number;
  } | null>(null);

  const fetchAccountingData = async () => {
    try {
      setLoading(true);
      const queryParams = isSpecificMonthMode
        ? `month=${selectedMonth}&year=${selectedYear}`
        : `period=${period}`;

      const [sumRes, topRes, trendRes, expRes, invRes, isRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/accounting/summary?${queryParams}`),
        fetch(`/api/clients/${clientId}/accounting/top-products?${queryParams}&limit=10`),
        fetch(`/api/clients/${clientId}/accounting/daily-trend?${queryParams}`),
        fetch(`/api/clients/${clientId}/fixed-expenses?${queryParams}`),
        fetch(`/api/clients/${clientId}/accounting/invoices?${queryParams}`),
        fetch(`/api/clients/${clientId}/accounting/income-statement?month=${selectedMonth}&year=${selectedYear}`)
      ]);

      const sumJson = await sumRes.json();
      const topJson = await topRes.json();
      const trendJson = await trendRes.json();
      const expJson = await expRes.json();
      const invJson = await invRes.json();
      const isJson = await isRes.json();

      if (sumJson.success) setSummary(sumJson);
      if (topJson.success) setTopProducts(topJson.products || []);
      if (trendJson.success) setDailyTrend(trendJson.trend || []);
      if (expJson.success) setFixedExpenses(expJson.expenses || []);
      if (invJson.success) setInvoicesList(invJson.invoices || []);
      if (isJson.success && isJson.summary) setIncomeStatement(isJson.summary);
    } catch (err) {
      console.error("Error al cargar módulo de contabilidad:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAccountingData();
  }, [clientId, period, selectedMonth, selectedYear, isSpecificMonthMode]);

  const handleDeleteExpense = async (id: string, concept?: string) => {
    const reason = prompt(`Motivo para anular "${concept || 'este gasto'}" (mínimo 5 caracteres):`);
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) alert('Debes indicar un motivo válido (mínimo 5 caracteres).');
      return;
    }
    try {
      const res = await fetch(`/api/clients/${clientId}/fixed-expenses/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const json = await res.json();
      if (json.success) {
        fetchAccountingData();
      } else {
        alert(json.error || 'No se pudo anular el gasto.');
      }
    } catch (err) {
      console.error('Error anulando gasto:', err);
    }
  };

  const formatCOP = (amount: number) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency', currency: 'COP', minimumFractionDigits: 0
    }).format(amount);
  };

  const getMethodLabel = (method: string) => {
    switch (method) {
      case 'efectivo': return '💵 Efectivo';
      case 'transferencia': return '🏦 Transferencia Bancaria';
      case 'tarjeta_credito': return '💳 Tarjeta de Crédito';
      case 'tarjeta_debito': return '💳 Tarjeta de Débito';
      case 'credito': return '📋 Crédito (por cuotas)';
      case 'sistecredito': return '🛍️ Sistecrédito';
      case 'addi': return '⚡ Addi';
      default: return method.toUpperCase();
    }
  };

  const maxTrendRevenue = Math.max(1, ...dailyTrend.map(t => t.revenue));
  const totalFixedExpensesSum = fixedExpenses.reduce((acc, curr) => acc + parseFloat(curr.amount || '0'), 0);

  const filteredInvoices = invoicesList
    .filter(inv => inv.status !== 'annulled' && (inv.status as any) !== 'anulada' && inv.status !== 'cancelled')
    .filter(inv => {
    if (!tableSearch.trim()) return true;
    const q = tableSearch.toLowerCase();
    return (
      (inv.invoice_number && String(inv.invoice_number).toLowerCase().includes(q)) ||
      (inv.customer_name && inv.customer_name.toLowerCase().includes(q)) ||
      (inv.payment_method && inv.payment_method.toLowerCase().includes(q)) ||
      (inv.seller_name && inv.seller_name.toLowerCase().includes(q)) ||
      (inv.status && inv.status.toLowerCase().includes(q))
    );
  });

  const filteredExpenses = fixedExpenses.filter(exp => {
    if (!tableSearch.trim()) return true;
    const q = tableSearch.toLowerCase();
    return (
      (exp.concept && exp.concept.toLowerCase().includes(q)) ||
      (exp.category && exp.category.toLowerCase().includes(q)) ||
      (exp.notes && exp.notes.toLowerCase().includes(q)) ||
      (exp.expense_type && exp.expense_type.toLowerCase().includes(q))
    );
  });

  const totalInvoicesSum = filteredInvoices.reduce(
    (acc, curr) => acc + parseFloat(String(curr.collected_amount ?? curr.total_amount ?? 0)),
    0
  );
  const totalFilteredExpensesSum = filteredExpenses.reduce((acc, curr) => acc + parseFloat(String(curr.amount || 0)), 0);

  return (
    <div className="space-y-6 text-[#161616] font-sans antialiased">
      {/* Header & Período Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E2DFD7] pb-5">
        <div>
          <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-mono block mb-1">
            ANÁLISIS FINANCIERO & LIBRO CONTABLE
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-normal text-[#161616] tracking-tight leading-none flex items-center gap-2">
            <span className="material-symbols-outlined text-[#D9381E] text-[28px]">bar_chart</span>
            Contabilidad y Flujo Financiero
          </h2>
          <p className="text-xs text-[#76746E] mt-2">
            Reporte consolidado de ingresos, gastos operativos, desglose por métodos de pago y tendencias.
          </p>
        </div>

        {/* Período Tabs & Selector de Mes Específico & Botón Registrar Gasto */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab ? onNavigateTab('registro_gastos') : (localStorage.setItem('client_active_tab', 'registro_gastos'), window.location.reload())}
            className="h-9 px-4 bg-[#D9381E] hover:bg-[#b82e18] text-white font-mono font-bold text-xs rounded-none flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs border-0 uppercase tracking-wider"
          >
            <span className="material-symbols-outlined text-[16px]">add_circle</span>
            Registrar Gasto
          </button>

          {/* Selector de Mes y Año Específico */}
          <div className="flex items-center gap-1.5 bg-white border border-[#E2DFD7] px-2 h-9 shadow-xs">
            <span className="material-symbols-outlined text-[16px] text-[#76746E]">calendar_month</span>
            <select
              value={selectedMonth}
              onChange={(e) => {
                const val = parseInt(e.target.value);
                if (!isNaN(val)) {
                  setSelectedMonth(val);
                  setIsSpecificMonthMode(true);
                }
              }}
              className="bg-white text-xs font-mono font-bold text-[#161616] outline-none cursor-pointer border-0 py-1"
            >
              {[
                { m: 1, name: 'Enero' },
                { m: 2, name: 'Febrero' },
                { m: 3, name: 'Marzo' },
                { m: 4, name: 'Abril' },
                { m: 5, name: 'Mayo' },
                { m: 6, name: 'Junio' },
                { m: 7, name: 'Julio' },
                { m: 8, name: 'Agosto' },
                { m: 9, name: 'Septiembre' },
                { m: 10, name: 'Octubre' },
                { m: 11, name: 'Noviembre' },
                { m: 12, name: 'Diciembre' }
              ].map(item => (
                <option key={item.m} value={item.m} className="bg-[#FAF8F3] text-[#161616]">{item.name}</option>
              ))}
            </select>

            <select
              value={selectedYear}
              onChange={(e) => {
                const val = parseInt(e.target.value);
                if (!isNaN(val)) {
                  setSelectedYear(val);
                  setIsSpecificMonthMode(true);
                }
              }}
              className="bg-white text-xs font-mono font-bold text-[#161616] outline-none cursor-pointer border-0 py-1"
            >
              {[2024, 2025, 2026, 2027, 2028].map(y => (
                <option key={y} value={y} className="bg-[#FAF8F3] text-[#161616]">{y}</option>
              ))}
            </select>
          </div>

          {/* Intervalos rápidos (Hoy, Semana, etc.) */}
          <div className="flex flex-wrap items-center gap-1 bg-white border border-[#E2DFD7] p-0.5 rounded-none shadow-xs h-9">
            {(['day', 'week', 'month', 'quarter', 'semester', 'year'] as const).map((p) => {
              const labels = { day: 'Hoy', week: 'Semana', month: 'Mes Actual', quarter: 'Trimestre', semester: 'Semestre', year: 'Año' };
              const isSelected = !isSpecificMonthMode && period === p;
              return (
                <button
                  key={p}
                  onClick={() => {
                    const currentDate = new Date();
                    setSelectedMonth(currentDate.getMonth() + 1);
                    setSelectedYear(currentDate.getFullYear());
                    setPeriod(p);
                    setIsSpecificMonthMode(false);
                  }}
                  className={`h-full px-2.5 text-xs font-mono font-bold rounded-none transition cursor-pointer border-0 uppercase tracking-wider ${
                    isSelected ? 'bg-[#161616] text-[#F6F4EE]' : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                  }`}
                >
                  {labels[p]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sub-pestañas de Contabilidad Formal (Fase 2 PUC / DIAN Exógena) */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#E2DFD7] pb-2">
        {([
          { id: 'resumen', label: '1. Resumen & P&G' },
          { id: 'libros', label: '2. Libro Diario & Auxiliar' },
          { id: 'impuestos', label: '3. Impuestos & Exógena DIAN' },
          { id: 'balance', label: '4. Balance, Bancos & Pasarelas' },
          { id: 'puc', label: '5. Catálogo NIIF & Cierres' },
          { id: 'estados', label: '6. Estados Financieros NIIF' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveSubTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider border transition cursor-pointer ${
              activeSubTab === tab.id
                ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                : 'bg-white text-[#76746E] border-[#E2DFD7] hover:text-[#161616] hover:border-[#161616]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeSubTab === 'resumen' && (loading ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white border border-[#E2DFD7] rounded-none">
          <div className="w-8 h-8 border-2 border-[#D9381E] border-t-transparent rounded-full animate-spin mb-3"></div>
          <p className="text-xs font-mono uppercase text-[#76746E] tracking-wider">Cargando estado contable...</p>
        </div>
      ) : (
        <>
          {/* Estado de Resultados Contable (P&G Clases 4, 6 y 5 — Devengo Real) */}
          {incomeStatement && (
            <div className="bg-white border border-[#E2DFD7] p-4 space-y-3 shadow-xs">
              <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[#E2DFD7] pb-2">
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-widest text-[#76746E] block">
                    Estado de Resultados Contable (NIIF / Clases 4 · 6 · 5 — Mes {selectedMonth}/{selectedYear})
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[#76746E]">
                  Margen Bruto: <strong className="text-[#161616]">{incomeStatement.grossMarginPct}%</strong> · Margen Neto: <strong className={incomeStatement.netIncomeBeforeTaxes >= 0 ? 'text-emerald-700' : 'text-[#D9381E]'}>{incomeStatement.netMarginPct}%</strong>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="p-2.5 bg-[#FAF8F5] border border-[#E2DFD7]">
                  <div className="text-[10px] font-mono uppercase text-[#76746E]">Ingresos Netos (41)</div>
                  <div className="text-sm font-mono font-bold text-[#161616] mt-0.5">{formatCOP(incomeStatement.netOperatingRevenue)}</div>
                  {incomeStatement.salesReturns > 0 && (
                    <div className="text-[10px] font-mono text-[#D9381E]">Dev: -{formatCOP(incomeStatement.salesReturns)}</div>
                  )}
                </div>
                <div className="p-2.5 bg-[#FAF8F5] border border-[#E2DFD7]">
                  <div className="text-[10px] font-mono uppercase text-[#76746E]">Costo de Ventas (61)</div>
                  <div className="text-sm font-mono font-bold text-[#76746E] mt-0.5">{formatCOP(incomeStatement.costOfSales)}</div>
                </div>
                <div className="p-2.5 bg-[#FAF8F5] border border-[#E2DFD7]">
                  <div className="text-[10px] font-mono uppercase text-[#76746E]">Utilidad Bruta</div>
                  <div className="text-sm font-mono font-bold text-emerald-700 mt-0.5">{formatCOP(incomeStatement.grossProfit)}</div>
                </div>
                <div className="p-2.5 bg-[#FAF8F5] border border-[#E2DFD7]">
                  <div className="text-[10px] font-mono uppercase text-[#76746E]">Gastos Operativos (51/52)</div>
                  <div className="text-sm font-mono font-bold text-[#D9381E] mt-0.5">{formatCOP(incomeStatement.totalOpExpenses)}</div>
                </div>
                <div className="p-2.5 bg-[#FAF8F5] border border-[#E2DFD7]">
                  <div className="text-[10px] font-mono uppercase text-[#76746E]">Gastos Financieros (53)</div>
                  <div className="text-sm font-mono font-bold text-[#76746E] mt-0.5">{formatCOP(incomeStatement.financialExpenses)}</div>
                </div>
                <div className="p-2.5 bg-[#161616] text-[#F6F4EE] border border-[#161616]">
                  <div className="text-[10px] font-mono uppercase text-[#A09D95]">Utilidad Neta Antes Imp.</div>
                  <div className={`text-sm font-mono font-bold mt-0.5 ${incomeStatement.netIncomeBeforeTaxes >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {formatCOP(incomeStatement.netIncomeBeforeTaxes)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex justify-between items-start gap-2 shadow-xs">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">Ingresos Recaudados (Caja/Bancos)</p>
                <p className="text-2xl font-bold text-[#161616] font-mono mt-1">{formatCOP(summary?.total_revenue || 0)}</p>
                <div className="mt-2 pt-2 border-t border-[#E2DFD7] space-y-0.5 text-[10px] font-mono text-[#76746E]">
                  <p className="flex items-center justify-between gap-2">
                    <span>Facturado del período:</span>
                    <strong className="text-[#161616]">{formatCOP(summary?.total_billed_revenue ?? 0)}</strong>
                  </p>
                  {summary?.collected_from_current_period !== undefined && (
                    <p className="flex items-center justify-between gap-2">
                      <span>Cobrado ventas período:</span>
                      <strong className="text-[#137333]">{formatCOP(summary.collected_from_current_period)}</strong>
                    </p>
                  )}
                  {(summary?.collected_from_prior_credit || 0) > 0 && (
                    <p className="flex items-center justify-between gap-2">
                      <span>Abonos meses ant.:</span>
                      <strong className="text-[#1E40AF]">{formatCOP(summary?.collected_from_prior_credit || 0)}</strong>
                    </p>
                  )}
                  {(summary?.credit_financed_pending || 0) > 0 && (
                    <p className="flex items-center justify-between gap-2">
                      <span>Por cobrar cartera:</span>
                      <strong className="text-[#B45309]">{formatCOP(summary?.credit_financed_pending || 0)}</strong>
                    </p>
                  )}
                </div>
              </div>
              <div className="w-9 h-9 bg-[#FAF8F5] border border-[#E2DFD7] flex items-center justify-center text-[#D9381E] shrink-0">
                <span className="material-symbols-outlined text-[20px]">payments</span>
              </div>
            </div>

            <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex justify-between items-center shadow-xs">
              <div>
                <p className="text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">Gastos Operativos</p>
                <p className="text-2xl font-bold text-[#D9381E] font-mono mt-1">{formatCOP(totalFixedExpensesSum)}</p>
              </div>
              <div className="w-9 h-9 bg-[#FAF8F5] border border-[#E2DFD7] flex items-center justify-center text-[#B45309]">
                <span className="material-symbols-outlined text-[20px]">account_balance_wallet</span>
              </div>
            </div>

            <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex justify-between items-center shadow-xs">
              <div>
                <p className="text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">Ticket Promedio</p>
                <p className="text-2xl font-bold text-[#161616] font-mono mt-1">{formatCOP(summary?.average_ticket || 0)}</p>
              </div>
              <div className="w-9 h-9 bg-[#FAF8F5] border border-[#E2DFD7] flex items-center justify-center text-[#161616]">
                <span className="material-symbols-outlined text-[20px]">analytics</span>
              </div>
            </div>

            <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex justify-between items-center shadow-xs">
              <div>
                <p className="text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">Facturas Emitidas</p>
                <p className="text-2xl font-bold text-[#161616] font-mono mt-1">{summary?.total_invoices || 0}</p>
              </div>
              <div className="w-9 h-9 bg-[#FAF8F5] border border-[#E2DFD7] flex items-center justify-center text-[#161616]">
                <span className="material-symbols-outlined text-[20px]">receipt_long</span>
              </div>
            </div>
          </div>

          {/* Sección de Tablas Contables (Intercambiable entre Ingresos y Gastos con Formato de Tabla Tradicional) */}
          <div className="bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 shadow-xs">
            {/* Header con Pestañas de Intercambio y Buscador Rápido */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2DFD7] pb-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTableTab('incomes')}
                  className={`px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border transition cursor-pointer ${
                    activeTableTab === 'incomes'
                      ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                      : 'bg-[#FAF8F5] text-[#76746E] hover:text-[#161616] border-[#E2DFD7]'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] text-[#22C55E]">payments</span>
                  <span>Tabla de Ingresos</span>
                  <span className="px-1.5 py-0.5 bg-white/20 text-[10px] font-mono rounded">
                    {filteredInvoices.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTableTab('expenses')}
                  className={`px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border transition cursor-pointer ${
                    activeTableTab === 'expenses'
                      ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                      : 'bg-[#FAF8F5] text-[#76746E] hover:text-[#161616] border-[#E2DFD7]'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] text-[#D9381E]">account_balance_wallet</span>
                  <span>Tabla de Gastos</span>
                  <span className="px-1.5 py-0.5 bg-white/20 text-[10px] font-mono rounded">
                    {filteredExpenses.length}
                  </span>
                </button>
              </div>

              {/* Buscador Rápido */}
              <div className="flex items-center gap-2 bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5">
                <span className="material-symbols-outlined text-[16px] text-[#76746E]">search</span>
                <input
                  type="text"
                  placeholder={activeTableTab === 'incomes' ? 'Buscar cliente, factura o método...' : 'Buscar concepto, categoría o notas...'}
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  className="bg-transparent text-xs font-mono outline-none w-56 sm:w-64 placeholder:text-[#A8A29E]"
                />
                {tableSearch && (
                  <button onClick={() => setTableSearch('')} className="text-[#76746E] hover:text-[#161616] cursor-pointer border-0 bg-transparent">
                    <span className="material-symbols-outlined text-[14px]">close</span>
                  </button>
                )}
              </div>
            </div>

            {/* TABLA DE INGRESOS */}
            {activeTableTab === 'incomes' && (
              filteredInvoices.length === 0 ? (
                <p className="text-xs text-[#76746E] text-center py-10 italic font-mono">
                  {tableSearch ? 'No se encontraron facturas con el criterio de búsqueda.' : 'No hay ingresos registrados en el período seleccionado.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[#76746E] font-mono uppercase text-[10px] font-bold tracking-wider">
                        <th className="py-2.5 px-3">Factura</th>
                        <th className="py-2.5 px-3">Fecha & Hora</th>
                        <th className="py-2.5 px-3">Cliente</th>
                        <th className="py-2.5 px-3">Asesor / Vendedor</th>
                        <th className="py-2.5 px-3">Método de Pago</th>
                        <th className="py-2.5 px-3 text-center">Estado</th>
                        <th className="py-2.5 px-3 text-right">Recaudado Real</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2DFD7]">
                      {filteredInvoices.map((inv) => {
                        const dateObj = new Date(inv.created_at);
                        const formattedDate = isNaN(dateObj.getTime())
                          ? inv.created_at
                          : dateObj.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                        const totalVal = parseFloat(String(inv.total_amount || 0));
                        const collectedVal = parseFloat(String(inv.collected_amount ?? totalVal));
                        const pendingVal = parseFloat(String(inv.pending_balance ?? 0));

                        return (
                          <tr key={inv.id} className="hover:bg-[#FAF8F5]/80 transition-colors">
                            <td className="py-3 px-3 font-mono font-bold text-[#161616]">
                              #FAC-{inv.invoice_number || inv.id.substring(0, 6)}
                            </td>
                            <td className="py-3 px-3 font-mono text-[#76746E] whitespace-nowrap">
                              {formattedDate}
                            </td>
                            <td className="py-3 px-3">
                              <span className="font-serif font-bold text-[#161616] block">{inv.customer_name || 'Consumidor Final'}</span>
                              {inv.customer_phone && <span className="font-mono text-[10px] text-[#76746E] block">{inv.customer_phone}</span>}
                            </td>
                            <td className="py-3 px-3 font-mono text-[#76746E]">
                              {inv.seller_name || 'Sin asignar'}
                            </td>
                            <td className="py-3 px-3">
                              <span className="px-2 py-0.5 bg-[#FAF8F5] border border-[#E2DFD7] text-[11px] font-mono rounded-none inline-block">
                                {getMethodLabel(inv.payment_method)}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded-none border ${
                                inv.status === 'paid' || inv.status === 'completed'
                                  ? 'bg-[#E6F4EA] text-[#137333] border-[#CEEAD6]'
                                  : 'bg-[#FEF7E0] text-[#B45309] border-[#FDE68A]'
                              }`}>
                                {inv.status === 'paid' ? 'Pagada' : inv.status}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold text-[#161616] whitespace-nowrap">
                              <span>{formatCOP(collectedVal)}</span>
                              {(inv.is_credit_sale || pendingVal > 0.5) && (
                                <span className="block text-[10px] font-normal text-[#76746E]">
                                  Factura: {formatCOP(totalVal)} · Pend: {formatCOP(pendingVal)}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#FAF8F5] border-t-2 border-[#161616] font-mono font-bold text-xs">
                        <td colSpan={6} className="py-3 px-3 text-right uppercase text-[#76746E]">
                          Total Recaudado en Facturas ({filteredInvoices.length} registros):
                        </td>
                        <td className="py-3 px-3 text-right text-[#161616] text-sm">
                          {formatCOP(totalInvoicesSum)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )
            )}

            {/* TABLA DE GASTOS */}
            {activeTableTab === 'expenses' && (
              filteredExpenses.length === 0 ? (
                <p className="text-xs text-[#76746E] text-center py-10 italic font-mono">
                  {tableSearch ? 'No se encontraron gastos con el criterio de búsqueda.' : 'No hay gastos registrados en el período seleccionado. Haz clic en "Registrar Gasto" para agregar.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[#76746E] font-mono uppercase text-[10px] font-bold tracking-wider">
                        <th className="py-2.5 px-3">Fecha</th>
                        <th className="py-2.5 px-3">Tipo</th>
                        <th className="py-2.5 px-3">Categoría / NIIF</th>
                        <th className="py-2.5 px-3">Concepto</th>
                        <th className="py-2.5 px-3">Método</th>
                        <th className="py-2.5 px-3">Responsable</th>
                        <th className="py-2.5 px-3">Notas / Tercero</th>
                        <th className="py-2.5 px-3 text-right">Monto Gasto</th>
                        <th className="py-2.5 px-3 text-center">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2DFD7]">
                      {filteredExpenses.map((exp) => {
                        const isOccasional = exp.expense_type === 'ocasional';
                        const dateStr = exp.effective_date || exp.expense_date || exp.created_at;
                        const formattedDate = dateStr ? dateStr.substring(0, 10) : '';

                        return (
                          <tr key={exp.id} className="hover:bg-[#FAF8F5]/80 transition-colors">
                            <td className="py-3 px-3 font-mono text-[#76746E] whitespace-nowrap">
                              {formattedDate}
                            </td>
                            <td className="py-3 px-3">
                              <span className={`text-[9px] uppercase font-mono font-bold px-2 py-0.5 rounded-none border ${
                                isOccasional 
                                  ? 'bg-white text-[#161616] border-[#E2DFD7]' 
                                  : 'bg-[#FEF7E0] text-[#B45309] border-[#FDE68A]'
                              }`}>
                                {isOccasional ? '⚡ Ocasional' : '📌 Fijo'}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <span className="text-[10px] uppercase font-mono font-bold text-[#76746E] px-2 py-0.5 bg-[#FAF8F5] rounded-none border border-[#E2DFD7] block w-fit">
                                {exp.category_label || getCategoryLabel(exp.category)}
                              </span>
                              {exp.puc_code && (
                                <span className="text-[9px] font-mono text-[#76746E]">NIIF {exp.puc_code}</span>
                              )}
                            </td>
                            <td className="py-3 px-3 font-serif font-bold text-[#161616]">
                              {exp.concept}
                            </td>
                            <td className="py-3 px-3 font-mono text-[11px] uppercase text-[#161616]">
                              {exp.payment_method || 'transferencia'}
                            </td>
                            <td className="py-3 px-3 font-mono text-[11px] text-[#76746E]">
                              {exp.created_by || 'Usuario'}
                            </td>
                            <td className="py-3 px-3 font-mono text-[#76746E] text-[11px]">
                              {exp.supplier_name ? `${exp.supplier_name} ` : ''}{exp.notes || '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold text-[#D9381E] whitespace-nowrap">
                              {formatCOP(parseFloat(exp.amount || '0'))}
                            </td>
                            <td className="py-3 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(exp.id, exp.concept)}
                                className="text-[#76746E] hover:text-[#C5221F] p-1 rounded-none hover:bg-white border border-transparent hover:border-[#E2DFD7] transition cursor-pointer"
                                title="Anular gasto con motivo"
                              >
                                <span className="material-symbols-outlined text-[16px]">block</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#FAF8F5] border-t-2 border-[#161616] font-mono font-bold text-xs">
                        <td colSpan={7} className="py-3 px-3 text-right uppercase text-[#76746E]">
                          Total Gastos ({filteredExpenses.length} registros):
                        </td>
                        <td className="py-3 px-3 text-right text-[#D9381E] text-sm">
                          {formatCOP(totalFilteredExpensesSum)}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )
            )}
          </div>

          {/* Gráfico de Tendencia Diaria y Desglose de Métodos de Pago */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 shadow-xs overflow-visible">
              <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
                <h3 className="font-serif font-bold text-base text-[#161616] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#D9381E] text-[20px]">show_chart</span>
                  Tendencia Diaria de Ventas
                </h3>
                <span className="text-[11px] text-[#76746E] font-mono">{dailyTrend.length} día(s) activo(s)</span>
              </div>

              {!dailyTrend || dailyTrend.length === 0 ? (
                <p className="text-xs text-[#76746E] text-center py-12 italic font-mono">No hay ventas registradas en el período seleccionado.</p>
              ) : (
                <div className="pt-16 pb-4 px-2">
                  <div className="h-64 flex items-end gap-3 sm:gap-5 border-b border-[#E2DFD7] pb-2 overflow-x-auto custom-scrollbar pt-12">
                    {dailyTrend.map((t, idx) => {
                      const heightPct = Math.max(12, Math.round((t.revenue / maxTrendRevenue) * 100));
                      const dateObj = new Date(t.date + 'T00:00:00');
                      const dateFormatted = isNaN(dateObj.getTime()) ? t.date : dateObj.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
                      const isFirst = idx === 0;
                      const isLast = idx === dailyTrend.length - 1;
                      const tooltipPosClass = isFirst ? 'left-0 translate-x-0' : isLast ? 'right-0 left-auto translate-x-0' : 'left-1/2 -translate-x-1/2';

                      return (
                        <div key={t.date} className="flex-1 max-w-[64px] min-w-[36px] flex flex-col items-center gap-1 group relative h-full justify-end cursor-pointer">
                          <div className={`absolute -top-14 ${tooltipPosClass} opacity-0 group-hover:opacity-100 transition-opacity bg-[#161616] text-[#F6F4EE] border border-[#161616] p-2 rounded-none text-xs font-mono font-bold whitespace-nowrap z-50 pointer-events-none shadow-xl flex flex-col items-center gap-0.5`}>
                            <span className="text-[10px] text-[#E2DFD7]">{dateFormatted}</span>
                            <span className="text-[#D9381E] font-mono text-xs font-bold">{formatCOP(t.revenue)}</span>
                            <span className="text-[9px] font-mono text-[#F6F4EE] opacity-80">{t.count} venta(s)</span>
                          </div>

                          <span className="text-[9px] font-mono font-bold text-[#161616] opacity-75 group-hover:opacity-100 transition truncate max-w-full text-center mb-0.5">
                            {t.revenue >= 1000000 ? `$${(t.revenue / 1000000).toFixed(1)}M` : t.revenue >= 1000 ? `$${Math.round(t.revenue / 1000)}k` : `$${t.revenue}`}
                          </span>

                          <div 
                            style={{ height: `${heightPct}%` }} 
                            className="w-full bg-[#161616] group-hover:bg-[#D9381E] rounded-none transition-colors duration-200"
                          />

                          <span className="text-[10px] text-[#76746E] font-mono truncate w-full text-center font-bold group-hover:text-[#161616] transition mt-1">
                            {dateFormatted}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Métodos de Pago */}
            <div className="lg:col-span-4 bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 shadow-xs">
              <h3 className="font-serif font-bold text-base text-[#161616] flex items-center gap-2 border-b border-[#E2DFD7] pb-3">
                <span className="material-symbols-outlined text-[#D9381E] text-[20px]">credit_card</span>
                Ingresos por Método de Pago
              </h3>

              {!summary || summary.by_payment_method.length === 0 ? (
                <p className="text-xs text-[#76746E] text-center py-8 italic font-mono">Sin datos registrados.</p>
              ) : (
                <div className="space-y-4">
                  {summary.by_payment_method.map((item) => {
                    const pct = summary.total_revenue > 0 ? Math.round((item.total / summary.total_revenue) * 100) : 0;
                    return (
                      <div key={item.method} className="space-y-1">
                        <div className="flex justify-between items-center text-xs">
                          <span className="font-serif font-bold text-[#161616]">{getMethodLabel(item.method)}</span>
                          <span className="font-mono text-[#D9381E] font-bold">{formatCOP(item.total)} ({pct}%)</span>
                        </div>
                        <div className="w-full bg-[#FAF8F5] h-2 rounded-none border border-[#E2DFD7] overflow-hidden">
                          <div style={{ width: `${pct}%` }} className="bg-[#161616] h-full transition-all duration-500" />
                        </div>
                        <p className="text-[10px] text-[#76746E] text-right font-mono">{item.count} transacción(es)</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Top Productos Más Vendidos */}
          <div className="bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 shadow-xs">
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
              <h3 className="font-serif font-bold text-base text-[#161616] flex items-center gap-2">
                <span className="material-symbols-outlined text-[#D9381E] text-[20px]">workspace_premium</span>
                Top Productos Más Vendidos
              </h3>
              <span className="text-[11px] text-[#76746E] font-mono">Ranking del período</span>
            </div>

            {topProducts.length === 0 ? (
              <p className="text-xs text-[#76746E] text-center py-8 italic font-mono">No hay ventas registradas en este período.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[#76746E] font-mono uppercase text-[10px] font-bold tracking-wider">
                      <th className="py-2.5 px-3">Ranking</th>
                      <th className="py-2.5 px-3">Producto</th>
                      <th className="py-2.5 px-3 text-center">Unidades Vendidas</th>
                      <th className="py-2.5 px-3 text-right">Precio Promedio</th>
                      <th className="py-2.5 px-3 text-right">Total Recaudado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DFD7]">
                    {topProducts.map((p) => (
                      <tr key={p.product_id} className="hover:bg-[#FAF8F5]/80 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-[#D9381E]">#{p.rotation_rank}</td>
                        <td className="py-3 px-3 font-serif font-bold text-[#161616]">{p.product_name}</td>
                        <td className="py-3 px-3 text-center font-mono font-bold">{p.total_sold} ud.</td>
                        <td className="py-3 px-3 text-right font-mono text-[#76746E]">{formatCOP(p.avg_price)}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-[#161616]">{formatCOP(p.total_revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ))}

      {activeSubTab === 'libros' && (
        canFullPuc ? (
          <AccountingLedgersTab clientId={clientId} month={selectedMonth} year={selectedYear} />
        ) : (
          <PaywallUpgradeBanner
            title="Libro Diario y Auxiliar NIIF Completo"
            description="Registra comprobantes manuales, consulta libros oficiales por tercero y revisa asientos detallados desde el Plan Escala."
            requiredPlanLabel="Escala"
            currentPlanLabel={currentPlanLabel}
          />
        )
      )}
      {activeSubTab === 'impuestos' && (
        canExogena ? (
          <AccountingTaxExogenaTab clientId={clientId} month={selectedMonth} year={selectedYear} />
        ) : (
          <PaywallUpgradeBanner
            title="Impuestos DIAN y Medios Magnéticos (Exógena)"
            description="Genera formatos 1001–1009, conciliación fiscal Form 300/350 y reportes auditados listos para DIAN desde el Plan Escala."
            requiredPlanLabel="Escala"
            currentPlanLabel={currentPlanLabel}
          />
        )
      )}
      {activeSubTab === 'balance' && (
        <AccountingTreasuryBalanceTab
          clientId={clientId}
          onOpenFinancialStatements={() => setActiveSubTab('estados')}
        />
      )}
      {activeSubTab === 'puc' && (
        (canFullPuc || canPeriodLocks) ? (
          <AccountingPucTreeAndLocksTab clientId={clientId} month={selectedMonth} year={selectedYear} />
        ) : (
          <PaywallUpgradeBanner
            title="Catálogo NIIF Jerárquico y Cierres de Período"
            description="Administra el Plan Único de Cuentas NIIF completo y bloquea períodos contables cerrados desde el Plan Escala."
            requiredPlanLabel="Escala"
            currentPlanLabel={currentPlanLabel}
          />
        )
      )}
      {activeSubTab === 'estados' && (
        canFullPuc ? (
          <AccountingFinancialStatementsTab
            clientId={clientId}
            initialYear={selectedYear}
            initialMonth={selectedMonth}
          />
        ) : (
          <PaywallUpgradeBanner
            title="Estados Financieros NIIF y Descargas Oficiales"
            description="Genera y descarga en Excel y PDF firmado tu Balance de Prueba NIIF, Estado de Resultados (P&G) y Balance General desde el Plan Escala."
            requiredPlanLabel="Escala"
            currentPlanLabel={currentPlanLabel}
          />
        )
      )}
    </div>
  );
};

