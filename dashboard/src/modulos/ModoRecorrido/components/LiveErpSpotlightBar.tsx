import React, { useEffect, useMemo, useState } from 'react';
import { GUIDE_TOPICS } from '../data/recorridoCatalog';
import { FrantBotMascot } from './FrantBotMascot';
import {
  getGuideSoundMuted,
  playSpeechBlip,
  playStepSuccessChime,
  setGuideSoundMuted,
  unlockGuideAudio,
} from '../utils/guideSoundEngine';

interface LiveErpSpotlightBarProps {
  activeTab: string;
  onOpenFullDemoSpace: (topicId?: string, navKey?: string) => void;
}

const TAB_TO_NAV_KEY: Record<string, string> = {
  configuracion: 'config_perfil',
  dian_habilitacion: 'config_dian',
  resumen: 'agente_ia',
  facturacion2: 'facturacion',
  soporte_ia: 'soporte_ia_modal',
  campanias: 'marketing',
  metas_ventas: 'marketing',
  trazabilidad: 'usuarios',
  logs: 'usuarios',
};

const TAB_TO_GUIDE_TOPIC: Record<string, string> = {
  cockpit: 'primeros_pasos',
  configuracion: 'primeros_pasos',
  dian_habilitacion: 'config_avanzada',
  nueva_sede: 'config_avanzada',
  facturacion: 'facturacion_pos',
  facturacion2: 'facturacion_pos',
  cotizaciones: 'facturacion_pos',
  arqueo_caja: 'arqueo_caja',
  registro_gastos: 'gastos_cuds',
  documentos_soporte: 'gastos_cuds',
  inventario: 'inventario_logistica',
  inventario_insumos: 'inventario_logistica',
  lab_jobs: 'inventario_logistica',
  domicilios: 'inventario_logistica',
  restaurante_mesas: 'inventario_logistica',
  restaurante_kds: 'inventario_logistica',
  restaurante_menu: 'inventario_logistica',
  clientes: 'crm_equipo',
  formulas: 'crm_equipo',
  agenda: 'crm_equipo',
  empleados: 'crm_equipo',
  usuarios: 'crm_equipo',
  trazabilidad: 'crm_equipo',
  marketing: 'crm_equipo',
  campanias: 'crm_equipo',
  metas_ventas: 'crm_equipo',
  cartera: 'finanzas_contabilidad',
  contabilidad: 'finanzas_contabilidad',
  planeacion_empresarial: 'finanzas_contabilidad',
  resumen: 'whatsapp_ia',
  soporte_ia: 'whatsapp_ia',
};

/**
 * Compañero contextual de FrantBot sobre la pantalla real del ERP:
 * la mascota oficial explica con voz retro opcional los botones del módulo activo
 * y permite saltar directo al capítulo correspondiente en Demo Space.
 */
export const LiveErpSpotlightBar: React.FC<LiveErpSpotlightBarProps> = ({
  activeTab,
  onOpenFullDemoSpace,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [spotIdx, setSpotIdx] = useState(0);
  const [typedLen, setTypedLen] = useState(0);
  const [muted, setMuted] = useState<boolean>(() => getGuideSoundMuted());

  const topic = useMemo(() => {
    const mappedId = TAB_TO_GUIDE_TOPIC[activeTab] || 'primeros_pasos';
    return GUIDE_TOPICS.find((t) => t.id === mappedId) || GUIDE_TOPICS[0];
  }, [activeTab]);

  useEffect(() => {
    setSpotIdx(0);
  }, [topic.id]);

  const activeSpot = topic.spots[spotIdx] || topic.spots[0];
  const fullSpeech = activeSpot
    ? `${activeSpot.assistantLine} Efecto: ${activeSpot.systemEffect}`
    : topic.summary;
  const isTyping = isOpen && typedLen < fullSpeech.length;

  useEffect(() => {
    if (!isOpen) return;
    setTypedLen(0);
  }, [isOpen, fullSpeech]);

  useEffect(() => {
    if (!isOpen || typedLen >= fullSpeech.length) return;
    const timer = window.setTimeout(() => {
      const next = typedLen + 1;
      setTypedLen(next);
      const ch = fullSpeech[typedLen] || '';
      if (next % 2 === 1 && !/\s/.test(ch)) {
        playSpeechBlip(next);
      }
    }, 20);
    return () => window.clearTimeout(timer);
  }, [isOpen, typedLen, fullSpeech]);

  if (activeTab === 'demo_space') return null;

  const handleToggleOpen = () => {
    unlockGuideAudio();
    const next = !isOpen;
    setIsOpen(next);
    if (next) playStepSuccessChime();
  };

  const handleToggleSound = () => {
    const next = !muted;
    setMuted(next);
    setGuideSoundMuted(next);
    if (!next) unlockGuideAudio();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF8F3] hover:bg-[#EFECE4] border border-[#D4CFC5] text-[#161616] text-xs font-bold cursor-pointer transition shadow-2xs"
        title="FrantBot · Ayuda viva de los botones de esta pantalla"
      >
        <FrantBotMascot
          size={22}
          isSpeaking={isTyping}
          mood={isOpen ? 'talking' : 'idle'}
          animateFloat={false}
        />
        <span className="hidden xl:inline">¿Qué hace cada botón?</span>
      </button>

      {isOpen && (
        <div className="fixed right-4 top-20 z-[80] w-[390px] max-w-[calc(100vw-2rem)] bg-[#FAF8F3] border-[2px] border-[#161616] rounded-2xl shadow-2xl overflow-hidden text-left">
          {/* Cabecera oscura con Mascota FrantBot hablando en vivo */}
          <div className="bg-[#121417] text-white p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <FrantBotMascot isSpeaking={isTyping} mood="talking" size={44} />
                <div className="min-w-0">
                  <span className="font-mono text-[9.5px] font-extrabold uppercase tracking-wider text-[#FF8C73] block">
                    FRANTBOT · GUÍA DE PANTALLA ({spotIdx + 1}/{topic.spots.length})
                  </span>
                  <h4 className="font-serif text-base font-bold text-white leading-tight m-0 truncate">
                    {topic.shortTitle}
                  </h4>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleSound}
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center border-0 cursor-pointer"
                  title={muted ? 'Activar sonido retro' : 'Silenciar'}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    {muted ? 'volume_off' : 'volume_up'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-xs border-0 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            {activeSpot && (
              <div
                onClick={() => setTypedLen(fullSpeech.length)}
                className="bg-white/8 border border-white/10 rounded-xl p-2.5 space-y-1 cursor-pointer"
              >
                <span className="inline-block px-2 py-0.5 rounded bg-[#D9381E] text-white font-mono text-[10px] font-bold">
                  {activeSpot.order}. {activeSpot.buttonLabel}
                </span>
                <p className="text-xs text-[#FAF8F3] leading-relaxed m-0 min-h-[42px]">
                  {fullSpeech.slice(0, typedLen)}
                  {isTyping && (
                    <span className="inline-block w-1.5 h-3.5 bg-[#FF8C73] ml-1 align-middle animate-pulse" />
                  )}
                </p>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={spotIdx === 0}
                onClick={() => {
                  unlockGuideAudio();
                  setSpotIdx((i) => Math.max(0, i - 1));
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-[11px] font-bold border-0 cursor-pointer"
              >
                ← Anterior
              </button>
              <button
                type="button"
                onClick={() => {
                  unlockGuideAudio();
                  playStepSuccessChime();
                  setSpotIdx((i) => (i + 1) % topic.spots.length);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#D9381E] hover:bg-[#B82B14] text-white text-[11px] font-extrabold border-0 cursor-pointer"
              >
                Siguiente truco ▶
              </button>
            </div>
          </div>

          <div className="p-3 bg-[#FAF8F3]">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onOpenFullDemoSpace(topic.id, TAB_TO_NAV_KEY[activeTab] || activeTab);
              }}
              className="w-full py-2.5 rounded-xl bg-[#161616] hover:bg-[#2c2c2c] text-white font-bold text-xs border-0 cursor-pointer flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-[16px] text-[#FDE047]">sports_esports</span>
              <span>Practicar reto en Tutorial (pestaña aparte)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
