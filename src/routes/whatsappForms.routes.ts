import { Express, Request, Response } from 'express';
import { authenticateToken, authorizeClientAccess } from '../middlewares/authMiddleware';
import { logReqAudit } from '../services/auditService';
import {
  createWhatsappForm,
  deleteWhatsappForm,
  getPublicFormUrl,
  getWhatsappFormById,
  getWhatsappFormBySlug,
  listFormSubmissions,
  listWhatsappForms,
  publishWhatsappFormToMetaFlow,
  renderPublicWhatsappFormHtml,
  sendWhatsappFormToPhone,
  submitWhatsappFormAnswers,
  updateWhatsappForm,
} from '../services/whatsappFormsService';

export function registerWhatsappFormsRoutes(app: Express): void {
  // 1. Listar formularios del tenant
  app.get(
    '/api/clients/:clientId/whatsapp-forms',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId || '').trim();
        const forms = await listWhatsappForms(clientId);
        const enriched = forms.map((f) => ({
          ...f,
          public_url: getPublicFormUrl(f.slug),
        }));
        res.json({ success: true, data: enriched });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Error listando formularios.' });
      }
    }
  );

  // 2. Crear formulario
  app.post(
    '/api/clients/:clientId/whatsapp-forms',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId || '').trim();
        const created = await createWhatsappForm(clientId, req.body || {});
        await logReqAudit(
          req,
          clientId,
          'CREATE_WHATSAPP_FORM',
          'IA & WhatsApp',
          `Creó formulario WhatsApp: ${created.title}`,
          { slug: created.slug, fieldsCount: created.fields_json?.length || 0 },
          'whatsapp_forms',
          created.id
        ).catch(() => {});
        res.status(201).json({
          success: true,
          data: { ...created, public_url: getPublicFormUrl(created.slug) },
        });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err?.message || 'Error creando formulario.' });
      }
    }
  );

  // 3. Actualizar formulario
  app.put(
    '/api/clients/:clientId/whatsapp-forms/:formId',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId || '').trim();
        const formId = String(req.params.formId || '').trim();
        const updated = await updateWhatsappForm(clientId, formId, req.body || {});
        await logReqAudit(
          req,
          clientId,
          'UPDATE_WHATSAPP_FORM',
          'IA & WhatsApp',
          `Actualizó formulario WhatsApp: ${updated.title}`,
          { is_active: updated.is_active },
          'whatsapp_forms',
          updated.id
        ).catch(() => {});
        res.json({
          success: true,
          data: { ...updated, public_url: getPublicFormUrl(updated.slug) },
        });
      } catch (err: any) {
        res.status(400).json({ success: false, error: err?.message || 'Error actualizando formulario.' });
      }
    }
  );

  // 4. Eliminar formulario
  app.delete(
    '/api/clients/:clientId/whatsapp-forms/:formId',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId || '').trim();
        const formId = String(req.params.formId || '').trim();
        const deleted = await deleteWhatsappForm(clientId, formId);
        if (!deleted) {
          return res.status(404).json({ success: false, error: 'Formulario no encontrado.' });
        }
        await logReqAudit(
          req,
          clientId,
          'DELETE_WHATSAPP_FORM',
          'IA & WhatsApp',
          `Eliminó formulario WhatsApp`,
          {},
          'whatsapp_forms',
          formId
        ).catch(() => {});
        res.json({ success: true });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Error eliminando formulario.' });
      }
    }
  );

  // 5. Publicar como WhatsApp Flow nativo en la WABA del tenant (Opcional)
  app.post(
    '/api/clients/:clientId/whatsapp-forms/:formId/publish-meta-flow',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId || '').trim();
        const formId = String(req.params.formId || '').trim();
        const result = await publishWhatsappFormToMetaFlow(clientId, formId);
        await logReqAudit(
          req,
          clientId,
          'PUBLISH_WHATSAPP_META_FLOW',
          'IA & WhatsApp',
          `Publicó WhatsApp Flow nativo en Meta`,
          result,
          'whatsapp_forms',
          formId
        ).catch(() => {});
        if (!result.success) {
          return res.status(400).json(result);
        }
        res.json(result);
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Error publicando Meta Flow.' });
      }
    }
  );

  // 6. Enviar formulario a un número por WhatsApp desde el ERP (Flow nativo si publicado, si no link móvil)
  app.post(
    '/api/clients/:clientId/whatsapp-forms/:formId/send-whatsapp',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId || '').trim();
        const formId = String(req.params.formId || '').trim();
        const targetPhone = String(req.body?.phone || '').trim();
        const introText = req.body?.introText ? String(req.body.introText) : undefined;
        const result = await sendWhatsappFormToPhone({
          clientId,
          formIdOrSlug: formId,
          targetPhone,
          introText,
        });
        if (!result.success) {
          return res.status(400).json(result);
        }
        res.json(result);
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Error enviando formulario por WhatsApp.' });
      }
    }
  );

  // 7. Listar respuestas de un formulario
  app.get(
    '/api/clients/:clientId/whatsapp-forms/:formId/submissions',
    authenticateToken as any,
    authorizeClientAccess as any,
    async (req: Request, res: Response) => {
      try {
        const clientId = String(req.params.clientId || '').trim();
        const formId = String(req.params.formId || '').trim();
        const form = await getWhatsappFormById(clientId, formId);
        if (!form) {
          return res.status(404).json({ success: false, error: 'Formulario no encontrado.' });
        }
        const submissions = await listFormSubmissions(clientId, formId);
        res.json({ success: true, form, data: submissions });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Error cargando respuestas.' });
      }
    }
  );

  // 8. Micro-página pública móvil (/f/:slug)
  app.get('/f/:slug', async (req: Request, res: Response) => {
    try {
      const slug = String(req.params.slug || '').trim().toLowerCase();
      const form = await getWhatsappFormBySlug(slug);
      if (!form || !form.is_active) {
        return res.status(404).send('Formulario no disponible.');
      }
      const phoneParam = String(req.query.phone || '').trim();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(renderPublicWhatsappFormHtml(form, phoneParam));
    } catch (err: any) {
      res.status(500).send('Error cargando el formulario.');
    }
  });

  // 9. Recepción pública de respuestas (/api/public/f/:slug/submit)
  app.post('/api/public/f/:slug/submit', async (req: Request, res: Response) => {
    try {
      const slug = String(req.params.slug || '').trim().toLowerCase();
      const form = await getWhatsappFormBySlug(slug);
      if (!form || !form.is_active) {
        return res.status(404).json({ success: false, error: 'Este formulario ya no está activo.' });
      }
      const rawAnswers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
      const phone = req.body?.phone ? String(req.body.phone) : undefined;

      for (const field of form.fields_json || []) {
        if (field.required) {
          const val = rawAnswers[field.name];
          const isEmpty =
            val === undefined ||
            val === null ||
            (typeof val === 'string' && !val.trim()) ||
            (Array.isArray(val) && val.length === 0);
          if (isEmpty) {
            return res.status(400).json({
              success: false,
              error: `El campo "${field.label}" es obligatorio.`,
            });
          }
        }
      }

      const { submission, confirmationMessage } = await submitWhatsappFormAnswers({
        form,
        source: 'web_link',
        rawAnswers,
        senderPhone: phone,
      });

      res.json({
        success: true,
        submissionId: submission.id,
        message: confirmationMessage,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Error guardando respuestas.' });
    }
  });
}
