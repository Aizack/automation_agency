import React, { useEffect } from 'react';
import type {
  BillingRail,
  CompanyBillingDefaults,
  EpaycoPublicConfig,
  FeedbackBannerState,
  ManualBillingCycle,
  PlanCardOption,
} from '../types/subscription.types';
import { DavipayTrialCardForm } from './DavipayTrialCardForm';

interface SubscriptionCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  clientId: string;
  plan: PlanCardOption;
  billingPeriodView: 'monthly' | 'annual';
  setBillingPeriodView: (v: 'monthly' | 'annual') => void;
  billingRail: BillingRail;
  setBillingRail: (v: BillingRail) => void;
  manualCycle: ManualBillingCycle;
  setManualCycle: (v: ManualBillingCycle) => void;
  consentAccepted: boolean;
  setConsentAccepted: (v: boolean) => void;
  epaycoPublicCfg: EpaycoPublicConfig | null;
  companyProfile: CompanyBillingDefaults | null;
  submitting: boolean;
  setSubmitting: (v: boolean) => void;
  feedback: FeedbackBannerState | null;
  setFeedback: (v: FeedbackBannerState | null) => void;
  onTrialActivated: () => Promise<void>;
  onManualCheckout: () => Promise<void>;
  formatCop: (val: number | null | undefined) => string;
}

export const SubscriptionCheckoutModal: React.FC<SubscriptionCheckoutModalProps> = ({
  isOpen,
  onClose,
  clientId,
  plan,
  billingPeriodView,
  setBillingPeriodView,
  billingRail,
  setBillingRail,
  manualCycle,
  setManualCycle,
  consentAccepted,
  setConsentAccepted,
  epaycoPublicCfg,
  companyProfile,
  submitting,
  setSubmitting,
  feedback,
  setFeedback,
  onTrialActivated,
  onManualCheckout,
  formatCop,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const effectiveManualCycle: 'monthly' | 'annual' =
    billingPeriodView === 'annual' || manualCycle === 'annual' ? 'annual' : 'monthly';

  const manualAmount =
    effectiveManualCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl bg-white border border-[#E2DFD7] rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera Modal */}
        <div className="flex items-center justify-between px-5 sm:px-7 py-4 border-b border-[#EFECE4] bg-[#FAF8F3]">
          <div>
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#D9381E] block">
              Checkout Seguro · Frant ERP
            </span>
            <h3 className="font-serif text-xl sm:text-2xl text-[#161616] font-normal m-0">
              Activar Plan {plan.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de pago"
            className="w-9 h-9 rounded-full bg-white border border-[#E2DFD7] hover:border-[#161616] text-[#161616] flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Contenido scrollable 2 columnas */}
        <div className="overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Columna Izquierda: Resumen y Garantías */}
          <div className="lg:col-span-5 bg-[#121417] text-[#F6F4EE] p-5 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-serif text-2xl text-white">{plan.name}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#D9381E] text-white text-[10px] font-bold uppercase">
                    {plan.badge}
                  </span>
                </div>
                <p className="text-xs text-[#C7C2B8] mt-1 mb-0">{plan.tagline}</p>
              </div>

              {/* Desglose de Total a Pagar */}
              <div className="rounded-2xl bg-white/5 border border-white/15 p-4 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-[#D4CFC5]">
                    {billingRail === 'auto' ? 'Total a pagar hoy:' : 'Total enlace de pago:'}
                  </span>
                  <span className="font-mono text-2xl font-extrabold text-white">
                    {billingRail === 'auto' ? '$0 COP' : formatCop(manualAmount)}
                  </span>
                </div>
                {billingRail === 'auto' ? (
                  <p className="text-[11px] text-[#86EFAC] m-0 leading-relaxed">
                    <strong>14 días de prueba gratis.</strong> Al Día 15 se cobra tu mensualidad de{' '}
                    <strong>{formatCop(plan.monthlyPrice)}/mes</strong> (cancela en 1 clic).
                  </p>
                ) : (
                  <p className="text-[11px] text-[#C7C2B8] m-0 leading-relaxed">
                    Pago único por{' '}
                    <strong>
                      {effectiveManualCycle === 'annual' ? '1 año (-20% ahorro)' : '1 mes de servicio'}
                    </strong>{' '}
                    sin débitos automáticos futuros.
                  </p>
                )}
              </div>

              {/* Nota discreta sobre módulo DIAN y bolsas anuales aparte */}
              <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 text-[11px] text-[#D4CFC5] leading-relaxed">
                El módulo DIAN viene listo en <strong>Modo Pruebas</strong>. Cuando quieras emitir
                facturas o nómina real ante la DIAN, compras tu paquete anual en Configuración
                desde <strong>$219.000/año (FE)</strong> o <strong>$79.000/año (CUNE)</strong>.
              </div>

              <ul className="space-y-2 text-xs text-[#E8E4DA] list-none p-0 m-0">
                {plan.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2">
                    <span className="text-[#D9381E] font-bold">✓</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Sellos de Confianza Fintech */}
            <div className="pt-4 border-t border-white/15 space-y-1.5 text-[11px] text-[#C7C2B8]">
              <div className="flex items-center gap-2 text-white font-semibold">
                <span className="material-symbols-outlined text-[16px] text-[#86EFAC]">shield_lock</span>
                <span>Checkout protegido · Estándar PCI DSS</span>
              </div>
              <p className="m-0">
                Te notificamos por WhatsApp y correo 48h antes del Día 12 y cancelas en 1 clic sin penalidad (Ley 1480).
              </p>
            </div>
          </div>

          {/* Columna Derecha: Método de Pago y Facturación */}
          <div className="lg:col-span-7 p-5 sm:p-7 space-y-5 bg-white">
            {/* Selector de Canal de Pago */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setBillingRail('auto');
                  setFeedback(null);
                }}
                className={`p-3 rounded-2xl border-2 text-left cursor-pointer transition ${
                  billingRail === 'auto'
                    ? 'border-[#161616] bg-[#FAF8F3]'
                    : 'border-[#E2DFD7] bg-white hover:border-[#D4CFC4]'
                }`}
              >
                <div className="text-xs font-extrabold text-[#161616]">💳 Tarjeta Débito / Crédito</div>
                <div className="text-[11px] text-[#15803D] font-semibold mt-0.5">
                  Cobro automático · 14 días gratis ($0 hoy)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setBillingRail('manual');
                  setFeedback(null);
                }}
                className={`p-3 rounded-2xl border-2 text-left cursor-pointer transition ${
                  billingRail === 'manual'
                    ? 'border-[#161616] bg-[#FAF8F3]'
                    : 'border-[#E2DFD7] bg-white hover:border-[#D4CFC4]'
                }`}
              >
                <div className="text-xs font-extrabold text-[#161616]">🏦 Link PSE · Nequi · Bre-B</div>
                <div className="text-[11px] text-[#6B6862] font-semibold mt-0.5">
                  Mensual o Anual (-20%)
                </div>
              </button>
            </div>

            {feedback && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  feedback.type === 'ok'
                    ? 'border-[#15803D]/40 bg-[#F0FDF4] text-[#14532D]'
                    : 'border-[#D9381E]/40 bg-[#FEF2F2] text-[#991B1B]'
                }`}
              >
                <span className="font-medium">{feedback.text}</span>
                {feedback.url && (
                  <a
                    href={feedback.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-[#161616] text-white font-bold text-[11px] shrink-0 no-underline text-center"
                  >
                    Abrir Link de Pago →
                  </a>
                )}
              </div>
            )}

            {/* Checkbox Ley 1480 obligatorio */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FAF8F3] border border-[#E2DFD7] text-[11px] text-[#161616] cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 accent-[#D9381E] shrink-0"
              />
              <span>
                Acepto los términos, la renovación automática (si elijo tarjeta) y la política de retracto (Ley 1480 / SIC).
              </span>
            </label>

            {billingRail === 'auto' ? (
              <DavipayTrialCardForm
                clientId={clientId}
                selectedTier={plan.tier}
                hasDian={false}
                consentAccepted={consentAccepted}
                epaycoPublicCfg={epaycoPublicCfg}
                companyProfile={companyProfile}
                submitting={submitting}
                setSubmitting={setSubmitting}
                setFeedback={setFeedback}
                onTrialActivated={async () => {
                  await onTrialActivated();
                }}
                formatCop={formatCop}
              />
            ) : (
              <div className="space-y-4">
                <div>
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-[#161616] mb-2">
                    Elige el período del enlace de pago
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setBillingPeriodView('monthly');
                        setManualCycle('monthly');
                      }}
                      className={`p-3.5 rounded-xl border-2 text-left cursor-pointer transition ${
                        effectiveManualCycle === 'monthly'
                          ? 'border-[#D9381E] bg-[#FAF8F3]'
                          : 'border-[#E2DFD7] bg-white hover:border-[#161616]'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#161616]">Mensual</div>
                      <div className="font-mono text-base font-extrabold text-[#161616] mt-0.5">
                        {formatCop(plan.monthlyPrice)}
                      </div>
                      <div className="text-[10px] text-[#6B6862] mt-0.5">Mes a mes sin cláusulas</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBillingPeriodView('annual');
                        setManualCycle('annual');
                      }}
                      className={`p-3.5 rounded-xl border-2 text-left cursor-pointer transition ${
                        effectiveManualCycle === 'annual'
                          ? 'border-[#D9381E] bg-[#FAF8F3]'
                          : 'border-[#E2DFD7] bg-white hover:border-[#161616]'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#161616]">Anual (-20% OFF)</div>
                      <div className="font-mono text-base font-extrabold text-[#161616] mt-0.5">
                        {formatCop(plan.annualPrice)}
                      </div>
                      <div className="text-[10px] text-[#15803D] font-semibold mt-0.5">
                        Equivale a {formatCop(Math.round(plan.annualPrice / 12))}/mes
                      </div>
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void onManualCheckout()}
                  disabled={submitting}
                  className="w-full py-3.5 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-sm font-bold cursor-pointer disabled:opacity-50 border-0 shadow-md transition"
                >
                  {submitting
                    ? 'Generando enlace seguro Bold...'
                    : `Generar Link PSE / Nequi / Bre-B (${formatCop(manualAmount)})`}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
