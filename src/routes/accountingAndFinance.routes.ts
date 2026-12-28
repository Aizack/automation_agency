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
import { getTenantLocalDateStr, getTenantLocalYearMonth } from '../utils/dateTime';
import { requirePlanFeature } from '../middlewares/planFeatureMiddleware';
import { resolveExpenseCategoryMeta } from '../data/pucColombiaSeed';
import { isFinanceWriteRole } from '../config/rolePermissions';
import {
  isPeriodLocked,
  ensureBankSubaccountForBank,
  recordBankOpeningBalanceEntry,
  reverseEntryForSource,
} from '../services/accountingService';
import {
  recordExpenseAccountingEntry,
  recordAssetPurchaseEntry,
  recordLoanDisbursementEntry,
  hasActiveExpensePayablePayments,
} from '../services/accountingAutomationService';
import { uploadTenantFile } from '../services/storageService';
import {
  computeDeterministicFinancialModel,
  simulateFinancialScenario,
  generateAiCfoStrategy,
  getLatestAiCfoStrategy,
} from '../services/financialPlanningService';
import {
  getAccountingCashSummary,
  getAccountingCashDailyTrend,
  getAccountingInvoicesWithCollected,
} from '../services/accountingCashFlowService';

export function registerAccountingAndFinanceRoutes(app: Express) {
  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINTS TAREA 2 — MÓDULO CONTABLE
  // ══════════════════════════════════════════════════════════════════════════

  // Función unificada para cálculo preciso de períodos contables en hora local Colombia (Ingresos y Gastos)
  const formatYmd = (y: number, m: number, d: number): string =>
    `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  const shiftMonths = (y: number, m: number, deltaMonths: number): { year: number; month: number } => {
    const total = y * 12 + (m - 1) + deltaMonths;
    const nextY = Math.floor(total / 12);
    const nextM = ((total % 12) + 12) % 12 + 1;
    return { year: nextY, month: nextM };
  };

  const getAccountingDateRange = (query: any): { dateFromStr: string; dateToStr: string } => {
    const rawMonth = query.month !== undefined ? String(query.month).trim().toLowerCase() : '';
    const queryMonth = rawMonth && rawMonth !== 'all' ? parseInt(rawMonth, 10) : null;
    const queryYear = query.year ? parseInt(query.year as string, 10) : null;
    const period = (query.period as string) || 'month';
    const rawRefDate = typeof query.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(query.date)
      ? query.date.slice(0, 10)
      : getTenantLocalDateStr('America/Bogota');

    if (rawMonth === 'all' && queryYear !== null && !isNaN(queryYear)) {
      return {
        dateFromStr: `${formatYmd(queryYear, 1, 1)} 00:00:00`,
        dateToStr: `${formatYmd(queryYear, 12, 31)} 23:59:59.999`
      };
    }

    if (queryMonth !== null && queryYear !== null && !isNaN(queryMonth) && !isNaN(queryYear)) {
      const lastDay = new Date(queryYear, queryMonth, 0).getDate();
      return {
        dateFromStr: `${formatYmd(queryYear, queryMonth, 1)} 00:00:00`,
        dateToStr: `${formatYmd(queryYear, queryMonth, lastDay)} 23:59:59.999`
      };
    }

    const [yStr, mStr, dStr] = rawRefDate.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    const d = parseInt(dStr, 10);

    let fromYmd = rawRefDate;
    if (period === 'day') {
      fromYmd = rawRefDate;
    } else if (period === 'week') {
      const noonLocal = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
      const dow = noonLocal.getUTCDay();
      const offsetDays = dow === 0 ? 6 : dow - 1;
      const monDate = new Date(noonLocal.getTime() - offsetDays * 86400000);
      fromYmd = formatYmd(monDate.getUTCFullYear(), monDate.getUTCMonth() + 1, monDate.getUTCDate());
    } else if (period === 'month') {
      fromYmd = formatYmd(y, m, 1);
    } else if (period === 'quarter') {
      const q = shiftMonths(y, m, -2);
      fromYmd = formatYmd(q.year, q.month, 1);
    } else if (period === 'semester') {
      const s = shiftMonths(y, m, -5);
      fromYmd = formatYmd(s.year, s.month, 1);
    } else if (period === 'year') {
      fromYmd = formatYmd(y, 1, 1);
    }

    return {
      dateFromStr: `${fromYmd} 00:00:00`,
      dateToStr: `${rawRefDate} 23:59:59.999`
    };
  };

  // 1. Resumen Contable de Flujo Real (/api/clients/:clientId/accounting/summary)
  app.get('/api/clients/:clientId/accounting/summary', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const period = (req.query.period as string) || 'month';
      const { dateFromStr, dateToStr } = getAccountingDateRange(req.query);

      const summary = await getAccountingCashSummary({
        clientId: String(clientId),
        dateFromStr,
        dateToStr,
      });

      res.json({
        success: true,
        period,
        date_range: {
          from: dateFromStr.split(' ')[0],
          to: dateToStr.split(' ')[0]
        },
        ...summary,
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
          COALESCE(ii.product_id::text, COALESCE(ii.item_name, ii.product_name, 'servicio')) as product_id,
          COALESCE(p.name, ii.item_name, ii.product_name, 'Producto / Servicio') as product_name,
          COALESCE(SUM(ii.quantity), 0)::int as total_sold,
          COALESCE(SUM(ii.quantity * ii.price), 0)::numeric as total_revenue,
          COALESCE(AVG(ii.price), 0)::numeric as avg_price
        FROM invoice_items ii
        JOIN invoices i ON ii.invoice_id = i.id
        LEFT JOIN products p ON ii.product_id = p.id
        WHERE i.client_id = $1
          AND i.created_at >= $2
          AND i.created_at <= $3
          AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
          AND COALESCE(i.document_type, 'FV') = 'FV'
          AND i.invoice_number NOT LIKE 'DS-%'
        GROUP BY 1, 2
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

  // 3. Tendencia Diaria de Recaudo Real (/api/clients/:clientId/accounting/daily-trend)
  app.get('/api/clients/:clientId/accounting/daily-trend', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { dateFromStr, dateToStr } = getAccountingDateRange(req.query);
      const trend = await getAccountingCashDailyTrend({
        clientId: String(clientId),
        dateFromStr,
        dateToStr,
      });

      res.json({ success: true, trend });
    } catch (err: any) {
      console.error("[Accounting Daily Trend Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. Listado Detallado de Facturas / Ingresos y Recaudos Contables (/api/clients/:clientId/accounting/invoices)
  app.get('/api/clients/:clientId/accounting/invoices', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { dateFromStr, dateToStr } = getAccountingDateRange(req.query);
      const invoices = await getAccountingInvoicesWithCollected({
        clientId: String(clientId),
        dateFromStr,
        dateToStr,
      });

      res.json({ success: true, invoices });
    } catch (err: any) {
      console.error("[Accounting Invoices Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINTS TAREA 3 — CUENTAS BANCARIAS DEL NEGOCIO (CRUD)
  // ══════════════════════════════════════════════════════════════════════════

  // Listar Cuentas Bancarias Activas con subcuenta PUC y saldo real
  app.get('/api/clients/:clientId/bank-accounts', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const result = await pool.query(`
        SELECT b.id, b.bank_name, b.account_type, b.account_number, b.account_holder,
               b.puc_code, COALESCE(b.initial_balance, 0)::numeric as initial_balance,
               b.is_active, b.created_at,
               COALESCE(aa.name, '') as puc_name,
               (
                 CASE
                   WHEN EXISTS (
                     SELECT 1 FROM accounting_entries oe
                     WHERE oe.client_id = b.client_id
                       AND oe.source_type = 'opening_balance'
                       AND oe.source_id::text = b.id::text
                       AND oe.status = 'posted'
                   ) THEN 0
                   ELSE COALESCE(b.initial_balance, 0)
                 END + COALESCE((
                  SELECT SUM(l.debit - l.credit)
                  FROM accounting_entry_lines l
                  JOIN accounting_entries e ON l.entry_id = e.id
                  WHERE e.client_id = b.client_id
                    AND e.status = 'posted'
                    AND l.puc_code = b.puc_code
                ), 0)
              )::numeric as current_balance
       FROM business_bank_accounts b
       LEFT JOIN accounting_accounts aa ON aa.client_id = b.client_id AND aa.puc_code = b.puc_code
        WHERE b.client_id = $1 AND b.is_active = true
        ORDER BY b.bank_name ASC
      `, [clientId]);
      res.json({ success: true, accounts: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Crear Cuenta Bancaria (autogenera auxiliar 1110/1120 + asiento saldo inicial opcional)
  app.post('/api/clients/:clientId/bank-accounts', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden crear cuentas bancarias.' });
      }
      const clientId = String(req.params.clientId);
      const { bank_name, account_type, account_number, account_holder, initial_balance } = req.body;
      if (!bank_name || !account_number) {
        return res.status(400).json({ success: false, error: 'El nombre del banco y el número de cuenta son obligatorios.' });
      }

      const initBal = Math.max(0, parseFloat(initial_balance || '0') || 0);
      const inserted = await pool.query(`
        INSERT INTO business_bank_accounts (client_id, bank_name, account_type, account_number, account_holder, initial_balance)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
      `, [clientId, bank_name.trim(), account_type || 'ahorros', account_number.trim(), account_holder ? account_holder.trim() : null, initBal]);

      const bankRow = inserted.rows[0];
      const pucCode = await ensureBankSubaccountForBank({
        clientId,
        bankAccountId: bankRow.id,
        bankName: bankRow.bank_name,
        accountType: bankRow.account_type,
        accountNumber: bankRow.account_number,
      });

      const updated = await pool.query(
        `UPDATE business_bank_accounts SET puc_code = $1 WHERE id = $2 RETURNING *`,
        [pucCode, bankRow.id]
      );

      if (initBal > 0) {
        await recordBankOpeningBalanceEntry({
          clientId,
          bankAccountId: bankRow.id,
          bankPucCode: pucCode,
          bankName: bankRow.bank_name,
          initialBalance: initBal,
          createdBy: (req as any).user?.name || (req as any).user?.username || 'admin',
        });
      }

      await logReqAudit(req, clientId, 'CREAR_CUENTA_BANCARIA', 'Contabilidad', `Cuenta bancaria ${bankRow.bank_name} (${bankRow.account_number}) creada con PUC ${pucCode}.`, { pucCode, initBal }, 'bank_account', bankRow.id);
      res.json({ success: true, account: updated.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Editar Cuenta Bancaria
  app.put('/api/clients/:clientId/bank-accounts/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden editar cuentas bancarias.' });
      }
      const clientId = String(req.params.clientId);
      const id = String(req.params.id);
      const { bank_name, account_type, account_number, account_holder, initial_balance } = req.body;
      const prevRes = await pool.query(`SELECT * FROM business_bank_accounts WHERE id = $1 AND client_id = $2 LIMIT 1`, [id, clientId]);
      if (prevRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Cuenta bancaria no encontrada.' });
      }
      const prevBank = prevRes.rows[0];
      const parsedInit = initial_balance !== undefined && initial_balance !== null && initial_balance !== ''
        ? Math.max(0, parseFloat(initial_balance) || 0)
        : null;

      const initChanged = parsedInit !== null && Math.abs(parsedInit - Number(prevBank.initial_balance || 0)) >= 0.01;
      if (initChanged) {
        const origOpenRes = await pool.query(
          `SELECT TO_CHAR(entry_date, 'YYYY-MM') AS ym FROM accounting_entries
           WHERE client_id = $1 AND source_type = 'opening_balance' AND source_id::text = $2 AND status = 'posted'
           ORDER BY created_at DESC LIMIT 1`,
          [clientId, id]
        );
        const targetOpenPeriod = origOpenRes.rows[0]?.ym || getTenantLocalDateStr('America/Bogota').slice(0, 7);
        if (await isPeriodLocked(clientId, targetOpenPeriod)) {
          return res.status(409).json({
            success: false,
            error: `El período contable ${targetOpenPeriod} está cerrado y no permite modificar el saldo inicial bancario.`,
          });
        }
      }

      const result = await pool.query(`
        UPDATE business_bank_accounts
        SET bank_name = COALESCE($1, bank_name),
            account_type = COALESCE($2, account_type),
            account_number = COALESCE($3, account_number),
            account_holder = COALESCE($4, account_holder),
            initial_balance = COALESCE($5, initial_balance)
        WHERE id = $6 AND client_id = $7
        RETURNING *
      `, [bank_name, account_type, account_number, account_holder, parsedInit, id, clientId]);

      if (result.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Cuenta bancaria no encontrada.' });
      }
      let bankRow = result.rows[0];
      if (!bankRow.puc_code) {
        const pucCode = await ensureBankSubaccountForBank({
          clientId,
          bankAccountId: bankRow.id,
          bankName: bankRow.bank_name,
          accountType: bankRow.account_type,
          accountNumber: bankRow.account_number,
        });
        const upd = await pool.query(`UPDATE business_bank_accounts SET puc_code = $1 WHERE id = $2 RETURNING *`, [pucCode, bankRow.id]);
        bankRow = upd.rows[0];
      }

      if (initChanged && bankRow.puc_code) {
        const userName = (req as any).user?.full_name || (req as any).user?.name || (req as any).user?.username || 'admin';
        await reverseEntryForSource({
          clientId,
          sourceType: 'opening_balance',
          sourceId: id,
          reason: 'Actualización de saldo inicial en cuenta bancaria',
          createdBy: userName,
        });
        if (parsedInit! > 0) {
          await recordBankOpeningBalanceEntry({
            clientId,
            bankAccountId: bankRow.id,
            bankPucCode: bankRow.puc_code,
            bankName: bankRow.bank_name,
            initialBalance: parsedInit!,
            createdBy: userName,
          });
        }
      }

      res.json({ success: true, account: bankRow });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Eliminar (Soft delete) Cuenta Bancaria
  app.delete('/api/clients/:clientId/bank-accounts/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden eliminar cuentas bancarias.' });
      }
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
      const refDate = (req.query.date as string) || getTenantLocalDateStr('America/Bogota');
      const { dateFromStr, dateToStr } = getAccountingDateRange({ period, date: refDate });
      const daysInPeriod = Math.max(1, Math.ceil((new Date(dateToStr).getTime() - new Date(dateFromStr).getTime()) / (1000 * 3600 * 24)));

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
          AND COALESCE(i.document_type, 'FV') = 'FV'
          AND i.invoice_number NOT LIKE 'DS-%'
        WHERE p.client_id = $1
        GROUP BY p.id, p.name, p.stock
        ORDER BY units_sold DESC
      `, [clientId, dateFromStr, dateToStr]);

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
         FROM invoices WHERE client_id = $1 AND status NOT IN ('cancelled', 'annulled', 'anulada') AND COALESCE(document_type, 'FV') = 'FV' AND invoice_number NOT LIKE 'DS-%'`,
        [clientId]
      );
      const avgTicket = parseFloat(invRes.rows[0]?.avg_ticket || 0);
      const totalInvoices = parseInt(invRes.rows[0]?.total_invoices || 0);
      const totalRevenue = parseFloat(invRes.rows[0]?.total_revenue || 0);

      // 2. Día de la semana con menor facturación histórica (0=Domingo, 1=Lunes, 2=Martes, etc.)
      const dayRes = await pool.query(
        `SELECT EXTRACT(DOW FROM created_at) as dow, SUM(total_amount) as total
         FROM invoices WHERE client_id = $1 AND status NOT IN ('cancelled', 'annulled', 'anulada') AND COALESCE(document_type, 'FV') = 'FV' AND invoice_number NOT LIKE 'DS-%'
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
  // ENDPOINTS DE FINANZAS Y GASTOS (CONTABILIDAD)
  // ==========================================

  // Obtener Gastos Operativos con filtros (mes/año, método, tipo, estado, PUC)
  app.get('/api/clients/:clientId/fixed-expenses', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { dateFromStr, dateToStr } = getAccountingDateRange(req.query);
      const paymentMethod = typeof req.query.paymentMethod === 'string' ? req.query.paymentMethod.trim().toLowerCase() : '';
      const expenseType = typeof req.query.expenseType === 'string' ? req.query.expenseType.trim().toLowerCase() : '';
      const pucCode = typeof req.query.pucCode === 'string' ? req.query.pucCode.trim() : '';
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId.trim() : '';
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
      const rawYearParam = String(req.query.year || '').trim().toLowerCase();
      const pendingPayment = String(req.query.pendingPayment || '').toLowerCase() === 'true';
      const skipDateRangeForCxp = pendingPayment && (!rawYearParam || rawYearParam === 'all');
      const includeAnnulled = req.query.include_annulled === 'true' || statusFilter === 'all';

      const conditions: string[] = [`m.client_id = $1`];
      const params: any[] = [clientId];
      if (!skipDateRangeForCxp) {
        params.push(dateFromStr, dateToStr);
        conditions.push(
          `COALESCE(m.expense_date, m.created_at::date) >= $${params.length - 1}::date`,
          `COALESCE(m.expense_date, m.created_at::date) <= $${params.length}::date`
        );
      }

      if (pendingPayment) {
        conditions.push(`COALESCE(m.status, 'active') != 'annulled'`);
        conditions.push(`LOWER(COALESCE(m.payment_method, '')) IN ('por_pagar', 'credito', 'crédito')`);
        conditions.push(`COALESCE(m.payment_status, 'por_pagar') != 'pagado'`);
        conditions.push(`GREATEST(0, GREATEST(0, m.amount - COALESCE(m.withholding_amount, 0)) - COALESCE(m.paid_amount, 0)) > 0.5`);
      } else if (statusFilter && statusFilter !== 'all') {
        params.push(statusFilter);
        conditions.push(`COALESCE(m.status, 'active') = $${params.length}`);
      } else if (!includeAnnulled) {
        conditions.push(`COALESCE(m.status, 'active') != 'annulled'`);
      }

      if (paymentMethod && paymentMethod !== 'all') {
        params.push(paymentMethod);
        conditions.push(`LOWER(COALESCE(m.payment_method, 'transferencia')) = $${params.length}`);
      }
      if (expenseType && expenseType !== 'all') {
        params.push(expenseType);
        conditions.push(`LOWER(COALESCE(m.expense_type, 'ocasional')) = $${params.length}`);
      }
      if (pucCode) {
        params.push(`${pucCode}%`);
        conditions.push(`m.puc_code LIKE $${params.length}`);
      }
      if (branchId && branchId !== 'all') {
        params.push(branchId);
        conditions.push(`m.branch_id = $${params.length}`);
      }

      const query = `
        SELECT m.*,
               m.third_party_name as supplier_name,
               m.third_party_doc_number as supplier_document,
               m.invoice_reference as invoice_number,
               m.subtotal_amount as subtotal,
               m.created_by_user_name as created_by,
               COALESCE(NULLIF(m.net_paid, 0), GREATEST(0, m.amount - COALESCE(m.withholding_amount, 0))) as net_paid,
               COALESCE(m.paid_amount, 0) as paid_amount,
               GREATEST(0, GREATEST(0, m.amount - COALESCE(m.withholding_amount, 0)) - COALESCE(m.paid_amount, 0)) as remaining_payable,
               b.bank_name,
               b.account_number as bank_account_number,
               TO_CHAR(COALESCE(m.expense_date, m.created_at::date), 'YYYY-MM-DD') as effective_date,
               TO_CHAR(m.expense_date, 'YYYY-MM-DD') as expense_date_str
        FROM monthly_fixed_expenses m
        LEFT JOIN business_bank_accounts b ON m.bank_account_id = b.id
        WHERE ${conditions.join(' AND ')}
        ORDER BY COALESCE(m.expense_date, m.created_at::date) DESC, m.created_at DESC
      `;

      const result = await pool.query(query, params);
      const enriched = result.rows.map((row) => {
        const meta = resolveExpenseCategoryMeta(row.category);
        return {
          ...row,
          category_label: meta.label,
          puc_code: row.puc_code || meta.puc_code,
          dian_concept_code: row.dian_concept_code || meta.dian_concept,
          status: row.status || 'active',
        };
      });

      const activeRows = enriched.filter((r) => r.status !== 'annulled');
      const summary = {
        totalAmount: activeRows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0),
        totalFixed: activeRows.filter((r) => (r.expense_type || 'ocasional') === 'fijo').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0),
        totalOccasional: activeRows.filter((r) => (r.expense_type || 'ocasional') !== 'fijo').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0),
        totalWithholding: activeRows.reduce((s, r) => s + (parseFloat(r.withholding_amount) || 0), 0),
        count: activeRows.length,
      };

      let pendingPurchaseOrders: any[] = [];
      let pendingSupportDocuments: any[] = [];
      if (pendingPayment) {
        const poParams: any[] = [clientId];
        const poDateFilter = skipDateRangeForCxp
          ? ''
          : (() => {
              poParams.push(dateFromStr, dateToStr);
              return `AND COALESCE(po.received_at, po.created_at) >= $2::timestamp
             AND COALESCE(po.received_at, po.created_at) <= $3::timestamp`;
            })();
        const poCxPRes = await pool.query(
          `SELECT po.id, po.order_number, po.supplier_invoice_number, po.total_amount,
                  COALESCE(po.withholding_amount, 0) AS withholding_amount,
                  GREATEST(0, po.total_amount - COALESCE(po.withholding_amount, 0)) AS net_payable,
                  COALESCE(po.paid_amount, 0) AS paid_amount,
                  GREATEST(0, GREATEST(0, COALESCE(po.total_amount, 0) - COALESCE(po.withholding_amount, 0)) - COALESCE(po.paid_amount, 0)) AS remaining_payable,
                  TO_CHAR(COALESCE(po.received_at, po.created_at), 'YYYY-MM-DD') AS received_date,
                  TO_CHAR(po.due_date, 'YYYY-MM-DD') AS due_date,
                  po.payment_status,
                  s.name AS supplier_name, s.document_type AS supplier_doc_type, s.document_number AS supplier_document
           FROM purchase_orders po
           LEFT JOIN suppliers s ON po.supplier_id = s.id
           WHERE po.client_id = $1
             AND po.status IN ('recibido', 'received')
             AND COALESCE(po.payment_status, 'por_pagar') = 'por_pagar'
             AND GREATEST(0, GREATEST(0, COALESCE(po.total_amount, 0) - COALESCE(po.withholding_amount, 0)) - COALESCE(po.paid_amount, 0)) > 0.5
             ${poDateFilter}
           ORDER BY po.received_at DESC NULLS LAST, po.created_at DESC`,
          poParams
        );
        pendingPurchaseOrders = poCxPRes.rows;

        const dsCxPRes = await pool.query(
          `SELECT id, document_number, concept, puc_code,
                  provider_name, provider_doc_type, provider_doc_number,
                  TO_CHAR(issue_date, 'YYYY-MM-DD') AS issue_date,
                  COALESCE(NULLIF(total_amount, 0), net_payable_amount) AS net_payable,
                  COALESCE(paid_amount, 0) AS paid_amount,
                  GREATEST(0, COALESCE(NULLIF(total_amount, 0), net_payable_amount) - COALESCE(paid_amount, 0)) AS remaining_payable,
                  payment_status
           FROM support_documents
           WHERE client_id = $1
             AND COALESCE(status, 'registered') != 'annulled'
             AND COALESCE(payment_status, CASE WHEN LOWER(COALESCE(payment_method, '')) IN ('por_pagar', 'credito') THEN 'por_pagar' ELSE 'pagado' END) = 'por_pagar'
             AND GREATEST(0, COALESCE(NULLIF(total_amount, 0), net_payable_amount) - COALESCE(paid_amount, 0)) > 0.5
           ORDER BY issue_date DESC, created_at DESC`,
          [clientId]
        );
        pendingSupportDocuments = dsCxPRes.rows;
      }

      res.json({ success: true, expenses: enriched, pendingPurchaseOrders, pendingSupportDocuments, summary });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Agregar Gasto Operativo (Fijo u Ocasional) con validación fiscal, bloqueo de período y PUC automático
  app.post('/api/clients/:clientId/fixed-expenses', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const {
        concept, category, expense_type, expense_date, amount, notes, period_month_year, payment_method,
        puc_code, dian_concept_code, supplier_id, supplier_name, supplier_document, invoice_number,
        subtotal, tax_rate, tax_amount, withholding_rate, withholding_amount, net_paid,
        bank_account_id, branch_id, receipt_url, external_source
      } = req.body;

      const parsedAmount = parseFloat(amount);
      if (!concept || !String(concept).trim() || isNaN(parsedAmount) || parsedAmount <= 0) {
        return res.status(400).json({ success: false, error: 'Concepto y monto positivo mayor a cero son obligatorios.' });
      }
      if (!category || !String(category).trim()) {
        return res.status(400).json({ success: false, error: 'Debes seleccionar explícitamente la categoría contable del gasto.' });
      }

      const effDate = expense_date && /^\d{4}-\d{2}-\d{2}/.test(String(expense_date))
        ? String(expense_date).slice(0, 10)
        : getTenantLocalDateStr('America/Bogota');
      const periodMY = period_month_year || effDate.substring(0, 7);

      if (await isPeriodLocked(clientId, periodMY)) {
        return res.status(409).json({ success: false, error: `El período contable ${periodMY} se encuentra cerrado y no admite nuevos gastos.` });
      }

      const meta = resolveExpenseCategoryMeta(category);
      const resolvedPuc = puc_code || meta.puc_code;
      const resolvedDian = dian_concept_code || meta.dian_concept;
      const cleanPaymentMethod = (payment_method || 'transferencia').toLowerCase().trim();
      const resolvedExpType = expense_type === 'fijo' ? 'fijo' : 'ocasional';

      const parsedTaxAmount = parseFloat(tax_amount || '0') || 0;
      const parsedTaxRate = parseFloat(tax_rate || '0') || 0;
      const parsedWithholdingRate = parseFloat(withholding_rate || '0') || 0;
      const parsedSubtotal = subtotal !== undefined && subtotal !== null && subtotal !== ''
        ? parseFloat(subtotal)
        : Math.max(0, parsedAmount - parsedTaxAmount);
      const parsedWithholdingAmount = withholding_amount !== undefined && withholding_amount !== null && withholding_amount !== ''
        ? parseFloat(withholding_amount)
        : (parsedWithholdingRate > 0 ? Math.round(parsedSubtotal * (parsedWithholdingRate / 100)) : 0);
      const parsedNetPaid = net_paid !== undefined && net_paid !== null && net_paid !== ''
        ? parseFloat(net_paid)
        : Math.max(0, parsedAmount - parsedWithholdingAmount);

      const reqUser = (req as any).user;
      const createdByName = reqUser?.full_name || reqUser?.name || reqUser?.username || 'Usuario ERP';
      const createdById = reqUser?.userId || reqUser?.employeeId || reqUser?.id || null;
      const initialPayStatus =
        cleanPaymentMethod.includes('por_pagar') || cleanPaymentMethod === 'credito' || cleanPaymentMethod === 'crédito'
          ? 'por_pagar'
          : 'pagado';

      const result = await pool.query(
        `INSERT INTO monthly_fixed_expenses (
           client_id, concept, category, expense_type, expense_date, amount, notes, period_month_year, payment_method, payment_status,
           puc_code, dian_concept_code, supplier_id, third_party_name, third_party_doc_number, invoice_reference,
           subtotal_amount, tax_rate, tax_amount, withholding_rate, withholding_amount, net_paid,
           bank_account_id, branch_id, receipt_url, status, created_by_user_id, created_by_user_name, external_source
         ) VALUES (
           $1, $2, $3, $4, $5::date, $6, $7, $8, $9, $10,
           $11, $12, $13, $14, $15, $16,
           $17, $18, $19, $20, $21, $22,
           $23, $24, $25, 'active', $26, $27, $28
         )
         RETURNING *, third_party_name as supplier_name, third_party_doc_number as supplier_document, invoice_reference as invoice_number, subtotal_amount as subtotal, created_by_user_name as created_by, TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM-DD') as effective_date, TO_CHAR(expense_date, 'YYYY-MM-DD') as expense_date_str`,
        [
          clientId, String(concept).trim(), String(category).trim(), resolvedExpType, effDate, parsedAmount, notes || null, periodMY, cleanPaymentMethod, initialPayStatus,
          resolvedPuc, resolvedDian, supplier_id || null, supplier_name || null, supplier_document || null, invoice_number || null,
          parsedSubtotal, parsedTaxRate, parsedTaxAmount, parsedWithholdingRate, parsedWithholdingAmount, parsedNetPaid,
          bank_account_id || null, branch_id || null, receipt_url || null, createdById, createdByName, external_source || null
        ]
      );

      await logReqAudit(
        req,
        clientId,
        'CREAR_GASTO',
        'Contabilidad',
        `Gasto registrado: '${concept}' (${resolvedExpType}, PUC ${resolvedPuc}) por $${parsedAmount.toLocaleString('es-CO')} COP.`,
        { amount: parsedAmount, puc_code: resolvedPuc, payment_method: cleanPaymentMethod, net_paid: parsedNetPaid },
        'expense',
        result.rows[0].id
      );

      let accounting_posted = false;
      let accounting_warning: string | undefined;
      try {
        const entry = await recordExpenseAccountingEntry(result.rows[0].id, clientId, createdByName);
        accounting_posted = Boolean(entry?.id);
        if (!accounting_posted) {
          accounting_warning = 'El gasto se guardó, pero el período contable está cerrado o no generó asiento automático. Verifica Cierre de Períodos o sincroniza NIIF.';
        }
      } catch (accErr: any) {
        console.warn('[Accounting Hook Expense]:', accErr?.message || accErr);
        accounting_warning = `Gasto guardado, pero no se pudo contabilizar automáticamente: ${accErr?.message || 'Error contable'}`;
      }

      res.json({
        success: true,
        expense: { ...result.rows[0], category_label: meta.label },
        accounting_posted,
        ...(accounting_warning ? { accounting_warning } : {}),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Clonar gastos fijos del mes anterior al período seleccionado
  app.post('/api/clients/:clientId/fixed-expenses/clone-previous-fixed', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const nowYm = getTenantLocalYearMonth('America/Bogota');
      const [nowY, nowM] = nowYm.split('-').map((n) => parseInt(n, 10));
      const targetYear = parseInt(req.body?.year, 10) || nowY;
      const targetMonth = parseInt(req.body?.month, 10) || nowM;
      const targetPeriod = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;

      if (await isPeriodLocked(clientId, targetPeriod)) {
        return res.status(409).json({ success: false, error: `El período contable ${targetPeriod} está cerrado.` });
      }

      const prev = shiftMonths(targetYear, targetMonth, -1);
      const prevPeriod = `${prev.year}-${String(prev.month).padStart(2, '0')}`;
      const targetDate = `${targetPeriod}-01`;

      const prevFixedRes = await pool.query(
        `SELECT * FROM monthly_fixed_expenses
         WHERE client_id = $1
           AND expense_type = 'fijo'
           AND COALESCE(status, 'active') = 'active'
           AND TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM') = $2`,
        [clientId, prevPeriod]
      );

      if (prevFixedRes.rows.length === 0) {
        return res.json({ success: true, cloned: 0, message: `No se encontraron gastos fijos activos en ${prevPeriod}.` });
      }

      const existingRes = await pool.query(
        `SELECT LOWER(concept) as concept_lc FROM monthly_fixed_expenses
         WHERE client_id = $1 AND TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM') = $2 AND COALESCE(status, 'active') = 'active'`,
        [clientId, targetPeriod]
      );
      const existingConcepts = new Set(existingRes.rows.map((r) => r.concept_lc));

      const reqUser = (req as any).user;
      const createdByName = reqUser?.full_name || reqUser?.name || reqUser?.username || 'Clonación Mensual';
      let cloned = 0;

      for (const src of prevFixedRes.rows) {
        if (existingConcepts.has(String(src.concept || '').toLowerCase())) continue;
        const srcPm = String(src.payment_method || 'transferencia').toLowerCase().trim();
        const srcPayStatus =
          srcPm.includes('por_pagar') || srcPm === 'credito' || srcPm === 'crédito' ? 'por_pagar' : 'pagado';
        const insRes = await pool.query(
          `INSERT INTO monthly_fixed_expenses (
             client_id, concept, category, expense_type, expense_date, amount, notes, period_month_year, payment_method, payment_status,
             puc_code, dian_concept_code, supplier_id, third_party_name, third_party_doc_number,
             subtotal_amount, tax_rate, tax_amount, withholding_rate, withholding_amount, net_paid,
             bank_account_id, branch_id, status, created_by_user_name
           ) VALUES (
             $1, $2, $3, 'fijo', $4::date, $5, $6, $7, $8, $9,
             $10, $11, $12, $13, $14,
             $15, $16, $17, $18, $19, $20,
             $21, $22, 'active', $23
           ) RETURNING id`,
          [
            clientId, src.concept, src.category, targetDate, src.amount, src.notes, targetPeriod, srcPm, srcPayStatus,
            src.puc_code, src.dian_concept_code, src.supplier_id, src.third_party_name, src.third_party_doc_number,
            src.subtotal_amount || src.amount, src.tax_rate || 0, src.tax_amount || 0, src.withholding_rate || 0, src.withholding_amount || 0, src.net_paid || src.amount,
            src.bank_account_id, src.branch_id, createdByName
          ]
        );
        if (insRes.rows[0]?.id) {
          await recordExpenseAccountingEntry(insRes.rows[0].id, clientId, createdByName).catch((accErr: any) => {
            console.warn('[Accounting Hook Clone Expense]:', accErr?.message || accErr);
          });
        }
        cloned++;
      }

      await logReqAudit(req, clientId, 'CLONAR_GASTOS_FIJOS', 'Contabilidad', `Clonados ${cloned} gastos fijos de ${prevPeriod} hacia ${targetPeriod}.`, { cloned, prevPeriod, targetPeriod }, 'expense_batch', targetPeriod);
      res.json({ success: true, cloned, message: `Se clonaron ${cloned} gastos fijos del período ${prevPeriod}.` });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Subir comprobante (imagen/PDF) de gasto a almacenamiento tenant (R2 / local)
  app.post('/api/clients/:clientId/fixed-expenses/:id/receipt', authenticateToken as any, authorizeClientAccess as any, upload.single('file'), async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const id = String(req.params.id);
      if (!req.file) {
        return res.status(400).json({ success: false, error: 'Debe adjuntar una imagen o PDF como comprobante.' });
      }
      const receiptUrl = await uploadTenantFile(
        clientId,
        'receipts',
        req.file.originalname || `gasto-${id}.bin`,
        req.file.buffer,
        req.file.mimetype || 'application/octet-stream'
      );
      const upd = await pool.query(
        `UPDATE monthly_fixed_expenses SET receipt_url = $1 WHERE id = $2 AND client_id = $3 RETURNING *`,
        [receiptUrl, id, clientId]
      );
      if (upd.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Gasto no encontrado.' });
      }
      await logReqAudit(req, clientId, 'ADJUNTAR_SOPORTE_GASTO', 'Contabilidad', `Comprobante adjunto al gasto '${upd.rows[0].concept}'.`, { receiptUrl }, 'expense', id);
      res.json({ success: true, receipt_url: receiptUrl, expense: upd.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Anulación lógica segura de gasto (NO DELETE físico, solo admin/contabilidad con motivo y auditoría)
  app.delete('/api/clients/:clientId/fixed-expenses/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const id = String(req.params.id);
      const reqUser = (req as any).user;

      if (!isFinanceWriteRole(reqUser)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden anular gastos registrados.' });
      }

      const reason = String(req.body?.reason || req.query?.reason || '').trim();
      if (reason.length < 5) {
        return res.status(400).json({ success: false, error: 'Debes indicar un motivo de anulación válido (mínimo 5 caracteres).' });
      }

      const existingRes = await pool.query(
        `SELECT *, TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM') as ym FROM monthly_fixed_expenses WHERE id = $1 AND client_id = $2`,
        [id, clientId]
      );
      if (existingRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Registro de gasto no encontrado.' });
      }
      const existing = existingRes.rows[0];
      if (existing.status === 'annulled') {
        return res.status(400).json({ success: false, error: 'Este gasto ya fue anulado previamente.' });
      }
      if (await isPeriodLocked(clientId, existing.ym)) {
        return res.status(409).json({ success: false, error: `El período ${existing.ym} está cerrado y no permite anular gastos.` });
      }
      if (await hasActiveExpensePayablePayments(clientId, id, existing.paid_amount)) {
        return res.status(409).json({
          success: false,
          error: 'Este gasto tiene abonos o pagos CxP aplicados en Tesorería. Revierte primero el pago CxP desde el Libro Diario antes de anularlo.',
        });
      }

      const annulledBy = reqUser?.full_name || reqUser?.name || reqUser?.username || 'admin';
      const upd = await pool.query(
        `UPDATE monthly_fixed_expenses
         SET status = 'annulled', annulled_reason = $1, annulled_by = $2, annulled_at = CURRENT_TIMESTAMP
         WHERE id = $3 AND client_id = $4
         RETURNING *`,
        [reason, annulledBy, id, clientId]
      );

      await reverseEntryForSource({
        clientId,
        sourceType: 'expense',
        sourceId: id,
        reason,
        createdBy: annulledBy,
      });

      await logReqAudit(
        req,
        clientId,
        'ANULAR_GASTO',
        'Contabilidad',
        `Gasto '${existing.concept}' ($${parseFloat(existing.amount || '0').toLocaleString('es-CO')} COP) anulado. Motivo: ${reason}`,
        { reason, amount: existing.amount, period: existing.ym },
        'expense',
        id
      );

      res.json({ success: true, expense: upd.rows[0], message: 'Gasto anulado correctamente y auditado.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Editar Gasto Operativo (Fijo u Ocasional) con protección por rol y período cerrado
  app.put('/api/clients/:clientId/fixed-expenses/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const id = String(req.params.id);
      const {
        concept, category, expense_type, notes, amount, expense_date, payment_method,
        puc_code, dian_concept_code, supplier_id, supplier_name, supplier_document, invoice_number,
        subtotal, tax_rate, tax_amount, withholding_rate, withholding_amount, net_paid,
        bank_account_id, branch_id
      } = req.body;

      const reqUser = (req as any).user;
      const canEditCritical = isFinanceWriteRole(reqUser);

      const existingRes = await pool.query(
        `SELECT *, TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM-DD') as effective_date FROM monthly_fixed_expenses WHERE id = $1 AND client_id = $2`,
        [id, clientId]
      );
      if (existingRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Registro de gasto no encontrado.' });
      }
      const existing = existingRes.rows[0];
      if (existing.status === 'annulled') {
        return res.status(400).json({ success: false, error: 'No se puede editar un gasto anulado.' });
      }

      const existingPeriod = existing.effective_date ? String(existing.effective_date).substring(0, 7) : existing.period_month_year;
      if (await isPeriodLocked(clientId, existingPeriod)) {
        return res.status(409).json({ success: false, error: `El período contable ${existingPeriod} se encuentra cerrado.` });
      }

      const criticalAttempt = (
        (amount !== undefined && parseFloat(amount) !== parseFloat(existing.amount)) ||
        (expense_date !== undefined && String(expense_date).slice(0, 10) !== existing.effective_date) ||
        (puc_code !== undefined && puc_code !== existing.puc_code) ||
        (withholding_amount !== undefined && parseFloat(withholding_amount) !== parseFloat(existing.withholding_amount || '0')) ||
        (bank_account_id !== undefined && (bank_account_id || null) !== (existing.bank_account_id || null)) ||
        (payment_method !== undefined && String(payment_method).toLowerCase().trim() !== String(existing.payment_method || '').toLowerCase().trim())
      );
      if (criticalAttempt && !canEditCritical) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden modificar monto, fecha, método de pago, PUC o retenciones del gasto.' });
      }
      if (criticalAttempt && (await hasActiveExpensePayablePayments(clientId, id, existing.paid_amount))) {
        return res.status(409).json({
          success: false,
          error: 'Este gasto ya tiene abonos CxP registrados. Revierte primero el/los pagos CxP desde el Libro Diario para poder editar valores críticos.',
        });
      }

      const updatedConcept = concept !== undefined ? concept : existing.concept;
      const updatedCategory = category !== undefined ? category : existing.category;
      const updatedExpenseType = expense_type !== undefined ? expense_type : existing.expense_type;
      const updatedNotes = notes !== undefined ? notes : existing.notes;
      const updatedPaymentMethod = payment_method !== undefined ? String(payment_method).toLowerCase().trim() : (existing.payment_method || 'transferencia');
      const isMethodChanged =
        payment_method !== undefined &&
        updatedPaymentMethod !== String(existing.payment_method || '').toLowerCase().trim();
      const isNextCreditMethod =
        updatedPaymentMethod.includes('por_pagar') || updatedPaymentMethod === 'credito' || updatedPaymentMethod === 'crédito';
      const alreadyPaidViaCxp =
        String(existing.payment_status || '') === 'pagado' && existing.paid_at != null;
      const updatedPaymentStatus = alreadyPaidViaCxp
        ? 'pagado'
        : isMethodChanged || !existing.payment_status
          ? isNextCreditMethod
            ? 'por_pagar'
            : 'pagado'
          : existing.payment_status;

      let updatedAmount = parseFloat(existing.amount);
      let updatedExpenseDate = existing.effective_date;
      if (canEditCritical) {
        if (amount !== undefined && amount !== null && amount !== '') {
          const parsedAmt = parseFloat(amount);
          if (isNaN(parsedAmt) || parsedAmt <= 0) {
            return res.status(400).json({ success: false, error: 'El monto debe ser positivo mayor a cero.' });
          }
          updatedAmount = parsedAmt;
        }
        if (expense_date) {
          updatedExpenseDate = String(expense_date).slice(0, 10);
          const newPeriod = updatedExpenseDate.substring(0, 7);
          if (await isPeriodLocked(clientId, newPeriod)) {
            return res.status(409).json({ success: false, error: `El período destino ${newPeriod} está cerrado.` });
          }
        }
      }

      const periodMY = updatedExpenseDate ? String(updatedExpenseDate).substring(0, 7) : existing.period_month_year;
      const meta = resolveExpenseCategoryMeta(updatedCategory);
      const updatedPuc = canEditCritical ? (puc_code || existing.puc_code || meta.puc_code) : (existing.puc_code || meta.puc_code);
      const updatedDian = canEditCritical ? (dian_concept_code || existing.dian_concept_code || meta.dian_concept) : (existing.dian_concept_code || meta.dian_concept);
      const updatedTaxAmt = canEditCritical && tax_amount !== undefined ? (parseFloat(tax_amount) || 0) : (parseFloat(existing.tax_amount) || 0);
      const updatedTaxRate = canEditCritical && tax_rate !== undefined ? (parseFloat(tax_rate) || 0) : (parseFloat(existing.tax_rate) || 0);
      const updatedSubtotal = canEditCritical && subtotal !== undefined ? (parseFloat(subtotal) || 0) : Math.max(0, updatedAmount - updatedTaxAmt);
      const updatedWithholdingRate = canEditCritical && withholding_rate !== undefined ? (parseFloat(withholding_rate) || 0) : (parseFloat(existing.withholding_rate) || 0);
      const updatedWithholdingAmt = canEditCritical && withholding_amount !== undefined
        ? (parseFloat(withholding_amount) || 0)
        : (parseFloat(existing.withholding_amount) || 0);
      const updatedNetPaid = canEditCritical && net_paid !== undefined
        ? (parseFloat(net_paid) || 0)
        : Math.max(0, updatedAmount - updatedWithholdingAmt);

      const result = await pool.query(
        `UPDATE monthly_fixed_expenses
         SET concept = $1, category = $2, expense_type = $3, notes = $4, amount = $5, expense_date = $6::date, period_month_year = $7, payment_method = $8,
             puc_code = $9, dian_concept_code = $10, supplier_id = $11, third_party_name = $12, third_party_doc_number = $13, invoice_reference = $14,
             subtotal_amount = $15, tax_rate = $16, tax_amount = $17, withholding_rate = $18, withholding_amount = $19, net_paid = $20,
             bank_account_id = $21, branch_id = $22, payment_status = $25
         WHERE id = $23 AND client_id = $24
         RETURNING *, third_party_name as supplier_name, third_party_doc_number as supplier_document, invoice_reference as invoice_number, subtotal_amount as subtotal, created_by_user_name as created_by, TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM-DD') as effective_date, TO_CHAR(expense_date, 'YYYY-MM-DD') as expense_date_str`,
        [
          updatedConcept, updatedCategory, updatedExpenseType, updatedNotes, updatedAmount, updatedExpenseDate, periodMY, updatedPaymentMethod,
          updatedPuc, updatedDian,
          supplier_id !== undefined ? (supplier_id || null) : existing.supplier_id,
          supplier_name !== undefined ? (supplier_name || null) : existing.third_party_name,
          supplier_document !== undefined ? (supplier_document || null) : existing.third_party_doc_number,
          invoice_number !== undefined ? (invoice_number || null) : existing.invoice_reference,
          updatedSubtotal, updatedTaxRate, updatedTaxAmt, updatedWithholdingRate, updatedWithholdingAmt, updatedNetPaid,
          bank_account_id !== undefined ? (bank_account_id || null) : existing.bank_account_id,
          branch_id !== undefined ? (branch_id || null) : existing.branch_id,
          id, clientId, updatedPaymentStatus
        ]
      );

      await logReqAudit(req, clientId, 'EDITAR_GASTO', 'Contabilidad', `Gasto '${updatedConcept}' actualizado ($${updatedAmount.toLocaleString('es-CO')} COP).`, undefined, 'expense', id);

      let accounting_posted = true;
      let accounting_warning: string | undefined;
      if (criticalAttempt) {
        try {
          await reverseEntryForSource({ clientId, sourceType: 'expense', sourceId: id, reason: 'Edición contable del gasto' });
          const entry = await recordExpenseAccountingEntry(id, clientId);
          accounting_posted = Boolean(entry?.id);
          if (!accounting_posted) {
            accounting_warning = 'El gasto se actualizó, pero el período contable está cerrado o no generó asiento. Verifica en Contabilidad.';
          }
        } catch (accErr: any) {
          console.warn('[Accounting Hook Edit Expense]:', accErr?.message || accErr);
          accounting_posted = false;
          accounting_warning = `Gasto actualizado, pero falló la re-contabilización: ${accErr?.message || 'Error contable'}`;
        }
      }

      res.json({
        success: true,
        expense: { ...result.rows[0], category_label: meta.label },
        message: 'Gasto actualizado exitosamente.',
        accounting_posted,
        ...(accounting_warning ? { accounting_warning } : {}),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // ENDPOINTS DE PLANEACIÓN EMPRESARIAL DE ÉLITE (FINANZAS Y DEUDA)
  // ==========================================

  // Modelo financiero consolidado
  // Obtener Modelo Financiero & Planeación (Fase 4: Margen Real, Equilibrio, Liquidez 30/60/90 y Payback sin doble conteo)
  app.get('/api/clients/:clientId/planning/financial-model', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const data = await computeDeterministicFinancialModel(clientId);
      res.json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Simulador determinístico "¿Qué pasa si...?" (<50ms, sin consumo IA)
  app.post('/api/clients/:clientId/planning/simulate', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('planning_elite_ai_cfo', 'Planeación Élite & Simulador CFO (Plan Escala)'), async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const simulation = await simulateFinancialScenario(clientId, req.body || {});
      res.json({ success: true, ...simulation });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // Obtener último plan estratégico IA CFO guardado
  app.get('/api/clients/:clientId/planning/ai-strategy/latest', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('planning_elite_ai_cfo', 'Planeación Élite & IA CFO (Plan Escala)'), async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const latest = await getLatestAiCfoStrategy(clientId);
      res.json({ success: true, plan: latest });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Generar Plan Objetivo IA CFO (@google/genai GEMINI_TOOLS_MODELS + registro tokens en interactions & financial_ai_plans)
  app.post('/api/clients/:clientId/planning/ai-strategy', authenticateToken as any, authorizeClientAccess as any, requirePlanFeature('planning_elite_ai_cfo', 'Planeación Élite & IA CFO (Plan Escala)'), async (req: Request, res: Response) => {
    try {
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden generar estrategias IA CFO.' });
      }
      const clientId = String(req.params.clientId);
      const userName = String((req as any).user?.username || (req as any).user?.full_name || 'Admin');
      const result = await generateAiCfoStrategy(clientId, req.body || {}, userName);
      await logReqAudit(
        req as any,
        clientId,
        'IA_CFO_STRATEGY',
        'Contabilidad',
        `Plan estratégico IA CFO generado (${result.modelUsed})`,
        { model: result.modelUsed, tokens: result.tokens, planId: result.planRecord?.id },
        'financial_ai_plan',
        result.planRecord?.id
      );
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Agregar Inversión Inicial (CAPEX)
  app.post('/api/clients/:clientId/planning/initial-investment', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden registrar inversión CAPEX.' });
      }
      const { clientId } = req.params;
      const { category, concept, amount, notes, puc_code, bank_account_id } = req.body;

      if (!category || !concept || !amount) {
        return res.status(400).json({ success: false, error: 'Categoría, concepto y monto son obligatorios.' });
      }

      const result = await pool.query(
        `INSERT INTO enterprise_initial_investment (client_id, category, concept, amount, notes, puc_code, bank_account_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [clientId, category, concept, parseFloat(amount), notes || null, puc_code || '152405', bank_account_id || null]
      );

      recordAssetPurchaseEntry(result.rows[0].id, String(clientId), (req as any).user?.name || null).catch((e: any) => console.warn('[Accounting Hook CAPEX]:', e?.message));

      res.json({ success: true, investment: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Eliminar Inversión Inicial
  app.delete('/api/clients/:clientId/planning/initial-investment/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden eliminar ítems CAPEX.' });
      }
      const clientId = String(req.params.clientId);
      const id = String(req.params.id);
      await pool.query(`DELETE FROM enterprise_initial_investment WHERE id = $1 AND client_id = $2`, [id, clientId]);
      await reverseEntryForSource({
        clientId,
        sourceType: 'asset_purchase',
        sourceId: id,
        reason: 'Eliminación de inversión inicial CAPEX',
        createdBy: (req as any).user?.name || (req as any).user?.username || 'Planeación ERP',
      }).catch((e: any) => console.warn('[Accounting Hook Delete CAPEX]:', e?.message));
      res.json({ success: true, message: 'Ítem de inversión inicial eliminado.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Agregar Préstamo Bancario / Deuda
  app.post('/api/clients/:clientId/planning/loans', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden registrar préstamos financieros.' });
      }
      const { clientId } = req.params;
      const { bank_name, loan_amount, monthly_interest_rate, term_months, notes, puc_code, bank_account_id, creditor_nit, disbursement_date } = req.body;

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
        `INSERT INTO enterprise_loans (client_id, bank_name, loan_amount, monthly_interest_rate, term_months, monthly_installment_amount, notes, puc_code, bank_account_id, creditor_nit, disbursement_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [clientId, bank_name, P, parseFloat(monthly_interest_rate || '1.5'), n, monthlyInstallment, notes || null, puc_code || '210510', bank_account_id || null, creditor_nit || null, disbursement_date || null]
      );

      recordLoanDisbursementEntry(result.rows[0].id, String(clientId), (req as any).user?.name || null).catch((e: any) => console.warn('[Accounting Hook Loan]:', e?.message));

      res.json({ success: true, loan: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Eliminar Préstamo Bancario
  app.delete('/api/clients/:clientId/planning/loans/:id', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden eliminar préstamos bancarios.' });
      }
      const clientId = String(req.params.clientId);
      const id = String(req.params.id);
      await pool.query(`DELETE FROM enterprise_loans WHERE id = $1 AND client_id = $2`, [id, clientId]);
      await reverseEntryForSource({
        clientId,
        sourceType: 'loan_disbursement',
        sourceId: id,
        reason: 'Eliminación de préstamo financiero',
        createdBy: (req as any).user?.name || (req as any).user?.username || 'Planeación ERP',
      }).catch((e: any) => console.warn('[Accounting Hook Delete Loan]:', e?.message));
      res.json({ success: true, message: 'Préstamo bancario eliminado.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });



}
