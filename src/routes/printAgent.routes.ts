import { Express, Request, Response } from 'express';
import { AuthenticatedRequest, authenticateToken } from '../middlewares/authMiddleware';
import {
  getPrintAgentReleaseManifest,
  signPrintPayload,
  type PrintActionType,
} from '../services/printAgentService';

export function registerPrintAgentRoutes(app: Express) {
  /**
   * Firma criptográficamente (Ed25519 con llave privada exclusiva del VPS)
   * una orden de impresión para FrantPrintAgent.exe (HTTP local o frantprint://).
   */
  app.post(
    '/api/print-agent/sign',
    authenticateToken as any,
    async (req: Request, res: Response) => {
      try {
        const user = (req as AuthenticatedRequest).user;
        if (!user) {
          return res.status(401).json({ success: false, error: 'Sesión no autenticada.' });
        }

        const requestedAction = String(req.body?.action || '').trim() as PrintActionType;
        if (!['test', 'print_labels', 'print_invoice'].includes(requestedAction)) {
          return res.status(400).json({
            success: false,
            error: 'Acción de impresión no válida (use test, print_labels o print_invoice).',
          });
        }

        const requestedClientId = req.body?.clientId ? String(req.body.clientId) : '';
        const sessionClientId = user.clientId || user.id;
        const targetClientId =
          user.role === 'superadmin' && requestedClientId
            ? requestedClientId
            : sessionClientId;

        if (
          user.role !== 'superadmin' &&
          requestedClientId &&
          requestedClientId !== sessionClientId
        ) {
          return res.status(403).json({
            success: false,
            error: 'No autorizado para firmar impresiones de otra sede.',
          });
        }

        const signed = await signPrintPayload({
          clientId: String(targetClientId || 'admin'),
          userId: String(user.userId || user.employeeId || user.id || user.username || 'user'),
          action: requestedAction,
          printer: req.body?.printer ? String(req.body.printer) : '',
          items: req.body?.items,
          invoice: req.body?.invoice,
          store: req.body?.store,
          copies: req.body?.copies,
          layoutOverrides: req.body?.layoutOverrides,
          rawTspl: req.body?.rawTspl,
        });

        res.json({
          success: true,
          token: signed.token,
          expiresAt: signed.expiresAt,
          layout: signed.layout,
        });
      } catch (err: any) {
        console.error('[PrintAgent API] Error firmando orden de impresión:', err);
        res.status(400).json({
          success: false,
          error: err.message || 'No se pudo firmar la orden de impresión.',
        });
      }
    }
  );

  /**
   * Manifiesto de versión y hash SHA-256 firmado con Ed25519 para auto-actualización
   * silenciosa por TLS HTTPS desde FrantPrintAgent.exe.
   */
  app.get('/api/print-agent/version', (_req: Request, res: Response) => {
    try {
      const manifest = getPrintAgentReleaseManifest();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        version: manifest.version,
        sha256: manifest.sha256,
        sizeBytes: manifest.sizeBytes,
        downloadUrl: manifest.downloadUrl,
        signature: manifest.signature,
      });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        error: err.message || 'Manifiesto de FrantPrintAgent no disponible.',
      });
    }
  });
}
