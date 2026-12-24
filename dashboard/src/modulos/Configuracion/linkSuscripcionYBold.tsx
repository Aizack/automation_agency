import React, { useEffect, useState, useCallback } from 'react';
import {
  invalidateSubscriptionCache,
  useSubscriptionAccess,
} from '../../utils/subscriptionAccess';
import type {
  BillingRail,
  BoldMerchantConfig,
  BoldPaymentLinkItem,
  CompanyBillingDefaults,
  EpaycoPublicConfig,
  FeedbackBannerState,
  ManualBillingCycle,
  PlanCardOption,
  SubscriptionInvoiceItem,
  SubscriptionTier,
} from './types/subscription.types';
import {
  cancelSubscriptionApi,
  createManualCheckoutApi,
  createQuickBoldLinkApi,
  fetchBillingAndBoldOverview,
  rechargeAiApi,
  saveBoldConfigApi,
} from './functions/subscriptionApi';
import { SubscriptionAddonsPanel } from './components/SubscriptionAddonsPanel';
import { SubscriptionCheckoutModal } from './components/SubscriptionCheckoutModal';

interface LinkSuscripcionYBoldProps {
  clientId: string;
}

const PLAN_CARDS: PlanCardOption[] = [
  {
    tier: 'esencial' as const,
    name: 'Esencial',
    tagline: 'Para operar sin enredos desde tu primera sede',
    badge: '1 Sede',
    featured: false,
    monthlyPrice: 129000,
    annualPrice: 1238400,
    highlights: [
      '1 sede · 3 usuarios operativos + 1 Contador Gratis',
      'App Empleados hasta 5 colaboradores',
      '500 turnos IA + 100 audios/mes + Modo Dueño',
      'POS · Inventario · Impuestos reales · Gastos con adjunto',
      'DIAN lista para usar (Sandbox gratis; paquetes aparte desde $219k)',
    ],
  },
  {
    tier: 'crecimiento' as const,
    name: 'Crecimiento',
    tagline: 'El favorito para crecer en ventas, rutas y equipo',
    badge: '⭐ Más Elegido',
    featured: true,
    monthlyPrice: 269000,
    annualPrice: 2582400,
    highlights: [
      '2 sedes (mismo NIT) · Usuarios y App Empleados ILIMITADOS',
      '1 Contador Gratis · Reparto Pro con evidencia',
      'P&G Real + Cuentas por Pagar + Retenciones + Meta CAPI',
      '1.500 turnos IA + 300 audios/mes + WhatsApp IA avanzado',
      'DIAN lista para usar (Sandbox gratis; paquetes aparte desde $219k)',
    ],
  },
  {
    tier: 'escala' as const,
    name: 'Escala',
    tagline: 'Contabilidad formal, nómina liquidada y multi-empresa',
    badge: 'Multi-Empresa & PUC',
    featured: false,
    monthlyPrice: 549000,
    annualPrice: 5270400,
    highlights: [
      '3 sedes (mismo NIT o NIT independiente; sede #4+ +$99k/mes)',
      'Contabilidad PUC/NIIF + Libro Diario + Exógena DIAN 1001/1007',
      'Cierres de período + Nómina liquidada + Asesor IA CFO',
      '4.000 turnos IA + 800 audios/mes + Conector Siigo/Alegra ($0)',
      'DIAN lista (Sandbox gratis; bolsas Factus aparte solo si emites)',
    ],
  },
];

function fmtCop(val: number | null | undefined) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
  }).format(Math.round(Number(val || 0)));
}

function fmtShortDate(iso?: string | null): string {
  if (!iso) return 'Sin paquete anual activo';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Sin paquete anual activo';
  return `Vigencia: ${dt.toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: '2-digit' })}`;
}

export const LinkSuscripcionYBold: React.FC<LinkSuscripcionYBoldProps> = ({ clientId }) => {
  const { subscription, loading, isSuperAdmin, isUnrestricted, refresh } = useSubscriptionAccess(clientId);
  const isVipExempt = Boolean(subscription?.isBillingExempt);

  const [initialPlanIntent] = useState<{
    plan?: SubscriptionTier;
    cycle?: 'monthly' | 'annual';
    hasDian?: boolean;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.sessionStorage.getItem('frant_pending_plan_intent');
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!initialPlanIntent || typeof window === 'undefined') return;
    window.sessionStorage.removeItem('frant_pending_plan_intent');
  }, [initialPlanIntent]);

  const [selectedTier, setSelectedTier] = useState<SubscriptionTier>(
    initialPlanIntent?.plan &&
      ['esencial', 'crecimiento', 'escala'].includes(initialPlanIntent.plan)
      ? initialPlanIntent.plan
      : 'crecimiento'
  );
  const [billingPeriodView, setBillingPeriodView] = useState<'monthly' | 'annual'>(
    initialPlanIntent?.cycle === 'annual' ? 'annual' : 'monthly'
  );
  const [billingRail, setBillingRail] = useState<BillingRail>('auto');
  const [manualCycle, setManualCycle] = useState<ManualBillingCycle>('monthly');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [checkoutModalOpen, setCheckoutModalOpen] = useState<boolean>(() => Boolean(initialPlanIntent));

  const [showWelcomeTrialBanner] = useState<boolean>(() => Boolean(initialPlanIntent));
  const [feedback, setFeedback] = useState<FeedbackBannerState | null>(null);
  const [invoices, setInvoices] = useState<SubscriptionInvoiceItem[]>([]);
  const [companyProfile, setCompanyProfile] = useState<CompanyBillingDefaults | null>(null);

  // Configuración opcional de pasarela propia del comercio (cobros por link a sus clientes finales)
  const [showMerchantGateway, setShowMerchantGateway] = useState(false);
  const [boldConfig, setBoldConfig] = useState<BoldMerchantConfig | null>(null);
  const [boldIdentityKey, setBoldIdentityKey] = useState('');
  const [boldSecretKey, setBoldSecretKey] = useState('');
  const [boldEnabled, setBoldEnabled] = useState(true);
  const [boldLinks, setBoldLinks] = useState<BoldPaymentLinkItem[]>([]);
  const [savingBold, setSavingBold] = useState(false);
  const [quickLinkAmount, setQuickLinkAmount] = useState('50000');
  const [quickLinkDesc, setQuickLinkDesc] = useState('Cobro Frant ERP');
  const [epaycoPublicCfg, setEpaycoPublicCfg] = useState<EpaycoPublicConfig | null>(null);

  const loadBillingAndBold = useCallback(async () => {
    try {
      const overview = await fetchBillingAndBoldOverview(clientId);
      setInvoices(overview.invoices);
      if (overview.boldConfig) {
        setBoldConfig(overview.boldConfig);
        setBoldEnabled(overview.boldConfig.enabled !== false);
      }
      setBoldLinks(overview.boldLinks);
      if (overview.epaycoPublicConfig) {
        setEpaycoPublicCfg(overview.epaycoPublicConfig);
      }
      if (overview.companyProfile) {
        setCompanyProfile(overview.companyProfile);
      }
    } catch {
      // Silencioso si no hay historial aún
    }
  }, [clientId]);

  useEffect(() => {
    loadBillingAndBold();
  }, [loadBillingAndBold]);

  const handleTrialActivated = useCallback(async () => {
    invalidateSubscriptionCache(clientId);
    await refresh(true);
    await loadBillingAndBold();
  }, [clientId, refresh, loadBillingAndBold]);

  const handleManualCheckout = async () => {
    setFeedback(null);
    if (!consentAccepted) {
      setFeedback({ type: 'err', text: 'Debes aceptar las condiciones del servicio (Ley 1480 / SIC).' });
      return;
    }
    try {
      setSubmitting(true);
      const effectiveCycle: ManualBillingCycle =
        billingPeriodView === 'annual' || manualCycle === 'annual' ? 'annual' : 'monthly';
      const json = await createManualCheckoutApi({
        clientId,
        planTier: selectedTier,
        hasDian: false,
        billingCycle: effectiveCycle,
        consentAccepted,
      });
      if (!json.success || !json.checkout) throw new Error(json.error || 'Error generando enlace de pago');
      setFeedback({
        type: 'ok',
        text: `Enlace generado por ${fmtCop(json.checkout.amountCop)} (${json.checkout.concept}).`,
        url: json.checkout.paymentUrl,
      });
      await loadBillingAndBold();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Error generando enlace de pago' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRechargeAi = async () => {
    try {
      setSubmitting(true);
      const json = await rechargeAiApi(clientId);
      if (!json.success) throw new Error(json.error || 'No se pudo generar link de recarga IA');
      setFeedback({
        type: 'ok',
        text: 'Link de recarga IA generado (+1.000 turnos / +200 audios por $29.900 COP).',
        url: json.checkout?.paymentUrl,
      });
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'No se pudo generar link de recarga IA' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOneClick = async () => {
    if (!window.confirm('¿Confirmas cancelar la renovación automática de tu suscripción? Conservarás todos tus datos históricos.')) {
      return;
    }
    try {
      setSubmitting(true);
      const json = await cancelSubscriptionApi(clientId);
      if (!json.success) throw new Error(json.error || 'Error cancelando suscripción');
      setFeedback({ type: 'ok', text: json.message || 'Suscripción cancelada.' });
      invalidateSubscriptionCache(clientId);
      await refresh(true);
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Error cancelando suscripción' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveBold = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingBold(true);
      const json = await saveBoldConfigApi({
        clientId,
        identityKey: boldIdentityKey,
        secretKey: boldSecretKey,
        enabled: boldEnabled,
      });
      if (!json.success) throw new Error(json.error || 'Error guardando configuración de pasarela');
      if (json.config) setBoldConfig(json.config);
      setBoldIdentityKey('');
      setBoldSecretKey('');
      setFeedback({ type: 'ok', text: 'Llaves guardadas y cifradas AES-256 correctamente.' });
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Error guardando llaves' });
    } finally {
      setSavingBold(false);
    }
  };

  const handleCreateQuickBoldLink = async () => {
    try {
      setSavingBold(true);
      const json = await createQuickBoldLinkApi({
        clientId,
        amount: Number(quickLinkAmount),
        description: quickLinkDesc,
      });
      if (!json.success) throw new Error(json.error || 'Error creando link de cobro');
      setFeedback({
        type: 'ok',
        text: `Link de cobro creado (${fmtCop(Number(quickLinkAmount))}).`,
        url: json.link?.payment_url,
      });
      await loadBillingAndBold();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Error creando link de cobro' });
    } finally {
      setSavingBold(false);
    }
  };

  const [submitting, setSubmitting] = useState(false);
  return (
    <div className="space-y-8">
      {showWelcomeTrialBanner && (
        <div className="p-4 rounded-2xl border border-[#15803d]/35 bg-[#f0fdf4] text-xs text-[#14532d] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <strong>¡Tu prueba gratis de 14 días está activa!</strong> Operas en modo Sandbox DIAN ($0 cobros hoy).
            Ya preseleccionamos tu plan elegido abajo; si deseas continuidad automática al Día 15, matricula tu tarjeta Davipay.
          </div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white border border-[#15803d]/30 shrink-0">
            Trial 14d · $0 hoy
          </span>
        </div>
      )}
      {feedback && (
        <div
          className={`p-4 rounded-xl border bg-white text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs ${
            feedback.type === 'ok' ? 'border-[#15803d]/40 text-[#161616]' : 'border-[#D9381E]/50 text-[#D9381E]'
          }`}
        >
          <span className="font-medium">{feedback.text}</span>
          {feedback.url && (
            <a
              href={feedback.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl bg-[#161616] text-white font-bold text-[11px] shrink-0 no-underline"
            >
              Ir al pago →
            </a>
          )}
        </div>
      )}

      {isSuperAdmin && !isVipExempt && subscription && (
        <div className="p-4 rounded-2xl border border-[#DFDCD3] bg-[#FAF8F3] text-xs text-[#161616] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="font-bold uppercase tracking-wider text-[10px] text-[#D9381E] block">
              Vista SuperAdmin Sin Restricciones
            </span>
            <p className="mt-0.5 text-[#4B4843]">
              Módulos desbloqueados para auditoría. Plan contratado real:{' '}
              <strong className="text-[#161616]">{subscription.actualPlanName || subscription.planName}</strong> (
              <span className="font-mono uppercase">{subscription.actualStatus || subscription.status}</span>).
            </p>
          </div>
        </div>
      )}

      {/* Tarjeta Resumen del Plan Activo y Bolsas Anuales / Mensuales */}
      <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 md:p-7 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EFECE4] pb-5">
          <div>
            <span className="text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-[#D9381E] block">
              {isVipExempt ? 'Acceso VIP Cortesía (Tiempo Indefinido)' : 'Tu Plan Actual en Frant ERP'}
            </span>
            <h3 className="font-serif text-2xl md:text-3xl font-normal text-[#161616] flex flex-wrap items-center gap-2.5 mt-1">
              {loading
                ? 'Consultando plan...'
                : isVipExempt
                ? 'Full Cortesía · Sin Cobro'
                : `${subscription?.planName || 'Plan Esencial'}`}
              {!loading && !isVipExempt && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#E7F6EC] text-[#15803D] font-mono text-[10px] font-bold uppercase tracking-wider">
                  {subscription?.status || 'active'}
                </span>
              )}
              {isVipExempt && (
                <span className="px-3 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold uppercase tracking-wider">
                  VIP FULL ∞
                </span>
              )}
            </h3>
            <p className="text-xs text-[#6B6862] mt-1">
              {isVipExempt && subscription?.billingExemptReason ? (
                <>
                  Motivo: <strong className="text-[#161616]">{subscription.billingExemptReason}</strong> ·{' '}
                </>
              ) : null}
              Modalidad Fiscal: <strong className="font-mono text-[#161616]">{subscription?.fiscalMode || 'disabled'}</strong>
              {!isVipExempt && subscription?.paymentMethod && (
                <> · Tarjeta matriculada: <strong>{subscription.paymentMethod.brand} •••• {subscription.paymentMethod.last4}</strong></>
              )}
            </p>
          </div>
          {!isVipExempt && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleRechargeAi}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-[#161616] text-[#161616] hover:bg-[#FAF8F3] text-xs font-bold cursor-pointer transition"
              >
                + Recarga IA ($29.900)
              </button>
              {subscription && (subscription.status === 'active' || subscription.status === 'trialing') && !subscription.cancelAtPeriodEnd && (
                <button
                  type="button"
                  onClick={handleCancelOneClick}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl border border-red-200 text-[#B91C1C] hover:bg-red-50 text-xs font-bold cursor-pointer transition"
                >
                  Cancelar suscripción (1 clic)
                </button>
              )}
            </div>
          )}
        </div>

        {subscription && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#FAF8F3] border border-[#E2DFD7]">
              <p className="text-[10px] font-mono uppercase font-bold text-[#6B6862]">Bolsa Anual FE + NC/ND + CUDS</p>
              <p className="text-xl font-bold text-[#161616] font-mono mt-1.5">
                {subscription.dianAnnualDocsUsed} / {isUnrestricted ? '∞' : subscription.dianAnnualDocsLimit}
              </p>
              <p className="text-[11px] text-[#6B6862] mt-0.5">
                {isUnrestricted ? 'Aislada por NIT emisor' : fmtShortDate(subscription.dianBagExpiresAt)}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#FAF8F3] border border-[#E2DFD7]">
              <p className="text-[10px] font-mono uppercase font-bold text-[#6B6862]">Bolsa Anual Nómina (CUNE)</p>
              <p className="text-xl font-bold text-[#161616] font-mono mt-1.5">
                {subscription.payrollDocsUsed} / {isUnrestricted ? '∞' : subscription.payrollDocsLimit}
              </p>
              <p className="text-[11px] text-[#6B6862] mt-0.5">
                {isUnrestricted ? 'No consume folios de facturas' : fmtShortDate(subscription.payrollBagExpiresAt)}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#FAF8F3] border border-[#E2DFD7]">
              <p className="text-[10px] font-mono uppercase font-bold text-[#6B6862]">Turnos IA & Audios (Mes)</p>
              <p className="text-xl font-bold text-[#161616] font-mono mt-1.5">
                {subscription.limits.usedAiTurns} / {isUnrestricted ? '∞' : subscription.limits.monthlyAiTurnsLimit} IA
              </p>
              <p className="text-[11px] text-[#6B6862] mt-0.5">
                Audios: {subscription.limits.usedAudios} / {isUnrestricted ? '∞' : subscription.limits.monthlyAudioLimit}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#FAF8F3] border border-[#E2DFD7]">
              <p className="text-[10px] font-mono uppercase font-bold text-[#6B6862]">Sedes · Equipo · App</p>
              <p className="text-base font-bold text-[#161616] font-mono mt-1.5">
                {subscription.limits.currentBranches}/{isUnrestricted ? '∞' : subscription.limits.maxBranches} sedes ·{' '}
                {subscription.limits.currentOperationalUsers}/{isUnrestricted ? '∞' : (subscription.limits.maxOperationalUsers ?? '∞')} usr
              </p>
              <p className="text-[11px] text-[#6B6862] mt-0.5">
                +{subscription.limits.currentAccountants}/{isUnrestricted ? '∞' : subscription.limits.freeAccountantsIncluded} Contador Gratis · App {subscription.limits.currentAppEmployees}/{isUnrestricted ? '∞' : (subscription.limits.maxAppEmployees ?? '∞')}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Selector de Planes Estilo Editorial Wabi-Sabi */}
      {!isVipExempt && (
        <div className="bg-[#FAF8F3] border border-[#E2DFD7] rounded-2xl p-6 md:p-8 space-y-6 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#D9381E] block">
                Planes transparentes · Sin cláusulas de permanencia
              </span>
              <h4 className="font-serif text-3xl text-[#161616] font-normal mt-1 leading-tight">
                Elige tu plan o prueba 14 días gratis
              </h4>
              <p className="text-xs text-[#57544E] mt-1">
                Todos los planes incluyen 14 días gratis con tarjeta (preaviso automático Día 12 antes del cobro).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Toggle Mensual vs Anual */}
              <div className="inline-flex items-center p-1 rounded-full bg-[#E9E5DC] border border-[#D4CFC5]">
                <button
                  type="button"
                  onClick={() => setBillingPeriodView('monthly')}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold border-0 cursor-pointer transition ${
                    billingPeriodView === 'monthly'
                      ? 'bg-[#161616] text-white shadow-xs'
                      : 'bg-transparent text-[#57544E] hover:text-[#161616]'
                  }`}
                >
                  Pago Mensual
                </button>
                <button
                  type="button"
                  onClick={() => setBillingPeriodView('annual')}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold border-0 cursor-pointer transition flex items-center gap-1.5 ${
                    billingPeriodView === 'annual'
                      ? 'bg-[#D9381E] text-white shadow-xs'
                      : 'bg-transparent text-[#57544E] hover:text-[#161616]'
                  }`}
                >
                  <span>Pago Anual</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-mono">-20%</span>
                </button>
              </div>
            </div>
          </div>

          {/* Grid de 3 Tarjetas Editorial */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
            {PLAN_CARDS.map((p) => {
              const isSelected = selectedTier === p.tier;
              const isDarkFeatured = p.featured;
              const monthlyEquivalent =
                billingPeriodView === 'annual'
                  ? Math.round(p.annualPrice / 12)
                  : p.monthlyPrice;

              return (
                <div
                  key={p.tier}
                  onClick={() => {
                    setSelectedTier(p.tier);
                    setFeedback(null);
                    setCheckoutModalOpen(true);
                  }}
                  className={`rounded-2xl p-6 cursor-pointer transition-all flex flex-col justify-between relative ${
                    isDarkFeatured
                      ? `bg-[#121417] text-[#F6F4EE] border-2 ${isSelected ? 'border-[#D9381E] shadow-xl' : 'border-[#2C2A29] hover:border-[#D9381E]/70'}`
                      : `bg-white text-[#161616] border-2 ${isSelected ? 'border-[#D9381E] shadow-lg' : 'border-[#E2DFD7] hover:border-[#161616]'}`
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span
                        className={`font-serif text-2xl font-normal ${
                          isDarkFeatured ? 'text-white' : 'text-[#161616]'
                        }`}
                      >
                        {p.name}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          isDarkFeatured
                            ? 'bg-[#D9381E] text-white'
                            : 'bg-[#FAF8F3] border border-[#E2DFD7] text-[#D9381E]'
                        }`}
                      >
                        {p.badge}
                      </span>
                    </div>

                    <p className={`text-xs mb-4 ${isDarkFeatured ? 'text-[#D4CFC5]' : 'text-[#6B6862]'}`}>
                      {p.tagline}
                    </p>

                    <div className="pb-4 mb-4 border-b border-current/10">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-3xl font-extrabold font-mono tracking-tight">
                          {fmtCop(monthlyEquivalent)}
                        </span>
                        <span className={`text-xs ${isDarkFeatured ? 'text-[#D4CFC5]' : 'text-[#6B6862]'}`}>
                          /mes {billingPeriodView === 'annual' ? 'eq.' : ''}
                        </span>
                      </div>
                      <p className={`text-[11px] font-semibold mt-1 ${isDarkFeatured ? 'text-[#86EFAC]' : 'text-[#15803D]'}`}>
                        {billingPeriodView === 'annual'
                          ? `Facturado anual (-20%): ${fmtCop(p.annualPrice)}/año`
                          : `14 días gratis (DIAN Sandbox) · Luego ${fmtCop(p.monthlyPrice)}/mes`}
                      </p>
                    </div>

                    <ul className="space-y-2 text-xs">
                      {p.highlights.map((h) => (
                        <li key={h} className="flex items-start gap-2">
                          <span className="text-[#D9381E] font-bold mt-0.5">✓</span>
                          <span className={isDarkFeatured ? 'text-[#EDE9E0]' : 'text-[#3F3D38]'}>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-5 mt-5 border-t border-current/10">
                    <div
                      className={`w-full py-2.5 rounded-xl text-center text-xs font-extrabold uppercase tracking-wider transition ${
                        isSelected
                          ? 'bg-[#D9381E] text-white'
                          : isDarkFeatured
                            ? 'bg-white/10 text-white'
                            : 'bg-[#FAF8F3] text-[#161616]'
                      }`}
                    >
                      {isSelected ? `✓ Continuar con ${p.name} →` : `Elegir ${p.name}`}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white border border-[#E2DFD7] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-[#161616]">
                Plan seleccionado: <span className="text-[#D9381E]">{PLAN_CARDS.find((c) => c.tier === selectedTier)?.name}</span>
              </div>
              <p className="text-[11px] text-[#6B6862] mt-0.5 mb-0">
                Haz clic en cualquier plan arriba o abre el checkout seguro para pagar con Tarjeta (14 días gratis) o generar link PSE / Nequi / Bre-B.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setCheckoutModalOpen(true);
              }}
              className="px-6 py-3 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer border-0 shadow-sm shrink-0"
            >
              Continuar al Pago →
            </button>
          </div>
        </div>
      )}

      {!isVipExempt && (
        <SubscriptionCheckoutModal
          isOpen={checkoutModalOpen}
          onClose={() => setCheckoutModalOpen(false)}
          clientId={clientId}
          plan={PLAN_CARDS.find((c) => c.tier === selectedTier) || PLAN_CARDS[1]}
          billingPeriodView={billingPeriodView}
          setBillingPeriodView={setBillingPeriodView}
          billingRail={billingRail}
          setBillingRail={setBillingRail}
          manualCycle={manualCycle}
          setManualCycle={setManualCycle}
          consentAccepted={consentAccepted}
          setConsentAccepted={setConsentAccepted}
          epaycoPublicCfg={epaycoPublicCfg}
          companyProfile={companyProfile}
          submitting={submitting}
          setSubmitting={setSubmitting}
          feedback={feedback}
          setFeedback={setFeedback}
          onTrialActivated={handleTrialActivated}
          onManualCheckout={handleManualCheckout}
          formatCop={fmtCop}
        />
      )}

      <SubscriptionAddonsPanel
        clientId={clientId}
        subscription={subscription}
        selectedTier={selectedTier}
        onFeedback={(type, text, url) => setFeedback({ type, text, url })}
        onPackageActivated={handleTrialActivated}
        onOpenEnrollCard={() => {
          setFeedback(null);
          setBillingRail('auto');
          setCheckoutModalOpen(true);
        }}
      />

      {/* Opcional y separado: Pasarela de cobro propia del comercio para sus clientes finales (Links Bold) */}
      <div className="bg-white border border-[#E2DFD7] rounded-2xl shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setShowMerchantGateway((v) => !v)}
          className="w-full p-5 flex items-center justify-between gap-3 bg-[#FAF8F3] hover:bg-[#F3EFE6] border-0 cursor-pointer text-left transition"
        >
          <div>
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D9381E] block">
              Opcional · Recaudo a tus Clientes Finales (No es para pagar tu ERP)
            </span>
            <h4 className="font-serif text-lg text-[#161616] font-normal mt-0.5">
              Conectar tu propia cuenta Bold para links de pago en POS & WhatsApp
            </h4>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-white border border-[#E2DFD7]">
              {boldConfig?.configured ? (boldConfig.enabled ? 'ACTIVO' : 'PAUSADO') : 'NO CONFIGURADO'}
            </span>
            <span className="material-symbols-outlined text-[20px] text-[#161616]">
              {showMerchantGateway ? 'expand_less' : 'expand_more'}
            </span>
          </div>
        </button>

        {showMerchantGateway && (
          <div className="p-6 space-y-5 border-t border-[#E2DFD7]">
            {boldConfig?.webhookUrl && (
              <p className="text-[11px] text-[#6B6862] font-mono m-0">
                Webhook para pagos de tus clientes: <strong>{boldConfig.webhookUrl}</strong>
              </p>
            )}

            <form onSubmit={handleSaveBold} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs items-end">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#6B6862] mb-1">
                  Identity Key Bold
                </label>
                <input
                  type="text"
                  placeholder={boldConfig?.maskedIdentityKey || 'Ej: x-api-key...'}
                  value={boldIdentityKey}
                  onChange={(e) => setBoldIdentityKey(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#E2DFD7]"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#6B6862] mb-1">
                  Secret Key Webhook
                </label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={boldSecretKey}
                  onChange={(e) => setBoldSecretKey(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#E2DFD7]"
                  required
                />
              </div>
              <label className="flex items-center gap-2 p-2.5 rounded-xl border border-[#E2DFD7] bg-[#FAF8F3]">
                <input type="checkbox" checked={boldEnabled} onChange={(e) => setBoldEnabled(e.target.checked)} />
                <span className="font-bold">Habilitar en POS & Bot IA</span>
              </label>
              <button
                type="submit"
                disabled={savingBold}
                className="px-4 py-2.5 rounded-xl bg-[#D9381E] text-white font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 border-0"
              >
                {savingBold ? 'Guardando...' : 'Guardar Llaves'}
              </button>
            </form>

            <div className="pt-3 border-t border-[#E2DFD7] grid grid-cols-1 md:grid-cols-4 gap-3 text-xs items-end">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#6B6862] mb-1">Monto Link ($ COP)</label>
                <input
                  type="number"
                  step="any"
                  min={1000}
                  value={quickLinkAmount}
                  onChange={(e) => setQuickLinkAmount(e.target.value)}
                  className="w-full p-2 rounded-xl border border-[#E2DFD7]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-[#6B6862] mb-1">Concepto</label>
                <input
                  type="text"
                  value={quickLinkDesc}
                  onChange={(e) => setQuickLinkDesc(e.target.value)}
                  className="w-full p-2 rounded-xl border border-[#E2DFD7]"
                />
              </div>
              <button
                type="button"
                onClick={handleCreateQuickBoldLink}
                disabled={savingBold || !boldConfig?.enabled}
                className="px-4 py-2 rounded-xl bg-[#161616] text-white font-bold uppercase cursor-pointer disabled:opacity-40 border-0"
              >
                Generar Link de Cobro
              </button>
            </div>

            {boldLinks.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-t border-[#E2DFD7]">
                  <thead className="bg-[#FAF8F3] text-[10px] uppercase text-[#6B6862]">
                    <tr>
                      <th className="p-2">Link / Ref</th>
                      <th className="p-2">Descripción</th>
                      <th className="p-2">Monto</th>
                      <th className="p-2">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DFD7]">
                    {boldLinks.slice(0, 6).map((l) => (
                      <tr key={l.id}>
                        <td className="p-2 font-mono">
                          <a href={l.payment_url} target="_blank" rel="noopener noreferrer" className="text-[#D9381E] underline">
                            {l.bold_link_id}
                          </a>
                        </td>
                        <td className="p-2">{l.description}</td>
                        <td className="p-2 font-mono">{fmtCop(l.amount)}</td>
                        <td className="p-2 font-bold">{l.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {invoices.length > 0 && (
        <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 shadow-sm space-y-3">
          <h4 className="font-serif text-lg text-[#161616] font-normal">Historial de Facturación de tu Plan</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-t border-[#E2DFD7]">
              <thead className="bg-[#FAF8F3] text-[10px] uppercase text-[#6B6862]">
                <tr>
                  <th className="p-2">Referencia</th>
                  <th className="p-2">Concepto</th>
                  <th className="p-2">Pasarela</th>
                  <th className="p-2">Monto</th>
                  <th className="p-2">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DFD7]">
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="p-2 font-mono">{inv.reference_code}</td>
                    <td className="p-2">{inv.concept}</td>
                    <td className="p-2 uppercase">{inv.gateway}</td>
                    <td className="p-2 font-mono">{fmtCop(inv.amount_cop)}</td>
                    <td className="p-2 font-bold uppercase">{inv.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
