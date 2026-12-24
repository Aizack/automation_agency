import { pool } from '../database/postgres';

export interface ClientConfig {
  id: string;
  name: string;
  phoneNumber: string; // El número de WhatsApp que la agencia le asignó o conectó a este cliente
  systemPrompt: string;
  activeTools: string[];
  status: string;      // Estado de la cuenta (active, suspended, inactive)
  agentPhone?: string; // Teléfono del agente humano para el traspaso de chat
  driveFolderId?: string; // ID de la carpeta de Google Drive compartida para el RAG
  username?: string;
  password?: string;
  email?: string;
  contactName?: string;
  ownerPhone?: string;
  firstMessageNotified?: boolean;
  isActivated?: boolean;
  category?: string;
  personType?: string;
  enabledModules?: any;
  logo_url?: string;
  nit?: string;
  address?: string;
  invoiceFooter?: string;
  businessHours?: string;
  googleMapsUrl?: string;
  slug?: string;
  metaPhoneNumberId?: string;
  metaWabaId?: string;
  metaWaToken?: string;
  country?: string;
  country_code?: string;
  timezone?: string;
  planTier?: string;
  isBillingExempt?: boolean;
  billingExemptReason?: string | null;
}

/**
 * Consulta la base de datos PostgreSQL para buscar la configuración del cliente
 * asociándolo con su número de teléfono registrado.
 */
export const getClientConfigByPhone = async (phone: string): Promise<ClientConfig | null> => {
  try {
    const res = await pool.query(
      `SELECT 
        id, 
        name, 
        phone_number AS "phoneNumber", 
        system_prompt AS "systemPrompt", 
        active_tools AS "activeTools", 
        status,
        agent_phone AS "agentPhone",
        drive_folder_id AS "driveFolderId",
        owner_phone AS "ownerPhone",
        first_message_notified AS "firstMessageNotified",
        is_activated AS "isActivated",
        category,
        COALESCE(country, 'Colombia') AS country,
        COALESCE(country_code, '57') AS country_code,
        COALESCE(timezone, 'America/Bogota') AS timezone,
        person_type AS "personType",
        enabled_modules AS "enabledModules",
        logo_url,
        nit,
        address,
        invoice_footer AS "invoiceFooter",
        COALESCE(business_hours, 'Lunes a Sábado de 8:00 a.m. a 6:00 p.m.') AS "businessHours",
        google_maps_url AS "googleMapsUrl",
        slug,
        meta_phone_number_id AS "metaPhoneNumberId",
        meta_waba_id AS "metaWabaId",
        meta_wa_token AS "metaWaToken",
        COALESCE(plan_tier, 'esencial') AS "planTier",
        COALESCE(is_billing_exempt, FALSE) AS "isBillingExempt",
        billing_exempt_reason AS "billingExemptReason"
       FROM clients 
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone_number, ''), '\\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE(COALESCE($1, ''), '\\D', '', 'g'), 10)
          OR meta_phone_number_id = $1
       LIMIT 1`,
      [phone]
    );

    if (res.rows.length === 0) {
      return null;
    }

    return res.rows[0] as ClientConfig;
  } catch (error) {
    console.error("[Config] ❌ Error buscando configuración de cliente en la base de datos:", error);
    return null;
  }
};

/**
 * Consulta la base de datos PostgreSQL para buscar la configuración del cliente por su ID
 */
export const getClientConfigById = async (id: string): Promise<ClientConfig | null> => {
  try {
    const res = await pool.query(
      `SELECT 
        id, 
        name, 
        phone_number AS "phoneNumber", 
        system_prompt AS "systemPrompt", 
        active_tools AS "activeTools", 
        status,
        agent_phone AS "agentPhone",
        drive_folder_id AS "driveFolderId",
        owner_phone AS "ownerPhone",
        first_message_notified AS "firstMessageNotified",
        is_activated AS "isActivated",
        category,
        person_type AS "personType",
        enabled_modules AS "enabledModules",
        logo_url,
        nit,
        address,
        invoice_footer AS "invoiceFooter",
        COALESCE(business_hours, 'Lunes a Sábado de 8:00 a.m. a 6:00 p.m.') AS "businessHours",
        google_maps_url AS "googleMapsUrl",
        slug,
        meta_phone_number_id AS "metaPhoneNumberId",
        meta_waba_id AS "metaWabaId",
        meta_wa_token AS "metaWaToken",
        COALESCE(plan_tier, 'esencial') AS "planTier",
        COALESCE(is_billing_exempt, FALSE) AS "isBillingExempt",
        billing_exempt_reason AS "billingExemptReason"
       FROM clients 
       WHERE id = $1 LIMIT 1`,
      [id]
    );

    if (res.rows.length === 0) {
      return null;
    }

    return res.rows[0] as ClientConfig;
  } catch (error) {
    console.error("[Config] ❌ Error buscando configuración de cliente por ID:", error);
    return null;
  }
};