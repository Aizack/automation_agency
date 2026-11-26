import { pool } from '../database/postgres';
import { ClientConfig } from '../core/config';
import { FaqMiningService } from './faqMiningService';

export interface FastPathResult {
  handled: boolean;
  intent?: 'saludo_menu' | 'horario' | 'ubicacion' | 'metodos_pago' | 'catalogo' | 'agendar_cita' | 'asesor_humano';
  response?: string;
}

const GREETING_REGEX = /\b(?:hola|buenas(?:\s+tardes|\s+d[ií]as|\s+noches)?|buenos\s+d[ií]as|hey|saludos|hello|hi|inicio|men[uú]|empezar|comenzar)\b/i;
const SCHEDULE_REGEX = /(?:cu[aá]l\s+es\s+(?:el\s+)?horario|a\s+qu[eé]\s+hora\s+(?:abren|cierran)|qu[eé]\s+d[ií]as\s+atienden|est[aá]n\s+abiertos?|horario\s+de\s+atenci[oó]n|atienden\s+hoy|^horario\??$|^1$|^1️⃣$)/i;
const LOCATION_REGEX = /(?:d[oó]nde\s+(?:est[aá]n|quedan|se\s+ubican)|cu[aá]l\s+es\s+la\s+direcci[oó]n|c[oó]mo\s+llego|enlace\s+de\s+ubicaci[oó]n|d[oó]nde\s+los\s+encuentro|en\s+qu[eé]\s+direcci[oó]n|^ubicaci[oó]n\??$|^direcci[oó]n\??$|^2$|^2️⃣$)/i;
const CATALOG_REGEX = /(?:d[oó]nde\s+(?:veo|est[aá]|puedo\s+ver)\s+(?:el\s+)?cat[aá]logo|tienen\s+cat[aá]logo|p[aá]gina\s+web|enlace\s+de\s+la\s+tienda|ver\s+los\s+productos|mu[eé]strame\s+el\s+cat[aá]logo|lista\s+de\s+precios|^cat[aá]logo\??$|^3$|^3️⃣$)/i;
const PAYMENT_REGEX = /(?:qu[eé]\s+m[eé]todos?\s+de\s+pago|reciben\s+(?:tarjeta|nequi|daviplata|efectivo|transferencia)|c[oó]mo\s+puedo\s+pagar|formas\s+de\s+pago|datos\s+para\s+transferir|n[uú]mero\s+de\s+cuenta|tienen\s+nequi|tienen\s+daviplata|^m[eé]todos\s+de\s+pago\??$|^4$|^4️⃣$)/i;
const APPOINTMENT_TRIGGER_REGEX = /^(?:5|5️⃣|agendar\s+cita|apartar\s+cita|pedir\s+cita)$/i;
const HUMAN_AGENT_TRIGGER_REGEX = /^(?:6|6️⃣|asesor|humano|hablar\s+con\s+alguien|atenci[oó]n\s+humana)$/i;

export class FastPathService {
  /**
   * Evalúa si el mensaje es una pregunta frecuente estándar con respuesta determinista.
   * Si coincide, genera la respuesta oficial directamente desde la BD con Costo $0 de tokens de IA.
   */
  static async checkFastPath(messageText: string, clientConfig: ClientConfig): Promise<FastPathResult> {
    const text = (messageText || '').trim();

    // Solo activamos Fast-Path en consultas puntuales de longitud moderada (< 150 caracteres)
    // para no interceptar mensajes complejos con múltiples preguntas o contexto médico/comercial largo.
    if (text.length > 150) {
      return { handled: false };
    }

    const clientId = clientConfig.id;
    const clientName = clientConfig.name;

    // 0. Saludo Inicial (Costo $0 tokens)
    // Detecta "hola" o saludos sin importar lo que venga después en mensajes de saludo
    if (GREETING_REGEX.test(text)) {
      const isSaaSOrDigital = clientId === 'admin' || clientConfig.category === 'saas' || !clientConfig.address || clientConfig.businessHours?.includes('24/7');

      if (isSaaSOrDigital) {
        return {
          handled: true,
          intent: 'saludo_menu',
          response: `¡Hola! 👋 Soy Frant, el asistente virtual oficial de **${clientName}**.\n\n¡Hoy mismo puedes dar el salto y automatizar la atención de tu negocio para vender y responder 24/7! 🚀\n\n¿Deseas iniciar la creación de tu flujo ahora para automatizar tu negocio ya?`
        };
      }

      const slug = clientConfig.slug || clientId;
      return {
        handled: true,
        intent: 'saludo_menu',
        response: `¡Hola! 👋 Te damos una cálida bienvenida a *${clientName}*.\n\n¿En qué podemos colaborarte hoy? Elige una opción rápida respondiendo con el número o escribe tu duda:\n\n1️⃣ 🕒 *Horarios de atención*\n2️⃣ 📍 *Ubicación y cómo llegar*\n3️⃣ 🛍️ *Ver catálogo en línea*\n4️⃣ 💳 *Métodos de pago y transferencias*\n5️⃣ 📅 *Agendar una cita*\n6️⃣ 👤 *Hablar con un asesor humano*\n\nO si prefieres, simplemente cuéntame lo que necesitas y te ayudaré con gusto. 😊`
      };
    }

    // 1. Horarios de atención
    if (SCHEDULE_REGEX.test(text)) {
      try {
        const clientRes = await pool.query(
          `SELECT business_hours FROM clients WHERE id = $1`,
          [clientId]
        );
        const hours = clientRes.rows[0]?.business_hours || 'Lunes a Sábado de 8:00 a.m. a 6:00 p.m.';
        return {
          handled: true,
          intent: 'horario',
          response: `🕒 *Horario de Atención - ${clientName}*\n\n📅 ${hours}\n\n¡Estaremos encantados de recibirte! ¿Deseas agendar una cita o visitar nuestra sede?`
        };
      } catch (err) {
        return {
          handled: true,
          intent: 'horario',
          response: `🕒 *Horario de Atención - ${clientName}*\n\n📅 Lunes a Sábado de 8:00 a.m. a 6:00 p.m.\n\n¡Te esperamos con los brazos abiertos! ¿En qué más podemos colaborarte?`
        };
      }
    }

    // 2. Ubicación / Dirección física
    if (LOCATION_REGEX.test(text)) {
      try {
        const clientRes = await pool.query(
          `SELECT address, google_maps_url FROM clients WHERE id = $1`,
          [clientId]
        );
        const row = clientRes.rows[0];
        const address = row?.address || clientConfig.address || 'Nuestra sede principal';
        const mapsUrl = row?.google_maps_url;

        let response = `📍 *Ubicación - ${clientName}*\n\n🏠 ${address}`;
        if (mapsUrl) {
          response += `\n🗺️ Ver en Google Maps: ${mapsUrl}`;
        }
        response += `\n\n¿Te gustaría programar una visita o tienes dudas sobre cómo llegar?`;

        return {
          handled: true,
          intent: 'ubicacion',
          response
        };
      } catch (err) {
        return {
          handled: true,
          intent: 'ubicacion',
          response: `📍 *Ubicación - ${clientName}*\n\n🏠 ${clientConfig.address || 'Nuestra sede principal'}\n\n¡Será un gusto atenderte en persona!`
        };
      }
    }

    // 3. Métodos de Pago / Cuentas Bancarias
    if (PAYMENT_REGEX.test(text)) {
      try {
        const accountsRes = await pool.query(
          `SELECT bank_name, account_type, account_number, account_holder
           FROM business_bank_accounts
           WHERE client_id = $1 AND is_active = true
           ORDER BY bank_name ASC`,
          [clientId]
        );

        let bankInfo = '';
        if (accountsRes.rows.length > 0) {
          bankInfo = '\n*Cuentas para transferencia:*';
          for (const acc of accountsRes.rows) {
            const holder = acc.account_holder ? ` (Titular: ${acc.account_holder})` : '';
            bankInfo += `\n• *${acc.bank_name}* (${acc.account_type}): \`${acc.account_number}\`${holder}`;
          }
        }

        const response = `💳 *Métodos de Pago - ${clientName}*\n\nAceptamos:\n• Efectivo en caja\n• Tarjetas débito y crédito${bankInfo}\n\nSi realizas una transferencia, recuerda enviarnos el comprobante por este medio para validar tu pago con el equipo.`;

        return {
          handled: true,
          intent: 'metodos_pago',
          response
        };
      } catch (err) {
        return {
          handled: true,
          intent: 'metodos_pago',
          response: `💳 *Métodos de Pago - ${clientName}*\n\nAceptamos efectivo en caja, tarjetas débito y crédito, y transferencias bancarias. ¿Tienes alguna duda específica sobre tu pago?`
        };
      }
    }

    // 4. Catálogo Virtual / Ver Productos
    if (CATALOG_REGEX.test(text)) {
      try {
        const clientRes = await pool.query(
          `SELECT slug, web_catalog_enabled FROM clients WHERE id = $1`,
          [clientId]
        );
        const row = clientRes.rows[0];
        const slug = row?.slug || clientId;
        const catalogUrl = `https://frant.app/c/${slug}`;

        return {
          handled: true,
          intent: 'catalogo',
          response: `🛍️ *Catálogo Virtual - ${clientName}*\n\nPuedes explorar todas nuestras referencias, fotos y precios actualizados en:\n🔗 ${catalogUrl}\n\nSi te llama la atención algún producto, ¡indícanos el nombre o foto y con gusto te confirmamos disponibilidad inmediata!`
        };
      } catch (err) {
        return {
          handled: true,
          intent: 'catalogo',
          response: `🛍️ *Catálogo Virtual - ${clientName}*\n\nPuedes consultar nuestros productos y servicios en línea. ¿Buscas alguna categoría o referencia en especial?`
        };
      }
    }

    // 5. Opción directa de agendar cita
    if (APPOINTMENT_TRIGGER_REGEX.test(text)) {
      return {
        handled: true,
        intent: 'agendar_cita',
        response: `📅 *Agendamiento de Citas - ${clientName}*\n\nCon gusto te ayudamos a reservar tu cita. Por favor indícanos:\n1. Tu nombre completo\n2. Fecha deseada (ej. mañana o viernes)\n3. Hora preferida (ej. 10:00 a.m. o 3:00 p.m.)\n\n¡Y te confirmaremos la disponibilidad al instante!`
      };
    }

    // 6. Opción directa de hablar con asesor humano
    if (HUMAN_AGENT_TRIGGER_REGEX.test(text)) {
      return {
        handled: true,
        intent: 'asesor_humano',
        response: `👤 *Atención Personalizada*\n\nHe notificado a nuestro equipo comercial de *${clientName}*. Un asesor humano se pondrá en contacto contigo por este mismo chat en breve. Por favor déjanos saber tu consulta para atenderte mejor.`
      };
    }

    // 7. Plantillas Dinámicas de Preguntas Frecuentes Descubiertas por la IA
    // Ancladas estrictamente al tenant (client_id) para garantizar aislamiento total a Costo $0 tokens
    try {
      const dynamicFaq = await FaqMiningService.matchFaqTemplate(clientId, text);
      if (dynamicFaq && dynamicFaq.matched && dynamicFaq.response) {
        return {
          handled: true,
          intent: (dynamicFaq.intent as any) || 'plantilla_faq_dinamica',
          response: dynamicFaq.response
        };
      }
    } catch (faqErr: any) {
      console.warn(`[FastPathService] Error consultando plantillas dinámicas para ${clientId}:`, faqErr.message);
    }

    return { handled: false };
  }
}
