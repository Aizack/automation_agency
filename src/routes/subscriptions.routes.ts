import { Express, Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../database/postgres';
import { JWT_SECRET } from './shared';
import { authenticateToken, authorizeClientAccess, AuthenticatedRequest } from '../middlewares/authMiddleware';
import { PLAN_CATALOG, SAAS_ADDONS } from '../config/planCatalog';
import { isAdminOwnerRole, isSuperAdminUser } from '../config/rolePermissions';
import {
  applyApprovedSubscriptionPayment,
  cancelSubscriptionOneClick,
  createManualSubscriptionCheckout,
  getEffectiveTenantPlan,
  purchaseAddonWithSavedCard,
  startAutoTrialSubscription,
  verifyPendingTrial3ds,
} from '../services/subscriptionService';
import { getPrimarySubscriptionAdapter, getEpaycoPublicClientConfig } from '../services/subscriptionGatewayService';

/**
 * Guard global para bloquear escritura (POST/PUT/PATCH/DELETE) cuando la suscripción supera 10 días de mora
 * y entra en estado `suspended_readonly`, preservando acceso en lectura y descarga PDF/XML.
 */
export const enforceSubscriptionWriteAccess = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return next();
    }

    const p = req.path || '';
    if (
      p.includes('/subscription') ||
      p.includes('/bold/') ||
      p.includes('/webhooks/') ||
      p.includes('/logout') ||
      p.includes('/login') ||
      p.includes('/verify-')
    ) {
      return next();
    }

    const authReq = req as AuthenticatedRequest;
    let tokenUser: any = authReq.user;
    if (!tokenUser) {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
          tokenUser = jwt.verify(authHeader.slice(7), JWT_SECRET);
        } catch {
          tokenUser = null;
        }
      }
    }
    if (isSuperAdminUser(tokenUser)) {
      return next();
    }

    const clientId = String(req.params.clientId || '');
    if (!clientId) return next();

    const state = await getEffectiveTenantPlan(clientId);
    if (state.status === 'suspended_readonly' || state.status === 'cancelled') {
      return res.status(403).json({
        success: false,
        code: 'SUBSCRIPTION_SUSPENDED_READONLY',
        error:
          'Tu cuenta está en modo solo lectura por suscripción vencida o cancelada. Conservamos tus datos históricos intactos; reactiva tu plan desde Configuración -> Plan para volver a crear o modificar registros.',
      });
    }

    next();
  } catch {
    next();
  }
};

export function registerSubscriptionsRoutes(app: Express) {
  // Guard de solo-lectura por mora >= 10 días en rutas mutables de tenants
  app.use('/api/clients/:clientId', enforceSubscriptionWriteAccess);

  // 1. Catálogo oficial cerrado de planes y add-ons (público para checkout/pricing)
  app.get('/api/payments/epayco/public-config', (_req: Request, res: Response) => {
    res.json({ success: true, config: getEpaycoPublicClientConfig() });
  });

  app.get('/api/saas/plans', (_req: Request, res: Response) => {
    res.json({
      success: true,
      plans: Object.values(PLAN_CATALOG),
      addons: Object.values(SAAS_ADDONS),
      ley1480Notice:
        'Derecho de retracto (Art. 47 Ley 1480): 5 días hábiles siempre que no se hayan emitido documentos electrónicos productivos ante la DIAN tras confirmación expresa del titular. Aviso previo automático 48h antes del fin de prueba gratuita y cancelación en 1 clic.',
    });
  });

  // 2. Estado efectivo de suscripción, cupos anuales FE/DS + CUNE, IA y límites del tenant
  app.get(
    '/api/clients/:clientId/subscription',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const authReq = req as AuthenticatedRequest;
        const clientId = String(req.params.clientId);
        const state = await getEffectiveTenantPlan(clientId, {
          isSuperAdminViewer: isSuperAdminUser(authReq.user),
        });
        res.json({ success: true, subscription: state });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 3. Historial de facturas SaaS de suscripción del tenant
  app.get(
    '/api/clients/:clientId/subscription/invoices',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const state = await getEffectiveTenantPlan(String(req.params.clientId));
        const invRes = await pool.query(
          `SELECT id, gateway, gateway_tx_id, reference_code, concept, amount_cop, billing_cycle, status, is_trial_day15_startup, paid_at, created_at
           FROM saas_billing_invoices
           WHERE client_id = $1
           ORDER BY created_at DESC
           LIMIT 30`,
          [state.rootClientId]
        );
        res.json({ success: true, invoices: invRes.rows });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err.message });
      }
    }
  );

  // 4. Iniciar Trial 14 días ($0) en Carril Automático (Zero PCI: recibe únicamente tokenCard de navegador)
  app.post(
    '/api/clients/:clientId/subscription/start-trial',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const authReq = req as AuthenticatedRequest;
        if (!isAdminOwnerRole(authReq.user)) {
          return res.status(403).json({ success: false, error: 'Solo el administrador propietario puede matricular métodos de pago.' });
        }

        const body = req.body || {};
        if (body?.card?.cardNumber || body?.card?.cvc || body?.cardNumber || body?.cvc) {
          return res.status(400).json({
            success: false,
            code: 'PCI_RAW_CARD_REJECTED',
            error:
              'Por seguridad PCI DSS, los datos crudos de tarjeta (cardNumber/cvc) no pueden enviarse al servidor. Tokeniza en el navegador con EPAYCO_PUBLIC_KEY y envía únicamente tokenizedCard.tokenCard.',
          });
        }

        const { planTier, hasDian, consentAccepted, tokenizedCard, card, holder } = body;
        const resolvedTokenCard = tokenizedCard || (card?.tokenCard ? card : undefined);
        const result = await startAutoTrialSubscription({
          clientId: String(req.params.clientId),
          planTier: planTier || 'esencial',
          hasDian: Boolean(hasDian),
          consentAccepted: Boolean(consentAccepted),
          consentIp: req.ip,
          tokenizedCard: resolvedTokenCard,
          holder: holder || {},
        });

        if (result.requires3ds) {
          return res.json({
            success: true,
            requires3ds: true,
            status: result.status,
            referenceCode: result.referenceCode,
            transactionId: result.transactionId,
            paymentUrl: result.paymentUrl,
            threeDsPayload: result.threeDsPayload,
            rawTransactionData: result.rawTransactionData,
            isTest: result.isTest,
            microAuthAmountCop: result.microAuthAmountCop,
            message:
              'Tu banco emisor requiere autenticación 3D Secure (3DS). Completa la verificación en pantalla para validar la tarjeta y activar el Trial.',
          });
        }

        const microTxt = result.microAuth
          ? ` Micro-validación $${result.microAuth.amountCop.toLocaleString('es-CO')} COP ${
              result.microAuth.reversed ? 'reversada automáticamente' : 'aprobada (pendiente de reverso)'
            }.`
          : '';

        res.json({
          success: true,
          requires3ds: false,
          message:
            `Trial de 14 días iniciado ($0 hoy).${microTxt} Durante la prueba la DIAN opera en Sandbox y recibirás preaviso al Día 12 antes del primer cobro al Día 15.`,
          subscription: result.subscription,
          microAuth: result.microAuth,
        });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  // 4b. Confirmar estado 3DS tras completar reto en pantalla y activar Trial solo si Davipay confirma aprobación
  app.post(
    '/api/clients/:clientId/subscription/verify-3ds',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const authReq = req as AuthenticatedRequest;
        if (!isAdminOwnerRole(authReq.user)) {
          return res.status(403).json({ success: false, error: 'Solo el administrador propietario puede verificar el método de pago.' });
        }

        const referenceCode = String(req.body?.referenceCode || '').trim();
        const transactionId = req.body?.transactionId ? String(req.body.transactionId).trim() : undefined;
        if (!referenceCode) {
          return res.status(400).json({ success: false, error: 'Falta referenceCode de la validación 3DS.' });
        }

        const result = await verifyPendingTrial3ds({
          clientId: String(req.params.clientId),
          referenceCode,
          transactionId,
        });

        res.json({
          success: true,
          ...result,
          message:
            result.status === 'trialing'
              ? `Validación 3DS confirmada${result.reversed ? ' y micro-cargo reversado' : ''}. Trial de 14 días activado.`
              : 'La verificación 3DS sigue pendiente de confirmación bancaria.',
        });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  // 5. Generar enlace Carril Manual / Respaldo Bold (Mensual, Anual -20%, Paquetes DIAN FE/CUNE y Add-ons)
  app.post(
    '/api/clients/:clientId/subscription/checkout-manual',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const authReq = req as AuthenticatedRequest;
        if (!isAdminOwnerRole(authReq.user)) {
          return res.status(403).json({ success: false, error: 'Solo el administrador propietario puede gestionar suscripciones.' });
        }

        const { planTier, hasDian, billingCycle, consentAccepted, addonType } = req.body || {};
        const checkout = await createManualSubscriptionCheckout({
          clientId: String(req.params.clientId),
          planTier: planTier || 'esencial',
          hasDian: Boolean(hasDian),
          billingCycle: billingCycle || 'monthly',
          consentAccepted: Boolean(consentAccepted),
          addonType: addonType || 'none',
        });

        res.json({ success: true, checkout });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  // 5b. Compra en 1 clic de paquete anual DIAN (FE/CUNE) o Add-on con tarjeta Davipay matriculada
  app.post(
    '/api/clients/:clientId/subscription/purchase-addon-card',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const authReq = req as AuthenticatedRequest;
        if (!isAdminOwnerRole(authReq.user)) {
          return res.status(403).json({ success: false, error: 'Solo el administrador propietario puede autorizar compras con tarjeta.' });
        }
        const { addonType, consentAccepted } = req.body || {};
        if (!addonType) {
          return res.status(400).json({ success: false, error: 'Falta especificar el código de paquete o add-on.' });
        }
        const result = await purchaseAddonWithSavedCard({
          clientId: String(req.params.clientId),
          addonType: String(addonType),
          consentAccepted: consentAccepted !== false,
        });
        res.json({ success: true, ...result });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  // 6. Botón rápido recarga de bolsa IA (+1.000 turnos / +200 audios por $29.900 COP)
  app.post(
    '/api/clients/:clientId/subscription/recharge-ai',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const authReq = req as AuthenticatedRequest;
        if (!isAdminOwnerRole(authReq.user)) {
          return res.status(403).json({ success: false, error: 'Solo el administrador puede adquirir recargas de IA.' });
        }

        const clientId = String(req.params.clientId);
        const state = await getEffectiveTenantPlan(clientId);
        const checkout = await createManualSubscriptionCheckout({
          clientId,
          planTier: state.planTier,
          hasDian: state.hasDian,
          billingCycle: 'monthly',
          consentAccepted: true,
          addonType: 'ai_recharge',
        });

        res.json({ success: true, checkout });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  // 7. Cancelación en 1 clic (Obligatorio Ley 1480 / SIC)
  app.post(
    '/api/clients/:clientId/subscription/cancel',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const authReq = req as AuthenticatedRequest;
        if (!isAdminOwnerRole(authReq.user)) {
          return res.status(403).json({ success: false, error: 'Solo el titular/administrador puede cancelar la suscripción.' });
        }
        const curState = await getEffectiveTenantPlan(String(req.params.clientId));
        if (curState.isBillingExempt) {
          return res.status(400).json({ success: false, error: 'Esta cuenta opera en modo Full Cortesía sin cobro; no posee renovación facturable que cancelar.' });
        }
        const sub = await cancelSubscriptionOneClick(String(req.params.clientId), req.body?.reason);
        res.json({
          success: true,
          message: 'Suscripción cancelada en 1 clic sin penalidad. Tus datos históricos permanecerán resguardados.',
          subscription: sub,
        });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  // 8. Reactivación instantánea desde Solo Lectura o Cancelado
  app.post(
    '/api/clients/:clientId/subscription/reactivate',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId);
        const state = await getEffectiveTenantPlan(clientId);
        const billingCycle = req.body?.billingCycle === 'annual' ? 'annual' : 'monthly';
        const checkout = await createManualSubscriptionCheckout({
          clientId,
          planTier: state.planTier === 'trial' ? 'esencial' : state.planTier,
          hasDian: false,
          billingCycle,
          consentAccepted: true,
        });
        res.json({ success: true, checkout });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err.message });
      }
    }
  );

  // 9. Webhook Davipay / ePayco con verificación criptográfica SHA256
  app.post('/api/webhooks/davipay', async (req: Request, res: Response) => {
    try {
      const adapter = getPrimarySubscriptionAdapter();
      const rawBody =
        (req as any).rawBody instanceof Buffer
          ? (req as any).rawBody
          : Buffer.from(JSON.stringify(req.body || {}), 'utf8');

      const verified = await adapter.verifyWebhook({
        rawBody,
        body: req.body,
        headers: req.headers as Record<string, any>,
      });

      if (!verified.valid) {
        return res.status(401).json({ success: false, error: 'Firma x_signature de Davipay inválida.' });
      }

      if (verified.status === 'approved' && verified.referenceCode) {
        await applyApprovedSubscriptionPayment({
          referenceCode: verified.referenceCode,
          gateway: adapter.gatewayName,
          transactionId: verified.transactionId,
          rawPayload: req.body,
        });
      }

      res.json({ success: true, status: verified.status });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });
}
