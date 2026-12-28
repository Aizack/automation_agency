export type WhatsappFormFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'phone'
  | 'email'
  | 'date'
  | 'select'
  | 'radio'
  | 'checkbox';

export interface WhatsappFormField {
  id: string;
  name: string;
  label: string;
  type: WhatsappFormFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface WhatsappFormItem {
  id: string;
  client_id: string;
  slug: string;
  title: string;
  description: string;
  cta_label: string;
  success_message: string;
  fields_json: WhatsappFormField[];
  ai_trigger_hint: string;
  is_active: boolean;
  sync_to_crm: boolean;
  send_organic_wa_confirmation: boolean;
  meta_flow_id: string | null;
  meta_flow_status: 'none' | 'draft' | 'published' | 'error';
  meta_flow_error: string | null;
  submissions_count: number;
  public_url?: string;
  created_at: string;
  updated_at: string;
}

export interface WhatsappFormSubmission {
  id: string;
  form_id: string;
  client_id: string;
  source: 'web_link' | 'meta_flow';
  respondent_phone: string | null;
  respondent_name: string | null;
  respondent_email: string | null;
  answers_json: Record<string, unknown>;
  crm_customer_id: string | null;
  wa_confirmation_sent: boolean;
  created_at: string;
}

export interface WhatsappFormTemplatePreset {
  key: string;
  badge: string;
  title: string;
  description: string;
  cta_label: string;
  success_message: string;
  ai_trigger_hint: string;
  fields: Omit<WhatsappFormField, 'id'>[];
}

export const FIELD_TYPE_LABELS: Record<WhatsappFormFieldType, string> = {
  text: 'Texto corto',
  textarea: 'Párrafo / Notas',
  phone: 'Teléfono / WhatsApp',
  email: 'Correo electrónico',
  number: 'Número',
  date: 'Fecha',
  select: 'Lista desplegable',
  radio: 'Selección única',
  checkbox: 'Casillas múltiples',
};

export const WHATSAPP_FORM_PRESETS: WhatsappFormTemplatePreset[] = [
  {
    key: 'cotizacion',
    badge: 'Ventas',
    title: 'Solicitud de Cotización Rápida',
    description: 'Déjanos estos datos breves y te enviamos tu cotización exacta por WhatsApp.',
    cta_label: 'Pedir cotización',
    success_message: 'Gracias, recibimos tu solicitud. En minutos te respondemos con la cotización.',
    ai_trigger_hint: 'Enviar cuando el cliente pida una cotización personalizada o al por mayor.',
    fields: [
      { name: 'nombre', label: 'Nombre completo', type: 'text', required: true, placeholder: 'Ej: Laura Gómez' },
      { name: 'whatsapp', label: 'Número de WhatsApp', type: 'phone', required: true, placeholder: '300 000 0000' },
      { name: 'producto_servicio', label: '¿Qué producto o servicio necesitas?', type: 'textarea', required: true, placeholder: 'Cuéntanos cantidades o referencias' },
      { name: 'urgencia', label: '¿Para cuándo lo necesitas?', type: 'select', required: false, options: ['Hoy mismo', 'Esta semana', 'Este mes', 'Solo estoy cotizando'] },
    ],
  },
  {
    key: 'cita',
    badge: 'Agenda',
    title: 'Solicitud de Cita o Valoración',
    description: 'Elige tu horario preferido y confirmaremos tu espacio al instante.',
    cta_label: 'Agendar cita',
    success_message: 'Perfecto, recibimos tu solicitud de cita. Te confirmamos el espacio por este chat.',
    ai_trigger_hint: 'Enviar cuando el cliente quiera agendar una valoración, examen o cita presencial.',
    fields: [
      { name: 'nombre', label: 'Nombre del cliente', type: 'text', required: true, placeholder: 'Tu nombre completo' },
      { name: 'whatsapp', label: 'WhatsApp de contacto', type: 'phone', required: true, placeholder: '300 000 0000' },
      { name: 'fecha_preferida', label: 'Fecha preferida', type: 'date', required: true },
      { name: 'jornada', label: 'Jornada preferida', type: 'radio', required: true, options: ['Mañana (9am - 12pm)', 'Tarde (2pm - 6pm)'] },
    ],
  },
  {
    key: 'satisfaccion',
    badge: 'Postventa',
    title: 'Encuesta de Satisfacción',
    description: 'Tu opinión nos ayuda a mejorar nuestro servicio. Solo toma 30 segundos.',
    cta_label: 'Responder encuesta',
    success_message: 'Muchas gracias por tu tiempo y por ayudarnos a mejorar.',
    ai_trigger_hint: 'Enviar después de entregar un pedido o finalizar una atención si el cliente desea calificar.',
    fields: [
      { name: 'nombre', label: 'Tu nombre (opcional)', type: 'text', required: false },
      { name: 'calificacion', label: '¿Cómo calificas nuestra atención?', type: 'radio', required: true, options: ['Excelente', 'Buena', 'Regular', 'Por mejorar'] },
      { name: 'comentario', label: '¿Qué podríamos mejorar?', type: 'textarea', required: false, placeholder: 'Cuéntanos tu experiencia' },
    ],
  },
  {
    key: 'datos_factura',
    badge: 'Facturación',
    title: 'Datos para Factura Electrónica',
    description: 'Compártenos tus datos fiscales para emitir tu factura electrónica DIAN sin errores.',
    cta_label: 'Enviar datos',
    success_message: 'Datos recibidos correctamente. Ya podemos emitir tu factura electrónica.',
    ai_trigger_hint: 'Enviar cuando el cliente necesite suministrar sus datos fiscales para factura electrónica.',
    fields: [
      { name: 'nombre', label: 'Nombre o Razón Social', type: 'text', required: true },
      { name: 'documento', label: 'Cédula o NIT', type: 'text', required: true, placeholder: 'Sin puntos ni espacios' },
      { name: 'correo', label: 'Correo electrónico para el PDF/XML', type: 'email', required: true },
      { name: 'whatsapp', label: 'WhatsApp', type: 'phone', required: true },
    ],
  },
];
