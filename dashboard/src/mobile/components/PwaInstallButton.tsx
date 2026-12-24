import React, { useEffect, useState } from 'react';
import {
  dismissPwaBanner,
  getPwaSnapshot,
  isPwaBannerDismissed,
  promptNativePwaInstall,
  subscribePwaState,
  type PwaStateSnapshot,
} from '../utils/pwaController';

function usePwaState(): PwaStateSnapshot {
  const [snapshot, setSnapshot] = useState<PwaStateSnapshot>(() => getPwaSnapshot());

  useEffect(() => {
    setSnapshot(getPwaSnapshot());
    return subscribePwaState(() => {
      setSnapshot(getPwaSnapshot());
    });
  }, []);

  return snapshot;
}

interface PwaInstallModalProps {
  open: boolean;
  state: PwaStateSnapshot;
  onClose: () => void;
  onTriggerNative: () => Promise<void>;
}

const PwaInstallGuideModal: React.FC<PwaInstallModalProps> = ({
  open,
  state,
  onClose,
  onTriggerNative,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#121417] text-white border border-white/15 rounded-2xl p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/brand/pwa-icon-192.png"
              alt="Frant ERP"
              className="w-11 h-11 rounded-xl border border-white/15 shrink-0"
            />
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FF6B52] block">
                APP WEB OFICIAL (PWA)
              </span>
              <h3 className="text-base font-extrabold text-white leading-tight m-0">
                Instalar Frant ERP en tu celular
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía de instalación"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center border-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <p className="text-xs text-white/75 leading-relaxed m-0">
          Sin descargas APK ni alertas de Play Protect. Se instala en segundos, funciona en pantalla completa y se actualiza sola desde el servidor.
        </p>

        {state.canInstallNative ? (
          <button
            type="button"
            onClick={() => {
              void onTriggerNative();
            }}
            className="w-full py-3.5 px-4 rounded-xl bg-[#D9381E] hover:bg-[#b82e18] text-white font-bold text-sm border-0 cursor-pointer flex items-center justify-center gap-2 shadow-lg"
          >
            <span className="material-symbols-outlined text-[19px]">install_mobile</span>
            <span>Instalar Frant ERP ahora (1 toque)</span>
          </button>
        ) : state.isIos ? (
          <div className="bg-white/[0.05] border border-white/10 rounded-xl p-3.5 space-y-2.5 text-xs">
            <div className="font-bold text-white flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-[#34D399]">phone_iphone</span>
              <span>Pasos en iPhone / iPad (Safari):</span>
            </div>
            <ol className="m-0 pl-4 space-y-1.5 text-white/80">
              <li>
                Toca el botón <strong>Compartir</strong> (cuadro con flecha hacia arriba en Safari).
              </li>
              <li>
                Desliza y selecciona <strong>&quot;Agregar a inicio&quot;</strong>.
              </li>
              <li>
                Toca <strong>Agregar</strong> para crear el acceso directo de Frant ERP.
              </li>
            </ol>
          </div>
        ) : (
          <div className="bg-white/[0.05] border border-white/10 rounded-xl p-3.5 space-y-2.5 text-xs">
            <div className="font-bold text-white flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-[#34D399]">install_mobile</span>
              <span>Pasos en tu navegador ({state.isAndroid ? 'Android' : 'Chrome / Edge'}):</span>
            </div>
            <ol className="m-0 pl-4 space-y-1.5 text-white/80">
              <li>
                Abre el menú del navegador (<strong>⋮</strong> arriba a la derecha o ícono de instalar en la barra).
              </li>
              <li>
                Elige <strong>&quot;Instalar aplicación&quot;</strong> o <strong>&quot;Agregar a pantalla principal&quot;</strong>.
              </li>
              <li>Confirma y abrirá como app nativa en pantalla completa.</li>
            </ol>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white/85 text-xs font-bold border-0 cursor-pointer"
        >
          Entendido
        </button>
      </div>
    </div>
  );
};

function usePwaInstallGuide() {
  const state = usePwaState();
  const [guideOpen, setGuideOpen] = useState(false);

  const openOrPromptInstall = async () => {
    if (state.isDiazLabHost) {
      window.location.href = 'https://frant.app/?install=1';
      return;
    }
    if (state.isInstalled) return;

    if (state.canInstallNative) {
      const outcome = await promptNativePwaInstall();
      if (outcome === 'unavailable') {
        setGuideOpen(true);
      }
      return;
    }

    setGuideOpen(true);
  };

  const triggerNativeFromModal = async () => {
    const outcome = await promptNativePwaInstall();
    if (outcome === 'accepted') {
      setGuideOpen(false);
    }
  };

  return {
    state,
    guideOpen,
    setGuideOpen,
    openOrPromptInstall,
    triggerNativeFromModal,
  };
}

interface PwaInstallButtonProps {
  variant: 'hero-desktop' | 'hero-mobile' | 'hero-diazlab' | 'header-chip' | 'login-chip';
}

export const PwaInstallButton: React.FC<PwaInstallButtonProps> = ({ variant }) => {
  const { state, guideOpen, setGuideOpen, openOrPromptInstall, triggerNativeFromModal } =
    usePwaInstallGuide();

  // Si viene redirigido desde diazlab.online/?install=1, abrir guía/disparador limpio una vez
  useEffect(() => {
    if (typeof window === 'undefined' || state.isDiazLabHost || state.isInstalled) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('install') === '1') {
      setGuideOpen(true);
      params.delete('install');
      const qs = params.toString();
      const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
    }
  }, [state.isDiazLabHost, state.isInstalled, setGuideOpen]);

  const label = state.isInstalled
    ? variant === 'header-chip' || variant === 'login-chip'
      ? 'App OK'
      : 'App Instalada ✓'
    : variant === 'hero-desktop'
      ? 'Instalar App'
      : variant === 'hero-diazlab' || variant === 'header-chip' || variant === 'login-chip'
        ? 'Instalar App'
        : 'Instalar App en tu Celular';

  const iconName = state.isInstalled ? 'check_circle' : 'install_mobile';

  if (variant === 'header-chip' && state.isInstalled) {
    return null;
  }

  const buttonClass =
    variant === 'hero-desktop'
      ? 'px-5 py-3.5 rounded-xl bg-[#14171D] hover:bg-[#1d212b] border border-[#10B981]/35 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition whitespace-nowrap'
      : variant === 'hero-diazlab'
        ? 'py-3 px-3 rounded-xl bg-[#181B22] border border-white/15 text-white text-xs font-bold text-center flex items-center justify-center gap-1.5 cursor-pointer'
        : variant === 'header-chip'
          ? 'px-2.5 py-1.5 rounded-md bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shrink-0'
          : variant === 'login-chip'
            ? 'px-2.5 py-1 rounded-full bg-[#161616] hover:bg-[#2C2A29] text-white text-[11px] font-bold flex items-center gap-1 border-0 cursor-pointer transition shrink-0'
            : 'w-full py-3.5 px-4 rounded-xl bg-[#181B22] border border-[#10B981]/35 active:scale-[0.99] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer';

  const iconSize =
    variant === 'hero-diazlab' || variant === 'header-chip' || variant === 'login-chip'
      ? 'text-[15px]'
      : variant === 'hero-desktop'
        ? 'text-[18px]'
        : 'text-[19px]';

  return (
    <>
      <button type="button" onClick={() => void openOrPromptInstall()} className={buttonClass}>
        <span className={`material-symbols-outlined ${iconSize} text-[#34D399]`}>{iconName}</span>
        <span>{label}</span>
      </button>

      <PwaInstallGuideModal
        open={guideOpen}
        state={state}
        onClose={() => setGuideOpen(false)}
        onTriggerNative={triggerNativeFromModal}
      />
    </>
  );
};

export const PwaMobileShellBanner: React.FC = () => {
  const { state, guideOpen, setGuideOpen, openOrPromptInstall, triggerNativeFromModal } =
    usePwaInstallGuide();
  const [dismissed, setDismissed] = useState<boolean>(() => isPwaBannerDismissed());

  if (state.isInstalled || dismissed) return null;

  const handleDismiss = () => {
    dismissPwaBanner();
    setDismissed(true);
  };

  return (
    <>
      <div className="bg-[#121417] text-white rounded-2xl p-3 flex items-center justify-between gap-2.5 shadow-sm border border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/brand/pwa-icon-192.png"
            alt="Frant ERP"
            className="w-8 h-8 rounded-lg border border-white/15 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-extrabold leading-tight truncate">
              Instalar Frant ERP como App
            </div>
            <div className="text-[10.5px] text-white/65 truncate">
              Acceso directo en 1 toque · Sin APK
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void openOrPromptInstall()}
            className="px-2.5 py-1.5 rounded-lg bg-[#D9381E] text-white text-[11px] font-bold border-0 cursor-pointer"
          >
            Instalar
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Ocultar aviso"
            className="w-7 h-7 rounded-lg bg-white/10 text-white/75 flex items-center justify-center border-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]">close</span>
          </button>
        </div>
      </div>

      <PwaInstallGuideModal
        open={guideOpen}
        state={state}
        onClose={() => setGuideOpen(false)}
        onTriggerNative={triggerNativeFromModal}
      />
    </>
  );
};
