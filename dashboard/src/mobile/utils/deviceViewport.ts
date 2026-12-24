export type ErpViewMode = 'mobile' | 'desktop';

const VIEW_MODE_STORAGE_KEY = 'frant_erp_view_mode';
export const VIEW_MODE_EVENT = 'frant:erp-view-mode-change';

/**
 * Detecta si el dispositivo físico es un teléfono móvil táctil,
 * incluso cuando Chrome Android tiene activado "Sitio para computadora" (width ~980px).
 */
export const isPhoneTouchHardware = (): boolean => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouch = (navigator.maxTouchPoints || 0) > 0;
  const minScreenEdge = Math.min(window.screen?.width || 0, window.screen?.height || 0);
  const mobileUa = /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent || '');

  if (coarsePointer && hasTouch && minScreenEdge > 0 && minScreenEdge <= 580) {
    return true;
  }
  return mobileUa && (coarsePointer || hasTouch);
};

/**
 * True cuando un teléfono real está cargando viewport ancho (>= 768px) por "Sitio para computadora".
 */
export const isBrowserDesktopSiteEmulation = (): boolean => {
  if (typeof window === 'undefined') return false;
  return window.innerWidth >= 768 && isPhoneTouchHardware();
};

export const getErpViewModeOverride = (): ErpViewMode | null => {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return val === 'mobile' || val === 'desktop' ? val : null;
  } catch {
    return null;
  }
};

export const setErpViewModeOverride = (mode: ErpViewMode | null): void => {
  if (typeof window === 'undefined') return;
  try {
    if (mode === null) {
      window.sessionStorage.removeItem(VIEW_MODE_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    }
    window.dispatchEvent(new CustomEvent(VIEW_MODE_EVENT, { detail: mode }));
  } catch {
    // No-op en almacenamiento restringido
  }
};

/**
 * Regla única para enrutar entre la app móvil exclusiva y el workspace de escritorio.
 */
export const shouldRenderMobileWorkspace = (): boolean => {
  if (typeof window === 'undefined') return false;
  const override = getErpViewModeOverride();
  if (override === 'desktop') return false;
  if (override === 'mobile') return true;
  if (window.innerWidth < 768) return true;
  if (isPhoneTouchHardware() && window.innerWidth <= 1120) return true;
  return false;
};
