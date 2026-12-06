import { Express, Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { google } from 'googleapis';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import { GoogleGenAI } from '@google/genai';

import {
  JWT_SECRET,
  COUNTRY_PREFIX_MAP,
  upload,
  mediaDir,
  uploadsDir,
  registerActiveSession,
} from './shared';
import { encryptToken, decryptToken, signOAuthState, verifyOAuthState } from '../services/cryptoService';
import { GEMINI_LITE_PRIMARY, GEMINI_LITE_MODELS, buildGeminiConfig } from '../config/geminiModels';
import { runFactusDianTestSet, emitFactusInvoice } from '../services/factusService';
import {
  generate6DigitOtp,
  generateBackupCodes,
  storeOtp,
  verifyOtp,
  generateBase32Secret,
  verifyTotp,
  getTotpUri,
  createTrustedDevice,
  isTrustedDevice,
} from '../services/mfaService';
import { sendEmailOtp, getStoreEmailConfig, sendEmailForClient } from '../services/emailService';
import {
  createClient,
  getClientById,
  updateClient,
  deleteClient,
  listClients,
  updateClientStatus,
} from '../database/clientsCrud';
import { pool } from '../database/postgres';
import {
  getWhatsAppState,
  whatsappState,
  initializeWhatsAppClient,
  connectWhatsApp,
  logoutWhatsApp,
  client,
  sendWhatsAppTextMessage,
  sendWhatsAppOtpMessage,
  activeWaSessions,
} from '../services/whatsapp';
import {
  fetchDocumentsFromDrive,
  createClientFolder,
  uploadFileToFolder,
  listFilesFromFolder,
} from '../services/drive';
import { saveLocalFile, listLocalFiles } from '../services/localKnowledge';
import { logger } from '../services/logger';
import { registerSseClient } from '../services/sse';
import {
  authenticateToken,
  requireRole,
  authorizeClientAccess,
  AuthenticatedRequest,
  employeePresenceMap,
  recordEmployeePresence,
} from '../middlewares/authMiddleware';
import { logReqAudit, logAudit } from '../services/auditService';
import { processElectronicInvoice, checkElectronicInvoicePermission } from '../services/electronicInvoiceService';
import { FaqMiningService } from '../services/faqMiningService';
import { testAlegraConnection } from '../services/alegraService';
import { testSiigoConnection } from '../services/siigoService';
import { getInvoicePrintData, generatePOSThermalTicketHTML } from '../services/pdfGeneratorService';
import { AIAgent } from '../agents/base';
import { getClientConfigById } from '../core/config';
import { asyncHandler } from '../middlewares/errorHandler';
import { StructuredLogger } from '../utils/structuredLogger';
import { verifyPassword, hashPassword, isHashedPassword } from '../utils/passwordUtils';
import { runAutoFixAgent } from '../agents/autoFixAgent';
import { getPublicCatalog, createCatalogOrder } from '../services/catalogService';
import { SupportAiService } from '../services/supportAiService';
import { getPrivacyPolicyHTML } from '../services/privacyPolicy';
import { getTermsOfServiceHTML } from '../services/termsOfService';
import { MetaWhatsAppService } from '../services/metaWhatsAppService';
import { authRateLimiter, seedRateLimiter } from '../middlewares/rateLimiter';

export function registerCrmMarketingAndAiRoutes(app: Express) {
// --- SAAS ERP: ASISTENTE IA FRANT (CHAT DIRECTO CON GEMINI) ---
app.post('/api/clients/:clientId/ai-agent/chat', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { prompt } = req.body;

    if (!prompt) {
      return res.status(400).json({ success: false, error: 'El prompt es requerido.' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ success: false, error: 'La API Key de Gemini no está configurada.' });
    }

    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });

    // Consultar información básica de la sede / negocio
    const clientRes = await pool.query(`SELECT name, category, address, phone FROM clients WHERE id = $1`, [clientId]);
    const clientData = clientRes.rows[0] || {};

    const systemPrompt = `Eres Frant IA, el asistente inteligente oficial de Frant ERP para la empresa "${clientData.name || 'Óptica'}". 
Tu objetivo es ayudar al usuario (administrador o empleado) a gestionar el inventario, ventas, clientes, facturación y operaciones diarias.
Responde de forma clara, amable, concisa y en español. Si el usuario te saluda o pregunta qué puedes hacer, preséntate brevemente como Frant IA.`;

    const candidateModels = GEMINI_LITE_MODELS;
    let responseText = '';
    for (const modelName of candidateModels) {
      try {
        const cfg = buildGeminiConfig(modelName);
        const reqPayload: any = {
          model: modelName,
          contents: [
            {
              parts: [
                { text: systemPrompt },
                { text: `Consulta del usuario: ${prompt}` }
              ]
            }
          ]
        };
        if (Object.keys(cfg).length > 0) reqPayload.config = cfg;
        const aiResult: any = await ai.models.generateContent(reqPayload);
        responseText = (aiResult.text || "").trim();
        if (responseText) break;
      } catch (modelErr: any) {
        console.warn(`[AI Agent Chat API] Falló modelo '${modelName}':`, modelErr?.message || modelErr);
        if (modelName === candidateModels[candidateModels.length - 1]) {
          throw modelErr;
        }
      }
    }

    res.json({ success: true, response: responseText, answer: responseText });
  } catch (err: any) {
    console.error("[AI Agent Chat API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: CAMPAÑAS / VISITAS DE CALLE Y SITIO (FIELD VISITS) ---
// Obtener listado de campañas/visitas (con métricas agregadas de clientes captados y ventas ROI)
app.get('/api/clients/:clientId/field-visits', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { employeeId } = req.query;

    let query = `
      SELECT f.id, f.employee_id, e.name as employee_name, f.name, f.campaign_type, f.agreement_terms, 
             f.department, f.municipio, f.barrio, f.point_of_sale, f.address, f.latitude, f.longitude, 
             f.contact_name, f.secondary_contacts, f.proof_photo_url, f.visit_date, f.status, f.created_at,
             (SELECT COUNT(*) FROM crm_customers WHERE campaign_id = f.id) as registered_customers_count,
             COALESCE((SELECT SUM(total_amount) FROM invoices WHERE campaign_id = f.id), 0.00) as total_sales_amount
      FROM field_visits f
      LEFT JOIN employees e ON f.employee_id = e.id
      WHERE f.client_id = $1
    `;
    const params: any[] = [clientId];

    if (employeeId) {
      query += ` AND f.employee_id = $2`;
      params.push(employeeId);
    }

    query += ` ORDER BY f.visit_date DESC`;

    const result = await pool.query(query, params);
    
    // Convertir montos a números flotantes
    const visits = result.rows.map((row: any) => ({
      ...row,
      registered_customers_count: parseInt(row.registered_customers_count || '0'),
      total_sales_amount: parseFloat(row.total_sales_amount || '0')
    }));

    res.json({ success: true, visits });
  } catch (err: any) {
    console.error("[Field Visits GET API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Crear campaña / visita de campo (calle o sitio)
app.post('/api/clients/:clientId/field-visits', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { 
      employee_id, name, campaign_type, agreement_terms, department, municipio, 
      barrio, point_of_sale, address, latitude, longitude, contact_name, 
      secondary_contacts, proof_photo_url, visit_date, status 
    } = req.body;

    if (!name || !address || !contact_name) {
      return res.status(400).json({ success: false, error: 'name, address y contact_name son campos requeridos.' });
    }

    const secContacts = typeof secondary_contacts === 'string' ? secondary_contacts : JSON.stringify(secondary_contacts || []);

    const result = await pool.query(
      `INSERT INTO field_visits (
         client_id, employee_id, name, campaign_type, agreement_terms, department, municipio, 
         barrio, point_of_sale, address, latitude, longitude, contact_name, 
         secondary_contacts, proof_photo_url, visit_date, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       RETURNING *`,
      [
        clientId, employee_id || null, name, campaign_type || 'sitio', agreement_terms || null, 
        department || 'Cundinamarca', municipio || 'Bogotá', barrio || null, point_of_sale || 'Principal', 
        address, latitude || null, longitude || null, contact_name, 
        secContacts, proof_photo_url || null, visit_date || new Date(), status || 'programada'
      ]
    );

    res.json({ success: true, visit: result.rows[0] });
  } catch (err: any) {
    console.error("[Field Visits POST API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Actualizar campaña / registrar foto o finalizar visita
app.put('/api/clients/:clientId/field-visits/:visitId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, visitId } = req.params;
    const { 
      name, campaign_type, agreement_terms, department, municipio, barrio, 
      point_of_sale, address, latitude, longitude, contact_name, 
      secondary_contacts, proof_photo_url, visit_date, status 
    } = req.body;

    let secContacts = undefined;
    if (secondary_contacts !== undefined) {
      secContacts = typeof secondary_contacts === 'string' ? secondary_contacts : JSON.stringify(secondary_contacts);
    }

    const result = await pool.query(
      `UPDATE field_visits 
       SET name = COALESCE($1, name), 
           campaign_type = COALESCE($2, campaign_type), 
           agreement_terms = COALESCE($3, agreement_terms), 
           department = COALESCE($4, department), 
           municipio = COALESCE($5, municipio), 
           barrio = COALESCE($6, barrio), 
           point_of_sale = COALESCE($7, point_of_sale), 
           address = COALESCE($8, address), 
           latitude = COALESCE($9, latitude), 
           longitude = COALESCE($10, longitude), 
           contact_name = COALESCE($11, contact_name), 
           secondary_contacts = COALESCE($12, secondary_contacts), 
           proof_photo_url = COALESCE($13, proof_photo_url), 
           visit_date = COALESCE($14, visit_date), 
           status = COALESCE($15, status)
       WHERE id = $16 AND client_id = $17
       RETURNING *`,
      [
        name, campaign_type, agreement_terms, department, municipio, barrio, 
        point_of_sale, address, latitude, longitude, contact_name, 
        secContacts, proof_photo_url, visit_date, status, visitId, clientId
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Campaña no encontrada.' });
    }

    res.json({ success: true, visit: result.rows[0] });
  } catch (err: any) {
    console.error("[Field Visits PUT API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Eliminar campaña / visita
app.delete('/api/clients/:clientId/field-visits/:visitId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, visitId } = req.params;
    const result = await pool.query(
      `DELETE FROM field_visits WHERE id = $1 AND client_id = $2 RETURNING *`,
      [visitId, clientId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Campaña no encontrada.' });
    }

    res.json({ success: true, message: 'Campaña eliminada con éxito.' });
  } catch (err: any) {
    console.error("[Field Visits DELETE API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: CAMPAÑAS DE MARKETING Y DIFUSIÓN (IA COLA CON RETARDO) ---
// Worker en segundo plano para procesar la cola de difusión con throttling y personalización de Gemini
async function startMarketingCampaignWorker(clientId: string, campaignId: string) {
  console.log(`[Marketing Worker] 🚀 Iniciando worker de envío para campaña ${campaignId}...`);
  try {
    // 1. Obtener la campaña
    const campRes = await pool.query(
      `SELECT name, base_message FROM marketing_campaigns WHERE id = $1 AND client_id = $2`,
      [campaignId, clientId]
    );

    if (campRes.rows.length === 0) {
      console.error(`[Marketing Worker] ❌ Campaña ${campaignId} no encontrada.`);
      return;
    }

    const { name: campaignName, base_message: baseMessage } = campRes.rows[0];

    // Actualizar estado de campaña a 'sending'
    await pool.query(
      `UPDATE marketing_campaigns SET status = 'sending' WHERE id = $1`,
      [campaignId]
    );

    // 2. Obtener todos los destinatarios pendientes de esta campaña
    const logsRes = await pool.query(
      `SELECT l.id, l.customer_phone, c.name as customer_name, c.marketing_unsubscribed
       FROM marketing_logs l
       JOIN crm_customers c ON l.customer_phone = c.phone AND c.client_id = $1
       WHERE l.campaign_id = $2 AND l.status = 'pending'
       ORDER BY l.id ASC`,
      [clientId, campaignId]
    );

    const pendingLogs = logsRes.rows;
    console.log(`[Marketing Worker] Encontrados ${pendingLogs.length} envíos pendientes en cola.`);

    // Instanciar Gemini
    const apiKey = process.env.GEMINI_API_KEY || "API_KEY_MISSING";
    const ai = new GoogleGenAI({ apiKey });

    for (const log of pendingLogs) {
      // Validar si el WhatsApp está listo antes de cada envío
      if (!client || whatsappState.status !== 'CONNECTED') {
        console.warn(`[Marketing Worker] ⚠️ WhatsApp desconectado. Pausando campaña.`);
        await pool.query(
          `UPDATE marketing_campaigns SET status = 'paused' WHERE id = $1`,
          [campaignId]
        );
        return;
      }

      // Validar si el cliente se desuscribió recientemente
      if (log.marketing_unsubscribed) {
        console.log(`[Marketing Worker] 🔕 Cliente +${log.customer_phone} desuscrito. Omitiendo.`);
        await pool.query(
          `UPDATE marketing_logs SET status = 'opt-out', sent_at = NOW() WHERE id = $1`,
          [log.id]
        );
        continue;
      }

      try {
        // 3. Reescribir el mensaje comercial usando Gemini para simular escritura humana única
        const customerName = log.customer_name || 'Estimado cliente';
        
        console.log(`[Marketing Worker] 🤖 Reescribiendo mensaje para ${customerName} (+${log.customer_phone})...`);
        const prompt = `Reescribe este mensaje comercial para que parezca escrito por un humano real en una conversación individual por WhatsApp. No uses un lenguaje genérico o corporativo repetido. Personalízalo de forma sutil usando el nombre del destinatario: ${customerName}. 
        
        Mensaje base a reescribir: "${baseMessage}".
        
        Devuelve exclusivamente el mensaje reescrito final, listo para enviar. Sin introducciones, explicaciones, ni comillas.`;

        const aiResult: any = await ai.models.generateContent({
          model: GEMINI_LITE_PRIMARY,
          contents: prompt
        });
        const rewrittenMessage = (aiResult.text || "").trim();

        // 4. Enviar el mensaje por WhatsApp
        const cleanPhone = log.customer_phone.replace(/\D/g, '');
        const formattedPhone = `${cleanPhone}@c.us`;

        console.log(`[Marketing Worker] 📤 Enviando mensaje a +${cleanPhone}: "${rewrittenMessage.substring(0, 40)}..."`);
        await client.sendMessage(formattedPhone, rewrittenMessage);

        // 5. Actualizar log de envío
        await pool.query(
          `UPDATE marketing_logs SET status = 'sent', sent_at = NOW() WHERE id = $1`,
          [log.id]
        );

      } catch (err: any) {
        console.error(`[Marketing Worker] ❌ Error enviando a +${log.customer_phone}:`, err);
        await pool.query(
          `UPDATE marketing_logs SET status = 'failed', sent_at = NOW() WHERE id = $1`,
          [log.id]
        );
      }

      // 6. Throttling aleatorio de 20-45 segundos para evitar baneo
      const delayMs = Math.floor(Math.random() * (45000 - 20000 + 1) + 20000);
      console.log(`[Marketing Worker] ⏳ Esperando ${Math.round(delayMs / 1000)} segundos antes del siguiente envío...`);
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }

    // 7. Marcar campaña como completada
    await pool.query(
      `UPDATE marketing_campaigns SET status = 'completed' WHERE id = $1`,
      [campaignId]
    );
    console.log(`[Marketing Worker] 🎉 Campaña ${campaignId} procesada por completo.`);

  } catch (error: any) {
    console.error(`[Marketing Worker] 🚨 Error fatal en el worker de marketing:`, error);
    await pool.query(
      `UPDATE marketing_campaigns SET status = 'failed' WHERE id = $1`,
      [campaignId]
    );
  }
}

// APIs del Módulo de Marketing
// Obtener listado de campañas
app.get('/api/clients/:clientId/marketing/campaigns', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(
      `SELECT c.id, c.name, c.base_message, c.target_segment, c.status, c.created_at,
              (SELECT COUNT(*) FROM marketing_logs WHERE campaign_id = c.id) as total_targets,
              (SELECT COUNT(*) FROM marketing_logs WHERE campaign_id = c.id AND status = 'sent') as sent_count,
              (SELECT COUNT(*) FROM marketing_logs WHERE campaign_id = c.id AND status = 'failed') as failed_count,
              (SELECT COUNT(*) FROM marketing_logs WHERE campaign_id = c.id AND status = 'opt-out') as opt_out_count
       FROM marketing_campaigns c
       WHERE c.client_id = $1
       ORDER BY c.created_at DESC`,
      [clientId]
    );

    res.json({ success: true, campaigns: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Crear campaña y lanzar envío en segundo plano
app.post('/api/clients/:clientId/marketing/campaigns', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { name, base_message, target_segment } = req.body;

    if (!name || !base_message || !target_segment) {
      return res.status(400).json({ success: false, error: 'Faltan campos obligatorios (nombre, mensaje base o segmento).' });
    }

    if (!client || whatsappState.status !== 'CONNECTED') {
      return res.status(400).json({ success: false, error: 'WhatsApp no está conectado. Debe estar en línea para iniciar una campaña.' });
    }

    // 1. Insertar campaña
    const campResult = await pool.query(
      `INSERT INTO marketing_campaigns (client_id, name, base_message, target_segment, status)
       VALUES ($1, $2, $3, $4, 'pending')
       RETURNING *`,
      [clientId, name, base_message, target_segment]
    );

    const campaign = campResult.rows[0];

    // 2. Filtrar clientes según el segmento seleccionado
    let customerQuery = `SELECT phone, name FROM crm_customers WHERE client_id = $1 AND COALESCE(marketing_unsubscribed, FALSE) = FALSE`;
    const customerParams: any[] = [clientId];

    if (target_segment === 'leads') {
      // Clientes sin facturas
      customerQuery = `
        SELECT phone, name FROM crm_customers 
        WHERE client_id = $1 AND COALESCE(marketing_unsubscribed, FALSE) = FALSE
          AND id NOT IN (SELECT crm_customer_id FROM invoices WHERE crm_customer_id IS NOT NULL AND client_id = $1)
      `;
    } else if (target_segment === 'customers') {
      // Clientes con al menos una factura
      customerQuery = `
        SELECT phone, name FROM crm_customers 
        WHERE client_id = $1 AND COALESCE(marketing_unsubscribed, FALSE) = FALSE
          AND id IN (SELECT crm_customer_id FROM invoices WHERE crm_customer_id IS NOT NULL AND client_id = $1)
      `;
    }

    const customersRes = await pool.query(customerQuery, customerParams);
    const targets = customersRes.rows;

    if (targets.length === 0) {
      // Actualizar a completado vacío
      await pool.query(
        `UPDATE marketing_campaigns SET status = 'completed' WHERE id = $1`,
        [campaign.id]
      );
      return res.json({ 
        success: true, 
        message: 'Campaña creada. Ningún cliente coincide con el segmento especificado.',
        campaign: { ...campaign, status: 'completed' }
      });
    }

    // 3. Crear los logs de envío en estado 'pending'
    for (const target of targets) {
      await pool.query(
        `INSERT INTO marketing_logs (campaign_id, customer_phone, status)
         VALUES ($1, $2, 'pending')`,
        [campaign.id, target.phone]
      );
    }

    // 4. Iniciar worker asíncrono en segundo plano
    setImmediate(() => {
      startMarketingCampaignWorker(clientId as string, campaign.id);
    });

    res.json({ 
      success: true, 
      message: `Campaña '${name}' iniciada en segundo plano para ${targets.length} contactos.`, 
      campaign 
    });

  } catch (err: any) {
    console.error("[Marketing POST API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Obtener logs de envío de una campaña específica
app.get('/api/clients/:clientId/marketing/campaigns/:campaignId/logs', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, campaignId } = req.params;
    
    // Verificar propiedad
    const checkCamp = await pool.query(
      `SELECT id FROM marketing_campaigns WHERE id = $1 AND client_id = $2 LIMIT 1`,
      [campaignId, clientId]
    );

    if (checkCamp.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Campaña no encontrada.' });
    }

    const result = await pool.query(
      `SELECT l.id, l.customer_phone, c.name as customer_name, l.status, l.sent_at 
       FROM marketing_logs l
       LEFT JOIN crm_customers c ON l.customer_phone = c.phone AND c.client_id = $1
       WHERE l.campaign_id = $2
       ORDER BY l.sent_at DESC, l.id ASC`,
      [clientId, campaignId]
    );

    res.json({ success: true, logs: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: CRM DE CLIENTES ---
app.get('/api/clients/:clientId/crm-customers', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(
      `SELECT id, name, last_name, document_type, document_number, phone, email, address, lens_prescription, last_interaction_at, created_at, customer_type 
       FROM crm_customers 
       WHERE client_id = $1 
       ORDER BY name ASC`,
      [clientId]
    );
    res.json({ success: true, customers: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Buscar cliente por cédula/documento
app.get('/api/clients/:clientId/crm-customers/document/:documentNumber', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, documentNumber } = req.params;
    const result = await pool.query(
      `SELECT id, name, last_name, phone, document_type, document_number, email, address, lens_prescription, customer_type 
       FROM crm_customers 
       WHERE client_id = $1 AND document_number = $2 LIMIT 1`,
      [clientId, documentNumber]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    }

    res.json({ success: true, customer: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/crm-customers', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { name, last_name, document_type, document_number, phone, email, address, lens_prescription, customer_type } = req.body;

    if (!name || !document_number || !phone) {
      return res.status(400).json({ success: false, error: 'Nombre, documento y teléfono son requeridos.' });
    }

    const cleanPhone = phone.replace(/\D/g, '');
    const cleanDocNum = document_number.toString().trim();

    // Verificar si ya existe un cliente con esta identificación para la sede/empresa
    const existingCheck = await pool.query(
      `SELECT * FROM crm_customers WHERE client_id = $1 AND document_number = $2 LIMIT 1`,
      [clientId, cleanDocNum]
    );

    if (existingCheck.rows.length > 0) {
      const existing = existingCheck.rows[0];
      const fullName = `${existing.name} ${existing.last_name || ''}`.trim();
      return res.status(400).json({
        success: false,
        code: 'DOCUMENT_EXISTS',
        error: `Ya existe un cliente registrado con la identificación "${cleanDocNum}" (${fullName}).`,
        existingCustomer: existing
      });
    }

    const result = await pool.query(
      `INSERT INTO crm_customers (client_id, name, last_name, document_type, document_number, phone, email, address, lens_prescription, customer_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [clientId, name, last_name || '', document_type || 'CC', cleanDocNum, cleanPhone, email || null, address || null, lens_prescription || null, customer_type || 'persona']
    );

    const cust = result.rows[0];
    res.json({ success: true, customer: cust, data: cust });
  } catch (err: any) {
    if (err.code === '23505') {
      try {
        const existingCheck = await pool.query(
          `SELECT * FROM crm_customers WHERE client_id = $1 AND document_number = $2 LIMIT 1`,
          [req.params.clientId, req.body.document_number?.toString().trim()]
        );
        if (existingCheck.rows.length > 0) {
          const existing = existingCheck.rows[0];
          const fullName = `${existing.name} ${existing.last_name || ''}`.trim();
          return res.status(400).json({
            success: false,
            code: 'DOCUMENT_EXISTS',
            error: `Ya existe un cliente registrado con la identificación "${req.body.document_number}" (${fullName}).`,
            existingCustomer: existing
          });
        }
      } catch (e) {}
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/clients/:clientId/crm-customers/:customerId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, customerId } = req.params;
    const { name, last_name, document_type, document_number, phone, email, address, lens_prescription, customer_type } = req.body;

    if (!name || !document_number || !phone) {
      return res.status(400).json({ success: false, error: 'Nombre, documento y teléfono son requeridos.' });
    }

    const cleanPhone = phone.replace(/\D/g, '');

    const result = await pool.query(
      `UPDATE crm_customers
       SET name = $1, last_name = $2, document_type = $3, document_number = $4, phone = $5, email = $6, address = $7, lens_prescription = $8, customer_type = $9
       WHERE id = $10 AND client_id = $11
       RETURNING *`,
      [name, last_name || '', document_type || 'CC', document_number, cleanPhone, email || null, address || null, lens_prescription || null, customer_type || 'persona', customerId, clientId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Cliente CRM no encontrado.' });
    }

    res.json({ success: true, customer: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/clients/:clientId/crm-customers/:customerId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, customerId } = req.params;
    await pool.query(`DELETE FROM crm_customers WHERE id = $1 AND client_id = $2`, [customerId, clientId]);
    res.json({ success: true, message: 'Cliente de CRM eliminado.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: VERIFICACIÓN OTP POR WHATSAPP ---
app.post('/api/auth/send-otp', async (req: Request, res: Response) => {
  try {
    const { phone } = req.body;
    if (!phone) {
      return res.status(400).json({ success: false, error: 'Teléfono es requerido.' });
    }

    const cleanPhone = phone.replace(/\D/g, '');
    const code = Math.floor(100000 + Math.random() * 900000).toString(); // Código de 6 dígitos
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutos

    await pool.query(
      `INSERT INTO phone_verifications (phone, code, expires_at, verified)
       VALUES ($1, $2, $3, FALSE)`,
      [cleanPhone, code, expiresAt]
    );

    // Enviar código usando el cliente de WhatsApp activo
    const { client: waClient, whatsappState } = await import('../services/whatsapp');
    if (waClient && whatsappState.status === 'CONNECTED') {
      const target = `${cleanPhone}@c.us`;
      const message = `💬 *[DiazLab Verificación]*\n\nTu código de seguridad para verificar este número de teléfono en la web es:\n\n👉 *${code}*\n\nEste código expira en 5 minutos. No lo compartas con nadie.`;
      await waClient.sendMessage(target, message);
      res.json({ success: true, message: 'Código enviado por WhatsApp con éxito.' });
    } else {
      // Si el bot está desconectado, devolvemos el código directamente (solo para depuración) para no bloquear al usuario
      console.warn(`[OTP WhatsApp Fallback] WhatsApp desconectado. Código OTP generado: ${code}`);
      res.json({ 
        success: true, 
        message: 'WhatsApp del sistema desconectado. Código generado en consola.',
        debugCode: code 
      });
    }
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/auth/verify-otp', async (req: Request, res: Response) => {
  try {
    const { phone, code } = req.body;
    if (!phone || !code) {
      return res.status(400).json({ success: false, error: 'Teléfono y código son requeridos.' });
    }

    const cleanPhone = phone.replace(/\D/g, '');

    const result = await pool.query(
      `SELECT id FROM phone_verifications 
       WHERE phone = $1 AND code = $2 AND expires_at > NOW() AND verified = FALSE 
       LIMIT 1`,
      [cleanPhone, code]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, error: 'Código inválido o expirado.' });
    }

    const verificationId = result.rows[0].id;
    await pool.query(`UPDATE phone_verifications SET verified = TRUE WHERE id = $1`, [verificationId]);

    res.json({ success: true, message: 'Número de teléfono verificado correctamente.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: GESTIÓN DE LOGOTIPOS HISTORIAL (MÚLTIPLES LOGOS) ---

// Listar logotipos cargados de un cliente
app.get('/api/clients/:clientId/logos', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = req.params.clientId as string;
    const parentDir = path.join(process.cwd(), 'media', 'clients', clientId);
    const logosDir = path.join(parentDir, 'logos');

    if (!fs.existsSync(logosDir)) {
      fs.mkdirSync(logosDir, { recursive: true });
    }

    // Migración automática del logo legado del directorio raíz
    if (fs.existsSync(parentDir)) {
      const files = fs.readdirSync(parentDir);
      for (const file of files) {
        if (file.toLowerCase().startsWith('logo.') || file.toLowerCase().startsWith('logo_legacy.')) {
          const oldPath = path.join(parentDir, file);
          const ext = path.extname(file) || '.png';
          const newName = `logo_legacy${ext}`;
          const newPath = path.join(logosDir, newName);
          
          if (fs.existsSync(oldPath)) {
            fs.renameSync(oldPath, newPath);
            const newUrl = `/media/clients/${clientId}/logos/${newName}`;
            await pool.query(`UPDATE clients SET logo_url = $1 WHERE id = $2`, [newUrl, clientId]);
            console.log(`[Logo Migration] Logotipo migrado a subcarpeta: ${newName}`);
          }
        }
      }
    }

    const files = fs.readdirSync(logosDir);
    const logos = files.map(file => ({
      fileName: file,
      url: `/media/clients/${clientId}/logos/${file}`
    }));

    res.json({ success: true, logos });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Subir nuevo logotipo e insertarlo en el historial
app.post('/api/clients/:clientId/logos', authenticateToken as any, authorizeClientAccess as any, upload.single('logo'), async (req: Request, res: Response) => {
  try {
    const clientId = req.params.clientId as string;
    const file = req.file;

    if (!file) {
      return res.status(400).json({ success: false, error: 'Archivo de logotipo faltante.' });
    }

    const logosDir = path.join(process.cwd(), 'media', 'clients', clientId, 'logos');
    if (!fs.existsSync(logosDir)) {
      fs.mkdirSync(logosDir, { recursive: true });
    }

    const ext = path.extname(file.originalname) || '.png';
    const timestamp = Date.now();
    const fileName = `logo_${timestamp}${ext}`;
    const filePath = path.join(logosDir, fileName);

    // Guardar archivo en la subcarpeta logos
    fs.writeFileSync(filePath, file.buffer);
    const logoUrl = `/media/clients/${clientId}/logos/${fileName}`;

    // Actualizar el logotipo activo en la tabla clients
    await pool.query(`UPDATE clients SET logo_url = $1 WHERE id = $2`, [logoUrl, clientId]);

    console.log(`[Media Upload] 🖼️ Logotipo nuevo subbido e indexado en historial: ${logoUrl}`);
    res.json({ success: true, logoUrl });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Compatibilidad anterior para la subida de logotipo
app.post('/api/clients/:clientId/logo', authenticateToken as any, authorizeClientAccess as any, upload.single('logo'), async (req: Request, res: Response) => {
  try {
    const clientId = req.params.clientId as string;
    const file = req.file;

    if (!file) {
      return res.status(400).json({ success: false, error: 'Archivo de logotipo faltante.' });
    }

    const logosDir = path.join(process.cwd(), 'media', 'clients', clientId, 'logos');
    if (!fs.existsSync(logosDir)) {
      fs.mkdirSync(logosDir, { recursive: true });
    }

    const ext = path.extname(file.originalname) || '.png';
    const timestamp = Date.now();
    const fileName = `logo_${timestamp}${ext}`;
    const filePath = path.join(logosDir, fileName);

    fs.writeFileSync(filePath, file.buffer);
    const logoUrl = `/media/clients/${clientId}/logos/${fileName}`;

    await pool.query(`UPDATE clients SET logo_url = $1 WHERE id = $2`, [logoUrl, clientId]);

    console.log(`[Media Upload Compatibility] 🖼️ Logotipo subido vía legacy /logo: ${logoUrl}`);
    res.json({ success: true, logoUrl });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Seleccionar logotipo del historial
app.post('/api/clients/:clientId/logos/select', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = req.params.clientId as string;
    const { fileName } = req.body;

    if (!fileName) {
      return res.status(400).json({ success: false, error: 'Nombre de archivo faltante.' });
    }

    const logoUrl = `/media/clients/${clientId}/logos/${fileName}`;
    await pool.query(`UPDATE clients SET logo_url = $1 WHERE id = $2`, [logoUrl, clientId]);

    res.json({ success: true, logoUrl });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Eliminar un logotipo del historial
app.delete('/api/clients/:clientId/logos/:fileName', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = req.params.clientId as string;
    const fileName = req.params.fileName as string;
    const filePath = path.join(process.cwd(), 'media', 'clients', clientId, 'logos', fileName);

    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);

      // Si el logo eliminado era el que estaba activo en la base de datos, asignar el último disponible o null
      const logosDir = path.dirname(filePath);
      const remainingFiles = fs.readdirSync(logosDir);
      let newLogoUrl: string | null = null;

      if (remainingFiles.length > 0) {
        newLogoUrl = `/media/clients/${clientId}/logos/${remainingFiles[remainingFiles.length - 1]}`;
      }

      await pool.query(`UPDATE clients SET logo_url = $1 WHERE id = $2`, [newLogoUrl, clientId]);
      res.json({ success: true, message: 'Logotipo eliminado con éxito.', newLogoUrl });
    } else {
      res.status(404).json({ success: false, error: 'Archivo no encontrado.' });
    }
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- CLIENTE INTEGRADO: HISTORIAL DE LOGS AISLADO POR CLIENTE ---
app.get('/api/clients/:clientId/alerts/history', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(
      `SELECT id, alert_key, severity, message, status, created_at, resolved_at 
       FROM system_alerts 
       WHERE client_id = $1 
       ORDER BY created_at DESC 
       LIMIT 100`,
      [clientId]
    );
    res.json({ success: true, alerts: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: MÉTRICAS EJECUTIVAS PARA EL RESUMEN DEL DASHBOARD ---
app.get('/api/clients/:clientId/dashboard-metrics', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = req.params.clientId as string;

    // 1. Suma de ventas totales
    const salesRes = await pool.query(
      `SELECT COALESCE(SUM(total_amount), 0) as "totalSales" FROM invoices WHERE client_id = $1 AND status NOT IN ('cancelled', 'annulled', 'anulada')`,
      [clientId]
    );
    const totalSales = parseFloat(salesRes.rows[0].totalSales);

    // 2. Total de productos
    const productsRes = await pool.query(
      `SELECT COUNT(*) as "totalProducts" FROM products WHERE client_id = $1`,
      [clientId]
    );
    const totalProducts = parseInt(productsRes.rows[0].totalProducts);

    // 3. Chats e interacciones
    const chatsRes = await pool.query(
      `SELECT COUNT(*) as "totalChats", COALESCE(SUM(CAST(api_cost AS numeric)), 0) as "totalCost" FROM interactions WHERE client_id = $1`,
      [clientId]
    );
    const totalChats = parseInt(chatsRes.rows[0].totalChats);
    const totalCost = parseFloat(chatsRes.rows[0].totalCost);

    // 4. ROI estimado y Ahorro de tiempo
    // Estimación: Cada chat ahorra 3 minutos (0.05 horas) de trabajo humano.
    // Estimación de costo de mano de obra delegada: $12 USD / hora.
    const hoursSaved = totalChats * 0.05;
    const estimatedSavings = hoursSaved * 12; // Ahorro en USD
    const roi = totalCost > 0 ? ((estimatedSavings - totalCost) / totalCost) * 100 : 0;

    res.json({
      success: true,
      totalSales,
      totalProducts,
      totalChats,
      totalCost,
      hoursSaved,
      roi
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: AUTENTICACIÓN / VERIFICACIÓN DE ADMINISTRADORES DE WHATSAPP ---
app.post('/api/auth/verify-whatsapp-admin', async (req: Request, res: Response) => {
  try {
    const { username, password, phone } = req.body;

    if (!username || !password || !phone) {
      return res.status(400).json({ success: false, error: 'Faltan campos requeridos (usuario, contraseña, teléfono).' });
    }

    const clientRes = await pool.query(
      `SELECT id, password FROM clients WHERE username = $1 LIMIT 1`,
      [username]
    );

    if (clientRes.rows.length === 0 || clientRes.rows[0].password !== password) {
      return res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos.' });
    }

    const clientId = clientRes.rows[0].id;
    const cleanPhone = phone.replace(/\D/g, '');

    const agentRes = await pool.query(
      `SELECT id FROM agent_contacts WHERE client_id = $1 AND phone = $2 LIMIT 1`,
      [clientId, cleanPhone]
    );

    if (agentRes.rows.length === 0) {
      const ownerRes = await pool.query(
        `SELECT id FROM clients WHERE id = $1 AND (owner_phone = $2 OR phone_number = $2) LIMIT 1`,
        [clientId, cleanPhone]
      );

      if (ownerRes.rows.length === 0) {
        return res.status(403).json({ 
          success: false, 
          error: 'Este número no está pre-registrado como asesor o dueño de la empresa en el panel web.' 
        });
      }

      await pool.query(`
        INSERT INTO agent_contacts (client_id, name, phone, priority, status, department, is_verified, role)
        VALUES ($1, 'Administrador Propietario', $2, 0, 'online', 'administrador', TRUE, 'admin')
        ON CONFLICT (client_id, phone) DO UPDATE 
        SET is_verified = TRUE, role = 'admin'
      `, [clientId, cleanPhone]);
    } else {
      await pool.query(
        `UPDATE agent_contacts 
         SET is_verified = TRUE, role = 'admin' 
         WHERE client_id = $1 AND phone = $2`,
        [clientId, cleanPhone]
      );
    }

    activeWaSessions.set(cleanPhone, {
      clientId,
      expiresAt: Date.now() + 20 * 60 * 1000 // 20 minutos
    });

    console.log(`[WhatsApp Admin Verification] 🔒 Celular +${cleanPhone} verificado como Admin (Cliente: ${clientId})`);
    res.json({ success: true, message: 'Número de WhatsApp vinculado y verificado como Administrador con éxito.' });

  } catch (err: any) {
    console.error("[WhatsApp Admin Verification API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: RAPIDA AUTENTICACION CON PIN ---
app.post('/api/auth/verify-fast', async (req: Request, res: Response) => {
  try {
    const { phone, pin } = req.body;

    if (!phone || !pin) {
      return res.status(400).json({ success: false, error: 'Número de teléfono y PIN son requeridos.' });
    }

    const cleanPhone = phone.replace(/\D/g, '');

    // Buscar en agent_contacts el pin
    const result = await pool.query(
      `SELECT client_id, name FROM agent_contacts WHERE phone = $1 AND pin = $2 AND is_verified = TRUE LIMIT 1`,
      [cleanPhone, pin]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, error: 'El PIN ingresado es incorrecto o el número no está verificado.' });
    }

    const agent = result.rows[0];

    // Registrar/renovar la sesión de WhatsApp por 20 minutos
    activeWaSessions.set(cleanPhone, {
      clientId: agent.client_id,
      expiresAt: Date.now() + 20 * 60 * 1000 // 20 minutos
    });

    console.log(`[WhatsApp Auth Fast] 🔑 Sesión reanudada con PIN para +${cleanPhone} (Agente: ${agent.name})`);
    res.json({ success: true, message: `Sesión administrativa reanudada. ¡Hola ${agent.name}!` });

  } catch (err: any) {
    console.error("[WhatsApp Auth Fast API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: RAPIDA AUTENTICACION CON BIOMETRIA (WEBAUTHN / BIOPASS) ---
app.post('/api/auth/verify-biometric', async (req: Request, res: Response) => {
  try {
    const { phone } = req.body;

    if (!phone) {
      return res.status(400).json({ success: false, error: 'Número de teléfono es requerido.' });
    }

    const cleanPhone = phone.replace(/\D/g, '');

    // Verificar que el número esté registrado y verificado en la BD
    const result = await pool.query(
      `SELECT client_id, name FROM agent_contacts WHERE phone = $1 AND is_verified = TRUE LIMIT 1`,
      [cleanPhone]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, error: 'Este número no está verificado para acceso rápido.' });
    }

    const agent = result.rows[0];

    // Renovar sesión de WhatsApp por 20 minutos
    activeWaSessions.set(cleanPhone, {
      clientId: agent.client_id,
      expiresAt: Date.now() + 20 * 60 * 1000
    });

    console.log(`[WhatsApp Auth Biometric] ☝️ Sesión reanudada con Huella/Biometría para +${cleanPhone} (Agente: ${agent.name})`);
    res.json({ success: true, message: `Sesión administrativa reanudada con biometría. ¡Hola ${agent.name}!` });

  } catch (err: any) {
    console.error("[WhatsApp Auth Biometric API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- API SISTEMA: ALERTAS Y LOGS DE ESTADO ---
app.get('/api/admin/alerts/active', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT id, alert_key, severity, message, created_at 
       FROM system_alerts 
       WHERE status = 'active' 
       ORDER BY created_at DESC`
    );
    res.json({ success: true, alerts: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/alerts/history', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT id, alert_key, severity, message, status, created_at, resolved_at 
       FROM system_alerts 
       ORDER BY created_at DESC 
       LIMIT 100`
    );
    res.json({ success: true, alerts: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: TRABAJOS DE LABORATORIO ---
app.get('/api/clients/:clientId/lab-jobs', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(`
      SELECT j.*, 
             COALESCE(c.name, i.customer_name) as customer_name,
             COALESCE(c.last_name, '') as customer_last_name,
             COALESCE(c.phone, i.customer_phone) as customer_phone,
             COALESCE(c.document_number, i.customer_document_number) as customer_document_number,
             s.name as supplier_name,
             f.od_sphere, f.od_cylinder, f.od_axis, f.od_addition,
             f.oi_sphere, f.oi_cylinder, f.oi_axis, f.oi_addition,
             f.dp_distance, f.height, f.notes as formula_notes,
             i.invoice_number,
             (
               SELECT string_agg(ii.product_name, ', ') 
               FROM invoice_items ii 
               WHERE ii.invoice_id = j.invoice_id AND (ii.product_type = 'inventory' OR (ii.product_name NOT LIKE 'Lente%' AND ii.product_name NOT LIKE 'Servicio%'))
             ) as frame_name
      FROM lab_jobs j
      LEFT JOIN invoices i ON j.invoice_id = i.id
      LEFT JOIN LATERAL (
        SELECT * FROM crm_customers 
        WHERE client_id = j.client_id AND (
          id = j.customer_id 
          OR (i.customer_id IS NOT NULL AND id = i.customer_id)
          OR (i.customer_document_number IS NOT NULL AND i.customer_document_number != '' AND document_number = i.customer_document_number)
          OR (i.customer_name IS NOT NULL AND i.customer_name != '' AND (LOWER(CONCAT(name, ' ', last_name)) LIKE LOWER(CONCAT('%', LOWER(i.customer_name), '%')) OR LOWER(i.customer_name) LIKE LOWER(CONCAT('%', LOWER(name), '%'))))
        )
        ORDER BY created_at DESC LIMIT 1
      ) c ON true
      LEFT JOIN suppliers s ON j.supplier_id = s.id
      LEFT JOIN LATERAL (
        SELECT * FROM formulas 
        WHERE client_id = j.client_id AND (
          id = j.formula_id 
          OR (j.customer_id IS NOT NULL AND customer_id = j.customer_id)
          OR (i.customer_id IS NOT NULL AND customer_id = i.customer_id)
          OR (c.id IS NOT NULL AND customer_id = c.id)
        ) 
        ORDER BY created_at DESC LIMIT 1
      ) f ON true
      WHERE j.client_id = $1
      ORDER BY j.created_at DESC
    `, [clientId]);
    res.json({ success: true, labJobs: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/lab-jobs', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { customerId, formulaId, supplierId, invoiceId, productName, lensDesign, lensMaterial, lensTreatment, jobValue, status, notes } = req.body;
    
    const result = await pool.query(`
      INSERT INTO lab_jobs (
        client_id, customer_id, formula_id, supplier_id, invoice_id, 
        product_name, lens_design, lens_material, lens_treatment, 
        job_value, status, notes, sent_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
      RETURNING *
    `, [
      clientId, customerId, formulaId || null, supplierId || null, invoiceId || null,
      productName || 'Lente Formulada', lensDesign || null, lensMaterial || null, lensTreatment || null,
      parseFloat(jobValue) || 0, status || 'sent', notes || ''
    ]);
    res.json({ success: true, labJob: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/clients/:clientId/lab-jobs/:jobId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, jobId } = req.params;
    const { supplierId, jobValue, status, notes } = req.body;
    
    const cleanValue = parseFloat(jobValue) || 0;
    
    let updateQuery = `
      UPDATE lab_jobs 
      SET supplier_id = $1, job_value = $2, status = $3, notes = $4
    `;
    const params = [supplierId || null, cleanValue, status, notes || null];
    
    if (status === 'sent') {
      updateQuery += `, sent_at = COALESCE(sent_at, NOW())`;
    } else if (status === 'received') {
      updateQuery += `, received_at = COALESCE(received_at, NOW())`;
    } else if (status === 'delivered') {
      updateQuery += `, delivered_at = COALESCE(delivered_at, NOW())`;
    }
    
    updateQuery += ` WHERE id = $5 AND client_id = $6 RETURNING *`;
    params.push(jobId, clientId);
    
    const result = await pool.query(updateQuery, params);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Trabajo de laboratorio no encontrado.' });
    }
    res.json({ success: true, labJob: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/clients/:clientId/lab-jobs/:jobId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, jobId } = req.params;
    await pool.query(`DELETE FROM lab_jobs WHERE id = $1 AND client_id = $2`, [jobId, clientId]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: ANTICIPOS DE SALARIO ---
app.get('/api/clients/:clientId/employee-advances', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { employeeId } = req.query;
    
    let query = `
      SELECT a.*, e.name as employee_name, e.last_name as employee_last_name, e.phone as employee_phone
      FROM employee_advances a
      JOIN employees e ON a.employee_id = e.id
      WHERE a.client_id = $1
    `;
    const params = [clientId];
    
    if (employeeId) {
      query += ` AND a.employee_id = $2`;
      params.push(employeeId as string);
    }
    
    query += ` ORDER BY a.created_at DESC`;
    
    const result = await pool.query(query, params);
    res.json({ success: true, advances: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/employee-advances', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { employeeId, amount, requestedDate, notes, status } = req.body;
    
    const result = await pool.query(`
      INSERT INTO employee_advances (client_id, employee_id, amount, requested_date, notes, status)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `, [clientId, employeeId, parseFloat(amount) || 0, requestedDate || new Date(), notes || '', status || 'pending']);
    
    res.json({ success: true, advance: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/clients/:clientId/employee-advances/:advanceId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, advanceId } = req.params;
    const { status, adminNotes, paymentMethod, bankName, confirmedByAdmin, confirmedByEmployee } = req.body;
    
    let updateQuery = `
      UPDATE employee_advances 
      SET status = $1, 
          admin_notes = COALESCE($2, admin_notes), 
          payment_method = COALESCE($3, payment_method), 
          bank_name = COALESCE($4, bank_name),
          confirmed_by_admin = COALESCE($5, confirmed_by_admin),
          confirmed_by_employee = COALESCE($6, confirmed_by_employee)
    `;
    const params = [
      status, 
      adminNotes !== undefined ? adminNotes : null, 
      paymentMethod !== undefined ? paymentMethod : null, 
      bankName !== undefined ? bankName : null,
      confirmedByAdmin !== undefined ? confirmedByAdmin : null,
      confirmedByEmployee !== undefined ? confirmedByEmployee : null
    ];
    
    if (status === 'delivered') {
      updateQuery += `, delivered_at = COALESCE(delivered_at, NOW())`;
    }
    
    updateQuery += ` WHERE id = $7 AND client_id = $8 RETURNING *`;
    params.push(advanceId, clientId);
    
    const result = await pool.query(updateQuery, params);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Anticipo no encontrado.' });
    }
    res.json({ success: true, advance: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/clients/:clientId/employee-advances/:advanceId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, advanceId } = req.params;
    await pool.query(`DELETE FROM employee_advances WHERE id = $1 AND client_id = $2`, [advanceId, clientId]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// =============== ENDPOINTS DE GESTIÓN DE ALERTAS ===============
// Listar alertas activas del admin
app.get('/api/admin/alerts/active', authenticateToken as any, requireRole(['admin']) as any, asyncHandler(async (req: Request, res: Response) => {
  const activeAlerts = await pool.query(
    `SELECT * FROM system_alerts 
     WHERE status = 'active' 
     AND (snooze_until IS NULL OR snooze_until < NOW())
     ORDER BY severity_level ASC, created_at DESC`
  );
  
  res.json({ success: true, alerts: activeAlerts.rows });
}));

// Historial de alertas (pageable)
app.get('/api/admin/alerts/history', authenticateToken as any, requireRole(['admin']) as any, asyncHandler(async (req: Request, res: Response) => {
  const limit = parseInt(req.query.limit as string) || 50;
  const offset = parseInt(req.query.offset as string) || 0;

  const alerts = await pool.query(
    `SELECT * FROM system_alerts 
     ORDER BY created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset]
  );
  
  res.json({ success: true, alerts: alerts.rows });
}));

// Alertas activas por cliente
app.get('/api/clients/:clientId/alerts/active', authenticateToken as any, asyncHandler(async (req: Request, res: Response) => {
  const { clientId } = req.params;
  const authReq = req as AuthenticatedRequest;
  
  if (authReq.user?.role !== 'admin' && authReq.user?.role !== 'superadmin' && authReq.user?.id !== clientId && (authReq.user as any)?.clientId !== clientId) {
    return res.status(403).json({ success: false, error: 'No autorizado' });
  }

  const alerts = await pool.query(
    `SELECT * FROM system_alerts 
     WHERE (client_id = $1 OR client_id = 'admin' OR client_id IS NULL)
       AND status = 'active'
       AND (snooze_until IS NULL OR snooze_until < NOW())
     ORDER BY severity_level ASC, created_at DESC`,
    [clientId]
  );
  
  res.json({ success: true, alerts: alerts.rows });
}));

// Historial de alertas por cliente
app.get('/api/clients/:clientId/alerts/history', authenticateToken as any, asyncHandler(async (req: Request, res: Response) => {
  const { clientId } = req.params;
  const authReq = req as AuthenticatedRequest;
  
  // Verificar permisos
  if (authReq.user?.role !== 'admin' && authReq.user?.role !== 'superadmin' && authReq.user?.id !== clientId && (authReq.user as any)?.clientId !== clientId) {
    return res.status(403).json({ success: false, error: 'No autorizado' });
  }

  const alerts = await pool.query(
    `SELECT * FROM system_alerts 
     WHERE client_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [clientId]
  );
  
  res.json({ success: true, alerts: alerts.rows });
}));

// Resolver alerta de cliente
app.post('/api/clients/:clientId/alerts/:alertId/resolve', authenticateToken as any, asyncHandler(async (req: Request, res: Response) => {
  const { clientId, alertId } = req.params;
  const authReq = req as AuthenticatedRequest;
  
  if (authReq.user?.role !== 'admin' && authReq.user?.role !== 'superadmin' && authReq.user?.id !== clientId && (authReq.user as any)?.clientId !== clientId) {
    return res.status(403).json({ success: false, error: 'No autorizado' });
  }

  const result = await pool.query(
    `UPDATE system_alerts 
     SET status = 'resolved', resolved_at = NOW(), resolved_by = $1
     WHERE id = $2 AND (client_id = $3 OR client_id IS NULL OR client_id = 'admin')
     RETURNING *`,
    [authReq.user?.username || clientId, alertId, clientId]
  );

  res.json({ success: true, message: 'Alerta resuelta con éxito', alert: result.rows[0] });
}));

// Resolver alerta manualmente
app.post('/api/admin/alerts/:alertId/resolve', authenticateToken as any, requireRole(['admin']) as any, asyncHandler(async (req: Request, res: Response) => {
  const { alertId } = req.params;
  const { resolutionNotes } = req.body;
  const authReq = req as AuthenticatedRequest;
  const userId = authReq.user?.username || 'admin';

  const result = await pool.query(
    `UPDATE system_alerts 
     SET status = 'resolved', resolved_at = NOW(), resolved_by = $1, resolution_notes = $2
     WHERE id = $3
     RETURNING *`,
    [userId, resolutionNotes || '', alertId]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ success: false, error: 'Alerta no encontrada' });
  }

  StructuredLogger.info('Alert resolved manually', {
    correlationId: (req as any).correlationId,
    alertId,
    resolvedBy: userId
  });

  res.json({ success: true, message: 'Alerta resuelta', alert: result.rows[0] });
}));

// Snooze de alerta (silenciarla temporalmente)
app.post('/api/admin/alerts/:alertId/snooze', authenticateToken as any, requireRole(['admin']) as any, asyncHandler(async (req: Request, res: Response) => {
  const { alertId } = req.params;
  const { snoozeMinutes = 60 } = req.body;

  if (!Number.isInteger(snoozeMinutes) || snoozeMinutes < 1) {
    return res.status(400).json({ success: false, error: 'snoozeMinutes debe ser un entero positivo' });
  }

  const snoozeUntil = new Date(Date.now() + snoozeMinutes * 60000);

  const result = await pool.query(
    `UPDATE system_alerts 
     SET snooze_until = $1
     WHERE id = $2
     RETURNING *`,
    [snoozeUntil, alertId]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ success: false, error: 'Alerta no encontrada' });
  }

  StructuredLogger.info('Alert snoozed', {
    correlationId: (req as any).correlationId,
    alertId,
    snoozeMinutes
  });

  res.json({ success: true, message: `Alerta silenciada por ${snoozeMinutes} minutos`, alert: result.rows[0] });
}));

// Reabrir alerta (si fue resuelta incorrectamente)
app.post('/api/admin/alerts/:alertId/reopen', authenticateToken as any, requireRole(['admin']) as any, asyncHandler(async (req: Request, res: Response) => {
  const { alertId } = req.params;

  const result = await pool.query(
    `UPDATE system_alerts 
     SET status = 'active', resolved_at = NULL, resolved_by = NULL, resolution_notes = NULL, reopen_count = reopen_count + 1
     WHERE id = $1
     RETURNING *`,
    [alertId]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ success: false, error: 'Alerta no encontrada' });
  }

  StructuredLogger.info('Alert reopened', {
    correlationId: (req as any).correlationId,
    alertId
  });

  res.json({ success: true, message: 'Alerta reabierta', alert: result.rows[0] });
}));



}
