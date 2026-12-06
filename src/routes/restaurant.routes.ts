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

export function registerRestaurantRoutes(app: Express) {
  app.get('/api/clients/:clientId/restaurant/tables', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const result = await pool.query(
        `SELECT t.id, t.table_number, t.zone, t.capacity, t.status, t.assigned_waiter_id, e.name as waiter_name
         FROM restaurant_tables t
         LEFT JOIN employees e ON t.assigned_waiter_id = e.id
         WHERE t.client_id = $1
         ORDER BY t.zone ASC, t.table_number ASC`,
        [clientId]
      );
      res.json({ success: true, tables: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Crear o Actualizar Mesa
  app.post('/api/clients/:clientId/restaurant/tables', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { table_number, zone, capacity, assigned_waiter_id } = req.body;
      const result = await pool.query(
        `INSERT INTO restaurant_tables (client_id, table_number, zone, capacity, assigned_waiter_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (client_id, table_number, zone) DO UPDATE SET
           capacity = EXCLUDED.capacity,
           assigned_waiter_id = EXCLUDED.assigned_waiter_id
         RETURNING *`,
        [clientId, table_number, zone || 'Salon Principal', capacity || 4, assigned_waiter_id || null]
      );
      res.json({ success: true, table: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Actualizar Estado de Mesa ('free', 'occupied', 'waiting_food', 'billing')
  app.put('/api/clients/:clientId/restaurant/tables/:tableId/status', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, tableId } = req.params;
      const { status, assigned_waiter_id } = req.body;
      const result = await pool.query(
        `UPDATE restaurant_tables
         SET status = $1, assigned_waiter_id = COALESCE($2, assigned_waiter_id)
         WHERE id = $3 AND client_id = $4
         RETURNING *`,
        [status, assigned_waiter_id || null, tableId, clientId]
      );
      res.json({ success: true, table: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Obtener Comandas para Pantalla KDS (Cocina / Barra)
  app.get('/api/clients/:clientId/restaurant/kds', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const station = req.query.station as string; // 'kitchen' o 'bar'
      const includeDelivered = req.query.includeDelivered === 'true';
      const statusFilter = includeDelivered
        ? "('pending', 'in_preparation', 'ready', 'delivered')"
        : "('pending', 'in_preparation', 'ready')";
      let query = `
        SELECT k.id, k.table_id, k.order_number, k.station, k.status, k.items, k.notes, k.prep_start_time, k.ready_time, k.created_at,
               t.table_number, t.zone, e.name as waiter_name
        FROM kitchen_orders k
        LEFT JOIN restaurant_tables t ON k.table_id = t.id
        LEFT JOIN employees e ON k.waiter_id = e.id
        WHERE k.client_id = $1 AND k.status IN ${statusFilter}
      `;
      const params: any[] = [clientId];
      if (station && (station === 'kitchen' || station === 'bar')) {
        query += ` AND k.station = $2`;
        params.push(station);
      }
      query += ` ORDER BY k.created_at ASC`;
      const result = await pool.query(query, params);
      res.json({ success: true, orders: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Crear Comanda de Cocina / Barra (Comandero Mesero)
  app.post('/api/clients/:clientId/restaurant/kds', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { table_id, waiter_id, station, items, notes } = req.body;
      const orderNumber = `CMD-${Math.floor(1000 + Math.random() * 9000)}`;

      const result = await pool.query(
        `INSERT INTO kitchen_orders (client_id, table_id, waiter_id, order_number, station, items, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [clientId, table_id || null, waiter_id || null, orderNumber, station || 'kitchen', JSON.stringify(items || []), notes || '']
      );

      // Si la comanda está asociada a una mesa, actualizar estado a 'waiting_food'
      if (table_id) {
        await pool.query(
          `UPDATE restaurant_tables SET status = 'waiting_food' WHERE id = $1 AND client_id = $2`,
          [table_id, clientId]
        );
      }

      res.json({ success: true, order: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Cambiar Estado en KDS ('in_preparation', 'ready', 'delivered', 'cancelled')
  app.put('/api/clients/:clientId/restaurant/kds/:orderId/status', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, orderId } = req.params;
      const { status } = req.body;
      let extraField = '';
      if (status === 'in_preparation') extraField = ', prep_start_time = NOW()';
      else if (status === 'ready') extraField = ', ready_time = NOW()';

      const result = await pool.query(
        `UPDATE kitchen_orders
         SET status = $1 ${extraField}
         WHERE id = $2 AND client_id = $3
         RETURNING *`,
        [status, orderId, clientId]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Comanda no encontrada.' });
      }

      const order = result.rows[0];
      const tableId = order.table_id;

      // Sincronización automática con el estado de la Mesa en Salón
      if (tableId) {
        if (status === 'delivered') {
          const remainingRes = await pool.query(
            `SELECT COUNT(*) FROM kitchen_orders 
             WHERE table_id = $1 AND client_id = $2 AND status IN ('pending', 'in_preparation', 'ready')`,
            [tableId, clientId]
          );
          const remainingCount = parseInt(remainingRes.rows[0]?.count || '0', 10);
          if (remainingCount === 0) {
            await pool.query(
              `UPDATE restaurant_tables SET status = 'served' WHERE id = $1 AND client_id = $2`,
              [tableId, clientId]
            );
          }
        } else if (status === 'in_preparation') {
          await pool.query(
            `UPDATE restaurant_tables SET status = 'waiting_food' WHERE id = $1 AND client_id = $2`,
            [tableId, clientId]
          );
        }
      }

      res.json({ success: true, order: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Obtener Receta e Instructivo SOP de un Plato
  app.get('/api/clients/:clientId/restaurant/recipes/:productId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, productId } = req.params;
      const result = await pool.query(
        `SELECT r.id, r.product_id, r.raw_product_id, r.quantity_required, r.unit_of_measure, r.preparation_instructions,
                p.name as raw_product_name, p.cost_price as raw_cost
         FROM product_recipes r
         LEFT JOIN products p ON r.raw_product_id = p.id
         WHERE r.client_id = $1 AND r.product_id = $2`,
        [clientId, productId]
      );
      res.json({ success: true, recipe_items: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Crear/Actualizar Receta BOM e Instructivo SOP
  app.post('/api/clients/:clientId/restaurant/recipes', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { product_id, raw_product_id, quantity_required, unit_of_measure, preparation_instructions } = req.body;
      const result = await pool.query(
        `INSERT INTO product_recipes (client_id, product_id, raw_product_id, quantity_required, unit_of_measure, preparation_instructions)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [clientId, product_id, raw_product_id || null, quantity_required || 1.0, unit_of_measure || 'unidad', preparation_instructions || null]
      );
      res.json({ success: true, recipe: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Importar Menú Completo con IA (PDF / Imagen / Texto)
  app.post('/api/clients/:clientId/restaurant/import-menu-ai', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { textContent, fileBase64, mimeType } = req.body;

      if (!textContent && !fileBase64) {
        return res.status(400).json({ success: false, error: 'Por favor proporciona un texto o una imagen/PDF del menú.' });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      let parsedDishes: any[] = [];

      const promptText = `
Eres un chef ejecutivo y sommelier experto en digitalizar cartas de restaurantes.
Analiza detenidamente la carta/menú provisto y extrae TODOS los platos.

Para cada plato extrae:
- "name": Nombre comercial del plato.
- "category": Categoría (ej: "Entradas", "Salchipapas", "Platos Fuertes", "Bebidas", "Postres").
- "description": Descripción o ingredientes del plato.
- "price": Precio de venta en pesos colombianos (número entero sin puntos, ej: 10000).
- "available_modifiers": Lista de adicionales sugeridos para este plato en formato: [{ "name": "Nombre adicional", "price": 2000 }]

Responde ÚNICAMENTE en formato JSON válido estricto sin bloques de markdown:
{
  "dishes": [
    {
      "name": "Salchipapa Costeña",
      "category": "Salchipapas",
      "description": "Papa frita con salchicha picada y queso costeño",
      "price": 10000,
      "available_modifiers": [
        { "name": "Queso costeño extra", "price": 2000 }
      ]
    }
  ]
}
`;

      if (apiKey && apiKey !== "API_KEY_MISSING") {
        const ai = new GoogleGenAI({ apiKey });

        let result;
        if (fileBase64 && mimeType) {
          const cleanBase64 = fileBase64.includes('base64,') ? fileBase64.split('base64,')[1] : fileBase64;
          result = await ai.models.generateContent({
            model: GEMINI_LITE_PRIMARY,
            contents: [
              {
                parts: [
                  { text: promptText },
                  { inlineData: { data: cleanBase64, mimeType: mimeType || 'image/jpeg' } }
                ]
              }
            ]
          });
        } else {
          result = await ai.models.generateContent({
            model: GEMINI_LITE_PRIMARY,
            contents: [promptText, `Texto de la carta:\n${textContent}`]
          });
        }

        const responseText = result.text || "";
        const cleanJson = responseText.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleanJson);
        parsedDishes = parsed.dishes || [];
      } else {
        // Local parser fallback si no hay API Key
        const lines = (textContent || '').split('\n').filter((l: string) => l.trim().length > 0);
        parsedDishes = lines.map((line: string, idx: number) => {
          const parts = line.split(/[\-\$]/);
          const name = parts[0]?.trim() || `Plato ${idx + 1}`;
          const priceNum = parts[1] ? parseInt(parts[1].replace(/\D/g, '')) || 10000 : 10000;
          return {
            name,
            category: 'Menú General',
            description: 'Plato importado de la carta digital',
            price: priceNum,
            available_modifiers: [
              { name: 'Queso extra', price: 2000 },
              { name: 'Salsa especial', price: 1000 }
            ]
          };
        });
      }

      const createdDishes = [];
      for (const dish of parsedDishes) {
        if (!dish.name || !dish.price) continue;

        const created = await pool.query(
          `INSERT INTO products (client_id, name, description, price, stock, cost_price, available_modifiers)
           VALUES ($1, $2, $3, $4, 999, $5, $6)
           RETURNING id, name, price, description, available_modifiers`,
          [
            clientId,
            dish.name,
            dish.description || 'Plato importado con IA',
            parseFloat(dish.price) || 10000,
            (parseFloat(dish.price) * 0.4) || 4000,
            JSON.stringify(dish.available_modifiers || [])
          ]
        );
        createdDishes.push(created.rows[0]);
      }

      res.json({
        success: true,
        message: `¡Se importaron ${createdDishes.length} platos exitosamente con IA!`,
        count: createdDishes.length,
        dishes: createdDishes
      });
    } catch (err: any) {
      console.error("[Import Menu AI Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // API PÚBLICA: Obtener Menú Digital para Clientes (Sin autenticación)
  app.get('/api/public/menu/:clientId', async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;

      const clientRes = await pool.query(
        `SELECT id, name, category, logo_url, banner_url, phone_number, email FROM clients WHERE id = $1 LIMIT 1`,
        [clientId]
      );

      if (clientRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Restaurante no encontrado.' });
      }

      const clientInfo = clientRes.rows[0];

      const productsRes = await pool.query(
        `SELECT id, name, description, price, image_url, available_modifiers, category_id, attributes
         FROM products
         WHERE client_id = $1 AND (stock > 0 OR stock IS NULL)
         ORDER BY name ASC`,
        [clientId]
      );

      res.json({
        success: true,
        restaurant: clientInfo,
        menu_items: productsRes.rows
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // API PÚBLICA: Registrar Pedido Realizado por Cliente (Consumo en Mesa o Domicilio)
  app.post('/api/public/orders', async (req: Request, res: Response) => {
    try {
      const { clientId, order_type, table_number, customer_name, customer_phone, customer_address, items, notes } = req.body;

      if (!clientId || !items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ success: false, error: 'Datos del pedido incompletos.' });
      }

      // Buscar si existe mesa para ese número
      let tableId = null;
      if (table_number) {
        const tableRes = await pool.query(
          `SELECT id FROM restaurant_tables WHERE client_id = $1 AND table_number = $2 LIMIT 1`,
          [clientId, String(table_number)]
        );
        if (tableRes.rows.length > 0) {
          tableId = tableRes.rows[0].id;
        }
      }

      const orderNumber = `PED-${Math.floor(1000 + Math.random() * 9000)}`;
      const initialStatus = order_type === 'domicilio' ? 'pending_payment' : 'pending';
      const orderNotes = `${order_type === 'domicilio' ? `🛵 DOMICILIO para ${customer_name} (Tel: ${customer_phone}) - Dir: ${customer_address} [PENDIENTE PAGO]` : `🪑 MESA ${table_number || 'Salón'}`} ${notes ? `| ${notes}` : ''}`;

      // Crear Comanda en KDS para la Cocina
      const kdsRes = await pool.query(
        `INSERT INTO kitchen_orders (client_id, table_id, order_number, station, status, items, notes)
         VALUES ($1, $2, $3, 'kitchen', $4, $5, $6)
         RETURNING *`,
        [clientId, tableId, orderNumber, initialStatus, JSON.stringify(items), orderNotes]
      );

      // Calcular Subtotal y Total
      let subtotal = 0;
      for (const it of items) {
        const p = parseFloat(it.price || '0');
        const q = parseInt(it.quantity || '1');
        let itemAddons = 0;
        if (it.additions && Array.isArray(it.additions)) {
          itemAddons = it.additions.reduce((s: number, a: any) => s + (parseFloat(a.price) || 0), 0);
        }
        subtotal += (p + itemAddons) * q;
      }

      const impoconsumo = subtotal * 0.08; // 8% Impoconsumo Colombia
      const deliveryFee = order_type === 'domicilio' ? 4000 : 0;
      const totalAmount = subtotal + impoconsumo + deliveryFee;

      const invNumber = `FACT-CLI-${Math.floor(1000 + Math.random() * 9000)}`;

      // Registrar Factura
      const invoiceRes = await pool.query(
        `INSERT INTO invoices (
          client_id, invoice_number, customer_name, customer_phone, customer_email,
          total_amount, status, due_date, payment_method, delivery_method, delivery_fee, delivery_address, delivery_status
        ) VALUES ($1, $2, $3, $4, $5, $6, 'pending', NOW(), 'efectivo', $7, $8, $9, 'pending')
        RETURNING id, invoice_number`,
        [
          clientId,
          invNumber,
          customer_name || `Cliente Mesa ${table_number || 'Salón'}`,
          customer_phone || '573000000000',
          'cliente.menu@digital.com',
          totalAmount,
          order_type === 'domicilio' ? 'domicilio' : 'local',
          deliveryFee,
          customer_address || null
        ]
      );

      const invoiceId = invoiceRes.rows[0].id;

      // Registrar ítems y Descontar Insumos en Bodega (BOM Escandallo)
      for (const it of items) {
        if (it.product_id) {
          await pool.query(
            `INSERT INTO invoice_items (invoice_id, product_id, quantity, price, product_name, product_type)
             VALUES ($1, $2, $3, $4, $5, 'inventory')`,
            [invoiceId, it.product_id, it.quantity || 1, it.price || 0, it.name || 'Plato']
          );

          // Buscar receta BOM para descontar materias primas
          const recipeRes = await pool.query(
            `SELECT raw_product_id, quantity_required FROM product_recipes WHERE client_id = $1 AND product_id = $2`,
            [clientId, it.product_id]
          );

          for (const rec of recipeRes.rows) {
            if (rec.raw_product_id) {
              const qtyToDeduct = (parseFloat(rec.quantity_required) || 0) * (it.quantity || 1);
              await pool.query(
                `UPDATE raw_materials SET stock_in_consumption_units = GREATEST(0, stock_in_consumption_units - $1) WHERE id = $2 AND client_id = $3`,
                [qtyToDeduct, rec.raw_product_id, clientId]
              );
            }
          }
        }
      }

      // Si es domicilio, registrar en entregas
      if (order_type === 'domicilio') {
        await pool.query(
          `INSERT INTO deliveries (client_id, invoice_id, recipient_name, recipient_phone, address, status, notes)
           VALUES ($1, $2, $3, $4, $5, 'pending', $6)`,
          [clientId, invoiceId, customer_name, customer_phone, customer_address, notes || 'Pedido por Carta Digital']
        );
      }

      res.json({
        success: true,
        message: '¡Pedido enviado exitosamente a la cocina!',
        order_number: orderNumber,
        invoice_number: invNumber,
        total_amount: totalAmount,
        order: kdsRes.rows[0]
      });
    } catch (err: any) {
      console.error("[Public Order API Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- ENDPOINTS DE MATERIAS PRIMAS E INGREDIENTES ---
  app.get('/api/clients/:clientId/raw-materials', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const result = await pool.query(
        `SELECT * FROM raw_materials WHERE client_id = $1 ORDER BY category ASC, name ASC`,
        [clientId]
      );
      res.json({ success: true, raw_materials: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/clients/:clientId/raw-materials', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const {
        name, category, purchase_unit, purchase_unit_cost,
        conversion_factor_to_consumption, consumption_unit,
        stock_in_consumption_units, min_stock_alert, supplier_name,
        expiration_date, batch_number, is_casual_purchase
      } = req.body;

      const result = await pool.query(
        `INSERT INTO raw_materials (
          client_id, name, category, purchase_unit, purchase_unit_cost,
          conversion_factor_to_consumption, consumption_unit, stock_in_consumption_units,
          min_stock_alert, supplier_name, expiration_date, batch_number, is_casual_purchase
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        RETURNING *`,
        [
          clientId, name, category || 'General', purchase_unit || 'kg',
          purchase_unit_cost || 0, conversion_factor_to_consumption || 1000,
          consumption_unit || 'g', stock_in_consumption_units || 0,
          min_stock_alert || 1000, supplier_name || null,
          expiration_date || null, batch_number || null, is_casual_purchase ? true : false
        ]
      );
      res.json({ success: true, raw_material: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/clients/:clientId/raw-materials/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, id } = req.params;
      await pool.query(`DELETE FROM raw_materials WHERE id = $1 AND client_id = $2`, [id, clientId]);
      res.json({ success: true, message: "Insumo eliminado con éxito" });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });



}
