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

export function registerAccountingAndFinanceRoutes(app: Express) {
  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINTS TAREA 2 — MÓDULO CONTABLE
  // ══════════════════════════════════════════════════════════════════════════

  // Función unificada para cálculo preciso de períodos contables (Ingresos y Gastos)
  const getAccountingDateRange = (query: any): { dateFromStr: string; dateToStr: string } => {
    const queryMonth = query.month ? parseInt(query.month as string) : null;
    const queryYear = query.year ? parseInt(query.year as string) : null;
    const period = (query.period as string) || 'month';
    const refDate = (query.date as string) || new Date().toISOString().split('T')[0];

    if (queryMonth !== null && queryYear !== null && !isNaN(queryMonth) && !isNaN(queryYear)) {
      const lastDay = new Date(queryYear, queryMonth, 0).getDate();
      return {
        dateFromStr: `${queryYear}-${String(queryMonth).padStart(2, '0')}-01 00:00:00`,
        dateToStr: `${queryYear}-${String(queryMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')} 23:59:59.999`
      };
    }

    let dateFrom = new Date(refDate);
    let dateTo = new Date(refDate);
    dateTo.setHours(23, 59, 59, 999);

    if (period === 'day') {
      dateFrom.setHours(0, 0, 0, 0);
    } else if (period === 'week') {
      const day = dateFrom.getDay();
      const diffToMon = dateFrom.getDate() - day + (day === 0 ? -6 : 1);
      dateFrom = new Date(dateFrom.setDate(diffToMon));
      dateFrom.setHours(0, 0, 0, 0);
    } else if (period === 'month') {
      dateFrom = new Date(dateFrom.getFullYear(), dateFrom.getMonth(), 1);
      dateFrom.setHours(0, 0, 0, 0);
    } else if (period === 'quarter') {
      // Trimestre: Últimos 3 meses continuos (desde el día 1 de hace 2 meses hasta hoy)
      dateFrom = new Date(dateFrom.getFullYear(), dateFrom.getMonth() - 2, 1);
      dateFrom.setHours(0, 0, 0, 0);
    } else if (period === 'semester') {
      // Semestre: Últimos 6 meses continuos (desde el día 1 de hace 5 meses hasta hoy)
      dateFrom = new Date(dateFrom.getFullYear(), dateFrom.getMonth() - 5, 1);
      dateFrom.setHours(0, 0, 0, 0);
    } else if (period === 'year') {
      // Año en curso: Desde el 1 de enero hasta hoy
      dateFrom = new Date(dateFrom.getFullYear(), 0, 1);
      dateFrom.setHours(0, 0, 0, 0);
    }

    return {
      dateFromStr: dateFrom.toISOString(),
      dateToStr: dateTo.toISOString()
    };
  };

  // 1. Resumen Contable (/api/clients/:clientId/accounting/summary)
  app.get('/api/clients/:clientId/accounting/summary', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const period = (req.query.period as string) || 'month';
      const { dateFromStr, dateToStr } = getAccountingDateRange(req.query);

      // Consulta de métodos de pago y totales
      const queryResult = await pool.query(`
        SELECT 
          LOWER(payment_method) as method,
          COUNT(*)::int as count,
          COALESCE(SUM(total_amount), 0)::numeric as total
        FROM invoices
        WHERE client_id = $1
          AND created_at >= $2
          AND created_at <= $3
          AND status NOT IN ('cancelled', 'annulled', 'anulada')
        GROUP BY LOWER(payment_method)
        ORDER BY total DESC
      `, [clientId, dateFromStr, dateToStr]);

      // Mapear nomenclatura de BD a etiquetas estándar
      const methodMap: Record<string, string> = {
        'efectivo': 'efectivo',
        'contado': 'efectivo',
        'transferencia': 'transferencia',
        'tarjeta': 'tarjeta_credito',
        'tarjeta_credito': 'tarjeta_credito',
        'tarjeta_debito': 'tarjeta_debito',
        'cuotas': 'credito',
        'por_cuotas': 'credito',
        'credito': 'credito',
        'sistecredito': 'sistecredito',
        'addi': 'addi'
      };

      const groupedMap = new Map<string, { method: string, count: number, total: number }>();
      let grandTotalRevenue = 0;
      let grandTotalInvoices = 0;

      queryResult.rows.forEach(r => {
        const mappedKey = methodMap[r.method] || r.method || 'efectivo';
        const numTotal = parseFloat(r.total);
        const numCount = parseInt(r.count);

        grandTotalRevenue += numTotal;
        grandTotalInvoices += numCount;

        if (groupedMap.has(mappedKey)) {
          const curr = groupedMap.get(mappedKey)!;
          curr.count += numCount;
          curr.total += numTotal;
        } else {
          groupedMap.set(mappedKey, { method: mappedKey, count: numCount, total: numTotal });
        }
      });

      const byPaymentMethod = Array.from(groupedMap.values());
      const avgTicket = grandTotalInvoices > 0 ? grandTotalRevenue / grandTotalInvoices : 0;

      res.json({
        success: true,
        period,
        date_range: {
          from: dateFromStr.split(' ')[0],
          to: dateToStr.split(' ')[0]
        },
        total_revenue: grandTotalRevenue,
        total_invoices: grandTotalInvoices,
        average_ticket: avgTicket,
        by_payment_method: byPaymentMethod
      });
    } catch (err: any) {
      console.error("[Accounting Summary Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2. Productos Más Vendidos / Rotación Contable (/api/clients/:clientId/accounting/top-products)
  app.get('/api/clients/:clientId/accounting/top-products', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const limit = parseInt(req.query.limit as string) || 10;
      const { dateFromStr, dateToStr } = getAccountingDateRange(req.query);

      const topRes = await pool.query(`
        SELECT 
          p.id as product_id,
          p.name as product_name,
          COALESCE(SUM(ii.quantity), 0)::int as total_sold,
          COALESCE(SUM(ii.quantity * ii.price), 0)::numeric as total_revenue,
          COALESCE(AVG(ii.price), 0)::numeric as avg_price
        FROM invoice_items ii
        JOIN invoices i ON ii.invoice_id = i.id
        JOIN products p ON ii.product_id = p.id
        WHERE i.client_id = $1
          AND i.created_at >= $2
          AND i.created_at <= $3
          AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
        GROUP BY p.id, p.name
        ORDER BY total_sold DESC
        LIMIT $4
      `, [clientId, dateFromStr, dateToStr, limit]);

      const products = topRes.rows.map((r, index) => ({
        product_id: r.product_id,
        product_name: r.product_name,
        total_sold: parseInt(r.total_sold),
        total_revenue: parseFloat(r.total_revenue),
        avg_price: parseFloat(r.avg_price),
        rotation_rank: index + 1
      }));

      res.json({ success: true, products });
    } catch (err: any) {
      console.error("[Accounting Top Products Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3. Tendencia Diaria de Ingresos (/api/clients/:clientId/accounting/daily-trend)
  app.get('/api/clients/:clientId/accounting/daily-trend', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { dateFromStr, dateToStr } = getAccountingDateRange(req.query);

      const trendRes = await pool.query(`
        SELECT 
          TO_CHAR(created_at, 'YYYY-MM-DD') as date,
          COALESCE(SUM(total_amount), 0)::numeric as revenue,
          COUNT(*)::int as count
        FROM invoices
        WHERE client_id = $1
          AND created_at >= $2
          AND created_at <= $3
          AND status NOT IN ('cancelled', 'annulled', 'anulada')
        GROUP BY TO_CHAR(created_at, 'YYYY-MM-DD')
        ORDER BY date ASC
      `, [clientId, dateFromStr, dateToStr]);

      const trend = trendRes.rows.map(r => ({
        date: r.date,
        revenue: parseFloat(r.revenue),
        count: parseInt(r.count)
      }));

      res.json({ success: true, trend });
    } catch (err: any) {
      console.error("[Accounting Daily Trend Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. Listado Detallado de Facturas / Ingresos Contables (/api/clients/:clientId/accounting/invoices)
  app.get('/api/clients/:clientId/accounting/invoices', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { dateFromStr, dateToStr } = getAccountingDateRange(req.query);

      const result = await pool.query(`
        SELECT i.id, i.invoice_number, i.customer_name, i.customer_phone, 
               i.total_amount, i.status, i.payment_method, i.created_at,
               COALESCE(i.seller_name, NULLIF(TRIM(CONCAT(e.name, ' ', e.last_name)), ''), 'Sin asignar') as seller_name
        FROM invoices i
        LEFT JOIN employees e ON i.seller_employee_id = e.id
        WHERE i.client_id = $1
          AND i.created_at >= $2
          AND i.created_at <= $3
          AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
        ORDER BY i.created_at DESC
      `, [clientId, dateFromStr, dateToStr]);

      res.json({ success: true, invoices: result.rows });
    } catch (err: any) {
      console.error("[Accounting Invoices Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINTS TAREA 3 — CUENTAS BANCARIAS DEL NEGOCIO (CRUD)
  // ══════════════════════════════════════════════════════════════════════════

  // Listar Cuentas Bancarias Activas
  app.get('/api/clients/:clientId/bank-accounts', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const result = await pool.query(`
        SELECT id, bank_name, account_type, account_number, account_holder, is_active, created_at
        FROM business_bank_accounts
        WHERE client_id = $1 AND is_active = true
        ORDER BY bank_name ASC
      `, [clientId]);
      res.json({ success: true, accounts: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Crear Cuenta Bancaria
  app.post('/api/clients/:clientId/bank-accounts', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { bank_name, account_type, account_number, account_holder } = req.body;
      if (!bank_name || !account_number) {
        return res.status(400).json({ success: false, error: 'El nombre del banco y el número de cuenta son obligatorios.' });
      }

      const result = await pool.query(`
        INSERT INTO business_bank_accounts (client_id, bank_name, account_type, account_number, account_holder)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *
      `, [clientId, bank_name.trim(), account_type || 'ahorros', account_number.trim(), account_holder ? account_holder.trim() : null]);

      res.json({ success: true, account: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Editar Cuenta Bancaria
  app.put('/api/clients/:clientId/bank-accounts/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, id } = req.params;
      const { bank_name, account_type, account_number, account_holder } = req.body;

      const result = await pool.query(`
        UPDATE business_bank_accounts
        SET bank_name = COALESCE($1, bank_name),
            account_type = COALESCE($2, account_type),
            account_number = COALESCE($3, account_number),
            account_holder = COALESCE($4, account_holder)
        WHERE id = $5 AND client_id = $6
        RETURNING *
      `, [bank_name, account_type, account_number, account_holder, id, clientId]);

      if (result.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Cuenta bancaria no encontrada.' });
      }
      res.json({ success: true, account: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Eliminar (Soft delete) Cuenta Bancaria
  app.delete('/api/clients/:clientId/bank-accounts/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, id } = req.params;
      await pool.query(`
        UPDATE business_bank_accounts
        SET is_active = false
        WHERE id = $1 AND client_id = $2
      `, [id, clientId]);
      res.json({ success: true, message: 'Cuenta bancaria eliminada con éxito.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINTS TAREA 4 — ROTACIÓN DE INVENTARIO
  // ══════════════════════════════════════════════════════════════════════════

  app.get('/api/clients/:clientId/inventory/rotation', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const period = (req.query.period as string) || 'month';
      const refDate = (req.query.date as string) || new Date().toISOString().split('T')[0];

      let dateFrom = new Date(refDate);
      let dateTo = new Date(refDate);
      dateTo.setHours(23, 59, 59, 999);

      if (period === 'month') dateFrom = new Date(dateFrom.getFullYear(), dateFrom.getMonth(), 1);
      else if (period === 'quarter') dateFrom = new Date(dateFrom.getFullYear(), Math.floor(dateFrom.getMonth() / 3) * 3, 1);
      else if (period === 'year') dateFrom = new Date(dateFrom.getFullYear(), 0, 1);

      const daysInPeriod = Math.max(1, Math.ceil((dateTo.getTime() - dateFrom.getTime()) / (1000 * 3600 * 24)));

      const rotationRes = await pool.query(`
        SELECT 
          p.id as product_id,
          p.name as product_name,
          COALESCE(p.stock, 0)::int as current_stock,
          COALESCE(SUM(ii.quantity), 0)::int as units_sold
        FROM products p
        LEFT JOIN invoice_items ii ON ii.product_id = p.id
        LEFT JOIN invoices i ON ii.invoice_id = i.id 
          AND i.client_id = $1 
          AND i.created_at >= $2 
          AND i.created_at <= $3 
          AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
        WHERE p.client_id = $1
        GROUP BY p.id, p.name, p.stock
        ORDER BY units_sold DESC
      `, [clientId, dateFrom.toISOString(), dateTo.toISOString()]);

      const products = rotationRes.rows.map(r => {
        const currentStock = parseInt(r.current_stock);
        const unitsSold = parseInt(r.units_sold);
        const rotationRate = parseFloat((unitsSold / daysInPeriod).toFixed(2));
        
        let rotationLabel = "Alta";
        if (rotationRate < 0.1) rotationLabel = "Baja";
        else if (rotationRate <= 0.5) rotationLabel = "Media";

        let daysOfStock = rotationRate > 0 ? Math.round(currentStock / rotationRate) : 9999;
        let recommendation = "Stock saludable";
        if (rotationLabel === "Baja" && currentStock > 10) recommendation = "Candidato a descontinuar";
        else if (daysOfStock < 7) recommendation = "Reabastecer pronto";

        return {
          product_id: r.product_id,
          product_name: r.product_name,
          current_stock: currentStock,
          units_sold: unitsSold,
          rotation_rate: rotationRate,
          rotation_label: rotationLabel,
          days_of_stock: daysOfStock > 365 ? 365 : daysOfStock,
          recommendation
        };
      });

      res.json({ success: true, period, days_in_period: daysInPeriod, products });
    } catch (err: any) {
      console.error("[Inventory Rotation Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINTS RESTAURANTES & GASTRONOMÍA (MESA, KDS, RECETARIO SOP)
  // ══════════════════════════════════════════════════════════════════════════

  // Obtener Mapa de Mesas

  // --- ENDPOINTS DE ACTIVOS Y PASIVOS FINANCIEROS ---
  app.get('/api/clients/:clientId/financial-planning/assets', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const result = await pool.query(`SELECT * FROM business_assets WHERE client_id = $1 ORDER BY created_at DESC`, [clientId]);
      res.json({ success: true, assets: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/clients/:clientId/financial-planning/assets', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { name, asset_type, asset_value, useful_life_months } = req.body;
      const result = await pool.query(
        `INSERT INTO business_assets (client_id, name, asset_type, asset_value, useful_life_months)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [clientId, name, asset_type || 'equipo', asset_value || 0, useful_life_months || 60]
      );
      res.json({ success: true, asset: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/clients/:clientId/financial-planning/assets/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, id } = req.params;
      await pool.query(`DELETE FROM business_assets WHERE id = $1 AND client_id = $2`, [id, clientId]);
      res.json({ success: true, message: "Activo eliminado" });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/clients/:clientId/financial-planning/liabilities', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const result = await pool.query(`SELECT * FROM business_liabilities WHERE client_id = $1 ORDER BY created_at DESC`, [clientId]);
      res.json({ success: true, liabilities: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/clients/:clientId/financial-planning/liabilities', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { creditor_name, liability_type, total_debt, monthly_payment, remaining_months } = req.body;
      const result = await pool.query(
        `INSERT INTO business_liabilities (client_id, creditor_name, liability_type, total_debt, monthly_payment, remaining_months)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [clientId, creditor_name, liability_type || 'bancario', total_debt || 0, monthly_payment || 0, remaining_months || 12]
      );
      res.json({ success: true, liability: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/clients/:clientId/financial-planning/liabilities/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, id } = req.params;
      await pool.query(`DELETE FROM business_liabilities WHERE id = $1 AND client_id = $2`, [id, clientId]);
      res.json({ success: true, message: "Pasivo eliminado" });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // --- ENDPOINT DE INSIGHTS DE CRECIMIENTO BASADOS EN DATOS REALES ---
  app.get('/api/clients/:clientId/financial-planning/growth-insights', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;

      // 1. Promedio de ticket real y total de facturas
      const invRes = await pool.query(
        `SELECT AVG(total_amount) as avg_ticket, COUNT(*) as total_invoices, SUM(total_amount) as total_revenue
         FROM invoices WHERE client_id = $1 AND status NOT IN ('cancelled', 'annulled', 'anulada')`,
        [clientId]
      );
      const avgTicket = parseFloat(invRes.rows[0]?.avg_ticket || 0);
      const totalInvoices = parseInt(invRes.rows[0]?.total_invoices || 0);
      const totalRevenue = parseFloat(invRes.rows[0]?.total_revenue || 0);

      // 2. Día de la semana con menor facturación histórica (0=Domingo, 1=Lunes, 2=Martes, etc.)
      const dayRes = await pool.query(
        `SELECT EXTRACT(DOW FROM created_at) as dow, SUM(total_amount) as total
         FROM invoices WHERE client_id = $1 AND status NOT IN ('cancelled', 'annulled', 'anulada')
         GROUP BY dow ORDER BY total ASC LIMIT 1`,
        [clientId]
      );
      const daysMap: { [key: number]: string } = {
        0: 'Domingo', 1: 'Lunes', 2: 'Martes', 3: 'Miércoles',
        4: 'Jueves', 5: 'Viernes', 6: 'Sábado'
      };
      const lowestSalesDay = dayRes.rows[0] ? daysMap[parseInt(dayRes.rows[0].dow)] : 'Martes';

      // 3. Producto estrella más vendido del catálogo
      const prodRes = await pool.query(
        `SELECT name, price, cost_price FROM products WHERE client_id = $1 ORDER BY price DESC LIMIT 1`,
        [clientId]
      );
      const topProduct = prodRes.rows[0] ? prodRes.rows[0].name : 'Plato Principal';

      res.json({
        success: true,
        insights: {
          real_avg_ticket: Math.round(avgTicket),
          total_invoices: totalInvoices,
          total_revenue: totalRevenue,
          lowest_sales_day: lowestSalesDay,
          top_product_name: topProduct,
          target_suggested_ticket: Math.round(avgTicket > 0 ? avgTicket * 1.2 : 32000)
        }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // ENDPOINTS DE FINANZAS Y GASTOS FIJOS (CONTABILIDAD)
  // ==========================================

  // Obtener Gastos Operativos (Contabilidad)
  app.get('/api/clients/:clientId/fixed-expenses', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { dateFromStr, dateToStr } = getAccountingDateRange(req.query);

      const query = `
        SELECT *, 
               TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM-DD') as effective_date, 
               TO_CHAR(expense_date, 'YYYY-MM-DD') as expense_date_str 
        FROM monthly_fixed_expenses 
        WHERE client_id = $1
          AND COALESCE(expense_date, created_at::date) >= $2::date
          AND COALESCE(expense_date, created_at::date) <= $3::date
        ORDER BY COALESCE(expense_date, created_at::date) DESC, created_at DESC
      `;

      const result = await pool.query(query, [clientId, dateFromStr, dateToStr]);
      res.json({ success: true, expenses: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Agregar Gasto Operativo (Fijo u Ocasional) con Método de Pago
  app.post('/api/clients/:clientId/fixed-expenses', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { concept, category, expense_type, expense_date, amount, notes, period_month_year, payment_method } = req.body;

      if (!concept || !amount) {
        return res.status(400).json({ success: false, error: 'Concepto y monto son obligatorios.' });
      }

      const effDate = expense_date || new Date().toISOString().split('T')[0];
      const periodMY = period_month_year || effDate.substring(0, 7);
      const cleanPaymentMethod = (payment_method || 'transferencia').toLowerCase().trim();

      const result = await pool.query(
        `INSERT INTO monthly_fixed_expenses (client_id, concept, category, expense_type, expense_date, amount, notes, period_month_year, payment_method)
         VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8, $9)
         RETURNING *, TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM-DD') as effective_date, TO_CHAR(expense_date, 'YYYY-MM-DD') as expense_date_str`,
        [clientId, concept, category || 'operativo', expense_type || 'fijo', effDate, parseFloat(amount), notes || null, periodMY, cleanPaymentMethod]
      );

      res.json({ success: true, expense: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Eliminar Gasto Fijo Operativo
  app.delete('/api/clients/:clientId/fixed-expenses/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, id } = req.params;
      await pool.query(`DELETE FROM monthly_fixed_expenses WHERE id = $1 AND client_id = $2`, [id, clientId]);
      res.json({ success: true, message: 'Gasto fijo eliminado.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Editar Gasto Operativo (Fijo u Ocasional) con Método de Pago
  app.put('/api/clients/:clientId/fixed-expenses/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, id } = req.params;
      const { concept, category, expense_type, notes, amount, expense_date, payment_method } = req.body;

      const reqUser = (req as any).user;
      const userRole = (reqUser?.role || reqUser?.employeeRole || '').toLowerCase();
      const isEmployee = (reqUser?.isEmployee || reqUser?.employeeId) && userRole !== 'admin' && userRole !== 'superadmin';
      const isAdmin = !isEmployee;

      const existingRes = await pool.query(
        `SELECT *, TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM-DD') as effective_date FROM monthly_fixed_expenses WHERE id = $1 AND client_id = $2`,
        [id, clientId]
      );
      if (existingRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Registro de gasto no encontrado.' });
      }
      const existing = existingRes.rows[0];

      // Todos los usuarios con acceso pueden editar: concepto, categoría, tipo, notas y método de pago
      const updatedConcept = concept !== undefined ? concept : existing.concept;
      const updatedCategory = category !== undefined ? category : existing.category;
      const updatedExpenseType = expense_type !== undefined ? expense_type : existing.expense_type;
      const updatedNotes = notes !== undefined ? notes : existing.notes;
      const updatedPaymentMethod = payment_method !== undefined ? String(payment_method).toLowerCase().trim() : (existing.payment_method || 'transferencia');

      // Solo administradores pueden modificar monto y fecha
      let updatedAmount = existing.amount;
      let updatedExpenseDate = existing.effective_date;

      if (isAdmin) {
        if (amount !== undefined && amount !== null && amount !== '') {
          updatedAmount = parseFloat(amount);
        }
        if (expense_date) {
          updatedExpenseDate = expense_date;
        }
      }

      const periodMY = updatedExpenseDate ? String(updatedExpenseDate).substring(0, 7) : existing.period_month_year;

      const result = await pool.query(
        `UPDATE monthly_fixed_expenses
         SET concept = $1, category = $2, expense_type = $3, notes = $4, amount = $5, expense_date = $6::date, period_month_year = $7, payment_method = $8
         WHERE id = $9 AND client_id = $10
         RETURNING *, TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM-DD') as effective_date, TO_CHAR(expense_date, 'YYYY-MM-DD') as expense_date_str`,
        [updatedConcept, updatedCategory, updatedExpenseType, updatedNotes, updatedAmount, updatedExpenseDate, periodMY, updatedPaymentMethod, id, clientId]
      );

      res.json({ success: true, expense: result.rows[0], message: 'Gasto actualizado exitosamente.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // ENDPOINTS DE PLANEACIÓN EMPRESARIAL DE ÉLITE (FINANZAS Y DEUDA)
  // ==========================================

  // Modelo financiero consolidado
  app.get('/api/clients/:clientId/planning/financial-model', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;

      // 1. Calcular Nómina Total (Salario base + 49.5% Prestaciones de Ley y Carga Empleador)
      const empRes = await pool.query(
        `SELECT COALESCE(SUM(COALESCE(basic_salary, 0) + COALESCE(allowances, 0) + COALESCE(transport_allowance, 0)), 0) as total_base
         FROM employees
         WHERE client_id = $1 AND is_active = true`,
        [clientId]
      );
      const totalBasePayroll = parseFloat(empRes.rows[0]?.total_base || '0');
      // Prestaciones sociales + Seguridad Social empleador = ~49.5% adicional sobre el salario base
      const totalPayrollCost = totalBasePayroll * 1.495;

      // 2. Sumar Gastos Fijos de Contabilidad
      const fixedRes = await pool.query(
        `SELECT COALESCE(SUM(amount), 0) as total_fixed
         FROM monthly_fixed_expenses
         WHERE client_id = $1`,
        [clientId]
      );
      const totalFixedExpenses = parseFloat(fixedRes.rows[0]?.total_fixed || '0');

      // 3. Obtener Inversiones Iniciales (CAPEX)
      const invRes = await pool.query(
        `SELECT * FROM enterprise_initial_investment WHERE client_id = $1 ORDER BY created_at ASC`,
        [clientId]
      );
      const investments = invRes.rows;
      const totalInitialInvestment = investments.reduce((acc: number, item: any) => acc + parseFloat(item.amount || '0'), 0);

      // 4. Obtener Préstamos Bancarios & Deuda
      const loanRes = await pool.query(
        `SELECT * FROM enterprise_loans WHERE client_id = $1 AND is_active = true ORDER BY created_at ASC`,
        [clientId]
      );
      const loans = loanRes.rows;
      const totalMonthlyDebtService = loans.reduce((acc: number, item: any) => acc + parseFloat(item.monthly_installment_amount || '0'), 0);

      // 5. Calcular Margen de Ganancia Promedio del Inventario
      const prodRes = await pool.query(
        `SELECT price, cost_price FROM products WHERE client_id = $1 AND price > 0`,
        [clientId]
      );
      let avgMarginRatio = 0.40; // Default 40%
      if (prodRes.rows.length > 0) {
        let totalMarginSum = 0;
        let validProductsCount = 0;
        for (const p of prodRes.rows) {
          const price = parseFloat(p.price || '0');
          const cost = parseFloat(p.cost_price || '0');
          if (price > 0 && cost >= 0) {
            const margin = (price - cost) / price;
            totalMarginSum += margin;
            validProductsCount++;
          }
        }
        if (validProductsCount > 0) {
          avgMarginRatio = Math.max(0.10, Math.min(0.90, totalMarginSum / validProductsCount));
        }
      }

      // 6. Indicadores Clave de Equilibrio
      const totalOperationalFixedCosts = totalPayrollCost + totalFixedExpenses;
      const breakEvenAccounting = avgMarginRatio > 0 ? (totalOperationalFixedCosts / avgMarginRatio) : 0;
      const breakEvenFinancialReal = avgMarginRatio > 0 ? ((totalOperationalFixedCosts + totalMonthlyDebtService) / avgMarginRatio) : 0;

      res.json({
        success: true,
        data: {
          payroll: {
            basePayroll: totalBasePayroll,
            socialBenefitsRate: 0.495,
            totalPayrollCost: totalPayrollCost
          },
          fixedExpenses: {
            totalFixedExpenses: totalFixedExpenses
          },
          investments: {
            list: investments,
            totalInitialInvestment: totalInitialInvestment
          },
          loans: {
            list: loans,
            totalMonthlyDebtService: totalMonthlyDebtService
          },
          metrics: {
            avgMarginRatio: avgMarginRatio,
            totalOperationalFixedCosts: totalOperationalFixedCosts,
            breakEvenAccounting: breakEvenAccounting,
            breakEvenFinancialReal: breakEvenFinancialReal
          }
        }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Agregar Inversión Inicial (CAPEX)
  app.post('/api/clients/:clientId/planning/initial-investment', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { category, concept, amount, notes } = req.body;

      if (!category || !concept || !amount) {
        return res.status(400).json({ success: false, error: 'Categoría, concepto y monto son obligatorios.' });
      }

      const result = await pool.query(
        `INSERT INTO enterprise_initial_investment (client_id, category, concept, amount, notes)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [clientId, category, concept, parseFloat(amount), notes || null]
      );

      res.json({ success: true, investment: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Eliminar Inversión Inicial
  app.delete('/api/clients/:clientId/planning/initial-investment/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, id } = req.params;
      await pool.query(`DELETE FROM enterprise_initial_investment WHERE id = $1 AND client_id = $2`, [id, clientId]);
      res.json({ success: true, message: 'Ítem de inversión inicial eliminado.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Agregar Préstamo Bancario / Deuda
  app.post('/api/clients/:clientId/planning/loans', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { bank_name, loan_amount, monthly_interest_rate, term_months, notes } = req.body;

      if (!bank_name || !loan_amount || !term_months) {
        return res.status(400).json({ success: false, error: 'Entidad, monto del préstamo y plazo en meses son obligatorios.' });
      }

      const P = parseFloat(loan_amount);
      const i = parseFloat(monthly_interest_rate || '1.5') / 100;
      const n = parseInt(term_months);

      let monthlyInstallment = 0;
      if (i > 0) {
        monthlyInstallment = P * (i * Math.pow(1 + i, n)) / (Math.pow(1 + i, n) - 1);
      } else {
        monthlyInstallment = P / n;
      }

      const result = await pool.query(
        `INSERT INTO enterprise_loans (client_id, bank_name, loan_amount, monthly_interest_rate, term_months, monthly_installment_amount, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [clientId, bank_name, P, parseFloat(monthly_interest_rate || '1.5'), n, monthlyInstallment, notes || null]
      );

      res.json({ success: true, loan: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Eliminar Préstamo Bancario
  app.delete('/api/clients/:clientId/planning/loans/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, id } = req.params;
      await pool.query(`DELETE FROM enterprise_loans WHERE id = $1 AND client_id = $2`, [id, clientId]);
      res.json({ success: true, message: 'Préstamo bancario eliminado.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });



}
