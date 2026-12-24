import { Request, Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from './authMiddleware';
import type { PlanDefinition } from '../config/planCatalog';
import { isSuperAdminUser } from '../config/rolePermissions';
import { getEffectiveTenantPlan } from '../services/subscriptionService';

export type PlanFeatureKey = keyof PlanDefinition['features'];

async function verifyFeaturesForRequest(
  req: Request,
  res: Response,
  next: NextFunction,
  featureKeys: PlanFeatureKey[],
  friendlyName?: string
): Promise<void> {
  try {
    const authReq = req as AuthenticatedRequest;
    if (isSuperAdminUser(authReq.user)) {
      next();
      return;
    }

    const clientId = String(req.params.clientId || '');
    if (!clientId) {
      next();
      return;
    }

    const state = await getEffectiveTenantPlan(clientId);
    if (state.isUnlimited || state.isBillingExempt) {
      next();
      return;
    }

    const allowed = featureKeys.some((key) => Boolean(state.features?.[key]));
    if (!allowed) {
      res.status(403).json({
        success: false,
        code: 'PLAN_UPGRADE_REQUIRED',
        planUpgradeRequired: true,
        requiredFeatures: featureKeys,
        currentPlan: state.planName,
        error: `${friendlyName || 'Esta funcionalidad'} no está incluida en tu plan actual (${state.planName}). Actualiza tu plan para desbloquearla.`,
      });
      return;
    }

    next();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error verificando permisos del plan';
    res.status(500).json({ success: false, error: msg });
  }
}

/**
 * Exige que el tenant posea al menos una feature habilitada en su Plan / Cortesía.
 */
export function requireAnyPlanFeature(featureKeys: PlanFeatureKey[], friendlyName?: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    void verifyFeaturesForRequest(req, res, next, featureKeys, friendlyName);
  };
}

/**
 * Exige que el tenant tenga habilitada una feature específica de su Plan.
 */
export function requirePlanFeature(featureKey: PlanFeatureKey, friendlyName?: string) {
  return requireAnyPlanFeature([featureKey], friendlyName);
}
