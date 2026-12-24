# Plan Maestro & Checklist — Módulo 14: Cerebro de Marketing, Astryx & Ecosistema Meta

> **Estado:** Planeación arquitectónica aprobada (pendiente confirmación final de tema Astryx y modo del buscador de anuncios antes de codificar).  
> **Fecha:** 11 de diciembre de 2026  
> **Repositorio único de trabajo:** `d:\Archivos\proyectos\Agencia Automatización\Bot multi-tenant-modulado` (rama `feature/responsive-astryx-modulado`)

---

## 0. Reglas Inflexibles y Decisiones Acordadas

- [x] **Repositorio:** Todo se construye únicamente en `Bot multi-tenant-modulado` (`Bot multi-tenant-exp` queda descartado).
- [x] **Arquitectura Modular:**
  - **Backend:** Patrón `src/server.ts` → `src/routes/marketing.routes.ts` → `src/services/marketingBrainService.ts` + `src/services/marketingService.ts` (protegido por `authenticateToken`, `authorizeClientAccess` y `requireModule('marketing')`).
  - **Frontend Nivel 3:** `dashboard/src/modulos/Marketing/` (`types/`, `functions/`, `modals/`, `widgets/`, `verticals/`, `linkMarketing.tsx`, `orquestadorMarketing.tsx`). Prohibido agregar lógica nueva en `SaaSErpMarketing.tsx` ni `SaaSErpCampaigns.tsx`.
- [x] **Interfaz Independiente (Pestaña Aparte + Astryx):**
  - El ERP contable conserva 100% la estética **Wabi-Sabi Paper** (`.agents/rules/wabi_sabi_design_rule.md`).
  - Marketing se abre en una **pestaña independiente** (`/marketing` o `?view=marketing` en `dashboard/src/App.tsx`) usando **Meta Astryx** (`@astryxdesign/core` + tema seleccionado).
  - En la barra superior de `ClientDashboard.tsx` (junto a `Panel Super Admin`):
    - **Super Admin:** ve ambos botones (`Marketing ↗` + `Panel Super Admin`).
    - **Admin / Cliente con permiso `marketing`:** ve únicamente `Marketing ↗`.
- [x] **Cero Puppeteer en Marketing:** `whatsapp.ts` no se borra del repo (queda dormido para planes económicos futuros), pero el módulo de Marketing opera 100% sobre **Meta Cloud API oficial** (`META_WABA_ID` ya configurado en `.env` del VPS).
- [x] **Cero Google Flow en el ERP:** la producción de video externa queda fuera del módulo.
- [x] **Propósito #1:** Productividad real diaria para uso propio (Frant ERP, Diaz Lab, óptica y marcas propias), manteniendo compuerta de permisos/planes para comercializarlo después en el SaaS.

---

## 1. Arquitectura del "Cerebro de Marketing" (Backend First)

El cerebro opera como un **Grafo Acíclico Dirigido (DAG) Híbrido** inspirado en redes neuronales (receptáculos en cascada + ramas en paralelo + retroalimentación real por ventas), combinando **compuertas deterministas ($0 IA)** con **razonamiento Gemini optimizado**.

> **Nota técnica clave sobre `graphify`:** `graphify` se usa en desarrollo para mapear dependencias del código (`graphify update .`). En **tiempo de ejecución en producción**, la memoria compartida entre ramas paralelas vive en **PostgreSQL + JSONB** (`marketing_brain_sessions` y `marketing_campaign_nodes` por `client_id`) para responder en milisegundos sin acoplar procesos Python en Express.

### Mapa de Receptáculos (Cascada + Paralelo)

```text
[Receptáculo 0: Diagnóstico ERP ($0 IA · SQL/TS)]
   ├── Stock real y profundidad por SKU (products.stock, reserved_stock)
   ├── Margen + Logística (cost_price, deliveries.delivery_fee, contraentrega)
   ├── Metas comerciales (sales_goals) + E-commerce (/c/:slug)
   └── Historial previo (qué ángulos cerraron ventas reales vs curiosos)
          │
          ▼ (Bloquea o redirige si stock = 1-2 uds por SKU)
[Receptáculo 1: Objetivo Macro & Ruta]
   ├── Alcance (Viralización / Tráfico local)
   ├── Ventas (Leads CTWA / E-commerce / WhatsApp Reactivación)
   └── Engagement (Fidelización / Recompra / Comunidad)
          │
          ├──────────────────────────┬──────────────────────────┐
          ▼ (Paralelo A)             ▼ (Paralelo B)             ▼ (Paralelo C)
[Receptáculo 2A: Estrategia] [Receptáculo 2B: Policy Check] [Receptáculo 2C: Audiencia/Destino]
 - Mecanismo Único            - Reglas Meta Ads 2026         - Segmento SQL opt-in
 - 3 Ángulos (Creative Strat) - Salud / Finanzas / Promesas  - WhatsApp vs /c/:slug
          │                          │                          │
          └──────────────────────────┴──────────────────────────┘
                                     │
                                     ▼
[Receptáculo 3: Taller de Piezas Oficiales Meta]
   ├── Posts / Carruseles / Reels / Stories FB-IG (Safe Zones 4:5 y 9:16 + límites 125/40/25)
   ├── Plantillas & Carruseles WhatsApp (2-10 tarjetas) + WhatsApp Flows
   └── Paquete 9:16 asistido para Estados de WhatsApp (envío 1-clic a tu WA)
                                     │
                                     ▼
[Receptáculo 4: Activación, Seguimiento & Retroalimentación (Backpropagation)]
   ├── Captura referral.ctwa_clid + UTM /c/:slug + brigadas field_visits
   ├── Calificación determinista (Frío / Tibio / Caliente / Riesgo)
   ├── Envío Purchase / AppointmentBooked a Meta CAPI (action_source: "business_messaging")
   └── Ajuste de pesos: guarda qué ángulo/hook produjo facturas en sales_goals e invoices
```

### Reglas de Control de Costo API Gemini (Objetivo: ~$0.01 – $0.025 USD/campaña)
- **Compilar guías Meta 2026 en JSON/TS ligero:** extraer reglas de `D:\Tutoriales\Tecnology\Marketing digital\Meta` (`Creative Strategy July 2026`, `Media Buying H2 25`, `Associate 1_2026`, `Marketing Science Q4'25`, `Community Management May 2026`) a constantes compactas (<400 tokens por receptáculo). **Nunca enviar PDFs completos en los prompts.**
- **Receptáculos 0 y matemáticos en código puro ($0.00):** inventario, punto de equilibrio, fletes, Safe Zones, contadores de texto y filtros SQL.
- **Model Tiering (`src/config/geminiModels.ts`):** `gemini-3.8-flash` (`thinkingBudget: 0`) para estrategia y diagnóstico; `gemini-3.5-flash-lite` para variaciones paralelas de hooks, copys y análisis de anuncios.
- **Persistencia por nodo:** si el usuario edita un paso final, los receptáculos previos permanecen guardados en BD y no se recalculan ni cobran de nuevo.

---

## 2. Checklist de Ejecución Paso a Paso

### Fase 0 — Decisiones Rápidas Pendientes (Al retomar)
- [ ] **Definir tema Astryx para la pestaña aparte:**
  - `Astryx Clean Studio` (`@astryxdesign/theme-neutral` Claro/Oscuro), `Astryx Dark Studio` (`Gothic`/`Stone`), o `Astryx Warm` (`Butter`/`Chocolate`).
- [ ] **Definir alcance del Buscador de Publicidades del mismo producto:**
  - Opción $0 (búsqueda multi-red asistida en Meta Ad Library / TikTok Creative Center / Google Ads Transparency + analizador IA de copys/capturas, más `ads_archive` oficial para UE/UK), o incluir conector externo pago (Apify / SerpApi / FetchLayer) para traer anuncios activos de Colombia directo en JSON.

---

### Fase 1 — Base de Datos y Compilación de Reglas Meta 2026
- [ ] **1.1** Extraer e indexar reglas accionables desde `D:\Tutoriales\Tecnology\Marketing digital\Meta` hacia `src/config/marketingMetaRules.ts`:
  - Mapeo de los **3 objetivos macro** (Alcance, Ventas, Engagement) a los **6 objetivos ODAX** de Meta.
  - Tabla de **Creative Diversification** y ganchos **Mobile-First (2–3s)**.
  - Especificaciones exactas (`125–150` chars texto principal, `27–40` chars título, `~25` chars descripción; ratios `4:5`, `1:1`, `9:16`; Safe Zones `14%` arriba, `35%` abajo Reels / `20%` Stories, `6%` lados).
  - Catálogo oficial de **rechazos y políticas Meta** (atributos personales, afirmaciones médicas/salud sin respaldo, promesas financieras irreales, botones falsos en imagen).
  - Marco de medición **Marketing Science** (Hipótesis → Test A/B → Conversión real / Lift).
- [ ] **1.2** Agregar migraciones seguras en `src/database/initDb.ts` (solo `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`):
  - `marketing_brain_sessions` (contexto maestro del negocio/campaña, objetivos, presupuesto, punto de equilibrio y meta de ganancia).
  - `marketing_campaign_nodes` (estado JSONB de cada receptáculo, dependencias, estado de validación, modelo usado, tokens/costo).
  - `marketing_creative_assets` (piezas FB/IG, guiones de Reels, plantillas/carruseles WA, kits CTWA, versiones `v1/v2` y resultados reales).
  - `marketing_leads` (teléfono/BSUID, `ctwa_clid`, `campaign_id`, origen `/c/:slug` o anuncio, señales extraídas por IA, score `0–100`, etapa `frio|tibio|caliente|riesgo|cerrado`, estado envío CAPI).
  - Extender `crm_customers` (`opt_in_granted`, `opt_in_source`, `last_ctwa_clid`) e `invoices` (`marketing_campaign_id` o unificación limpia sin romper `field_visits`).

---

### Fase 2 — Backend Modular: Cerebro, Viabilidad ERP & Motores Meta
- [ ] **2.1** Crear `src/services/marketingBrainService.ts`:
  - **Receptáculo 0 (Diagnóstico Real ERP — $0 IA):**
    - Consultar profundidad de inventario (`products.stock - reserved_stock`): marcar **🔴 Crítico (`1–2 uds`)** (caso real óptica con 1 montura por color) bloqueando pauta por SKU individual y sugiriendo marketing local, Reels/Stories orgánicos o campaña por servicio (*examen visual + asesoría*); **🟡 Medio (`3–9 uds`)** con alerta de pausa automática al llegar a `1`; **🟢 Profundo (`10+ uds` o servicio/digital)**.
    - Calcular **Punto de Equilibrio y Meta de Ganancia**: cruzar `price`, `promo_discount`, `cost_price`, costo logístico promedio (`deliveries` / `delivery_fee` / riesgo contraentrega) y presupuesto pauta → generar meta sugerida vinculable a `sales_goals`.
    - Leer oportunidades del E-commerce (`is_featured`, `is_visible_web`, `promo_discount`).
  - **Motor DAG (Cascada + Paralelo):**
    - Validador de compuerta entre receptáculos (un receptáculo bloquea el siguiente si falta un dato o falla Policy Check).
    - Ejecución paralela con `Promise.all` para ramas independientes (Estrategia + Policy Check + Audiencia SQL).
    - Registro automático de tokens y costo por receptáculo.
    - Bucle de retroalimentación (*Backpropagation*): consultar qué ángulos/versiones (`v1`, `v2`) produjeron más facturas pagadas para inyectarlo en futuras sesiones.
- [ ] **2.2** Crear `src/services/marketingService.ts`:
  - **Meta WhatsApp Cloud API:** creación/sincronización de plantillas y carruseles (2–10 tarjetas uniformes, máx. 2 botones) en `/{WABA_ID}/message_templates`, envío segmentado excluyendo `marketing_unsubscribed = TRUE` y manejo de opt-out (`"SALIR"`).
  - **Meta Graph API Social (cuando permisos estén activos, con fallback a Kit Exportable):**
    - Facebook Pages (`/{page_id}/photos`, `/{page_id}/video_reels`, `/{page_id}/video_stories`).
    - Instagram Professional (`POST /{ig_user_id}/media` con `CAROUSEL`, `REELS`, `STORIES` → polling `status_code=FINISHED` → `media_publish`).
    - Documentar explícitamente en respuesta API que **Estados de WhatsApp** no poseen endpoint público y generan paquete 9:16 listo para envío/reenvío a 1 toque.
  - **Meta Conversions API (CAPI):** envío de `Purchase`, `LeadQualified` y `AppointmentBooked` con `action_source: "business_messaging"`, `whatsapp_business_account_id` y `ctwa_clid` sin hashear.
  - **Buscador de Publicidades:** generador de consultas multi-red + analizador IA de referencias + hook opcional para `ads_archive` (UE/UK) o proveedor externo.
  - **Conexión Logística & Metas:** vincular metas de campaña con `sales_goals` y mostrar alertas cuando el inventario caiga en POS o un envío contraentrega sea rechazado.
- [ ] **2.3** Actualizar `src/services/metaWhatsAppService.ts`:
  - Extraer y persistir `msg.referral?.ctwa_clid` (y `source_id` / `headline` del anuncio) al llegar el primer mensaje.
  - Soporte para respuestas de **WhatsApp Flows** en el webhook.
  - Detectar bajas (`SALIR` / `STOP`) y actualizar `marketing_unsubscribed = TRUE`.
- [ ] **2.4** Crear `src/routes/marketing.routes.ts` y registrar `registerMarketingRoutes(app)` en `src/server.ts`:
  - Endpoints para sesiones del cerebro (`/brain/diagnose`, `/brain/step`, `/brain/backprop`), plantillas/carruseles Meta, campañas WhatsApp Cloud API, publicador FB/IG, buscador/analizador de anuncios, embudo de leads CAPI y migración limpia de rutas de `field-visits` / `marketing` sin depender de Puppeteer.

---

### Fase 3 — Versión Local en PC + Plugin Antigravity (MCP)
- [ ] **3.1** Crear adaptador MCP local (ej. `src/mcp/marketingBrainMcp.ts` o script dedicado) exponiendo herramientas del cerebro: `diagnose_erp_viability`, `run_brain_receptacle`, `get_campaign_graph`, `save_creative_asset`, `inspect_leads_capi`.
- [ ] **3.2** Empaquetar Plugin oficial de Antigravity (siguiendo `plugin/SKILL.md`):
  - `plugin.json` + `mcp_config.json` apuntando al backend local en PC (`localhost:3002` / PostgreSQL local).
  - Skills locales con las reglas de las guías Meta 2026 para que tú operes el cerebro desde Antigravity (sin gasto adicional de API key) guardando las campañas directamente en el dashboard web.
- [ ] **3.3** Asegurar modo dual en el paquete del cerebro:
  - **Modo Plugin Antigravity (Tu PC / Uso propio):** razonamiento desde Antigravity + persistencia en ERP.
  - **Modo Standalone / SaaS (`geminiModels.ts`):** ejecución automática vía Gemini API (o conector local opcional).

---

### Fase 4 — Frontend en Pestaña Aparte con Meta Astryx (`Nivel 3`)
- [ ] **4.1** Lanzador en ERP principal:
  - En `dashboard/src/components/ClientDashboard.tsx` (junto a `Panel Super Admin`, ~línea 1987): agregar botón **`Marketing ↗`** visible si `isSuperAdminUser || (hasPermission('marketing') && clientData?.enabledModules?.marketing !== false)` abriendo `/marketing` en nueva pestaña.
  - En `dashboard/src/mobile/views/admin/MobileAdminView.tsx`: agregar acceso equivalente en menú/hub móvil compatible con PWA standalone.
  - En `dashboard/src/App.tsx`: registrar vista dedicada `'marketing'` (`/marketing` o `?view=marketing`) leyendo la sesión JWT y `clientId` activo sin alterar rutas del ERP.
- [ ] **4.2** Construir módulo Nivel 3 `dashboard/src/modulos/Marketing/` usando **`@astryxdesign/core`** (`AppShell`, `TopNav`, `SideNav`, `Stepper`, `Carousel`, `Calendar`, `Table`, `SegmentedControl`, `CommandPalette`, `Toast`, `Drawer`) y el tema Astryx elegido:
  - `types/marketing.types.ts`
  - `functions/marketingApi.ts` y `functions/marketingCalculators.ts` (punto de equilibrio, metas, contadores `125/40/25`, Safe Zones)
  - `modals/` (Constructor Carrusel WA, Kit Exportable FB/IG, Asistente Estado WA, Analizador de Anuncio Competidor)
  - `widgets/` (Semáforo Stock Óptica/Retail, Termómetro Meta Financiera vs `sales_goals`, Mockup Creative Hub con Safe Zones 4:5 y 9:16, Tablero Leads `ctwa_clid` + CAPI, Brigadas `field_visits`)
  - `verticals/` (reglas específicas para `optica`, `restaurante`, `retail` y `frant_b2b`)
  - `linkMarketing.tsx` + `orquestadorMarketing.tsx`
- [ ] **4.3** Convertir `SaaSErpMarketing.tsx` y `SaaSErpCampaigns.tsx` en wrappers mínimos o redirigir al nuevo módulo sin romper permisos existentes.

---

### Fase 5 — Permisos Meta, E-Commerce (Otro Chat) y Verificación Final
- [ ] **5.1** **En Meta for Developers (para pasar de Kit Exportable a publicación directa):**
  - Habilitar `pages_show_list`, `pages_manage_posts`, `pages_read_engagement`, `instagram_basic`, `instagram_content_publish`, `ads_management`, `ads_read` y configurar Pixel/Dataset ID para CAPI.
  - *(Para tus propias marcas funciona directo con token de administrador/System User; para revender a terceros en SaaS, tramitar App Review).*
- [ ] **5.2** **Nota de coordinación con el chat de E-Commerce (`catalogService.ts`):**
  - Implementar validación/reserva atómica (`reserved_stock` / `committed_stock`) en `createCatalogOrder` y ocultar/marcar agotados cuando `stock <= 0` antes de enviar tráfico pago masivo a `/c/:slug`.
- [ ] **5.3** **Verificación obligatoria antes de desplegar al VPS (`deploy_and_vps_safety.md`):**
  - `npx tsc --noEmit` en raíz (`0` errores).
  - `npx oxlint` y `npm run build` en `dashboard/` (`0` errores).
  - `python -m graphify update .`.
  - Commit en `feature/responsive-astryx-modulado` y despliegue con `scripts/deploy.ps1` (protegiendo `FrantPrintAgent.exe` y BD de producción).
