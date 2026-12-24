"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ERP_FLOWS_PART_1 = void 0;
/**
 * Playbooks verificados (Parte 1): Caja, Facturación POS, Óptica/Menores, DIAN/Alegra/Siigo,
 * Cotizaciones, CUDS, Cartera, Gastos, Contabilidad PUC y Tesorería.
 */
exports.ERP_FLOWS_PART_1 = [
    {
        id: 'arqueo_caja',
        title: 'Arqueo de Caja & Cierre del Día',
        routePath: 'Menú lateral izquierdo → Facturación → Arqueo de Caja',
        summary: 'Iniciar Caja del Día, Base Inicial, Efectivo Esperado 110505 y Cierre/Auditar.',
        intentPhrases: [
            'arqueo de caja',
            'cerrar caja',
            'cierre de caja',
            'abrir caja',
            'iniciar caja',
            'hacer arqueo',
            'cuadrar caja',
            'efectivo esperado',
            'efectivo contado',
            'sobrante o faltante',
            'auditar caja',
        ],
        keywords: ['arqueo', 'gaveta', 'desfase', 'sobrante', 'faltante', 'auditar', 'caja diaria', 'turno de caja'],
        permKey: 'cash',
        erpTab: 'arqueo_caja',
        subMenu: 'facturacion',
        topicId: 'arqueo_caja',
        buildReply: (hasPerm) => [
            '**Plan concreto: Arqueo y Cierre de Caja en Frant ERP**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Facturación → Arqueo de Caja`',
            !hasPerm
                ? '⚠️ *Tu rol actual no tiene permiso para operar Arqueo de Caja en producción; puedes practicar sin riesgo en la Guía de Aprendizaje.*'
                : '',
            '**Qué encuentras y cómo ejecutarlo paso a paso:**',
            '1. **Iniciar Caja del Día** *(botón verde arriba a la derecha cuando la caja está cerrada)*: seleccionas Responsable de Apertura e ingresas **Base Inicial de Caja ($ COP)** *(con atajos "Usar saldo anterior" o "Base $0")* y Notas de Apertura.',
            '2. **Banner de Caja Abierta (en vivo)**: calcula automáticamente **Base Inicial**, **(+) Ventas en Efectivo** *(contado + abonos de cartera en efectivo)*, **(-) Gastos Efectivo**, **(-) Consignado Banco** y **(=) Efectivo Esperado** en cuenta `110505`.',
            '3. **Cerrar Caja / Arqueo del Día** *(o "Hacer Cierre y Arqueo Ahora")*: cuentas físicamente billetes y monedas, eliges **Responsable del Cierre**, ingresas **Efectivo Físico Contado en Caja ($ COP)** *(o "Cuadre exacto")*, revisas el **Desfase de Caja (Calculado)** (*Sin desfase / Sobrante / Faltante*), agregas observaciones y pulsas **Confirmar y Cerrar Caja**. Diferencias `>= $1 COP` en período abierto generan asiento automático de Sobrante (`429581`) o Faltante (`539595`).',
            '4. **Botón Auditar** *(en la tabla Registro Diario)*: abre la **Auditoría Discriminada de Caja** con cada ingreso, gasto y consignación del turno.',
            '💡 **Practica sin afectar producción:** abre **Arqueo de Caja** o **Facturación POS** en la Guía de Aprendizaje.',
        ]
            .filter(Boolean)
            .join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Arqueo de Caja (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'arqueo_caja',
                        subMenu: 'facturacion',
                    },
                    {
                        label: 'Guiar aquí paso a paso ($0)',
                        kind: 'production_guide',
                        variant: 'secondary',
                        tab: 'arqueo_caja',
                        topicId: 'arqueo_caja',
                    },
                ]
                : []),
            {
                label: 'Practicar Arqueo en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'arqueo_caja',
            },
            {
                label: 'Módulo Facturación en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'facturacion_pos',
            },
        ],
    },
    {
        id: 'consignar_banco_vs_gasto',
        title: 'Consignar a Banco vs. Registrar Gasto (Regla Contable)',
        routePath: 'Menú lateral izquierdo → Facturación → Arqueo de Caja → Consignar a Banco',
        summary: 'Trasladar efectivo de gaveta al banco sin registrar gastos falsos ni dañar utilidades.',
        intentPhrases: [
            'consignar a banco',
            'consignacion al banco',
            'como gasto',
            'meto como gasto',
            'meter como gasto',
            'es un gasto consignar',
            'entregar plata al dueno',
            'plata al banco',
            'llevar efectivo al banco',
            'trasladar de caja a banco',
            'consignaciones como gasto',
        ],
        keywords: ['consignar', 'consignacion', 'consignaciones', 'traslado', 'gaveta al banco', 'utilidad falsa'],
        permKey: 'cash',
        erpTab: 'arqueo_caja',
        subMenu: 'facturacion',
        topicId: 'arqueo_caja',
        buildReply: () => [
            '**Plan concreto: Consignar Efectivo a Banco (NUNCA como Gasto)**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Facturación → Arqueo de Caja → Consignar a Banco`',
            '**Por qué NO va en Registro de Gastos:** consignar efectivo de la gaveta a Bancolombia/Nequi o entregarlo para depósito bancario es un **traslado de dinero propio (`110505 → 1110/1120`)**, no una pérdida ni gasto. Si lo metes como gasto, se dañan las utilidades del P&G.',
            '**Pasos exactos:**',
            '1. Entra a **Arqueo de Caja** y pulsa **Consignar a Banco** arriba a la derecha.',
            '2. Selecciona la cuenta bancaria destino y el monto retirado de gaveta.',
            '3. Al guardar, disminuye el **Efectivo Esperado** del turno (`- Consignado Banco`) sin afectar gastos ni resultados.',
            '*Nota: si se trata de un retiro personal de socios y no una consignación a cuenta del negocio, se debe aclarar antes con gerencia/contabilidad.*',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Abrir Arqueo / Consignar (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'arqueo_caja',
                        subMenu: 'facturacion',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'arqueo_caja',
            },
        ],
    },
    {
        id: 'relevo_caja',
        title: 'Relevo de Turno de Caja entre Colaboradores',
        routePath: 'Menú lateral izquierdo → Facturación → Arqueo de Caja → Relevo',
        summary: 'Entregar turno de cajero saliente a cajero entrante con confirmación de cuentas claras.',
        intentPhrases: [
            'relevo de caja',
            'entrega de turno',
            'cambio de cajero',
            'relevo pendiente',
            'confirmar cuentas claras',
        ],
        keywords: ['relevo', 'relevos', 'saliente', 'entrante', 'entregar turno'],
        permKey: 'cash',
        erpTab: 'arqueo_caja',
        subMenu: 'facturacion',
        topicId: 'arqueo_caja',
        buildReply: () => [
            '**Plan concreto: Relevo de Caja entre Empleados**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Facturación → Arqueo de Caja → botón Relevo`',
            '**Cómo funciona:**',
            '1. El colaborador saliente pulsa **Relevo**, selecciona **Empleado Saliente**, **Empleado Entrante**, digita el **Efectivo Físico Contado** y envía.',
            '2. El turno queda en estado **⏳ Relevo Pendiente** hasta que el colaborador entrante revise el conteo y pulse **Confirmar Cuentas Claras y Recibir Caja** (desde Arqueo de Caja o su Portal Empleado).',
            '3. Si hubo desfase `>= $1 COP`, al confirmarse el relevo se genera el asiento contable correspondiente.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Arqueo de Caja (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'arqueo_caja',
                        subMenu: 'facturacion',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'arqueo_caja',
            },
        ],
    },
    {
        id: 'facturacion_pos_offline',
        title: 'Facturación POS 4 Pasos, Consumidor Final & Modo Offline',
        routePath: 'Menú lateral izquierdo → Facturación → Facturación POS & DIAN → + CREAR FACTURA',
        summary: 'Emitir ventas paso a paso, usar NIT 222222222222 Consumidor Final y facturar sin internet.',
        intentPhrases: [
            'hacer una factura',
            'crear factura',
            'emitir factura',
            'consumidor final',
            'sin internet',
            'modo offline',
            'se fue el internet',
            'paso a paso factura',
        ],
        keywords: ['facturar', 'factura pos', 'offline', 'borrador', 'tirilla', '222222222222', 'venta rapida'],
        permKey: 'billing',
        erpTab: 'facturacion',
        subMenu: 'facturacion',
        topicId: 'facturacion_pos',
        buildReply: () => [
            '**Plan concreto: Facturar en Mostrador (+ CREAR FACTURA) y Modo Offline**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Facturación → Facturación POS & DIAN`',
            '**Asistente real de 4 pasos al pulsar `+ CREAR FACTURA`:**',
            '1. **1. Cliente**: busca por nombre/cédula para autocompletar, pulsa **+ Nuevo Cliente** si es comprador nuevo, o emite a **Consumidor Final** (`222222222222`) en mostrador POS cuando no entregue datos.',
            '2. **2. Productos**: agrega artículos del catálogo con stock real (o **Servicio de Lentes** en óptica).',
            '3. **3. Pago & Envío**: selecciona método real (`Efectivo`, `Transferencia` con banco destino, `Tarjeta`, `Crédito Directo`) y envío/domicilio si aplica.',
            '4. **4. Confirmar & Emitir**: revisa subtotales/impuestos y pulsa **EMITIR FACTURA DE VENTA**.',
            '📡 **Si falla el internet:** la venta queda guardada localmente en **Modo Offline (IndexedDB)** y verás el banner arriba para sincronizarla automáticamente apenas regrese la red.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Facturación POS (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'facturacion',
                        subMenu: 'facturacion',
                    },
                    {
                        label: 'Guiar paso a paso ($0)',
                        kind: 'production_guide',
                        variant: 'secondary',
                        tab: 'facturacion',
                        topicId: 'facturacion_pos',
                    },
                ]
                : []),
            {
                label: 'Practicar Facturación en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'facturacion_pos',
            },
        ],
    },
    {
        id: 'pagos_transferencia_bancos',
        title: 'Transferencias Bancarias, Nequi, Bancolombia & Links Bold',
        routePath: 'Datos de la Empresa → Perfil & Razón Social → Cuentas Bancarias del Negocio',
        summary: 'Crear cuentas bancarias destino para transferencias en ventas, abonos y gastos.',
        intentPhrases: [
            'cuenta bancaria',
            'cuentas bancarias',
            'pago por transferencia',
            'cobrar por transferencia',
            'link de pago bold',
            'agregar nequi',
            'agregar bancolombia',
            'pasarela 1115',
        ],
        keywords: ['transferencia', 'nequi', 'daviplata', 'bancolombia', 'bold', 'banco destino', 'bancos'],
        permKey: 'settings',
        erpTab: 'configuracion',
        subMenu: 'empresa',
        storeSubTab: 'profile',
        topicId: 'primeros_pasos',
        buildReply: (hasPerm) => [
            '**Plan concreto: Cuentas Bancarias Destino, Transferencias y Pasarela Bold**',
            '📍 **Dónde crear bancos:** `Menú lateral izquierdo → Datos de la Empresa → Perfil & Razón Social` *(bloque derecho "Cuentas Bancarias del Negocio")*.',
            !hasPerm
                ? '⚠️ *Solo Admin/Configuración puede crear cuentas bancarias; al facturar o cobrar Cartera las verás disponibles para elegir.*'
                : '',
            '**Cómo operan en el flujo diario:**',
            '1. Registra cada cuenta (**Bancolombia**, **Nequi**, **Davivienda**, etc.) con su tipo (`Ahorros 1120` / `Corriente 1110` / `Billetera`) y saldo inicial.',
            '2. Al cobrar en **Facturación POS**, **Abono Inicial de Crédito** o **Cartera de Cobros** eligiendo `Transferencia`, selecciona la **Cuenta Bancaria Destino** exacta para que contabilidad debite ese banco y NO la caja en efectivo (`110505`).',
            '3. Los pagos con link **Bold** se concilian automáticamente en pasarela (`1115`) y actualizan factura/cuotas por webhook.',
        ]
            .filter(Boolean)
            .join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Perfil & Bancos (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'configuracion',
                        subMenu: 'empresa',
                        storeSubTab: 'profile',
                    },
                ]
                : []),
            {
                label: 'Practicar Bancos en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'primeros_pasos',
            },
        ],
    },
    {
        id: 'ventas_credito_cuotas',
        title: 'Ventas a Crédito Directo, Abono Inicial & Cuotas',
        routePath: 'Menú lateral izquierdo → Facturación → Facturación POS & DIAN (Paso 3: Pago)',
        summary: 'Solo el abono inicial entra a Caja/Banco hoy; el saldo pasa a Cartera 1305.',
        intentPhrases: [
            'venta a credito',
            'vender a cuotas',
            'vendo a cuotas',
            'a cuotas',
            'venta por cuotas',
            'credito directo',
            'abono inicial',
            'plan de cuotas',
            'separado o cuotas',
            'entra a caja',
        ],
        keywords: ['cuotas', 'credito directo', 'abono inicial', 'financiar', 'saldo pendiente', '1305'],
        permKey: 'billing',
        erpTab: 'facturacion',
        subMenu: 'facturacion',
        topicId: 'facturacion_pos',
        buildReply: () => [
            '**Plan concreto: Vender a Crédito Directo / Por Cuotas**',
            '📍 **Ruta real:** `Facturación → Facturación POS & DIAN → + CREAR FACTURA → Paso 3. Pago & Envío`',
            '**Pasos exactos y efecto real en contabilidad:**',
            '1. En **Método de Pago *** elige **Crédito Directo** (o cuotas).',
            '2. Digita el **Abono Inicial** recibido hoy (puede ser `$0` o parcial), indica **cómo pagaron ese abono** (`Efectivo` o `Transferencia` eligiendo Banco destino), número de cuotas y frecuencia.',
            '3. **Regla contable exacta:** a **Arqueo de Caja (`110505`)** o **Banco** entra **únicamente el Abono Inicial de hoy (`cuota #0`)** — nunca el total completo de la venta. El saldo restante queda pendiente en `Facturación → Cartera de Cobros` (`130505`).',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Facturación POS (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'facturacion',
                        subMenu: 'facturacion',
                    },
                ]
                : []),
            {
                label: 'Practicar Ventas a Cuotas ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'facturacion_pos',
            },
        ],
    },
    {
        id: 'facturacion_optica_menores',
        title: 'Óptica: Servicio de Lentes & Facturación a Menores de Edad (DIAN)',
        routePath: 'Facturación POS (Paso 2 Servicio de Lentes) + Citas & Salud Visual → Optometría (Fórmulas)',
        summary: 'Cómo vender lentes formulados y registrar al acudiente pagador vs historia del menor.',
        intentPhrases: [
            'servicio de lentes',
            'vender lentes',
            'facturar lentes',
            'menor de edad',
            'es un nino',
            'para un nino',
            'sin cedula',
            'acudiente',
        ],
        keywords: ['lentes', 'nino', 'niño', 'menor', 'acudiente', 'montura', 'cristales', 'optometria'],
        permKey: 'billing',
        erpTab: 'facturacion',
        subMenu: 'facturacion',
        topicId: 'facturacion_pos',
        buildReply: () => [
            '**Plan concreto (Óptica): Lentes Formulados y Menores de Edad ante DIAN**',
            '📍 **Venta:** `Facturación → Facturación POS & DIAN → + CREAR FACTURA`\n📍 **Fórmula clínica:** `Citas & Salud Visual → Optometría (Fórmulas)`',
            '**Reglas operativas y legales exactas:**',
            '1. **Facturar Lentes:** en el **Paso 2. Productos**, usa **+ Agregar Otro Producto / Servicio de Lentes** para cargar montura, diseño óptico, filtros/tratamientos y enviar orden al laboratorio automáticamente.',
            '2. **Cuando el paciente es menor de edad / niño:** en la factura (Paso 1) registra/selecciona al **Acudiente Pagador** (adulto responsable con documento y correo real para DIAN). La **fórmula optométrica e historia clínica** se guarda aparte a nombre del menor en **Optometría (Fórmulas)** vinculada al acudiente, evitando facturas nominales inválidas.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Facturación POS (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'facturacion',
                        subMenu: 'facturacion',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'facturacion_pos',
            },
        ],
    },
    {
        id: 'nota_credito_anulacion_cufe',
        title: 'Nota Crédito, Devoluciones & Anulación Segura (Regla CUFE DIAN)',
        routePath: 'Menú lateral izquierdo → Facturación → Facturación POS & DIAN (Detalle de Factura)',
        summary: 'Cuándo se anula una POS interna vs cuándo es obligatorio emitir Nota Crédito DIAN.',
        intentPhrases: [
            'nota credito',
            'nota de credito',
            'anular factura',
            'como devuelvo una venta',
            'devolucion de factura',
            'tiene cufe',
            'ya enviada a la dian',
            'error en factura electronica',
        ],
        keywords: ['nota credito', 'cufe', 'anulacion', 'devolucion', 'devolver', 'revertir factura'],
        permKey: 'billing',
        erpTab: 'facturacion',
        subMenu: 'facturacion',
        topicId: 'facturacion_pos',
        buildReply: () => [
            '**Plan concreto: Anulación POS vs. Nota Crédito DIAN (Regla CUFE)**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Facturación → Facturación POS & DIAN`',
            '**Cuál camino seguir según el estado de la factura:**',
            '1. **Si es POS interna (SIN CUFE DIAN):** abre la factura o fila y usa **Anular Factura** con motivo obligatorio *(verifica que el período contable esté abierto; si no tienes permiso de admin, pide la anulación en este chat para aprobación 1-clic)*. Si ya tiene Nota Crédito, no puede anularse encima.',
            '2. **Si YA tiene CUFE DIAN transmitido:** por ley tributaria **no se puede editar ni anular directo**. Debes emitir una **Nota Crédito** desde la factura para anular/devolver ingreso, IVA, inventario y elegir si el reintegro sale de efectivo/banco o se descuenta del saldo en Cartera.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Facturación POS (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'facturacion',
                        subMenu: 'facturacion',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'facturacion_pos',
            },
        ],
    },
    {
        id: 'dian_alegra_siigo',
        title: 'Habilitación DIAN (Factus / Alegra / Siigo) & Envío Manual vs Automático',
        routePath: 'Menú lateral izquierdo → Datos de la Empresa → Habilitación DIAN',
        summary: 'Conectar Factus, Alegra o Siigo y cambiar despacho Manual (por defecto) o Automático.',
        intentPhrases: [
            'conectar alegra',
            'conectar siigo',
            'habilitacion dian',
            'envio automatico',
            'envio manual',
            'factura electronica',
            'regla de despacho',
            'factus api',
        ],
        keywords: ['alegra', 'siigo', 'factus', 'dian', 'resolucion', 'sandbox dian', 'manual por defecto'],
        permKey: 'settings',
        erpTab: 'dian_habilitacion',
        subMenu: 'empresa',
        topicId: 'config_avanzada',
        buildReply: (hasPerm) => [
            '**Plan concreto: Facturación Electrónica (Factus / Alegra / Siigo)**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Datos de la Empresa → Habilitación DIAN`',
            !hasPerm ? '⚠️ *Requiere permisos de configuración/administración.*' : '',
            '**Qué configuras aquí:**',
            '1. **Proveedor:** elige **Factus API** *(incluido según paquete anual DIAN; en Trial 14 días opera solo en Sandbox)*, **Alegra** *(Correo + API Token, + catálogo de numeración/ítems/retenciones)* o **Siigo Nube** *(Usuario + API Access Key; incluido $0 en Escala o Add-on $49.000/mes)*.',
            '2. **Regla de Despacho desde POS:** por defecto está en **Envío Manual (Por Defecto)** *(emites la venta en POS y luego decides cuál enviar desde Facturación)*; puedes activarlo en **Envío Automático al Cobrar** si deseas transmisión inmediata.',
            '3. Guarda los cambios con **GUARDAR PROVEEDOR**.',
        ]
            .filter(Boolean)
            .join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Habilitación DIAN (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'dian_habilitacion',
                        subMenu: 'empresa',
                    },
                ]
                : []),
            {
                label: 'Practicar Empresa 360° & DIAN ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'config_avanzada',
            },
        ],
    },
    {
        id: 'cotizaciones',
        title: 'Cotizaciones & Conversión 1-Clic a Factura',
        routePath: 'Menú lateral izquierdo → Facturación → Cotizaciones',
        summary: 'Presupuestos con vigencia, Servicio de Lentes y conversión directa sin doble digitación.',
        intentPhrases: [
            'hacer una cotizacion',
            'crear cotizacion',
            'pasar cotizacion a factura',
            'convertir cotizacion',
        ],
        keywords: ['cotizacion', 'cotizaciones', 'cotizar', 'presupuesto', 'proforma'],
        permKey: 'billing',
        erpTab: 'cotizaciones',
        subMenu: 'facturacion',
        topicId: 'facturacion_pos',
        buildReply: () => [
            '**Plan concreto: Cotizaciones en Frant ERP**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Facturación → Cotizaciones`',
            '**Opciones reales:**',
            '1. Creas cotizaciones con productos de catálogo o **Servicio de Lentes** (en óptica) y fecha de validez.',
            '2. Puedes enviarlas en PDF/WhatsApp al cliente **sin descontar inventario ni afectar caja/contabilidad**.',
            '3. Cuando el cliente aprueba, la conviertes a Factura en 1 clic conservando todos los datos.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Cotizaciones (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'cotizaciones',
                        subMenu: 'facturacion',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'facturacion_pos',
            },
        ],
    },
    {
        id: 'documentos_soporte_cuds',
        title: 'Documentos Soporte Electrónicos (CUDS — Res. 000167/2021)',
        routePath: 'Menú lateral izquierdo → Facturación → Documentos Soporte',
        summary: 'Respaldar compras a personas no obligadas a facturar y transmitir CUDS ante DIAN.',
        intentPhrases: [
            'documento soporte',
            'documentos soporte',
            'no obligado a facturar',
            'cuenta de cobro',
            'transmitir cuds',
        ],
        keywords: ['cuds', 'soporte electronico', 'no obligados', 'cuenta de cobro'],
        permKey: 'expenses',
        erpTab: 'documentos_soporte',
        subMenu: 'facturacion',
        topicId: 'gastos_cuds',
        buildReply: () => [
            '**Plan concreto: Documentos Soporte Electrónicos (CUDS)**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Facturación → Documentos Soporte`',
            '**Cuándo y cómo usarlo:**',
            '1. Pulsa **Crear Documento Soporte** cuando compres bienes o servicios a una persona natural o independiente **no obligado a emitir factura electrónica**.',
            '2. Ingresas datos del tercero, concepto, valor y retenciones.',
            '3. Queda registrado internamente desde Esencial, y si tienes paquete Factus activo puedes transmitirlo como **CUDS ante DIAN** (descuenta `1` documento de tu bolsa anual `FE/DS`).',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Documentos Soporte (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'documentos_soporte',
                        subMenu: 'facturacion',
                    },
                ]
                : []),
            {
                label: 'Practicar Gastos & CUDS ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'gastos_cuds',
            },
        ],
    },
    {
        id: 'cartera_cobros',
        title: 'Cartera de Cobros, Abonos & Saldos de Clientes',
        routePath: 'Menú lateral izquierdo → Facturación → Cartera de Cobros',
        summary: 'Cobrar cuotas pendientes, elegir Efectivo o Banco destino y generar links Bold.',
        intentPhrases: [
            'cartera de cobros',
            'cobrar un abono',
            'registrar abono',
            'cuotas pendientes',
            'clientes que deben',
            'pagar factura completa',
        ],
        keywords: ['cartera', 'abono', 'abonar', 'cuota', 'deudor', 'mora cliente', 'cobros'],
        permKey: 'accounting',
        erpTab: 'cartera',
        subMenu: 'facturacion',
        topicId: 'finanzas_contabilidad',
        buildReply: () => [
            '**Plan concreto: Cartera de Cobros y Abonos**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Facturación → Cartera de Cobros`',
            '**Opciones clave:**',
            '1. Filtras clientes con saldo pendiente (`130505`).',
            '2. En cada cuota o factura puedes registrar un **Abono Parcial** o **Pago Total**: si paga en `Efectivo`, suma automáticamente al **Arqueo de Caja (`110505`)**; si paga por `Transferencia`, seleccionas la **Cuenta Bancaria Destino**.',
            '3. También puedes enviar link de pago **Bold** o reprogramar fechas.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Cartera de Cobros (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'cartera',
                        subMenu: 'facturacion',
                    },
                ]
                : []),
            {
                label: 'Practicar Cartera en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'finanzas_contabilidad',
            },
        ],
    },
    {
        id: 'registro_gastos_cxp',
        title: 'Registro de Gastos, Caja Menor, Retenciones & CxP (2335)',
        routePath: 'Menú lateral izquierdo → Finanzas → Registro de Gastos',
        summary: 'Clasificar egresos fijos u ocasionales por PUC, método de pago y Cuentas por Pagar.',
        intentPhrases: [
            'registrar un gasto',
            'meter un gasto',
            'registro de gastos',
            'pagar arriendo',
            'servicios publicos',
            'cuenta por pagar',
            'no me deja borrar gasto',
            'caja menor',
        ],
        keywords: ['gasto', 'gastos', 'egreso', 'arriendo', '2335', 'retencion', 'por pagar', 'caja menor'],
        permKey: 'expenses',
        erpTab: 'registro_gastos',
        subMenu: 'finanzas',
        topicId: 'gastos_cuds',
        buildReply: (hasPerm) => [
            '**Plan concreto: Registro de Gastos y Control Contable**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Finanzas → Registro de Gastos`',
            !hasPerm
                ? '⚠️ *Roles `vendedor` y `recepcion` no tienen permiso a Registro de Gastos por defecto para proteger caja y márgenes.*'
                : '',
            '**Qué definir al cargar un gasto:**',
            '1. Elige **Fijo Recurrente** u **Ocasional**, selecciona la **cuenta PUC** exacta, tercero/NIT, valor base, retención (si aplica) y adjunta foto/PDF del soporte.',
            '2. **Medio real de pago:** `Efectivo` *(descuenta automáticamente del Arqueo `110505`)*, `Caja Menor` (`110510`, no resta gaveta general), `Transferencia` *(rebaja el Banco elegido)* o `Por Pagar / Crédito` *(crea **CxP 2335** en Tesorería)* .',
            '3. *Regla antifraude:* si un gasto `Por Pagar` ya recibió abonos en Tesorería, primero se debe revertir el pago CxP desde **Libro Diario** antes de editar montos o anularlo.',
        ]
            .filter(Boolean)
            .join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Registro de Gastos (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'registro_gastos',
                        subMenu: 'finanzas',
                    },
                ]
                : []),
            {
                label: 'Practicar Gastos en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'gastos_cuds',
            },
        ],
    },
    {
        id: 'contabilidad_tesoreria_cfo',
        title: 'Contabilidad PUC (5 Pestañas), Préstamos 2105, Exógena, Cierres & CFO',
        routePath: 'Menú lateral izquierdo → Finanzas → Contabilidad (y Planeación Empresarial)',
        summary: 'P&G, Libro Diario, Exógena 1001/1007, Balance/Bancos/Pasarelas/CxP/Préstamos y Cierres.',
        intentPhrases: [
            'ver las ganancias',
            'estado de resultados',
            'libro diario',
            'medios magneticos',
            'exogena dian',
            'balance general',
            'prestamo bancario',
            'cerrar periodo contable',
            'bloquear mes',
            'planeacion empresarial',
            'ia cfo',
        ],
        keywords: ['contabilidad', 'puc', 'niif', 'pyg', 'p&g', 'exogena', '1001', '1007', '2105', 'prestamos', 'cierres', 'cfo'],
        permKey: 'accounting',
        erpTab: 'contabilidad',
        subMenu: 'finanzas',
        topicId: 'finanzas_contabilidad',
        buildReply: () => [
            '**Plan concreto: Contabilidad Formal, Tesorería y Planeación IA CFO**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Finanzas → Contabilidad` *(y `Finanzas → Planeación Empresarial`)*',
            '**Las 5 sub-pestañas de Contabilidad:**',
            '1. **1. Resumen & P&G:** Estado de Resultados real y monitoreo de utilidad *(disponible desde Crecimiento)*.',
            '2. **2. Libro Diario & Auxiliar:** asientos automáticos de partida doble (`accounting_entries`) y reversiones auditadas *(Escala)*.',
            '3. **3. Impuestos & Exógena DIAN:** exportadores Medios Magnéticos Formatos `1001` y `1007` con control `3 UVT`, DANE y DV *(Escala)*.',
            '4. **4. Balance, Bancos & Pasarelas:** saldos bancarios, Pasarelas (`1115`), pagos de **CxP (`2335`)** y **Préstamos Bancarios (`2105`)** multiaño.',
            '5. **5. Árbol PUC & Cierres:** plan de cuentas jerárquico y bloqueo de períodos cerrados *(impide cambios retroactivos en meses ya declarados)*.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Contabilidad (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'contabilidad',
                        subMenu: 'finanzas',
                    },
                ]
                : []),
            {
                label: 'Practicar Contabilidad & CFO ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'finanzas_contabilidad',
            },
        ],
    },
];
