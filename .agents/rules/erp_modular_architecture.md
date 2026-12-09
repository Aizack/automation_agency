# Reglas Obligatorias de Arquitectura Modular Nivel 3 y Despliegue Seguro (Frant ERP)

Estas reglas aplican de forma **inflexible** a cualquier cambio futuro en este repositorio (`Bot multi-tenant-modulado`, rama `feature/responsive-astryx-modulado`).

## 1. Arquitectura Modular Nivel 3 (Obligatoria)
- Todo código de frontend de módulos ERP DEBE vivir exclusivamente dentro de `dashboard/src/modulos/<Modulo>/` respetando su estructura interna:
  - `types/` (contratos TypeScript)
  - `functions/` (llamadas API, calculadoras, helpers)
  - `modals/` (modales propios del módulo)
  - `widgets/` (bloques compactos reutilizables)
  - `verticals/` (variantes aisladas por vertical de negocio)
  - `link<Modulo>.tsx` (componente principal del módulo)
  - `orquestador<Modulo>.tsx` (puerta de entrada Nivel 2)
- **PROHIBIDO** agregar lógica de negocio o UI nueva dentro de los puentes legados `dashboard/src/components/SaaSErp*.tsx` (deben mantenerse como wrappers mínimos).

## 2. Regla de Cero Duplicación de Formularios y Modales
- Antes de crear cualquier formulario, modal o lógica en el Cockpit (`Mostrador 360°`) o en cualquier otra vista, se DEBE escanear `dashboard/src/modulos/` para identificar el modal/componente ya existente.
- **PROHIBIDO** crear versiones recortadas o copiadas de formularios existentes (Facturación, Clientes/CRM, Apertura/Cierre de Caja, Gastos, Cartera, Fórmulas, Domicilios).
- Todo flujo invocado desde el Cockpit DEBE reutilizar el componente real existente (vía `modalOnlyMode` o componente compartido) abriéndose como popup encima del Cockpit sin sacar al usuario de su pantalla.

## 3. Aislamiento Estricto por Vertical
- Nunca mezclar campos ni lógica de **Óptica** (fórmulas, lentes, laboratorio) con **Restaurante** (mesas, KDS, propinas) o **Retail/Comercio**. Usar siempre `resolveStoreVertical` o el enrutamiento vertical correspondiente.

## 4. Reglas Operativas Multi-Sede y Datos Reales
- **Domiciliarios:** Son flota multi-sede compartida entre matriz y sucursales (`clients.parent_client_id`); solo se listan empleados **activos** con rol de entrega.
- **Asistencia/Turnos gerenciales:** Consultan empleados activos de todas las sedes hermanas del grupo empresarial.
- **Estado de entregas:** Usar siempre `delivery_status` (nunca `status` de la factura) para contar o filtrar domicilios pendientes.
- **Buscadores de clientes/cartera:** Siempre tolerantes a tildes, mayúsculas y puntuación (`matchesFuzzyTokens`).

## 5. Flujo Obligatorio de Cambio, Respaldo y Despliegue al VPS
1. **Respaldo Git antes/después de cambios:** Todo cambio verificado se commitea en `feature/responsive-astryx-modulado` con mensaje claro.
2. **Verificación local obligatoria:** Ejecutar `npx tsc --noEmit` (si se tocó backend) y `npm run build` en `dashboard/` con **0 errores**.
3. **Actualizar grafo:** Ejecutar `python -m graphify update .` tras modificar código.
4. **Despliegue quirúrgico automático al VPS (`209.145.50.230`):**
   - Subir **únicamente** los archivos activos cambiados (`src/server.ts` solo si cambió, `dashboard/dist/index.html`, y los 2 archivos activos `index-*.js` / `index-*.css`). Limpiar hashes viejos en `dist/assets/`.
   - **PROHIBIDO** tocar, migrar destructivamente o borrar datos de la base de datos en el VPS.
   - **PROHIBIDO** sobrescribir o borrar `FrantPrintAgent.exe` en el VPS (`03b60663275cf2df1382f9cebce6e0c911f35102118fafa439d50dbb3e81e833`, v1.1.0 Nuitka Ed25519 + calibración +1mm top).
   - **Verificación real:** Para validar binarios o estado en producción, verificar directamente en el VPS (hash SHA-256, `pm2 list`), nunca asumir comparando solo carpetas locales.
