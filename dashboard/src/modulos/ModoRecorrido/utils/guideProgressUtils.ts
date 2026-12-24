import { useEffect, useState } from 'react';
import { GUIDE_TOPICS } from '../data/recorridoCatalog';

export const TOTAL_ACADEMY_XP = 1000;

export interface PlayerRankInfo {
  level: number;
  rankName: string;
  latestTitle: string;
  pctGlobalXp: number;
  nextRankXp: number | null;
}

const RANK_TIERS: Array<{ level: number; minXp: number; nextXp: number | null; label: string }> = [
  { level: 1, minXp: 0, nextXp: 200, label: 'Aprendiz Frant' },
  { level: 2, minXp: 200, nextXp: 400, label: 'Novato en Ascenso' },
  { level: 3, minXp: 400, nextXp: 650, label: 'Explorador Pro' },
  { level: 4, minXp: 650, nextXp: 860, label: 'Estratega Frant' },
  { level: 5, minXp: 860, nextXp: null, label: 'Gran Maestro Frant' },
];

/**
 * Calcula el rango global (Niv. 1–5) sobre 1.000 XP y el último título desbloqueado.
 */
export function computePlayerRank(completedTopics: string[], xp: number): PlayerRankInfo {
  const safeXp = Math.max(0, Number(xp) || 0);
  let activeTier = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (safeXp >= tier.minXp) {
      activeTier = tier;
    }
  }

  let latestTitle = activeTier.label;
  for (let i = GUIDE_TOPICS.length - 1; i >= 0; i -= 1) {
    if (completedTopics.includes(GUIDE_TOPICS[i].id)) {
      latestTitle = GUIDE_TOPICS[i].chapterTitle;
      break;
    }
  }

  const pctGlobalXp = Math.min(100, Math.round((safeXp / TOTAL_ACADEMY_XP) * 100));

  return {
    level: activeTier.level,
    rankName: activeTier.label,
    latestTitle,
    pctGlobalXp,
    nextRankXp: activeTier.nextXp,
  };
}

/**
 * Hook liviano para separar Desktop (>=768px) de Celular (<768px) sin encoger CSS.
 */
export function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return isMobile;
}
