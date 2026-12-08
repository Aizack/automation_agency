import { Express, Request, Response } from 'express';
import { pool } from '../database/postgres';
import { authenticateToken, authorizeClientAccess } from '../middlewares/authMiddleware';
import {
  createBoldPaymentLink,
  getBoldPublicConfig,
  processBoldWebhookEvent,
  saveTenantBoldCredentials,
} from '../services/boldService';

export function registerBoldRoutes(app: Express) {
  // 1. Consultar configuración de Bold de una sede (sin exponer llave secreta)
  app.get(
    '/api/clients/:clientId/bold/config',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const config = await getBoldPublicConfig(clientId);
        res.json({ success: true, config });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 2. Guardar credenciales cifradas de Bold para una sede (Multi-Tenant)
  app.put(
    '/api/clients/:clientId/bold/config',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const { identityKey, secretKey, enabled } = req.body || {};
        if (!identityKey || !secretKey) {
          return res.status(400).json({
            success: false,
            error: 'Debes proporcionar identityKey (Llave de identidad) y secretKey (Llave secreta).',
          });
        }
        await saveTenantBoldCredentials(clientId, String(identityKey), String(secretKey), enabled !== false);
        const config = await getBoldPublicConfig(clientId);
        res.json({ success: true, config });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 3. Crear Link de Pago Bold (para factura, cuota o cobro personalizado)
  app.post(
    '/api/clients/:clientId/bold/payment-link',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const {
          amount,
          description,
          targetType,
          invoiceId,
          installmentId,
          referenceCode,
          callbackUrl,
          expirationMinutes,
        } = req.body || {};

        const link = await createBoldPaymentLink(clientId, {
          amount: Number(amount),
          description: String(description || 'Pago Frant ERP'),
          targetType,
          invoiceId,
          installmentId,
          referenceCode,
          callbackUrl,
          expirationMinutes,
        });

        res.json({ success: true, link });
      } catch (err: any) {
        console.error('[Bold API] Error creando link de pago:', err);
        res.status(400).json({ success: false, error: err.message || 'No se pudo generar el link de pago Bold.' });
      }
    }
  );

  // 4. Listar links de pago recientes de la sede
  app.get(
    '/api/clients/:clientId/bold/payment-links',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const result = await pool.query(
          `SELECT id, bold_link_id, payment_url, target_type, invoice_id, installment_id,
                  reference_code, amount, currency, description, status,
                  bold_transaction_id, payment_method_used, paid_at, created_at
           FROM bold_payment_links
           WHERE client_id = $1
           ORDER BY created_at DESC
           LIMIT 50`,
          [clientId]
        );
        res.json({ success: true, links: result.rows });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 5. Webhooks públicos de Bold (validados estrictamente con x-bold-signature HMAC-SHA256)
  const handleBoldWebhook = async (req: Request, res: Response) => {
    try {
      const clientIdHint = req.params.clientId ? String(req.params.clientId) : undefined;
      const rawBody: Buffer =
        (req as any).rawBody instanceof Buffer
          ? (req as any).rawBody
          : Buffer.from(JSON.stringify(req.body || {}), 'utf8');
      const signatureHeader =
        (req.headers['x-bold-signature'] as string) ||
        (req.headers['X-Bold-Signature'] as string);

      const result = await processBoldWebhookEvent({
        clientIdHint,
        rawBody,
        body: req.body,
        signatureHeader,
      });

      res.status(200).json({ success: true, ...result });
    } catch (err: any) {
      console.warn('[Bold Webhook] Rechazado:', err?.message || err);
      const status = String(err?.message || '').includes('Firma') ? 401 : 400;
      res.status(status).json({ success: false, error: err?.message || 'Webhook inválido' });
    }
  };

  app.post('/api/webhooks/bold', handleBoldWebhook);
  app.post('/api/webhooks/bold/:clientId', handleBoldWebhook);
}
