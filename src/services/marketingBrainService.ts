import { GoogleGenAI } from '@google/genai';
import { pool } from '../database/postgres';
import {
  GEMINI_TOOLS_MODELS,
  buildGeminiConfig,
} from '../config/geminiModels';
import {
  MacroObjective,
  MACRO_TO_ODAX,
  buildCompactMetaRulesContext,
  evaluateMetaPolicyCompliance,
} from '../config/marketingMetaRules';

export interface SkuViabilityItem {
  id: string;
  name: string;
  sku: string | null;
  productType: string;
  imageUrl: string | null;
  stock: number;
  reservedStock: number;
  availableStock: number;
  price: number;
  promoDiscount: number;
  effectivePrice: number;
  costPrice: number;
  unitMarginCop: number;
  status: 'critical_stock' | 'low_stock' | 'viable' | 'viable_service';
  recommendation: string;
  isFeatured: boolean;
  isVisibleWeb: boolean;
}

export interface Receptacle0Diagnosis {
  clientId: string;
  brandVertical: string;
  budgetCop: number;
  logisticsCostCop: number;
  avgHistoricalDeliveryFee: number;
  skus: SkuViabilityItem[];
  summary: {
    overallStatus: 'critical_stock' | 'low_stock' | 'viable';
    canRunPaidProductAds: boolean;
    headline: string;
    actionAdvice: string;
    breakEvenUnits: number;
    targetUnits2x: number;
    targetRevenue2xCop: number;
    avgUnitMarginCop: number;
  };
  salesGoal: {
    id: string | null;
    monthYear: string;
    targetAmount: number;
    currentAmount: number;
    progressPct: number;
  };
  ecommerceMetrics: {
    webOrdersCount: number;
    webRevenueCop: number;
    featuredProductsCount: number;
  };
  historicalWinners: Array<{
    angle: string;
    closedLeads: number;
    revenueCop: number;
  }>;
}

export interface BrainCascadeInput {
  clientId: string;
  sessionId?: string;
  title?: string;
  macroObjective: MacroObjective;
  skuIds?: string[];
  budgetCop: number;
  logisticsCostCop?: number;
  proposedCopy?: string;
  aiMode?: 'api' | 'mcp';
}

function getGenAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

function estimateFlashCostUsd(tokensIn: number, tokensOut: number): number {
  return Number(((tokensIn * 0.75 + tokensOut * 3.75) / 1_000_000).toFixed(6));
}

export class MarketingBrainService {
  /**
   * RECEPTÁCULO 0 ($0 IA): Diagnóstico determinista SQL + Reglas duras
   * Cruza inventario disponible, costo real, logística/envío, metas de ventas y e-commerce /c/.
   */
  static async diagnoseErpViability(
    clientId: string,
    opts?: { skuIds?: string[]; budgetCop?: number; logisticsCostCop?: number }
  ): Promise<Receptacle0Diagnosis> {
    const budgetCop = Math.max(0, Number(opts?.budgetCop ?? 300000));

    // 1. Perfil del negocio y vertical
    const clientRes = await pool.query(
      `SELECT id, category FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const brandVertical = String(clientRes.rows[0]?.category || 'optica');

    // 2. Promedio histórico real de envío (invoices.delivery_fee)
    const feeRes = await pool.query(
      `SELECT COALESCE(ROUND(AVG(delivery_fee)), 0) AS avg_fee
       FROM invoices
       WHERE client_id = $1 AND COALESCE(delivery_fee, 0) > 0
         AND created_at >= NOW() - INTERVAL '90 days'`,
      [clientId]
    );
    const avgHistoricalDeliveryFee = Number(feeRes.rows[0]?.avg_fee || 0);
    const logisticsCostCop =
      opts?.logisticsCostCop !== undefined
        ? Math.max(0, Number(opts.logisticsCostCop))
        : avgHistoricalDeliveryFee || 15000;

    // 3. Productos seleccionados o catálogo principal del cliente
    const hasFilter = Array.isArray(opts?.skuIds) && opts!.skuIds!.length > 0;
    const prodRes = await pool.query(
      hasFilter
        ? `SELECT id, name, sku, price, stock,
                  COALESCE(reserved_stock, 0) AS reserved_stock,
                  COALESCE(cost_price, 0) AS cost_price,
                  COALESCE(promo_discount, 0) AS promo_discount,
                  COALESCE(product_type, 'product') AS product_type,
                  image_url,
                  COALESCE(is_featured, false) AS is_featured,
                  COALESCE(is_visible_web, true) AS is_visible_web
           FROM products
           WHERE client_id = $1 AND id::text = ANY($2::text[])
           ORDER BY stock DESC, name ASC`
        : `SELECT id, name, sku, price, stock,
                  COALESCE(reserved_stock, 0) AS reserved_stock,
                  COALESCE(cost_price, 0) AS cost_price,
                  COALESCE(promo_discount, 0) AS promo_discount,
                  COALESCE(product_type, 'product') AS product_type,
                  image_url,
                  COALESCE(is_featured, false) AS is_featured,
                  COALESCE(is_visible_web, true) AS is_visible_web
           FROM products
           WHERE client_id = $1
           ORDER BY is_featured DESC, stock DESC, created_at DESC
           LIMIT 25`,
      hasFilter ? [clientId, opts!.skuIds] : [clientId]
    );

    const skus: SkuViabilityItem[] = prodRes.rows.map((p: any) => {
      const stock = Number(p.stock || 0);
      const reservedStock = Number(p.reserved_stock || 0);
      const availableStock = Math.max(0, stock - reservedStock);
      const price = Number(p.price || 0);
      const promoDiscount = Number(p.promo_discount || 0);
      const effectivePrice = Math.max(0, Math.round(price * (1 - promoDiscount / 100)));
      const costPrice = Number(p.cost_price || 0);
      const productType = String(p.product_type || 'product');
      const isService =
        productType === 'service' ||
        /examen|consulta|servicio|plan|mensual|software/i.test(String(p.name || ''));

      const shippingForUnit = isService ? 0 : logisticsCostCop;
      const estimatedCost = costPrice > 0 ? costPrice : Math.round(effectivePrice * 0.45);
      const unitMarginCop = effectivePrice - estimatedCost - shippingForUnit;

      let status: SkuViabilityItem['status'] = 'viable';
      let recommendation =
        'Stock suficiente para pauta Click-to-WhatsApp y catálogo web /c/.';

      if (isService) {
        status = 'viable_service';
        recommendation =
          'Servicio escalable sin límite de unidad física: ideal para captar citas y luego convertir en tienda.';
      } else if (availableStock <= 2) {
        status = 'critical_stock';
        recommendation =
          availableStock === 0
            ? 'Sin stock disponible: NO promocionar.'
            : `Stock único (${availableStock} ud): bloquear pauta paga directa al SKU; usar solo Reels/Stories orgánicos locales o Estado WA.`;
      } else if (availableStock <= 9) {
        status = 'low_stock';
        recommendation = `Stock acotado (${availableStock} uds): pauta local controlada con kill-switch automático al bajar a 1 ud.`;
      }

      return {
        id: String(p.id),
        name: String(p.name),
        sku: p.sku || null,
        productType: isService ? 'service' : productType,
        imageUrl: p.image_url || null,
        stock,
        reservedStock,
        availableStock,
        price,
        promoDiscount,
        effectivePrice,
        costPrice,
        unitMarginCop,
        status,
        recommendation,
        isFeatured: Boolean(p.is_featured),
        isVisibleWeb: Boolean(p.is_visible_web),
      };
    });

    // 4. Metas de ventas mensuales (sales_goals)
    const now = new Date();
    const monthYear = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const goalRes = await pool.query(
      `SELECT id, target_amount, current_amount
       FROM sales_goals
       WHERE client_id = $1 AND month_year = $2
       ORDER BY created_at DESC LIMIT 1`,
      [clientId, monthYear]
    );
    const goalRow = goalRes.rows[0];
    const targetAmount = Number(goalRow?.target_amount || 0);
    const currentAmount = Number(goalRow?.current_amount || 0);
    const progressPct =
      targetAmount > 0 ? Math.min(100, Math.round((currentAmount / targetAmount) * 100)) : 0;

    // 5. E-commerce /c/:slug
    const ecomRes = await pool.query(
      `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(total_amount), 0) AS rev
       FROM invoices
       WHERE client_id = $1 AND order_source = 'web_catalog'
         AND created_at >= NOW() - INTERVAL '30 days'`,
      [clientId]
    );
    const featuredProductsCount = skus.filter((s) => s.isFeatured).length;

    // 6. Backpropagation histórico (qué ángulos realmente cerraron ventas)
    const winRes = await pool.query(
      `SELECT COALESCE(a.angle, 'general') AS angle,
              COUNT(l.id)::int AS closed_leads,
              COALESCE(SUM(l.revenue_cop), 0) AS revenue_cop
       FROM marketing_leads l
       LEFT JOIN marketing_brain_sessions s ON l.session_id = s.id
       LEFT JOIN marketing_creative_assets a ON a.session_id = s.id
       WHERE l.client_id = $1 AND l.stage = 'cerrado'
       GROUP BY COALESCE(a.angle, 'general')
       ORDER BY revenue_cop DESC
       LIMIT 5`,
      [clientId]
    );

    // 7. Regla global de viabilidad para el set seleccionado
    const scalableCount = skus.filter(
      (s) => s.status === 'viable' || s.status === 'viable_service'
    ).length;
    const lowCount = skus.filter((s) => s.status === 'low_stock').length;
    const criticalCount = skus.filter((s) => s.status === 'critical_stock').length;

    const positiveMargins = skus.filter((s) => s.unitMarginCop > 0);
    const avgUnitMarginCop =
      positiveMargins.length > 0
        ? Math.round(
            positiveMargins.reduce((acc, s) => acc + s.unitMarginCop, 0) /
              positiveMargins.length
          )
        : 0;
    const avgEffectivePrice =
      skus.length > 0
        ? Math.round(skus.reduce((acc, s) => acc + s.effectivePrice, 0) / skus.length)
        : 0;

    const breakEvenUnits =
      avgUnitMarginCop > 0 ? Math.max(1, Math.ceil(budgetCop / avgUnitMarginCop)) : 0;
    const targetUnits2x =
      avgUnitMarginCop > 0
        ? Math.max(breakEvenUnits + 1, Math.ceil((budgetCop * 2) / avgUnitMarginCop))
        : 0;
    const targetRevenue2xCop = targetUnits2x * avgEffectivePrice;

    let overallStatus: Receptacle0Diagnosis['summary']['overallStatus'] = 'viable';
    let canRunPaidProductAds = true;
    let headline = 'Inventario y margen aptos para pauta escalable y E-commerce';
    let actionAdvice =
      'Activa campañas CTWA o tráfico a /c/:slug monitoreando punto de equilibrio y CAPI.';

    if (skus.length === 0) {
      overallStatus = 'low_stock';
      canRunPaidProductAds = false;
      headline = 'No hay productos seleccionados o cargados aún en inventario';
      actionAdvice = 'Agrega productos con costo y stock o enfoca la campaña en tus servicios.';
    } else if (scalableCount === 0 && lowCount === 0 && criticalCount > 0) {
      overallStatus = 'critical_stock';
      canRunPaidProductAds = false;
      headline = `Alerta crítica de stock (${criticalCount} SKU con 0–2 uds): pauta paga por SKU bloqueada`;
      actionAdvice =
        'No inviertas pauta en piezas únicas (evita ventas caídas). Usa Reels/Stories orgánicos locales, Estado de WhatsApp o promueve un Servicio (ej. Examen Visual + vitrina).';
    } else if (criticalCount > 0 || (scalableCount === 0 && lowCount > 0)) {
      overallStatus = 'low_stock';
      canRunPaidProductAds = true;
      headline = 'Viabilidad condicionada: usa pauta local acotada y excluye SKUs de 1–2 uds';
      actionAdvice =
        'Publicita los SKUs con profundidad o servicios; deja las piezas únicas únicamente para contenido orgánico.';
    }

    return {
      clientId,
      brandVertical,
      budgetCop,
      logisticsCostCop,
      avgHistoricalDeliveryFee,
      skus,
      summary: {
        overallStatus,
        canRunPaidProductAds,
        headline,
        actionAdvice,
        breakEvenUnits,
        targetUnits2x,
        targetRevenue2xCop,
        avgUnitMarginCop,
      },
      salesGoal: {
        id: goalRow?.id || null,
        monthYear,
        targetAmount,
        currentAmount,
        progressPct,
      },
      ecommerceMetrics: {
        webOrdersCount: Number(ecomRes.rows[0]?.cnt || 0),
        webRevenueCop: Number(ecomRes.rows[0]?.rev || 0),
        featuredProductsCount,
      },
      historicalWinners: winRes.rows.map((r: any) => ({
        angle: String(r.angle),
        closedLeads: Number(r.closed_leads || 0),
        revenueCop: Number(r.revenue_cop || 0),
      })),
    };
  }

  /**
   * MOTOR DAG EN CASCADA + RAMAS EN PARALELO:
   * Receptáculo 0 (SQL) -> Receptáculo 1 (Objetivo ODAX) -> [2A Estrategia || 2B Policy || 2C Audiencia]
   */
  static async runBrainCascade(input: BrainCascadeInput) {
    const aiMode = input.aiMode || 'api';
    const diagnosis = await this.diagnoseErpViability(input.clientId, {
      skuIds: input.skuIds,
      budgetCop: input.budgetCop,
      logisticsCostCop: input.logisticsCostCop,
    });

    const odax = MACRO_TO_ODAX[input.macroObjective];
    const selectedSkus = diagnosis.skus.slice(0, 5);
    const title =
      input.title ||
      (selectedSkus[0]
        ? `${selectedSkus[0].name} · ${input.macroObjective.toUpperCase()}`
        : `Campaña ${input.macroObjective}`);

    // Crear o actualizar sesión maestra del cerebro
    let sessionId = input.sessionId;
    if (!sessionId) {
      const ins = await pool.query(
        `INSERT INTO marketing_brain_sessions
         (client_id, title, brand_vertical, macro_objective, sku_ids, budget_cop, logistics_cost_cop,
          break_even_units, target_units_2x, linked_sales_goal_id, viability_status, viability_summary, status, ai_mode)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12::jsonb, 'ready', $13)
         RETURNING id`,
        [
          input.clientId,
          title,
          diagnosis.brandVertical,
          input.macroObjective,
          JSON.stringify(input.skuIds || selectedSkus.map((s) => s.id)),
          diagnosis.budgetCop,
          diagnosis.logisticsCostCop,
          diagnosis.summary.breakEvenUnits,
          diagnosis.summary.targetUnits2x,
          diagnosis.salesGoal.id,
          diagnosis.summary.overallStatus,
          JSON.stringify(diagnosis.summary),
          aiMode,
        ]
      );
      sessionId = String(ins.rows[0].id);
    } else {
      await pool.query(
        `UPDATE marketing_brain_sessions
         SET title = $3, macro_objective = $4, sku_ids = $5::jsonb,
             budget_cop = $6, logistics_cost_cop = $7,
             break_even_units = $8, target_units_2x = $9,
             viability_status = $10, viability_summary = $11::jsonb,
             ai_mode = $12, updated_at = NOW()
         WHERE id = $1 AND client_id = $2`,
        [
          sessionId,
          input.clientId,
          title,
          input.macroObjective,
          JSON.stringify(input.skuIds || selectedSkus.map((s) => s.id)),
          diagnosis.budgetCop,
          diagnosis.logisticsCostCop,
          diagnosis.summary.breakEvenUnits,
          diagnosis.summary.targetUnits2x,
          diagnosis.summary.overallStatus,
          JSON.stringify(diagnosis.summary),
          aiMode,
        ]
      );
    }

    // Guardar nodos 0 y 1 ($0 IA)
    await this.upsertNode(sessionId, input.clientId, 'receptacle_0', [], 'completed', 'sql_rules', 0, 0, {}, diagnosis.summary, []);
    await this.upsertNode(sessionId, input.clientId, 'receptacle_1', ['receptacle_0'], 'completed', 'odax_rules', 0, 0, { macroObjective: input.macroObjective }, odax, []);

    // Ejecutar 3 ramas en paralelo (Promise.all)
    const [branch2A, branch2B, branch2C] = await Promise.all([
      this.runBranch2AStrategy(diagnosis, input.macroObjective, selectedSkus, aiMode),
      this.runBranch2BPolicy(diagnosis, input.proposedCopy || '', selectedSkus),
      this.runBranch2CAudience(input.clientId, input.macroObjective, diagnosis),
    ]);

    await Promise.all([
      this.upsertNode(
        sessionId,
        input.clientId,
        'node_2a_strategy',
        ['receptacle_0', 'receptacle_1'],
        'completed',
        branch2A.modelUsed,
        branch2A.tokensIn,
        branch2A.tokensOut,
        { macroObjective: input.macroObjective, skus: selectedSkus.map((s) => s.name) },
        branch2A.output,
        []
      ),
      this.upsertNode(
        sessionId,
        input.clientId,
        'node_2b_policy',
        ['receptacle_1'],
        branch2B.status === 'blocked' ? 'warning' : 'completed',
        'deterministic_policy_engine',
        0,
        0,
        { textChecked: input.proposedCopy || '' },
        branch2B,
        branch2B.issues
      ),
      this.upsertNode(
        sessionId,
        input.clientId,
        'node_2c_audience',
        ['receptacle_0', 'receptacle_1'],
        'completed',
        'sql_segmentation',
        0,
        0,
        { macroObjective: input.macroObjective },
        branch2C,
        []
      ),
    ]);

    const totalTokens = branch2A.tokensIn + branch2A.tokensOut;
    const totalCostUsd = estimateFlashCostUsd(branch2A.tokensIn, branch2A.tokensOut);

    await pool.query(
      `UPDATE marketing_brain_sessions
       SET total_tokens_used = $2, estimated_cost_usd = $3, updated_at = NOW()
       WHERE id = $1`,
      [sessionId, totalTokens, totalCostUsd]
    );

    return {
      sessionId,
      diagnosis,
      odax,
      nodes: {
        receptacle_0: diagnosis.summary,
        receptacle_1: odax,
        node_2a_strategy: branch2A.output,
        node_2b_policy: branch2B,
        node_2c_audience: branch2C,
      },
      costMetrics: {
        aiMode,
        modelUsed: branch2A.modelUsed,
        tokensIn: branch2A.tokensIn,
        tokensOut: branch2A.tokensOut,
        estimatedCostUsd: totalCostUsd,
      },
    };
  }

  private static async runBranch2AStrategy(
    diagnosis: Receptacle0Diagnosis,
    macro: MacroObjective,
    skus: SkuViabilityItem[],
    aiMode: 'api' | 'mcp'
  ) {
    const skuListTxt = skus
      .map((s) => `${s.name} (stock=${s.availableStock}, precio=${s.effectivePrice}, tipo=${s.productType})`)
      .join('; ');
    const winnersTxt =
      diagnosis.historicalWinners.length > 0
        ? diagnosis.historicalWinners.map((w) => `${w.angle}: $${w.revenueCop}`).join(', ')
        : 'Sin cierres previos registrados aún';

    const fallbackOutput = {
      uniqueMechanism: diagnosis.summary.canRunPaidProductAds
        ? 'Diagnóstico y asesoría personalizada conectada a disponibilidad real en sede y entrega segura.'
        : 'Atención consultiva / piezas exclusivas de vitrina sin riesgo de ruptura de inventario.',
      recommendedRoute: diagnosis.summary.canRunPaidProductAds
        ? 'WhatsApp CTWA + Catálogo /c/'
        : 'Orgánico Local (Reels 9:16 + Estados WA) o Servicio',
      angles: [
        {
          angle: 'oferta',
          hook: diagnosis.summary.canRunPaidProductAds
            ? 'Stock real hoy · Entrega rápida'
            : 'Pieza exclusiva en vitrina hoy',
          primaryText:
            'Consulta disponibilidad real en nuestra tienda y recibe asesoría directa sin filas ni demoras.',
          headline: 'Asesoría + Reserva por WhatsApp',
        },
        {
          angle: 'gustos',
          hook: 'Elige el estilo ideal para tu ritmo diario',
          primaryText:
            'Te ayudamos a elegir la referencia perfecta según tu gusto y uso cotidiano.',
          headline: 'Ver opciones disponibles',
        },
      ],
      backpropNote: `Histórico de cierres aplicado: ${winnersTxt}`,
    };

    const ai = aiMode === 'api' ? getGenAiClient() : null;
    if (!ai) {
      return {
        modelUsed: aiMode === 'mcp' ? 'mcp_local_deferred' : 'rules_fallback',
        tokensIn: 0,
        tokensOut: 0,
        output: fallbackOutput,
      };
    }

    const prompt = `${buildCompactMetaRulesContext(macro)}
NEGOCIO: vertical=${diagnosis.brandVertical}, estado_stock=${diagnosis.summary.overallStatus}, pauta_paga_producto_viable=${diagnosis.summary.canRunPaidProductAds}, equilibrio_ventas=${diagnosis.summary.breakEvenUnits}.
PRODUCTOS: ${skuListTxt || 'Servicios generales del negocio'}
GANADORES_HISTORICOS: ${winnersTxt}

Devuelve SOLO JSON válido con esta forma exacta:
{
  "uniqueMechanism": "string corta (<140 chars)",
  "recommendedRoute": "string corta",
  "angles": [
    { "angle": "salud|moda|nutricion|gustos|oferta", "hook": "<=40 chars", "primaryText": "<=125 chars", "headline": "<=40 chars" },
    { "angle": "salud|moda|nutricion|gustos|oferta", "hook": "<=40 chars", "primaryText": "<=125 chars", "headline": "<=40 chars" }
  ],
  "backpropNote": "1 frase corta"
}`;

    for (const model of GEMINI_TOOLS_MODELS) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: prompt,
          config: buildGeminiConfig(model, {
            temperature: 0.4,
            responseMimeType: 'application/json',
          }),
        });
        const raw = res.text || '';
        const parsed = JSON.parse(raw);
        const tokensIn = Number(res.usageMetadata?.promptTokenCount || 0);
        const tokensOut = Number(res.usageMetadata?.candidatesTokenCount || 0);
        return { modelUsed: model, tokensIn, tokensOut, output: parsed };
      } catch (err: any) {
        console.warn(`[MarketingBrain 2A] Fallo con modelo ${model}:`, err?.message || err);
      }
    }

    return {
      modelUsed: 'rules_fallback',
      tokensIn: 0,
      tokensOut: 0,
      output: fallbackOutput,
    };
  }

  private static async runBranch2BPolicy(
    diagnosis: Receptacle0Diagnosis,
    proposedCopy: string,
    skus: SkuViabilityItem[]
  ) {
    const isOptica = diagnosis.brandVertical === 'optica';
    const checkText =
      proposedCopy ||
      skus.map((s) => `${s.name} ${s.recommendation}`).join(' ');
    return evaluateMetaPolicyCompliance(checkText, {
      isNeutralEyewear: isOptica,
    });
  }

  private static async runBranch2CAudience(
    clientId: string,
    macro: MacroObjective,
    diagnosis: Receptacle0Diagnosis
  ) {
    const [custRes, quoteRes, unsubRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS optin_total
         FROM crm_customers
         WHERE client_id = $1 AND COALESCE(marketing_unsubscribed, FALSE) = FALSE`,
        [clientId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS pending_quotes
         FROM invoices
         WHERE client_id = $1 AND status = 'pending'
           AND created_at >= NOW() - INTERVAL '30 days'`,
        [clientId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS unsub_total
         FROM crm_customers
         WHERE client_id = $1 AND COALESCE(marketing_unsubscribed, FALSE) = TRUE`,
        [clientId]
      ),
    ]);

    const optInCount = Number(custRes.rows[0]?.optin_total || 0);
    const pendingQuotes = Number(quoteRes.rows[0]?.pending_quotes || 0);
    const unsubCount = Number(unsubRes.rows[0]?.unsub_total || 0);

    let destinationChannel = 'WhatsApp CTWA + Catálogo /c/:slug';
    if (!diagnosis.summary.canRunPaidProductAds) {
      destinationChannel = 'Reels/Stories Orgánico + Estado WA + Cita de Servicio';
    } else if (macro === 'engagement') {
      destinationChannel = 'WhatsApp Cloud API (Plantillas / Flows Opt-In)';
    }

    return {
      destinationChannel,
      optInCount,
      pendingQuotesCount: pendingQuotes,
      excludedOptOutCount: unsubCount,
      segments: [
        {
          key: 'all_optin',
          label: 'Base completa con Opt-In',
          count: optInCount,
        },
        {
          key: 'pending_quotes',
          label: 'Cotizaciones / saldos pendientes (30d)',
          count: pendingQuotes,
        },
      ],
    };
  }

  private static async upsertNode(
    sessionId: string,
    clientId: string,
    nodeKey: string,
    parentKeys: string[],
    status: string,
    modelUsed: string,
    tokensIn: number,
    tokensOut: number,
    inputSnapshot: any,
    outputJson: any,
    policyWarnings: any[]
  ) {
    await pool.query(
      `INSERT INTO marketing_campaign_nodes
       (session_id, client_id, node_key, parent_keys, status, model_used, tokens_in, tokens_out, input_snapshot, output_json, policy_warnings)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb)
       ON CONFLICT (session_id, node_key)
       DO UPDATE SET
         status = EXCLUDED.status,
         model_used = EXCLUDED.model_used,
         tokens_in = EXCLUDED.tokens_in,
         tokens_out = EXCLUDED.tokens_out,
         input_snapshot = EXCLUDED.input_snapshot,
         output_json = EXCLUDED.output_json,
         policy_warnings = EXCLUDED.policy_warnings,
         updated_at = NOW()`,
      [
        sessionId,
        clientId,
        nodeKey,
        JSON.stringify(parentKeys),
        status,
        modelUsed,
        tokensIn,
        tokensOut,
        JSON.stringify(inputSnapshot || {}),
        JSON.stringify(outputJson || {}),
        JSON.stringify(policyWarnings || []),
      ]
    );
  }

  /**
   * Pulso ejecutivo del Dashboard Marketing + Alertas Kill-Switch reales.
   */
  static async getStudioOverview(clientId: string) {
    const [
      leadsStatsRes,
      assetsRes,
      sessionsRes,
      killSwitchRes,
      fieldVisitsRes,
      diagnosis,
    ] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total_leads,
                COUNT(*) FILTER (WHERE stage = 'caliente')::int AS hot_leads,
                COUNT(*) FILTER (WHERE stage = 'cerrado')::int AS closed_leads,
                COUNT(*) FILTER (WHERE capi_status = 'sent')::int AS capi_sent,
                COALESCE(SUM(revenue_cop), 0) AS attributed_revenue
         FROM marketing_leads WHERE client_id = $1`,
        [clientId]
      ),
      pool.query(
        `SELECT id, title, format, angle, channel, status, scheduled_for, policy_status, meta_post_id, meta_ig_media_id, created_at
         FROM marketing_creative_assets
         WHERE client_id = $1
         ORDER BY created_at DESC LIMIT 12`,
        [clientId]
      ),
      pool.query(
        `SELECT id, title, macro_objective, budget_cop, viability_status, total_tokens_used, estimated_cost_usd, created_at
         FROM marketing_brain_sessions
         WHERE client_id = $1
         ORDER BY created_at DESC LIMIT 8`,
        [clientId]
      ),
      pool.query(
        `SELECT id, name, stock, COALESCE(reserved_stock, 0) AS reserved_stock
         FROM products
         WHERE client_id = $1 AND COALESCE(product_type, 'product') != 'service'
           AND (COALESCE(stock, 0) - COALESCE(reserved_stock, 0)) <= 2
         ORDER BY stock ASC LIMIT 10`,
        [clientId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS total_visits
         FROM field_visits
         WHERE client_id = $1 AND created_at >= NOW() - INTERVAL '30 days'`,
        [clientId]
      ),
      this.diagnoseErpViability(clientId),
    ]);

    const leadRow = leadsStatsRes.rows[0] || {};
    return {
      kpis: {
        totalLeads: Number(leadRow.total_leads || 0),
        hotLeads: Number(leadRow.hot_leads || 0),
        closedLeads: Number(leadRow.closed_leads || 0),
        capiSentCount: Number(leadRow.capi_sent || 0),
        attributedRevenueCop: Number(leadRow.attributed_revenue || 0),
        webCatalogOrders30d: diagnosis.ecommerceMetrics.webOrdersCount,
        webCatalogRevenue30d: diagnosis.ecommerceMetrics.webRevenueCop,
        fieldVisits30d: Number(fieldVisitsRes.rows[0]?.total_visits || 0),
      },
      salesGoal: diagnosis.salesGoal,
      killSwitchAlerts: killSwitchRes.rows.map((p: any) => ({
        productId: String(p.id),
        name: String(p.name),
        availableStock: Math.max(0, Number(p.stock || 0) - Number(p.reserved_stock || 0)),
      })),
      recentAssets: assetsRes.rows,
      recentSessions: sessionsRes.rows,
      historicalWinners: diagnosis.historicalWinners,
    };
  }
}
