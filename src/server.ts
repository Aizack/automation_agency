import express, { Request, Response, NextFunction } from 'express';
import 'dotenv/config';
import path from 'path';

import { pool } from './database/postgres';
import { initDatabase } from './database/initDb';
import { validateEnv } from './utils/envValidator';
import { registerShutdownHandlers, restoreSystemState } from './services/shutdownManager';
import { startScheduler } from './services/scheduler';
import { startEscalationService } from './services/escalation';
import { client, whatsappState } from './services/whatsapp';
import { correlationIdMiddleware } from './middlewares/correlationIdMiddleware';
import { errorHandler } from './middlewares/errorHandler';
import { generalApiLimiter } from './middlewares/rateLimiter';
import { COUNTRY_PREFIX_MAP, uploadsDir } from './routes/shared';

import { registerClientsAndAuthRoutes } from './routes/clientsAndAuth.routes';
import { registerInventoryAndPurchasingRoutes } from './routes/inventoryAndPurchasing.routes';
import { registerBillingAndCarteraRoutes } from './routes/billingAndCartera.routes';
import { registerClinicalAndAppointmentsRoutes } from './routes/clinicalAndAppointments.routes';
import { registerHrAndEmployeesRoutes } from './routes/hrAndEmployees.routes';
import { registerCrmMarketingAndAiRoutes } from './routes/crmMarketingAndAi.routes';
import { registerAccountingAndFinanceRoutes } from './routes/accountingAndFinance.routes';
import { registerAccountingPeriodsAndDocsRoutes } from './routes/accountingPeriodsAndDocs.routes';
import { registerAccountingLedgersAndExogenaRoutes } from './routes/accountingLedgersAndExogena.routes';
import { registerRestaurantRoutes } from './routes/restaurant.routes';
import { registerCashShiftsRoutes } from './routes/cashShifts.routes';
import { registerClinicalRecordsAndTicketsRoutes } from './routes/clinicalRecordsAndTickets.routes';
import { registerBranchesAndMetaRoutes } from './routes/branchesAndMeta.routes';
import { registerSupportAiRoutes } from './routes/supportAi.routes';
import { registerBoldRoutes } from './routes/bold.routes';
import { registerPrintAgentRoutes } from './routes/printAgent.routes';
import { registerMarketingRoutes } from './routes/marketing.routes';
import { registerSubscriptionsRoutes } from './routes/subscriptions.routes';
import { registerTutorialRoutes } from './routes/tutorial.routes';
import { registerPublicSalesAndDiagnosticoRoutes } from './routes/publicSalesAndDiagnostico.routes';
import { registerWhatsappFormsRoutes } from './routes/whatsappForms.routes';
import { registerTelegramAndTakeoverRoutes } from './routes/telegramAndTakeover.routes';

export { COUNTRY_PREFIX_MAP };

// Validar variables de entorno y ciclo de vida del proceso
validateEnv();
registerShutdownHandlers();
restoreSystemState();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(
  express.json({
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

// Middlewares globales y seguridad HTTP Zero-Trust (CASA Tier 2 & OWASP ASVS v4.0.3)
app.use(correlationIdMiddleware);
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://apis.google.com https://accounts.google.com https://connect.facebook.net https://graph.facebook.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https: https://*.facebook.com https://*.fbcdn.net",
    "connect-src 'self' https: wss: ws: https://*.facebook.com https://*.fbcdn.net https://graph.facebook.com",
    "frame-src 'self' https://*.facebook.com https://*.fbcdn.net https://web.facebook.com",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com https://*.facebook.com",
  ].join('; ');
  res.setHeader('Content-Security-Policy', cspDirectives);
  next();
});

// Rate Limiting General a la API
app.use('/api', generalApiLimiter);

// Archivos estáticos (media, comprobantes, frontend compilado)
app.use('/media', express.static(path.join(process.cwd(), 'media')));
app.use('/uploads', express.static(uploadsDir));
app.use(
  express.static(path.join(process.cwd(), 'dashboard/dist'), {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      } else if (filePath.endsWith('.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      } else if (filePath.endsWith('.apk') || filePath.endsWith('.exe')) {
        res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
        res.setHeader('Cache-Control', 'no-store');
      }
    },
  })
);

// Verificación Google Search Console
app.get('/google002ba6272563e07c.html', (_req: Request, res: Response) => {
  res.type('text/html').send('google-site-verification: google002ba6272563e07c.html');
});

// ── Registro Modular de Rutas por Dominio (12 módulos) ──
registerClientsAndAuthRoutes(app);
registerInventoryAndPurchasingRoutes(app);
registerBillingAndCarteraRoutes(app);
registerClinicalAndAppointmentsRoutes(app);
registerHrAndEmployeesRoutes(app);
registerCrmMarketingAndAiRoutes(app);
registerAccountingAndFinanceRoutes(app);
registerAccountingPeriodsAndDocsRoutes(app);
registerAccountingLedgersAndExogenaRoutes(app);
registerRestaurantRoutes(app);
registerCashShiftsRoutes(app);
registerClinicalRecordsAndTicketsRoutes(app);
registerBranchesAndMetaRoutes(app);
registerSupportAiRoutes(app);
registerBoldRoutes(app);
registerPrintAgentRoutes(app);
registerMarketingRoutes(app);
registerSubscriptionsRoutes(app);
registerTutorialRoutes(app);
registerPublicSalesAndDiagnosticoRoutes(app);
registerWhatsappFormsRoutes(app);
registerTelegramAndTakeoverRoutes(app);

// Fallback para SPA en React (cualquier ruta no-API sirve index.html)
app.get(/.*/, (req: Request, res: Response, next: NextFunction) => {
  if (!req.path.startsWith('/api')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.sendFile(path.join(process.cwd(), 'dashboard/dist/index.html'));
  } else {
    next();
  }
});

// Global Express Error Handler (siempre al final de las rutas)
app.use(errorHandler);

const PORT = process.env.PORT || 3000;
const BIND_HOST = process.env.BIND_HOST || '127.0.0.1';

export const server = app.listen(Number(PORT), BIND_HOST, () => {
  console.log(`🚀 [Servidor API] Servidor Express activo en http://${BIND_HOST}:${PORT}`);
  console.log(`📊 Endpoints CRUD de Clientes disponibles en: http://localhost:${PORT}/api/clients`);
  console.log(`📈 Estadísticas de Métricas y Costos en: http://localhost:${PORT}/api/metrics`);

  // Asegurar que las columnas e incrementos de BD existan
  (async () => {
    try {
      await initDatabase();
      console.log("[DB Migration] ✅ Inicialización completa de tablas verificada.");

      await pool.query(`ALTER TABLE clients ALTER COLUMN phone_number DROP NOT NULL;`);
      console.log("[DB Migration] ✅ Columna 'phone_number' alterada con éxito (permite NULL).");

      await pool.query(`
        ALTER TABLE products ADD COLUMN IF NOT EXISTS cost_price NUMERIC(10,2) DEFAULT 0.00;
        ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock INT DEFAULT 5;
        ALTER TABLE products ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(100);
        ALTER TABLE products ADD COLUMN IF NOT EXISTS supplier_phone VARCHAR(20);
        ALTER TABLE products ADD COLUMN IF NOT EXISTS brand VARCHAR(100);
        ALTER TABLE products ADD COLUMN IF NOT EXISTS material VARCHAR(100);
        ALTER TABLE products ADD COLUMN IF NOT EXISTS style VARCHAR(100);
        ALTER TABLE products ADD COLUMN IF NOT EXISTS color VARCHAR(100);
        ALTER TABLE products ADD COLUMN IF NOT EXISTS promo_discount NUMERIC(5,2) DEFAULT 0.00;
      `);
      console.log("[DB Migration] ✅ Columnas del inventario (products) alteradas con éxito.");

      // Migraciones de facturación y perfil comercial
      await pool.query(`
        ALTER TABLE clients ADD COLUMN IF NOT EXISTS nit VARCHAR(50);
        ALTER TABLE clients ADD COLUMN IF NOT EXISTS address VARCHAR(255);
        ALTER TABLE clients ADD COLUMN IF NOT EXISTS invoice_footer TEXT;

        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_id UUID;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS crm_customer_id UUID;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) DEFAULT 'contado';
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS installments_count INT DEFAULT 1;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS installment_frequency VARCHAR(50);
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_method VARCHAR(20) DEFAULT 'local';
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(10, 2) DEFAULT 0.00;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_address TEXT;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_date TIMESTAMP;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(20) DEFAULT 'pending';

        ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS birth_date DATE;
        ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS customer_type VARCHAR(20) DEFAULT 'persona';

        ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS product_name VARCHAR(150);
        ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS product_type VARCHAR(50) DEFAULT 'inventory';
        ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS lens_design VARCHAR(100);
        ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS lens_material VARCHAR(100);
        ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS lens_treatment VARCHAR(100);

        CREATE TABLE IF NOT EXISTS invoice_installments (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            invoice_id UUID REFERENCES invoices(id) ON DELETE CASCADE,
            installment_number INT NOT NULL,
            due_date TIMESTAMP NOT NULL,
            amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
            status VARCHAR(20) NOT NULL DEFAULT 'pending',
            paid_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
            paid_at TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS formulas (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            client_id VARCHAR(50) REFERENCES clients(id) ON DELETE CASCADE,
            customer_id UUID REFERENCES crm_customers(id) ON DELETE CASCADE,
            od_sphere VARCHAR(15),
            od_cylinder VARCHAR(15),
            od_axis VARCHAR(15),
            od_addition VARCHAR(15),
            oi_sphere VARCHAR(15),
            oi_cylinder VARCHAR(15),
            oi_axis VARCHAR(15),
            oi_addition VARCHAR(15),
            dp_distance VARCHAR(15),
            height VARCHAR(15),
            notes TEXT,
            created_at TIMESTAMP DEFAULT NOW()
        );

        ALTER TABLE appointments ADD COLUMN IF NOT EXISTS visit_reason VARCHAR(50) DEFAULT 'examen_vista';
        ALTER TABLE appointments ADD COLUMN IF NOT EXISTS visit_reason_details TEXT;
        ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(100) DEFAULT 'Administrador';
        ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS task_type VARCHAR(20) DEFAULT 'tarea';
        ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS target_customer_id UUID REFERENCES crm_customers(id) ON DELETE SET NULL;

        CREATE TABLE IF NOT EXISTS employee_task_updates (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            task_id UUID NOT NULL REFERENCES employee_tasks(id) ON DELETE CASCADE,
            old_status VARCHAR(20),
            new_status VARCHAR(20) NOT NULL,
            report_text TEXT NOT NULL,
            created_by_name VARCHAR(100),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        ALTER TABLE hr_documents ADD COLUMN IF NOT EXISTS return_date DATE;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS employee_code VARCHAR(50);
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS allowed_modules JSONB DEFAULT '[]'::jsonb;

        ALTER TABLE agent_contacts ALTER COLUMN pin TYPE VARCHAR(255);
        ALTER TABLE agent_contacts ALTER COLUMN role TYPE VARCHAR(100);
        ALTER TABLE agent_contacts ALTER COLUMN department TYPE VARCHAR(100);
      `);
      console.log("[DB Migration] ✅ Columnas y tablas de la Fase 4 (Cartera/Logística/Perfil/AgentContacts) inicializadas con éxito.");
      
      // Autorestaurar sesiones de WhatsApp previamente vinculadas en disco
      const { autoRestoreSavedWhatsAppSessions } = require('./services/whatsapp');
      autoRestoreSavedWhatsAppSessions();
    } catch (err: any) {
      console.error("[DB Migration] ⚠️ Error aplicando migraciones de arranque de la Fase 4:", err.message);
    }
  })();

  // Iniciar el programador de cobros y recordatorios estáticos
  startScheduler();

  // Iniciar servicio de escalamiento de agentes en cascada
  startEscalationService(async (to, text) => {
    if (client && whatsappState.status === 'CONNECTED') {
      const target = to.includes('@c.us') ? to : `${to}@c.us`;
      await client.sendMessage(target, text);
    } else {
      console.warn(`[Escalation SMS Fallback] No se pudo enviar mensaje a ${to} (WhatsApp no conectado).`);
    }
  });
});
