import React from 'react';
import { LANDING_ASSETS } from './frantLandingData';

export const FrantDesktopHowItWorks: React.FC = () => {
  return (
    <section id="como-funciona" className="bg-[#FAF8F3] py-16 px-8 border-b border-[#E2DFD7]">
      <div className="max-w-7xl mx-auto space-y-12">
        <div className="grid grid-cols-12 gap-8 items-center pb-4 border-b border-[#E2DFD7]">
          <div className="col-span-6 space-y-4 reveal-left">
            <div className="font-mono text-sm font-bold uppercase tracking-widest text-[#D9381E]">
              DISEÑADO PARA DUEÑOS SIN TIEMPO
            </div>
            <h2 className="font-serif text-4xl xl:text-5xl leading-[1.08] text-[#161616] font-normal">
              Potente por dentro,{' '}
              <span className="italic text-[#D9381E]">facilísimo de manejar por fuera.</span>
            </h2>
            <p className="text-lg xl:text-xl text-[#2F2D29] leading-relaxed">
              No necesitas un ingeniero para operarlo. Cualquier vendedor aprende en 15 minutos y tú
              supervisas todo desde tu WhatsApp.
            </p>
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-white border border-[#E2DFD7] text-sm font-semibold text-[#161616] shadow-sm">
              <span className="text-[#15803D] font-bold">✓</span>
              <span>Curva de aprendizaje de 15 minutos · Sin capacitaciones complejas</span>
            </div>
          </div>

          <div className="col-span-6 reveal-right">
            <div className="rounded-3xl overflow-hidden border border-[#E2DFD7] shadow-xl relative aspect-[16/10] bg-[#161616]">
              <img
                src={LANDING_ASSETS.easy15Min}
                alt="Vendedor atendiendo y cobrando con tranquilidad en tablet POS minimalista"
                className="w-full h-full object-cover object-center"
              />
              <div className="caption-grad absolute inset-x-0 bottom-0 p-4 text-white text-sm font-medium">
                Cualquier vendedor cobra y consulta inventario en minutos desde el mostrador.
              </div>
            </div>
          </div>
        </div>

        {/* BLOQUE 1: WhatsApp atiende y vende 24/7 */}
        <div className="grid grid-cols-12 gap-7 items-center bg-white border border-[#E2DFD7] rounded-3xl p-7 xl:p-8 shadow-sm">
          <div className="col-span-7 space-y-4 reveal-left">
            <div className="space-y-1">
              <span className="font-mono text-xs font-semibold text-[#D9381E]">
                01 · VENTAS EN PILOTO AUTOMÁTICO
              </span>
              <h3 className="font-serif text-3xl xl:text-[2.15rem] text-[#161616] font-normal leading-tight">
                Tu WhatsApp atiende y vende 24/7
              </h3>
            </div>

            <div className="rounded-2xl overflow-hidden border border-[#D4CFC4] shadow-md w-full">
              <div className="bg-[#075E54] text-white px-5 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="wa-avatar-badge w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm">
                    F
                  </div>
                  <div>
                    <div className="text-sm font-bold flex items-center gap-1.5">
                      <span>Tu Negocio · Frant IA</span>
                      <span className="w-4 h-4 rounded-full bg-[#25D366] text-[#075E54] text-[10px] inline-flex items-center justify-center font-bold">
                        ✓
                      </span>
                    </div>
                    <div className="text-xs text-[#DCFCE7]">
                      Cuenta Oficial Meta · Conectado al inventario
                    </div>
                  </div>
                </div>
                <span className="wa-online-pill px-2.5 py-1 rounded-full text-xs font-mono">
                  En línea
                </span>
              </div>

              <div className="bg-[#EFEAE2] p-5 space-y-3 text-sm">
                <div className="flex justify-start">
                  <div className="bg-white rounded-2xl rounded-tl-none px-4 py-3 max-w-[80%] shadow-sm text-[#161616]">
                    <p>Hola, ¿tienen montura negra Ray-Ban disponible y cuánto vale?</p>
                    <div className="text-[11px] text-[#6B6862] text-right mt-1">8:42 p. m.</div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <div className="bg-[#D9FDD3] rounded-2xl rounded-tr-none px-4 py-3 max-w-[85%] shadow-sm text-[#161616] space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono text-[#15803D] font-bold">
                      <span>✓ Stock consultado en vivo</span>
                      <span>4 uds · Sede Matriz</span>
                    </div>
                    <p>
                      ¡Hola! Sí tenemos <strong>4 unidades</strong> en sede principal a{' '}
                      <strong>$280.000 COP</strong>. ¿Te separo una o te envío tu código QR / llave Bre-B / link de pago?
                    </p>
                    <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-block px-3 py-1.5 rounded-lg bg-white border border-[#15803D]/30 text-[#15803D] font-semibold">
                        📲 QR / Llave Bre-B / Tu link de pago
                      </span>
                      <span className="inline-block px-3 py-1.5 rounded-lg bg-white border border-[#E2DFD7] text-[#6B6862]">
                        📍 Recoger en sede
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6B6862] text-right">
                      8:42 p. m. · Respuesta en 2s
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-span-5 space-y-5 reveal-right">
            <p className="text-lg xl:text-[1.2rem] text-[#3F3D38] leading-relaxed">
              Responde precios, consulta unidades reales en bodega, agenda citas y comparte tu cobro
              flexible (código QR, llave Bre-B/Nequi/Daviplata o link de cualquier pasarela). Cuando
              el cliente manda el comprobante, solo respondes &quot;ok&quot; o &quot;no&quot; para confirmarlo.
            </p>
            <div className="rounded-2xl bg-[#F6F4EE] border-l-4 border-[#D9381E] p-5 space-y-1.5">
              <div className="font-mono text-xs font-bold text-[#D9381E] uppercase">
                La idea clave
              </div>
              <p className="text-base font-semibold text-[#161616] leading-snug">
                No improvisa ni inventa precios: vende solo con tu mercancía real incluso a las 10 de
                la noche.
              </p>
            </div>
          </div>
        </div>

        {/* BLOQUE 2: Cobras en local y la factura sale sola */}
        <div className="grid grid-cols-12 gap-7 items-center bg-[#161616] text-[#F6F4EE] rounded-3xl p-7 xl:p-8 shadow-xl">
          <div className="col-span-7 space-y-4 reveal-left">
            <div className="space-y-1">
              <span className="font-mono text-xs font-semibold text-[#FF785A]">
                02 · CAJA POS + FACTURACIÓN DIAN
              </span>
              <h3 className="font-serif text-3xl xl:text-[2.15rem] text-white font-normal leading-tight">
                Cobras en local y la factura sale sola
              </h3>
            </div>

            <div className="rounded-2xl bg-white text-[#161616] border border-white/20 overflow-hidden shadow-lg w-full">
              <div className="bg-[#FAF8F3] px-5 py-3.5 border-b border-[#E2DFD7] flex items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <div className="font-bold text-sm text-[#161616]">
                    Factura Electrónica #FE-1084 — Óptica Central
                  </div>
                  <div className="text-[#6B6862]">
                    De: <span className="font-mono text-[#161616]">facturacion@tucomercio.com</span> ·
                    Para: cliente@correo.com
                  </div>
                </div>
                <span className="dian-ok-pill px-2.5 py-1 rounded-full font-mono text-xs font-bold shrink-0">
                  DIAN OK
                </span>
              </div>

              <div className="p-5 space-y-4 text-sm">
                <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#E2DFD7]">
                  <div className="space-y-1">
                    <div className="font-serif text-2xl text-[#161616]">¡Gracias por tu compra!</div>
                    <p className="text-xs text-[#6B6862]">
                      Adjuntamos tu factura electrónica validada ante la DIAN.
                    </p>
                  </div>
                  <div
                    className="w-14 h-14 rounded-lg border border-[#E2DFD7] bg-[#FAF8F3] p-1.5 shrink-0 grid grid-cols-4 gap-0.5"
                    aria-hidden="true"
                  >
                    <span className="bg-[#161616]" />
                    <span className="bg-[#161616]" />
                    <span className="bg-transparent" />
                    <span className="bg-[#161616]" />
                    <span className="bg-[#161616]" />
                    <span className="bg-transparent" />
                    <span className="bg-[#161616]" />
                    <span className="bg-transparent" />
                    <span className="bg-transparent" />
                    <span className="bg-[#161616]" />
                    <span className="bg-[#161616]" />
                    <span className="bg-[#161616]" />
                    <span className="bg-[#161616]" />
                    <span className="bg-transparent" />
                    <span className="bg-[#161616]" />
                    <span className="bg-[#161616]" />
                  </div>
                </div>

                <div className="rounded-xl bg-[#FAF8F3] border border-[#E2DFD7] p-4 space-y-2 text-xs">
                  <div className="flex justify-between font-medium text-[#161616]">
                    <span>Montura Ray-Ban Clubmaster (1 ud)</span>
                    <span className="font-mono tabular-nums">$420.000</span>
                  </div>
                  <div className="flex justify-between font-medium text-[#161616]">
                    <span>Lente Digital Antirreflejo</span>
                    <span className="font-mono tabular-nums">$60.000</span>
                  </div>
                  <div className="pt-2 border-t border-[#E2DFD7] flex justify-between font-bold text-sm text-[#161616]">
                    <span>Total pagado</span>
                    <span className="font-mono text-[#D9381E] tabular-nums">$480.000 COP</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#F6F4EE] border border-[#E2DFD7] font-mono font-semibold">
                    <span>📄 FE-1084-DIAN.pdf</span>
                    <span className="text-[#6B6862]">+ XML</span>
                  </div>
                  <span className="text-[#15803D] font-semibold">✓ Copia enviada por WhatsApp</span>
                </div>
              </div>
            </div>
          </div>

          <div className="col-span-5 space-y-5 reveal-right">
            <p className="text-lg xl:text-[1.2rem] text-white/90 leading-relaxed">
              En 3 clics registras la venta, envías la factura electrónica a la DIAN (sin pagar
              certificados digitales por fuera) y le llega el PDF automático al WhatsApp y correo de tu
              comprador.
            </p>
            <div className="rounded-2xl bg-white/10 border-l-4 border-[#D9381E] p-5 space-y-1.5">
              <div className="font-mono text-xs font-bold text-[#FF785A] uppercase">
                La idea clave
              </div>
              <p className="text-base font-semibold text-white leading-snug">
                Sale desde tu propio Gmail y WhatsApp, con certificado digital incluido y cero
                descargas manuales.
              </p>
            </div>
          </div>
        </div>

        {/* BLOQUE 3: Tu negocio en tu bolsillo (Modo Dueño WhatsApp real) */}
        <div className="grid grid-cols-12 gap-7 items-center bg-white border border-[#E2DFD7] rounded-3xl p-7 xl:p-8 shadow-sm">
          <div className="col-span-7 space-y-4 reveal-left">
            <div className="space-y-1">
              <span className="font-mono text-xs font-semibold text-[#D9381E]">
                03 · MODO DUEÑO DESDE WHATSAPP
              </span>
              <h3 className="font-serif text-3xl xl:text-[2.15rem] text-[#161616] font-normal leading-tight">
                Tu negocio en tu bolsillo (Modo Dueño)
              </h3>
            </div>

            <div className="rounded-2xl overflow-hidden border border-[#D4CFC4] shadow-md w-full">
              <div className="bg-[#075E54] text-white px-5 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="wa-avatar-badge w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm">
                    F
                  </div>
                  <div>
                    <div className="text-sm font-bold flex items-center gap-1.5">
                      <span>Frant · Tu Asistente</span>
                      <span className="w-4 h-4 rounded-full bg-[#25D366] text-[#075E54] text-[10px] inline-flex items-center justify-center font-bold">
                        ✓
                      </span>
                    </div>
                    <div className="text-xs text-[#DCFCE7]">En línea · Chat de gerencia</div>
                  </div>
                </div>
                <span className="text-xs text-[#D5E7E2] font-mono">WhatsApp</span>
              </div>

              <div className="bg-[#EFEAE2] p-5 space-y-3 text-sm">
                <div className="flex justify-end">
                  <div className="bg-[#D9FDD3] rounded-2xl rounded-tr-none px-4 py-2.5 max-w-[82%] shadow-sm text-[#161616]">
                    <p>¿Cuánto vendí hoy y cuánto me deben en cartera?</p>
                    <div className="text-[11px] text-[#53BDEB] font-semibold text-right mt-0.5">
                      <span className="text-[#6B6862] font-normal">9:15 p. m.</span> ✓✓
                    </div>
                  </div>
                </div>

                <div className="flex justify-start">
                  <div className="bg-white rounded-2xl rounded-tl-none px-4 py-3 max-w-[88%] shadow-sm text-[#161616] space-y-2 leading-relaxed">
                    <p className="font-bold">📊 Cierre automático de hoy — Sede Principal:</p>
                    <p>
                      • <strong>Ventas del día:</strong> $3.450.000 COP (14 ventas)
                      <br />• <strong>Efectivo en caja:</strong> $1.280.000 COP (cuadrado)
                      <br />• <strong>Transferencias / Bold:</strong> $2.170.000 COP
                      <br />• <strong>Cartera por cobrar:</strong> $640.000 COP (3 clientes)
                      <br />• <strong>Pendiente por entregar:</strong> 2 pedidos en ruta
                    </p>
                    <p className="text-xs text-[#6B6862]">
                      ¿Quieres que te envíe el recordatorio de cobro a los 3 clientes?
                    </p>
                    <div className="text-[11px] text-[#6B6862] text-right">9:15 p. m.</div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <div className="bg-[#D9FDD3] rounded-2xl rounded-tr-none px-4 py-2 shadow-sm text-[#161616]">
                    <span>Sí, envíalos 👍</span>
                    <span className="text-[11px] text-[#53BDEB] font-semibold ml-2">
                      <span className="text-[#6B6862] font-normal">9:16 p. m.</span> ✓✓
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-span-5 space-y-5 reveal-right">
            <p className="text-lg xl:text-[1.2rem] text-[#3F3D38] leading-relaxed">
              Pregúntale por WhatsApp <em>&quot;¿Cuánto vendí hoy?&quot;</em> o{' '}
              <em>&quot;¿Cuánto me deben en cartera?&quot;</em>, y recibe cada noche el resumen
              automático del cierre de caja sin abrir el ERP.
            </p>
            <div className="rounded-2xl bg-[#F6F4EE] border-l-4 border-[#D9381E] p-5 space-y-1.5">
              <div className="font-mono text-xs font-bold text-[#D9381E] uppercase">
                La idea clave
              </div>
              <p className="text-base font-semibold text-[#161616] leading-snug">
                Control total en tiempo real sin tener que estar sentado frente a la caja ni entrar a
                un computador.
              </p>
            </div>
          </div>
        </div>

        {/* BLOQUE 4: Tu equipo y tus domicilios en orden */}
        <div className="grid grid-cols-12 gap-7 items-center bg-white border border-[#E2DFD7] rounded-3xl p-7 xl:p-8 shadow-sm">
          <div className="col-span-7 space-y-4 reveal-left">
            <div className="space-y-1">
              <span className="font-mono text-xs font-semibold text-[#D9381E]">
                04 · EQUIPO Y DOMICILIOS
              </span>
              <h3 className="font-serif text-3xl xl:text-[2.15rem] text-[#161616] font-normal leading-tight">
                Tu equipo y tus domicilios en orden
              </h3>
            </div>

            <div className="rounded-2xl border border-[#E2DFD7] bg-[#FAF8F3] overflow-hidden shadow-md w-full">
              <div className="bg-[#161616] text-white px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#34D399]" />
                  <span>
                    <strong>Alerta Domiciliario (App):</strong> Nueva ruta asignada · 3 paradas
                    optimizadas
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded bg-[#D9381E] text-white text-xs font-mono font-bold">
                  En camino
                </span>
              </div>

              <div className="grid grid-cols-12">
                <div className="col-span-7 bg-[#EDEAE0] relative min-h-[240px] border-r border-[#E2DFD7] overflow-hidden">
                  <svg
                    viewBox="0 0 360 230"
                    className="w-full h-full block"
                    aria-label="Mapa de ruta de domicilios"
                  >
                    <rect width="360" height="230" fill="#EAE6DC" />
                    <path d="M0 55 H360 M0 120 H360 M0 185 H360" stroke="#FAF8F3" strokeWidth="10" />
                    <path d="M65 0 V230 M165 0 V230 M275 0 V230" stroke="#FAF8F3" strokeWidth="10" />
                    <path d="M35 215 L335 25" stroke="#FAF8F3" strokeWidth="6" />
                    <rect x="180" y="135" width="75" height="38" rx="8" fill="#D5E3D2" />
                    <path
                      d="M65 185 L165 120 L275 120 L275 55"
                      fill="none"
                      stroke="#D9381E"
                      strokeWidth="4"
                      strokeDasharray="7 5"
                      strokeLinecap="round"
                    />
                    <circle cx="65" cy="185" r="11" fill="#161616" />
                    <text
                      x="65"
                      y="189"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="11"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      S
                    </text>
                    <circle cx="165" cy="120" r="11" fill="#15803D" />
                    <text
                      x="165"
                      y="124"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="11"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      1
                    </text>
                    <circle cx="275" cy="120" r="11" fill="#D9381E" />
                    <text
                      x="275"
                      y="124"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="11"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      2
                    </text>
                    <circle cx="275" cy="55" r="11" fill="#D9381E" />
                    <text
                      x="275"
                      y="59"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="11"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      3
                    </text>
                  </svg>
                  <div className="absolute bottom-3 left-3 px-3 py-1 rounded-lg bg-white/95 border border-[#E2DFD7] text-xs font-mono text-[#161616] shadow-sm">
                    Abrir ruta en Maps ($0 API) →
                  </div>
                </div>

                <div className="col-span-5 p-4 space-y-3 bg-white text-xs">
                  <div className="font-mono font-bold text-[#6B6862] uppercase">Entregas hoy</div>
                  <div className="space-y-2.5">
                    <div className="rounded-xl bg-[#FAF8F3] border border-[#E2DFD7] p-2.5">
                      <div className="font-semibold text-[#161616]">1. Kra 51B #84-12</div>
                      <div className="text-[#15803D] font-medium mt-0.5">✓ Entregado · Pagado</div>
                    </div>
                    <div className="rounded-xl bg-[#FAF2F0] border border-[#D9381E]/30 p-2.5">
                      <div className="font-semibold text-[#161616]">2. Cll 93 #46-30</div>
                      <div className="text-[#D9381E] font-medium mt-0.5">● Cobra $180.000</div>
                    </div>
                  </div>
                  <div className="pt-2.5 border-t border-[#E2DFD7] flex items-center justify-between">
                    <span className="text-[#6B6862]">App Empleados:</span>
                    <span className="font-semibold text-[#161616]">5 turnos activos</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-span-5 space-y-5 reveal-right">
            <p className="text-lg xl:text-[1.2rem] text-[#3F3D38] leading-relaxed">
              Cada trabajador marca su turno, pide permisos o recibe tareas desde la App de Empleados
              en su celular, mientras tus domiciliarios ven su ruta y entregas del día sin llamadas
              interminables.
            </p>
            <div className="rounded-2xl bg-[#F6F4EE] border-l-4 border-[#D9381E] p-5 space-y-1.5">
              <div className="font-mono text-xs font-bold text-[#D9381E] uppercase">
                La idea clave
              </div>
              <p className="text-base font-semibold text-[#161616] leading-snug">
                Cero llamadas de &quot;¿dónde vas?&quot; y cero enredos cuadrando horas, permisos o
                entregas pendientes.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
