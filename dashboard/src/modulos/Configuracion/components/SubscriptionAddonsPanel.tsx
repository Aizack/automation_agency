import React, { useState } from 'react';
import type { TenantSubscriptionState } from '../../../utils/subscriptionAccess';
import type { SubscriptionTier } from '../types/subscription.types';
import {
  DIAN_CUNE_CATALOG,
  DIAN_FE_CATALOG,
  type ElectronicPackageCatalogItem,
} from '../../../components/landing/frantLandingData';
import {
  createAddonCheckoutApi,
  purchaseAddonWithSavedCardApi,
  type AddonCheckoutType,
} from '../functions/subscriptionApi';

interface SubscriptionAddonsPanelProps {
  clientId: string;
  subscription: TenantSubscriptionState | null;
  selectedTier: SubscriptionTier;
  onFeedback: (type: 'ok' | 'err', text: string, url?: string) => void;
  onPackageActivated?: () => Promise<void>;
  onOpenEnrollCard?: () => void;
}

function fmtCop(value: number): string {
  return `$${Math.round(value).toLocaleString('es-CO')} COP`;
}

function fmtShortDate(iso?: string | null): string {
  if (!iso) return 'Sin vigencia activa';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Sin vigencia activa';
  return dt.toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: '2-digit' });
}

export const SubscriptionAddonsPanel: React.FC<SubscriptionAddonsPanelProps> = ({
  clientId,
  subscription,
  selectedTier,
  onFeedback,
  onPackageActivated,
  onOpenEnrollCard,
}) => {
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'fe' | 'cune' | 'ops'>('fe');

  const currentTier = (
    subscription?.actualPlanTier && subscription.actualPlanTier !== 'trial'
      ? subscription.actualPlanTier
      : selectedTier
  ) as SubscriptionTier;

  const isEscala = currentTier === 'escala';
  const isVipExempt = Boolean(subscription?.isBillingExempt);
  const savedCard = subscription?.paymentMethod || null;

  const handleBuyBold = async (addonType: AddonCheckoutType) => {
    try {
      setBusyCode(`bold:${addonType}`);
      const json = await createAddonCheckoutApi({
        clientId,
        addonType,
        planTier: currentTier,
        hasDian: false,
      });
      if (!json.success || !json.checkout) {
        throw new Error(json.error || 'No se pudo generar el enlace Bold para este paquete.');
      }
      onFeedback(
        'ok',
        `Link Bold listo (${json.checkout.concept} · ${fmtCop(json.checkout.amountCop)}). Al aprobarse se acreditará automáticamente a tu NIT.`,
        json.checkout.paymentUrl
      );
    } catch (err: unknown) {
      onFeedback(
        'err',
        err instanceof Error ? err.message : 'Error generando enlace Bold de pago.'
      );
    } finally {
      setBusyCode(null);
    }
  };

  const handleBuyCard = async (addonType: AddonCheckoutType) => {
    if (!savedCard) {
      if (onOpenEnrollCard) {
        onOpenEnrollCard();
      } else {
        onFeedback(
          'err',
          'Aún no tienes una tarjeta matriculada en Davipay. Matricula una en el selector superior o paga con Link Bold (PSE / Nequi / Bre-B).'
        );
      }
      return;
    }

    try {
      setBusyCode(`card:${addonType}`);
      const json = await purchaseAddonWithSavedCardApi({ clientId, addonType });
      if (!json.success) {
        throw new Error(json.error || 'No se pudo procesar el cobro con tarjeta.');
      }
      if (json.requires3ds) {
        onFeedback(
          'ok',
          'Tu banco requiere confirmación 3D Secure para aprobar este paquete. Completa la verificación en el enlace:',
          json.paymentUrl || undefined
        );
        return;
      }
      onFeedback(
        'ok',
        `¡Paquete acreditado en 1 clic! (${json.concept || addonType} · ${fmtCop(json.amountCop || 0)}). Tu cupo ya quedó activo en producción.`
      );
      if (onPackageActivated) {
        await onPackageActivated();
      }
    } catch (err: unknown) {
      onFeedback(
        'err',
        err instanceof Error ? err.message : 'Error procesando compra con tarjeta Davipay.'
      );
    } finally {
      setBusyCode(null);
    }
  };

  const coreFe = DIAN_FE_CATALOG.filter((p) => !p.highVolume);
  const extraFe = DIAN_FE_CATALOG.filter((p) => p.highVolume);
  const coreCune = DIAN_CUNE_CATALOG.filter((p) => !p.highVolume);
  const extraCune = DIAN_CUNE_CATALOG.filter((p) => p.highVolume);

  const renderElectronicPackageCard = (pkg: ElectronicPackageCatalogItem) => {
    const boldBusy = busyCode === `bold:${pkg.code}`;
    const cardBusy = busyCode === `card:${pkg.code}`;
    const anyBusy = busyCode !== null;

    return (
      <div
        key={pkg.code}
        className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 transition ${
          pkg.badge
            ? 'border-[#D9381E] bg-white shadow-sm'
            : 'border-[#E2DFD7] bg-[#FAF8F3]/75 hover:border-[#161616]'
        }`}
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#6B6862]">
              {pkg.name}
            </span>
            {pkg.badge && (
              <span className="px-2 py-0.5 rounded-full bg-[#D9381E] text-white text-[9px] font-bold uppercase">
                {pkg.badge}
              </span>
            )}
          </div>
          <div className="text-sm font-extrabold text-[#161616]">{pkg.docsLabel}</div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-extrabold text-[#D9381E] font-mono">
              ${Math.round(pkg.annualPriceCop).toLocaleString('es-CO')}
            </span>
            <span className="text-[11px] font-semibold text-[#6B6862]">/ año</span>
            <span className="text-[10px] font-mono font-bold text-[#15803D] ml-auto">
              ({pkg.monthlyEquivLabel})
            </span>
          </div>
          <p className="text-[11px] text-[#57544E] m-0">{pkg.monthlyRateHint}</p>
          <div className="text-[10px] font-semibold text-[#15803D] bg-[#E7F6EC] rounded-lg px-2 py-1 inline-block">
            ✓ Certificado digital Factus incluido ($0)
          </div>
        </div>

        {!isVipExempt && (
          <div className="space-y-1.5 pt-2 border-t border-[#E2DFD7]">
            <button
              type="button"
              disabled={anyBusy}
              onClick={() => void handleBuyCard(pkg.code)}
              className="w-full py-2 px-3 rounded-xl bg-[#161616] hover:bg-black text-white text-[11px] font-bold cursor-pointer disabled:opacity-50 border-0 transition"
            >
              {cardBusy
                ? 'Procesando tarjeta...'
                : savedCard
                  ? `1-Clic Tarjeta (${savedCard.brand} •••• ${savedCard.last4})`
                  : 'Pagar con Tarjeta Davipay →'}
            </button>
            <button
              type="button"
              disabled={anyBusy}
              onClick={() => void handleBuyBold(pkg.code)}
              className="w-full py-2 px-3 rounded-xl bg-white hover:bg-[#FAF8F3] border border-[#D4CFC4] text-[#161616] text-[11px] font-bold cursor-pointer disabled:opacity-50 transition"
            >
              {boldBusy ? 'Generando link...' : 'Link Bold (PSE · Nequi · Bre-B)'}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div id="vitrina-fiscal-dian" className="bg-white border border-[#E2DFD7] rounded-2xl p-6 shadow-sm space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#EFECE4] pb-4">
        <div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D9381E] block">
            Vitrina Fiscal DIAN (Factus) &amp; Complementos Operativos
          </span>
          <h4 className="font-serif text-2xl text-[#161616] font-normal mt-0.5 mb-0">
            Paquetes Anuales DIAN (FE/DS y Nómina CUNE) por aparte
          </h4>
          <p className="text-xs text-[#6B6862] mt-1 mb-0">
            Compra o amplía tu bolsa en 1 clic con tu tarjeta matriculada o mediante Link Bold. Tus
            folios pagados tienen <strong>365 días de vigencia</strong> y se conservan aunque pauses
            o cambies tu plan mensual de software.
          </p>
        </div>

        <div className="inline-flex flex-wrap p-1 rounded-2xl bg-[#FAF8F3] border border-[#E2DFD7] gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('fe')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border-0 cursor-pointer transition ${
              activeTab === 'fe' ? 'bg-[#D9381E] text-white shadow-xs' : 'bg-transparent text-[#57544E]'
            }`}
          >
            Facturación DIAN (FE/DS)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cune')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border-0 cursor-pointer transition ${
              activeTab === 'cune' ? 'bg-[#D9381E] text-white shadow-xs' : 'bg-transparent text-[#57544E]'
            }`}
          >
            Nómina CUNE
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ops')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border-0 cursor-pointer transition ${
              activeTab === 'ops' ? 'bg-[#161616] text-white shadow-xs' : 'bg-transparent text-[#57544E]'
            }`}
          >
            Conectores &amp; Sedes
          </button>
        </div>
      </div>

      {/* Telemetría rápida del NIT emisor actual */}
      {subscription && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[#FAF8F3] border border-[#E2DFD7] flex items-center justify-between gap-3">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase text-[#6B6862] block">
                Bolsa FE / NC / ND / CUDS
              </span>
              <span className="font-mono text-base font-extrabold text-[#161616]">
                {subscription.dianAnnualDocsUsed} / {subscription.isUnlimited ? '∞' : subscription.dianAnnualDocsLimit} docs
              </span>
            </div>
            <span className="text-[11px] font-semibold text-[#57544E] text-right">
              Vigencia: {fmtShortDate(subscription.dianBagExpiresAt)}
            </span>
          </div>
          <div className="p-3.5 rounded-xl bg-[#FAF8F3] border border-[#E2DFD7] flex items-center justify-between gap-3">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase text-[#6B6862] block">
                Bolsa Nómina Electrónica (CUNE)
              </span>
              <span className="font-mono text-base font-extrabold text-[#161616]">
                {subscription.payrollDocsUsed} / {subscription.isUnlimited ? '∞' : subscription.payrollDocsLimit} CUNE
              </span>
            </div>
            <span className="text-[11px] font-semibold text-[#57544E] text-right">
              Vigencia: {fmtShortDate(subscription.payrollBagExpiresAt)}
            </span>
          </div>
        </div>
      )}

      {activeTab === 'fe' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
            {coreFe.map(renderElectronicPackageCard)}
          </div>
          <details className="rounded-xl border border-[#E2DFD7] bg-[#FAF8F3] p-4">
            <summary className="text-xs font-bold text-[#161616] cursor-pointer flex items-center justify-between list-none">
              <span>¿Emites más de 20.000 docs/año? Ver packs alto volumen (35.000 a 120.000 docs)</span>
              <span className="text-[#D9381E]">▾</span>
            </summary>
            <div className="mt-4 pt-3 border-t border-[#E2DFD7] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
              {extraFe.map(renderElectronicPackageCard)}
            </div>
          </details>
        </div>
      )}

      {activeTab === 'cune' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#FAF8F3] border border-[#E2DFD7] px-4 py-2.5 text-xs text-[#3F3D38]">
            Bolsa independiente de tus facturas (<strong>FE/DS</strong>). Válida 365 días por NIT emisor con certificado digital Factus incluido.
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {coreCune.map(renderElectronicPackageCard)}
          </div>
          <details className="rounded-xl border border-[#E2DFD7] bg-[#FAF8F3] p-4">
            <summary className="text-xs font-bold text-[#161616] cursor-pointer flex items-center justify-between list-none">
              <span>¿Tienes más de 25 empleados? Ver packs para 40, 65 y 100 empleados</span>
              <span className="text-[#D9381E]">▾</span>
            </summary>
            <div className="mt-4 pt-3 border-t border-[#E2DFD7] grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {extraCune.map(renderElectronicPackageCard)}
            </div>
          </details>
        </div>
      )}

      {activeTab === 'ops' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-[#E2DFD7] bg-[#FAF8F3] flex flex-col justify-between gap-3">
            <div>
              <h5 className="text-xs font-extrabold text-[#161616] m-0">Conector API Siigo / Alegra</h5>
              <div className="text-sm font-mono font-bold text-[#D9381E] mt-1">
                {isEscala ? 'Incluido ($0) en Escala' : '$49.000 COP / mes'}
              </div>
              <p className="text-[11px] text-[#6B6862] mt-1.5 mb-0">
                Sincroniza facturas directo hacia Siigo Nube o Alegra sin pagar bolsas Factus aparte.
              </p>
            </div>
            {!isVipExempt && !isEscala && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={busyCode !== null}
                  onClick={() => void handleBuyCard('siigo_alegra')}
                  className="w-full py-2 rounded-xl bg-[#161616] text-white text-[11px] font-bold cursor-pointer border-0"
                >
                  {savedCard ? 'Activar con Tarjeta' : 'Pagar con Tarjeta →'}
                </button>
                <button
                  type="button"
                  disabled={busyCode !== null}
                  onClick={() => void handleBuyBold('siigo_alegra')}
                  className="w-full py-2 rounded-xl bg-white border border-[#D4CFC4] text-[#161616] text-[11px] font-bold cursor-pointer"
                >
                  Link Bold (PSE / Nequi / Bre-B)
                </button>
              </div>
            )}
          </div>

          <div className="p-4 rounded-xl border border-[#E2DFD7] bg-[#FAF8F3] flex flex-col justify-between gap-3">
            <div>
              <h5 className="text-xs font-extrabold text-[#161616] m-0">Sede adicional</h5>
              <div className="text-sm font-mono font-bold text-[#D9381E] mt-1">+$99.000 COP / mes</div>
              <p className="text-[11px] text-[#6B6862] mt-1.5 mb-0">
                Amplía +1 sucursal operativa en tu cuenta (sin trimestres previos ni cláusulas).
              </p>
            </div>
            {!isVipExempt && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={busyCode !== null}
                  onClick={() => void handleBuyCard('extra_branch')}
                  className="w-full py-2 rounded-xl bg-[#161616] text-white text-[11px] font-bold cursor-pointer border-0"
                >
                  {savedCard ? 'Agregar Sede con Tarjeta' : 'Pagar con Tarjeta →'}
                </button>
                <button
                  type="button"
                  disabled={busyCode !== null}
                  onClick={() => void handleBuyBold('extra_branch')}
                  className="w-full py-2 rounded-xl bg-white border border-[#D4CFC4] text-[#161616] text-[11px] font-bold cursor-pointer"
                >
                  Link Bold (PSE / Nequi / Bre-B)
                </button>
              </div>
            )}
          </div>

          <div className="p-4 rounded-xl border border-[#E2DFD7] bg-[#FAF8F3] flex flex-col justify-between gap-3">
            <div>
              <h5 className="text-xs font-extrabold text-[#161616] m-0">Recarga IA (+1.000 turnos)</h5>
              <div className="text-sm font-mono font-bold text-[#D9381E] mt-1">$29.900 COP</div>
              <p className="text-[11px] text-[#6B6862] mt-1.5 mb-0">
                Incluye +1.000 turnos IA WhatsApp y +200 transcripciones de audio adicionales.
              </p>
            </div>
            {!isVipExempt && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={busyCode !== null}
                  onClick={() => void handleBuyCard('ai_recharge')}
                  className="w-full py-2 rounded-xl bg-[#161616] text-white text-[11px] font-bold cursor-pointer border-0"
                >
                  {savedCard ? 'Recargar con Tarjeta' : 'Pagar con Tarjeta →'}
                </button>
                <button
                  type="button"
                  disabled={busyCode !== null}
                  onClick={() => void handleBuyBold('ai_recharge')}
                  className="w-full py-2 rounded-xl bg-white border border-[#D4CFC4] text-[#161616] text-[11px] font-bold cursor-pointer"
                >
                  Link Bold (PSE / Nequi / Bre-B)
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
