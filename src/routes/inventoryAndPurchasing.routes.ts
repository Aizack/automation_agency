import { Express, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import * as XLSX from 'xlsx';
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
import { recordPurchaseOrderAccountingEntry } from '../services/accountingAutomationService';
import { requirePlanFeature } from '../middlewares/planFeatureMiddleware';
import { syncProductVariantsPreservingIds } from '../services/productVariantSyncService';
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

export function registerInventoryAndPurchasingRoutes(app: Express) {
// --- SAAS ERP: PRODUCTOS / INVENTARIO ---
const resolveProductClientId = (clientId: string | string[] | undefined): string => {
  const strId = Array.isArray(clientId) ? clientId[0] : (clientId || '');
  if (!strId || strId === 'undefined' || strId === 'admin') {
    return 'client_test_optica';
  }
  return strId;
};

// Obtener todos los productos (con columnas de costo, alarmas de stock, descuentos promocionales y variantes)
app.get('/api/clients/:clientId/products', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const targetClientId = resolveProductClientId(req.params.clientId);
    const result = await pool.query(
      `SELECT id, name, sku, description, price, stock, cost_price, min_stock, supplier_name, supplier_phone, brand, material, style, color, promo_discount, category_id, attributes, has_variants, image_url, product_type,
              COALESCE(tax_type, 'IVA') as tax_type, COALESCE(tax_rate, 0) as tax_rate, COALESCE(tax_included, true) as tax_included,
              COALESCE(income_puc_code, '413501') as income_puc_code, COALESCE(inventory_puc_code, '143501') as inventory_puc_code, COALESCE(cogs_puc_code, '613501') as cogs_puc_code,
              created_at 
       FROM products 
       WHERE client_id = $1 
       ORDER BY created_at DESC`,
      [targetClientId]
    );

    const variantsRes = await pool.query(
      `SELECT pv.id, pv.product_id, pv.variant_name, pv.color_hex, pv.sku, pv.stock, pv.min_stock, pv.image_url, pv.formula 
       FROM product_variants pv
       JOIN products p ON pv.product_id = p.id
       WHERE p.client_id = $1 
       ORDER BY pv.variant_name ASC`,
      [targetClientId]
    );

    const variantsMap = new Map<string, any[]>();
    for (const v of variantsRes.rows) {
      if (!variantsMap.has(v.product_id)) variantsMap.set(v.product_id, []);
      variantsMap.get(v.product_id)!.push(v);
    }

    const productsWithVariants = result.rows.map(p => {
      const pVariants = variantsMap.get(p.id) || [];
      const totalVariantStock = pVariants.reduce((sum, v) => sum + (parseInt(v.stock) || 0), 0);
      return {
        ...p,
        variants: pVariants,
        stock: p.has_variants ? totalVariantStock : p.stock
      };
    });

    res.json({ success: true, products: productsWithVariants });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Buscar producto individual por SKU (soporta producto base o variante específica)
app.get('/api/clients/:clientId/products/sku/:sku', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const targetClientId = resolveProductClientId(req.params.clientId);
    const { sku } = req.params;

    // 1. Buscar primero en variantes específicas de producto
    const varResult = await pool.query(
      `SELECT pv.id as variant_id, pv.variant_name, pv.sku as variant_sku, pv.stock as variant_stock, pv.image_url as variant_image_url,
              p.id, p.name, p.sku, p.description, p.price, p.stock, p.cost_price, p.min_stock, p.supplier_name, p.supplier_phone, p.brand, p.material, p.style, p.color, p.promo_discount, p.attributes, p.has_variants, p.product_type,
              COALESCE(p.tax_type, 'IVA') as tax_type, COALESCE(p.tax_rate, 0) as tax_rate, COALESCE(p.tax_included, true) as tax_included,
              COALESCE(p.income_puc_code, '413501') as income_puc_code, COALESCE(p.inventory_puc_code, '143501') as inventory_puc_code, COALESCE(p.cogs_puc_code, '613501') as cogs_puc_code
       FROM product_variants pv
       JOIN products p ON pv.product_id = p.id
       WHERE pv.client_id = $1 AND (
         LOWER(pv.sku) = LOWER($2) 
         OR REPLACE(LOWER(pv.sku), '-', '') = REPLACE(LOWER($2), '-', '')
       ) LIMIT 1`,
      [targetClientId, sku]
    );

    if (varResult.rows.length > 0) {
      const row = varResult.rows[0];
      return res.json({ 
        success: true, 
        product: { 
          ...row, 
          variant_id: row.variant_id, 
          variant_name: row.variant_name, 
          stock: row.variant_stock, 
          sku: row.variant_sku,
          image_url: row.variant_image_url || row.image_url
        } 
      });
    }

    // 2. Buscar en producto base
    const result = await pool.query(
      `SELECT id, name, sku, description, price, stock, cost_price, min_stock, supplier_name, supplier_phone, brand, material, style, color, promo_discount, attributes, has_variants, image_url, product_type,
              COALESCE(tax_type, 'IVA') as tax_type, COALESCE(tax_rate, 0) as tax_rate, COALESCE(tax_included, true) as tax_included,
              COALESCE(income_puc_code, '413501') as income_puc_code, COALESCE(inventory_puc_code, '143501') as inventory_puc_code, COALESCE(cogs_puc_code, '613501') as cogs_puc_code
       FROM products 
       WHERE client_id = $1 AND (
         LOWER(sku) = LOWER($2) 
         OR REPLACE(LOWER(sku), '-', '') = REPLACE(LOWER($2), '-', '')
       ) LIMIT 1`,
      [targetClientId, sku]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Producto no encontrado por este código SKU.' });
    }
    res.json({ success: true, product: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Reporte de alerta de stock mínimo
app.get('/api/clients/:clientId/products/low-stock', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const targetClientId = resolveProductClientId(req.params.clientId);
    const result = await pool.query(
      `SELECT id, name, sku, description, price, stock, cost_price, min_stock, supplier_name, supplier_phone, brand, material, style, color, promo_discount, attributes, created_at 
       FROM products 
       WHERE client_id = $1 AND stock <= min_stock 
       ORDER BY stock ASC`,
      [targetClientId]
    );
    res.json({ success: true, products: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const resolveAuditUserName = async (req: Request, clientId: string): Promise<string> => {
  const authUser = (req as any).user;
  if (authUser) {
    if (authUser.name && authUser.name !== 'Administrador ERP' && authUser.name !== 'admin') {
      return authUser.name;
    }
    if (authUser.full_name && authUser.full_name !== 'Administrador ERP') {
      return authUser.full_name;
    }
    if (authUser.employeeId) {
      try {
        const empRes = await pool.query(`SELECT name, last_name FROM employees WHERE id = $1`, [authUser.employeeId]);
        if (empRes.rows.length > 0) {
          const full = `${empRes.rows[0].name} ${empRes.rows[0].last_name || ''}`.trim();
          if (full) return full;
        }
      } catch (e) {}
    }
    if (authUser.userId) {
      try {
        const usrRes = await pool.query(`SELECT full_name, username FROM users WHERE id = $1`, [authUser.userId]);
        if (usrRes.rows.length > 0 && usrRes.rows[0].full_name) {
          return usrRes.rows[0].full_name;
        }
      } catch (e) {}
    }
    if (authUser.username && authUser.username !== 'admin') {
      return authUser.username;
    }
  }

  if (clientId) {
    try {
      const cliRes = await pool.query(`SELECT name, contact_name FROM clients WHERE id = $1`, [clientId]);
      if (cliRes.rows.length > 0) {
        return cliRes.rows[0].contact_name || cliRes.rows[0].name;
      }
    } catch (e) {}
  }
  return 'Administrador de Sede';
};

// Validador estricto de SKU: solo números puros (máximo 8 dígitos numéricos, exactamente 8). Rechaza texto, espacios, signos $
const isValidNumericSku = (val: any): boolean => {
  if (!val || typeof val !== 'string') return false;
  const clean = val.trim();
  return /^[0-9]{8}$/.test(clean);
};

// Crear nuevo producto en inventario (soporta modo simple y modo con variantes de color)
app.post('/api/clients/:clientId/products', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const targetClientId = resolveProductClientId(req.params.clientId);
    const { 
      name, sku, description, price, stock, cost_price, min_stock, supplier_name, supplier_phone, 
      brand, material, style, color, promo_discount, category_id, attributes, available_modifiers, 
      image_url, product_type, has_variants, variants,
      tax_type, tax_rate, tax_included, income_puc_code, inventory_puc_code, cogs_puc_code
    } = req.body;

    const resolvedType = product_type === 'service' ? 'service' : 'product';
    const hasVarBool = Boolean(has_variants);
    const finalStock = resolvedType === 'service' ? (stock || 999999) : (stock ?? 0);

    if (!name || price === undefined) {
      return res.status(400).json({ success: false, error: 'Nombre y precio son requeridos.' });
    }

    const modsJson = available_modifiers ? (typeof available_modifiers === 'string' ? available_modifiers : JSON.stringify(available_modifiers)) : '[]';

    // Regla del sistema: Validar SKU estricto (máximo 8 dígitos numéricos, exactamente 8). Si no cumple o está vacío, generar consecutivo oficial.
    let finalProductSku = isValidNumericSku(sku) ? sku.trim() : null;
    if (!hasVarBool && !finalProductSku) {
      const seqRes = await pool.query(`SELECT nextval('product_sku_seq')::TEXT as next_sku`);
      finalProductSku = seqRes.rows[0].next_sku;
    }

    const parsedTaxRate = tax_rate !== undefined && tax_rate !== null && tax_rate !== '' ? parseFloat(tax_rate) : 0;
    const resolvedTaxType = tax_type || (parsedTaxRate > 0 ? 'IVA' : 'EXENTO');
    const resolvedTaxIncluded = tax_included === undefined ? true : Boolean(tax_included);
    const resolvedIncomePuc = income_puc_code || (resolvedType === 'service' ? '413502' : '413501');
    const resolvedInvPuc = inventory_puc_code || '143501';
    const resolvedCogsPuc = cogs_puc_code || '613501';

    const result = await pool.query(
      `INSERT INTO products (
         client_id, name, sku, description, price, stock, cost_price, min_stock, supplier_name, supplier_phone, brand, material, style, color, promo_discount, category_id, attributes, available_modifiers, image_url, product_type, has_variants,
         tax_type, tax_rate, tax_included, income_puc_code, inventory_puc_code, cogs_puc_code
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27) 
       RETURNING id, name, sku, description, price, stock, cost_price, min_stock, supplier_name, supplier_phone, brand, material, style, color, promo_discount, category_id, attributes, available_modifiers, image_url, product_type, has_variants, tax_type, tax_rate, tax_included, income_puc_code, inventory_puc_code, cogs_puc_code, created_at`,
      [
        targetClientId, name, finalProductSku || null, description || null, price, finalStock, 
        cost_price || 0.00, min_stock || 1, supplier_name || null, supplier_phone || null,
        brand || null, material || null, style || null, color || null, promo_discount || 0.00,
        category_id || null, attributes ? (typeof attributes === 'string' ? attributes : JSON.stringify(attributes)) : '{}',
        modsJson, image_url || null, resolvedType, hasVarBool,
        resolvedTaxType, isNaN(parsedTaxRate) ? 0 : parsedTaxRate, resolvedTaxIncluded, resolvedIncomePuc, resolvedInvPuc, resolvedCogsPuc
      ]
    );

    const insertedProduct = result.rows[0];

    // Si tiene variantes habilitadas, insertarlas en product_variants con SKU numérico consecutivo
    if (hasVarBool && Array.isArray(variants) && variants.length > 0) {
      let firstVariantSku: string | null = null;
      for (let i = 0; i < variants.length; i++) {
        const v = variants[i];
        let vSku = isValidNumericSku(v.sku) ? v.sku.trim() : '';
        if (!vSku) {
          const seqRes = await pool.query(`SELECT nextval('product_sku_seq')::TEXT as next_sku`);
          vSku = seqRes.rows[0].next_sku;
        }
        if (i === 0) firstVariantSku = vSku;

        await pool.query(
          `INSERT INTO product_variants (product_id, client_id, variant_name, color_hex, sku, stock, min_stock, image_url, formula)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [insertedProduct.id, targetClientId, v.variant_name || 'Variante', v.color_hex || null, vSku, parseInt(v.stock) || 0, parseInt(v.min_stock) || 1, v.image_url || null, v.formula ? v.formula.trim() : null]
        );
      }
      if (firstVariantSku && !insertedProduct.sku) {
        await pool.query(`UPDATE products SET sku = $1 WHERE id = $2`, [firstVariantSku, insertedProduct.id]);
        insertedProduct.sku = firstVariantSku;
      }
    }

    // Registrar evento en la bitácora de auditoría
    try {
      const authUser = (req as any).user;
      const userName = await resolveAuditUserName(req, targetClientId);
      await pool.query(`
        INSERT INTO system_audit_logs (client_id, user_id, user_name, user_role, action, module, entity_type, entity_id, description, details)
        VALUES ($1, $2, $3, $4, 'CREAR_PRODUCTO', 'Inventario', 'product', $5, $6, $7)
      `, [
        targetClientId,
        authUser?.userId || authUser?.employeeId || authUser?.id || null,
        userName,
        authUser?.role || 'admin',
        insertedProduct.id,
        `Creación de producto '${name}' (SKU: ${insertedProduct.sku || 'Sin SKU'}) con stock de ${finalStock} Uds a $${parseFloat(price || 0).toLocaleString('es-CO')} COP.`,
        JSON.stringify({ name, sku: insertedProduct.sku, price, stock: finalStock, brand, material, style })
      ]);
    } catch (auditErr) {
      console.error('[Audit Log] Error registrando auditoría de producto:', auditErr);
    }

    res.json({ success: true, product: insertedProduct });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Editar datos del producto (y sus variantes de color)
app.put('/api/clients/:clientId/products/:productId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const targetClientId = resolveProductClientId(req.params.clientId);
    const { productId } = req.params;
    const { 
      name, sku, description, price, stock, cost_price, min_stock, supplier_name, supplier_phone, 
      brand, material, style, color, promo_discount, category_id, attributes, available_modifiers, 
      image_url, product_type, has_variants, variants,
      tax_type, tax_rate, tax_included, income_puc_code, inventory_puc_code, cogs_puc_code
    } = req.body;

    const resolvedType = product_type === 'service' ? 'service' : 'product';
    const hasVarBool = Boolean(has_variants);
    const finalStock = resolvedType === 'service' ? (stock || 999999) : (stock ?? 0);

    if (!name || price === undefined) {
      return res.status(400).json({ success: false, error: 'Nombre y precio son requeridos.' });
    }

    // Si la petición proviene de un colaborador (employee), asegurar que el stock existente permanezca intacto
    const authReq = req as any;
    let effectiveStock = finalStock;
    if (authReq.user && (authReq.user.role === 'employee' || authReq.user.role === 'vendedor' || authReq.user.role === 'recepcion') && resolvedType === 'product') {
      const currentProdRes = await pool.query(
        `SELECT stock FROM products WHERE id = $1 AND client_id = $2`,
        [productId, targetClientId]
      );
      if (currentProdRes.rows.length > 0) {
        effectiveStock = parseInt(currentProdRes.rows[0].stock || '0', 10);
      }
    }

    const modsJson = available_modifiers ? (typeof available_modifiers === 'string' ? available_modifiers : JSON.stringify(available_modifiers)) : '[]';

    // Regla del sistema: Validar SKU estricto en edición. Si no es numérico válido, conservar el existente si es válido o generar nuevo.
    let finalProductSku = isValidNumericSku(sku) ? sku.trim() : null;
    if (!hasVarBool && !finalProductSku) {
      const existing = await pool.query(`SELECT sku FROM products WHERE id = $1 AND client_id = $2`, [productId, targetClientId]);
      if (existing.rows[0]?.sku && isValidNumericSku(existing.rows[0].sku)) {
        finalProductSku = existing.rows[0].sku;
      } else {
        const seqRes = await pool.query(`SELECT nextval('product_sku_seq')::TEXT as next_sku`);
        finalProductSku = seqRes.rows[0].next_sku;
      }
    }

    const parsedTaxRate = tax_rate !== undefined && tax_rate !== null && tax_rate !== '' ? parseFloat(tax_rate) : undefined;
    const resolvedTaxType = tax_type || undefined;
    const resolvedTaxIncluded = tax_included === undefined ? undefined : Boolean(tax_included);

    const result = await pool.query(
      `UPDATE products 
       SET name = $1, sku = $2, description = $3, price = $4, stock = $5, 
           cost_price = $6, min_stock = $7, supplier_name = $8, supplier_phone = $9,
           brand = $10, material = $11, style = $12, color = $13, promo_discount = $14,
           category_id = $15, attributes = $16, available_modifiers = $17, image_url = $18, product_type = $19,
           has_variants = $20,
           tax_type = COALESCE($23, tax_type),
           tax_rate = COALESCE($24, tax_rate),
           tax_included = COALESCE($25, tax_included),
           income_puc_code = COALESCE($26, income_puc_code),
           inventory_puc_code = COALESCE($27, inventory_puc_code),
           cogs_puc_code = COALESCE($28, cogs_puc_code)
       WHERE client_id = $21 AND id = $22 
       RETURNING id, name, sku, description, price, stock, cost_price, min_stock, supplier_name, supplier_phone, brand, material, style, color, promo_discount, category_id, attributes, available_modifiers, image_url, product_type, has_variants, tax_type, tax_rate, tax_included, income_puc_code, inventory_puc_code, cogs_puc_code, created_at`,
      [
        name, finalProductSku || null, description || null, price, effectiveStock, 
        cost_price || 0.00, min_stock || 1, supplier_name || null, supplier_phone || null, 
        brand || null, material || null, style || null, color || null, promo_discount || 0.00,
        category_id || null, attributes ? (typeof attributes === 'string' ? attributes : JSON.stringify(attributes)) : '{}',
        modsJson, image_url || null, resolvedType, hasVarBool,
        targetClientId, productId,
        resolvedTaxType || null,
        parsedTaxRate !== undefined && !isNaN(parsedTaxRate) ? parsedTaxRate : null,
        resolvedTaxIncluded !== undefined ? resolvedTaxIncluded : null,
        income_puc_code || null,
        inventory_puc_code || null,
        cogs_puc_code || null
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Producto no encontrado.' });
    }

    // Actualizar variantes preservando UUIDs existentes (evita 500 FK en facturas abiertas)
    if (hasVarBool && Array.isArray(variants)) {
      await syncProductVariantsPreservingIds({
        db: pool,
        productId: String(productId),
        clientId: targetClientId,
        hasVariants: true,
        variants,
        currentProductSku: finalProductSku,
        isValidNumericSku,
      });
    } else if (!hasVarBool) {
      await syncProductVariantsPreservingIds({
        db: pool,
        productId: String(productId),
        clientId: targetClientId,
        hasVariants: false,
        variants: [],
        currentProductSku: finalProductSku,
        isValidNumericSku,
      });
    }
    const updatedProd = result.rows[0];
    if (updatedProd.stock > updatedProd.min_stock) {
      // Resolver alerta si existía activa
      await logger.resolveAlert(
        `stock_low_${productId}`, 
        `El stock del producto "${updatedProd.name}" se ha restablecido a ${updatedProd.stock} unidades (Mínimo: ${updatedProd.min_stock}).`, 
        targetClientId as string
      );
    } else {
      // Si el stock configurado sigue siendo crítico, levantar/actualizar alerta
      await logger.raiseAlert(
        `stock_low_${productId}`, 
        'orange', 
        `El producto "${updatedProd.name}" tiene stock crítico de ${updatedProd.stock} unidades (Mínimo: ${updatedProd.min_stock}).`,
        `ID: ${productId} | Stock actual: ${updatedProd.stock} | Mínimo: ${updatedProd.min_stock}`,
        targetClientId as string
      );
    }

    // Registrar evento en la bitácora de auditoría
    try {
      const authUser = (req as any).user;
      const userName = await resolveAuditUserName(req, targetClientId);
      await pool.query(`
        INSERT INTO system_audit_logs (client_id, user_id, user_name, user_role, action, module, entity_type, entity_id, description, details)
        VALUES ($1, $2, $3, $4, 'MODIFICAR_PRODUCTO', 'Inventario', 'product', $5, $6, $7)
      `, [
        targetClientId,
        authUser?.userId || authUser?.employeeId || authUser?.id || null,
        userName,
        authUser?.role || 'admin',
        productId,
        `Actualización de datos del producto '${updatedProd.name}' (Stock: ${updatedProd.stock}, Precio: $${parseFloat(updatedProd.price || 0).toLocaleString('es-CO')} COP).`,
        JSON.stringify({ name: updatedProd.name, sku: updatedProd.sku, price: updatedProd.price, stock: updatedProd.stock, promo_discount: updatedProd.promo_discount })
      ]);
    } catch (auditErr) {
      console.error('[Audit Log] Error registrando auditoría de edición de producto:', auditErr);
    }

    res.json({ success: true, product: updatedProd });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Carga masiva de inventario por Excel (.xlsx / .xls) o CSV
const diskUpload = multer({ dest: 'uploads/' });
app.post('/api/clients/:clientId/products/import', authenticateToken as any, authorizeClientAccess as any, diskUpload.single('file'), async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'Debe cargar un archivo Excel (.xlsx) o CSV para importar.' });
    }

    const filePath = req.file.path;
    const origName = (req.file.originalname || '').toLowerCase();
    const isExcel = origName.endsWith('.xlsx') || origName.endsWith('.xls');

    let parsedRows: Array<Record<string, any>> = [];
    try {
      if (isExcel) {
        const workbook = XLSX.readFile(filePath);
        const firstSheet = workbook.SheetNames[0];
        if (!firstSheet) {
          return res.status(400).json({ success: false, error: 'El libro Excel no contiene hojas.' });
        }
        const rawObjects = XLSX.utils.sheet_to_json<Record<string, any>>(workbook.Sheets[firstSheet], { defval: '' });
        parsedRows = rawObjects.map((row) => {
          const norm: Record<string, any> = {};
          for (const [k, v] of Object.entries(row)) {
            norm[String(k).trim().toLowerCase()] = v;
          }
          return norm;
        });
      } else {
        const fileContent = fs.readFileSync(filePath, 'utf-8');
        const lines = fileContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length <= 1) {
          return res.status(400).json({ success: false, error: 'El archivo está vacío o no contiene filas.' });
        }
        const headers = lines[0].split(/[;,]/).map(h => h.trim().replace(/^["']|["']$/g, '').toLowerCase());
        for (let i = 1; i < lines.length; i++) {
          const cells = lines[i].split(/[;,]/).map(c => c.trim().replace(/^["']|["']$/g, ''));
          if (cells.length === 0) continue;
          const obj: Record<string, any> = {};
          headers.forEach((h, idx) => { obj[h] = cells[idx] ?? ''; });
          parsedRows.push(obj);
        }
      }
    } finally {
      try {
        await fs.promises.unlink(filePath);
      } catch (e) {
        console.error("[Multer cleanup] Error unlinking temp file:", e);
      }
    }

    if (parsedRows.length === 0) {
      return res.status(400).json({ success: false, error: 'El archivo no contiene filas válidas para importar.' });
    }

    const pickCol = (row: Record<string, any>, aliases: string[]): any => {
      for (const a of aliases) {
        if (row[a] !== undefined && row[a] !== null && String(row[a]).trim() !== '') return row[a];
      }
      return null;
    };

    const sampleKeys = Object.keys(parsedRows[0] || {});
    const hasName = sampleKeys.some((k) => ['nombre', 'name', 'producto'].includes(k));
    const hasPrice = sampleKeys.some((k) => ['precio', 'price', 'precio_venta'].includes(k));
    if (!hasName || !hasPrice) {
      return res.status(400).json({
        success: false,
        error: 'El archivo debe contener al menos las columnas "nombre" y "precio" (y opcional "stock", "sku", "costo", "iva").'
      });
    }

    let importedCount = 0;
    let errorCount = 0;

    for (let i = 0; i < parsedRows.length; i++) {
      const row = parsedRows[i];
      try {
        const rawName = pickCol(row, ['nombre', 'name', 'producto']);
        const name = rawName ? String(rawName).trim() : '';
        if (!name) {
          errorCount++;
          continue;
        }
        const rawSku = pickCol(row, ['sku', 'codigo', 'código']);
        const sku = rawSku ? String(rawSku).trim() : null;
        const description = pickCol(row, ['descripcion', 'descripción', 'description']);
        const price = parseFloat(String(pickCol(row, ['precio', 'price', 'precio_venta']) || '0').replace(/[^0-9.-]/g, '')) || 0;
        const stock = parseInt(String(pickCol(row, ['stock', 'cantidad', 'inventario']) || '0'), 10) || 0;
        const costPrice = parseFloat(String(pickCol(row, ['costo', 'cost_price', 'costo_compra']) || '0').replace(/[^0-9.-]/g, '')) || 0;
        const minStock = parseInt(String(pickCol(row, ['stock_minimo', 'min_stock']) || '5'), 10) || 5;
        const supplierName = pickCol(row, ['proveedor', 'supplier_name']);
        const supplierPhone = pickCol(row, ['telefono_proveedor', 'supplier_phone']);
        const rawTaxRate = pickCol(row, ['iva', 'tax_rate', 'tarifa_impuesto']);
        const parsedTaxRate = rawTaxRate !== null ? parseFloat(String(rawTaxRate).replace('%', '')) : 0;
        const taxRate = isNaN(parsedTaxRate) ? 0 : parsedTaxRate;
        const taxType = String(pickCol(row, ['tipo_impuesto', 'tax_type']) || (taxRate > 0 ? 'IVA' : 'EXENTO')).toUpperCase();

        if (sku) {
          const checkRes = await pool.query(
            `SELECT id FROM products WHERE client_id = $1 AND sku = $2 LIMIT 1`,
            [clientId, sku]
          );
          if (checkRes.rows.length > 0) {
            await pool.query(
              `UPDATE products 
               SET name = $1, description = $2, price = $3, stock = stock + $4, 
                   cost_price = $5, min_stock = $6, supplier_name = $7, supplier_phone = $8,
                   tax_type = COALESCE($9, tax_type), tax_rate = COALESCE($10, tax_rate)
               WHERE client_id = $11 AND sku = $12`,
              [name, description ? String(description) : null, price, stock, costPrice, minStock, supplierName ? String(supplierName) : null, supplierPhone ? String(supplierPhone) : null, taxType, taxRate, clientId, sku]
            );
            importedCount++;
            continue;
          }
        }

        await pool.query(
          `INSERT INTO products (
             client_id, name, sku, description, price, stock, cost_price, min_stock, supplier_name, supplier_phone, tax_type, tax_rate, tax_included
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true)`,
          [clientId, name, sku, description ? String(description) : null, price, stock, costPrice, minStock, supplierName ? String(supplierName) : null, supplierPhone ? String(supplierPhone) : null, taxType, taxRate]
        );
        importedCount++;
      } catch (err) {
        console.error(`Error importando fila inventario ${i + 1}:`, err);
        errorCount++;
      }
    }

    res.json({ 
      success: true, 
      message: `Importación completada. Exitosos: ${importedCount}, Errores/Omitidos: ${errorCount}` 
    });
  } catch (err: any) {
    console.error("[Import Products API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Eliminar producto
app.delete('/api/clients/:clientId/products/:productId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, productId } = req.params;
    const prodBefore = await pool.query(`SELECT name, sku FROM products WHERE client_id = $1 AND id = $2`, [clientId, productId]);
    const pName = prodBefore.rows[0]?.name || 'Producto';
    const pSku = prodBefore.rows[0]?.sku || '';

    const result = await pool.query(
      `DELETE FROM products WHERE client_id = $1 AND id = $2 RETURNING id`,
      [clientId, productId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Producto no encontrado.' });
    }

    try {
      const authUser = (req as any).user;
      const userName = await resolveAuditUserName(req, clientId as string);
      await pool.query(`
        INSERT INTO system_audit_logs (client_id, user_id, user_name, user_role, action, module, entity_type, entity_id, description, details)
        VALUES ($1, $2, $3, $4, 'ELIMINAR_PRODUCTO', 'Inventario', 'product', $5, $6, $7)
      `, [
        clientId,
        authUser?.userId || authUser?.employeeId || authUser?.id || null,
        userName,
        authUser?.role || 'admin',
        productId,
        `Eliminación del producto '${pName}' (SKU: ${pSku || 'Sin SKU'}).`,
        JSON.stringify({ name: pName, sku: pSku })
      ]);
    } catch (auditErr) {
      console.error('[Audit Log] Error registrando eliminación de producto:', auditErr);
    }

    res.json({ success: true, message: 'Producto eliminado exitosamente.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: CATEGORÍAS DE PRODUCTOS ---
app.get('/api/clients/:clientId/categories', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(
      `SELECT id, name, COALESCE(is_visible_web, true) as is_visible_web, created_at 
       FROM product_categories 
       WHERE client_id = $1 OR client_id = (SELECT id FROM clients WHERE slug = $1 OR username = $1 LIMIT 1) 
       ORDER BY name ASC`,
      [clientId]
    );
    res.json({ success: true, categories: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/clients/:clientId/categories/visibility', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { categories } = req.body;
    if (Array.isArray(categories)) {
      for (const cat of categories) {
        if (cat.id) {
          const isVisible = cat.is_visible_web === true || cat.is_visible_web === 'true' || cat.is_visible_web === 1;
          await pool.query(
            `UPDATE product_categories SET is_visible_web = $1 WHERE id = $2`,
            [isVisible, cat.id]
          );
        }
      }
    }
    res.json({ success: true, message: 'Visibilidad de categorías actualizada con éxito.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/categories', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, error: 'El nombre de la categoría es requerido.' });
    }
    const result = await pool.query(
      `INSERT INTO product_categories (client_id, name, is_visible_web) VALUES ($1, $2, true) RETURNING id, name, is_visible_web, created_at`,
      [clientId, name.trim()]
    );
    res.json({ success: true, category: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/clients/:clientId/categories/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, id } = req.params;
    const result = await pool.query(
      `DELETE FROM product_categories WHERE client_id = $1 AND id = $2 RETURNING id`,
      [clientId, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Categoría no encontrada.' });
    }
    res.json({ success: true, message: 'Categoría eliminada exitosamente.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: PROVEEDORES ---
app.get('/api/clients/:clientId/suppliers', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(
      `SELECT s.id, s.name, s.phone, s.email, s.address, s.contact_name, s.is_laboratory, s.created_at,
              COALESCE(s.document_type, 'NIT') as document_type, s.document_number, s.dv,
              COALESCE(s.tax_regime, 'Responsable de IVA') as tax_regime,
              COALESCE(s.municipality_code, '11001') as municipality_code,
              COALESCE(s.default_puc_code, '220505') as default_puc_code,
              COALESCE(
                json_agg(
                  json_build_object('id', pc.id, 'name', pc.name)
                ) FILTER (WHERE pc.id IS NOT NULL), 
                '[]'
              ) as categories
       FROM suppliers s
       LEFT JOIN supplier_categories sc ON s.id = sc.supplier_id
       LEFT JOIN product_categories pc ON sc.category_id = pc.id
       WHERE s.client_id = $1
       GROUP BY s.id
       ORDER BY s.name ASC`,
      [clientId]
    );
    res.json({ success: true, suppliers: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/suppliers', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('operations_purchases', 'Proveedores & Compras (Plan Escala)'), async (req: Request, res: Response) => {
  const dbClient = await pool.connect();
  try {
    await dbClient.query('BEGIN');
    const { clientId } = req.params;
    const { name, phone, email, address, contact_name, is_laboratory, category_ids, document_type, document_number, dv, tax_regime, municipality_code, default_puc_code } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, error: 'El nombre del proveedor es requerido.' });
    }

    const supplierResult = await dbClient.query(
      `INSERT INTO suppliers (client_id, name, phone, email, address, contact_name, is_laboratory, document_type, document_number, dv, tax_regime, municipality_code, default_puc_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id, name, phone, email, address, contact_name, is_laboratory, document_type, document_number, dv, tax_regime, municipality_code, default_puc_code, created_at`,
      [
        clientId, name.trim(), phone || null, email || null, address || null, contact_name || null, is_laboratory === true,
        document_type || 'NIT', document_number || null, dv || null, tax_regime || 'Responsable de IVA', municipality_code || '11001', default_puc_code || '220505'
      ]
    );
    const newSupplier = supplierResult.rows[0];

    if (category_ids && Array.isArray(category_ids) && category_ids.length > 0) {
      for (const catId of category_ids) {
        await dbClient.query(
          `INSERT INTO supplier_categories (supplier_id, category_id) VALUES ($1, $2)`,
          [newSupplier.id, catId]
        );
      }
    }

    await dbClient.query('COMMIT');
    res.json({ success: true, supplier: newSupplier });
  } catch (err: any) {
    await dbClient.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    dbClient.release();
  }
});

app.put('/api/clients/:clientId/suppliers/:id', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('operations_purchases', 'Proveedores & Compras (Plan Escala)'), async (req: Request, res: Response) => {
  const dbClient = await pool.connect();
  try {
    await dbClient.query('BEGIN');
    const { clientId, id } = req.params;
    const { name, phone, email, address, contact_name, is_laboratory, category_ids, document_type, document_number, dv, tax_regime, municipality_code, default_puc_code } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, error: 'El nombre del proveedor es requerido.' });
    }

    const supplierResult = await dbClient.query(
      `UPDATE suppliers 
       SET name = $1, phone = $2, email = $3, address = $4, contact_name = $5, is_laboratory = $6,
           document_type = COALESCE($9, document_type),
           document_number = $10,
           dv = $11,
           tax_regime = COALESCE($12, tax_regime),
           municipality_code = COALESCE($13, municipality_code),
           default_puc_code = COALESCE($14, default_puc_code)
       WHERE client_id = $7 AND id = $8
       RETURNING id, name, phone, email, address, contact_name, is_laboratory, document_type, document_number, dv, tax_regime, municipality_code, default_puc_code, created_at`,
      [
        name.trim(), phone || null, email || null, address || null, contact_name || null, is_laboratory === true, clientId, id,
        document_type || 'NIT', document_number || null, dv || null, tax_regime || 'Responsable de IVA', municipality_code || '11001', default_puc_code || '220505'
      ]
    );

    if (supplierResult.rows.length === 0) {
      await dbClient.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Proveedor no encontrado.' });
    }

    await dbClient.query(`DELETE FROM supplier_categories WHERE supplier_id = $1`, [id]);

    if (category_ids && Array.isArray(category_ids) && category_ids.length > 0) {
      for (const catId of category_ids) {
        await dbClient.query(
          `INSERT INTO supplier_categories (supplier_id, category_id) VALUES ($1, $2)`,
          [id, catId]
        );
      }
    }

    await dbClient.query('COMMIT');
    res.json({ success: true, supplier: supplierResult.rows[0] });
  } catch (err: any) {
    await dbClient.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    dbClient.release();
  }
});

app.delete('/api/clients/:clientId/suppliers/:id', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('operations_purchases', 'Proveedores & Compras (Plan Escala)'), async (req: Request, res: Response) => {
  try {
    const { clientId, id } = req.params;
    const result = await pool.query(
      `DELETE FROM suppliers WHERE client_id = $1 AND id = $2 RETURNING id`,
      [clientId, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Proveedor no encontrado.' });
    }
    res.json({ success: true, message: 'Proveedor eliminado exitosamente.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: ÓRDENES DE COMPRA ---
app.get('/api/clients/:clientId/purchase-orders', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('operations_purchases', 'Órdenes de Compra (Plan Escala)'), async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(
      `SELECT po.id, po.supplier_id, po.order_number, po.status, po.total_amount, po.delivery_method, 
              po.carrier_name, po.tracking_number, po.shipping_cost, po.notes, po.dispute_notes, po.created_at, po.received_at,
              s.name as supplier_name, s.phone as supplier_phone,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', poi.id, 
                    'product_id', poi.product_id,
                    'product_name', COALESCE(p.name, poi.new_product_data->>'name', 'Producto Nuevo'),
                    'sku', COALESCE(p.sku, NULLIF(poi.new_product_data->>'sku', ''), 'N/A'),
                    'quantity', poi.quantity, 
                    'cost_price', poi.cost_price,
                    'is_new_product', COALESCE(poi.is_new_product, false),
                    'new_product_data', poi.new_product_data,
                    'received_quantity', COALESCE(poi.received_quantity, poi.quantity),
                    'item_status', COALESCE(poi.item_status, 'pendiente')
                  )
                ) FILTER (WHERE poi.id IS NOT NULL),
                '[]'
              ) as items
       FROM purchase_orders po
       LEFT JOIN suppliers s ON po.supplier_id = s.id
       LEFT JOIN purchase_order_items poi ON po.id = poi.purchase_order_id
       LEFT JOIN products p ON poi.product_id = p.id
       WHERE po.client_id = $1
       GROUP BY po.id, po.supplier_id, s.name, s.phone
       ORDER BY po.created_at DESC`,
      [clientId]
    );

    // Mapear estados legados 'pending'/'received' a español 'pendiente'/'recibido'
    const mapped = result.rows.map(po => ({
      ...po,
      status: po.status === 'pending' ? 'pendiente' : po.status === 'received' ? 'recibido' : po.status
    }));

    res.json({ success: true, purchaseOrders: mapped });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/purchase-orders', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('operations_purchases', 'Órdenes de Compra (Plan Escala)'), async (req: Request, res: Response) => {
  const dbClient = await pool.connect();
  try {
    await dbClient.query('BEGIN');
    const { clientId } = req.params;
    const { supplier_id, order_number, delivery_method, carrier_name, tracking_number, shipping_cost, notes, items } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'La orden debe tener al menos un producto.' });
    }

    const finalOrderNumber = order_number?.trim() || 'OC-' + Math.floor(1000 + Math.random() * 9000);
    let totalAmount = 0;
    
    // Validar ítems e incrementar total
    for (const item of items) {
      if (!item.is_new_product && !item.product_id) {
        await dbClient.query('ROLLBACK');
        return res.status(400).json({ success: false, error: 'Cada ítem debe seleccionar un producto existente o definir un producto nuevo.' });
      }
      if (!item.quantity || item.quantity <= 0 || item.cost_price === undefined || item.cost_price < 0) {
        await dbClient.query('ROLLBACK');
        return res.status(400).json({ success: false, error: 'Cada ítem debe incluir cantidad > 0 y costo >= 0.' });
      }
      totalAmount += parseInt(item.quantity) * parseFloat(item.cost_price);
    }

    const poResult = await dbClient.query(
      `INSERT INTO purchase_orders (
         client_id, supplier_id, order_number, status, total_amount, 
         delivery_method, carrier_name, tracking_number, shipping_cost, notes
       ) VALUES ($1, $2, $3, 'pendiente', $4, $5, $6, $7, $8, $9)
       RETURNING id, order_number, status, total_amount, created_at`,
      [
        clientId, supplier_id || null, finalOrderNumber, totalAmount, 
        delivery_method || 'envio_tienda', carrier_name || null, 
        tracking_number || null, shipping_cost || 0.00, notes || null
      ]
    );
    const newOrder = poResult.rows[0];

    for (const item of items) {
      await dbClient.query(
        `INSERT INTO purchase_order_items (
           purchase_order_id, product_id, quantity, cost_price, is_new_product, new_product_data, received_quantity, item_status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          newOrder.id,
          item.is_new_product ? null : item.product_id,
          item.quantity,
          item.cost_price,
          Boolean(item.is_new_product),
          item.is_new_product ? item.new_product_data || null : null,
          item.quantity,
          'pendiente'
        ]
      );
    }

    await dbClient.query('COMMIT');
    res.json({ success: true, purchaseOrder: newOrder });
  } catch (err: any) {
    await dbClient.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    dbClient.release();
  }
});

// Editar Orden de Compra existente en estado Pendiente
app.put('/api/clients/:clientId/purchase-orders/:orderId', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('operations_purchases', 'Órdenes de Compra (Plan Escala)'), async (req: Request, res: Response) => {
  const dbClient = await pool.connect();
  try {
    await dbClient.query('BEGIN');
    const { clientId, orderId } = req.params;
    const { supplier_id, order_number, delivery_method, carrier_name, tracking_number, shipping_cost, notes, items } = req.body;

    const poCheck = await dbClient.query(
      `SELECT id, status FROM purchase_orders WHERE client_id = $1 AND id = $2 FOR UPDATE`,
      [clientId, orderId]
    );

    if (poCheck.rows.length === 0) {
      await dbClient.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Orden de compra no encontrada.' });
    }

    const currentPo = poCheck.rows[0];
    if (currentPo.status === 'recibido' || currentPo.status === 'received') {
      await dbClient.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'No se puede editar una orden de compra que ya ha sido recibida en el inventario.' });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      await dbClient.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'La orden debe tener al menos un producto.' });
    }

    let totalAmount = 0;
    
    for (const item of items) {
      if (!item.is_new_product && !item.product_id) {
        await dbClient.query('ROLLBACK');
        return res.status(400).json({ success: false, error: 'Cada ítem debe seleccionar un producto existente o definir un producto nuevo.' });
      }
      const parsedQty = parseInt(item.quantity);
      const parsedCost = parseFloat(item.cost_price);
      if (isNaN(parsedQty) || parsedQty <= 0 || isNaN(parsedCost) || parsedCost < 0) {
        await dbClient.query('ROLLBACK');
        return res.status(400).json({ success: false, error: 'Cada ítem debe incluir cantidad > 0 y costo >= 0.' });
      }
      totalAmount += parsedQty * parsedCost;
    }

    const updatePoRes = await dbClient.query(
      `UPDATE purchase_orders
       SET supplier_id = $1,
           order_number = COALESCE($2, order_number),
           delivery_method = $3,
           carrier_name = $4,
           tracking_number = $5,
           shipping_cost = $6,
           notes = $7,
           total_amount = $8
       WHERE client_id = $9 AND id = $10
       RETURNING id, order_number, status, total_amount, created_at`,
      [
        supplier_id || null,
        order_number?.trim() || null,
        delivery_method || 'envio_tienda',
        carrier_name || null,
        tracking_number || null,
        shipping_cost === '' ? 0.00 : (parseFloat(shipping_cost) || 0.00),
        notes || null,
        totalAmount,
        clientId,
        orderId
      ]
    );

    await dbClient.query(
      `DELETE FROM purchase_order_items WHERE purchase_order_id = $1`,
      [orderId]
    );

    for (const item of items) {
      await dbClient.query(
        `INSERT INTO purchase_order_items (
           purchase_order_id, product_id, quantity, cost_price, is_new_product, new_product_data, received_quantity, item_status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          orderId,
          item.is_new_product ? null : item.product_id,
          parseInt(item.quantity) || 1,
          parseFloat(item.cost_price) || 0.00,
          Boolean(item.is_new_product),
          item.is_new_product ? (typeof item.new_product_data === 'string' ? item.new_product_data : JSON.stringify(item.new_product_data)) : null,
          parseInt(item.quantity) || 1,
          'pendiente'
        ]
      );
    }

    await dbClient.query('COMMIT');
    res.json({ success: true, purchaseOrder: updatePoRes.rows[0], message: 'Orden de compra actualizada correctamente.' });
  } catch (err: any) {
    await dbClient.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    dbClient.release();
  }
});

// Ruta para declarar Reclamo a Proveedor
app.put('/api/clients/:clientId/purchase-orders/:orderId/dispute', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('operations_purchases', 'Órdenes de Compra (Plan Escala)'), async (req: Request, res: Response) => {
  try {
    const { clientId, orderId } = req.params;
    const { dispute_notes, items } = req.body;

    if (items && Array.isArray(items)) {
      for (const item of items) {
        if (item.id) {
          await pool.query(
            `UPDATE purchase_order_items 
             SET received_quantity = $1, item_status = $2 
             WHERE id = $3 AND purchase_order_id = $4`,
            [item.received_quantity || 0, item.item_status || 'reclamo', item.id, orderId]
          );
        }
      }
    }

    const result = await pool.query(
      `UPDATE purchase_orders 
       SET status = 'reclamo', dispute_notes = $1 
       WHERE client_id = $2 AND id = $3 
       RETURNING *`,
      [dispute_notes || 'Reclamo reportado por falta o discrepancia de mercancía.', clientId, orderId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Orden de compra no encontrada.' });
    }

    res.json({ success: true, message: 'Orden marcada en Reclamo a Proveedor.', purchaseOrder: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/purchase-orders/:orderId/receive', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('operations_purchases', 'Recepción de Compras (Plan Escala)'), async (req: Request, res: Response) => {
  const dbClient = await pool.connect();
  try {
    await dbClient.query('BEGIN');
    const { clientId, orderId } = req.params;
    const {
      reviewed_items,
      supplier_invoice_number,
      subtotal,
      tax_amount,
      withholding_amount,
      payment_status,
      due_date,
      payment_method,
      bank_account_id,
    } = req.body || {}; // Opcional: lista revisada y datos fiscales/tesorería

    // Obtener orden de compra
    const poCheck = await dbClient.query(
      `SELECT id, status, shipping_cost, total_amount FROM purchase_orders WHERE client_id = $1 AND id = $2`,
      [clientId, orderId]
    );

    if (poCheck.rows.length === 0) {
      await dbClient.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Orden de compra no encontrada.' });
    }

    const order = poCheck.rows[0];
    if (order.status === 'recibido' || order.status === 'received') {
      await dbClient.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'Esta orden de compra ya fue recibida.' });
    }

    // Actualizar cantidades revisadas si fueron pasadas y mapear por ID
    const reviewedMap = new Map<string, any>();
    if (reviewed_items && Array.isArray(reviewed_items)) {
      for (const rItem of reviewed_items) {
        if (rItem.id) {
          reviewedMap.set(rItem.id, rItem);
          await dbClient.query(
            `UPDATE purchase_order_items 
             SET received_quantity = $1, item_status = $2 
             WHERE id = $3 AND purchase_order_id = $4`,
            [parseInt(rItem.received_quantity) || 0, rItem.item_status || 'recibido', rItem.id, orderId]
          );
        }
      }
    }

    // Obtener ítems actualizados
    const itemsResult = await dbClient.query(
      `SELECT id, product_id, quantity, cost_price, is_new_product, new_product_data, 
              COALESCE(received_quantity, quantity) as received_quantity
       FROM purchase_order_items 
       WHERE purchase_order_id = $1`,
      [orderId]
    );
    const items = itemsResult.rows;

    const totalUnits = items.reduce((acc, curr) => acc + (curr.received_quantity || 0), 0);
    const extraCostPerUnit = totalUnits > 0 ? parseFloat((parseFloat(order.shipping_cost || '0') / totalUnits).toFixed(2)) : 0;

    const productsReceived: any[] = [];

    // Incrementar stock y actualizar o crear productos
    for (const item of items) {
      const qtyToReceive = parseInt(item.received_quantity) || 0;
      if (qtyToReceive <= 0) continue;

      const finalCostPrice = parseFloat(item.cost_price) + extraCostPerUnit;

      if (item.is_new_product && item.new_product_data) {
        // CREACIÓN DE PRODUCTO NUEVO DESDE EL JSON BORRADOR
        const npData = typeof item.new_product_data === 'string' ? JSON.parse(item.new_product_data) : item.new_product_data;
        const prodName = npData.name || 'Producto Nuevo Sin Nombre';
        const prodCost = finalCostPrice;
        const prodPrice = parseFloat(npData.price) || (prodCost * 1.5);
        const prodCategory = npData.category_id || null;
        const prodType = npData.product_type || 'inventory';
        const prodBrand = npData.brand || null;
        const prodColor = npData.color || null;
        const prodMaterial = npData.material || null;
        const prodStyle = npData.style || null;
        const prodDescription = npData.description || null;
        const prodMinStock = parseInt(npData.min_stock) || 2;
        const prodPromoDiscount = parseFloat(npData.promo_discount) || 0;
        const attributesObj = npData.attributes || {};
        const variantsList = Array.isArray(npData.variants) ? npData.variants : [];
        const hasVariants = variantsList.length > 0;

        // Regla oficial del sistema: SKU numérico puro (máximo 8 dígitos numéricos, exactamente 8) o consecutivo de product_sku_seq
        let prodSku = isValidNumericSku(npData.sku) ? String(npData.sku).trim() : null;
        if (!hasVariants && !prodSku) {
          const seqRes = await dbClient.query(`SELECT nextval('product_sku_seq')::TEXT as next_sku`);
          prodSku = seqRes.rows[0].next_sku;
        }

        // Insertar producto principal incluyendo marca, color, material y estilo
        const insertProdRes = await dbClient.query(
          `INSERT INTO products (
             client_id, name, sku, description, price, cost_price, stock, min_stock, category_id, product_type,
             brand, color, material, style, promo_discount, attributes, has_variants
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
           RETURNING id, name, sku, stock, min_stock, price`,
          [
            clientId, prodName, prodSku || null, prodDescription, prodPrice, prodCost,
            hasVariants ? 0 : qtyToReceive, prodMinStock, prodCategory, prodType,
            prodBrand, prodColor, prodMaterial, prodStyle, prodPromoDiscount,
            JSON.stringify(attributesObj), hasVariants
          ]
        );
        const newProd = insertProdRes.rows[0];

        // Asociar product_id en el ítem de la orden de compra
        await dbClient.query(
          `UPDATE purchase_order_items SET product_id = $1 WHERE id = $2`,
          [newProd.id, item.id]
        );

        // Crear variantes si existen, asignando SKU consecutivo oficial a cada una
        if (hasVariants) {
          let totalVariantStock = 0;
          let firstVariantSku: string | null = null;
          const variantPrintRows: Array<{ name: string; sku: string; qty: number }> = [];

          for (let i = 0; i < variantsList.length; i++) {
            const v = variantsList[i];
            const vName = v.variant_name || v.color || 'Estándar';
            const vColorHex = v.color_hex || null;
            let vSku = isValidNumericSku(v.sku) ? String(v.sku).trim() : '';
            if (!vSku) {
              const seqRes = await dbClient.query(`SELECT nextval('product_sku_seq')::TEXT as next_sku`);
              vSku = seqRes.rows[0].next_sku;
            }
            if (i === 0) firstVariantSku = vSku;

            const vQty = parseInt(v.quantity) || parseInt(v.qty) || parseInt(v.stock) || Math.floor(qtyToReceive / variantsList.length);
            totalVariantStock += vQty;
            variantPrintRows.push({ name: vName, sku: vSku, qty: vQty });

            await dbClient.query(
              `INSERT INTO product_variants (
                 product_id, client_id, variant_name, color_hex, sku, price, cost_price, stock, min_stock
               ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
              [newProd.id, clientId, vName, vColorHex, vSku, prodPrice, prodCost, vQty, 2]
            );
          }

          // Actualizar stock total y copiar SKU de primera variante si el producto padre quedó sin SKU
          await dbClient.query(
            `UPDATE products SET stock = $1, sku = COALESCE(sku, $2) WHERE id = $3`,
            [totalVariantStock, firstVariantSku, newProd.id]
          );
          if (!newProd.sku && firstVariantSku) {
            newProd.sku = firstVariantSku;
          }
          newProd.stock = totalVariantStock;

          if (variantsList.length > 1) {
            for (const vp of variantPrintRows) {
              if (vp.qty > 0) {
                productsReceived.push({
                  id: newProd.id,
                  name: `${newProd.name} - ${vp.name}`,
                  sku: vp.sku,
                  price: newProd.price,
                  quantity: vp.qty,
                  new_stock: newProd.stock
                });
              }
            }
          } else {
            productsReceived.push({
              id: newProd.id,
              name: newProd.name,
              sku: newProd.sku,
              price: newProd.price,
              quantity: qtyToReceive,
              new_stock: newProd.stock
            });
          }
        } else {
          productsReceived.push({
            id: newProd.id,
            name: newProd.name,
            sku: newProd.sku,
            price: newProd.price,
            quantity: qtyToReceive,
            new_stock: newProd.stock
          });
        }

      } else if (item.product_id) {
        // PRODUCTO EXISTENTE: VERIFICAR SI MANEJA VARIANTES
        const prodCheck = await dbClient.query(
          `SELECT id, name, sku, stock, min_stock, price, has_variants FROM products WHERE client_id = $1 AND id = $2`,
          [clientId, item.product_id]
        );

        if (prodCheck.rows.length > 0) {
          const existingProd = prodCheck.rows[0];
          const reviewedItem = reviewedMap.get(item.id);
          let updatedProd: any = null;

          if (existingProd.has_variants) {
            const rawDists = Array.isArray(reviewedItem?.variant_distributions)
              ? reviewedItem.variant_distributions.filter((d: any) => (parseInt(d.quantity) || 0) > 0)
              : [];

            if (rawDists.length > 0) {
              for (const dist of rawDists) {
                const distQty = parseInt(dist.quantity) || 0;
                if (distQty <= 0) continue;

                if (dist.variant_id) {
                  await dbClient.query(
                    `UPDATE product_variants
                     SET stock = stock + $1, cost_price = $2
                     WHERE id = $3 AND product_id = $4`,
                    [distQty, finalCostPrice, dist.variant_id, existingProd.id]
                  );
                } else if (dist.variant_name && String(dist.variant_name).trim()) {
                  const vName = String(dist.variant_name).trim();
                  const existingVarRes = await dbClient.query(
                    `SELECT id FROM product_variants WHERE product_id = $1 AND LOWER(variant_name) = LOWER($2) LIMIT 1`,
                    [existingProd.id, vName]
                  );
                  if (existingVarRes.rows.length > 0) {
                    await dbClient.query(
                      `UPDATE product_variants SET stock = stock + $1, cost_price = $2 WHERE id = $3`,
                      [distQty, finalCostPrice, existingVarRes.rows[0].id]
                    );
                  } else {
                    const seqRes = await dbClient.query(`SELECT nextval('product_sku_seq')::TEXT as next_sku`);
                    const nextSku = seqRes.rows[0].next_sku;
                    await dbClient.query(
                      `INSERT INTO product_variants (
                         product_id, client_id, variant_name, sku, price, cost_price, stock, min_stock
                       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                      [existingProd.id, clientId, vName, nextSku, existingProd.price, finalCostPrice, distQty, 2]
                    );
                  }
                }
              }
            } else {
              // Fallback: sumar a la primera variante existente o crear 'Estándar' si aún no tiene
              const firstVarRes = await dbClient.query(
                `SELECT id FROM product_variants WHERE product_id = $1 ORDER BY created_at ASC LIMIT 1`,
                [existingProd.id]
              );
              if (firstVarRes.rows.length > 0) {
                await dbClient.query(
                  `UPDATE product_variants SET stock = stock + $1, cost_price = $2 WHERE id = $3`,
                  [qtyToReceive, finalCostPrice, firstVarRes.rows[0].id]
                );
              } else {
                const seqRes = await dbClient.query(`SELECT nextval('product_sku_seq')::TEXT as next_sku`);
                const nextSku = seqRes.rows[0].next_sku;
                await dbClient.query(
                  `INSERT INTO product_variants (
                     product_id, client_id, variant_name, sku, price, cost_price, stock, min_stock
                   ) VALUES ($1, $2, 'Estándar', $3, $4, $5, $6, $7)`,
                  [existingProd.id, clientId, nextSku, existingProd.price, finalCostPrice, qtyToReceive, 2]
                );
              }
            }

            const varSumRes = await dbClient.query(
              `SELECT COALESCE(SUM(stock), 0)::INTEGER as total_stock FROM product_variants WHERE product_id = $1`,
              [existingProd.id]
            );
            const totalVarStock = varSumRes.rows[0]?.total_stock ?? 0;

            const pResult = await dbClient.query(
              `UPDATE products
               SET stock = $1, cost_price = $2
               WHERE client_id = $3 AND id = $4
               RETURNING id, name, sku, stock, min_stock, price`,
              [totalVarStock, finalCostPrice, clientId, existingProd.id]
            );
            updatedProd = pResult.rows[0];
          } else {
            const pResult = await dbClient.query(
              `UPDATE products 
               SET stock = stock + $1, cost_price = $2
               WHERE client_id = $3 AND id = $4
               RETURNING id, name, sku, stock, min_stock, price`,
              [qtyToReceive, finalCostPrice, clientId, item.product_id]
            );
            updatedProd = pResult.rows[0];
          }

          if (updatedProd) {
            productsReceived.push({
              id: updatedProd.id,
              name: updatedProd.name,
              sku: updatedProd.sku,
              price: updatedProd.price,
              quantity: qtyToReceive,
              new_stock: updatedProd.stock
            });

            if (updatedProd.stock > (updatedProd.min_stock || 5)) {
              await logger.resolveAlert(
                `stock_low_${updatedProd.id}`,
                `El stock del producto "${updatedProd.name}" se ha restablecido a ${updatedProd.stock} unidades tras recepción de compra.`,
                clientId as string
              );
            }
          }
        }
      }
    }

    const hasEditedTotals =
      (subtotal !== undefined && subtotal !== null && subtotal !== '') ||
      (tax_amount !== undefined && tax_amount !== null && tax_amount !== '');
    const poSubCalc =
      subtotal !== undefined && subtotal !== null && subtotal !== ''
        ? Math.max(0, Number(subtotal) || 0)
        : Math.max(0, Number(order.total_amount || 0));
    const poTaxCalc = tax_amount !== undefined && tax_amount !== null && tax_amount !== '' ? Math.max(0, Number(tax_amount) || 0) : 0;
    const poWhCalc =
      withholding_amount !== undefined && withholding_amount !== null && withholding_amount !== ''
        ? Math.max(0, Number(withholding_amount) || 0)
        : 0;
    const poTotalFinal = hasEditedTotals
      ? Math.round((poSubCalc + poTaxCalc) * 100) / 100
      : Math.max(0, Number(order.total_amount || 0));

    // Actualizar estado de la orden a 'recibido' y persistir datos fiscales/tesorería
    await dbClient.query(
      `UPDATE purchase_orders 
       SET status = 'recibido',
           received_at = CURRENT_TIMESTAMP,
           supplier_invoice_number = COALESCE($2, supplier_invoice_number),
           subtotal = COALESCE($3, subtotal),
           tax_amount = COALESCE($4, tax_amount),
           withholding_amount = COALESCE($5, withholding_amount),
           total_amount = COALESCE($6, total_amount),
           payment_status = COALESCE($7, payment_status, 'por_pagar'),
           due_date = COALESCE($8::date, due_date),
           payment_method = COALESCE($9, payment_method, 'transferencia'),
           bank_account_id = COALESCE($10, bank_account_id)
       WHERE id = $1`,
      [
        orderId,
        supplier_invoice_number ? String(supplier_invoice_number).trim() : null,
        poSubCalc > 0 ? poSubCalc : null,
        tax_amount !== undefined ? poTaxCalc : null,
        withholding_amount !== undefined ? poWhCalc : null,
        hasEditedTotals || poTotalFinal > 0 ? poTotalFinal : null,
        payment_status ? String(payment_status).trim() : null,
        due_date && /^\d{4}-\d{2}-\d{2}/.test(String(due_date)) ? String(due_date).slice(0, 10) : null,
        payment_method ? String(payment_method).trim() : null,
        bank_account_id || null,
      ]
    );

    await dbClient.query('COMMIT');

    recordPurchaseOrderAccountingEntry(String(orderId), String(clientId), (req as any).user?.name || (req as any).user?.username || null).catch((accErr: any) => {
      console.warn('[Accounting Hook PO Receive]:', accErr?.message || accErr);
    });

    res.json({ success: true, message: 'Mercancía recibida e inventario actualizado.', products: productsReceived });
  } catch (err: any) {
    await dbClient.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    dbClient.release();
  }
});



}
