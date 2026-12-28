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
import { requireAnyPlanFeature } from '../middlewares/planFeatureMiddleware';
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
import { resolveRolePermissions, isAccountantRole, isSuperAdminUser, isFinanceWriteRole } from '../config/rolePermissions';
import { getEffectiveTenantPlan } from '../services/subscriptionService';
import { runAutoFixAgent } from '../agents/autoFixAgent';
import { getPublicCatalog, createCatalogOrder } from '../services/catalogService';
import { SupportAiService } from '../services/supportAiService';
import { getPrivacyPolicyHTML } from '../services/privacyPolicy';
import { getTermsOfServiceHTML } from '../services/termsOfService';
import { MetaWhatsAppService } from '../services/metaWhatsAppService';
import { authRateLimiter, seedRateLimiter } from '../middlewares/rateLimiter';
import {
  calculateEmployeeColombiaPayroll,
  resolvePayrollIssuerGroup,
  preliquidateMonthlyPayrollRun,
  closeAndPostPayrollRun,
  transmitPendingPayrollRunItems,
  transmitPayrollAdjustmentNote,
} from '../services/payrollColombiaService';
import { recordPayrollPaymentEntry } from '../services/accountingAutomationService';

export function registerHrAndEmployeesRoutes(app: Express) {
// --- SAAS ERP: CRUD DE ROLES DE EMPLEADOS ---
app.get('/api/clients/:clientId/employee-roles', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;

    let result = await pool.query(
      `SELECT id, name, created_at FROM employee_roles WHERE client_id = $1 ORDER BY name ASC`,
      [clientId]
    );

    const defaultRoles = [
      'admin', 'vendedor', 'optometra', 'laboratorio', 'recepcion', 'contabilidad', 
      'auxiliar_contable', 'cajero', 'almacenista', 'logistica', 'domiciliario', 'gerente'
    ];
    if (result.rows.length === 0) {
      for (const role of defaultRoles) {
        await pool.query(
          `INSERT INTO employee_roles (client_id, name) VALUES ($1, $2) ON CONFLICT (client_id, name) DO NOTHING`,
          [clientId, role]
        );
      }
      result = await pool.query(
        `SELECT id, name, created_at FROM employee_roles WHERE client_id = $1 ORDER BY name ASC`,
        [clientId]
      );
    }

    res.json({ success: true, roles: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/employee-roles', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { name } = req.body;
    if (!name) return res.status(400).json({ success: false, error: 'Nombre de rol requerido.' });

    const result = await pool.query(
      `INSERT INTO employee_roles (client_id, name) VALUES ($1, $2) RETURNING id, name, created_at`,
      [clientId, name.trim().toLowerCase()]
    );
    res.json({ success: true, role: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/clients/:clientId/employee-roles/:roleId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, roleId } = req.params;
    await pool.query(`DELETE FROM employee_roles WHERE id = $1 AND client_id = $2`, [roleId, clientId]);
    res.json({ success: true, message: 'Rol eliminado con éxito.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: USUARIOS DEL NEGOCIO Y PERMISOS POR MÓDULO ---
app.get('/api/clients/:clientId/tenant-users', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;

    // Sincronizar automáticamente el dueño del cliente en users y user_client_roles si no existe
    const clientRes = await pool.query(
      `SELECT id, name, username, password, email, contact_name FROM clients WHERE id = $1 OR id = (SELECT parent_client_id FROM clients WHERE id = $1) LIMIT 1`,
      [clientId]
    );

    if (clientRes.rows.length > 0) {
      const mainClient = clientRes.rows[0];
      if (mainClient.username && String(mainClient.username).trim() !== '') {
        const cleanUser = mainClient.username.trim().toLowerCase();
        const cleanName = mainClient.contact_name || mainClient.name || cleanUser;
        const cleanPass = mainClient.password || null;

        const userUpsert = await pool.query(
          `INSERT INTO users (username, password_hash, full_name, email, is_global_admin)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (username) DO UPDATE SET
             password_hash = COALESCE(users.password_hash, EXCLUDED.password_hash),
             full_name = COALESCE(users.full_name, EXCLUDED.full_name),
             email = COALESCE(users.email, EXCLUDED.email)
           RETURNING id`,
          [cleanUser, cleanPass, cleanName, mainClient.email || null, cleanUser === 'admin']
        );

        if (userUpsert.rows.length > 0) {
          const uId = userUpsert.rows[0].id;
          const allModules = ["inventory","billing","cartera","crm","employees","appointments","formulas","lab","domicilios","campaigns","marketing","suppliers","purchase_orders","settings"];
          await pool.query(
            `INSERT INTO user_client_roles (user_id, client_id, role, permissions_json)
             VALUES ($1, $2, 'admin_tenant', $3::jsonb)
             ON CONFLICT (user_id, client_id, role) DO NOTHING`,
            [uId, clientId, JSON.stringify({ modules: allModules })]
          );
        }
      }
    }

    // Sincronizar y replicar administradores del negocio matriz a la sede si aún no existen
    try {
      await pool.query(
        `INSERT INTO user_client_roles (user_id, client_id, role, permissions_json)
         SELECT ucr.user_id, $1, ucr.role, ucr.permissions_json
         FROM user_client_roles ucr
         JOIN clients c ON c.id = $1
         WHERE c.parent_client_id IS NOT NULL 
           AND ucr.client_id = c.parent_client_id
           AND ucr.role IN ('admin', 'admin_tenant', 'gerente')
         ON CONFLICT (user_id, client_id, role) DO NOTHING`,
        [clientId]
      );
    } catch (syncErr) {
      console.warn('[Tenant Users Sync] Warning:', syncErr);
    }

    const result = await pool.query(
      `SELECT u.id AS id, u.username, u.full_name, u.email, u.phone, 
              COALESCE(u.country, 'Colombia') AS country, 
              COALESCE(u.country_code, '57') AS country_code, 
              u.created_at,
              r.id AS role_id, r.role,
              COALESCE(r.permissions_json, '{}'::jsonb) AS permissions_json
       FROM user_client_roles r
       INNER JOIN users u ON u.id = r.user_id
       WHERE r.client_id = $1
          OR (
            r.client_id = (SELECT parent_client_id FROM clients WHERE id = $1 AND parent_client_id IS NOT NULL)
            AND r.role IN ('admin', 'admin_tenant', 'gerente')
          )
       ORDER BY u.full_name ASC, u.username ASC`,
      [clientId]
    );

    const users = result.rows.map((row: any) => ({
      id: row.id,
      username: row.username,
      full_name: row.full_name,
      email: row.email,
      phone: row.phone || '',
      country: row.country || 'Colombia',
      country_code: row.country_code || '57',
      role: row.role,
      permissions: Array.isArray(row.permissions_json?.modules) ? row.permissions_json.modules : [],
      created_at: row.created_at
    }));

    res.json({ success: true, users });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/tenant-users', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { username, password, full_name, email, phone, country, country_code, role, permissions = [] } = req.body;

    if (!username || !String(username).trim()) {
      return res.status(400).json({ success: false, error: 'El usuario del negocio es requerido.' });
    }

    const cleanUsername = String(username).trim().toLowerCase();
    const cleanFullName = String(full_name || '').trim() || cleanUsername;
    const cleanEmail = String(email || '').trim();
    const cleanCountry = String(country || 'Colombia').trim();
    const cleanCountryCode = String(country_code || (cleanCountry.toLowerCase() === 'colombia' ? '57' : (COUNTRY_PREFIX_MAP[cleanCountry.toLowerCase()] || '57'))).replace('+', '').trim();

    // Limpiar el teléfono de caracteres no numéricos y remover el indicativo para guardarlo limpio
    let cleanPhone = phone ? String(phone).replace(/\D/g, '') : null;
    if (cleanPhone && cleanPhone.startsWith(cleanCountryCode) && cleanPhone.length > 10) {
      cleanPhone = cleanPhone.slice(cleanCountryCode.length);
    }

    const cleanRole = String(role || 'admin_tenant').trim();
    const isAcct = isAccountantRole(cleanRole);
    const cleanPermissions = resolveRolePermissions(
      cleanRole,
      Array.isArray(permissions) ? permissions.map((item: any) => String(item).trim()).filter(Boolean) : []
    );

    // Control de cupos reales por plan (3 usuarios operativos + 1 Contador Gratis en Esencial; ilimitados en Crecimiento+)
    const planState = await getEffectiveTenantPlan(String(clientId), {
      isSuperAdminViewer: isSuperAdminUser(req.user),
    });
    const existingTargetRes = await pool.query(
      `SELECT u.id, r.role
       FROM users u
       JOIN user_client_roles r ON r.user_id = u.id
       WHERE LOWER(u.username) = $1
         AND r.client_id IN (SELECT id FROM clients WHERE id = $2 OR parent_client_id = $2)
       LIMIT 1`,
      [cleanUsername, planState.rootClientId]
    );
    const isNewSlotForTenant = existingTargetRes.rows.length === 0;

    if (isNewSlotForTenant) {
      if (isAcct) {
        if (planState.limits.currentAccountants >= planState.limits.freeAccountantsIncluded) {
          return res.status(403).json({
            success: false,
            planUpgradeRequired: false,
            error: `Tu plan incluye ${planState.limits.freeAccountantsIncluded} Contador Gratis y ya está asignado.`,
          });
        }
      } else if (
        planState.limits.maxOperationalUsers !== null &&
        planState.limits.currentOperationalUsers >= planState.limits.maxOperationalUsers
      ) {
        return res.status(403).json({
          success: false,
          planUpgradeRequired: true,
          error: `Alcanzaste el límite de ${planState.limits.maxOperationalUsers} usuarios operativos ERP de tu ${planState.planName}. Actualiza a Crecimiento para usuarios ilimitados.`,
        });
      }
    }

    let passwordHash = null;
    if (password && String(password).trim()) {
      passwordHash = isHashedPassword(password) ? password : await hashPassword(password);
    }

    const userResult = await pool.query(
      `INSERT INTO users (username, password_hash, full_name, email, phone, country, country_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (username) DO UPDATE SET
         password_hash = COALESCE(EXCLUDED.password_hash, users.password_hash),
         full_name = EXCLUDED.full_name,
         email = EXCLUDED.email,
         phone = COALESCE(EXCLUDED.phone, users.phone),
         country = COALESCE(EXCLUDED.country, users.country),
         country_code = COALESCE(EXCLUDED.country_code, users.country_code)
       RETURNING id, username, full_name, email, phone, country, country_code`,
      [cleanUsername, passwordHash, cleanFullName, cleanEmail || null, cleanPhone || null, cleanCountry, cleanCountryCode]
    );

    const user = userResult.rows[0];

    const roleResult = await pool.query(
      `INSERT INTO user_client_roles (user_id, client_id, role, permissions_json)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (user_id, client_id, role)
       DO UPDATE SET permissions_json = EXCLUDED.permissions_json
       RETURNING *`,
      [user.id, clientId, cleanRole, JSON.stringify({ modules: cleanPermissions })]
    );

    // Si el rol es administrativo, sincronizarlo automáticamente a todas las sedes del negocio
    if (cleanRole === 'admin' || cleanRole === 'admin_tenant' || cleanRole === 'gerente') {
      try {
        await pool.query(
          `INSERT INTO user_client_roles (user_id, client_id, role, permissions_json)
           SELECT $1, c.id, $3, $4::jsonb
           FROM clients c
           WHERE (c.parent_client_id = $2 OR (c.parent_client_id = (SELECT parent_client_id FROM clients WHERE id = $2 AND parent_client_id IS NOT NULL)) OR c.id = (SELECT parent_client_id FROM clients WHERE id = $2 AND parent_client_id IS NOT NULL))
             AND c.id != $2
           ON CONFLICT (user_id, client_id, role)
           DO UPDATE SET permissions_json = EXCLUDED.permissions_json`,
          [user.id, clientId, cleanRole, JSON.stringify({ modules: cleanPermissions })]
        );
      } catch (syncErr) {
        console.warn('[Tenant Users] Warning sincronizando admin a sedes:', syncErr);
      }
    }

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone || cleanPhone || '',
        country: user.country || cleanCountry,
        country_code: user.country_code || cleanCountryCode,
        role: roleResult.rows[0]?.role || cleanRole,
        permissions: cleanPermissions,
        created_at: new Date().toISOString()
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/clients/:clientId/tenant-users/:userId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, userId } = req.params;
    const { username, password, full_name, email, phone, country, country_code, role, permissions = [] } = req.body;

    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanFullName = String(full_name || '').trim();
    const cleanEmail = String(email || '').trim();
    const cleanCountry = String(country || 'Colombia').trim();
    const cleanCountryCode = String(country_code || (cleanCountry.toLowerCase() === 'colombia' ? '57' : (COUNTRY_PREFIX_MAP[cleanCountry.toLowerCase()] || '57'))).replace('+', '').trim();

    // Limpiar el teléfono de caracteres no numéricos y remover el indicativo para guardarlo limpio
    let cleanPhone = phone ? String(phone).replace(/\D/g, '') : null;
    if (cleanPhone && cleanPhone.startsWith(cleanCountryCode) && cleanPhone.length > 10) {
      cleanPhone = cleanPhone.slice(cleanCountryCode.length);
    }

    const cleanRole = String(role || 'admin_tenant').trim();
    const isAcct = isAccountantRole(cleanRole);
    const cleanPermissions = resolveRolePermissions(
      cleanRole,
      Array.isArray(permissions) ? permissions.map((item: any) => String(item).trim()).filter(Boolean) : []
    );

    // Control de cupos reales por plan (3 usuarios operativos + 1 Contador Gratis en Esencial; ilimitados en Crecimiento+)
    const planState = await getEffectiveTenantPlan(String(clientId), {
      isSuperAdminViewer: isSuperAdminUser(req.user),
    });
    const existingTargetRes = await pool.query(
      `SELECT u.id, r.role
       FROM users u
       JOIN user_client_roles r ON r.user_id = u.id
       WHERE LOWER(u.username) = $1
         AND r.client_id IN (SELECT id FROM clients WHERE id = $2 OR parent_client_id = $2)
       LIMIT 1`,
      [cleanUsername, planState.rootClientId]
    );
    const isNewSlotForTenant = existingTargetRes.rows.length === 0;

    if (isNewSlotForTenant) {
      if (isAcct) {
        if (planState.limits.currentAccountants >= planState.limits.freeAccountantsIncluded) {
          return res.status(403).json({
            success: false,
            planUpgradeRequired: false,
            error: `Tu plan incluye ${planState.limits.freeAccountantsIncluded} Contador Gratis y ya está asignado.`,
          });
        }
      } else if (
        planState.limits.maxOperationalUsers !== null &&
        planState.limits.currentOperationalUsers >= planState.limits.maxOperationalUsers
      ) {
        return res.status(403).json({
          success: false,
          planUpgradeRequired: true,
          error: `Alcanzaste el límite de ${planState.limits.maxOperationalUsers} usuarios operativos ERP de tu ${planState.planName}. Actualiza a Crecimiento para usuarios ilimitados.`,
        });
      }
    }

    if (!cleanUsername) {
      return res.status(400).json({ success: false, error: 'El usuario del negocio es requerido.' });
    }

    let passwordHash = null;
    if (password && String(password).trim()) {
      passwordHash = isHashedPassword(password) ? password : await hashPassword(password);
    }

    let userUpdate;
    if (passwordHash) {
      userUpdate = await pool.query(
        `UPDATE users
         SET username = $1, password_hash = $2, full_name = $3, email = $4, phone = $5, country = $6, country_code = $7
         WHERE id = $8
         RETURNING id, username, full_name, email, phone, country, country_code`,
        [cleanUsername, passwordHash, cleanFullName || cleanUsername, cleanEmail || null, cleanPhone || null, cleanCountry, cleanCountryCode, userId]
      );
    } else {
      userUpdate = await pool.query(
        `UPDATE users
         SET username = $1, full_name = $2, email = $3, phone = $4, country = $5, country_code = $6
         WHERE id = $7
         RETURNING id, username, full_name, email, phone, country, country_code`,
        [cleanUsername, cleanFullName || cleanUsername, cleanEmail || null, cleanPhone || null, cleanCountry, cleanCountryCode, userId]
      );
    }

    if (userUpdate.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Usuario del negocio no encontrado.' });
    }

    // Sincronizar teléfono con empleado vinculado si existe
    if (cleanPhone) {
      try {
        await pool.query(`UPDATE employees SET phone = $1 WHERE user_id = $2`, [cleanPhone, userId]);
      } catch (empSyncErr) {}
    }

    await pool.query(
      `DELETE FROM user_client_roles WHERE user_id = $1 AND client_id = $2`,
      [userId, clientId]
    );

    const result = await pool.query(
      `INSERT INTO user_client_roles (user_id, client_id, role, permissions_json)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (user_id, client_id, role)
       DO UPDATE SET permissions_json = EXCLUDED.permissions_json
       RETURNING *`,
      [userId, clientId, cleanRole, JSON.stringify({ modules: cleanPermissions })]
    );

    res.json({
      success: true,
      user: {
        id: userId,
        username: userUpdate.rows[0].username,
        full_name: userUpdate.rows[0].full_name,
        email: userUpdate.rows[0].email,
        phone: userUpdate.rows[0].phone || cleanPhone,
        role: result.rows[0]?.role || cleanRole,
        permissions: cleanPermissions
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/clients/:clientId/tenant-users/:userId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, userId } = req.params;
    const result = await pool.query(
      `DELETE FROM user_client_roles WHERE user_id = $1 AND client_id = $2 RETURNING *`,
      [userId, clientId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'No se encontró acceso del usuario para este negocio.' });
    }

    res.json({ success: true, message: 'Acceso del usuario eliminado del negocio.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: CRUD DE DEPARTAMENTOS ---
app.get('/api/clients/:clientId/departments', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    let result = await pool.query(
      `SELECT id, name, created_at FROM business_departments WHERE client_id = $1 ORDER BY name ASC`,
      [clientId]
    );
    
    if (result.rows.length === 0) {
      const clientRes = await pool.query(`SELECT category FROM clients WHERE id = $1`, [clientId]);
      const category = (clientRes.rows[0]?.category || '').toLowerCase();
      const isRestaurant = category.includes('restauran') || category.includes('gastro');

      const defaultDepts = isRestaurant 
        ? ['Cocina & KDS', 'Salón / Servicio (Meseros)', 'Bar & Bebidas', 'Caja & Administración', 'Logística & Domicilios']
        : ['RRHH', 'Contabilidad', 'Recepción', 'Ventas', 'Logística'];

      for (const dept of defaultDepts) {
        await pool.query(
          `INSERT INTO business_departments (client_id, name) VALUES ($1, $2)`,
          [clientId, dept]
        );
      }
      result = await pool.query(
        `SELECT id, name, created_at FROM business_departments WHERE client_id = $1 ORDER BY name ASC`,
        [clientId]
      );
    }
    
    res.json({ success: true, departments: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/departments', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { name } = req.body;
    if (!name) {
      return res.status(400).json({ success: false, error: 'Nombre es requerido.' });
    }
    const result = await pool.query(
      `INSERT INTO business_departments (client_id, name) VALUES ($1, $2) RETURNING *`,
      [clientId, name]
    );
    res.json({ success: true, department: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/clients/:clientId/departments/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, id } = req.params;
    await pool.query(`DELETE FROM business_departments WHERE id = $1 AND client_id = $2`, [id, clientId]);
    res.json({ success: true, message: 'Departamento eliminado.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: CRUD DE EMPLEADOS ---
app.get('/api/clients/:clientId/employees', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    
    // Obtener días disfrutados y aprobados de vacaciones para todos los empleados de este cliente inquilino
    const enjoyedRes = await pool.query(
      `SELECT employee_id, COALESCE(SUM(end_date - start_date + 1), 0) as enjoyed_days 
       FROM hr_documents 
       WHERE client_id = $1 AND doc_type = 'vacaciones' AND status = 'approved' AND start_date IS NOT NULL AND end_date IS NOT NULL
       GROUP BY employee_id`,
      [clientId]
    );
    const enjoyedMap = new Map(enjoyedRes.rows.map(r => [r.employee_id, parseInt(r.enjoyed_days)]));

    let result = await pool.query(
      `SELECT e.id, e.name, e.last_name, e.phone, e.role, e.department_id, d.name as department_name, '' AS pin, e.employee_code,
              COALESCE(e.allowed_modules, '[]'::jsonb) AS allowed_modules, COALESCE(e.allowed_branches, '[]'::jsonb) AS allowed_branches, e.is_active, e.created_at,
              e.hire_date, e.basic_salary, e.payment_type, e.pay_period, e.cutoff_day_1, e.cutoff_day_2, e.pay_day_1, e.pay_day_2,
              e.hourly_rate, e.transport_allowance, e.employment_status, e.activity_status, e.payment_method, e.bank_name, e.bank_account_number, e.contract_type,
              e.work_schedule, e.document_type, e.document_number, e.email, e.address, e.municipality_code,
              e.worker_type_code, e.worker_subtype_code, e.integral_salary, e.high_risk_pension,
              e.eps_name, e.afp_name, e.arl_risk_level, e.bank_account_type, e.termination_date
       FROM employees e 
       LEFT JOIN business_departments d ON e.department_id = d.id 
       WHERE e.client_id = $1 
       ORDER BY e.created_at DESC`,
      [clientId]
    );

    if (result.rows.length === 0) {
      await pool.query(`
        INSERT INTO employees (id, client_id, name, last_name, phone, role, employee_code, is_active, basic_salary, hire_date)
        VALUES 
          ('emp_laura_001', $1, 'Laura', 'Bermúdez', '3001234567', 'Vendedora Senior', 'EMP-001', TRUE, 1800000, NOW() - INTERVAL '6 months'),
          ('emp_carlos_002', $1, 'Carlos', 'Ruiz', '3009876543', 'Asesor Comercial', 'EMP-002', TRUE, 1500000, NOW() - INTERVAL '3 months'),
          ('emp_andres_003', $1, 'Andrés', 'Gómez', '3005554433', 'Optómetra / Ventas', 'EMP-003', TRUE, 2500000, NOW() - INTERVAL '1 year')
        ON CONFLICT (id) DO NOTHING
      `, [clientId]);

      result = await pool.query(
        `SELECT e.id, e.name, e.last_name, e.phone, e.role, e.department_id, d.name as department_name, '' AS pin, e.employee_code,
                COALESCE(e.allowed_modules, '[]'::jsonb) AS allowed_modules, COALESCE(e.allowed_branches, '[]'::jsonb) AS allowed_branches, e.is_active, e.created_at,
                e.hire_date, e.basic_salary, e.payment_type, e.pay_period, e.cutoff_day_1, e.cutoff_day_2, e.pay_day_1, e.pay_day_2,
                e.hourly_rate, e.transport_allowance, e.employment_status, e.activity_status, e.payment_method, e.bank_name, e.bank_account_number, e.contract_type
         FROM employees e 
         LEFT JOIN business_departments d ON e.department_id = d.id 
         ORDER BY e.created_at DESC`
      );
    }

    const employees = result.rows.map(emp => {
      let vacationDays = 0;
      if (emp.hire_date) {
        const hireDate = new Date(emp.hire_date);
        const today = new Date();
        const diffTime = Math.max(0, today.getTime() - hireDate.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const earned = (diffDays * 15) / 360;
        const enjoyed = enjoyedMap.get(emp.id) || 0;
        vacationDays = parseFloat(Math.max(0, earned - enjoyed).toFixed(2));
      }
      return {
        ...emp,
        vacation_days_accumulated: vacationDays
      };
    });

    res.json({ success: true, employees });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/employees', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const {
      name, last_name, phone, role, department_id, pin, hire_date, basic_salary,
      payment_type, pay_period, cutoff_days, pay_days, cutoff_day_1, cutoff_day_2,
      pay_day_1, pay_day_2, vacation_days_accumulated, hourly_rate, transport_allowance,
      employment_status, activity_status, payment_method, bank_name, bank_account_number,
      contract_type, employee_code, professional_license, allowed_modules, allowed_branches,
      document_type, document_number, email, address, municipality_code,
      worker_type_code, worker_subtype_code, integral_salary, high_risk_pension,
      eps_name, afp_name, arl_risk_level, bank_account_type
    } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ success: false, error: 'Nombre y teléfono son requeridos.' });
    }

    // Límite de colaboradores App Empleados según plan (5 en Trial/Esencial, ilimitados en Crecimiento+)
    const planState = await getEffectiveTenantPlan(String(clientId), {
      isSuperAdminViewer: isSuperAdminUser(req.user),
    });
    if (
      planState.limits.maxAppEmployees !== null &&
      planState.limits.currentAppEmployees >= planState.limits.maxAppEmployees
    ) {
      return res.status(403).json({
        success: false,
        planUpgradeRequired: true,
        error: `Alcanzaste el tope de ${planState.limits.maxAppEmployees} colaboradores en App Empleados de tu ${planState.planName}. Actualiza a Crecimiento para colaboradores ilimitados.`,
      });
    }

    const cleanPhone = phone.replace(/\D/g, '');

    const cutoffs = (cutoff_days || '').split(',');
    const c1 = parseInt(cutoffs[0]) || parseInt(cutoff_day_1) || 15;
    const c2 = parseInt(cutoffs[1]) || parseInt(cutoff_day_2) || 30;

    const pays = (pay_days || '').split(',');
    const p1 = parseInt(pays[0]) || parseInt(pay_day_1) || 15;
    const p2 = parseInt(pays[1]) || parseInt(pay_day_2) || 30;

    let finalEmpCode = (employee_code || '').trim();
    if (!finalEmpCode) {
      const countRes = await pool.query(`SELECT COUNT(*) FROM employees WHERE client_id = $1`, [clientId]);
      const nextSeq = parseInt(countRes.rows[0].count || '0') + 1;
      finalEmpCode = `EMP-${String(nextSeq).padStart(3, '0')}`;
    }

    const rawPin = pin || '1234';
    const hashedPin = isHashedPassword(rawPin) ? rawPin : await hashPassword(rawPin);
    const finalModulesJson = JSON.stringify(Array.isArray(allowed_modules) ? allowed_modules : []);
    const finalBranchesJson = JSON.stringify(Array.isArray(allowed_branches) ? allowed_branches : (clientId ? [clientId] : []));

    const result = await pool.query(
      `INSERT INTO employees (
         client_id, name, last_name, phone, role, department_id, pin, is_active,
         hire_date, basic_salary, payment_type, pay_period,
         cutoff_day_1, cutoff_day_2, pay_day_1, pay_day_2,
         vacation_days_accumulated, hourly_rate, transport_allowance, employment_status,
         activity_status, payment_method, bank_name, bank_account_number, contract_type,
         employee_code, allowed_modules, allowed_branches,
         document_type, document_number, email, address, municipality_code,
         worker_type_code, worker_subtype_code, integral_salary, high_risk_pension,
         eps_name, afp_name, arl_risk_level, bank_account_type
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26::jsonb, $27::jsonb, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38, $39, $40)
       RETURNING *`,
      [
        clientId, name, last_name || '', cleanPhone, role || 'agent', department_id || null, hashedPin,
        hire_date || null, parseFloat(basic_salary) || 0.00, payment_type || 'fixed_monthly', pay_period || 'mensual',
        c1, c2, p1, p2,
        parseFloat(vacation_days_accumulated) || 0.00, parseFloat(hourly_rate) || 0.00, parseFloat(transport_allowance) || 0.00, employment_status || 'vinculado',
        activity_status || 'activo', payment_method || 'cash', bank_name || null, bank_account_number || null, contract_type || 'indefinido',
        finalEmpCode, finalModulesJson, finalBranchesJson,
        document_type || 'CC', document_number ? String(document_number).trim() : null, email || null, address || null, municipality_code || null,
        worker_type_code || '01', worker_subtype_code || '00', Boolean(integral_salary), Boolean(high_risk_pension),
        eps_name || null, afp_name || null, Number(arl_risk_level) || 1, bank_account_type || 'ahorros'
      ]
    );

    // Obtener nombre de departamento para la respuesta
    let deptName = 'Ninguno';
    if (department_id) {
      const deptRes = await pool.query(`SELECT name FROM business_departments WHERE id = $1`, [department_id]);
      if (deptRes.rows.length > 0) deptName = deptRes.rows[0].name.toLowerCase();
    }

    const fullName = `${name} ${last_name || ''}`.trim();

    // Sincronizar con agent_contacts para el flujo de cascada y soporte
    await pool.query(
      `INSERT INTO agent_contacts (client_id, name, phone, priority, status, department, is_verified, role, pin)
       VALUES ($1, $2, $3, 1, 'offline', $4, TRUE, $5, $6)
       ON CONFLICT (client_id, phone) DO UPDATE
       SET name = $2, department = $4, role = $5, pin = $6`,
      [clientId, fullName, cleanPhone, deptName, role || 'agent', hashedPin]
    );

    res.json({ success: true, employee: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/clients/:clientId/employees/:employeeId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, employeeId } = req.params;
    const { 
      name, last_name, phone, role, department_id, pin, is_active,
      custom_formulas_history, employee_code,
      hire_date, basic_salary, payment_type, pay_period,
      cutoff_days, pay_days, cutoff_day_1, cutoff_day_2, pay_day_1, pay_day_2,
      vacation_days_accumulated, hourly_rate, transport_allowance, employment_status,
      activity_status, payment_method, bank_name, bank_account_number, contract_type,
      allowed_modules, allowed_branches,
      document_type, document_number, email, address, municipality_code,
      worker_type_code, worker_subtype_code, integral_salary, high_risk_pension,
      eps_name, afp_name, arl_risk_level, bank_account_type, termination_date
    } = req.body;

    const currentEmpRes = await pool.query(
      `SELECT * FROM employees WHERE id = $1 AND client_id = $2`,
      [employeeId, clientId]
    );
    if (currentEmpRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Empleado no encontrado.' });
    }
    const currentEmp = currentEmpRes.rows[0];

    const finalName = name !== undefined ? name : currentEmp.name;
    const finalLastName = last_name !== undefined ? last_name : currentEmp.last_name;
    const finalPhone = phone !== undefined ? phone.replace(/\D/g, '') : currentEmp.phone;
    const finalRole = role !== undefined ? role : currentEmp.role;
    const finalDeptId = department_id !== undefined ? department_id : currentEmp.department_id;
    let finalPin = currentEmp.pin;
    if (pin !== undefined && pin !== null && String(pin).trim() !== '' && String(pin).trim() !== '••••••') {
      finalPin = isHashedPassword(pin) ? pin : await hashPassword(pin);
    }
    const finalIsActive = is_active !== undefined ? is_active : currentEmp.is_active;
    const finalHireDate = hire_date !== undefined ? hire_date : currentEmp.hire_date;
    const finalBasicSalary = basic_salary !== undefined ? parseFloat(basic_salary) : parseFloat(currentEmp.basic_salary || 0);
    const finalPaymentType = payment_type !== undefined ? payment_type : currentEmp.payment_type;
    const finalPayPeriod = pay_period !== undefined ? pay_period : currentEmp.pay_period;
    const finalEmployeeCode = employee_code !== undefined ? employee_code : currentEmp.employee_code;
    const finalAllowedModules = allowed_modules !== undefined 
      ? JSON.stringify(Array.isArray(allowed_modules) ? allowed_modules : []) 
      : JSON.stringify(currentEmp.allowed_modules || []);
    const finalAllowedBranches = allowed_branches !== undefined 
      ? JSON.stringify(Array.isArray(allowed_branches) ? allowed_branches : []) 
      : JSON.stringify(currentEmp.allowed_branches || []);

    let c1 = currentEmp.cutoff_day_1;
    let c2 = currentEmp.cutoff_day_2;
    if (cutoff_days !== undefined) {
      const cutoffs = (cutoff_days || '').split(',');
      c1 = parseInt(cutoffs[0]) || 15;
      c2 = parseInt(cutoffs[1]) || 30;
    } else {
      if (cutoff_day_1 !== undefined) c1 = parseInt(cutoff_day_1);
      if (cutoff_day_2 !== undefined) c2 = parseInt(cutoff_day_2);
    }

    let p1 = currentEmp.pay_day_1;
    let p2 = currentEmp.pay_day_2;
    if (pay_days !== undefined) {
      const pays = (pay_days || '').split(',');
      p1 = parseInt(pays[0]) || 15;
      p2 = parseInt(pays[1]) || 30;
    } else {
      if (pay_day_1 !== undefined) p1 = parseInt(pay_day_1);
      if (pay_day_2 !== undefined) p2 = parseInt(pay_day_2);
    }

    const finalVacations = vacation_days_accumulated !== undefined ? parseFloat(vacation_days_accumulated) : parseFloat(currentEmp.vacation_days_accumulated || 0);
    const finalHourlyRate = hourly_rate !== undefined ? parseFloat(hourly_rate) : parseFloat(currentEmp.hourly_rate || 0);
    const finalTransportAllowance = transport_allowance !== undefined ? parseFloat(transport_allowance) : parseFloat(currentEmp.transport_allowance || 0);
    const finalEmploymentStatus = employment_status !== undefined ? employment_status : currentEmp.employment_status;
    const finalActivityStatus = activity_status !== undefined ? activity_status : currentEmp.activity_status;
    const finalPaymentMethod = payment_method !== undefined ? payment_method : currentEmp.payment_method;
    const finalBankName = bank_name !== undefined ? bank_name : currentEmp.bank_name;
    const finalBankAccount = bank_account_number !== undefined ? bank_account_number : currentEmp.bank_account_number;
    const finalContractType = contract_type !== undefined ? contract_type : currentEmp.contract_type;
    const finalDocType = document_type !== undefined ? document_type : (currentEmp.document_type || 'CC');
    const finalDocNum = document_number !== undefined ? String(document_number).trim() : currentEmp.document_number;
    const finalEmail = email !== undefined ? email : currentEmp.email;
    const finalAddress = address !== undefined ? address : currentEmp.address;
    const finalMunicipalityCode = municipality_code !== undefined ? municipality_code : currentEmp.municipality_code;
    const finalWorkerTypeCode = worker_type_code !== undefined ? worker_type_code : (currentEmp.worker_type_code || '01');
    const finalWorkerSubtypeCode = worker_subtype_code !== undefined ? worker_subtype_code : (currentEmp.worker_subtype_code || '00');
    const finalIntegralSalary = integral_salary !== undefined ? Boolean(integral_salary) : Boolean(currentEmp.integral_salary);
    const finalHighRiskPension = high_risk_pension !== undefined ? Boolean(high_risk_pension) : Boolean(currentEmp.high_risk_pension);
    const finalEpsName = eps_name !== undefined ? eps_name : currentEmp.eps_name;
    const finalAfpName = afp_name !== undefined ? afp_name : currentEmp.afp_name;
    const finalArlRiskLevel = arl_risk_level !== undefined ? Number(arl_risk_level) || 1 : (currentEmp.arl_risk_level || 1);
    const finalBankAccountType = bank_account_type !== undefined ? bank_account_type : (currentEmp.bank_account_type || 'ahorros');
    const finalTerminationDate = termination_date !== undefined ? (termination_date || null) : currentEmp.termination_date;

    const result = await pool.query(
      `UPDATE employees
       SET name = $1, last_name = $2, phone = $3, role = $4, department_id = $5, pin = $6, is_active = $7,
           hire_date = $8, basic_salary = $9, payment_type = $10, pay_period = $11,
           cutoff_day_1 = $12, cutoff_day_2 = $13, pay_day_1 = $14, pay_day_2 = $15,
           vacation_days_accumulated = $16, hourly_rate = $17, transport_allowance = $18, employment_status = $19,
           activity_status = $20, payment_method = $21, bank_name = $22, bank_account_number = $23, contract_type = $24,
           employee_code = $25, allowed_modules = $26::jsonb, allowed_branches = $27::jsonb,
           document_type = $28, document_number = $29, email = $30, address = $31, municipality_code = $32,
           worker_type_code = $33, worker_subtype_code = $34, integral_salary = $35, high_risk_pension = $36,
           eps_name = $37, afp_name = $38, arl_risk_level = $39, bank_account_type = $40, termination_date = $41
       WHERE id = $42 AND client_id = $43
       RETURNING *`,
      [
        finalName, finalLastName || '', finalPhone, finalRole, finalDeptId, finalPin, finalIsActive,
        finalHireDate, finalBasicSalary, finalPaymentType, finalPayPeriod,
        c1, c2, p1, p2,
        finalVacations, finalHourlyRate, finalTransportAllowance, finalEmploymentStatus,
        finalActivityStatus, finalPaymentMethod, finalBankName, finalBankAccount, finalContractType,
        finalEmployeeCode, finalAllowedModules, finalAllowedBranches,
        finalDocType, finalDocNum || null, finalEmail || null, finalAddress || null, finalMunicipalityCode || null,
        finalWorkerTypeCode, finalWorkerSubtypeCode, finalIntegralSalary, finalHighRiskPension,
        finalEpsName || null, finalAfpName || null, finalArlRiskLevel, finalBankAccountType, finalTerminationDate,
        employeeId, clientId
      ]
    );

    let deptName = 'Ninguno';
    if (finalDeptId) {
      const deptRes = await pool.query(`SELECT name FROM business_departments WHERE id = $1`, [finalDeptId]);
      if (deptRes.rows.length > 0) deptName = deptRes.rows[0].name.toLowerCase();
    }

    const fullName = `${finalName} ${finalLastName || ''}`.trim();

    // Actualizar también en agent_contacts
    await pool.query(
      `INSERT INTO agent_contacts (client_id, name, phone, priority, status, department, is_verified, role, pin)
       VALUES ($1, $2, $3, 1, 'offline', $4, TRUE, $5, $6)
       ON CONFLICT (client_id, phone) DO UPDATE
       SET name = $2, department = $4, role = $5, pin = $6`,
      [clientId, fullName, finalPhone, deptName, finalRole || 'agent', finalPin]
    );

    res.json({ success: true, employee: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/clients/:clientId/employees/:employeeId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, employeeId } = req.params;

    // Buscar el teléfono antes de borrar
    const empRes = await pool.query(`SELECT phone FROM employees WHERE id = $1 AND client_id = $2`, [employeeId, clientId]);
    if (empRes.rows.length > 0) {
      const phone = empRes.rows[0].phone;
      // Eliminar de agent_contacts
      await pool.query(`DELETE FROM agent_contacts WHERE client_id = $1 AND phone = $2`, [clientId, phone]);
    }

    await pool.query(`DELETE FROM employees WHERE id = $1 AND client_id = $2`, [employeeId, clientId]);
    res.json({ success: true, message: 'Empleado eliminado.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: CONTROL DE TURNOS (MARCACIÓN / NÓMINA) ---
// Obtener todos los turnos del cliente para el día de hoy (Asistencia de Hoy)
app.get('/api/clients/:clientId/shifts/today', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(
      `SELECT s.id, s.employee_id, e.name as employee_name, e.last_name as employee_last_name, s.clock_in, s.clock_out, s.lunch_start, s.lunch_end,
              EXTRACT(EPOCH FROM (COALESCE(s.clock_out, NOW()) - s.clock_in))/3600 as hours_worked,
              GREATEST(0, EXTRACT(EPOCH FROM (NOW() - s.clock_in)))::INT as elapsed_seconds,
              CASE WHEN s.lunch_start IS NOT NULL AND s.lunch_end IS NULL THEN GREATEST(0, EXTRACT(EPOCH FROM (NOW() - s.lunch_start)))::INT ELSE 0 END as lunch_elapsed_seconds
       FROM shift_logs s
       JOIN employees e ON s.employee_id = e.id
       WHERE e.client_id = $1 AND (s.clock_in >= CURRENT_DATE OR s.clock_out IS NULL)
       ORDER BY s.clock_in DESC`,
      [clientId]
    );
    res.json({ success: true, shifts: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Obtener historial de turnos de un empleado específico
app.get('/api/clients/:clientId/employees/:employeeId/shifts', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    const result = await pool.query(
      `SELECT id, clock_in, clock_out, lunch_start, lunch_end, 
              EXTRACT(EPOCH FROM (COALESCE(clock_out, NOW()) - clock_in))/3600 as hours_worked,
              GREATEST(0, EXTRACT(EPOCH FROM (NOW() - clock_in)))::INT as elapsed_seconds,
              CASE WHEN lunch_start IS NOT NULL AND lunch_end IS NULL THEN GREATEST(0, EXTRACT(EPOCH FROM (NOW() - lunch_start)))::INT ELSE 0 END as lunch_elapsed_seconds
       FROM shift_logs 
       WHERE employee_id = $1 
       ORDER BY clock_in DESC LIMIT 100`,
      [employeeId]
    );
    res.json({ success: true, shifts: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint: Guardar Horario Semanal de un Empleado (Lun-Dom + Día Libre + Ventana de Gracia)
app.put('/api/clients/:clientId/employees/:employeeId/schedule', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    const { work_schedule } = req.body;
    const result = await pool.query(
      `UPDATE employees SET work_schedule = $1::jsonb WHERE id = $2 RETURNING id, name, work_schedule`,
      [work_schedule ? JSON.stringify(work_schedule) : null, employeeId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Empleado no encontrado.' });
    }
    res.json({ success: true, employee: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint: Cierre Manual de Turno por Admin/Gerente
app.post('/api/clients/:clientId/shifts/:shiftId/force-close', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { shiftId } = req.params;
    const result = await pool.query(
      `UPDATE shift_logs SET clock_out = NOW(), auto_closed = FALSE WHERE id = $1 AND clock_out IS NULL RETURNING *`,
      [shiftId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Turno no encontrado o ya cerrado.' });
    }
    res.json({ success: true, shift: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint: Aprobar o Rechazar Horas Extras por Admin/Gerente
app.patch('/api/clients/:clientId/shifts/:shiftId/overtime-status', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { shiftId } = req.params;
    const { status } = req.body;
    if (!['approved', 'rejected', 'pending'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Estado inválido.' });
    }
    const result = await pool.query(
      `UPDATE shift_logs SET overtime_status = $1 WHERE id = $2 RETURNING *`,
      [status, shiftId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Turno de horas extras no encontrado.' });
    }
    res.json({ success: true, shift: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Scheduler Automático cada 5 min: Cierra turnos olvidados que superaron su hora de salida + ventana de gracia
const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
function getLocalDateParts(date: Date, timeZone = 'America/Bogota') {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(date)) parts[p.type] = p.value;
  const dayMap: Record<string, (typeof WEEKDAY_KEYS)[number]> = {
    Sun: 'sun', Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat',
  };
  return {
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
    minutesOfDay: parseInt(parts.hour || '0', 10) * 60 + parseInt(parts.minute || '0', 10),
    dayKey: dayMap[parts.weekday] || 'mon',
  };
}

function parseHmToMinutes(hm?: string | null): number | null {
  if (!hm || typeof hm !== 'string') return null;
  const m = hm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

async function runAutoCloseExpiredShifts() {
  try {
    const openShifts = await pool.query(`
      SELECT s.id, s.clock_in, s.is_overtime, e.work_schedule, COALESCE(c.timezone, 'America/Bogota') AS timezone
      FROM shift_logs s
      JOIN employees e ON e.id = s.employee_id
      LEFT JOIN clients c ON c.id = e.client_id
      WHERE s.clock_out IS NULL
    `);

    const now = new Date();
    for (const row of openShifts.rows) {
      const tz = row.timezone || 'America/Bogota';
      const nowLocal = getLocalDateParts(now, tz);
      const inLocal = getLocalDateParts(new Date(row.clock_in), tz);
      const schedule = row.work_schedule && typeof row.work_schedule === 'object' ? row.work_schedule : null;
      const graceMin = Number(schedule?.grace_minutes ?? 20);
      const dayCfg = schedule?.days?.[inLocal.dayKey];
      const schedEndMin = parseHmToMinutes(dayCfg?.end);

      // Caso 1: Turno abierto de un día anterior -> cerrar automáticamente
      if (inLocal.ymd < nowLocal.ymd) {
        const closeExpr = schedEndMin != null
          ? `DATE_TRUNC('day', clock_in) + INTERVAL '${schedEndMin} minutes'`
          : `LEAST(NOW(), clock_in + INTERVAL '8 hours')`;
        await pool.query(
          `UPDATE shift_logs SET clock_out = ${closeExpr}, auto_closed = TRUE WHERE id = $1 AND clock_out IS NULL`,
          [row.id]
        );
        continue;
      }

      // Caso 2: Turno regular de hoy que ya superó hora de salida + ventana de gracia
      if (!row.is_overtime && schedEndMin != null && nowLocal.minutesOfDay >= schedEndMin + graceMin) {
        await pool.query(
          `UPDATE shift_logs SET clock_out = NOW(), auto_closed = TRUE WHERE id = $1 AND clock_out IS NULL`,
          [row.id]
        );
      }
    }
  } catch (err) {
    console.warn('[AutoCloseShifts] Advertencia:', err);
  }
}
setTimeout(() => runAutoCloseExpiredShifts(), 15000);
setInterval(() => runAutoCloseExpiredShifts(), 5 * 60 * 1000);

app.post([
  '/api/clients/:clientId/employees/:employeeId/clock-in',
  '/api/clients/:clientId/employees/:employeeId/shifts/clock-in'
], authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    const isOvertime = Boolean(req.body?.is_overtime);
    const overtimeReason = req.body?.overtime_reason ? String(req.body.overtime_reason).trim() : null;

    // Verificar si ya tiene un turno abierto
    const activeRes = await pool.query(
      `SELECT id FROM shift_logs WHERE employee_id = $1 AND clock_out IS NULL LIMIT 1`,
      [employeeId]
    );

    if (activeRes.rows.length > 0) {
      return res.status(400).json({ success: false, error: 'Ya tienes un turno activo sin registrar salida.' });
    }

    const result = await pool.query(
      `INSERT INTO shift_logs (employee_id, clock_in, is_overtime, overtime_reason, overtime_status)
       VALUES ($1, NOW(), $2, $3, $4) RETURNING *`,
      [employeeId, isOvertime, overtimeReason, isOvertime ? 'pending' : 'approved']
    );

    res.json({ success: true, shift: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post([
  '/api/clients/:clientId/employees/:employeeId/clock-out',
  '/api/clients/:clientId/employees/:employeeId/shifts/clock-out'
], authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;

    const result = await pool.query(
      `UPDATE shift_logs 
       SET clock_out = NOW() 
       WHERE employee_id = $1 AND clock_out IS NULL 
       RETURNING *`,
      [employeeId]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ success: false, error: 'No tienes un turno activo abierto.' });
    }

    res.json({ success: true, shift: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Registrar inicio de almuerzo (lunch_start)
app.post([
  '/api/clients/:clientId/employees/:employeeId/lunch-start',
  '/api/clients/:clientId/employees/:employeeId/shifts/lunch-start'
], authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    const result = await pool.query(
      `UPDATE shift_logs 
       SET lunch_start = NOW() 
       WHERE employee_id = $1 AND clock_out IS NULL AND lunch_start IS NULL
       RETURNING *`,
      [employeeId]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ success: false, error: 'No tienes un turno activo abierto o ya registraste almuerzo.' });
    }

    res.json({ success: true, shift: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Registrar fin de almuerzo (lunch_end)
app.post([
  '/api/clients/:clientId/employees/:employeeId/lunch-end',
  '/api/clients/:clientId/employees/:employeeId/shifts/lunch-end'
], authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    const result = await pool.query(
      `UPDATE shift_logs 
       SET lunch_end = NOW() 
       WHERE employee_id = $1 AND clock_out IS NULL AND lunch_start IS NOT NULL AND lunch_end IS NULL
       RETURNING *`,
      [employeeId]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ success: false, error: 'No tienes un almuerzo activo por finalizar.' });
    }

    res.json({ success: true, shift: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Obtener nómina acumulada calculada dinámicamente (Normativa Colombia 2026: Ley 2101/2466 + Art. 114-1 ET)
app.get('/api/clients/:clientId/employees/:employeeId/payroll-summary', authenticateToken as any, authorizeClientAccess as any, requireAnyPlanFeature(['payroll_full', 'payroll_cune_dian'], 'Nómina Colombia / CUNE (Plan Escala o Add-on)'), async (req: Request, res: Response) => {
  try {
    const clientId = String(req.params.clientId);
    const employeeId = String(req.params.employeeId);
    const month_year = (req.query.month_year as string) || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date()).slice(0, 7);

    const empRes = await pool.query(
      `SELECT * FROM employees WHERE id = $1 AND client_id = $2`,
      [employeeId, clientId]
    );
    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Empleado no encontrado.' });
    }

    const payroll = await calculateEmployeeColombiaPayroll(clientId, empRes.rows[0], month_year);
    res.json({ success: true, payroll });
  } catch (err: any) {
    console.error("[Payroll Summary API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- FASE 3: NÓMINA ELECTRÓNICA PERSISTIDA (CUNE MULTI-NIT FACTUS RES. 000013) ---
const isPayrollAdminOrAccountant = (req: Request): boolean => {
  return isFinanceWriteRole((req as any).user);
};

app.get('/api/clients/:clientId/payroll/runs', authenticateToken as any, authorizeClientAccess as any, requireAnyPlanFeature(['payroll_full', 'payroll_cune_dian'], 'Nómina Colombia / CUNE (Plan Escala o Add-on)'), async (req: Request, res: Response) => {
  try {
    const clientId = String(req.params.clientId);
    const group = await resolvePayrollIssuerGroup(clientId);

    const runsRes = await pool.query(
      `SELECT * FROM payroll_runs
       WHERE issuer_tax_id = $1 AND status != 'annulled'
       ORDER BY period_month_year DESC, created_at DESC`,
      [group.issuerTaxId]
    );

    const itemsByRun = new Map<string, any[]>();
    if (runsRes.rows.length > 0) {
      const runIds = runsRes.rows.map((r) => r.id);
      const itemsRes = await pool.query(
        `SELECT * FROM payroll_run_items
         WHERE payroll_run_id = ANY($1::uuid[])
         ORDER BY consecutive_number ASC NULLS LAST, employee_name ASC`,
        [runIds]
      );
      for (const it of itemsRes.rows) {
        const arr = itemsByRun.get(it.payroll_run_id) || [];
        arr.push(it);
        itemsByRun.set(it.payroll_run_id, arr);
      }
    }

    const runs = runsRes.rows.map((r) => ({
      ...r,
      items: itemsByRun.get(r.id) || [],
    }));

    res.json({
      success: true,
      issuerInfo: group,
      quota: {
        used: group.payrollDocsUsed,
        limit: group.payrollDocsLimit,
        remaining: Math.max(0, group.payrollDocsLimit - group.payrollDocsUsed),
        fiscalMode: group.fiscalMode,
        dianStatus: group.payrollDianStatus,
        expiresAt: group.payrollBagExpiresAt,
      },
      runs,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/payroll/runs/preliquidate', authenticateToken as any, authorizeClientAccess as any, requireAnyPlanFeature(['payroll_full', 'payroll_cune_dian'], 'Nómina Colombia / CUNE (Plan Escala o Add-on)'), async (req: Request, res: Response) => {
  try {
    if (!isPayrollAdminOrAccountant(req)) {
      return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden liquidar nómina.' });
    }
    const clientId = String(req.params.clientId);
    const period = String(req.body?.period_month_year || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date()).slice(0, 7));

    const result = await preliquidateMonthlyPayrollRun(clientId, period);
    await logReqAudit(req as any, clientId, 'PRELIQUIDAR_NOMINA', 'Contabilidad', `Pre-liquidación mensual ${period} (NIT ${result.group.issuerTaxId})`, { runId: result.run.id, period, employees: result.run.total_employees }, 'payroll_run', result.run.id);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/payroll/runs/:runId/close', authenticateToken as any, authorizeClientAccess as any, requireAnyPlanFeature(['payroll_full', 'payroll_cune_dian'], 'Nómina Colombia / CUNE (Plan Escala o Add-on)'), async (req: Request, res: Response) => {
  try {
    if (!isPayrollAdminOrAccountant(req)) {
      return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden cerrar y contabilizar nómina.' });
    }
    const clientId = String(req.params.clientId);
    const runId = String(req.params.runId);
    const userName = String((req as any).user?.username || (req as any).user?.full_name || 'Admin');

    const result = await closeAndPostPayrollRun(clientId, runId, userName);
    await logReqAudit(req as any, clientId, 'CERRAR_NOMINA', 'Contabilidad', `Cierre y causación contable NIIF 5105 Nómina ${result.run?.period_month_year}`, { runId, accountingEntryId: result.accountingEntry?.id }, 'payroll_run', runId);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/payroll/runs/:runId/pay', authenticateToken as any, authorizeClientAccess as any, requireAnyPlanFeature(['payroll_full', 'payroll_cune_dian'], 'Nómina Colombia / CUNE (Plan Escala o Add-on)'), async (req: Request, res: Response) => {
  try {
    if (!isPayrollAdminOrAccountant(req)) {
      return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden registrar el pago de nómina.' });
    }
    const clientId = String(req.params.clientId);
    const runId = String(req.params.runId);
    const userName = String((req as any).user?.username || (req as any).user?.full_name || 'Admin');
    const { payment_method, bank_account_id, payment_date, include_social_security, reference } = req.body || {};

    const group = await resolvePayrollIssuerGroup(clientId);
    const entry = await recordPayrollPaymentEntry({
      clientId: group.fiscalClientId,
      payrollRunId: runId,
      paymentMethod: String(payment_method || 'transferencia'),
      bankAccountId: bank_account_id || null,
      paymentDate: payment_date || undefined,
      includeSocialSecurity: Boolean(include_social_security),
      reference: reference ? String(reference).trim() : null,
      createdBy: userName,
    });
    await logReqAudit(
      req as any,
      group.fiscalClientId,
      'PAGAR_NOMINA',
      'Contabilidad',
      `Desembolso de nómina contabilizado (${entry?.entry_number || runId})${include_social_security ? ' incluyendo PILA' : ''}.`,
      { runId, payment_method, bank_account_id, include_social_security, entryId: entry?.id },
      'payroll_payment',
      entry?.id || runId
    );
    res.json({ success: true, accountingEntry: entry });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/payroll/runs/:runId/transmit-pending', authenticateToken as any, authorizeClientAccess as any, requireAnyPlanFeature(['payroll_full', 'payroll_cune_dian'], 'Nómina Colombia / CUNE (Plan Escala o Add-on)'), async (req: Request, res: Response) => {
  try {
    if (!isPayrollAdminOrAccountant(req)) {
      return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden transmitir CUNE ante la DIAN.' });
    }
    const clientId = String(req.params.clientId);
    const runId = String(req.params.runId);

    const result = await transmitPendingPayrollRunItems(clientId, runId);
    await logReqAudit(req as any, clientId, 'TRANSMITIR_CUNE', 'Contabilidad', `Transmisión lote CUNE DIAN (${result.transmitted} aceptados, ${result.rejected} rechazados)`, result, 'payroll_run', runId);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/payroll/runs/:runId/items/:itemId/adjustment', authenticateToken as any, authorizeClientAccess as any, requireAnyPlanFeature(['payroll_full', 'payroll_cune_dian'], 'Nómina Colombia / CUNE (Plan Escala o Add-on)'), async (req: Request, res: Response) => {
  try {
    if (!isPayrollAdminOrAccountant(req)) {
      return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden emitir Notas de Ajuste.' });
    }
    const clientId = String(req.params.clientId);
    const runId = String(req.params.runId);
    const itemId = String(req.params.itemId);
    const adjustmentType = req.body?.adjustment_type === 'eliminacion' ? 'eliminacion' : 'reemplazo';
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 5) {
      return res.status(400).json({ success: false, error: 'Indica un motivo válido de al menos 5 caracteres para la Nota de Ajuste.' });
    }

    const result = await transmitPayrollAdjustmentNote(clientId, runId, itemId, adjustmentType, reason);
    await logReqAudit(req as any, clientId, 'NOTA_AJUSTE_NOMINA', 'Contabilidad', `Nota ajuste ${adjustmentType} sobre CUNE`, { runId, itemId, adjustmentType, reason }, 'payroll_run_item', itemId);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Obtener tareas de un empleado (incluyendo campañas de campo asignadas como visitas)
app.get('/api/clients/:clientId/employees/:employeeId/tasks', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, employeeId } = req.params;

    // 1. Obtener tareas comunes y visitas autogestionadas
    const tasksResult = await pool.query(
      `SELECT t.id, t.title, t.description, t.due_date, t.status, t.created_by_name, t.created_at, t.task_type, t.target_customer_id, c.name as customer_name, c.last_name as customer_last_name 
       FROM employee_tasks t
       LEFT JOIN crm_customers c ON t.target_customer_id = c.id
       WHERE t.client_id = $1 AND t.employee_id = $2 
       ORDER BY t.created_at DESC`,
      [clientId, employeeId]
    );

    // 2. Obtener campañas de campo (field_visits) de este empleado
    const visitsResult = await pool.query(
      `SELECT id, name, point_of_sale, address, visit_date, status, created_at 
       FROM field_visits 
       WHERE client_id = $1 AND employee_id = $2`,
      [clientId, employeeId]
    );

    // Map campañas a formato tarea
    const visitTasks = visitsResult.rows.map(v => ({
      id: v.id,
      title: `Campaña: ${v.name}`,
      description: `Punto de Venta: ${v.point_of_sale} - Dirección: ${v.address}`,
      due_date: v.visit_date,
      status: v.status === 'programada' ? 'pendiente' : (v.status === 'en_progreso' ? 'en proceso' : 'terminado'),
      created_by_name: 'Administrador',
      created_at: v.created_at || v.visit_date,
      task_type: 'visita',
      is_campaign: true
    }));

    // Combinar y ordenar cronológicamente
    const combinedTasks = [...tasksResult.rows, ...visitTasks].sort((a, b) => 
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    res.json({ success: true, tasks: combinedTasks });
  } catch (err: any) {
    console.error("[Get Tasks API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Asignar tarea a un empleado
app.post('/api/clients/:clientId/employees/:employeeId/tasks', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, employeeId } = req.params;
    const { title, description, due_date, created_by_name, task_type, target_customer_id } = req.body;

    if (!title) {
      return res.status(400).json({ success: false, error: 'El título de la tarea es requerido.' });
    }

    const creatorName = created_by_name || (req as any).user?.username || 'Administrador';

    const result = await pool.query(
      `INSERT INTO employee_tasks (client_id, employee_id, title, description, due_date, status, created_by_name, task_type, target_customer_id)
       VALUES ($1, $2, $3, $4, $5, 'pendiente', $6, $7, $8)
       RETURNING *`,
      [clientId, employeeId, title, description || null, due_date || null, creatorName, task_type || 'tarea', target_customer_id || null]
    );

    res.json({ success: true, task: result.rows[0] });
  } catch (err: any) {
    console.error("[Post Task API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Obtener actualizaciones/reportes de una tarea
app.get('/api/clients/:clientId/employees/:employeeId/tasks/:taskId/updates', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { taskId } = req.params;
    const result = await pool.query(
      `SELECT id, task_id, old_status, new_status, report_text, created_by_name, created_at 
       FROM employee_task_updates 
       WHERE task_id = $1 
       ORDER BY created_at DESC`,
      [taskId]
    );
    res.json({ success: true, updates: result.rows });
  } catch (err: any) {
    console.error("[Get Task Updates API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Agregar actualización/reporte de una tarea (y cambiar su estado)
app.post('/api/clients/:clientId/employees/:employeeId/tasks/:taskId/updates', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, employeeId, taskId } = req.params;
    const { new_status, report_text, created_by_name } = req.body;

    if (!new_status || !report_text) {
      return res.status(400).json({ success: false, error: 'El estado nuevo y el texto de actualización son requeridos.' });
    }

    const creatorName = created_by_name || (req as any).user?.username || 'Empleado';

    // A. Verificar si es una campaña de campo (field_visit)
    const visitCheck = await pool.query(
      `SELECT id, status FROM field_visits WHERE id = $1 AND client_id = $2 AND employee_id = $3`,
      [taskId, clientId, employeeId]
    );

    if (visitCheck.rows.length > 0) {
      const oldStatus = visitCheck.rows[0].status;
      const mappedOldStatus = oldStatus === 'completada' ? 'terminado' : (oldStatus === 'en_progreso' ? 'en proceso' : 'pendiente');
      
      // 1. Registrar actualización
      const updateResult = await pool.query(
        `INSERT INTO employee_task_updates (task_id, old_status, new_status, report_text, created_by_name)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [taskId, mappedOldStatus, new_status, report_text, creatorName]
      );

      // 2. Mapear status y actualizar en field_visits
      const campaignStatus = new_status === 'terminado' ? 'completada' : (new_status === 'en proceso' ? 'en_progreso' : 'programada');
      await pool.query(
        `UPDATE field_visits SET status = $1 WHERE id = $2`,
        [campaignStatus, taskId]
      );

      return res.json({ success: true, update: updateResult.rows[0] });
    }

    // B. Si no es campaña, es una tarea común
    const taskResult = await pool.query(
      `SELECT status FROM employee_tasks WHERE id = $1 AND client_id = $2 AND employee_id = $3`,
      [taskId, clientId, employeeId]
    );

    if (taskResult.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Tarea o campaña no encontrada.' });
    }

    const oldStatus = taskResult.rows[0].status;

    // 1. Insertar actualización
    const updateResult = await pool.query(
      `INSERT INTO employee_task_updates (task_id, old_status, new_status, report_text, created_by_name)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [taskId, oldStatus, new_status, report_text, creatorName]
    );

    // 2. Actualizar estado de la tarea en employee_tasks
    await pool.query(
      `UPDATE employee_tasks SET status = $1 WHERE id = $2`,
      [new_status, taskId]
    );

    res.json({ success: true, update: updateResult.rows[0] });
  } catch (err: any) {
    console.error("[Post Task Update API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Autenticación rápida de Empleados mediante PIN
app.post('/api/auth/employee-login', async (req: Request, res: Response) => {
  try {
    const { phone, pin } = req.body;

    if (!phone || !pin) {
      return res.status(400).json({ success: false, error: 'Teléfono y PIN son requeridos.' });
    }

    const cleanPhone = phone.replace(/\D/g, '');

    // Buscar en la tabla de empleados incluyendo e.allowed_modules y e.allowed_branches
    const result = await pool.query(
      `SELECT e.id, e.client_id, e.name, e.phone, e.role, e.pin, e.is_active,
              COALESCE(e.allowed_modules, '[]'::jsonb) AS allowed_modules,
              COALESCE(e.allowed_branches, '[]'::jsonb) AS allowed_branches,
              c.name as client_name, c.category as client_category 
       FROM employees e
       JOIN clients c ON e.client_id = c.id
       WHERE e.phone = $1 AND e.is_active = TRUE LIMIT 1`,
      [cleanPhone]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, error: 'Empleado no encontrado o inactivo.' });
    }

    const emp = result.rows[0];

    // Validar PIN con bcrypt (soporta PINs legados en texto plano y auto-migra a bcrypt)
    const isPinValid = await verifyPassword(pin, emp.pin);
    if (!isPinValid) {
      return res.status(401).json({ success: false, error: 'PIN de acceso incorrecto.' });
    }

    // Auto-migración: Si el PIN estaba almacenado en texto plano, actualizarlo a bcrypt
    if (!isHashedPassword(emp.pin)) {
      try {
        const hashedPin = await hashPassword(pin);
        await pool.query(`UPDATE employees SET pin = $1 WHERE id = $2`, [hashedPin, emp.id]);
      } catch (pinHashErr) {
        console.error("Error auto-migrando PIN de empleado a bcrypt:", pinHashErr);
      }
    }

    const permissions = resolveRolePermissions(emp.role, emp.allowed_modules);

    const allowedBranches = Array.isArray(emp.allowed_branches)
      ? emp.allowed_branches
      : (typeof emp.allowed_branches === 'string' ? JSON.parse(emp.allowed_branches || '[]') : []);

    const hasErpAccess = true;

    // Firmar token JWT con rol 'employee', clientId y permissions
    const token = jwt.sign(
      {
        id: emp.id,
        username: emp.phone,
        role: 'employee',
        employeeRole: emp.role,
        clientId: emp.client_id,
        name: emp.name,
        permissions,
        allowedBranches,
        hasErpAccess,
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Registrar hora exacta de inicio de sesión del empleado en plataforma
    recordEmployeePresence(String(emp.id), {
      isLogin: true,
      userAgent: String(req.headers['user-agent'] || ''),
    });

    res.json({
      success: true,
      message: 'Login de empleado exitoso',
      data: {
        id: emp.id,
        name: emp.name,
        role: 'employee',
        employeeRole: emp.role,
        clientId: emp.client_id,
        clientName: emp.client_name,
        clientCategory: emp.client_category || 'general',
        permissions,
        allowedBranches,
        allowed_branches: allowedBranches,
        hasErpAccess,
        token
      }
    });
  } catch (err: any) {
    console.error("[Employee Login API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: GESTIÓN DE DOCUMENTOS Y SOLICITUDES DE RRHH ---
// Obtener todos los documentos de RRHH (permisos, incapacidades, cartas)
app.get('/api/clients/:clientId/hr-documents', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { employeeId } = req.query; // Filtro opcional

    let query = `SELECT d.id, d.employee_id, e.name as employee_name, e.phone as employee_phone, 
                        e.employee_code,
                        e.department_id, (SELECT name FROM business_departments WHERE id = e.department_id) as department_name,
                        d.doc_type, d.status, d.file_url, d.notes, d.start_date, d.end_date, d.return_date, d.created_at, d.admin_notes
                 FROM hr_documents d
                 JOIN employees e ON d.employee_id = e.id
                 WHERE d.client_id = $1`;
    const params: any[] = [clientId];

    if (employeeId) {
      query += ` AND d.employee_id = $2`;
      params.push(employeeId);
    }

    query += ` ORDER BY d.created_at DESC`;

    const result = await pool.query(query, params);
    res.json({ success: true, documents: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Crear una nueva solicitud / documento (e.g. Incapacidad, Vacaciones) o generar Carta Laboral
app.post('/api/clients/:clientId/hr-documents', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { employee_id, doc_type, status, file_url, notes, reason, start_date, end_date, return_date } = req.body;

    if (!employee_id || !doc_type) {
      return res.status(400).json({ success: false, error: 'employee_id y doc_type son requeridos.' });
    }

    // Si es una solicitud de Carta Laboral, podemos pre-generarla automáticamente
    let generatedContent = null;
    if (doc_type === 'carta_laboral') {
      const empRes = await pool.query(
        `SELECT name, phone, role, basic_salary, created_at FROM employees WHERE id = $1 AND client_id = $2`,
        [employee_id, clientId]
      );
      if (empRes.rows.length > 0) {
        const emp = empRes.rows[0];
        const salaryFormatted = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(emp.basic_salary || 0);
        const dateFormatted = new Date(emp.created_at).toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
        const todayFormatted = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
        
        generatedContent = `CERTIFICADO LABORAL\n\n` +
          `A QUIEN INTERESE:\n\n` +
          `Por medio de la presente, certificamos que el(la) Sr(a). ${emp.name}, trabajando para nuestra organización, ` +
          `se desempeña actualmente en el cargo de ${emp.role.toUpperCase()}. Su fecha de ingreso al servicio fue el ${dateFormatted}. ` +
          `A la fecha, devenga un salario básico mensual de ${salaryFormatted}.\n\n` +
          `El presente certificado se expide a solicitud del interesado el día ${todayFormatted}.\n\n` +
          `Atentamente,\n` +
          `Departamento de Gestión Humana`;
      }
    }

    const result = await pool.query(
      `INSERT INTO hr_documents (client_id, employee_id, doc_type, status, file_url, notes, start_date, end_date, return_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [clientId, employee_id, doc_type, status || 'pending', file_url || null, notes || reason || generatedContent || null, start_date || null, end_date || null, return_date || null]
    );

    const doc = result.rows[0];
    const initialStatus = status || 'pending';
    if (initialStatus === 'approved' && (doc_type === 'vacaciones' || doc_type === 'permiso' || doc_type === 'incapacidad')) {
      await pool.query(
        `UPDATE employees SET activity_status = 'inactive' WHERE id = $1 AND client_id = $2`,
        [employee_id, clientId]
      );
    }

    res.json({ success: true, document: doc });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Modificar estado / notas del documento (Aprobar/Rechazar solicitudes)
app.put('/api/clients/:clientId/hr-documents/:docId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, docId } = req.params;
    const { status, notes, file_url, admin_notes, return_date } = req.body;

    const result = await pool.query(
      `UPDATE hr_documents 
       SET status = COALESCE($1, status), 
           notes = COALESCE($2, notes), 
           file_url = COALESCE($3, file_url),
           admin_notes = COALESCE($4, admin_notes),
           return_date = COALESCE($5, return_date)
       WHERE id = $6 AND client_id = $7
       RETURNING *`,
      [status, notes, file_url, admin_notes, return_date, docId, clientId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Documento no encontrado.' });
    }

    const updatedDoc = result.rows[0];
    if (status === 'approved' && (updatedDoc.doc_type === 'vacaciones' || updatedDoc.doc_type === 'permiso' || updatedDoc.doc_type === 'incapacidad')) {
      await pool.query(
        `UPDATE employees SET activity_status = 'inactive' WHERE id = $1 AND client_id = $2`,
        [updatedDoc.employee_id, clientId]
      );
    }

    res.json({ success: true, document: updatedDoc });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Eliminar un documento/solicitud
app.delete('/api/clients/:clientId/hr-documents/:docId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, docId } = req.params;
    const result = await pool.query(
      `DELETE FROM hr_documents WHERE id = $1 AND client_id = $2 RETURNING *`,
      [docId, clientId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Documento no encontrado.' });
    }

    res.json({ success: true, message: 'Documento eliminado con éxito.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: CHAT WEB CORPORATIVO DE EMPLEADOS ---
// Obtener historial de mensajes de un canal
app.get('/api/clients/:clientId/chats/messages', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { channel = 'general', since } = req.query;

    let query = `SELECT id, employee_id, sender_name, message_text, channel, created_at 
                 FROM corporate_chat_messages 
                 WHERE client_id = $1 AND channel = $2`;
    const params: any[] = [clientId, channel];

    if (since && typeof since === 'string' && since.trim() !== '') {
      query += ` AND created_at > $3`;
      params.push(new Date(since as string));
    }

    query += ` ORDER BY created_at ASC LIMIT 100`;

    const result = await pool.query(query, params);
    res.json({ success: true, messages: result.rows });
  } catch (err: any) {
    console.error("[Chat GET API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Enviar un mensaje al canal (con integración de asistente IA)
app.post('/api/clients/:clientId/chats/messages', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { employee_id, sender_name, message_text, channel = 'general' } = req.body;

    if (!sender_name || !message_text) {
      return res.status(400).json({ success: false, error: 'sender_name y message_text son requeridos.' });
    }

    // 1. Guardar el mensaje del empleado en la BD
    const result = await pool.query(
      `INSERT INTO corporate_chat_messages (client_id, employee_id, sender_name, message_text, channel)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [clientId, employee_id || null, sender_name, message_text, channel]
    );

    const userMessage = result.rows[0];

    // 2. Si el mensaje es en el canal 'asistente' o menciona al asistente con '@asistente', responder con IA
    const isAssistantChannel = (channel === 'asistente');
    const mentionsAssistant = message_text.toLowerCase().includes('@asistente');

    if (isAssistantChannel || mentionsAssistant) {
      // Registrar de forma asíncrona la respuesta del bot para no bloquear la petición del usuario
      setImmediate(async () => {
        try {
          // Obtener configuración del cliente (tenant)
          const clientConfig = await getClientConfigById(clientId as string);
          if (!clientConfig) {
            console.error(`[Chat IA] No se encontró configuración del cliente ${clientId} para la respuesta IA.`);
            return;
          }

          // Instanciar agente
          const agent = new AIAgent(clientConfig);

          // Remover la mención del texto del prompt para que Gemini trabaje más limpio
          const promptText = message_text.replace(/@asistente/gi, '').trim();

          console.log(`[Chat IA] 🤖 Invocando Gemini en chat corporativo. Prompt: "${promptText}"`);
          const agentResponse = await agent.processMessage(promptText, 'corporate-chat');
          
          // Registrar la respuesta del asistente en la base de datos
          await pool.query(
            `INSERT INTO corporate_chat_messages (client_id, employee_id, sender_name, message_text, channel)
             VALUES ($1, NULL, $2, $3, $4)`,
            [clientId, 'Asistente IA 🤖', agentResponse.text, channel]
          );

          console.log(`[Chat IA] ✅ Respuesta de IA registrada en el canal '${channel}': "${agentResponse.text}"`);
        } catch (error: any) {
          console.error("[Chat IA] Error procesando mensaje de IA:", error);
          // Registrar alerta de error en el chat
          await pool.query(
            `INSERT INTO corporate_chat_messages (client_id, employee_id, sender_name, message_text, channel)
             VALUES ($1, NULL, $2, $3, $4)`,
            [clientId, 'Sistema ⚠️', `Error procesando la solicitud de IA: ${error.message}`, channel]
          );
        }
      });
    }

    res.json({ success: true, message: userMessage });
  } catch (err: any) {
    console.error("[Chat POST API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});



}
