import React from 'react';
import { useTargetSpotRect } from '../utils/useTargetSpotRect';

interface TutorialSpotlightHaloProps {
  activeSelector: string | null;
  xpBurst: { xp: number; key: number } | null;
}

/**
 * Ilumina con brillo + mini-zoom el elemento real del DOM y muestra la chispa +XP al completar pasos,
 * sin dibujar píldoras fijas que tapen encabezados o botones vecinos.
 */
export const TutorialSpotlightHalo: React.FC<TutorialSpotlightHaloProps> = ({
  activeSelector,
  xpBurst,
}) => {
  const rect = useTargetSpotRect(activeSelector);

  if (!xpBurst && !rect) return null;

  const burstTop = rect
    ? Math.max(64, Math.min(window.innerHeight - 64, rect.top - 14))
    : 120;
  const burstLeft = rect
    ? Math.max(16, Math.min(window.innerWidth - 110, rect.left + rect.width / 2 - 42))
    : Math.max(24, window.innerWidth - 130);

  return (
    <>
      {xpBurst && (
        <div
          key={xpBurst.key}
          data-tutorial-layer="true"
          className="fixed z-[100150] pointer-events-none frant-xp-float"
          style={{ top: `${burstTop}px`, left: `${burstLeft}px` }}
        >
          <div className="px-3.5 py-1.5 rounded-full bg-[#15803D] text-white font-mono font-extrabold text-sm shadow-2xl border-2 border-[#FEF08A]">
            +{xpBurst.xp} XP!
          </div>
        </div>
      )}
    </>
  );
};
