# Especificación Comercial, Fiscal, de IA y Pagos — Frant ERP (v3.1 Cerrada)

> **Nota de seguridad:** Este documento **no contiene credenciales**. Todas las llaves secretas y variables de entorno locales de **Davipay / ePayco** viven en [`Api Key.txt`](../Api%20Key.txt) (archivo ignorado por `.gitignore`) y deben inyectarse únicamente vía `.env` en el servidor/VPS. Está estrictamente prohibido imprimir credenciales en logs o respuestas de chat.

---

## 1. Estructura Comercial, Precios, Sedes y Cupos DIAN / IA

| Concepto | **TRIAL (14 Días)** | **ESENCIAL** | **CRECIMIENTO ⭐** | **ESCALA** |
| :--- | :--- | :--- | :--- | :--- |
| **Precio Mensual CON DIAN** | $0 (solo Carril Auto) | **$149.000 COP/mes** | **$299.000 COP/mes** | **$599.000 COP/mes** |
| **Precio Mensual SIN DIAN** *(Solo Operación)* | $0 | **$129.000 COP/mes** | **$269.000 COP/mes** | No hay descuento ($599k tarifa plena aun en `disabled` o `external_sync`) |
| **Precio Anual (-20% OFF)** *(Incluye DIAN)* | N/A | **$1.428.000/año** ($119k/mes) | **$2.868.000/año** ($239k/mes) | **$5.748.000/año** ($479k/mes) |
| **Sedes incluidas** | 1 sede | **1 sede** | **2 sedes** *(mismo NIT, $0 extra Factus)* | **3 sedes** *(mismo NIT o NIT independiente)* |
| **Sede adicional extra** | No | No *(upgrade)* | **+$99.000/mes** *(mismo NIT)* | **+$99.000/mes** *(ver regla NIT ind. abajo)* |
| **Usuarios ERP operativos** | Según plan | **3 operativos** | **ILIMITADOS** | **ILIMITADOS** |
| **Rol Contador (`1 Contador Gratis`)** | Incluido | **1 Contador Gratis** *(no cuenta en los 3)* | **1 Contador Gratis** | **1 Contador Gratis** |
| **App Empleados (Turnos/Solicitudes/Tareas)** | Hasta 5 colab. | **Hasta 5 colaboradores** | **ILIMITADA** | **ILIMITADA** |
| **Bolsa ANUAL Factus `FE + NC/ND + CUDS`** | **0 (Solo Sandbox)** | **1.600 docs/año** por NIT | **5.000 docs/año** *(compartida 2 sedes mismo NIT)* | **15.000 docs/año** *(NIT principal)* |
| **Bolsa ANUAL Factus Nómina (`CUNE`)** | **0 (Bloqueada)** | **No incluida** *(Add-on anual)* | **No incluida** *(Add-on anual)* | **300 CUNE/año incluidos** *(~25 emp/mes, NIT principal)* |
| **Tope Turnos IA (`gemini-3.5-flash-lite`)** | **150 turnos totales** | **500 turnos/mes** | **1.500 turnos/mes** | **4.000 turnos/mes** |
| **Tope Audios IA (`AUDIO_MONTHLY_CAP`)** | **30 audios totales** | **100 audios/mes** *(restan turno IA)* | **300 audios/mes** *(restan turno IA)* | **800 audios/mes** *(restan turno IA)* |

### Add-ons Oficiales Cerrados
- **Activación paquete anual DIAN para clientes Sin DIAN:** `1.600 FE/DS` (**$240.000/año** en Esencial) | `5.000 FE/DS` (**$360.000/año** en Crecimiento).
- **Nómina Electrónica (`CUNE`) en Esencial/Crecimiento:** **$199.000/año** pago anual anticipado por NIT (`120 CUNE/año`, hasta ~10 emp/mes). *No se vende mensual para proteger caja Factus.*
- **Ampliación anual de folios `FE/DS`:** `+5.000 docs/año` (**$199.000/año**) | `+10.000 docs/año` (**$299.000/año**).
- **Ampliación anual `CUNE` (>25 emp en Escala):** tramos de `480 / 780 / 1.200` según tarificador anual de Factus con pago anual anticipado.
- **Conector Siigo / Alegra (API Sync facturas/gastos/pagos):** **$49.000/mes** en Esencial y Crecimiento | **Incluido ($0)** en Escala.
- **Recarga IA (al llegar al 100% del tope mensual):** Bolsa **+1.000 turnos IA / +200 audios por $29.900 COP** (vence al cierre del ciclo mensual).

---

## 2. Matriz de Módulos: Contabilidad, DIAN, Nómina, IA y Permisos

1. **Impuestos Dinámicos (Desde Esencial — Obligatorio):**
   - Eliminar IVA 19% quemado. Soportar regímenes `IVA / INC / No Responsable / Régimen Simple`, tarifa configurable por ítem y flag `prices_include_tax`.
2. **POS Factura Electrónica (`FV`) vs Documento Equivalente POS:**
   - En mostrador emitir **directamente `FV` vía Factus** (Res. 165/2023 DIAN): usar NIT genérico **`222222222222` ("Consumidor Final")** cuando el comprador no entregue datos, o los datos reales cuando solicite factura nominal. No desarrollar Documento Equivalente POS aparte en esta fase.
3. **Documento Soporte (`CUDS`) — Res. 000167/2021:**
   - Tabla `support_documents` disponible para registro interno desde **Esencial**.
   - Transmisión `CUDS` ante DIAN habilitada en todos los planes con paquete anual Factus activo. Cada `CUDS` o Nota de Ajuste consume **1 documento del mismo cupo anual `FE/DS`** del NIT emisor (incluye certificado Factus).
4. **Matriz Contable y Financiera por Plan:**
   - **Esencial:** Arqueo de caja, registro operativo de gastos con foto/adjunto, filtro mes/año, anulación segura con auditoría, cartera básica, `support_documents` interno/DIAN.
   - **Crecimiento ⭐:** Todo lo de Esencial + **P&L real (Estado de Resultados)** + **Cuentas por Pagar** + **Terceros con NIT/DV + Base/IVA/Retenciones** + **Exportables Excel** de ventas/gastos/terceros para contador externo + **Módulo Reparto / Domicilios** + metas básicas de ventas.
   - **Escala:** Todo lo de Crecimiento + **Contabilidad Formal Completa:** **Árbol PUC/NIIF precargado** + **Libro Diario automático (`accounting_entries`)** + **Auxiliares + Activos/Pasivos** + **Cierres de período bloqueables (`accounting_period_locks`)** + **Exportadores DIAN Exógena (`Formato 1001` y `1007`, Res. 000162/2023 y 000188/2024, control `3 UVT`, DANE y DV)** + **Planos PUC para contadores** + **Planeación Élite / IA CFO (Fase 4)**.
5. **Nómina y `CUNE`:**
   - **Escala incluye:** Liquidación persistida (`payroll_runs`), `payroll-summary` con tope Art. 114-1 E.T. parametrizado a **`10 * SMLMV` ($17.509.050 en 2026)**, comisiones, `parse-cv-batch` y transmisión **`CUNE` DIAN hasta `300 CUNE/año`** sobre el NIT principal.
   - `CUNE` usa su **propia bolsa anual separada** de `FE/DS` (no descuenta del cupo de facturas).
6. **Multi-Sede y Multi-NIT (`has_custom_tax_id`):**
   - **Mismo NIT (`has_custom_tax_id = false`):** todas las sedes comparten la bolsa anual Factus del NIT principal ($0 costo extra por rangos de sucursal) y consolidan contabilidad/Exógena bajo el NIT matriz con filtro por sede en P&L/gastos/ventas.
   - **NIT Independiente (`has_custom_tax_id = true`, Escala):** cada NIT distinto tiene credenciales cifradas AES-256 en Factus, su propia resolución DIAN (`FV` + `CUDS`), sus propias **2 bolsas anuales separadas** (`FE/DS` y `CUNE`), y exporta su **propia Exógena independiente**. No comparten cupo entre NITs.
   - **Regla exacta de cobro por sede en Escala ($599k):** Sedes **1, 2 y 3** pagan **$0 extra mensual de software** (tanto en mismo NIT como con NIT propio). Si la Sede **#2 o #3** usa NIT propio y activa DIAN, paga únicamente su paquete anual Factus por separado (`$240k/año` `1.600 FE/DS` o `$360k/año` `5.000 FE/DS`, + `$199k/año` `120 CUNE` opcional; o `$0` si opera `disabled`). El cobro mensual de **+$99.000/mes por sede** aplica **solo desde la Sede #4 en adelante** (y si una Sede #4+ usa NIT propio y activa Factus base `1.600 FE/DS`, aplica **Arranque 90 Días $297.000** o paquete Factus anual aparte).
7. **Seguridad y Permisos por Rol (`src/routes/clientsAndAuth.routes.ts`):**
   - Retirar `registro_gastos` por defecto de `vendedor` y `recepcion` en `ROLE_PERMISSIONS`.
   - Mantener `registro_gastos` en `admin` y `contabilidad` (cualquier permiso futuro de caja menor solo permite adjuntar soporte sin editar montos ni anular).
   - **Rol `contabilidad` (1 Contador Gratis):** excluido del límite de usuarios operativos; acceso solo lectura/exportación según el plan (y asientos/cierres en Escala si `admin` autoriza), bloqueado en POS, inventario/precios, RRHH y WhatsApp.

---

## 3. Arquitectura de Factus, IA Híbrida y Meta Cloud API

1. **Refactores críticos en `src/services/factusService.ts`:**
   - **Eliminar de inmediato** el fallback local que marca `'accepted'` sin transmisión DIAN real; usar estados explícitos (`sandbox`, `pending_dian`, `rejected`, `internal_pos`).
   - Migrar credenciales globales `.env` a configuración cifrada **AES-256 por NIT emisor** (`has_custom_tax_id`) y modelar los **2 contadores anuales por NIT** (`FE/NC/ND/CUDS` vs `CUNE`) con `vigencia_inicio` / `vigencia_fin` de 12 meses + bandera `fiscal_mode: 'disabled' | 'sandbox' | 'factus_prod' | 'external_sync'`.
2. **IA Híbrida (`FastPathService`, `src/core/router.ts`, `src/agents/base.ts`):**
   - Mover a **flujos deterministas ($0 tokens IA sobre Meta Cloud API oficial)**: saludo inicial, menús/botones interactivos, selección de sede/catálogo, envío automático de PDF/XML tras cobro POS, recordatorios de citas y cartera (reemplazando Puppeteer al 100%) y resumen diario nocturno al dueño.
   - Ejecutar fixes mapeados: `SELECT role, is_verified` en `agent_contacts`, retirar `asignar_tarea` del agente público de clientes en `base.ts`, pasar `clientId`/`senderPhone` a `crearPedidoTool`, eliminar textos quemados `"de la óptica"`.
   - **Control de Topes IA y Audios:** todo audio transcrito con IA resta 1 turno IA + 1 del cupo `AUDIO_MONTHLY_CAP`. Al **80%** enviar aviso determinista al `admin`; al **100%** degradar a flujo determinista ($0) + traspaso humano (u ofrecer recarga **$29.900**).
   - **Costos Meta `UTILITY` (~$0.0008 USD / ~$3 COP en `+57` fuera de 24h):** asumidos **100% por el tenant** en su tarjeta dentro de Meta Business (`Embedded Signup`); advertirlo en el wizard de conexión WhatsApp.
3. **Quick Wins Días 1–30:**
   - Carga masiva de catálogo `.xlsx` (además de `.csv`), recordatorios deterministas de citas/cartera vía Meta Cloud API y resumen nocturno automático al dueño.

---

## 4. Suscripciones, Trial, Pagos (Davipay `epayco-sdk-node` + Bold) y Mora (Ley 1480/SIC)

1. **Adaptador de Pasarela (`SubscriptionGatewayAdapter`):**
   - **Carril Automático (Prioritario):** usar **Davipay / ePayco** con el SDK oficial **`epayco-sdk-node`** (`https://www.davipay.com/desarrolladores/#api` y `https://docs.davipay.com/`).
   - **Credenciales y ambiente:** leer credenciales locales desde [`Api Key.txt`](../Api%20Key.txt) para configurar `.env` (`EPAYCO_CUST_ID`, `EPAYCO_P_KEY`, `EPAYCO_PUBLIC_KEY`, `EPAYCO_PRIVATE_KEY`, `EPAYCO_TEST=true` durante pruebas). Mantener `EPAYCO_TEST=true` hasta finalizar pruebas en modo `Explorar`.
   - **Flujo API obligatorio ($0 mensualidad fija confirmado por Davipay):** implementar **únicamente Tokenización + Clientes + Cobro bajo demanda desde nuestro cron** (`token` -> `customers.create` -> `customers.addToken` -> `charge`). **NO** usar `epayco.plans` ni `epayco.subscriptions` (esas sí cobran plan mensual en Davipay).
   - **Prueba obligatoria 3DS / CVV en Sandbox (`TRIAL_MICRO_AUTH_ENABLED`):** en matrícula inicial (Día 1) se envía `cvc` para tokenizar y 3DS valida una sola vez. **Probar primero sin cargo ($0)** simulando el cobro diferido del cron sin CVV ni usuario en pantalla. Si el banco/Davipay rechaza ese cobro posterior por requerir validación previa de 3DS, activar flag `TRIAL_MICRO_AUTH_ENABLED=true` para ejecutar el Día 1 una micro-validación mínima ($1.000–$2.000 COP) con anulación/reverso automático inmediato, informando expresamente en el checkout antes de confirmar.
   - **Interfaz desacoplada:** mantener `SubscriptionGatewayAdapter` genérico para futura conexión con GOU Payments / AV Villas.
   - **Carril Manual (Respaldo):** conservar **Bold** (`src/services/boldService.ts`) para links manuales (Trimestral/Anual PSE/Nequi/Bre-B y Sin DIAN manual) y cobros de clientes finales. Cerrar pendientes de Bold: `target_type === 'subscription'` en `processBoldWebhookEvent`, parseo seguro de `expirationNs` y proteger/retirar `/api/payments/webhook`.
2. **Trial 14 Días, Arranque 90 Días y Mes 12 Gratis:**
   - **Carril Automático:** `trialing` 14 días a $0 con bloqueo estricto de Factus producción (solo POS interno + Sandbox DIAN) y tope 150 turnos IA / 30 audios.
   - **Día 15 (1er cobro real):** si lleva **DIAN**, debita **Arranque 90 Días** (`$447k / $897k / $1.797k`) o **Anual** (`$1.428k / $2.868k / $5.748k`); al confirmar `APPROVED` se habilita Factus producción y arranca vigencia de 365 días de las bolsas anuales. Del Mes 4 al 11 debita mensual normal; si mantuvo los 11 ciclos al día, el Mes 12 se factura a $0 usando saldo restante del Año 1. Al Mes 13 (Año 2) renueva bolsas por 12 meses. Si eligió **Sin DIAN (`$129k / $269k`)**, debita mensual desde el Día 15.
   - **Carril Manual (Bold / Bre-B):** sin 14 días gratis autogestionados (solo demo/sandbox 48h). Con DIAN solo entra prepagando Trimestre (90 días) o Anualidad (-20% OFF).
3. **Cumplimiento Ley 1480 / SIC:**
   - Checkbox expreso aceptando renovación automática y condiciones antes de matricular tarjeta.
   - Confirmación expresa antes de aprovisionar NIT definitivo en Factus producción cuando no haya trial (Art. 47 retracto 5 días hábiles / Art. 51 reversión).
   - Preaviso Día 12 del Trial (48h antes del cobro por WhatsApp + email) y botón visible **"Cancelar suscripción en 1 clic"** para el `admin`.
4. **Ciclo de Mora (`past_due` -> `suspended_readonly`, 10 Días de Gracia):**
   - **Día 0:** estado `past_due` (ERP activo). WhatsApp determinista (`$0`) + email solo al `admin`.
   - **Días 2, 5 y 8:** reintentos automáticos en cron. Día 2: banner solo al `admin`; Día 5: link de rescate Bold PSE/Nequi; Día 8: pre-aviso de pausa en 48h.
   - **Día 10:** `suspended_readonly` — apagar IA Gemini, emisión DIAN (`FV/CUDS/CUNE`), nuevas ventas/gastos y campañas; mantener solo lectura para `admin` y `contador` (PDF/XML y reportes históricos) + botón **"Reactivar cuenta en 1 clic"**. Conservar datos ≥90 días con recordatorios Día 20 y Día 45.

---

## 5. Aclaraciones Finales de Ingeniería (v3.1 Cerrada)

1. **Trial 14 días vs 3DS (`TRIAL_MICRO_AUTH_ENABLED`):** probar **primero a $0** en `Explorar` (tokenización + `charge` posterior del cron sin CVV/OTP). Si Davipay/3DS rechaza cobros desatendidos sin transacción previa presencial, queda autorizado encender `TRIAL_MICRO_AUTH_ENABLED=true` con micro-validación de $1.000–$2.000 COP y reverso/anulación inmediata el Día 1, con aviso explícito al usuario en checkout.
2. **Sedes #2 y #3 incluidas en Escala con NIT propio:** **$0 extra de software** dentro de las 3 sedes incluidas; solo pagan su propio paquete anual Factus (`$240k/$360k FE/DS` + `$199k CUNE` opcional) si activan DIAN. El **+$99.000/mes** (y **Arranque $297k** si lleva NIT independiente con Factus base `1.600 FE/DS`) aplica exclusivamente **desde la Sede #4 en adelante**.
3. **Contabilidad en Esencial y Escala Sin DIAN:**
   - **Esencial ($129k/$149k):** la pestaña **Contabilidad (P&L)** permanece **bloqueada con candado/preview comercial** ("Upgrade a Crecimiento") para impulsar el salto a $299k; el usuario y el **1 Contador Gratis** siguen descargando ventas, gastos y `support_documents` desde Facturación y Gastos.
   - **Escala ($599k) con `disabled` o `external_sync` (Siigo/Alegra):** **sí puede operar completo** a tarifa plena de **$599.000/mes** (o $5.748.000/año) usando Contabilidad PUC/Exógena, Nómina e IA CFO aunque no emita con Factus (misma regla de Arranque 90D o Anual si luego decide encender Factus prod).
4. **Canal WhatsApp para Preaviso Día 12 (Ley 1480) y Mora (Días 0/2/5/8/10):** **SIEMPRE** deben despacharse desde el **WABA oficial maestro de Frant ERP / Diaz Lab** (`PLATFORM_WABA_...` con plantillas `UTILITY`, costo asumido por Frant) + respaldo paralelo por **Email transaccional** al correo del `admin`, guardando el teléfono del dueño desde el registro del Trial. Nunca depender de la WABA del tenant para cobros ni avisos legales.
