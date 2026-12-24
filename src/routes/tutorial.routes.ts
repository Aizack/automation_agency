import { Express, Request, Response } from 'express';
import {
  authenticateOrRegisterTutorialProfile,
  getTutorialWorkspaceByOwner,
  resolveTutorialActorFromAuthHeader,
  upsertTutorialWorkspace,
} from '../services/tutorialWorkspaceService';

export function registerTutorialRoutes(app: Express): void {
  // Login o registro simple (correo + contraseña) opcional después del Capítulo 1 en /aprende
  app.post('/api/tutorial/auth', async (req: Request, res: Response) => {
    try {
      const result = await authenticateOrRegisterTutorialProfile(req.body || {});
      return res.json({ success: true, ...result });
    } catch (err: any) {
      const msg = err?.message || 'No se pudo autenticar la cuenta de tutorial.';
      const status = msg.includes('otra contraseña') ? 401 : 400;
      return res.status(status).json({ success: false, error: msg });
    }
  });

  // Cargar progreso XP y JSON aislado de la tienda tutorial del usuario autenticado (tutorial JWT o sesión ERP)
  app.get('/api/tutorial/state', async (req: Request, res: Response) => {
    try {
      const actor = resolveTutorialActorFromAuthHeader(req.headers['authorization']);
      if (!actor) {
        return res.status(401).json({ success: false, error: 'Sesión tutorial no autenticada.' });
      }
      const saved = await getTutorialWorkspaceByOwner(actor.ownerKey);
      return res.json({
        success: true,
        actor,
        workspace: saved,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando tutorial.' });
    }
  });

  // Guardar progreso XP, títulos y JSON aislado de la tienda tutorial del usuario
  app.put('/api/tutorial/state', async (req: Request, res: Response) => {
    try {
      const actor = resolveTutorialActorFromAuthHeader(req.headers['authorization']);
      if (!actor) {
        return res.status(401).json({ success: false, error: 'Sesión tutorial no autenticada.' });
      }
      const saved = await upsertTutorialWorkspace({
        ownerKey: actor.ownerKey,
        email: actor.email,
        displayName: actor.displayName,
        progress: req.body?.progress,
        sandboxState: req.body?.sandboxState,
      });
      return res.json({ success: true, workspace: saved });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error guardando tutorial.' });
    }
  });
}
