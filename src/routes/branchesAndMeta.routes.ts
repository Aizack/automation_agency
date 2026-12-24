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
import { getEffectiveTenantPlan } from '../services/subscriptionService';
import { isSuperAdminUser } from '../config/rolePermissions';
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
import {
  ensurePlatformMasterTemplates,
  ensureTenantOperationalTemplates,
  getTenantTemplateStatuses,
} from '../services/metaTemplateProvisionerService';
import { authRateLimiter, seedRateLimiter } from '../middlewares/rateLimiter';

export function registerBranchesAndMetaRoutes(app: Express) {
  // --- MÓDULO MULTI-SEDE & MULTI-BODEGA (PARENT-CHILD TENANT) ---

  // Helper para garantizar dinámicamente las columnas de sedes en la tabla clients
  const ensureBranchSchema = async () => {
    const queries = [
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS parent_client_id VARCHAR(50);`,
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS branch_name VARCHAR(150);`,
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS is_main_branch BOOLEAN DEFAULT true;`,
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS has_custom_tax_id BOOLEAN DEFAULT false;`,
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS legal_name VARCHAR(200);`,
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS custom_tax_id VARCHAR(50);`,
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS phone VARCHAR(50);`,
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS address VARCHAR(255);`,
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS email VARCHAR(100);`,
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS nit VARCHAR(50);`,
      `ALTER TABLE clients ADD COLUMN IF NOT EXISTS invoice_footer TEXT;`,
      `ALTER TABLE clients ALTER COLUMN phone_number DROP NOT NULL;`,
      `ALTER TABLE clients ALTER COLUMN system_prompt DROP NOT NULL;`
    ];
    for (const q of queries) {
      try {
        await pool.query(q);
      } catch (err: any) {}
    }
  };

  // 1. Obtener sedes sucursales asociadas a la empresa matriz
  app.get('/api/clients/:clientId/branches', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      await ensureBranchSchema();

      const result = await pool.query(
        `SELECT id, name, branch_name, is_main_branch, parent_client_id, phone, address, has_custom_tax_id, legal_name, custom_tax_id, created_at 
         FROM clients 
         WHERE id = $1 
            OR parent_client_id = $1 
            OR id = (SELECT parent_client_id FROM clients WHERE id = $1 AND parent_client_id IS NOT NULL)
            OR (parent_client_id IS NOT NULL AND parent_client_id = (SELECT parent_client_id FROM clients WHERE id = $1 AND parent_client_id IS NOT NULL))
         ORDER BY is_main_branch DESC, name ASC`,
        [clientId]
      );
      res.json({ success: true, branches: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2. Crear una nueva sede/sucursal hija
  app.post('/api/clients/:clientId/branches', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { 
        name, 
        branch_name, 
        phone, 
        address, 
        email, 
        person_type, 
        category, 
        invoice_footer, 
        has_custom_tax_id, 
        legal_name, 
        custom_tax_id 
      } = req.body;

      if (!name || !branch_name) {
        return res.status(400).json({ success: false, error: 'Nombre de empresa y nombre de la sede son obligatorios.' });
      }

      const authReq = req as AuthenticatedRequest;
      const planState = await getEffectiveTenantPlan(String(clientId), {
        isSuperAdminViewer: isSuperAdminUser(authReq.user),
      });
      if (planState.limits.currentBranches >= planState.limits.maxBranches) {
        return res.status(403).json({
          success: false,
          planUpgradeRequired: true,
          error: `Tu ${planState.planName} permite hasta ${planState.limits.maxBranches} sede(s) activa(s). Actualiza tu plan o agrega una sede adicional.`,
        });
      }

      if (Boolean(has_custom_tax_id) && !planState.features.multi_sede_custom_nit) {
        return res.status(403).json({
          success: false,
          planUpgradeRequired: true,
          error: 'Las sedes con NIT independiente y Factus aislado están disponibles exclusivamente desde el Plan Escala.',
        });
      }

      await ensureBranchSchema();

      // Resolver cliente raíz y sus datos tributarios/comerciales por defecto
      const parentCheck = await pool.query('SELECT id, parent_client_id, nit, category, person_type, invoice_footer FROM clients WHERE id = $1', [clientId]);
      const parentRow = parentCheck.rows[0];
      const rootClientId = parentRow?.parent_client_id || clientId;

      const resolvedPersonType = person_type || parentRow?.person_type || 'persona_juridica';
      const resolvedCategory = category || parentRow?.category || 'optica';
      const resolvedInvoiceFooter = invoice_footer || parentRow?.invoice_footer || null;
      const resolvedNit = has_custom_tax_id ? (custom_tax_id || null) : (parentRow?.nit || null);

      const branchId = `branch_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

      const isIndependentNit = Boolean(has_custom_tax_id);
      const branchPlanTier = planState.planTier === 'trial' ? 'escala' : planState.planTier;

      await pool.query(
        `INSERT INTO clients (
          id, parent_client_id, name, branch_name, is_main_branch, phone, phone_number, address, email, 
          person_type, category, invoice_footer, nit, is_activated, has_custom_tax_id, legal_name, custom_tax_id,
          plan_tier, fiscal_mode, has_dian_included, dian_annual_docs_limit, dian_annual_docs_used, payroll_dian_status, payroll_docs_limit, payroll_docs_used
        )
         VALUES ($1, $2, $3, $4, FALSE, $5, $5, $6, $7, $8, $9, $10, $11, TRUE, $12, $13, $14, $15, $16, $17, $18, 0, 'disabled', 0, 0)`,
        [
          branchId, 
          rootClientId, 
          name, 
          branch_name, 
          phone || null, 
          address || null, 
          email || null,
          resolvedPersonType,
          resolvedCategory,
          resolvedInvoiceFooter,
          resolvedNit,
          isIndependentNit, 
          legal_name || name, 
          custom_tax_id || null,
          branchPlanTier,
          isIndependentNit ? 'disabled' : (planState.fiscalMode || 'disabled'),
          isIndependentNit ? false : planState.hasDian,
          0
        ]
      );

      // Replicar automáticamente todos los administradores del negocio matriz a la nueva sede
      try {
        await pool.query(
          `INSERT INTO user_client_roles (user_id, client_id, role, permissions_json)
           SELECT ucr.user_id, $1, ucr.role, ucr.permissions_json
           FROM user_client_roles ucr
           WHERE ucr.client_id = $2 AND ucr.role IN ('admin', 'admin_tenant', 'gerente')
           ON CONFLICT (user_id, client_id, role) DO NOTHING`,
          [branchId, rootClientId]
        );
      } catch (branchSyncErr) {
        console.warn('[Branch Create] Warning replicando administradores:', branchSyncErr);
      }

      res.json({ 
        success: true, 
        message: `Sede "${branch_name}" creada exitosamente.`,
        branch: { 
          id: branchId, 
          name, 
          branch_name, 
          parent_client_id: rootClientId,
          phone,
          address,
          email,
          person_type: resolvedPersonType,
          category: resolvedCategory,
          has_custom_tax_id: Boolean(has_custom_tax_id),
          legal_name: legal_name || name,
          custom_tax_id: custom_tax_id || null
        }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3. Consulta de Stock Inter-Sedes de un producto o SKU
  app.get('/api/clients/:clientId/products/cross-branch-stock', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const productName = (req.query.name as string) || '';
      const sku = (req.query.sku as string) || '';

      const queryParams: any[] = [clientId];
      let sql = `SELECT p.id as product_id, p.name, p.sku, p.brand, p.stock, p.price, p.image_url, c.id as client_id, COALESCE(c.branch_name, c.name) as branch_name, c.is_main_branch
         FROM products p
         JOIN clients c ON p.client_id = c.id
         WHERE (c.id = $1 OR c.parent_client_id = $1 OR c.parent_client_id = (SELECT parent_client_id FROM clients WHERE id = $1 AND parent_client_id IS NOT NULL))`;

      if (productName || sku) {
        queryParams.push(`%${productName}%`, sku);
        sql += ` AND (
          (LOWER(p.name) LIKE LOWER($2) AND $2 != '% %') OR 
          (LOWER(p.sku) = LOWER($3) AND $3 != '') OR
          (LOWER(p.brand) LIKE LOWER($2) AND $2 != '% %')
        )`;
      }

      sql += ` ORDER BY c.is_main_branch DESC, c.name ASC, p.name ASC`;

      const result = await pool.query(sql, queryParams);
      res.json({ success: true, cross_stock: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3.5 Buscador Global Superior (Inventario, Facturas, Clientes, Citas)
  app.get('/api/clients/:clientId/global-search', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const q = ((req.query.q as string) || '').trim();

      if (!q || q.length < 2) {
        return res.json({ success: true, products: [], invoices: [], clients: [], appointments: [] });
      }

      const searchTerm = `%${q.toLowerCase()}%`;

      // 1. Products
      const prodsRes = await pool.query(
        `SELECT id, name, sku, brand, stock, price, image_url 
         FROM products 
         WHERE client_id = $1 AND (LOWER(name) LIKE $2 OR LOWER(COALESCE(sku,'')) LIKE $2 OR LOWER(COALESCE(brand,'')) LIKE $2)
         ORDER BY name ASC LIMIT 6`,
        [clientId, searchTerm]
      );

      // 2. Invoices / Sales
      const invsRes = await pool.query(
        `SELECT id, invoice_number, client_name, total, created_at
         FROM sales 
         WHERE client_id = $1 AND (LOWER(COALESCE(invoice_number,'')) LIKE $2 OR LOWER(COALESCE(client_name,'')) LIKE $2)
         ORDER BY created_at DESC LIMIT 6`,
        [clientId, searchTerm]
      );

      // 3. CRM Clients / Patients
      const clientsRes = await pool.query(
        `SELECT id, name, phone, email, document_number
         FROM client_contacts 
         WHERE client_id = $1 AND (LOWER(name) LIKE $2 OR LOWER(COALESCE(phone,'')) LIKE $2 OR LOWER(COALESCE(document_number,'')) LIKE $2)
         ORDER BY name ASC LIMIT 6`,
        [clientId, searchTerm]
      );

      // 4. Appointments / Citas
      const apptsRes = await pool.query(
        `SELECT id, patient_name, doctor_name, appointment_date, appointment_time, status
         FROM optometry_appointments 
         WHERE client_id = $1 AND (LOWER(patient_name) LIKE $2 OR LOWER(COALESCE(doctor_name,'')) LIKE $2)
         ORDER BY appointment_date DESC LIMIT 6`,
        [clientId, searchTerm]
      );

      res.json({
        success: true,
        products: prodsRes.rows,
        invoices: invsRes.rows,
        clients: clientsRes.rows,
        appointments: apptsRes.rows
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. Trasladar un empleado a otra sede registrando auditoría
  app.post('/api/clients/:clientId/employees/:employeeId/transfer', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, employeeId } = req.params;
      const { to_client_id, reason } = req.body;
      const reqUser = (req as any).user;
      const userName = reqUser?.name || reqUser?.username || reqUser?.email || 'Administrador ERP';

      if (!to_client_id) {
        return res.status(400).json({ success: false, error: 'Debe especificar la sede de destino.' });
      }

      await pool.query(
        `UPDATE employees SET client_id = $1 WHERE id = $2`,
        [to_client_id, employeeId]
      );

      await pool.query(
        `INSERT INTO employee_branch_transfers (employee_id, from_client_id, to_client_id, transferred_by_user_name, reason)
         VALUES ($1, $2, $3, $4, $5)`,
        [employeeId, clientId, to_client_id, userName, reason || 'Reubicación de personal']
      );

      res.json({ success: true, message: 'Empleado trasladado de sede exitosamente conservando su historial previo.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 5. Traspaso individual de mercancía e inventario entre sedes
  app.post('/api/clients/:clientId/inventory/transfer', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { to_client_id, product_id, product_name, quantity, notes } = req.body;
      const reqUser = (req as any).user;
      const userName = reqUser?.name || reqUser?.username || reqUser?.email || 'Usuario ERP';
      const qty = parseFloat(quantity) || 0;

      if (!to_client_id || !product_id || qty <= 0) {
        return res.status(400).json({ success: false, error: 'Parámetros de traspaso incompletos.' });
      }

      const transferCode = `TRP-${Date.now().toString().slice(-6)}`;

      // Direct source product lookup
      const srcProdRes = await pool.query(
        `SELECT * FROM products WHERE id = $1 AND client_id = $2`,
        [product_id, clientId]
      );

      if (srcProdRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Producto de origen no encontrado.' });
      }

      const srcProd = srcProdRes.rows[0];

      await pool.query(
        `UPDATE products SET stock = GREATEST(0, stock - $1) WHERE id = $2 AND client_id = $3`,
        [qty, product_id, clientId]
      );

      const destProdRes = await pool.query(
        `SELECT id FROM products WHERE client_id = $1 AND (id = $2 OR (sku IS NOT NULL AND sku != '' AND LOWER(sku) = LOWER($3)) OR LOWER(name) = LOWER($4)) LIMIT 1`,
        [to_client_id, product_id, srcProd.sku || '', srcProd.name]
      );

      let destProdId = '';
      if (destProdRes.rows.length > 0) {
        destProdId = destProdRes.rows[0].id;
        await pool.query(
          `UPDATE products SET stock = stock + $1 WHERE id = $2`,
          [qty, destProdId]
        );
      } else {
        const insertRes = await pool.query(
          `INSERT INTO products (client_id, name, brand, sku, description, price, cost_price, color, material, style, stock, min_stock, image_url, attributes, has_variants) 
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
          [
            to_client_id,
            srcProd.name,
            srcProd.brand || null,
            srcProd.sku || null,
            srcProd.description || null,
            srcProd.price || 0,
            srcProd.cost_price || 0,
            srcProd.color || null,
            srcProd.material || null,
            srcProd.style || null,
            qty,
            srcProd.min_stock || 1,
            srcProd.image_url || null,
            srcProd.attributes ? (typeof srcProd.attributes === 'string' ? srcProd.attributes : JSON.stringify(srcProd.attributes)) : null,
            Boolean(srcProd.has_variants)
          ]
        );
        destProdId = insertRes.rows[0].id;
      }

      // Copiar/sincronizar variantes en product_variants
      const srcVarsRes = await pool.query(`SELECT * FROM product_variants WHERE product_id = $1`, [product_id]);
      if (srcVarsRes.rows.length > 0) {
        for (const v of srcVarsRes.rows) {
          const destVarCheck = await pool.query(
            `SELECT id FROM product_variants WHERE product_id = $1 AND (LOWER(variant_name) = LOWER($2) OR (sku IS NOT NULL AND sku != '' AND LOWER(sku) = LOWER($3))) LIMIT 1`,
            [destProdId, v.variant_name || '', v.sku || '']
          );
          if (destVarCheck.rows.length > 0) {
            await pool.query(`UPDATE product_variants SET stock = stock + $1 WHERE id = $2`, [v.stock || 0, destVarCheck.rows[0].id]);
          } else {
            await pool.query(
              `INSERT INTO product_variants (product_id, client_id, variant_name, color_hex, sku, price, cost_price, stock, min_stock, image_url)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
              [
                destProdId,
                to_client_id,
                v.variant_name || null,
                v.color_hex || null,
                v.sku || null,
                v.price || 0,
                v.cost_price || 0,
                v.stock || 0,
                v.min_stock || 1,
                v.image_url || null
              ]
            );
          }
        }
      }

      await pool.query(
        `INSERT INTO inventory_transfers (transfer_code, from_client_id, to_client_id, product_id, product_name, quantity, status, requested_by_user, notes)
         VALUES ($1, $2, $3, $4, $5, $6, 'completed', $7, $8)`,
        [transferCode, clientId, to_client_id, product_id, srcProd.name, qty, userName, notes || null]
      );

      res.json({ success: true, message: `Traspaso #${transferCode} completado exitosamente de ${qty} unidad(es).` });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 6. Traspaso masivo (Bulk Transfer) de mercancía entre sedes
  app.post('/api/clients/:clientId/inventory/bulk-transfer', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { to_client_id, items, notes } = req.body;
      const reqUser = (req as any).user;
      const userName = reqUser?.name || reqUser?.username || reqUser?.email || 'Usuario ERP';

      if (!to_client_id || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ success: false, error: 'Seleccione al menos un producto y la sede de destino.' });
      }

      const bulkTransferCode = `TRP-MAS-${Date.now().toString().slice(-6)}`;
      let transferredCount = 0;

      for (const item of items) {
        const prodId = item.product_id;
        const qty = parseFloat(item.quantity) || 0;

        if (!prodId || qty <= 0) continue;

        const srcRes = await pool.query(`SELECT * FROM products WHERE id = $1 AND client_id = $2`, [prodId, clientId]);
        if (srcRes.rows.length === 0) continue;
        const srcProd = srcRes.rows[0];

        // Deduct source stock
        await pool.query(`UPDATE products SET stock = GREATEST(0, stock - $1) WHERE id = $2 AND client_id = $3`, [qty, prodId, clientId]);

        // Destination match or copy
        const destRes = await pool.query(
          `SELECT id FROM products WHERE client_id = $1 AND (id = $2 OR (sku IS NOT NULL AND sku != '' AND LOWER(sku) = LOWER($3)) OR LOWER(name) = LOWER($4)) LIMIT 1`,
          [to_client_id, prodId, srcProd.sku || '', srcProd.name]
        );

        let destProdId = '';
        if (destRes.rows.length > 0) {
          destProdId = destRes.rows[0].id;
          await pool.query(`UPDATE products SET stock = stock + $1 WHERE id = $2`, [qty, destProdId]);
        } else {
          const insertRes = await pool.query(
            `INSERT INTO products (client_id, name, brand, sku, description, price, cost_price, color, material, style, stock, min_stock, image_url, attributes, has_variants) 
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
            [
              to_client_id,
              srcProd.name,
              srcProd.brand || null,
              srcProd.sku || null,
              srcProd.description || null,
              srcProd.price || 0,
              srcProd.cost_price || 0,
              srcProd.color || null,
              srcProd.material || null,
              srcProd.style || null,
              qty,
              srcProd.min_stock || 1,
              srcProd.image_url || null,
              srcProd.attributes ? (typeof srcProd.attributes === 'string' ? srcProd.attributes : JSON.stringify(srcProd.attributes)) : null,
              Boolean(srcProd.has_variants)
            ]
          );
          destProdId = insertRes.rows[0].id;
        }

        // Transfer/replicate variants
        const srcVarsRes = await pool.query(`SELECT * FROM product_variants WHERE product_id = $1`, [prodId]);
        if (srcVarsRes.rows.length > 0) {
          for (const v of srcVarsRes.rows) {
            const destVarCheck = await pool.query(
              `SELECT id FROM product_variants WHERE product_id = $1 AND (LOWER(variant_name) = LOWER($2) OR (sku IS NOT NULL AND sku != '' AND LOWER(sku) = LOWER($3))) LIMIT 1`,
              [destProdId, v.variant_name || '', v.sku || '']
            );
            if (destVarCheck.rows.length > 0) {
              await pool.query(`UPDATE product_variants SET stock = stock + $1 WHERE id = $2`, [v.stock || 0, destVarCheck.rows[0].id]);
            } else {
              await pool.query(
                `INSERT INTO product_variants (product_id, client_id, variant_name, color_hex, sku, price, cost_price, stock, min_stock, image_url)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
                [
                  destProdId,
                  to_client_id,
                  v.variant_name || null,
                  v.color_hex || null,
                  v.sku || null,
                  v.price || 0,
                  v.cost_price || 0,
                  v.stock || 0,
                  v.min_stock || 1,
                  v.image_url || null
                ]
              );
            }
          }
        }

        // Log audit item
        await pool.query(
          `INSERT INTO inventory_transfers (transfer_code, from_client_id, to_client_id, product_id, product_name, quantity, status, requested_by_user, notes)
           VALUES ($1, $2, $3, $4, $5, $6, 'completed', $7, $8)`,
          [bulkTransferCode, clientId, to_client_id, prodId, srcProd.name, qty, userName, notes || 'Traslado masivo de inventario']
        );

        transferredCount++;
      }

      res.json({
        success: true,
        message: `Traslado masivo #${bulkTransferCode} completado exitosamente para ${transferredCount} producto(s).`
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- ENDPOINT DE SIMULACIÓN Y PRUEBAS DE DOMICILIOS ---
  app.post('/api/v1/test/deliveries/simulate-status', async (req: Request, res: Response) => {
    try {
      const { clientId, invoiceNumber, status, driverName, driverPhone, address, trackingUrl } = req.body;
      if (!clientId || !invoiceNumber || !status) {
        return res.status(400).json({ success: false, error: 'clientId, invoiceNumber y status son requeridos.' });
      }

      const validStatuses = ['pending', 'assigned', 'in_transit', 'delivered', 'failed'];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ success: false, error: `Estado inválido. Válidos: ${validStatuses.join(', ')}` });
      }

      const upsertRes = await pool.query(
        `INSERT INTO deliveries (client_id, invoice_number, status, driver_name, driver_phone, address, tracking_url, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (client_id, invoice_number) DO UPDATE SET
           status = EXCLUDED.status,
           driver_name = COALESCE(EXCLUDED.driver_name, deliveries.driver_name),
           driver_phone = COALESCE(EXCLUDED.driver_phone, deliveries.driver_phone),
           address = COALESCE(EXCLUDED.address, deliveries.address),
           tracking_url = COALESCE(EXCLUDED.tracking_url, deliveries.tracking_url),
           updated_at = NOW()
         RETURNING *`,
        [clientId, invoiceNumber, status, driverName || null, driverPhone || null, address || null, trackingUrl || null]
      );

      res.json({
        success: true,
        message: `Estado del domicilio para factura ${invoiceNumber} actualizado a '${status}' exitosamente.`,
        delivery: upsertRes.rows[0]
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- OPTIMIZADOR DE COSTOS / PLANTILLAS DE PREGUNTAS FRECUENTES ($0 TOKENS) ---

  // 1. Obtener plantillas frecuentes de un cliente
  app.get('/api/clients/:clientId/faq-templates', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const templates = await FaqMiningService.getTemplatesByClient(clientId);
      res.json({ success: true, templates });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2. Ejecutar minería manual de plantillas desde el historial de interacciones
  app.post('/api/clients/:clientId/faq-templates/mine', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const result = await FaqMiningService.mineTemplatesFromInteractions(clientId);
      const templates = await FaqMiningService.getTemplatesByClient(clientId);
      res.json({ 
        success: true, 
        message: `Análisis completado: ${result.createdCount} plantillas nuevas descubiertas, ${result.updatedCount} actualizadas.`, 
        createdCount: result.createdCount,
        updatedCount: result.updatedCount,
        templates 
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3. Modificar o activar/desactivar una plantilla
  app.put('/api/clients/:clientId/faq-templates/:templateId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const templateId = String(req.params.templateId);
      const { responseText, isActive, intentTitle } = req.body;
      const updated = await FaqMiningService.updateTemplate(clientId, templateId, { responseText, isActive, intentTitle });
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Plantilla no encontrada o no pertenece a este tenant.' });
      }
      res.json({ success: true, message: 'Plantilla actualizada exitosamente.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. Eliminar una plantilla
  app.delete('/api/clients/:clientId/faq-templates/:templateId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const templateId = String(req.params.templateId);
      const deleted = await FaqMiningService.deleteTemplate(clientId, templateId);
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'Plantilla no encontrada o no pertenece a este tenant.' });
      }
      res.json({ success: true, message: 'Plantilla eliminada exitosamente.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- RUTAS PÚBLICAS LEGALES (CUMPLIMIENTO META REVIEW & HABEAS DATA) ---
  app.get(['/privacy', '/privacidad'], (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(getPrivacyPolicyHTML());
  });

  app.get(['/terms', '/terminos'], (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(getTermsOfServiceHTML());
  });

  // --- ENDPOINTS META WHATSAPP CLOUD API & WEBHOOK ---
  
  // 1. Verificación del Webhook de Meta (GET /api/v1/meta/webhook)
  app.get('/api/v1/meta/webhook', (req: Request, res: Response) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const expectedToken = process.env.META_WEBHOOK_VERIFY_TOKEN || 'frant_verify_token_2026';

    if (mode === 'subscribe' && (token === expectedToken || token === 'frant_verify_token_2026' || token === 'frant_verify_token')) {
      console.log('[Meta Webhook Challenge] ✅ Webhook verificado exitosamente por Meta.');
      return res.status(200).send(challenge);
    }

    console.warn('[Meta Webhook Challenge] ❌ Fallo de verificación de token.');
    return res.sendStatus(403);
  });

  // 2. Recepción de Eventos y Mensajes de Meta (POST /api/v1/meta/webhook)
  app.post('/api/v1/meta/webhook', async (req: Request, res: Response) => {
    res.sendStatus(200);
    await MetaWhatsAppService.processIncomingMetaWebhook(req.body);
  });

  // 2.1 Endpoint Cifrado Oficial de WhatsApp Flows (POST /api/v1/meta/flow-endpoint)
  app.post('/api/v1/meta/flow-endpoint', async (req: Request, res: Response) => {
    try {
      const { verifyMetaFlowSignature, FlowDecryptionError } = await import('../services/whatsappFlowCryptoService');
      const { processEncryptedOwnerFlowRequest } = await import('../services/whatsappOwnerFlowService');

      const rawBody: Buffer | undefined = (req as any).rawBody instanceof Buffer ? (req as any).rawBody : undefined;
      const sigHeader = req.headers['x-hub-signature-256'] as string | undefined;
      if (!verifyMetaFlowSignature(rawBody, sigHeader)) {
        console.warn('[WA Flow Endpoint] ❌ Firma x-hub-signature-256 inválida.');
        return res.status(432).send('Invalid signature');
      }

      const encryptedResponse = await processEncryptedOwnerFlowRequest(req.body || {});
      res.setHeader('Content-Type', 'text/plain');
      return res.status(200).send(encryptedResponse);
    } catch (err: any) {
      if (err?.name === 'FlowDecryptionError') {
        console.warn('[WA Flow Endpoint] 🔄 Error de descifrado (HTTP 421 para refrescar llave Meta):', err?.message);
        return res.status(421).send('Decryption error');
      }
      console.error('[WA Flow Endpoint] ❌ Error interno:', err?.message || err);
      return res.status(500).send('Internal Server Error');
    }
  });

  // 3. Callback de Embedded Signup OAuth (POST /api/v1/meta/oauth/callback)
  app.post('/api/v1/meta/oauth/callback', authenticateToken as any, async (req: Request, res: Response) => {
    try {
      const { clientId, code, phoneNumberId, wabaId } = req.body;
      if (!clientId || !code) {
        return res.status(400).json({ success: false, error: 'clientId y code son requeridos.' });
      }

      const result = await MetaWhatsAppService.exchangeEmbeddedSignupCode(clientId, code, phoneNumberId, wabaId);
      if (!result.success) {
        return res.status(400).json({ success: false, error: result.error });
      }

      res.json({ success: true, message: 'Cuenta de Meta del cliente configurada exitosamente.', data: result.data });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3.1 Desvincular Meta WhatsApp de un Cliente (POST /api/v1/meta/disconnect)
  app.post('/api/v1/meta/disconnect', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.body;
      if (!clientId) {
        return res.status(400).json({ success: false, error: 'clientId es requerido.' });
      }
      await pool.query(
        `UPDATE clients 
         SET meta_wa_token = NULL, 
             meta_phone_number_id = NULL, 
             meta_waba_id = NULL, 
             updated_at = NOW() 
         WHERE id = $1`,
        [clientId]
      );
      res.json({ success: true, message: 'Canal de Meta WhatsApp desvinculado exitosamente.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. Webhook Autónomo de Eliminación de Datos de Meta (POST /api/v1/meta/data-deletion)
  app.post('/api/v1/meta/data-deletion', async (req: Request, res: Response) => {
    try {
      const confirmationCode = `DEL_FRANT_${Date.now()}`;
      console.log(`[Meta Data Deletion] Solicitud recibida de Meta. Código de confirmación: ${confirmationCode}`);
      
      // Responder según especificación oficial de Meta for Developers
      return res.json({
        url: `https://frant.app/privacy?confirmation_code=${confirmationCode}`,
        confirmation_code: confirmationCode
      });
    } catch (err: any) {
      console.error('[Meta Data Deletion Error]:', err);
      return res.status(500).json({ error: 'Error procesando eliminación de datos.' });
    }
  });

  // 4.1 Endpoint de Ejecución cURL para Meta App Review (POST /api/v1/meta/execute-curl)
  app.post('/api/v1/meta/execute-curl', async (req: Request, res: Response) => {
    try {
      const { curlCommand, url, method, token, headers, body } = req.body;
      
      let targetUrl = url;
      let targetMethod = method || 'POST';
      let targetToken = token;
      let targetBody = body;
      const targetHeaders = headers || {};

      if (curlCommand && typeof curlCommand === 'string') {
        const cleanCmd = curlCommand.replace(/`\r?\n/g, ' ').replace(/\\\r?\n/g, ' ');
        const urlMatch = cleanCmd.match(/https:\/\/graph\.facebook\.com[^\s'"`\\]+/);
        if (urlMatch) {
          targetUrl = urlMatch[0];
        }
        const authMatch = cleanCmd.match(/Bearer\s+([A-Za-z0-9_\-\.]+)/i);
        if (authMatch) {
          targetToken = authMatch[1];
        }

        const idxD = cleanCmd.indexOf('-d');
        if (idxD !== -1) {
          const afterD = cleanCmd.substring(idxD + 2).trim();
          let rawBody = afterD;
          if (afterD.startsWith("'") || afterD.startsWith('"')) {
            const quoteChar = afterD[0];
            const lastQuoteIdx = afterD.lastIndexOf(quoteChar);
            if (lastQuoteIdx > 0) {
              rawBody = afterD.substring(1, lastQuoteIdx);
            } else {
              rawBody = afterD.substring(1);
            }
          }
          const cleaned = rawBody.replace(/\\"/g, '"').replace(/\\'/g, "'").replace(/`/g, '').trim();
          try {
            targetBody = JSON.parse(cleaned);
          } catch (e) {
            console.warn('[cURL Parse Error] Fallback a cuerpo procesado:', e);
            targetBody = cleaned;
          }
        }
      }

      if (!targetUrl) {
        return res.status(400).json({ success: false, error: 'URL de Meta Graph API no especificada.' });
      }

      const reqHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        ...targetHeaders
      };
      if (targetToken) {
        reqHeaders['Authorization'] = `Bearer ${targetToken}`;
      }

      const startTime = Date.now();
      const metaResponse = await fetch(targetUrl, {
        method: targetMethod,
        headers: reqHeaders,
        body: typeof targetBody === 'object' ? JSON.stringify(targetBody) : targetBody
      });
      const durationMs = Date.now() - startTime;

      const resData = await metaResponse.json().catch(() => null);

      return res.status(metaResponse.status).json({
        success: metaResponse.ok,
        status: metaResponse.status,
        statusText: metaResponse.statusText,
        durationMs,
        data: resData
      });
    } catch (err: any) {
      console.error('[cURL Execution Error]:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 5. Endpoint para Registrar Número de Teléfono en Meta Graph API (POST /api/v1/meta/register-number)
  app.post('/api/v1/meta/register-number', async (req: Request, res: Response) => {
    try {
      const { phoneNumberId, token, pin } = req.body;
      const targetPhoneId = phoneNumberId || process.env.META_PHONE_NUMBER_ID;
      const targetToken = token || process.env.META_WA_TOKEN;

      if (!targetPhoneId || !targetToken) {
        return res.status(400).json({ success: false, error: 'phoneNumberId y token de Meta son requeridos.' });
      }

      const result = await MetaWhatsAppService.registerPhoneNumber(targetPhoneId, targetToken, pin || '123456');
      if (!result.success) {
        return res.status(400).json({ success: false, error: result.error });
      }

      return res.json({ success: true, message: 'Número de teléfono registrado y activado exitosamente en Meta Cloud API.', data: result.data });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 6. Estado y auto-aprovisionamiento de plantillas UTILITY en WABA de Meta
  app.get(
    '/api/clients/:clientId/meta/templates-status',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const status = await getTenantTemplateStatuses(String(req.params.clientId));
        res.json({ success: true, ...status });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  app.post(
    '/api/clients/:clientId/meta/provision-templates',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const results =
          clientId === 'admin' || clientId === 'client_admin'
            ? await ensurePlatformMasterTemplates()
            : await ensureTenantOperationalTemplates(clientId);
        res.json({ success: true, templates: results });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

}
