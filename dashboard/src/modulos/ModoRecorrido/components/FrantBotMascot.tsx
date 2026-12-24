import React, { useEffect, useState } from 'react';

export type MascotMood = 'idle' | 'talking' | 'happy' | 'hint' | 'celebrating';

interface FrantBotMascotProps {
  isSpeaking?: boolean;
  mood?: MascotMood;
  size?: number;
  animateFloat?: boolean;
  className?: string;
}

/**
 * Mascota oficial de Frant ERP (FrantBot):
 * 4 estados animados SVG (Idle con parpadeo, Hablando boca móvil, Celebrando victoria y Pista ámbar).
 */
export const FrantBotMascot: React.FC<FrantBotMascotProps> = ({
  isSpeaking = false,
  mood = 'idle',
  size = 64,
  animateFloat = true,
  className = '',
}) => {
  const [mouthFrame, setMouthFrame] = useState<0 | 1 | 2>(0);
  const [isBlinking, setIsBlinking] = useState(false);

  useEffect(() => {
    if (!isSpeaking) {
      setMouthFrame(0);
      return;
    }
    const id = window.setInterval(() => {
      setMouthFrame((prev) => ((prev + 1) % 3) as 0 | 1 | 2);
    }, 95);
    return () => window.clearInterval(id);
  }, [isSpeaking]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setIsBlinking(true);
      window.setTimeout(() => setIsBlinking(false), 140);
    }, 3400);
    return () => window.clearInterval(id);
  }, []);

  const isCelebrating = mood === 'celebrating' || mood === 'happy';
  const isHint = mood === 'hint';
  const eyeColor = isHint ? '#FDE047' : '#34D399';
  const antennaColor = isCelebrating
    ? '#F59E0B'
    : isSpeaking || isHint
      ? '#D9381E'
      : '#10B981';

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${
        animateFloat ? 'frant-mascot-float' : ''
      } ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {isCelebrating && (
        <span className="absolute -top-1 -right-1 text-[#F59E0B] text-sm font-black animate-bounce leading-none">
          ✦
        </span>
      )}
      <svg viewBox="0 0 80 80" className="w-full h-full drop-shadow-sm">
        {/* Antena superior */}
        <line x1="40" y1="7" x2="40" y2="17" stroke="#161616" strokeWidth="3.5" strokeLinecap="round" />
        <circle
          cx="40"
          cy="7"
          r="5"
          fill={antennaColor}
          stroke="#161616"
          strokeWidth="2.5"
        />

        {/* Orejas / audífonos laterales */}
        <rect x="6" y="33" width="8" height="18" rx="4" fill="#D9381E" stroke="#161616" strokeWidth="2.5" />
        <rect x="66" y="33" width="8" height="18" rx="4" fill="#D9381E" stroke="#161616" strokeWidth="2.5" />

        {/* Cabeza del robot (Wabi-Sabi Cream + Ink border) */}
        <rect x="13" y="17" width="54" height="50" rx="16" fill="#FAF8F3" stroke="#161616" strokeWidth="3.5" />

        {/* Visor oscuro superior para los ojos */}
        <rect x="20" y="24" width="40" height="20" rx="9" fill="#161616" />

        {/* Ojos expresivos */}
        {isCelebrating ? (
          <>
            <path d="M26 35 Q30 29 34 35" fill="none" stroke="#34D399" strokeWidth="3" strokeLinecap="round" />
            <path d="M46 35 Q50 29 54 35" fill="none" stroke="#34D399" strokeWidth="3" strokeLinecap="round" />
          </>
        ) : isBlinking ? (
          <>
            <line x1="26" y1="34" x2="34" y2="34" stroke="#FAF8F3" strokeWidth="2.8" strokeLinecap="round" />
            <line x1="46" y1="34" x2="54" y2="34" stroke="#FAF8F3" strokeWidth="2.8" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="30" cy="34" r="4" fill={eyeColor} />
            <circle cx="50" cy="34" r="4" fill={eyeColor} />
            <circle cx="31.5" cy="32.5" r="1.4" fill="#FFFFFF" />
            <circle cx="51.5" cy="32.5" r="1.4" fill="#FFFFFF" />
          </>
        )}

        {/* Mejillas cálidas cuando celebra */}
        {isCelebrating && (
          <>
            <circle cx="22" cy="50" r="3.2" fill="#FF8C73" opacity="0.7" />
            <circle cx="58" cy="50" r="3.2" fill="#FF8C73" opacity="0.7" />
          </>
        )}

        {/* Boca animada hablando vs reposo/celebrando/pista */}
        {isSpeaking ? (
          mouthFrame === 1 ? (
            <ellipse cx="40" cy="54" rx="8" ry="5" fill="#D9381E" stroke="#161616" strokeWidth="2.2" />
          ) : mouthFrame === 2 ? (
            <rect x="33" y="51" width="14" height="5" rx="2.5" fill="#161616" />
          ) : (
            <ellipse cx="40" cy="54" rx="5.5" ry="3.5" fill="#D9381E" stroke="#161616" strokeWidth="2" />
          )
        ) : isCelebrating ? (
          <path d="M31 51 Q40 60 49 51 Z" fill="#D9381E" stroke="#161616" strokeWidth="2.2" />
        ) : isHint ? (
          <circle cx="40" cy="54" r="3.5" fill="#161616" />
        ) : (
          <path d="M32 52 Q40 58 48 52" fill="none" stroke="#161616" strokeWidth="3" strokeLinecap="round" />
        )}
      </svg>
    </div>
  );
};
