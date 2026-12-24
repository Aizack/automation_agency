---
trigger: always_on
description: Reglas inflexibles de arquitectura modular Frontend Nivel 3, Backend delgado en routes->services, anti-duplicación y verificación CI en Frant ERP.
---

# Reglas Obligatorias de Arquitectura Modular Nivel 3 y Despliegue Seguro (Frant ERP)

Estas reglas aplican de forma **inflexible** desde el minuto 1 a cualquier cambio en este repositorio (`Bot multi-tenant-modulado`, rama `feature/responsive-astryx-modulado`).

## 0. Checklist Pre-Edición Obligatorio (Antes de escribir una sola línea)
1. **Repositorio correcto:** Confirmar que estás editando dentro de `d:\Archivos\proyectos\Agencia Automatización\Bot multi-tenant-modulado` (NUNCA en `Bot multi-tenant-exp`).
2. **Escanear antes de escribir:**
   - **Frontend:** Revisar primero `dashboard/src/modulos/<Modulo>/` y `dashboard/src/utils/` (`api.ts`, `dateTime.ts`, `exportUtils.ts`, `roleAccess.ts`, `subscriptionAccess.ts`) para reutilizar helpers, tipos o modales existentes.
   - **Backend:** Revisar `src/services/*Service.ts` y `src/config/*` antes de agregar lógica en rutas.
3. **Regla Anti-Monolito:** No inflar archivos existentes con lógica inline nueva. Si un bloque de negocio/HTML/DIAN/pasarela/PDF o un subcomponente supera ~60–100 líneas o es reutilizable, extraerlo desde el primer momento a un servicio dedicado o submódulo (`types/`, `functions/`, `modals/`, `components/`).

## 1. Arquitectura Modular Frontend Nivel 3 (Obligatoria)
- Todo código de frontend de módulos ERP DEBE vivir dentro de `dashboard/src/modulos/<Modulo>/` respetando su estructura interna:
  - `types/` (contratos TypeScript)
  - `functions/` (llamadas API, calculadoras, helpers)
  - `modals/` (modales propios del módulo)
  - `widgets/` (bloques compactos reutilizables)
  - `components/` (subvistas o pestañas internas)
  - `verticals/` (variantes aisladas por vertical de negocio)
  - `link<Modulo>.tsx` (componente principal del módulo)
- La puerta de entrada Nivel 2 de cada módulo vive en `dashboard/src/modulos/orquestador<Modulo>.tsx` (y `mainOrquestador.tsx`).
- **PROHIBIDO** agregar lógica de negocio o UI nueva dentro de los puentes legados `dashboard/src/components/SaaSErp*.tsx` (deben mantenerse como wrappers mínimos y cualquier archivo legado pendiente de migrar tiene su tamaño congelado).
- Usar siempre `authFetch as fetch` (`dashboard/src/utils/api.ts`), fechas locales `America/Bogota` (`dashboard/src/utils/dateTime.ts`), exportaciones en `exportUtils.ts`, RBAC centralizado en `roleAccess.ts` y feature gating en `subscriptionAccess.ts`.

## 2. Backend Modular Obligatorio (`routes` delgados → `services`)
- Todo endpoint HTTP va en el módulo temático correspondiente de `src/routes/*.routes.ts`, protegido con `authenticateToken` y `authorizeClientAccess`, y registrando mutaciones críticas con `logReqAudit` (`src/services/auditService.ts`).
- **Rutas delgadas:** Los archivos `src/routes/*.routes.ts` deben comportarse únicamente como adaptadores HTTP (parseo de entrada, validación de permisos/roles, llamada al servicio y respuesta HTTP).
- **PROHIBIDO** incrustar dentro de un archivo `.routes.ts`:
  - Construcción de plantillas HTML/Email (usar servicios dedicados como `src/services/invoiceEmailDispatchService.ts`).
  - Payloads extensos de integración externa (Factus DIAN, Davipay/ePayco, Bold, Siigo/Alegra, Meta Cloud API) — usar servicios dedicados (ej. `supportDocumentService.ts`, `factusService.ts`, `subscriptionGatewayService.ts`).
  - Reglas contables, nómina o cálculos complejos multi-tabla inline (delegar a `accountingService.ts`, `accountingAutomationService.ts`, `invoiceLifecycleService.ts`, `cashShiftSummaryService.ts`, `financialPlanningService.ts`).
- Todas las migraciones en `src/database/initDb.ts` deben ser **100% no destructivas** (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`).

## 3. Regla de Cero Duplicación de Formularios y Modales
- Antes de crear cualquier formulario, modal o lógica en el Cockpit (`Mostrador 360°`) o en cualquier otra vista (como Cotizaciones, Cartera o Pos), se DEBE escanear `dashboard/src/modulos/` para reutilizar el componente/modal ya existente.
- **PROHIBIDO** crear versiones recortadas o copiadas de formularios existentes (Facturación, Lentes/Óptica, Clientes/CRM, Apertura/Cierre de Caja, Gastos, Cartera, Fórmulas, Domicilios).
- Todo flujo invocado desde el Cockpit DEBE reutilizar el componente real existente (vía `modalOnlyMode` o componente compartido) abriéndose como popup encima del Cockpit sin sacar al usuario de su pantalla.

## 4. Aislamiento Estricto por Vertical
- Nunca mezclar campos ni lógica de **Óptica** (fórmulas, lentes, laboratorio) con **Restaurante** (mesas, KDS, propinas) o **Retail/Comercio**. Usar siempre `resolveStoreVertical` o el enrutamiento vertical correspondiente.

## 5. Reglas Operativas Multi-Sede y Datos Reales
- **Domiciliarios:** Son flota multi-sede compartida entre matriz y sucursales (`clients.parent_client_id`); solo se listan empleados **activos** con rol de entrega.
- **Asistencia/Turnos gerenciales:** Consultan empleados activos de todas las sedes hermanas del grupo empresarial.
- **Estado de entregas:** Usar siempre `delivery_status` (nunca `status` de la factura) para contar o filtrar domicilios pendientes.
- **Buscadores de clientes/cartera:** Siempre tolerantes a tildes, mayúsculas y puntuación (`matchesFuzzyTokens`).

## 6. Flujo Obligatorio de Verificación Local, Grafo y Despliegue al VPS
1. **Respaldo Git antes/después de cambios:** Confirmar rama `feature/responsive-astryx-modulado`, commits atómicos sin secretos (`Api Key.txt` / `.env` nunca se suben).
2. **Verificación local obligatoria y bucle automático:**
   - `.agents/hooks.json` (`Stop` -> `scripts/modular-stop-hook.mjs`) valida `check:modular` automáticamente sin gasto de tokens cuando cumple (máximo 1 reintento si falla).
   - `npx tsc --noEmit` (en raíz -> 0 errores)
   - `npm run lint --prefix dashboard` (0 errores)
   - `npm run build --prefix dashboard` (vite build limpio)
   - `npm run check:modular` (guardrail automático de modularización en 0 fallos; también exigido por `scripts/deploy.ps1`)
3. **Actualizar grafo:** Ejecutar `python -m graphify update .` tras modificar código.
4. **Despliegue quirúrgico automático al VPS (`209.145.50.230`):**
   - **Nunca** subir cambios WIP locales sin orden explícita del usuario.
   - **Nunca** desplegar desde `Bot multi-tenant-exp`.
   - **Nunca** compilar frontend en el VPS. Compilar en local y ejecutar `scripts/deploy.ps1` desde `Bot multi-tenant-modulado`.
   - **Verificación real:** Para validar binarios o estado en producción, verificar directamente en el VPS (`pm2 list`, hash SHA-256), nunca asumir comparando solo carpetas locales.
