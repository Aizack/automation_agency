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
import { getTenantLocalDateStr } from '../utils/dateTime';
import { computeCashShiftSummary } from '../services/cashShiftSummaryService';
import { recordCashShiftDifferenceEntry } from '../services/accountingAutomationService';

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

      const summary = await computeCashShiftSummary({
        clientId: String(clientId),
        startTime: openShift.start_time,
        usePreviousShiftCutoff: true,
        includeDetails: false,
      });

      const initialBase = parseFloat(openShift.initial_cash || '0');
      const expectedCash = initialBase + summary.cashSales - summary.totalOutflowsFrom110505;

      res.json({
        success: true,
        isOpen: true,
        currentShift: {
          ...openShift,
          live_cash_sales: summary.cashSales,
          live_card_sales: summary.cardSales,
          live_transfer_sales: summary.transferSales,
          live_total_sales: summary.totalSales,
          live_cash_expenses: summary.cashExpenses,
          live_cash_transfers: summary.cashTransfers,
          live_cash_advances: summary.cashAdvances,
          live_cash_outflows_other: summary.cashRefundsAndTreasuryOutflows,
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
      const summary = await computeCashShiftSummary({
        clientId: String(clientId),
        startTime: currentShift.start_time,
        usePreviousShiftCutoff: true,
        includeDetails: false,
      });

      const reportedCash = parseFloat(reportedCashInDrawer || '0');
      const baseCash = parseFloat(currentShift.initial_cash || '0');
      const expectedCash = baseCash + summary.cashSales - summary.totalOutflowsFrom110505;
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
             cash_transfers = $8,
             expected_cash = $9,
             reported_cash_in_drawer = $10,
             cash_difference = $11,
             status = 'closed',
             notes = CASE WHEN $12 != '' THEN COALESCE(notes || E'\\n', '') || $12 ELSE notes END,
             confirmed_at = NOW()
         WHERE id = $13 AND client_id = $14
         RETURNING *`,
        [
          String(closedByName).trim(),
          employeeInName ? String(employeeInName).trim() : null,
          summary.cashSales,
          summary.cardSales,
          summary.transferSales,
          summary.totalSales,
          summary.cashExpenses + summary.cashAdvances + summary.cashRefundsAndTreasuryOutflows,
          summary.cashTransfers,
          expectedCash,
          reportedCash,
          cashDiff,
          notes ? String(notes).trim() : '',
          currentShift.id,
          clientId
        ]
      );

      if (Math.abs(cashDiff) >= 1) {
        recordCashShiftDifferenceEntry({
          clientId: String(clientId),
          shiftId: String(currentShift.id),
          cashDifference: cashDiff,
          shiftDate: summary.shiftLocalDate,
          createdBy: String(closedByName).trim(),
        }).catch((accErr: unknown) => {
          console.warn('[Accounting Hook CashShiftDiff]:', accErr instanceof Error ? accErr.message : String(accErr));
        });
      }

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

      const todayBogota = getTenantLocalDateStr('America/Bogota', serverTime);
      const summary = await computeCashShiftSummary({
        clientId: String(clientId),
        startTime: `${todayBogota}T00:00:00-05:00`,
        usePreviousShiftCutoff: false,
        includeDetails: false,
      });

      const reportedCash = parseFloat(reportedCashInDrawer || '0');
      const baseCash = parseFloat(initialCash || '0');
      const expectedCash = baseCash + summary.cashSales - summary.totalOutflowsFrom110505;
      const cashDiff = reportedCash - expectedCash;

      const insertResult = await pool.query(
        `INSERT INTO cash_shifts (
           client_id, employee_out_id, employee_out_name, employee_in_id, employee_in_name,
           opened_by_name, closed_by_name,
           initial_cash, total_cash_sales, total_card_sales, total_transfer_sales, total_sales,
           cash_expenses, cash_transfers,
           reported_cash_in_drawer, expected_cash, cash_difference, status, notes, client_timestamp, server_timestamp, clock_drift_seconds
         )
         VALUES ($1, $2, $3, $4, $5, $3, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'pending_confirmation', $16, $17, $18, $19)
         RETURNING *`,
        [
          clientId,
          employeeOutId || null,
          employeeOutName,
          employeeInId || null,
          employeeInName,
          baseCash,
          summary.cashSales,
          summary.cardSales,
          summary.transferSales,
          summary.totalSales,
          summary.cashExpenses + summary.cashAdvances + summary.cashRefundsAndTreasuryOutflows,
          summary.cashTransfers,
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
      const summary = await computeCashShiftSummary({
        clientId: String(clientId),
        startTime: shift.start_time,
        endTime: shift.status === 'open' ? null : (shift.end_time || null),
        usePreviousShiftCutoff: true,
        includeDetails: true,
      });

      const totalCashIncomes = summary.incomes.reduce((sum, item) => sum + item.amount, 0);
      const totalCashExpenses = summary.expenses.reduce((sum, item) => sum + item.amount, 0);
      const totalCashTransfers = summary.transfers.reduce((sum, item) => sum + item.amount, 0);
      const initialCash = parseFloat(shift.initial_cash || '0');
      const expectedCash = initialCash + totalCashIncomes - totalCashExpenses - totalCashTransfers;

      res.json({
        success: true,
        shift,
        incomes: summary.incomes,
        expenses: summary.expenses,
        transfers: summary.transfers,
        summary: {
          initial_cash: initialCash,
          total_cash_incomes: totalCashIncomes,
          total_cash_expenses: totalCashExpenses,
          total_cash_transfers: totalCashTransfers,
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
      const existingRes = await pool.query(
        `SELECT id, status, cash_difference, shift_date, start_time, server_timestamp, employee_in_name, closed_by_name
         FROM cash_shifts
         WHERE client_id = $1 AND id = $2
         LIMIT 1`,
        [clientId, shiftId]
      );
      if (existingRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Turno de caja no encontrado.' });
      }
      const prevShift = existingRes.rows[0] as {
        status: string;
        cash_difference?: string;
        shift_date?: Date | string;
        start_time?: Date | string;
        server_timestamp?: Date | string;
        employee_in_name?: string;
        closed_by_name?: string;
      };

      const result = await pool.query(
        `UPDATE cash_shifts 
         SET status = 'confirmed', confirmed_at = NOW() 
         WHERE client_id = $1 AND id = $2 
         RETURNING *`,
        [clientId, shiftId]
      );

      const diffAmt = Number(prevShift.cash_difference || 0);
      if (prevShift.status === 'pending_confirmation' && Math.abs(diffAmt) >= 1) {
        const shiftDate = getTenantLocalDateStr(
          'America/Bogota',
          new Date(prevShift.start_time || prevShift.server_timestamp || Date.now())
        );
        await recordCashShiftDifferenceEntry({
          clientId: String(clientId),
          shiftId: String(shiftId),
          cashDifference: diffAmt,
          shiftDate,
          createdBy: String(prevShift.employee_in_name || prevShift.closed_by_name || 'Sistema'),
        }).catch((accErr: unknown) => {
          console.warn('[Accounting Hook CashShiftConfirm]:', accErr instanceof Error ? accErr.message : String(accErr));
        });
      }

      res.json({ success: true, shift: result.rows[0] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });



}
