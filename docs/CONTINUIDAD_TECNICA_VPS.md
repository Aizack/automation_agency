# Continuidad Técnica — Frant ERP (`Bot multi-tenant-modulado`)

> Documento de transferencia de contexto generado el 9 de diciembre de 2026 desde la sesión `21569cd8-cfc2-4018-90f9-c731b44b25bf` para continuar el desarrollo de forma remota desde el VPS / celular sin pérdida de decisiones ni arquitectura.

---

## 1. Reglas Inflexibles del Repositorio (Leer siempre primero)
- **Repositorio único de producción:** `Bot multi-tenant-modulado` (rama `feature/responsive-astryx-modulado`). Nunca trabajar ni desplegar desde `Bot multi-tenant-exp`.
- **Arquitectura Modular Nivel 3:** `.agents/rules/erp_modular_architecture.md` — Todo código nuevo de frontend va en `dashboard/src/modulos/<Modulo>/` (`types/`, `functions/`, `modals/`, `widgets/`, `verticals/`, `link<Modulo>.tsx`, `orquestador<Modulo>.tsx`). Prohibido meter lógica nueva en `dashboard/src/components/SaaSErp*.tsx`.
- **Reglas de despliegue VPS:** `.agents/rules/deploy_and_vps_safety.md` — Producción corre en `/app/agency-bot` (`pm2 agency-bot`). Nunca compilar Vite directamente dentro de `/app/agency-bot/dashboard/`. Nunca tocar BD de producción ni sobrescribir `FrantPrintAgent.exe` sin validar SHA-256.
- **Criterio estricto (Zero-Sycophancy):** Validar siempre hechos técnicos en código, políticas de Google Play/Meta y no simular implementaciones inexistentes.

---

## 2. Estado Construido y Desplegado Hasta Hoy

1. **Modelos IA Centralizados (`src/config/geminiModels.ts`):**
   - Estructura principal y fallbacks actualizados (`3.5-flash-lite` / `3.8-flash` según config vigente en `src/config/geminiModels.ts`).
2. **Soporte IA Operativo (`dashboard/src/modulos/SoporteIA/` + `src/services/supportAiService.ts` + `src/routes/supportAi.routes.ts`):**
   - Ajuste de base inicial de apertura de caja con aprobación humana y recálculo automático (`update_cash_opening_base`).
   - Conversión de factura a crédito generando cartera/cuotas (`convert_invoice_to_credit`) y badge `'T. CRÉDITO / T. DÉBITO'` en `dashboard/src/utils/paymentMethodBadge.ts`.
3. **Backend Modularizado (`src/server.ts` + `src/routes/`):**
   - `src/server.ts` (~263 líneas) registra 14 módulos de rutas bajo `src/routes/` (`accountingAndFinance`, `billingAndCartera`, `bold`, `branchesAndMeta`, `cashShifts`, `clientsAndAuth`, `clinicalAndAppointments`, `clinicalRecordsAndTickets`, `crmMarketingAndAi`, `hrAndEmployees`, `inventoryAndPurchasing`, `printAgent`, `restaurant`, `supportAi`).
4. **Diseño Móvil Astryx Field Ops + Landings Móviles:**
   - `dashboard/src/mobile/views/admin/MobileAdminView.tsx` (5 pestañas incluyendo **Aprobar IA**), `MobileSuperAdminView.tsx` (4 pestañas NOC), `FieldOpsShell.tsx`.
   - Landings dedicadas en `dashboard/src/mobile/views/landing/MobileFrantLanding.tsx` y `MobileDiazLabLanding.tsx` con botón de descarga APK y cabeceras `Content-Disposition: attachment`.
5. **Android APK (`dashboard/android/`) & Seguridad:**
   - Referencias obsoletas `app.diazlab.online` eliminadas -> todo apunta a `https://frant.app`.
   - APK comercial **`FrantERP.apk` (`834,008 bytes`)** firmado en release, limpio (`INTERNET` únicamente, sin `BankNotificationListenerService`), publicado en `https://frant.app/FrantERP.apk`.
   - Decisión validada: Google Play Protect + Android 13–16 Restricted Settings bloquean listeners sideloaded en teléfonos de clientes; por eso el listener SMS queda descartado del APK comercial principal.
6. **Pasarela Bold (Backend listo sin botones UI aún):**
   - `src/services/boldService.ts` + `src/routes/bold.routes.ts` + tabla `bold_payment_links` (links de pago con webhook firmado HMAC-SHA256 y conciliación de facturas/cuotas).
   - Nota confirmada en panel Bold: transferencias por Llaves Bre-B solo notifican por SMS (sin correo ni webhook).
7. **Impresión Térmica Blindada — `FrantPrintAgent.exe` v1.1.0 + Módulo 13 `Impresion`:**
   - Compilado nativamente a C/C++ con **Nuitka 4.4.2 + MSVC `cl.exe`** (`15,133,184 bytes`, SHA-256 `03b60663275cf2df1382f9cebce6e0c911f35102118fafa439d50dbb3e81e833`).
   - **Seguridad Zero-Secret:** llave privada Ed25519 (`PRINT_AGENT_ED25519_PRIVATE_KEY`) y `PRINT_AGENT_PEPPER` viven **solo** en `.env` del VPS; el `.exe` solo verifica firma Ed25519 + TTL 60s + nonce anti-replay (`nonces.json`) + Origin exacto (`ALLOWED_ORIGINS`) + auto-update por TLS HTTPS (`/api/print-agent/version`).
   - Calibración física verificada en `4BARCODE 3B-365B`: **`+1.0 mm` de padding superior** (`Y = 26, 44, 96` dots en TSPL y `padding: 2mm 1.5mm 1mm 1.5mm` en `barcodePrinter.ts`) + logo oficial Frant en System Tray.
   - Migrado frontend a **Módulo 13 Nivel 3** (`dashboard/src/modulos/Impresion/`, `orquestadorImpresion.tsx`), con wrappers mínimos en `components/` y `utils/`.

---

## 3. Pendientes Priorizados (Sin implementar todavía)

1. **Validación de Pagos/Comprobantes a 1 Clic (Pendiente de orden de implementación):**
   - *Qué existe hoy:* `src/services/metaWhatsAppService.ts` y `src/services/whatsapp.ts` guardan `invoices.payment_receipt_url` y `notifyOwnerAboutImage()` (`mediaTranscriptionService.ts`) reenvía solo foto informativa al dueño. Facturación (`linkFacturacion.tsx`) permite ver la foto en lightbox.
   - *Qué falta:*
     - Servicio unificado `paymentReceiptValidationService.ts` (soporte para factura pendiente y cuotas `invoice_installments`, desde Meta WhatsApp, Puppeteer WhatsApp y ERP).
     - Botones interactivos reales en WhatsApp al dueño (`✅ Aprobar Pago` / `❌ Rechazar`).
     - Tarjeta de aprobación en 1 clic + alerta SSE en vivo en `NotificationBell.tsx`, `MobileAdminView.tsx` (pestaña Aprobar) y ERP PC.
2. **Automatización SMS por Hardware Propio (Diferido hasta compra de hardware):**
   - Cuando se compre módem USB 4G (`SIM7600G` / `SIM7600SA` / `A7670SA`, evitar módulos 2G `SIM800/SIM800C` por apagado 2G/3G en operadores Colombia) + SIM dedicada, implementar puente receptor hacia el VPS sin tocar teléfonos personales de clientes.
3. **Deuda modular pendiente en `dashboard/src/components/`:**
   - Aún quedan componentes antiguos/globales (`LegalConsentGate.tsx`, `Login.tsx`, `ActivateAccount.tsx`, `SaaSErpInvoices2.tsx`, etc.) por migrar gradualmente a `dashboard/src/modulos/`.
4. **Botones en UI para Links de Pago Bold:**
   - Conectar botones en Facturación / Cartera / Cockpit contra `/api/clients/:clientId/bold/*` cuando el cliente quiera activar links con tarjeta/PSE/botón.
5. **Modo Recorrido / Demo Space (Onboarding Guiado por Módulos — NO implementar aún):**
   - Espacio / pestaña dedicada que se abre en el primer ingreso del usuario con un menú lateral por temas/módulos para enseñar cada función y acción del ERP de forma segura.
   - Documentado en detalle con sus pre-requisitos de verificación previa (auditoría de módulos cerrados, aislamiento total de datos/DIAN/IA, segmentación por vertical/rol/plan y diseño modular Nivel 3) en `docs/PENDIENTE_MODO_RECORRIDO_DEMO_SPACE.md`.
