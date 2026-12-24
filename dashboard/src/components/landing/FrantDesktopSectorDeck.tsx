import React, { useState, useEffect } from 'react';
import { SECTOR_DECK_ITEMS } from './frantLandingData';

export const FrantDesktopSectorDeck: React.FC = () => {
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const [compactLaptop, setCompactLaptop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 1440 : false
  );

  useEffect(() => {
    const onResize = () => setCompactLaptop(window.innerWidth <= 1440);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const idleSpread = compactLaptop ? 235 : 275;
  const activeSideShift = compactLaptop ? 330 : 375;

  const idleOffsets = [
    { x: -idleSpread, y: 18, rot: -6, z: 10 },
    { x: 0, y: -12, rot: 0, z: 20 },
    { x: idleSpread, y: 18, rot: 6, z: 15 },
  ];

  return (
    <section
      id="para-tu-negocio"
      className="laptop-deck-section bg-[#E9E5DC] py-20 px-8 border-b border-[#E2DFD7] overflow-hidden"
    >
      <div className="max-w-7xl mx-auto space-y-8">
        <div className="flex items-end justify-between gap-6 reveal-up">
          <div className="space-y-2 max-w-2xl">
            <div className="font-mono text-sm font-bold uppercase tracking-widest text-[#D9381E]">
              PARA TU NEGOCIO
            </div>
            <h2 className="font-serif text-4xl xl:text-5xl leading-[1.08] text-[#161616] font-normal">
              Elige tu sector y mira cómo se adapta desde el primer día.
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-[#3F3D38] font-medium">
              {selectedCard === null
                ? 'Haz clic en cualquier carta para destacarla →'
                : 'Carta seleccionada al frente · haz clic en otra carta o pulsa Siguiente →'}
            </span>
            {selectedCard !== null && (
              <button
                type="button"
                onClick={() => setSelectedCard(null)}
                className="px-3.5 py-2 rounded-xl bg-white border border-[#E2DFD7] text-xs font-mono font-semibold text-[#161616] hover:border-[#161616] transition cursor-pointer"
              >
                Restablecer abanico
              </button>
            )}
          </div>
        </div>

        {/* Baraja interactiva de 3 cartas estilo Yu-Gi-Oh */}
        <div className="laptop-deck-stage relative h-[610px] w-full flex items-center justify-center">
          {SECTOR_DECK_ITEMS.map((item, idx) => {
            const isIdle = selectedCard === null;
            const isActive = selectedCard === idx;

            let widthPx = compactLaptop ? '290px' : '310px';
            let zIndex = idleOffsets[idx].z;
            let filter = 'none';
            let opacity = 1;
            let transform = `translate(-50%, -50%) translateX(${idleOffsets[idx].x}px) translateY(${idleOffsets[idx].y}px) rotate(${idleOffsets[idx].rot}deg) scale(1)`;
            let imgHeight = compactLaptop ? '190px' : '210px';

            if (!isIdle) {
              const leftIdx = (selectedCard + 2) % 3;
              if (isActive) {
                widthPx = compactLaptop ? '420px' : '450px';
                zIndex = 60;
                filter = 'none';
                opacity = 1;
                transform =
                  'translate(-50%, -50%) translateX(0px) translateY(-10px) rotate(0deg) scale(1.04)';
                imgHeight = compactLaptop ? '185px' : '200px';
              } else {
                const isLeft = idx === leftIdx;
                const xShift = isLeft ? -activeSideShift : activeSideShift;
                const rot = isLeft ? -9 : 9;
                widthPx = compactLaptop ? '265px' : '285px';
                zIndex = isLeft ? 20 : 25;
                filter = 'brightness(0.95)';
                opacity = 0.94;
                transform = `translate(-50%, -50%) translateX(${xShift}px) translateY(28px) rotate(${rot}deg) scale(0.9)`;
                imgHeight = compactLaptop ? '165px' : '185px';
              }
            }

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                aria-expanded={isActive}
                onClick={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('a') || target.closest('button')) return;
                  setSelectedCard(idx);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedCard(idx);
                  }
                }}
                style={{
                  width: widthPx,
                  zIndex,
                  filter,
                  opacity,
                  transform,
                }}
                className={`yugioh-card rounded-3xl bg-white shadow-2xl overflow-hidden flex flex-col cursor-pointer ${
                  isActive
                    ? 'border-2 border-[#D9381E] ring-4 ring-[#D9381E]/20'
                    : 'border-2 border-[#E2DFD7]'
                }`}
              >
                <div
                  className="relative overflow-hidden shrink-0 transition-all duration-500"
                  style={{ height: imgHeight }}
                >
                  <img
                    src={item.image}
                    alt={item.imageAlt}
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute top-4 left-4 px-3 py-1 rounded-full ${item.badgeBgClass} text-white font-mono text-xs font-bold`}
                  >
                    {item.badge}
                  </span>
                </div>

                <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <h3 className="font-serif text-2xl text-[#161616] leading-tight font-normal">
                      {item.title}
                    </h3>

                    {!isActive ? (
                      <p className="text-sm text-[#6B6862] leading-relaxed">{item.teaser}</p>
                    ) : (
                      <ul className="space-y-2.5 text-sm text-[#3F3D38] leading-relaxed pt-1 list-none p-0 m-0">
                        {item.bullets.map((bullet) => (
                          <li key={bullet} className="flex items-start gap-2">
                            <span className="text-[#15803D] font-bold shrink-0">✓</span>
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {!isActive ? (
                    <div className="pt-2 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCard(idx);
                        }}
                        className="font-mono text-xs font-bold text-[#D9381E] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                      >
                        Elegir carta →
                      </button>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-[#E2DFD7] flex items-center justify-between gap-3">
                      <a
                        href="#planes"
                        className="px-5 py-2.5 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-xs font-bold transition whitespace-nowrap no-underline"
                      >
                        Probar 14 días gratis
                      </a>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCard(((selectedCard ?? 0) + 1) % 3);
                        }}
                        className="px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap border-0"
                      >
                        <span>Siguiente</span>
                        <span>→</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
