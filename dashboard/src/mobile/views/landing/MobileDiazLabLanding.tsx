import React, { useState } from 'react';
import { LegalDocsModal } from '../../../components/LegalDocsModal';

interface MobileDiazLabLandingProps {
  onLoginClick: () => void;
  onGoToFrant?: () => void;
}

const RUBROS = ['Óptica / Salud Visual', 'Restaurante / Café', 'Comercio / Retail', 'Servicios / Agencia'];
const ERP_MODS = [
  'Facturación Electrónica DIAN (CUFE)',
  'Agente IA de WhatsApp 24/7',
  'Hojas de Ruta de Domicilios',
  'Multi-Sede / Sucursales',
];
const AGENCY_SVCS = [
  'Website / E-Commerce Propio',
  'Automatización RPA & APIs',
];

export const MobileDiazLabLanding: React.FC<MobileDiazLabLandingProps> = ({
  onLoginClick,
  onGoToFrant,
}) => {
  const [selectedRubro, setSelectedRubro] = useState(RUBROS[0]);
  const [selectedMods, setSelectedMods] = useState<string[]>([ERP_MODS[0], ERP_MODS[1]]);
  const [selectedAgency, setSelectedAgency] = useState<string[]>([]);
  const [isLegalOpen, setIsLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<'terminos' | 'privacidad' | 'ia_transparency'>('terminos');

  const toggleItem = (list: string[], setList: (v: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleGoFrant = () => {
    const host = window.location.hostname.toLowerCase();
    if (host === 'diazlab.online' || host === 'www.diazlab.online') {
      window.location.href = 'https://frant.app';
      return;
    }
    onGoToFrant?.();
  };

  const handleLogin = () => {
    const host = window.location.hostname.toLowerCase();
    if (host === 'diazlab.online' || host === 'www.diazlab.online') {
      window.location.href = 'https://frant.app/login';
      return;
    }
    window.history.pushState({}, '', '/login');
    onLoginClick();
  };

  const tierLabel =
    selectedAgency.length > 0
      ? 'NIVEL 03 INTEGRAL (ERP + AGENCIA)'
      : selectedMods.length > 0
      ? 'NIVEL 02 ERP MODULAR'
      : 'NIVEL 01 BASE';

  const waMsg = `Hola Diaz Lab Automation, armé mi configuración desde celular:\n• Nivel: *${tierLabel}*\n• Rubro: *${selectedRubro}*\n• Módulos ERP: ${
    selectedMods.length ? selectedMods.join(', ') : 'Solo Base'
  }\n• Servicios Agencia: ${selectedAgency.length ? selectedAgency.join(', ') : 'Ninguno'}`;

  return (
    <div className="min-h-screen bg-[#08090B] text-[#F4F1EA] font-sans overflow-x-hidden pb-10">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-[#121417]/95 backdrop-blur-md border-b border-white/10 px-4 py-3 flex items-center justify-between gap-2">
        <div>
          <span className="text-sm font-extrabold tracking-tight text-white block leading-none">
            DIAZ LAB
          </span>
          <span className="text-[10px] font-mono text-[#FF6B52] block mt-0.5">
            Automation & Frant ERP
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleGoFrant}
            className="px-3 py-1.5 rounded-xl bg-white/10 text-white text-[11px] font-bold border-0 cursor-pointer"
          >
            Frant ERP
          </button>
          <button
            type="button"
            onClick={handleLogin}
            className="px-3.5 py-1.5 rounded-xl bg-[#FF5520] text-white text-[11px] font-extrabold border-0 cursor-pointer"
          >
            Ingresar
          </button>
        </div>
      </header>

      {/* Hero */}
      <section className="px-4 pt-7 pb-5 space-y-4">
        <span className="inline-block px-3 py-1 rounded-full bg-[#FF5520]/15 border border-[#FF5520]/35 font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF7A50]">
          Ingeniería de Software & IA
        </span>
        <h1 className="text-[27px] font-extrabold leading-[1.12] tracking-tight text-white">
          Sistemas ERP e IA hechos para{' '}
          <span className="text-[#FF6B52]">operar y escalar sin caos.</span>
        </h1>
        <p className="text-sm text-white/70 leading-relaxed">
          Creadores de <strong className="text-white">Frant ERP</strong> y automatizaciones a medida con WhatsApp Cloud API, facturación DIAN y conciliación de pagos.
        </p>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <a
            href="#config-movil"
            className="py-3 px-3 rounded-xl bg-[#FF5520] text-white text-xs font-extrabold text-center no-underline"
          >
            Cotizar Plan ↓
          </a>
          <a
            href="https://frant.app/FrantERP.apk"
            download="FrantERP.apk"
            className="py-3 px-3 rounded-xl bg-[#181B22] border border-white/15 text-white text-xs font-bold text-center no-underline flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px] text-[#34D399]">android</span>
            <span>App APK</span>
          </a>
        </div>
      </section>

      {/* Configurador Interactivo Móvil */}
      <section id="config-movil" className="px-4 py-4 space-y-4">
        <div className="bg-[#121417] border border-white/10 rounded-2xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/55">
              Arma tu solución
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#FF5520]/20 text-[#FF7A50] font-mono text-[9.5px] font-bold">
              {tierLabel}
            </span>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-white block">1. Tu rubro</label>
            <div className="flex flex-wrap gap-1.5">
              {RUBROS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSelectedRubro(r)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                    selectedRubro === r
                      ? 'bg-[#FF5520] text-white border-[#FF5520]'
                      : 'bg-white/[0.04] text-white/75 border-white/10'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-white block">2. Módulos Frant ERP</label>
            <div className="space-y-1.5">
              {ERP_MODS.map((m) => {
                const active = selectedMods.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleItem(selectedMods, setSelectedMods, m)}
                    className={`w-full p-2.5 rounded-xl text-left text-xs font-semibold border flex items-center justify-between cursor-pointer ${
                      active
                        ? 'bg-[#10B981]/15 border-[#10B981]/40 text-white'
                        : 'bg-white/[0.03] border-white/10 text-white/70'
                    }`}
                  >
                    <span>{m}</span>
                    <span className={active ? 'text-[#34D399] font-extrabold' : 'text-white/30'}>
                      {active ? '✓' : '+'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-white block">3. Agencia Diaz Lab (Opcional)</label>
            <div className="space-y-1.5">
              {AGENCY_SVCS.map((s) => {
                const active = selectedAgency.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleItem(selectedAgency, setSelectedAgency, s)}
                    className={`w-full p-2.5 rounded-xl text-left text-xs font-semibold border flex items-center justify-between cursor-pointer ${
                      active
                        ? 'bg-[#FF5520]/15 border-[#FF5520]/40 text-white'
                        : 'bg-white/[0.03] border-white/10 text-white/70'
                    }`}
                  >
                    <span>{s}</span>
                    <span className={active ? 'text-[#FF7A50] font-extrabold' : 'text-white/30'}>
                      {active ? '✓' : '+'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <a
            href={`https://wa.me/573116718652?text=${encodeURIComponent(waMsg)}`}
            target="_blank"
            rel="noreferrer"
            className="w-full py-3.5 px-4 rounded-xl bg-[#15803D] text-white text-xs font-extrabold no-underline flex items-center justify-center gap-2"
          >
            <span className="material-symbols-outlined text-[18px]">chat</span>
            <span>Enviar Configuración por WhatsApp</span>
          </a>
        </div>
      </section>

      {/* Footer Legal */}
      <footer className="px-4 pt-4 border-t border-white/10 text-center space-y-2">
        <div className="flex items-center justify-center gap-4 text-[11px]">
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
        </div>
        <p className="text-[10px] font-mono text-white/40">© 2026 Diaz Lab Automation</p>
      </footer>

      <LegalDocsModal
        isOpen={isLegalOpen}
        initialTab={legalTab}
        onClose={() => setIsLegalOpen(false)}
      />
    </div>
  );
};
