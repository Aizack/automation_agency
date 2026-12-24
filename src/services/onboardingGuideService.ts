import { pool } from '../database/postgres';

export interface GuideProgressPayload {
  xp?: number;
  completedTopics?: string[];
  completedStepIds?: string[];
  badges?: string[];
  unlockedTitles?: string[];
  lastTopic?: string;
  markSeen?: boolean;
}

export async function getOnboardingGuideState(clientId: string, employeeId?: string | null) {
  const clientRes = await pool.query(
    `SELECT
       COALESCE(has_seen_demo_space, FALSE) AS has_seen_demo_space,
       onboarding_tour_completed_at,
       COALESCE(onboarding_guide_progress, '{}'::jsonb) AS onboarding_guide_progress,
       created_at
     FROM clients
     WHERE id = $1
     LIMIT 1`,
    [clientId]
  );

  const clientRow = clientRes.rows[0];
  let hasSeen = Boolean(clientRow?.has_seen_demo_space);
  let completedAt = clientRow?.onboarding_tour_completed_at || null;
  let progress = clientRow?.onboarding_guide_progress || {};

  if (employeeId) {
    const empRes = await pool.query(
      `SELECT
         COALESCE(has_seen_demo_space, FALSE) AS has_seen_demo_space,
         onboarding_tour_completed_at,
         COALESCE(onboarding_guide_progress, '{}'::jsonb) AS onboarding_guide_progress
       FROM employees
       WHERE id = $1 AND client_id = $2
       LIMIT 1`,
      [employeeId, clientId]
    );
    if (empRes.rows[0]) {
      hasSeen = Boolean(empRes.rows[0].has_seen_demo_space);
      completedAt = empRes.rows[0].onboarding_tour_completed_at || null;
      progress = empRes.rows[0].onboarding_guide_progress || {};
    }
  }

  // Solo auto-abrir en el primer ingreso real de cuentas nuevas sin operación previa histórica
  let hasExistingInvoices = false;
  if (!hasSeen) {
    const invCheck = await pool.query(
      `SELECT 1 FROM invoices WHERE client_id = $1 LIMIT 1`,
      [clientId]
    );
    hasExistingInvoices = invCheck.rows.length > 0;
  }

  return {
    hasSeenDemoSpace: hasSeen,
    completedAt,
    progress,
    shouldAutoOpenOnFirstEntry: !hasSeen && !hasExistingInvoices,
  };
}

export async function saveOnboardingGuideProgress(
  clientId: string,
  payload: GuideProgressPayload,
  employeeId?: string | null
) {
  const safeProgress = {
    xp: Math.max(0, Number(payload.xp || 0)),
    completedTopics: Array.isArray(payload.completedTopics)
      ? Array.from(new Set(payload.completedTopics.map(String)))
      : [],
    completedStepIds: Array.isArray(payload.completedStepIds)
      ? Array.from(new Set(payload.completedStepIds.map(String)))
      : [],
    badges: Array.isArray(payload.badges)
      ? Array.from(new Set(payload.badges.map(String)))
      : [],
    unlockedTitles: Array.isArray(payload.unlockedTitles)
      ? Array.from(new Set(payload.unlockedTitles.map(String)))
      : [],
    lastTopic: payload.lastTopic ? String(payload.lastTopic) : undefined,
    updatedAt: new Date().toISOString(),
  };

  const markSeen = Boolean(payload.markSeen || safeProgress.completedTopics.length > 0);

  if (employeeId) {
    await pool.query(
      `UPDATE employees
       SET onboarding_guide_progress = $1::jsonb,
           has_seen_demo_space = CASE WHEN $2::boolean THEN TRUE ELSE COALESCE(has_seen_demo_space, FALSE) END,
           onboarding_tour_completed_at = CASE
             WHEN $2::boolean AND onboarding_tour_completed_at IS NULL THEN CURRENT_TIMESTAMP
             ELSE onboarding_tour_completed_at
           END
       WHERE id = $3 AND client_id = $4`,
      [JSON.stringify(safeProgress), markSeen, employeeId, clientId]
    );
  } else {
    await pool.query(
      `UPDATE clients
       SET onboarding_guide_progress = $1::jsonb,
           has_seen_demo_space = CASE WHEN $2::boolean THEN TRUE ELSE COALESCE(has_seen_demo_space, FALSE) END,
           onboarding_tour_completed_at = CASE
             WHEN $2::boolean AND onboarding_tour_completed_at IS NULL THEN CURRENT_TIMESTAMP
             ELSE onboarding_tour_completed_at
           END
       WHERE id = $3`,
      [JSON.stringify(safeProgress), markSeen, clientId]
    );
  }

  return getOnboardingGuideState(clientId, employeeId);
}
