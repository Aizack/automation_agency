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

export function registerCashShiftsRoutes(app: Express) {
  // --- SAAS ERP: ARQUEO Y RELEVO DE CAJA (TURNOS DE EMPLEADOS) ---
  // Obtener arqueos y registro diario
  app.get('/api/clients/:clientId/cash-shifts', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const result = await pool.query(
        `SELECT cs.* 
         FROM cash_shifts cs 
         WHERE cs.client_id = $1 
         ORDER BY cs.created_at DESC 
         LIMIT 100`,
        [clientId]
      );
      res.json({ success: true, shifts: result.rows });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Obtener estado actual de la caja del día (abierta o cerrada y cálculo en vivo)
  app.get('/api/clients/:clientId/cash-shifts/current', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;

      // Buscar si hay un turno abierto
      const openShiftRes = await pool.query(
        `SELECT * FROM cash_shifts 
         WHERE client_id = $1 AND status = 'open' 
         ORDER BY start_time DESC LIMIT 1`,
        [clientId]
      );

      const openShift = openShiftRes.rows[0] || null;

      if (!openShift) {
        return res.json({ success: true, isOpen: false, currentShift: null });
      }

      const startTime = openShift.start_time;

      // Calcular ventas en efectivo desde el inicio del turno (o del día si no hubo turno previo cerrado)
      const salesQuery = await pool.query(
        `SELECT 
           LOWER(COALESCE(payment_method, 'efectivo')) as method,
           COALESCE(SUM(total_amount), 0)::numeric as total
         FROM invoices
         WHERE client_id = $1 
           AND status NOT IN ('cancelled', 'annulled', 'anulada')
           AND (
             created_at >= $2 
             OR (
               created_at >= DATE_TRUNC('day', $2)
               AND NOT EXISTS (
                 SELECT 1 FROM cash_shifts prev_cs 
                 WHERE prev_cs.client_id = $1 
                   AND prev_cs.status = 'closed' 
                   AND prev_cs.end_time > invoices.created_at
               )
             )
           )
         GROUP BY LOWER(COALESCE(payment_method, 'efectivo'))`,
        [clientId, startTime]
      );

      let cashSales = 0;
      let cardSales = 0;
      let transferSales = 0;

      for (const row of salesQuery.rows) {
        const amt = parseFloat(row.total || '0');
        if (row.method === 'efectivo' || row.method === 'contado') cashSales += amt;
        else if (row.method.includes('tarjeta')) cardSales += amt;
        else transferSales += amt;
      }

      // Cuotas / abonos de crédito cobrados en efectivo durante el turno (filtrado estricto)
      const installmentsQuery = await pool.query(
        `SELECT 
           LOWER(COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'transferencia')) as method,
           COALESCE(SUM(ii.paid_amount), 0)::numeric as total
         FROM invoice_installments ii
         JOIN invoices i ON i.id = ii.invoice_id
         WHERE i.client_id = $1 
           AND ii.status IN ('paid', 'partially_paid')
           AND i.payment_method IN ('credito', 'cuotas')
           AND (
             ii.paid_at >= $2
             OR (
               ii.paid_at >= DATE_TRUNC('day', $2)
               AND NOT EXISTS (
                 SELECT 1 FROM cash_shifts prev_cs 
                 WHERE prev_cs.client_id = $1 
                   AND prev_cs.status = 'closed' 
                   AND prev_cs.end_time > ii.paid_at
               )
             )
           )
         GROUP BY LOWER(COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'transferencia'))`,
        [clientId, startTime]
      );
      for (const row of installmentsQuery.rows) {
        const amt = parseFloat(row.total || '0');
        if (row.method === 'efectivo' || row.method === 'contado') cashSales += amt;
        else if (row.method.includes('tarjeta')) cardSales += amt;
        else transferSales += amt;
      }

      // Calcular gastos en efectivo registrados desde el inicio del turno (solo pagos de caja menor/efectivo)
      const expensesQuery = await pool.query(
        `SELECT COALESCE(SUM(amount), 0)::numeric as total_expenses
         FROM monthly_fixed_expenses
         WHERE client_id = $1 
           AND LOWER(COALESCE(payment_method, 'transferencia')) IN ('efectivo', 'efectivo_caja')
           AND (
             created_at >= $2
             OR (
               created_at >= DATE_TRUNC('day', $2)
               AND NOT EXISTS (
                 SELECT 1 FROM cash_shifts prev_cs 
                 WHERE prev_cs.client_id = $1 
                   AND prev_cs.status = 'closed' 
                   AND prev_cs.end_time > monthly_fixed_expenses.created_at
               )
             )
           )`,
        [clientId, startTime]
      );
      const cashExpenses = parseFloat(expensesQuery.rows[0]?.total_expenses || '0');

      const initialBase = parseFloat(openShift.initial_cash || '0');
      const expectedCash = initialBase + cashSales - cashExpenses;

      res.json({
        success: true,
        isOpen: true,
        currentShift: {
          ...openShift,
          live_cash_sales: cashSales,
          live_card_sales: cardSales,
          live_transfer_sales: transferSales,
          live_total_sales: cashSales + cardSales + transferSales,
          live_cash_expenses: cashExpenses,
          live_expected_cash: expectedCash
        }
      });
    } catch (err: any) {
      console.error("[Cash Shift Current Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1. Apertura / Inicio de Caja del Día
  app.post('/api/clients/:clientId/cash-shifts/open', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { openedByName, employeeId, initialCash = 0, notes, pcTimestamp } = req.body;

      if (!openedByName || !String(openedByName).trim()) {
        return res.status(400).json({ success: false, error: 'Debe ingresar el nombre del responsable de apertura.' });
      }

      // Verificar si ya hay una caja abierta
      const existingOpen = await pool.query(
        `SELECT id FROM cash_shifts WHERE client_id = $1 AND status = 'open' LIMIT 1`,
        [clientId]
      );

      if (existingOpen.rows.length > 0) {
        return res.status(400).json({ 
          success: false, 
          error: 'Ya existe una caja abierta en el sistema. Debes cerrarla o hacer el arqueo antes de iniciar una nueva.' 
        });
      }

      const pcTime = pcTimestamp ? new Date(pcTimestamp) : new Date();
      const serverTime = new Date();
      const clockDriftSeconds = isNaN(pcTime.getTime()) ? 0 : Math.round(Math.abs(serverTime.getTime() - pcTime.getTime()) / 1000);
      const baseCash = parseFloat(initialCash || '0');

      const insertResult = await pool.query(
        `INSERT INTO cash_shifts (
           client_id, opened_by_name, employee_out_name, employee_out_id,
           initial_cash, status, notes, shift_date, start_time,
           client_timestamp, server_timestamp, clock_drift_seconds
         )
         VALUES ($1, $2, $2, $3, $4, 'open', $5, CURRENT_DATE, NOW(), $6, $7, $8)
         RETURNING *`,
        [
          clientId,
          String(openedByName).trim(),
          employeeId || null,
          baseCash,
          notes || '',
          pcTime,
          serverTime,
          clockDriftSeconds
        ]
      );

      res.json({
        success: true,
        shift: insertResult.rows[0],
        message: 'Caja del día iniciada exitosamente.'
      });
    } catch (err: any) {
      console.error("[Cash Shift Open Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2. Cierre / Arqueo de Caja del Día
  app.post('/api/clients/:clientId/cash-shifts/close', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { 
        shiftId,
        closedByName,
        employeeInName,
        reportedCashInDrawer,
        notes,
        pcTimestamp
      } = req.body;

      if (!closedByName || !String(closedByName).trim()) {
        return res.status(400).json({ success: false, error: 'Debe ingresar el nombre del responsable del cierre.' });
      }

      if (reportedCashInDrawer === undefined || reportedCashInDrawer === null || isNaN(parseFloat(reportedCashInDrawer))) {
        return res.status(400).json({ success: false, error: 'Debe ingresar el efectivo físico contado en caja.' });
      }

      // Obtener el turno a cerrar (o el último abierto)
      let shiftQuery;
      if (shiftId) {
        shiftQuery = await pool.query(
          `SELECT * FROM cash_shifts WHERE client_id = $1 AND id = $2`,
          [clientId, shiftId]
        );
      } else {
        shiftQuery = await pool.query(
          `SELECT * FROM cash_shifts WHERE client_id = $1 AND status = 'open' ORDER BY start_time DESC LIMIT 1`,
          [clientId]
        );
      }

      if (shiftQuery.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'No se encontró una caja abierta para cerrar.' });
      }

      const currentShift = shiftQuery.rows[0];
      const startTime = currentShift.start_time;

      // Calcular ventas desde el inicio del turno (o del día si no hubo turno previo cerrado)
      const salesQuery = await pool.query(
        `SELECT 
           LOWER(COALESCE(payment_method, 'efectivo')) as method,
           COALESCE(SUM(total_amount), 0)::numeric as total
         FROM invoices
         WHERE client_id = $1 
           AND status NOT IN ('cancelled', 'annulled', 'anulada')
           AND (
             created_at >= $2 
             OR (
               created_at >= DATE_TRUNC('day', $2)
               AND NOT EXISTS (
                 SELECT 1 FROM cash_shifts prev_cs 
                 WHERE prev_cs.client_id = $1 
                   AND prev_cs.status = 'closed' 
                   AND prev_cs.end_time > invoices.created_at
               )
             )
           )
         GROUP BY LOWER(COALESCE(payment_method, 'efectivo'))`,
        [clientId, startTime]
      );

      let cashSales = 0;
      let cardSales = 0;
      let transferSales = 0;

      for (const row of salesQuery.rows) {
        const amt = parseFloat(row.total || '0');
        if (row.method === 'efectivo' || row.method === 'contado') cashSales += amt;
        else if (row.method.includes('tarjeta')) cardSales += amt;
        else transferSales += amt;
      }

      // Cuotas / abonos de crédito cobrados en efectivo durante el turno (filtrado estricto)
      const installmentsQuery = await pool.query(
        `SELECT 
           LOWER(COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'transferencia')) as method,
           COALESCE(SUM(ii.paid_amount), 0)::numeric as total
         FROM invoice_installments ii
         JOIN invoices i ON i.id = ii.invoice_id
         WHERE i.client_id = $1 
           AND ii.status IN ('paid', 'partially_paid')
           AND i.payment_method IN ('credito', 'cuotas')
           AND (
             ii.paid_at >= $2
             OR (
               ii.paid_at >= DATE_TRUNC('day', $2)
               AND NOT EXISTS (
                 SELECT 1 FROM cash_shifts prev_cs 
                 WHERE prev_cs.client_id = $1 
                   AND prev_cs.status = 'closed' 
                   AND prev_cs.end_time > ii.paid_at
               )
             )
           )
         GROUP BY LOWER(COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'transferencia'))`,
        [clientId, startTime]
      );
      for (const row of installmentsQuery.rows) {
        const amt = parseFloat(row.total || '0');
        if (row.method === 'efectivo' || row.method === 'contado') cashSales += amt;
        else if (row.method.includes('tarjeta')) cardSales += amt;
        else transferSales += amt;
      }

      // Gastos en efectivo (filtrado estricto por método de pago efectivo de caja)
      const expensesQuery = await pool.query(
        `SELECT COALESCE(SUM(amount), 0)::numeric as total_expenses
         FROM monthly_fixed_expenses
         WHERE client_id = $1 
           AND LOWER(COALESCE(payment_method, 'transferencia')) IN ('efectivo', 'efectivo_caja')
           AND (
             created_at >= $2
             OR (
               created_at >= DATE_TRUNC('day', $2)
               AND NOT EXISTS (
                 SELECT 1 FROM cash_shifts prev_cs 
                 WHERE prev_cs.client_id = $1 
                   AND prev_cs.status = 'closed' 
                   AND prev_cs.end_time > monthly_fixed_expenses.created_at
               )
             )
           )`,
        [clientId, startTime]
      );
      const cashExpenses = parseFloat(expensesQuery.rows[0]?.total_expenses || '0');

      const totalSales = cashSales + cardSales + transferSales;
      const reportedCash = parseFloat(reportedCashInDrawer || '0');
      const baseCash = parseFloat(currentShift.initial_cash || '0');
      const expectedCash = baseCash + cashSales - cashExpenses;
      const cashDiff = reportedCash - expectedCash;

      const pcTime = pcTimestamp ? new Date(pcTimestamp) : new Date();
      const serverTime = new Date();
      const clockDriftSeconds = isNaN(pcTime.getTime()) ? 0 : Math.round(Math.abs(serverTime.getTime() - pcTime.getTime()) / 1000);

      const closeResult = await pool.query(
        `UPDATE cash_shifts
         SET closed_by_name = $1,
             employee_in_name = COALESCE($2, employee_in_name),
             end_time = NOW(),
             total_cash_sales = $3,
             total_card_sales = $4,
             total_transfer_sales = $5,
             total_sales = $6,
             cash_expenses = $7,
             expected_cash = $8,
             reported_cash_in_drawer = $9,
             cash_difference = $10,
             status = 'closed',
             notes = CASE WHEN $11 != '' THEN COALESCE(notes || E'\n', '') || $11 ELSE notes END,
             confirmed_at = NOW()
         WHERE id = $12 AND client_id = $13
         RETURNING *`,
        [
          String(closedByName).trim(),
          employeeInName ? String(employeeInName).trim() : null,
          cashSales,
          cardSales,
          transferSales,
          totalSales,
          cashExpenses,
          expectedCash,
          reportedCash,
          cashDiff,
          notes ? String(notes).trim() : '',
          currentShift.id,
          clientId
        ]
      );

      res.json({
        success: true,
        shift: closeResult.rows[0],
        message: 'Cierre y arqueo de caja registrado correctamente.'
      });
    } catch (err: any) {
      console.error("[Cash Shift Close Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Relevo directo (compatibilidad con relevo empleado a empleado)
  app.post('/api/clients/:clientId/cash-shifts', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const { 
        employeeOutId, 
        employeeOutName, 
        employeeInId, 
        employeeInName, 
        initialCash, 
        reportedCashInDrawer, 
        notes,
        pcTimestamp
      } = req.body;

      if (!employeeOutName || !employeeInName) {
        return res.status(400).json({ success: false, error: 'Debe especificar el empleado saliente y el empleado entrante.' });
      }

      // Validar y contrastar timestamp de fecha/hora del PC con la del Servidor (Internet)
      const pcTime = pcTimestamp ? new Date(pcTimestamp) : new Date();
      const serverTime = new Date();
      const clockDriftSeconds = isNaN(pcTime.getTime()) ? 0 : Math.round(Math.abs(serverTime.getTime() - pcTime.getTime()) / 1000);

      // Calcular ventas del día en efectivo, tarjeta y transferencia
      const salesQuery = await pool.query(
        `SELECT 
           LOWER(COALESCE(payment_method, 'efectivo')) as method,
           COALESCE(SUM(total_amount), 0)::numeric as total
         FROM invoices
         WHERE client_id = $1 AND DATE(created_at) = CURRENT_DATE AND status NOT IN ('cancelled', 'annulled', 'anulada')
         GROUP BY LOWER(COALESCE(payment_method, 'efectivo'))`,
        [clientId]
      );

      let cashSales = 0;
      let cardSales = 0;
      let transferSales = 0;

      for (const row of salesQuery.rows) {
        const amt = parseFloat(row.total || '0');
        if (row.method === 'efectivo' || row.method === 'contado') cashSales += amt;
        else if (row.method.includes('tarjeta')) cardSales += amt;
        else transferSales += amt;
      }

      const totalSales = cashSales + cardSales + transferSales;
      const reportedCash = parseFloat(reportedCashInDrawer || '0');
      const baseCash = parseFloat(initialCash || '0');
      const expectedCash = baseCash + cashSales;
      const cashDiff = reportedCash - expectedCash;

      const insertResult = await pool.query(
        `INSERT INTO cash_shifts (
           client_id, employee_out_id, employee_out_name, employee_in_id, employee_in_name,
           opened_by_name, closed_by_name,
           initial_cash, total_cash_sales, total_card_sales, total_transfer_sales, total_sales,
           reported_cash_in_drawer, expected_cash, cash_difference, status, notes, client_timestamp, server_timestamp, clock_drift_seconds
         )
         VALUES ($1, $2, $3, $4, $5, $3, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'pending_confirmation', $14, $15, $16, $17)
         RETURNING *`,
        [
          clientId,
          employeeOutId || null,
          employeeOutName,
          employeeInId || null,
          employeeInName,
          baseCash,
          cashSales,
          cardSales,
          transferSales,
          totalSales,
          reportedCash,
          expectedCash,
          cashDiff,
          notes || '',
          pcTime,
          serverTime,
          clockDriftSeconds
        ]
      );

      res.json({ 
        success: true, 
        shift: insertResult.rows[0],
        clockDriftWarning: clockDriftSeconds > 300 ? `Advertencia: La hora del equipo local difiere por ${clockDriftSeconds} segundos de la hora oficial del servidor.` : null
      });
    } catch (err: any) {
      console.error("[Cash Shift Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Auditoría detallada de un turno de caja (Desglose de cada ingreso y egreso con hora)
  app.get('/api/clients/:clientId/cash-shifts/:shiftId/audit', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, shiftId } = req.params;
      const shiftRes = await pool.query(
        `SELECT * FROM cash_shifts WHERE client_id = $1 AND id = $2`,
        [clientId, shiftId]
      );
      if (shiftRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Turno de caja no encontrado.' });
      }

      const shift = shiftRes.rows[0];
      const startTime = shift.start_time;
      const endTime = shift.end_time || null;

      // 1. Facturas en efectivo durante el turno
      const invoicesRes = await pool.query(
        `SELECT id, invoice_number, total_amount, payment_method, created_at, customer_name, customer_phone
         FROM invoices
         WHERE client_id = $1 
           AND status NOT IN ('cancelled', 'annulled', 'anulada')
           AND LOWER(COALESCE(payment_method, 'efectivo')) IN ('efectivo', 'contado')
           AND created_at >= $2 
           AND ($3::timestamp IS NULL OR created_at <= $3)
         ORDER BY created_at ASC`,
        [clientId, startTime, endTime]
      );

      // 2. Abonos a créditos cobrados en efectivo durante el turno
      const installmentsRes = await pool.query(
        `SELECT ii.id, ii.paid_amount, ii.paid_at, ii.payment_method, ii.installment_number, i.invoice_number, i.customer_name
         FROM invoice_installments ii
         JOIN invoices i ON i.id = ii.invoice_id
         WHERE i.client_id = $1 
           AND ii.status IN ('paid', 'partially_paid')
           AND LOWER(COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'transferencia')) IN ('efectivo', 'contado')
           AND ii.paid_at >= $2 
           AND ($3::timestamp IS NULL OR ii.paid_at <= $3)
         ORDER BY ii.paid_at ASC`,
        [clientId, startTime, endTime]
      );

      // 3. Gastos pagados en efectivo de caja menor
      const expensesRes = await pool.query(
        `SELECT id, concept, category, amount, created_at, notes, payment_method
         FROM monthly_fixed_expenses
         WHERE client_id = $1 
           AND LOWER(COALESCE(payment_method, 'transferencia')) IN ('efectivo', 'efectivo_caja')
           AND created_at >= $2 
           AND ($3::timestamp IS NULL OR created_at <= $3)
         ORDER BY created_at ASC`,
        [clientId, startTime, endTime]
      );

      // 4. Anticipos a empleados entregados en efectivo
      let advancesRows: any[] = [];
      try {
        const advancesRes = await pool.query(
          `SELECT ea.id, ea.amount, ea.delivered_at, ea.payment_method, ea.notes,
                  COALESCE(NULLIF(TRIM(CONCAT(e.name, ' ', e.last_name)), ''), 'Empleado') as employee_name
           FROM employee_advances ea
           LEFT JOIN employees e ON ea.employee_id = e.id
           WHERE ea.client_id = $1 
             AND ea.status = 'delivered'
             AND LOWER(COALESCE(ea.payment_method, 'transferencia')) IN ('efectivo', 'efectivo_caja')
             AND ea.delivered_at >= $2 
             AND ($3::timestamp IS NULL OR ea.delivered_at <= $3)
           ORDER BY ea.delivered_at ASC`,
          [clientId, startTime, endTime]
        );
        advancesRows = advancesRes.rows;
      } catch (e) {
        advancesRows = [];
      }

      const incomes = [
        ...invoicesRes.rows.map(inv => ({
          id: inv.id,
          time: inv.created_at,
          type: 'Factura POS / Venta',
          doc_number: `Factura #${inv.invoice_number}`,
          entity_name: inv.customer_name || 'Cliente Mostrador',
          amount: parseFloat(inv.total_amount || '0'),
          payment_method: inv.payment_method || 'efectivo'
        })),
        ...installmentsRes.rows.map(inst => ({
          id: inst.id,
          time: inst.paid_at,
          type: 'Abono Cuota Crédito',
          doc_number: `Cuota #${inst.installment_number} (Factura #${inst.invoice_number})`,
          entity_name: inst.customer_name || 'Cliente Cartera',
          amount: parseFloat(inst.paid_amount || '0'),
          payment_method: inst.payment_method || 'efectivo'
        }))
      ].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

      const expenses = [
        ...expensesRes.rows.map(exp => ({
          id: exp.id,
          time: exp.created_at,
          type: 'Gasto de Caja Menor',
          doc_number: exp.category ? `Categoría: ${exp.category}` : 'Gasto Operativo',
          entity_name: exp.concept,
          notes: exp.notes,
          amount: parseFloat(exp.amount || '0'),
          payment_method: exp.payment_method || 'efectivo'
        })),
        ...advancesRows.map(adv => ({
          id: adv.id,
          time: adv.delivered_at,
          type: 'Anticipo de Nómina',
          doc_number: 'Anticipo de Sueldo',
          entity_name: adv.employee_name,
          notes: adv.notes,
          amount: parseFloat(adv.amount || '0'),
          payment_method: adv.payment_method || 'efectivo'
        }))
      ].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

      const totalCashIncomes = incomes.reduce((sum, item) => sum + item.amount, 0);
      const totalCashExpenses = expenses.reduce((sum, item) => sum + item.amount, 0);
      const initialCash = parseFloat(shift.initial_cash || '0');
      const expectedCash = initialCash + totalCashIncomes - totalCashExpenses;

      res.json({
        success: true,
        shift,
        incomes,
        expenses,
        summary: {
          initial_cash: initialCash,
          total_cash_incomes: totalCashIncomes,
          total_cash_expenses: totalCashExpenses,
          expected_cash: expectedCash,
          reported_cash_in_drawer: parseFloat(shift.reported_cash_in_drawer || '0'),
          cash_difference: parseFloat(shift.cash_difference || '0'),
          status: shift.status,
          notes: shift.notes
        }
      });
    } catch (err: any) {
      console.error("[Cash Shift Audit Error]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });


  app.put('/api/clients/:clientId/cash-shifts/:shiftId/confirm', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId, shiftId } = req.params;
      const result = await pool.query(
        `UPDATE cash_shifts 
         SET status = 'confirmed', confirmed_at = NOW() 
         WHERE client_id = $1 AND id = $2 
         RETURNING *`,
        [clientId, shiftId]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Turno de caja no encontrado.' });
      }

      res.json({ success: true, shift: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });



}
