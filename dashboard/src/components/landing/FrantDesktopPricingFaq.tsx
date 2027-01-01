import React, { useState } from 'react';
import {
  LANDING_ASSETS,
  FRANT_FAQS,
  type BillingCycle,
  type PlanKey,
} from './frantLandingData';
import { FrantElectronicPackagesShowcase } from './FrantElectronicPackagesShowcase';
import {
  buildWhatsAppSalesUrl,
  openCookiePreferencesModal,
  trackMetaPixelEvent,
  SUPPORT_EMAIL,
  WHATSAPP_SALES_DISPLAY,
} from '../../utils/marketingTracking';
import type { LegalDocTab } from '../LegalDocsModal';

interface FrantDesktopPricingFaqProps {
  onLoginClick: () => void;
  onOpenLegal: (tab: LegalDocTab) => void;
}

export const FrantDesktopPricingFaq: React.FC<FrantDesktopPricingFaqProps> = ({
  onLoginClick,
  onOpenLegal,
}) => {
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');

  const handlePlanClick = (plan: PlanKey, numericValue: number) => {
    trackMetaPixelEvent('InitiateCheckout', {
      content_name: plan,
      currency: 'COP',
      value: numericValue,
      billing_cycle: billingCycle,
    });
  };

  const handleRegisterPlanClick = (plan: PlanKey, numericValue: number) => {
    handlePlanClick(plan, numericValue);
    window.history.pushState(
      {},
      '',
      `/login?mode=register&plan=${plan}&cycle=${billingCycle}`
    );
    onLoginClick();
  };

  const esencialPrice = billingCycle === 'annual' ? '$103.200' : '$129.000';
  const esencialSub =
    billingCycle === 'annual'
      ? 'facturado $1.238.400 al año (-20% ahorro)'
      : '14 días gratis (DIAN Sandbox) · luego $129.000 mes a mes';

  const crecimientoPrice = billingCycle === 'annual' ? '$215.200' : '$269.000';
  const crecimientoSub =
    billingCycle === 'annual'
      ? 'facturado $2.582.400 al año (-20% ahorro)'
      : '14 días gratis (DIAN Sandbox) · luego $269.000 mes a mes';

  const escalaPrice = billingCycle === 'annual' ? '$439.200' : '$549.000';
  const escalaSub =
    billingCycle === 'annual'
      ? 'facturado $5.270.400 al año (-20% ahorro)'
      : '14 días gratis (DIAN Sandbox) · luego $549.000 mes a mes';

  const onToggleCls =
    'px-5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer bg-[#D9381E] text-white shadow-sm border-0';
  const offToggleCls =
    'px-5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer text-white/75 hover:text-white bg-transparent border-0';

  return (
    <>
      {/* 1.6. PRECIOS CLAROS V3.1 (FOTO LUMINOSA INTACTA + CRISTAL TRANSLÚCIDO) */}
      <section id="planes" className="relative py-20 px-8 overflow-hidden bg-[#FAF8F3]">
        <div className="absolute inset-0">
          <img
            src={LANDING_ASSETS.pricingGrowth}
            alt="Comercio colombiano atendiendo clientes con tranquilidad mientras crece"
            className="w-full h-full object-cover object-center"
          />
        </div>

        <div className="relative max-w-7xl mx-auto space-y-10">
          <div className="text-center max-w-3xl mx-auto space-y-5 reveal-up">
            <div className="pricing-header-glass rounded-3xl px-8 py-6 inline-block w-full space-y-3">
              <div className="font-mono text-sm font-bold uppercase tracking-[0.2em] text-[#B82B14]">
                PRECIOS CLAROS, SIN LETRA PEQUEÑA
              </div>
              <h2 className="font-serif text-4xl xl:text-5xl leading-[1.06] font-normal text-[#161616]">
                Empieza simple y crece{' '}
                <span className="italic text-[#D9381E]">sin multas ni costos sorpresa.</span>
              </h2>
            </div>

            <div className="pt-1 flex flex-col items-center gap-3 text-white">
              <div className="pricing-toggle-shell inline-flex p-1.5 rounded-2xl gap-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={billingCycle === 'monthly' ? onToggleCls : offToggleCls}
                >
                  Pago Mensual (14 días gratis)
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('annual')}
                  className={billingCycle === 'annual' ? onToggleCls : offToggleCls}
                >
                  Pago Anual (-20% ahorro)
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-6 items-stretch">
            {/* ESENCIAL */}
            <article className="pricing-card-glass rounded-3xl text-[#161616] p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-5">
                <div>
                  <div className="font-mono text-xs font-bold uppercase tracking-wider text-[#2F2D29]">
                    ESENCIAL
                  </div>
                  <p className="text-sm font-medium text-[#24221F] mt-1">
                    Ideal para arrancar ordenado con 1 local
                  </p>
                </div>
                <div className="pb-5 border-b border-[#D4CFC4]">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-4xl font-bold text-[#161616] tabular-nums">
                      {esencialPrice}
                    </span>
                    <span className="font-mono text-sm font-semibold text-[#2F2D29]">COP / mes</span>
                  </div>
                  <div className="font-mono text-[13px] font-semibold text-[#2F2D29] mt-1">
                    {esencialSub}
                  </div>
                </div>
                <ul className="space-y-3 text-sm text-[#1F1E1B] font-medium list-none p-0 m-0">
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>1 sede</strong> · hasta <strong>3 usuarios operativos</strong> +{' '}
                      <strong>1 acceso gratis para tu contador</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>App Empleados</strong> hasta 5 colaboradores ·{' '}
                      <strong>500 turnos IA + 100 audios/mes</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>POS, inventario, cartera, Modo Dueño y gastos con adjunto</strong> +
                      impuestos reales (<code className="font-mono">IVA / INC / No Resp. / Simple</code>) y Documentos Soporte internos.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>Facturación DIAN y Nómina CUNE listas para usar</strong> (pruebas gratis
                      en Sandbox; paquetes anuales por aparte desde $189.000/año — 150 docs con certificado incluido).
                    </span>
                  </li>
                </ul>
                <details className="pricing-detail-glass rounded-xl p-3.5 text-xs text-[#1F1E1B]">
                  <summary className="font-semibold text-[#161616] cursor-pointer flex items-center justify-between list-none">
                    <span>Ver detalle técnico y contable</span>
                    <span className="chev transition-transform">▾</span>
                  </summary>
                  <ul className="mt-3 space-y-1.5 border-t border-[#D4CFC4] pt-2.5 list-none p-0 m-0">
                    <li>
                      • Impuestos dinámicos (<code className="font-mono">IVA</code>,{' '}
                      <code className="font-mono">INC</code>,{' '}
                      <code className="font-mono">No Responsable</code>,{' '}
                      <code className="font-mono">Régimen Simple</code>, precios con impuesto
                      incluido).
                    </li>
                    <li>
                      • Envío automático de tirilla y PDF por WhatsApp/correo + flujos deterministas
                      de menú sin límites de tokens.
                    </li>
                    <li>
                      • Opción de sumar Conector Siigo/Alegra (+$49.000/mes), Nómina Electrónica
                      CUNE desde $79.000/año o bolsas DIAN FE/DS aparte.
                    </li>
                  </ul>
                </details>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    handleRegisterPlanClick(
                      'esencial',
                      billingCycle === 'annual' ? 1238400 : 129000
                    )
                  }
                  className="w-full py-3.5 rounded-xl bg-[#161616] hover:bg-black text-white text-sm font-semibold text-center transition cursor-pointer border-0"
                >
                  Probar 14 días gratis
                </button>
                <a
                  href={buildWhatsAppSalesUrl(
                    `Hola, tengo dudas sobre el Plan Esencial de Frant ERP (${billingCycle === 'annual' ? 'Anual -20%' : 'Mensual'})`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackMetaPixelEvent('Lead', { content_name: 'esencial_wa_faq' })}
                  className="block text-center text-xs text-[#4E4B46] hover:text-[#161616] underline"
                >
                  ¿Dudas? Escríbenos por WhatsApp
                </a>
              </div>
            </article>

            {/* CRECIMIENTO ⭐ */}
            <article className="pricing-card-glass-featured rounded-3xl text-[#161616] p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <div className="font-mono text-xs font-bold uppercase tracking-wider text-[#B82B14]">
                    CRECIMIENTO ⭐
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#D9381E] text-white font-mono text-xs font-bold">
                    EL MÁS ELEGIDO
                  </span>
                </div>
                <p className="text-sm font-medium text-[#24221F] !mt-1">
                  Para negocios en expansión que quieren saber cuánto ganan de verdad
                </p>
                <div className="pb-5 border-b border-[#D4CFC4]">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-4xl font-bold text-[#D9381E] tabular-nums">
                      {crecimientoPrice}
                    </span>
                    <span className="font-mono text-sm font-semibold text-[#2F2D29]">COP / mes</span>
                  </div>
                  <div className="font-mono text-[13px] font-semibold text-[#2F2D29] mt-1">
                    {crecimientoSub}
                  </div>
                </div>
                <ul className="space-y-3 text-sm text-[#1F1E1B] font-medium list-none p-0 m-0">
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>2 sedes incluidas bajo el mismo NIT</strong> +{' '}
                      <strong>Usuarios ERP y App Empleados ILIMITADOS</strong> +{' '}
                      <strong>1 contador gratis</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>WhatsApp IA avanzado</strong> (1.500 turnos IA y 300 audios/mes) +{' '}
                      <strong>Modo Dueño nocturno</strong> + <strong>Campañas CAPI</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>Contabilidad formal NIIF/PUC + Libro Diario + Cierres de período</strong>,
                      P&amp;L real, Cuentas por Pagar + Retenciones y <strong>Reparto Pro</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>Facturación DIAN y Nómina CUNE listas para usar</strong> (pruebas gratis
                      en Sandbox; paquetes anuales por aparte desde $189.000/año — 150 docs con certificado incluido).
                    </span>
                  </li>
                </ul>
                <details className="pricing-detail-glass rounded-xl p-3.5 text-xs text-[#1F1E1B]">
                  <summary className="font-semibold text-[#161616] cursor-pointer flex items-center justify-between list-none">
                    <span>Ver detalle técnico y contable</span>
                    <span className="chev transition-transform">▾</span>
                  </summary>
                  <ul className="mt-3 space-y-1.5 border-t border-[#D4CFC4] pt-2.5 list-none p-0 m-0">
                    <li>
                      • Todo lo de Esencial + reportes consolidados con filtro por sede, terceros con
                      NIT/DV y retenciones, sede adicional mismo NIT (+$99.000/mes).
                    </li>
                    <li>
                      • Add-ons disponibles: Conector Siigo/Alegra (+$49.000/mes), Nómina CUNE desde
                      $79.000/año, paquetes DIAN FE/DS aparte según volumen.
                    </li>
                  </ul>
                </details>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    handleRegisterPlanClick(
                      'crecimiento',
                      billingCycle === 'annual' ? 2582400 : 269000
                    )
                  }
                  className="w-full py-3.5 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-sm font-semibold text-center transition shadow-md cursor-pointer border-0"
                >
                  Elegir Crecimiento (14 días gratis)
                </button>
                <a
                  href={buildWhatsAppSalesUrl(
                    `Hola, tengo dudas sobre el Plan Crecimiento de Frant ERP (${billingCycle === 'annual' ? 'Anual -20%' : 'Mensual'})`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackMetaPixelEvent('Lead', { content_name: 'crecimiento_wa_faq' })}
                  className="block text-center text-xs text-[#4E4B46] hover:text-[#161616] underline"
                >
                  ¿Dudas? Escríbenos por WhatsApp
                </a>
              </div>
            </article>

            {/* ESCALA */}
            <article className="pricing-card-glass rounded-3xl text-[#161616] p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-5">
                <div>
                  <div className="font-mono text-xs font-bold uppercase tracking-wider text-[#2F2D29]">
                    ESCALA
                  </div>
                  <p className="text-sm font-medium text-[#24221F] mt-1">
                    Para empresas consolidadas, cadenas y contabilidad autónoma completa
                  </p>
                </div>
                <div className="pb-5 border-b border-[#D4CFC4]">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-4xl font-bold text-[#161616] tabular-nums">
                      {escalaPrice}
                    </span>
                    <span className="font-mono text-sm font-semibold text-[#2F2D29]">COP / mes</span>
                  </div>
                  <div className="font-mono text-[13px] font-semibold text-[#2F2D29] mt-1">
                    {escalaSub}
                  </div>
                </div>
                <ul className="space-y-3 text-sm text-[#1F1E1B] font-medium list-none p-0 m-0">
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>3 sedes incluidas</strong> (mismo NIT o NIT independiente; sede #4+
                      desde +$99.000/mes) + <strong>Usuarios y Empleados ILIMITADOS</strong> +{' '}
                      <strong>1 contador gratis</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>Contabilidad PUC + Libro Diario + Exógena DIAN (1001/1007)</strong> +{' '}
                      <strong>Cierres de período</strong> + <strong>Nómina liquidada completa</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>Conector Siigo / Alegra incluido ($0 adicional)</strong> + Proveedores y
                      Órdenes de compra.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>4.000 turnos IA + 800 audios/mes</strong> +{' '}
                      <strong>Asesor Financiero IA CFO</strong> para gerencia.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#15803D] font-bold">✓</span>
                    <span>
                      <strong>Facturación DIAN y Nómina CUNE listas para usar</strong> (pruebas gratis
                      en Sandbox; si usas Siigo/Alegra o solo POS pagas $0 en bolsas Factus).
                    </span>
                  </li>
                </ul>
                <details className="pricing-detail-glass rounded-xl p-3.5 text-xs text-[#1F1E1B]">
                  <summary className="font-semibold text-[#161616] cursor-pointer flex items-center justify-between list-none">
                    <span>Ver detalle técnico y contable</span>
                    <span className="chev transition-transform">▾</span>
                  </summary>
                  <ul className="mt-3 space-y-1.5 border-t border-[#D4CFC4] pt-2.5 list-none p-0 m-0">
                    <li>
                      • Todo lo de Crecimiento + cierres de período bloqueables, control de cuantías
                      menores <code className="font-mono">3 UVT</code>, ley Art. 114-1 exoneración
                      nómina (<code className="font-mono">10 * SMLMV</code>), parseo masivo de hojas
                      de vida.
                    </li>
                    <li>
                      • Sedes #2 y #3 incluidas ($0 software extra; si emiten DIAN directo con Frant
                      cada NIT independiente adquiere su bolsa anual aparte).
                    </li>
                  </ul>
                </details>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    handleRegisterPlanClick(
                      'escala',
                      billingCycle === 'annual' ? 5270400 : 549000
                    )
                  }
                  className="w-full py-3.5 rounded-xl bg-[#161616] hover:bg-black text-white text-sm font-semibold text-center transition cursor-pointer border-0"
                >
                  Activar Escala (14 días gratis)
                </button>
                <a
                  href={buildWhatsAppSalesUrl(
                    `Hola, solicito información sobre el Plan Escala de Frant ERP (${billingCycle === 'annual' ? 'Anual -20%' : 'Mensual'})`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackMetaPixelEvent('Lead', { content_name: 'escala_wa_sales' })}
                  className="block text-center text-xs text-[#4E4B46] hover:text-[#161616] underline"
                >
                  Hablar con ventas por WhatsApp
                </a>
              </div>
            </article>
          </div>

          {/* ESPACIO DEDICADO DE FACTURACIÓN Y NÓMINA ELECTRÓNICA DIAN */}
          <FrantElectronicPackagesShowcase variant="desktop" />

          <div className="conditions-box rounded-2xl p-6 text-sm leading-relaxed space-y-2.5 shadow-2xl">
            <div className="font-bold text-white text-base">Condiciones claras:</div>
            <p className="m-0">
              1. La <strong>prueba gratis de 14 días</strong> aplica registrando tarjeta para débito
              automático (durante la prueba operas completo en tu negocio con facturación en modo
              pruebas, sin emitir documentos reales ante la DIAN). Te enviamos un aviso previo en el{' '}
              <strong>Día 12</strong> y puedes cancelar con <strong>1 clic</strong> desde tu cuenta en
              cualquier momento.
            </p>
            <p className="m-0">
              2. Al finalizar la prueba en el <strong>Día 15</strong>, se realiza el cobro normal mes
              a mes de tu plan ($129.000, $269.000 o $549.000), sin trimestres obligatorios ni
              cláusulas de permanencia. Si prefieres ahorrar, puedes elegir el pago anual con{' '}
              <strong>20% de descuento</strong>.
            </p>
            <p className="m-0">
              3. Las <strong>bolsas anuales de Facturación Electrónica (FE/DS) y Nómina CUNE</strong>{' '}
              se adquieren por aparte dentro de <em>Configuración → Plan y Suscripción</em> solo
              cuando vayas a emitir ante la DIAN directo con Frant. Tienen{' '}
              <strong>365 días de vigencia</strong> por NIT emisor, incluyen el certificado digital
              Factus y se conservan íntegras aunque pauses o cambies tu plan mensual de software.
            </p>
            <p className="m-0">
              4. También puedes ingresar desde el Día 1 mediante enlace de pago único con{' '}
              <strong>PSE, Nequi o Bre-B (Bold)</strong> en periodicidad Mensual o Anual (-20%), y los
              mensajes de plantilla Meta fuera de 24h (~$3 COP) se debitan directo en tu Meta Business.
            </p>
          </div>
        </div>
      </section>

      {/* 1.7. PREGUNTAS FRECUENTES (FAQ) */}
      <section id="preguntas" className="bg-[#FAF8F3] py-16 px-8 border-b border-[#E2DFD7]">
        <div className="max-w-4xl mx-auto space-y-8">
          <div className="text-center space-y-2 reveal-up">
            <div className="font-mono text-xs font-semibold uppercase tracking-widest text-[#D9381E]">
              PREGUNTAS FRECUENTES
            </div>
            <h2 className="font-serif text-4xl text-[#161616] font-normal">
              Resolvemos tus dudas sin rodeos
            </h2>
          </div>

          <div className="space-y-3">
            {FRANT_FAQS.map((faq) => (
              <details
                key={faq.question}
                open={faq.defaultOpen}
                className="bg-white border border-[#E2DFD7] rounded-2xl p-5 shadow-sm"
              >
                <summary className="font-semibold text-base text-[#161616] cursor-pointer flex items-center justify-between list-none">
                  <span>{faq.question}</span>
                  <span className="chev text-[#D9381E] transition-transform">▾</span>
                </summary>
                <p className="mt-3 text-sm text-[#3F3D38] leading-relaxed mb-0">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 1.8. CIERRE FINAL + FOOTER */}
      <section className="bg-[#161616] text-white py-16 px-8">
        <div className="max-w-4xl mx-auto text-center space-y-6 reveal-up">
          <h2 className="font-serif text-5xl leading-[1.06] font-normal text-white">
            Recupera tus noches y deja que Frant atienda, cobre y facture por ti.
          </h2>
          <div className="flex items-center justify-center gap-4 pt-2">
            <a
              href="#planes"
              className="px-7 py-4 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-sm font-bold transition no-underline"
            >
              Probar 14 días gratis
            </a>
            <a
              href={buildWhatsAppSalesUrl('Hola, deseo información para activar Frant ERP')}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackMetaPixelEvent('Lead', { content_name: 'footer_cta_wa' })}
              className="footer-cta-wa px-7 py-4 rounded-xl text-white text-sm font-semibold transition no-underline"
            >
              Escribir por WhatsApp
            </a>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E2DFD7] bg-[#FAF8F3] px-8 py-10 text-sm text-[#4A4742]">
        <div className="max-w-7xl mx-auto space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-1">
              <div className="font-semibold text-[#161616]">
                Frant ERP — Operado por Diaz Lab Automation · Barranquilla, Atlántico, Colombia
              </div>
              <div className="text-xs">
                Atención y PQRS: Lun–Sáb 8:00 a.m. a 6:00 p.m. (hora Colombia) ·{' '}
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="hover:text-[#161616] underline decoration-[#C8C3B8] text-[#4A4742]"
                >
                  {SUPPORT_EMAIL}
                </a>{' '}
                · WhatsApp{' '}
                <a
                  href={buildWhatsAppSalesUrl('Hola, necesito soporte sobre Frant ERP')}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackMetaPixelEvent('Lead', { content_name: 'footer_wa' })}
                  className="hover:text-[#161616] underline decoration-[#C8C3B8] text-[#4A4742]"
                >
                  {WHATSAPP_SALES_DISPLAY}
                </a>
              </div>
            </div>
            <nav aria-label="Enlaces legales" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#161616]">
              <a
                href="/login"
                onClick={(e) => {
                  e.preventDefault();
                  window.history.pushState({}, '', '/login');
                  onLoginClick();
                }}
                className="text-[#D9381E] hover:underline no-underline font-bold"
              >
                Iniciar Sesión
              </a>
              <a
                href="/privacy"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenLegal('privacidad');
                }}
                className="hover:underline text-[#161616]"
              >
                Privacidad (Ley 1581)
              </a>
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenLegal('terminos');
                }}
                className="hover:underline text-[#161616]"
              >
                Términos
              </a>
              <a
                href="/cookies"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenLegal('cookies');
                }}
                className="hover:underline text-[#161616]"
              >
                Cookies
              </a>
              <a
                href="/reembolsos"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenLegal('reembolsos');
                }}
                className="hover:underline text-[#161616]"
              >
                Reembolsos y Retracto
              </a>
              <button
                type="button"
                onClick={() => openCookiePreferencesModal()}
                className="hover:underline text-[#161616] bg-transparent border-0 p-0 text-xs font-medium cursor-pointer"
              >
                Preferencias de cookies
              </button>
            </nav>
          </div>

          <div className="pt-4 border-t border-[#E2DFD7] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#4A4742]">
            <span>
              © 2027 Diaz Lab Automation. Todos los derechos reservados. Cumplimiento Ley 1581/2012, Ley 1480/2011 y Ley 2300/2023.
            </span>
            <a
              href="https://www.sic.gov.co"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[#161616] text-[#4A4742] shrink-0"
            >
              Superintendencia de Industria y Comercio (SIC) ↗
            </a>
          </div>
        </div>
      </footer>
    </>
  );
};
