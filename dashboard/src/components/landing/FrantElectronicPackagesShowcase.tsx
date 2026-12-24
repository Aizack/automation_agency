import React, { useState } from 'react';
import {
  DIAN_CUNE_CATALOG,
  DIAN_FE_CATALOG,
  OPERATIONAL_ADDONS_CATALOG,
  type ElectronicPackageCatalogItem,
} from './frantLandingData';

interface FrantElectronicPackagesShowcaseProps {
  variant: 'desktop' | 'mobile';
}

function fmtCop(value: number): string {
  return `$${Math.round(value).toLocaleString('es-CO')}`;
}

export const FrantElectronicPackagesShowcase: React.FC<FrantElectronicPackagesShowcaseProps> = ({
  variant,
}) => {
  const [activeTab, setActiveTab] = useState<'fe' | 'cune'>('fe');
  const isMobile = variant === 'mobile';

  const coreFePackages = DIAN_FE_CATALOG.filter((p) => !p.highVolume);
  const extraFePackages = DIAN_FE_CATALOG.filter((p) => p.highVolume);

  const coreCunePackages = DIAN_CUNE_CATALOG.filter((p) => !p.highVolume);
  const extraCunePackages = DIAN_CUNE_CATALOG.filter((p) => p.highVolume);

  const renderCard = (pkg: ElectronicPackageCatalogItem) => {
    const highlighted = Boolean(pkg.badge);
    return (
      <article
        key={pkg.code}
        className={`${
          highlighted ? 'pricing-card-glass-featured' : 'pricing-card-glass'
        } rounded-2xl text-[#161616] ${isMobile ? 'p-4' : 'p-5'} flex flex-col justify-between gap-3`}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#2F2D29]">
              {pkg.name}
            </span>
            {pkg.badge && (
              <span className="px-2 py-0.5 rounded-full bg-[#D9381E] text-white font-mono text-[10px] font-bold">
                {pkg.badge}
              </span>
            )}
          </div>

          <div className="font-serif text-xl font-normal text-[#161616] leading-tight">
            {pkg.docsLabel}
          </div>

          <div className="pt-1 border-t border-[#D4CFC4]/75">
            <div className="flex items-baseline gap-1 flex-wrap">
              <span className="font-mono text-2xl font-bold text-[#161616] tabular-nums">
                {fmtCop(pkg.annualPriceCop)}
              </span>
              <span className="font-mono text-[11px] font-semibold text-[#4E4B46]">/año</span>
            </div>
            <div className="font-mono text-[11px] font-bold text-[#D9381E] mt-0.5">
              {pkg.monthlyEquivLabel}
            </div>
          </div>

          <p className="text-[11px] text-[#3F3D38] m-0 leading-snug">{pkg.monthlyRateHint}</p>
        </div>

        <div className="dian-ok-pill rounded-xl px-2.5 py-1.5 text-[10px] font-bold flex items-center gap-1.5">
          <span>✓</span>
          <span>Certificado digital Factus incluido ($0 adicional)</span>
        </div>
      </article>
    );
  };

  return (
    <div id={isMobile ? 'm-paquetes-dian' : 'paquetes-dian'} className="space-y-5">
      {/* Cabecera + 3 Beneficios Clave */}
      <div
        className={`${
          isMobile ? 'm-pricing-header-glass rounded-2xl p-4' : 'pricing-header-glass rounded-3xl px-8 py-6'
        } text-center text-[#161616] space-y-3`}
      >
        <div className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#B82B14]">
          PAQUETES ANUALES INDEPENDIENTES · DIAN FACTUS
        </div>
        <h3
          className={`font-serif font-normal text-[#161616] m-0 ${
            isMobile ? 'text-2xl leading-tight' : 'text-3xl leading-[1.1]'
          }`}
        >
          Facturación Electrónica y Nómina CUNE{' '}
          <span className="italic text-[#D9381E]">solo si los necesitas</span>
        </h3>
        <p className={`${isMobile ? 'text-xs' : 'text-sm'} text-[#2F2D29] max-w-3xl mx-auto m-0`}>
          Activa tu bolsa anual aparte dentro del ERP cuando vayas a transmitir ante la DIAN. Si
          solo usas POS, WhatsApp IA o Siigo/Alegra, pagas <strong>$0 en paquetes Factus</strong>.
        </p>

        <div
          className={`pt-2 grid ${
            isMobile ? 'grid-cols-1 gap-1.5 text-left' : 'grid-cols-3 gap-3 text-center'
          } text-xs font-semibold text-[#161616]`}
        >
          <div className="pricing-detail-glass rounded-xl px-3 py-2">
            1) Vigencia <strong>365 días</strong> por NIT emisor
          </div>
          <div className="pricing-detail-glass rounded-xl px-3 py-2">
            2) Válido para <strong>todas tus sedes</strong> del mismo NIT
          </div>
          <div className="pricing-detail-glass rounded-xl px-3 py-2">
            3) <strong>Sin topes</strong> por volumen de ventas en pesos
          </div>
        </div>
      </div>

      {/* Switch de pestañas FE vs CUNE */}
      <div className="flex justify-center">
        <div
          className={`${
            isMobile ? 'm-toggle-shell grid grid-cols-2 w-full' : 'pricing-toggle-shell inline-flex'
          } p-1.5 rounded-2xl gap-1.5 shadow-xl`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('fe')}
            className={`${
              isMobile ? 'px-2.5 py-2 text-[11px]' : 'px-5 py-2.5 text-sm'
            } rounded-xl font-semibold transition cursor-pointer border-0 ${
              activeTab === 'fe'
                ? 'bg-[#D9381E] text-white shadow-sm'
                : 'text-white/80 hover:text-white bg-transparent'
            }`}
          >
            Facturación DIAN (FE · NC/ND · CUDS)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cune')}
            className={`${
              isMobile ? 'px-2.5 py-2 text-[11px]' : 'px-5 py-2.5 text-sm'
            } rounded-xl font-semibold transition cursor-pointer border-0 ${
              activeTab === 'cune'
                ? 'bg-[#D9381E] text-white shadow-sm'
                : 'text-white/80 hover:text-white bg-transparent'
            }`}
          >
            Nómina Electrónica DIAN (CUNE)
          </button>
        </div>
      </div>

      {/* Contenido Tab 1: Facturación Electrónica FE/NC/ND/CUDS */}
      {activeTab === 'fe' ? (
        <div className="space-y-4">
          <div
            className={
              isMobile
                ? 'grid grid-cols-1 gap-3'
                : 'grid grid-cols-2 lg:grid-cols-5 gap-4 items-stretch'
            }
          >
            {coreFePackages.map(renderCard)}
          </div>

          <details className="pricing-header-glass rounded-2xl p-4 text-[#161616]">
            <summary className="font-semibold text-xs sm:text-sm cursor-pointer flex items-center justify-between gap-2 list-none">
              <span>
                ¿Emites más de 20.000 docs/año? Ver packs de 35.000 a 120.000 docs
              </span>
              <span className="chev text-[#D9381E] transition-transform shrink-0">▾</span>
            </summary>
            <div
              className={`mt-4 pt-4 border-t border-[#D4CFC4] grid ${
                isMobile ? 'grid-cols-1 gap-3' : 'grid-cols-2 lg:grid-cols-4 gap-4'
              }`}
            >
              {extraFePackages.map(renderCard)}
            </div>
          </details>
        </div>
      ) : (
        /* Contenido Tab 2: Nómina Electrónica CUNE */
        <div className="space-y-4">
          <div className="pricing-header-glass rounded-2xl px-4 py-3 text-center text-xs sm:text-sm text-[#161616] font-medium">
            Bolsa independiente (no gasta folios de tus facturas) · Certificado digital incluido ·
            Vigencia 365 días.
          </div>

          <div
            className={
              isMobile
                ? 'grid grid-cols-1 gap-3'
                : 'grid grid-cols-2 lg:grid-cols-4 gap-4 items-stretch'
            }
          >
            {coreCunePackages.map(renderCard)}
          </div>

          <details className="pricing-header-glass rounded-2xl p-4 text-[#161616]">
            <summary className="font-semibold text-xs sm:text-sm cursor-pointer flex items-center justify-between gap-2 list-none">
              <span>
                ¿Tienes más de 25 empleados? Ver packs para 40, 65 y 100 empleados
              </span>
              <span className="chev text-[#D9381E] transition-transform shrink-0">▾</span>
            </summary>
            <div
              className={`mt-4 pt-4 border-t border-[#D4CFC4] grid ${
                isMobile ? 'grid-cols-1 gap-3' : 'grid-cols-3 gap-4'
              }`}
            >
              {extraCunePackages.map(renderCard)}
            </div>
          </details>
        </div>
      )}

      {/* Mini tira inferior de Add-ons operativos */}
      <div
        className={`pricing-header-glass rounded-2xl ${
          isMobile ? 'p-3.5' : 'px-6 py-4'
        } flex ${
          isMobile ? 'flex-col gap-2.5' : 'flex-row flex-wrap items-center justify-between gap-4'
        } text-xs text-[#161616]`}
      >
        <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B82B14]">
          Add-ons operativos opcionales:
        </span>
        <div
          className={`flex ${
            isMobile ? 'flex-col gap-1.5' : 'flex-wrap items-center gap-4'
          } font-medium`}
        >
          {OPERATIONAL_ADDONS_CATALOG.map((item) => (
            <div key={item.code} className="flex items-center gap-1.5">
              <span className="text-[#15803D] font-bold">•</span>
              <span>
                <strong>{item.title}</strong> ({item.priceLabel} · {item.note})
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
