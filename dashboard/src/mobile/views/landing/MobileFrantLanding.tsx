import React, { useState } from 'react';
import { FrantLogo } from '../../../components/FrantLogo';
import { LegalDocsModal } from '../../../components/LegalDocsModal';

interface MobileFrantLandingProps {
  onLoginClick: () => void;
  onGoToDiazLab?: () => void;
}

const VERTICALS = {
  optica: {
    label: 'Ópticas',
    icon: 'visibility',
    bullets: [
      'Historias clínicas, fórmulas oftálmicas y laboratorio',
      'POS con abonos, cuotas en Cartera, Sistecrédito y Addi',
      'Soporte IA con aprobaciones gerenciales en 1 clic',
    ],
  },
  restaurante: {
    label: 'Restaurantes',
    icon: 'restaurant',
    bullets: [
      'Comandero móvil para meseros y pantallas Cocina KDS',
      'Recetas, insumos y menú digital QR para clientes',
      'Rutas de domiciliarios con apertura directa en Maps',
    ],
  },
  comercio: {
    label: 'Comercio',
    icon: 'storefront',
    bullets: [
      'Inventario multi-sede con escáner y traslados',
      'Facturación electrónica DIAN (CUFE) y tiquete 80mm',
      'Agente IA WhatsApp 24/7 con notas de voz y catálogo',
    ],
  },
};

export const MobileFrantLanding: React.FC<MobileFrantLandingProps> = ({
  onLoginClick,
  onGoToDiazLab,
}) => {
  const [vertical, setVertical] = useState<'optica' | 'restaurante' | 'comercio'>('optica');
  const [isLegalOpen, setIsLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<'terminos' | 'privacidad' | 'ia_transparency'>('terminos');

  const handleLogin = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    window.history.pushState({}, '', '/login');
    onLoginClick();
  };

  const handleGoDiazLab = () => {
    const host = window.location.hostname.toLowerCase();
    if (host === 'frant.app' || host === 'www.frant.app') {
      window.location.href = 'https://diazlab.online';
      return;
    }
    onGoToDiazLab?.();
  };

  const v = VERTICALS[vertical];

  return (
    <div className="min-h-screen bg-[#090A0C] text-[#F4F1EA] font-sans overflow-x-hidden pb-10">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-40 bg-[#121417]/95 backdrop-blur-md border-b border-white/10 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FrantLogo variant="floating" size={34} />
          <div className="min-w-0">
            <span className="text-sm font-extrabold tracking-tight text-white block leading-none">
              FRANT ERP
            </span>
            <span className="text-[10px] font-mono text-white/55 block mt-0.5 truncate">
              by Diaz Lab • Cloud 2026
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogin}
          className="px-4 py-2 rounded-xl bg-[#FF3B1D] text-white text-xs font-extrabold border-0 cursor-pointer shrink-0 shadow-[0_4px_14px_rgba(255,59,29,0.4)]"
        >
          Ingresar
        </button>
      </header>

      {/* Hero Mobile-First */}
      <section className="px-4 pt-7 pb-6 space-y-5">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10">
          <span className="w-2 h-2 rounded-full bg-[#10B981]"></span>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/80">
            POS DIAN • WhatsApp IA • Multi-Sede
          </span>
        </div>

        <h1 className="text-[28px] font-extrabold leading-[1.12] tracking-tight text-white">
          Gobierna tu negocio desde el celular{' '}
          <span className="text-[#FF6B52]">con precisión quirúrgica.</span>
        </h1>

        <p className="text-sm text-white/70 leading-relaxed">
          Facturación POS y DIAN, Cartera con abonos y cuotas, Arqueo de Caja, Inventario multi-sede y Soporte IA con aprobaciones en 1 clic.
        </p>

        {/* CTAs Principales */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleLogin}
            className="w-full py-3.5 px-4 rounded-2xl bg-[#FF3B1D] active:scale-[0.99] text-white font-bold text-sm border-0 cursor-pointer flex items-center justify-center gap-2 shadow-[0_10px_28px_-6px_rgba(255,59,29,0.55)]"
          >
            <span className="material-symbols-outlined text-[19px]">login</span>
            <span>Iniciar Sesión en Frant ERP</span>
          </button>

          <a
            href="/FrantERP.apk"
            download="FrantERP.apk"
            className="w-full py-3.5 px-4 rounded-2xl bg-[#181B22] border border-white/15 active:scale-[0.99] text-white font-bold text-sm no-underline flex items-center justify-center gap-2"
          >
            <span className="material-symbols-outlined text-[19px] text-[#34D399]">android</span>
            <span>Descargar App Android (.apk)</span>
          </a>
        </div>

        {/* 3 KPIs Compactos */}
        <div className="grid grid-cols-3 gap-2 pt-2">
          <div className="bg-[#121417] border border-white/10 rounded-xl p-3 text-center">
            <div className="font-mono text-xs font-extrabold text-[#10B981]">DIAN CUFE</div>
            <div className="text-[10px] text-white/55 mt-0.5">Tiquete 80mm</div>
          </div>
          <div className="bg-[#121417] border border-white/10 rounded-xl p-3 text-center">
            <div className="font-mono text-xs font-extrabold text-white">WhatsApp IA</div>
            <div className="text-[10px] text-white/55 mt-0.5">Meta Oficial</div>
          </div>
          <div className="bg-[#121417] border border-white/10 rounded-xl p-3 text-center">
            <div className="font-mono text-xs font-extrabold text-[#C89D54]">Aprobar IA</div>
            <div className="text-[10px] text-white/55 mt-0.5">En 1 clic</div>
          </div>
        </div>
      </section>

      {/* Selector de Verticales */}
      <section className="px-4 py-4 space-y-3">
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-white/50 block">
          Diseñado para tu operación
        </span>

        <div className="grid grid-cols-3 gap-1.5 bg-[#121417] p-1 rounded-xl border border-white/10">
          {(['optica', 'restaurante', 'comercio'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setVertical(key)}
              className={`py-2 px-2 rounded-lg text-xs font-bold border-0 cursor-pointer transition ${
                vertical === key
                  ? 'bg-[#FF3B1D] text-white'
                  : 'bg-transparent text-white/65'
              }`}
            >
              {VERTICALS[key].label}
            </button>
          ))}
        </div>

        <div className="bg-[#121417] border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#FF6B52] text-[20px]">{v.icon}</span>
            <h2 className="text-sm font-extrabold text-white">Frant para {v.label}</h2>
          </div>
          <ul className="space-y-2 text-xs text-white/80">
            {v.bullets.map((b, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-[#10B981] font-bold">✓</span>
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Casa Matriz + Contacto */}
      <section className="px-4 py-4 space-y-3">
        <div className="bg-gradient-to-br from-[#161920] to-[#111318] border border-white/10 rounded-2xl p-4 space-y-3">
          <span className="font-mono text-[10px] uppercase tracking-widest text-[#C89D54] font-bold">
            Planes & Automatización
          </span>
          <h3 className="text-base font-extrabold text-white">
            ¿Quieres activar Frant ERP en tu negocio?
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleGoDiazLab}
              className="py-2.5 px-3 rounded-xl bg-white text-[#121417] text-xs font-extrabold border-0 cursor-pointer"
            >
              Ver Planes
            </button>
            <a
              href="https://wa.me/573116718652?text=Hola%20Diaz%20Lab%2C%20quiero%20conocer%20Frant%20ERP"
              target="_blank"
              rel="noreferrer"
              className="py-2.5 px-3 rounded-xl bg-[#15803D] text-white text-xs font-extrabold no-underline text-center"
            >
              WhatsApp
            </a>
          </div>
        </div>
      </section>

      {/* Footer Legal */}
      <footer className="px-4 pt-4 border-t border-white/10 text-center space-y-2.5">
        <div className="flex items-center justify-center gap-4 text-[11px] text-white/60">
          <button
            type="button"
            onClick={() => { setLegalTab('terminos'); setIsLegalOpen(true); }}
            className="bg-transparent border-0 text-white/70 underline cursor-pointer text-[11px]"
          >
            Términos
          </button>
          <button
            type="button"
            onClick={() => { setLegalTab('privacidad'); setIsLegalOpen(true); }}
            className="bg-transparent border-0 text-white/70 underline cursor-pointer text-[11px]"
          >
            Privacidad
          </button>
          <button
            type="button"
            onClick={() => { setLegalTab('ia_transparency'); setIsLegalOpen(true); }}
            className="bg-transparent border-0 text-white/70 underline cursor-pointer text-[11px]"
          >
            Transparencia IA
          </button>
        </div>
        <p className="text-[10px] font-mono text-white/40">
          © 2026 Frant ERP • Diaz Lab Automation
        </p>
      </footer>

      <LegalDocsModal
        isOpen={isLegalOpen}
        initialTab={legalTab}
        onClose={() => setIsLegalOpen(false)}
      />
    </div>
  );
};
