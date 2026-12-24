import { useEffect, useState } from 'react';

export interface SpotRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export type BubblePlacement = 'right' | 'left' | 'bottom' | 'top' | 'corner';

export interface FloatingBubbleCoords {
  top: number;
  left: number;
  placement: BubblePlacement;
  tailOffsetPx: number;
}

/**
 * Resuelve el primer elemento visible que coincida con una lista de selectores separados por coma,
 * respetando exactamente el orden de prioridad escrito en el catálogo.
 */
export function resolveVisibleTargetElement(selector: string | null): Element | null {
  if (!selector || typeof document === 'undefined') return null;

  const candidates = selector
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const cand of candidates) {
    const matches = Array.from(document.querySelectorAll(cand));
    for (const el of matches) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        return el;
      }
    }
  }

  return null;
}

/**
 * Rastrea en tiempo real la caja exacta de un elemento objetivo en el DOM (incluyendo portales)
 * y aplica brillo + zoom sutil cuando corresponde a un botón o campo puntual.
 */
export function useTargetSpotRect(activeSelector: string | null): SpotRect | null {
  const [rect, setRect] = useState<SpotRect | null>(null);

  useEffect(() => {
    let highlightedEl: Element | null = null;
    let activeClass = 'frant-game-spotlight';
    let lastScrolledKey = '';

    const clearHighlight = () => {
      if (highlightedEl) {
        highlightedEl.classList.remove('frant-game-spotlight', 'frant-game-spotlight-zoom');
        highlightedEl = null;
      }
    };

    const syncTarget = () => {
      if (!activeSelector) {
        clearHighlight();
        setRect(null);
        return;
      }

      const el = resolveVisibleTargetElement(activeSelector);
      if (!el) {
        clearHighlight();
        setRect(null);
        return;
      }

      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        clearHighlight();
        setRect(null);
        return;
      }

      const isContainer =
        activeSelector.includes('panel-') ||
        activeSelector.includes('form-') ||
        r.width > 520 ||
        r.height > 320;
      const desiredClass = isContainer ? 'frant-game-spotlight' : 'frant-game-spotlight-zoom';

      if (highlightedEl !== el || activeClass !== desiredClass) {
        clearHighlight();
        highlightedEl = el;
        activeClass = desiredClass;
        highlightedEl.classList.add(desiredClass);

        const scrollKey = `${activeSelector}::${el.tagName}`;
        if (lastScrolledKey !== scrollKey) {
          lastScrolledKey = scrollKey;
          try {
            const isTallPanel = r.height > window.innerHeight * 0.55;
            el.scrollIntoView({
              behavior: 'smooth',
              block: isTallPanel ? 'start' : 'center',
              inline: 'nearest',
            });
          } catch {
            // Ignorar si elemento no admite scrollIntoView
          }
        }
      }

      setRect((prev) => {
        if (
          prev &&
          Math.abs(prev.top - r.top) < 1 &&
          Math.abs(prev.left - r.left) < 1 &&
          Math.abs(prev.width - r.width) < 1 &&
          Math.abs(prev.height - r.height) < 1
        ) {
          return prev;
        }
        return {
          top: r.top,
          left: r.left,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        };
      });
    };

    syncTarget();
    const intervalId = window.setInterval(syncTarget, 160);
    window.addEventListener('resize', syncTarget);
    window.addEventListener('scroll', syncTarget, true);

    const observer = new MutationObserver(syncTarget);
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true, attributes: false });
    }

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('resize', syncTarget);
      window.removeEventListener('scroll', syncTarget, true);
      observer.disconnect();
      clearHighlight();
    };
  }, [activeSelector]);

  return rect;
}

/**
 * Calcula una posición flotante sin colisión junto al elemento resaltado
 * para que FrantBot se desplace por la pantalla sin tapar botones ni formularios.
 */
export function computeFloatingBubblePosition(
  rect: SpotRect | null,
  cardWidth: number,
  cardHeight: number,
  topClearance = 58
): FloatingBubbleCoords {
  const vw =
    typeof document !== 'undefined'
      ? document.documentElement?.clientWidth || window.innerWidth
      : 1280;
  const vh =
    typeof document !== 'undefined'
      ? document.documentElement?.clientHeight || window.innerHeight
      : 800;
  const pad = 16;
  const gap = 14;

  const clampTop = (val: number) =>
    Math.max(topClearance, Math.min(vh - cardHeight - pad, val));
  const clampLeft = (val: number) =>
    Math.max(pad, Math.min(vw - cardWidth - pad, val));

  if (!rect) {
    return {
      top: clampTop(topClearance + 24),
      left: clampLeft(Math.round((vw - cardWidth) / 2)),
      placement: 'corner',
      tailOffsetPx: 28,
    };
  }

  // Si es un contenedor enorme (tabla/panel completo), aparca en esquina superior derecha o inferior izquierda
  const isHugeTarget = rect.width > vw * 0.62 && rect.height > vh * 0.55;
  if (isHugeTarget) {
    return {
      top: clampTop(topClearance + 12),
      left: clampLeft(vw - cardWidth - 20),
      placement: 'corner',
      tailOffsetPx: 28,
    };
  }

  const rightSpace = vw - pad - (rect.right + gap);
  const leftSpace = rect.left - gap - pad;
  const bottomSpace = vh - pad - (rect.bottom + gap);
  const topSpace = rect.top - gap - topClearance;

  const targetCenterY = rect.top + rect.height / 2;
  const targetCenterX = rect.left + rect.width / 2;

  // Preferir derecha en menú lateral o controles del lado izquierdo
  if (rightSpace >= cardWidth && (rect.left < 300 || rightSpace >= leftSpace)) {
    const top = clampTop(targetCenterY - Math.min(cardHeight * 0.38, 78));
    const tailOffsetPx = Math.max(22, Math.min(cardHeight - 28, targetCenterY - top));
    return {
      top,
      left: rect.right + gap,
      placement: 'right',
      tailOffsetPx,
    };
  }

  if (leftSpace >= cardWidth) {
    const top = clampTop(targetCenterY - Math.min(cardHeight * 0.38, 78));
    const tailOffsetPx = Math.max(22, Math.min(cardHeight - 28, targetCenterY - top));
    return {
      top,
      left: rect.left - gap - cardWidth,
      placement: 'left',
      tailOffsetPx,
    };
  }

  if (bottomSpace >= cardHeight) {
    const left = clampLeft(targetCenterX - cardWidth / 2);
    const tailOffsetPx = Math.max(28, Math.min(cardWidth - 28, targetCenterX - left));
    return {
      top: rect.bottom + gap,
      left,
      placement: 'bottom',
      tailOffsetPx,
    };
  }

  if (topSpace >= cardHeight) {
    const left = clampLeft(targetCenterX - cardWidth / 2);
    const tailOffsetPx = Math.max(28, Math.min(cardWidth - 28, targetCenterX - left));
    return {
      top: rect.top - gap - cardHeight,
      left,
      placement: 'top',
      tailOffsetPx,
    };
  }

  // Último recurso en pantallas muy estrechas: esquina inferior izquierda o derecha que menos tape el centro del objetivo
  const putBottom = targetCenterY < vh * 0.52;
  const putRight = targetCenterX < vw * 0.52;
  return {
    top: putBottom ? clampTop(vh - cardHeight - pad) : clampTop(topClearance + 8),
    left: putRight ? clampLeft(vw - cardWidth - pad) : pad,
    placement: 'corner',
    tailOffsetPx: 28,
  };
}
