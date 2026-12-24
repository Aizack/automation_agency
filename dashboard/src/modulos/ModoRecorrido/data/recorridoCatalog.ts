import type { GuideModuleTopic, GuideVertical } from '../types/recorrido.types';

export const GUIDE_TOPICS: GuideModuleTopic[] = [
  {
    id: 'primeros_pasos',
    order: 1,
    title: 'Perfil Comercial, Impuestos & Bancos',
    shortTitle: 'Perfil & Bancos',
    icon: 'tune',
    planBadge: 'Todos los planes',
    xpReward: 100,
    chapterTitle: 'Novato en Ascenso',
    badgeTitle: 'Arquitecto Inicial',
    badgeIcon: 'verified',
    defaultTab: 'configuracion',
    defaultSubMenu: 'empresa',
    introPrompt:
      '¡Hola! Soy FrantBot. Vamos a recorrer tu ERP real paso a paso. En este Capítulo 1 arrancamos directamente en Datos de la Empresa para definir tu sector, impuestos reales y bancos. ¿Empezamos?',
    handoffPrompt:
      'Configura tu categoría de negocio real, régimen tributario y primera cuenta bancaria para arrancar con orden.',
    completionCheer:
      '¡Excelente! Empresa, sector, impuestos reales y bancos entendidos paso a paso. ¡Desbloqueaste "Novato en Ascenso"!',
    summary:
      'Define el sector real de tu empresa, tu régimen tributario DIAN y tus cuentas bancarias destino.',
    roles: ['admin', 'cajero', 'contador'],
    spots: [
      {
        id: 'cfg_menu',
        order: 1,
        buttonLabel: 'Perfil & Razón Social + Bancos',
        areaLabel: 'Datos de la Empresa',
        assistantLine:
          'Define nombre legal, categoría de negocio, NIT, logotipo, tirilla 80mm, régimen tributario real y cuentas bancarias destino.',
        purpose: 'Configura la base legal, fiscal y bancaria antes de cobrar.',
        whenToUse: 'El primer día y cuando abras nuevas cuentas bancarias.',
        systemEffect: 'Adapta el menú lateral al sector, tira PDF/POS y cuadra bancos.',
        selector: '[data-tour="nav-empresa-perfil"]',
        requiredTab: 'configuracion',
        subMenu: 'empresa',
        storeSubTab: 'profile',
      },
    ],
    missionTitle: 'Reto Cap. 1: Sector Real, Impuestos & Bancos',
    missionSteps: [
      {
        id: 'ps_2a',
        actionId: 'cfg_business_category',
        title: 'Paso 1: Elige tu Categoría del Negocio',
        instruction:
          'Abre el selector "Categoría del Negocio *" aquí en el formulario y cambia al tipo de negocio que quieres probar (Óptica, Restaurante, Comercio o Servicios).',
        whatToDo:
          'Eliges tu industria directamente dentro del formulario real de la empresa. Al guardar en el Paso 3, el menú lateral izquierdo y tu catálogo demo cambian solos.',
        whyItMatters:
          'Evita pantallas llenas de cosas que no usas: Restaurante activa Mesas, Menú y Cocina KDS; Óptica activa Fórmulas y Laboratorio; Comercio activa Venta SKU.',
        hint: 'Haz clic en "Categoría del Negocio *" y selecciona una opción diferente.',
        xpStep: 20,
        successFeedback: '¡Categoría seleccionada! Ahora define tu régimen tributario.',
        selector: '[data-tour="select-business-category"]',
        requiredTab: 'configuracion',
        storeSubTab: 'profile',
      },
      {
        id: 'ps_2',
        actionId: 'cfg_tax_regime',
        title: 'Paso 2: Define tu Régimen Tributario Real',
        instruction:
          'Ahora abre "Régimen Tributario *" en Perfil Fiscal y elige cómo tributa tu negocio (No Responsable 0%, Responsable de IVA, Impoconsumo 8% o Régimen Simple).',
        whatToDo:
          'Define la regla impositiva real y verifica si tus precios al público ya incluyen impuesto o si se suma aparte.',
        whyItMatters:
          'Sin esto, muchos programas cobran 19% de IVA por defecto. Configurarlo evita sobrecostos o sanciones ante la DIAN.',
        hint: 'Selecciona una opción en "Régimen Tributario *".',
        xpStep: 25,
        successFeedback: '¡Régimen tributario configurado!',
        selector: '[data-tour="select-tax-regime"]',
        requiredTab: 'configuracion',
        storeSubTab: 'profile',
      },
      {
        id: 'ps_3',
        actionId: 'cfg_save',
        title: 'Paso 3: Guarda la configuración comercial',
        instruction:
          'Pulsa el botón rojo "Guardar Configuración" para aplicar la categoría de negocio, datos legales y régimen fiscal.',
        whatToDo:
          'Aplica tu sector al menú lateral e inventario en vivo y actualiza el encabezado legal de tus facturas.',
        whyItMatters:
          'Todo documento que emitas desde ahora heredará estas reglas automáticamente.',
        hint: 'Botón rojo "Guardar Configuración" al pie de Perfil Fiscal.',
        xpStep: 25,
        successFeedback: '¡Empresa y sector guardados! Mira tu menú adaptado.',
        selector: '[data-tour="btn-save-store-profile"]',
        requiredTab: 'configuracion',
        storeSubTab: 'profile',
      },
      {
        id: 'ps_4',
        actionId: 'cfg_banks',
        title: 'Paso 4: Guarda una Cuenta Bancaria del Negocio',
        instruction:
          'Baja a "Cuentas Bancarias del Negocio", escribe un Número de Cuenta (ej. 123456) y pulsa el botón rojo "Guardar Cuenta".',
        whatToDo:
          'Creas la cuenta real (Bancolombia, Nequi, Daviplata, etc.) donde caen transferencias y consignaciones de caja.',
        whyItMatters:
          'Permite elegir exactamente qué banco recibió cada pago y evita mezclar dinero de gaveta con saldos bancarios.',
        hint: 'Llena el número de cuenta arriba del botón rojo y pulsa "Guardar Cuenta".',
        xpStep: 30,
        successFeedback: '¡Capítulo 1 completado! Desbloqueaste "Novato en Ascenso".',
        selector: '[data-tour="btn-save-bank-account"]',
        requiredTab: 'configuracion',
        storeSubTab: 'profile',
      },
    ],
  },
  {
    id: 'config_avanzada',
    order: 2,
    title: 'Seguridad MFA, Correo, Apariencia, Plan, DIAN & Sedes',
    shortTitle: 'Empresa 360°',
    icon: 'security',
    planBadge: 'Todos los planes',
    xpReward: 120,
    chapterTitle: 'Blindaje Maestro',
    badgeTitle: 'Administrador Total',
    badgeIcon: 'verified_user',
    defaultTab: 'configuracion',
    defaultSubMenu: 'empresa',
    introPrompt:
      '¡Capítulo 2! Seguimos dentro de "Datos de la Empresa" para revisar TODAS sus pestañas y secciones en orden: Seguridad MFA, Correo Gmail, Apariencia, Mi Plan, Impresión Térmica, Habilitación DIAN y Sedes. ¿Vamos?',
    handoffPrompt:
      '¡Excelente! Haz clic en cada pestaña señalada para entrar primero a ver qué trae, revisa qué se configura adentro y sigue al siguiente paso.',
    completionCheer:
      '¡Ya conoces el 100% de la configuración de tu empresa sin redundancias! Eres "Blindaje Maestro".',
    summary:
      'Protege accesos con 2FA, vincula Gmail, ajusta temas, revisa tu plan, calibra impresoras y conecta DIAN en su único sitio oficial.',
    roles: ['admin'],
    spots: [
      {
        id: 'tab_sec',
        order: 1,
        buttonLabel: 'Pestañas de Empresa (MFA / Gmail / Temas / Plan)',
        areaLabel: 'Sub-pestañas Superiores',
        assistantLine:
          'Cada pestaña superior controla un área crítica: seguridad en dos pasos, remitente Gmail, legibilidad en pantalla y suscripción.',
        purpose: 'Organiza toda la configuración técnica sin saturar una sola vista.',
        whenToUse: 'Durante la puesta a punto inicial del negocio.',
        systemEffect: 'Blinda la cuenta y personaliza envíos e interfaz.',
        selector: '[data-tour="tab-store-security"]',
        requiredTab: 'configuracion',
        storeSubTab: 'security',
      },
      {
        id: 'nav_dian',
        order: 2,
        buttonLabel: 'Habilitación DIAN (Factus / Alegra / Siigo)',
        areaLabel: 'Menú Lateral Datos de Empresa',
        assistantLine:
          'Aquí y únicamente aquí eliges Factus API (incluido) o conectas tu cuenta de Alegra o Siigo Nube con envío manual o automático.',
        purpose: 'Evita duplicar configuración electrónica en varias pantallas.',
        whenToUse: 'Cuando vayas a transmitir facturas ante la DIAN.',
        systemEffect: 'Enruta cada venta electrónica al proveedor elegido.',
        selector: '[data-tour="nav-empresa-dian"]',
        requiredTab: 'dian_habilitacion',
        subMenu: 'empresa',
      },
    ],
    missionTitle: 'Reto Cap. 2: Recorre toda la Configuración de Empresa',
    missionSteps: [
      {
        id: 'ce_1',
        actionId: 'go_sec',
        title: 'Paso 1: Haz clic en Seguridad & Autenticación (MFA)',
        instruction:
          'Arriba en las pestañas de Configuración, haz clic en "Seguridad & Autenticación (MFA)".',
        whatToDo:
          'Aún estás en Perfil Comercial; al tocar la pestaña te llevaremos a la pantalla de seguridad para ver los métodos de doble factor.',
        whyItMatters:
          'Primero entras a la pestaña para revisar qué métodos protegen tu usuario administrador.',
        hint: 'Segunda pestaña arriba: "Seguridad & Autenticación (MFA)".',
        xpStep: 10,
        successFeedback: '¡Entraste a Seguridad & MFA!',
        selector: '[data-tour="tab-store-security"]',
        requiredTab: 'configuracion',
        storeSubTab: 'security',
      },
      {
        id: 'ce_1b',
        actionId: 'do_sec',
        title: 'Paso 2: Qué configurar en Seguridad & MFA',
        instruction:
          'Ya estás dentro de Seguridad & Autenticación. Revisa los métodos disponibles y cuándo activarlos.',
        whatToDo:
          '1) Vincula "App Autenticadora (TOTP)" escaneando el QR con Google Authenticator o Authy. 2) Deja activo Email OTP si lo deseas. 3) Pulsa arriba "Generar Códigos de Respaldo" y guárdalos en un lugar seguro.',
        whyItMatters:
          'Tienes un período de gracia de 14 días. Activar MFA impide que alguien entre a anular facturas, sacar reportes o cambiar tus cuentas bancarias incluso si descubre tu contraseña.',
        hint: 'Prueba mirar la cuadrícula o generar códigos de respaldo y pulsa "Ya exploré esta pantalla".',
        xpStep: 10,
        successFeedback: '¡Seguridad MFA comprendida!',
        selector: '[data-tour="panel-mfa-actions"]',
        requiredTab: 'configuracion',
        storeSubTab: 'security',
      },
      {
        id: 'ce_2',
        actionId: 'go_mail',
        title: 'Paso 3: Entra a Canales de Correo (Gmail)',
        instruction:
          'Ahora haz clic arriba en la tercera pestaña: "Canales de Correo (Gmail)".',
        whatToDo:
          'Al hacer clic entrarás al panel de conexión de correo para ver desde dónde salen las facturas enviadas por email.',
        whyItMatters:
          'Permite decidir si usas el correo global del sistema o el Gmail corporativo de tu empresa.',
        hint: 'Tercera pestaña horizontal justo a la derecha de Seguridad (MFA).',
        xpStep: 10,
        successFeedback: '¡Entraste a Canales de Correo!',
        selector: '[data-tour="tab-store-email"]',
        requiredTab: 'configuracion',
        storeSubTab: 'email',
      },
      {
        id: 'ce_2b',
        actionId: 'do_mail',
        title: 'Paso 4: Qué configurar en Canales de Correo (Gmail)',
        instruction:
          'Ya estás dentro de Canales de Correo. Revisa las opciones de conexión y envío de prueba.',
        whatToDo:
          'Si deseas que las facturas salgan desde tu propio Gmail, haz clic en "Conectar con Google" y autoriza el envío. Una vez conectado, usa el campo inferior para mandar un correo de prueba a tu dirección.',
        whyItMatters:
          'Cuando envías facturas desde tu Gmail real, tus clientes te reconocen fácil, el correo no cae en spam y si el cliente responde sobre una cotización o garantía te llega directo a tu bandeja.',
        hint: 'Revisa los botones y beneficios en esta ventana, luego pulsa "Ya exploré esta pantalla".',
        xpStep: 10,
        successFeedback: '¡Correo corporativo comprendido!',
        selector: '[data-tour="panel-email-actions"]',
        requiredTab: 'configuracion',
        storeSubTab: 'email',
      },
      {
        id: 'ce_3',
        actionId: 'go_app',
        title: 'Paso 5: Entra a Apariencia, Temas & Legibilidad',
        instruction:
          'Haz clic arriba en la cuarta pestaña: "Apariencia, Temas & Legibilidad".',
        whatToDo:
          'Vamos a abrir el selector de temas visuales y escala de interfaz para adaptarlo a tu monitor o portátil.',
        whyItMatters:
          'Mejora legibilidad en turnos largos de facturación y en pantallas portátiles pequeñas.',
        hint: 'Cuarta pestaña superior con el distintivo NUEVO.',
        xpStep: 10,
        successFeedback: '¡Entraste a Apariencia & Temas!',
        selector: '[data-tour="tab-store-appearance"]',
        requiredTab: 'configuracion',
        storeSubTab: 'appearance',
      },
      {
        id: 'ce_3b',
        actionId: 'do_app',
        title: 'Paso 6: Qué configurar en Apariencia & Legibilidad',
        instruction:
          'Ya estás dentro de Apariencia. Prueba cambiar tema, escala o tipografía si trabajas en portátil.',
        whatToDo:
          'Elige el tema visual que te dé mejor contraste (ej. Titanium, Paper o Swiss), selecciona escala Compacta/Confort según el tamaño de tu pantalla y tipografía preferida.',
        whyItMatters:
          'En portátiles de 14" con zoom de Windows en 125%–150%, ajustar la escala y legibilidad evita que las tablas contables y el POS se vean apretados.',
        hint: 'Revisa los selectores de tema y pulsa "Ya exploré esta pantalla".',
        xpStep: 10,
        successFeedback: '¡Apariencia configurada!',
        selector: '[data-tour="panel-appearance-actions"]',
        requiredTab: 'configuracion',
        storeSubTab: 'appearance',
      },
      {
        id: 'ce_4',
        actionId: 'go_plan',
        title: 'Paso 7: Entra a Mi Plan & Suscripción',
        instruction:
          'Ahora haz clic arriba en la última pestaña: "Mi Plan & Suscripción".',
        whatToDo:
          'Entrarás al resumen real de tu plan contratado, tus bolsas anuales DIAN/CUNE y tus topes de IA.',
        whyItMatters:
          'Centraliza transparencia de consumos, cambios de plan, recargas de IA y cancelación en 1 clic.',
        hint: 'Quinta pestaña superior derecha: "Mi Plan & Suscripción".',
        xpStep: 10,
        successFeedback: '¡Entraste a Mi Plan & Suscripción!',
        selector: '[data-tour="tab-store-subscription"]',
        requiredTab: 'configuracion',
        storeSubTab: 'subscription',
      },
      {
        id: 'ce_4b',
        actionId: 'do_plan',
        title: 'Paso 8: Entiende Mi Plan, Davipay y Links Bold',
        instruction:
          'Ya estás dentro de Mi Plan & Suscripción. Revisa los bloques de arriba hacia abajo.',
        whatToDo:
          'Arriba ves cuántas facturas/CUDS DIAN, nóminas CUNE y turnos IA te quedan. Más abajo puedes comparar planes Mensual vs Anual (-20%) con Trial 14 días (Davipay). Al final, en bloque colapsado aparte, conectas tu Bold propio solo si quieres generar links de pago para cobrarle a tus clientes.',
        whyItMatters:
          'Controlar tus bolsas evita quedarte sin folios electrónicos a mitad de mes, y separar tu Bold comercial aclara que Bold es opcional para recaudos de tus propios compradores.',
        hint: 'Explora las tarjetas de planes y pulsa "Ya exploré esta pantalla".',
        xpStep: 10,
        successFeedback: '¡Suscripción y bolsas comprendidas!',
        selector: '[data-tour="panel-subscription-actions"]',
        requiredTab: 'configuracion',
        storeSubTab: 'subscription',
      },
      {
        id: 'ce_5',
        actionId: 'go_print',
        title: 'Paso 9: Entra a Impresión Térmica en el menú lateral',
        instruction:
          'Ahora en el menú lateral izquierdo, bajo Datos de la Empresa, haz clic en "Impresión Térmica".',
        whatToDo:
          'Saldremos de las pestañas de perfil hacia la configuración de hardware POS (80mm/58mm y etiquetas).',
        whyItMatters:
          'Configura impresión rápida en mostrador y códigos de barras en bodega.',
        hint: 'Menú oscuro izquierdo → Datos de la Empresa → Impresión Térmica.',
        xpStep: 5,
        successFeedback: '¡Entraste a Impresión Térmica!',
        selector: '[data-tour="nav-empresa-impresion"]',
        requiredTab: 'configuracion',
        subMenu: 'empresa',
        storeSubTab: 'printing',
      },
      {
        id: 'ce_5b',
        actionId: 'do_print',
        title: 'Paso 10: Qué configurar en Impresión Térmica',
        instruction:
          'Ya estás dentro de Impresión Térmica. Revisa ancho de papel y conexión de agente.',
        whatToDo:
          'Selecciona el tamaño de tu impresora térmica (80mm estándar o 58mm portátil), elige tus etiquetas de códigos de barras y descarga FrantPrintAgent si imprimes directo en Windows sin cuadros de diálogo.',
        whyItMatters:
          'Ahorra segundos valiosos en cada cobro de caja y garantiza que tus stickers de referencias salgan centrados para leer con pistola.',
        hint: 'Revisa las opciones térmicas y pulsa "Ya exploré esta pantalla".',
        xpStep: 10,
        successFeedback: '¡Impresión térmica comprendida!',
        selector: '[data-tour="panel-printing-actions"]',
        requiredTab: 'configuracion',
        storeSubTab: 'printing',
      },
      {
        id: 'ce_6',
        actionId: 'go_dian',
        title: 'Paso 11: Entra a Habilitación DIAN en el menú lateral',
        instruction:
          'En el menú lateral izquierdo, haz clic en "Habilitación DIAN" bajo Datos de la Empresa.',
        whatToDo:
          'Abriremos el centro oficial donde se configura Facturación Electrónica (Factus, Alegra o Siigo).',
        whyItMatters:
          'Aquí es donde vive de forma única tu integración electrónica sin repetir configuraciones.',
        hint: 'Menú izquierdo → Datos de la Empresa → Habilitación DIAN.',
        xpStep: 5,
        successFeedback: '¡Entraste a Habilitación DIAN!',
        selector: '[data-tour="nav-empresa-dian"]',
        requiredTab: 'dian_habilitacion',
        subMenu: 'empresa',
      },
      {
        id: 'ce_6b',
        actionId: 'do_dian',
        title: 'Paso 12: Qué hacer en Habilitación DIAN (Factus / Alegra / Siigo)',
        instruction:
          'Ya estás dentro de Habilitación DIAN. Revisa los 3 proveedores disponibles arriba y los 5 pasos del asistente.',
        whatToDo:
          'Elige "Factus API" (incluido con firma electrónica del ERP) si facturas directo con nosotros, o elige "Alegra" / "Siigo Nube" para pegar tus credenciales y probar conexión. En el Paso 4 decides si cada venta se envía Manual (por defecto) o Automática.',
        whyItMatters:
          'Evita enviar borradores por error a la DIAN cuando apenas estás probando o editando precios, manteniendo cumplimiento legal colombiano.',
        hint: 'Explora los proveedores arriba y pulsa "Ya exploré esta pantalla".',
        xpStep: 10,
        successFeedback: '¡Proveedor Electrónico dominado!',
        selector: '[data-tour="panel-dian-providers"]',
        requiredTab: 'dian_habilitacion',
      },
      {
        id: 'ce_7',
        actionId: 'go_branches',
        title: 'Paso 13: Entra a + Nueva Sede en el menú lateral',
        instruction:
          'Para cerrar Datos de la Empresa, haz clic abajo en "+ Nueva Sede" en el menú lateral izquierdo.',
        whatToDo:
          'Conocerás dónde se crean sucursales nuevas (mismo NIT o NIT independiente).',
        whyItMatters:
          'Cuando abras otro punto de venta, todo queda conectado en la misma cuenta sin perder control.',
        hint: 'Último enlace rojo dentro de Datos de la Empresa.',
        xpStep: 5,
        successFeedback: '¡Entraste a + Nueva Sede!',
        selector: '[data-tour="nav-empresa-nueva-sede"]',
        requiredTab: 'nueva_sede',
        subMenu: 'empresa',
      },
      {
        id: 'ce_7b',
        actionId: 'do_branches',
        title: 'Paso 14: Cómo funciona + Nueva Sede',
        instruction:
          'Ya estás dentro de + Nueva Sede. Revisa la diferencia entre Mismo NIT y NIT Independiente.',
        whatToDo:
          'Llena nombre de la sucursal, dirección y teléfono. Marca la casilla de "NIT Propio" solo si esa sede tributa con una razón social/RUT distinto al de la sede matriz (si usan el mismo NIT, comparten cupo DIAN y contabilidad consolidada).',
        whyItMatters:
          'Te permite operar varias tiendas con inventario separado por sede y cambiar entre ellas desde el selector superior con un clic.',
        hint: 'Revisa el formulario y pulsa "Ya exploré esta pantalla".',
        xpStep: 5,
        successFeedback: '¡Capítulo 2 completado! Desbloqueaste "Blindaje Maestro".',
        selector: '[data-tour="panel-nueva-sede-actions"]',
        requiredTab: 'nueva_sede',
      },
    ],
  },
  {
    id: 'facturacion_pos',
    order: 3,
    title: 'Facturación POS Paso a Paso & Cotizaciones',
    shortTitle: 'Facturación & Cot.',
    icon: 'point_of_sale',
    planBadge: 'Todos los planes',
    xpReward: 130,
    chapterTitle: '¡Pero qué listo!',
    badgeTitle: 'Maestro del Mostrador',
    badgeIcon: 'receipt_long',
    defaultTab: 'facturacion',
    defaultSubMenu: 'facturacion',
    introPrompt:
      '¡Capítulo 3! Vamos al módulo de ventas reales: Facturación POS y Cotizaciones. Te guiaré en orden dentro de cada paso del asistente de factura (Cliente → Productos → Pago → Emitir) y luego en Cotizaciones. ¿Vamos?',
    handoffPrompt:
      'Abre Facturación POS en el menú lateral y haz una factura real de prueba siguiendo cada paso.',
    completionCheer:
      '¡Woooow! Emitiste tu factura tutorial completa y sabes usar Cotizaciones sin afectar consecutivos reales. ¡Pero qué listo!',
    summary:
      'Emite ventas POS/DIAN paso a paso adaptadas a tu sector y prepara cotizaciones convertibles a factura.',
    roles: ['admin', 'cajero', 'colaborador'],
    spots: [
      {
        id: 'pos_nav',
        order: 1,
        buttonLabel: 'Facturación POS & DIAN',
        areaLabel: 'Grupo Facturación',
        assistantLine:
          'Muestra historial de facturas, pagos cobrados, envío por correo/WhatsApp, Notas Crédito y acceso a crear nueva venta.',
        purpose: 'Control completo de tus ventas legales e internas.',
        whenToUse: 'Cada venta al público o crédito.',
        systemEffect: 'Descarga stock, mueve caja/banco y genera asiento PUC.',
        selector: '[data-tour="nav-facturacion-pos"]',
        requiredTab: 'facturacion',
        subMenu: 'facturacion',
      },
      {
        id: 'pos_quote',
        order: 2,
        buttonLabel: 'Cotizaciones',
        areaLabel: 'Grupo Facturación',
        assistantLine:
          'Permite enviar propuestas comerciales con validez en días sin descontar mercancía todavía.',
        purpose: 'Cerrar más ventas formales sin desordenar inventario.',
        whenToUse: 'Cuando el cliente pide precio por escrito primero.',
        systemEffect: 'Se convierte en factura formal con un clic al aprobar.',
        selector: '[data-tour="nav-cotizaciones"]',
        requiredTab: 'cotizaciones',
        subMenu: 'facturacion',
      },
    ],
    missionTitle: 'Reto Cap. 3: Factura completa 1-2-3-4 + Cotizaciones',
    missionSteps: [
      {
        id: 'pos_m1',
        actionId: 'pos_nav',
        title: 'Paso 1: Abre Facturación POS & DIAN',
        instruction:
          'Haz clic en "Facturación POS & DIAN" dentro de "Facturación" en el menú lateral izquierdo.',
        whatToDo:
          'Abres el tablero diario de ventas, facturas emitidas, descargas PDF/XML y Notas Crédito.',
        whyItMatters:
          'Es tu punto central de ventas formales e internas ante clientes o la DIAN.',
        hint: 'Menú izquierdo → Facturación → Facturación POS & DIAN.',
        xpStep: 10,
        successFeedback: '¡Entraste a Facturación POS!',
        selector: '[data-tour="nav-facturacion-pos"]',
        requiredTab: 'facturacion',
        subMenu: 'facturacion',
      },
      {
        id: 'pos_m2',
        actionId: 'pos_new_btn',
        title: 'Paso 2: Abre Nueva Factura',
        instruction:
          'Pulsa el botón negro "+ CREAR FACTURA" arriba a la derecha.',
        whatToDo:
          'Abre el asistente de 4 pasos (Cliente → Productos → Pago → Emitir).',
        whyItMatters:
          'Guía al cajero en orden para facturar rápido sin olvidar cédula ni banco de destino.',
        hint: 'Botón negro superior derecho en Facturación.',
        xpStep: 10,
        successFeedback: '¡Ventana de factura abierta!',
        selector: '[data-tour="btn-new-invoice"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m3_newcust',
        actionId: 'pos_new_customer_btn',
        title: 'Paso 3: Opción "+ Nuevo Cliente"',
        instruction:
          'Para registrar un comprador nuevo pulsa "+ Nuevo Cliente" (o pulsa "Saltar" si prefieres probar el autocompletado con un cliente ya guardado).',
        whatToDo:
          'Creas un cliente en CRM sin cerrar la factura; al guardarlo se asigna solo. En niños ante DIAN registra aquí al acudiente pagador.',
        whyItMatters:
          'La factura electrónica nominal exige datos reales del pagador y así el cliente queda guardado para próximas ventas.',
        hint: 'Haz clic en "+ Nuevo Cliente" junto a "1. Datos del Cliente".',
        xpStep: 15,
        successFeedback: '¡Listo! Ahora mira cómo se autocompletan sus datos.',
        selector: '[data-tour="btn-pos-new-customer"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m3_pick',
        actionId: 'pos_pick_customer',
        title: 'Paso 4: Selecciona o Guarda Cliente (Autocompletado)',
        instruction:
          'Si abriste "+ Nuevo Cliente", llena Nombre y pulsa "Guardar y Asignar a Factura". Si no, escribe "Laura" en "Nombre del Cliente *" y haz clic en la sugerencia que aparece debajo.',
        whatToDo:
          'Al hacer clic en cualquier cliente sugerido (o al guardar el nuevo), documento, WhatsApp, correo y dirección se llenan automáticamente en 1 segundo.',
        whyItMatters:
          'Cero re-digitación en mostrador y historial unificado por cliente en CRM y Cartera.',
        hint: 'Guarda el nuevo cliente o haz clic sobre una sugerencia en "Nombre del Cliente *".',
        xpStep: 15,
        successFeedback: '¡Datos del cliente autocompletados al instante!',
        selector:
          '[data-tour="btn-quick-customer-save"], [data-tour="dropdown-pos-customer-option"], [data-tour="input-pos-customer-name"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m3',
        actionId: 'pos_step1_next',
        title: 'Paso 5: Avanza al Paso 2 (Productos)',
        instruction:
          'Con el cliente listo, pulsa el botón negro "SIGUIENTE →" abajo a la derecha.',
        whatToDo:
          'Pasas del comprador al detalle de productos, servicios o fórmula de lentes.',
        whyItMatters:
          'Asegura que toda factura nazca vinculada al tercero correcto antes de cargar ítems.',
        hint: 'Botón negro "SIGUIENTE →" en Paso 1.',
        xpStep: 10,
        successFeedback: '¡Pasaste a Productos / Servicios!',
        selector: '[data-tour="btn-pos-step1-next"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m4',
        actionId: 'pos_add_item',
        title: 'Paso 6: Busca y Elige Producto o Lentes',
        instruction:
          'Escribe el nombre de un producto en "Artículo del Inventario *" (ej. "Montura" o "Tenis") y haz clic en la sugerencia para cargarlo, o pulsa "+ Agregar Otro Producto / Servicio de Lentes".',
        whatToDo:
          'Carga precio, descuento e impuesto real desde tu catálogo SKU, o agrega "Servicio de Lentes" en Óptica.',
        whyItMatters:
          'Descuenta exactamente el stock físico y calcula costos e impuestos reales sin errores manuales.',
        hint: 'Escribe y selecciona un producto del menú o pulsa "+ Agregar Otro Producto / Servicio de Lentes".',
        xpStep: 15,
        successFeedback: '¡Ítems agregados con precio real!',
        selector:
          '[data-tour="dropdown-pos-product-option"], [data-tour="input-pos-product-search"], [data-tour="btn-pos-add-item-or-lens"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m5',
        actionId: 'pos_step2_next',
        title: 'Paso 7: Avanza al Paso 3 (Pago & Envío)',
        instruction:
          'Pulsa el botón negro "SIGUIENTE →" abajo a la derecha para ir a forma de pago.',
        whatToDo:
          'Pasas a definir cómo paga el cliente (contado, banco o cuotas) y si lleva domicilio.',
        whyItMatters:
          'Separa claramente el valor vendido de cómo ingresa el dinero a Caja o Bancos.',
        hint: 'Botón negro "SIGUIENTE →" en Paso 2.',
        xpStep: 10,
        successFeedback: '¡Ya estás en Pago & Envío!',
        selector: '[data-tour="btn-pos-step2-next"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m6_pay',
        actionId: 'pos_select_payment',
        title: 'Paso 8: Elige Método de Pago',
        instruction:
          'Abre el selector "Método de Pago *" y cambia la opción (ej. Transferencia o Crédito Directo) para ver qué campos adicionales habilita.',
        whatToDo:
          'Transferencia permite elegir tu banco destino; Crédito Directo registra solo el abono inicial recibido hoy y envía el saldo a Cartera 1305.',
        whyItMatters:
          'Evita que ventas a cuotas inflen el efectivo del arqueo: solo entra a caja/banco lo realmente abonado hoy.',
        hint: 'Selecciona una opción en "Método de Pago *".',
        xpStep: 15,
        successFeedback: '¡Forma de pago y cuenta configuradas!',
        selector: '[data-tour="select-pos-payment-method"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m6',
        actionId: 'pos_step3_next',
        title: 'Paso 9: Avanza a Confirmar & Emitir',
        instruction:
          'Pulsa "SIGUIENTE →" abajo a la derecha para ver la liquidación final del Paso 4.',
        whatToDo:
          'Te lleva al resumen de ítems, subtotal, impuestos y Total COP antes de emitir.',
        whyItMatters:
          'Es tu último filtro visual para confirmar montos antes de generar el documento.',
        hint: 'Botón negro "SIGUIENTE →" en Paso 3.',
        xpStep: 10,
        successFeedback: '¡Resumen final listo!',
        selector: '[data-tour="btn-pos-step3-next"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m7',
        actionId: 'pos_emit',
        title: 'Paso 10: Emite la Factura',
        instruction:
          'Revisa el total a cobrar y pulsa el botón rojo "EMITIR FACTURA DE VENTA".',
        whatToDo:
          'Genera el comprobante POS/DIAN, rebaja inventario, registra caja o cartera y deja tirilla lista.',
        whyItMatters:
          'Automatiza facturación, contabilidad e inventario con un único clic final.',
        hint: 'Botón rojo "EMITIR FACTURA DE VENTA".',
        xpStep: 10,
        successFeedback: '¡Factura tutorial emitida con éxito!',
        selector: '[data-tour="btn-submit-invoice"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m8',
        actionId: 'pos_quote',
        title: 'Paso 11: Entra a Cotizaciones',
        instruction:
          'Para cerrar ventas antes de facturar, haz clic en "Cotizaciones" en el menú izquierdo.',
        whatToDo:
          'Preparas presupuestos formales con días de validez y envío WhatsApp/PDF sin afectar inventario ni contabilidad hasta que aprueben.',
        whyItMatters:
          'Conviertes cualquier cotización aprobada en factura con 1 clic sin volver a digitar datos.',
        hint: 'Menú izquierdo → Facturación → Cotizaciones.',
        xpStep: 10,
        successFeedback: '¡Capítulo 3 completado! Desbloqueaste "¡Pero qué listo!".',
        selector: '[data-tour="nav-cotizaciones"]',
        requiredTab: 'cotizaciones',
        subMenu: 'facturacion',
      },
    ],
  },
  {
    id: 'arqueo_caja',
    order: 4,
    title: 'Arqueo de Caja & Consignación a Banco',
    shortTitle: 'Arqueo de Caja',
    icon: 'point_of_sale',
    planBadge: 'Esencial+',
    xpReward: 80,
    chapterTitle: 'Maestro del Cuadre',
    badgeTitle: 'Cajero Exacto',
    badgeIcon: 'savings',
    defaultTab: 'arqueo_caja',
    defaultSubMenu: 'facturacion',
    introPrompt:
      '¡Capítulo 4! El error #1 de cualquier negocio es meter entregas de efectivo al banco como "Gasto" y dañar sus utilidades. Vamos directo a Arqueo de Caja para hacerlo bien. ¿Listo?',
    handoffPrompt:
      'Entra a Arqueo de Caja, abre un turno de caja y ubica "Consignar a Banco".',
    completionCheer:
      '¡Caja cuadrada y utilidad intacta! Ahora eres oficialmente "Maestro del Cuadre".',
    summary:
      'Abre y cierra turnos de gaveta al centavo y traslada efectivo al banco sin crear gastos falsos.',
    roles: ['admin', 'cajero', 'contador'],
    spots: [
      {
        id: 'cash_nav',
        order: 1,
        buttonLabel: 'Arqueo de Caja',
        areaLabel: 'Grupo Facturación',
        assistantLine:
          'Muestra cuánto efectivo físico debería haber en gaveta sumando base + ventas en efectivo + abonos - gastos en efectivo - consignaciones.',
        purpose: 'Control diario de gaveta y cierre por conteo de billetes.',
        whenToUse: 'Cada inicio y cierre de turno o relevo entre cajeros.',
        systemEffect: 'Registra sobrante/faltante automático en contabilidad si hay diferencia.',
        selector: '[data-tour="nav-caja"]',
        requiredTab: 'arqueo_caja',
        subMenu: 'facturacion',
      },
    ],
    missionTitle: 'Reto Cap. 4: Abre turno y ubica Consignar a Banco',
    missionSteps: [
      {
        id: 'cash_m1',
        actionId: 'cash_nav',
        title: 'Paso 1: Entra a Arqueo de Caja',
        instruction:
          'Haz clic en "Arqueo de Caja" dentro de "Facturación" en el menú lateral izquierdo.',
        whatToDo:
          'Entrarás al tablero en vivo del turno actual con la base inicial, recaudos del día y egresos en efectivo.',
        whyItMatters:
          'Te da control real minuto a minuto del efectivo físico antes de cerrar la tienda.',
        hint: 'Menú izquierdo → Facturación → Arqueo de Caja.',
        xpStep: 25,
        successFeedback: '¡Entraste a Arqueo de Caja!',
        selector: '[data-tour="nav-caja"]',
        requiredTab: 'arqueo_caja',
        subMenu: 'facturacion',
      },
      {
        id: 'cash_m2',
        actionId: 'cash_open',
        title: 'Paso 2: Cómo Iniciar y Cerrar Caja del Día',
        instruction:
          'Haz clic en el botón verde "Iniciar Caja del Día" arriba a la derecha para ver el formulario de base.',
        whatToDo:
          'Cada jornada el cajero cuenta el sencillo con el que abre gaveta (el sistema te sugiere el cierre de ayer) e inicia el turno. Al terminar el día, usa el botón rojo de Cierre contando billetes y monedas reales.',
        whyItMatters:
          'Si hay diferencias de arqueo mayores a $1, el sistema genera el asiento automático de Faltante (PUC 539595) o Sobrante (PUC 429581) sin ocultar descuadres.',
        hint: 'Pulsa el botón verde "Iniciar Caja del Día" arriba a la derecha.',
        xpStep: 30,
        successFeedback: '¡Botón de turno ubicado!',
        selector: '[data-tour="btn-cash-open"]',
        requiredTab: 'arqueo_caja',
      },
      {
        id: 'cash_m3',
        actionId: 'cash_transfer',
        title: 'Paso 3: Regla de Oro — "Consignar a Banco"',
        instruction:
          'Ahora haz clic en "Consignar a Banco" al lado de Iniciar/Cerrar Caja.',
        whatToDo:
          'Cada vez que saques efectivo de la gaveta para consignar a Bancolombia/Nequi o entregar efectivo al dueño para el banco del negocio, regístralo aquí eligiendo cuenta destino y monto.',
        whyItMatters:
          'Consignar plata propia del negocio NO es un gasto: mueve saldo de Caja (110505) a Banco (1110/1120) y rebaja el efectivo esperado de gaveta SIN restarle ganancias a tu Estado de Resultados (P&G).',
        hint: 'Pulsa "Consignar a Banco" en la parte superior derecha.',
        xpStep: 25,
        successFeedback: '¡Capítulo 4 completado! Eres "Maestro del Cuadre".',
        selector: '[data-tour="btn-cash-transfer"]',
        requiredTab: 'arqueo_caja',
      },
    ],
  },
  {
    id: 'gastos_cuds',
    order: 5,
    title: 'Registro de Gastos & Documentos Soporte (CUDS)',
    shortTitle: 'Gastos & CUDS',
    icon: 'receipt_long',
    planBadge: 'Esencial+',
    xpReward: 90,
    chapterTitle: 'Cazador de Soportes',
    badgeTitle: 'Control de Egresos',
    badgeIcon: 'fact_check',
    defaultTab: 'registro_gastos',
    defaultSubMenu: 'finanzas',
    introPrompt:
      '¡Capítulo 5! Aquí ves los dos módulos reales de egresos: "Registro de Gastos" (arriendos, nómina, servicios) y "Documentos Soporte CUDS" (cuando pagas a alguien sin factura electrónica). ¿Vamos?',
    handoffPrompt:
      'Entra a Registro de Gastos, revisa su formulario PUC y salta después a Documentos Soporte.',
    completionCheer:
      '¡Egresos 100% ordenados y respaldados ante la DIAN sin dobles asientos! Eres "Cazador de Soportes".',
    summary:
      'Clasifica egresos por cuenta PUC y medio de pago real, y transmite CUDS legales Res. 000167/2021.',
    roles: ['admin', 'contador', 'cajero'],
    spots: [
      {
        id: 'exp_nav',
        order: 1,
        buttonLabel: 'Registro de Gastos',
        areaLabel: 'Grupo Finanzas',
        assistantLine:
          'Solo para egresos reales del negocio: servicios, arriendo, papelería, honorarios (y recuerda: gastos personales del dueño deben aclararse como retiro/préstamo o gasto validado, nunca disfrazar consignaciones).',
        purpose: 'Alimenta costos y gastos deducibles reales en P&G y Contabilidad.',
        whenToUse: 'Cuando el negocio paga o causa un gasto real.',
        systemEffect: 'Descuenta de Caja 110505, Banco o genera CxP 2335 si es Por Pagar.',
        selector: '[data-tour="nav-gastos"]',
        requiredTab: 'registro_gastos',
        subMenu: 'finanzas',
      },
      {
        id: 'cuds_nav',
        order: 2,
        buttonLabel: 'Documentos Soporte (CUDS)',
        areaLabel: 'Grupo Facturación',
        assistantLine:
          'Emite documento soporte electrónico ante la DIAN cuando compras a personas naturales o independientes no obligados a facturar.',
        purpose: 'Permite descontar legalmente ese gasto en Renta.',
        whenToUse: 'Fletes, arreglos técnicos, servicios sin factura electrónica.',
        systemEffect: 'Genera CUDS sin duplicar la causación si se enlaza con gastos.',
        selector: '[data-tour="nav-doc-soporte"]',
        requiredTab: 'documentos_soporte',
        subMenu: 'facturacion',
      },
    ],
    missionTitle: 'Reto Cap. 5: Domina Gastos y Documentos Soporte',
    missionSteps: [
      {
        id: 'exp_m1',
        actionId: 'exp_nav',
        title: 'Paso 1: Abre Registro de Gastos',
        instruction:
          'Haz clic en "Registro de Gastos" dentro de "Finanzas" en el menú lateral izquierdo.',
        whatToDo:
          'Abriremos la vista de egresos fijos y ocasionales del mes, con historial y control antifraude.',
        whyItMatters:
          'Vendedores y recepción no tienen permiso aquí por defecto para proteger los márgenes y la caja de la tienda.',
        hint: 'Menú izquierdo → Finanzas → Registro de Gastos.',
        xpStep: 20,
        successFeedback: '¡Entraste a Registro de Gastos!',
        selector: '[data-tour="nav-gastos"]',
        requiredTab: 'registro_gastos',
        subMenu: 'finanzas',
      },
      {
        id: 'exp_m2',
        actionId: 'exp_form',
        title: 'Paso 2: Cómo registrar bien un Gasto',
        instruction:
          'Ya estás dentro de Registro de Gastos. Explora el formulario de la izquierda.',
        whatToDo:
          'Elige si es Fijo Recurrente o Ocasional, selecciona la categoría PUC exacta, ingresa valor, retención si aplica, adjunta foto de factura y selecciona medio real: Efectivo (sale de Arqueo 110505), Transferencia (Banco) o Por Pagar / Crédito (crea CxP 2335).',
        whyItMatters:
          'Si pagas en efectivo un domicilio de insumos, al elegir Efectivo se descuenta automáticamente del Arqueo del Día sin tener que hacer cuentas manuales ni inventar descuadres.',
        hint: 'Revisa los campos del formulario izquierdo y pulsa "Ya exploré esta pantalla".',
        xpStep: 30,
        successFeedback: '¡Registro de Gastos entendido!',
        selector: '[data-tour="form-new-expense"]',
        requiredTab: 'registro_gastos',
      },
      {
        id: 'exp_m3',
        actionId: 'cuds_nav',
        title: 'Paso 3: Abre Documentos Soporte en el menú lateral',
        instruction:
          'Ahora ve al menú lateral → "Facturación" → haz clic en "Documentos Soporte".',
        whatToDo:
          'Entraremos al módulo oficial de Documentos Soporte en Adquisiciones con Sujetos No Obligados (CUDS).',
        whyItMatters:
          'Separa el soporte fiscal DIAN (CUDS) del registro interno para que la contabilidad nunca duplique el gasto.',
        hint: 'Menú izquierdo → Facturación → Documentos Soporte.',
        xpStep: 20,
        successFeedback: '¡Entraste a Documentos Soporte!',
        selector: '[data-tour="nav-doc-soporte"]',
        requiredTab: 'documentos_soporte',
        subMenu: 'facturacion',
      },
      {
        id: 'exp_m4',
        actionId: 'cuds_create',
        title: 'Paso 4: Revisa Crear Documento Soporte (CUDS)',
        instruction:
          'Haz clic en el botón rojo "Crear Documento Soporte" arriba a la derecha.',
        whatToDo:
          'Ahí ingresas NIT/Cédula del proveedor no obligado a facturar (ej. mensajero independiente o técnico), concepto, valor y retención. Si tienes paquete Factus activo, genera CUDS oficial DIAN consumiendo 1 folio de tu bolsa anual.',
        whyItMatters:
          'Sin Documento Soporte Electrónico, la DIAN rechaza esos gastos como deducibles al cierre fiscal del año.',
        hint: 'Botón rojo "Crear Documento Soporte" arriba a la derecha.',
        xpStep: 20,
        successFeedback: '¡Capítulo 5 completado! Eres "Cazador de Soportes".',
        selector: '[data-tour="btn-new-cuds"]',
        requiredTab: 'documentos_soporte',
      },
    ],
  },
  {
    id: 'inventario_logistica',
    order: 6,
    title: 'Inventario, Proveedores, Producción & Domicilios',
    shortTitle: 'Stock & Logística',
    icon: 'inventory_2',
    planBadge: 'Esencial+',
    xpReward: 110,
    chapterTitle: 'Señor de la Operación',
    badgeTitle: 'Control Logístico',
    badgeIcon: 'local_shipping',
    defaultTab: 'inventario',
    defaultSubMenu: 'logistica',
    introPrompt:
      '¡Capítulo 6! Vamos a recorrer tu bodega, órdenes de compra a proveedores, el módulo operativo propio de tu negocio (Laboratorio o Cocina KDS) y Despachos a Domicilio. ¿Vamos?',
    handoffPrompt:
      'Sigue los botones reales en "Logística & Stock" (y "Gastronomía" si es restaurante) revisando para qué sirve cada pantalla.',
    completionCheer:
      '¡Bodega, compras, taller/cocina y envíos rastreados de principio a fin! Ya eres "Señor de la Operación".',
    summary:
      'Administra existencias, recibe órdenes de compra con costo real y rastrea taller/cocina y domiciliarios.',
    roles: ['admin', 'cajero', 'colaborador'],
    spots: [
      {
        id: 'inv_nav',
        order: 1,
        buttonLabel: 'Inventario / Insumos & Proveedores',
        areaLabel: 'Logística & Stock',
        assistantLine:
          'Controla precios, variantes, etiquetas de código de barras y recepción de órdenes de compra que suman stock y actualizan costo promedio.',
        purpose: 'Mantiene inventario real sincronizado entre compras, POS y WhatsApp.',
        whenToUse: 'Al ingresar mercancía o ajustar precios.',
        systemEffect: 'Evita vender sin stock y registra CxP 2205 al proveedor.',
        selector: '[data-tour="nav-inventario"]',
        requiredTab: 'inventario',
        subMenu: 'logistica',
      },
    ],
    missionTitle: 'Reto Cap. 6: Conecta Stock, Compras y Envíos',
    missionSteps: [
      {
        id: 'inv_m1',
        actionId: 'inv_nav',
        title: 'Paso 1: Entra a Inventario de Productos',
        instruction:
          'Haz clic en "Inventario de Productos" dentro de "Logística & Stock" en el menú lateral.',
        whatToDo:
          'Aquí administras todo tu catálogo (SKU, stock mínimo, precio de venta y costo), buscas por referencia e imprimes stickers térmicos 4BARCODE.',
        whyItMatters:
          'Es la fuente única de verdad de existencias: cada compra recibida suma y cada factura emitida resta automáticamente.',
        hint: 'Menú izquierdo → Logística & Stock → Inventario de Productos.',
        xpStep: 15,
        successFeedback: '¡Entraste a Inventario de Productos!',
        selector: '[data-tour="nav-inventario"]',
        requiredTab: 'inventario',
        subMenu: 'logistica',
      },
      {
        id: 'inv_m2',
        actionId: 'inv_po',
        title: 'Paso 2: Entra a Proveedores y Órdenes',
        instruction:
          'Arriba dentro de Inventario, haz clic en la pestaña "Proveedores y Órdenes".',
        whatToDo:
          'Crea tus proveedores (NIT/teléfono) y registra Órdenes de Compra. Cuando llegue el pedido físico, usa "Recibir Orden" ingresando factura del proveedor, IVA/retenciones y si se pagó o quedó Por Pagar (CxP 2205).',
        whyItMatters:
          'Si subes el stock editando a mano sin Orden de Compra, Contabilidad no sabe cuánto costó ni a quién le debes esa factura.',
        hint: 'Botón blanco "Proveedores y Órdenes" junto a "Catálogo".',
        xpStep: 25,
        successFeedback: '¡Proveedores y Órdenes abiertos!',
        selector: '[data-tour="btn-inv-suppliers"]',
        requiredTab: 'inventario',
      },
      {
        id: 'crm_m1',
        actionId: 'crm_lab_nav',
        title: 'Paso 3: Entra a Trabajos de Laboratorio',
        instruction:
          'Ahora toca "Trabajos de Laboratorio" dentro de "Logística & Stock" en el menú lateral.',
        whatToDo:
          'Abriremos el tablero Kanban del taller donde cada lente facturado queda en seguimiento desde pedido hasta listo para entrega.',
        whyItMatters:
          'Evita perder fórmulas o monturas en laboratorio externo y permite avisar al paciente el día exacto que llegan sus gafas.',
        hint: 'Menú izquierdo → Logística & Stock → Trabajos de Laboratorio.',
        xpStep: 15,
        successFeedback: '¡Entraste a Trabajos de Laboratorio!',
        selector: '[data-tour="nav-lab"]',
        requiredTab: 'lab_jobs',
        subMenu: 'logistica',
      },
      {
        id: 'crm_m1b',
        actionId: 'crm_lab_panel',
        title: 'Paso 4: Cómo gestionar Trabajos de Laboratorio',
        instruction:
          'Ya estás viendo el tablero de Laboratorio. Revisa los estados de cada orden.',
        whatToDo:
          'Cambia estados (Pendiente Envío → En Taller → Listo en Sede → Entregado) con 1 clic y verifica laboratorio asignado o costo del trabajo (que también queda conectado contablemente).',
        whyItMatters:
          'Cruza automáticamente la venta con su costo real de laboratorio (CMV) y le da visibilidad total al equipo en mostrador.',
        hint: 'Revisa la vista de laboratorio y pulsa "Ya exploré esta pantalla".',
        xpStep: 15,
        successFeedback: '¡Laboratorio dominado!',
        selector: '[data-tour="panel-lab-actions"]',
        requiredTab: 'lab_jobs',
      },
      {
        id: 'crm_m2',
        actionId: 'crm_del_nav',
        title: 'Paso 5: Entra a Despachos y Domicilios',
        instruction:
          'En el menú lateral bajo "Logística & Stock", haz clic en "Despachos y Domicilios".',
        whatToDo:
          'Abriremos el panel de seguimiento de envíos y entregas fuera de la tienda.',
        whyItMatters:
          'Conecta en tiempo real la tienda con la App móvil de tus domiciliarios.',
        hint: 'Menú izquierdo → Logística & Stock → Despachos y Domicilios.',
        xpStep: 20,
        successFeedback: '¡Entraste a Despachos y Domicilios!',
        selector: '[data-tour="nav-domicilios"]',
        requiredTab: 'domicilios',
        subMenu: 'logistica',
      },
      {
        id: 'crm_m2b',
        actionId: 'crm_del_panel',
        title: 'Paso 6: Qué controlar en Despachos y Domicilios',
        instruction:
          'Ya estás dentro de Domicilios. Revisa rutas, estado y cobros contraentrega.',
        whatToDo:
          'Asigna dirección y repartidor (compartido entre tus sedes) y monitorea cuáles pedidos llevan saldo pendiente contraentrega hasta marcarse entregados.',
        whyItMatters:
          'Cierra el ciclo completo: ningún domiciliario entrega mercancía sin registrar si cobró en efectivo/transferencia al entregar.',
        hint: 'Revisa el tablero de despachos y pulsa "Ya exploré esta pantalla".',
        xpStep: 20,
        successFeedback: '¡Capítulo 6 completado! Eres "Señor de la Operación".',
        selector: '[data-tour="panel-domicilios-actions"]',
        requiredTab: 'domicilios',
      },
    ],
  },
  {
    id: 'crm_equipo',
    order: 7,
    title: 'Clientes CRM, Difusión, Citas/Fórmulas & Personal',
    shortTitle: 'CRM, Citas & Equipo',
    icon: 'diversity_3',
    planBadge: 'Esencial+',
    xpReward: 110,
    chapterTitle: 'Líder de Equipo',
    badgeTitle: 'Gestión Humana Pro',
    badgeIcon: 'groups',
    defaultTab: 'clientes',
    defaultSubMenu: 'marketing',
    introPrompt:
      '¡Capítulo 7! Veremos cómo gestionar clientes (CRM, campañas y citas/fórmulas) y tu equipo interno (Nómina, Accesos con 1 Contador Gratis y Trazabilidad antifraude). ¿Listo?',
    handoffPrompt:
      'Entra a cada sección siguiendo el menú lateral y revisa qué se configura dentro antes de saltar a la siguiente.',
    completionCheer:
      '¡CRM, citas, nómina y auditoría al 100%! Ahora eres "Líder de Equipo".',
    summary:
      'Centraliza historial de clientes, agenda/historia clínica, liquidación de nómina y bitácora antifraude.',
    roles: ['admin', 'cajero'],
    spots: [
      {
        id: 'crm_nav',
        order: 1,
        buttonLabel: 'Clientes & Difusión + Agenda/Fórmulas',
        areaLabel: 'Menú Lateral',
        assistantLine:
          'Base de clientes con historial, campañas promocionales por WhatsApp, reservas/citas y fórmulas optométricas.',
        purpose: 'Convierte compradores ocasionales en clientes recurrentes.',
        whenToUse: 'Todos los días en atención y seguimiento.',
        systemEffect: 'Conecta citas y fórmulas con ventas.',
        selector: '[data-tour="nav-clientes"]',
        requiredTab: 'clientes',
        subMenu: 'marketing',
      },
    ],
    missionTitle: 'Reto Cap. 7: Recorre Clientes, Agenda, Personal y Auditoría',
    missionSteps: [
      {
        id: 'eq_1',
        actionId: 'eq_clients',
        title: 'Paso 1: Entra a Directorio de Clientes',
        instruction:
          'Haz clic en "Directorio de Clientes" dentro de "Clientes & Difusión" en el menú lateral.',
        whatToDo:
          'Aquí consultas fichas completas de compradores, cédula/NIT, teléfono, saldo histórico y compras pasadas.',
        whyItMatters:
          'Evita crear clientes duplicados en POS y te deja ver rápidamente qué compró cada cliente o cuándo le toca control.',
        hint: 'Menú izquierdo → Clientes & Difusión → Directorio de Clientes.',
        xpStep: 10,
        successFeedback: '¡Entraste a Directorio de Clientes!',
        selector: '[data-tour="nav-clientes"]',
        requiredTab: 'clientes',
        subMenu: 'marketing',
      },
      {
        id: 'eq_1b',
        actionId: 'eq_clients_panel',
        title: 'Paso 2: Cómo aprovechar Directorio de Clientes (CRM)',
        instruction:
          'Ya estás en el CRM. Revisa el listado y ficha de tus clientes.',
        whatToDo:
          'Busca por nombre o documento, actualiza datos fiscales/WhatsApp para envíos futuros y revisa etiquetas/segmentos para promociones.',
        whyItMatters:
          'Tener teléfonos y correos reales aquí hace que el Bot IA de WhatsApp atienda reconociendo al cliente y automatice recordatorios de citas o cartera.',
        hint: 'Revisa tus clientes de prueba y pulsa "Ya exploré esta pantalla".',
        xpStep: 10,
        successFeedback: '¡CRM entendido!',
        selector: '[data-tour="panel-clientes-actions"]',
        requiredTab: 'clientes',
      },
      {
        id: 'eq_2',
        actionId: 'eq_marketing',
        title: 'Paso 3: Entra a Difusión Promocional',
        instruction:
          'Ahora toca "Difusión Promocional" dentro de "Clientes & Difusión" en el menú lateral.',
        whatToDo:
          'Abriremos el panel de campañas promocionales y difusión por WhatsApp oficial.',
        whyItMatters:
          'Te permite reactivar clientes antiguos con campañas segmentadas.',
        hint: 'Menú izquierdo → Clientes & Difusión → Difusión Promocional.',
        xpStep: 10,
        successFeedback: '¡Entraste a Difusión Promocional!',
        selector: '[data-tour="nav-marketing"]',
        requiredTab: 'marketing',
        subMenu: 'marketing',
      },
      {
        id: 'eq_3',
        actionId: 'eq_agenda',
        title: 'Paso 4: Entra a Programación de Citas / Agenda',
        instruction:
          'Ahora toca "Programación de Citas" (o "Reservas de Mesa" / "Agenda Citas") en el menú lateral.',
        whatToDo:
          'Aquí organizas bloques de atención por horario, confirmas reservas y evitas choques de agenda.',
        whyItMatters:
          'Tus recordatorios salen por flujos deterministas ($0 tokens IA) reduciendo inasistencias de última hora.',
        hint: 'Grupo Citas & Salud Visual / Reservas / Agenda en el menú izquierdo.',
        xpStep: 15,
        successFeedback: '¡Agenda abierta!',
        selector: '[data-tour="nav-agenda"]',
        requiredTab: 'agenda',
        subMenu: 'citas',
      },
      {
        id: 'eq_4',
        actionId: 'eq_formulas',
        title: 'Paso 5: Entra a Optometría (Fórmulas)',
        instruction:
          'Toca "Optometría (Fórmulas)" debajo de Programación de Citas.',
        whatToDo:
          'Aquí el optómetra registra esfera, cilindro, eje, adición, DP e historia clínica separando al paciente menor de edad del acudiente pagador de la factura.',
        whyItMatters:
          'Cumple historia clínica optométrica ordenada e imprime fórmulas listas sin mezclar datos tributarios del papá en la factura.',
        hint: 'Debajo de Programación de Citas en Citas & Salud Visual.',
        xpStep: 15,
        successFeedback: '¡Módulo de Fórmulas visto!',
        selector: '[data-tour="nav-formulas"]',
        requiredTab: 'formulas',
        subMenu: 'citas',
      },
      {
        id: 'eq_5',
        actionId: 'eq_employees',
        title: 'Paso 6: Entra a Administración de Personal',
        instruction:
          'Ahora despliega "Personal & Seguridad" y haz clic en "Administración de Personal".',
        whatToDo:
          'Abriremos el módulo completo de colaboradores, horarios, turnos marcados desde el celular, comisiones y liquidación de nómina / CUNE.',
        whyItMatters:
          'Centraliza asistencia real, adelantos de nómina en efectivo y liquidación Colombia con tope Art. 114-1 E.T.',
        hint: 'Menú izquierdo → Personal & Seguridad → Administración de Personal.',
        xpStep: 10,
        successFeedback: '¡Entraste a Administración de Personal!',
        selector: '[data-tour="nav-empleados"]',
        requiredTab: 'empleados',
        subMenu: 'personal',
      },
      {
        id: 'eq_5b',
        actionId: 'eq_employees_panel',
        title: 'Paso 7: Qué haces en Administración de Personal',
        instruction:
          'Ya estás dentro de Personal. Revisa las pestañas de Colaboradores, Turnos y Nómina.',
        whatToDo:
          'Creas empleados con su rol y salario base, revisas sus turnos/almuerzos marcados con QR/App, otorgas adelantos y liquidas nómina mensual/quincenal (con transmisión CUNE DIAN en Plan Escala o Add-on).',
        whyItMatters:
          'Cada nómina cerrada genera su asiento contable y descuenta adelantos entregados sin planillas manuales en Excel.',
        hint: 'Explora las tarjetas/pestañas de personal y pulsa "Ya exploré esta pantalla".',
        xpStep: 10,
        successFeedback: '¡Personal y Nómina comprendidos!',
        selector: '[data-tour="panel-empleados-actions"]',
        requiredTab: 'empleados',
      },
      {
        id: 'eq_6',
        actionId: 'eq_users',
        title: 'Paso 8: Entra a Accesos y Permisos',
        instruction:
          'Ahora toca "Accesos y Permisos" dentro de "Personal & Seguridad" en el menú lateral.',
        whatToDo:
          'Aquí asignas usuario/contraseña a vendedores, cajeros, domiciliarios y a tu 1 Contador Gratis (que no ocupa cupos operativos).',
        whyItMatters:
          'Aislamiento estricto: un vendedor solo factura y consulta catálogo, pero no puede ver utilidades ni borrar gastos o modificar cuentas bancarias.',
        hint: 'Menú izquierdo → Personal & Seguridad → Accesos y Permisos.',
        xpStep: 15,
        successFeedback: '¡Permisos revisados!',
        selector: '[data-tour="nav-usuarios"]',
        requiredTab: 'usuarios',
        subMenu: 'personal',
      },
      {
        id: 'eq_7',
        actionId: 'eq_audit',
        title: 'Paso 9: Entra a Trazabilidad & Auditoría',
        instruction:
          'Finaliza tocando "Trazabilidad & Auditoría" en "Personal & Seguridad".',
        whatToDo:
          'Muestra el registro histórico inmutable de quién creó, editó o anuló facturas, gastos, traslados y ajustes.',
        whyItMatters:
          'Antifraude total: ante cualquier duda en inventario o caja, siempre sabes qué usuario hizo la acción, a qué hora y desde qué sede.',
        hint: 'Debajo de Accesos y Permisos.',
        xpStep: 15,
        successFeedback: '¡Capítulo 7 completado! Desbloqueaste "Líder de Equipo".',
        selector: '[data-tour="nav-trazabilidad"]',
        requiredTab: 'trazabilidad',
        subMenu: 'personal',
      },
    ],
  },
  {
    id: 'finanzas_contabilidad',
    order: 8,
    title: 'Cartera, Contabilidad PUC & Planeación IA CFO',
    shortTitle: 'Contabilidad & CFO',
    icon: 'account_balance',
    planBadge: 'Crecimiento+',
    xpReward: 90,
    chapterTitle: 'Tiburón Financiero',
    badgeTitle: 'Director Financiero',
    badgeIcon: 'analytics',
    defaultTab: 'cartera',
    defaultSubMenu: 'facturacion',
    introPrompt:
      '¡Capítulo 8! Ahora entramos al cerebro financiero: Cartera de Cobros, Contabilidad PUC automática y Planeación Empresarial (IA CFO). Te explico exactamente qué revisar en cada una. ¿Vamos?',
    handoffPrompt:
      'Abre cada módulo financiero, revisa sus pestañas internas (Bancos, Pasarelas 1115, CxP, Préstamos, Exógena) y continúa.',
    completionCheer:
      '¡Cartera, partida doble y flujo de caja dominados! Eres todo un "Tiburón Financiero".',
    summary:
      'Cobra abonos de cartera, audita PUC/Exógena 1001–1009 y simula liquidez real a 30/60/90 días.',
    roles: ['admin', 'contador'],
    spots: [
      {
        id: 'fin_cont',
        order: 1,
        buttonLabel: 'Contabilidad (P&G, PUC, Tesorería, Exógena)',
        areaLabel: 'Grupo Finanzas',
        assistantLine:
          'Consolida automáticamente cada venta, gasto, nómina y traslado en partida doble sin digitar comprobantes a mano.',
        purpose: 'Entrega balances listos y planos Exógena a tu contador.',
        whenToUse: 'Cierres mensuales o revisiones contables.',
        systemEffect: 'Mantiene Débitos = Créditos y bloquea períodos cerrados.',
        selector: '[data-tour="nav-contabilidad"]',
        requiredTab: 'contabilidad',
        subMenu: 'finanzas',
      },
    ],
    missionTitle: 'Reto Cap. 8: Domina Cartera, Contabilidad y Planeación',
    missionSteps: [
      {
        id: 'fin_m1',
        actionId: 'fin_cartera_nav',
        title: 'Paso 1: Entra a Cartera de Cobros',
        instruction:
          'Haz clic en "Cartera de Cobros" dentro de "Facturación" en el menú lateral izquierdo.',
        whatToDo:
          'Verás todas las facturas a crédito o por cuotas con su saldo pendiente y fecha de vencimiento.',
        whyItMatters:
          'Permite controlar cobranzas sin volver a sumar la venta completa en los ingresos del mes.',
        hint: 'Menú izquierdo → Facturación → Cartera de Cobros.',
        xpStep: 15,
        successFeedback: '¡Entraste a Cartera de Cobros!',
        selector: '[data-tour="nav-cartera"]',
        requiredTab: 'cartera',
        subMenu: 'facturacion',
      },
      {
        id: 'fin_m1b',
        actionId: 'fin_cartera_panel',
        title: 'Paso 2: Cómo registrar abonos en Cartera',
        instruction:
          'Ya estás dentro de Cartera. Revisa cómo se cobra una cuota pendiente.',
        whatToDo:
          'Elige la factura con saldo pendiente, presiona abonar/pagar cuota, indica el monto y si entró en Efectivo (suma al arqueo de hoy) o Transferencia (elige exactamente el Banco destino).',
        whyItMatters:
          'Rebaja la cuenta 130505 Clientes contra Caja/Banco en el asiento contable sin duplicar la venta original.',
        hint: 'Revisa las facturas pendientes y pulsa "Ya exploré esta pantalla".',
        xpStep: 15,
        successFeedback: '¡Cartera dominada!',
        selector: '[data-tour="panel-cartera-actions"]',
        requiredTab: 'cartera',
      },
      {
        id: 'fin_m2',
        actionId: 'fin_contabilidad_nav',
        title: 'Paso 3: Entra a Contabilidad en el menú lateral',
        instruction:
          'Ahora haz clic en "Contabilidad" dentro de "Finanzas" en el menú lateral izquierdo.',
        whatToDo:
          'Abriremos el módulo contable completo (disponible en Crecimiento para P&G/CxP/Exportables y full PUC/Exógena en Escala).',
        whyItMatters:
          'Tu contador entra aquí directo sin pedirte archivos desordenados ni cruzar WhatsApps.',
        hint: 'Menú izquierdo → Finanzas → Contabilidad.',
        xpStep: 15,
        successFeedback: '¡Entraste a Contabilidad!',
        selector: '[data-tour="nav-contabilidad"]',
        requiredTab: 'contabilidad',
        subMenu: 'finanzas',
      },
      {
        id: 'fin_m2b',
        actionId: 'fin_contabilidad_panel',
        title: 'Paso 4: Qué hace cada pestaña de Contabilidad',
        instruction:
          'Ya estás dentro de Contabilidad. Mira sus pestañas superiores y pruébalas con libertad.',
        whatToDo:
          '1) Resumen P&G: utilidad real del negocio. 2) Libro Diario/Auxiliares: cada asiento automático cuadrado Débito=Crédito. 3) Plan PUC & Cierres: árbol colapsable por niveles y candado mensual de períodos. 4) Tesorería: conciliación bancaria, liquidación de pasarelas 1115 (Bold/Wompi/Datáfono), préstamos 2105 y pagos de CxP 2205/2335. 5) Exógena DIAN: Formatos 1001, 1005, 1006, 1007, 1008 y 1009.',
        whyItMatters:
          'Automatiza el trabajo pesado de contabilidad colombiana en tiempo real y evita descuadres al presentar impuestos.',
        hint: 'Recorre las pestañas internas de Contabilidad y pulsa "Ya exploré esta pantalla".',
        xpStep: 15,
        successFeedback: '¡Contabilidad PUC y Exógena entendidas!',
        selector: '[data-tour="panel-contabilidad-actions"]',
        requiredTab: 'contabilidad',
      },
      {
        id: 'fin_m3',
        actionId: 'fin_planeacion_nav',
        title: 'Paso 5: Entra a Planeación Empresarial',
        instruction:
          'En "Finanzas" en el menú lateral, haz clic en "Planeación Empresarial".',
        whatToDo:
          'Abriremos tu simulador financiero con proyección de flujo de caja a 30, 60 y 90 días y análisis de IA CFO.',
        whyItMatters:
          'Te ayuda a decidir con cifras reales antes de pedir un préstamo o contratar personal nuevo.',
        hint: 'Menú izquierdo → Finanzas → Planeación Empresarial.',
        xpStep: 15,
        successFeedback: '¡Entraste a Planeación Empresarial!',
        selector: '[data-tour="nav-planeacion"]',
        requiredTab: 'planeacion_empresarial',
        subMenu: 'finanzas',
      },
      {
        id: 'fin_m3b',
        actionId: 'fin_planeacion_panel',
        title: 'Paso 6: Cómo usar Planeación & IA CFO',
        instruction:
          'Ya estás en Planeación Empresarial. Explora liquidez proyectada, CAPEX y préstamos.',
        whatToDo:
          'Registra inversiones iniciales (CAPEX) y préstamos bancarios seleccionando el banco donde entra/sale la plata, revisa tu punto de equilibrio real y solicita diagnóstico estratégico al botón de IA CFO.',
        whyItMatters:
          'Te muestra con cuántos meses de colchón financiero cuentas realmente, descontando impuestos, CxP pendientes y costos directos sin ilusiones.',
        hint: 'Revisa los indicadores financieros y pulsa "Ya exploré esta pantalla".',
        xpStep: 15,
        successFeedback: '¡Capítulo 8 completado! Eres "Tiburón Financiero".',
        selector: '[data-tour="panel-planeacion-actions"]',
        requiredTab: 'planeacion_empresarial',
      },
    ],
  },
  {
    id: 'whatsapp_ia',
    order: 9,
    title: 'Configuración Agente IA & Soporte IA (Modo Dueño)',
    shortTitle: 'Agente IA & Dueño',
    icon: 'smart_toy',
    planBadge: 'Todos los planes',
    xpReward: 80,
    chapterTitle: 'Domador de IA',
    badgeTitle: 'Automatizador Pro',
    badgeIcon: 'psychology',
    defaultTab: 'resumen',
    introPrompt:
      '¡Capítulo 9! Aquí conectas tu Agente IA por WhatsApp y aprendes cómo mantienes autoridad total sobre correcciones delicadas desde Soporte IA (Modo Dueño). ¿Vamos?',
    handoffPrompt:
      'Entra a Configuración Agente IA y luego a Soporte IA al final del menú.',
    completionCheer:
      '¡Agente IA y Modo Dueño dominados! Ahora cierra con broche de oro en el Capítulo 10: Mostrador 360°.',
    summary:
      'Automatiza atención al cliente en WhatsApp y aprueba solicitudes operativas con respaldo en auditoría.',
    roles: ['admin', 'cajero'],
    spots: [
      {
        id: 'ai_nav',
        order: 1,
        buttonLabel: 'Configuración Agente IA & Soporte IA',
        areaLabel: 'Menú Lateral',
        assistantLine:
          'Entrenas tu asistente comercial con catálogos reales y apruebas cambios delicados del personal.',
        purpose: 'Vende 24/7 sin descuidar el control del dueño.',
        whenToUse: 'Al activar WhatsApp y al aprobar solicitudes del equipo.',
        systemEffect: 'Conecta Meta WhatsApp API y trazabilidad Modo Dueño.',
        selector: '[data-tour="nav-agente-ia"]',
        requiredTab: 'resumen',
      },
    ],
    missionTitle: 'Reto Final Cap. 9: Domina Agente IA y Soporte IA',
    missionSteps: [
      {
        id: 'ai_m1',
        actionId: 'ai_nav',
        title: 'Paso 1: Entra a Configuración Agente IA',
        instruction:
          'Haz clic en "Configuración Agente IA" debajo de Datos de la Empresa en el menú lateral izquierdo.',
        whatToDo:
          'Aquí configurarás la personalidad de tu bot, subirás archivos de entrenamiento y conectarás tu número oficial de WhatsApp.',
        whyItMatters:
          'Las respuestas frecuentes y menús de bienvenida funcionan de forma determinista ($0 tokens) ahorrando tu cupo mensual de IA para conversaciones reales.',
        hint: 'Menú izquierdo → Configuración Agente IA.',
        xpStep: 20,
        successFeedback: '¡Entraste a Configuración Agente IA!',
        selector: '[data-tour="nav-agente-ia"]',
        requiredTab: 'resumen',
      },
      {
        id: 'ai_m1b',
        actionId: 'ai_panel',
        title: 'Paso 2: Qué configurar en Agente IA',
        instruction:
          'Ya estás dentro de Configuración Agente IA. Revisa sus secciones.',
        whatToDo:
          'Define el Prompt / tono del negocio, agrega tus asesores humanos de escalamiento por prioridad (si un cliente pide hablar con humano) y vincula tu canal de WhatsApp Business.',
        whyItMatters:
          'Cuando el Agente IA atiende consultas y agendamientos 24/7 usando tu catálogo real, captura ventas fuera de horario laboral automáticamente.',
        hint: 'Revisa las tarjetas de Agente IA y pulsa "Ya exploré esta pantalla".',
        xpStep: 20,
        successFeedback: '¡Agente IA comprendido!',
        selector: '[data-tour="panel-agente-ia-actions"]',
        requiredTab: 'resumen',
      },
      {
        id: 'ai_m2',
        actionId: 'soporte_nav',
        title: 'Paso 3: Ubica tu Asistente IA en la Barra Superior',
        instruction:
          'Haz clic en el botón "Asistente IA" arriba a la derecha junto al selector de sede y campana.',
        whatToDo:
          'Allí unificamos el menú rápido sin costo ($0 tokens), buscador en vivo de stock/clientes/facturas, guías interactivas paso a paso, consultas IA y reportes técnicos.',
        whyItMatters:
          'Puedes pedir ayuda, corregir un error o lanzar una factura rápida desde cualquier pantalla sin perder tu lugar de trabajo.',
        hint: 'Botón "Asistente IA" con el ícono de FrantBot en la barra superior.',
        xpStep: 20,
        successFeedback: '¡Asistente IA superior ubicado!',
        selector: '[data-tour="top-bar-copilot"]',
      },
      {
        id: 'ai_m2b',
        actionId: 'soporte_panel',
        title: 'Paso 4: Cómo funciona Soporte IA, Aprobaciones y Tickets',
        instruction:
          'Desde "Asistente IA" arriba el equipo solicita correcciones (Modo Dueño) o reporta fallos técnicos por Tickets AutoFix.',
        whatToDo:
          'Cuando un colaborador se equivoca (ej. monto o método de pago), solicita corrección que el Dueño aprueba en 1 clic desde la pestaña Aprobaciones; si es un error técnico, el Ticket AutoFix diagnostica sin tocar dinero ni contabilidad o lo escala a ingeniería.',
        whyItMatters:
          'Mantiene auditoría completa sobre quién solicitó y aprobó cambios y cuida tu cupo mensual de IA usando primero menú y búsquedas a $0.',
        hint: 'Pulsa "Asistente IA" o "Ya exploré esta sección" para continuar al gran cierre.',
        xpStep: 20,
        successFeedback: '¡Capítulo 9 completado! Vamos al gran cierre en Mostrador 360°.',
        selector: '[data-tour="top-bar-copilot"]',
      },
    ],
  },
  {
    id: 'mostrador_360',
    order: 10,
    title: 'Mostrador 360°: Centro Operativo Unificado',
    shortTitle: 'Mostrador 360°',
    icon: 'bolt',
    planBadge: 'Todos los planes',
    xpReward: 90,
    chapterTitle: 'Leyenda de Frant ERP',
    badgeTitle: 'Maestro 360°',
    badgeIcon: 'electric_bolt',
    defaultTab: 'cockpit',
    introPrompt:
      '¡Gran Capítulo Final! Ahora que ya conoces Empresa, Facturación, Inventario, Cartera y Caja, estás listo para exprimir Mostrador 360°: el tablero que reúne las acciones más frecuentes en 1 sola pantalla. ¿Vamos?',
    handoffPrompt:
      'Abre Mostrador 360° al inicio del menú, busca un cliente o producto y sincroniza KPIs en vivo.',
    completionCheer:
      '¡FELICIDADES! Recorriste los 10 capítulos de Frant ERP y dominas incluso Mostrador 360°. ¡Eres oficialmente "Leyenda de Frant ERP"!',
    summary:
      'Opera ventas rápidas, consulta stock, cobra cuotas y revisa fichas completas en 1 sola pantalla tras dominar todo el ERP.',
    roles: ['admin', 'cajero', 'colaborador'],
    spots: [
      {
        id: 'cockpit_nav',
        order: 1,
        buttonLabel: 'Mostrador 360°',
        areaLabel: 'Primer Botón del Menú',
        assistantLine:
          'Reúne en 1 pantalla el resumen de ventas, buscador rápido, cartera, domicilios y cobro ágil sin saltar de pestaña.',
        purpose: 'Multiplica velocidad en mostrador cuando ya dominas cada módulo.',
        whenToUse: 'Operación diaria de alta rotación en caja o atención.',
        systemEffect: 'Sincroniza en vivo Facturación, Inventario, Fórmulas y Cartera.',
        selector: '[data-tour="nav-cockpit"]',
        requiredTab: 'cockpit',
      },
    ],
    missionTitle: 'Reto Final Cap. 10: Domina tu Mostrador 360°',
    missionSteps: [
      {
        id: 'ck_1',
        actionId: 'cockpit_open',
        title: 'Paso 1: Entra a Mostrador 360°',
        instruction:
          'Haz clic en "Mostrador 360°", el primer botón rojo arriba en el menú lateral izquierdo.',
        whatToDo:
          'Verás cómo este tablero concentra los accesos clave de los módulos que acabas de aprender.',
        whyItMatters:
          'Una vez entiendes el ERP por dentro, aquí resuelves el 80% del mostrador diario en un solo lugar.',
        hint: 'Primer botón arriba del menú negro lateral.',
        xpStep: 25,
        successFeedback: '¡Bienvenido a tu Centro Operativo 360°!',
        selector: '[data-tour="nav-cockpit"]',
        requiredTab: 'cockpit',
      },
      {
        id: 'ck_2',
        actionId: 'cockpit_search',
        title: 'Paso 2: Busca un Cliente o Producto en vivo',
        instruction:
          'Escribe al menos 2 letras en el buscador iluminado (ej. "Laura" para abrir su historial y cartera en Óptica, o "Ban" / "Ten" para cargar platos/SKU en Comercio/Restaurante).',
        whatToDo:
          'Consulta existencias, fórmulas clínicas, saldos de cartera o agrega artículos al cobro exprés al instante.',
        whyItMatters:
          'Atiendes preguntas de precios, saldo o estado del pedido en 2 segundos sin abrir 4 pestañas distintas.',
        hint: 'Escribe al menos 2 caracteres dentro del buscador iluminado.',
        xpStep: 40,
        successFeedback: '¡Búsqueda 360° en vivo dominada!',
        selector: '[data-tour="cockpit-search-input"]',
        requiredTab: 'cockpit',
      },
      {
        id: 'ck_3',
        actionId: 'cockpit_refresh',
        title: 'Paso 3: Sincroniza indicadores en 1 clic',
        instruction:
          'Pulsa el botón "Sincronizar (↻ / Sincronizar Todo)" arriba a la derecha para actualizar métricas del día y graduarte.',
        whatToDo:
          'Recarga ventas de hoy, stock crítico, caja y entregas en paralelo para tener el pulso real de tu tienda.',
        whyItMatters:
          'Cierras el recorrido sabiendo auditar tu negocio completo desde el tablero maestro.',
        hint: 'Botón "↻" / "Sincronizar Todo" arriba a la derecha en Mostrador 360°.',
        xpStep: 25,
        successFeedback: '¡Misión maestra completada! ¡Eres "Leyenda de Frant ERP"!',
        selector: '[data-tour="cockpit-refresh-btn"]',
        requiredTab: 'cockpit',
      },
    ],
  },
];

export const getDefaultVertical = (category?: string): GuideVertical => {
  const c = String(category || '').toLowerCase();
  if (c.includes('restauran') || c.includes('gastrono') || c.includes('bar') || c.includes('cafeteria')) return 'restaurante';
  if (!c || c.includes('optic') || c.includes('salud')) return 'optica';
  return 'general';
};
