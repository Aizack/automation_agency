import { Express, Request, Response } from 'express';
import { pool } from '../database/postgres';
import { generatePlansV33PdfBuffer } from '../services/plansPdfService';
import { MetaWhatsAppService } from '../services/metaWhatsAppService';
import { normalizePhoneForSchedule } from '../services/scheduledMessageService';
import { cancelPendingSalesNudge, renderPublicDiagnosticoHtml } from '../services/salesNudgeService';

export function registerPublicSalesAndDiagnosticoRoutes(app: Express) {
  // 1. PDF Oficial de Planes Frant ERP v3.3 (enviado por Mario en Paso 5 o descargable directo)
  app.get('/api/public/planes-frant-v33.pdf', (_req: Request, res: Response) => {
    try {
      const pdfBuf = generatePlansV33PdfBuffer();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="Planes_Frant_ERP_v3.3.pdf"');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(pdfBuf);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error generando PDF de planes' });
    }
  });

  // 2. Micro-ruta web corta de diagnóstico (3 campos) para el nudge automático de 5 minutos
  app.get('/diagnostico', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(renderPublicDiagnosticoHtml(req.query.name, req.query.phone));
  });

  // 3. Recepción del formulario corto: guarda lead y dispara respuesta personalizada de Mario por WhatsApp
  app.post('/api/public/diagnostico', async (req: Request, res: Response) => {
    try {
      const name = String(req.body?.name || '').trim().slice(0, 120);
      const rawPhone = String(req.body?.phone || '').trim();
      const businessType = String(req.body?.business_type || '').trim().slice(0, 100);
      const employeesRange = String(req.body?.employees_range || '').trim().slice(0, 60);
      const mainPain = String(req.body?.main_pain || '').trim().slice(0, 500);
      const habeasAccepted = req.body?.habeas_data_accepted === true;

      const phone = normalizePhoneForSchedule(rawPhone);
      if (!name || !phone || !businessType || !mainPain) {
        return res.status(400).json({ success: false, error: 'Por favor completa tu nombre, WhatsApp, rubro y problema principal.' });
      }
      if (!habeasAccepted) {
        return res.status(400).json({ success: false, error: 'Debes autorizar el tratamiento de datos (Ley 1581 / Habeas Data) para continuar.' });
      }

      await cancelPendingSalesNudge('admin', phone);

      await pool.query(
        `INSERT INTO marketing_leads (client_id, customer_name, customer_phone, source_channel, score, stage, notes)
         VALUES ('admin', $1, $2, 'diagnostico_web', 80, 'caliente', $3)`,
        [name, phone, `Rubro: ${businessType} | Equipo: ${employeesRange} | Dolor: ${mainPain}`]
      ).catch(() => {});

      const recommendedPlan =
        employeesRange.includes('Más de 10')
          ? 'Plan Escala ($549.000/mes o $439.200/mes anual)'
          : employeesRange.includes('4 a 10')
            ? 'Plan Crecimiento ($269.000/mes o $215.200/mes anual, con usuarios/empleados ilimitados y contabilidad formal PUC)'
            : 'Plan Esencial ($129.000/mes) o Plan Crecimiento ($269.000/mes si quieres contabilidad PUC y usuarios ilimitados)';

      const baseUrl = String(process.env.PUBLIC_APP_URL || process.env.APP_BASE_URL || 'https://frant.app').replace(/\/$/, '');
      const pdfUrl = `${baseUrl}/api/public/planes-frant-v33.pdf`;

      await MetaWhatsAppService.dispatchTenantMessage('admin', phone, {
        documentUrl: pdfUrl,
        filename: 'Planes_Frant_ERP_v3.3.pdf',
        text: `Gracias por llenar el diagnóstico, ${name}. Te adjunto el brochure oficial de planes Frant ERP v3.3.`,
      });

      const followUpMsg =
        `Listo ${name}, revisé lo que me compartiste de tu negocio (${businessType}, equipo de ${employeesRange}). ` +
        `Para resolver "${mainPain}", la mejor opción para ti es el ${recommendedPlan}.\n\n` +
        `Hoy no te cobran nada; lo pruebas 14 días gratis y si ves que no es para tu negocio, cancelas desde tu cuenta sin tener que llamar a nadie. ` +
        `¿Quieres que te ayude paso a paso por aquí a crear tu tienda ahora mismo?`;

      await MetaWhatsAppService.dispatchTenantMessage('admin', phone, { text: followUpMsg });

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error procesando diagnóstico' });
    }
  });
}
