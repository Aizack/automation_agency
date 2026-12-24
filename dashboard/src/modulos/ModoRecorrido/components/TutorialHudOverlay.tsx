import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FrantBotMascot, type MascotMood } from './FrantBotMascot';
import { ConfettiBurst } from './ConfettiBurst';
import { TOTAL_ACADEMY_XP, computePlayerRank } from '../utils/guideProgressUtils';
import {
  getGuideSoundMuted,
  playSpeechBlip,
  playStepSuccessChime,
  setGuideSoundMuted,
  unlockGuideAudio,
} from '../utils/guideSoundEngine';
import {
  computeFloatingBubblePosition,
  useTargetSpotRect,
} from '../utils/useTargetSpotRect';
import type {
  GuideModuleTopic,
  GuideProgressState,
} from '../types/recorrido.types';

export type TutorialCoachPhase = 'intro' | 'spots' | 'mission' | 'completed';

interface TutorialHudOverlayProps {
  topics: GuideModuleTopic[];
  activeTopic: GuideModuleTopic;
  activeSelector: string | null;
  progress: GuideProgressState;
  phase: TutorialCoachPhase;
  spotIdx: number;
  activeStepIdx: number;
  resolvedMissionStep: {
    id: string;
    title: string;
    instruction: string;
    whatToDo: string;
    whyItMatters: string;
    hint: string;
    xpStep: number;
    selector: string;
    requiredTab?: string;
    subMenu?: string;
    storeSubTab?: string;
  } | null;
  resolvedSpot: {
    id: string;
    order: number;
    buttonLabel: string;
    areaLabel: string;
    assistantLine: string;
    purpose: string;
    whenToUse: string;
    systemEffect: string;
    selector?: string;
    requiredTab?: string;
    subMenu?: string;
    storeSubTab?: string;
  } | null;
  stepFeedback: string | null;
  unlockedBanner: { title: string; badge: string } | null;
  showConfetti: boolean;
  isFromErp: boolean;
  isPublicDemo: boolean;
  authEmail: string | null;
  onSelectTopic: (topicId: string) => void;
  onChangePhase: (next: TutorialCoachPhase) => void;
  onChangeSpotIdx: (idx: number) => void;
  onNavigateToTarget: (opts: { tab?: string; subMenu?: string; storeSubTab?: string }) => void;
  onCompleteStepFallback: () => void;
  onNextChapter: () => void;
  onResetSandbox: () => void;
  onOpenAuthModal: () => void;
  onLogoutTutorialAuth: () => void;
  onExit: () => void;
  onStartTrial?: () => void;
}

/**
 * Barra superior compacta (48px) + Compañero flotante FrantBot que se desplaza
 * suavemente al lado del botón o campo señalado sin tapar formularios ni botones de cierre.
 */
export const TutorialHudOverlay: React.FC<TutorialHudOverlayProps> = ({
  topics,
  activeTopic,
  activeSelector,
  progress,
  phase,
  spotIdx,
  activeStepIdx,
  resolvedMissionStep,
  resolvedSpot,
  stepFeedback,
  unlockedBanner,
  showConfetti,
  isFromErp,
  isPublicDemo,
  authEmail,
  onSelectTopic,
  onChangePhase,
  onChangeSpotIdx,
  onNavigateToTarget,
  onCompleteStepFallback,
  onNextChapter,
  onResetSandbox,
  onOpenAuthModal,
  onLogoutTutorialAuth,
  onExit,
  onStartTrial,
}) => {
  const [minimized, setMinimized] = useState(false);
  const [chaptersMenuOpen, setChaptersMenuOpen] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => getGuideSoundMuted());
  const [typedLen, setTypedLen] = useState(0);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; origX: number; origY: number } | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const chaptersMenuRef = useRef<HTMLDivElement>(null);
  const [cardSize, setCardSize] = useState({ width: 344, height: 250 });

  const targetRect = useTargetSpotRect(phase === 'mission' || phase === 'spots' ? activeSelector : null);

  const rank = useMemo(
    () => computePlayerRank(progress.completedTopics, progress.xp),
    [progress.completedTopics, progress.xp]
  );

  const xpPercent = Math.min(100, Math.round((progress.xp / TOTAL_ACADEMY_XP) * 100));

  const speechText = useMemo(() => {
    if (phase === 'intro') return activeTopic.introPrompt;
    if (phase === 'spots' && resolvedSpot) return resolvedSpot.assistantLine;
    if (phase === 'mission' && resolvedMissionStep) return resolvedMissionStep.instruction;
    return activeTopic.completionCheer;
  }, [phase, activeTopic, resolvedSpot, resolvedMissionStep]);

  const isTyping = !minimized && typedLen < speechText.length;

  useEffect(() => {
    setTypedLen(0);
    setShowDetails(false);
    setDragOffset({ x: 0, y: 0 });
  }, [speechText]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragStartRef.current) return;
      const dx = e.clientX - dragStartRef.current.mouseX;
      const dy = e.clientY - dragStartRef.current.mouseY;
      setDragOffset({
        x: dragStartRef.current.origX + dx,
        y: dragStartRef.current.origY + dy,
      });
    };
    const onUp = () => {
      dragStartRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  useEffect(() => {
    if (minimized || typedLen >= speechText.length) return;
    const timer = window.setTimeout(() => {
      const next = typedLen + 1;
      setTypedLen(next);
      const ch = speechText[typedLen] || '';
      if (next % 2 === 1 && !/\s/.test(ch)) {
        playSpeechBlip(next);
      }
    }, 15);
    return () => window.clearTimeout(timer);
  }, [minimized, typedLen, speechText]);

  // Medir el alto real de la burbuja tras actualizar texto/detalles para evitar recortes en los bordes
  useEffect(() => {
    if (!cardRef.current || minimized) return;
    const r = cardRef.current.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      setCardSize((prev) =>
        Math.abs(prev.width - r.width) < 4 && Math.abs(prev.height - r.height) < 4
          ? prev
          : { width: Math.round(r.width), height: Math.round(r.height) }
      );
    }
  }, [minimized, phase, speechText, showDetails, stepFeedback, activeTopic.id]);

  // Cerrar menú de capítulos al hacer clic fuera
  useEffect(() => {
    if (!chaptersMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (chaptersMenuRef.current && !chaptersMenuRef.current.contains(e.target as Node)) {
        setChaptersMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [chaptersMenuOpen]);

  const mascotMood: MascotMood =
    phase === 'completed' || unlockedBanner
      ? 'celebrating'
      : stepFeedback
        ? 'happy'
        : isTyping
          ? 'talking'
          : 'idle';

  const handleToggleSound = () => {
    const next = !muted;
    setMuted(next);
    setGuideSoundMuted(next);
    if (!next) unlockGuideAudio();
  };

  const completedSet = new Set(progress.completedStepIds || []);
  const isPanelInspectStep = Boolean(
    resolvedMissionStep?.selector.includes('panel-') ||
    resolvedMissionStep?.selector.includes('form-')
  );

  const bubbleCoords = useMemo(() => {
    const clientW =
      typeof document !== 'undefined'
        ? document.documentElement?.clientWidth || window.innerWidth
        : 1280;
    return computeFloatingBubblePosition(
      targetRect,
      minimized ? 190 : Math.min(340, clientW - 32),
      minimized ? 50 : cardSize.height,
      58
    );
  }, [targetRect, minimized, cardSize.height]);

  const stepAnimKey = `${activeTopic.id}-${phase}-${resolvedMissionStep?.id || spotIdx}`;

  return (
    <>
      <ConfettiBurst active={showConfetti} />

      {/* Barra Superior Slim 48px (por encima de modales ERP sin taparlos) */}
      <div
        data-tutorial-layer="true"
        className="sticky top-0 z-[100110] h-12 bg-[#121417] text-[#F6F4EE] border-b border-[#2C2A29] shadow-lg px-3 md:px-4 flex items-center justify-between gap-2"
      >
        {/* Izquierda: Identidad + XP compacto */}
        <div className="flex items-center gap-2 min-w-0">
          <FrantBotMascot size={24} mood={mascotMood} isSpeaking={isTyping} animateFloat={false} />
          <span className="font-serif text-xs sm:text-sm font-bold text-white whitespace-nowrap">
            Frant Tutorial
          </span>
          <div className="hidden md:flex items-center gap-1.5 bg-white/5 border border-white/10 rounded-md px-2 py-0.5">
            <span className="px-1 py-0.2 rounded bg-[#D9381E] text-white font-mono text-[9.5px] font-extrabold">
              NIV {rank.level}
            </span>
            <span className="font-mono text-[10px] text-[#FDE047] font-bold">
              {progress.xp}/{TOTAL_ACADEMY_XP}
            </span>
            <div className="w-14 h-1.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#D9381E] to-[#FDE047] transition-all duration-300"
                style={{ width: `${xpPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Centro: Selector desplegable de Capítulos (mantiene 1 sola fila de 48px) */}
        <div className="relative" ref={chaptersMenuRef}>
          <button
            type="button"
            onClick={() => setChaptersMenuOpen((o) => !o)}
            className="px-2.5 py-1 rounded-lg bg-[#1F2228] hover:bg-[#2A2E36] border border-white/15 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition max-w-[230px] sm:max-w-[320px]"
          >
            <span className="px-1.5 py-0.2 rounded bg-[#D9381E] font-mono text-[9.5px] font-extrabold shrink-0">
              {activeTopic.order}/{topics.length}
            </span>
            <span className="truncate">{activeTopic.shortTitle}</span>
            <span className="material-symbols-outlined text-[15px] text-white/70 shrink-0">
              {chaptersMenuOpen ? 'expand_less' : 'expand_more'}
            </span>
          </button>

          {chaptersMenuOpen && (
            <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 w-[310px] max-w-[92vw] bg-[#16181D] border border-white/15 rounded-xl shadow-2xl p-2 z-[100115] space-y-1 max-h-[75vh] overflow-y-auto custom-scrollbar">
              <div className="px-2 py-1 flex items-center justify-between border-b border-white/10 mb-1">
                <span className="font-mono text-[10px] font-bold uppercase text-[#FDE047]">
                  Capítulos ({progress.completedTopics.length}/{topics.length})
                </span>
                <span className="font-mono text-[10px] text-white/60">
                  🏆 {rank.latestTitle}
                </span>
              </div>
              {topics.map((t) => {
                const isActive = t.id === activeTopic.id;
                const isDone = progress.completedTopics.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setChaptersMenuOpen(false);
                      onSelectTopic(t.id);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-between gap-2 border cursor-pointer transition ${
                      isActive
                        ? 'bg-[#D9381E] text-white border-[#D9381E]'
                        : isDone
                          ? 'bg-[#15803D]/20 text-[#86EFAC] border-[#15803D]/35 hover:bg-[#15803D]/30'
                          : 'bg-white/5 text-[#D4CFC5] border-transparent hover:bg-white/10'
                    }`}
                  >
                    <span className="truncate">
                      {isDone ? '✓ ' : `${t.order}. `}
                      {t.shortTitle}
                    </span>
                    <span className="font-mono text-[9.5px] opacity-80 shrink-0">
                      +{t.xpReward} XP
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Derecha: Guardar / Reiniciar / Trial / Salir */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isFromErp &&
            (authEmail ? (
              <div className="hidden sm:inline-flex items-center gap-1 bg-white/10 border border-white/15 rounded-md px-2 py-1 text-[10px]">
                <span className="text-[#34D399] font-semibold truncate max-w-[100px]">
                  {authEmail}
                </span>
                <button
                  type="button"
                  onClick={onLogoutTutorialAuth}
                  className="text-white/60 hover:text-white bg-transparent border-0 cursor-pointer px-0.5 text-[10px]"
                  title="Cerrar sesión tutorial"
                >
                  ✕
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="hidden sm:inline-flex px-2 py-1 rounded-md bg-[#FDE047] hover:bg-[#FACC15] text-[#121417] text-[10px] font-extrabold border-0 cursor-pointer transition"
              >
                Guardar avance
              </button>
            ))}

          <button
            type="button"
            onClick={onResetSandbox}
            className="hidden sm:inline-flex px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold border-0 cursor-pointer transition"
            title="Reiniciar cifras de tienda Tutorial"
          >
            Reiniciar
          </button>

          {isPublicDemo && onStartTrial && (
            <button
              type="button"
              onClick={onStartTrial}
              className="hidden lg:inline-flex px-2.5 py-1 rounded-md bg-[#D9381E] hover:bg-[#B82B14] text-white text-[10px] font-extrabold border-0 cursor-pointer transition"
            >
              Probar 14d
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold border border-white/15 cursor-pointer transition whitespace-nowrap"
          >
            {isFromErp ? '← Mi ERP' : '← Salir'}
          </button>
        </div>
      </div>

      {/* Toast discreto superior para confirmaciones de pasos */}
      {stepFeedback && (
        <div
          data-tutorial-layer="true"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-[100135] px-3.5 py-1.5 rounded-full bg-[#15803D] text-white border border-[#86EFAC] shadow-xl text-[11px] font-bold flex items-center gap-1.5 pointer-events-none"
        >
          <span>✓</span>
          <span>{stepFeedback}</span>
        </div>
      )}

      {/* Banner Celebración de Título Desbloqueado */}
      {unlockedBanner && (
        <div
          data-tutorial-layer="true"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[100140] frant-title-pop max-w-[92vw] pointer-events-none"
        >
          <div className="bg-[#121417] text-white border-2 border-[#FDE047] rounded-2xl px-5 py-3 shadow-2xl flex items-center gap-3">
            <span className="text-2xl">🏆</span>
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#FDE047] block">
                ¡TÍTULO DESBLOQUEADO!
              </span>
              <strong className="font-serif text-base text-white block leading-tight">
                {unlockedBanner.title}
              </strong>
              <span className="text-[11px] text-[#86EFAC]">Insignia: {unlockedBanner.badge}</span>
            </div>
          </div>
        </div>
      )}

      {/* Compañero Flotante Dinámico FrantBot (se mueve al lado del botón activo y permite arrastrar) */}
      <div
        data-tutorial-layer="true"
        className="fixed z-[100120] transition-[top,left] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          top: `${Math.max(54, bubbleCoords.top + dragOffset.y)}px`,
          left: `${Math.max(12, bubbleCoords.left + dragOffset.x)}px`,
        }}
      >
        {minimized ? (
          <button
            type="button"
            onClick={() => {
              unlockGuideAudio();
              setMinimized(false);
            }}
            className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#121417] text-white border-2 border-[#D9381E] shadow-2xl cursor-pointer hover:scale-105 transition"
          >
            <FrantBotMascot size={28} mood={mascotMood} isSpeaking={false} />
            <div className="text-left">
              <span className="font-mono text-[9px] font-bold text-[#FDE047] block leading-none">
                CAP. {activeTopic.order}
              </span>
              <span className="text-[11px] font-extrabold text-white">Abrir guía</span>
            </div>
          </button>
        ) : (
          <div
            ref={cardRef}
            key={stepAnimKey}
            className="relative w-[344px] max-w-[calc(100vw-24px)] bg-[#121417]/95 backdrop-blur-md text-[#F6F4EE] border-2 border-[#D9381E] rounded-2xl shadow-2xl frant-title-pop"
          >
            {/* Triángulo puntero apuntando al elemento señalado */}
            {bubbleCoords.placement === 'right' && (
              <span
                className="absolute -left-[9px] w-4 h-4 bg-[#121417] border-l-2 border-b-2 border-[#D9381E] rotate-45 pointer-events-none"
                style={{ top: `${bubbleCoords.tailOffsetPx - 8}px` }}
              />
            )}
            {bubbleCoords.placement === 'left' && (
              <span
                className="absolute -right-[9px] w-4 h-4 bg-[#121417] border-r-2 border-t-2 border-[#D9381E] rotate-45 pointer-events-none"
                style={{ top: `${bubbleCoords.tailOffsetPx - 8}px` }}
              />
            )}
            {bubbleCoords.placement === 'bottom' && (
              <span
                className="absolute -top-[9px] w-4 h-4 bg-[#1B1D22] border-l-2 border-t-2 border-[#D9381E] rotate-45 pointer-events-none"
                style={{ left: `${bubbleCoords.tailOffsetPx - 8}px` }}
              />
            )}
            {bubbleCoords.placement === 'top' && (
              <span
                className="absolute -bottom-[9px] w-4 h-4 bg-[#121417] border-r-2 border-b-2 border-[#D9381E] rotate-45 pointer-events-none"
                style={{ left: `${bubbleCoords.tailOffsetPx - 8}px` }}
              />
            )}

            {/* Cabecera compacta con Mascota (arrastrable libremente) */}
            <div
              onMouseDown={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                dragStartRef.current = {
                  mouseX: e.clientX,
                  mouseY: e.clientY,
                  origX: dragOffset.x,
                  origY: dragOffset.y,
                };
              }}
              title="Arrastra para mover a FrantBot"
              className="px-3.5 py-2.5 bg-[#1B1D22] rounded-t-2xl border-b border-white/10 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FrantBotMascot size={36} mood={mascotMood} isSpeaking={isTyping} />
                <div className="min-w-0">
                  <span className="font-mono text-[9.5px] font-extrabold uppercase tracking-wider text-[#FF8C73] block truncate">
                    {phase === 'mission' && resolvedMissionStep
                      ? `${resolvedMissionStep.title} · +${resolvedMissionStep.xpStep} XP`
                      : `Cap. ${activeTopic.order}/${topics.length} · ${activeTopic.chapterTitle}`}
                  </span>
                  <h4 className="font-serif text-xs font-bold text-white m-0 truncate">
                    {activeTopic.title}
                  </h4>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleSound}
                  className="w-6 h-6 rounded-md bg-white/10 hover:bg-white/20 text-white flex items-center justify-center border-0 cursor-pointer"
                  title={muted ? 'Activar sonido retro' : 'Silenciar sonido'}
                >
                  <span className="material-symbols-outlined text-[14px]">
                    {muted ? 'volume_off' : 'volume_up'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  className="w-6 h-6 rounded-md bg-white/10 hover:bg-white/20 text-white flex items-center justify-center border-0 cursor-pointer"
                  title="Minimizar burbuja"
                >
                  <span className="material-symbols-outlined text-[15px]">remove</span>
                </button>
              </div>
            </div>

            {/* Diálogo Compacto */}
            <div className="p-3 space-y-2 max-h-[340px] overflow-y-auto custom-scrollbar">
              <div
                onClick={() => setTypedLen(speechText.length)}
                className="bg-white/8 border border-white/12 rounded-xl px-3 py-2 cursor-pointer"
                title="Clic para completar texto"
              >
                <p className="text-[11.5px] text-[#FAF8F3] font-semibold leading-snug m-0">
                  {speechText.slice(0, typedLen)}
                  {isTyping && (
                    <span className="inline-block w-1.5 h-3 bg-[#FF8C73] ml-1 align-middle animate-pulse" />
                  )}
                </p>
              </div>

              {phase === 'mission' && resolvedMissionStep && (
                <>
                  <div className="bg-[#1A202C] border border-[#3B82F6]/30 rounded-xl px-2.5 py-2 text-[10.5px]">
                    <span className="font-mono text-[9px] font-extrabold uppercase tracking-wider text-[#93C5FD] block mb-0.5">
                      🛠️ Qué haces aquí
                    </span>
                    <p className="text-[#E2E8F0] leading-snug m-0">{resolvedMissionStep.whatToDo}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowDetails((d) => !d)}
                    className="w-full text-left text-[10px] font-mono font-bold text-white/65 hover:text-[#FDE047] bg-transparent border-0 cursor-pointer flex items-center justify-between px-0.5"
                  >
                    <span>💡 ¿Por qué importa? + Lista de pasos ({activeStepIdx + 1}/{activeTopic.missionSteps.length})</span>
                    <span>{showDetails ? '▲' : '▾'}</span>
                  </button>

                  {showDetails && (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="bg-[#231915] border border-[#D9381E]/35 rounded-xl px-2.5 py-2 text-[10.5px]">
                        <p className="text-[#FDE8E3] leading-snug m-0">
                          {resolvedMissionStep.whyItMatters}
                        </p>
                      </div>
                      <div className="space-y-1 max-h-[90px] overflow-y-auto custom-scrollbar pr-0.5">
                        {activeTopic.missionSteps.map((s, idx) => {
                          const isDone = completedSet.has(s.id);
                          const isCurrent = idx === activeStepIdx;
                          return (
                            <div
                              key={s.id}
                              className={`px-2 py-1 rounded border text-[10px] flex items-center justify-between gap-2 ${
                                isDone
                                  ? 'bg-[#15803D]/20 border-[#15803D]/40 text-[#86EFAC]'
                                  : isCurrent
                                    ? 'bg-[#D9381E]/25 border-[#D9381E] text-white font-bold'
                                    : 'bg-white/5 border-white/10 text-white/45'
                              }`}
                            >
                              <span className="truncate">
                                {isDone ? '✓ ' : isCurrent ? '▶ ' : '○ '}
                                {s.title}
                              </span>
                              <span className="font-mono text-[9px] shrink-0">+{s.xpStep}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}

              {phase === 'spots' && resolvedSpot && (
                <div className="bg-[#1B1D22] border border-white/10 rounded-xl p-2 text-[10.5px] space-y-1">
                  <span className="font-mono text-[9.5px] font-bold text-[#FDE047] block">
                    BOTÓN {spotIdx + 1}/{activeTopic.spots.length}: {resolvedSpot.buttonLabel}
                  </span>
                  <p className="text-[#D4CFC5] m-0">
                    <strong className="text-white">Uso:</strong> {resolvedSpot.whenToUse}
                  </p>
                  <p className="text-[#86EFAC] m-0">
                    <strong className="text-white">Efecto:</strong> {resolvedSpot.systemEffect}
                  </p>
                </div>
              )}

              {/* Controles de Fase */}
              {phase === 'intro' && (
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      unlockGuideAudio();
                      playStepSuccessChime();
                      onChangePhase('mission');
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-[11px] font-extrabold border-0 cursor-pointer transition"
                  >
                    ¡Empecemos el paso a paso! ▶
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      unlockGuideAudio();
                      onChangePhase('spots');
                    }}
                    className="py-2 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold border-0 cursor-pointer transition"
                  >
                    Resumen
                  </button>
                </div>
              )}

              {phase === 'spots' && (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={spotIdx === 0}
                    onClick={() => {
                      unlockGuideAudio();
                      onChangeSpotIdx(Math.max(0, spotIdx - 1));
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-[10.5px] font-bold border-0 cursor-pointer"
                  >
                    ← Anterior
                  </button>
                  {spotIdx < activeTopic.spots.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => {
                        unlockGuideAudio();
                        playStepSuccessChime();
                        onChangeSpotIdx(spotIdx + 1);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10.5px] font-bold border-0 cursor-pointer"
                    >
                      Siguiente botón →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        unlockGuideAudio();
                        playStepSuccessChime();
                        onChangePhase('mission');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#D9381E] hover:bg-[#B82B14] text-white text-[10.5px] font-extrabold border-0 cursor-pointer"
                    >
                      ¡Iniciar práctica! 🎮
                    </button>
                  )}
                </div>
              )}

              {phase === 'mission' && resolvedMissionStep && (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  {isPanelInspectStep ? (
                    <button
                      type="button"
                      onClick={() => {
                        unlockGuideAudio();
                        onCompleteStepFallback();
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-extrabold border-0 cursor-pointer transition"
                    >
                      Ya exploré esta sección · Continuar →
                    </button>
                  ) : (
                    <>
                      {!targetRect ? (
                        <button
                          type="button"
                          onClick={() => {
                            unlockGuideAudio();
                            onNavigateToTarget({
                              tab: resolvedMissionStep.requiredTab,
                              subMenu: resolvedMissionStep.subMenu,
                              storeSubTab: resolvedMissionStep.storeSubTab,
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#FDE047] hover:bg-[#FACC15] text-[#121417] text-[10.5px] font-extrabold border-0 cursor-pointer transition"
                        >
                          Ir a la pantalla →
                        </button>
                      ) : (
                        <span className="text-[10px] font-mono text-[#86EFAC] truncate">
                          👆 Interactúa con el campo iluminado
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          unlockGuideAudio();
                          onCompleteStepFallback();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 hover:text-white text-[10px] font-bold border-0 cursor-pointer transition shrink-0"
                      >
                        Saltar / Ya lo hice →
                      </button>
                    </>
                  )}
                </div>
              )}

              {phase === 'completed' && (
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      unlockGuideAudio();
                      onNextChapter();
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-[11px] font-extrabold border-0 cursor-pointer transition"
                  >
                    {activeTopic.order < topics.length
                      ? `Ir al Capítulo ${activeTopic.order + 1} →`
                      : '¡Completaste los 10 capítulos! 🏆'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangePhase('mission')}
                    className="py-2 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold border-0 cursor-pointer"
                  >
                    Repasar
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
};
