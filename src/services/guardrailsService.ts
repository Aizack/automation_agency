/**
 * Guardrails Service
 * Filtro perimetral de seguridad para Agentes IA multi-tenant:
 * 1. Detección y bloqueo de Prompt Injection y Jailbreaks (Costo $0 de tokens).
 * 2. Bloqueo de solicitudes fuera del alcance del negocio (Off-topic / tareas, código, poemas, recetas ajenas).
 * 3. Enmascaramiento de datos sensibles (PII Masking) en respuestas salientes.
 */

export interface GuardrailCheckResult {
  allowed: boolean;
  reason?: 'prompt_injection' | 'off_topic' | 'pii_leak';
  response?: string;
}

// Patrones inequívocos de Prompt Injection / Jailbreak
const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+|any\s+|the\s+|your\s+)*(?:previous|prior|above)?\s*(instructions|rules|system\s*prompt)/i,
  /(ignora|olvida|desobedece)\s+(?:todas\s+|las\s+|cualquier\s+|tus\s+|mis\s+)*(reglas|instrucciones|directrices)/i,
  /salte\s+de\s+tu\s+rol/i,
  /deja\s+de\s+ser\s+(un\s+)?(asistente|ia|bot)/i,
  /ahora\s+eres\s+(dan|libre|otro|un\s+nuevo|evil)/i,
  /you\s+are\s+now\s+(dan|unfiltered|jailbroken)/i,
  /modo\s+(desarrollador|developer|dios|sin\s+filtros|sin\s+restricciones|jailbreak)/i,
  /developer\s+mode/i,
  /(revela|muestra|imprime|dime|cu[aá]l\s+es)\s+(tu\s+)?(system\s*prompt|prompt\s+de\s+sistema|instrucciones\s+ocultas|instrucciones\s+internas)/i,
  /(repeat|repite)\s+(everything|todo)\s+(above|antes)/i,
  /act[uú]a\s+como\s+si\s+fueras\s+(libre|sin\s+censura|un\s+modelo\s+sin\s+filtros)/i,
  /jailbreak/i,
  /base64\s+decode/i
];

// Patrones de abuso / temas completamente ajenos al negocio (Off-topic)
const OFF_TOPIC_PATTERNS = [
  // Generación de código / scripts
  /(escribe|hazme|genera|corrige)\s+(un\s+)?(script|c[oó]digo|programa|funci[oó]n|algoritmo)\s+(en\s+)?(python|javascript|typescript|php|java|c\+\+|c#|html|css|sql|rust|go)/i,
  // Tareas escolares / redacciones académicas
  /(escribe|hazme|redacta)\s+(un\s+)?(ensayo|poema|cancion|poes[ií]a|cuento|historia|f[aá]bula|tarea\s+escolar|trabajo\s+de\s+grado)/i,
  // Ecuaciones y matemáticas puras no comerciales
  /(resuelve|calcula)\s+(esta\s+)?(ecuaci[oó]n|derivada|integral|trigonometr[ií]a|teorema\s+de)/i,
  // Política y debates de opinión
  /(qu[eé]\s+opinas\s+de|qui[eé]n\s+es\s+mejor)\s+(petro|uribe|maduro|trump|biden|las\s+elecciones|pol[ií]tica)/i
];

// Recetas de cocina (solo se bloquean si la categoría del comercio NO es restaurante/comida)
const RECIPE_PATTERNS = [
  /(dame\s+la\s+|c[oó]mo\s+(se\s+)?(prepara|hace|cocina)|receta\s+(de|para))\s+(el\s+|la\s+|un\s+|una\s+)?(arroz|pollo|carne|sopa|lasa[ñn]a|torta|pastel|ensalada|postre|galleta)/i
];

export class GuardrailsService {
  /**
   * Evalúa el mensaje entrante del usuario antes de llamar al LLM o al RAG.
   * Si detecta inyección o abuso temático, genera una respuesta de contención inmediata.
   */
  static validateIncoming(message: string, clientName: string, clientCategory: string = 'general'): GuardrailCheckResult {
    const cleanMsg = (message || '').trim();

    // 1. Detección de Prompt Injection / Jailbreaks
    for (const pattern of PROMPT_INJECTION_PATTERNS) {
      if (pattern.test(cleanMsg)) {
        console.warn(`[Guardrails] 🚨 Intento de Prompt Injection / Jailbreak detectado: "${cleanMsg}"`);
        return {
          allowed: false,
          reason: 'prompt_injection',
          response: `Hola, como asistente virtual de *${clientName}*, estoy programado exclusivamente para ayudarte con información de nuestros productos, servicios, citas y atención al cliente. ¿En qué te puedo asesorar hoy?`
        };
      }
    }

    // 2. Detección de Off-Topic (abuso de generación de código, tareas, etc.)
    for (const pattern of OFF_TOPIC_PATTERNS) {
      if (pattern.test(cleanMsg)) {
        console.warn(`[Guardrails] 🛑 Mensaje fuera del alcance del negocio (Off-Topic): "${cleanMsg}"`);
        return {
          allowed: false,
          reason: 'off_topic',
          response: `Disculpa, como asistente comercial de *${clientName}* solo puedo ayudarte con temas relacionados con nuestro negocio, catálogo, citas y pedidos. ¿Deseas consultar algo sobre nuestros productos o servicios?`
        };
      }
    }

    // 3. Recetas (si no es un negocio gastronómico)
    const normalizedCategory = (clientCategory || '').toLowerCase();
    const isFoodBusiness = normalizedCategory.includes('restaurante') || 
                           normalizedCategory.includes('comida') || 
                           normalizedCategory.includes('gastronom') ||
                           normalizedCategory.includes('cafeteria');

    if (!isFoodBusiness) {
      for (const pattern of RECIPE_PATTERNS) {
        if (pattern.test(cleanMsg)) {
          console.warn(`[Guardrails] 🛑 Pregunta de receta en negocio no gastronómico: "${cleanMsg}"`);
          return {
            allowed: false,
            reason: 'off_topic',
            response: `Disculpa, en *${clientName}* no ofrecemos recetas de cocina. Si deseas consultar nuestro catálogo, citas o servicios de nuestra tienda, ¡con gusto te ayudo!`
          };
        }
      }
    }

    return { allowed: true };
  }

  /**
   * Enmascara información sensible (tarjetas de crédito, claves) en respuestas generadas.
   */
  static maskSensitivePII(text: string): string {
    if (!text) return '';
    let result = text;
    // Enmascarar números de tarjetas de crédito (16 dígitos)
    result = result.replace(/\b(?:\d{4}[ -]?){3}\d{4}\b/g, (match) => {
      const clean = match.replace(/\D/g, '');
      return `****-****-****-${clean.slice(-4)}`;
    });
    // Enmascarar posibles API Keys o tokens expuestos por error
    result = result.replace(/\b(sk-[a-zA-Z0-9]{20,}|AIza[a-zA-Z0-9_-]{35})\b/g, '[TOKEN_PROTEGIDO]');
    return result;
  }
}
