# Flujo digital del cliente por tipo de negocio y calificación de prospectos — Frant

> [!NOTE]
> Investigación de noviembre de 2026. Muchas cifras vienen de blogs de proveedores (de chatbots, logística o software POS), no de estudios independientes. Están marcadas con **(≈)** y sirven como referencia de orden de magnitud, no como dato para poner en un anuncio.

---

## 1. Cómo compra hoy un cliente de pyme en LatAm

```mermaid
flowchart LR
    A["Descubre: Instagram, TikTok, Meta Ads, Google Maps, referido"] --> B["Primer contacto por WhatsApp"]
    B --> C["Calificación: ¿compra o curiosea?"]
    C --> D["Oferta: precio, stock, cotización, cita"]
    D --> E["Micro-compromiso: abono, datos de envío, cita confirmada"]
    E --> F["Pago y factura"]
    F --> G["Entrega o servicio"]
    G --> H["Postventa y recompra"]
    H -.-> B
```

**Datos de contexto:**
- WhatsApp es el canal principal de contacto y venta para la gran mayoría de mipymes colombianas: **~87%** (≈).
- **Velocidad de respuesta:** responder en los primeros 5 minutos aumenta mucho la probabilidad de calificar al prospecto. El estudio clásico de manejo de leads (Lead Response Management) habla de ~21x frente a responder a los 30 minutos. Ojo: mide contacto o calificación, no ventas cerradas.
- **Pocas pymes tienen WhatsApp conectado a su CRM o ERP: menos del 15–25%** (≈). Ese hueco es exactamente donde entra Frant.
- **Habeas data:** la SIC exige autorización previa, expresa e informada para enviar mensajes comerciales por WhatsApp. Las campañas de Frant necesitan un registro de consentimiento (opt-in).

**Los 4 lugares donde se pierde la plata en todos los negocios:**
1. **Respuesta lenta**: el cliente le compra al primero que le contesta bien.
2. **Mal filtro**: el equipo gasta horas con curiosos y deja enfriar a los compradores reales.
3. **Sin seguimiento**: el "lo voy a pensar" nunca recibe un segundo mensaje.
4. **Sin recompra**: no hay un disparador de regreso (control anual, reposición, temporada).

---

## 2. Flujo por tipo de negocio

### 2.1 Óptica (citas obligatorias)

| Etapa | Qué pasa hoy | Dónde se pierde | Qué necesitan |
|---|---|---|---|
| Descubre | Anuncio "examen visual", Google Maps, referido | — | Anuncio que abre WhatsApp directo (Click-to-WhatsApp) con contexto |
| Contacto | "¿Cuánto vale el examen?" o "¿Tienen esta montura?" | Respuesta lenta | Respuesta inmediata con horarios reales |
| Calificación | Rutina, fórmula nueva, lentes de contacto, niño o adulto | Se agenda sin filtrar | 2–3 preguntas antes de dar la cita |
| Cita | Se agenda a mano | **Inasistencia (no-show)** | Recordatorios 24 h y 2 h antes, con reagendamiento en el mismo chat |
| Examen y fórmula | Presencial | — | Registro en la historia clínica y cambio de estado del prospecto |
| Cierre | Asesoría sobre montura y tratamientos | **"Lo voy a pensar"**: el cliente se va con la fórmula y compra en otro lado | Cotización por WhatsApp, seguimiento a los 2–3 días, opciones de abono |
| Laboratorio | Trabajo de tallado | El cliente llama a preguntar "¿ya están?" | Aviso automático de "tus gafas están listas" |
| Recompra | Casi nunca se hace | Se pierde el ciclo anual | Recordatorio del control a los 12 meses y reposición de lentes de contacto a los 30, 60 o 90 días |

**El prospecto real en óptica:** el que **agenda y asiste**, o el que **ya tiene fórmula** y pide precio de montura o lentes.
**El curioso:** pregunta "¿examen gratis?", no deja datos y no agenda.
**Cobertura en Frant:** citas (ya tiene el estado `no_show`), fórmulas, laboratorio, cartera y abonos, campañas.
**Faltan:** etapas del prospecto (sin compra con cotización, por ejemplo) y el seguimiento automático después del examen.

> [!WARNING]
> Las fórmulas y la historia clínica son datos de salud. La IA no debe enviarlas ni interpretarlas sin una autorización explícita. Las campañas no pueden hacer afirmaciones de salud.

### 2.2 Restaurante con domicilios

| Etapa | Qué pasa hoy | Dónde se pierde | Qué necesitan |
|---|---|---|---|
| Descubre | Instagram, apps (Rappi), volantes, cliente recurrente | Las apps cobran **~25–32% de comisión (≈)** y se quedan con el dato del cliente | Mover al cliente recurrente al canal propio por WhatsApp |
| Contacto | "Mándame la carta" | Respuesta lenta en hora pico | Menú QR o catálogo enviado al instante |
| Pedido | Se toma a mano y se copia | Errores de pedido o dirección | La IA toma el pedido estructurado y lo pasa a cocina (KDS) |
| Pago | Efectivo o transferencia con pantallazo | Verificación manual | Link de pago o confirmación conciliada |
| Entrega | Domiciliario propio | "¿Dónde viene mi pedido?" | Estado del domicilio automático |
| Recompra | Depende del cliente | Nadie lo reactiva | Campaña a clientes inactivos o en días de baja demanda (con consentimiento) |

**El prospecto real en restaurante:** casi todo el que escribe quiere comer *ya*. El ciclo dura minutos. Aquí el filtro no es "compra o no compra" sino **¿la dirección está en la zona de cobertura? ¿es un pedido completo? ¿tiene historial de pedidos cancelados?**
**Cobertura en Frant:** domicilios, menú QR, cocina KDS, meseros, insumos.
**Falta:** validar la zona de cobertura y convertir a los clientes de las apps en clientes directos (por ejemplo, un QR en el empaque).

### 2.3 Comercio con tienda física (moda, calzado, almacén)

| Etapa | Qué pasa hoy | Dónde se pierde | Qué necesitan |
|---|---|---|---|
| Descubre | Instagram, vitrina, pauta | — | Catálogo sincronizado con el inventario |
| Contacto | "¿Precio?" o "¿Hay en talla 38?" | Respuesta lenta, o no se sabe si hay stock | La IA consulta el inventario real por talla y color |
| Decisión | Fotos, tabla de medidas | Dudas de talla o calidad | Fotos o videos reales y tabla de medidas en centímetros |
| Cierre | Va a la tienda o pide envío | "Paso mañana" y nunca pasa | Separado o apartado con abono y vencimiento |
| Postventa | — | — | Cambios y recompra por temporada |

**El prospecto real en comercio:** pregunta por **talla, color o cantidad específica**, por la ciudad o el envío, o pide apartar.
**El curioso:** solo dice "precio" y no contesta la pregunta de seguimiento.

### 2.4 Venta por internet (Instagram/TikTok → WhatsApp, a menudo contraentrega)

| Etapa | Qué pasa hoy | Dónde se pierde | Qué necesitan |
|---|---|---|---|
| Anuncio | Reel o anuncio, comentario "precio" | "Info al DM" genera fricción | Respuesta automática con precio y link a WhatsApp |
| Chat | Llega a WhatsApp | Si se responde después de 5–10 minutos, **más del 60% abandona (≈)** | Respuesta inmediata con la pregunta de seguimiento |
| Datos de envío | Se piden 10 datos de una vez | El cliente abandona | Pedir los datos uno a uno |
| Despacho contraentrega | Se despacha sin validar | **30–45% de rechazos si no se confirma; con confirmación, 70–85% de entrega exitosa (≈)**. Cada rechazo cuesta flete de ida y de vuelta más la pauta | Confirmación del resumen del pedido antes de despachar, aviso el día de entrega, mapa de zonas de riesgo, incentivo para pagar por adelantado |
| Recompra | — | — | Reactivación de clientes con consentimiento |

> [!IMPORTANT]
> En venta por internet, **distinguir prospectos reales de no reales tiene un costo directo en plata**: cada paquete contraentrega a un cliente que no es real cuesta flete doble más la pauta. Es el caso de uso donde la calificación se vende sola.

---

## 3. Separar prospectos reales de no reales: propuesta de diseño

### 3.1 Principio: la mejor señal es un micro-compromiso, no una palabra clave
Lo que la persona **hace** pesa más que lo que **dice**. Compromisos ordenados de menor a mayor:

1. Responde la pregunta de seguimiento.
2. Da datos específicos: talla, ciudad, fórmula, dirección.
3. Agenda una cita o confirma el resumen del pedido.
4. **Paga un abono o anticipo** (es la señal definitiva).

### 3.2 Señales que la IA puede extraer de la conversación

| Dimensión | Señal de comprador | Señal de curioso |
|---|---|---|
| **Especificidad** | Producto, talla, color o cantidad concretos | "¿Precio?", "¿Tienen catálogo?" |
| **Urgencia** | "Lo necesito para el viernes", "¿Me llega hoy?" | "Más adelante", "Solo miraba" |
| **Logística** | Da ciudad o dirección, pregunta formas de pago | No da datos cuando se los piden |
| **Ritmo** | Responde rápido y hace preguntas de seguimiento | Monosílabos, silencios largos |
| **Historial** (dato del ERP) | Ha comprado antes, está al día en cartera | Cancela pedidos, rechaza contraentregas |
| **Origen** | Vino de un anuncio de producto concreto o es un referido | Concurso o sorteo, mensajes masivos |

### 3.3 Puntaje y acción

| Puntaje | Estado | Acción |
|---|---|---|
| 70–100 | 🔥 **Caliente** | Alerta al vendedor para que tome la conversación, o cierre directo con link de pago o cita |
| 40–69 | 🌤 **Tibio** | La IA sigue: resuelve objeciones y hace seguimiento a las 24–72 h |
| 0–39 | ❄️ **Frío** | Solo responde la IA (preguntas frecuentes). Cero tiempo humano |
| — | ⚠️ **Riesgo** | Historial de rechazos o datos inconsistentes: exigir pago por adelantado (en contraentrega) |

**Cómo implementarlo con lo que ya tiene Frant** (Gemini con function calling):
- Una nueva herramienta, por ejemplo `calificarProspecto`, que la IA llama al final de cada turno y que guarda campos estructurados: interés, urgencia, ciudad, presupuesto, puntaje y etapa.
- Un tablero de prospectos por etapa dentro del CRM.
- Que las reglas tengan más peso que el modelo: un abono pagado = caliente, sin importar lo que diga el modelo. **La IA extrae los datos y las reglas deciden.** Así el resultado es auditable y explicable.

### 3.4 Cerrar el ciclo con Meta (el diferenciador técnico)
Cuando alguien llega desde un anuncio Click-to-WhatsApp, el webhook trae `referral.ctwa_clid`. Si Frant lo **guarda** y luego envía eventos (`LeadSubmitted`, `Purchase`) por la **Conversions API for Business Messaging**, Meta aprende a mostrar los anuncios a personas que *compran*, no a las que solo escriben.

Así, Frant no solo filtra a los curiosos que ya llegaron: **hace que lleguen menos curiosos.** Hay que verificar en la documentación vigente de Meta los requisitos de dataset y la ventana de atribución.

---

## 4. Brechas que encontré en el código actual (búsqueda rápida)

| Capacidad | Estado |
|---|---|
| Captura de `ctwa_clid` / `referral` del webhook | ❌ No encontrado |
| Puntaje o temperatura del prospecto | ❌ No encontrado |
| Etapas o pipeline de prospectos | ❌ No encontrado |
| Estado de inasistencia (`no_show`) en citas | ✅ Existe |
| Flujo de confirmación de contraentrega | ❌ No encontrado |
| Link de pago y webhook de pasarela | ❌ Pendiente (ya identificado) |

---

## 5. Fuentes principales
- Contexto de comercio conversacional en Colombia: marketing4ecommerce.co, chately.co, zeroazul.com (≈)
- Recorrido del cliente en ópticas: eficia360.com, softop.la, clientify.com
- Restaurantes frente a apps: poscolombia.com, chejefe.com, sistepos.com (≈)
- Venta por redes y contraentrega: iacontainer.com, alovoz.com, envioclick.com, dropi.co (≈)
- Velocidad de respuesta: estudio Lead Response Management (InsideSales/MIT), Harvard Business Review
- Calificación por intención en WhatsApp: gensmart.co, nimblebiz.ai, aioncrm.ai
- Conversions API para mensajería (`ctwa_clid`): precisian.io, wabacrm.com, más la documentación oficial de Meta (a verificar)
