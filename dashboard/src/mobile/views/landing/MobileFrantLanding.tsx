import React, { useState, useEffect, useRef } from 'react';
import { FrantLogo } from '../../../components/FrantLogo';
import { LegalDocsModal, type LegalDocTab } from '../../../components/LegalDocsModal';
import { LANDING_ASSETS, FRANT_FAQS } from '../../../components/landing/frantLandingData';
import { FrantHeroVideoModal } from '../../../components/landing/FrantHeroVideoModal';
import { FrantHeroVideoPreview } from '../../../components/landing/FrantHeroVideoPreview';
import { MobileFrantSectorDeck } from './components/MobileFrantSectorDeck';
import { MobileFrantPricing } from './components/MobileFrantPricing';
import {
  buildWhatsAppSalesUrl,
  captureAttributionParams,
  openCookiePreferencesModal,
  trackMetaPixelEvent,
  SUPPORT_EMAIL,
  WHATSAPP_SALES_DISPLAY,
} from '../../../utils/marketingTracking';
import { PwaInstallButton } from '../../components/PwaInstallButton';
import { FrantBotMascot } from '../../../modulos/orquestadorModoRecorrido';
import '../../../components/landing/frantLanding.css';

interface MobileFrantLandingProps {
  onLoginClick: () => void;
  onOpenLearnClick?: () => void;
  onGoToDiazLab?: () => void;
}

export const MobileFrantLanding: React.FC<MobileFrantLandingProps> = ({
  onLoginClick,
  onOpenLearnClick,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isLegalOpen, setIsLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalDocTab>('terminos');
  const [isHeroVideoOpen, setIsHeroVideoOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    captureAttributionParams();
  }, []);

  useEffect(() => {
    const container = rootRef.current;
    if (!container) return;
    const targets = container.querySelectorAll('.m-reveal');

    const revealVisible = () => {
      targets.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.96) {
          el.classList.add('in-view');
        }
      });
    };

    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) e.target.classList.add('in-view');
        });
      },
      { threshold: 0.12 }
    );
    targets.forEach((el) => obs.observe(el));
    revealVisible();
    return () => obs.disconnect();
  }, []);

  const handleLoginNav = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    setMenuOpen(false);
    window.history.pushState({}, '', '/login');
    onLoginClick();
  };

  const handleLearnNav = (e: React.MouseEvent) => {
    e.preventDefault();
    setMenuOpen(false);
    if (onOpenLearnClick) {
      onOpenLearnClick();
    } else {
      window.history.pushState({}, '', '/aprende');
      window.location.reload();
    }
  };

  const handleOpenLegal = (tab: LegalDocTab) => {
    setLegalTab(tab);
    setIsLegalOpen(true);
  };

  return (
    <div
      ref={rootRef}
      className="frant-scope frant-mobile-root min-h-screen w-full antialiased"
    >
      <a href="#m-top" className="skip-to-content">
        Saltar al contenido principal
      </a>

      {/* 1.1. HEADER MÓVIL FIJO COMPACTO */}
      <header className="m-navbar-sticky px-4 h-14 flex items-center justify-between gap-2 text-white">
        <a href="#m-top" className="flex items-center gap-2 shrink-0 no-underline">
          <FrantLogo variant="light" size={28} />
          <span className="font-serif text-xl text-white">Frant</span>
        </a>

        <div className="flex items-center gap-2">
          <a
            href="/login"
            onClick={handleLoginNav}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#EDE9E0] no-underline"
          >
            Entrar
          </a>
          <a
            href="#m-planes"
            className="px-3 py-1.5 rounded-lg bg-[#D9381E] text-white text-xs font-bold whitespace-nowrap no-underline"
          >
            14 días gratis
          </a>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Menú"
            className="p-1.5 rounded-lg border border-white/20 text-white cursor-pointer bg-transparent"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>
      </header>

      {/* Menú Rápido Móvil */}
      {menuOpen && (
        <div className="bg-[#1D1A18] text-white px-4 py-3 border-b border-white/10 space-y-2 text-xs font-medium sticky top-14 z-50">
          <a
            href="#m-como-funciona"
            onClick={() => setMenuOpen(false)}
            className="block py-1.5 text-white no-underline"
          >
            Cómo funciona
          </a>
          <a
            href="#m-sectores"
            onClick={() => setMenuOpen(false)}
            className="block py-1.5 text-white no-underline"
          >
            Para tu negocio
          </a>
          <a
            href="#m-planes"
            onClick={() => setMenuOpen(false)}
            className="block py-1.5 text-white no-underline"
          >
            Planes
          </a>
          <a
            href="#m-faq"
            onClick={() => setMenuOpen(false)}
            className="block py-1.5 text-white no-underline"
          >
            Preguntas
          </a>
          <a
            href="/aprende"
            onClick={handleLearnNav}
            className="flex items-center gap-2 py-1.5 text-[#34D399] font-bold no-underline"
          >
            <FrantBotMascot size={20} animateFloat={false} />
            <span>Aprende cómo (Tutorial) →</span>
          </a>
          <a
            href="/login"
            onClick={handleLoginNav}
            className="block py-1.5 text-[#FF8C73] font-bold no-underline"
          >
            Iniciar Sesión (/login) →
          </a>
        </div>
      )}

      {/* 1.2. HERO VERTICAL NATIVO */}
      <section id="m-top" className="relative bg-[#141210] text-white">
        <div className="relative h-[430px] overflow-hidden">
          <img
            src={LANDING_ASSETS.heroMobile}
            alt="Dueña colombiana tranquila con celular en su tienda"
            className="w-full h-full object-cover object-top"
          />
          <div className="m-hero-grad absolute inset-0" />
          <div className="absolute top-3 left-3 right-3 flex justify-center">
            <span className="m-hero-pill px-3 py-1 rounded-full font-mono text-[11px] font-semibold text-white tracking-wide text-center">
              PARA ÓPTICAS, MODA, RESTAURANTES Y COMERCIOS EN COLOMBIA
            </span>
          </div>
        </div>

        <div className="px-4 pb-8 -mt-20 relative z-10 space-y-4">
          <h1 className="font-serif text-[2.15rem] leading-[1.06] text-white font-normal m-0">
            Tú concéntrate en vender.
            <span className="italic text-[#FF785A] block mt-0.5">
              Tu WhatsApp, tu caja y tus facturas se atienden solos.
            </span>
          </h1>

          <p className="text-sm text-[#EDE9E0] leading-relaxed m-0">
            Frant reúne en un solo lugar tu{' '}
            <strong className="text-white">WhatsApp inteligente</strong>, tu{' '}
            <strong className="text-white">caja registradora (POS)</strong>, tu{' '}
            <strong className="text-white">inventario</strong>, tu{' '}
            <strong className="text-white">Facturación Electrónica DIAN</strong> y el{' '}
            <strong className="text-white">control de tus empleados</strong>.
          </p>

          <div className="space-y-2.5 pt-1">
            <a
              href="#m-planes"
              className="block w-full py-3.5 rounded-xl bg-[#D9381E] text-white text-sm font-bold text-center shadow-lg no-underline"
            >
              Probar 14 días gratis
            </a>
            <a
              href={buildWhatsAppSalesUrl(
                'Hola, quiero ver un ejemplo en vivo de Frant ERP por WhatsApp'
              )}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackMetaPixelEvent('Lead', { content_name: 'mobile_hero_wa' })}
              className="m-hero-wa-btn block w-full py-3.5 rounded-xl text-white text-sm font-semibold text-center no-underline"
            >
              Ver ejemplo en WhatsApp
            </a>
            <PwaInstallButton variant="hero-mobile" />
          </div>

          <p className="text-xs text-[#D6D2C9] text-center leading-snug m-0">
            Fácil de aprender en 15 minutos · Módulo DIAN listo (packs con certificado incl.) · Cancela en 1 clic
          </p>

          <div className="pt-3 border-t border-white/20 grid grid-cols-2 gap-2.5 text-xs font-medium text-white">
            <div>
              <span className="text-[#34D399] font-bold">✓</span> WhatsApp Oficial Meta
            </div>
            <div>
              <span className="text-[#34D399] font-bold">✓</span> DIAN lista (cert. en pack)
            </div>
            <div>
              <span className="text-[#34D399] font-bold">✓</span> Sin multas por vender más
            </div>
            <div>
              <span className="text-[#34D399] font-bold">✓</span> Soporte en Colombia
            </div>
          </div>

          <FrantHeroVideoPreview variant="mobile" onOpen={() => setIsHeroVideoOpen(true)} />
        </div>
      </section>

      {/* 1.3. HISTORIA VERTICAL: DOLOR -> ALIVIO -> COMPARATIVA */}
      <section className="m-pain-section relative px-4 py-8 overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <img
            src={LANDING_ASSETS.problemChaos}
            alt=""
            className="w-full h-full object-cover m-pain-bg-img"
          />
          <div className="m-pain-overlay absolute inset-0" />
        </div>
        <div className="relative space-y-4 m-reveal">
          <div className="m-pain-text-glass rounded-2xl p-5 space-y-2.5 text-left shadow-xl">
            <div className="m-pain-pill inline-block px-3 py-1 rounded-md font-mono text-[11px] uppercase tracking-wider font-bold">
              POR QUÉ LOS PROGRAMAS TRADICIONALES TE FRENAN
            </div>
            <h2 className="font-serif text-3xl leading-[1.08] text-white font-normal m-0">
              Deja de pagar 3 programas distintos que no se hablan y te cobran más cada vez que
              vendes mejor.
            </h2>
            <p className="text-sm text-[#F4F1EA] leading-relaxed m-0">
              Muchos negocios terminan pagando un sistema para facturar, otro aparte para responder
              WhatsApp, otro para nómina y un Excel para cuadrar la caja — y aun así el dueño vive
              pegado al mostrador.
            </p>
          </div>
          <div className="relative rounded-2xl overflow-hidden border border-white/20 aspect-[4/3] bg-[#161616] shadow-md">
            <img
              src={LANDING_ASSETS.problemChaos}
              alt="Dueño estresado de noche cuadrando recibos y Excel"
              className="w-full h-full object-cover"
            />
            <div className="m-caption-grad absolute inset-x-0 bottom-0 p-3 text-white text-xs font-medium">
              10:30 p.m. cuadrando recibos, Excel y chats sin respuesta.
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#F6F4EE] px-4 py-8 space-y-8 border-b border-[#E2DFD7]">
        <div className="space-y-4 m-reveal">
          <div className="relative rounded-2xl overflow-hidden border border-[#E2DFD7] aspect-[4/3] bg-[#161616] shadow-md">
            <img
              src={LANDING_ASSETS.solutionRelaxed}
              alt="El mismo dueño relajado en una terraza mirando su negocio en el celular"
              className="w-full h-full object-cover"
            />
            <div className="m-caption-grad absolute inset-x-0 bottom-0 p-3 text-white text-xs font-medium">
              Con Frant: supervisando ventas y cierres desde tu celular en minutos.
            </div>
          </div>
          <div className="space-y-2.5 text-right">
            <div className="m-relief-pill inline-block px-3 py-1 rounded-md font-mono text-[11px] uppercase tracking-wider font-bold">
              EL ALIVIO DE TENER TODO CONECTADO
            </div>
            <h2 className="font-serif text-3xl leading-[1.08] text-[#161616] font-normal m-0">
              Cierra tu local tranquilo sabiendo que tu WhatsApp sigue vendiendo y tu caja ya cuadró
              sola.
            </h2>
            <p className="text-sm text-[#2F2D29] leading-relaxed m-0">
              Con Frant ERP unificas mostrador, inventario real, Facturación DIAN y WhatsApp oficial
              en un solo lugar, recuperando tus noches.
            </p>
          </div>
        </div>

        <div className="space-y-3.5 pt-2 m-reveal">
          <div className="rounded-2xl bg-[#FAF8F3] border border-[#E2DFD7] p-4 space-y-3">
            <div className="font-bold text-sm text-[#161616]">
              Lo que terminas pagando por separado
            </div>
            <ul className="space-y-2 text-xs text-[#3F3D38] list-none p-0 m-0">
              <li>
                ✕ Software POS + Contabilidad + Nómina (<strong>~$420k – $530k/mes</strong>) con
                límite de 2–3 usuarios y topes de venta.
              </li>
              <li>
                ✕ CRM externo para WhatsApp (<strong>~$210k – $340k/mes</strong>) sin inventario
                real.
              </li>
              <li>✕ Cuadrar inventario, gastos y turnos en cuadernos o Excel.</li>
            </ul>
            <div className="pt-2 border-t border-[#E2DFD7] flex items-center justify-between">
              <span className="text-xs text-[#6B6862]">Total estimado:</span>
              <strong className="font-mono text-sm text-[#161616]">$630k a $870k/mes</strong>
            </div>
          </div>

          <div className="rounded-2xl bg-white border-2 border-[#D9381E] p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm text-[#161616]">Todo conectado en Frant ERP</div>
              <span className="px-2 py-0.5 rounded bg-[#D9381E]/10 text-[#D9381E] font-mono text-[10px] font-bold">
                TODO EN UNO
              </span>
            </div>
            <ul className="space-y-2 text-xs text-[#3F3D38] list-none p-0 m-0">
              <li>
                ✓ POS, inventario, módulo DIAN listo (packs anuales desde $189k con cert. incl.), WhatsApp IA con stock real, empleados y
                domicilios.
              </li>
              <li>
                ✓ <strong>Sin topes ni castigos</strong> por facturar más al mes.
              </li>
              <li>
                ✓ <strong>Usuarios ilimitados</strong> desde Crecimiento +{' '}
                <strong>1 contador gratis</strong>.
              </li>
            </ul>
            <div className="pt-2 border-t border-[#E2DFD7] flex items-center justify-between">
              <span className="text-xs text-[#6B6862]">Inversión desde:</span>
              <strong className="font-mono text-sm text-[#D9381E]">$129.000 COP/mes</strong>
            </div>
          </div>
        </div>
      </section>

      {/* 1.4. LOS 4 FLUJOS MÓVIL */}
      <section id="m-como-funciona" className="bg-[#FAF8F3] px-4 py-8 space-y-5 border-b border-[#E2DFD7]">
        <div className="space-y-3 m-reveal">
          <div className="space-y-1.5">
            <div className="font-mono text-[11px] uppercase tracking-widest text-[#D9381E] font-bold">
              DISEÑADO PARA DUEÑOS SIN TIEMPO
            </div>
            <h2 className="font-serif text-3xl leading-[1.08] text-[#161616] font-normal m-0">
              Potente por dentro,{' '}
              <span className="italic text-[#D9381E]">facilísimo de manejar por fuera.</span>
            </h2>
            <p className="text-sm text-[#2F2D29] leading-relaxed m-0">
              No necesitas un ingeniero para operarlo. Cualquier vendedor aprende en 15 minutos y tú
              supervisas todo desde tu WhatsApp.
            </p>
          </div>
          <div className="relative rounded-2xl overflow-hidden border border-[#E2DFD7] aspect-[16/10] bg-[#161616] shadow-md">
            <img
              src={LANDING_ASSETS.easy15Min}
              alt="Vendedor atendiendo y cobrando con tranquilidad en tablet POS minimalista"
              className="w-full h-full object-cover object-center"
            />
            <div className="m-caption-grad absolute inset-x-0 bottom-0 p-3 text-white text-xs font-medium">
              Cualquier vendedor aprende a cobrar en 15 minutos, sin complicaciones.
            </div>
          </div>
        </div>

        <article className="bg-white border border-[#E2DFD7] rounded-2xl p-4 space-y-3 shadow-sm m-reveal">
          <div className="font-mono text-[10px] font-bold text-[#D9381E]">01 · VENTAS 24/7</div>
          <h3 className="font-serif text-2xl text-[#161616] leading-tight m-0">
            Tu WhatsApp atiende y vende 24/7
          </h3>
          <div className="rounded-xl overflow-hidden border border-[#D4CFC4]">
            <div className="bg-[#075E54] text-white px-3 py-2 text-[11px] font-bold flex justify-between">
              <span>Tu Negocio · Frant IA ✓</span>
              <span className="font-mono text-[10px]">Stock vivo</span>
            </div>
            <div className="bg-[#EFEAE2] p-3 space-y-2 text-[11px]">
              <div className="bg-white rounded-xl rounded-tl-none p-2.5 shadow-sm max-w-[88%]">
                &quot;Hola, ¿tienen montura negra Ray-Ban disponible y cuánto vale?&quot;
              </div>
              <div className="bg-[#D9FDD3] rounded-xl rounded-tr-none p-2.5 shadow-sm ml-auto max-w-[90%] space-y-1">
                <div className="text-[10px] font-mono font-bold text-[#15803D]">
                  ✓ 4 uds en sede principal
                </div>
                <div>
                  &quot;Sí tenemos a <strong>$280.000</strong>. ¿Te separo una o te envío el link
                  de pago?&quot;
                </div>
              </div>
            </div>
          </div>
          <p className="text-xs text-[#3F3D38] leading-relaxed m-0">
            Responde precios, consulta unidades reales en bodega, agenda citas y envía enlaces de
            pago al instante. Y si prefieres atender tú a un cliente VIP, tomas el control con un
            toque.
          </p>
        </article>

        <article className="bg-[#161616] text-white rounded-2xl p-4 space-y-3 shadow-md m-reveal">
          <div className="font-mono text-[10px] font-bold text-[#FF785A]">02 · CAJA Y DIAN</div>
          <h3 className="font-serif text-2xl text-white leading-tight m-0">
            Cobras en local y la factura sale sola
          </h3>
          <div className="rounded-xl bg-white text-[#161616] p-3.5 space-y-2.5 text-[11px]">
            <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
              <span className="font-bold">Factura #FE-1084</span>
              <span className="m-dian-pill px-2 py-0.5 rounded-full font-mono font-bold text-[10px]">
                DIAN OK
              </span>
            </div>
            <div className="text-[#6B6862]">
              De: <span className="font-mono text-[#161616]">facturacion@tucomercio.com</span>
            </div>
            <div className="flex justify-between font-bold text-xs bg-[#FAF8F3] p-2 rounded-lg border border-[#E2DFD7]">
              <span>Total pagado</span>
              <span className="font-mono text-[#D9381E]">$480.000 COP</span>
            </div>
            <div className="flex justify-between items-center text-[10px]">
              <span className="font-mono font-semibold">📄 FE-1084-DIAN.pdf</span>
              <span className="text-[#15803D] font-semibold">✓ Copiada a WhatsApp</span>
            </div>
          </div>
          <p className="text-xs text-[#EDE9E0] leading-relaxed m-0">
            En 3 clics registras la venta, envías la factura electrónica a la DIAN (sin pagar
            certificado aparte) y le llega el PDF automático al WhatsApp y correo de tu comprador.
          </p>
        </article>

        <article className="bg-white border border-[#E2DFD7] rounded-2xl p-4 space-y-3 shadow-sm m-reveal">
          <div className="font-mono text-[10px] font-bold text-[#D9381E]">03 · MODO DUEÑO</div>
          <h3 className="font-serif text-2xl text-[#161616] leading-tight m-0">
            Tu negocio en tu bolsillo
          </h3>
          <div className="rounded-xl overflow-hidden border border-[#D4CFC4]">
            <div className="bg-[#075E54] text-white px-3 py-2 text-[11px] font-bold flex justify-between items-center">
              <span>Frant · Tu Asistente ✓</span>
              <span className="font-mono text-[10px] text-white/80">En línea</span>
            </div>
            <div className="bg-[#EFEAE2] p-3 space-y-2 text-[11px]">
              <div className="bg-[#D9FDD3] rounded-xl rounded-tr-none p-2 ml-auto max-w-[85%]">
                <div>¿Cuánto vendí hoy?</div>
                <div className="text-[9px] text-[#53BDEB] font-bold text-right">
                  <span className="text-[#6B6862] font-normal">9:15 p. m.</span> ✓✓
                </div>
              </div>
              <div className="bg-white rounded-xl rounded-tl-none p-2.5 max-w-[92%] space-y-1 shadow-sm leading-relaxed">
                <div className="font-bold">📊 Cierre automático de hoy:</div>
                <div>
                  • Ventas: <strong>$3.450.000</strong> (14 facturas)
                  <br />• Caja: $1.280.000 · Transfer: $2.170.000
                  <br />• Cartera: $640.000 · 2 pedidos en ruta
                </div>
                <div className="text-[9px] text-[#6B6862] text-right">9:15 p. m.</div>
              </div>
            </div>
          </div>
          <p className="text-sm text-[#3F3D38] leading-relaxed m-0">
            Pregúntale por WhatsApp <em>&quot;¿Cuánto vendí hoy?&quot;</em> o{' '}
            <em>&quot;¿Cuánto me deben en cartera?&quot;</em> y recibe cada noche el resumen
            automático sin abrir el ERP.
          </p>
        </article>

        <article className="bg-white border border-[#E2DFD7] rounded-2xl p-4 space-y-3 shadow-sm m-reveal">
          <div className="font-mono text-[10px] font-bold text-[#D9381E]">
            04 · EQUIPO Y DOMICILIOS
          </div>
          <h3 className="font-serif text-2xl text-[#161616] leading-tight m-0">
            Tu equipo y tus domicilios en orden
          </h3>
          <div className="rounded-xl overflow-hidden border border-[#E2DFD7] bg-[#FAF8F3]">
            <div className="bg-[#161616] text-white px-3 py-2 text-[11px] flex justify-between items-center">
              <span>
                <strong>Alerta Repartidor:</strong> 3 entregas hoy
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[#D9381E] font-mono text-[10px]">
                En ruta
              </span>
            </div>
            <div className="h-32 bg-[#EAE6DC] relative">
              <svg viewBox="0 0 340 130" className="w-full h-full block" aria-hidden="true">
                <rect width="340" height="130" fill="#EAE6DC" />
                <path d="M0 40 H340 M0 90 H340" stroke="#FAF8F3" strokeWidth="8" />
                <path d="M80 0 V130 M200 0 V130 M290 0 V130" stroke="#FAF8F3" strokeWidth="8" />
                <path
                  d="M80 90 L200 90 L200 40 L290 40"
                  fill="none"
                  stroke="#D9381E"
                  strokeWidth="3.5"
                  strokeDasharray="6 4"
                />
                <circle cx="80" cy="90" r="8" fill="#161616" />
                <circle cx="200" cy="90" r="8" fill="#15803D" />
                <circle cx="290" cy="40" r="8" fill="#D9381E" />
              </svg>
              <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-white border border-[#E2DFD7] font-mono text-[10px] font-semibold">
                Maps $0 API · 5 turnos activos
              </span>
            </div>
          </div>
          <p className="text-xs text-[#3F3D38] leading-relaxed m-0">
            Tu personal marca turnos desde la App de Empleados y tus domiciliarios ven su ruta del
            día sin llamadas interminables.
          </p>
        </article>
      </section>

      {/* 1.5. BARAJA ESTILO YU-GI-OH MÓVIL */}
      <MobileFrantSectorDeck />

      {/* 1.6. PRECIOS V3.1 MÓVIL */}
      <MobileFrantPricing onLoginClick={onLoginClick} />

      {/* 1.7. FAQ COMPACTO */}
      <section id="m-faq" className="bg-[#FAF8F3] px-4 py-8 space-y-4 border-b border-[#E2DFD7]">
        <h2 className="font-serif text-3xl text-[#161616] font-normal m-0">Preguntas frecuentes</h2>
        <div className="space-y-2.5 text-xs">
          {FRANT_FAQS.map((faq) => (
            <details
              key={faq.mobileQuestion}
              className="bg-white border border-[#E2DFD7] rounded-xl p-3.5"
            >
              <summary className="font-semibold text-[#161616] cursor-pointer flex justify-between gap-2 list-none">
                <span>{faq.mobileQuestion}</span>
                <span className="chev text-[#D9381E] transition-transform">▾</span>
              </summary>
              <p className="mt-2 text-[#3F3D38] leading-relaxed mb-0">{faq.mobileAnswer}</p>
            </details>
          ))}
        </div>
      </section>

      {/* 1.8. CIERRE FINAL + FOOTER */}
      <section className="bg-[#161616] text-white px-4 py-9 text-center space-y-4">
        <h2 className="font-serif text-3xl leading-[1.08] font-normal text-white m-0">
          Recupera tus noches y deja que Frant atienda, cobre y facture por ti.
        </h2>
        <div className="space-y-2">
          <a
            href="#m-planes"
            className="block w-full py-3 rounded-xl bg-[#D9381E] text-white text-sm font-bold no-underline"
          >
            Probar 14 días gratis
          </a>
          <a
            href={buildWhatsAppSalesUrl('Hola, quiero activar Frant ERP')}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackMetaPixelEvent('Lead', { content_name: 'mobile_footer_cta_wa' })}
            className="block w-full py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-semibold no-underline"
          >
            Escribir por WhatsApp
          </a>
        </div>
      </section>

      <footer className="bg-[#FAF8F3] px-4 py-7 pb-20 text-[11px] text-[#4A4742] space-y-3 border-t border-[#E2DFD7]">
        <div className="font-semibold text-[#161616]">
          Frant ERP — Operado por Diaz Lab Automation · Barranquilla, Atlántico, Colombia
        </div>
        <div>
          PQRS Lun–Sáb 8 a.m.–6 p.m. ·{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="underline decoration-[#C8C3B8] text-[#4A4742]">
            {SUPPORT_EMAIL}
          </a>{' '}
          ·{' '}
          <a
            href={buildWhatsAppSalesUrl('Hola, necesito ayuda con Frant ERP')}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackMetaPixelEvent('Lead', { content_name: 'mobile_footer_wa' })}
            className="text-[#4A4742] underline"
          >
            {WHATSAPP_SALES_DISPLAY}
          </a>
        </div>
        <nav aria-label="Enlaces legales" className="flex flex-wrap gap-x-4 gap-y-2 font-semibold text-[#161616]">
          <a href="/login" onClick={handleLoginNav} className="text-[#D9381E] no-underline">
            Iniciar Sesión
          </a>
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              handleOpenLegal('privacidad');
            }}
            className="underline text-[#161616]"
          >
            Privacidad
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              handleOpenLegal('terminos');
            }}
            className="underline text-[#161616]"
          >
            Términos
          </a>
          <a
            href="/cookies"
            onClick={(e) => {
              e.preventDefault();
              handleOpenLegal('cookies');
            }}
            className="underline text-[#161616]"
          >
            Cookies
          </a>
          <a
            href="/reembolsos"
            onClick={(e) => {
              e.preventDefault();
              handleOpenLegal('reembolsos');
            }}
            className="underline text-[#161616]"
          >
            Reembolsos y Retracto
          </a>
          <button
            type="button"
            onClick={() => openCookiePreferencesModal()}
            className="underline text-[#161616] bg-transparent border-0 p-0 text-[11px] font-semibold cursor-pointer"
          >
            Preferencias de cookies
          </button>
        </nav>
        <div className="pt-2.5 border-t border-[#E2DFD7] text-[10.5px] text-[#4A4742] space-y-1">
          <div>© 2027 Diaz Lab Automation · Ley 1581/2012, Ley 1480/2011 y Ley 2300/2023.</div>
          <div>
            <a
              href="https://www.sic.gov.co"
              target="_blank"
              rel="noopener noreferrer"
              className="underline text-[#4A4742]"
            >
              Superintendencia de Industria y Comercio (SIC) ↗
            </a>
          </div>
        </div>
      </footer>

      {/* BARRA INFERIOR DE PULGAR EXCLUSIVA MÓVIL */}
      <div className="sticky bottom-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2DFD7] px-3 py-2.5 flex items-center gap-2">
        <a
          href="#m-planes"
          className="flex-1 py-2.5 rounded-xl bg-[#D9381E] text-white text-xs font-bold text-center no-underline"
        >
          Probar 14 días gratis
        </a>
        <a
          href={buildWhatsAppSalesUrl('Hola, quiero ver Frant ERP')}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackMetaPixelEvent('Lead', { content_name: 'mobile_sticky_wa' })}
          className="px-3.5 py-2.5 rounded-xl bg-[#15803D] text-white text-xs font-bold text-center no-underline"
        >
          WhatsApp
        </a>
      </div>

      <LegalDocsModal
        isOpen={isLegalOpen}
        initialTab={legalTab}
        onClose={() => setIsLegalOpen(false)}
      />

      <FrantHeroVideoModal
        isOpen={isHeroVideoOpen}
        onClose={() => setIsHeroVideoOpen(false)}
        plansAnchor="#m-planes"
      />
    </div>
  );
};
