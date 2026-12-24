# AGENTS.md — Estándar Obligatorio de Ingeniería y Modularización (Frant ERP)

Este archivo aplica automáticamente a todo trabajo dentro de `d:\Archivos\proyectos\Agencia Automatización\Bot multi-tenant-modulado` (rama `feature/responsive-astryx-modulado`).

## 1. Checklist Pre-Edición (Obligatorio desde el minuto 1)
1. Verifica que trabajas en `Bot multi-tenant-modulado`, nunca en `Bot multi-tenant-exp`.
2. Antes de crear componentes o helpers:
   - Escanea `dashboard/src/modulos/<Modulo>/` (incluidos `types/`, `functions/`, `modals/`, `widgets/`, `components/`, `verticals/`) y `dashboard/src/utils/` (`api.ts`, `dateTime.ts`, `exportUtils.ts`, `roleAccess.ts`, `subscriptionAccess.ts`).
   - Revisa `src/services/*Service.ts` y `src/config/*` en el backend.
3. Si ya existe un componente/modal (Facturación, Lentes/Óptica, Cartera, Gastos, CRM, Turnos de Caja), **reutilízalo**; está prohibido duplicar o crear versiones recortadas.

## 2. Arquitectura Modular Frontend (Nivel 3) y Backend Delgado
- **Frontend (`dashboard/src/modulos/`):** Toda UI/lógica nueva vive en `modulos/<Modulo>/` + `modulos/orquestador<Modulo>.tsx`. Prohibido agregar lógica nueva a los wrappers `dashboard/src/components/SaaSErp*.tsx`.
- **Backend (`src/routes/*.routes.ts` → `src/services/*Service.ts`):** Los routers en `src/routes/*.routes.ts` son adaptadores HTTP delgados (`authenticateToken`, `authorizeClientAccess`, `logReqAudit`). Cualquier HTML de correo, payload DIAN/pasarela, lógica contable/nómina o transacción multi-paso debe vivir en `src/services/`.
- **Migraciones (`src/database/initDb.ts`):** Siempre 100% no destructivas (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`).
- **Aislamiento por vertical y multi-sede:** Usar `resolveStoreVertical` para Óptica vs Restaurante vs Retail y considerar `parent_client_id` / `has_custom_tax_id` en sedes hermanas.
- **Seguridad de secretos:** Nunca imprimir ni commitear `Api Key.txt` o `.env`.

## 3. Verificación Local y Guardia Modular Automática
- **Bucle determinista automático:** [.agents/hooks.json](.agents/hooks.json) ejecuta `scripts/modular-stop-hook.mjs` al cerrar respuesta (`Stop`) usando `npm run check:modular` sin consumo extra de tokens cuando pasa (tope 1 reintento si falla), y `scripts/deploy.ps1` exige `npm run check:modular` en `[0/4]`.
- Antes de entregar cambios de código, ejecutar y reportar salida real de:
  1. `npx tsc --noEmit`
  2. `npm run lint --prefix dashboard`
  3. `npm run build --prefix dashboard`
  4. `npm run check:modular`
  5. `python -m graphify update .`

## 4. Despliegue Seguro al VPS (`209.145.50.230`)
- Prohibido compilar en el VPS. Compilar en local y desplegar solo con autorización explícita usando `scripts/deploy.ps1`, protegiendo `/app/agency-bot/dashboard/dist/FrantPrintAgent.exe`.
