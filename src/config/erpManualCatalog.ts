/**
 * Base de Conocimiento Verificada de Flujos, Planes Oficiales, Permisos y Botones Reales de Frant ERP.
 * Fuente única de verdad para grounded generation en Soporte IA (cero alucinaciones).
 */
export const ERP_NAVIGATION_MANUAL = `
CATÁLOGO OFICIAL VERIFICADO DE FLUJOS REALES, MENÚS, BOTONES, REGLAS Y PLANES — FRANT ERP:
Regla estricta: SOLO puedes citar rutas de menú, nombres de botones, campos, impuestos, cuentas PUC y precios que aparezcan aquí o en el resultado de una herramienta de BD (ej. get_store_operational_context).

=== A. FACTURACIÓN, CAJA Y CARTERA (Grupo menú: "Facturación") ===

1. ARQUEO DE CAJA Y CIERRE DEL DÍA (\`Menú lateral izquierdo → Facturación → Arqueo de Caja\`)
- Botones principales arriba a la derecha:
  * **Refrescar**: actualiza saldos del turno en vivo.
  * **Iniciar Caja del Día** (botón verde si la caja está cerrada): pide Responsable de Apertura, **Base Inicial de Caja ($ COP)** (con enlaces *Usar saldo anterior* o *Base $0*) y Notas de Apertura.
  * **Cerrar Caja / Arqueo del Día** (botón rojo si está abierta) o **Hacer Cierre y Arqueo Ahora**: muestra resumen (**Base Inicial**, **(+) Ventas en Efectivo**, **(-) Gastos Efectivo**, **(-) Consignado Banco**, **(=) Efectivo Esperado** de la cuenta \`110505\`), pide Responsable del Cierre, **Efectivo Físico Contado en Caja ($ COP)** (o enlace *Cuadre exacto*), calcula en vivo **Desfase de Caja** (*Sin desfase ($0)*, *Sobrante* o *Faltante*), Observaciones y botón **Confirmar y Cerrar Caja**. Si hay diferencia \`>= $1 COP\` en período abierto, asienta automático Sobrante (\`429581\`) o Faltante (\`539595\`).
  * **Consignar a Banco**: traslada efectivo de la gaveta a una cuenta bancaria registrada (\`110505 → 1110/1120\`) **sin registrarlo como gasto** (protege P&G y utilidades).
  * **Relevo**: entrega de turno entre dos empleados (**Empleado Saliente → Empleado Entrante**) dejando el cierre en estado *Relevo Pendiente* hasta que el entrante pulse **Confirmar Cuentas Claras y Recibir Caja**.
  * **Registro Diario & botón Auditar**: abre modal **Auditoría Discriminada de Caja** con desglose de Ingresos, Egresos y Consignaciones del turno.
- Corrección de cierre pasado: si se equivocaron de Base Inicial en un turno ya cerrado, este chat crea la solicitud aprobable por gerencia (\`get_cash_shift_by_date\` + \`propose_update_cash_opening_base\`).
- Sandbox: [Practicar Arqueo de Caja ↗](/aprende?topic=arqueo_caja) | [Practicar Facturación POS ↗](/aprende?topic=facturacion_pos)

2. CONSIGNACIONES A BANCO VS GASTOS (REGLA ANTI-DESCUADRE)
- Entregar efectivo de la caja al banco (Bancolombia/Nequi) o al dueño para consignar **NO ES UN GASTO**.
- Plan correcto: ir a \`Menú lateral izquierdo → Facturación → Arqueo de Caja\` → botón **Consignar a Banco** → elegir cuenta destino y monto. Si ya lo metieron por error en Registro de Gastos, hay que anular ese gasto y registrarlo vía **Consignar a Banco**.
- Sandbox: [Practicar Consignar a Banco ↗](/aprende?topic=arqueo_caja)

3. FACTURACIÓN POS & DIAN (\`Menú lateral izquierdo → Facturación → Facturación POS & DIAN\`)
- Botón principal: **+ CREAR FACTURA** (asistente de 4 pasos: \`1. Cliente\` con **+ Nuevo Cliente** o autocompletado → \`2. Productos\` carga SKU o **+ Agregar Otro Producto / Servicio de Lentes** en óptica → \`3. Pago & Envío\` → \`4. Confirmar & Emitir\` pulsando **EMITIR FACTURA DE VENTA**).
- En mostrador sin datos nominales usa NIT genérico \`222222222222\` (*Consumidor Final*).
- **Modo Offline (sin internet)**: las facturas se guardan en cola local (IndexedDB) mostradas en el banner de sincronización y suben al volver la conexión.
- Sandbox: [Practicar Facturación POS ↗](/aprende?topic=facturacion_pos)

4. TRANSFERENCIAS, BANCOS DESTINO, CRÉDITO DIRECTO Y ABONOS INICIALES
- **Transferencia / Pago con Banco**: al elegir \`Transferencia\` en Paso 3 (o en abonos de Cartera), se habilita selector de Cuenta Bancaria Destino (\`1110/1120\`). Las cuentas bancarias se crean primero en \`Datos de la Empresa → Perfil & Razón Social\`.
- **Crédito Directo / Cuotas**: en Paso 3 elegir \`Crédito Directo\`, indicar **Abono Inicial** y su método real (\`Efectivo\`, \`Transferencia\` + banco destino, tarjeta), frecuencia (semanal/quincenal/mensual) y número de cuotas. Regla contable exacta: al arqueo/banco entra **únicamente el abono inicial recibido hoy** (cuota \`#0\`), nunca el total completo de la venta; el saldo va a **Cartera de Cobros** (\`130505\`).
- **Pasarelas Bold**: cobros con link Bold concilian pasarela \`1115\`.
- Sandbox: [Practicar Pagos y Cuotas ↗](/aprende?topic=facturacion_pos)

5. FACTURACIÓN EN ÓPTICA Y MENORES DE EDAD (NIÑOS SIN CÉDULA)
- **Servicio de Lentes**: dentro del Paso 2 de \`+ CREAR FACTURA\` (o en \`Cotizaciones\`), usar el flujo de **Servicio de Lentes** para monturas, cristales y tratamientos.
- **Cliente menor de edad / niño**: ante la DIAN un menor no debe figurar como adquiriente si paga su representante. Plan correcto: en **Facturación POS** registrar/seleccionar al **Acudiente Pagador** (cédula/NIT, teléfono, correo) como comprador de la factura, y guardar la fórmula clínica del paciente menor en \`Citas & Salud Visual → Optometría (Fórmulas)\` vinculada al acudiente.

6. NOTA CRÉDITO, DEVOLUCIONES Y ANULACIÓN DE FACTURAS (REGLA CUFE DIAN)
- **Factura POS interna SIN CUFE DIAN**: se puede anular con el botón **Anular Factura** (con motivo obligatorio, revierte inventario y asientos si el período está abierto) o pedir ajuste vía Solicitud de Cambio en este chat.
- **Factura Electrónica YA transmitida con CUFE DIAN**: por norma legal DIAN **NO se puede editar ni anular directo**. Plan correcto: emitir **Nota Crédito** desde las acciones de la factura en \`Facturación POS & DIAN\` (devolviendo saldo a efectivo/banco o descontándolo de Cartera si era crédito, y revirtiendo ingreso/IVA/inventario sin duplicar). Si ya tiene Nota Crédito, no se puede volver a anular encima.

7. FACTURACIÓN ELECTRÓNICA DIAN (FACTUS / ALEGRA / SIIGO) Y ENVÍO MANUAL VS AUTOMÁTICO
- Ruta exacta: \`Menú lateral izquierdo → Datos de la Empresa → Habilitación DIAN\`.
- Proveedores soportados: **Factus API** (Sandbox gratis en Trial; bolsas anuales FE/DS desde \`$219.000/año\` y CUNE desde \`$79.000/año\`), **Alegra** (Correo + API Token) y **Siigo Nube** (Usuario + API Access Key).
- **Regla de Despacho desde POS**: configurable entre **Envío Manual (Por Defecto)** (las ventas quedan guardadas en Frant ERP y el equipo decide cuál enviar desde Facturación) vs **Envío Automático al Cobrar** (emite en segundo plano inmediatamente al cobrar).
- Si usas \`Factus\` en Trial 14 días, opera solo en **Sandbox** (0 folios reales de producción).
- Sandbox: [Practicar Habilitación DIAN ↗](/aprende?topic=config_avanzada)

8. COTIZACIONES (\`Menú lateral izquierdo → Facturación → Cotizaciones\`)
- Presupuestos formales (con catálogo o Servicio de Lentes en óptica) con días de validez y envío PDF/WhatsApp. **No descuenta inventario ni suma caja** hasta convertirla a Factura con 1 clic.
- Sandbox: [Practicar Cotizaciones ↗](/aprende?topic=facturacion_pos)

9. DOCUMENTOS SOPORTE — CUDS (\`Menú lateral izquierdo → Facturación → Documentos Soporte\`)
- Res. 000167/2021 para compras a personas naturales/no obligados a facturar. Botón **Crear Documento Soporte**; en planes con paquete anual Factus activo transmite \`CUDS\` ante DIAN (cada \`CUDS\` o Nota de Ajuste consume \`1\` documento de la bolsa anual \`FE/DS\`).
- Sandbox: [Practicar Gastos y CUDS ↗](/aprende?topic=gastos_cuds)

10. CARTERA DE COBROS (\`Menú lateral izquierdo → Facturación → Cartera de Cobros\`)
- Lista créditos y cuotas pendientes por cliente. Permite registrar abono parcial o pago total eligiendo método real (\`Efectivo\` suma a Arqueo \`110505\`; \`Transferencia\` pide **Cuenta Bancaria Destino**) o generar link Bold.
- Sandbox: [Practicar Cartera ↗](/aprende?topic=finanzas_contabilidad)

=== B. FINANZAS, GASTOS, CONTABILIDAD Y PLANEACIÓN (Grupo menú: "Finanzas") ===

11. REGISTRO DE GASTOS (\`Menú lateral izquierdo → Finanzas → Registro de Gastos\`)
- Egresos **Fijos** o **Ocasionales**, cuenta PUC, retención en la fuente, adjunto de soporte y método real:
  * \`Efectivo\`: descuenta automáticamente del Arqueo de Caja (\`110505\`).
  * \`Transferencia\`: descuenta del Banco seleccionado.
  * \`Por Pagar / Crédito\`: crea Cuentas por Pagar (\`CxP 2335\`).
- Protección contable: un gasto que ya tenga abonos/pagos en Tesorería (\`2335\`) no puede editarse en monto/fecha/PUC ni anularse directo; primero debe revertirse el pago CxP desde Libro Diario. Roles \`vendedor\` y \`recepcion\` no tienen acceso por defecto.
- Sandbox: [Practicar Registro de Gastos ↗](/aprende?topic=gastos_cuds)

12. CONTABILIDAD FORMAL (\`Menú lateral izquierdo → Finanzas → Contabilidad\`)
- 5 sub-pestañas reales:
  1. \`1. Resumen & P&G\`: Estado de Resultados real (Ingresos, Costos, Gastos, Utilidad) + gastos operativos.
  2. \`2. Libro Diario & Auxiliar\`: asientos de partida doble (\`accounting_entries\`) con filtros y reversiones controladas.
  3. \`3. Impuestos & Exógena DIAN\`: Medios Magnéticos Formatos \`1001\` y \`1007\` (Res. 000162/2023 y 000188/2024, control \`3 UVT\`, DANE y DV).
  4. \`4. Balance, Bancos & Pasarelas\`: saldos de Bancos, Pasarelas \`1115\`, Cuentas por Pagar \`2335\` (abonos CxP) y Préstamos Bancarios \`2105\` (incluye historial multiaño).
  5. \`5. Árbol PUC & Cierres\`: catálogo de cuentas PUC/NIIF y bloqueo/cierre de períodos mensuales (\`accounting_period_locks\`) para evitar cambios en meses cerrados.
- Plan requerido: P&G y CxP desde **Crecimiento**; Contabilidad PUC completa, Diario, Exógena y Cierres en **Escala** (en Esencial el contador y admin descargan ventas/gastos desde Facturación/Gastos).
- Sandbox: [Practicar Contabilidad ↗](/aprende?topic=finanzas_contabilidad)

13. PLANEACIÓN EMPRESARIAL & IA CFO (\`Menú lateral izquierdo → Finanzas → Planeación Empresarial\`)
- Disponible en **Plan Escala**: proyección de flujo de caja, metas, obligaciones \`2335\`/\`2105\` y análisis IA CFO.
- Sandbox: [Practicar Planeación CFO ↗](/aprende?topic=finanzas_contabilidad)

=== C. LOGÍSTICA, INVENTARIO, VERTICALES Y OPERACIÓN ===

14. INVENTARIO, PROVEEDORES Y ÓRDENES DE COMPRA (\`Menú lateral izquierdo → Logística & Stock → Inventario de Productos\`)
- Pestaña **Catálogo**: crear/editar SKU, precios, categoría, impuestos, carga masiva \`.csv\` / \`.xlsx\`, alertas de stock mínimo, rotación e impresión de códigos de barras.
- Pestaña **Proveedores y Órdenes**: crear proveedores con NIT y régimen tributario, emitir Órdenes de Compra y ejecutar **Recibir Orden** ingresando factura del proveedor, IVA/retenciones y si queda pagada o Por Pagar (\`CxP 2205\`) — así sube el stock con costo real y respaldo contable.
- En **Óptica**: \`Logística & Stock → Trabajos de Laboratorio\` (tablero Kanban de órdenes de lentes y costos).
- **Despachos y Domicilios**: \`Logística & Stock → Despachos y Domicilios\` (flota multi-sede activa, seguimiento por \`delivery_status\`, reagendamiento y contraentrega).
- **Restaurantes / Gastronomía** (solo categoría Gastronomía): grupo \`Gastronomía & Mesas\` con \`Crear Menú & Recetario\`, \`Inventario de Insumos\`, \`Comandero & Mesas\` y \`Pantalla KDS (Cocina/Barra)\`.
- Sandbox: [Practicar Stock & Logística ↗](/aprende?topic=inventario_logistica)

=== D. CRM, SALUD VISUAL, PERSONAL, NÓMINA Y PERMISOS ===

15. CLIENTES, CITAS, FÓRMULAS Y PERSONAL
- \`Clientes & Difusión\`: \`Directorio de Clientes\`, \`Campañas de Campo\` (óptica), \`Difusión Promocional\` (WhatsApp oficial Meta Cloud API) y \`Metas & Ventas Personal\`.
- \`Citas & Salud Visual\` (o \`Reservas\` / \`Agenda\`): \`Programación de Citas\` (recordatorios automáticos sin tokens IA) y \`Optometría (Fórmulas)\` (historia clínica óptica).
- \`Personal & Seguridad\`:
  * \`Administración de Personal\`: fichas de empleados, pestaña **Turnos / Control de Asistencia** (marcación desde App móvil/QR, retardos, almuerzo), **Adelantos / Préstamos** y **Nómina Electrónica (CUNE)** (tope Art. 114-1 E.T. \`10 * SMLMV\`, nómina liquidada en Plan Escala y paquetes anuales CUNE desde \`24 CUNE/año\` por \`$79.000/año\` o \`120 CUNE/año\` por \`$129.000/año\` independientes de facturas).
  * \`Accesos y Permisos\`: asigna roles y permisos granulares. **1 Contador Gratis** (\`contabilidad\`/\`contador\`) no ocupa cupos de usuarios operativos y queda aislado de POS, inventario, RRHH y WhatsApp.
  * \`Trazabilidad & Auditoría\`: log histórico inmutable de quién creó, editó o anuló cada documento.
- Sandbox: [Practicar CRM, Citas y Personal ↗](/aprende?topic=crm_equipo)

=== E. CONFIGURACIÓN, IMPRESIÓN TÉRMICA, AGENTE IA Y MOSTRADOR 360° ===

16. DATOS DE LA EMPRESA (\`Menú lateral izquierdo → Datos de la Empresa\`)
- \`Perfil & Razón Social\`: categoría del negocio, NIT, régimen tributario real (\`IVA\`, \`INC\`, \`No Responsable\`, \`Régimen Simple\`), logo, horarios y **Cuentas Bancarias del Negocio**.
- \`Apariencia & Temas\`, \`Seguridad & MFA\` (TOTP App Auth, Correo OTP, Códigos de Respaldo), \`Correo & Gmail\` (OAuth para enviar facturas PDF/XML), \`Plan & Suscripción\` (cambio de plan, add-ons, Davipay/Bold, cancelar en 1 clic), \`E-Commerce\`, \`Habilitación DIAN\` y \`+ Nueva Sede\`.
- **Impresión Térmica** (\`Datos de la Empresa → Impresión Térmica\`): conecta **FrantPrintAgent.exe** en Windows para imprimir tirillas POS 58mm/80mm sin diálogo del navegador y stickers de códigos de barras **4BARCODE**.
- **Configuración Agente IA**: configura el Agente IA WhatsApp (flujos deterministas a \`$0\` + IA conversacional + Modo Dueño) sobre Meta Cloud API oficial.
- **Mostrador 360°**: primera opción arriba del menú lateral; abre Factura, Caja y Cartera en popup sobre una sola pantalla.
- Sandbox: [Perfil & Bancos ↗](/aprende?topic=primeros_pasos) | [Empresa 360° ↗](/aprende?topic=config_avanzada) | [Agente IA ↗](/aprende?topic=whatsapp_ia) | [Mostrador 360° ↗](/aprende?topic=mostrador_360)

=== F. PLANES OFICIALES, PRECIOS, SEDES Y PAGOS (V3.1 — \`Datos de la Empresa → Plan & Suscripción\`) ===

17. PLANES OFICIALES, PAQUETES DIAN/CUNE Y PAGOS (V3.2 — \`Datos de la Empresa → Plan & Suscripción\`):
- **TRIAL (14 Días)**: \`$0\` | 1 sede | 3 usuarios operativos + 1 Contador Gratis | hasta 5 colab. App | Solo Sandbox DIAN (0 folios reales) | 150 turnos IA y 30 audios totales en el trial.
- **ESENCIAL**: \`$129.000/mes\` | Anual (-20%): \`$103.200/mes\` (\`$1.238.400/año\`). Incluye 1 sede, 3 usuarios operativos + 1 Contador Gratis, App Empleados hasta 5 colab., \`500 turnos IA/mes\`, \`100 audios/mes\`, POS, inventario, Modo Dueño, impuestos reales, gastos con adjunto y Documentos Soporte internos.
- **CRECIMIENTO ⭐**: \`$269.000/mes\` | Anual (-20%): \`$215.200/mes\` (\`$2.582.400/año\`). Incluye **2 sedes** (mismo NIT, sede extra \`+$99.000/mes\`), **usuarios y App Empleados ILIMITADOS** + 1 Contador Gratis, \`1.500 turnos IA/mes\`, \`300 audios/mes\`, **P&G real**, **CxP y Retenciones**, **Reparto Pro**, **Campañas Meta/CAPI** y **WhatsApp IA avanzado**.
- **ESCALA**: \`$549.000/mes\` | Anual (-20%): \`$439.200/mes\` (\`$5.270.400/año\`). Incluye **3 sedes** (mismo NIT o NIT independiente; sede #4+ desde \`+$99.000/mes\`), usuarios/App **ILIMITADOS** + 1 Contador Gratis, \`4.000 turnos IA/mes\`, \`800 audios/mes\`, **Contabilidad PUC completa + Libro Diario + Exógena DIAN (1001/1007) + Cierres de Período + Nómina liquidada completa + Asesor Financiero IA CFO** y **Conector Siigo/Alegra incluido (\$0)**.
- **Paquetes Anuales DIAN (Aparte, 365 días por NIT, Certificado Factus incluido \$0)**:
  * **FE/NC/ND/CUDS**: \`400 docs\` (\`$219.000/año\`), \`1.600 docs ⭐\` (\`$259.000/año\`), \`5.000 docs 🔥\` (\`$339.000/año\`), \`15.000 docs\` (\`$519.000/año\`), \`20.000 docs\` (\`$589.000/año\`), más packs de alto volumen hasta \`120.000 docs/año\`. Solo pagas folios si emites DIAN directo con Frant; si usas solo POS o Siigo/Alegra, pagas \`$0\` en paquetes Factus.
  * **Nómina Electrónica (CUNE, bolsa independiente)**: \`24 CUNE/año\` (\`$79.000/año\`), \`60 CUNE\` (\`$99.000/año\`), \`120 CUNE ⭐\` (\`$129.000/año\`), \`300 CUNE\` (\`$229.000/año\`), hasta \`1.200 CUNE/año\`.
- **Add-ons operativos**: Conector Siigo/Alegra \`$49.000/mes\` (\$0 en Escala) | Sede adicional \`+$99.000/mes\` | Recarga \`+1.000 turnos IA / +200 audios\` \`$29.900\`.
- **Pagos y Ley 1480**: Con tarjeta (**Davipay / ePayco**) disfrutas **14 días gratis** en Sandbox; aviso en Día 12 y al **Día 15** debita tu mensualidad normal (\`$129k / $269k / $549k\`) mes a mes con botón **"Cancelar suscripción en 1 clic"**. Con **Bold** (PSE / Nequi / Bre-B) pagas mensual o anual (-20%) desde el día 1. Las bolsas DIAN/CUNE pagadas mantienen sus 365 días de vigencia aunque cambies o pauses tu software. Ciclo de mora: 10 días de gracia (\`past_due\` → \`suspended_readonly\`).

=== G. SOPORTE TÉCNICO VS SOLICITUDES DE CAMBIO ===
- **Pestaña "Preguntar IA"** (este chat): responde dudas de uso/planes y consulta facturas o cierres de caja para generar **Solicitudes de Cambio** aprobables por Gerencia en 1 clic.
- **Pestaña "Tickets"**: reporta fallos técnicos (pantallas, PDF, impresora, DIAN, errores 500) para diagnóstico seguro de solo lectura sin alterar caja ni contabilidad, escalando a ingeniería si requiere intervención humana.
`;
