import React, { useState, useEffect, useRef } from 'react';
import { LegalDocsModal, type LegalDocTab } from './LegalDocsModal';
import { FrantLogo } from './FrantLogo';
import { LANDING_ASSETS } from './landing/frantLandingData';
import { FrantDesktopHowItWorks } from './landing/FrantDesktopHowItWorks';
import { FrantDesktopSectorDeck } from './landing/FrantDesktopSectorDeck';
import { FrantDesktopPricingFaq } from './landing/FrantDesktopPricingFaq';
import { FrantHeroVideoModal } from './landing/FrantHeroVideoModal';
import { FrantHeroVideoPreview } from './landing/FrantHeroVideoPreview';
import {
  buildWhatsAppSalesUrl,
  captureAttributionParams,
  trackMetaPixelEvent,
} from '../utils/marketingTracking';
import { FrantBotMascot } from '../modulos/orquestadorModoRecorrido';
import './landing/frantLanding.css';

interface FrantLandingPageProps {
  onLoginClick: () => void;
  onOpenLearnClick?: () => void;
  onGoToDiazLab?: () => void;
}

export const FrantLandingPage: React.FC<FrantLandingPageProps> = ({
  onLoginClick,
  onOpenLearnClick,
}) => {
  const [isLegalModalOpen, setIsLegalModalOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalDocTab>('terminos');
  const [isHeroVideoOpen, setIsHeroVideoOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    captureAttributionParams();
  }, []);

  useEffect(() => {
    const container = rootRef.current;
    if (!container) return;
    const targets = container.querySelectorAll('.reveal-left, .reveal-right, .reveal-up');

    const revealVisible = () => {
      targets.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.96) {
          el.classList.add('is-visible');
        }
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
          }
        });
      },
      { threshold: 0.14 }
    );

    targets.forEach((el) => observer.observe(el));
    revealVisible();
    return () => observer.disconnect();
  }, []);

  const handleLoginNav = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    window.history.pushState({}, '', '/login');
    onLoginClick();
  };

  const handleLearnNav = (e: React.MouseEvent) => {
    e.preventDefault();
    if (onOpenLearnClick) {
      onOpenLearnClick();
    } else {
      window.history.pushState({}, '', '/aprende');
      window.location.reload();
    }
  };

  const handleOpenLegal = (tab: LegalDocTab) => {
    setLegalModalTab(tab);
    setIsLegalModalOpen(true);
  };

  return (
    <div
      ref={rootRef}
      className="frant-scope frant-desktop-root min-h-screen antialiased selection:bg-[#D9381E] selection:text-white"
    >
      {/* Accesibilidad: saltar directo al contenido principal */}
      <a href="#top" className="skip-to-content">
        Saltar al contenido principal
      </a>

      {/* 1.1. BARRA DE NAVEGACIÓN FIJA EN EL TOP */}
      <header className="navbar-fixed text-white">
        <div className="max-w-7xl mx-auto px-8 h-[70px] flex items-center justify-between gap-6">
          <a href="#top" className="flex items-center gap-3 shrink-0 no-underline">
            <FrantLogo variant="light" size={34} />
            <span className="font-serif text-2xl tracking-tight text-white leading-none">
              Frant
            </span>
          </a>

          <nav className="flex items-center gap-6 text-sm font-medium text-[#EDE9E0]">
            <a href="#como-funciona" className="hover:text-white transition-colors text-[#EDE9E0] no-underline">
              Cómo funciona
            </a>
            <a href="#para-tu-negocio" className="hover:text-white transition-colors text-[#EDE9E0] no-underline">
              Para tu negocio
            </a>
            <a href="#planes" className="hover:text-white transition-colors text-[#EDE9E0] no-underline">
              Planes
            </a>
            <a href="#preguntas" className="hover:text-white transition-colors text-[#EDE9E0] no-underline">
              Preguntas
            </a>
            <a
              href="/aprende"
              onClick={handleLearnNav}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors text-[#FF8C73] font-semibold no-underline"
            >
              <FrantBotMascot size={20} animateFloat={false} />
              <span>Aprende cómo</span>
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/login"
              onClick={handleLoginNav}
              className="px-4 py-2 rounded-xl text-sm font-semibold text-white hover:bg-white/10 transition no-underline"
            >
              Iniciar Sesión
            </a>
            <a
              href="#planes"
              className="px-5 py-2.5 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-sm font-semibold whitespace-nowrap transition shadow-lg no-underline"
            >
              Probar 14 días gratis
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="pt-[70px]">
        {/* 1.2. HERO FOTOGRÁFICO DE ALTO IMPACTO */}
        <section className="relative bg-[#141210] text-white overflow-hidden">
          <div className="absolute inset-0">
            <img
              src={LANDING_ASSETS.heroDesktop}
              alt="Dueño de comercio en Colombia tranquilo con su celular y punto de venta"
              className="w-full h-full object-cover object-center"
            />
            <div className="hero-grad-x absolute inset-0" />
            <div className="hero-grad-y absolute inset-0" />
          </div>

          <div className="laptop-hero-grid relative max-w-7xl mx-auto px-8 py-12 lg:py-14 min-h-[590px] grid grid-cols-12 gap-8 items-center">
            <div className="col-span-7 space-y-5 hero-enter-1">
              <div className="hero-pill-badge inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full text-xs xl:text-sm font-mono font-semibold tracking-wider">
                <span className="w-2 h-2 rounded-full bg-[#D9381E]" />
                <span>PARA ÓPTICAS, MODA, RESTAURANTES Y COMERCIOS EN COLOMBIA</span>
              </div>

              <h1 className="laptop-hero-title font-serif text-[3.15rem] xl:text-[3.75rem] leading-[1.03] tracking-tight text-white font-normal m-0">
                Tú concéntrate en vender.
                <span className="italic text-[#FF785A] block mt-1">
                  Tu WhatsApp, tu caja y tus facturas se atienden solos.
                </span>
              </h1>

              <p className="text-base xl:text-lg text-[#EDE9E0] leading-relaxed max-w-2xl m-0">
                Frant reúne en un solo lugar tu{' '}
                <strong className="text-white">WhatsApp inteligente</strong>, tu{' '}
                <strong className="text-white">caja registradora (POS)</strong>, tu{' '}
                <strong className="text-white">inventario</strong>, tu{' '}
                <strong className="text-white">Facturación Electrónica DIAN</strong> y el{' '}
                <strong className="text-white">control de tus empleados</strong>. Vende más, cobra
                rápido y pregúntale tus ventas desde el celular, sin saber nada de sistemas.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#planes"
                  className="px-7 py-3.5 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-sm font-bold whitespace-nowrap transition shadow-xl no-underline"
                >
                  Probar 14 días gratis
                </a>
                <a
                  href={buildWhatsAppSalesUrl(
                    'Hola, quiero ver un ejemplo en vivo de Frant ERP por WhatsApp'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackMetaPixelEvent('Lead', { content_name: 'hero_wa' })}
                  className="hero-btn-wa px-6 py-3.5 rounded-xl text-white text-sm font-semibold whitespace-nowrap transition no-underline"
                >
                  Ver ejemplo en WhatsApp
                </a>
              </div>

              <p className="text-sm font-medium text-[#DFDBD2] m-0">
                Fácil de aprender en 15 minutos · Módulo DIAN listo (packs anuales con certificado incl.) · Cancela en 1
                clic
              </p>

              <div className="pt-4 border-t border-white/20 grid grid-cols-4 gap-3 text-[13px] font-semibold text-white">
                <div className="flex items-center gap-1.5">
                  <span className="text-[#34D399] font-bold">✓</span>
                  <span>WhatsApp Oficial de Meta</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[#34D399] font-bold">✓</span>
                  <span>DIAN lista (certificado en pack)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[#34D399] font-bold">✓</span>
                  <span>Sin multas por vender más</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[#34D399] font-bold">✓</span>
                  <span>Soporte en Colombia</span>
                </div>
              </div>
            </div>

            <div className="col-span-5 self-end hero-enter-2 pb-2">
              <FrantHeroVideoPreview variant="desktop" onOpen={() => setIsHeroVideoOpen(true)} />
            </div>
          </div>
        </section>

        {/* 1.3. HISTORIA VISUAL: DOLOR -> ALIVIO -> COMPARATIVA */}
        <section className="pain-bg-section relative py-16 px-8 overflow-hidden border-b border-white/10">
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            <img
              src={LANDING_ASSETS.problemChaos}
              alt=""
              className="w-full h-full object-cover object-center pain-bg-img"
            />
            <div className="pain-bg-overlay absolute inset-0" />
          </div>

          <div className="relative max-w-7xl mx-auto grid grid-cols-12 gap-10 items-center">
            <div className="pain-text-glass rounded-3xl p-7 xl:p-8 col-span-6 space-y-5 text-left reveal-left shadow-2xl">
              <div className="pain-eyebrow-pill inline-block px-4 py-1.5 rounded-lg font-mono text-sm font-bold uppercase tracking-[0.14em]">
                POR QUÉ LOS PROGRAMAS TRADICIONALES TE FRENAN
              </div>
              <h2 className="font-serif text-4xl xl:text-[2.85rem] leading-[1.08] text-white font-normal m-0">
                Deja de pagar 3 programas distintos que no se hablan y te cobran más cada vez que
                vendes mejor.
              </h2>
              <p className="text-base xl:text-lg text-[#F4F1EA] leading-relaxed m-0">
                Muchos negocios terminan pagando un sistema para facturar, otro aparte para responder
                WhatsApp, otro para nómina y un Excel para cuadrar la caja — y aun así el dueño vive
                pegado al mostrador.
              </p>
            </div>

            <div className="col-span-6 reveal-right">
              <div className="rounded-3xl overflow-hidden border border-white/20 shadow-2xl relative aspect-[4/3] bg-[#120F0E]">
                <img
                  src={LANDING_ASSETS.problemChaos}
                  alt="Dueño agotado de noche cuadrando recibos y Excel en el mostrador"
                  className="w-full h-full object-cover"
                />
                <div className="caption-grad absolute inset-x-0 bottom-0 p-4 text-white text-sm font-medium">
                  10:30 p.m. cuadrando recibos, Excel y chats sin respuesta.
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-[#F6F4EE] py-16 px-8 border-b border-[#E2DFD7]">
          <div className="max-w-7xl mx-auto space-y-14">
            <div className="grid grid-cols-12 gap-10 items-center">
              <div className="col-span-6 reveal-left">
                <div className="rounded-3xl overflow-hidden border border-[#E2DFD7] shadow-xl relative aspect-[4/3] bg-[#161616]">
                  <img
                    src={LANDING_ASSETS.solutionRelaxed}
                    alt="El mismo dueño relajado en una terraza mirando su negocio en el celular"
                    className="w-full h-full object-cover"
                  />
                  <div className="caption-grad absolute inset-x-0 bottom-0 p-4 text-white text-sm font-medium">
                    Con Frant: supervisando ventas y cierres desde tu celular en minutos.
                  </div>
                </div>
              </div>

              <div className="col-span-6 space-y-4 text-right reveal-right">
                <div className="relief-eyebrow-pill inline-block px-4 py-1.5 rounded-lg font-mono text-sm font-bold uppercase tracking-[0.14em]">
                  EL ALIVIO DE TENER TODO CONECTADO
                </div>
                <h2 className="font-serif text-4xl xl:text-[2.85rem] leading-[1.08] text-[#161616] font-normal m-0">
                  Cierra tu local tranquilo sabiendo que tu WhatsApp sigue vendiendo y tu caja ya
                  cuadró sola.
                </h2>
                <p className="text-base xl:text-lg text-[#2F2D29] leading-relaxed m-0">
                  Con Frant ERP unificas mostrador, inventario real, Facturación Electrónica DIAN y
                  WhatsApp oficial en un solo lugar: sin digitar dos veces, sin multas por crecer y
                  recuperando tus noches con la tranquilidad de tener todo en tu celular.
                </p>
              </div>
            </div>

            <div className="max-w-5xl mx-auto pt-2 reveal-up">
              <div className="grid grid-cols-2 gap-6 items-stretch">
                <div className="rounded-3xl bg-[#FAF8F3] border border-[#E2DFD7] p-7 flex flex-col justify-between space-y-6">
                  <div className="space-y-4">
                    <div className="font-mono text-sm font-bold uppercase tracking-wider text-[#4E4B46]">
                      El costo oculto hoy en Colombia
                    </div>
                    <h3 className="text-2xl font-bold text-[#161616] m-0">
                      Lo que terminas pagando por separado
                    </h3>
                    <ul className="space-y-3 text-base text-[#2F2D29] leading-relaxed list-none p-0 m-0">
                      <li className="flex items-start gap-2.5">
                        <span className="text-[#D9381E] font-bold shrink-0">✕</span>
                        <span>
                          Software POS + Contabilidad + Nómina tradicional (
                          <strong>~$420.000 – $530.000/mes</strong>) que además te limita a{' '}
                          <strong>2 o 3 usuarios</strong> y te obliga a subir de plan si vendes más
                          del tope mensual.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="text-[#D9381E] font-bold shrink-0">✕</span>
                        <span>
                          Herramienta o CRM externo para responder WhatsApp (
                          <strong>~$210.000 – $340.000/mes</strong>) que{' '}
                          <strong>no conoce tu inventario real</strong> ni sabe si pagaron.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="text-[#D9381E] font-bold shrink-0">✕</span>
                        <span>
                          Cuadrar inventario, gastos, domicilios y turnos del personal a mano en
                          cuadernos o Excel.
                        </span>
                      </li>
                    </ul>
                  </div>
                  <div className="pt-4 border-t border-[#E2DFD7]">
                    <div className="text-sm font-medium text-[#4E4B46]">
                      Total estimado por separado:
                    </div>
                    <div className="font-mono text-2xl font-bold text-[#161616] tabular-nums mt-0.5">
                      $630.000 a $870.000 COP/mes
                    </div>
                    <div className="text-sm text-[#4E4B46] mt-1">
                      (sin contar el tiempo perdido digitando dos veces).
                    </div>
                  </div>
                </div>

                <div className="rounded-3xl bg-white border-2 border-[#D9381E] p-7 flex flex-col justify-between space-y-6 shadow-lg">
                  <div className="space-y-4">
                    <div className="inline-block px-3.5 py-1 rounded-md bg-[#D9381E]/10 text-[#D9381E] font-mono text-sm font-bold uppercase tracking-wider">
                      Sistema unificado
                    </div>
                    <h3 className="text-2xl font-bold text-[#161616] m-0">
                      Todo conectado en Frant ERP
                    </h3>
                    <ul className="space-y-3 text-base text-[#2F2D29] leading-relaxed list-none p-0 m-0">
                      <li className="flex items-start gap-2.5">
                        <span className="text-[#15803D] font-bold shrink-0">✓</span>
                        <span>
                          Caja POS, inventario, módulo DIAN listo (packs anuales desde $189k/año con certificado incluido),
                          WhatsApp oficial que vende con tu stock real, control de empleados y
                          domicilios en una sola pantalla sencilla.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="text-[#15803D] font-bold shrink-0">✓</span>
                        <span>
                          <strong>Sin topes ni castigos por facturar más al mes.</strong>
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="text-[#15803D] font-bold shrink-0">✓</span>
                        <span>
                          <strong>Usuarios ilimitados</strong> desde el plan Crecimiento y{' '}
                          <strong>1 usuario gratis para tu contador</strong> en todos los planes.
                        </span>
                      </li>
                    </ul>
                  </div>
                  <div className="pt-4 border-t border-[#E2DFD7] flex items-end justify-between gap-4">
                    <div>
                      <div className="text-xs text-[#6B6862]">Inversión todo en uno:</div>
                      <div className="font-mono text-2xl font-bold text-[#D9381E] tabular-nums mt-0.5">
                        Desde $129.000 COP/mes
                      </div>
                      <div className="text-xs text-[#6B6862] mt-1">
                        14 días gratis · paquetes DIAN anuales aparte solo si emites ante la DIAN.
                      </div>
                    </div>
                    <a
                      href="#planes"
                      className="px-5 py-3 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-sm font-bold whitespace-nowrap transition no-underline"
                    >
                      Ver planes →
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 1.4. LOS 4 FLUJOS */}
        <FrantDesktopHowItWorks />

        {/* 1.5. BARAJA YU-GI-OH DE 3 CARTAS */}
        <FrantDesktopSectorDeck />

        {/* 1.6 PRECIOS V3.1 + 1.7 FAQ + 1.8 CIERRE + FOOTER */}
        <FrantDesktopPricingFaq
          onLoginClick={onLoginClick}
          onOpenLegal={handleOpenLegal}
        />
      </main>

      <LegalDocsModal
        isOpen={isLegalModalOpen}
        onClose={() => setIsLegalModalOpen(false)}
        initialTab={legalModalTab}
      />

      <FrantHeroVideoModal
        isOpen={isHeroVideoOpen}
        onClose={() => setIsHeroVideoOpen(false)}
        plansAnchor="#planes"
      />
    </div>
  );
};
