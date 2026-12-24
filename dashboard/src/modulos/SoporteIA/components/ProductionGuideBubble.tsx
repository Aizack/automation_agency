import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FrantBotMascot } from '../../ModoRecorrido/components/FrantBotMascot';
import {
  computeFloatingBubblePosition,
  useTargetSpotRect,
} from '../../ModoRecorrido/utils/useTargetSpotRect';
import {
  getGuideSoundMuted,
  playSpeechBlip,
  playStepSuccessChime,
  setGuideSoundMuted,
  unlockGuideAudio,
} from '../../ModoRecorrido/utils/guideSoundEngine';
import type { LocalGuideMatch } from '../types/soporteIA.types';
import '../../ModoRecorrido/modoRecorrido.css';

interface ProductionGuideBubbleProps {
  guide: LocalGuideMatch;
  onNavigateErp: (opts: { tab?: string; subMenu?: string; storeSubTab?: string }) => void;
  onOpenTutorialSandbox: (topicId?: string) => void;
  onClose: () => void;
}

/**
 * Reutiliza la burbuja flotante dinámica y brillo zoom de FrantBot directamente sobre Producción ($0 tokens),
 * advirtiendo claramente cuando el usuario opera su tienda real.
 */
export const ProductionGuideBubble: React.FC<ProductionGuideBubbleProps> = ({
  guide,
  onNavigateErp,
  onOpenTutorialSandbox,
  onClose,
}) => {
  const [stepIdx, setStepIdx] = useState(guide.startStepIdx || 0);
  const [typedLen, setTypedLen] = useState(0);
  const [muted, setMuted] = useState<boolean>(() => getGuideSoundMuted());
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; origX: number; origY: number } | null>(null);
  const onNavigateRef = useRef(onNavigateErp);
  onNavigateRef.current = onNavigateErp;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardHeight, setCardHeight] = useState(250);

  const step = guide.steps[stepIdx] || guide.steps[0];
  const activeSelector = step?.selector || null;
  const targetRect = useTargetSpotRect(activeSelector);

  useEffect(() => {
    setStepIdx(guide.startStepIdx || 0);
  }, [guide]);

  // Navegar automáticamente una sola vez al cambiar de paso
  useEffect(() => {
    if (!step) return;
    if (step.selector.includes('nav-') && step.subMenu) {
      onNavigateRef.current({ subMenu: step.subMenu });
    } else if (step.requiredTab && !step.selector.includes('nav-')) {
      onNavigateRef.current({
        tab: step.requiredTab,
        subMenu: step.subMenu,
        storeSubTab: step.storeSubTab,
      });
    }
  }, [step]);

  const speechText = step?.instruction || '';
  const isTyping = typedLen < speechText.length;

  useEffect(() => {
    setTypedLen(0);
    setDragOffset({ x: 0, y: 0 });
  }, [speechText]);

  useEffect(() => {
    if (typedLen >= speechText.length) return;
    const timer = window.setTimeout(() => {
      const next = typedLen + 1;
      setTypedLen(next);
      const ch = speechText[typedLen] || '';
      if (next % 2 === 1 && !/\s/.test(ch)) {
        playSpeechBlip(next);
      }
    }, 15);
    return () => window.clearTimeout(timer);
  }, [typedLen, speechText]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragStartRef.current) return;
      setDragOffset({
        x: dragStartRef.current.origX + (e.clientX - dragStartRef.current.mouseX),
        y: dragStartRef.current.origY + (e.clientY - dragStartRef.current.mouseY),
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
    if (!cardRef.current) return;
    const r = cardRef.current.getBoundingClientRect();
    if (r.height > 0 && Math.abs(r.height - cardHeight) >= 6) {
      setCardHeight(Math.round(r.height));
    }
  }, [speechText, stepIdx, cardHeight]);

  // Avance fluido al interactuar con botones reales en producción (respeta selectores y formularios)
  useEffect(() => {
    if (!step) return;
    const sel = step.selector;
    if (sel.includes('panel-') || sel.includes('form-')) return;
    const isSelectStep = sel.includes('select-');
    const isInputSearch = sel.includes('input-pos-');

    const handleInteract = (e: Event) => {
      const node = e.target as Element | null;
      if (!node) return;
      if (isSelectStep && e.type === 'click') return;
      if (isInputSearch && e.type === 'click' && node.closest('input')) return;
      if (e.type !== 'click' && e.type !== 'change' && e.type !== 'mousedown') return;

      const cands = sel.split(',').map((s) => s.trim()).filter(Boolean);
      const hit = cands.some((c) => Boolean(node.closest(c)));
      if (!hit) return;

      playStepSuccessChime();
      if (stepIdx < guide.steps.length - 1) {
        setStepIdx((prev) => prev + 1);
      } else {
        onCloseRef.current();
      }
    };

    document.addEventListener('click', handleInteract, true);
    document.addEventListener('change', handleInteract, true);
    return () => {
      document.removeEventListener('click', handleInteract, true);
      document.removeEventListener('change', handleInteract, true);
    };
  }, [step, stepIdx, guide.steps.length]);

  const coords = useMemo(() => {
    const clientW =
      typeof document !== 'undefined'
        ? document.documentElement?.clientWidth || window.innerWidth
        : 1280;
    return computeFloatingBubblePosition(
      targetRect,
      Math.min(340, clientW - 32),
      cardHeight,
      64
    );
  }, [targetRect, cardHeight]);

  const isCriticalSave =
    step?.selector.includes('submit-invoice') ||
    step?.selector.includes('save-store-profile') ||
    step?.selector.includes('save-bank-account');

  return (
    <div
      className="fixed z-[100120] transition-[top,left] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
      style={{
        top: `${Math.max(58, coords.top + dragOffset.y)}px`,
        left: `${Math.max(12, coords.left + dragOffset.x)}px`,
      }}
    >
      <div
        ref={cardRef}
        key={`${guide.topicId}-${stepIdx}`}
        className="relative w-[340px] max-w-[calc(100vw-24px)] bg-[#121417]/95 backdrop-blur-md text-[#F6F4EE] border-2 border-[#D9381E] rounded-2xl shadow-2xl"
      >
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
          className="px-3.5 py-2.5 bg-[#1B1D22] rounded-t-2xl border-b border-white/10 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none"
        >
          <div className="flex items-center gap-2 min-w-0">
            <FrantBotMascot
              size={34}
              mood={isTyping ? 'talking' : 'idle'}
              isSpeaking={isTyping}
            />
            <div className="min-w-0">
              <span className="font-mono text-[9px] font-extrabold uppercase tracking-wider text-[#34D399] block truncate">
                GUÍA EN PRODUCCIÓN · PASO {stepIdx + 1}/{guide.steps.length}
              </span>
              <h4 className="font-serif text-xs font-bold text-white m-0 truncate">
                {step?.title || guide.shortTitle}
              </h4>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                setGuideSoundMuted(next);
                if (!next) unlockGuideAudio();
              }}
              className="w-6 h-6 rounded-md bg-white/10 hover:bg-white/20 text-white flex items-center justify-center border-0 cursor-pointer"
              title={muted ? 'Activar voz retro' : 'Silenciar'}
            >
              <span className="material-symbols-outlined text-[14px]">
                {muted ? 'volume_off' : 'volume_up'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-6 h-6 rounded-md bg-white/10 hover:bg-[#D9381E] text-white flex items-center justify-center border-0 cursor-pointer text-xs font-bold"
              title="Cerrar guía"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="p-3 space-y-2 text-[11px]">
          {isCriticalSave && (
            <div className="px-2.5 py-1.5 rounded-lg bg-[#F59E0B]/20 border border-[#FBBF24]/40 text-[#FDE68A] text-[10px] font-bold">
              ⚠️ Tienda REAL: al guardar o emitir este paso se registra un movimiento real.
            </div>
          )}

          <div
            onClick={() => setTypedLen(speechText.length)}
            className="bg-white/8 border border-white/12 rounded-xl px-2.5 py-2 cursor-pointer"
          >
            <p className="text-[11.5px] text-[#FAF8F3] font-semibold leading-snug m-0">
              {speechText.slice(0, typedLen)}
              {isTyping && (
                <span className="inline-block w-1.5 h-3 bg-[#FF8C73] ml-1 align-middle animate-pulse" />
              )}
            </p>
          </div>

          {step?.whatToDo && (
            <div className="bg-[#1A202C] border border-[#3B82F6]/30 rounded-xl px-2.5 py-1.5 text-[10.5px] text-[#E2E8F0] leading-snug">
              {step.whatToDo}
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-[10px] font-bold border-0 cursor-pointer"
            >
              ← Ant.
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTutorialSandbox(guide.topicId);
              }}
              className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[#FDE047] text-[10px] font-bold border-0 cursor-pointer"
              title="Abrir simulador aislado donde puedes practicar sin tocar datos reales"
            >
              Ensayar en Sandbox ↗
            </button>
            <button
              type="button"
              onClick={() => {
                if (stepIdx < guide.steps.length - 1) {
                  setStepIdx((i) => i + 1);
                } else {
                  onClose();
                }
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#D9381E] hover:bg-[#B82B14] text-white text-[10px] font-extrabold border-0 cursor-pointer"
            >
              {stepIdx < guide.steps.length - 1 ? 'Sig. →' : 'Terminar ✓'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
