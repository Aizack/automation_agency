# Contexto Maestro: Estrategia Comercial Frant ERP

> Documento de transferencia fiel de la conversación **"estrategia comercial frant"** (`998301f7-0d5f-4dce-be2e-ce666f00991e`, nov 2026) y del estado actual de `IA_Marketing_Digital` al 9 de diciembre de 2026.

---

## 1. Posicionamiento Central (Regla Inflexible)
* **Frant ERP NO se vende como software contable** (para evitar guerra de precios con Siigo / Alegra / World Office).
* **Se vende como:** **Asistente Operativo y Cobrador Digital 24/7 en WhatsApp** conectado al inventario real y al punto de venta, que convive con el contador actual de la empresa (a fin de mes se exporta para Siigo/contabilidad en 2 clics).
* **Gancho principal:** La Inteligencia Artificial atendiendo WhatsApp + POS integrado sin depender de software de terceros.

---

## 2. Arquitectura Comercial Híbrida (3 Niveles × Vertical + Multi-Sede)
* **Regla de oro:** Todo lo que la IA necesita para operar (inventario básico, POS, clientes, catálogo) **va en el Plan Esencial**, incluyendo **Modo Dueño básico por WhatsApp** (*"¿cuántas ventas hice hoy?"*, estado de caja, stock, citas). Cada vertical recibe en su base el módulo sin el cual su negocio no funciona:
  * **Esencial (\$149.000 COP/mes | ~USD 42; Anual \$119.000/mes):** 1 sede · **3 usuarios ERP + 1 Contador gratis + hasta 5 colaboradores en App Empleados** (turnos, tareas, solicitudes permisos/vacaciones/adelantos) · Reparto Base · 400 conv IA/mes · 30 folios DIAN cortesía Factus · POS + turnos caja + inventario básico + links Bold + IA clientes 24/7 + Modo Dueño básico por WhatsApp (*"¿cuántas ventas hice hoy?"*, caja, stock, citas).
  * **Crecimiento ⭐ (\$299.000 COP/mes | ~USD 85; Anual \$239.000/mes):** **Multi-Sede hasta 2 sedes** (stock inter-sedes, traspasos de inventario, rotación de personal) · **Usuarios ERP y App Empleados ILIMITADOS** · **Reparto Pro completo** (rutas por cercanía en lotes de 10, Google Maps, avisos IA) · 1.200 conv IA/mes · 100 folios DIAN cortesía · Cartera IA + links Bold por cuota + Cotizaciones + Campañas/Meta CAPI + **1 Vertical Pro completa** + Modo Dueño Pro WA.
  * **Escala (\$599.000 COP/mes | ~USD 171; Anual \$479.000/mes):** **Multi-Sede hasta 3 sedes** (con NIT independiente y resoluciones DIAN por sede, Add-on \$99k/sede extra) · **Usuarios ERP y App Empleados ILIMITADOS** · 3.500 conv IA/mes · 300 folios DIAN cortesía · Todas las verticales + Compras/Proveedores + **Liquidación Nómina Colombia (`payroll-summary`) + Comisiones** + Planeación Élite + IA AutoFix + Auditoría + Conector Siigo/Alegra incluido.
* **Oferta Fundadores (15–20 cupos por ciudad):** **\$239.000 COP/mes** (Plan Crecimiento congelado 12 meses pagando trimestre/semestre anticipado, **más barato que Alegra Contabilidad Pro sola de \$250.900/mes**), exonerando setup inicial (\$550.000 → \$0) + Garantía 30 días de operatividad (mínimo 100 conversaciones atendidas).

---

## 3. Documentos y Activos Ya Producidos

1. **Arquitectura de Planes, Feature Gating, Multi-Sede y Handoff VPS:**
   * Tabla completa de módulos restringidos por plan, Multi-Sede, IA Modo Dueño y bugs/preguntas para el VPS.
   * Ubicación: `docs/PLAN_DELEGACION_IA_WHATSAPP_Y_PREGUNTAS_VPS.md`.
2. **Playbook Comercial y Objeciones (60s):**
   * Pitch de elevador 30s + 5 respuestas en 60s contra objeciones reales (*"Ya uso Siigo/Alegra"*, *"Miedo a que la IA invente precios"*, *"Alegra cuesta \$79.9k/\$139.9k"*, *"WhatsApp Meta es caro"*, *"No tengo tiempo de capacitar"*).
   * Ubicación: `informes/playbook_ventas_y_objeciones.md`.
3. **Flujo Digital por Vertical + Calificación de Prospectos (Lead Scoring) + Meta CAPI:**
   * Embudo por tipo de negocio (Óptica, Restaurante, Comercio físico, Venta online contraentrega).
   * Scoring determinista (`70–100 Caliente`, `40–69 Tibio`, `0–39 Frío`, `Riesgo` historial de rechazos): **"La IA extrae los datos y las reglas deciden"**.
   * Ubicación: `informes/flujo_digital_y_calificacion_prospectos.md`.
4. **Informes Directivos (HTML Interactivo + Word APA 7 / NTC 1486):**
   * `informes/INFORME_ESTRATEGICO_FRANT_ERP_COLOMBIA.html`
   * `informes/INFORME_ESTRATEGICO_FRANT_ERP_COLOMBIA_APA7.docx`

---

## 4. Actualizaciones Recientes de Dic 2026 a Tener en Cuenta
* **Pasarela de pagos:** Se descartó Wompi por baja calificación y reclamos de retención de dinero; se implementó backend para **Links de Pago Bold** (`boldService.ts`), y para QR/Llaves Bre-B (donde Bold solo avisa por SMS) se está implementando validación humana a 1 clic antes de pasar a hardware SIM 4G propio (`A7670SA`/`SIM7600`).
* **Ecosistema Marketing (`IA_Marketing_Digital`):**
  * Campañas activas y pruebas en `IA_Marketing_Digital/campanas/` (`oakley_meta_hstn`, `blue_shield_hd`) y `context.md` (Micro-Drama "Siempre a Tiempo" 58s Oakley x Meta HSTN para rodar con estética 100% teléfono en Google Flow).
  * Skills activas en `.agents/skills/`: `briefing`, `estratega`, `guionugc`, `prompts6c`, `googleflow`, `contenido`, `animacion-ads`, `videos-realistas`, `orquestador`.
