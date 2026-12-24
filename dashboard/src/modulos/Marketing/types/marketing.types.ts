export type MarketingViewId =
  | 'overview'
  | 'brain'
  | 'studio'
  | 'whatsapp'
  | 'planner'
  | 'adspy'
  | 'science';

export type MacroObjective = 'reach' | 'sales' | 'engagement';
export type CreativeAngleKey = 'salud' | 'moda' | 'nutricion' | 'gustos' | 'oferta';
export type CreativeFormatKey = 'post' | 'carousel' | 'reel' | 'story' | 'wa_status';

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

export interface MarketingOverviewData {
  kpis: {
    totalLeads: number;
    hotLeads: number;
    closedLeads: number;
    capiSentCount: number;
    attributedRevenueCop: number;
    webCatalogOrders30d: number;
    webCatalogRevenueCop: number;
    fieldVisits30d: number;
  };
  salesGoal: {
    id: string | null;
    monthYear: string;
    targetAmount: number;
    currentAmount: number;
    progressPct: number;
  };
  killSwitchAlerts: Array<{
    productId: string;
    name: string;
    availableStock: number;
  }>;
  recentAssets: MarketingAssetRow[];
  recentSessions: any[];
  historicalWinners: Array<{ angle: string; closedLeads: number; revenueCop: number }>;
}

export interface MarketingAssetRow {
  id: string;
  title: string;
  format: CreativeFormatKey;
  angle: string;
  product_ids: string[];
  hook_text: string | null;
  primary_text: string | null;
  headline: string | null;
  media_urls: string[];
  channel: string;
  scheduled_for: string | null;
  meta_post_id: string | null;
  meta_ig_media_id: string | null;
  policy_status: string;
  status: string;
  created_at: string;
}

export interface MarketingLeadRow {
  id: string;
  customer_name: string | null;
  customer_phone: string | null;
  source_channel: string;
  ctwa_clid: string | null;
  ad_headline: string | null;
  score: number;
  stage: string;
  capi_status: string;
  capi_event_name: string | null;
  revenue_cop: number;
  created_at: string;
}

export interface MetaConnectionStatus {
  whatsapp: {
    connected: boolean;
    wabaId: string | null;
    phoneNumberId: string | null;
  };
  social: {
    connected: boolean;
    pageId: string | null;
    pageName: string | null;
    igUserId: string | null;
    igUsername: string | null;
    adAccountId: string | null;
    businessId: string | null;
    pixelId: string | null;
    grantedScopes: string[];
    connectedAt: string | null;
  };
  requiredBundle: string[];
  limits: {
    igStoriesAllowNativeStickers: boolean;
    whatsappStatusHasPublicApi: boolean;
    adLibraryApiCommercialRegionsOnly: string[];
  };
}

export interface MarketingModuleProps {
  clientId: string;
  onBack?: () => void;
}
