import { pool } from './postgres';
import { ClientConfig } from '../core/config';
import { DEFAULT_CLIENT_ACTIVE_TOOLS } from '../config/planCatalog';
import { seedAccountingAccountsForClient } from '../data/pucColombiaSeed';

/**
 * Registra un nuevo cliente (Tenant) en la base de datos PostgreSQL.
 */
export const createClient = async (client: {
  id: string;
  name: string;
  phone_number?: string | null;
  system_prompt: string;
  active_tools?: string[];
  agent_phone?: string;
  drive_folder_id?: string;
  username?: string;
  password?: string;
  email?: string;
  contact_name?: string;
  owner_phone?: string;
  first_message_notified?: boolean;
  is_activated?: boolean;
  category?: string;
  country?: string;
  country_code?: string;
  timezone?: string;
  plan_tier?: string;
  is_billing_exempt?: boolean;
  billing_exempt_reason?: string | null;
}): Promise<void> => {
  try {
    await pool.query(
      `INSERT INTO clients (id, name, phone_number, system_prompt, active_tools, agent_phone, drive_folder_id, username, password, email, contact_name, owner_phone, first_message_notified, is_activated, category, status, country, country_code, timezone, plan_tier, is_billing_exempt, billing_exempt_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'active', $16, $17, $18, $19, $20, $21)`,
      [
        client.id,
        client.name,
        client.phone_number || null,
        client.system_prompt,
        client.active_tools && client.active_tools.length > 0
          ? client.active_tools
          : DEFAULT_CLIENT_ACTIVE_TOOLS,
        client.agent_phone || null,
        client.drive_folder_id || null,
        client.username || null,
        client.password || null,
        client.email || null,
        client.contact_name || null,
        client.owner_phone || null,
        client.first_message_notified || false,
        client.is_activated || false,
        client.category || 'optica',
        client.country || 'Colombia',
        client.country_code || '57',
        client.timezone || 'America/Bogota',
        client.plan_tier || (client.is_billing_exempt ? 'escala' : 'esencial'),
        Boolean(client.is_billing_exempt),
        client.billing_exempt_reason || (client.is_billing_exempt ? 'Cortesía Full Indefinida (Sin Cobro)' : null)
      ]
    );
    console.log(`[CRUD] Client '${client.name}' (ID: ${client.id}) successfully created.`);
    seedAccountingAccountsForClient(client.id).catch((err) =>
      console.warn(`[CRUD] Seed PUC inicial diferido para ${client.id}:`, err?.message)
    );
  } catch (error) {
    console.error("[CRUD] ❌ Error creating client in DB:", error);
    throw error;
  }
};

/**
 * Obtiene la configuración de un cliente por su ID único.
 */
export const getClientById = async (id: string): Promise<ClientConfig | null> => {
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
        username,
        password,
        email,
        contact_name AS "contactName",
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
        branch_name AS "branchName",
        is_main_branch AS "isMainBranch",
        parent_client_id AS "parentClientId",
        phone,
        has_custom_tax_id AS "hasCustomTaxId",
        legal_name AS "legalName",
        custom_tax_id AS "customTaxId",
        COALESCE(tax_regime, 'no_responsable_iva') AS "tax_regime",
        COALESCE(default_tax_rate, 0) AS "default_tax_rate",
        COALESCE(prices_include_tax, TRUE) AS "prices_include_tax",
        COALESCE(is_withholding_agent, FALSE) AS "is_withholding_agent",
        municipality_code,
        ciiu_code,
        legal_representative_name,
        legal_representative_doc,
        accountant_name,
        accountant_tp,
        COALESCE(fiscal_mode, 'disabled') AS fiscal_mode,
        COALESCE(plan_tier, 'esencial') AS "planTier",
        COALESCE(is_billing_exempt, FALSE) AS "isBillingExempt",
        billing_exempt_reason AS "billingExemptReason",
        meta_phone_number_id AS "metaPhoneNumberId",
        meta_waba_id AS "metaWabaId",
        meta_wa_token AS "metaWaToken",
        mfa_enabled,
        COALESCE(mfa_methods, '[]'::jsonb) AS mfa_methods,
        COALESCE(backup_codes, '[]'::jsonb) AS backup_codes
       FROM clients 
       WHERE id = $1 LIMIT 1`,
      [id]
    );

    if (res.rows.length === 0) {
      return null;
    }
    const client = res.rows[0];

    // Si es una sede hija y no tiene un logo propio, heredar el logo de la empresa matriz
    if (!client.logo_url && client.parentClientId) {
      const parentRes = await pool.query(`SELECT logo_url FROM clients WHERE id = $1 LIMIT 1`, [client.parentClientId]);
      if (parentRes.rows.length > 0 && parentRes.rows[0].logo_url) {
        client.logo_url = parentRes.rows[0].logo_url;
      }
    }

    return client as ClientConfig;
  } catch (error) {
    console.error(`[CRUD] ❌ Error fetching client with ID ${id}:`, error);
    throw error;
  }
};

const ALLOWED_CLIENT_COLUMNS = new Set([
  'name',
  'phone_number',
  'system_prompt',
  'active_tools',
  'status',
  'agent_phone',
  'drive_folder_id',
  'username',
  'password',
  'email',
  'contact_name',
  'owner_phone',
  'first_message_notified',
  'is_activated',
  'meta_phone_number_id',
  'meta_waba_id',
  'meta_wa_token',
  'logo_url',
  'parent_client_id',
  'category',
  'person_type',
  'country',
  'country_code',
  'timezone',
  'mfa_enabled',
  'mfa_methods',
  'mfa_totp_secret',
  'plan_tier',
  'is_billing_exempt',
  'billing_exempt_reason'
]);

/**
 * Actualiza los campos específicos de un cliente con protección estricta contra SQL Injection.
 */
export const updateClient = async (
  id: string,
  updates: Record<string, any>
): Promise<void> => {
  try {
    const setQuery: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    Object.entries(updates).forEach(([key, value]) => {
      if (!ALLOWED_CLIENT_COLUMNS.has(key)) {
        console.warn(`[CRUD] ⚠️ Campo no permitido ignorado en updateClient: ${key}`);
        return;
      }
      setQuery.push(`"${key}" = $${paramIndex}`);
      values.push(value);
      paramIndex++;
    });

    if (setQuery.length === 0) return;

    values.push(id);
    const queryStr = `UPDATE clients SET ${setQuery.join(', ')} WHERE id = $${paramIndex}`;

    await pool.query(queryStr, values);
    console.log(`[CRUD] Client with ID '${id}' successfully updated.`);
  } catch (error) {
    console.error(`[CRUD] ❌ Error updating client with ID ${id}:`, error);
    throw error;
  }
};

/**
 * Cambia el estado de facturación de un cliente (ej. 'active', 'suspended').
 */
export const updateClientStatus = async (id: string, status: 'active' | 'suspended' | 'inactive'): Promise<void> => {
  try {
    await pool.query('UPDATE clients SET status = $1 WHERE id = $2', [status, id]);
    console.log(`[CRUD] Status of client '${id}' set to '${status}'.`);
  } catch (error) {
    console.error(`[CRUD] ❌ Error updating status of client ${id}:`, error);
    throw error;
  }
};

/**
 * Elimina un cliente por su ID.
 */
export const deleteClient = async (id: string): Promise<void> => {
  try {
    await pool.query('DELETE FROM clients WHERE id = $1', [id]);
    console.log(`[CRUD] Client with ID '${id}' deleted from database.`);
  } catch (error) {
    console.error(`[CRUD] ❌ Error deleting client ${id}:`, error);
    throw error;
  }
};

/**
 * Devuelve la lista completa de todos los clientes.
 */
export const listClients = async (): Promise<ClientConfig[]> => {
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
        username,
        password,
        email,
        contact_name AS "contactName",
        owner_phone AS "ownerPhone",
        first_message_notified AS "firstMessageNotified",
        is_activated AS "isActivated",
        category,
        enabled_modules AS "enabledModules",
        logo_url,
        parent_client_id AS "parentClientId",
        COALESCE(plan_tier, 'esencial') AS "planTier",
        COALESCE(is_billing_exempt, FALSE) AS "isBillingExempt",
        billing_exempt_reason AS "billingExemptReason",
        COALESCE(fiscal_mode, 'disabled') AS "fiscalMode",
        meta_phone_number_id AS "metaPhoneNumberId",
        meta_waba_id AS "metaWabaId",
        meta_wa_token AS "metaWaToken"
       FROM clients 
       ORDER BY created_at DESC`
    );
    return res.rows as ClientConfig[];
  } catch (error) {
    console.error("[CRUD] ❌ Error listing clients:", error);
    throw error;
  }
};
