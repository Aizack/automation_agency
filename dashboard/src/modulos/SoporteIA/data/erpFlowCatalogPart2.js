"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ERP_FLOWS_PART_2 = void 0;
/**
 * Playbooks verificados (Parte 2): Inventario, Proveedores/Compras, Laboratorio, Domicilios,
 * Restaurante, CRM, Citas/Fórmulas, Personal/Nómina CUNE, Permisos/Contador, Config/Impresión,
 * Agente IA WhatsApp, Planes Comerciales V3.1 y Mostrador 360°/Tickets.
 */
exports.ERP_FLOWS_PART_2 = [
    {
        id: 'inventario_stock',
        title: 'Inventario de Productos, Stock Mínimo, Rotación & Carga Excel',
        routePath: 'Menú lateral izquierdo → Logística & Stock → Inventario de Productos',
        summary: 'Crear SKUs, carga masiva .csv/.xlsx, alertas de stock mínimo y rotación.',
        intentPhrases: [
            'subir inventario',
            'agregar producto',
            'cargar productos excel',
            'stock minimo',
            'rotacion de inventario',
            'cambiar precio producto',
        ],
        keywords: ['inventario', 'catalogo', 'sku', 'stock', 'producto', 'productos', 'rotacion'],
        permKey: 'inventory',
        erpTab: 'inventario',
        subMenu: 'logistica',
        topicId: 'inventario_logistica',
        buildReply: () => [
            '**Plan concreto: Inventario de Productos y Carga Masiva**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Logística & Stock → Inventario de Productos` *(pestaña Catálogo)*',
            '**Opciones reales del módulo:**',
            '1. Crea artículos con referencia/SKU, categoría, costo, precio de venta, impuestos y **stock mínimo**.',
            '2. **Carga Masiva:** importa catálogos completos desde archivo `.csv` o `.xlsx` en pocos segundos.',
            '3. Consulta **Rotación**, busca por referencia y envía stickers a imprimir vía **Impresión Térmica (`4BARCODE`)**.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Inventario (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'inventario',
                        subMenu: 'logistica',
                    },
                ]
                : []),
            {
                label: 'Practicar Stock & Logística ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'inventario_logistica',
            },
        ],
    },
    {
        id: 'proveedores_ordenes_compra',
        title: 'Proveedores & Órdenes de Compra (Ingreso de Mercancía y CxP 2205)',
        routePath: 'Menú lateral izquierdo → Logística & Stock → Inventario de Productos → Proveedores y Órdenes',
        summary: 'Ingresar mercancía comprada actualizando stock, costo promedio y cuenta por pagar 2205.',
        intentPhrases: [
            'orden de compra',
            'ordenes de compra',
            'recibir mercancia',
            'llego mercancia',
            'crear proveedor',
            'factura de proveedor',
        ],
        keywords: ['proveedor', 'proveedores', 'orden de compra', '2205', 'mercancia', 'recibir orden'],
        permKey: 'inventory',
        erpTab: 'inventario',
        subMenu: 'logistica',
        topicId: 'inventario_logistica',
        buildReply: () => [
            '**Plan concreto: Proveedores & Órdenes de Compra (Ingresar Mercancía)**',
            '📍 **Ruta real:** `Logística & Stock → Inventario de Productos → pestaña Proveedores y Órdenes`',
            '**Por qué usar Orden de Compra (en vez de sumar stock manual):**',
            '1. Crea el proveedor con su NIT y régimen tributario.',
            '2. Genera la **Orden de Compra** con productos y costos acordados.',
            '3. Cuando llegue la mercancía física, pulsa **Recibir Orden** ingresando el número de factura del proveedor, IVA/retenciones y si queda pagada o **Por Pagar (`CxP 2205`)** — así sube tu inventario con costo real y respaldo contable.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Proveedores & Órdenes (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'inventario',
                        subMenu: 'logistica',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'inventario_logistica',
            },
        ],
    },
    {
        id: 'laboratorio_optica',
        title: 'Trabajos de Laboratorio (Tablero Kanban Óptica)',
        routePath: 'Menú lateral izquierdo → Logística & Stock → Trabajos de Laboratorio',
        summary: 'Seguimiento de órdenes de lentes desde pedido hasta listo para entrega y costo.',
        intentPhrases: ['trabajo de laboratorio', 'trabajos de laboratorio', 'lentes en taller', 'orden de laboratorio'],
        keywords: ['laboratorio', 'taller optico', 'montaje', 'biselado', 'kanban'],
        permKey: 'inventory',
        erpTab: 'lab_jobs',
        subMenu: 'logistica',
        topicId: 'inventario_logistica',
        buildReply: () => [
            '**Plan concreto (Óptica): Trabajos de Laboratorio**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Logística & Stock → Trabajos de Laboratorio`',
            '**Opciones del módulo:** visualizas en tablero el estado de cada lente vendido (*Pendiente Envío → En Taller → Listo en Sede → Entregado*), asignas laboratorio proveedor y registras su costo real conectado a contabilidad.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Laboratorio (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'lab_jobs',
                        subMenu: 'logistica',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'inventario_logistica',
            },
        ],
    },
    {
        id: 'despachos_domicilios',
        title: 'Despachos y Domicilios (Flota Multi-Sede)',
        routePath: 'Menú lateral izquierdo → Logística & Stock → Despachos y Domicilios',
        summary: 'Asignar domiciliarios activos multi-sede, estados de entrega y reagendamiento.',
        intentPhrases: ['despachos y domicilios', 'asignar domiciliario', 'enviar domicilio', 'domicilio pendiente'],
        keywords: ['domicilio', 'domicilios', 'domiciliario', 'despacho', 'reparto', 'envio'],
        permKey: 'billing',
        erpTab: 'domicilios',
        subMenu: 'logistica',
        topicId: 'inventario_logistica',
        buildReply: () => [
            '**Plan concreto: Despachos y Domicilios**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Logística & Stock → Despachos y Domicilios`',
            '**Cómo funciona:** asignas repartidores activos *(flota compartida multi-sede entre matriz y sucursales)* a pedidos pendientes según su `delivery_status`, controlas entregas en ruta o reagendas con fecha.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Domicilios (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'domicilios',
                        subMenu: 'logistica',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'inventario_logistica',
            },
        ],
    },
    {
        id: 'restaurante_gastronomia',
        title: 'Gastronomía & Mesas: Menú, Insumos, Comandero & KDS',
        routePath: 'Menú lateral izquierdo → Gastronomía & Mesas',
        summary: 'Recetas con descuento por insumo, mesas/comandas y pantalla KDS cocina/barra.',
        intentPhrases: ['pantalla kds', 'comandero y mesas', 'crear menu', 'recetario restaurante', 'gastronomia y mesas'],
        keywords: ['kds', 'comandero', 'mesas', 'recetario', 'insumos', 'cocina', 'platos', 'restaurante'],
        permKey: 'inventory',
        erpTab: 'restaurante_mesas',
        subMenu: 'gastronomia',
        topicId: 'inventario_logistica',
        buildReply: () => [
            '**Plan concreto (Gastronomía): Menú, Insumos, Mesas y Pantalla KDS**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Gastronomía & Mesas` *(disponible en tiendas categoría Restaurante/Gastronomía)*',
            '**4 herramientas integradas:** `Crear Menú & Recetario` *(asocia gramos/unidades de insumos a cada plato)*, `Inventario de Insumos`, `Comandero & Mesas` *(toma pedidos, divide cuentas y pasa a cobro)* y `Pantalla KDS (Cocina/Barra)`.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Gastronomía (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'restaurante_mesas',
                        subMenu: 'gastronomia',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'inventario_logistica',
            },
        ],
    },
    {
        id: 'clientes_crm_difusion',
        title: 'Directorio de Clientes CRM, Campañas & Difusión WhatsApp',
        routePath: 'Menú lateral izquierdo → Clientes & Difusión → Directorio de Clientes / Difusión Promocional',
        summary: 'Gestión de base de clientes, segmentación y envíos promocionales Meta Cloud API.',
        intentPhrases: ['directorio de clientes', 'difusion promocional', 'campanas de campo', 'metas y ventas'],
        keywords: ['clientes', 'crm', 'difusion', 'campanas', 'segmento', 'metas'],
        permKey: 'customers',
        erpTab: 'clientes',
        subMenu: 'marketing',
        topicId: 'crm_equipo',
        buildReply: () => [
            '**Plan concreto: Clientes CRM y Difusión Promocional**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Clientes & Difusión` (`Directorio de Clientes`, `Difusión Promocional`, `Campañas de Campo` en óptica y `Metas & Ventas Personal`).',
            '**Ventaja operativa:** el **Directorio de Clientes** alimenta el autocompletado en mostrador POS, la Cartera y permite que el Bot de WhatsApp reconozca al cliente y envíe recordatorios automáticos.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Clientes (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'clientes',
                        subMenu: 'marketing',
                    },
                ]
                : []),
            {
                label: 'Practicar CRM en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'crm_equipo',
            },
        ],
    },
    {
        id: 'citas_agenda_formulas',
        title: 'Programación de Citas / Reservas & Optometría (Fórmulas)',
        routePath: 'Menú lateral izquierdo → Citas & Salud Visual (o Agenda / Reservas)',
        summary: 'Agendamiento sin choques, recordatorios $0 tokens e historia clínica de fórmulas.',
        intentPhrases: ['programacion de citas', 'agendar cita', 'formula medica', 'optometria formulas', 'historia clinica'],
        keywords: ['cita', 'citas', 'agenda', 'reservas', 'optometria', 'formula', 'formulas', 'paciente'],
        permKey: 'customers',
        erpTab: 'agenda',
        subMenu: 'citas',
        topicId: 'crm_equipo',
        buildReply: () => [
            '**Plan concreto: Citas / Agenda y Optometría (Fórmulas)**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Citas & Salud Visual` *(o `Agenda` / `Reservas` según tu negocio)*',
            '**Qué puedes hacer:** programar citas *(con recordatorios automáticos vía Meta Cloud API sin gastar tokens IA)* y, en ópticas, registrar **Fórmulas** *(esfera, cilindro, eje, adición, DP)* e historia clínica separada del pagador en factura.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Agenda / Citas (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'agenda',
                        subMenu: 'citas',
                    },
                ]
                : []),
            {
                label: 'Practicar Citas & Fórmulas ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'crm_equipo',
            },
        ],
    },
    {
        id: 'personal_turnos_adelantos',
        title: 'Personal, Control de Asistencia (QR/Celular) & Adelantos',
        routePath: 'Menú lateral izquierdo → Personal & Seguridad → Administración de Personal',
        summary: 'Crear colaboradores, turnos marcados desde App, retardos y vales/adelantos en efectivo.',
        intentPhrases: [
            'administracion de personal',
            'control de asistencia',
            'marcar turno',
            'adelanto a empleado',
            'prestamo a empleado',
            'crear empleado',
        ],
        keywords: ['empleado', 'empleados', 'personal', 'asistencia', 'fichajes', 'retardos', 'adelanto', 'almuerzo'],
        permKey: 'settings',
        erpTab: 'empleados',
        subMenu: 'personal',
        topicId: 'crm_equipo',
        buildReply: () => [
            '**Plan concreto: Personal, Asistencia y Adelantos**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Personal & Seguridad → Administración de Personal`',
            '**Pestañas operativas:**',
            '1. **Lista de Colaboradores:** fichas, rol, salario base y comisiones.',
            '2. **Turnos / Asistencia:** registros de entrada, almuerzo y salida desde App/QR, control de retardos y horas de la semana.',
            '3. **Adelantos:** registra entregas en efectivo *(conectadas al Arqueo de Caja)* que luego se descuentan en la liquidación de nómina.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Personal (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'empleados',
                        subMenu: 'personal',
                    },
                ]
                : []),
            {
                label: 'Practicar Equipo en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'crm_equipo',
            },
        ],
    },
    {
        id: 'nomina_electronica_cune',
        title: 'Liquidación de Nómina & Transmisión CUNE DIAN',
        routePath: 'Menú lateral izquierdo → Personal & Seguridad → Administración de Personal (Nómina)',
        summary: 'Liquidación persistida Colombia (tope Art. 114-1 E.T.) y bolsa separada CUNE.',
        intentPhrases: ['nomina electronica', 'liquidar nomina', 'cune dian', 'transmitir cune'],
        keywords: ['nomina', 'cune', 'desprendible', 'seguridad social', '114-1'],
        permKey: 'settings',
        erpTab: 'empleados',
        subMenu: 'personal',
        topicId: 'crm_equipo',
        buildReply: () => [
            '**Plan concreto: Nómina & Nómina Electrónica (CUNE DIAN)**',
            '📍 **Ruta real:** `Personal & Seguridad → Administración de Personal → pestaña Nómina DIAN / Liquidación`',
            '**Reglas reales del sistema:**',
            '1. Aplica parametrización Colombia con tope **Art. 114-1 E.T. (`10 * SMLMV`)**, comisiones y cruce de adelantos.',
            '2. **Bolsa CUNE separada de Facturas (`FE/DS`):** **Escala** incluye `300 CUNE/año` (~25 colab./mes en el NIT principal); en Esencial/Crecimiento está disponible como Add-on anual (`120 CUNE/año` por `$199.000/año`).',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Personal / Nómina (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'empleados',
                        subMenu: 'personal',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'crm_equipo',
            },
        ],
    },
    {
        id: 'permisos_roles_contador',
        title: 'Accesos, Permisos por Rol, 1 Contador Gratis & Auditoría',
        routePath: 'Menú lateral izquierdo → Personal & Seguridad → Accesos y Permisos',
        summary: 'Crear usuarios, aislar gastos a vendedores, rol 1 Contador Gratis y Trazabilidad.',
        intentPhrases: [
            'accesos y permisos',
            'crear usuario',
            'contador gratis',
            'rol contador',
            'trazabilidad y auditoria',
            'quitar permiso',
        ],
        keywords: ['permiso', 'permisos', 'usuario', 'usuarios', 'rol', 'contador', 'auditoria', 'trazabilidad'],
        permKey: 'settings',
        erpTab: 'usuarios',
        subMenu: 'personal',
        topicId: 'crm_equipo',
        buildReply: () => [
            '**Plan concreto: Accesos, Roles y 1 Contador Gratis**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Personal & Seguridad → Accesos y Permisos` *(y `Trazabilidad & Auditoría`)*',
            '**Reglas reales de seguridad:**',
            '1. **Vendedores y Recepción:** no tienen permiso a `Registro de Gastos` por defecto para blindar la caja y utilidades.',
            '2. **1 Contador Gratis (todos los planes):** al asignar rol `contabilidad` / `contador`, **no consume cupo** de usuarios operativos (ni siquiera el límite de 3 en Esencial) y accede solo a módulos fiscales/contables, bloqueado de POS, inventario, RRHH y WhatsApp.',
            '3. Cada creación, cambio o anulación queda registrado con usuario y hora en **Trazabilidad & Auditoría**.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Accesos y Permisos (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'usuarios',
                        subMenu: 'personal',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'crm_equipo',
            },
        ],
    },
    {
        id: 'config_empresa_impresion_sedes',
        title: 'Empresa, Impuestos, Gmail, MFA, Sedes & Impresión Térmica',
        routePath: 'Menú lateral izquierdo → Datos de la Empresa',
        summary: 'Perfil fiscal, correo Gmail, MFA, FrantPrintAgent.exe, stickers 4BARCODE y + Nueva Sede.',
        intentPhrases: [
            'impresion termica',
            'impresora termica',
            'frantprintagent',
            'codigo de barras',
            'imprimir tirilla',
            'imprimir factura',
            'imprimir stickers',
            'imprimir etiquetas',
            'conectar gmail',
            'activar mfa',
            'nueva sede',
            'regimen tributario',
            'datos de la empresa',
        ],
        keywords: ['impresora', 'imprimir', 'imprimo', 'etiquetas', 'stickers', 'tirilla', '4barcode', 'frantprintagent', 'gmail', 'mfa', '2fa', 'sede', 'logo', 'impuesto', 'iva', 'inc'],
        permKey: 'settings',
        erpTab: 'configuracion',
        subMenu: 'empresa',
        storeSubTab: 'profile',
        topicId: 'config_avanzada',
        buildReply: () => [
            '**Plan concreto: Configuración de Empresa, Sedes e Impresión Térmica**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Datos de la Empresa`',
            '**Submódulos clave:**',
            '1. **Perfil & Razón Social:** define categoría del negocio, NIT, **Régimen Tributario real** (`IVA`, `INC`, `No Responsable`, `Régimen Simple`), logo y **Cuentas Bancarias**.',
            '2. **Seguridad & MFA** y **Correo & Gmail:** protege tu sesión (App Auth / OTP correo / códigos de respaldo) y autoriza Gmail para enviar facturas PDF/XML.',
            '3. **Impresión Térmica:** instala `FrantPrintAgent.exe` en Windows para imprimir tirillas POS (58mm/80mm) en 1 clic y etiquetas `4BARCODE`.',
            '4. **+ Nueva Sede:** crea sucursales *(comparten bolsa DIAN en mismo NIT; NIT independiente disponible en Escala)*.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Datos de la Empresa (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'configuracion',
                        subMenu: 'empresa',
                        storeSubTab: 'profile',
                    },
                ]
                : []),
            {
                label: 'Practicar Empresa 360° ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'config_avanzada',
            },
        ],
    },
    {
        id: 'agente_whatsapp_ai',
        title: 'Configuración Agente IA WhatsApp (Modo Dueño) & Consumo',
        routePath: 'Menú lateral izquierdo → Configuración Agente IA',
        summary: 'Conexión Meta Cloud API, flujos deterministas $0 tokens, audios y recargas IA.',
        intentPhrases: ['agente ia', 'bot de whatsapp', 'configurar whatsapp', 'modo dueno', 'recarga ia', 'turnos ia'],
        keywords: ['whatsapp', 'waba', 'meta cloud', 'audios', 'recarga', '29900', 'bot whatsapp'],
        permKey: 'settings',
        erpTab: 'resumen',
        topicId: 'whatsapp_ia',
        buildReply: () => [
            '**Plan concreto: Configuración Agente IA & WhatsApp Oficial**',
            '📍 **Ruta real:** `Menú lateral izquierdo → Configuración Agente IA`',
            '**Cómo funciona y cuida tu cupo:**',
            '1. **Flujos deterministas ($0 tokens IA):** saludo, menús/botones, selección de sede/catálogo, envío de PDF/XML tras cobro y recordatorios automáticos de citas/cartera corren a `$0` sin consumir turnos IA.',
            '2. **Consumo IA y Audios:** cada respuesta conversacional consume `1` turno; cada audio resta `1` del tope de audios + `1` turno IA. Al llegar al `80%` recibe aviso el Admin; al `100%` pasa a modo determinista + humano *(o recarga mensual `+1.000 turnos / +200 audios` por `$29.900`)*.',
            '3. Los costos Meta `UTILITY` (~$3 COP fuera de ventana 24h) se facturan directo en tu cuenta Meta Business.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ir a Config. Agente IA (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'resumen',
                    },
                ]
                : []),
            {
                label: 'Practicar Agente IA & Dueño ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'whatsapp_ia',
            },
        ],
    },
    {
        id: 'planes_precios_pagos',
        title: 'Planes Oficiales Frant ERP (Trial, Esencial, Crecimiento, Escala) & Pagos',
        routePath: 'Menú lateral izquierdo → Datos de la Empresa → Plan & Suscripción',
        summary: 'Precios con/sin DIAN, sedes, cupos anuales FE/CUNE, turnos IA, add-ons, Davipay y Bold.',
        intentPhrases: [
            'que planes',
            'cuanto cuesta',
            'cuanto vale',
            'planes de frant',
            'plan esencial',
            'plan crecimiento',
            'plan escala',
            'dias gratis',
            'trial 14 dias',
            'arranque 90 dias',
            'cancelar suscripcion',
            'pagar suscripcion',
            'como funciona davipay',
        ],
        keywords: ['plan', 'planes', 'precio', 'precios', 'tarifa', 'esencial', 'crecimiento', 'escala', 'trial', 'suscripcion', 'davipay', 'add-on', 'addon', 'mora'],
        erpTab: 'configuracion',
        subMenu: 'empresa',
        storeSubTab: 'subscription',
        topicId: 'config_avanzada',
        buildReply: () => [
            '**Planes Oficiales Frant ERP (Precios reales en COP)**',
            '📍 **Dónde gestionarlo:** `Menú lateral izquierdo → Datos de la Empresa → Plan & Suscripción`',
            '• **TRIAL (14 Días):** `$0` · 1 sede · 3 usuarios op. + **1 Contador Gratis** · 5 colab. App · Solo **Sandbox DIAN** (0 folios prod.) · 150 turnos IA y 30 audios totales.',
            '• **ESENCIAL:** **`$149.000/mes`** con DIAN | **`$129.000/mes`** sin DIAN | **`$1.428.000/año`** (-20% OFF). 1 sede, 3 usuarios + 1 Contador Gratis, `1.600 docs/año FE/DS`, `500 turnos IA/mes` (`100 audios`). *Sin P&G ni Contabilidad PUC formal.*',
            '• **CRECIMIENTO ⭐:** **`$299.000/mes`** con DIAN | **`$269.000/mes`** sin DIAN | **`$2.868.000/año`** (-20% OFF). **2 sedes** mismo NIT (`+$99k/mes` extra), **usuarios y App ilimitados**, `5.000 docs/año FE/DS`, `1.500 turnos IA/mes` (`300 audios`), **P&G real**, **CxP**, **Exportables Excel** y **Reparto/Domicilios**.',
            '• **ESCALA:** **`$599.000/mes`** tarifa plena (con o sin DIAN / Siigo-Alegra) | **`$5.748.000/año`** (-20% OFF). **3 sedes** (mismo NIT o NIT propio; `+$99k/mes` desde Sede #4), ilimitados, `15.000 FE/DS/año`, `300 CUNE/año`, `4.000 turnos IA/mes` (`800 audios`), **Contabilidad PUC completa + Exógena + Cierres + IA CFO** y **Siigo/Alegra incluido ($0)**.',
            '• **Pagos y Ley 1480:** **Davipay (tarjeta)** da 14 días gratis (con preaviso Día 12, Arranque 90D al Día 15 si lleva DIAN, Mes 12 gratis al cumplir 11 meses y botón **"Cancelar suscripción en 1 clic"**); **Bold (manual PSE/Nequi/Bre-B)** prepaga Trimestre o Año si incluye DIAN.',
        ].join('\n\n'),
        buildActions: (hasPerm) => [
            ...(hasPerm
                ? [
                    {
                        label: 'Ver Mi Plan & Suscripción (ERP)',
                        kind: 'erp_tab',
                        variant: 'primary',
                        tab: 'configuracion',
                        subMenu: 'empresa',
                        storeSubTab: 'subscription',
                    },
                ]
                : []),
            {
                label: 'Practicar en Aprendizaje ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'config_avanzada',
            },
        ],
    },
    {
        id: 'mostrador_360_y_tickets',
        title: 'Mostrador 360°, Solicitudes de Cambio & Tickets Técnicos',
        routePath: 'Menú lateral izquierdo → Mostrador 360° (o barra superior → Asistente IA)',
        summary: 'Atender ventas/caja/cartera en una pantalla, aprobar correcciones y abrir tickets.',
        intentPhrases: [
            'mostrador 360',
            'tablero 360',
            'reportar un fallo',
            'ticket tecnico',
            'abrir ticket',
            'aprobacion de cambios',
            'quien aprueba cambios',
        ],
        keywords: ['mostrador', '360', 'ticket', 'tickets', 'aprobaciones', 'corregir'],
        erpTab: 'cockpit',
        topicId: 'mostrador_360',
        buildReply: () => [
            '**Plan concreto: Mostrador 360°, Aprobaciones IA y Tickets Técnicos**',
            '1. **Mostrador 360°:** primer botón del menú lateral; abre Nueva Factura, Caja y Cartera en popup sobre la misma vista.',
            '2. **Correcciones de datos (Preguntar IA):** si un colaborador necesita cambiar monto/fecha/base inicial o anular factura POS, la IA crea una **Solicitud de Cambio** auditada para que Admin/Gerencia la apruebe en 1 clic en la pestaña **Aprobaciones**.',
            '3. **Fallos técnicos (pestaña Tickets):** reporta errores de sistema, DIAN o impresora; primero corre diagnóstico de solo lectura (sin alterar dinero) y si persiste escala a ingeniería.',
        ].join('\n\n'),
        buildActions: () => [
            {
                label: 'Ir a Mostrador 360° (ERP)',
                kind: 'erp_tab',
                variant: 'primary',
                tab: 'cockpit',
            },
            {
                label: 'Practicar Mostrador 360° ↗',
                kind: 'tutorial_sandbox',
                variant: 'sandbox',
                topicId: 'mostrador_360',
            },
        ],
    },
];
