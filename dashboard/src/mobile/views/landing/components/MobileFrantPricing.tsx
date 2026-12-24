import React, { useState } from 'react';
import {
  LANDING_ASSETS,
  getMobilePlanData,
  type BillingCycle,
  type PlanKey,
} from '../../../../components/landing/frantLandingData';
import { FrantElectronicPackagesShowcase } from '../../../../components/landing/FrantElectronicPackagesShowcase';
import {
  buildWhatsAppSalesUrl,
  trackMetaPixelEvent,
} from '../../../../utils/marketingTracking';

interface MobileFrantPricingProps {
  onLoginClick?: () => void;
}

export const MobileFrantPricing: React.FC<MobileFrantPricingProps> = ({ onLoginClick }) => {
  const [mCycle, setMCycle] = useState<BillingCycle>('monthly');
  const [mPlan, setMPlan] = useState<PlanKey>('crecimiento');

  const data = getMobilePlanData(mPlan, mCycle);

  const handleSelectMobilePlan = () => {
    trackMetaPixelEvent('InitiateCheckout', {
      content_name: data.key,
      currency: 'COP',
      value: data.numericValue,
      device: 'mobile',
    });
    if (onLoginClick) {
      window.history.pushState(
        {},
        '',
        `/login?mode=register&plan=${data.key}&cycle=${mCycle}`
      );
      onLoginClick();
    } else {
      window.open(
        buildWhatsAppSalesUrl(
          `Hola, quiero activar ${data.tag} de Frant ERP (móvil · ${mCycle === 'annual' ? 'Anual -20%' : 'Mensual'})`
        ),
        '_blank'
      );
    }
  };

  const planTabs: { key: PlanKey; label: string }[] = [
    { key: 'esencial', label: 'Esencial' },
    { key: 'crecimiento', label: 'Crecimiento ⭐' },
    { key: 'escala', label: 'Escala' },
  ];

  return (
    <section id="m-planes" className="relative px-4 py-10 overflow-hidden bg-[#FAF8F3]">
      <div className="absolute inset-0">
        <img
          src={LANDING_ASSETS.pricingGrowth}
          alt="Crecimiento comercial en tienda"
          className="w-full h-full object-cover"
        />
      </div>

      <div className="relative space-y-5">
        <div className="m-pricing-header-glass rounded-2xl p-5 text-center text-[#161616] space-y-2 shadow-lg">
          <div className="font-mono text-[11px] uppercase tracking-widest text-[#B82B14] font-bold">
            PRECIOS CLAROS, SIN LETRA PEQUEÑA
          </div>
          <h2 className="font-serif text-3xl leading-[1.08] font-normal text-[#161616] m-0">
            Empieza simple y crece{' '}
            <span className="italic text-[#D9381E]">sin multas ni costos sorpresa.</span>
          </h2>
        </div>

        <div className="m-toggle-shell grid grid-cols-2 p-1 rounded-xl gap-1">
          <button
            type="button"
            onClick={() => setMCycle('monthly')}
            className={`py-2 rounded-lg text-[11px] font-bold cursor-pointer border-0 ${
              mCycle === 'monthly' ? 'bg-[#D9381E] text-white' : 'bg-transparent text-white/75'
            }`}
          >
            Mensual (14d gratis)
          </button>
          <button
            type="button"
            onClick={() => setMCycle('annual')}
            className={`py-2 rounded-lg text-[11px] font-bold cursor-pointer border-0 ${
              mCycle === 'annual' ? 'bg-[#D9381E] text-white' : 'bg-transparent text-white/75'
            }`}
          >
            Anual (-20% ahorro)
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {planTabs.map((tab) => {
            const active = mPlan === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setMPlan(tab.key)}
                className={`py-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  active
                    ? 'border-[#D9381E] bg-white text-[#D9381E]'
                    : 'border-white/20 bg-white/10 text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tarjeta única focalizada del plan seleccionado en cristal translúcido */}
        <div className="m-plan-card-glass rounded-2xl text-[#161616] p-5 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[#D9381E]">{data.tag}</span>
            {data.badge && (
              <span className="px-2 py-0.5 rounded-full bg-[#D9381E] text-white font-mono text-[10px] font-bold">
                {data.badge}
              </span>
            )}
          </div>
          <p className="text-xs text-[#3F3D38] !mt-1 m-0">{data.desc}</p>
          <div className="pb-3 border-b border-[#E2DFD7]">
            <div className="flex items-baseline gap-1">
              <span className="font-mono text-3xl font-bold text-[#161616] tabular-nums">
                {data.price}
              </span>
              <span className="font-mono text-[11px] text-[#6B6862]">COP / mes</span>
            </div>
            <div className="font-mono text-[11px] text-[#6B6862] mt-0.5">{data.sub}</div>
          </div>

          <ul className="space-y-2 text-xs text-[#3F3D38] list-none p-0 m-0">
            {data.bullets.map((bullet) => (
              <li key={bullet} className="flex gap-1.5">
                <span className="text-[#15803D] font-bold">✓</span>
                <span>{bullet}</span>
              </li>
            ))}
          </ul>

          <details className="rounded-lg bg-[#FAF8F3] border border-[#E2DFD7] p-2.5 text-[11px] text-[#3F3D38]">
            <summary className="font-semibold text-[#161616] cursor-pointer flex justify-between list-none">
              <span>Ver detalle técnico y contable</span>
              <span className="chev transition-transform">▾</span>
            </summary>
            <p className="mt-2 pt-2 border-t border-[#E2DFD7] leading-relaxed mb-0">{data.tech}</p>
          </details>

          <div className="space-y-2">
            <button
              type="button"
              onClick={handleSelectMobilePlan}
              className="block w-full py-3 rounded-xl bg-[#D9381E] text-white text-xs font-bold text-center cursor-pointer border-0"
            >
              {data.cta}
            </button>
            <a
              href={buildWhatsAppSalesUrl(
                `Hola, quiero activar ${data.tag} de Frant ERP (móvil · ${mCycle === 'annual' ? 'Anual -20%' : 'Mensual'})`
              )}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackMetaPixelEvent('Lead', {
                  content_name: `${data.key}_mobile_wa`,
                })
              }
              className="block text-center text-[11px] text-[#4E4B46] underline"
            >
              ¿Dudas? Escríbenos por WhatsApp
            </a>
          </div>
        </div>

        {/* ESPACIO DEDICADO DE FACTURACIÓN Y NÓMINA ELECTRÓNICA DIAN MÓVIL */}
        <FrantElectronicPackagesShowcase variant="mobile" />

        <details className="m-conditions-box rounded-xl p-4 text-xs">
          <summary className="font-bold text-white cursor-pointer flex justify-between items-center list-none">
            <span>Ver condiciones claras (Trial 14d, DIAN/CUNE, Bold y Meta)</span>
            <span className="chev transition-transform">▾</span>
          </summary>
          <div className="mt-2.5 space-y-2 leading-relaxed border-t border-white/20 pt-2.5 text-[#EFECE5]">
            <p className="m-0">
              1. Prueba gratis de 14 días registrando tarjeta (DIAN en modo pruebas Sandbox, sin
              emitir real). Preaviso Día 12 y cancelas en 1 clic.
            </p>
            <p className="m-0">
              2. Al Día 15 inicia tu mensualidad normal ($129k, $269k o $549k) mes a mes sin
              trimestres obligatorios (o elige Anual -20% ahorro).
            </p>
            <p className="m-0">
              3. Las bolsas anuales DIAN FE/DS y Nómina CUNE se adquieren por aparte desde el ERP
              solo si emites ante la DIAN con Frant; conservan 365 días de vigencia aunque pauses
              o cambies tu software.
            </p>
            <p className="m-0">
              4. PSE, Nequi o Bre-B (Bold) disponibles Mensual o Anual (-20%). Plantillas Meta
              fuera de 24h (~$3 COP) van directo a tu Meta Business.
            </p>
          </div>
        </details>
      </div>
    </section>
  );
};
