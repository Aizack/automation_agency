import { Express, Request, Response } from 'express';
import { authenticateToken, authorizeClientAccess } from '../middlewares/authMiddleware';
import { logReqAudit } from '../services/auditService';
import {
  buildBusinessWaWakeupLink,
  generateAgentTelegramLinkCode,
  getTelegramBotUsername,
  handleTelegramWebhookUpdate,
  isTelegramConfigured,
  updateAgentNotificationChannels,
} from '../services/humanTakeoverWakeupService';

export function registerTelegramAndTakeoverRoutes(app: Express): void {
  // 1. Webhook público oficial de Telegram Bot API (para vincular asesores con /start FRXXXXXX)
  app.post('/api/webhooks/telegram', async (req: Request, res: Response) => {
    try {
      await handleTelegramWebhookUpdate(req.body || {});
    } catch (err: any) {
      console.warn('[Telegram Webhook] Error procesando update:', err?.message);
    }
    res.status(200).json({ ok: true });
  });

  // 2. Estado de canales despertadores ($0) del negocio (link wa.me + estado bot Telegram)
  app.get(
    '/api/clients/:clientId/takeover-wakeup-config',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId || '').trim();
        const biz = await buildBusinessWaWakeupLink(clientId);
        res.json({
          success: true,
          data: {
            waWakeupUrl: biz.waWakeupUrl,
            storePhone: biz.storePhone,
            storeEmail: biz.storeEmail,
            telegramConfigured: isTelegramConfigured(),
            telegramBotUsername: getTelegramBotUsername(),
          },
        });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Error consultando configuración.' });
      }
    }
  );

  // 3. Generar código de vinculación de Telegram para un asesor
  app.post(
    '/api/clients/:clientId/agents/:agentId/telegram-link-code',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId || '').trim();
        const agentId = String(req.params.agentId || '').trim();
        const data = await generateAgentTelegramLinkCode(clientId, agentId);
        await logReqAudit(
          req,
          clientId,
          'GENERATE_AGENT_TELEGRAM_CODE',
          'IA & WhatsApp',
          `Generó código de vinculación Telegram para asesor`,
          { agentId },
          'agent_contacts',
          agentId
        ).catch(() => {});
        res.json({ success: true, data });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err?.message || 'No se pudo generar el código.' });
      }
    }
  );

  // 4. Actualizar correo despertador o desvincular Telegram de un asesor
  app.put(
    '/api/clients/:clientId/agents/:agentId/notifications',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId || '').trim();
        const agentId = String(req.params.agentId || '').trim();
        const updated = await updateAgentNotificationChannels(clientId, agentId, {
          email: req.body?.email !== undefined ? req.body.email : undefined,
          unlinkTelegram: Boolean(req.body?.unlinkTelegram),
        });
        await logReqAudit(
          req,
          clientId,
          'UPDATE_AGENT_WAKEUP_CHANNELS',
          'IA & WhatsApp',
          `Actualizó canales despertadores de asesor`,
          { agentId, hasEmail: Boolean(updated.email), unlinkTelegram: Boolean(req.body?.unlinkTelegram) },
          'agent_contacts',
          agentId
        ).catch(() => {});
        res.json({ success: true, data: updated });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err?.message || 'Error actualizando canales.' });
      }
    }
  );
}
