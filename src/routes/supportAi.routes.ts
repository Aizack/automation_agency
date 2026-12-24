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
import { getAiQuotaStatus, recordAiQuotaConsumption } from '../services/aiQuotaService';
import { getPrivacyPolicyHTML } from '../services/privacyPolicy';
import { getTermsOfServiceHTML } from '../services/termsOfService';
import { MetaWhatsAppService } from '../services/metaWhatsAppService';
import { authRateLimiter, seedRateLimiter } from '../middlewares/rateLimiter';

export function registerSupportAiRoutes(app: Express) {
  // ── MÓDULO SOPORTE OPERATIVO IA IN-APP (Tool-Gated + Aprobación Gerencial 1-Clic) ──
  const resolveSupportActor = (req: Request) => {
    const u: any = (req as any).user || {};
    const userId = String(u.employeeId || u.userId || u.id || u.username || 'system');
    const userName = String(u.name || u.contact_name || u.username || 'Usuario');
    const sysRole = String(u.role || '').toLowerCase();
    const empRole = String(u.employeeRole || '').toLowerCase();
    const isReviewer =
      ['superadmin', 'admin', 'owner', 'client', 'tenant_admin', 'administrador'].includes(sysRole) ||
      empRole.includes('admin') ||
      empRole.includes('gerent') ||
      empRole.includes('supervisor');
    return {
      userId,
      userName,
      userRole: u.employeeRole || u.role || 'operador',
      isReviewer,
    };
  };

  // 1. Obtener historial reciente de mensajes de Soporte IA del usuario autenticado en esta sede
  app.get('/api/clients/:clientId/support-ai/messages', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const actor = resolveSupportActor(req);
      const msgRes = await pool.query(
        `SELECT id, role, content, created_request_ids, created_at
         FROM ai_support_messages
         WHERE client_id = $1 AND user_id = $2
         ORDER BY created_at DESC
         LIMIT 40`,
        [clientId, actor.userId]
      );
      res.json({ success: true, messages: msgRes.rows.reverse() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2. Limpiar conversación del chat (sin borrar solicitudes ni auditoría)
  app.delete('/api/clients/:clientId/support-ai/messages', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const actor = resolveSupportActor(req);
      await pool.query(
        `DELETE FROM ai_support_messages WHERE client_id = $1 AND user_id = $2`,
        [clientId, actor.userId]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2.5 Consultar cuota mensual de IA disponible para el asistente
  app.get('/api/clients/:clientId/support-ai/quota', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const quota = await getAiQuotaStatus(clientId);
      res.json({ success: true, quota });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3. Enviar mensaje al Agente de Soporte IA (diagnóstico y creación de propuestas estructuradas, con cuota)
  app.post('/api/clients/:clientId/support-ai/chat', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const { message, contextInvoiceNumber } = req.body || {};
      const actor = resolveSupportActor(req);

      const quota = await getAiQuotaStatus(clientId);
      if (!quota.allowed) {
        const quotaMsg =
          quota.reason === 'subscription_suspended'
            ? 'Tu suscripción está suspendida en modo solo lectura. Usa las opciones del menú rápido o reactiva tu cuenta.'
            : `Has alcanzado el tope de interacciones IA de tu plan (${quota.usedTurns}/${quota.limitTurns}). Sigue usando el menú determinista ($0) o los Tickets Técnicos sin costo de tokens.`;
        return res.status(429).json({
          success: false,
          quotaExhausted: true,
          quota,
          error: quotaMsg,
        });
      }

      const cliRes = await pool.query(`SELECT name, branch_name FROM clients WHERE id = $1 LIMIT 1`, [clientId]);
      const clientName = cliRes.rows[0]?.branch_name || cliRes.rows[0]?.name || 'Frant ERP';

      const result = await SupportAiService.handleChat(
        {
          clientId,
          userId: actor.userId,
          userName: actor.userName,
          userRole: actor.userRole,
          clientName,
        },
        String(message || ''),
        contextInvoiceNumber ? String(contextInvoiceNumber) : undefined
      );

      if (!result.blocked && String(message || '').trim().length > 0) {
        await recordAiQuotaConsumption(clientId, { countTurn: true });
      }
      const updatedQuota = await getAiQuotaStatus(clientId).catch(() => quota);

      res.json({ success: true, ...result, quota: updatedQuota });
    } catch (err: any) {
      console.error('[SupportAI Chat] Error:', err);
      res.status(500).json({ success: false, error: err.message || 'Error procesando consulta de Soporte IA' });
    }
  });

  // 4. Listar solicitudes de cambio de la sede (?status=pending|approved|rejected|all)
  app.get('/api/clients/:clientId/support-ai/requests', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const { clientId } = req.params;
      const statusFilter = String(req.query.status || 'all').toLowerCase();

      const params: any[] = [clientId];
      let whereExtra = '';
      if (['pending', 'approved', 'rejected', 'failed'].includes(statusFilter)) {
        params.push(statusFilter);
        whereExtra = `AND status = $2`;
      }

      const [rowsRes, countRes] = await Promise.all([
        pool.query(
          `SELECT * FROM ai_change_requests WHERE client_id = $1 ${whereExtra} ORDER BY created_at DESC LIMIT 80`,
          params
        ),
        pool.query(
          `SELECT COUNT(*)::int AS cnt FROM ai_change_requests WHERE client_id = $1 AND status = 'pending'`,
          [clientId]
        ),
      ]);

      res.json({
        success: true,
        requests: rowsRes.rows,
        pendingCount: countRes.rows[0]?.cnt || 0,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 5. Aprobar o Rechazar una solicitud de cambio (Solo Admin / Gerente / SuperAdmin / Owner)
  app.post('/api/clients/:clientId/support-ai/requests/:requestId/review', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const requestId = String(req.params.requestId);
      const { decision, reviewNotes } = req.body || {};
      const actor = resolveSupportActor(req);

      if (!actor.isReviewer) {
        return res.status(403).json({
          success: false,
          error: 'Solo Administradores o Gerentes pueden aprobar o rechazar cambios operativos.',
        });
      }

      if (decision !== 'approve' && decision !== 'reject') {
        return res.status(400).json({ success: false, error: 'Decisión inválida (debe ser approve o reject).' });
      }

      if (decision === 'reject') {
        const rejRes = await pool.query(
          `UPDATE ai_change_requests
           SET status = 'rejected',
               reviewed_by_id = $1,
               reviewed_by_name = $2,
               review_notes = $3,
               reviewed_at = NOW()
           WHERE id = $4 AND client_id = $5 AND status = 'pending'
           RETURNING *`,
          [actor.userId, actor.userName, reviewNotes ? String(reviewNotes) : null, requestId, clientId]
        );
        if (rejRes.rows.length === 0) {
          return res.status(404).json({ success: false, error: 'Solicitud no encontrada o ya procesada.' });
        }
        const row = rejRes.rows[0];
        await logAudit({
          clientId,
          userId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actor.userId) ? actor.userId : null,
          userName: actor.userName,
          userRole: actor.userRole,
          action: 'SOPORTE_IA_RECHAZAR_SOLICITUD',
          module: 'Facturación',
          entityType: 'invoice',
          entityId: String(row.entity_id),
          description: `[Soporte IA Rechazado] ${row.summary} — Motivo rechazo: ${reviewNotes || 'N/A'}`,
          details: { request_id: requestId, reason: row.reason, review_notes: reviewNotes || null },
        });
        await SupportAiService.notifyChatThread(
          clientId,
          [row.requested_by_id, actor.userId],
          `❌ Solicitud rechazada por ${actor.userName}:\n• ${row.summary}${reviewNotes ? `\n• Motivo: "${reviewNotes}"` : ''}\n\nSi deseas ajustar los datos y volver a intentarlo, indícame aquí.`,
          requestId
        );
        return res.json({ success: true, request: row });
      }

      const approvedRow = await SupportAiService.applyApprovedChangeRequest(
        clientId,
        requestId,
        {
          userId: actor.userId,
          userName: actor.userName,
          userRole: actor.userRole,
        },
        reviewNotes ? String(reviewNotes) : undefined
      );

      res.json({ success: true, request: approvedRow });
    } catch (err: any) {
      console.error('[SupportAI Review] Error:', err);
      res.status(400).json({ success: false, error: err.message || 'No se pudo procesar la solicitud.' });
    }
  });



}
