import React from 'react';
import { LANDING_ASSETS } from './frantLandingData';

interface FrantHeroVideoPreviewProps {
  variant: 'desktop' | 'mobile';
  onOpen: () => void;
}

export const FrantHeroVideoPreview: React.FC<FrantHeroVideoPreviewProps> = ({
  variant,
  onOpen,
}) => {
  const isMobile = variant === 'mobile';

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Reproducir video explicativo de Frant ERP"
      className={`group w-full text-left rounded-2xl overflow-hidden border border-white/20 bg-[#1B1816]/90 backdrop-blur-md shadow-2xl cursor-pointer transition-all hover:border-white/40 p-0 block ${
        isMobile ? 'mt-2' : 'hero-float'
      }`}
    >
      <div className="relative aspect-video w-full overflow-hidden bg-black">
        <img
          src={LANDING_ASSETS.heroVideoPoster}
          alt="Vista previa del video explicativo de Frant ERP"
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/35" />

        <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 border border-white/15 text-[11px] font-mono font-semibold text-white">
            <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
            <span>Tu asistente 24/7 · 1:06</span>
          </span>
        </div>

        <div className="absolute inset-0 flex items-center justify-center">
          <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#D9381E] group-hover:bg-[#B82B14] border-2 border-white/90 text-white shadow-2xl flex items-center justify-center transition-transform duration-300 group-hover:scale-110">
            <svg
              className="w-6 h-6 sm:w-7 sm:h-7 ml-0.5"
              fill="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M8 5.14v14l11-7-11-7z" />
            </svg>
          </span>
        </div>
      </div>

      <div className="px-3.5 py-2.5 bg-[#161412]/95 border-t border-white/10 flex items-center justify-between gap-2 text-xs text-white font-semibold">
        <span className="truncate">
          {isMobile
            ? '▶ Ver en 1 min cómo funciona Frant'
            : '▶ Ver cómo Frant atiende, cobra y te reporta en 1 min'}
        </span>
        <span className="text-[#FF8C73] text-[11px] font-mono shrink-0 group-hover:translate-x-0.5 transition-transform">
          Abrir
        </span>
      </div>
    </button>
  );
};
