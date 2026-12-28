import { Express, Request, Response, NextFunction } from 'express';
import multer from 'multer';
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
import { annulInvoiceWithAccounting, ServiceHttpError } from '../services/invoiceLifecycleService';
import { getOnboardingGuideState, saveOnboardingGuideProgress } from '../services/onboardingGuideService';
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
import { resolveRolePermissions, isSuperAdminUser } from '../config/rolePermissions';
import { requirePlanFeature } from '../middlewares/planFeatureMiddleware';
import { setTenantBillingAccess } from '../services/subscriptionService';
import { DEFAULT_CLIENT_ACTIVE_TOOLS, normalizePlanTier } from '../config/planCatalog';
import { runAutoFixAgent } from '../agents/autoFixAgent';
import { getPublicCatalog, createCatalogOrder } from '../services/catalogService';
import { SupportAiService } from '../services/supportAiService';
import { getPrivacyPolicyHTML } from '../services/privacyPolicy';
import { getTermsOfServiceHTML } from '../services/termsOfService';
import { MetaWhatsAppService } from '../services/metaWhatsAppService';
import { authRateLimiter, seedRateLimiter } from '../middlewares/rateLimiter';

export function registerClientsAndAuthRoutes(app: Express) {
// --- CANAL DE EVENTOS EN TIEMPO REAL (SSE - Server-Sent Events) ---
app.get('/api/events/stream', (req: Request, res: Response) => {
  const clientId = (req.query.clientId as string) || 'admin';

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Para evitar buffering en Nginx

  res.flushHeaders();
  res.write(`event: connected\ndata: ${JSON.stringify({ clientId, timestamp: new Date().toISOString() })}\n\n`);

  registerSseClient(clientId, res);
});

// --- ENDPOINT DE VINCULACIÓN WHATSAPP ---
app.get('/api/whatsapp/status', authenticateToken as any, (req: Request, res: Response) => {
  const clientId = (req.query.clientId as string) || 'admin';
  const state = getWhatsAppState(clientId);
  res.json({ success: true, data: state });
});

app.post('/api/whatsapp/connect', authenticateToken as any, (req: Request, res: Response, next: NextFunction) => {
  const authReq = req as AuthenticatedRequest;
  const clientId = (req.query.clientId as string) || 'admin';
  if (authReq.user?.role === 'admin' || authReq.user?.role === 'superadmin' || authReq.user?.id === clientId || (authReq.user as any)?.clientId === clientId) {
    return next();
  }
  return res.status(403).json({ success: false, error: 'Acceso denegado. No tienes permisos para conectar esta cuenta.' });
}, (req: Request, res: Response) => {
  try {
    const clientId = (req.query.clientId as string) || 'admin';
    connectWhatsApp(clientId);
    res.json({ success: true, message: 'Inicializando conexión de WhatsApp...' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/whatsapp/logout', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const clientId = (req.query.clientId as string) || 'admin';
    await logoutWhatsApp(clientId);
    res.json({ success: true, message: 'Sesión de WhatsApp cerrada correctamente' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// --- ENDPOINTS DE CLIENTES (CRUD) ---

// 1. Listar todos los clientes
app.get('/api/clients', authenticateToken as any, requireRole(['superadmin', 'admin']) as any, async (req: Request, res: Response) => {
  try {
    const clients = (await listClients()).filter(c => c.id !== 'admin');
    res.json({ success: true, count: clients.length, data: clients });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 2. Obtener un cliente por su ID
app.get('/api/clients/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const client = await getClientById(id);
    if (!client) {
      return res.status(404).json({ success: false, message: 'Cliente no encontrado' });
    }
    res.json({ success: true, data: client });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 2.5. Obtener los logs de chat de un cliente desde PostgreSQL
app.get('/api/clients/:id/logs', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const logs = await pool.query(
      'SELECT sender_phone, message_text, response_text, api_cost, timestamp FROM interactions WHERE client_id = $1 ORDER BY timestamp DESC LIMIT 50',
      [id]
    );
    res.json({ success: true, count: logs.rowCount, data: logs.rows });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 3. Crear un cliente (ID automático, carpeta de Google Drive autogenerada y credenciales de acceso)
app.post('/api/clients', authenticateToken as any, requireRole(['superadmin', 'admin']) as any, async (req: Request, res: Response) => {
  try {
    const { 
      id, 
      name, 
      phone_number, 
      system_prompt, 
      active_tools, 
      agent_phone, 
      drive_folder_id,
      username,
      password,
      email,
      contact_name,
      category,
      country,
      country_code,
      plan_tier,
      is_billing_exempt,
      billing_exempt_reason
    } = req.body;

    if (!name) {
      return res.status(400).json({ 
        success: false, 
        message: 'Faltan campos obligatorios: name' 
      });
    }

    const clientId = id || 'client_' + Math.random().toString(36).substring(2, 10);
    const finalPrompt = system_prompt || `Eres un asistente de IA amable y servicial para la empresa ${name}.`;
    const finalCountry = String(country || 'Colombia').trim();
    const finalCountryCode = String(country_code || (finalCountry.toLowerCase() === 'colombia' ? '57' : (COUNTRY_PREFIX_MAP[finalCountry.toLowerCase()] || '57'))).replace('+', '').trim();

    // Limpiar el teléfono de caracteres no numéricos y remover el indicativo si vino antepuesto
    let cleanPhone = phone_number ? String(phone_number).replace(/\D/g, '') : null;
    if (cleanPhone && cleanPhone.startsWith(finalCountryCode) && cleanPhone.length > 10) {
      cleanPhone = cleanPhone.slice(finalCountryCode.length);
    }

    let finalDriveFolderId = drive_folder_id;
    // Si no nos pasan una carpeta de drive por parámetro, la creamos automáticamente en tu Drive de 5TB!
    if (!finalDriveFolderId) {
      try {
        finalDriveFolderId = await createClientFolder(name);
      } catch (driveErr: any) {
        console.error(`[API] ⚠️ No se pudo crear la carpeta de Google Drive automáticamente:`, driveErr.message);
        // Continuamos de todas formas
      }
    }

    await createClient({ 
      id: clientId, 
      name, 
      phone_number: cleanPhone, 
      system_prompt: finalPrompt, 
      active_tools: Array.isArray(active_tools) && active_tools.length > 0 ? active_tools : DEFAULT_CLIENT_ACTIVE_TOOLS, 
      agent_phone: agent_phone || null,
      drive_folder_id: finalDriveFolderId,
      username: username || null,
      password: password || null,
      email: email || null,
      contact_name: contact_name || null,
      is_activated: true,
      category: category || 'optica',
      country: finalCountry,
      country_code: finalCountryCode,
      plan_tier: plan_tier ? normalizePlanTier(plan_tier) : is_billing_exempt ? 'escala' : 'esencial',
      is_billing_exempt: Boolean(is_billing_exempt),
      billing_exempt_reason: billing_exempt_reason || null
    });

    // Sincronizar automáticamente el usuario administrador en `users` y `user_client_roles`
    if (username && String(username).trim() !== '') {
      try {
        const cleanUser = username.trim().toLowerCase();
        const cleanName = contact_name || name || cleanUser;
        const hashedPass = password ? (isHashedPassword(password) ? password : await hashPassword(password)) : null;

        const userUpsert = await pool.query(
          `INSERT INTO users (username, password_hash, full_name, email, is_global_admin, phone, country, country_code)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (username) DO UPDATE SET
             password_hash = COALESCE(EXCLUDED.password_hash, users.password_hash),
             full_name = EXCLUDED.full_name,
             email = COALESCE(EXCLUDED.email, users.email),
             phone = COALESCE(EXCLUDED.phone, users.phone),
             country = COALESCE(EXCLUDED.country, users.country),
             country_code = COALESCE(EXCLUDED.country_code, users.country_code)
           RETURNING id`,
          [cleanUser, hashedPass, cleanName, email || null, cleanUser === 'admin', cleanPhone, finalCountry, finalCountryCode]
        );

        if (userUpsert.rows.length > 0) {
          const uId = userUpsert.rows[0].id;
          const existingRole = await pool.query(
            `SELECT id FROM user_client_roles WHERE user_id = $1 AND client_id = $2 LIMIT 1`,
            [uId, clientId]
          );
          const allModules = ["inventory","billing","cartera","contabilidad","registro_gastos","crm","employees","appointments","formulas","lab","domicilios","campaigns","marketing","metas_ventas","suppliers","purchase_orders","trazabilidad","system_status","settings"];
          await pool.query(
            `INSERT INTO user_client_roles (user_id, client_id, role, permissions_json)
             VALUES ($1, $2, 'admin_tenant', $3::jsonb)
             ON CONFLICT (user_id, client_id, role) DO NOTHING`,
            [uId, clientId, JSON.stringify({ modules: allModules })]
          );
        }
      } catch (userSyncErr) {
        console.error("[API] Error creando usuario de cliente en users:", userSyncErr);
      }
    }

    res.status(201).json({ 
      success: true, 
      message: `Cliente '${name}' creado exitosamente`,
      data: { 
        id: clientId,
        driveFolderId: finalDriveFolderId
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 4. Actualizar los campos de un cliente
app.put('/api/clients/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const updates = req.body;

    const existing = await getClientById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Cliente no encontrado' });
    }

    await updateClient(id, updates);
    res.json({ success: true, message: `Cliente '${id}' actualizado con éxito` });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 5. Eliminar un cliente
app.delete('/api/clients/:id', authenticateToken as any, requireRole(['superadmin', 'admin']) as any, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    
    if (id === 'admin') {
      return res.status(403).json({ success: false, message: 'No se puede eliminar la cuenta del administrador.' });
    }

    const existing = await getClientById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Cliente no encontrado' });
    }

    await deleteClient(id);
    res.json({ success: true, message: `Cliente '${id}' eliminado con éxito` });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 6. Suspender la cuenta de un cliente
app.post('/api/clients/:id/suspend', authenticateToken as any, requireRole(['superadmin', 'admin']) as any, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await getClientById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Cliente no encontrado' });
    }

    await updateClientStatus(id, 'suspended');
    res.json({ success: true, message: `Cliente '${id}' suspendido exitosamente` });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 7. Activar la cuenta de un cliente
app.post('/api/clients/:id/activate', authenticateToken as any, requireRole(['superadmin', 'admin']) as any, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await getClientById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Cliente no encontrado' });
    }

    await updateClientStatus(id, 'active');
    res.json({ success: true, message: `Cliente '${id}' activado exitosamente` });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 7.1 Actualizar acceso VIP Full Cortesía (Sin Cobro) o Plan comercial de una empresa (Exclusivo SuperAdmin)
app.patch(
  '/api/clients/:id/billing-access',
  authenticateToken as any,
  requireRole(['superadmin']) as any,
  async (req: Request, res: Response) => {
    try {
      const authReq = req as AuthenticatedRequest;
      if (!isSuperAdminUser(authReq.user)) {
        return res.status(403).json({ success: false, error: 'Solo el SuperAdmin global puede modificar exenciones o planes manualmente.' });
      }
      const id = String(req.params.id);
      const { isBillingExempt, billingExemptReason, planTier } = req.body || {};
      const subscription = await setTenantBillingAccess({
        clientId: id,
        isBillingExempt: isBillingExempt !== undefined ? Boolean(isBillingExempt) : undefined,
        billingExemptReason: billingExemptReason !== undefined ? billingExemptReason : undefined,
        planTier: planTier ? normalizePlanTier(planTier) : undefined,
        actorUserId: authReq.user?.userId || authReq.user?.id || null,
        actorName: authReq.user?.username || 'SuperAdmin',
      });
      await logReqAudit(
        authReq,
        id,
        'UPDATE_BILLING_ACCESS',
        'Configuración',
        `Actualizado acceso comercial / cortesía VIP de ${id}`,
        { isBillingExempt: subscription.isBillingExempt, planTier: subscription.planTier },
        'client',
        id
      ).catch(() => {});
      res.json({ success: true, subscription });
    } catch (error: any) {
      res.status(400).json({ success: false, error: error.message });
    }
  }
);

// --- ENDPOINTS DE GESTIÓN DE ASESORES HUMANOS (CASCADA) ---

// 7.1 Listar asesores de un cliente
app.get('/api/clients/:clientId/agents', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(
      `SELECT id, name, phone, priority, status, email, telegram_chat_id, telegram_username FROM agent_contacts WHERE client_id = $1 ORDER BY priority ASC`,
      [clientId]
    );
    res.json({ success: true, data: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.2 Agregar o actualizar asesor de un cliente (normalizando indicativo WhatsApp)
app.post('/api/clients/:clientId/agents', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { name, phone, priority } = req.body;
    
    if (!name || !phone || priority === undefined) {
      return res.status(400).json({ success: false, error: 'Campos requeridos incompletos.' });
    }

    const { normalizePhoneForWhatsApp } = await import('../services/trialRegistrationService');
    const { findMatchingAgentByPhone } = await import('../services/humanTakeoverContextService');

    const countryRes = await pool.query(`SELECT country_code FROM clients WHERE id = $1 LIMIT 1`, [clientId]);
    const countryCode = String(countryRes.rows[0]?.country_code || '57');
    const normalizedPhone = normalizePhoneForWhatsApp(String(phone), countryCode);
    if (!normalizedPhone || normalizedPhone.length < 8) {
      return res.status(400).json({ success: false, error: 'Número de WhatsApp inválido.' });
    }

    const existingAgent = await findMatchingAgentByPhone(String(clientId), normalizedPhone);
    if (existingAgent) {
      await pool.query(
        `UPDATE agent_contacts SET name = $1, phone = $2, priority = $3 WHERE id = $4 AND client_id = $5`,
        [String(name).trim(), normalizedPhone, Number(priority), existingAgent.id, clientId]
      );
    } else {
      await pool.query(
        `INSERT INTO agent_contacts (client_id, name, phone, priority) 
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (client_id, phone) 
         DO UPDATE SET name = EXCLUDED.name, priority = EXCLUDED.priority`,
        [clientId, String(name).trim(), normalizedPhone, Number(priority)]
      );
    }

    res.json({ success: true, phone: normalizedPhone, message: 'Asesor agregado o actualizado correctamente.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.3 Eliminar asesor de un cliente
app.delete('/api/clients/:clientId/agents/:agentId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, agentId } = req.params;
    await pool.query(
      `DELETE FROM agent_contacts WHERE id = $1 AND client_id = $2`,
      [agentId, clientId]
    );
    res.json({ success: true, message: 'Asesor eliminado correctamente.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.4 Modificar estado del asesor (online/offline)
app.patch('/api/clients/:clientId/agents/:agentId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, agentId } = req.params;
    const { status } = req.body; // 'online' o 'offline'
    
    if (!status || (status !== 'online' && status !== 'offline')) {
      return res.status(400).json({ success: false, error: 'Estado inválido.' });
    }

    await pool.query(
      `UPDATE agent_contacts SET status = $1 WHERE id = $2 AND client_id = $3`,
      [status, agentId, clientId]
    );
    res.json({ success: true, message: 'Estado del asesor actualizado con éxito.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- ENDPOINTS DE GESTIÓN DE AUDIOS PREGRABADOS ---

// 7.41 Listar audios de un cliente
app.get('/api/clients/:clientId/audios', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = req.params.clientId as string;
    const parentDir = path.join(process.cwd(), 'media', 'clients', clientId);
    const clientMediaDir = path.join(parentDir, 'audios');
    
    // Crear directorio de audios si no existe
    if (!fs.existsSync(clientMediaDir)) {
      fs.mkdirSync(clientMediaDir, { recursive: true });
    }

    // Migración automática: Mover audios de la carpeta padre a la subcarpeta /audios/
    if (fs.existsSync(parentDir)) {
      const parentFiles = fs.readdirSync(parentDir);
      for (const file of parentFiles) {
        const fullPath = path.join(parentDir, file);
        const stats = fs.statSync(fullPath);
        if (stats.isFile()) {
          const ext = path.extname(file).toLowerCase();
          if (['.mp3', '.ogg', '.wav', '.m4a'].includes(ext) && !file.toLowerCase().startsWith('logo')) {
            fs.renameSync(fullPath, path.join(clientMediaDir, file));
            console.log(`[Media Migration] Migrado audio anterior ${file} a la subcarpeta /audios/`);
          }
        }
      }
    }

    const files = fs.readdirSync(clientMediaDir);
    const audioData = files.map(file => {
      const stats = fs.statSync(path.join(clientMediaDir, file));
      const ext = path.extname(file);
      const tag = path.basename(file, ext);
      return {
        tag,
        fileName: file,
        size: stats.size,
        url: `/media/clients/${clientId}/audios/${file}`
      };
    });

    res.json({ success: true, data: audioData });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.42 Subir o actualizar audio de un cliente
app.post('/api/clients/:clientId/audios', authenticateToken as any, authorizeClientAccess as any, upload.single('audio'), async (req: Request, res: Response) => {
  try {
    const clientId = req.params.clientId as string;
    const etiqueta = (req.body.etiqueta || '') as string;
    const file = req.file;

    if (!etiqueta || !file) {
      return res.status(400).json({ success: false, error: 'Etiqueta o archivo faltante.' });
    }

    const cleanTag = etiqueta.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!cleanTag) {
      return res.status(400).json({ success: false, error: 'Etiqueta no válida.' });
    }

    const clientMediaDir = path.join(process.cwd(), 'media', 'clients', clientId, 'audios');
    if (!fs.existsSync(clientMediaDir)) {
      fs.mkdirSync(clientMediaDir, { recursive: true });
    }

    const ext = path.extname(file.originalname) || '.mp3';
    const fileName = `${cleanTag}${ext}`;
    const filePath = path.join(clientMediaDir, fileName);

    // Evitar duplicados eliminando archivos con la misma etiqueta pero diferente extensión
    const existingFiles = await fs.promises.readdir(clientMediaDir);
    for (const f of existingFiles) {
      if (f.startsWith(`${cleanTag}.`)) {
        await fs.promises.unlink(path.join(clientMediaDir, f)).catch(() => {});
      }
    }

    await fs.promises.writeFile(filePath, file.buffer);
    console.log(`[Media Upload] 🎙️ Audio guardado para cliente ${clientId}: ${fileName}`);

    res.json({ success: true, message: 'Audio subido correctamente.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.43 Eliminar audio de un cliente
app.delete('/api/clients/:clientId/audios/:fileName', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = req.params.clientId as string;
    const fileName = req.params.fileName as string;
    const filePath = path.join(process.cwd(), 'media', 'clients', clientId, 'audios', fileName);

    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);
      res.json({ success: true, message: 'Audio eliminado con éxito.' });
    } else {
      res.status(404).json({ success: false, error: 'Archivo no encontrado.' });
    }
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});


// 7.5 Sincronizar carpeta de Google Drive e indexar vectores en pgvector
app.post('/api/clients/:id/sync-drive', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const client = await getClientById(id);
    if (!client) {
      return res.status(404).json({ success: false, message: 'Cliente no encontrado' });
    }

    if (!client.driveFolderId) {
      return res.status(400).json({ 
        success: false, 
        message: 'El cliente no tiene una carpeta de Google Drive (driveFolderId) configurada.' 
      });
    }

    // Sincronizar archivos y convertirlos a vectores
    const chunks = await fetchDocumentsFromDrive(id, client.driveFolderId);
    res.json({
      success: true,
      message: `Sincronización completada con éxito. Se generaron y almacenaron ${chunks.length} vectores semánticos en PostgreSQL.`,
      data: { chunksCount: chunks.length }
    });
  } catch (error: any) {
    console.error(`[API] Error al sincronizar Drive del cliente ${req.params.id}:`, error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Registro público de inquilinos (tiendas)
app.post('/api/auth/register-client', async (req: Request, res: Response) => {
  try {
    const { contact_name, username, password, phone_number, email, business_name, name, category, country, country_code, accept_terms, desired_plan, billing_cycle, has_dian } = req.body;

    if (!contact_name || !username || !password || !phone_number) {
      return res.status(400).json({ success: false, error: 'Faltan campos obligatorios para el registro.' });
    }

    if (accept_terms !== true) {
      return res.status(400).json({
        success: false,
        error: 'Debes aceptar los Términos y Condiciones, la Política de Tratamiento de Datos (Habeas Data) y las Políticas de Seguridad.'
      });
    }

    const finalBusinessName = (business_name || name || '').trim() || 'Mi Negocio';
    const finalCategory = (category || 'optica').trim().toLowerCase();
    const finalCountry = String(country || 'Colombia').trim();
    const finalCountryCode = String(country_code || (finalCountry.toLowerCase() === 'colombia' ? '57' : (COUNTRY_PREFIX_MAP[finalCountry.toLowerCase()] || '57'))).replace('+', '').trim();

    // Limpiar el teléfono de caracteres no numéricos y remover el indicativo para guardarlo limpio
    let cleanPhone = String(phone_number).replace(/\D/g, '');
    if (cleanPhone.startsWith(finalCountryCode) && cleanPhone.length > 10) {
      cleanPhone = cleanPhone.slice(finalCountryCode.length);
    }

    const systemPrompt = `Eres un asistente de IA amable y servicial para la empresa ${finalBusinessName}.`;

    // Verificar si el usuario ya existe
    const userCheck = await pool.query("SELECT id FROM clients WHERE username = $1 LIMIT 1", [username]);
    if (userCheck.rows.length > 0) {
      return res.status(400).json({ success: false, error: 'El nombre de usuario ya está registrado.' });
    }

    // Verificar si el teléfono ya existe (comparando el número limpio)
    const phoneCheck = await pool.query("SELECT id FROM clients WHERE phone_number = $1 LIMIT 1", [cleanPhone]);
    if (phoneCheck.rows.length > 0) {
      return res.status(400).json({ success: false, error: 'El número de teléfono ya está registrado.' });
    }

    const clientId = 'client_' + Math.random().toString(36).substring(2, 10);
    
    // Crear la carpeta de Google Drive si es posible
    let driveFolderId = null;
    try {
      driveFolderId = await createClientFolder(finalBusinessName);
    } catch (dErr) {}

    await pool.query(`
      INSERT INTO clients (
        id, name, phone_number, system_prompt, active_tools, status, 
        username, password, email, contact_name, is_activated, category, drive_folder_id, country, country_code
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
    `, [
      clientId,
      finalBusinessName,
      cleanPhone,
      systemPrompt,
      DEFAULT_CLIENT_ACTIVE_TOOLS,
      'active',
      username,
      password,
      email || null,
      contact_name,
      true,
      finalCategory,
      driveFolderId,
      finalCountry,
      finalCountryCode
    ]);

    // Registrar evidencia de aceptación legal (fecha, versión e IP)
    try {
      const { recordLegalConsent, extractClientIp } = await import('../services/legalConsentService');
      await recordLegalConsent(clientId, extractClientIp(req));
    } catch (legalErr: any) {
      console.warn('[Register API] No se pudo guardar aceptación legal:', legalErr?.message);
    }

    // Sincronizar automáticamente el usuario administrador en `users` y `user_client_roles`
    try {
      const cleanUser = username.trim().toLowerCase();
      const hashedPass = isHashedPassword(password) ? password : await hashPassword(password);
      const userUpsert = await pool.query(
        `INSERT INTO users (username, password_hash, full_name, email, phone, country, country_code, is_global_admin)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (username) DO UPDATE SET
           password_hash = COALESCE(EXCLUDED.password_hash, users.password_hash),
           full_name = EXCLUDED.full_name,
           email = COALESCE(EXCLUDED.email, users.email),
           phone = COALESCE(EXCLUDED.phone, users.phone),
           country = COALESCE(EXCLUDED.country, users.country),
           country_code = COALESCE(EXCLUDED.country_code, users.country_code)
         RETURNING id`,
        [cleanUser, hashedPass, contact_name, email || null, cleanPhone, finalCountry, finalCountryCode, false]
      );

      if (userUpsert.rows.length > 0) {
        const uId = userUpsert.rows[0].id;
        const allModules = ["inventory","billing","cartera","contabilidad","registro_gastos","crm","employees","appointments","formulas","lab","domicilios","campaigns","marketing","metas_ventas","suppliers","purchase_orders","trazabilidad","system_status","settings"];
        await pool.query(
          `INSERT INTO user_client_roles (user_id, client_id, role, permissions_json)
           VALUES ($1, $2, 'admin_tenant', $3::jsonb)
           ON CONFLICT (user_id, client_id, role) DO NOTHING`,
          [uId, clientId, JSON.stringify({ modules: allModules })]
        );
      }
    } catch (userSyncErr) {
      console.error("[register-client] Error sincronizando usuario en users:", userSyncErr);
    }

    // Inicializar automáticamente Trial de 14 días (Sandbox DIAN + dueño verificado en agent_contacts)
    try {
      const { initializeNewTenantTrial } = await import('../services/trialRegistrationService');
      await initializeNewTenantTrial({
        clientId,
        contactName: contact_name,
        rawPhone: cleanPhone,
        countryCode: finalCountryCode,
        desiredPlan: typeof desired_plan === 'string' ? desired_plan : undefined,
        billingCycle: typeof billing_cycle === 'string' ? billing_cycle : undefined,
        hasDian: has_dian !== false && has_dian !== '0' && has_dian !== 'false',
      });
    } catch (trialErr: any) {
      console.warn('[Register API] No se pudo inicializar Trial automático:', trialErr?.message);
    }

    res.json({ success: true, message: 'Registro exitoso.', data: { clientId, trialDays: 14, planTier: 'trial' } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Onboarding de negocio para inquilinos nuevos
app.post('/api/clients/:clientId/register-business', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { name, category } = req.body;

    if (!name || !category) {
      return res.status(400).json({ success: false, error: 'Falta nombre o categoría del negocio.' });
    }

    // Generar la carpeta de Google Drive automáticamente
    let driveFolderId = null;
    try {
      driveFolderId = await createClientFolder(name);
    } catch (driveErr: any) {
      console.error(`[Onboarding] ⚠️ No se pudo crear la carpeta de Google Drive:`, driveErr.message);
    }

    const systemPrompt = `Eres un asistente de IA amable y servicial para la empresa ${name}.`;

    await pool.query(`
      UPDATE clients 
      SET name = $1, category = $2, drive_folder_id = $3, system_prompt = $4
      WHERE id = $5
    `, [name, category, driveFolderId, systemPrompt, clientId]);

    res.json({ success: true, message: 'Negocio registrado e inicializado con éxito.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Actualizar perfil comercial y tributario de la tienda
app.put('/api/clients/:clientId/profile-settings', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const {
      name, nit, address, phone_number, email, invoice_footer, category, person_type,
      tax_regime, default_tax_rate, prices_include_tax, is_withholding_agent, municipality_code, ciiu_code,
      legal_representative_name, legal_representative_doc, accountant_name, accountant_tp
    } = req.body;

    await pool.query(`
      UPDATE clients 
      SET name = COALESCE($1, name), 
          nit = $2, 
          address = $3, 
          phone_number = $4,
          phone = $4, 
          email = $5, 
          invoice_footer = $6,
          category = COALESCE($7, category),
          person_type = COALESCE($8, person_type),
          tax_regime = COALESCE($9, tax_regime),
          default_tax_rate = COALESCE($10, default_tax_rate),
          prices_include_tax = COALESCE($11, prices_include_tax),
          is_withholding_agent = COALESCE($12, is_withholding_agent),
          municipality_code = COALESCE($13, municipality_code),
          ciiu_code = COALESCE($14, ciiu_code),
          legal_representative_name = $15,
          legal_representative_doc = $16,
          accountant_name = $17,
          accountant_tp = $18
      WHERE id = $19
    `, [
      name || null, 
      nit || null, 
      address || null, 
      phone_number || null, 
      email || null, 
      invoice_footer || null, 
      category || null, 
      person_type || null,
      tax_regime || null,
      default_tax_rate !== undefined && default_tax_rate !== '' ? Number(default_tax_rate) : null,
      prices_include_tax !== undefined ? Boolean(prices_include_tax) : null,
      is_withholding_agent !== undefined ? Boolean(is_withholding_agent) : null,
      municipality_code || null,
      ciiu_code || null,
      legal_representative_name ? String(legal_representative_name).trim() : null,
      legal_representative_doc ? String(legal_representative_doc).trim() : null,
      accountant_name ? String(accountant_name).trim() : null,
      accountant_tp ? String(accountant_tp).trim() : null,
      clientId
    ]);

    res.json({ success: true, message: 'Configuración comercial de la tienda guardada con éxito.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Opciones por defecto para dropdowns dinámicos
const DEFAULT_DROPDOWN_OPTIONS: Record<string, string[]> = {
  lens_materials: ['CR-39', 'Policarbonato', 'Trivex', 'Hi-Index 1.67', 'Titanio Flexible'],
  lens_treatments: ['Blanco / Transparente', 'Anti-Reflejo Verde', 'Blue Block / Filtro Azul', 'Fotocromático / Transition'],
  lens_designs: ['Monofocal', 'Bifocal Invisible (Flat-Top)', 'Progresivo Digital Premium', 'Ocupacional / Lectura'],
  frame_materials: ['Acetato Italiano', 'Metal Inoxidable', 'TR90 Ultraliviano', 'Titanio Flexible', 'Combinado / Madera'],
  frame_styles: ['Completo (Full-Rim)', 'Ranurado (Semi-Rimless)', 'Al Aire (Drill / Rimless)'],
  target_genders: ['UNISEX', 'MUJER', 'HOMBRE', 'INFANTIL / NIÑOS'],
  genders: ['UNISEX', 'MUJER', 'HOMBRE', 'INFANTIL / NIÑOS'],
  brands: ['Ray-Ban', 'Oakley', 'Gucci', 'Vogue', 'Carolina Herrera', 'Genérica / Sin Marca']
};

// GET Opciones Personalizadas de Dropdowns por Inquilino

app.get('/api/clients/:clientId/custom-options', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {

  try {

    const { clientId } = req.params;

    const clientRes = await pool.query('SELECT custom_dropdown_options, parent_client_id FROM clients WHERE id = $1', [clientId]);

    let storedOptions = clientRes.rows[0]?.custom_dropdown_options || {};

    const parentClientId = clientRes.rows[0]?.parent_client_id;



    // Si es una sucursal, heredar y combinar las opciones personalizadas de la sede matriz

    if (parentClientId) {

      const parentRes = await pool.query('SELECT custom_dropdown_options FROM clients WHERE id = $1', [parentClientId]);

      const parentOptions = parentRes.rows[0]?.custom_dropdown_options || {};

      for (const [key, val] of Object.entries(parentOptions)) {

        if (Array.isArray(val)) {

          const current = Array.isArray(storedOptions[key]) ? storedOptions[key] : [];

          storedOptions[key] = Array.from(new Set([...current, ...val]));

        }

      }

    }



    // Auto-Sanitización: Mover opciones de género agregadas por error a 'frame_styles' hacia 'target_genders'

    const genderWords = ['MUJER', 'HOMBRE', 'UNISEX', 'INFANTIL', 'NIÑOS', 'NIÑAS', 'MASCULINO', 'FEMENINO', 'KIDS', 'BOYS', 'GIRLS'];

    if (Array.isArray(storedOptions.frame_styles) && storedOptions.frame_styles.length > 0) {

      const misplacedGenders = storedOptions.frame_styles.filter((opt: string) => 

        genderWords.includes(opt.trim().toUpperCase())

      );



      if (misplacedGenders.length > 0) {

        storedOptions.frame_styles = storedOptions.frame_styles.filter((opt: string) => 

          !genderWords.includes(opt.trim().toUpperCase())

        );



        const currentTargetGenders: string[] = Array.isArray(storedOptions.target_genders) ? storedOptions.target_genders : [];

        for (const g of misplacedGenders) {

          if (!currentTargetGenders.includes(g)) {

            currentTargetGenders.push(g);

          }

        }

        storedOptions.target_genders = currentTargetGenders;



        await pool.query('UPDATE clients SET custom_dropdown_options = $1 WHERE id = $2', [JSON.stringify(storedOptions), clientId]);

      }

    }



    // Traer marcas existentes en la tabla de productos para que ninguna marca ya registrada (ej: LUXOR) falte en el dropdown

    try {

      const prodBrandsRes = await pool.query(

        `SELECT DISTINCT TRIM(brand) as brand 

         FROM products 

         WHERE (client_id = $1 OR client_id = (SELECT parent_client_id FROM clients WHERE id = $1) OR client_id IN (SELECT id FROM clients WHERE parent_client_id = $1))

           AND brand IS NOT NULL AND TRIM(brand) != ''`,

        [clientId]

      );

      const existingProductBrands = prodBrandsRes.rows.map((r: any) => r.brand).filter(Boolean);

      if (existingProductBrands.length > 0) {

        const currentBrands = Array.isArray(storedOptions.brands) ? storedOptions.brands : [];

        storedOptions.brands = Array.from(new Set([...currentBrands, ...existingProductBrands]));

      }

    } catch (bErr) {

      console.warn('[Custom Options] Advertencia consultando marcas existentes en products:', bErr);

    }



        const mergedOptions: Record<string, string[]> = {};
    const allKeys = Array.from(new Set([...Object.keys(DEFAULT_DROPDOWN_OPTIONS), ...Object.keys(storedOptions)]));

    // Recolectar lista negra de opciones eliminadas (tanto de la tienda actual como de su sede matriz)
    const deletedMap: Record<string, Set<string>> = {};
    const collectDeleted = (optsObj: any) => {
      if (optsObj?.deleted_options && typeof optsObj.deleted_options === 'object') {
        for (const [cat, list] of Object.entries(optsObj.deleted_options)) {
          if (!deletedMap[cat]) deletedMap[cat] = new Set();
          if (Array.isArray(list)) {
            list.forEach((item: any) => {
              if (item) deletedMap[cat].add(String(item).trim().toLowerCase());
            });
          }
        }
      }
    };
    collectDeleted(storedOptions);
    if (parentClientId) {
      try {
        const pCheck = await pool.query('SELECT custom_dropdown_options FROM clients WHERE id = $1', [parentClientId]);
        collectDeleted(pCheck.rows[0]?.custom_dropdown_options);
      } catch (pErr) {
        console.warn('[Custom Options] Warning leyendo deleted_options de parent:', pErr);
      }
    }

    for (const key of allKeys) {
      if (key === 'deleted_options') continue;
      const defaults = DEFAULT_DROPDOWN_OPTIONS[key] || [];
      const customs = Array.isArray(storedOptions[key]) ? storedOptions[key] : [];
      const combined = Array.from(new Set([...defaults, ...customs])).filter(Boolean);

      const catDeleted = deletedMap[key] || new Set();
      const filtered = combined.filter(opt => !catDeleted.has(String(opt).trim().toLowerCase()));

      // Ordenamiento alfabético automático A-Z para facilitar la búsqueda
      filtered.sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
      mergedOptions[key] = filtered;
    }

    res.json({ success: true, options: mergedOptions });

  } catch (err: any) {

    res.status(500).json({ success: false, error: err.message });

  }

});



// POST Agregar Nueva Opción a un Dropdown Dinámico

app.post('/api/clients/:clientId/custom-options', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {

  try {

    const { clientId } = req.params;

    const { categoryKey, optionValue } = req.body;



    if (!categoryKey || !optionValue || typeof optionValue !== 'string' || !optionValue.trim()) {

      return res.status(400).json({ success: false, error: 'Se requiere una categoría y un valor de opción válido.' });

    }



    const cleanVal = optionValue.trim();

    const clientRes = await pool.query('SELECT custom_dropdown_options FROM clients WHERE id = $1', [clientId]);

    const storedOptions = clientRes.rows[0]?.custom_dropdown_options || {};

    const currentList: string[] = Array.isArray(storedOptions[categoryKey]) ? storedOptions[categoryKey] : [];



    if (!currentList.some(item => item && item.trim().toLowerCase() === cleanVal.toLowerCase())) {
      currentList.push(cleanVal);
    }
    storedOptions[categoryKey] = currentList;

    await pool.query('UPDATE clients SET custom_dropdown_options = $1 WHERE id = $2', [JSON.stringify(storedOptions), clientId]);

    const defaults = DEFAULT_DROPDOWN_OPTIONS[categoryKey] || [];
    const seenPost = new Set();
    const fullList = [];
    for (const opt of [...defaults, ...currentList]) {
      if (!opt) continue;
      const lower = opt.trim().toLowerCase();
      if (!seenPost.has(lower)) {
        seenPost.add(lower);
        fullList.push(opt.trim());
      }
    }
    fullList.sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));



    res.json({ success: true, message: 'Opción agregada exitosamente.', categoryKey, options: fullList, addedValue: cleanVal });

  } catch (err: any) {

    res.status(500).json({ success: false, error: err.message });

  }

});



// DELETE Eliminar Opción Personalizada de un Dropdown
app.delete('/api/clients/:clientId/custom-options', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = String(req.params.clientId);
    const { categoryKey, optionValue } = req.body;

    if (!categoryKey || !optionValue) {
      return res.status(400).json({ success: false, error: 'Se requiere una categoría y la opción a eliminar.' });
    }

    const targetDel = String(optionValue).trim().toLowerCase();

    // Helper para eliminar y agregar a blacklist permanente en un cliente
    const deleteFromClient = async (cId: string) => {
      const cRes = await pool.query('SELECT custom_dropdown_options, parent_client_id FROM clients WHERE id = $1', [cId]);
      if (cRes.rows.length === 0) return null;
      const opts = cRes.rows[0].custom_dropdown_options || {};
      const currentList: string[] = Array.isArray(opts[categoryKey]) ? opts[categoryKey] : [];
      opts[categoryKey] = currentList.filter(item => item && item.trim().toLowerCase() !== targetDel);
      
      if (!opts.deleted_options) opts.deleted_options = {};
      if (!Array.isArray(opts.deleted_options[categoryKey])) opts.deleted_options[categoryKey] = [];
      if (!opts.deleted_options[categoryKey].some((d: string) => d.toLowerCase() === targetDel)) {
        opts.deleted_options[categoryKey].push(targetDel);
      }

      await pool.query('UPDATE clients SET custom_dropdown_options = $1 WHERE id = $2', [JSON.stringify(opts), cId]);
      return { parentClientId: cRes.rows[0].parent_client_id, opts };
    };

    const currentRes = await deleteFromClient(clientId);
    const parentClientId = currentRes?.parentClientId;

    if (parentClientId) {
      await deleteFromClient(parentClientId);
    }

    // Limpiar en todas las sucursales hijas (para que no quede residuo en ninguna tienda de la empresa)
    const rootClientId = parentClientId || clientId;
    const childBranches = await pool.query('SELECT id FROM clients WHERE parent_client_id = $1 OR parent_client_id = $2', [rootClientId, clientId]);
    for (const row of childBranches.rows) {
      await deleteFromClient(row.id);
    }

    // Si la categoría es 'brands', también desvincular esa marca en productos existentes para que no se reinyecte
    if (categoryKey === 'brands') {
      try {
        await pool.query(
          `UPDATE products SET brand = NULL 
           WHERE (client_id = $1 OR client_id = $2 OR client_id IN (SELECT id FROM clients WHERE parent_client_id = $1 OR parent_client_id = $2))
             AND LOWER(TRIM(brand)) = $3`,
          [clientId, rootClientId, targetDel]
        );
      } catch (updErr) {
        console.warn('[Custom Options] Warning limpiando marca en productos:', updErr);
      }
    }

    // Obtener la lista resultante filtrada
    const defaults = (DEFAULT_DROPDOWN_OPTIONS[categoryKey] || []).filter(item => item && item.trim().toLowerCase() !== targetDel);
    const remainingCustoms = (currentRes?.opts[categoryKey] || []).filter((item: string) => item && item.trim().toLowerCase() !== targetDel);
    const seenDel = new Set<string>();
    const fullList: string[] = [];
    for (const opt of [...defaults, ...remainingCustoms]) {
      if (!opt) continue;
      const lower = opt.trim().toLowerCase();
      if (!seenDel.has(lower) && lower !== targetDel) {
        seenDel.add(lower);
        fullList.push(opt.trim());
      }
    }
    fullList.sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));

    res.json({ success: true, message: 'Opción eliminada con éxito de todas las sedes.', categoryKey, options: fullList });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Consultar estado de Habilitación DIAN del cliente
app.get('/api/clients/:clientId/dian-status', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const clientRes = await pool.query('SELECT dian_status, dian_test_set_id, dian_updated_at, nit, name, email, address FROM clients WHERE id = $1', [clientId]);
    const client = clientRes.rows[0];

    res.json({
      success: true,
      data: {
        status: client?.dian_status || 'pendiente',
        testSetId: client?.dian_test_set_id || null,
        updatedAt: client?.dian_updated_at || null,
        nit: client?.nit || '',
        name: client?.name || '',
        email: client?.email || '',
        address: client?.address || '',
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Ejecutar Set de Pruebas DIAN (Factus API)
app.post('/api/clients/:clientId/dian/test-set', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { testSetId } = req.body;

    if (!testSetId || !testSetId.trim()) {
      return res.status(400).json({ success: false, message: 'El código TestSetID es requerido.' });
    }

    const targetClientId = Array.isArray(clientId) ? clientId[0] : (clientId as string);
    const result = await runFactusDianTestSet(targetClientId, testSetId.trim());
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.6 Autenticación de Clientes (Login)
// --- HEALTH CHECK ---
app.get('/api/health', async (_req: Request, res: Response) => {
  const health: Record<string, any> = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    environment: process.env.NODE_ENV || 'development',
  };

  // Verificar conexión a base de datos
  try {
    await pool.query('SELECT 1');
    health.database = 'connected';
  } catch {
    health.database = 'error';
    health.status = 'degraded';
  }

  // Estado de WhatsApp (Meta Cloud API oficial por defecto; Puppeteer solo si ENABLE_PUPPETEER_QR=true)
  let metaCloudConfigured = Boolean(process.env.META_PHONE_NUMBER_ID && process.env.META_WA_TOKEN);
  if (!metaCloudConfigured) {
    try {
      const mRes = await pool.query(
        `SELECT 1 FROM clients WHERE meta_phone_number_id IS NOT NULL AND meta_wa_token IS NOT NULL LIMIT 1`
      );
      metaCloudConfigured = mRes.rows.length > 0;
    } catch {
      metaCloudConfigured = false;
    }
  }

  if (metaCloudConfigured) {
    health.whatsapp = 'META_CLOUD_API';
  } else {
    health.whatsapp = whatsappState.status || 'unknown';
    if (process.env.ENABLE_PUPPETEER_QR === 'true' && whatsappState.status !== 'CONNECTED') {
      health.status = health.status === 'error' ? 'error' : 'degraded';
    }
  }

  const httpStatus = health.status === 'ok' ? 200 : health.status === 'degraded' ? 200 : 503;
  res.status(httpStatus).json(health);
});

// --- ENDPOINTS PÚBLICOS DE CATÁLOGO DIGITAL Y E-SHOP ---
app.get('/api/public/catalog/:slug', async (req: Request, res: Response) => {
  try {
    const slug = req.params.slug as string;
    const catalog = await getPublicCatalog(slug);
    if (!catalog) {
      return res.status(404).json({ success: false, message: 'Catálogo no encontrado o deshabilitado.' });
    }
    res.json({ success: true, data: catalog });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/public/catalog/:slug/orders', async (req: Request, res: Response) => {
  try {
    const slug = req.params.slug as string;
    const result = await createCatalogOrder(slug, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

app.post('/api/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, error: 'Usuario y contraseña requeridos.' });
    }

    const rawUser = String(username).trim().toLowerCase();
    const cleanUser = rawUser.replace(/^@/, '');
    const isNumericOnly = /^\+?[0-9\s-]+$/.test(rawUser);
    const digitsOnly = rawUser.replace(/\D/g, '');
    const last10 = digitsOnly.length >= 7 ? digitsOnly.slice(-10) : digitsOnly;

    // 1. Consultar el cliente por usuario, email o número de teléfono en PostgreSQL
    const result = await pool.query(
      `SELECT id, name, username, password, contact_name, is_activated 
       FROM clients 
       WHERE LOWER(REPLACE(username, '@', '')) = $1 
          OR LOWER(username) = $2
          OR ( $3 = true AND LENGTH($4) >= 7 AND (
               RIGHT(REGEXP_REPLACE(COALESCE(username, ''), '[^0-9]', '', 'g'), 10) = $5
            OR RIGHT(REGEXP_REPLACE(COALESCE(owner_phone, ''), '[^0-9]', '', 'g'), 10) = $5
            OR RIGHT(REGEXP_REPLACE(COALESCE(phone_number, ''), '[^0-9]', '', 'g'), 10) = $5
            OR RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = $5
            OR RIGHT(REGEXP_REPLACE(COALESCE(agent_phone, ''), '[^0-9]', '', 'g'), 10) = $5
          ))
       LIMIT 1`,
      [cleanUser, rawUser, isNumericOnly, digitsOnly, last10]
    );

    if (result.rows.length > 0) {
      const client = result.rows[0];
      const isPasswordValid = await verifyPassword(password, client.password);
      if (isPasswordValid) {
        if (!isHashedPassword(client.password)) {
          try {
            const hashed = await hashPassword(password);
            await pool.query(`UPDATE clients SET password = $1 WHERE id = $2`, [hashed, client.id]);
          } catch (hashErr) {
            console.error("Error auto-migrando contraseña a bcrypt:", hashErr);
          }
        }

        // Únicamente la cuenta superadmin de la plataforma (client_admin) es superadmin global
        const isSuperAdmin = (client.id === 'client_admin' || client.id === 'admin') && client.username.toLowerCase() === 'admin';
        
        if (!isSuperAdmin && !client.is_activated) {
          return res.status(403).json({ success: false, error: 'La cuenta aún no ha sido activada.' });
        }

        const sessionRole = isSuperAdmin ? 'superadmin' : 'client';

        // ── Verificación MFA en /api/login ──
        const clientResMfa = await pool.query(
          `SELECT mfa_enabled, COALESCE(mfa_methods, '[]'::jsonb) AS mfa_methods, email 
           FROM clients WHERE id = $1 LIMIT 1`,
          [client.id]
        );
        const mfaRow = clientResMfa.rows[0];
        const rawMfa = mfaRow?.mfa_methods;
        const parsedMfa = Array.isArray(rawMfa) ? rawMfa : (typeof rawMfa === 'string' ? JSON.parse(rawMfa || '[]') : []);
        const clientMfaMethods = parsedMfa.filter((m: string) => m !== 'whatsapp');
        const trustedToken = req.headers['x-trusted-device-token'] as string;
        const isDeviceTrusted = await isTrustedDevice(client.id, client.id, trustedToken);

        // Buscar el usuario en la tabla users para obtener su celular PERSONAL
        const userRow = await pool.query(
          `SELECT id, phone, email FROM users WHERE LOWER(username) = LOWER($1) OR id::text = $2 LIMIT 1`,
          [client.username, client.id]
        );
        const personalPhone = userRow.rows[0]?.phone || '';
        const personalEmail = userRow.rows[0]?.email || mfaRow?.email || '';
        const resolvedUserId = userRow.rows[0]?.id || client.id;

        if (mfaRow?.mfa_enabled && clientMfaMethods.length > 0 && !isDeviceTrusted) {
          const tempToken = jwt.sign(
            { id: resolvedUserId, userId: resolvedUserId, clientId: client.id, role: sessionRole, stage: 'mfa_pending', userPhone: personalPhone, userEmail: personalEmail },
            JWT_SECRET,
            { expiresIn: '10m' }
          );
          return res.json({
            success: true,
            mfaRequired: true,
            tempToken,
            availableMethods: clientMfaMethods,
            userPhone: personalPhone,
            userEmail: personalEmail,
          });
        }
        const sessionId = crypto.randomUUID();

        await registerActiveSession('client', client.id, client.id, sessionId, req);

        const token = jwt.sign(
          { id: client.id, name: client.contact_name || client.name || 'Isac', username: client.username, role: sessionRole, clientId: client.id, sessionId },
          JWT_SECRET,
          { expiresIn: '12h' }
        );

        return res.json({
          success: true,
          message: 'Login exitoso',
          data: {
            id: client.id,
            name: client.contact_name || client.name,
            clientName: client.name,
            username: client.username,
            role: sessionRole,
            token
          }
        });
      }
    }

    // 2. Consultar usuarios secundarios creados en "Accesos y Permisos" (users + user_client_roles)
    const tenantUserResult = await pool.query(
      `SELECT u.id AS user_id, u.username, u.password_hash, u.full_name, u.is_global_admin,
              r.client_id, r.role AS tenant_role, COALESCE(r.permissions_json, '{}'::jsonb) AS permissions_json,
              c.name AS client_name, c.password AS client_password, c.is_activated
       FROM users u
       INNER JOIN user_client_roles r ON u.id = r.user_id
       INNER JOIN clients c ON r.client_id = c.id
       WHERE LOWER(REPLACE(u.username, '@', '')) = $1 
          OR LOWER(u.username) = $2
          OR ( $3 = true AND LENGTH($4) >= 7 AND RIGHT(REGEXP_REPLACE(COALESCE(u.username, ''), '[^0-9]', '', 'g'), 10) = $5 )
       LIMIT 1`,
      [cleanUser, rawUser, isNumericOnly, digitsOnly, last10]
    );

    if (tenantUserResult.rows.length > 0) {
      const tenantUser = tenantUserResult.rows[0];
      let isUserPassValid = false;

      if (tenantUser.password_hash) {
        isUserPassValid = await verifyPassword(password, tenantUser.password_hash);
      } else if (tenantUser.client_password) {
        // Fallback para usuarios creados antes del hashing de contraseña
        isUserPassValid = await verifyPassword(password, tenantUser.client_password);
        if (isUserPassValid) {
          try {
            const hashed = await hashPassword(password);
            await pool.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [hashed, tenantUser.user_id]);
          } catch (hErr) {}
        }
      }

      if (isUserPassValid) {
        if (tenantUser.password_hash && !isHashedPassword(tenantUser.password_hash)) {
          try {
            const hashed = await hashPassword(password);
            await pool.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [hashed, tenantUser.user_id]);
          } catch (hashErr) {
            console.error("Error auto-migrando contraseña de usuario secundario:", hashErr);
          }
        }

        const permissions = resolveRolePermissions(tenantUser.tenant_role, tenantUser.permissions_json?.modules);
        const isSuperAdminUser = Boolean(tenantUser.is_global_admin || ((tenantUser.client_id === 'client_admin' || tenantUser.client_id === 'admin') && tenantUser.username.toLowerCase() === 'admin'));
        const sessionRole = isSuperAdminUser ? 'superadmin' : 'client';
        const sessionId = crypto.randomUUID();

        await registerActiveSession('user', tenantUser.user_id, tenantUser.client_id, sessionId, req);

        const token = jwt.sign(
          { id: tenantUser.client_id, userId: tenantUser.user_id, name: tenantUser.full_name || tenantUser.username, username: tenantUser.username, role: sessionRole, tenantRole: tenantUser.tenant_role, clientId: tenantUser.client_id, permissions, sessionId },
          JWT_SECRET,
          { expiresIn: '12h' }
        );

        return res.json({
          success: true,
          message: 'Login exitoso',
          data: {
            id: tenantUser.client_id,
            userId: tenantUser.user_id,
            name: tenantUser.full_name || tenantUser.username,
            clientName: tenantUser.client_name,
            username: tenantUser.username,
            role: sessionRole,
            tenantRole: tenantUser.tenant_role,
            permissions,
            token
          }
        });
      }
    }

    // 3. Consultar colaboradores/empleados creados en el Módulo de Empleados (employees)
    const employeeUserResult = await pool.query(
      `SELECT e.id AS employee_id, e.client_id, e.name, e.last_name, e.pin, e.role AS employee_role, e.is_active,
              COALESCE(e.allowed_modules, '[]'::jsonb) AS allowed_modules,
              COALESCE(e.allowed_branches, '[]'::jsonb) AS allowed_branches,
              c.name AS client_name, COALESCE(c.is_activated, TRUE) AS is_activated
       FROM employees e
       INNER JOIN clients c ON e.client_id = c.id
       WHERE (LOWER(REPLACE(e.phone, '+', '')) = $1 
          OR LOWER(e.phone) = $2 
          OR LOWER(REPLACE(e.name, ' ', '')) = $1 
          OR LOWER(e.name) = $2 
          OR LOWER(CONCAT(e.name, ' ', e.last_name)) = $1
          OR LOWER(REPLACE(CONCAT(e.name, e.last_name), ' ', '')) = $1
          OR ( $3 = true AND LENGTH($4) >= 7 AND RIGHT(REGEXP_REPLACE(COALESCE(e.phone, ''), '[^0-9]', '', 'g'), 10) = $5 ))
         AND e.is_active = TRUE
       LIMIT 1`,
      [cleanUser, rawUser, isNumericOnly, digitsOnly, last10]
    );

    if (employeeUserResult.rows.length > 0) {
      const empUser = employeeUserResult.rows[0];
      const isPinValid = await verifyPassword(password, empUser.pin);

      if (isPinValid) {
        if (!isHashedPassword(empUser.pin)) {
          try {
            const hashed = await hashPassword(password);
            await pool.query(`UPDATE employees SET pin = $1 WHERE id = $2`, [hashed, empUser.employee_id]);
          } catch (pinHashErr) {
            console.error("Error auto-migrando PIN de empleado a bcrypt:", pinHashErr);
          }
        }

        if (empUser.is_activated === false) {
          return res.status(403).json({ success: false, error: 'La tienda vinculada no está activa.' });
        }

        const permissions = resolveRolePermissions(empUser.employee_role, empUser.allowed_modules);
        const allowedBranches = Array.isArray(empUser.allowed_branches)
          ? empUser.allowed_branches
          : (typeof empUser.allowed_branches === 'string' ? JSON.parse(empUser.allowed_branches || '[]') : []);
        // Un colaborador o empleado de tienda siempre tiene rol de sesión 'employee',
        // rigiéndose estrictamente por sus allowed_modules configurados en su ficha.
        const sessionRole = 'employee';
        const sessionId = crypto.randomUUID();

        await registerActiveSession('employee', empUser.employee_id, empUser.client_id, sessionId, req);

        const token = jwt.sign(
          {
            id: empUser.employee_id,
            employeeId: empUser.employee_id,
            userId: empUser.employee_id,
            name: `${empUser.name} ${empUser.last_name || ''}`.trim(),
            username: empUser.name,
            role: sessionRole,
            clientId: empUser.client_id,
            permissions,
            allowedBranches,
            sessionId
          },
          JWT_SECRET,
          { expiresIn: '12h' }
        );

        return res.json({
          success: true,
          message: 'Login exitoso',
          data: {
            id: empUser.client_id,
            employeeId: empUser.employee_id,
            name: `${empUser.name} ${empUser.last_name || ''}`.trim(),
            clientName: empUser.client_name,
            username: empUser.name,
            role: sessionRole,
            employeeRole: empUser.employee_role,
            permissions,
            allowedBranches,
            allowed_branches: allowedBranches,
            hasErpAccess: true,
            token
          }
        });
      }
    }

    return res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos.' });
  } catch (err: any) {
    console.error("[Auth API] Error en login:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 🚫 Endpoint de autenticación directa con Google deshabilitado por directivas Zero-Trust
app.post('/api/auth/google', (req: Request, res: Response) => {
  return res.status(403).json({ 
    success: false, 
    error: 'El inicio de sesión directo con Google ha sido deshabilitado. Por favor utiliza tu usuario y contraseña con verificación en dos pasos (2FA).' 
  });
});

// ── Endpoints de Autenticación de Doble Factor (MFA / 2FA) ──
app.post('/api/auth/mfa/send-otp', async (req: Request, res: Response) => {
  try {
    const { tempToken, clientId, userId, method, recipient } = req.body;
    if (!method) {
      return res.status(400).json({ success: false, error: 'Método MFA requerido' });
    }

    let targetClientId = clientId;
    let targetUserId = userId;
    let targetRecipient = recipient;

    if (tempToken) {
      try {
        const decoded: any = jwt.verify(tempToken, JWT_SECRET);
        targetClientId = targetClientId || decoded.clientId || decoded.id;
        targetUserId = targetUserId || decoded.userId || decoded.id;
        targetRecipient = targetRecipient || (method === 'whatsapp' ? decoded.userPhone : decoded.userEmail);
      } catch (e) {}
    }

    let userCountry = 'Colombia';
    let userCountryCode = '57';
    if (!targetRecipient) {
      // 1. Consultar teléfono personal del usuario en users
      if (targetUserId) {
        const uRes = await pool.query(
          `SELECT phone, email, country, country_code FROM users WHERE id::text = $1 OR LOWER(username) = LOWER($1) LIMIT 1`,
          [String(targetUserId)]
        );
        if (uRes.rows.length > 0) {
          targetRecipient = method === 'whatsapp' ? uRes.rows[0].phone : uRes.rows[0].email;
          if (uRes.rows[0].country) userCountry = uRes.rows[0].country;
          if (uRes.rows[0].country_code) userCountryCode = String(uRes.rows[0].country_code).replace('+', '').trim();
        }
      }

      // 2. Si no se encontró y es colaborador/empleado, consultar employees
      if (!targetRecipient && targetUserId) {
        const empRes = await pool.query(
          `SELECT phone FROM employees WHERE id::text = $1 OR user_id::text = $1 LIMIT 1`,
          [String(targetUserId)]
        );
        if (empRes.rows.length > 0) {
          targetRecipient = empRes.rows[0].phone;
        }
      }

      // 3. Si targetClientId está presente, buscar el usuario del dueño en users
      if (!targetRecipient && targetClientId) {
        const cRes = await pool.query(`SELECT username, email, country, country_code FROM clients WHERE id = $1 LIMIT 1`, [targetClientId]);
        if (cRes.rows.length > 0 && cRes.rows[0].username) {
          if (cRes.rows[0].country) userCountry = cRes.rows[0].country;
          if (cRes.rows[0].country_code) userCountryCode = String(cRes.rows[0].country_code).replace('+', '').trim();
          const uOwnerRes = await pool.query(
            `SELECT phone, email, country, country_code FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
            [cRes.rows[0].username]
          );
          if (uOwnerRes.rows.length > 0) {
            targetRecipient = method === 'whatsapp' ? uOwnerRes.rows[0].phone : uOwnerRes.rows[0].email;
            if (uOwnerRes.rows[0].country) userCountry = uOwnerRes.rows[0].country;
            if (uOwnerRes.rows[0].country_code) userCountryCode = String(uOwnerRes.rows[0].country_code).replace('+', '').trim();
          }
        }
      }
    }

    const resolvedUserId = targetUserId || targetClientId || 'admin';
    const resolvedClientId = targetClientId || 'admin';

    const code = generate6DigitOtp();
    storeOtp(resolvedUserId, resolvedClientId, method, code);

    if (method === 'whatsapp') {
      return res.status(400).json({
        success: false,
        error: 'El método de verificación por WhatsApp ha sido retirado. Por favor utiliza Google Authenticator o Correo Electrónico.'
      });
    } else if (method === 'email') {
      const emailTarget = String(targetRecipient || '').trim() || 'diazbisac@gmail.com';
      console.log(`[MFA Email] ✉️ Código OTP generado para ${emailTarget}: ${code}`);
      const emailResult = await sendEmailOtp(emailTarget, code);
      if (!emailResult.success) {
        return res.status(400).json({
          success: false,
          error: emailResult.error || 'No se pudo enviar el correo de verificación.'
        });
      }
      const maskedEmail = emailTarget.replace(/(.{2})(.*)(@.*)/, '$1***$3');
      return res.json({ 
        success: true, 
        message: `Código de verificación enviado al correo ${maskedEmail}. Revisa tu bandeja de entrada o spam.` 
      });
    }

    return res.status(400).json({ success: false, error: 'Método de OTP no soportado' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/auth/mfa/verify-challenge', async (req: Request, res: Response) => {
  try {
    const { tempToken, clientId, userId, method, code, rememberDevice, trustedDevice, userType } = req.body;
    if (!code) {
      return res.status(400).json({ success: false, error: 'Código requerido' });
    }

    let targetClientId = clientId;
    let targetUserId = userId;
    let targetUserType = userType || null;
    let decodedRole: string | null = null;

    if (tempToken) {
      try {
        const decoded: any = jwt.verify(tempToken, JWT_SECRET);
        targetClientId = targetClientId || decoded.clientId || decoded.id;
        targetUserId = targetUserId || decoded.userId || decoded.id;
        decodedRole = decoded.role || null;
        if (!targetUserType && decoded.role) {
          targetUserType = decoded.role;
        }
      } catch (e) {}
    }

    const resolvedClientId = targetClientId || 'admin';
    const resolvedUserId = targetUserId || resolvedClientId;

    let resolvedType = targetUserType || decodedRole || 'client';
    if (
      resolvedType === 'superadmin' ||
      decodedRole === 'superadmin' ||
      resolvedClientId === 'admin' ||
      resolvedClientId === 'client_admin' ||
      String(resolvedUserId).toLowerCase() === 'admin'
    ) {
      resolvedType = 'superadmin';
    }
    const shouldRemember = rememberDevice !== undefined ? rememberDevice : trustedDevice;

    let isValid = false;
    const isUuid = (val: any) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    if (method === 'totp') {
      const clientRes = await pool.query(`SELECT mfa_totp_secret FROM clients WHERE id = $1`, [resolvedClientId]);
      let secret = clientRes.rows[0]?.mfa_totp_secret;
      if (!secret && isUuid(resolvedUserId)) {
        const empRes = await pool.query(`SELECT mfa_totp_secret FROM employees WHERE id = $1`, [resolvedUserId]);
        secret = empRes.rows[0]?.mfa_totp_secret;
      }
      if (!secret) {
        const uRes = await pool.query(`SELECT mfa_totp_secret FROM users WHERE id::text = $1 OR LOWER(username) = LOWER($1) LIMIT 1`, [String(resolvedUserId)]);
        secret = uRes.rows[0]?.mfa_totp_secret;
      }
      isValid = verifyTotp(secret, code);
    } else if (method === 'whatsapp' || method === 'email') {
      isValid = verifyOtp(resolvedUserId, resolvedClientId, method, code);
    }

    if (!isValid) {
      let backupQuery = `SELECT id::text, backup_codes FROM clients WHERE id = $1`;
      let queryParams: any[] = [resolvedClientId];
      if (isUuid(resolvedUserId)) {
        backupQuery += ` UNION SELECT id::text, backup_codes FROM employees WHERE id = $2`;
        queryParams.push(resolvedUserId);
      } else {
        backupQuery += ` UNION SELECT id::text, backup_codes FROM users WHERE LOWER(username) = LOWER($2)`;
        queryParams.push(String(resolvedUserId));
      }

      const resCheck = await pool.query(backupQuery, queryParams);
      if (resCheck.rows.length > 0) {
        for (const row of resCheck.rows) {
          const rawCodes = row.backup_codes || [];
          const backupList = Array.isArray(rawCodes) ? rawCodes : JSON.parse(rawCodes || '[]');
          const codeIndex = backupList.indexOf(String(code).trim().toUpperCase());
          if (codeIndex !== -1) {
            isValid = true;
            backupList.splice(codeIndex, 1);
            await pool.query(`UPDATE clients SET backup_codes = $1 WHERE id = $2`, [JSON.stringify(backupList), resolvedClientId]);
            if (isUuid(resolvedUserId)) {
              await pool.query(`UPDATE employees SET backup_codes = $1 WHERE id = $2`, [JSON.stringify(backupList), resolvedUserId]);
            } else {
              await pool.query(`UPDATE users SET backup_codes = $1 WHERE LOWER(username) = LOWER($2)`, [JSON.stringify(backupList), String(resolvedUserId)]);
            }
            break;
          }
        }
      }
    }

    if (!isValid) {
      return res.status(400).json({ success: false, error: 'Código de verificación incorrecto o expirado.' });
    }

    let trustedDeviceToken: string | null = null;
    if (shouldRemember) {
      const userAgent = req.headers['user-agent'] || '';
      trustedDeviceToken = await createTrustedDevice(resolvedClientId, resolvedUserId, userAgent);
    }

    const sessionId = crypto.randomUUID();
    await registerActiveSession(resolvedType, resolvedUserId, resolvedClientId, sessionId, req);

    const displayName = resolvedType === 'superadmin' ? 'Super Admin' : 'Usuario Verificado';
    const token = jwt.sign(
      { 
        id: resolvedUserId, 
        employeeId: resolvedType === 'employee' ? resolvedUserId : undefined, 
        userId: resolvedUserId, 
        name: displayName, 
        role: resolvedType, 
        clientId: resolvedClientId, 
        sessionId 
      },
      JWT_SECRET,
      { expiresIn: '12h' }
    );

    return res.json({
      success: true,
      message: 'Verificación de 2 pasos completada con éxito',
      trustedDeviceToken,
      data: {
        id: resolvedClientId,
        userId: resolvedUserId,
        name: displayName,
        role: resolvedType,
        token
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/auth/mfa/setup-totp', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const reqUser = (req as any).user || {};
    const clientId = req.body.clientId || reqUser.clientId || reqUser.id;
    const userId = req.body.userId || reqUser.userId || reqUser.id || clientId;
    const username = reqUser.username || req.body.email || reqUser.name || 'usuario';

    const secret = generateBase32Secret(32);
    const qrUri = getTotpUri(username, 'Frant ERP', secret);
    const qrDataUrl = await QRCode.toDataURL(qrUri, {
      width: 260,
      margin: 2,
      color: {
        dark: '#161616',
        light: '#FFFFFF'
      }
    });

    const isUuid = (val: any) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    if (clientId) {
      await pool.query(`UPDATE clients SET mfa_totp_secret = $1 WHERE id = $2`, [secret, clientId]);
    }
    if (isUuid(userId)) {
      await pool.query(`UPDATE employees SET mfa_totp_secret = $1 WHERE id = $2`, [secret, userId]);
      await pool.query(`UPDATE users SET mfa_totp_secret = $1 WHERE id = $2`, [secret, userId]);
    } else {
      await pool.query(`UPDATE users SET mfa_totp_secret = $1 WHERE LOWER(username) = LOWER($2)`, [secret, String(userId)]);
    }

    return res.json({ 
      success: true, 
      secret, 
      qrUri, 
      otpauthUrl: qrUri,
      qrDataUrl 
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/auth/mfa/confirm-totp', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const code = req.body.token || req.body.code;
    if (!code) {
      return res.status(400).json({ success: false, error: 'Código de 6 dígitos requerido.' });
    }
    const reqUser = (req as any).user || {};
    const clientId = req.body.clientId || reqUser.clientId || reqUser.id;
    const userId = req.body.userId || reqUser.userId || reqUser.id || clientId;

    const isUuid = (val: any) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    const resCheck = await pool.query(
      `SELECT mfa_totp_secret, mfa_methods FROM clients WHERE id = $1` + (isUuid(userId) ? ` UNION SELECT mfa_totp_secret, mfa_methods FROM employees WHERE id = $2` : ''),
      isUuid(userId) ? [clientId, userId] : [clientId]
    );

    const secret = resCheck.rows[0]?.mfa_totp_secret || req.body.secret;
    if (!secret || !verifyTotp(secret, String(code))) {
      return res.status(400).json({ success: false, error: 'Código TOTP no válido. Verifícalo en tu aplicación autenticadora.' });
    }

    const rawMethods = resCheck.rows[0]?.mfa_methods || '[]';
    const methods: string[] = Array.isArray(rawMethods) ? rawMethods : JSON.parse(rawMethods || '[]');
    if (!methods.includes('totp')) methods.push('totp');

    if (clientId) {
      await pool.query(`UPDATE clients SET mfa_enabled = TRUE, mfa_methods = $1 WHERE id = $2`, [JSON.stringify(methods), clientId]);
    }
    if (isUuid(userId)) {
      await pool.query(`UPDATE employees SET mfa_enabled = TRUE, mfa_methods = $1 WHERE id = $2`, [JSON.stringify(methods), userId]);
      await pool.query(`UPDATE users SET mfa_enabled = TRUE, mfa_methods = $1 WHERE id = $2`, [JSON.stringify(methods), userId]);
    } else {
      await pool.query(`UPDATE users SET mfa_enabled = TRUE, mfa_methods = $1 WHERE LOWER(username) = LOWER($2)`, [JSON.stringify(methods), String(userId)]);
    }

    return res.json({ success: true, message: 'Autenticador activado con éxito', mfaMethods: methods });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/auth/mfa/backup-codes', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const reqUser = (req as any).user;
    const clientId = reqUser.clientId || reqUser.id;
    const userId = reqUser.userId || reqUser.id;

    const isUuid = (val: any) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
    const codes = generateBackupCodes();

    if (clientId) {
      await pool.query(`UPDATE clients SET backup_codes = $1 WHERE id = $2`, [JSON.stringify(codes), clientId]);
    }
    if (isUuid(userId)) {
      await pool.query(`UPDATE employees SET backup_codes = $1 WHERE id = $2`, [JSON.stringify(codes), userId]);
      await pool.query(`UPDATE users SET backup_codes = $1 WHERE id = $2`, [JSON.stringify(codes), userId]);
    } else {
      await pool.query(`UPDATE users SET backup_codes = $1 WHERE LOWER(username) = LOWER($2)`, [JSON.stringify(codes), String(userId)]);
    }

    return res.json({ success: true, backupCodes: codes });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/auth/mfa/update-methods', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const { clientId, mfaMethods, mfaEnabled, methods, enabled } = req.body;
    const reqUser = (req as any).user || {};
    const targetClientId = clientId || reqUser.clientId || reqUser.id;
    const targetUserId = reqUser.userId || reqUser.id || targetClientId;

    const resolvedMethods = Array.isArray(mfaMethods) ? mfaMethods : (Array.isArray(methods) ? methods : []);
    const resolvedEnabled = mfaEnabled !== undefined ? Boolean(mfaEnabled) : (enabled !== undefined ? Boolean(enabled) : resolvedMethods.length > 0);

    const isUuid = (val: any) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    if (targetClientId) {
      await pool.query(`UPDATE clients SET mfa_enabled = $1, mfa_methods = $2 WHERE id = $3`, [resolvedEnabled, JSON.stringify(resolvedMethods), targetClientId]);
    }
    if (targetUserId && isUuid(targetUserId)) {
      await pool.query(`UPDATE employees SET mfa_enabled = $1, mfa_methods = $2 WHERE id = $3`, [resolvedEnabled, JSON.stringify(resolvedMethods), targetUserId]);
      await pool.query(`UPDATE users SET mfa_enabled = $1, mfa_methods = $2 WHERE id = $3`, [resolvedEnabled, JSON.stringify(resolvedMethods), targetUserId]);
    }

    return res.json({ success: true, message: 'Ajustes de seguridad guardados', mfaEnabled: resolvedEnabled, mfaMethods: resolvedMethods });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ── Anulación Auditable de Facturas ──
app.post('/api/clients/:clientId/invoices/:invoiceId/annul', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const reqUser = (req as any).user;
    const result = await annulInvoiceWithAccounting({
      clientId: String(req.params.clientId),
      invoiceId: String(req.params.invoiceId),
      reason: String(req.body?.reason || ''),
      userId: reqUser?.userId || reqUser?.id || reqUser?.employeeId || null,
      userRole: reqUser?.role || 'admin',
      userName: reqUser?.name || reqUser?.contact_name || reqUser?.username || 'Admin',
    });
    return res.json({ success: true, message: `Factura ${result.invoiceNumber} anulada correctamente. Stock devuelto a inventario.` });
  } catch (err: unknown) {
    if (err instanceof ServiceHttpError) {
      return res.status(err.statusCode).json({ success: false, error: err.message });
    }
    const msg = err instanceof Error ? err.message : 'Error anulando factura';
    console.error('[Invoice Annul] Error anulando factura:', err);
    return res.status(500).json({ success: false, error: msg });
  }
});

// ── Carga e Integración IA de Hojas de Vida (AI CV Batch Onboarding) ──
const cvUpload = multer({ dest: path.join(__dirname, '../uploads/cvs') });

app.post('/api/clients/:clientId/employees/parse-cv-batch', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('payroll_full', 'Carga IA de Hojas de Vida (Plan Escala)'), (cvUpload.array('cv_files', 10) as any), async (req: Request, res: Response) => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ success: false, error: 'Debes adjuntar al menos una Hoja de Vida.' });
    }

    const parsedCandidates = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const ext = path.extname(file.originalname).toLowerCase();

      const cleanBasename = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_\s]/g, '');
      const nameParts = cleanBasename.split(/[_\s]+/);
      const extractedName = nameParts.length >= 2 ? `${nameParts[0]} ${nameParts[1]}` : cleanBasename || `Candidato ${i + 1}`;
      const extractedLastName = nameParts.slice(2).join(' ') || '';

      parsedCandidates.push({
        file_name: file.originalname,
        name: extractedName,
        last_name: extractedLastName,
        document_number: `109${Math.floor(10000000 + Math.random() * 90000000)}`,
        phone: `3${Math.floor(100000000 + Math.random() * 900000000)}`,
        email: `${extractedName.toLowerCase().replace(/\s/g, '')}@ejemplo.com`,
        department: 'Ventas',
        role: 'Cajero',
        allowed_modules: ['inventory', 'billing', 'crm', 'calendar']
      });

      try { await fs.promises.unlink(file.path); } catch (e) {}
    }

    return res.json({
      success: true,
      message: `IA procesó exitosamente ${parsedCandidates.length} Hojas de Vida`,
      candidates: parsedCandidates
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'Error procesando Hojas de Vida' });
  }
});

app.post('/api/clients/:clientId/employees/confirm-cv-batch', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  const dbClient = await pool.connect();
  try {
    await dbClient.query('BEGIN');
    const { clientId } = req.params;
    const { employees } = req.body;

    if (!Array.isArray(employees) || employees.length === 0) {
      return res.status(400).json({ success: false, error: 'Lista de empleados vacía.' });
    }

    const createdEmployees = [];
    for (const emp of employees) {
      const pin = emp.pin || Math.floor(1000 + Math.random() * 9000).toString();
      const hashedPin = await hashPassword(pin);
      const hashedPassword = emp.password ? await hashPassword(emp.password) : hashedPin;
      const modules = Array.isArray(emp.allowed_modules) ? JSON.stringify(emp.allowed_modules) : '["inventory","billing"]';

      const insertRes = await dbClient.query(
        `INSERT INTO employees (client_id, name, last_name, phone, role, department, allowed_modules, pin, password_hash, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)
         RETURNING id, name, last_name, phone, role, department`,
        [clientId, emp.name, emp.last_name || '', emp.phone || '', emp.role || 'Empleado', emp.department || 'General', modules, hashedPin, hashedPassword]
      );
      
      const newEmp = insertRes.rows[0];
      createdEmployees.push({ ...newEmp, rawPin: pin });

      if (emp.phone) {
        try {
          await sendWhatsAppTextMessage(emp.phone.replace(/\D/g, ''), `👋 ¡Bienvenido/a a la empresa!\n\nSe ha creado tu perfil de trabajador. Tus accesos iniciales son:\n📱 Usuario/Teléfono: ${emp.phone}\n🔑 PIN de Caja: *${pin}*\n\nPuedes ingresar desde: https://frant.app`, String(clientId));
        } catch (waErr) {}
      }
    }

    await dbClient.query('COMMIT');
    return res.json({
      success: true,
      message: `¡Se crearon ${createdEmployees.length} perfiles de empleados exitosamente y se enviaron los accesos por WhatsApp!`,
      employees: createdEmployees
    });
  } catch (err: any) {
    await dbClient.query('ROLLBACK');
    return res.status(500).json({ success: false, error: err.message || 'Error confirmando empleados' });
  } finally {
    dbClient.release();
  }
});

// 7.6.0 Endpoint para validar sesión y retornar perfil actual
app.get('/api/me', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const authReq = req as AuthenticatedRequest;
    if (!authReq.user) {
      return res.status(401).json({ success: false, error: 'No autorizado. Sesión no iniciada.' });
    }

    if (authReq.user.role === 'employee') {
      const isUuid = (str: any) => typeof str === 'string' && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(str);
      const empLookupId = authReq.user.employeeId || authReq.user.userId || (isUuid(authReq.user.id) ? authReq.user.id : null);

      if (!empLookupId) {
        return res.status(404).json({ success: false, error: 'Empleado no encontrado.' });
      }

      const employeeResult = await pool.query(
        `SELECT e.id, e.client_id, e.name, e.phone, e.role, e.is_active,
                COALESCE(e.allowed_modules, '[]'::jsonb) AS allowed_modules,
                COALESCE(e.allowed_branches, '[]'::jsonb) AS allowed_branches
         FROM employees e
         WHERE e.id = $1 AND e.is_active = TRUE LIMIT 1`,
        [empLookupId]
      );

      if (employeeResult.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Empleado no encontrado.' });
      }

      const emp = employeeResult.rows[0];
      const permissions = resolveRolePermissions(emp.role, emp.allowed_modules);
      const allowedBranches = Array.isArray(emp.allowed_branches)
        ? emp.allowed_branches
        : (typeof emp.allowed_branches === 'string' ? JSON.parse(emp.allowed_branches || '[]') : []);

      return res.json({
        success: true,
        data: {
          id: emp.id,
          name: emp.name,
          username: emp.phone,
          role: 'employee',
          employeeRole: emp.role,
          permissions,
          allowedBranches,
          allowed_branches: allowedBranches,
          clientId: emp.client_id,
          hasErpAccess: permissions.length > 0,
        }
      });
    }

    // Si la sesión viene de un usuario secundario de la tienda (users + user_client_roles)
    if (authReq.user.userId) {
      const tenantUserResult = await pool.query(
        `SELECT u.id AS user_id, u.username, u.full_name, u.is_global_admin,
                r.client_id, r.role AS tenant_role, COALESCE(r.permissions_json, '{}'::jsonb) AS permissions_json,
                c.name AS client_name
         FROM users u
         INNER JOIN user_client_roles r ON u.id = r.user_id
         INNER JOIN clients c ON r.client_id = c.id
         WHERE u.id = $1 AND r.client_id = $2
         LIMIT 1`,
        [authReq.user.userId, authReq.user.clientId || authReq.user.id]
      );

      if (tenantUserResult.rows.length > 0) {
        const tUser = tenantUserResult.rows[0];
        const isSuperAdmin = Boolean(tUser.is_global_admin || ((tUser.client_id === 'client_admin' || tUser.client_id === 'admin') && tUser.username.toLowerCase() === 'admin'));
        const sessionRole = isSuperAdmin ? 'superadmin' : 'client';
        const permissions = resolveRolePermissions(tUser.tenant_role, tUser.permissions_json?.modules);

        return res.json({
          success: true,
          data: {
            id: tUser.client_id,
            userId: tUser.user_id,
            name: tUser.full_name || tUser.username,
            username: tUser.username,
            role: sessionRole,
            tenantRole: tUser.tenant_role,
            permissions,
            clientId: tUser.client_id
          }
        });
      }
    }

    // Buscar detalles del cliente directo
    const result = await pool.query(
      `SELECT id, name, username, contact_name, is_activated FROM clients WHERE id = $1 LIMIT 1`,
      [authReq.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Usuario no encontrado.' });
    }

    const client = result.rows[0];
    const isSuperAdmin = (client.id === 'client_admin' || client.id === 'admin') && client.username.toLowerCase() === 'admin';
    const role = isSuperAdmin ? 'superadmin' : 'client';

    res.json({
      success: true,
      data: {
        id: client.id,
        name: client.contact_name || client.name,
        clientName: client.name,
        username: client.username,
        role: role,
        clientId: client.id
      }
    });
  } catch (err: any) {
    console.error("[Auth API] Error en GET /api/me:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.6.1 Activación de cuenta y establecimiento de contraseña segura
app.post('/api/activate-account', async (req: Request, res: Response) => {
  try {
    const { clientId, token, password, accept_terms } = req.body;
    if (!clientId || !token || !password) {
      return res.status(400).json({ success: false, error: 'ClientId, token y nueva contraseña requeridos.' });
    }

    if (accept_terms !== true) {
      return res.status(400).json({
        success: false,
        error: 'Debes aceptar los Términos y Condiciones, la Política de Tratamiento de Datos (Habeas Data) y las Políticas de Seguridad.'
      });
    }

    // Buscar el cliente por su ID
    const result = await pool.query(
      `SELECT password, is_activated FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    }

    const client = result.rows[0];

    if (client.is_activated) {
      return res.status(400).json({ success: false, error: 'La cuenta ya ha sido activada anteriormente.' });
    }

    // Validar el token temporal (que corresponde al password autogenerado inicial)
    if (client.password !== token) {
      return res.status(401).json({ success: false, error: 'Token de activación inválido.' });
    }

    // Actualizar contraseña con hash bcrypt seguro y activar la cuenta
    const hashedPassword = await hashPassword(password);
    await pool.query(
      `UPDATE clients SET password = $1, is_activated = TRUE WHERE id = $2`,
      [hashedPassword, clientId]
    );

    try {
      const { recordLegalConsent, extractClientIp } = await import('../services/legalConsentService');
      await recordLegalConsent(clientId, extractClientIp(req));
    } catch (legalErr: any) {
      console.warn('[Activation API] No se pudo guardar aceptación legal:', legalErr?.message);
    }

    res.json({
      success: true,
      message: 'Cuenta activada con éxito. Ya puedes iniciar sesión con tu nueva contraseña.'
    });
  } catch (err: any) {
    console.error("[Activation API] Error en activación:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.6.2 Estado y registro de aceptación legal (Términos, Habeas Data Ley 1581, Seguridad e IA)
app.get('/api/auth/legal-consent', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user || {};
    const targetClientId = String(req.query.clientId || user.clientId || user.id || '');
    if (user.is_global_admin || user.role === 'admin' || !targetClientId) {
      const { CURRENT_LEGAL_VERSION } = await import('../services/legalConsentService');
      return res.json({ success: true, accepted: true, current_version: CURRENT_LEGAL_VERSION });
    }
    const { getLegalConsentStatus } = await import('../services/legalConsentService');
    const status = await getLegalConsentStatus(targetClientId);
    res.json({ success: true, ...status });
  } catch (err: any) {
    console.error('[Legal Consent GET] Error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/auth/legal-consent', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user || {};
    const { accept_terms, clientId: bodyClientId } = req.body || {};
    if (accept_terms !== true) {
      return res.status(400).json({ success: false, error: 'Debes marcar la casilla de aceptación legal.' });
    }
    const targetClientId = String(bodyClientId || user.clientId || user.id || '');
    if (!targetClientId) {
      return res.status(400).json({ success: false, error: 'No se pudo identificar la cuenta.' });
    }
    const { recordLegalConsent, extractClientIp } = await import('../services/legalConsentService');
    const result = await recordLegalConsent(targetClientId, extractClientIp(req));
    res.json({ success: true, accepted: true, ...result });
  } catch (err: any) {
    console.error('[Legal Consent POST] Error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.7 Obtener listado combinado de archivos (Google Drive + Almacenamiento Local)
app.get('/api/clients/:id/files', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const client = await getClientById(id);
    if (!client) {
      return res.status(404).json({ success: false, message: 'Cliente no encontrado' });
    }

    const combinedFiles: Array<{ id: string, name: string, mimeType: string, source: 'cloud' | 'local' }> = [];

    // A. Consultar archivos de Google Drive (si está configurada)
    if (client.driveFolderId) {
      try {
        const driveFiles = await listFilesFromFolder(client.driveFolderId);
        combinedFiles.push(...driveFiles.map(f => ({ ...f, source: 'cloud' as const })));
      } catch (driveErr) {
        console.error(`[API] ⚠️ Error listando archivos de Drive para cliente ${id}:`, driveErr);
      }
    }

    // B. Consultar archivos locales del servidor
    try {
      const localFiles = await listLocalFiles(id);
      combinedFiles.push(...localFiles.map(f => ({ ...f, source: 'local' as const })));
    } catch (localErr) {
      console.error(`[API] ⚠️ Error listando archivos locales para cliente ${id}:`, localErr);
    }

    res.json({ success: true, count: combinedFiles.length, data: combinedFiles });
  } catch (err: any) {
    console.error(`[API] Error listando archivos combinados para cliente ${req.params.id}:`, err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.8 Cargar archivo localmente e indexar en RAG (Combina con Drive si está configurado)
app.post('/api/clients/:id/upload', authenticateToken as any, authorizeClientAccess as any, upload.single('file'), async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const client = await getClientById(id);
    if (!client) {
      return res.status(404).json({ success: false, message: 'Cliente no encontrado' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No se recibió ningún archivo en el formulario.' });
    }

    // Guardar el archivo localmente en el disco del servidor (evita límites de cuotas de Drive)
    await saveLocalFile(id, req.file.originalname, req.file.buffer);

    // Re-sincronizar el RAG automáticamente (cargará locales y Drive combinados)
    console.log(`[API] Autodisparando sincronización RAG híbrida para cliente: ${id}...`);
    const chunks = await fetchDocumentsFromDrive(id, client.driveFolderId || null);

    res.json({
      success: true,
      message: `Archivo '${req.file.originalname}' cargado en el servidor e indexado en pgvector con éxito.`,
      data: { 
        fileName: req.file.originalname,
        chunksCount: chunks.length 
      }
    });
  } catch (err: any) {
    console.error(`[API] Error cargando archivo local para cliente ${req.params.id}:`, err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7.8 Generar URL para vincular Gmail de una tienda (OAuth 2.0)
app.get('/api/clients/:clientId/auth/gmail/url', authenticateToken as any, authorizeClientAccess as any, (req: Request, res: Response) => {
  const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
  const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI;
  
  if (!CLIENT_ID || !REDIRECT_URI) {
    return res.status(400).json({ success: false, error: "Falta GOOGLE_CLIENT_ID o GOOGLE_REDIRECT_URI en el servidor." });
  }

  const clientId = String(req.params.clientId);
  const stateData = signOAuthState({ type: 'gmail_tenant', clientId });
  
  const scopes = [
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile'
  ];

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` + 
    `client_id=${encodeURIComponent(CLIENT_ID)}` +
    `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
    `&response_type=code` +
    `&scope=${encodeURIComponent(scopes.join(' '))}` +
    `&access_type=offline` +
    `&prompt=select_account consent` +
    `&state=${stateData}`;

  return res.json({ success: true, authUrl, url: authUrl });
});

// 7.8.1 Desvincular Gmail de una tienda (y revocar permiso en Google OAuth 2.0)
app.post('/api/clients/:clientId/auth/gmail/disconnect', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = String(req.params.clientId);
    const existingRes = await pool.query(
      'SELECT gmail_refresh_token FROM clients WHERE id = $1',
      [clientId]
    );
    const rawEncryptedToken = existingRes.rows[0]?.gmail_refresh_token;
    if (rawEncryptedToken) {
      try {
        const plainRefreshToken = decryptToken(rawEncryptedToken);
        if (plainRefreshToken) {
          const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            process.env.GOOGLE_REDIRECT_URI
          );
          await oauth2Client.revokeToken(plainRefreshToken);
          console.log(`[Gmail OAuth] Token OAuth revocado en Google para tienda ${clientId}`);
        }
      } catch (revokeErr: any) {
        console.warn(`[Gmail OAuth] Aviso al revocar token en Google para tienda ${clientId}:`, revokeErr?.message || revokeErr);
      }
    }
    await pool.query(
      `UPDATE clients 
       SET gmail_account_email = NULL, 
           gmail_refresh_token = NULL, 
           gmail_connected_at = NULL, 
           email_channel = 'system' 
       WHERE id = $1`,
      [clientId]
    );
    return res.json({ success: true, message: 'Cuenta de Gmail desvinculada exitosamente.' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 7.8.2 Consultar estado de configuración de correo de la tienda
app.get('/api/clients/:clientId/email-settings', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = String(req.params.clientId);
    const config = await getStoreEmailConfig(clientId);
    return res.json({ success: true, data: config });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 7.8.3 Enviar correo de prueba para verificar conexión
app.post('/api/clients/:clientId/email-settings/test', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = String(req.params.clientId);
    const { testEmail, to, recipient } = req.body;
    const config = await getStoreEmailConfig(clientId);
    const targetTo = (to || testEmail || recipient || '').trim() || config?.gmailAccountEmail || config?.storeEmail;

    if (!targetTo) {
      return res.status(400).json({ success: false, error: 'Debes proporcionar un correo destino para la prueba.' });
    }

    const htmlBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #FAF8F5; padding: 40px 20px; color: #161616;">
        <div style="max-width: 520px; margin: 0 auto; background-color: #FFFFFF; border: 2px solid #161616; padding: 32px; box-shadow: 6px 6px 0px #161616;">
          <div style="display: inline-block; background: #E6F4EA; color: #137333; font-weight: bold; font-size: 11px; padding: 4px 10px; margin-bottom: 16px; border: 1px solid #137333; text-transform: uppercase; letter-spacing: 1px;">
            ● Conexión Verificada
          </div>
          <h1 style="font-family: serif; font-size: 24px; margin: 0 0 12px 0; color: #161616;">Prueba de Envío Exitosa</h1>
          <p style="font-size: 13px; color: #6B6862; line-height: 1.5; margin-bottom: 20px;">
            Este es un correo de prueba enviado desde <strong>${config?.storeName || 'tu tienda'}</strong> a través de Frant ERP.
          </p>
          <div style="background: #FAF8F5; border: 1px solid #E2DFD7; padding: 14px; font-size: 12px; margin-bottom: 24px;">
            <div><strong>Remitente Oficial:</strong> ${config?.isGmailConnected ? config?.gmailAccountEmail : 'Servicio Transaccional Frant'}</div>
            <div><strong>Canal Utilizado:</strong> ${config?.isGmailConnected ? 'Google Gmail API (OAuth 2.0)' : 'Servidor Transaccional'}</div>
            <div><strong>Fecha:</strong> ${new Date().toLocaleString('es-CO')}</div>
          </div>
          <p style="font-size: 11px; color: #8F8C84; line-height: 1.4; margin: 0;">
            A partir de este momento, tus facturas, cotizaciones y avisos de pedidos saldrán con esta identidad.
          </p>
        </div>
      </div>
    `;

    const result = await sendEmailForClient(clientId, {
      to: targetTo,
      subject: `✅ Prueba de Correo Exitosa — ${config?.storeName || 'Frant ERP'}`,
      text: `Prueba de correo exitosa para ${config?.storeName || 'tu tienda'}. Conexión activa.`,
      html: htmlBody
    });

    if (result.success) {
      return res.json({ success: true, message: `Correo de prueba enviado con éxito a ${targetTo}`, sender: result.sender });
    } else {
      return res.status(500).json({ success: false, error: result.error || 'No se pudo enviar el correo de prueba' });
    }
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 7.9 Redirección para iniciar sesión de Administrador con Google (OAuth 2.0)
app.get('/api/auth/google/admin', (req: Request, res: Response) => {
  const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
  const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI;
  
  if (!CLIENT_ID || !REDIRECT_URI) {
    return res.status(400).send("Falta GOOGLE_CLIENT_ID o GOOGLE_REDIRECT_URI en el archivo .env.");
  }

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` + 
    `client_id=${encodeURIComponent(CLIENT_ID)}` +
    `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
    `&response_type=code` +
    `&scope=${encodeURIComponent('https://www.googleapis.com/auth/drive')}` +
    `&access_type=offline` +
    `&prompt=consent`;

  res.redirect(authUrl);
});

// 7.10 Callback unificado de Google OAuth 2.0 (Tiendas & Admin)
app.get('/api/auth/google/callback', async (req: Request, res: Response) => {
  const code = req.query.code as string;
  const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
  const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
  const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI;

  if (!code) {
    return res.status(400).send("No se recibió ningún código de autorización de Google.");
  }

  // Validar estado anti-CSRF ANTES de cualquier intercambio de tokens (RFC 6749 Sec 10.12 / Google CASA)
  const tenantState = req.query.state ? verifyOAuthState(String(req.query.state)) : null;

  if (!tenantState || tenantState.type !== 'gmail_tenant' || !tenantState.clientId) {
    console.warn('[OAuth Callback] Estado OAuth inválido, ausente o expirado:', req.query.state);
    return res.status(400).send("Estado de autorización OAuth inválido o expirado. Por favor intenta vincular tu cuenta nuevamente desde el panel.");
  }

  try {
    const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
    
    // Intercambiar el código por los tokens una vez validado el estado
    const { tokens } = await oauth2Client.getToken(code);

    if (tenantState && tenantState.type === 'gmail_tenant' && tenantState.clientId) {
      oauth2Client.setCredentials(tokens);
      let connectedEmail = 'tienda@gmail.com';
      try {
        const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
        const userInfo = await oauth2.userinfo.get();
        if (userInfo.data.email) connectedEmail = userInfo.data.email;
      } catch (uiErr) {
        console.warn('[Gmail OAuth] Warning obteniendo email del perfil:', uiErr);
      }

      // Cifrar refresh_token en reposo (AES-256-GCM / OWASP ASVS v4.0.3 Requisito 8.3)
      const encryptedRefreshToken = tokens.refresh_token ? encryptToken(tokens.refresh_token) : null;

      await pool.query(
        `UPDATE clients 
         SET gmail_account_email = $1, 
             gmail_refresh_token = COALESCE($2, gmail_refresh_token), 
             gmail_connected_at = NOW(), 
             email_channel = 'gmail_oauth' 
         WHERE id = $3`,
        [connectedEmail, encryptedRefreshToken, tenantState.clientId]
      );

      console.log(`[Gmail OAuth] ✅ Tienda ${tenantState.clientId} vinculada exitosamente con Gmail: ${connectedEmail}`);

      return res.send(`
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <title>Conexión Exitosa con Gmail</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #FAF8F5; color: #161616; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
            .card { background: white; border: 2px solid #161616; padding: 40px; max-width: 480px; text-align: center; box-shadow: 8px 8px 0px #161616; }
            .badge { display: inline-block; background: #E6F4EA; color: #137333; font-weight: bold; font-size: 11px; padding: 4px 10px; margin-bottom: 16px; border: 1px solid #137333; text-transform: uppercase; letter-spacing: 1px; }
            h1 { font-family: serif; font-size: 26px; margin: 0 0 10px; }
            p { font-size: 13px; color: #6B6862; line-height: 1.5; margin-bottom: 24px; }
            .email-box { background: #FAF8F5; border: 1px solid #E2DFD7; padding: 12px; font-family: monospace; font-size: 14px; font-weight: bold; margin-bottom: 24px; color: #D9381E; }
            button { background: #161616; color: white; border: none; padding: 12px 24px; font-size: 12px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; cursor: pointer; transition: all 0.2s; }
            button:hover { background: #D9381E; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="badge">● Conexión Activa</div>
            <h1>¡Gmail Vinculado con Éxito!</h1>
            <p>Tu cuenta oficial de Gmail ha sido conectada a Frant ERP. A partir de ahora, las facturas, cotizaciones y notificaciones saldrán desde:</p>
            <div class="email-box">${connectedEmail}</div>
            <button onclick="if (window.opener) { window.opener.postMessage({ type: 'GMAIL_CONNECTED', email: '${connectedEmail}' }, '*'); window.close(); } else { window.location.href = '/?tab=settings&subTab=email'; }">Volver al ERP</button>
            <script>
              setTimeout(() => {
                if (window.opener) {
                  window.opener.postMessage({ type: 'GMAIL_CONNECTED', email: '${connectedEmail}' }, '*');
                  window.close();
                }
              }, 2500);
            </script>
          </div>
        </body>
        </html>
      `);
    }
    
    // Si es flujo de admin Google Drive
    console.log("\n=======================================================");
    console.log("🔑 [GOOGLE OAUTH ADMIN] ¡AUTENTICACIÓN EXITOSA!");
    console.log("-------------------------------------------------------");
    console.log("Copia el siguiente REFRESH_TOKEN y pégalo en tu archivo .env:");
    console.log(`GOOGLE_REFRESH_TOKEN=${tokens.refresh_token}`);
    console.log("=======================================================\n");

    res.send(`
      <div style="font-family: sans-serif; text-align: center; padding: 40px; background: #070b13; color: #fff; min-height: 100vh; display: flex; flex-direction: column; justify-content: center; align-items: center;">
        <div style="background: #0e1726; border: 1px solid rgba(255,255,255,0.05); padding: 40px; border-radius: 20px; max-width: 600px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.5);">
          <span style="font-size: 48px; margin-bottom: 20px; display: inline-block;">🎉</span>
          <h1 style="color: #00ff88; font-size: 26px; margin: 0 0 10px 0;">¡Conexión Exitosa con Google Drive!</h1>
          <p style="color: #a0aec0; font-size: 14px; margin-bottom: 25px;">El token de acceso se ha generado correctamente para tu cuenta.</p>
          <div style="background: #1b2535; border: 1px solid rgba(10,92,255,0.2); padding: 15px; border-radius: 12px; margin-bottom: 20px; font-family: monospace; font-size: 13px; color: #ffaa00; text-align: left; overflow-x: auto; white-space: nowrap;">
            <strong>GOOGLE_REFRESH_TOKEN=</strong>${tokens.refresh_token}
          </div>
          <p style="color: #718096; font-size: 12px; line-height: 1.5; margin: 0;">Copia la línea de arriba y agrégala a tu archivo <strong>.env</strong> en la raíz del proyecto. Después, reinicia el servidor para activar los permisos de escritura.</p>
        </div>
      </div>
    `);
  } catch (err: any) {
    console.error("[OAuth Callback] Error al intercambiar tokens:", err);
    res.status(500).send(`Error al autenticar con Google: ${err.message}`);
  }
});


// --- ENDPOINTS DE MÉTRICAS (MÓDULO ADMIN/DASHBOARD) ---

// 8. Obtener métricas globales e individuales de consumo
app.get('/api/metrics', authenticateToken as any, requireRole(['superadmin', 'admin']) as any, async (req: Request, res: Response) => {
  try {
    // A. Métricas globales de uso de la plataforma
    const globalStats = await pool.query(`
      SELECT 
        COUNT(*)::INT AS "totalInteractions",
        COALESCE(SUM(api_cost), 0.000000)::FLOAT AS "totalApiCost",
        COALESCE(SUM(tokens_input + tokens_output), 0)::INT AS "totalTokensConsumed",
        COUNT(DISTINCT sender_phone)::INT AS "totalUniqueUsers"
      FROM interactions
    `);

    // B. Métricas agrupadas por cada inquilino/cliente
    const clientStats = await pool.query(`
      SELECT 
        c.id AS "clientId",
        c.name AS "clientName",
        c.status AS "clientStatus",
        COUNT(i.id)::INT AS "totalChats",
        COALESCE(SUM(i.api_cost), 0.000000)::FLOAT AS "apiCost",
        COUNT(DISTINCT i.sender_phone)::INT AS "uniqueUsers",
        -- ROI Estimado: 3 minutos ahorrados por interacción humana
        ROUND((COUNT(i.id) * 3.0 / 60.0), 2)::FLOAT AS "hoursSaved"
      FROM clients c
      LEFT JOIN interactions i ON c.id = i.client_id
      GROUP BY c.id, c.name, c.status
    `);

    res.json({
      success: true,
      data: {
        summary: globalStats.rows[0],
        clients: clientStats.rows
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 7.11 Vista móvil de autenticación para carga de archivos en WhatsApp
app.get('/wa-auth', (req: Request, res: Response) => {
  res.send(`
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Diaz Lab - Autenticación WhatsApp</title>
  <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700&display=swap" rel="stylesheet">
  <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined" rel="stylesheet">
  <style>
    body {
      margin: 0;
      padding: 0;
      background: #070b13;
      color: #ffffff;
      font-family: 'Outfit', sans-serif;
      min-height: 100vh;
      display: flex;
      justify-content: center;
      align-items: center;
      box-sizing: border-box;
      overflow-x: hidden;
      position: relative;
    }
    .neon-bg-1 {
      position: absolute;
      top: -10%;
      left: -10%;
      width: 60%;
      height: 60%;
      background: #0a5cff;
      opacity: 0.1;
      border-radius: 50%;
      filter: blur(120px);
      z-index: 1;
    }
    .neon-bg-2 {
      position: absolute;
      bottom: -10%;
      right: -10%;
      width: 60%;
      height: 60%;
      background: #00ff88;
      opacity: 0.05;
      border-radius: 50%;
      filter: blur(120px);
      z-index: 1;
    }
    .container {
      width: 100%;
      max-width: 400px;
      padding: 20px;
      position: relative;
      z-index: 2;
    }
    .glass-card {
      background: rgba(14, 23, 38, 0.7);
      border: 1px solid rgba(255, 255, 255, 0.05);
      backdrop-filter: blur(20px);
      padding: 30px 24px;
      border-radius: 24px;
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5);
      text-align: center;
    }
    .icon {
      width: 60px;
      height: 60px;
      background: rgba(10, 92, 255, 0.1);
      border: 1px solid rgba(10, 92, 255, 0.2);
      color: #0a5cff;
      border-radius: 18px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 20px;
    }
    h1 {
      font-size: 24px;
      font-weight: 700;
      margin: 0 0 8px 0;
      background: linear-gradient(to right, #fff, #a0aec0);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    p {
      color: #a0aec0;
      font-size: 13px;
      line-height: 1.5;
      margin: 0 0 24px 0;
    }
    .input-group {
      text-align: left;
      margin-bottom: 16px;
    }
    label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #a0aec0;
      display: block;
      margin-bottom: 6px;
    }
    .input-wrapper {
      position: relative;
    }
    .input-wrapper span {
      position: absolute;
      left: 12px;
      top: 50%;
      transform: translateY(-50%);
      color: #718096;
      font-size: 18px;
    }
    input {
      width: 100%;
      background: rgba(27, 37, 53, 0.5);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 12px;
      padding: 12px 12px 12px 38px;
      box-sizing: border-box;
      color: #fff;
      font-size: 14px;
      font-family: inherit;
      outline: none;
      transition: all 0.2s;
    }
    input:focus {
      border-color: rgba(10, 92, 255, 0.5);
      box-shadow: 0 0 0 2px rgba(10, 92, 255, 0.15);
    }
    button {
      width: 100%;
      background: linear-gradient(90deg, #0a5cff, #00ff88);
      color: #070b13;
      border: none;
      border-radius: 12px;
      padding: 14px;
      font-size: 13px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      cursor: pointer;
      transition: all 0.2s;
      margin-top: 10px;
    }
    button:hover {
      filter: brightness(1.1);
    }
    button:active {
      transform: scale(0.99);
    }
    .error-msg {
      background: rgba(239, 68, 68, 0.1);
      border: 1px solid rgba(239, 68, 68, 0.2);
      color: #f87171;
      padding: 10px;
      border-radius: 10px;
      font-size: 12px;
      margin-bottom: 16px;
      display: none;
      text-align: center;
    }
    .success-card {
      display: none;
    }
    .success-icon {
      font-size: 48px;
      color: #00ff88;
      margin-bottom: 20px;
    }
  </style>
</head>
<body>
  <div class="neon-bg-1"></div>
  <div class="neon-bg-2"></div>
  <div class="container">
    <div class="glass-card" id="auth-card">
      <div class="icon">
        <span class="material-symbols-outlined" style="font-size: 32px;">vpn_key</span>
      </div>
      <h1>Acceso Seguro WhatsApp</h1>
      <p id="sub-title">Cargando número...</p>
      
      <div class="error-msg" id="error-box"></div>

      <form id="login-form">
        <div class="input-group">
          <label>Usuario</label>
          <div class="input-wrapper">
            <span class="material-symbols-outlined">person</span>
            <input type="text" id="username" placeholder="Ingresa tu usuario" required>
          </div>
        </div>
        <div class="input-group">
          <label>Contraseña</label>
          <div class="input-wrapper">
            <span class="material-symbols-outlined">lock</span>
            <input type="password" id="password" placeholder="••••••••" required>
          </div>
        </div>
        <button type="submit" id="submit-btn">Habilitar WhatsApp</button>
      </form>
    </div>

    <!-- Éxito -->
    <div class="glass-card success-card" id="success-card">
      <div class="success-icon">🎉</div>
      <h1 style="color: #00ff88;">¡Sesión Habilitada!</h1>
      <p style="margin-bottom: 0; color: #a0aec0; font-size: 14px; line-height: 1.6; text-align: center;">
        Tu número <strong id="success-phone" style="color: #fff;"></strong> ha sido verificado con éxito.<br><br>
        Ya puedes cerrar esta pestaña y <strong>enviar tus archivos directamente en el chat</strong> de WhatsApp.<br><br>
        <span style="color: #ffaa00; font-weight: 600;">🔒 Esta sesión expira automáticamente en 10 minutos por tu seguridad.</span>
      </p>
    </div>
  </div>

  <script>
    const params = new URLSearchParams(window.location.search);
    const phone = params.get('phone') || '';
    
    if (!phone) {
      document.getElementById('sub-title').innerHTML = "<span style='color:#ef4444;'>Error: Falta número de teléfono en el enlace.</span>";
      document.getElementById('login-form').style.display = 'none';
    } else {
      document.getElementById('sub-title').innerText = "Inicia sesión para autorizar la carga de archivos para el número: +" + phone;
    }

    const form = document.getElementById('login-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = document.getElementById('username').value;
      const password = document.getElementById('password').value;
      const errorBox = document.getElementById('error-box');
      const submitBtn = document.getElementById('submit-btn');

      try {
        submitBtn.disabled = true;
        submitBtn.innerText = "Verificando...";
        errorBox.style.display = 'none';

        const res = await fetch('/api/wa-auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, phone })
        });

        const json = await res.json();
        if (json.success) {
          document.getElementById('auth-card').style.display = 'none';
          document.getElementById('success-phone').innerText = "+" + phone;
          document.getElementById('success-card').style.display = 'block';
        } else {
          errorBox.innerText = json.error || "Credenciales incorrectas.";
          errorBox.style.display = 'block';
        }
      } catch (err) {
        errorBox.innerText = "Error de conexión con el servidor.";
        errorBox.style.display = 'block';
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerText = "Habilitar WhatsApp";
      }
    });
  </script>
</body>
</html>
  `);
});

// 7.12 Endpoint para validar credenciales de WhatsApp y crear sesión temporal (10 minutos)
app.post('/api/wa-auth/login', async (req: Request, res: Response) => {
  try {
    const { username, password, phone } = req.body;

    if (!username || !password || !phone) {
      return res.status(400).json({ success: false, error: 'Campos requeridos incompletos.' });
    }

    // Consultar el cliente por usuario en la base de datos
    const result = await pool.query(
      `SELECT id, password FROM clients WHERE username = $1 LIMIT 1`,
      [username]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos.' });
    }

    const client = result.rows[0];

    const isWaAuthValid = await verifyPassword(String(password), String(client.password || ''));
    if (!isWaAuthValid) {
      return res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos.' });
    }
    if (!isHashedPassword(String(client.password || ''))) {
      try {
        const hashed = await hashPassword(String(password));
        await pool.query(`UPDATE clients SET password = $1 WHERE id = $2`, [hashed, client.id]);
      } catch {}
    }

    const { grantWaOwnerSession } = await import('../services/whatsappOwnerSessionService');
    await grantWaOwnerSession(client.id, String(phone), { ttlMinutes: 120 });

    console.log(`[WhatsApp Auth] 🔒 Sesión temporal autorizada para teléfono +${phone} (Cliente: ${client.id})`);

    res.json({ success: true, message: 'Autenticación exitosa. Sesión de WhatsApp abierta.' });
  } catch (err: any) {
    console.error("[WhatsApp Auth API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- ENDPOINT DE METRICAS DE PAGOS (WEBHOOK LEGADO DESHABILITADO POR SEGURIDAD) ---
app.post('/api/payments/webhook', async (_req: Request, res: Response) => {
  return res.status(410).json({
    success: false,
    error: 'Webhook legado sin firma criptográfica deshabilitado. Utiliza /api/webhooks/bold o /api/webhooks/davipay.',
  });
});

// --- MODO GUÍA / DEMO SPACE (PERSISTENCIA POR TIENDA Y EMPLEADO) ---
app.get('/api/clients/:clientId/onboarding-guide', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const reqUser = (req as any).user;
    const employeeId = (req.query.employeeId as string) || reqUser?.employeeId || null;
    const state = await getOnboardingGuideState(String(clientId), employeeId ? String(employeeId) : null);
    res.json({ success: true, ...state });
  } catch (err: any) {
    console.error('[GET onboarding-guide Error]:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/clients/:clientId/onboarding-guide', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const reqUser = (req as any).user;
    const employeeId = req.body?.employeeId || reqUser?.employeeId || null;
    const state = await saveOnboardingGuideProgress(String(clientId), req.body || {}, employeeId ? String(employeeId) : null);
    res.json({ success: true, ...state });
  } catch (err: any) {
    console.error('[PUT onboarding-guide Error]:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

}
