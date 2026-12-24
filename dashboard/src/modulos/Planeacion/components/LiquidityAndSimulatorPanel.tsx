import React, { useState } from 'react';
import type { FinancialModelData } from '../types/planeacion.types';
import { formatCop as formatCOP, runFinancialSimulationApi } from '../functions/planeacionApi';

interface LiquidityAndSimulatorPanelProps {
  clientId: string;
  finModel: FinancialModelData | null;
}

export const LiquidityAndSimulatorPanel: React.FC<LiquidityAndSimulatorPanelProps> = ({ clientId, finModel }) => {
  const [extraPayroll, setExtraPayroll] = useState('');
  const [extraExpense, setExtraExpense] = useState('');
  const [newLoanAmt, setNewLoanAmt] = useState('');
  const [newLoanRate, setNewLoanRate] = useState('1.6');
  const [newLoanTerm, setNewLoanTerm] = useState('24');
  const [priceIncreasePct, setPriceIncreasePct] = useState('0');
  const [capexAmount, setCapexAmount] = useState('');
  const [simResult, setSimResult] = useState<any>(null);
  const [simulating, setSimulating] = useState(false);

  const liq = finModel?.liquidity;

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSimulating(true);
      const json = await runFinancialSimulationApi(clientId, {
        extraMonthlyPayroll: parseFloat(extraPayroll || '0') || 0,
        extraMonthlyExpense: parseFloat(extraExpense || '0') || 0,
        newLoanAmount: parseFloat(newLoanAmt || '0') || 0,
        newLoanRateMonthly: parseFloat(newLoanRate || '0') || 0,
        newLoanTermMonths: parseInt(newLoanTerm || '24') || 24,
        priceIncreasePct: parseFloat(priceIncreasePct || '0') || 0,
        capexPurchaseAmount: parseFloat(capexAmount || '0') || 0,
      });
      if (json.success) {
        setSimResult(json);
      } else {
        alert(json.error || 'No se pudo ejecutar simulación.');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Semáforo y Liquidez Real 30/60/90 días (cero doble conteo) */}
      <div className="bg-white border border-[#E2DFD7] p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD7] pb-3">
          <div>
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D9381E] block">
              MOTOR DE LIQUIDEZ REAL (SIN DOBLE CONTEO CONTABLE)
            </span>
            <h3 className="font-serif text-lg text-[#161616]">
              Caja Disponible y Flujo Proyectado 30 / 60 / 90 Días
            </h3>
          </div>
          {liq && (
            <span
              className={`px-3 py-1 text-xs font-mono font-bold uppercase border ${
                liq.liquidityStatus === 'saludable'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : liq.liquidityStatus === 'alerta'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-red-50 text-red-700 border-red-200'
              }`}
            >
              Semáforo: {liq.liquidityStatus} · Runway {liq.runwayMonths} meses
            </span>
          )}
        </div>

        {liq ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 bg-[#FAF8F5] border border-[#E2DFD7]">
                <span className="text-[10px] font-mono uppercase text-[#76746E] block">Tesorería Hoy (1105+Bancos+1115)</span>
                <p className="text-xl font-mono font-bold text-[#161616] mt-1">{formatCOP(liq.cashAndBanksBalance)}</p>
                <p className="text-[10px] font-mono text-[#76746E] mt-1">
                  Bancos: {formatCOP(liq.cashInBanks1110_1120)} · Caja: {formatCOP(liq.cashOnHand1105)}
                </p>
              </div>
              <div className="p-4 bg-[#FAF8F5] border border-[#E2DFD7]">
                <span className="text-[10px] font-mono uppercase text-[#76746E] block">Flujo Proyectado 30 Días</span>
                <p className={`text-xl font-mono font-bold mt-1 ${liq.projectedCash30d >= 0 ? 'text-emerald-700' : 'text-[#D9381E]'}`}>
                  {formatCOP(liq.projectedCash30d)}
                </p>
                <p className="text-[10px] font-mono text-[#76746E] mt-1">
                  +Cartera 30d: {formatCOP(liq.receivables30d)} | -CxP Hoy: {formatCOP(liq.existingPayablesBalanceToday)}
                </p>
              </div>
              <div className="p-4 bg-[#FAF8F5] border border-[#E2DFD7]">
                <span className="text-[10px] font-mono uppercase text-[#76746E] block">Flujo Proyectado 60 Días</span>
                <p className={`text-xl font-mono font-bold mt-1 ${liq.projectedCash60d >= 0 ? 'text-emerald-700' : 'text-[#D9381E]'}`}>
                  {formatCOP(liq.projectedCash60d)}
                </p>
                <p className="text-[10px] font-mono text-[#76746E] mt-1">Cartera 60d: {formatCOP(liq.receivables60d)}</p>
              </div>
              <div className="p-4 bg-[#161616] text-[#F6F4EE] border border-[#161616]">
                <span className="text-[10px] font-mono uppercase text-[#A09D95] block">Flujo Proyectado 90 Días</span>
                <p className={`text-xl font-mono font-bold mt-1 ${liq.projectedCash90d >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {formatCOP(liq.projectedCash90d)}
                </p>
                <p className="text-[10px] font-mono text-[#A09D95] mt-1">
                  Flujo Libre Real/mes: {formatCOP(liq.realMonthlyFreeCash)}
                </p>
              </div>
            </div>
          </>
        ) : (
          <p className="text-xs font-mono text-[#76746E]">Actualiza el modelo para ver métricas de liquidez.</p>
        )}
      </div>

      {/* Simulador Determinístico "¿Qué pasa si...?" */}
      <div className="bg-white border border-[#E2DFD7] p-5 space-y-4 shadow-xs">
        <div className="border-b border-[#E2DFD7] pb-3">
          <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D9381E] block">
            SIMULADOR DE DECISIONES FINANCIERAS (DETERMINÍSTICO &lt;50ms)
          </span>
          <h3 className="font-serif text-lg text-[#161616]">Simulador "¿Qué pasa si...?"</h3>
        </div>

        <form onSubmit={handleRunSimulation} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] block mb-1">+ Salario Base Nuevo Emp.</label>
            <input type="number" step="any" min="0" value={extraPayroll} onChange={(e) => setExtraPayroll(e.target.value)} placeholder="Ej: 1800000" className="w-full p-2 bg-[#FAF8F5] border border-[#E2DFD7] font-mono outline-none" />
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] block mb-1">+ Nuevo Gasto Fijo Mensual</label>
            <input type="number" step="any" min="0" value={extraExpense} onChange={(e) => setExtraExpense(e.target.value)} placeholder="Ej: 500000" className="w-full p-2 bg-[#FAF8F5] border border-[#E2DFD7] font-mono outline-none" />
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] block mb-1">Ajuste Precios PVP (%)</label>
            <input type="number" step="any" value={priceIncreasePct} onChange={(e) => setPriceIncreasePct(e.target.value)} placeholder="Ej: 8" className="w-full p-2 bg-[#FAF8F5] border border-[#E2DFD7] font-mono outline-none" />
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] block mb-1">Compra CAPEX Contado</label>
            <input type="number" step="any" min="0" value={capexAmount} onChange={(e) => setCapexAmount(e.target.value)} placeholder="Ej: 4000000" className="w-full p-2 bg-[#FAF8F5] border border-[#E2DFD7] font-mono outline-none" />
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] block mb-1">Nuevo Crédito 2105 ($)</label>
            <input type="number" step="any" min="0" value={newLoanAmt} onChange={(e) => setNewLoanAmt(e.target.value)} placeholder="Ej: 15000000" className="w-full p-2 bg-[#FAF8F5] border border-[#E2DFD7] font-mono outline-none" />
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] block mb-1">Tasa Mensual (%)</label>
            <input type="number" step="any" value={newLoanRate} onChange={(e) => setNewLoanRate(e.target.value)} className="w-full p-2 bg-[#FAF8F5] border border-[#E2DFD7] font-mono outline-none" />
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] block mb-1">Plazo (Meses)</label>
            <input type="number" min="1" value={newLoanTerm} onChange={(e) => setNewLoanTerm(e.target.value)} className="w-full p-2 bg-[#FAF8F5] border border-[#E2DFD7] font-mono outline-none" />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={simulating}
              className="w-full py-2 px-4 bg-[#D9381E] hover:bg-[#b52c15] text-white font-mono font-bold uppercase text-xs cursor-pointer border-0"
            >
              {simulating ? 'Simulando...' : 'Simular Impacto'}
            </button>
          </div>
        </form>

        {simResult?.simulated && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#E2DFD7] text-xs font-mono">
            <div className="p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
              <span className="text-[10px] text-[#76746E] block uppercase">Nuevo Equilibrio Real</span>
              <strong className="text-sm text-[#161616]">{formatCOP(simResult.simulated.newBreakEvenReal)}</strong>
            </div>
            <div className="p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
              <span className="text-[10px] text-[#76746E] block uppercase">Caja Simulada 30d</span>
              <strong className={`text-sm ${simResult.simulated.newCash30d >= 0 ? 'text-emerald-700' : 'text-[#D9381E]'}`}>
                {formatCOP(simResult.simulated.newCash30d)}
              </strong>
            </div>
            <div className="p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
              <span className="text-[10px] text-[#76746E] block uppercase">Caja Simulada 90d</span>
              <strong className={`text-sm ${simResult.simulated.newCash90d >= 0 ? 'text-emerald-700' : 'text-[#D9381E]'}`}>
                {formatCOP(simResult.simulated.newCash90d)}
              </strong>
            </div>
            <div className="p-3 bg-[#161616] text-[#F6F4EE] border border-[#161616]">
              <span className="text-[10px] text-[#A09D95] block uppercase">Cambio Runway</span>
              <strong className="text-sm">
                {simResult.simulated.newRunwayMonths} meses ({simResult.simulated.deltaRunwayMonths >= 0 ? '+' : ''}
                {simResult.simulated.deltaRunwayMonths})
              </strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
