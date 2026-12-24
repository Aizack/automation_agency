# 🧭 Pendiente Oficial: Modo Recorrido (`Demo Space` Interactivo de Onboarding)

> [!IMPORTANT]
> **Estado:** `PENDIENTE — NO IMPLEMENTAR TODAVÍA`  
> Documentado por solicitud explícita del propietario (`2026-12-17`) para mantenerlo en la hoja de ruta oficial y ejecutar primero las verificaciones técnicas y de producto previas antes de escribir código.

---

## 1. Objetivo y Experiencia Deseada

Crear un **Modo Recorrido / Demo Space** diseñado para **usuarios que ingresan por primera vez** a Frant ERP (o que quieran aprender a usar la plataforma desde cero sin miedo a dañar su operación real):

1. **Disparador de Primera Entrada + Pestaña Dedicada:**
   - Al entrar por primera vez (o al abrirlo desde un acceso rápido en el panel), el sistema redirige al usuario a una **pestaña / espacio dedicado de Recorrido (`Demo Space`)** (con opción visible de omitir e ir directo al negocio, o retomarlo cuando quiera).
2. **Menú Lateral por Temas / Módulos:**
   - Un **menú lateral temático** dentro del Demo Space lista todos los módulos clave del sistema según el negocio.
3. **Guía Práctica Función por Función y Acción por Acción:**
   - Cada tema del menú lateral enseña de forma clara, visual e interactiva **cada función y cada acción** disponible dentro de ese módulo:
     - *Para qué sirve* y *cuándo usarla* en la operación diaria.
     - *Paso a paso exacto* de los botones/formularios y qué efecto produce (ej. descuento de inventario, cuadre de arqueo de caja, asiento contable, envío por WhatsApp/Gmail, emisión DIAN).
     - *Simulación / demostración guiada segura* dentro del Demo Space para practicar acciones sin riesgo.

---

## 2. Verificaciones Obligatorias ANTES de Implementar

Antes de construir el Demo Space, debemos cerciorarnos de los siguientes puntos críticos:

1. **Auditoría Final de Módulos Estables y Cerrados:**
   - Confirmar módulo por módulo que la UI, flujos y botones actuales son definitivos (POS/Facturación `FV`, Arqueo de Caja + Consignaciones a banco `treasury_transfers`, Gastos con adjunto/PUC, Documentos Soporte `CUDS`, Contabilidad/Exógena, Nómina `CUNE`, Inventario/Laboratorios, CRM/Citas/Fórmulas, Cartera/Links Bold, Reparto/Domicilios, Planeación/IA CFO, Marketing Meta Ads, App Empleados y Bot WhatsApp/Modo Dueño).
   - Evitar documentar o enseñar pantallas que vayan a cambiar en las siguientes fases (por ejemplo, si Contabilidad Fases 2–4 o botones Bold UI sufren ajustes finales).

2. **Aislamiento Total de Datos y Costos (`Zero Side-Effects`):**
   - Garantizar que las acciones practicadas dentro del `Demo Space`:
     - **Nunca** inserten facturas, gastos, movimientos de stock ni asientos contables en las tablas productivas del cliente (`invoices`, `cash_shifts`, `products`, `accounting_entries`, etc.).
     - **Nunca** consuman folios reales de Factus (`FE/CUDS/CUNE`) ni disparen mensajes reales a clientes finales por WhatsApp/Gmail ni consuman cuota paga de Gemini/IA.
   - Definir estrategia de aislamiento: simulación local en memoria con datos ficticios realistas por vertical (cero impacto en BD/APIs) vs. entorno Sandbox aislado y reiniciable.

3. **Segmentación por Vertical, Rol y Plan (v3.1):**
   - **Por vertical (`clients.category`):** mostrar los temas que realmente aplican al negocio (`optica` ve Fórmulas y Laboratorios; `restaurante` ve Comandas/KDS/Mesas; `general` ve catálogo general sin módulos clínicos ni cocina).
   - **Por rol de usuario:** adaptar el recorrido si quien entra por primera vez es `admin` (dueño), `vendedor`/`cajero`, `contabilidad` (Contador Gratis) o colaborador operativo.
   - **Por plan (`esencial` / `crecimiento` / `escala`):** etiquetar con claridad qué capacidades vienen incluidas en su plan y cuáles hacen parte de planes superiores (sirviendo además como vitrina orgánica de upgrade sin confundir al usuario).

4. **Persistencia de Onboarding y Navegación Segura:**
   - Definir el campo persistente en backend (`has_seen_demo_space` / `onboarding_tour_completed_at` en `users` o `clients`) para redirigir únicamente en el **primer ingreso real** y nunca molestar en sesiones posteriores.
   - Incluir botón permanente **"Modo Recorrido / Aprender a usar Frant"** para que dueño o nuevos empleados puedan volver a abrir la pestaña cuando contraten personal nuevo.

5. **Arquitectura Modular Nivel 3 + Responsive Móvil:**
   - Construir siguiendo `.agents/rules/erp_modular_architecture.md`: carpeta dedicada `dashboard/src/modulos/ModoRecorrido/` + `orquestadorRecorrido.tsx` (sin inflar `components/` heredados) y experiencia táctil cómoda si el usuario ingresa desde celular.

---

## 3. Borrador Inicial de Temas para el Menú Lateral

*(Sujeto a confirmación tras validar el estado final de cada módulo antes de iniciar desarrollo)*

1. **Bienvenida y Primeros Pasos:** Configurar tienda, logo, régimen tributario, cuentas bancarias, impresión térmica y usuarios/roles.
2. **Punto de Venta (POS) y Facturación Electrónica DIAN:** Venta contado/crédito, Consumidor Final (`222222222222`), envío por WhatsApp/Gmail y notas crédito.
3. **Arqueo de Caja, Consignaciones y Tesorería:** Apertura/cierre de turno, registro de consignaciones al banco (`Caja -> Banco` sin inflar gastos) y cuadre diario.
4. **Gastos y Documentos Soporte (`CUDS`):** Gastos fijos vs. ocasionales, carga de foto comprobante, honorarios/consultas y documento soporte a no obligados a facturar.
5. **Inventario, Proveedores y Órdenes de Compra:** Catálogo masivo Excel/CSV, traslado entre sedes, alertas de stock mínimo y recepción de compras.
6. **CRM, Agenda, Vertical (Óptica / Restaurante) y Domicilios:** Citas, historias clínicas/órdenes de laboratorio (o KDS restaurante) y rutas de reparto.
7. **Cartera, Cobros Bold y Finanzas / Planeación:** Seguimiento de cuotas, links de pago PSE/Nequi/Bre-B, Estado de Resultados, PUC/Exógena, Nómina e IA CFO.
8. **Bot WhatsApp, IA Híbrida y Modo Dueño:** Qué responde el bot automático vs. Gemini, cómo consultar ventas/caja por WhatsApp y aprobar solicitudes IA (`SÍ/NO`).
