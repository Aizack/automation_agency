import React, { useEffect, useState } from 'react';
import {
  formatCop as formatCOP,
  fetchLatestAiCfoPlanApi,
  generateAiCfoPlanApi,
} from '../functions/planeacionApi';

interface AiCfoStrategyPanelProps {
  clientId: string;
  desiredProfit: string;
}

export const AiCfoStrategyPanel: React.FC<AiCfoStrategyPanelProps> = ({ clientId, desiredProfit }) => {
  const [focusGoal, setFocusGoal] = useState<'equilibrio' | 'liquidez' | 'pagar_deuda'>('equilibrio');
  const [planRecord, setPlanRecord] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLatest = async () => {
    try {
      setLoading(true);
      const json = await fetchLatestAiCfoPlanApi(clientId);
      if (json.success && json.plan) {
        setPlanRecord(json.plan);
      }
    } catch {
      // Silencio si no hay plan previo
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLatest();
  }, [clientId]);

  const handleGenerate = async () => {
    try {
      setGenerating(true);
      setErrorMsg(null);
      const json = await generateAiCfoPlanApi(clientId, {
        desiredMonthlyProfit: parseFloat(desiredProfit || '0') || 0,
        focusGoal,
      });
      if (!json.success) {
        setErrorMsg(json.error || 'No se pudo generar estrategia IA CFO.');
      } else if (json.planRecord) {
        setPlanRecord(json.planRecord);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error generando estrategia IA.');
    } finally {
      setGenerating(false);
    }
  };

  const ai = planRecord?.ai_plan || null;

  return (
    <div className="bg-white border border-[#E2DFD7] p-5 sm:p-6 space-y-5 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2DFD7] pb-4">
        <div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D9381E] block">
            DIRECTOR FINANCIERO IA (DATOS AUDITADOS DE TU ERP · SIN CIFRAS INVENTADAS)
          </span>
          <h3 className="font-serif text-xl text-[#161616]">Plan Objetivo por Etapas IA CFO</h3>
          <p className="text-xs text-[#76746E] mt-0.5">
            Genera metas exactas por etapa: 1) Punto de Equilibrio Real &rarr; 2) Reserva de Liquidez 3M &rarr; 3) Pago prioritario deuda 2105.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={focusGoal}
            onChange={(e: any) => setFocusGoal(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F5] border border-[#E2DFD7] text-xs font-mono font-bold text-[#161616] outline-none"
          >
            <option value="equilibrio">Prioridad: Equilibrio Operativo</option>
            <option value="liquidez">Prioridad: Reserva de Liquidez 3M</option>
            <option value="pagar_deuda">Prioridad: Abono a Deuda 2105</option>
          </select>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="px-4 py-2 bg-[#161616] hover:bg-[#D9381E] disabled:opacity-50 text-[#F6F4EE] text-xs font-mono font-bold uppercase tracking-wider cursor-pointer border-0 transition"
          >
            {generating ? 'Analizando finanzas...' : 'Generar Plan Objetivo IA CFO'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 text-xs font-mono text-red-700">{errorMsg}</div>
      )}

      {loading ? (
        <p className="text-xs font-mono text-[#76746E] py-6 text-center">Cargando último diagnóstico CFO...</p>
      ) : !ai ? (
        <div className="p-8 bg-[#FAF8F5] border border-[#E2DFD7] text-center text-xs text-[#76746E]">
          Aún no se ha generado un Plan IA CFO para este negocio. Haz clic en <strong>"Generar Plan Objetivo IA CFO"</strong> para obtener recomendaciones accionables basadas en tus métricas reales.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="p-4 bg-[#FAF8F5] border-l-4 border-[#D9381E] space-y-1">
            <div className="flex justify-between items-center text-[10px] font-mono uppercase text-[#76746E]">
              <span>Diagnóstico Ejecutivo ({planRecord.model_used})</span>
              <span className="font-bold text-[#161616]">Semáforo: {String(ai.semaforo_liquidez || '').toUpperCase()}</span>
            </div>
            <p className="text-sm text-[#161616] leading-relaxed">{ai.diagnostico_ejecutivo}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Etapa 1: Equilibrio */}
            <div className="border border-[#E2DFD7] p-4 space-y-3">
              <h4 className="font-mono font-bold text-xs uppercase text-[#161616] border-b border-[#E2DFD7] pb-2">
                Etapa 1: Alcanzar Equilibrio Sostenible
              </h4>
              <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                <div className="p-2 bg-[#FAF8F5]">
                  <span className="text-[10px] text-[#76746E] block">Meta Mes</span>
                  <strong>{formatCOP(ai.etapa_1_equilibrio?.meta_venta_mensual)}</strong>
                </div>
                <div className="p-2 bg-[#FAF8F5]">
                  <span className="text-[10px] text-[#76746E] block">Meta/Día 26d</span>
                  <strong>{formatCOP(ai.etapa_1_equilibrio?.meta_venta_diaria_26d)}</strong>
                </div>
                <div className="p-2 bg-[#FAF8F5]">
                  <span className="text-[10px] text-[#76746E] block">Brecha</span>
                  <strong className="text-[#D9381E]">{formatCOP(ai.etapa_1_equilibrio?.brecha_actual_pesos)}</strong>
                </div>
              </div>
              <div className="space-y-2">
                {(ai.etapa_1_equilibrio?.acciones_concretas || []).map((ac: any, i: number) => (
                  <div key={i} className="p-2.5 bg-[#FAF8F5] border border-[#E2DFD7] text-xs">
                    <div className="flex justify-between font-bold">
                      <span>{ac.titulo}</span>
                      <span className="font-mono text-[#D9381E]">{ac.modulo_erp}</span>
                    </div>
                    <p className="text-[#76746E] text-[11px] mt-0.5">{ac.detalle}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Etapa 2: Liquidez & Deuda 2105 */}
            <div className="border border-[#E2DFD7] p-4 space-y-3">
              <h4 className="font-mono font-bold text-xs uppercase text-[#161616] border-b border-[#E2DFD7] pb-2">
                Etapa 2: Reserva 3M &amp; Desmonte Deuda 2105
              </h4>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="p-2 bg-[#FAF8F5]">
                  <span className="text-[10px] text-[#76746E] block">Fondo Objetivo 3M</span>
                  <strong>{formatCOP(ai.etapa_2_liquidez_y_deuda?.fondo_reserva_objetivo_3m)}</strong>
                </div>
                <div className="p-2 bg-[#FAF8F5]">
                  <span className="text-[10px] text-[#76746E] block">Meses Estimados</span>
                  <strong>{ai.etapa_2_liquidez_y_deuda?.meses_estimados_para_meta || 0} meses</strong>
                </div>
              </div>
              <div className="p-2.5 bg-[#FAF8F5] border border-[#E2DFD7] text-[11px] font-mono">
                Excedentes sugeridos: Reserva{' '}
                <strong>{ai.etapa_2_liquidez_y_deuda?.estrategia_excedentes_pct?.reserva_liquidez ?? 50}%</strong> · Abono 2105{' '}
                <strong>{ai.etapa_2_liquidez_y_deuda?.estrategia_excedentes_pct?.abono_deuda_2105 ?? 35}%</strong> · Inventario{' '}
                <strong>{ai.etapa_2_liquidez_y_deuda?.estrategia_excedentes_pct?.reinversion_inventario ?? 15}%</strong>
              </div>
              {(ai.etapa_2_liquidez_y_deuda?.orden_pago_prestamos || []).length > 0 && (
                <div className="space-y-1.5">
                  {ai.etapa_2_liquidez_y_deuda.orden_pago_prestamos.map((lo: any, i: number) => (
                    <div key={i} className="p-2 bg-white border border-[#E2DFD7] text-[11px]">
                      <strong className="font-mono">{i + 1}. {lo.banco} ({lo.puc_code}) @ {lo.tasa_mensual}%</strong>
                      <p className="text-[#76746E]">{lo.motivo}</p>
                    </div>
                  ))}
                </div>
              )}
              {(ai.alertas_riesgo_puc || []).length > 0 && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1">
                  <strong className="font-mono uppercase block">Alertas Contables PUC:</strong>
                  {ai.alertas_riesgo_puc.map((al: string, i: number) => (
                    <div key={i}>&bull; {al}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
