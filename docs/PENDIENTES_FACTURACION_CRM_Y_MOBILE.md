# 📋 Pendientes Técnicos: Facturación / CRM (Menores y Acudientes) + ERP Móvil

> **Estado:** `PENDIENTE — DOCUMENTADO PARA IMPLEMENTACIÓN PRIORIZADA`  
> Registrado el `2026-12-21` tras validación de la operación real en sedes de óptica.

---

## 1. Vínculo Acudiente ↔ Menor / Paciente Beneficiario (CRM + Facturación + DIAN)

### Contexto y necesidad
Cuando se atiende un menor de edad (o un familiar dependiente) en óptica:
- La **historia clínica y fórmula (`formulas` / `patient_clinical_records`)** debe quedar a nombre del **paciente real (menor)** con su documento (`TI` o `RC`).
- La **factura electrónica DIAN, cartera y cobros por WhatsApp** deben emitirse a nombre del **Acudiente / Titular Pagador (`CC` / `NIT`)**, evitando emitir como `Consumidor Final` por desconocimiento o mezclar fichas.
- Si luego buscan por el **niño** en CRM o Facturación, el sistema debe mostrar la(s) factura(s) emitidas a nombre de su acudiente por ese paciente, y enviar la orden de laboratorio (`lab_jobs`) amarrada a la fórmula del niño (no a la del padre).

### Alcance técnico acordado (100% no destructivo)
1. **Base de datos (`src/database/initDb.ts`):**
   - `crm_customers`: agregar `guardian_customer_id UUID REFERENCES crm_customers(id) ON DELETE SET NULL`, `relationship_to_guardian VARCHAR(40)` y validar anti-ciclo (`guardian_customer_id != id`).
   - `invoices`: agregar `patient_customer_id UUID REFERENCES crm_customers(id) ON DELETE SET NULL` (solo informativo/clínico interno; los campos fiscales y contables siguen 100% al titular pagador `crm_customer_id`).
2. **Backend (`src/routes/crmMarketingAndAi.routes.ts` y `src/routes/billingAndCartera.routes.ts`):**
   - Soportar `guardian_customer_id` y `relationship_to_guardian` en `GET/POST/PUT /crm-customers`, devolviendo también dependientes asociados.
   - En `GET /invoices`: incluir `patient_customer_id`, `patient_name` y `patient_document_number` vía `LEFT JOIN crm_customers pat`.
   - En `POST /invoices`: aceptar `patientCustomerId` y usarlo como prioridad para resolver `formulas` y crear `lab_jobs.customer_id` cuando haya venta de lentes.
3. **Tipos de documento DIAN y Cumplimiento Ley 1581 (Art. 7):**
   - Agregar **`RC` (Registro Civil — código DIAN `11`)** además de **`TI` (`12`)** en `CreateInvoiceModal.tsx`, `QuickCustomerModal.tsx` y `alegraService.ts`.
   - Corregir `src/services/electronicInvoiceService.ts` (donde hoy Factus mapea únicamente `'NIT' ? '6' : '3'`) para mapear correctamente los IDs de catálogo Factus para `CC`, `NIT`, `TI`, `RC`, `CE`, `PP`.
   - En menores (`TI`/`RC` o vinculados a acudiente), heredar teléfono/correo del acudiente para avisos de laboratorio/citas y marcar por defecto `marketing_unsubscribed = TRUE` salvo autorización del representante legal (Ley 1581 de 2012 Art. 7 / Decreto 1074 de 2015).
4. **Frontend modular (`dashboard/src/modulos/CRM/` y `dashboard/src/modulos/Facturacion/`):**
   - En `CreateInvoiceModal.tsx` Paso 1: si seleccionan un cliente con `guardian_customer_id`, mostrar aviso con 1 clic para asignar al **Acudiente** como titular fiscal de la factura y dejar al **Menor** como `patient_customer_id`.
   - En `linkCRM.tsx`: mostrar en el acordeón de Facturación del menor tanto las facturas con `patient_customer_id = niño.id` (indicando *"Facturada a acudiente: ..."*) como enlace directo a la ficha del acudiente (y en el acudiente, lista de beneficiarios).
   - En el buscador de `linkFacturacion.tsx`: permitir encontrar la factura escribiendo el nombre o documento del **paciente/menor** y mostrar badge `Paciente: [Nombre]`.

---

## 2. Acceso Operativo ERP en Celular (`< 768px`) para Empleados con Permisos (`MobileRoleRouter`)

### Causa raíz verificada (2026-12-21)
- En **Sep 11, 2026** (commit `48fc67c`), `ClientDashboard.tsx` (`window.innerWidth < 768`) cargaba `FrantErpMobileView.tsx` (que aún existe en `dashboard/src/components/FrantErpMobileView.tsx` sin conectarse), con pestañas móviles de **Facturación, Inventario, Cartera, Arqueo de Caja, CRM y Registro de Gastos**.
- En **Nov 14, 2026** (commit `b53f5fc`) se desconectó `FrantErpMobileView` para pasar a `MobileRoleRouter.tsx` (Astryx Field Ops).
- En **Dic 5, 2026** (commit `5a2bdfe`), el mockup `dashboard/public/proposals/propuesta_mobile_fieldops_admin_superadmin.html` **sí incluía** `+ Nueva Venta (Facturar / POS)`, `+ Gasto`, `Arqueo Caja`, `Laboratorio`, `Agenda`, `Clientes CRM & Fórmulas` y `Stock / Escáner`, pero varios quedaron solo en la maqueta HTML (`showAdminToast(...)`) y no se cablearon aún en `MobileAdminView.tsx`.
- Además, `MobileRoleRouter.tsx` enruta a **toda sesión de empleado** (`isEmployeeSession`) que no sea `mesero` ni `domiciliario` directo hacia `MobileEmployeePortal.tsx` (solo Turnos, Tareas y Trámites RRHH), **sin verificar `allowed_modules` ni `hasPermission`**, dejando por fuera de Facturación/Inventario/CRM en celular a empleados administrativos/recepción como `SHAYRA RAMIREZ` (`recepcion` con 11 módulos activos en BD).

### Pendiente a definir e implementar -> **IMPLEMENTADO EN LOCAL (`2026-12-21`, pendiente despliegue a VPS)**
- Creado catálogo por permisos [`mobileErpModules.ts`](../dashboard/src/mobile/utils/mobileErpModules.ts) y espacio modular [`MobileErpWorkspace.tsx`](../dashboard/src/mobile/components/MobileErpWorkspace.tsx) que conectan los Orquestadores Nivel 2 (`Facturación`, `Inventario`, `CRM`, `Cotizaciones`, `Cartera`, `Arqueo de Caja`, `Registro de Gastos`, `Agenda`, `Fórmulas`, `Laboratorio`, `Domicilios`, `Contabilidad`, `Docs. Soporte` y `Equipo`) dentro de `FieldOpsShell`.
- Conectados en [`MobileRoleRouter.tsx`](../dashboard/src/mobile/router/MobileRoleRouter.tsx), [`MobileEmployeePortal.tsx`](../dashboard/src/mobile/views/employee/MobileEmployeePortal.tsx) (accesos directos y dock para empleados con permisos ERP como `recepcion`) y [`MobileAdminView.tsx`](../dashboard/src/mobile/views/admin/MobileAdminView.tsx) (botones `+ Nueva Venta`, `Gastos`, `Caja`, `CRM` y catálogo completo en `Más`).
