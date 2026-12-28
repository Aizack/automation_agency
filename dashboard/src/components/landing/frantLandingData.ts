export const LANDING_ASSETS = {
  heroDesktop: '/proposals/assets/frant_hero_desktop.jpg',
  heroMobile: '/proposals/assets/frant_hero_mobile.jpg',
  heroVideo: '/videos/frant-hero-explainer.mp4',
  heroVideoPoster: '/videos/frant-hero-poster.jpg',
  problemChaos: '/proposals/assets/frant_problem_chaos.jpg',
  solutionRelaxed: '/proposals/assets/frant_solution_relaxed.jpg',
  easy15Min: '/proposals/assets/frant_easy_15min.jpg',
  pricingGrowth: '/proposals/assets/frant_pricing_growth.jpg',
  sectorOptica: '/proposals/assets/vertical_optica_lujo.jpg',
  sectorModa: '/proposals/assets/hero_industrial_pos.jpg',
  sectorRestaurante: '/proposals/assets/vertical_gastronomia_kds.jpg',
} as const;

export interface SectorCardItem {
  id: number;
  badge: string;
  badgeBgClass: string;
  title: string;
  image: string;
  imageAlt: string;
  teaser: string;
  mobileTeaser: string;
  bullets: string[];
  mobileBullets: string[];
}

export const SECTOR_DECK_ITEMS: SectorCardItem[] = [
  {
    id: 0,
    badge: '01 · ÓPTICAS',
    badgeBgClass: 'bg-black/80',
    title: 'Ópticas y Salud Visual',
    image: LANDING_ASSETS.sectorOptica,
    imageAlt: 'Ópticas y Salud Visual',
    teaser: 'Vende más gafas y lentes sin perder pacientes ni enredarte con el laboratorio.',
    mobileTeaser: 'Fórmulas, laboratorio, recordatorios y abonos.',
    bullets: [
      'Historia clínica, fórmulas optométricas y seguimiento de órdenes de laboratorio en un solo clic.',
      'Recordatorios automáticos de citas y control anual por WhatsApp para que el paciente regrese.',
      'Venta en mostrador con abonos (plan separe/cartera) y factura electrónica o exenta bien configurada desde el primer día.',
    ],
    mobileBullets: [
      'Historia clínica, fórmulas y laboratorio en 1 clic.',
      'Recordatorios automáticos de cita por WhatsApp.',
      'Abonos en mostrador y factura electrónica o exenta.',
    ],
  },
  {
    id: 1,
    badge: '02 · MODA Y RETAIL',
    badgeBgClass: 'bg-[#D9381E]',
    title: 'Moda, Calzado y Comercio Retail',
    image: LANDING_ASSETS.sectorModa,
    imageAlt: 'Moda, Calzado y Comercio Retail',
    teaser: 'Controla tallas, colores y ventas por WhatsApp o Instagram sin vender lo que ya se agotó.',
    mobileTeaser: 'Tallas, colores, sedes y cobro por chat.',
    bullets: [
      'Inventario por referencia, talla y color actualizado en vivo entre mostrador, bodega y WhatsApp.',
      'Cobro flexible por WhatsApp (código QR, llave Bre-B/Nequi/Daviplata o link de tu pasarela) con confirmación de comprobantes respondiendo "ok" o "no".',
      'Traslados entre sedes en segundos y control de quién vende qué y cuánto comisiona.',
    ],
    mobileBullets: [
      'Inventario por talla y color actualizado en vivo.',
      'Cobro flexible por chat (QR, llave Bre-B o tu link) y control de abonos.',
      'Traslados entre sedes y comisiones de vendedores.',
    ],
  },
  {
    id: 2,
    badge: '03 · RESTAURANTES',
    badgeBgClass: 'bg-black/80',
    title: 'Restaurantes, Cafés y Domicilios',
    image: LANDING_ASSETS.sectorRestaurante,
    imageAlt: 'Restaurantes, Cafés y Domicilios',
    teaser: 'Mesas, cocina y domicilios sincronizados sin comandas perdidas ni errores de impuesto.',
    mobileTeaser: 'Mesas, cocina, impoconsumo y domicilios.',
    bullets: [
      'Toma pedidos en mesa, envía comandas directo a cocina y cobra rápido en horas pico.',
      'Impoconsumo (8%), IVA o No Responsable bien configurados por producto desde el inicio.',
      'Toma de pedidos por WhatsApp y hoja de ruta lista para tus repartidores.',
    ],
    mobileBullets: [
      'Mesas, comandas directo a cocina y cobro ágil.',
      'Impoconsumo (8%), IVA o No Responsable al día.',
      'Pedidos por WhatsApp y hoja de ruta para reparto.',
    ],
  },
];

export type PlanKey = 'esencial' | 'crecimiento' | 'escala';
export type BillingCycle = 'annual' | 'monthly';

export interface MobilePlanCardData {
  key: PlanKey;
  tag: string;
  badge: string;
  desc: string;
  price: string;
  numericValue: number;
  sub: string;
  cta: string;
  bullets: string[];
  tech: string;
}

export interface ElectronicPackageCatalogItem {
  code: string;
  category: 'fe_ds' | 'cune';
  name: string;
  docsLabel: string;
  docsCount: number;
  monthlyRateHint: string;
  annualPriceCop: number;
  monthlyEquivLabel: string;
  badge?: string;
  highVolume?: boolean;
}

export const DIAN_FE_CATALOG: ElectronicPackageCatalogItem[] = [
  {
    code: 'dian_fe_150',
    category: 'fe_ds',
    name: 'Inicio',
    docsLabel: '150 docs/año',
    docsCount: 150,
    monthlyRateHint: '~12 docs/mes · Vigencia 365 días',
    annualPriceCop: 189000,
    monthlyEquivLabel: '~$15.750/mes',
  },
  {
    code: 'dian_fe_400',
    category: 'fe_ds',
    name: 'Micro',
    docsLabel: '400 docs/año',
    docsCount: 400,
    monthlyRateHint: '~33 docs/mes · Vigencia 365 días',
    annualPriceCop: 219000,
    monthlyEquivLabel: '~$18.250/mes',
  },
  {
    code: 'dian_fe_1600',
    category: 'fe_ds',
    name: 'Emprendedor',
    docsLabel: '1.600 docs/año',
    docsCount: 1600,
    monthlyRateHint: '~133 docs/mes · Vigencia 365 días',
    annualPriceCop: 259000,
    monthlyEquivLabel: '~$21.580/mes',
    badge: '⭐ Recomendado',
  },
  {
    code: 'dian_fe_5000',
    category: 'fe_ds',
    name: 'Comercio',
    docsLabel: '5.000 docs/año',
    docsCount: 5000,
    monthlyRateHint: '~416 docs/mes · Vigencia 365 días',
    annualPriceCop: 339000,
    monthlyEquivLabel: '~$28.250/mes',
    badge: '🔥 Más elegido',
  },
  {
    code: 'dian_fe_15000',
    category: 'fe_ds',
    name: 'Cadena',
    docsLabel: '15.000 docs/año',
    docsCount: 15000,
    monthlyRateHint: '~1.250 docs/mes · Vigencia 365 días',
    annualPriceCop: 519000,
    monthlyEquivLabel: '~$43.250/mes',
  },
  {
    code: 'dian_fe_20000',
    category: 'fe_ds',
    name: 'Mayorista',
    docsLabel: '20.000 docs/año',
    docsCount: 20000,
    monthlyRateHint: '~1.666 docs/mes · Vigencia 365 días',
    annualPriceCop: 589000,
    monthlyEquivLabel: '~$49.080/mes',
  },
  {
    code: 'dian_fe_35000',
    category: 'fe_ds',
    name: 'Alto Volumen',
    docsLabel: '35.000 docs/año',
    docsCount: 35000,
    monthlyRateHint: '~2.916 docs/mes · Vigencia 365 días',
    annualPriceCop: 949000,
    monthlyEquivLabel: '~$79.080/mes',
    highVolume: true,
  },
  {
    code: 'dian_fe_50000',
    category: 'fe_ds',
    name: 'Corporativo',
    docsLabel: '50.000 docs/año',
    docsCount: 50000,
    monthlyRateHint: '~4.166 docs/mes · Vigencia 365 días',
    annualPriceCop: 1290000,
    monthlyEquivLabel: '~$107.500/mes',
    highVolume: true,
  },
  {
    code: 'dian_fe_80000',
    category: 'fe_ds',
    name: 'Gran Superficie',
    docsLabel: '80.000 docs/año',
    docsCount: 80000,
    monthlyRateHint: '~6.666 docs/mes · Vigencia 365 días',
    annualPriceCop: 1950000,
    monthlyEquivLabel: '~$162.500/mes',
    highVolume: true,
  },
  {
    code: 'dian_fe_120000',
    category: 'fe_ds',
    name: 'Enterprise',
    docsLabel: '120.000 docs/año',
    docsCount: 120000,
    monthlyRateHint: '~10.000 docs/mes · Vigencia 365 días',
    annualPriceCop: 2490000,
    monthlyEquivLabel: '~$207.500/mes',
    highVolume: true,
  },
];

export const DIAN_CUNE_CATALOG: ElectronicPackageCatalogItem[] = [
  {
    code: 'cune_24',
    category: 'cune',
    name: 'Hasta 2 empleados',
    docsLabel: '24 CUNE/año',
    docsCount: 24,
    monthlyRateHint: 'Hasta 2 emp/mes · Vigencia 365 días',
    annualPriceCop: 79000,
    monthlyEquivLabel: '~$6.580/mes',
  },
  {
    code: 'cune_60',
    category: 'cune',
    name: 'Hasta 5 empleados',
    docsLabel: '60 CUNE/año',
    docsCount: 60,
    monthlyRateHint: 'Hasta 5 emp/mes · Vigencia 365 días',
    annualPriceCop: 99000,
    monthlyEquivLabel: '~$8.250/mes',
  },
  {
    code: 'cune_120',
    category: 'cune',
    name: 'Hasta 10 empleados',
    docsLabel: '120 CUNE/año',
    docsCount: 120,
    monthlyRateHint: 'Hasta 10 emp/mes · Vigencia 365 días',
    annualPriceCop: 129000,
    monthlyEquivLabel: '~$10.750/mes',
    badge: '⭐ Recomendado',
  },
  {
    code: 'cune_300',
    category: 'cune',
    name: 'Hasta 25 empleados',
    docsLabel: '300 CUNE/año',
    docsCount: 300,
    monthlyRateHint: 'Hasta 25 emp/mes · Vigencia 365 días',
    annualPriceCop: 229000,
    monthlyEquivLabel: '~$19.080/mes',
  },
  {
    code: 'cune_480',
    category: 'cune',
    name: 'Hasta 40 empleados',
    docsLabel: '480 CUNE/año',
    docsCount: 480,
    monthlyRateHint: 'Hasta 40 emp/mes · Vigencia 365 días',
    annualPriceCop: 319000,
    monthlyEquivLabel: '~$26.580/mes',
    highVolume: true,
  },
  {
    code: 'cune_780',
    category: 'cune',
    name: 'Hasta 65 empleados',
    docsLabel: '780 CUNE/año',
    docsCount: 780,
    monthlyRateHint: 'Hasta 65 emp/mes · Vigencia 365 días',
    annualPriceCop: 439000,
    monthlyEquivLabel: '~$36.580/mes',
    highVolume: true,
  },
  {
    code: 'cune_1200',
    category: 'cune',
    name: 'Hasta 100 empleados',
    docsLabel: '1.200 CUNE/año',
    docsCount: 1200,
    monthlyRateHint: 'Hasta 100 emp/mes · Vigencia 365 días',
    annualPriceCop: 589000,
    monthlyEquivLabel: '~$49.080/mes',
    highVolume: true,
  },
];

export const OPERATIONAL_ADDONS_CATALOG = [
  {
    code: 'siigo_alegra',
    title: 'Conector Siigo / Alegra',
    priceLabel: '$49.000/mes',
    note: 'Gratis ($0) incluido en Escala',
  },
  {
    code: 'extra_branch',
    title: 'Sede adicional',
    priceLabel: '+$99.000/mes',
    note: 'Sin cláusulas ni trimestres previos',
  },
  {
    code: 'ai_recharge',
    title: 'Recarga IA +1.000 turnos',
    priceLabel: '+$29.900',
    note: 'Incluye +200 audios transcritos',
  },
];

export function getMobilePlanData(plan: PlanKey, cycle: BillingCycle): MobilePlanCardData {
  if (plan === 'esencial') {
    const price = cycle === 'annual' ? '$103.200' : '$129.000';
    const numericValue = cycle === 'annual' ? 1238400 : 129000;
    return {
      key: 'esencial',
      tag: 'ESENCIAL',
      badge: '',
      desc: 'Ideal para arrancar ordenado con 1 local',
      price,
      numericValue,
      sub:
        cycle === 'annual'
          ? 'facturado $1.238.400/año (-20% ahorro)'
          : '14 días gratis (DIAN Sandbox) · luego $129.000 mes a mes',
      cta: 'Probar 14 días gratis',
      bullets: [
        '1 sede · 3 usuarios operativos + 1 contador gratis.',
        'App Empleados hasta 5 colaboradores · 500 turnos IA + 100 audios/mes.',
        'POS, inventario, cartera, Modo Dueño y Documentos Soporte internos.',
        'Impuestos reales (IVA/INC/No Resp./Simple) + gastos con adjunto.',
        'Facturación DIAN y Nómina CUNE listas para usar (Sandbox gratis; paquetes anuales aparte desde $189.000/año).',
      ],
      tech: 'Impuestos dinámicos (IVA/INC/Simple), soporte técnico directo y conector Siigo/Alegra opcional (+$49k/mes).',
    };
  }

  if (plan === 'crecimiento') {
    const price = cycle === 'annual' ? '$215.200' : '$269.000';
    const numericValue = cycle === 'annual' ? 2582400 : 269000;
    return {
      key: 'crecimiento',
      tag: 'CRECIMIENTO ⭐',
      badge: 'EL MÁS ELEGIDO',
      desc: 'Para negocios en expansión que quieren saber cuánto ganan de verdad',
      price,
      numericValue,
      sub:
        cycle === 'annual'
          ? 'facturado $2.582.400/año (-20% ahorro)'
          : '14 días gratis (DIAN Sandbox) · luego $269.000 mes a mes',
      cta: 'Elegir Crecimiento (14 días gratis)',
      bullets: [
        '2 sedes (mismo NIT) · Usuarios y Empleados ILIMITADOS + 1 contador gratis.',
        'WhatsApp IA avanzado (1.500 turnos + 300 audios/mes) + Modo Dueño.',
        'Contabilidad formal NIIF/PUC + Libro Diario + Cierres de período, P&L real y Cuentas por Pagar + Retenciones.',
        'Reparto Pro y domicilios con evidencia + Campañas Meta CAPI.',
        'Facturación DIAN y Nómina CUNE listas para usar (Sandbox gratis; paquetes anuales aparte desde $189.000/año).',
      ],
      tech: 'Reportes por sede, terceros NIT/DV, sede adicional (+$99k/mes sin trimestre previo) y conector Siigo opcional (+$49k/mes).',
    };
  }

  const price = cycle === 'annual' ? '$439.200' : '$549.000';
  const numericValue = cycle === 'annual' ? 5270400 : 549000;
  return {
    key: 'escala',
    tag: 'ESCALA',
    badge: 'MULTI-EMPRESA & PUC',
    desc: 'Para empresas consolidadas, cadenas y contabilidad autónoma completa',
    price,
    numericValue,
    sub:
      cycle === 'annual'
        ? 'facturado $5.270.400/año (-20% ahorro)'
        : '14 días gratis (DIAN Sandbox) · luego $549.000 mes a mes',
    cta: 'Activar Escala (14 días gratis)',
    bullets: [
      '3 sedes incluidas (mismo NIT o NIT independiente; sede #4+ desde +$99k/mes) + ILIMITADOS.',
      'Contabilidad PUC + Libro Diario + Exógena DIAN (1001/1007) + Cierres de período.',
      'Nómina liquidada completa + Asesor Financiero IA CFO + 4.000 turnos IA / 800 audios/mes.',
      'Conector Siigo / Alegra incluido ($0 adicional).',
      'Facturación DIAN y Nómina CUNE listas para usar (Sandbox gratis; paquetes anuales aparte solo si transmites directo con Frant).',
    ],
    tech: 'Cierres bloqueables, cuantías 3 UVT, Art. 114-1 (10 SMLMV), parseo CVs y multi-NIT con paquetes DIAN aislados por emisor.',
  };
}

export interface FaqItem {
  question: string;
  mobileQuestion: string;
  answer: string;
  mobileAnswer: string;
  defaultOpen?: boolean;
}

export const FRANT_FAQS: FaqItem[] = [
  {
    question: '1. Ya uso Siigo o Alegra, ¿pierdo mi trabajo si me paso a Frant?',
    mobileQuestion: '¿Ya uso Siigo o Alegra, pierdo mi trabajo?',
    answer:
      'No. Puedes exportar tus clientes y productos en Excel/CSV para arrancar en minutos, y además contamos con conector directo hacia Siigo y Alegra (incluido gratis en Escala) sin tener que pagar paquetes Factus aparte.',
    mobileAnswer:
      'No. Importas Excel/CSV en minutos y tenemos conector directo hacia Siigo y Alegra (gratis en Escala) sin pagar bolsas Factus.',
    defaultOpen: true,
  },
  {
    question: '2. ¿La IA le puede responder disparates o inventar precios a mis clientes?',
    mobileQuestion: '¿La IA puede inventar precios?',
    answer:
      'No. Nuestra respuesta automática consulta únicamente tu catálogo, precios y existencias reales dentro de Frant; además, los menús y envíos de factura siguen flujos exactos sin improvisar y tú o tus vendedores pueden tomar el chat manualmente en cualquier momento.',
    mobileAnswer:
      'No. Consulta solo tu catálogo y existencias reales en Frant y puedes tomar el chat manualmente en cualquier momento.',
  },
  {
    question: '3. ¿Tengo que comprar un certificado digital aparte para facturar ante la DIAN?',
    mobileQuestion: '¿Compro certificado digital aparte?',
    answer:
      'No. Todos los paquetes anuales DIAN (desde $189.000/año para FE/DS con 150 docs y desde $79.000/año para Nómina CUNE) incluyen el certificado digital mediante nuestro aliado Factus sin costo adicional, con 365 días de vigencia por NIT.',
    mobileAnswer: 'No. Todos los paquetes anuales DIAN y CUNE incluyen el certificado digital vía Factus ($0 adicional).',
  },
  {
    question: '4. ¿Cómo funcionan los 14 días gratis y qué pasa si decido cancelar?',
    mobileQuestion: '¿Cómo cancelo en los 14 días gratis?',
    answer:
      'Pruebas Frant durante 14 días sin cobro. Dos días antes de terminar la prueba (Día 12) te avisamos por WhatsApp y correo. Si decides no continuar, cancelas tú mismo en 1 clic desde tu panel, sin llamadas incómodas ni cláusulas ocultas.',
    mobileAnswer:
      'Aviso en el Día 12 por WhatsApp y correo; cancelas tú mismo en 1 clic desde tu panel sin llamadas.',
  },
  {
    question: '5. ¿Qué pasa si un año emito más documentos o vendo más en pesos?',
    mobileQuestion: '¿Me cobran multas si vendo más?',
    answer:
      'A diferencia de otros programas, en Frant jamás te obligamos a subir de plan por el monto total en pesos que vendas. Si necesitas más documentos electrónicos en el año, simplemente adquieres un paquete anual adicional desde $189.000/año y tus folios se acumulan.',
    mobileAnswer:
      'Jamás por monto en pesos. Si necesitas más folios DIAN agregas otro paquete anual desde $189.000/año y se acumulan.',
  },
  {
    question: '6. ¿Debo pagar Facturación Electrónica si aún no facturo ante la DIAN o si ya facturo en otro sistema?',
    mobileQuestion: '¿Debo pagar DIAN si aún no la uso?',
    answer:
      'No. Los planes mensuales ($129.000, $269.000 y $549.000/mes) operan completos con POS, inventario y DIAN en Sandbox sin exigir paquetes DIAN. Solo compras tu bolsa anual FE o CUNE por aparte cuando emitas en producción con Frant; y si pausas o cambias de plan, tus folios pagados se conservan durante sus 365 días.',
    mobileAnswer:
      'No. Operas completo en POS/Sandbox desde $129.000/mes y solo compras tu paquete anual FE o CUNE aparte cuando decidas emitir ante la DIAN.',
  },
];
