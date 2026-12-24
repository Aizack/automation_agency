# Pendientes de Auditoría Objetiva — Planes v3.1, Feature Gating, Integraciones y `.env`

> **Generado tras inspección del código en `Bot multi-tenant-modulado`** frente a [`ESPECIFICACION_OFICIAL_V3_PLANES_IA_FACTUS_PAGOS.md`](ESPECIFICACION_OFICIAL_V3_PLANES_IA_FACTUS_PAGOS.md).  
> Este documento registra exactamente qué debe completarse y validarse antes de salir a comercialización o prometer la matriz v3.1 al 100%.

---

## 1. Estado de Cierre — Código y Feature Gating

### 1.1 Documento Soporte Electrónico (`CUDS` DIAN) — IMPLEMENTADO
- Implementado endpoint `POST /api/clients/:clientId/support-documents/:id/transmit` (`src/routes/accountingPeriodsAndDocs.routes.ts`) protegido con `requirePlanFeature('support_documents_dian')`, `isFinanceWriteRole`, `checkElectronicInvoicePermission` y `emitFactusSupportDocument` (devolviendo `cuds`, `pdfUrl`, `xmlUrl`), descontando `1` de `dian_annual_docs_used` únicamente cuando `nextStatus === 'accepted'`.
- Habilitado botón **Transmitir CUDS** + enlace PDF en `dashboard/src/modulos/Finanzas/linkDocumentosSoporte.tsx`.

### 1.2 Feature Gating Real en Backend y Sub-pestañas Contables — IMPLEMENTADO
- Creado middleware `src/middlewares/planFeatureMiddleware.ts` (`requirePlanFeature`, `requireAnyPlanFeature`) conectado a Libro Diario/Auxiliar (`accounting_full_puc_diario`), Exógena DIAN (`exogena_dian`), Cierres de Período (`period_locks`), Planeación Élite/IA CFO (`planning_elite_ai_cfo`), Nómina/CUNE/AI-CV (`payroll_full` / `payroll_cune_dian`), Proveedores/OC (`operations_purchases`) y Campañas (`campaigns_capi`), preservando `GET /suppliers` para Óptica y respetando exención VIP / SuperAdmin.
- Aplicados gates UI modulares (`PaywallUpgradeBanner`) en `orquestadorFinanzas.tsx`/`linkContabilidad.tsx` (P&L y Bancos en Crecimiento vs Diario/Exógena/PUC en Escala), `orquestadorDomicilios.tsx`/`linkDomicilios.tsx` (`Reparto Pro` Crecimiento+), `orquestadorEmpleados.tsx`/`linkEmpleados.tsx` (`Cargar CVs con IA`, `Nómina` y `Nómina Electrónica (CUNE)`), y corregido `api.ts` para no cerrar sesión en `403` de negocio/plan.
- Limpiados botones muertos del sidebar en `ClientDashboard.tsx` y habilitado permiso `billing_reports` solo lectura para el rol `contabilidad`/`contador` en `linkFacturacion.tsx` e `InvoiceDetailModal.tsx`.

### 1.3 Facturación POS `FV`, Email Real y XML — IMPLEMENTADO
- Reemplazado `console.log` simulado en `POST /invoices/:invoiceId/electronic` (`src/routes/billingAndCartera.routes.ts`) por envío real vía `sendEmailForClient` (registro en `invoice_email_logs`), enlace XML DIAN en correo + WhatsApp, columnas `external_xml_url` en `initDb.ts` y accesos `PDF DIAN` / `XML DIAN` en `InvoiceDetailModal.tsx`.

### 1.4 Conector Siigo / Alegra ("Facturas, Gastos y Pagos") — GATE CERRADO (DECISIÓN PENDIENTE DE ALCANCE)
- **Implementado:** Validación obligatoria de `siigo_alegra_included` (Plan Escala o Add-on `$49.000/mes`) en `saveElectronicInvoicingConfigForClient` y `testElectronicInvoicingConnection` (`src/services/electronicInvoiceService.ts`).
- **Pendiente de decisión comercial/producto:** Definir si se desarrollan endpoints de sincronización bidireccional de gastos/pagos hacia Siigo/Alegra o si el copy comercial se mantiene en *"Emisión y sincronización de Facturas de Venta con Siigo/Alegra"*.

### 1.5 Campañas WhatsApp, Ley 2300 y Meta CAPI Automático — IMPLEMENTADO
- Desacoplado `/marketing/campaigns`, worker de campañas y `/api/auth/send-otp` a `MetaWhatsAppService` + filtro `isWithinLey2300ContactWindow` + disparo automático de evento `Purchase` a Meta CAPI (`MarketingService.fireAutomaticPurchaseCapiIfAttributed`) al quedar pagadas facturas con `ctwa_clid`. Puppeteer queda desactivado por defecto (`ENABLE_PUPPETEER_QR=false`).

### 1.6 UI Completa de Add-ons, Sedes #4+ y Aviso Meta `UTILITY` — IMPLEMENTADO
- Agregado componente modular `SubscriptionAddonsPanel.tsx` dentro de `linkSuscripcionYBold.tsx` para adquirir complementos (`dian_fe_activation`, `dian_cune_120`, `fe_extra_5k`, `fe_extra_10k`, `siigo_alegra`, `extra_branch_custom_nit` con aviso Sede #4+ `+$99k`).
- Agregado aviso transparente sobre facturación directa de plantillas `UTILITY` / `MARKETING` de Meta en `linkAgenteIA.tsx`.

---

## 2. Variables `.env` y Pruebas Reales en Vivo Pendientes

| Item / Integración | Estado `.env` Local | Prueba Obligatoria Antes de Producción |
| :--- | :--- | :--- |
| **Davipay / ePayco (`epayco-sdk-node`)** | `EPAYCO_*` y `TRIAL_MICRO_AUTH_ENABLED=true` cargados en `.env` | Probar en vivo contra `Explorar`: (1) tokenización Día 1 + micro-auth `$1.500` con reverso en `apify.epayco.co/transaction/reverse` (`ref_payco` vs `transactionId`), (2) débito diferido cron Día 15 / reintentos D2-D8 sin CVV ni OTP 3DS. |
| **Bold Plataforma (Carril Manual / Recargas / Rescate)** | `BOLD_IDENTITY_KEY=False`, `BOLD_SECRET_KEY=False` | Cargar llaves reales de plataforma (`admin`), probar creación de link `$1.000 COP` contra `integrations.api.bold.co` y confirmar webhook `SALE_APPROVED` (`x-bold-signature` y `target_type='subscription'`). |
| **WABA Oficial Maestro (Ley 1480 y Mora)** | `PLATFORM_WABA_PHONE_NUMBER_ID=False`, `PLATFORM_WABA_ACCESS_TOKEN=False` | Configurar variables o cuenta maestra `admin` en BD y aprobar plantillas `UTILITY` en Meta Business (`frant_trial_day12_notice`, `frant_dunning_day10_suspend`, etc.). |
| **Cifrado Dedicado (`ENCRYPTION_KEY`)** | `ENCRYPTION_KEY=False` (usa fallback `JWT_SECRET`) | Definir `ENCRYPTION_KEY` dedicada (32+ bytes) antes de almacenar credenciales productivas reales de comercios en VPS/BD. |
