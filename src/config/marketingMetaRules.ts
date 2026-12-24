/**
 * Reglas oficiales compiladas de las 6 Guías de Estudio Meta 2025-2026:
 * - Creative Strategy Study Guide (July 2026)
 * - Media Buying Study Guide (H2 25)
 * - Media Planning Study Guide (H2 2025)
 * - Meta Certified Digital Marketing Associate (1_2026_v2)
 * - Marketing Science Study Guide (Q4'25)
 * - Community Management Study Guide (May 2026)
 *
 * Compilado en TypeScript compacto para ejecutar reglas duras a $0 IA
 * y mantener los prompts de Gemini por debajo de ~400 tokens.
 */

export type MacroObjective = 'reach' | 'sales' | 'engagement';
export type CreativeAngleKey = 'salud' | 'moda' | 'nutricion' | 'gustos' | 'oferta';
export type CreativeFormatKey = 'post' | 'carousel' | 'reel' | 'story' | 'wa_status';

export interface OdaxMapping {
  macro: MacroObjective;
  odaxObjectives: string[];
  recommendedCtas: string[];
  creativeRule: string;
}

export const MACRO_TO_ODAX: Record<MacroObjective, OdaxMapping> = {
  reach: {
    macro: 'reach',
    odaxObjectives: ['OUTCOME_AWARENESS', 'OUTCOME_TRAFFIC'],
    recommendedCtas: ['LEARN_MORE', 'WATCH_MORE', 'VISIT_INSTAGRAM_PROFILE'],
    creativeRule:
      'Creative Diversification + Mobile-First vertical 9:16 (<15s Reels/Stories, hook en primeros 2-3s, funcional con y sin sonido).',
  },
  sales: {
    macro: 'sales',
    odaxObjectives: ['OUTCOME_SALES', 'OUTCOME_LEADS'],
    recommendedCtas: ['WHATSAPP_MESSAGE', 'SHOP_NOW', 'ORDER_NOW'],
    creativeRule:
      'Advantage+ Placements, prueba visual del producto en 3s, 125 chars en texto principal, 40 chars título, atribución ctwa_clid + Meta CAPI.',
  },
  engagement: {
    macro: 'engagement',
    odaxObjectives: ['OUTCOME_ENGAGEMENT', 'OUTCOME_LEADS'],
    recommendedCtas: ['SEND_WHATSAPP_MESSAGE', 'GET_QUOTE', 'BOOK_NOW'],
    creativeRule:
      'Videos cortos (<15s), historias/carruseles educativos, moderación activa y reactivación por WhatsApp Cloud API respetando opt-out.',
  },
};

export const META_CREATIVE_SPECS = {
  copyLimits: {
    primaryTextRecommended: 125,
    primaryTextMaxVisible: 150,
    headlineMax: 40,
    descriptionMax: 25,
  },
  aspectRatios: {
    postFeed: '4:5',
    postSquare: '1:1',
    reel: '9:16',
    story: '9:16',
    waStatus: '9:16',
    landscape: '16:9',
  },
  safeZones: {
    reel: { topPct: 14, bottomPct: 35, sidePct: 6 },
    story: { topPct: 14, bottomPct: 20, sidePct: 6 },
    feed45: { marginPct: 5 },
  },
  shortVideoBestPractices: {
    idealDurationSeconds: 15,
    hookSeconds: 3,
    requireSoundOffSupport: true,
    requireBrandInFirst3Sec: true,
  },
  whatsappCarousel: {
    minCards: 2,
    maxCards: 10,
    maxButtonsPerCard: 2,
    uniformMediaFormatRequired: true,
  },
} as const;

/**
 * Paquete unificado de permisos para Tech Provider (Meta App Review en un solo envío).
 * Cada permiso corresponde a una capacidad real del módulo de Marketing en Frant ERP.
 */
export const META_SOCIAL_PERMISSION_BUNDLE = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'instagram_basic',
  'instagram_content_publish',
  'read_insights',
  'instagram_manage_insights',
  'business_management',
  'ads_read',
  'ads_management',
  'leads_retrieval',
] as const;

export const META_API_REAL_LIMITS = {
  igStoriesAllowNativeStickers: false,
  whatsappStatusHasPublicApi: false,
  adLibraryApiCommercialRegionsOnly: ['EU', 'GB'],
} as const;

export interface PolicyCheckIssue {
  code: string;
  severity: 'blocker' | 'warning';
  matchedTerm: string;
  ruleRef: string;
  suggestion: string;
}

export interface PolicyCheckResult {
  status: 'approved' | 'warning' | 'blocked';
  issues: PolicyCheckIssue[];
}

const POLICY_PATTERNS: Array<{
  code: string;
  severity: 'blocker' | 'warning';
  regex: RegExp;
  ruleRef: string;
  suggestion: string;
}> = [
  {
    code: 'PERSONAL_ATTRIBUTES',
    severity: 'blocker',
    regex: /\b(sabemos que tienes|sufres de|tu acn[eé]|tu sobrepeso|tu enfermedad|tu deuda|tu problema visual|tienes dolores)\b/i,
    ruleRef: 'Meta Media Planning/Buying — Atributos Personales',
    suggestion:
      'Prohibido afirmar o implicar condiciones personales/médicas del usuario. Usa enfoque positivo: "Pensado para quienes pasan horas frente a pantallas".',
  },
  {
    code: 'MEDICAL_CURE_CLAIM',
    severity: 'blocker',
    regex: /\b(cura|curan|elimina tu dolor|quita la migra[nñ]a|sana|milagroso|100% garantizado|en 24\s*h(?:oras)?)\b/i,
    ruleRef: 'Meta Ad Standards — Resultados Poco Realistas / Salud',
    suggestion:
      'Eliminar promesas de cura rápida o resultados garantizados. Reemplazar por comodidad, asesoría profesional o beneficio verificable.',
  },
  {
    code: 'UNREALISTIC_FINANCIAL',
    severity: 'blocker',
    regex: /\b(dinero f[aá]cil|hazte rico|ingresos garantizados|multiplica tu dinero en d[ií]as)\b/i,
    ruleRef: 'Meta Ad Standards — Promesas Financieras Engañosas',
    suggestion:
      'Usar métricas reales de ahorro de tiempo, orden de caja o control de inventario sin promesas irreales.',
  },
  {
    code: 'BODY_SHAMING_OR_BEFORE_AFTER',
    severity: 'warning',
    regex: /\b(antes y despu[eé]s|baja \d+\s*kilos|cuerpo perfecto)\b/i,
    ruleRef: 'Meta Ad Standards — Salud e Imagen Corporal',
    suggestion:
      'Enfocar en bienestar diario, hábito saludable o asesoría nutricional sin comparaciones extremas.',
  },
];

/**
 * Validador determinista de políticas Meta ($0 IA, ejecución instantánea).
 */
export function evaluateMetaPolicyCompliance(
  text: string,
  opts?: { isNeutralEyewear?: boolean }
): PolicyCheckResult {
  const input = String(text || '');
  const issues: PolicyCheckIssue[] = [];

  for (const rule of POLICY_PATTERNS) {
    const match = input.match(rule.regex);
    if (match) {
      issues.push({
        code: rule.code,
        severity: rule.severity,
        matchedTerm: match[0],
        ruleRef: rule.ruleRef,
        suggestion: rule.suggestion,
      });
    }
  }

  if (
    opts?.isNeutralEyewear &&
    /\b(corrige la miop[ií]a|reemplaza tus gafas formuladas|cura el astigmatismo)\b/i.test(input)
  ) {
    issues.push({
      code: 'PRODUCT_PROMISE_MISMATCH',
      severity: 'blocker',
      matchedTerm: 'corrección óptica sin fórmula',
      ruleRef: 'Alineación Producto-Promesa (Óptica neutra vs formulada)',
      suggestion:
        'No prometer corrección óptica en monturas neutras sin fórmula; ofrecer filtro/comodidad o examen visual profesional.',
    });
  }

  const hasBlocker = issues.some((i) => i.severity === 'blocker');
  return {
    status: hasBlocker ? 'blocked' : issues.length > 0 ? 'warning' : 'approved',
    issues,
  };
}

/**
 * Resumen compacto (<320 tokens) para inyectar a Gemini sin gastar dinero enviando PDFs.
 */
export function buildCompactMetaRulesContext(macro: MacroObjective): string {
  const map = MACRO_TO_ODAX[macro];
  return [
    `META_RULES_2026:`,
    `- Objetivo Macro=${macro} -> ODAX=${map.odaxObjectives.join('/')} CTAs=${map.recommendedCtas.join('/')}`,
    `- Creatividad: ${map.creativeRule}`,
    `- Copy limits: Texto principal ideal <=${META_CREATIVE_SPECS.copyLimits.primaryTextRecommended} chars (max visible ${META_CREATIVE_SPECS.copyLimits.primaryTextMaxVisible}), Titulo <=${META_CREATIVE_SPECS.copyLimits.headlineMax}, Desc <=${META_CREATIVE_SPECS.copyLimits.descriptionMax}.`,
    `- SafeZones: Reels 9:16 (14% arriba, 35% abajo libre), Stories 9:16 (14% arriba, 20% abajo), Feed 4:5.`,
    `- Policies: Prohibido afirmar atributos personales ("tu acne/tu dolor"), curas medicas ("elimina dolor en 24h"), promesas garantizadas o discursos enganosos.`,
  ].join('\n');
}
