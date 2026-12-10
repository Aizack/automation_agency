# Contexto Maestro: Estrategia Comercial Frant ERP

> Documento de transferencia fiel de la conversación **"estrategia comercial frant"** (`998301f7-0d5f-4dce-be2e-ce666f00991e`, nov 2026) y del estado actual de `IA_Marketing_Digital` al 9 de diciembre de 2026.

---

## 1. Posicionamiento Central (Regla Inflexible)
* **Frant ERP NO se vende como software contable** (para evitar guerra de precios con Siigo / Alegra / World Office).
* **Se vende como:** **Asistente Operativo y Cobrador Digital 24/7 en WhatsApp** conectado al inventario real y al punto de venta, que convive con el contador actual de la empresa (a fin de mes se exporta para Siigo/contabilidad en 2 clics).
* **Gancho principal:** La Inteligencia Artificial atendiendo WhatsApp + POS integrado sin depender de software de terceros.

---

## 2. Arquitectura Comercial Híbrida (3 Niveles × Vertical de Negocio)
* **Regla de oro:** Todo lo que la IA necesita para operar (inventario básico, POS, clientes, catálogo) **va en el Plan Básico**, o la IA no tiene qué consultar. Cada vertical recibe en su base el módulo sin el cual su negocio no funciona:
  * **Comercio:** Base (IA + WhatsApp + POS + turnos caja + inventario + CRM básico + catálogo + tickets WhatsApp) → Crecimiento (+ cotizaciones, cartera y cobro automático por IA, campañas, kardex) → Escala (+ compras, proveedores, empleados, múltiples sedes).
  * **Óptica:** Base + **fórmulas y citas** → Crecimiento (+ historia clínica, laboratorio, cartera/abonos, campañas) → Escala (+ compras, empleados, múltiples sedes).
  * **Restaurante:** Base + **domicilios y menú QR** → Crecimiento (+ meseros, cocina KDS, insumos, campañas) → Escala (+ compras, proveedores, empleados, múltiples sedes).
* **Oferta Fundadores (20 cupos por ciudad):** ~$299.000–$369.000 COP/mes (vs. ~$2.765.500 COP costo laboral mensual de 1 empleado en Colombia 2026), exonerando setup inicial ($750.000) + Garantía 30 días de operatividad (mínimo 100 conversaciones atendidas).

---

## 3. Documentos y Activos Ya Producidos

1. **Playbook Comercial y Objeciones (60s):**
   * Pitch de elevador 30s + 4 respuestas en 60s contra objeciones reales (*"Ya uso Siigo/Alegra"*, *"Miedo a que la IA invente precios"*, *"WhatsApp Meta es caro"*, *"No tengo tiempo de capacitar"*).
   * Ubicación: `informes/playbook_ventas_y_objeciones.md` (y `IA_Marketing_Digital/docs/playbook_ventas_y_objeciones.md`).
2. **Flujo Digital por Vertical + Calificación de Prospectos (Lead Scoring) + Meta CAPI:**
   * Embudo por tipo de negocio (Óptica, Restaurante, Comercio físico, Venta online contraentrega).
   * Scoring determinista (`70–100 Caliente`, `40–69 Tibio`, `0–39 Frío`, `Riesgo` historial de rechazos): **"La IA extrae los datos y las reglas deciden"**.
   * Propuesta técnica clave pendiente de construir: capturar `referral.ctwa_clid` del webhook de Meta Click-to-WhatsApp para enviar `LeadSubmitted` / `Purchase` vía **Conversions API (CAPI)**.
   * Ubicación: `informes/flujo_digital_y_calificacion_prospectos.md`.
3. **Informes Directivos (HTML Interactivo + Word APA 7 / NTC 1486):**
   * `informes/INFORME_ESTRATEGICO_FRANT_ERP_COLOMBIA.html`
   * `informes/INFORME_ESTRATEGICO_FRANT_ERP_COLOMBIA_APA7.docx`

---

## 4. Actualizaciones Recientes de Dic 2026 a Tener en Cuenta
* **Pasarela de pagos:** Se descartó Wompi por baja calificación y reclamos de retención de dinero; se implementó backend para **Links de Pago Bold** (`boldService.ts`), y para QR/Llaves Bre-B (donde Bold solo avisa por SMS) se está implementando validación humana a 1 clic antes de pasar a hardware SIM 4G propio (`A7670SA`/`SIM7600`).
* **Ecosistema Marketing (`IA_Marketing_Digital`):**
  * Campañas activas y pruebas en `IA_Marketing_Digital/campanas/` (`oakley_meta_hstn`, `blue_shield_hd`) y `context.md` (Micro-Drama "Siempre a Tiempo" 58s Oakley x Meta HSTN para rodar con estética 100% teléfono en Google Flow).
  * Skills activas en `.agents/skills/`: `briefing`, `estratega`, `guionugc`, `prompts6c`, `googleflow`, `contenido`, `animacion-ads`, `videos-realistas`, `orquestador`.
