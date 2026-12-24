import React, { useState } from 'react';
import { SECTOR_DECK_ITEMS } from '../../../../components/landing/frantLandingData';

export const MobileFrantSectorDeck: React.FC = () => {
  const [mSelected, setMSelected] = useState<number | null>(null);

  const idleFan = [
    { y: -78, x: -12, rot: -4, z: 10 },
    { y: 0, x: 0, rot: 0, z: 20 },
    { y: 78, x: 12, rot: 4, z: 30 },
  ];

  return (
    <section
      id="m-sectores"
      className="bg-[#E9E5DC] px-4 py-9 space-y-4 border-b border-[#E2DFD7] overflow-hidden"
    >
      <div className="space-y-1.5 m-reveal">
        <div className="font-mono text-[10px] uppercase tracking-widest text-[#D9381E] font-bold">
          PARA TU NEGOCIO
        </div>
        <h2 className="font-serif text-3xl leading-[1.08] text-[#161616] font-normal m-0">
          Elige tu sector y mira cómo se adapta desde el primer día.
        </h2>
        <div className="flex items-center justify-between pt-1">
          <p className="text-xs text-[#6B6862] m-0">
            {mSelected === null
              ? 'Toca una carta para destacarla ↓'
              : 'Toca otra carta detrás o Siguiente →'}
          </p>
          {mSelected !== null && (
            <button
              type="button"
              onClick={() => setMSelected(null)}
              className="text-[11px] font-mono text-[#161616] underline cursor-pointer bg-transparent border-0 p-0"
            >
              Apilar baraja
            </button>
          )}
        </div>
      </div>

      <div className="relative h-[560px] w-full">
        {SECTOR_DECK_ITEMS.map((item, idx) => {
          const isIdle = mSelected === null;
          const isActive = mSelected === idx;

          let widthPx = '305px';
          let zIndex = idleFan[idx].z;
          let opacity = 1;
          let transform = `translate(-50%, -50%) translateX(${idleFan[idx].x}px) translateY(${idleFan[idx].y}px) rotate(${idleFan[idx].rot}deg) scale(1)`;
          let imgHeight = '115px';

          if (!isIdle) {
            const topIdx = (mSelected + 2) % 3;
            if (isActive) {
              widthPx = '334px';
              zIndex = 50;
              opacity = 1;
              transform =
                'translate(-50%, -50%) translateX(0px) translateY(0px) rotate(0deg) scale(1.03)';
              imgHeight = '128px';
            } else {
              const isTop = idx === topIdx;
              widthPx = '290px';
              zIndex = isTop ? 15 : 20;
              opacity = 0.9;
              transform = `translate(-50%, -50%) translateX(${isTop ? -14 : 14}px) translateY(${isTop ? -135 : 135}px) rotate(${isTop ? -5 : 5}deg) scale(0.92)`;
              imgHeight = '105px';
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
                setMSelected(idx);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setMSelected(idx);
                }
              }}
              style={{
                width: widthPx,
                maxWidth: '92vw',
                zIndex,
                opacity,
                transform,
              }}
              className={`m-yu-card rounded-2xl bg-white shadow-xl overflow-hidden cursor-pointer ${
                isActive ? 'border-2 border-[#D9381E]' : 'border-2 border-[#E2DFD7]'
              }`}
            >
              <div
                className="overflow-hidden relative transition-all"
                style={{ height: imgHeight }}
              >
                <img src={item.image} alt={item.imageAlt} className="w-full h-full object-cover" />
                <span
                  className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full ${item.badgeBgClass} text-white font-mono text-[10px] font-bold`}
                >
                  {item.badge}
                </span>
              </div>

              <div className="p-4 space-y-2.5">
                <h3 className="font-serif text-xl text-[#161616] leading-tight m-0">
                  {item.title}
                </h3>

                {!isActive ? (
                  <>
                    <p className="text-xs text-[#6B6862] m-0">{item.mobileTeaser}</p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMSelected(idx);
                      }}
                      className="font-mono text-[11px] font-bold text-[#D9381E] bg-transparent border-0 p-0 cursor-pointer text-left"
                    >
                      Tocar carta →
                    </button>
                  </>
                ) : (
                  <>
                    <ul className="space-y-1.5 text-xs text-[#3F3D38] leading-snug list-none p-0 m-0">
                      {item.mobileBullets.map((bullet) => (
                        <li key={bullet}>
                          <span className="text-[#15803D] font-bold">✓</span> {bullet}
                        </li>
                      ))}
                    </ul>
                    <div className="pt-2 border-t border-[#E2DFD7] flex gap-2">
                      <a
                        href="#m-planes"
                        className="flex-1 py-2 rounded-lg bg-[#D9381E] text-white text-xs font-bold text-center no-underline"
                      >
                        Probar gratis
                      </a>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMSelected(((mSelected ?? 0) + 1) % 3);
                        }}
                        className="px-3 py-2 rounded-lg bg-[#161616] text-white text-xs font-bold cursor-pointer border-0"
                      >
                        Siguiente →
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
