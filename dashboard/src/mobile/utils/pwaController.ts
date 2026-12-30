export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

export interface PwaStateSnapshot {
  canInstallNative: boolean;
  isStandalone: boolean;
  isInstalled: boolean;
  isIos: boolean;
  isAndroid: boolean;
  isDiazLabHost: boolean;
}

const DISMISS_KEY = 'frant_pwa_banner_dismissed';
const PWA_CONTEXT_SESSION_KEY = 'frant_pwa_context';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedInSession = false;
let initialized = false;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((cb) => cb());
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches);
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return mediaStandalone || iosStandalone;
}

/**
 * Devuelve true cuando la app se ejecuta como PWA instalada (standalone/minimal-ui/iOS)
 * o se lanzó con ?source=pwa. Persiste en sessionStorage para sobrevivir cambios de ruta o logout.
 */
export function isPwaAppContext(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const detected = isStandaloneMode() || params.get('source') === 'pwa';
  if (detected) {
    try {
      sessionStorage.setItem(PWA_CONTEXT_SESSION_KEY, '1');
    } catch {
      // Ignorar si almacenamiento privado bloquea sessionStorage
    }
    return true;
  }
  try {
    return sessionStorage.getItem(PWA_CONTEXT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isClassicIos = /iPad|iPhone|iPod/i.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isClassicIos || isIpadOs;
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

export function isDiazLabHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host === 'diazlab.online' || host === 'www.diazlab.online';
}

export function getPwaSnapshot(): PwaStateSnapshot {
  const standalone = isStandaloneMode();
  return {
    canInstallNative: Boolean(deferredPrompt) && !standalone,
    isStandalone: standalone,
    isInstalled: standalone || installedInSession,
    isIos: isIosDevice(),
    isAndroid: isAndroidDevice(),
    isDiazLabHost: isDiazLabHost(),
  };
}

export function subscribePwaState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Inicializa listeners globales PWA antes del montaje de React
 * para capturar `beforeinstallprompt` incluso en cargas rápidas.
 */
export function initPwaController(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedInSession = true;
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignorar si almacenamiento privado bloquea localStorage
    }
    notifyListeners();
  });

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(display-mode: standalone)');
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', notifyListeners);
    }
  }
}

export function registerFrantServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const isSecureContextReady =
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  if (!isSecureContextReady) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        reg.update().catch(() => undefined);
      })
      .catch(() => undefined);
  });
}

export async function promptNativePwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const currentPrompt = deferredPrompt;
  deferredPrompt = null;
  notifyListeners();

  try {
    await currentPrompt.prompt();
    const { outcome } = await currentPrompt.userChoice;
    if (outcome === 'accepted') {
      installedInSession = true;
    }
    notifyListeners();
    return outcome;
  } catch {
    notifyListeners();
    return 'unavailable';
  }
}

export function isPwaBannerDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissPwaBanner(): void {
  try {
    localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // Ignorar error de almacenamiento
  }
}
