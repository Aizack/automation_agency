import { Express, Request, Response } from 'express';
import { pool } from '../database/postgres';
import {
  authenticateToken,
  authorizeClientAccess,
} from '../middlewares/authMiddleware';
import { MarketingBrainService } from '../services/marketingBrainService';
import { MarketingService } from '../services/marketingService';
import { evaluateMetaPolicyCompliance } from '../config/marketingMetaRules';

export function registerMarketingRoutes(app: Express) {
  // 1. Resumen ejecutivo, metas, backprop y alertas kill-switch
  app.get(
    '/api/clients/:clientId/marketing-v2/overview',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const data = await MarketingBrainService.getStudioOverview(clientId);
        res.json({ success: true, ...data });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 2. Cerebro Receptáculo 0 ($0 IA): Viabilidad stock + logística + equilibrio
  app.post(
    '/api/clients/:clientId/marketing-v2/brain/diagnose',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const { skuIds, budgetCop, logisticsCostCop } = req.body || {};
        const diagnosis = await MarketingBrainService.diagnoseErpViability(
          clientId,
          { skuIds, budgetCop, logisticsCostCop }
        );
        res.json({ success: true, diagnosis });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 3. Cerebro DAG Completo: Cascada + 3 Ramas en Paralelo
  app.post(
    '/api/clients/:clientId/marketing-v2/brain/cascade',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const {
          sessionId,
          title,
          macroObjective,
          skuIds,
          budgetCop,
          logisticsCostCop,
          proposedCopy,
          aiMode,
        } = req.body || {};

        const result = await MarketingBrainService.runBrainCascade({
          clientId,
          sessionId,
          title,
          macroObjective: macroObjective || 'sales',
          skuIds,
          budgetCop: Number(budgetCop ?? 300000),
          logisticsCostCop:
            logisticsCostCop !== undefined ? Number(logisticsCostCop) : undefined,
          proposedCopy,
          aiMode,
        });
        res.json({ success: true, ...result });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 4. Validador instantáneo de Políticas Meta ($0 IA)
  app.post(
    '/api/clients/:clientId/marketing-v2/policy-check',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const { text, isNeutralEyewear } = req.body || {};
        const result = evaluateMetaPolicyCompliance(text || '', {
          isNeutralEyewear: Boolean(isNeutralEyewear),
        });
        res.json({ success: true, ...result });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 5. Conexión Meta Social + Paquete Unificado de Permisos (FB/IG/Ads/Insights/CAPI)
  app.get(
    '/api/clients/:clientId/marketing-v2/meta/status',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const status = await MarketingService.getMetaConnectionStatus(clientId);
        res.json({ success: true, ...status });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  app.get(
    '/api/clients/:clientId/marketing-v2/meta/oauth-url',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
        const host = req.get('host');
        const defaultRedirect = `${proto}://${host}/api/v1/meta/social/callback`;
        const redirectUri = String(req.query.redirectUri || defaultRedirect);
        const data = MarketingService.getMetaSocialAuthUrl(clientId, redirectUri);
        res.json({ success: true, redirectUri, ...data });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  app.get('/api/v1/meta/social/callback', async (req: Request, res: Response) => {
    try {
      const code = String(req.query.code || '');
      const stateToken = String(req.query.state || '');
      const errorDesc = req.query.error_description || req.query.error;
      if (errorDesc) {
        return res
          .status(400)
          .send(`<h3>Error conectando Meta:</h3><p>${String(errorDesc)}</p>`);
      }
      const parsed = MarketingService.verifySocialOAuthState(stateToken);
      if (!parsed || parsed.type !== 'meta_social' || !code) {
        return res.status(400).send('<h3>Estado OAuth inválido o expirado.</h3>');
      }

      const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
      const redirectUri = `${proto}://${req.get('host')}/api/v1/meta/social/callback`;
      await MarketingService.exchangeMetaSocialCode(parsed.clientId, code, redirectUri);

      return res.redirect('/marketing?meta_social=connected');
    } catch (err: any) {
      return res
        .status(500)
        .send(`<h3>Error procesando OAuth Meta Social:</h3><p>${err.message}</p>`);
    }
  });

  app.post(
    '/api/clients/:clientId/marketing-v2/meta/config',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const status = await MarketingService.saveMetaAssetConfig(clientId, req.body || {});
        res.json({ success: true, ...status });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  app.post(
    '/api/clients/:clientId/marketing-v2/meta/smoke-test',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const result = await MarketingService.runMetaPermissionSmokeTests(clientId);
        res.json({ success: true, ...result });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  // 6. Subida de Medios a R2 + Generador de Escena/Copy por Ángulo + Publicación
  app.post(
    '/api/clients/:clientId/marketing-v2/media/upload',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const { fileName, base64Data, mimeType } = req.body || {};
        if (!base64Data) {
          return res.status(400).json({ success: false, error: 'base64Data requerido.' });
        }
        const safeName =
          fileName || `mkt_${Date.now()}.${mimeType?.includes('mp4') ? 'mp4' : 'png'}`;
        const result = await MarketingService.uploadMarketingMediaBase64(
          clientId,
          safeName,
          base64Data,
          mimeType || 'image/png'
        );
        res.json({ success: true, ...result });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  app.post(
    '/api/clients/:clientId/marketing-v2/studio/generate-angle',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const { productIds, angle, format } = req.body || {};
        const generated = await MarketingService.generateAngleSceneForProduct(clientId, {
          productIds: Array.isArray(productIds) ? productIds : [],
          angle: angle || 'oferta',
          format: format || 'reel',
        });
        res.json({ success: true, generated });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  app.get(
    '/api/clients/:clientId/marketing-v2/assets',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const r = await pool.query(
          `SELECT * FROM marketing_creative_assets WHERE client_id = $1 ORDER BY created_at DESC LIMIT 40`,
          [clientId]
        );
        res.json({ success: true, assets: r.rows });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  app.post(
    '/api/clients/:clientId/marketing-v2/assets',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const out = await MarketingService.saveOrPublishCreativeAsset(
          clientId,
          req.body || {}
        );
        if (!out.success) return res.status(400).json(out);
        res.json(out);
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 7. WhatsApp Cloud API Oficial (Plantillas + Broadcasts con Opt-Out)
  app.get(
    '/api/clients/:clientId/marketing-v2/whatsapp/templates',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const out = await MarketingService.listWabaTemplates(clientId);
        res.json(out);
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  app.post(
    '/api/clients/:clientId/marketing-v2/whatsapp/templates',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const data = await MarketingService.createWabaTemplate(clientId, req.body || {});
        res.json({ success: true, template: data });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  app.post(
    '/api/clients/:clientId/marketing-v2/whatsapp/broadcast',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const result = await MarketingService.sendWabaBroadcast(clientId, req.body || {});
        res.json({ success: true, ...result });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  // 8. Buscador de Publicidades & Analizador IA
  app.get(
    '/api/clients/:clientId/marketing-v2/ad-spy',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const r = await pool.query(
          `SELECT * FROM marketing_ad_spy_items WHERE client_id = $1 ORDER BY created_at DESC LIMIT 30`,
          [clientId]
        );
        res.json({ success: true, items: r.rows });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  app.post(
    '/api/clients/:clientId/marketing-v2/ad-spy/analyze',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const out = await MarketingService.analyzeCompetitorAd(clientId, req.body || {});
        res.json({ success: true, ...out });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 9. Leads CTWA + Embudo + Envío Conversions API (CAPI)
  app.get(
    '/api/clients/:clientId/marketing-v2/leads',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const r = await pool.query(
          `SELECT * FROM marketing_leads WHERE client_id = $1 ORDER BY created_at DESC LIMIT 60`,
          [clientId]
        );
        res.json({ success: true, leads: r.rows });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  app.post(
    '/api/clients/:clientId/marketing-v2/leads',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const { customerName, customerPhone, sourceChannel, ctwaClid, revenueCop, stage } =
          req.body || {};
        const r = await pool.query(
          `INSERT INTO marketing_leads
           (client_id, customer_name, customer_phone, source_channel, ctwa_clid, revenue_cop, stage, score)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 65) RETURNING *`,
          [
            clientId,
            customerName || 'Lead Directo',
            customerPhone || null,
            sourceChannel || 'whatsapp_ctwa',
            ctwaClid || null,
            Number(revenueCop || 0),
            stage || 'tibio',
          ]
        );
        res.json({ success: true, lead: r.rows[0] });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  app.post(
    '/api/clients/:clientId/marketing-v2/leads/:leadId/capi',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const leadId = String(req.params.leadId);
        const { eventName, revenueCop } = req.body || {};
        const out = await MarketingService.sendCapiEventForLead(clientId, leadId, {
          eventName: eventName || 'Purchase',
          revenueCop: revenueCop !== undefined ? Number(revenueCop) : undefined,
        });
        res.json({ success: true, ...out });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );
}
