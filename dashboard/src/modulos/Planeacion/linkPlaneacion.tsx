import React, { useEffect, useState } from 'react';
import type { FinancialModelData, PlaneacionModuleProps } from './types/planeacion.types';
import {
  formatCop as formatCOP,
  fetchBankAccountsApi,
  fetchFinancialModelAndClientApi,
  createInitialInvestmentApi,
  deleteInitialInvestmentApi,
  createLoanApi,
  deleteLoanApi,
} from './functions/planeacionApi';
import { getClientTimeZone } from '../../utils/dateTime';
import { LiquidityAndSimulatorPanel } from './components/LiquidityAndSimulatorPanel';
import { AiCfoStrategyPanel } from './components/AiCfoStrategyPanel';
import { PaywallUpgradeBanner } from '../../components/PaywallUpgradeBanner';

interface LinkPlaneacionInternalProps extends PlaneacionModuleProps {
  hasPlanningElite?: boolean;
  currentPlanLabel?: string;
}

export const LinkPlaneacion: React.FC<LinkPlaneacionInternalProps> = ({
  clientId,
  hasPlanningElite = true,
  currentPlanLabel = 'Actual',
}) => {
  const [activeTab, setActiveTab] = useState<'financiero_real' | 'liquidez_ia' | 'inversion_deuda' | 'pricing' | 'legal_hub'>('financiero_real');
  const [finModel, setFinModel] = useState<FinancialModelData | null>(null);
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Formulario Inversión Inicial (CAPEX)
  const [invCategory, setInvCategory] = useState<string>('adecuacion');
  const [invPucCode, setInvPucCode] = useState<string>('152405');
  const [invBankAccountId, setInvBankAccountId] = useState<string>('');
  const [invConcept, setInvConcept] = useState<string>('');
  const [invAmount, setInvAmount] = useState<string>('');
  const [invNotes, setInvNotes] = useState<string>('');
  const [savingInv, setSavingInv] = useState<boolean>(false);

  // Formulario Préstamo Bancario
  const [bankName, setBankName] = useState<string>('');
  const [loanPucCode, setLoanPucCode] = useState<string>('210510');
  const [creditorNit, setCreditorNit] = useState<string>('');
  const [loanBankAccountId, setLoanBankAccountId] = useState<string>('');
  const [loanDisbursementDate, setLoanDisbursementDate] = useState<string>(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: getClientTimeZone() }).format(new Date())
  );
  const [loanAmount, setLoanAmount] = useState<string>('');
  const [interestRate, setInterestRate] = useState<string>('1.5');
  const [termMonths, setTermMonths] = useState<string>('36');
  const [loanNotes, setLoanNotes] = useState<string>('');
  const [savingLoan, setSavingLoan] = useState<boolean>(false);

  // Calculadora de Precios & Ganancia Deseada por el Dueño
  const [bomCost, setBomCost] = useState<string>('15000');
  const [desiredMargin, setDesiredMargin] = useState<string>('50');
  const [desiredProfit, setDesiredProfit] = useState<string>('2000000');

  // Hub Legal & Transparencia IA (datos reales de la tienda)
  const [businessLegalName, setBusinessLegalName] = useState<string>('');
  const [businessNit, setBusinessNit] = useState<string>('');
  const [businessDomain, setBusinessDomain] = useState<string>('');
  const [activeLegalDocTab, setActiveLegalDocTab] = useState<'terminos' | 'ai_transparency'>('terminos');
  const [copySuccess, setCopySuccess] = useState<string | null>(null);

  const fetchFinancialModel = async () => {
    try {
      setLoading(true);
      const [{ model, clientInfo }, banks] = await Promise.all([
        fetchFinancialModelAndClientApi(clientId),
        fetchBankAccountsApi(clientId),
      ]);
      if (model) setFinModel(model);
      setBankAccounts(banks);
      if (clientInfo) {
        setBusinessLegalName((prev) => prev || clientInfo.name || 'Empresa / Comercio');
        setBusinessNit((prev) => prev || clientInfo.nit || clientInfo.tax_id || 'Por configurar en Tienda');
        setBusinessDomain(
          (prev) => prev || clientInfo.website || (clientInfo.slug ? `frant.app/tienda/${clientInfo.slug}` : window.location.host)
        );
      }
    } catch (err) {
      console.error('Error al cargar modelo financiero:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFinancialModel();
  }, [clientId]);

  const handleAddInvestment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invConcept || !invAmount) return;
    try {
      setSavingInv(true);
      const json = await createInitialInvestmentApi(clientId, {
        category: invCategory,
        puc_code: invPucCode,
        bank_account_id: invBankAccountId || null,
        concept: invConcept,
        amount: parseFloat(invAmount),
        notes: invNotes,
      });
      if (json.success) {
        setInvConcept('');
        setInvAmount('');
        setInvNotes('');
        setInvBankAccountId('');
        fetchFinancialModel();
      } else {
        alert(json.error || 'Error guardando inversión inicial.');
      }
    } catch {
      alert('Error de conexión.');
    } finally {
      setSavingInv(false);
    }
  };

  const handleDeleteInvestment = async (id: string) => {
    if (!confirm('¿Deseas eliminar este ítem de inversión inicial?')) return;
    try {
      const json = await deleteInitialInvestmentApi(clientId, id);
      if (json.success) fetchFinancialModel();
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName || !loanAmount || !termMonths) return;
    try {
      setSavingLoan(true);
      const json = await createLoanApi(clientId, {
        bank_name: bankName,
        puc_code: loanPucCode,
        creditor_nit: creditorNit.trim() || undefined,
        bank_account_id: loanBankAccountId || null,
        disbursement_date: loanDisbursementDate || null,
        loan_amount: parseFloat(loanAmount),
        monthly_interest_rate: parseFloat(interestRate || '1.5'),
        term_months: parseInt(termMonths || '36'),
        notes: loanNotes,
      });
      if (json.success) {
        setBankName('');
        setCreditorNit('');
        setLoanBankAccountId('');
        setLoanAmount('');
        setLoanNotes('');
        fetchFinancialModel();
      } else {
        alert(json.error || 'Error guardando crédito.');
      }
    } catch {
      alert('Error de conexión.');
    } finally {
      setSavingLoan(false);
    }
  };

  const handleDeleteLoan = async (id: string) => {
    if (!confirm('¿Deseas eliminar este préstamo bancario?')) return;
    try {
      const json = await deleteLoanApi(clientId, id);
      if (json.success) fetchFinancialModel();
    } catch (err) {
      console.error(err);
    }
  };

  // Cálculos de Pricing
  const bomNum = parseFloat(bomCost) || 0;
  const marginNum = parseFloat(desiredMargin) || 0;
  const calculatedPrice = marginNum < 100 ? bomNum / (1 - marginNum / 100) : 0;
  const grossProfit = calculatedPrice - bomNum;

  // Métricas determinísticas reales (Sección 5.1 sin fórmulas sintéticas)
  const payrollTotal = finModel?.payroll?.totalPayrollCost || 0;
  const fixedExpensesTotal = finModel?.fixedExpenses?.totalFixedExpenses || 0;
  const totalOpFixed = finModel?.metrics?.totalOperationalFixedCosts || 0;
  const totalDebtService = finModel?.loans?.totalMonthlyDebtService || 0;
  const breakEvenAccounting = finModel?.metrics?.breakEvenAccounting || 0;
  const breakEvenReal = finModel?.metrics?.breakEvenFinancialReal || 0;
  const totalInitialInvestment = finModel?.investments?.totalInitialInvestment || 0;
  const avgMarginPct = Math.round((finModel?.metrics?.avgMarginRatio || 0.4) * 100);
  const realMonthlyFreeCash = finModel?.liquidity?.realMonthlyFreeCash ?? 0;
  const paybackMonths = finModel?.liquidity?.paybackMonths ?? null;

  return (
    <div className="space-y-6 text-[#161616] font-sans antialiased">
      {/* Encabezado Principal Wabi-Sabi */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E2DFD7]">
        <div>
          <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-mono block mb-1">
            ESTRATEGIA, LIQUIDEZ REAL &amp; IA CFO
          </span>
          <h2 className="font-serif text-2xl sm:text-3xl font-normal text-[#161616] tracking-tight leading-none">
            Planeación Empresarial &amp; Punto de Equilibrio
          </h2>
          <p className="text-xs text-[#76746E] mt-1.5">
            Modelo financiero auditado: Nómina {finModel?.payroll?.payrollSource === 'payroll_run' ? 'de corrida cerrada' : 'estimada (+49.5%)'}, Margen ponderado 90d, Deuda 2105 y Liquidez 30/60/90d.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchFinancialModel}
            className="px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider text-[#161616] bg-white border border-[#E2DFD7] hover:border-[#161616] transition cursor-pointer flex items-center gap-2 shadow-xs"
          >
            <span className="material-symbols-outlined text-[16px]">refresh</span>
            Actualizar Modelo
          </button>
        </div>
      </div>

      {/* Sub-Navegación / Barra Zen de Pestañas */}
      <div className="bg-white border border-[#E2DFD7] p-1.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('financiero_real')}
            className={`px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-2 border ${
              activeTab === 'financiero_real'
                ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                : 'bg-transparent text-[#76746E] hover:text-[#161616] hover:bg-[#FAF8F5] border-transparent'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">analytics</span>
            Equilibrio Real
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('liquidez_ia')}
            className={`px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-2 border ${
              activeTab === 'liquidez_ia'
                ? 'bg-[#D9381E] text-white border-[#D9381E]'
                : 'bg-transparent text-[#76746E] hover:text-[#161616] hover:bg-[#FAF8F5] border-transparent'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">psychology</span>
            Liquidez 30/60/90 &amp; IA CFO
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('inversion_deuda')}
            className={`px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-2 border ${
              activeTab === 'inversion_deuda'
                ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                : 'bg-transparent text-[#76746E] hover:text-[#161616] hover:bg-[#FAF8F5] border-transparent'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">account_balance</span>
            CAPEX &amp; Deuda
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pricing')}
            className={`px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-2 border ${
              activeTab === 'pricing'
                ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                : 'bg-transparent text-[#76746E] hover:text-[#161616] hover:bg-[#FAF8F5] border-transparent'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">sell</span>
            Precios &amp; Margen
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('legal_hub')}
            className={`px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-2 border ${
              activeTab === 'legal_hub'
                ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                : 'bg-transparent text-[#76746E] hover:text-[#161616] hover:bg-[#FAF8F5] border-transparent'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">balance</span>
            Legal &amp; Transparencia
          </button>
        </div>

        <div className="hidden md:flex items-center gap-2 text-[11px] font-mono text-[#76746E] pr-2">
          <span className="w-2 h-2 rounded-full bg-[#137333]"></span>
          <span>Motor Determinístico</span>
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white border border-[#E2DFD7] rounded-none">
          <div className="w-8 h-8 border-2 border-[#D9381E] border-t-transparent rounded-full animate-spin mb-3"></div>
          <p className="text-xs font-mono uppercase text-[#76746E] tracking-wider">Cargando modelo financiero real...</p>
        </div>
      ) : (
        <>
          {/* TAB 1: PUNTO DE EQUILIBRIO REAL */}
          {activeTab === 'financiero_real' && (
            <div className="space-y-6 animate-fade-in">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex flex-col justify-between shadow-xs">
                  <div>
                    <div className="flex justify-between items-center text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">
                      <span>Nómina Total</span>
                      <span className="text-[#D9381E] font-bold">
                        {finModel?.payroll?.payrollSource === 'payroll_run' ? `Real ${finModel?.payroll?.lastClosedPeriod}` : '+49.5% Ley'}
                      </span>
                    </div>
                    <p className="text-2xl font-bold text-[#161616] font-mono mt-1">{formatCOP(payrollTotal)}</p>
                  </div>
                  <p className="text-[10px] text-[#76746E] font-mono mt-2 border-t border-[#E2DFD7] pt-1.5">
                    Base: {formatCOP(finModel?.payroll?.basePayroll || 0)} + Aportes/Prov.
                  </p>
                </div>

                <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex flex-col justify-between shadow-xs">
                  <div>
                    <span className="text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">Gastos Fijos Mes</span>
                    <p className="text-2xl font-bold text-[#D9381E] font-mono mt-1">{formatCOP(fixedExpensesTotal)}</p>
                  </div>
                  <p className="text-[10px] text-[#76746E] font-mono mt-2 border-t border-[#E2DFD7] pt-1.5">
                    Prom 3M: {formatCOP(finModel?.fixedExpenses?.fixedExpensesAvg3m || fixedExpensesTotal)}
                  </p>
                </div>

                <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex flex-col justify-between shadow-xs">
                  <div>
                    <span className="text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">Servicio Deuda 2105</span>
                    <p className="text-2xl font-bold text-[#C5221F] font-mono mt-1">{formatCOP(totalDebtService)}</p>
                  </div>
                  <p className="text-[10px] text-[#76746E] font-mono mt-2 border-t border-[#E2DFD7] pt-1.5">
                    Cuotas mensuales créditos activos
                  </p>
                </div>

                <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex flex-col justify-between shadow-xs">
                  <div>
                    <span className="text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">Margen Bruto Real</span>
                    <p className="text-2xl font-bold text-[#137333] font-mono mt-1">{avgMarginPct}%</p>
                  </div>
                  <p className="text-[10px] text-[#76746E] font-mono mt-2 border-t border-[#E2DFD7] pt-1.5">
                    {finModel?.metrics?.marginSource === 'real_sales_90d'
                      ? 'Ponderado ventas FV 90d (-COGS -Lab)'
                      : 'Fallback catálogo productos'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 bg-white border border-[#E2DFD7] p-6 rounded-none space-y-6 shadow-xs">
                  <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
                    <h3 className="font-serif font-bold text-base text-[#161616] flex items-center gap-2">
                      <span className="material-symbols-outlined text-[#D9381E] text-[20px]">scale</span>
                      Análisis de Solvencia &amp; Punto de Equilibrio
                    </h3>
                    <span className="text-xs font-mono font-bold text-[#76746E]">Costo Fijo Operativo: {formatCOP(totalOpFixed)}</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-5 rounded-none space-y-2">
                      <span className="text-[10px] font-mono font-bold text-[#76746E] uppercase tracking-wider block">
                        Punto de Equilibrio Contable
                      </span>
                      <p className="text-2xl font-bold text-[#161616] font-mono">{formatCOP(breakEvenAccounting)}</p>
                      <p className="text-xs text-[#76746E]">
                        Facturación mensual mínima para cubrir nómina y gastos fijos operativos.
                      </p>
                      <div className="pt-2 text-xs font-mono font-bold text-[#161616] border-t border-[#E2DFD7]">
                        Meta Diaria (26 días): {formatCOP(breakEvenAccounting / 26)} / día
                      </div>
                    </div>

                    <div className="bg-[#FAF8F5] border border-[#161616] p-5 rounded-none space-y-2">
                      <span className="text-[10px] font-mono font-bold text-[#D9381E] uppercase tracking-wider flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">verified</span>
                        Equilibrio Financiero REAL (Con Deuda)
                      </span>
                      <p className="text-2xl font-bold text-[#D9381E] font-mono">{formatCOP(breakEvenReal)}</p>
                      <p className="text-xs text-[#76746E]">
                        Facturación mensual mínima cubriendo nómina, fijos Y cuotas bancarias.
                      </p>
                      <div className="pt-2 text-xs font-mono font-bold text-[#D9381E] border-t border-[#E2DFD7]">
                        Meta Diaria Mínima (26 días): {formatCOP(breakEvenReal / 26)} / día
                      </div>
                    </div>
                  </div>

                  <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-5 rounded-none space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h4 className="font-mono font-bold text-xs text-[#161616] flex items-center gap-1.5 uppercase tracking-wider">
                          <span className="material-symbols-outlined text-[16px] text-[#D9381E]">payments</span>
                          Meta de Ganancia Neta Deseada
                        </h4>
                        <p className="text-xs text-[#76746E] mt-0.5">
                          Ingresa cuánto deseas ganar neto este mes por encima del equilibrio real.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-mono font-bold text-[#76746E] uppercase">Ganancia:</label>
                        <input
                          type="number"
                          step="any"
                          value={desiredProfit}
                          onChange={(e) => setDesiredProfit(e.target.value)}
                          className="w-36 bg-white border border-[#E2DFD7] rounded-none p-2 text-xs font-mono font-bold text-[#161616] outline-none focus:border-[#161616]"
                        />
                      </div>
                    </div>

                    {(() => {
                      const desProfitNum = parseFloat(desiredProfit) || 0;
                      const mRatio = finModel?.metrics?.avgMarginRatio || 0.4;
                      const totalSuggestedTarget = breakEvenReal + desProfitNum / mRatio;
                      const dailySuggestedTarget = totalSuggestedTarget / 26;
                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white border border-[#E2DFD7] p-4 rounded-none shadow-xs">
                          <div className="space-y-1">
                            <span className="text-[10px] text-[#76746E] font-mono uppercase font-bold tracking-wider">
                              Meta Oficial Mensual Sugerida
                            </span>
                            <p className="text-2xl font-bold text-[#137333] font-mono">{formatCOP(totalSuggestedTarget)}</p>
                            <p className="text-[10px] text-[#76746E] font-mono">
                              Equilibrio ({formatCOP(breakEvenReal)}) + Ganancia ({formatCOP(desProfitNum)})
                            </p>
                          </div>
                          <div className="space-y-1 border-t md:border-t-0 md:border-l border-[#E2DFD7] pt-2 md:pt-0 md:pl-4">
                            <span className="text-[10px] text-[#76746E] font-mono uppercase font-bold tracking-wider">
                              Facturación Diaria Requerida (26 días)
                            </span>
                            <p className="text-2xl font-bold text-[#161616] font-mono">{formatCOP(dailySuggestedTarget)} / día</p>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Payback Real basado en Flujo de Caja Libre Auditado */}
                  <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-4 rounded-none flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <h4 className="font-mono font-bold text-xs text-[#161616] flex items-center gap-1.5 uppercase tracking-wider">
                        <span className="material-symbols-outlined text-[#D9381E] text-[16px]">history_edu</span>
                        Retorno Real de Inversión (Payback ROI)
                      </h4>
                      <p className="text-xs text-[#76746E] mt-1">
                        Flujo libre mensual real: <strong className={`font-mono ${realMonthlyFreeCash >= 0 ? 'text-emerald-700' : 'text-[#D9381E]'}`}>{formatCOP(realMonthlyFreeCash)}</strong> · Recuperación:{' '}
                        <strong className="text-[#161616] font-mono">
                          {paybackMonths ? `${paybackMonths} meses` : realMonthlyFreeCash <= 0 ? 'Flujo libre negativo/cero' : 'Definir inversión inicial'}
                        </strong>
                      </p>
                    </div>
                    <span className="text-xs font-mono font-bold text-[#161616] bg-white px-3 py-1.5 border border-[#E2DFD7]">
                      CAPEX Total: {formatCOP(totalInitialInvestment)}
                    </span>
                  </div>
                </div>

                <div className="lg:col-span-4 bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 shadow-xs">
                  <h3 className="font-serif font-bold text-base text-[#161616] flex items-center gap-2 border-b border-[#E2DFD7] pb-3">
                    <span className="material-symbols-outlined text-[#D9381E] text-[20px]">pie_chart</span>
                    Estructura de Salidas Fijas
                  </h3>
                  <div className="space-y-3 text-xs font-mono">
                    <div className="flex justify-between items-center p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
                      <span className="text-[#76746E]">Nómina + Carga Social</span>
                      <span className="font-bold text-[#161616]">{formatCOP(payrollTotal)}</span>
                    </div>
                    <div className="flex justify-between items-center p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
                      <span className="text-[#76746E]">Gastos Fijos Mes</span>
                      <span className="font-bold text-[#B45309]">{formatCOP(fixedExpensesTotal)}</span>
                    </div>
                    <div className="flex justify-between items-center p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
                      <span className="text-[#76746E]">Servicio a Deuda</span>
                      <span className="font-bold text-[#C5221F]">{formatCOP(totalDebtService)}</span>
                    </div>
                    <div className="border-t border-[#E2DFD7] pt-3 flex justify-between items-center font-bold text-sm">
                      <span className="text-[#161616]">Total Salidas Mes:</span>
                      <span className="text-[#D9381E] font-mono">{formatCOP(totalOpFixed + totalDebtService)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LIQUIDEZ 30/60/90, SIMULADOR E IA CFO (FASE 4 — PLAN ESCALA) */}
          {activeTab === 'liquidez_ia' && (
            <div className="space-y-6 animate-fade-in">
              {!hasPlanningElite ? (
                <PaywallUpgradeBanner
                  title="Motor de Liquidez Real 30/60/90 días, Simulador e IA CFO"
                  description="Proyecta tu flujo de caja real sin doble conteo contable, simula escenarios de contratación o crédito 2105 antes de comprometer caja y genera planes estratégicos automáticos con IA CFO desde el Plan Escala."
                  requiredPlanLabel="Escala"
                  currentPlanLabel={currentPlanLabel}
                />
              ) : (
                <>
                  <LiquidityAndSimulatorPanel clientId={clientId} finModel={finModel} />
                  <AiCfoStrategyPanel clientId={clientId} desiredProfit={desiredProfit} />
                </>
              )}
            </div>
          )}

          {/* TAB 3: CAPEX & DEUDA */}
          {activeTab === 'inversion_deuda' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-fade-in">
              <div className="bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 shadow-xs">
                <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
                  <h3 className="font-serif font-bold text-base text-[#161616] flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#D9381E] text-[20px]">construction</span>
                    Inversión Inicial de Montaje (CAPEX)
                  </h3>
                  <span className="text-xs font-mono font-bold text-[#161616]">{formatCOP(totalInitialInvestment)}</span>
                </div>

                <form onSubmit={handleAddInvestment} className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Categoría</label>
                      <select
                        value={invCategory}
                        onChange={(e) => setInvCategory(e.target.value)}
                        className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] outline-none font-mono"
                      >
                        <option value="adecuacion">Adecuación Local / Obras</option>
                        <option value="mobiliario">Mobiliario y Vitrinas</option>
                        <option value="maquinaria">Maquinaria y Equipos</option>
                        <option value="inventario_inicial">Inventario Inicial Apertura</option>
                        <option value="licencias">Licencias / Trámites</option>
                        <option value="reserva_caja">Reserva de Caja Inicial</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Monto ($ COP)</label>
                      <input
                        type="number"
                        required
                        step="any"
                        min="0"
                        placeholder="5000000"
                        value={invAmount}
                        onChange={(e) => setInvAmount(e.target.value)}
                        className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] font-mono font-bold outline-none focus:border-[#161616]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Cuenta PUC Activo (15xx)</label>
                    <select value={invPucCode} onChange={(e) => setInvPucCode(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2 text-xs font-mono outline-none">
                      <option value="152405">152405 - Equipo de Oficina / Mobiliario</option>
                      <option value="152005">152005 - Maquinaria y Equipo</option>
                      <option value="152805">152805 - Equipos de Cómputo y POS</option>
                      <option value="151605">151605 - Adecuaciones / Edificaciones</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Origen de Fondos (Banco o Aporte Socios)</label>
                    <select value={invBankAccountId} onChange={(e) => setInvBankAccountId(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2 text-xs font-mono outline-none">
                      <option value="">Aporte de Socios / Capital Social (310505)</option>
                      {bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bank_name} ****{String(b.account_number || '').slice(-4)} (PUC {b.puc_code || '111005'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Concepto / Detalle</label>
                    <input
                      type="text"
                      required
                      placeholder="Ej. Pintura local, avisos exteriores, equipos..."
                      value={invConcept}
                      onChange={(e) => setInvConcept(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingInv}
                    className="w-full py-2.5 bg-[#161616] hover:bg-[#2c2f35] text-[#F6F4EE] font-mono font-bold text-xs rounded-none cursor-pointer transition shadow-xs uppercase tracking-wider border-0"
                  >
                    {savingInv ? 'Guardando...' : '+ Agregar Ítem de Inversión'}
                  </button>
                </form>

                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {finModel?.investments?.list.length === 0 ? (
                    <p className="text-xs text-[#76746E] text-center py-6 italic font-mono">No hay ítems de inversión registrados.</p>
                  ) : (
                    finModel?.investments?.list.map((inv) => (
                      <div key={inv.id} className="bg-[#FAF8F5] border border-[#E2DFD7] p-3 rounded-none flex justify-between items-center text-xs">
                        <div>
                          <span className="text-[9px] uppercase font-mono font-bold text-[#76746E] px-2 py-0.5 bg-white border border-[#E2DFD7]">
                            {inv.category} · {inv.puc_code || '152405'}
                          </span>
                          <p className="font-serif font-bold text-sm text-[#161616] mt-1">{inv.concept}</p>
                          <p className="font-mono text-[#D9381E] font-bold">{formatCOP(parseFloat(inv.amount))}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteInvestment(inv.id)}
                          className="text-[#76746E] hover:text-[#C5221F] p-1.5 transition cursor-pointer bg-transparent border-0"
                        >
                          <span className="material-symbols-outlined text-[16px]">delete</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 shadow-xs">
                <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
                  <h3 className="font-serif font-bold text-base text-[#161616] flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#D9381E] text-[20px]">account_balance</span>
                    Estructura de Deuda &amp; Créditos
                  </h3>
                  <span className="text-xs font-mono font-bold text-[#C5221F]">Cuota Mensual: {formatCOP(totalDebtService)}</span>
                </div>

                <form onSubmit={handleAddLoan} className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Banco / Entidad</label>
                      <input
                        type="text"
                        required
                        placeholder="Ej. Bancolombia, Davivienda..."
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Cuenta PUC / NIT</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <select value={loanPucCode} onChange={(e) => setLoanPucCode(e.target.value)} className="bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2 text-[11px] font-mono outline-none">
                          <option value="210510">210510 Pagarés</option>
                          <option value="210505">210505 Sobregiros</option>
                          <option value="210515">210515 Cartas/T.C.</option>
                          <option value="219505">219505 Otras</option>
                        </select>
                        <input
                          type="text"
                          placeholder="NIT Acreedor"
                          value={creditorNit}
                          onChange={(e) => setCreditorNit(e.target.value)}
                          className="bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2 text-[11px] font-mono outline-none"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Monto ($ COP)</label>
                      <input
                        type="number"
                        required
                        step="any"
                        min="0"
                        placeholder="20000000"
                        value={loanAmount}
                        onChange={(e) => setLoanAmount(e.target.value)}
                        className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] font-mono font-bold outline-none focus:border-[#161616]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Tasa % E.M.</label>
                      <input
                        type="number"
                        step="any"
                        required
                        value={interestRate}
                        onChange={(e) => setInterestRate(e.target.value)}
                        className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] font-mono outline-none focus:border-[#161616]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Plazo (Meses)</label>
                      <input
                        type="number"
                        required
                        min="1"
                        value={termMonths}
                        onChange={(e) => setTermMonths(e.target.value)}
                        className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] font-mono outline-none focus:border-[#161616]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Cuenta Bancaria Desembolso (1110/1120)</label>
                      <select value={loanBankAccountId} onChange={(e) => setLoanBankAccountId(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2 text-xs font-mono outline-none">
                        <option value="">Cuenta Bancaria General (auto 1110/1120)</option>
                        {bankAccounts.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.bank_name} ****{String(b.account_number || '').slice(-4)} (PUC {b.puc_code || '111005'})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">Fecha Desembolso</label>
                      <input
                        type="date"
                        value={loanDisbursementDate}
                        onChange={(e) => setLoanDisbursementDate(e.target.value)}
                        className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2 text-xs font-mono outline-none focus:border-[#161616]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingLoan}
                    className="w-full py-2.5 bg-[#D9381E] hover:bg-[#b82e18] text-white font-mono font-bold text-xs rounded-none cursor-pointer transition shadow-xs uppercase tracking-wider border-0"
                  >
                    {savingLoan ? 'Guardando...' : '+ Registrar Crédito Bancario'}
                  </button>
                </form>

                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {finModel?.loans?.list.length === 0 ? (
                    <p className="text-xs text-[#76746E] text-center py-6 italic font-mono">No hay créditos bancarios registrados.</p>
                  ) : (
                    finModel?.loans?.list.map((loan) => (
                      <div key={loan.id} className="bg-[#FAF8F5] border border-[#E2DFD7] p-3 rounded-none flex justify-between items-center text-xs">
                        <div>
                          <h4 className="font-serif font-bold text-sm text-[#161616]">{loan.bank_name} ({loan.puc_code || '210510'})</h4>
                          <p className="text-[#76746E] text-[11px] font-mono">
                            Monto: {formatCOP(parseFloat(loan.loan_amount))} | {loan.term_months} meses @ {loan.monthly_interest_rate}% E.M.
                          </p>
                          <p className="font-mono text-[#C5221F] font-bold mt-0.5">
                            Cuota Mensual: {formatCOP(parseFloat(loan.monthly_installment_amount))}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteLoan(loan.id)}
                          className="text-[#76746E] hover:text-[#C5221F] p-1.5 transition cursor-pointer bg-transparent border-0"
                        >
                          <span className="material-symbols-outlined text-[16px]">delete</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PRICING */}
          {activeTab === 'pricing' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in">
              <div className="bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 shadow-xs">
                <h3 className="text-base font-serif font-bold text-[#161616] flex items-center gap-2 border-b border-[#E2DFD7] pb-3">
                  <span className="material-symbols-outlined text-[#D9381E] text-[20px]">sell</span>
                  Calculadora de Precios basada en Margen Objetivo
                </h3>
                <div className="space-y-4 text-xs">
                  <div className="space-y-1">
                    <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">
                      Costo Insumo / Adquisición del Producto ($ COP)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={bomCost}
                      onChange={(e) => setBomCost(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] font-bold font-mono outline-none focus:border-[#161616]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">
                      Margen de Ganancia Bruta Deseada (%)
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min="20"
                        max="85"
                        value={desiredMargin}
                        onChange={(e) => setDesiredMargin(e.target.value)}
                        className="flex-grow accent-[#D9381E] cursor-pointer"
                      />
                      <span className="font-mono font-bold text-[#D9381E] text-sm min-w-[50px]">{desiredMargin}%</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 flex flex-col justify-between shadow-xs">
                <div>
                  <span className="text-[10px] font-mono font-bold text-[#76746E] block uppercase tracking-wider">
                    Precio de Venta Sugerido (PVP):
                  </span>
                  <strong className="text-3xl font-bold text-[#161616] font-mono block mt-1">{formatCOP(calculatedPrice)}</strong>
                  <p className="text-xs text-[#76746E] mt-2">
                    Para obtener un margen del <strong>{desiredMargin}%</strong> sobre un costo de {formatCOP(bomNum)}.
                  </p>
                </div>
                <div className="bg-[#FAF8F5] p-4 rounded-none border border-[#E2DFD7] space-y-2 text-xs font-mono">
                  <div className="flex justify-between">
                    <span className="text-[#76746E]">Costo Producto:</span>
                    <span className="font-bold text-[#161616]">{formatCOP(bomNum)}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#E2DFD7] pt-2">
                    <span className="text-[#76746E]">Ganancia Bruta por Unidad:</span>
                    <span className="font-bold text-[#137333]">+{formatCOP(grossProfit)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: LEGAL HUB (sin datos quemados) */}
          {activeTab === 'legal_hub' && (
            <div className="space-y-6 animate-fade-in">
              <div className="bg-white border border-[#E2DFD7] p-5 rounded-none text-xs text-[#161616] flex items-center justify-between gap-4 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-[#FAF8F5] border border-[#E2DFD7] text-[#D9381E]">
                    <span className="material-symbols-outlined text-[24px]">balance</span>
                  </div>
                  <div>
                    <strong className="font-serif font-bold text-sm text-[#161616] block">Hub de Protección Legal &amp; Transparencia IA</strong>
                    <span className="text-[#76746E]">Textos legales dinámicos cargados con la Razón Social y NIT de tu empresa.</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 text-xs shadow-xs">
                  <h3 className="font-serif font-bold text-[#161616] text-sm flex items-center gap-2 border-b border-[#E2DFD7] pb-3">
                    <span className="material-symbols-outlined text-[#D9381E] text-[18px]">badge</span>
                    Datos del Negocio
                  </h3>
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">Razón Social *</label>
                      <input type="text" value={businessLegalName} onChange={(e) => setBusinessLegalName(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-[#161616] font-bold outline-none focus:border-[#161616]" />
                    </div>
                    <div className="space-y-1">
                      <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">NIT / Documento *</label>
                      <input type="text" value={businessNit} onChange={(e) => setBusinessNit(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-[#161616] font-mono outline-none focus:border-[#161616]" />
                    </div>
                    <div className="space-y-1">
                      <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">Dominio / Sitio Web</label>
                      <input type="text" value={businessDomain} onChange={(e) => setBusinessDomain(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none p-2.5 text-[#161616] outline-none focus:border-[#161616]" />
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-2 bg-white border border-[#E2DFD7] p-6 rounded-none space-y-4 flex flex-col justify-between shadow-xs">
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2 border-b border-[#E2DFD7] pb-3">
                      <button
                        type="button"
                        onClick={() => setActiveLegalDocTab('terminos')}
                        className={`px-3 py-1.5 rounded-none text-xs font-mono font-bold transition uppercase tracking-wider border ${
                          activeLegalDocTab === 'terminos' ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]' : 'bg-[#FAF8F5] text-[#76746E] hover:text-[#161616] border-[#E2DFD7]'
                        }`}
                      >
                        Términos y Condiciones
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveLegalDocTab('ai_transparency')}
                        className={`px-3 py-1.5 rounded-none text-xs font-mono font-bold transition uppercase tracking-wider border ${
                          activeLegalDocTab === 'ai_transparency' ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]' : 'bg-[#FAF8F5] text-[#76746E] hover:text-[#161616] border-[#E2DFD7]'
                        }`}
                      >
                        Declaración de IA
                      </button>
                    </div>
                    <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-4 rounded-none max-h-[300px] overflow-y-auto font-mono text-xs text-[#161616] leading-relaxed whitespace-pre-wrap">
                      {activeLegalDocTab === 'terminos' &&
                        `TÉRMINOS Y CONDICIONES DE SERVICIO\nRazón Social: ${businessLegalName}\nNIT / Registro: ${businessNit}\nDominio / Sitio Web: ${businessDomain}\n\n1. OBJETO Y ACEPTACIÓN\nEl presente contrato regula la prestación de servicios comerciales por parte de ${businessLegalName}. Al acceder a nuestras plataformas y canal de ventas, el cliente acepta expresamente los presentes Términos de Servicio.\n\nFecha de actualización: ${new Date().toLocaleDateString()}`}
                      {activeLegalDocTab === 'ai_transparency' &&
                        `AVISO LEGAL DE TRANSPARENCIA EN INTELIGENCIA ARTIFICIAL\n\nInformamos a nuestros usuarios que ${businessLegalName} (NIT ${businessNit}) utiliza tecnología de Inteligencia Artificial para la atención conversacional en WhatsApp y optimización administrativa.`}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-[#E2DFD7] flex items-center justify-between">
                    <span className="text-xs text-[#76746E]">
                      {copySuccess ? copySuccess : 'Copia el texto legal para tu sitio web.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(`TÉRMINOS Y CONDICIONES DE SERVICIO\n${businessLegalName} | NIT ${businessNit}`);
                        setCopySuccess('Copiado al portapapeles');
                        setTimeout(() => setCopySuccess(null), 3000);
                      }}
                      className="px-4 py-2 bg-[#D9381E] hover:bg-[#b82e18] text-white font-mono font-bold text-xs rounded-none transition flex items-center gap-2 cursor-pointer shadow-xs uppercase tracking-wider border-0"
                    >
                      <span className="material-symbols-outlined text-[16px]">content_copy</span>
                      Copiar Documento Legal
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
