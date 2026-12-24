import React, { useEffect } from 'react';
import { LANDING_ASSETS } from './frantLandingData';
import { trackMetaPixelEvent } from '../../utils/marketingTracking';

interface FrantHeroVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  plansAnchor: '#planes' | '#m-planes';
}

export const FrantHeroVideoModal: React.FC<FrantHeroVideoModalProps> = ({
  isOpen,
  onClose,
  plansAnchor,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    trackMetaPixelEvent('ViewContent', { content_name: 'hero_video_modal' });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleGoToPlans = () => {
    onClose();
    setTimeout(() => {
      const target = document.querySelector(plansAnchor);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.location.hash = plansAnchor;
      }
    }, 60);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Video explicativo de Frant ERP"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl rounded-3xl bg-[#161412] border border-white/15 shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar video"
          className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-black/70 hover:bg-black text-white border border-white/25 flex items-center justify-center text-base font-bold cursor-pointer transition"
        >
          ✕
        </button>

        <div className="bg-black w-full">
          <video
            className="w-full aspect-video block bg-black"
            controls
            autoPlay
            playsInline
            preload="none"
            poster={LANDING_ASSETS.heroVideoPoster}
            src={LANDING_ASSETS.heroVideo}
          />
        </div>

        <div className="px-4 sm:px-6 py-4 bg-[#1D1A18] border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-[#EDE9E0]">
            <strong className="text-white block sm:inline">Frant ERP todo en uno:</strong>{' '}
            <span>WhatsApp Meta + POS + Inventario + Facturación DIAN en 15 minutos.</span>
          </div>
          <button
            type="button"
            onClick={handleGoToPlans}
            className="px-5 py-2.5 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-xs sm:text-sm font-bold whitespace-nowrap border-0 cursor-pointer transition shadow-lg shrink-0"
          >
            Probar 14 días gratis →
          </button>
        </div>
      </div>
    </div>
  );
};
