import { pool } from '../database/postgres';
import { ClientConfig } from '../core/config';
import { FaqMiningService } from './faqMiningService';
import { matchAdminSalesFastPath } from '../config/frantSalesPromptCatalog';
import { buildCustomerPaymentSummary } from './tenantPaymentMethodsService';

export interface FastPathResult {
  handled: boolean;
  intent?:
    | 'saludo_menu'
    | 'horario'
    | 'ubicacion'
    | 'sedes'
    | 'metodos_pago'
    | 'catalogo'
    | 'agendar_cita'
    | 'cita_confirmada'
    | 'asesor_humano'
    | 'plantilla_faq_dinamica';
  response?: string;
  mediaImageUrl?: string;
}

const GREETING_REGEX = /\b(?:hola|buenas(?:\s+tardes|\s+d[ií]as|\s+noches)?|buenos\s+d[ií]as|hey|saludos|hello|hi|inicio|men[uú]|empezar|comenzar)\b/i;
const SCHEDULE_REGEX = /(?:cu[aá]l\s+es\s+(?:el\s+)?horario|a\s+qu[eé]\s+hora\s+(?:abren|cierran)|qu[eé]\s+d[ií]as\s+atienden|est[aá]n\s+abiertos?|horario\s+de\s+atenci[oó]n|atienden\s+hoy|^horario\??$|^1$|^1️⃣$|^btn_horario$)/i;
const LOCATION_REGEX = /(?:d[oó]nde\s+(?:est[aá]n|quedan|se\s+ubican)|cu[aá]l\s+es\s+la\s+direcci[oó]n|c[oó]mo\s+llego|enlace\s+de\s+ubicaci[oó]n|d[oó]nde\s+los\s+encuentro|en\s+qu[eé]\s+direcci[oó]n|^ubicaci[oó]n\??$|^direcci[oó]n\??$|^2$|^2️⃣$|^btn_ubicacion$)/i;
const BRANCHES_REGEX = /(?:qu[eé]\s+sedes|cu[aá]ntas\s+sedes|sucursales|^sedes\??$|^btn_sedes$)/i;
const CATALOG_REGEX = /(?:d[oó]nde\s+(?:veo|est[aá]|puedo\s+ver)\s+(?:el\s+)?cat[aá]logo|tienen\s+cat[aá]logo|p[aá]gina\s+web|enlace\s+de\s+la\s+tienda|ver\s+los\s+productos|mu[eé]strame\s+el\s+cat[aá]logo|lista\s+de\s+precios|^cat[aá]logo\??$|^3$|^3️⃣$|^btn_catalogo$)/i;
const PAYMENT_REGEX = /(?:qu[eé]\s+m[eé]todos?\s+de\s+pago|reciben\s+(?:tarjeta|nequi|daviplata|efectivo|transferencia|llave|bre[\s-]?b)|c[oó]mo\s+puedo\s+pagar|formas\s+de\s+pago|datos\s+para\s+transferir|n[uú]mero\s+de\s+cuenta|tienen\s+(?:nequi|daviplata|llave|bre[\s-]?b|qr)|link\s+de\s+pago|c[oó]digo\s+qr|^m[eé]todos\s+de\s+pago\??$|^4$|^4️⃣$|^btn_pagos$)/i;
const APPOINTMENT_TRIGGER_REGEX = /^(?:5|5️⃣|agendar\s+cita|apartar\s+cita|pedir\s+cita|btn_agendar|btn_reagendar)$/i;
const HUMAN_AGENT_TRIGGER_REGEX = /^(?:6|6️⃣|asesor|humano|hablar\s+con\s+alguien|atenci[oó]n\s+humana|btn_asesor)$/i;
const SALES_OR_ACTION_INTENT_REGEX =
  /\b(plan|esencial|crecimiento|escala|14\s*d[ií]as|precio|cuesta|vale|anual|mensual|dian|sin\s*dian|ejemplo|demo|probar|elegir|activar|registrar|davipay|bold|factura|pedido|stock|cotizar|cita|ayuda\s+con)\b/i;

export class FastPathService {
  /**
   * Evalúa reglas y botones deterministas de WhatsApp con Costo $0 de tokens de IA.
   */
  static async checkFastPath(
    messageText: string,
    clientConfig: ClientConfig,
    senderPhone?: string
  ): Promise<FastPathResult> {
    const text = (messageText || '').trim();
    if (text.length > 150) {
      return { handled: false };
    }

    const clientId = clientConfig.id;
    const clientName = clientConfig.name;

    // 0. Botón de confirmación directa de cita (ej. btn_confirm_appt:<uuid> o texto "Confirmar asistencia")
    if (/^btn_confirm_appt:/i.test(text) && senderPhone) {
      const apptId = text.split(':')[1]?.trim();
      if (apptId && /^[0-9a-f-]{36}$/i.test(apptId)) {
        try {
          const clean10 = senderPhone.replace(/\D/g, '').slice(-10);
          const upd = await pool.query(
            `UPDATE appointments SET status = 'confirmed'
             WHERE id = $1 AND client_id = $2 AND RIGHT(REGEXP_REPLACE(COALESCE(customer_phone, ''), '\D', '', 'g'), 10) = $3
             RETURNING customer_name, TO_CHAR(appointment_date, 'YYYY-MM-DD HH24:MI') AS fecha`,
            [apptId, clientId, clean10]
          );
          if (upd.rows.length > 0) {
            return {
              handled: true,
              intent: 'cita_confirmada',
              response: `✅ ¡Gracias *${upd.rows[0].customer_name}*! Tu cita del *${upd.rows[0].fecha}* quedó confirmada en *${clientName}*. Te esperamos.`,
            };
          }
        } catch {}
      }
    }

    // 1. Respuesta directa ($0 tokens) cuando alguien pregunta por un plan específico desde landing a admin
    if (clientId === 'admin') {
      const salesReply = matchAdminSalesFastPath(text);
      if (salesReply) {
        return {
          handled: true,
          intent: 'saludo_menu',
          response: salesReply,
        };
      }
    }

    // 1.5 Saludo inicial / menú principal ($0 tokens) solo si NO trae una pregunta comercial/operativa específica
    const hasSpecificIntent = SALES_OR_ACTION_INTENT_REGEX.test(text) || text.length > 45;
    if (!hasSpecificIntent && (GREETING_REGEX.test(text) || /^btn_menu$/i.test(text))) {
      const isSaaSOrDigital =
        clientId === 'admin' ||
        clientConfig.category === 'saas';

      if (isSaaSOrDigital) {
        return {
          handled: true,
          intent: 'saludo_menu',
          response: `¡Hola! 👋 Soy *Frant*, asesor oficial de *Frant ERP / Diaz Lab*.\n\nTe ayudo a automatizar tu *WhatsApp oficial Meta, POS, inventario, caja y DIAN* desde *$129.000/mes* (14 días gratis).\n\n1️⃣ *Probar 14 días gratis* → https://frant.app/login?mode=register\n2️⃣ Pregúntame por el plan *Esencial*, *Crecimiento* o *Escala*\n3️⃣ Escríbeme *"ejemplo"* para ver cómo atiende en vivo.`,
        };
      }

      return {
        handled: true,
        intent: 'saludo_menu',
        response: `¡Hola! 👋 Bienvenido(a) a *${clientName}*.\n\nElige una opción rápida respondiendo con el número o escribe tu consulta:\n\n1️⃣ 🕒 *Horarios de atención*\n2️⃣ 📍 *Ubicación y sedes*\n3️⃣ 🛍️ *Ver catálogo en línea*\n4️⃣ 💳 *Métodos de pago y transferencias*\n5️⃣ 📅 *Agendar una cita*\n6️⃣ 👤 *Hablar con un asesor humano*\n\nTambién puedes contarme directamente qué producto o servicio buscas. 😊`,
      };
    }

    // 2. Selección o consulta de sedes ($0 tokens)
    if (BRANCHES_REGEX.test(text)) {
      try {
        const branchesRes = await pool.query(
          `SELECT COALESCE(branch_name, name) AS branch_name, COALESCE(address, 'Dirección en consulta') AS address,
                  COALESCE(business_hours, 'Lunes a Sábado 8:00 a.m. - 6:00 p.m.') AS hours
           FROM clients
           WHERE id = $1 OR parent_client_id = $1 OR parent_client_id = (SELECT parent_client_id FROM clients WHERE id = $1 AND parent_client_id IS NOT NULL)
           ORDER BY COALESCE(is_main_branch, FALSE) DESC, name ASC`,
          [clientId]
        );
        if (branchesRes.rows.length > 0) {
          const lines = branchesRes.rows.map(
            (b, i) => `${i + 1}. *${b.branch_name}*\n   🏠 ${b.address}\n   🕒 ${b.hours}`
          );
          return {
            handled: true,
            intent: 'sedes',
            response: `🏢 *Sedes de ${clientName}*\n\n${lines.join('\n\n')}\n\n¿En cuál sede deseas atención?`,
          };
        }
      } catch {}
    }

    // 3. Horarios de atención
    if (SCHEDULE_REGEX.test(text)) {
      try {
        const clientRes = await pool.query(`SELECT business_hours FROM clients WHERE id = $1`, [clientId]);
        const hours = clientRes.rows[0]?.business_hours || 'Lunes a Sábado de 8:00 a.m. a 6:00 p.m.';
        return {
          handled: true,
          intent: 'horario',
          response: `🕒 *Horario de Atención - ${clientName}*\n\n📅 ${hours}\n\n¿Deseas agendar una cita (responde *5*) o hablar con un asesor (*6*)?`,
        };
      } catch {
        return {
          handled: true,
          intent: 'horario',
          response: `🕒 *Horario de Atención - ${clientName}*\n\n📅 Lunes a Sábado de 8:00 a.m. a 6:00 p.m.`,
        };
      }
    }

    // 4. Ubicación / Dirección física
    if (LOCATION_REGEX.test(text)) {
      try {
        const clientRes = await pool.query(`SELECT address, google_maps_url FROM clients WHERE id = $1`, [clientId]);
        const row = clientRes.rows[0];
        const address = row?.address || clientConfig.address || 'Nuestra sede principal';
        const mapsUrl = row?.google_maps_url;
        let response = `📍 *Ubicación - ${clientName}*\n\n🏠 ${address}`;
        if (mapsUrl) response += `\n🗺️ Ver en Google Maps: ${mapsUrl}`;
        response += `\n\n¿Deseas programar tu visita (responde *5*)?`;
        return { handled: true, intent: 'ubicacion', response };
      } catch {
        return {
          handled: true,
          intent: 'ubicacion',
          response: `📍 *Ubicación - ${clientName}*\n\n🏠 ${clientConfig.address || 'Nuestra sede principal'}`,
        };
      }
    }

    // 5. Métodos de Pago libres del comercio (Llave Bre-B/BanRep, QR, Link externo, Bancos, Bold)
    if (PAYMENT_REGEX.test(text)) {
      try {
        const paymentSummary = await buildCustomerPaymentSummary({
          clientId,
          clientName,
          customerPhone: senderPhone,
          queueQrIfPresent: true,
        });
        return {
          handled: true,
          intent: 'metodos_pago',
          response: paymentSummary.text,
          mediaImageUrl: paymentSummary.qrImageUrl || undefined,
        };
      } catch {
        return {
          handled: true,
          intent: 'metodos_pago',
          response: `💳 *Métodos de Pago - ${clientName}*\n\nAceptamos efectivo, tarjetas débito/crédito y transferencias.`,
        };
      }
    }

    // 6. Catálogo Virtual
    if (CATALOG_REGEX.test(text)) {
      try {
        const clientRes = await pool.query(`SELECT slug FROM clients WHERE id = $1`, [clientId]);
        const slug = clientRes.rows[0]?.slug || clientId;
        const catalogUrl = `https://frant.app/c/${slug}`;
        return {
          handled: true,
          intent: 'catalogo',
          response: `🛍️ *Catálogo Virtual - ${clientName}*\n\nExplora nuestros productos, fotos y precios en:\n🔗 ${catalogUrl}\n\nEscríbeme el nombre o referencia que te interesa para confirmarte disponibilidad.`,
        };
      } catch {
        return {
          handled: true,
          intent: 'catalogo',
          response: `🛍️ *Catálogo Virtual - ${clientName}*\n\n¿Qué categoría o referencia estás buscando?`,
        };
      }
    }

    // 7. Agendar cita / Reagendar
    if (APPOINTMENT_TRIGGER_REGEX.test(text)) {
      return {
        handled: true,
        intent: 'agendar_cita',
        response: `📅 *Agendamiento de Citas - ${clientName}*\n\nPor favor indícanos:\n1. Tu nombre completo\n2. Fecha deseada (ej. 2026-12-20)\n3. Hora preferida (ej. 10:00 a.m.)`,
      };
    }

    // 8. Asesor humano
    if (HUMAN_AGENT_TRIGGER_REGEX.test(text)) {
      return {
        handled: true,
        intent: 'asesor_humano',
        response: `👤 *Atención Personalizada*\n\nUn asesor de *${clientName}* te atenderá en breve. Cuéntanos tu consulta aquí.`,
      };
    }

    // 9. Plantillas dinámicas aprendidas (Costo $0 tokens)
    try {
      const dynamicFaq = await FaqMiningService.matchFaqTemplate(clientId, text);
      if (dynamicFaq && dynamicFaq.matched && dynamicFaq.response) {
        return {
          handled: true,
          intent: (dynamicFaq.intent as any) || 'plantilla_faq_dinamica',
          response: dynamicFaq.response,
        };
      }
    } catch (faqErr: any) {
      console.warn(`[FastPathService] Error consultando plantillas dinámicas para ${clientId}:`, faqErr.message);
    }

    return { handled: false };
  }
}
