# 🤖 Arquitectura de Planes, Feature Gating, Multi-Sede, IA por WhatsApp y Handoff al VPS

> **Fecha:** 14 de diciembre de 2026  
> **Repositorio auditado:** `D:\Archivos\proyectos\Agencia Automatización\Bot multi-tenant-modulado`  
> **TRM de referencia:** \$3.507,07 COP/USD (Superfinanciera, 14-dic-2026)  
> **Propósito:** Definir con exactitud técnica qué módulos ERP, funciones de Multi-Sede, herramientas de IA (cliente final y Modo Dueño) y límites de consumo corresponden a cada plan, junto con la auditoría de bugs actuales y las preguntas para el chat que despliega cambios al VPS.

---

## 1. Estructura Definitiva de Planes, Precios y Comparativa de Mercado (Alegra / CRM IA)

### 1.1. Por qué fijamos estos precios (Referencia `docs/Alegra/*.pdf` y `alegra.com/colombia/precios/`)
* **Alegra en Colombia** vende por módulos separados:
  * **POS:** \$25.900 (≤\$10M ventas/mes) · \$79.900 (≤\$40M) · **\$139.900** (Pro ≤\$180M, 3 usuarios) · \$199.900 (Plus ≤\$500M).
  * **Contabilidad:** \$74.900 (≤\$10M) · **\$163.900** (Pyme ≤\$40M) · **\$250.900** (Pro ≤\$180M) · \$319.900 (Plus ≤\$500M).
  * **Nómina:** desde \$29.900/mes adicionales (1–10 empleados).
  * Si un negocio real (ventas \$20M–\$150M/mes) arma Contabilidad + POS + Nómina en Alegra paga **\$273.700–\$420.700/mes**, y **aún no tiene** agente IA autónomo en WhatsApp, links Bold automatizados, citas/laboratorio de óptica ni KDS de restaurante (un CRM de WhatsApp con IA como Leadsales Pro + IA suma ~\$771.500 COP/mes y B2Chat \$368.000–\$656.000 COP/mes).
* **Ventaja competitiva de Frant frente a Alegra:**
  1. **Sin multa por vender más:** Alegra obliga a subir de plan por topes de facturación (\$10M / \$40M / \$180M al mes). Frant no limita ventas mensuales.
  2. **Multi-Sede real incluido desde Crecimiento:** En Alegra las sucursales con operación/NIT independiente exigen licencias aparte. En Frant la jerarquía `parent_client_id` ya existe y permite stock inter-sedes, traspasos de inventario y rotación de empleados.
  3. **IA Operativa desde el Plan Esencial:** No es un add-on de \$300k aparte; desde el plan básico atiende clientes 24/7 y responde preguntas de negocio al dueño por WhatsApp sin abrir el ERP.
  4. **Protección de margen DIAN:** Según `docs/Matias/`, el timbrado mayorista cuesta \$12–\$44/doc; por eso **no se ofrecen folios DIAN ilimitados**, sino un cupo de cortesía mensual + recargas vía **Factus** (con certificado digital \$0 para el cliente).

### 1.2. Tabla Comercial Oficial de Planes (Para programar en `subscription_plans` y Feature Gating)

| Parámetro / Recurso | 🟢 **Esencial** (`essential`) | ⭐ **Crecimiento** (`growth`) | 👑 **Escala** (`scale`) |
|---|---|---|---|
| **Precio Mensual (COP / USD)** | **\$149.000 COP** (~USD 42) | **\$299.000 COP** (~USD 85) | **\$599.000 COP** (~USD 171) |
| **Pago Anual (-20%)** | \$119.000/mes (\$1.428.000/año) | \$239.000/mes (\$2.868.000/año) | \$479.000/mes (\$5.748.000/año) |
| **Oferta Fundadores (Primeros 15–20 clientes)** | N/A | **\$239.000 COP/mes** congelado 12 meses *(pago trimestral/semestral, setup \$0)* | **\$479.000 COP/mes** congelado 12 meses |
| **Tope de ventas mensuales** | Ilimitado | Ilimitado | Ilimitado |
| **Sedes incluidas (Multi-Sede)** | **1 Sede** *(sin sucursales)* | **Hasta 2 Sedes** *(Multi-Sede activo)* | **Hasta 3 Sedes** *(Multi-Sede + NIT indep.)* |
| **Usuarios ERP (Panel / POS)** | **3 usuarios** + 1 Contador gratis | **ILIMITADOS** *(con roles por módulo)* | **ILIMITADOS** *(con roles por módulo)* |
| **App / Portal de Empleados** (`EmployeePortal`) | **Hasta 5 colaboradores** *(Jornada, Tareas, Solicitudes, Entregas base)* | **ILIMITADOS** *(+ Mesas, Visitas, Entregas Pro, traslado entre sedes)* | **ILIMITADOS** *(+ Liquidación Nómina y Comisiones)* |
| **Conversaciones IA WhatsApp / mes** | **400** | **1.200** | **3.500** |
| **Folios DIAN de cortesía / mes** | **30** *(Factus)* | **100** *(Factus)* | **300** *(Factus)* |
| **Setup asistido (Onboarding 72h)** | \$350.000 COP *(Gratis en anual)* | \$550.000 COP *(Gratis en semestral/anual/Fundadores)* | \$950.000 COP *(Gratis en anual)* |

### 1.3. Add-ons y Paquetes de Consumo (Aplicables a cualquier plan)
* **Sede adicional (Multi-Sede Add-on):** **\$99.000 COP/mes** por sede extra (disponible desde Crecimiento/Escala; incluye su propia caja, inventario y stock cruzado).
* **Usuario ERP extra (solo Esencial):** **\$25.000 COP/mes** *(en Crecimiento y Escala los usuarios ERP y de App Empleados son ilimitados)*.
* **Paquetes de Folios DIAN (Factus, vigencia anual):** 300 folios por **\$39.000 COP** · 1.000 folios por **\$89.000 COP** · 3.000 folios por **\$199.000 COP**.
* **Recarga de Conversaciones IA:** +500 conversaciones IA por **\$35.000 COP**.
* **Conector Contable Siigo / Alegra:** **\$49.000 COP/mes** en Esencial/Crecimiento (**Incluido gratis en Escala**).

---

## 2. Matriz Exacta de Módulos, Multi-Sede y Funciones IA por Plan (Feature Gating Técnico)

Esta tabla define qué debe habilitar o bloquear el backend (`clients.plan_tier` + `subscription_plans.features`) y los orquestadores del frontend (`dashboard/src/modulos/orquestador*.tsx`).

### 2.1. Módulos del ERP y Modo Multi-Sede

| Módulo / Capacidad en el Código | Orquestador / Ruta / Servicio | Esencial | Crecimiento ⭐ | Escala |
|---|---|:---:|:---:|:---:|
| **POS, Facturación y Turnos de Caja** | `orquestadorFacturacion`, `orquestadorCaja` | ✅ | ✅ | ✅ |
| **Inventario Base y Catálogo Público / Menú QR** | `orquestadorInventario`, `PublicCatalog` | ✅ | ✅ | ✅ |
| **CRM Básico (Clientes e historial)** | `orquestadorCRM` (fichas base) | ✅ | ✅ | ✅ |
| **Links de Pago Bold en Factura / Caja** | `bold.routes.ts`, `boldService.ts` | ✅ | ✅ | ✅ |
| **Vertical Base según `category`** | Óptica (citas + fórmulas) / Rest. (menú QR + domicilios base) / Comercio | ✅ | ✅ | ✅ |
| **👷 App Empleados Operativa (`EmployeePortal` + `hrAndEmployees`)** | Jornada (`clock-in/out`, almuerzo, auto-cierre), Tareas, Solicitudes (permisos, vacaciones, anticipos), Mesas | ✅ *(Hasta 5 colab.)* | ✅ *(Ilimitados + Visitas)* | ✅ *(Ilimitados)* |
| **🚚 Módulo de Reparto (`linkDomicilios` + `Mis Entregas`)** | Asignación a domiciliario, Google Maps, monto contraentrega (Base) → Cercanía 10 paradas + reasignación + avisos IA (Pro) | ✅ *(Reparto Base)* | ✅ *(Reparto Pro completo)* | ✅ *(Reparto Pro multi-sede)* |
| **🏢 Multi-Sede (Sucursales `parent_client_id`)** | `branchesAndMeta.routes.ts` (`/branches`) | ❌ *(1 sede)* | ✅ *(Hasta 2 sedes)* | ✅ *(3 sedes + Add-on)* |
| **🏢 Stock Inter-Sedes y Traspasos de Inventario** | `/products/cross-branch-stock`, `/inventory/transfer` | ❌ | ✅ | ✅ *(+ `/bulk-transfer` y guías QR)* |
| **🏢 Traslado / Rotación de Empleados entre Sedes** | `/employees/:id/transfer`, `allowed_branches` | ❌ | ✅ | ✅ |
| **🏢 NIT Independiente y Resolución DIAN por Sede** | `has_custom_tax_id`, `custom_tax_id`, prefijos por sede | ❌ | ❌ *(Mismo NIT)* | ✅ |
| **Cartera, Cuotas y Cobro Automático** | `orquestadorCartera`, `billingAndCartera` | ❌ | ✅ | ✅ |
| **Cotizaciones, Kardex / Rotación y Gastos / P&L** | `linkCotizaciones`, `orquestadorFinanzas` (P&L) | ❌ | ✅ | ✅ |
| **Campañas CRM, Marketing y Meta CAPI (`ctwa_clid`)** | `SaaSErpCampaigns`, `marketingBrainService` | ❌ | ✅ | ✅ |
| **Vertical Pro Completa (Elegir 1 en Crecimiento)** | Óptica Pro (Historia clínica + `SaaSErpLabJobs`) / Rest. Pro (KDS + Meseros + Insumos) / Comercio Pro (Variantes + Separados) | ❌ | ✅ *(1 vertical)* | ✅ *(Todas)* |
| **Compras, Órdenes de Compra y Proveedores** | `orquestadorOperaciones` | ❌ | ❌ | ✅ |
| **💰 Nómina Colombia (`payroll-summary`), Comisiones e IA CVs** | Recargos, ARL, parafiscales, provisiones, `parse-cv-batch`, comisiones por vendedor/optómetra | ❌ | ❌ *(o Add-on)* | ✅ |
| **Planeación de Élite (CAPEX/Deuda) + IA AutoFix + Auditoría** | `EnterprisePlanningModule`, `orquestadorSoporteIA`, `SaaSErpAuditLogs` | ❌ | ❌ | ✅ |
| **Conector Contable Siigo / Alegra API** | `siigoService.ts`, `alegraService.ts` | Add-on | Add-on | ✅ |

---

### 2.2. Capacidades de la IA por WhatsApp según Plan (Cliente Final y Modo Dueño)

Este es el argumento clave de ventas: **desde el Plan Esencial, la IA atiende clientes 24/7 y responde preguntas clave al dueño por WhatsApp sin tener que abrir el ERP.**

| Capacidad IA por WhatsApp | Esencial (`400 conv`) | Crecimiento (`1.200 conv`) | Escala (`3.500 conv`) |
|---|:---:|:---:|:---:|
| **Atención Clientes 24/7 (FAQs RAG + Caché Semántica \$0)** | ✅ | ✅ | ✅ |
| **Consulta de inventario, precios y disponibilidad en tienda** (`consultar_inventario`) | ✅ *(1 sede)* | ✅ *(Multi-sede: busca en las 2 sedes)* | ✅ *(Multi-sede global)* |
| **Agendamiento de citas y toma de pedidos** (`agendar_cita`, `crear_pedido` real) | ✅ | ✅ | ✅ |
| **Traspaso Humano Escalonado** (`Human Takeover` + `/in`, `/out`, `/close`) | ✅ | ✅ | ✅ |
| **Generación y envío de Link de Pago Bold en chat** (`generar_link_pago_bold` nueva) | ✅ *(Facturas)* | ✅ *(Facturas + Cuotas Cartera)* | ✅ *(Todas las sedes)* |
| **Lead Scoring + Seguimiento automático cotizaciones + Re-engagement 3/8 meses** | ❌ | ✅ | ✅ |
| **Consultas de domicilio y avisos automáticos (Lab listo / En ruta)** | ❌ | ✅ | ✅ |
| **📱 MODO DUEÑO WA — Consultas sin entrar al ERP (solo lectura):** *"¿Cuántas ventas hice hoy?"*, *"¿Cuánto hay en caja?"*, *"¿Qué stock queda de X?"*, *"¿Qué citas hay hoy?"* | ✅ *(De su sede)* | ✅ *(Por sede o consolidado 2 sedes)* | ✅ *(Consolidado todas las sedes)* |
| **📱 MODO DUEÑO WA — Cartera y Cobranza:** *"¿Quién me debe hoy?"*, *"Mándale link de cobro Bold a [cliente]"* (con confirmación `SÍ/NO`) | ❌ | ✅ | ✅ |
| **📱 MODO DUEÑO WA — Comandos operativos con confirmación `SÍ/NO`:** aprobar transferencias/Bre-B, pausar/ajustar stock rápido | ❌ | ✅ | ✅ |
| **📱 MODO DUEÑO WA — Gerencia Corporativa:** asignar tareas a empleados (`asignar_tarea`), aprobar/rechazar `ai_change_requests`, alerta stock mínimo con borrador WhatsApp a proveedor | ❌ | ❌ | ✅ |

---

## 3. Reglas de Seguridad y Qué NO Se Delega Automáticamente por Chat

El diseño mantiene la separación estricta entre el **Agente de Clientes** y el **Agente Dueño/Admin**, siguiendo el patrón determinista ya probado en `src/services/supportAiService.ts` (`ai_change_requests` → aprobación explícita):

1. **Autonomía total (Cliente Final):** lectura de catálogo/stock de productos activos (sin exponer `cost_price`), consulta de *su propia* cartera/domicilio validando `senderPhone`, agendamiento verificando disponibilidad real, pedidos en estado `pending_payment` / `pending_confirmation`, y generación de links Bold cerrados.
2. **Doble confirmación (`SÍ/NO`) para el Dueño en WhatsApp:** enviar cobros Bold masivos/individuales a clientes, confirmar pagos por transferencia/Bre-B, ajustar stock, asignar tareas y aprobar solicitudes de `ai_change_requests`. Requiere `owner_phone` o `agent_contacts` con `role='admin' AND is_verified=true` y sesión rápida `activeWaSessions` (`auth-fast`).
3. **Prohibido ejecutar directo sin panel / webhook / validación:**
   * **Timbrar Factura Electrónica DIAN (con CUFE) libremente por chat:** irreversible ante la DIAN; solo debe emitirse tras `SALE_APPROVED` de Bold o confirmación en POS.
   * **Anular facturas o cambiar bases de arqueo directo:** obligatorio pasar por `ai_change_requests`.
   * **Enviar o interpretar historia clínica / fórmulas optométricas con IA libre:** Ley 1581 de 2012 (datos sensibles de salud); solo entregar PDF oficial tras validar identidad.
   * **Disparar campañas masivas sin pantalla:** requiere previsualización de costo de plantillas Meta Marketing (~\$44–\$50 COP/msg) y respeto estricto de horarios de la Ley 2300 de 2023 (lunes–viernes 7am–7pm, sábados 8am–3pm, prohibido domingos/festivos).

---

## 4. Diagnóstico del Código Actual (Bugs y Brechas Detectadas para el Chat del VPS)

Hallazgos verificados directamente sobre los archivos del repositorio `Bot multi-tenant-modulado`:

1. **Bug SQL que bloquea el Modo Admin por WhatsApp (`src/core/router.ts`, líneas 68–79 y 130):**
   * La consulta `SELECT name, phone, status FROM agent_contacts WHERE client_id = $1 AND phone = $2 LIMIT 1` **no selecciona `role` ni `is_verified`**, por lo que `agentData.role === 'admin' && agentData.is_verified === true` siempre es `false`.
   * Además, la línea 130 tiene quemado *"de la óptica ${clientConfig.name}"* en el `systemPrompt` admin aunque el negocio sea restaurante o comercio.
2. **Herramientas peligrosas expuestas a clientes finales (`src/agents/base.ts`, líneas 180–236 y `src/services/erpBridgeService.ts`):**
   * `asignar_tarea` usa `if (this.config.activeTools.includes("asignarTarea") || this.config.id !== "admin")` y queda disponible para clientes finales.
   * `reportar_pago` modifica `invoices.balance_due` y `status` directo sin comprobante ni webhook; debe quedar restringida a admin verificado.
   * `consultar_estado_cuenta` y `consultar_domicilio` no validan contra `senderPhone` cuando consulta un cliente final.
3. **Tools incompletas (`src/tools/crearPedido.ts` y `src/tools/agendarCita.ts`):**
   * `crear_pedido` es un stub simulado (solo imprime `console.log`, no recibe `clientId` ni toca BD/KDS).
   * `agendar_cita` no verifica disponibilidad horaria ni bloqueos antes de insertar en `appointments`.
4. **Bold en Frontend, IA y Suscripciones (`src/services/boldService.ts`, `src/routes/bold.routes.ts`, `src/routes/clientsAndAuth.routes.ts`):**
   * El backend de Bold multi-tenant está implementado y firma con `HMAC-SHA256`, pero en `dashboard/src/` no hay pantallas consumiendo `/api/clients/:clientId/bold/*`.
   * No existe aún la herramienta IA para generar/enviar links Bold ni notificación WhatsApp automática tras `SALE_APPROVED`.
   * `processBoldWebhookEvent` no procesa `target_type === 'subscription'` para activar/renovar `clients.plan_tier`, y el antiguo `/api/payments/webhook` (`clientsAndAuth.routes.ts` líneas 3017–3050) sigue sin validación de firma.
   * En `boldService.ts` línea 146, `Number(expirationNs)` supera `Number.MAX_SAFE_INTEGER` (`9.007e15`); requiere prueba real de \$1.000 COP contra Bold junto con la confirmación de si `x-bold-signature` firma con `secretKey` o `identityKey` y qué campo trae el `link_id`.
5. **Feature Gating incompleto (`src/services/electronicInvoiceService.ts`, líneas 65–95 y `dashboard/src/modulos/orquestador*.tsx`):**
   * `checkElectronicInvoicePermission` solo revisa `plan_tier` para facturación electrónica y, si es `'pro'` o `'enterprise'`, devuelve `limit: 999999` (ilimitado) — **debe cambiarse** para respetar el cupo incluido (30 / 100 / 300) + bolsas recargables Factus.
   * Los orquestadores de módulos (`orquestadorCaja`, `orquestadorCartera`, `orquestadorDomicilios`, `orquestadorInventario`, `orquestadorFacturacion`, etc.) tienen comentarios placeholder, pero aún no aplican restricciones reales de plan.
   * Falta el contador mensual reseteable de conversaciones IA por tenant y el límite de sedes activas según plan (1 / 2 / 3 + add-ons).
6. **Personal, Usuarios y Nómina (`src/routes/hrAndEmployees.routes.ts`, `SaaSErpUsers.tsx`, `EmployeePortal.tsx`):**
   * En `hrAndEmployees.routes.ts` línea 1236, la exoneración del art. 114-1 E.T. está quemada como `basicSalary < 14000000` (en 2026 con SMLMV de \$1.750.905, 10 SMLMV son **\$17.509.050 COP**). Debe parametrizarse por año/SMLMV.
   * Hay que asegurar que `orquestadorEmpleados` y `orquestadorDomicilios` distingan entre **operación diaria** (turnos, tareas, solicitudes, reparto base/pro — habilitada desde Esencial/Crecimiento) y **liquidación financiera de nómina/comisiones** (restringida a Escala), y validar el aislamiento entre `tenant-users` (panel ERP) y `employees` (`EmployeePortal`).

---

## 5. Preguntas Exactas para el Chat del VPS

1. **Bugs en `router.ts` y `base.ts`:** ¿Confirmas si en el VPS persiste el `SELECT` sin `role, is_verified` en `src/core/router.ts`, si `/api/auth/verify-whatsapp-admin` opera bien en producción, y cómo blindamos `asignar_tarea`, `reportar_pago`, `consultar_estado_cuenta` y `consultar_domicilio` para que un cliente final nunca acceda a funciones internas ni datos ajenos?
2. **`crear_pedido` y `agendar_cita`:** ¿En el VPS existe otro flujo real de pedidos por WhatsApp o hay que reemplazar el stub de `src/tools/crearPedido.ts` y añadir validación de agenda a `src/tools/agendarCita.ts`?
3. **Bold en Frontend, IA y Suscripciones:** ¿La UI de configuración/links Bold vive en otra rama/servidor o falta crearla? ¿Ya se probó en vivo un link real de \$1.000 COP contra `integrations.api.bold.co` verificando `expiration_date`, `x-bold-signature` (`secretKey` vs `identityKey`) y campo del ID del link? ¿Cómo conectamos `generar_link_pago_bold` a la IA y `target_type: 'subscription'` al webhook (retirando el viejo `/api/payments/webhook`)?
4. **Modo Dueño por WhatsApp desde el Plan Esencial:** Queremos que el dueño pueda preguntar por WhatsApp *"¿cuántas ventas hice hoy?"*, *"¿cómo va la caja?"*, *"¿qué stock queda?"* y *"¿qué citas tengo hoy?"* desde el plan Esencial, y ampliar a multi-sede, cartera, cobros Bold y aprobación de `ai_change_requests` en Crecimiento/Escala. ¿Cuál es la arquitectura recomendada para implementar esas consultas seguras sobre `invoices`, `cash_shifts` y `products`?
5. **Feature Gating de Planes, Usuarios Ilimitados, Personal y Reparto:** Tomando la tabla de la **Sección 2** (`Esencial`: 1 sede, 3 usuarios ERP + Contador + 5 en App Empleados, Reparto Base, 400 conv IA, 30 folios DIAN; `Crecimiento`: 2 sedes Multi-Sede, **Usuarios ERP y App Empleados ILIMITADOS**, Reparto Pro, 1.200 conv IA, 100 folios DIAN; `Escala`: 3 sedes con NIT indep., Nómina/Comisiones, Compras, 3.500 conv IA, 300 folios DIAN), ¿cómo centralizamos el middleware de permisos por `plan_tier` + `features` JSONB separando `tenant-users` de `employees` (`EmployeePortal.tsx`), separando la capa operativa de personal/reparto de la liquidación de nómina (`payroll-summary`, corrigiendo `14000000` por `10 * SMLMV`), y quitando el `limit: 999999` de `electronicInvoiceService.ts`?
6. **Multi-Sede pendiente (`PLAN_OFICIAL_SEDES_NIT_INDEPENDIENTE_Y_ROTACION_PERSONAL.md`):** Del módulo Multi-Sede, ¿qué ya está desplegado en el VPS (`/branches`, `cross-branch-stock`, `/inventory/transfer`, `/employees/:id/transfer`) y qué falta de la Fase Siguiente (`has_custom_tax_id`, `allowed_branches`, Store Switcher en Topbar y aislamiento por NIT)?
7. **Meta CAPI (`ctwa_clid`), Ley 2300 y `whatsapp-web.js`:** ¿Se está capturando ya `msg.referral?.ctwa_clid` en `metaWhatsAppService.ts` para enviar `Purchase` a Meta CAPI? ¿Hay bloqueo horario estricto de Ley 2300 en `scheduler.ts`/`marketingService.ts`? ¿Y confirmas que `whatsapp-web.js` nunca se dispara como fallback en cuentas Cloud API?
