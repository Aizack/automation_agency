import React, { useEffect, useState } from 'react';
import {
  Calendar,
  LayoutGrid,
  MessageCircle,
  Network,
  PanelLeft,
  Search,
  Sparkles,
  Sun,
  TrendingUp,
  Video,
} from 'lucide-react';
import './marketingAstryx.css';
import { marketingApi } from './functions/marketingApi';
import { MarketingBrainPanel } from './widgets/MarketingBrainPanel';
import { MarketingStudioPanel } from './widgets/MarketingStudioPanel';
import { MarketingMetaConnectModal } from './modals/MarketingMetaConnectModal';
import type {
  MarketingAssetRow,
  MarketingLeadRow,
  MarketingModuleProps,
  MarketingOverviewData,
  MarketingViewId,
  MetaConnectionStatus,
  Receptacle0Diagnosis,
  SkuViabilityItem,
} from './types/marketing.types';

const VIEW_HEADERS: Record<MarketingViewId, [string, string]> = {
  overview: ['Resumen de Marketing', 'Pulso real ERP, viabilidad de stock y atribución Meta CAPI'],
  brain: ['Cerebro de Marketing (DAG)', 'Cascada neuronal conectada a inventario, fletes y metas de venta'],
  studio: ['Estudio Creativo Drag & Drop', 'Arrastra productos, elige ángulo y genera Imagen, Carrusel o Video Remotion'],
  whatsapp: ['WhatsApp Cloud API', 'Plantillas, carruseles y difusiones oficiales con opt-out automático'],
  planner: ['Planificador Editorial', 'Piezas guardadas, programadas y publicadas por red'],
  adspy: ['Buscador de Publicidades', 'Investigación multi-red por producto y adaptador seguro de ángulos'],
  science: ['Embudo & Marketing Science', 'Atribución end-to-end hacia Meta CAPI (ctwa_clid) y cierre en caja'],
};

export const LinkMarketing: React.FC<MarketingModuleProps> = ({ clientId }) => {
  const [activeClientId, setActiveClientId] = useState(clientId);
  const [branches, setBranches] = useState<Array<{ id: string; name: string; branch_name?: string }>>([]);
  const [view, setView] = useState<MarketingViewId>('overview');
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>('light');
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [aiMode, setAiMode] = useState<'api' | 'mcp'>('api');
  const [notice, setNotice] = useState('');
  const [isMetaModalOpen, setIsMetaModalOpen] = useState(false);

  const [overview, setOverview] = useState<MarketingOverviewData | null>(null);
  const [diagnosis, setDiagnosis] = useState<Receptacle0Diagnosis | null>(null);
  const [metaStatus, setMetaStatus] = useState<MetaConnectionStatus | null>(null);
  const [assets, setAssets] = useState<MarketingAssetRow[]>([]);
  const [leads, setLeads] = useState<MarketingLeadRow[]>([]);
  const [adSpyItems, setAdSpyItems] = useState<any[]>([]);

  // Studio handoff state from Brain
  const [studioHandoffTray, setStudioHandoffTray] = useState<SkuViabilityItem[] | undefined>(undefined);
  const [studioHandoffCopy, setStudioHandoffCopy] = useState<{ hook?: string; primaryText?: string } | null>(null);

  // WhatsApp tab state
  const [wabaTemplates, setWabaTemplates] = useState<any[]>([]);
  const [waCampName, setWaCampName] = useState('Reactivación Semanal');
  const [waSegment, setWaSegment] = useState<'all_optin' | 'pending_quotes' | 'leads_no_invoice' | 'vip_customers'>('pending_quotes');
  const [waTemplateName, setWaTemplateName] = useState('');
  const [waBodyPreview, setWaBodyPreview] = useState('Hola {{1}}, actualizamos vitrina y cupos disponibles hoy. Toca abajo para consultar o apartar:');

  // AdSpy tab state
  const [spyQuery, setSpyQuery] = useState('Oakley Meta');
  const [spyCopy, setSpyCopy] = useState(
    '"¿Trabajas frente a pantallas? Nuestras gafas curan tu dolor de cabeza en 24h. ¡Pide ya!"'
  );
  const [spyAnalysis, setSpyAnalysis] = useState<any>(null);

  const activeBranchObj = branches.find((b) => b.id === activeClientId);
  const brandName = activeBranchObj?.branch_name || activeBranchObj?.name || 'Mi Negocio ERP';

  const loadAll = async (targetId: string) => {
    const token = localStorage.getItem('auth_token') || '';
    try {
      const [ovRes, diagRes, metaRes, assetsRes, leadsRes, spyRes, brRes] = await Promise.all([
        marketingApi.getOverview(targetId),
        marketingApi.diagnoseBrain(targetId, {}),
        marketingApi.getMetaStatus(targetId),
        marketingApi.listAssets(targetId),
        marketingApi.listLeads(targetId),
        marketingApi.listAdSpy(targetId),
        fetch(`/api/clients/${targetId}/branches`, {
          headers: { Authorization: `Bearer ${token}` },
        }).then((r) => r.json()).catch(() => ({ branches: [] })),
      ]);

      setOverview(ovRes);
      setDiagnosis(diagRes.diagnosis);
      setMetaStatus(metaRes);
      setAssets(assetsRes.assets || []);
      setLeads(leadsRes.leads || []);
      setAdSpyItems(spyRes.items || []);
      if (Array.isArray(brRes?.branches) && brRes.branches.length > 0) {
        setBranches(brRes.branches);
      }
    } catch (err: any) {
      setNotice(`Error cargando datos de Marketing: ${err.message}`);
    }
  };

  useEffect(() => {
    setActiveClientId(clientId);
  }, [clientId]);

  useEffect(() => {
    void loadAll(activeClientId);
    const params = new URLSearchParams(window.location.search);
    if (params.get('meta_social') === 'connected') {
      setNotice('✓ Facebook Pages e Instagram conectados correctamente vía OAuth.');
    }
  }, [activeClientId]);

  const loadTemplates = async () => {
    try {
      const r = await marketingApi.listWabaTemplates(activeClientId);
      setWabaTemplates(r.templates || []);
      if (r.templates?.[0]?.name && !waTemplateName) {
        setWaTemplateName(r.templates[0].name);
      }
      if (!r.success && r.error) setNotice(`WABA: ${r.error}`);
    } catch (err: any) {
      setNotice(`WABA error: ${err.message}`);
    }
  };

  const handleSendWaBroadcast = async () => {
    if (!waTemplateName.trim()) {
      setNotice('Selecciona o escribe el nombre exacto de la plantilla aprobada en WABA.');
      return;
    }
    try {
      const res = await marketingApi.sendWabaBroadcast(activeClientId, {
        name: waCampName,
        targetSegment: waSegment,
        templateName: waTemplateName,
      });
      setNotice(`Difusión Cloud API finalizada: ${res.sent} enviados, ${res.failed} fallidos (excluidos opt-out).`);
    } catch (err: any) {
      setNotice(`Error enviando WhatsApp Cloud: ${err.message}`);
    }
  };

  const handleAnalyzeSpy = async () => {
    try {
      const res = await marketingApi.analyzeAdSpy(activeClientId, {
        network: 'meta_co',
        queryTerm: spyQuery,
        adCopy: spyCopy,
      });
      setSpyAnalysis(res.analysis);
      setAdSpyItems((prev) => [res.savedItem, ...prev]);
      setNotice('Anuncio analizado contra Políticas Meta 2026 y guardado en biblioteca.');
    } catch (err: any) {
      setNotice(`Error analizando anuncio: ${err.message}`);
    }
  };

  const handleFireCapi = async (lead: MarketingLeadRow) => {
    try {
      const res = await marketingApi.sendLeadCapi(activeClientId, lead.id, {
        eventName: 'Purchase',
        revenueCop: Number(lead.revenue_cop || 280000),
      });
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? res.lead : l)));
      setNotice(`CAPI Purchase (${res.capiStatus}): $${Number(res.lead.revenue_cop).toLocaleString('es-CO')} COP`);
      void loadAll(activeClientId);
    } catch (err: any) {
      setNotice(`Error CAPI: ${err.message}`);
    }
  };

  const kpis = overview?.kpis;
  const goal = overview?.salesGoal;
  const killAlerts = overview?.killSwitchAlerts || [];
  const totalLeads = leads.length;
  const qualifiedLeads = leads.filter((l) => ['caliente', 'cerrado'].includes(l.stage)).length;
  const closedLeads = leads.filter((l) => l.stage === 'cerrado').length;

  return (
    <div
      data-astryx-studio="true"
      data-astryx-mode={themeMode}
      className="flex h-screen w-screen overflow-hidden"
      style={{ backgroundColor: 'var(--ax-shell-wash)', color: 'var(--ax-text)' }}
    >
      {/* 1. SIDENAV ASTRYX EDGE-TO-EDGE */}
      <aside
        className="flex flex-col justify-between p-3 border-r shrink-0 transition-all duration-200"
        style={{
          width: railCollapsed ? '72px' : '236px',
          backgroundColor: 'var(--ax-rail-bg)',
          borderColor: 'var(--ax-border)',
        }}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-8 h-8 rounded-[9px] flex items-center justify-center font-bold text-sm text-white shrink-0"
                style={{ background: 'linear-gradient(135deg, #0064E0, #38BDF8)' }}
              >
                F
              </div>
              {!railCollapsed && (
                <div className="leading-tight truncate">
                  <div className="text-xs font-bold">Frant Marketing</div>
                  <div className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>
                    Astryx Studio
                  </div>
                </div>
              )}
            </div>
            {!railCollapsed && (
              <button
                type="button"
                onClick={() => window.close()}
                title="Volver al ERP"
                className="px-2 py-1 rounded-md text-xs font-semibold border cursor-pointer"
                style={{
                  backgroundColor: 'var(--ax-surface-soft)',
                  borderColor: 'var(--ax-border)',
                  color: 'var(--ax-info-fg)',
                }}
              >
                ERP
              </button>
            )}
          </div>

          {!railCollapsed && branches.length > 0 && (
            <select
              value={activeClientId}
              onChange={(e) => setActiveClientId(e.target.value)}
              className="ax-input w-full px-2.5 py-2 text-xs font-semibold"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branch_name || b.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setView('brain')}
            className="ax-btn-primary w-full py-2.5 px-3 flex items-center justify-center gap-2 text-xs"
          >
            <span className="text-base leading-none">+</span>
            {!railCollapsed && <span>Crear Campaña</span>}
          </button>

          <nav className="space-y-1">
            {(
              [
                ['overview', 'Resumen & Pulso', LayoutGrid],
                ['brain', 'Cerebro DAG', Network],
                ['studio', 'Posts, Reels & Estados', Video],
                ['whatsapp', 'WhatsApp Cloud', MessageCircle],
                ['planner', 'Planificador', Calendar],
                ['adspy', 'Buscador Ads', Search],
                ['science', 'Embudo & Ciencia', TrendingUp],
              ] as Array<[MarketingViewId, string, any]>
            ).map(([id, label, Icon]) => {
              const active = view === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setView(id);
                    if (id === 'whatsapp' && wabaTemplates.length === 0) void loadTemplates();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-xs font-medium border-0 cursor-pointer transition"
                  style={{
                    justifyContent: railCollapsed ? 'center' : 'flex-start',
                    backgroundColor: active ? 'var(--ax-nav-active-bg)' : 'transparent',
                    color: active ? 'var(--ax-nav-active-fg)' : 'var(--ax-text-secondary)',
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  <Icon size={17} className="shrink-0" />
                  {!railCollapsed && <span className="truncate">{label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-3 border-t space-y-1.5" style={{ borderColor: 'var(--ax-border)' }}>
          <button
            type="button"
            onClick={() => setIsMetaModalOpen(true)}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg border-0 bg-transparent cursor-pointer text-xs"
            style={{ color: 'var(--ax-text-secondary)', justifyContent: railCollapsed ? 'center' : 'flex-start' }}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: metaStatus?.social.connected ? '#16794C' : '#F59E0B' }}
            />
            {!railCollapsed && <span>Meta Tech Provider</span>}
          </button>

          <button
            type="button"
            onClick={() => setAiMode((m) => (m === 'api' ? 'mcp' : 'api'))}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg border-0 bg-transparent cursor-pointer text-xs"
            style={{ color: 'var(--ax-text-secondary)', justifyContent: railCollapsed ? 'center' : 'flex-start' }}
          >
            <Sparkles size={15} className="shrink-0" />
            {!railCollapsed && (
              <span>{aiMode === 'api' ? 'Motor: Gemini API' : 'Motor: MCP Local ($0)'}</span>
            )}
          </button>

          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setThemeMode((t) => (t === 'light' ? 'dark' : 'light'))}
              className="flex items-center gap-2 px-2.5 py-2 rounded-lg border-0 bg-transparent cursor-pointer text-xs flex-1"
              style={{ color: 'var(--ax-text-secondary)' }}
            >
              <Sun size={15} className="shrink-0" />
              {!railCollapsed && <span>{themeMode === 'light' ? 'Modo Oscuro' : 'Modo Claro'}</span>}
            </button>
            <button
              type="button"
              onClick={() => setRailCollapsed((c) => !c)}
              className="p-2 rounded-lg border-0 bg-transparent cursor-pointer"
              style={{ color: 'var(--ax-text-secondary)' }}
              title="Colapsar barra"
            >
              <PanelLeft size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* 2. LIENZO PRINCIPAL CON WASH ASTRYX */}
      <div
        className="flex-1 min-w-0 flex flex-col overflow-y-auto"
        style={{ background: 'var(--ax-canvas-bg)' }}
      >
        <header className="px-5 lg:px-8 pt-5 pb-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">{VIEW_HEADERS[view][0]}</h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--ax-text-secondary)' }}>
              {VIEW_HEADERS[view][1]} · <span className="font-semibold">{brandName}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsMetaModalOpen(true)}
              className="px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer"
              style={{
                backgroundColor: metaStatus?.whatsapp.connected ? 'var(--ax-success-soft)' : 'var(--ax-warning-soft)',
                color: metaStatus?.whatsapp.connected ? 'var(--ax-success-fg)' : 'var(--ax-warning-fg)',
                borderColor: 'transparent',
              }}
            >
              {metaStatus?.social.connected
                ? '● WABA + FB/IG Activos'
                : metaStatus?.whatsapp.connected
                ? '● WABA Activo · Conectar FB/IG'
                : 'Configurar Meta APIs'}
            </button>
          </div>
        </header>

        {notice && (
          <div
            className="mx-5 lg:mx-8 mb-3 px-4 py-2 rounded-[10px] text-xs font-semibold flex items-center justify-between"
            style={{ backgroundColor: 'var(--ax-info-soft)', color: 'var(--ax-info-fg)' }}
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice('')}
              className="bg-transparent border-0 cursor-pointer font-bold text-xs"
            >
              ✕
            </button>
          </div>
        )}

        <main className="px-5 lg:px-8 pb-10 space-y-5">
          {/* VISTA 1: RESUMEN & PULSO */}
          {view === 'overview' && (
            <div className="space-y-5">
              <div className="ax-card p-4 lg:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-bold">Plan semanal y diagnóstico automático ERP</span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold ax-mono" style={{ backgroundColor: 'var(--ax-surface-soft)' }}>
                      Meta {goal?.monthYear || 'Mes'}: {goal?.progressPct || 0}%
                    </span>
                  </div>
                  <button type="button" onClick={() => setView('brain')} className="ax-btn-soft px-3 py-1.5 text-xs">
                    Abrir Cerebro →
                  </button>
                </div>

                <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--ax-surface-soft)' }}>
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${goal?.progressPct || 0}%`, backgroundColor: 'var(--ax-success)' }}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                  <button type="button" onClick={() => setView('brain')} className="ax-inset p-3 flex items-center gap-3 text-left cursor-pointer">
                    <span className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--ax-danger-soft)' }}>⚠️</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{killAlerts.length} SKUs con stock ≤ 2 uds</div>
                      <div className="text-xs truncate" style={{ color: 'var(--ax-text-muted)' }}>Kill-switch / Orgánico</div>
                    </div>
                  </button>
                  <button type="button" onClick={() => setView('studio')} className="ax-inset p-3 flex items-center gap-3 text-left cursor-pointer">
                    <span className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--ax-info-soft)' }}>🎬</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{assets.length} Piezas en Estudio</div>
                      <div className="text-xs truncate" style={{ color: 'var(--ax-text-muted)' }}>Drag &amp; Drop + Remotion</div>
                    </div>
                  </button>
                  <button type="button" onClick={() => { setView('whatsapp'); void loadTemplates(); }} className="ax-inset p-3 flex items-center gap-3 text-left cursor-pointer">
                    <span className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--ax-success-soft)' }}>💬</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">WhatsApp Cloud API</div>
                      <div className="text-xs truncate" style={{ color: 'var(--ax-text-muted)' }}>Reactivar base con opt-in</div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 ax-card p-4 space-y-3">
                  <span className="text-sm font-bold block">Captación &amp; Leads Reales</span>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="tile-blue rounded-[12px] p-3.5 space-y-1">
                      <div className="text-xs opacity-90">Leads Atribuidos</div>
                      <div className="text-2xl font-bold ax-mono">{kpis?.totalLeads || 0}</div>
                    </div>
                    <div className="tile-teal rounded-[12px] p-3.5 space-y-1">
                      <div className="text-xs opacity-90">Calientes (CRM)</div>
                      <div className="text-2xl font-bold ax-mono">{kpis?.hotLeads || 0}</div>
                    </div>
                    <div className="ax-inset p-3.5 space-y-1">
                      <div className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>Brigadas (30d)</div>
                      <div className="text-xl font-bold ax-mono">{kpis?.fieldVisits30d || 0}</div>
                    </div>
                    <div className="ax-inset p-3.5 space-y-1">
                      <div className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>Cierres</div>
                      <div className="text-xl font-bold ax-mono">{kpis?.closedLeads || 0}</div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-6 ax-card p-4 space-y-3">
                  <span className="text-sm font-bold block">Ventas E-Commerce &amp; Meta CAPI</span>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="tile-amber rounded-[12px] p-3.5 space-y-1">
                      <div className="text-xs opacity-90">Pedidos Web /c/ (30d)</div>
                      <div className="text-2xl font-bold ax-mono">{kpis?.webCatalogOrders30d || 0}</div>
                    </div>
                    <div className="tile-emerald rounded-[12px] p-3.5 space-y-1">
                      <div className="text-xs opacity-90">Ingresos Atribuidos</div>
                      <div className="text-2xl font-bold ax-mono">
                        ${Number(kpis?.attributedRevenueCop || 0).toLocaleString('es-CO')}
                      </div>
                    </div>
                    <div className="ax-inset p-3.5 space-y-1">
                      <div className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>Eventos CAPI</div>
                      <div className="text-xl font-bold ax-mono">{kpis?.capiSentCount || 0}</div>
                    </div>
                    <div className="ax-inset p-3.5 space-y-1">
                      <div className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>Ingresos /c/ 30d</div>
                      <div className="text-xl font-bold ax-mono">
                        ${Number(kpis?.webCatalogRevenueCop || 0).toLocaleString('es-CO')}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* VISTA 2: CEREBRO DAG */}
          {view === 'brain' && (
            <MarketingBrainPanel
              clientId={activeClientId}
              aiMode={aiMode}
              diagnosis={diagnosis}
              onDiagnosisChange={setDiagnosis}
              onSendToStudio={(skus, copy) => {
                setStudioHandoffTray(skus);
                setStudioHandoffCopy(copy || null);
                setView('studio');
              }}
              onSwitchView={(v) => {
                setView(v);
                if (v === 'whatsapp') void loadTemplates();
              }}
              onNotify={setNotice}
            />
          )}

          {/* VISTA 3: ESTUDIO DRAG & DROP + REMOTION */}
          {view === 'studio' && (
            <MarketingStudioPanel
              clientId={activeClientId}
              brandName={brandName}
              skus={diagnosis?.skus || []}
              initialTray={studioHandoffTray}
              initialCopy={studioHandoffCopy}
              onAssetSaved={() => void loadAll(activeClientId)}
              onNotify={setNotice}
            />
          )}

          {/* VISTA 4: WHATSAPP CLOUD API */}
          {view === 'whatsapp' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 ax-card p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold">Difusión Meta WhatsApp Cloud API (Cero Puppeteer)</h2>
                    <p style={{ color: 'var(--ax-text-muted)' }}>Envía plantillas aprobadas excluyendo bajas opt-out automáticamente</p>
                  </div>
                  <button type="button" onClick={() => void loadTemplates()} className="ax-btn-soft px-3 py-1.5">
                    Sincronizar Plantillas
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Nombre Campaña</label>
                    <input type="text" value={waCampName} onChange={(e) => setWaCampName(e.target.value)} className="ax-input w-full px-3 py-2" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Segmento ERP (Excluye opt-out)</label>
                    <select value={waSegment} onChange={(e) => setWaSegment(e.target.value as any)} className="ax-input w-full px-3 py-2 font-semibold">
                      <option value="pending_quotes">Cotizaciones / saldos pendientes</option>
                      <option value="all_optin">Toda la base Opt-In</option>
                      <option value="leads_no_invoice">Leads sin factura</option>
                      <option value="vip_customers">Clientes frecuentes</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Plantilla Aprobada en WABA</label>
                  {wabaTemplates.length > 0 ? (
                    <select value={waTemplateName} onChange={(e) => setWaTemplateName(e.target.value)} className="ax-input w-full px-3 py-2 font-semibold">
                      {wabaTemplates.map((t) => (
                        <option key={t.id || t.name} value={t.name}>
                          {t.name} ({t.status} · {t.category})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input type="text" value={waTemplateName} onChange={(e) => setWaTemplateName(e.target.value)} placeholder="Nombre exacto de plantilla (ej. promo_vitrina_2026)" className="ax-input w-full px-3 py-2" />
                  )}
                </div>

                <div>
                  <label className="block font-semibold mb-1">Previsualización de texto</label>
                  <textarea rows={3} value={waBodyPreview} onChange={(e) => setWaBodyPreview(e.target.value)} className="ax-input w-full px-3 py-2" />
                </div>

                <div className="ax-inset p-3 flex flex-wrap items-center justify-between gap-2">
                  <span>Pie obligatorio: <em>&ldquo;Responde SALIR para darte de baja&rdquo;</em></span>
                  <button type="button" onClick={() => void handleSendWaBroadcast()} className="ax-btn-primary px-4 py-2">
                    Lanzar por Cloud API →
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 flex justify-center">
                <div className="ax-float-card w-full max-w-sm overflow-hidden">
                  <div className="px-4 py-3 text-white font-bold text-xs" style={{ backgroundColor: '#075E54' }}>
                    {brandName} · WhatsApp Oficial
                  </div>
                  <div className="p-4" style={{ backgroundColor: '#EFEAE2' }}>
                    <div className="bg-white text-[#111827] rounded-xl p-3.5 text-xs space-y-2 shadow-sm">
                      <div>{waBodyPreview.replace('{{1}}', 'Carlos')}</div>
                      <div style={{ color: '#6B7280' }}>Responde SALIR para darte de baja.</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* VISTA 5: PLANIFICADOR EDITORIAL */}
          {view === 'planner' && (
            <div className="ax-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Biblioteca y Planificador Editorial ({assets.length})</h2>
                <button type="button" onClick={() => setView('studio')} className="ax-btn-primary px-3.5 py-2 text-xs">
                  + Crear Pieza
                </button>
              </div>
              {assets.length === 0 ? (
                <div className="py-10 text-center text-xs" style={{ color: 'var(--ax-text-muted)' }}>
                  Aún no hay piezas guardadas. Arrastra productos en el Estudio para crear tu primera campaña.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  {assets.map((a) => (
                    <div key={a.id} className="ax-inset p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="ax-mono font-bold uppercase" style={{ color: 'var(--ax-info)' }}>
                          {a.format} · {a.angle}
                        </span>
                        <span className="px-2 py-0.5 rounded-full font-semibold" style={{ backgroundColor: 'var(--ax-surface)' }}>
                          {a.status}
                        </span>
                      </div>
                      <div className="font-bold truncate">{a.title}</div>
                      <div className="truncate" style={{ color: 'var(--ax-text-secondary)' }}>{a.hook_text || a.primary_text}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VISTA 6: BUSCADOR DE PUBLICIDADES */}
          {view === 'adspy' && (
            <div className="space-y-5">
              <div className="ax-card p-5 space-y-3">
                <h2 className="text-sm font-bold">Buscador Multi-Red por Producto</h2>
                <div className="flex flex-wrap gap-2">
                  <input type="text" value={spyQuery} onChange={(e) => setSpyQuery(e.target.value)} className="ax-input flex-1 min-w-[220px] px-3 py-2 text-xs font-semibold" />
                  <button type="button" onClick={() => window.open(`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=CO&q=${encodeURIComponent(spyQuery)}`, '_blank', 'noopener')} className="ax-btn-primary px-3.5 py-2 text-xs">Meta CO ↗</button>
                  <button type="button" onClick={() => window.open(`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ES&q=${encodeURIComponent(spyQuery)}`, '_blank', 'noopener')} className="ax-btn-soft px-3.5 py-2 text-xs">Meta UE ↗</button>
                  <button type="button" onClick={() => window.open(`https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en?region=CO&keyword=${encodeURIComponent(spyQuery)}`, '_blank', 'noopener')} className="ax-btn-soft px-3.5 py-2 text-xs">TikTok Ads ↗</button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 ax-card p-5 space-y-3 text-xs">
                  <div className="text-sm font-bold">Desarmar Anuncio &amp; Adaptar con Política Segura</div>
                  <textarea rows={4} value={spyCopy} onChange={(e) => setSpyCopy(e.target.value)} className="ax-input w-full p-3" />
                  <button type="button" onClick={() => void handleAnalyzeSpy()} className="ax-btn-primary px-4 py-2.5">
                    Analizar con IA y Guardar →
                  </button>
                </div>
                <div className="lg:col-span-6 ax-float-card p-5 space-y-2.5 text-xs">
                  <div className="text-sm font-bold" style={{ color: 'var(--ax-info)' }}>Diagnóstico Competitivo</div>
                  {spyAnalysis ? (
                    <>
                      <div><strong>Gancho:</strong> {spyAnalysis.hook}</div>
                      <div><strong>Riesgo Meta:</strong> {spyAnalysis.policyRisk}</div>
                      <div className="ax-inset p-3"><strong>Adaptación segura:</strong> {spyAnalysis.safeAdaptation}</div>
                    </>
                  ) : (
                    <p style={{ color: 'var(--ax-text-secondary)' }}>
                      Guardados recientes: {adSpyItems.length}. Pega cualquier copy encontrado para extraer su gancho sin riesgo de baneo.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* VISTA 7: EMBUDO & CAPI */}
          {view === 'science' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="ax-card p-4 text-center space-y-1">
                  <div className="text-xs font-semibold" style={{ color: 'var(--ax-text-muted)' }}>Ingresos Atribuidos</div>
                  <div className="text-2xl font-bold ax-mono">${Number(kpis?.attributedRevenueCop || 0).toLocaleString('es-CO')}</div>
                </div>
                <div className="ax-card p-4 text-center space-y-1">
                  <div className="text-xs font-semibold" style={{ color: 'var(--ax-text-muted)' }}>Eventos CAPI Enviados</div>
                  <div className="text-2xl font-bold ax-mono">{kpis?.capiSentCount || 0}</div>
                </div>
                <div className="ax-card p-4 text-center space-y-1">
                  <div className="text-xs font-semibold" style={{ color: 'var(--ax-text-muted)' }}>Pedidos /c/ (30d)</div>
                  <div className="text-2xl font-bold ax-mono">{kpis?.webCatalogOrders30d || 0}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-6 ax-card p-5 flex flex-col items-center">
                  <h2 className="text-sm font-bold self-start mb-2">Embudo Meta → ERP → CAPI</h2>
                  <svg viewBox="0 0 460 250" className="w-full max-w-md">
                    <polygon points="30,10 430,10 390,68 70,68" fill="#0B5CAD" />
                    <text x="230" y="34" textAnchor="middle" fill="#FFFFFF" fontSize="12">Leads Capturados (CTWA / Web)</text>
                    <text x="230" y="54" textAnchor="middle" fill="#FFFFFF" fontSize="17" fontWeight="700">{totalLeads}</text>
                    <polygon points="70,74 390,74 345,134 115,134" fill="#1877F2" />
                    <text x="230" y="99" textAnchor="middle" fill="#FFFFFF" fontSize="12">Calientes / Calificados</text>
                    <text x="230" y="119" textAnchor="middle" fill="#FFFFFF" fontSize="17" fontWeight="700">{qualifiedLeads}</text>
                    <rect x="135" y="142" width="190" height="56" rx="12" fill="#16794C" />
                    <text x="230" y="166" textAnchor="middle" fill="#FFFFFF" fontSize="12">Cierres + Meta CAPI</text>
                    <text x="230" y="186" textAnchor="middle" fill="#FFFFFF" fontSize="17" fontWeight="700">{closedLeads}</text>
                  </svg>
                </div>

                <div className="lg:col-span-6 ax-card p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold">Leads Activos → Disparo Meta CAPI</h2>
                  </div>
                  {leads.length === 0 ? (
                    <div className="py-6 text-center" style={{ color: 'var(--ax-text-muted)' }}>
                      Los mensajes entrantes por anuncios Click-to-WhatsApp (`ctwa_clid`) aparecerán aquí automáticamente.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[280px] overflow-y-auto">
                      {leads.map((l) => (
                        <div key={l.id} className="ax-inset p-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-bold">
                              {l.customer_name || l.customer_phone || 'Prospecto'}{' '}
                              <span className="ax-mono" style={{ color: l.ctwa_clid ? 'var(--ax-success)' : 'var(--ax-text-muted)' }}>
                                {l.ctwa_clid ? 'ctwa_clid ✓' : l.source_channel}
                              </span>
                            </div>
                            <div style={{ color: 'var(--ax-text-secondary)' }}>
                              Etapa: {l.stage} · CAPI: {l.capi_status}
                            </div>
                          </div>
                          <button type="button" onClick={() => void handleFireCapi(l)} className="ax-btn-primary px-3 py-1.5">
                            Enviar Purchase CAPI
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      <MarketingMetaConnectModal
        clientId={activeClientId}
        isOpen={isMetaModalOpen}
        onClose={() => setIsMetaModalOpen(false)}
        onUpdated={setMetaStatus}
        onNotify={setNotice}
      />
    </div>
  );
};
