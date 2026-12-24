import React, { useState, useEffect } from 'react';
import { marketingApi } from '../functions/marketingApi';
import type { MacroObjective, Receptacle0Diagnosis, SkuViabilityItem } from '../types/marketing.types';

interface MarketingBrainPanelProps {
  clientId: string;
  aiMode: 'api' | 'mcp';
  diagnosis: Receptacle0Diagnosis | null;
  onDiagnosisChange: (diag: Receptacle0Diagnosis) => void;
  onSendToStudio: (skus: SkuViabilityItem[], copy?: { hook?: string; primaryText?: string }) => void;
  onSwitchView: (view: 'whatsapp' | 'studio') => void;
  onNotify: (msg: string) => void;
}

export const MarketingBrainPanel: React.FC<MarketingBrainPanelProps> = ({
  clientId,
  aiMode,
  diagnosis,
  onDiagnosisChange,
  onSendToStudio,
  onSwitchView,
  onNotify,
}) => {
  const [selectedSkuIds, setSelectedSkuIds] = useState<string[]>([]);
  const [budgetCop, setBudgetCop] = useState<number>(300000);
  const [logisticsCop, setLogisticsCop] = useState<number>(15000);
  const [macroObj, setMacroObj] = useState<MacroObjective>('sales');
  const [proposedCopy, setProposedCopy] = useState<string>('');
  const [cascadeResult, setCascadeResult] = useState<any>(null);
  const [loadingDiag, setLoadingDiag] = useState(false);
  const [runningDag, setRunningDag] = useState(false);

  useEffect(() => {
    const firstSkuId = diagnosis?.skus?.[0]?.id;
    if (firstSkuId) {
      setSelectedSkuIds((prev) => (prev.length === 0 ? [firstSkuId] : prev));
    }
    if (diagnosis?.avgHistoricalDeliveryFee && diagnosis.avgHistoricalDeliveryFee > 0) {
      setLogisticsCop(diagnosis.avgHistoricalDeliveryFee);
    }
  }, [diagnosis]);

  const recalcReceptacle0 = async (ids = selectedSkuIds, budget = budgetCop, ship = logisticsCop) => {
    try {
      setLoadingDiag(true);
      const res = await marketingApi.diagnoseBrain(clientId, {
        skuIds: ids.length > 0 ? ids : undefined,
        budgetCop: budget,
        logisticsCostCop: ship,
      });
      onDiagnosisChange(res.diagnosis);
    } catch (err: any) {
      onNotify(`Error diagnóstico ERP: ${err.message}`);
    } finally {
      setLoadingDiag(false);
    }
  };

  const toggleSkuSelection = (id: string) => {
    const next = selectedSkuIds.includes(id)
      ? selectedSkuIds.filter((x) => x !== id)
      : [...selectedSkuIds, id].slice(0, 5);
    setSelectedSkuIds(next);
    void recalcReceptacle0(next, budgetCop, logisticsCop);
  };

  const handleRunCascade = async () => {
    try {
      setRunningDag(true);
      const out = await marketingApi.runBrainCascade(clientId, {
        macroObjective: macroObj,
        skuIds: selectedSkuIds.length > 0 ? selectedSkuIds : undefined,
        budgetCop,
        logisticsCostCop: logisticsCop,
        proposedCopy,
        aiMode,
      });
      setCascadeResult(out);
      if (out.diagnosis) onDiagnosisChange(out.diagnosis);
      onNotify(
        `Cerebro DAG ejecutado (${out.costMetrics?.modelUsed || 'SQL'} · $${out.costMetrics?.estimatedCostUsd || 0} USD).`
      );
    } catch (err: any) {
      onNotify(`Error ejecutando Cerebro DAG: ${err.message}`);
    } finally {
      setRunningDag(false);
    }
  };

  const summary = diagnosis?.summary;
  const allSkus = diagnosis?.skus || [];
  const chosenSkus = allSkus.filter((s) => selectedSkuIds.includes(s.id));
  const node2A = cascadeResult?.nodes?.node_2a_strategy;
  const node2B = cascadeResult?.nodes?.node_2b_policy;
  const node2C = cascadeResult?.nodes?.node_2c_audience;

  return (
    <div className="space-y-5">
      {/* Grafo DAG Visual de 4 Nodos */}
      <div className="ax-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">Cascada Neuronal &amp; Ramas en Paralelo (PostgreSQL + Gemini)</h2>
            <p className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>
              Receptáculo 0 valida inventario real, logística y punto de equilibrio antes de gastar tokens o pauta
            </p>
          </div>
          <span
            className="px-2.5 py-1 rounded-full text-xs ax-mono font-semibold"
            style={{ backgroundColor: 'var(--ax-success-soft)', color: 'var(--ax-success-fg)' }}
          >
            Receptáculo 0 = $0 IA (SQL Real)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-stretch">
          <div
            className="ax-inset p-3.5 flex flex-col justify-between border-2"
            style={{
              borderColor:
                summary?.overallStatus === 'critical_stock' ? 'var(--ax-danger)' : 'var(--ax-success)',
            }}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="ax-mono font-bold">0. VIABILIDAD</span>
              <span
                className="px-2 py-0.5 rounded-full font-bold text-xs"
                style={{
                  backgroundColor:
                    summary?.overallStatus === 'critical_stock'
                      ? 'var(--ax-danger-soft)'
                      : 'var(--ax-success-soft)',
                  color:
                    summary?.overallStatus === 'critical_stock'
                      ? 'var(--ax-danger-fg)'
                      : 'var(--ax-success-fg)',
                }}
              >
                {summary?.overallStatus === 'critical_stock' ? 'PAUTA BLOQUEADA' : 'APTO'}
              </span>
            </div>
            <div className="font-bold text-sm mt-1">
              {loadingDiag ? 'Analizando SQL...' : summary?.overallStatus === 'critical_stock' ? 'Stock Crítico (1–2 uds)' : 'Stock & Margen OK'}
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--ax-text-secondary)' }}>
              Equilibrio: <strong className="ax-mono">{summary?.breakEvenUnits || 0}</strong> ventas
            </div>
          </div>

          <div className="ax-inset p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs">
              <span className="ax-mono font-bold" style={{ color: 'var(--ax-info)' }}>1. OBJETIVO</span>
              <span className="ax-mono">ODAX</span>
            </div>
            <div className="font-bold text-sm mt-1">
              {macroObj === 'reach' ? 'Alcance / Local' : macroObj === 'sales' ? 'Ventas & Conversión' : 'Engagement / Base'}
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--ax-text-secondary)' }}>
              Mapea hacia {macroObj === 'sales' ? 'OUTCOME_SALES' : macroObj === 'reach' ? 'OUTCOME_AWARENESS' : 'OUTCOME_ENGAGEMENT'}
            </div>
          </div>

          <div className="ax-inset p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs">
              <span className="ax-mono font-bold" style={{ color: 'var(--ax-warning)' }}>2A · 2B · 2C</span>
              <span className="ax-mono">Paralelo</span>
            </div>
            <div className="font-bold text-sm mt-1">Estrategia + Policy + Audiencia</div>
            <div className="text-xs mt-1" style={{ color: 'var(--ax-text-secondary)' }}>
              {cascadeResult ? '3 ramas ejecutadas y guardadas' : 'Listo para ejecutar cascada'}
            </div>
          </div>

          <div className="ax-inset p-3.5 flex flex-col justify-between" style={{ borderColor: 'var(--ax-primary)' }}>
            <div className="flex items-center justify-between text-xs">
              <span className="ax-mono font-bold" style={{ color: 'var(--ax-primary)' }}>3. ACCIÓN</span>
              <span className="ax-mono">Estudio</span>
            </div>
            <div className="font-bold text-sm mt-1">Llevar Pieza a Estudio</div>
            <button
              type="button"
              onClick={() =>
                onSendToStudio(chosenSkus.length > 0 ? chosenSkus : allSkus.slice(0, 1), node2A?.angles?.[0])
              }
              className="ax-btn-primary py-1.5 px-3 text-xs mt-2"
            >
              Abrir en Estudio →
            </button>
          </div>
        </div>
      </div>

      {/* Split Workspace: Configurador (5 cols) | Diagnóstico & Ramas (7 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 ax-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold">1. Productos / Servicios ERP a Evaluar</div>
            <span className="text-xs ax-mono" style={{ color: 'var(--ax-text-muted)' }}>
              {selectedSkuIds.length} selec.
            </span>
          </div>

          <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
            {allSkus.length === 0 ? (
              <div className="text-xs py-4 text-center" style={{ color: 'var(--ax-text-muted)' }}>
                No hay productos registrados en este negocio todavía.
              </div>
            ) : (
              allSkus.map((s) => {
                const selected = selectedSkuIds.includes(s.id);
                const dot =
                  s.status === 'critical_stock' ? '🔴' : s.status === 'low_stock' ? '🟡' : s.status === 'viable_service' ? '♾️' : '🟢';
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleSkuSelection(s.id)}
                    className="w-full p-2.5 rounded-[10px] border text-left flex items-center justify-between gap-2 cursor-pointer transition"
                    style={{
                      backgroundColor: selected ? 'var(--ax-info-soft)' : 'var(--ax-surface-soft)',
                      borderColor: selected ? 'var(--ax-primary)' : 'var(--ax-border)',
                    }}
                  >
                    <span className="text-xs font-semibold truncate">
                      {dot} {s.name}
                    </span>
                    <span className="ax-mono text-xs font-bold shrink-0">
                      {s.productType === 'service' ? 'Servicio' : `${s.availableStock} uds`}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="pt-3 border-t space-y-3" style={{ borderColor: 'var(--ax-border)' }}>
            <div className="text-sm font-bold">2. Presupuesto, Logística y Equilibrio</div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1" style={{ color: 'var(--ax-text-secondary)' }}>
                  Pauta (COP)
                </label>
                <input
                  type="number"
                  step="any"
                  value={budgetCop}
                  onChange={(e) => setBudgetCop(Number(e.target.value || 0))}
                  onBlur={() => void recalcReceptacle0()}
                  className="ax-input w-full px-3 py-2 ax-mono font-semibold"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1" style={{ color: 'var(--ax-text-secondary)' }}>
                  Costo Logístico / Envío
                </label>
                <input
                  type="number"
                  step="any"
                  value={logisticsCop}
                  onChange={(e) => setLogisticsCop(Number(e.target.value || 0))}
                  onBlur={() => void recalcReceptacle0()}
                  className="ax-input w-full px-3 py-2 ax-mono font-semibold"
                />
              </div>
            </div>

            <div className="ax-inset p-3 grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>Margen prom.</div>
                <div className="font-bold ax-mono text-sm">
                  ${(summary?.avgUnitMarginCop || 0).toLocaleString('es-CO')}
                </div>
              </div>
              <div>
                <div className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>Equilibrio</div>
                <div className="font-bold ax-mono text-sm" style={{ color: 'var(--ax-info)' }}>
                  {summary?.breakEvenUnits || 0} vtas
                </div>
              </div>
              <div>
                <div className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>Meta 2x ROI</div>
                <div className="font-bold ax-mono text-sm" style={{ color: 'var(--ax-success)' }}>
                  {summary?.targetUnits2x || 0} vtas
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--ax-border)' }}>
            <div className="text-sm font-bold">3. Objetivo Macro &amp; Copy a Auditar</div>
            <div className="grid grid-cols-3 gap-2">
              {(['reach', 'sales', 'engagement'] as MacroObjective[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMacroObj(k)}
                  className="py-2 px-2 rounded-[10px] border text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: macroObj === k ? 'var(--ax-nav-active-bg)' : 'var(--ax-surface)',
                    color: macroObj === k ? 'var(--ax-nav-active-fg)' : 'var(--ax-text)',
                    borderColor: 'var(--ax-border-strong)',
                  }}
                >
                  {k === 'reach' ? 'Alcance' : k === 'sales' ? 'Ventas' : 'Fidelizar'}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={proposedCopy}
              onChange={(e) => setProposedCopy(e.target.value)}
              placeholder="(Opcional) Pega una idea o promesa para auditar contra políticas Meta..."
              className="ax-input w-full px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={runningDag}
              onClick={() => void handleRunCascade()}
              className="ax-btn-primary w-full py-2.5 text-xs"
            >
              {runningDag ? 'Ejecutando Cascada + 3 Ramas...' : 'Ejecutar Cascada Completa del Cerebro →'}
            </button>
          </div>
        </div>

        {/* Diagnóstico + Plan del Cerebro */}
        <div className="lg:col-span-7 ax-float-card overflow-hidden">
          <div
            className="p-5 border-b flex flex-wrap items-center justify-between gap-3"
            style={{
              background: 'linear-gradient(120deg, rgba(0,100,224,0.08), rgba(22,121,76,0.08))',
              borderColor: 'var(--ax-border)',
            }}
          >
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold ax-mono" style={{ backgroundColor: 'var(--ax-surface)', color: 'var(--ax-info)' }}>
                DIAGNÓSTICO &amp; PLAN PERSONALIZADO
              </span>
              <h3 className="text-base font-bold mt-1">{summary?.headline || 'Listo para diagnosticar'}</h3>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <div
              className="p-3.5 rounded-[12px] border text-xs leading-relaxed"
              style={{
                backgroundColor:
                  summary?.overallStatus === 'critical_stock' ? 'var(--ax-danger-soft)' : 'var(--ax-success-soft)',
                borderColor:
                  summary?.overallStatus === 'critical_stock' ? 'var(--ax-danger)' : 'var(--ax-success)',
              }}
            >
              <strong>Recomendación ERP ($0 IA):</strong> {summary?.actionAdvice}
            </div>

            <div className="space-y-3 text-xs">
              <div className="ax-inset p-3.5 flex items-start gap-3">
                <span className="w-7 h-7 rounded-full flex items-center justify-center font-bold shrink-0" style={{ backgroundColor: 'var(--ax-info-soft)', color: 'var(--ax-info-fg)' }}>
                  2A
                </span>
                <div className="space-y-1">
                  <div className="font-bold">Estrategia &amp; Mecanismo Único</div>
                  <p style={{ color: 'var(--ax-text-secondary)' }}>
                    {node2A?.uniqueMechanism ||
                      'Ejecuta la cascada para generar mecanismo único, 2 ángulos recomendados y retroalimentación de ventas reales.'}
                  </p>
                  {node2A?.angles?.[0] && (
                    <div className="ax-mono pt-1" style={{ color: 'var(--ax-info)' }}>
                      Gancho sugerido: &ldquo;{node2A.angles[0].hook}&rdquo;
                    </div>
                  )}
                </div>
              </div>

              <div className="ax-inset p-3.5 flex items-start gap-3">
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center font-bold shrink-0"
                  style={{
                    backgroundColor:
                      node2B?.status === 'blocked' ? 'var(--ax-danger-soft)' : 'var(--ax-success-soft)',
                    color:
                      node2B?.status === 'blocked' ? 'var(--ax-danger-fg)' : 'var(--ax-success-fg)',
                  }}
                >
                  2B
                </span>
                <div>
                  <div className="font-bold">
                    Guardrail Meta Ads ({node2B?.status === 'blocked' ? 'Bloqueado' : 'Apto'})
                  </div>
                  <p style={{ color: 'var(--ax-text-secondary)' }}>
                    {node2B?.issues?.length > 0
                      ? node2B.issues.map((i: any) => i.suggestion).join(' · ')
                      : 'Cero atributos personales ni afirmaciones médicas engañosas detectadas.'}
                  </p>
                </div>
              </div>

              <div className="ax-inset p-3.5 flex items-start gap-3">
                <span className="w-7 h-7 rounded-full flex items-center justify-center font-bold shrink-0" style={{ backgroundColor: 'var(--ax-warning-soft)', color: 'var(--ax-warning-fg)' }}>
                  2C
                </span>
                <div>
                  <div className="font-bold">Audiencia Real &amp; Canal de Cierre</div>
                  <p style={{ color: 'var(--ax-text-secondary)' }}>
                    {node2C
                      ? `${node2C.destinationChannel} · Opt-In activos: ${node2C.optInCount} · Cotizaciones abiertas: ${node2C.pendingQuotesCount} · Excluidos opt-out: ${node2C.excludedOptOutCount}`
                      : 'Calcula audiencia opt-in en PostgreSQL y decide destino WhatsApp CTWA vs Catálogo /c/:slug.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  onSendToStudio(chosenSkus.length > 0 ? chosenSkus : allSkus.slice(0, 1), node2A?.angles?.[0])
                }
                className="ax-btn-primary px-4 py-2 text-xs"
              >
                Llevar Productos &amp; Ángulo al Estudio →
              </button>
              <button
                type="button"
                onClick={() => onSwitchView('whatsapp')}
                className="ax-btn-soft px-4 py-2 text-xs"
              >
                Ir a WhatsApp Cloud API
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
