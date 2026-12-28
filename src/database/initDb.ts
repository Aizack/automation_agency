import { pool } from './postgres';
import { seedAccountingAccountsForClient } from '../data/pucColombiaSeed';

let initDatabasePromise: Promise<void> | null = null;

export const initDatabase = async () => {
  if (initDatabasePromise) {
    return initDatabasePromise;
  }

  initDatabasePromise = (async () => {
    console.log("[DB Init] 🔄 Inicializando base de datos en PostgreSQL...");

    try {
        // 1. Crear extensión UUID en caso de que no exista
        await pool.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`);
        console.log("[DB Init] ✅ Extensión uuid-ossp lista.");

        // 2. Crear tabla clients (con credenciales de acceso y drive_folder_id)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS clients (
                id VARCHAR(50) PRIMARY KEY,
                name VARCHAR(100) NOT NULL,
                phone_number VARCHAR(20) UNIQUE NOT NULL,
                system_prompt TEXT NOT NULL,
                active_tools TEXT[] DEFAULT ARRAY['consultarInventario','agendarCita','crearPedido'],
                status VARCHAR(20) DEFAULT 'active',
                agent_phone VARCHAR(20),
                drive_folder_id VARCHAR(100),
                username VARCHAR(50) UNIQUE,
                password VARCHAR(100),
                email VARCHAR(100),
                contact_name VARCHAR(100),
                owner_phone VARCHAR(20),
                first_message_notified BOOLEAN DEFAULT FALSE,
                is_activated BOOLEAN DEFAULT FALSE,
                category VARCHAR(50) DEFAULT 'optica',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        
        // Garantizar que comercios creados tengan herramientas básicas de ventas/citas/pedidos activas
        await pool.query(`
            ALTER TABLE clients ALTER COLUMN active_tools SET DEFAULT ARRAY['consultarInventario','agendarCita','crearPedido'];
            UPDATE clients
            SET active_tools = ARRAY['consultarInventario','agendarCita','crearPedido']
            WHERE id != 'admin'
              AND (active_tools IS NULL OR cardinality(active_tools) = 0);
        `);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS agent_phone VARCHAR(20);`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS drive_folder_id VARCHAR(100);`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS username VARCHAR(50) UNIQUE;`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS password VARCHAR(100);`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS email VARCHAR(100);`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS gmail_account_email VARCHAR(150);`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS gmail_refresh_token TEXT;`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS gmail_connected_at TIMESTAMP;`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS email_channel VARCHAR(50) DEFAULT 'system';`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS contact_name VARCHAR(100);`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS owner_phone VARCHAR(20);`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS first_message_notified BOOLEAN DEFAULT FALSE;`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS is_activated BOOLEAN DEFAULT FALSE;`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS category VARCHAR(50) DEFAULT 'optica';`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS person_type VARCHAR(30) DEFAULT 'persona_juridica';`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS country VARCHAR(100) DEFAULT 'Colombia';`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS country_code VARCHAR(10) DEFAULT '57';`);
        await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS timezone VARCHAR(100) DEFAULT 'America/Bogota';`);
        console.log("[DB Init] ✅ Tabla 'clients' creada y alterada con columnas de Login, agent_phone, drive_folder_id, owner_phone, first_message_notified, is_activated, category, person_type, country, country_code y timezone.");

        // 2.1 Crear tabla users (usuarios de plataforma) y user_client_roles (acceso multi-tenant)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS users (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                username VARCHAR(100) NOT NULL UNIQUE,
                password_hash VARCHAR(255),
                full_name VARCHAR(150),
                email VARCHAR(150),
                phone VARCHAR(30),
                country VARCHAR(100) DEFAULT 'Colombia',
                country_code VARCHAR(10) DEFAULT '57',
                is_global_admin BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(30);`);
        await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS country VARCHAR(100) DEFAULT 'Colombia';`);
        await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS country_code VARCHAR(10) DEFAULT '57';`);
        await pool.query(`
            CREATE TABLE IF NOT EXISTS user_client_roles (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                role VARCHAR(50) NOT NULL DEFAULT 'viewer',
                permissions_json JSONB DEFAULT '{"modules": []}'::jsonb,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, client_id, role)
            );
        `);

        await pool.query(`
            INSERT INTO users (username, password_hash, full_name, email, is_global_admin)
            SELECT c.username, c.password, c.name, c.email, (c.username = 'admin')
            FROM clients c
            WHERE c.username IS NOT NULL
            ON CONFLICT (username) DO NOTHING
        `);

        await pool.query(`
            INSERT INTO user_client_roles (user_id, client_id, role, permissions_json)
            SELECT u.id, c.id, 'admin_tenant', '{"modules":["inventory","billing","crm","calendar","employees","hr","deliveries","whatsapp_bot"]}'::jsonb
            FROM clients c
            INNER JOIN users u ON u.username = c.username
            WHERE c.username IS NOT NULL
            ON CONFLICT (user_id, client_id, role) DO NOTHING
        `);
        console.log("[DB Init] ✅ Tablas 'users' y 'user_client_roles' creadas y sincronizadas con clientes existentes.");

        // 3. Crear tabla interactions (Métricas)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS interactions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                sender_phone VARCHAR(20) NOT NULL,
                message_text TEXT NOT NULL,
                response_text TEXT NOT NULL,
                tokens_input INT DEFAULT 0,
                tokens_output INT DEFAULT 0,
                api_cost NUMERIC(10, 6) DEFAULT 0.000000,
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("[DB Init] ✅ Tabla 'interactions' creada o ya existente.");

        // 4. Crear tabla takeover_sessions (Traspaso Humano)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS takeover_sessions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                customer_phone VARCHAR(20) NOT NULL,
                status VARCHAR(20) DEFAULT 'active', -- 'active' (IA pausada), 'closed' (IA activa)
                current_agent_phone VARCHAR(20),
                escalation_index INT DEFAULT 0,
                assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                interacted_with_agent BOOLEAN DEFAULT FALSE,
                customer_name VARCHAR(100) DEFAULT 'Cliente',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("[DB Init] ✅ Tabla 'takeover_sessions' creada o ya existente.");

        // 4.1 Crear tabla agent_contacts (Lista jerárquica de asesores)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS agent_contacts (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                phone VARCHAR(20) NOT NULL,
                priority INT NOT NULL,
                status VARCHAR(20) DEFAULT 'online', -- 'online', 'offline'
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(client_id, phone)
            );
        `);
        // Ejecutar alter table por si la columna department no existe
        await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS department VARCHAR(100) DEFAULT 'recepcion';`);
        await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT FALSE;`);
        await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS role VARCHAR(100) DEFAULT 'agent';`);
        await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS pin VARCHAR(255) DEFAULT '1234';`);
        await pool.query(`ALTER TABLE agent_contacts ALTER COLUMN pin TYPE VARCHAR(255);`);
        await pool.query(`ALTER TABLE agent_contacts ALTER COLUMN role TYPE VARCHAR(100);`);
        await pool.query(`ALTER TABLE agent_contacts ALTER COLUMN department TYPE VARCHAR(100);`);
        await pool.query(`ALTER TABLE takeover_sessions ADD COLUMN IF NOT EXISTS department VARCHAR(50) DEFAULT 'recepcion';`);
        console.log("[DB Init] ✅ Tabla 'agent_contacts' creada o ya existente, alterada con columnas department, is_verified, role y pin ampliadas. Tabla 'takeover_sessions' alterada con department.");

        // 4.2 Crear tabla products (Inventario)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS products (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                sku VARCHAR(50),
                description TEXT,
                price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
                stock INT NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("[DB Init] ✅ Tabla 'products' creada o ya existente.");

        // 4.3 Tabla de Facturas (Cobro de Cartera / Factura Electrónica)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS invoices (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                invoice_number VARCHAR(50) NOT NULL,
                customer_name VARCHAR(100) NOT NULL,
                customer_phone VARCHAR(20) NOT NULL,
                customer_document_type VARCHAR(10) DEFAULT 'CC',
                customer_document_number VARCHAR(30) NOT NULL,
                customer_email VARCHAR(100) NOT NULL,
                customer_address VARCHAR(200),
                total_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
                status VARCHAR(20) NOT NULL DEFAULT 'pending',
                due_date TIMESTAMP NOT NULL,
                reminder_sent BOOLEAN DEFAULT FALSE,
                overdue_sent BOOLEAN DEFAULT FALSE,
                payment_method VARCHAR(50) DEFAULT 'contado',
                installments_count INT DEFAULT 1,
                installment_frequency VARCHAR(50),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(client_id, invoice_number)
            );
        `);
        console.log("[DB Init] ✅ Tabla 'invoices' creada o ya existente.");

        // 4.4 Detalle de Factura
        await pool.query(`
            CREATE TABLE IF NOT EXISTS invoice_items (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
                product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
                quantity INT NOT NULL DEFAULT 1,
                price NUMERIC(10, 2) NOT NULL
            );
        `);
        console.log("[DB Init] ✅ Tabla 'invoice_items' creada o ya existente.");

        // 4.4.1 Historial de Envíos de Correo Electrónico para Facturas
        await pool.query(`
            CREATE TABLE IF NOT EXISTS invoice_email_logs (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(255) NOT NULL,
                invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
                recipient_email VARCHAR(255) NOT NULL,
                sender_email VARCHAR(255),
                channel VARCHAR(50) DEFAULT 'gmail',
                subject VARCHAR(500),
                status VARCHAR(50) DEFAULT 'sent',
                message_id VARCHAR(255),
                error_message TEXT,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_invoice_email_logs_invoice_id ON invoice_email_logs(invoice_id);
            CREATE INDEX IF NOT EXISTS idx_invoice_email_logs_client_id ON invoice_email_logs(client_id);
        `);
        console.log("[DB Init] ✅ Tabla 'invoice_email_logs' creada o ya existente.");

        // 4.5 Tabla de Cotizaciones Comerciales
        await pool.query(`
            CREATE TABLE IF NOT EXISTS quotes (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                quote_number VARCHAR(50) NOT NULL,
                customer_name VARCHAR(150) NOT NULL,
                customer_phone VARCHAR(50),
                customer_email VARCHAR(150),
                customer_document VARCHAR(50),
                items JSONB NOT NULL DEFAULT '[]'::jsonb,
                subtotal NUMERIC(12,2) NOT NULL DEFAULT 0.00,
                discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
                tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
                total_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
                status VARCHAR(30) NOT NULL DEFAULT 'pending',
                valid_until DATE,
                notes TEXT,
                seller_name VARCHAR(100),
                converted_invoice_id UUID,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(client_id, quote_number)
            );
            CREATE INDEX IF NOT EXISTS idx_quotes_client_status ON quotes(client_id, status);
        `);
        console.log("[DB Init] ✅ Tabla 'quotes' (Cotizaciones Comerciales) creada.");

        // 5. Crear tabla appointments (Agenda de citas interna)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS appointments (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                customer_phone VARCHAR(20) NOT NULL,
                customer_name VARCHAR(100) NOT NULL,
                customer_document_number VARCHAR(30),
                crm_customer_id UUID REFERENCES crm_customers(id) ON DELETE SET NULL,
                appointment_date TIMESTAMP WITHOUT TIME ZONE NOT NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
                visit_reason VARCHAR(50) DEFAULT 'examen_vista',
                visit_reason_details TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("[DB Init] ✅ Tabla 'appointments' creada o ya existente.");

        await pool.query(`
            CREATE TABLE IF NOT EXISTS appointment_settings (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                slot_duration_minutes INT NOT NULL DEFAULT 30,
                opening_time TIME NOT NULL DEFAULT '08:00:00',
                closing_time TIME NOT NULL DEFAULT '18:00:00',
                working_days INT[] NOT NULL DEFAULT ARRAY[1,2,3,4,5],
                time_zone VARCHAR(50) DEFAULT 'America/Bogota',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(client_id)
            );
        `);
        console.log("[DB Init] ✅ Tabla 'appointment_settings' creada o ya existente.");

        await pool.query(`
            CREATE TABLE IF NOT EXISTS appointment_schedule_blocks (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                block_type VARCHAR(20) NOT NULL CHECK (block_type IN ('day', 'slot')),
                target_date DATE,
                day_of_week INT CHECK (day_of_week BETWEEN 0 AND 6),
                start_time TIME,
                end_time TIME,
                reason TEXT NOT NULL DEFAULT 'Bloqueado por administración',
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                created_by VARCHAR(100) DEFAULT 'admin',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                CHECK (
                    (block_type = 'day' AND target_date IS NOT NULL AND start_time IS NULL AND end_time IS NULL)
                    OR
                    (block_type = 'slot' AND target_date IS NOT NULL AND start_time IS NOT NULL AND end_time IS NOT NULL)
                    OR
                    (block_type = 'slot' AND target_date IS NULL AND day_of_week IS NOT NULL AND start_time IS NOT NULL AND end_time IS NOT NULL)
                )
            );
        `);
        console.log("[DB Init] ✅ Tabla 'appointment_schedule_blocks' creada o ya existente.");

        await pool.query(`
            ALTER TABLE appointments
              ALTER COLUMN status SET DEFAULT 'scheduled';
        `);

        await pool.query(`
            UPDATE appointments
            SET status = 'scheduled'
            WHERE status IS NULL OR status NOT IN ('scheduled', 'confirmed', 'completed', 'cancelled', 'no_show');
        `);

        await pool.query(`
            ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_status_check;
            ALTER TABLE appointments
              ADD CONSTRAINT appointments_status_check
              CHECK (status IN ('scheduled', 'confirmed', 'completed', 'cancelled', 'no_show'));
        `);

        await pool.query(`
            ALTER TABLE appointments ADD COLUMN IF NOT EXISTS customer_document_number VARCHAR(30);
            ALTER TABLE appointments ADD COLUMN IF NOT EXISTS crm_customer_id UUID REFERENCES crm_customers(id) ON DELETE SET NULL;
            ALTER TABLE appointments ADD COLUMN IF NOT EXISTS visit_reason VARCHAR(50) DEFAULT 'examen_vista';
            ALTER TABLE appointments ADD COLUMN IF NOT EXISTS visit_reason_details TEXT;
        `);

        await pool.query(`
            INSERT INTO appointment_settings (client_id, slot_duration_minutes, opening_time, closing_time, working_days)
            SELECT id, 30, '08:00:00', '18:00:00', ARRAY[1,2,3,4,5]
            FROM clients
            ON CONFLICT (client_id) DO NOTHING;
        `);

        // 5.1 Crear tabla system_alerts (Alertas y Logs de Estado)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS system_alerts (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                alert_key VARCHAR(50) NOT NULL,
                severity VARCHAR(20) NOT NULL,
                message TEXT NOT NULL,
                status VARCHAR(20) DEFAULT 'active', -- 'active', 'resolved'
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                resolved_at TIMESTAMP,
                resolved_by VARCHAR(100),
                resolution_notes TEXT,
                snooze_until TIMESTAMP,
                reopen_count INT DEFAULT 0,
                severity_level INT DEFAULT 1
            );
        `);
        console.log("[DB Init] ✅ Tabla 'system_alerts' creada o ya existente.");

        // Agregar columnas si no existen
        await pool.query(`ALTER TABLE system_alerts ADD COLUMN IF NOT EXISTS resolved_by VARCHAR(100);`);
        await pool.query(`ALTER TABLE system_alerts ADD COLUMN IF NOT EXISTS resolution_notes TEXT;`);
        await pool.query(`ALTER TABLE system_alerts ADD COLUMN IF NOT EXISTS snooze_until TIMESTAMP;`);
        await pool.query(`ALTER TABLE system_alerts ADD COLUMN IF NOT EXISTS reopen_count INT DEFAULT 0;`);
        await pool.query(`ALTER TABLE system_alerts ADD COLUMN IF NOT EXISTS severity_level INT DEFAULT 1;`);
        console.log("[DB Init] ✅ Columnas añadidas a 'system_alerts'.");

        // 5.2 Modificar y crear tablas de la Fase 2 (Empleados, Turnos, CRM, OTP, etc.)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS business_departments (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(50) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("[DB Init] ✅ Tabla 'business_departments' creada o ya existente.");

        await pool.query(`
            CREATE TABLE IF NOT EXISTS employee_roles (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(client_id, name)
            );
        `);
        console.log("[DB Init] ✅ Tabla 'employee_roles' creada o ya existente.");

        await pool.query(`
            CREATE TABLE IF NOT EXISTS employees (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                last_name VARCHAR(100) DEFAULT '',
                phone VARCHAR(20) NOT NULL,
                role VARCHAR(100) DEFAULT 'agent', -- 'admin', 'agent'
                department_id UUID REFERENCES business_departments(id) ON DELETE SET NULL,
                pin VARCHAR(255) DEFAULT '1234',
                allowed_modules JSONB DEFAULT '[]'::jsonb,
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("[DB Init] ✅ Tabla 'employees' creada o ya existente.");

        await pool.query(`ALTER TABLE employees ALTER COLUMN role TYPE VARCHAR(100);`);
        await pool.query(`ALTER TABLE employees ALTER COLUMN pin TYPE VARCHAR(255);`);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS shift_logs (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                clock_in TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                clock_out TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("[DB Init] ✅ Tabla 'shift_logs' creada o ya existente.");

        await pool.query(`
            CREATE TABLE IF NOT EXISTS crm_customers (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                last_name VARCHAR(100) DEFAULT '',
                document_type VARCHAR(10) DEFAULT 'CC',
                document_number VARCHAR(30) NOT NULL,
                phone VARCHAR(20) NOT NULL,
                email VARCHAR(100),
                address VARCHAR(200),
                lens_prescription TEXT,
                last_interaction_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(client_id, document_number)
            );
        `);
        console.log("[DB Init] ✅ Tabla 'crm_customers' creada o ya existente.");

        await pool.query(`
            CREATE TABLE IF NOT EXISTS phone_verifications (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                phone VARCHAR(20) NOT NULL,
                code VARCHAR(6) NOT NULL,
                expires_at TIMESTAMP NOT NULL,
                verified BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("[DB Init] ✅ Tabla 'phone_verifications' creada o ya existente.");

        // Modificaciones incrementales
        await pool.query(`
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS logo_url TEXT;
        `);
        await pool.query(`
            ALTER TABLE system_alerts ADD COLUMN IF NOT EXISTS client_id VARCHAR(50) REFERENCES clients(id) ON DELETE CASCADE;
        `);
        console.log("[DB Init] ✅ Columnas logo_url y client_id alteradas.");

        // FASE 3: Modificaciones incrementales y nuevas tablas
        console.log("[DB Init] 🔄 Inicializando tablas de la Fase 3...");

        // 1. Alterar tabla clients (enabled_modules & custom_dropdown_options JSONB)
        await pool.query(`
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS enabled_modules JSONB DEFAULT '{"inventory": true, "billing": true, "crm": true, "calendar": true, "employees": true, "hr": true, "deliveries": true, "whatsapp_bot": true}'::jsonb;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS custom_dropdown_options JSONB DEFAULT '{}'::jsonb;
        `);

        // 2. Alterar tabla employees (salarial, supervisor, foto, funciones, etc.)
        await pool.query(`
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS photo_url TEXT;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS is_supervisor BOOLEAN DEFAULT FALSE;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS work_duties TEXT;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS basic_salary NUMERIC(12,2) DEFAULT 0.00;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS allowances NUMERIC(12,2) DEFAULT 0.00;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS arl_class VARCHAR(10) DEFAULT 'I';
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS last_name VARCHAR(100) DEFAULT '';
        `);

        // 3. Alterar tabla shift_logs (lunch + horas extras + cierre automático) y horario semanal en employees
        await pool.query(`
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS work_schedule JSONB DEFAULT NULL;
            ALTER TABLE shift_logs ADD COLUMN IF NOT EXISTS lunch_start TIMESTAMP;
            ALTER TABLE shift_logs ADD COLUMN IF NOT EXISTS lunch_end TIMESTAMP;
            ALTER TABLE shift_logs ADD COLUMN IF NOT EXISTS is_overtime BOOLEAN DEFAULT FALSE;
            ALTER TABLE shift_logs ADD COLUMN IF NOT EXISTS overtime_reason TEXT;
            ALTER TABLE shift_logs ADD COLUMN IF NOT EXISTS overtime_status VARCHAR(30) DEFAULT 'approved';
            ALTER TABLE shift_logs ADD COLUMN IF NOT EXISTS auto_closed BOOLEAN DEFAULT FALSE;
        `);

        // 4. Crear tabla de Campañas / Visitas de Calle & Sitio (field_visits)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS field_visits (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
                name VARCHAR(150) NOT NULL,
                campaign_type VARCHAR(50) DEFAULT 'sitio',
                agreement_terms TEXT,
                department VARCHAR(100) NOT NULL DEFAULT 'Cundinamarca',
                municipio VARCHAR(100) NOT NULL DEFAULT 'Bogotá',
                barrio VARCHAR(100),
                point_of_sale VARCHAR(150) NOT NULL DEFAULT 'Principal',
                address VARCHAR(250) NOT NULL,
                latitude DOUBLE PRECISION,
                longitude DOUBLE PRECISION,
                contact_name VARCHAR(100) NOT NULL,
                secondary_contacts JSONB DEFAULT '[]',
                proof_photo_url TEXT,
                visit_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                status VARCHAR(20) DEFAULT 'programada',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // 5. Alterar crm_customers (vendedor asignado, interacciones de seguimiento y link a campaña)
        await pool.query(`
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS assigned_seller_id UUID REFERENCES employees(id) ON DELETE SET NULL;
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS next_interaction_date DATE;
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS suggested_action TEXT;
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS ia_suggested_message TEXT;
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES field_visits(id) ON DELETE SET NULL;
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS marketing_unsubscribed BOOLEAN DEFAULT FALSE;
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS last_name VARCHAR(100) DEFAULT '';
        `);

        // 6. Alterar invoices y productos (link campaña, costos, alarmas)
        await pool.query(`
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES field_visits(id) ON DELETE SET NULL;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS cost_price NUMERIC(10,2) DEFAULT 0.00;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock INT DEFAULT 5;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(100);
            ALTER TABLE products ADD COLUMN IF NOT EXISTS supplier_phone VARCHAR(20);
            ALTER TABLE products ADD COLUMN IF NOT EXISTS brand VARCHAR(100);
            ALTER TABLE products ADD COLUMN IF NOT EXISTS material VARCHAR(100);
            ALTER TABLE products ADD COLUMN IF NOT EXISTS style VARCHAR(100);
            ALTER TABLE products ADD COLUMN IF NOT EXISTS color VARCHAR(100);
            ALTER TABLE products ADD COLUMN IF NOT EXISTS promo_discount NUMERIC(5,2) DEFAULT 0.00;
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS cost_price NUMERIC(10,2) DEFAULT 0.00;
            ALTER TABLE appointments ADD COLUMN IF NOT EXISTS customer_document_number VARCHAR(30);
            ALTER TABLE appointments ADD COLUMN IF NOT EXISTS crm_customer_id UUID REFERENCES crm_customers(id) ON DELETE SET NULL;
            ALTER TABLE appointments ADD COLUMN IF NOT EXISTS visit_reason VARCHAR(50) DEFAULT 'examen_vista';
            ALTER TABLE appointments ADD COLUMN IF NOT EXISTS visit_reason_details TEXT;
        `);

        // 7. Crear tabla de Metas Mensuales (sales_goals)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS sales_goals (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                department_id UUID REFERENCES business_departments(id) ON DELETE CASCADE,
                employee_id UUID REFERENCES employees(id) ON DELETE CASCADE,
                target_amount NUMERIC(12,2) NOT NULL,
                current_amount NUMERIC(12,2) DEFAULT 0.00,
                month_year VARCHAR(7) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // 8. Crear tabla de Tareas del Personal (employee_tasks)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS employee_tasks (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                supervisor_id UUID REFERENCES employees(id) ON DELETE SET NULL,
                title VARCHAR(200) NOT NULL,
                description TEXT,
                due_date TIMESTAMP,
                status VARCHAR(20) DEFAULT 'pendiente',
                created_by_name VARCHAR(100) DEFAULT 'Administrador',
                task_type VARCHAR(20) DEFAULT 'tarea',
                target_customer_id UUID REFERENCES crm_customers(id) ON DELETE SET NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(100) DEFAULT 'Administrador';
            ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS task_type VARCHAR(20) DEFAULT 'tarea';
            ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS target_customer_id UUID REFERENCES crm_customers(id) ON DELETE SET NULL;
        `);

        // 8b. Crear tabla de Reportes/Actualizaciones de Tareas (employee_task_updates)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS employee_task_updates (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                task_id UUID NOT NULL REFERENCES employee_tasks(id) ON DELETE CASCADE,
                old_status VARCHAR(20),
                new_status VARCHAR(20) NOT NULL,
                report_text TEXT NOT NULL,
                created_by_name VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // 9. Crear tabla de Documentos de RRHH (hr_documents)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_documents (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                doc_type VARCHAR(50) NOT NULL,
                status VARCHAR(20) DEFAULT 'approved',
                file_url TEXT,
                notes TEXT,
                start_date DATE,
                end_date DATE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // 10. Crear tabla de Envíos / Domicilios (deliveries)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS deliveries (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                delivery_guy_id UUID REFERENCES employees(id) ON DELETE SET NULL,
                invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
                recipient_name VARCHAR(100) NOT NULL,
                recipient_phone VARCHAR(20) NOT NULL,
                address VARCHAR(250) NOT NULL,
                latitude DOUBLE PRECISION,
                longitude DOUBLE PRECISION,
                route_order INT DEFAULT 0,
                status VARCHAR(20) DEFAULT 'pendiente',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // 11. Crear tabla de Auditoría de Empleados (employee_activity_logs)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS employee_activity_logs (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
                action VARCHAR(100) NOT NULL,
                details TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // 12. Crear tablas de Campañas de Marketing y Difusiones
        await pool.query(`
            CREATE TABLE IF NOT EXISTS marketing_campaigns (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                base_message TEXT NOT NULL,
                target_segment VARCHAR(50) NOT NULL,
                status VARCHAR(20) DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        await pool.query(`
            CREATE TABLE IF NOT EXISTS marketing_logs (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                campaign_id UUID NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
                customer_phone VARCHAR(20) NOT NULL,
                status VARCHAR(20) DEFAULT 'sent',
                sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // 13. Crear tabla de Mensajes del Chat Corporativo
        await pool.query(`
            CREATE TABLE IF NOT EXISTS corporate_chat_messages (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
                sender_name VARCHAR(100) NOT NULL,
                message_text TEXT NOT NULL,
                channel VARCHAR(50) DEFAULT 'general',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        console.log("[DB Init] ✅ Tablas y alteraciones de la Fase 3 completadas con éxito.");

        // 6. Crear tabla vector_store (pgvector para el RAG)
        await pool.query(`CREATE EXTENSION IF NOT EXISTS vector;`);
        console.log("[DB Init] ✅ Extensión vector (pgvector) lista.");

        // Eliminar tabla anterior para limpiar dimensiones antiguas de 768
        await pool.query(`DROP TABLE IF EXISTS vector_store CASCADE;`);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS vector_store (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                content TEXT NOT NULL,
                embedding vector(3072) NOT NULL,
                metadata JSONB,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("[DB Init] ✅ Tabla 'vector_store' (pgvector 3072 dimensiones) creada.");

        // 7. Semillar/Insertar Clientes Iniciales (Seed Data)
        const clientsToSeed = [
            {
                id: "client_001",
                name: "Clínica Dental Sonrisas",
                phone_number: "1234567890",
                system_prompt: "Eres el asistente virtual de Clínica Sonrisas. Tu objetivo es agendar citas médicas con empatía y revisar horarios.",
                active_tools: ["agendarCita", "consultarHorarios"],
                agent_phone: "573001112222", // Número del dentista humano
                category: "optica"
            },
            {
                id: "client_002",
                name: "Pizzería Napoli",
                phone_number: "0987654321",
                system_prompt: "Eres el asistente de Pizzería Napoli. Debes tomar pedidos, confirmar la dirección de envío y calcular el costo.",
                active_tools: ["crearPedido", "consultarMenu"],
                agent_phone: "573003334444", // Número del pizzero humano
                category: "restaurante"
            }
        ];

        for (const client of clientsToSeed) {
            await pool.query(`
                INSERT INTO clients (id, name, phone_number, system_prompt, active_tools, status, agent_phone, category)
                VALUES ($1, $2, $3, $4, $5, 'active', $6, $7)
                ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    phone_number = EXCLUDED.phone_number,
                    system_prompt = EXCLUDED.system_prompt,
                    active_tools = EXCLUDED.active_tools,
                    agent_phone = EXCLUDED.agent_phone,
                    category = EXCLUDED.category;
            `, [client.id, client.name, client.phone_number, client.system_prompt, client.active_tools, client.agent_phone, client.category]);
        }

        console.log("[DB Init] ✅ Datos iniciales de clientes semillados correctamente.");

        // --- MIGRACIONES FASE 4: FACTURACIÓN COMPLETA, CARTERA Y LOGÍSTICA ---
        console.log("[DB Init] 🔄 Inicializando tablas y columnas de la Fase 4...");
        
        await pool.query(`
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS nit VARCHAR(50);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS address VARCHAR(255);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS invoice_footer TEXT;
        `);

        await pool.query(`
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_method VARCHAR(20) DEFAULT 'local';
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(10, 2) DEFAULT 0.00;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_address TEXT;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_date TIMESTAMP;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(20) DEFAULT 'pending';
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS delivery_notes TEXT;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS reschedule_notes TEXT;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS seller_employee_id UUID;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS employee_id UUID;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS seller_name VARCHAR(150);
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by_user_id UUID;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by_user_name VARCHAR(150);

            ALTER TABLE invoices ALTER COLUMN customer_email DROP NOT NULL;
            ALTER TABLE invoices ALTER COLUMN customer_phone DROP NOT NULL;
            ALTER TABLE invoices ALTER COLUMN customer_document_number DROP NOT NULL;

            ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_created_by_user_id_fkey;
            ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_paid_by_user_id_fkey;
            ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_seller_employee_id_fkey;
            ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_employee_id_fkey;

            CREATE TABLE IF NOT EXISTS employee_targets (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL,
                employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                month_year VARCHAR(7) NOT NULL,
                target_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(employee_id, month_year)
            );

            CREATE TABLE IF NOT EXISTS employee_commissions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL,
                employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                month_year VARCHAR(7) NOT NULL,
                sale_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
                commission_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        await pool.query(`
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS birth_date DATE;
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS customer_type VARCHAR(20) DEFAULT 'persona';
        `);

        const safeAlterQueries = [
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS parent_client_id VARCHAR(50);`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS branch_name VARCHAR(150);`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS is_main_branch BOOLEAN DEFAULT true;`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS has_custom_tax_id BOOLEAN DEFAULT false;`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS legal_name VARCHAR(200);`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS custom_tax_id VARCHAR(50);`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS phone VARCHAR(50);`,
            `ALTER TABLE clients ALTER COLUMN phone_number DROP NOT NULL;`,
            `ALTER TABLE clients ALTER COLUMN system_prompt DROP NOT NULL;`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS allowed_branches JSONB DEFAULT '[]'::jsonb;`,
            `ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS slug VARCHAR(100);`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS web_catalog_enabled BOOLEAN DEFAULT true;`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS primary_color VARCHAR(20) DEFAULT '#2563eb';`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS banner_url TEXT;`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS catalog_description TEXT;`,
            `ALTER TABLE products ADD COLUMN IF NOT EXISTS is_visible_web BOOLEAN DEFAULT true;`,
            `ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS is_visible_web BOOLEAN DEFAULT true;`,
            `ALTER TABLE products ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT false;`,
            `ALTER TABLE products ADD COLUMN IF NOT EXISTS gallery_images JSONB DEFAULT '[]'::jsonb;`,
            `ALTER TABLE products ADD COLUMN IF NOT EXISTS slug VARCHAR(150);`,
            `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS order_source VARCHAR(30) DEFAULT 'dashboard';`,
            `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS branch_id VARCHAR(50);`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_phone_number_id VARCHAR(100);`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_waba_id VARCHAR(100);`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_wa_token TEXT;`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_app_id VARCHAR(100);`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN DEFAULT FALSE;`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS mfa_methods JSONB DEFAULT '[]'::jsonb;`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS mfa_totp_secret VARCHAR(255);`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS mfa_grace_period_until TIMESTAMP DEFAULT (CURRENT_TIMESTAMP + INTERVAL '14 days');`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS backup_codes JSONB DEFAULT '[]'::jsonb;`,
            `ALTER TABLE clients ADD COLUMN IF NOT EXISTS google_id VARCHAR(100);`,

            `ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN DEFAULT FALSE;`,
            `ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_methods JSONB DEFAULT '[]'::jsonb;`,
            `ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_totp_secret VARCHAR(255);`,
            `ALTER TABLE users ADD COLUMN IF NOT EXISTS backup_codes JSONB DEFAULT '[]'::jsonb;`,
            `ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id VARCHAR(100);`,

            `ALTER TABLE employees ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);`,
            `ALTER TABLE employees ADD COLUMN IF NOT EXISTS allowed_modules JSONB DEFAULT '[]'::jsonb;`,
            `ALTER TABLE employees ADD COLUMN IF NOT EXISTS department VARCHAR(100);`,
            `ALTER TABLE employees ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN DEFAULT FALSE;`,
            `ALTER TABLE employees ADD COLUMN IF NOT EXISTS mfa_methods JSONB DEFAULT '[]'::jsonb;`,
            `ALTER TABLE employees ADD COLUMN IF NOT EXISTS mfa_totp_secret VARCHAR(255);`,
            `ALTER TABLE employees ADD COLUMN IF NOT EXISTS backup_codes JSONB DEFAULT '[]'::jsonb;`,

            `CREATE TABLE IF NOT EXISTS trusted_devices (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL,
                user_id VARCHAR(100) NOT NULL,
                device_token VARCHAR(255) NOT NULL UNIQUE,
                user_agent TEXT,
                expires_at TIMESTAMP NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );`,
            `CREATE INDEX IF NOT EXISTS idx_trusted_devices_token ON trusted_devices(device_token);`,

            `CREATE TABLE IF NOT EXISTS invoice_annulments (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
                annulled_by_user_id VARCHAR(100),
                annulled_by_name VARCHAR(150),
                reason TEXT NOT NULL,
                restocked_inventory BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );`,
            `CREATE INDEX IF NOT EXISTS idx_invoice_annulments_client ON invoice_annulments(client_id);`
        ];

        for (const q of safeAlterQueries) {
            try {
                await pool.query(q);
            } catch (err: any) {}
        }

        // Sincronizar credenciales de Meta Cloud API para la tienda principal (admin / Diaz Lab)
        try {
            await pool.query(`
                UPDATE clients
                SET meta_phone_number_id = COALESCE(meta_phone_number_id, '1325606987308762'),
                    meta_waba_id = COALESCE(meta_waba_id, '1415552803364935'),
                    meta_wa_token = COALESCE(meta_wa_token, 'EAAVzPHiUbzkBSo16d1EoBBta7HHnw8gO5ZAlv25tzhZAhdf7gydQM5EUHruHotZCZB9D8ae8V7Le2RE9ZCSmZCDYlKrpl2F7R79ZCSoZCn0SKqBOWo0mKgUZAYR4lA9XHwgGy3s2J1QGGpUZCtDTs59lBghYqbmlYpAFZBEHZBl4bWZC3NAMGS61PoSIR2Q9h1jj8rscYa7XryvKVPrOaRoPcxnqQJZBZCO71AXYHm4RxPsXgYeCS2LmrPwQm3hLZCINsAzLWkHnnjiLCQIGFdkemoWwZAoZBdXEonPUutGFBXusEZD'),
                    phone_number = COALESCE(phone_number, '573332792837'),
                    phone = COALESCE(phone, '573332792837')
                WHERE id = 'admin';
            `);
        } catch (err: any) {}

        try {
            await pool.query(`
                UPDATE products p
                SET category_id = pc.id
                FROM product_categories pc
                WHERE p.client_id = pc.client_id
                  AND p.category_id IS NULL
                  AND (
                    LOWER(p.name) LIKE CONCAT('%', LOWER(pc.name), '%')
                    OR (LOWER(pc.name) LIKE '%montura%' AND LOWER(p.name) LIKE '%montura%')
                    OR (LOWER(pc.name) LIKE '%lente%' AND LOWER(p.name) LIKE '%lente%')
                    OR (LOWER(pc.name) LIKE '%estuche%' AND LOWER(p.name) LIKE '%estuche%')
                    OR (LOWER(pc.name) LIKE '%examen%' AND LOWER(p.name) LIKE '%examen%')
                  )
            `);
        } catch (err: any) {}

        await pool.query(`

            CREATE TABLE IF NOT EXISTS employee_branch_transfers (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                from_client_id VARCHAR(50) REFERENCES clients(id),
                to_client_id VARCHAR(50) REFERENCES clients(id),
                transferred_by_user_name VARCHAR(150) NOT NULL,
                reason TEXT,
                transferred_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS inventory_transfers (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                transfer_code VARCHAR(50) NOT NULL UNIQUE,
                from_client_id VARCHAR(50) NOT NULL REFERENCES clients(id),
                to_client_id VARCHAR(50) NOT NULL REFERENCES clients(id),
                product_id UUID NOT NULL REFERENCES products(id),
                product_name VARCHAR(200) NOT NULL,
                quantity NUMERIC(12,2) NOT NULL,
                status VARCHAR(30) DEFAULT 'completed',
                notes TEXT,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
            );

            ALTER TABLE products ADD COLUMN IF NOT EXISTS has_variants BOOLEAN DEFAULT false;

            CREATE TABLE IF NOT EXISTS product_variants (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
                client_id VARCHAR(50) REFERENCES clients(id) ON DELETE CASCADE,
                variant_name VARCHAR(100) NOT NULL,
                color_hex VARCHAR(30),
                sku VARCHAR(100),
                price NUMERIC(10,2),
                cost_price NUMERIC(10,2) DEFAULT 0.00,
                stock INT NOT NULL DEFAULT 0,
                min_stock INT NOT NULL DEFAULT 2,
                image_url TEXT,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
            );

            ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS client_id VARCHAR(50) REFERENCES clients(id) ON DELETE CASCADE;
            ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS color_hex VARCHAR(30);
            ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS price NUMERIC(10,2);
            ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS cost_price NUMERIC(10,2) DEFAULT 0.00;
            ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS formula VARCHAR(100);
            CREATE SEQUENCE IF NOT EXISTS product_sku_seq START WITH 10000001;

            UPDATE product_variants pv 
            SET client_id = p.client_id 
            FROM products p 
            WHERE pv.product_id = p.id AND (pv.client_id IS NULL OR pv.client_id = '');
        `);

        await pool.query(`
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL;
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS variant_name VARCHAR(100);
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS product_name VARCHAR(150);
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS product_type VARCHAR(50) DEFAULT 'inventory';
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS lens_design VARCHAR(100);
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS lens_material VARCHAR(100);
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS lens_treatment VARCHAR(100);
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS invoice_installments (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                invoice_id UUID REFERENCES invoices(id) ON DELETE CASCADE,
                installment_number INT NOT NULL,
                due_date TIMESTAMP NOT NULL,
                amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
                status VARCHAR(20) NOT NULL DEFAULT 'pending',
                paid_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
                paid_at TIMESTAMP,
                payment_method VARCHAR(50) DEFAULT NULL
            );

            ALTER TABLE invoice_installments ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) DEFAULT NULL;
            ALTER TABLE invoice_installments ADD COLUMN IF NOT EXISTS bank_account_id UUID;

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
        `);

        // ----------------- FASE 5: Proveedores, Categorías y Compras -----------------
        console.log("[DB Init] 🔄 Inicializando tablas de la Fase 5 (Proveedores y Compras)...");
        await pool.query(`
            CREATE TABLE IF NOT EXISTS product_categories (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(client_id, name)
            );

            CREATE TABLE IF NOT EXISTS suppliers (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                phone VARCHAR(20),
                email VARCHAR(100),
                address VARCHAR(200),
                contact_name VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS supplier_categories (
                supplier_id UUID REFERENCES suppliers(id) ON DELETE CASCADE,
                category_id UUID REFERENCES product_categories(id) ON DELETE CASCADE,
                PRIMARY KEY(supplier_id, category_id)
            );

            CREATE TABLE IF NOT EXISTS purchase_orders (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
                order_number VARCHAR(50) NOT NULL,
                status VARCHAR(30) DEFAULT 'pendiente',
                total_amount NUMERIC(12, 2) DEFAULT 0.00,
                delivery_method VARCHAR(50) DEFAULT 'envio_tienda',
                carrier_name VARCHAR(100),
                tracking_number VARCHAR(100),
                shipping_cost NUMERIC(10, 2) DEFAULT 0.00,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                received_at TIMESTAMP,
                UNIQUE(client_id, order_number)
            );

            CREATE TABLE IF NOT EXISTS purchase_order_items (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                purchase_order_id UUID REFERENCES purchase_orders(id) ON DELETE CASCADE,
                product_id UUID REFERENCES products(id) ON DELETE SET NULL,
                quantity INT NOT NULL,
                cost_price NUMERIC(10, 2) NOT NULL,
                is_new_product BOOLEAN DEFAULT FALSE,
                new_product_data JSONB,
                received_quantity INT,
                item_status VARCHAR(30) DEFAULT 'pendiente'
            );

            ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS is_new_product BOOLEAN DEFAULT FALSE;
            ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS new_product_data JSONB;
            ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS received_quantity INT;
            ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS item_status VARCHAR(30) DEFAULT 'pendiente';
            ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS dispute_notes TEXT;
        `);
        await pool.query(`
            ALTER TABLE products ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES product_categories(id) ON DELETE SET NULL;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS attributes JSONB DEFAULT '{}'::jsonb;
        `);
        console.log("[DB Init] ✅ Tablas y alteraciones de la Fase 5 completadas con éxito.");

        // --- MIGRACIONES DE LA FASE DE LABS & NÓMINA ---
        console.log("[DB Init] 🔄 Inicializando tablas y columnas de Laboratorios, Nómina y Anticipos...");

        // A. Corrección de restricción en invoice_items (Bug D)
        await pool.query(`
            ALTER TABLE invoice_items ALTER COLUMN product_id DROP NOT NULL;
        `);

        // B. Alteraciones de proveedores y empleados
        await pool.query(`
            ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS is_laboratory BOOLEAN DEFAULT FALSE;
            
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS hire_date DATE;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS base_salary NUMERIC(10, 2) DEFAULT 0.00;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS payment_type VARCHAR(20) DEFAULT 'fixed_monthly';
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS pay_period VARCHAR(20) DEFAULT 'mensual';
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS cutoff_day_1 INT DEFAULT 15;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS cutoff_day_2 INT DEFAULT 30;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS pay_day_1 INT DEFAULT 15;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS pay_day_2 INT DEFAULT 30;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS vacation_days_accumulated NUMERIC(5, 2) DEFAULT 0.00;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS hourly_rate NUMERIC(10, 2) DEFAULT 0.00;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS transport_allowance NUMERIC(12, 2) DEFAULT 0.00;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS employment_status VARCHAR(20) DEFAULT 'vinculado';
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS activity_status VARCHAR(20) DEFAULT 'activo';
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20) DEFAULT 'cash';
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_name VARCHAR(50);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_account_number VARCHAR(100);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS contract_type VARCHAR(50) DEFAULT 'indefinido';
            ALTER TABLE hr_documents ADD COLUMN IF NOT EXISTS admin_notes TEXT;
        `);

        // C. Crear tabla lab_jobs
        await pool.query(`
            CREATE TABLE IF NOT EXISTS lab_jobs (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                customer_id UUID NOT NULL REFERENCES crm_customers(id) ON DELETE CASCADE,
                formula_id UUID REFERENCES formulas(id) ON DELETE SET NULL,
                supplier_id UUID REFERENCES suppliers(id) ON DELETE CASCADE,
                invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
                product_name VARCHAR(150),
                lens_design VARCHAR(100),
                lens_material VARCHAR(100),
                lens_treatment VARCHAR(100),
                job_value NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
                status VARCHAR(20) NOT NULL DEFAULT 'pending',
                notes TEXT,
                sent_at TIMESTAMP,
                received_at TIMESTAMP,
                delivered_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // D. Crear tabla employee_advances
        await pool.query(`
            CREATE TABLE IF NOT EXISTS employee_advances (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
                requested_date DATE NOT NULL,
                status VARCHAR(20) DEFAULT 'pending',
                notes TEXT,
                admin_notes TEXT,
                payment_method VARCHAR(20) DEFAULT 'cash',
                bank_name VARCHAR(50),
                confirmed_by_admin BOOLEAN DEFAULT FALSE,
                confirmed_by_employee BOOLEAN DEFAULT FALSE,
                delivered_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("[DB Init] ✅ Tablas y alteraciones de Laboratorios, Nómina y Anticipos completadas con éxito.");
        console.log("[DB Init] ✅ Tablas y columnas de la Fase 4 creadas o verificadas con éxito.");

        // ── FASE 5: Arquitectura multi-tenant, identidad y trazabilidad de stock ──
        await pool.query(`
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS slug VARCHAR(100) UNIQUE;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS banner_url TEXT;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL;
            ALTER TABLE employees ALTER COLUMN pin TYPE VARCHAR(255);
            ALTER TABLE products ADD COLUMN IF NOT EXISTS reserved_stock INT DEFAULT 0;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS committed_stock INT DEFAULT 0;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS available_modifiers JSONB DEFAULT '[]';
            ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS stock_movements (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
                movement_type VARCHAR(30) NOT NULL,
                quantity INT NOT NULL,
                previous_stock INT NOT NULL DEFAULT 0,
                new_stock INT NOT NULL DEFAULT 0,
                reference_id UUID,
                reference_type VARCHAR(50),
                notes TEXT,
                created_by VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_stock_movements_client ON stock_movements(client_id);
            CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id);
        `);

        // ── FASE 6: Módulo Contable, Cuentas Bancarias del Negocio y Métodos de Pago ──
        await pool.query(`
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS transfer_bank VARCHAR(100);
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS transfer_destination_account VARCHAR(200);
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_receipt_url TEXT;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by_user_id UUID;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by_user_name VARCHAR(100);
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_by_user_id UUID;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_by_user_name VARCHAR(100);
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS seller_employee_id UUID;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS cufe VARCHAR(100);
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS qr_code_url TEXT;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS electronic_status VARCHAR(30) DEFAULT 'draft';
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_breakdown JSONB;
            
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS plan_tier VARCHAR(20) DEFAULT 'basic';
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS electronic_invoices_limit INT DEFAULT 10;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS electronic_invoices_used INT DEFAULT 0;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS fe_provider VARCHAR(30) DEFAULT 'factus';
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS fe_credentials JSONB DEFAULT '{}'::jsonb;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS fe_settings JSONB DEFAULT '{}'::jsonb;

            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fe_provider_used VARCHAR(30);
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS external_invoice_id VARCHAR(100);
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS external_pdf_url TEXT;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS external_xml_url TEXT;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS subscription_plans (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                description TEXT,
                price NUMERIC(10, 2) NOT NULL,
                billing_cycle VARCHAR(20) DEFAULT 'monthly',
                features JSONB,
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_subscription_plans_client ON subscription_plans(client_id);

            CREATE TABLE IF NOT EXISTS business_bank_accounts (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                bank_name VARCHAR(100) NOT NULL,
                account_type VARCHAR(50) NOT NULL DEFAULT 'ahorros',
                account_number VARCHAR(100) NOT NULL,
                account_holder VARCHAR(150),
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_business_bank_accounts_client ON business_bank_accounts(client_id);
        `);

        // Reparación e inicialización secuencial automática de Códigos de Empleados (EMP-001, EMP-002, etc.)
        await pool.query(`
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS employee_code VARCHAR(50);
            
            WITH numbered_employees AS (
                SELECT id, client_id, ROW_NUMBER() OVER (PARTITION BY client_id ORDER BY created_at ASC, id ASC) as seq
                FROM employees
            )
            UPDATE employees e
            SET employee_code = 'EMP-' || LPAD(ne.seq::text, 3, '0')
            FROM numbered_employees ne
            WHERE e.id = ne.id AND (e.employee_code IS NULL OR e.employee_code = '' OR e.employee_code = 'EMP-004');
        `);

        // Tabla de Trazabilidad y Bitácora de Auditoría del Sistema
        await pool.query(`
            CREATE TABLE IF NOT EXISTS system_audit_logs (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                user_id UUID REFERENCES users(id) ON DELETE SET NULL,
                user_name VARCHAR(100) NOT NULL DEFAULT 'Sistema / IA',
                user_email VARCHAR(100),
                user_role VARCHAR(50) DEFAULT 'operador',
                action VARCHAR(100) NOT NULL,
                module VARCHAR(50) NOT NULL,
                entity_type VARCHAR(50),
                entity_id VARCHAR(100),
                description TEXT NOT NULL,
                details JSONB,
                ip_address VARCHAR(45),
                user_agent TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            ALTER TABLE system_audit_logs ADD COLUMN IF NOT EXISTS entity_type VARCHAR(50);
            ALTER TABLE system_audit_logs ADD COLUMN IF NOT EXISTS entity_id VARCHAR(100);
            ALTER TABLE system_audit_logs DROP CONSTRAINT IF EXISTS system_audit_logs_user_id_fkey;
            CREATE INDEX IF NOT EXISTS idx_audit_logs_client ON system_audit_logs(client_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON system_audit_logs(user_id);
            CREATE INDEX IF NOT EXISTS idx_audit_logs_module ON system_audit_logs(module);
            CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON system_audit_logs(client_id, entity_type, entity_id, created_at DESC);
        `);

        console.log("[DB Init] ✅ Módulo de Trazabilidad Global y Bitácora de Auditoría inicializado.");

        // ----------------- FASE RESTAURANTES & GASTRONOMÍA -----------------
        console.log("[DB Init] 🔄 Inicializando tablas del Módulo de Restaurantes & Gastronomía...");

        await pool.query(`
            CREATE TABLE IF NOT EXISTS restaurant_tables (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                table_number VARCHAR(20) NOT NULL,
                zone VARCHAR(50) DEFAULT 'Salon Principal',
                capacity INT DEFAULT 4,
                status VARCHAR(20) DEFAULT 'free',
                assigned_waiter_id UUID REFERENCES employees(id) ON DELETE SET NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(client_id, table_number, zone)
            );

            CREATE TABLE IF NOT EXISTS product_recipes (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
                raw_product_id UUID,
                quantity_required NUMERIC(10,4) NOT NULL DEFAULT 1.0000,
                unit_of_measure VARCHAR(30) DEFAULT 'unidad',
                preparation_instructions TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            ALTER TABLE product_recipes DROP CONSTRAINT IF EXISTS product_recipes_raw_product_id_fkey;

            CREATE TABLE IF NOT EXISTS kitchen_orders (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                table_id UUID REFERENCES restaurant_tables(id) ON DELETE SET NULL,
                invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
                waiter_id UUID REFERENCES employees(id) ON DELETE SET NULL,
                order_number VARCHAR(50) NOT NULL,
                station VARCHAR(30) NOT NULL DEFAULT 'kitchen',
                status VARCHAR(20) NOT NULL DEFAULT 'pending',
                items JSONB NOT NULL DEFAULT '[]'::jsonb,
                notes TEXT,
                prep_start_time TIMESTAMP,
                ready_time TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_kitchen_orders_client ON kitchen_orders(client_id, status);

            CREATE TABLE IF NOT EXISTS raw_materials (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(255) NOT NULL,
                category VARCHAR(100) DEFAULT 'General',
                purchase_unit VARCHAR(50) NOT NULL DEFAULT 'kg',
                purchase_unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                conversion_factor_to_consumption NUMERIC(12,4) NOT NULL DEFAULT 1000.0000,
                consumption_unit VARCHAR(30) NOT NULL DEFAULT 'g',
                stock_in_consumption_units NUMERIC(14,4) NOT NULL DEFAULT 0.0000,
                min_stock_alert NUMERIC(14,4) DEFAULT 1000.0000,
                expiration_date DATE,
                batch_number VARCHAR(100),
                is_casual_purchase BOOLEAN DEFAULT FALSE,
                supplier_name VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            ALTER TABLE raw_materials ADD COLUMN IF NOT EXISTS expiration_date DATE;
            ALTER TABLE raw_materials ADD COLUMN IF NOT EXISTS batch_number VARCHAR(100);
            ALTER TABLE raw_materials ADD COLUMN IF NOT EXISTS is_casual_purchase BOOLEAN DEFAULT FALSE;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS product_type VARCHAR(50) DEFAULT 'product';
            CREATE INDEX IF NOT EXISTS idx_raw_materials_client ON raw_materials(client_id);

            CREATE TABLE IF NOT EXISTS business_assets (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(255) NOT NULL,
                asset_type VARCHAR(50) DEFAULT 'equipo',
                asset_value NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                useful_life_months INT NOT NULL DEFAULT 60,
                purchase_date DATE DEFAULT CURRENT_DATE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS business_liabilities (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                creditor_name VARCHAR(255) NOT NULL,
                liability_type VARCHAR(50) DEFAULT 'bancario',
                total_debt NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                monthly_payment NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                interest_rate_annual NUMERIC(5,2) DEFAULT 0.00,
                remaining_months INT DEFAULT 12,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS cash_shifts (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                employee_out_id UUID REFERENCES employees(id) ON DELETE SET NULL,
                employee_out_name VARCHAR(100),
                employee_in_id UUID REFERENCES employees(id) ON DELETE SET NULL,
                employee_in_name VARCHAR(100),
                start_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                end_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                initial_cash NUMERIC(12,2) DEFAULT 0.00,
                total_cash_sales NUMERIC(12,2) DEFAULT 0.00,
                total_card_sales NUMERIC(12,2) DEFAULT 0.00,
                total_transfer_sales NUMERIC(12,2) DEFAULT 0.00,
                total_sales NUMERIC(12,2) DEFAULT 0.00,
                reported_cash_in_drawer NUMERIC(12,2) DEFAULT 0.00,
                cash_difference NUMERIC(12,2) DEFAULT 0.00,
                status VARCHAR(30) DEFAULT 'pending_confirmation',
                notes TEXT,
                client_timestamp TIMESTAMP,
                server_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                clock_drift_seconds INT DEFAULT 0,
                confirmed_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS client_timestamp TIMESTAMP;
            ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS server_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
            ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS clock_drift_seconds INT DEFAULT 0;
            ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS opened_by_name VARCHAR(100);
            ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS closed_by_name VARCHAR(100);
            ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS cash_expenses NUMERIC(12,2) DEFAULT 0.00;
            ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS expected_cash NUMERIC(12,2) DEFAULT 0.00;
            ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS shift_date DATE DEFAULT CURRENT_DATE;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS professional_license VARCHAR(50);

            CREATE TABLE IF NOT EXISTS patient_clinical_records (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                customer_id UUID REFERENCES crm_customers(id) ON DELETE SET NULL,
                customer_name VARCHAR(150) NOT NULL,
                customer_document VARCHAR(50),
                customer_phone VARCHAR(50),
                consultation_reason TEXT,
                medical_antecedents TEXT,
                ocular_antecedents TEXT,
                has_strabismus BOOLEAN DEFAULT FALSE,
                strabismus_notes TEXT,
                has_pterygium BOOLEAN DEFAULT FALSE,
                pterygium_notes TEXT,
                has_cataract BOOLEAN DEFAULT FALSE,
                cataract_notes TEXT,
                surgeries_antecedents TEXT,
                allergies_antecedents TEXT,
                systemic_antecedents TEXT,
                family_antecedents TEXT,
                previous_rx_od VARCHAR(100),
                previous_rx_oi VARCHAR(100),
                visual_acuity_od VARCHAR(50),
                visual_acuity_oi VARCHAR(50),
                refraction_od VARCHAR(100),
                refraction_oi VARCHAR(100),
                retinoscopy_od VARCHAR(100),
                retinoscopy_oi VARCHAR(100),
                subjective_od VARCHAR(100),
                subjective_oi VARCHAR(100),
                tonometry_od VARCHAR(50),
                tonometry_oi VARCHAR(50),
                biomicroscopy_notes TEXT,
                pupillary_reflexes TEXT,
                ophthalmoscopy_notes TEXT,
                diagnosis TEXT,
                cie10_code VARCHAR(20),
                treatment_plan TEXT,
                optometrist_name VARCHAR(100),
                professional_license VARCHAR(50),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS has_strabismus BOOLEAN DEFAULT FALSE;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS strabismus_notes TEXT;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS has_pterygium BOOLEAN DEFAULT FALSE;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS pterygium_notes TEXT;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS has_cataract BOOLEAN DEFAULT FALSE;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS cataract_notes TEXT;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS surgeries_antecedents TEXT;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS allergies_antecedents TEXT;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS systemic_antecedents TEXT;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS family_antecedents TEXT;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS previous_rx_od VARCHAR(100);
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS previous_rx_oi VARCHAR(100);
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS retinoscopy_od VARCHAR(100);
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS retinoscopy_oi VARCHAR(100);
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS subjective_od VARCHAR(100);
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS subjective_oi VARCHAR(100);
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS biomicroscopy_notes TEXT;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS pupillary_reflexes TEXT;
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS cie10_code VARCHAR(20);
            ALTER TABLE patient_clinical_records ADD COLUMN IF NOT EXISTS professional_license VARCHAR(50);

            CREATE TABLE IF NOT EXISTS monthly_fixed_expenses (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                concept VARCHAR(150) NOT NULL,
                category VARCHAR(50) DEFAULT 'operativo',
                expense_type VARCHAR(20) DEFAULT 'fijo',
                expense_date DATE DEFAULT CURRENT_DATE,
                amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                period_month_year VARCHAR(7),
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS expense_type VARCHAR(20) DEFAULT 'fijo';
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS expense_date DATE DEFAULT CURRENT_DATE;

            CREATE TABLE IF NOT EXISTS enterprise_initial_investment (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                category VARCHAR(50) NOT NULL,
                concept VARCHAR(150) NOT NULL,
                amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS enterprise_loans (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                bank_name VARCHAR(150) NOT NULL,
                loan_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                monthly_interest_rate NUMERIC(5,2) NOT NULL DEFAULT 1.50,
                term_months INT NOT NULL DEFAULT 36,
                monthly_installment_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                start_date DATE DEFAULT CURRENT_DATE,
                is_active BOOLEAN DEFAULT TRUE,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS support_tickets (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                ticket_code VARCHAR(30) UNIQUE NOT NULL,
                created_by_user_name VARCHAR(150) NOT NULL,
                title VARCHAR(255) NOT NULL,
                description TEXT NOT NULL,
                category VARCHAR(50) DEFAULT 'general',
                status VARCHAR(30) DEFAULT 'open',
                ai_diagnosis TEXT,
                ai_action_taken TEXT,
                stack_trace TEXT,
                context_meta JSONB DEFAULT '{}'::jsonb,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS context_meta JSONB DEFAULT '{}'::jsonb;

            -- Tabla de Comisiones de Vendedores (Cruzadas con Metas)
            CREATE TABLE IF NOT EXISTS employee_commissions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
                sale_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
                commission_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
                commission_pct NUMERIC(5,2) DEFAULT 0.00,
                month_year VARCHAR(7) NOT NULL,
                status VARCHAR(20) DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            -- Tabla de Sesiones Activas por Usuario (Sesión Única por Dispositivo)
            CREATE TABLE IF NOT EXISTS active_user_sessions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                user_type VARCHAR(20) NOT NULL, -- 'client', 'user', 'employee'
                user_id VARCHAR(100) NOT NULL,
                client_id VARCHAR(50) NOT NULL,
                session_id UUID NOT NULL,
                ip_address VARCHAR(45),
                user_agent TEXT,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT unique_user_active_session UNIQUE (user_type, user_id)
            );

            -- Optimizaciones de IA: Horarios de atención, Ubicación Maps y Caché Semántica
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS business_hours TEXT DEFAULT 'Lunes a Sábado de 8:00 a.m. a 6:00 p.m.';
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS google_maps_url TEXT;

            ALTER TABLE interactions ALTER COLUMN sender_phone TYPE VARCHAR(100);
            ALTER TABLE takeover_sessions ALTER COLUMN customer_phone TYPE VARCHAR(100);
            ALTER TABLE crm_customers ALTER COLUMN phone TYPE VARCHAR(100);

            CREATE TABLE IF NOT EXISTS semantic_cache (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                query_text TEXT NOT NULL,
                query_embedding vector(768) NOT NULL,
                response_text TEXT NOT NULL,
                hit_count INT DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_semantic_cache_client ON semantic_cache(client_id);

            -- Plantillas de Preguntas Frecuentes Auto-generadas por IA Ancladas por Tenant (client_id)
            CREATE TABLE IF NOT EXISTS client_faq_templates (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                intent_title VARCHAR(150) NOT NULL,
                sample_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
                response_text TEXT NOT NULL,
                embedding vector(768),
                keywords TEXT[] DEFAULT '{}',
                hit_count INT DEFAULT 0,
                estimated_savings_usd NUMERIC(10, 6) DEFAULT 0.000000,
                frequency_detected INT DEFAULT 1,
                is_active BOOLEAN DEFAULT TRUE,
                is_auto_promoted BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_faq_templates_client ON client_faq_templates(client_id);
            CREATE INDEX IF NOT EXISTS idx_faq_templates_active ON client_faq_templates(client_id, is_active);

            -- Módulo Soporte Operativo IA In-App (Tool-Gated + Aprobación Gerencial)
            CREATE TABLE IF NOT EXISTS ai_change_requests (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(100) NOT NULL,
                requested_by_id VARCHAR(120),
                requested_by_name VARCHAR(150) NOT NULL,
                requested_by_role VARCHAR(60),
                action_type VARCHAR(50) NOT NULL,
                entity_type VARCHAR(40) NOT NULL DEFAULT 'invoice',
                entity_id VARCHAR(120) NOT NULL,
                invoice_number VARCHAR(60),
                customer_name VARCHAR(200),
                summary TEXT NOT NULL,
                reason TEXT NOT NULL,
                before_snapshot JSONB NOT NULL,
                proposed_changes JSONB NOT NULL,
                risk_flags JSONB DEFAULT '[]'::jsonb,
                status VARCHAR(30) NOT NULL DEFAULT 'pending',
                reviewed_by_id VARCHAR(120),
                reviewed_by_name VARCHAR(150),
                review_notes TEXT,
                reviewed_at TIMESTAMP,
                applied_result JSONB,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_ai_change_requests_client_status
                ON ai_change_requests(client_id, status, created_at DESC);

            CREATE TABLE IF NOT EXISTS ai_support_messages (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(100) NOT NULL,
                user_id VARCHAR(120) NOT NULL,
                user_name VARCHAR(150),
                role VARCHAR(20) NOT NULL,
                content TEXT NOT NULL,
                created_request_ids JSONB DEFAULT '[]'::jsonb,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_ai_support_messages_user
                ON ai_support_messages(client_id, user_id, created_at DESC);

            CREATE TABLE IF NOT EXISTS media_transcription_usage (
                client_id VARCHAR(100) NOT NULL,
                period CHAR(7) NOT NULL,
                audio_count INT NOT NULL DEFAULT 0,
                input_tokens BIGINT NOT NULL DEFAULT 0,
                updated_at TIMESTAMP DEFAULT NOW(),
                PRIMARY KEY (client_id, period)
            );

            ALTER TABLE clients ADD COLUMN IF NOT EXISTS bold_identity_key_enc TEXT;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS bold_secret_key_enc TEXT;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS bold_enabled BOOLEAN DEFAULT FALSE;

            CREATE TABLE IF NOT EXISTS bold_payment_links (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(100) NOT NULL,
                bold_link_id VARCHAR(120) UNIQUE NOT NULL,
                payment_url TEXT NOT NULL,
                target_type VARCHAR(30) NOT NULL DEFAULT 'custom',
                invoice_id UUID,
                installment_id UUID,
                reference_code VARCHAR(120),
                amount NUMERIC(14, 2) NOT NULL,
                currency VARCHAR(10) NOT NULL DEFAULT 'COP',
                description TEXT,
                status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
                bold_transaction_id VARCHAR(120),
                payment_method_used VARCHAR(60),
                webhook_payload JSONB,
                paid_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_bold_links_client_status
                ON bold_payment_links(client_id, status, created_at DESC);

            -- =================================================================
            -- MÓDULO 14: CEREBRO DE MARKETING, META SOCIAL GRAPH & CAPI
            -- =================================================================
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_pixel_id VARCHAR(100);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_ad_account_id VARCHAR(100);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_business_id VARCHAR(100);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_social_user_token_enc TEXT;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_page_id VARCHAR(100);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_page_name VARCHAR(150);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_page_token_enc TEXT;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_ig_user_id VARCHAR(100);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_ig_username VARCHAR(120);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_social_scopes TEXT;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS meta_social_connected_at TIMESTAMP;

            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS opt_in_granted BOOLEAN DEFAULT TRUE;
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS opt_in_source VARCHAR(80);
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS last_ctwa_clid TEXT;
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS last_ad_source_id VARCHAR(120);
            ALTER TABLE crm_customers ADD COLUMN IF NOT EXISTS last_ad_headline TEXT;

            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS marketing_campaign_id UUID;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS ctwa_clid TEXT;

            CREATE TABLE IF NOT EXISTS marketing_brain_sessions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                title VARCHAR(180) NOT NULL DEFAULT 'Sesión de Marketing',
                brand_vertical VARCHAR(60) DEFAULT 'optica',
                macro_objective VARCHAR(30) NOT NULL DEFAULT 'sales',
                sku_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
                budget_cop NUMERIC(14, 2) NOT NULL DEFAULT 0,
                logistics_cost_cop NUMERIC(14, 2) NOT NULL DEFAULT 0,
                break_even_units INT NOT NULL DEFAULT 0,
                target_units_2x INT NOT NULL DEFAULT 0,
                linked_sales_goal_id UUID REFERENCES sales_goals(id) ON DELETE SET NULL,
                viability_status VARCHAR(30) NOT NULL DEFAULT 'viable',
                viability_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
                status VARCHAR(30) NOT NULL DEFAULT 'draft',
                ai_mode VARCHAR(30) NOT NULL DEFAULT 'api',
                total_tokens_used INT NOT NULL DEFAULT 0,
                estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_mkt_brain_sessions_client
                ON marketing_brain_sessions(client_id, created_at DESC);

            CREATE TABLE IF NOT EXISTS marketing_campaign_nodes (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                session_id UUID NOT NULL REFERENCES marketing_brain_sessions(id) ON DELETE CASCADE,
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                node_key VARCHAR(40) NOT NULL,
                parent_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
                status VARCHAR(30) NOT NULL DEFAULT 'pending',
                model_used VARCHAR(80),
                tokens_in INT NOT NULL DEFAULT 0,
                tokens_out INT NOT NULL DEFAULT 0,
                input_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
                output_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                policy_warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(session_id, node_key)
            );
            CREATE INDEX IF NOT EXISTS idx_mkt_nodes_session
                ON marketing_campaign_nodes(session_id, node_key);

            CREATE TABLE IF NOT EXISTS marketing_creative_assets (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                session_id UUID REFERENCES marketing_brain_sessions(id) ON DELETE SET NULL,
                title VARCHAR(180) NOT NULL,
                format VARCHAR(30) NOT NULL DEFAULT 'reel',
                angle VARCHAR(40) NOT NULL DEFAULT 'oferta',
                product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
                slides_json JSONB NOT NULL DEFAULT '[]'::jsonb,
                hook_text TEXT,
                primary_text TEXT,
                headline VARCHAR(120),
                description_text VARCHAR(120),
                media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
                remotion_spec JSONB NOT NULL DEFAULT '{}'::jsonb,
                channel VARCHAR(40) NOT NULL DEFAULT 'instagram_fb',
                scheduled_for TIMESTAMP,
                meta_post_id VARCHAR(120),
                meta_ig_media_id VARCHAR(120),
                wa_template_name VARCHAR(120),
                policy_status VARCHAR(30) NOT NULL DEFAULT 'approved',
                policy_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
                status VARCHAR(30) NOT NULL DEFAULT 'draft',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_mkt_assets_client
                ON marketing_creative_assets(client_id, created_at DESC);

            CREATE TABLE IF NOT EXISTS marketing_leads (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                crm_customer_id UUID REFERENCES crm_customers(id) ON DELETE SET NULL,
                session_id UUID REFERENCES marketing_brain_sessions(id) ON DELETE SET NULL,
                customer_name VARCHAR(150),
                customer_phone VARCHAR(30),
                source_channel VARCHAR(50) NOT NULL DEFAULT 'whatsapp_ctwa',
                ctwa_clid TEXT,
                ad_source_id VARCHAR(120),
                ad_headline TEXT,
                leadgen_id VARCHAR(120),
                catalog_order_id UUID,
                score INT NOT NULL DEFAULT 30,
                stage VARCHAR(30) NOT NULL DEFAULT 'tibio',
                ai_signals JSONB NOT NULL DEFAULT '{}'::jsonb,
                capi_status VARCHAR(30) NOT NULL DEFAULT 'pending',
                capi_event_name VARCHAR(60),
                capi_last_response JSONB,
                capi_sent_at TIMESTAMP,
                revenue_cop NUMERIC(14, 2) NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_mkt_leads_client_stage
                ON marketing_leads(client_id, stage, created_at DESC);

            CREATE TABLE IF NOT EXISTS marketing_ad_spy_items (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                network VARCHAR(40) NOT NULL DEFAULT 'meta_co',
                query_term VARCHAR(150),
                ad_copy TEXT NOT NULL,
                ad_url TEXT,
                advertiser_name VARCHAR(150),
                ai_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
                safe_adaptation JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_mkt_adspy_client
                ON marketing_ad_spy_items(client_id, created_at DESC);
        `);

        // ── SUSCRIPCIONES SAAS, PASARELAS, TOPES IA Y DUAL BAG DIAN (FE/DS vs CUNE) ──
        await pool.query(`
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS is_billing_exempt BOOLEAN DEFAULT FALSE;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS billing_exempt_reason VARCHAR(120);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS fiscal_mode VARCHAR(30) DEFAULT 'disabled';
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS has_dian_included BOOLEAN DEFAULT TRUE;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS dian_annual_docs_limit INT DEFAULT 0;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS dian_annual_docs_used INT DEFAULT 0;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS dian_bag_start_at TIMESTAMP;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS dian_bag_expires_at TIMESTAMP;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_dian_status VARCHAR(30) DEFAULT 'disabled';
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_test_set_id VARCHAR(100);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_numbering_range_id VARCHAR(50);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_docs_limit INT DEFAULT 0;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_docs_used INT DEFAULT 0;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_bag_start_at TIMESTAMP;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_bag_expires_at TIMESTAMP;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS fe_credentials_enc TEXT;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS last_nightly_summary_date VARCHAR(20);
            ALTER TABLE appointments ADD COLUMN IF NOT EXISTS reminder_sent BOOLEAN DEFAULT FALSE;

            CREATE TABLE IF NOT EXISTS saas_plans (
                id VARCHAR(30) PRIMARY KEY,
                display_name VARCHAR(80) NOT NULL,
                price_with_dian_cop NUMERIC(14, 2) NOT NULL DEFAULT 0,
                price_without_dian_cop NUMERIC(14, 2),
                annual_price_cop NUMERIC(14, 2),
                startup_90d_price_cop NUMERIC(14, 2),
                annual_fe_ds_limit INT NOT NULL DEFAULT 0,
                annual_cune_limit INT NOT NULL DEFAULT 0,
                monthly_ai_turns_limit INT NOT NULL DEFAULT 500,
                monthly_audio_limit INT NOT NULL DEFAULT 100,
                max_branches INT NOT NULL DEFAULT 1,
                max_operational_users INT,
                max_app_employees INT,
                features_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS tenant_subscriptions (
                client_id VARCHAR(50) PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
                plan_tier VARCHAR(30) NOT NULL DEFAULT 'esencial',
                billing_rail VARCHAR(20) NOT NULL DEFAULT 'manual',
                billing_cycle VARCHAR(20) NOT NULL DEFAULT 'monthly',
                has_dian BOOLEAN NOT NULL DEFAULT TRUE,
                is_billing_exempt BOOLEAN NOT NULL DEFAULT FALSE,
                status VARCHAR(30) NOT NULL DEFAULT 'active',
                gateway_provider VARCHAR(30),
                trial_started_at TIMESTAMP,
                trial_ends_at TIMESTAMP,
                trial_notice_sent BOOLEAN DEFAULT FALSE,
                current_period_start TIMESTAMP,
                current_period_end TIMESTAMP,
                cycles_paid_year INT NOT NULL DEFAULT 0,
                startup_90d_paid BOOLEAN NOT NULL DEFAULT FALSE,
                month_12_free_applied BOOLEAN NOT NULL DEFAULT FALSE,
                grace_started_at TIMESTAMP,
                dunning_stage INT NOT NULL DEFAULT 0,
                last_dunning_at TIMESTAMP,
                dunning_day20_sent BOOLEAN DEFAULT FALSE,
                dunning_day45_sent BOOLEAN DEFAULT FALSE,
                cancel_at_period_end BOOLEAN DEFAULT FALSE,
                cancelled_at TIMESTAMP,
                cancel_reason TEXT,
                consent_accepted_at TIMESTAMP,
                consent_ip VARCHAR(64),
                addons_json JSONB DEFAULT '{}'::jsonb,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS tenant_payment_methods (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                gateway VARCHAR(30) NOT NULL DEFAULT 'davipay_epayco',
                customer_gateway_id VARCHAR(120) NOT NULL,
                card_token_id VARCHAR(150) NOT NULL,
                card_brand VARCHAR(40),
                card_last4 VARCHAR(8),
                card_exp_month VARCHAR(4),
                card_exp_year VARCHAR(6),
                holder_name VARCHAR(150),
                holder_doc_type VARCHAR(10),
                holder_doc_number VARCHAR(30),
                holder_email VARCHAR(150),
                is_default BOOLEAN DEFAULT TRUE,
                status VARCHAR(30) DEFAULT 'active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS saas_billing_invoices (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                gateway VARCHAR(30) NOT NULL,
                gateway_tx_id VARCHAR(120),
                reference_code VARCHAR(100) NOT NULL UNIQUE,
                concept VARCHAR(200) NOT NULL,
                amount_cop NUMERIC(14, 2) NOT NULL,
                billing_cycle VARCHAR(30),
                status VARCHAR(30) NOT NULL DEFAULT 'pending',
                is_trial_day15_startup BOOLEAN DEFAULT FALSE,
                raw_response JSONB,
                paid_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS ai_monthly_usage (
                client_id VARCHAR(50) NOT NULL,
                period CHAR(7) NOT NULL,
                ai_turns_used INT NOT NULL DEFAULT 0,
                audio_count_used INT NOT NULL DEFAULT 0,
                extra_turns_purchased INT NOT NULL DEFAULT 0,
                extra_audios_purchased INT NOT NULL DEFAULT 0,
                warned_80_pct BOOLEAN NOT NULL DEFAULT FALSE,
                warned_100_pct BOOLEAN NOT NULL DEFAULT FALSE,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (client_id, period)
            );
        `);

        // Seed idempotente del catálogo oficial cerrado v3.2
        await pool.query(`
            INSERT INTO saas_plans (id, display_name, price_with_dian_cop, price_without_dian_cop, annual_price_cop, startup_90d_price_cop, annual_fe_ds_limit, annual_cune_limit, monthly_ai_turns_limit, monthly_audio_limit, max_branches, max_operational_users, max_app_employees)
            VALUES
              ('trial', 'Trial 14 Días', 0, 0, NULL, NULL, 0, 0, 150, 30, 1, 3, 5),
              ('esencial', 'Plan Esencial', 129000, 129000, 1238400, NULL, 0, 0, 500, 100, 1, 3, 5),
              ('crecimiento', 'Plan Crecimiento', 269000, 269000, 2582400, NULL, 0, 0, 1500, 300, 2, NULL, NULL),
              ('escala', 'Plan Escala', 549000, 549000, 5270400, NULL, 0, 0, 4000, 800, 3, NULL, NULL)
            ON CONFLICT (id) DO UPDATE SET
              display_name = EXCLUDED.display_name,
              price_with_dian_cop = EXCLUDED.price_with_dian_cop,
              price_without_dian_cop = EXCLUDED.price_without_dian_cop,
              annual_price_cop = EXCLUDED.annual_price_cop,
              startup_90d_price_cop = EXCLUDED.startup_90d_price_cop,
              annual_fe_ds_limit = EXCLUDED.annual_fe_ds_limit,
              annual_cune_limit = EXCLUDED.annual_cune_limit,
              monthly_ai_turns_limit = EXCLUDED.monthly_ai_turns_limit,
              monthly_audio_limit = EXCLUDED.monthly_audio_limit,
              max_branches = EXCLUDED.max_branches,
              max_operational_users = EXCLUDED.max_operational_users,
              max_app_employees = EXCLUDED.max_app_employees,
              updated_at = NOW();

            ALTER TABLE tenant_subscriptions ADD COLUMN IF NOT EXISTS is_billing_exempt BOOLEAN DEFAULT FALSE;

            -- Garantizar acceso Full Ilimitado (Sin Cobro) al SuperAdmin (Diaz Lab / admin) y a Optica Nuevo Horizonte (Cortesía Familiar)
            UPDATE clients
            SET is_billing_exempt = TRUE,
                billing_exempt_reason = COALESCE(billing_exempt_reason, 'Plataforma Matriz / SuperAdmin'),
                plan_tier = 'escala',
                status = 'active'
            WHERE id IN ('admin', 'client_admin')
              AND (COALESCE(is_billing_exempt, FALSE) = FALSE OR COALESCE(plan_tier, '') != 'escala');

            UPDATE clients
            SET is_billing_exempt = TRUE,
                billing_exempt_reason = 'Cortesía Full Indefinida (Óptica Familiar)',
                plan_tier = 'escala',
                status = 'active'
            WHERE (
                id IN ('client_tnqpeqj4', 'client_7fc4wswo')
                OR LOWER(COALESCE(name, '')) LIKE '%optica nuevo horizonte%'
                OR LOWER(COALESCE(name, '')) LIKE '%óptica nuevo horizonte%'
                OR parent_client_id IN (
                    SELECT id FROM clients
                    WHERE id IN ('client_tnqpeqj4', 'client_7fc4wswo')
                       OR LOWER(COALESCE(name, '')) LIKE '%optica nuevo horizonte%'
                       OR LOWER(COALESCE(name, '')) LIKE '%óptica nuevo horizonte%'
                )
            )
              AND (COALESCE(is_billing_exempt, FALSE) = FALSE OR COALESCE(plan_tier, '') != 'escala')
              AND billing_exempt_reason IS NULL;
        `);

        // ── CONTABILIDAD PUC/NIIF, TESORERÍA, DOCUMENTOS SOPORTE, IMPUESTOS, NÓMINA DIAN Y PLANEACIÓN (SECCIÓN 1 OFICIAL) ──
        await pool.query(`
            -- 1.1 Catálogo Contable Jerárquico PUC / NIIF Colombia
            CREATE TABLE IF NOT EXISTS accounting_accounts (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                puc_code VARCHAR(20) NOT NULL,
                name VARCHAR(180) NOT NULL,
                account_class SMALLINT NOT NULL,
                level SMALLINT NOT NULL DEFAULT 4,
                allows_entries BOOLEAN NOT NULL DEFAULT TRUE,
                nature VARCHAR(10) NOT NULL CHECK (nature IN ('debito', 'credito')),
                financial_statement VARCHAR(25) NOT NULL DEFAULT 'balance_general',
                parent_code VARCHAR(20),
                account_use VARCHAR(40) DEFAULT 'ninguno',
                niif_reference VARCHAR(160),
                requires_third_party BOOLEAN NOT NULL DEFAULT TRUE,
                requires_cost_center BOOLEAN NOT NULL DEFAULT FALSE,
                is_reconcilable BOOLEAN NOT NULL DEFAULT FALSE,
                tax_category VARCHAR(30) DEFAULT 'no_aplica',
                default_withholding_concept VARCHAR(30),
                category_key VARCHAR(60),
                dian_exogena_format VARCHAR(10),
                dian_exogena_concept VARCHAR(10),
                linked_entity_type VARCHAR(40),
                linked_entity_id UUID,
                default_tax_rate NUMERIC(5,2) DEFAULT 0.00,
                deductible_pct NUMERIC(5,2) NOT NULL DEFAULT 100.00,
                is_deductible_default BOOLEAN DEFAULT TRUE,
                is_system BOOLEAN DEFAULT TRUE,
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(client_id, puc_code)
            );
            CREATE INDEX IF NOT EXISTS idx_accounting_accounts_client ON accounting_accounts(client_id);
            CREATE INDEX IF NOT EXISTS idx_accounting_accounts_parent ON accounting_accounts(client_id, parent_code);

            -- 1.2 Libro Diario, Líneas Auxiliares y Cierres Contables
            CREATE TABLE IF NOT EXISTS accounting_entries (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                cost_center_id VARCHAR(50),
                entry_number VARCHAR(40) NOT NULL,
                entry_date DATE NOT NULL,
                period_month_year VARCHAR(7) NOT NULL,
                source_type VARCHAR(40) NOT NULL,
                source_id UUID,
                description TEXT NOT NULL,
                total_debit NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                total_credit NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                status VARCHAR(20) DEFAULT 'posted',
                reversed_by_entry_id UUID,
                created_by VARCHAR(150),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_acc_entries_client_period ON accounting_entries(client_id, period_month_year);
            CREATE INDEX IF NOT EXISTS idx_acc_entries_source ON accounting_entries(client_id, source_type, source_id);
            ALTER TABLE accounting_entries ADD COLUMN IF NOT EXISTS reference_doc_type VARCHAR(30);
            ALTER TABLE accounting_entries ADD COLUMN IF NOT EXISTS reference_doc_id UUID;

            CREATE TABLE IF NOT EXISTS accounting_entry_lines (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                entry_id UUID NOT NULL REFERENCES accounting_entries(id) ON DELETE CASCADE,
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                cost_center_id VARCHAR(50),
                puc_code VARCHAR(20) NOT NULL,
                account_name VARCHAR(180) NOT NULL,
                dian_exogena_format VARCHAR(10),
                dian_concept_code VARCHAR(10),
                deductible_pct NUMERIC(5,2) DEFAULT 100.00,
                third_party_name VARCHAR(150),
                third_party_doc_type VARCHAR(10),
                third_party_doc_number VARCHAR(30),
                third_party_dv VARCHAR(2),
                base_amount NUMERIC(14,2) DEFAULT 0.00,
                tax_amount NUMERIC(14,2) DEFAULT 0.00,
                debit NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                credit NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                is_reconciled BOOLEAN DEFAULT FALSE,
                reconciled_at TIMESTAMP,
                line_notes TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_acc_lines_puc_third ON accounting_entry_lines(client_id, puc_code, third_party_doc_number);

            CREATE TABLE IF NOT EXISTS accounting_period_locks (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                period_month_year VARCHAR(7) NOT NULL,
                is_locked BOOLEAN DEFAULT TRUE,
                locked_by VARCHAR(150),
                locked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                notes TEXT,
                UNIQUE(client_id, period_month_year)
            );

            -- 1.3 Documentos Soporte y Traslados de Tesorería
            CREATE TABLE IF NOT EXISTS support_documents (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                document_number VARCHAR(40) NOT NULL,
                supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
                provider_name VARCHAR(150) NOT NULL,
                provider_doc_type VARCHAR(10) NOT NULL DEFAULT 'CC',
                provider_doc_number VARCHAR(30) NOT NULL,
                provider_dv VARCHAR(2),
                concept TEXT NOT NULL,
                puc_code VARCHAR(20) DEFAULT '511025',
                dian_concept_code VARCHAR(10) DEFAULT '5002',
                subtotal_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                withholding_concept VARCHAR(40) DEFAULT 'honorarios',
                withholding_rate NUMERIC(5,2) DEFAULT 10.00,
                withholding_amount NUMERIC(14,2) DEFAULT 0.00,
                net_payable_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
                payment_method VARCHAR(40) DEFAULT 'transferencia',
                bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL,
                status VARCHAR(20) DEFAULT 'draft',
                cuds VARCHAR(150),
                external_document_id VARCHAR(100),
                external_pdf_url TEXT,
                linked_expense_id UUID,
                issue_date DATE DEFAULT CURRENT_DATE,
                created_by VARCHAR(150),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_support_docs_client_date ON support_documents(client_id, issue_date DESC);

            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS provider_dv VARCHAR(2);
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS provider_phone VARCHAR(40);
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS provider_email VARCHAR(150);
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS provider_address VARCHAR(200);
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS municipality_code VARCHAR(10) DEFAULT '11001';
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS description TEXT;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS ica_rate NUMERIC(5,2) DEFAULT 0;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS ica_amount NUMERIC(14,2) DEFAULT 0;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS total_amount NUMERIC(14,2) DEFAULT 0;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS dian_status VARCHAR(30) DEFAULT 'pending';
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS accounting_entry_id UUID;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS external_xml_url TEXT;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS qr_code_url TEXT;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(14,2) DEFAULT 0;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'pagado';
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS paid_at TIMESTAMP;
            ALTER TABLE support_documents ADD COLUMN IF NOT EXISTS official_dian_number VARCHAR(60);

            CREATE TABLE IF NOT EXISTS treasury_transfers (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                transfer_date DATE NOT NULL DEFAULT CURRENT_DATE,
                period_month_year VARCHAR(7) NOT NULL,
                source_type VARCHAR(40) NOT NULL DEFAULT 'caja_general',
                source_puc_code VARCHAR(20) NOT NULL DEFAULT '110505',
                destination_bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL,
                destination_puc_code VARCHAR(20) NOT NULL DEFAULT '112005',
                destination_label VARCHAR(150) NOT NULL,
                amount NUMERIC(14,2) NOT NULL,
                reference_number VARCHAR(80),
                notes TEXT,
                receipt_url TEXT,
                shift_id UUID REFERENCES cash_shifts(id) ON DELETE SET NULL,
                accounting_entry_id UUID REFERENCES accounting_entries(id) ON DELETE SET NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'active',
                created_by_user_id VARCHAR(100),
                created_by_user_name VARCHAR(150),
                annulled_reason TEXT,
                annulled_by VARCHAR(150),
                annulled_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_treasury_transfers_client_date ON treasury_transfers(client_id, transfer_date);
            ALTER TABLE treasury_transfers ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES cash_shifts(id) ON DELETE SET NULL;
            ALTER TABLE treasury_transfers ADD COLUMN IF NOT EXISTS accounting_entry_id UUID REFERENCES accounting_entries(id) ON DELETE SET NULL;
            ALTER TABLE treasury_transfers ADD COLUMN IF NOT EXISTS annulled_reason TEXT;
            ALTER TABLE treasury_transfers ADD COLUMN IF NOT EXISTS annulled_by VARCHAR(150);
            ALTER TABLE treasury_transfers ADD COLUMN IF NOT EXISTS annulled_at TIMESTAMP;
            ALTER TABLE treasury_transfers ADD COLUMN IF NOT EXISTS source_bank_account_id UUID NULL;

            CREATE TABLE IF NOT EXISTS payment_gateways (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                name VARCHAR(80) NOT NULL,
                gateway_key VARCHAR(60) NOT NULL,
                provider_type VARCHAR(40) DEFAULT 'pasarela',
                default_commission_pct NUMERIC(5,2) DEFAULT 0,
                default_retefuente_pct NUMERIC(5,2) DEFAULT 0,
                default_reteica_pct NUMERIC(5,2) DEFAULT 0,
                puc_code VARCHAR(20) DEFAULT '111505',
                is_active BOOLEAN DEFAULT TRUE,
                is_system BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_gateways_client_name ON payment_gateways(client_id, LOWER(name));

            -- 1.4 Nómina Persistida (Res. 000013 DIAN y Control Multi-NIT Factus)
            CREATE TABLE IF NOT EXISTS payroll_runs (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                issuer_tax_id VARCHAR(50) NOT NULL,
                period_month_year VARCHAR(7) NOT NULL,
                frequency VARCHAR(20) NOT NULL DEFAULT 'mensual',
                status VARCHAR(20) NOT NULL DEFAULT 'draft',
                total_employees INT DEFAULT 0,
                total_devengado NUMERIC(14,2) DEFAULT 0.00,
                total_deducido NUMERIC(14,2) DEFAULT 0.00,
                total_neto_pagar NUMERIC(14,2) DEFAULT 0.00,
                total_aportes_empleador NUMERIC(14,2) DEFAULT 0.00,
                total_provisiones NUMERIC(14,2) DEFAULT 0.00,
                accounting_entry_id UUID,
                closed_by VARCHAR(150),
                closed_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE UNIQUE INDEX IF NOT EXISTS uq_payroll_runs_issuer_period
                ON payroll_runs(issuer_tax_id, period_month_year)
                WHERE status != 'annulled';

            CREATE TABLE IF NOT EXISTS payroll_run_items (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                payroll_run_id UUID NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                employee_name VARCHAR(150) NOT NULL,
                employee_document VARCHAR(40),
                document_number VARCHAR(30),
                consecutive_number VARCHAR(40),
                base_salary NUMERIC(14,2) DEFAULT 0.00,
                transport_allowance NUMERIC(14,2) DEFAULT 0.00,
                surcharges_amount NUMERIC(14,2) DEFAULT 0.00,
                commissions_amount NUMERIC(14,2) DEFAULT 0.00,
                gross_earnings NUMERIC(14,2) DEFAULT 0.00,
                health_deduction NUMERIC(14,2) DEFAULT 0.00,
                pension_deduction NUMERIC(14,2) DEFAULT 0.00,
                advances_deduction NUMERIC(14,2) DEFAULT 0.00,
                net_payment NUMERIC(14,2) DEFAULT 0.00,
                employer_social_security NUMERIC(14,2) DEFAULT 0.00,
                employer_provisions NUMERIC(14,2) DEFAULT 0.00,
                total_employer_cost NUMERIC(14,2) DEFAULT 0.00,
                cune VARCHAR(150),
                qr_code_url TEXT,
                external_document_id VARCHAR(100),
                external_pdf_url TEXT,
                dian_status VARCHAR(30) DEFAULT 'pending',
                dian_error_message TEXT,
                adjustment_type VARCHAR(20),
                predecessor_cune VARCHAR(150),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            ALTER TABLE payroll_run_items ADD COLUMN IF NOT EXISTS breakdown JSONB DEFAULT '{}'::jsonb;

            -- 1.5 Planes Estratégicos IA CFO
            CREATE TABLE IF NOT EXISTS financial_ai_plans (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                period_month_year VARCHAR(7) NOT NULL,
                model_used VARCHAR(80),
                prompt_tokens INT DEFAULT 0,
                output_tokens INT DEFAULT 0,
                snapshot_metrics JSONB NOT NULL,
                ai_plan JSONB NOT NULL,
                created_by VARCHAR(150),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            -- 1.6 ALTER TABLE no destructivos sobre tablas existentes
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS tax_regime VARCHAR(40) DEFAULT 'no_responsable_iva';
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS default_tax_rate NUMERIC(5,2) DEFAULT 0.00;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS prices_include_tax BOOLEAN DEFAULT TRUE;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS is_withholding_agent BOOLEAN DEFAULT FALSE;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS municipality_code VARCHAR(10);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS ciiu_code VARCHAR(10);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_dian_enabled BOOLEAN DEFAULT FALSE;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_numbering_prefix VARCHAR(10) DEFAULT 'NE';
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_last_consecutive INT DEFAULT 0;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_package_name VARCHAR(60);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_package_expires_at DATE;

            ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS document_type VARCHAR(10) DEFAULT 'NIT';
            ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS document_number VARCHAR(30);
            ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS dv VARCHAR(2);
            ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS tax_regime VARCHAR(40) DEFAULT 'no_responsable_iva';
            ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS municipality_code VARCHAR(10);
            ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS is_withholding_exempt BOOLEAN DEFAULT FALSE;
            ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS default_puc_code VARCHAR(20) DEFAULT '519525';

            ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS income_puc_code VARCHAR(20) DEFAULT '413503';
            ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS inventory_puc_code VARCHAR(20) DEFAULT '143503';
            ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS cogs_puc_code VARCHAR(20) DEFAULT '613501';
            ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS default_tax_rate NUMERIC(5,2) DEFAULT 0.00;

            ALTER TABLE products ADD COLUMN IF NOT EXISTS tax_type VARCHAR(20) DEFAULT 'exento';
            ALTER TABLE products ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,2) DEFAULT 0.00;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS tax_included BOOLEAN DEFAULT TRUE;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS income_puc_code VARCHAR(20);
            ALTER TABLE products ADD COLUMN IF NOT EXISTS inventory_puc_code VARCHAR(20);
            ALTER TABLE products ADD COLUMN IF NOT EXISTS cogs_puc_code VARCHAR(20);

            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS document_type VARCHAR(10) DEFAULT 'FV';
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS tax_breakdown JSONB DEFAULT '[]'::jsonb;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS withholding_amount NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS total_cost_amount NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS reference_invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL;

            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS cost_price NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS tax_type VARCHAR(20) DEFAULT 'exento';
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,2) DEFAULT 0.00;
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS item_name VARCHAR(200);
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS puc_income_code VARCHAR(20);
            ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS puc_cost_code VARCHAR(20);

            ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS supplier_invoice_number VARCHAR(60);
            ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS withholding_amount NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'por_pagar';
            ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS due_date DATE;
            ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(30) DEFAULT 'transferencia';
            ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL;
            ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(14,2) DEFAULT 0.00;

            ALTER TABLE lab_jobs ADD COLUMN IF NOT EXISTS lab_cost NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE lab_jobs ADD COLUMN IF NOT EXISTS lab_invoice_number VARCHAR(60);
            ALTER TABLE lab_jobs ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'por_pagar';

            ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS cash_transfers NUMERIC(12,2) DEFAULT 0.00;

            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS payment_method VARCHAR(40) DEFAULT 'efectivo';
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS dian_concept_code VARCHAR(10);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS external_source VARCHAR(30);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS third_party_name VARCHAR(150);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS third_party_doc_type VARCHAR(10) DEFAULT 'NIT';
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS third_party_doc_number VARCHAR(30);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS third_party_dv VARCHAR(2);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS invoice_reference VARCHAR(60);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS subtotal_amount NUMERIC(14,2);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,2) DEFAULT 0.00;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS withholding_rate NUMERIC(5,2) DEFAULT 0.00;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS withholding_amount NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS receipt_url TEXT;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'active';
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS net_paid NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS branch_id VARCHAR(50);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS accounting_entry_id UUID;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS due_date DATE;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS created_by_user_id VARCHAR(100);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS created_by_user_name VARCHAR(150);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS annulled_reason TEXT;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS annulled_by VARCHAR(150);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS annulled_at TIMESTAMP;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20);
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(14,2) DEFAULT 0.00;
            ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS paid_at TIMESTAMP;
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS credit_note_total NUMERIC(14,2) DEFAULT 0.00;

            ALTER TABLE business_bank_accounts ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20);
            ALTER TABLE business_bank_accounts ADD COLUMN IF NOT EXISTS initial_balance NUMERIC(14,2) DEFAULT 0.00;

            ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20) DEFAULT '210530';
            ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL;
            ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS linked_entry_id UUID;
            ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS creditor_nit VARCHAR(30);
            ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS disbursement_date DATE;

            ALTER TABLE enterprise_initial_investment ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20) DEFAULT '152405';
            ALTER TABLE enterprise_initial_investment ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL;
            ALTER TABLE enterprise_initial_investment ADD COLUMN IF NOT EXISTS linked_entry_id UUID;

            ALTER TABLE business_assets ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20) DEFAULT '152405';
            ALTER TABLE business_liabilities ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20) DEFAULT '210530';

            ALTER TABLE employees ADD COLUMN IF NOT EXISTS document_type VARCHAR(10) DEFAULT 'CC';
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS document_number VARCHAR(30);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS email VARCHAR(150);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS address VARCHAR(200);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS municipality_code VARCHAR(10);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS worker_type_code VARCHAR(10) DEFAULT '01';
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS worker_subtype_code VARCHAR(10) DEFAULT '00';
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS integral_salary BOOLEAN DEFAULT FALSE;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS high_risk_pension BOOLEAN DEFAULT FALSE;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS eps_name VARCHAR(100);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS afp_name VARCHAR(100);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS arl_risk_level SMALLINT DEFAULT 1;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_name VARCHAR(100);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_account_type VARCHAR(20) DEFAULT 'ahorros';
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_account_number VARCHAR(50);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS termination_date DATE;

            -- Soporte PWA Offline-First (idempotencia + anti-cheat) y Modo Guía / Demo Space persistente
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS offline_client_ref VARCHAR(120);
            ALTER TABLE invoices ADD COLUMN IF NOT EXISTS offline_anti_cheat_meta JSONB;
            CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_client_offline_ref
              ON invoices(client_id, offline_client_ref)
              WHERE offline_client_ref IS NOT NULL;

            ALTER TABLE clients ADD COLUMN IF NOT EXISTS has_seen_demo_space BOOLEAN DEFAULT FALSE;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS onboarding_tour_completed_at TIMESTAMP;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS onboarding_guide_progress JSONB DEFAULT '{}'::jsonb;

            ALTER TABLE employees ADD COLUMN IF NOT EXISTS has_seen_demo_space BOOLEAN DEFAULT FALSE;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS onboarding_tour_completed_at TIMESTAMP;
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS onboarding_guide_progress JSONB DEFAULT '{}'::jsonb;

            -- Métodos de cobro libre en WhatsApp (Llave Bre-B/BanRep, QR propio, link externo libre, notas) y Flow Login
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_payment_key VARCHAR(180);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_payment_qr_url TEXT;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_payment_link TEXT;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_payment_notes TEXT;
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS wa_login_flow_id VARCHAR(100);

            -- Firmas legales y contables para Estados Financieros NIIF (PDF)
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS legal_representative_name VARCHAR(150);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS legal_representative_doc VARCHAR(50);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS accountant_name VARCHAR(150);
            ALTER TABLE clients ADD COLUMN IF NOT EXISTS accountant_tp VARCHAR(50);
        `);

        // Seed idempotente del catálogo PUC (196 nodos) y backfill no destructivo (DS-% y categorías heredadas)
        try {
            const existingClientsRes = await pool.query(`
                SELECT c.id
                FROM clients c
                WHERE NOT EXISTS (
                    SELECT 1 FROM accounting_accounts a WHERE a.client_id = c.id LIMIT 1
                )
            `);
            for (const row of existingClientsRes.rows) {
                await seedAccountingAccountsForClient(row.id);
            }

            // Backfill seguro de categorías heredadas en monthly_fixed_expenses sin puc_code
            await pool.query(`
                UPDATE monthly_fixed_expenses
                SET
                    category = CASE
                        WHEN LOWER(COALESCE(category, '')) = 'operativo' THEN 'arriendo'
                        WHEN LOWER(COALESCE(category, '')) = 'administrativo' THEN 'otros'
                        WHEN LOWER(COALESCE(category, '')) = 'nomina' THEN 'nomina_sueldos'
                        WHEN LOWER(COALESCE(category, '')) = 'domicilios' THEN 'transporte_fletes'
                        WHEN LOWER(COALESCE(category, '')) = 'marketing' THEN 'publicidad'
                        WHEN LOWER(COALESCE(category, '')) = 'servicios' THEN 'servicios_publicos'
                        ELSE COALESCE(NULLIF(LOWER(TRIM(category)), ''), 'otros')
                    END,
                    puc_code = CASE
                        WHEN LOWER(COALESCE(category, '')) IN ('operativo', 'arriendo') THEN '512010'
                        WHEN LOWER(COALESCE(category, '')) IN ('nomina', 'nomina_sueldos') THEN '510506'
                        WHEN LOWER(COALESCE(category, '')) IN ('domicilios', 'transporte_fletes') THEN '519545'
                        WHEN LOWER(COALESCE(category, '')) IN ('marketing', 'publicidad') THEN '529560'
                        WHEN LOWER(COALESCE(category, '')) IN ('servicios', 'servicios_publicos') THEN '513525'
                        WHEN LOWER(COALESCE(category, '')) = 'internet_software' THEN '513535'
                        WHEN LOWER(COALESCE(category, '')) = 'honorarios_medicos' THEN '511030'
                        WHEN LOWER(COALESCE(category, '')) = 'honorarios_contables' THEN '511025'
                        WHEN LOWER(COALESCE(category, '')) = 'papeleria' THEN '519530'
                        WHEN LOWER(COALESCE(category, '')) = 'insumos_aseo' THEN '519525'
                        WHEN LOWER(COALESCE(category, '')) = 'mantenimiento' THEN '514520'
                        WHEN LOWER(COALESCE(category, '')) = 'impuestos' THEN '511505'
                        WHEN LOWER(COALESCE(category, '')) = 'gastos_bancarios' THEN '530505'
                        WHEN LOWER(COALESCE(category, '')) = 'comisiones_pasarela' THEN '530515'
                        WHEN LOWER(COALESCE(category, '')) = 'gmf_4x1000' THEN '530595'
                        WHEN LOWER(COALESCE(category, '')) = 'no_deducibles' THEN '539520'
                        ELSE '529595'
                    END,
                    dian_concept_code = CASE
                        WHEN LOWER(COALESCE(category, '')) IN ('operativo', 'arriendo') THEN '5005'
                        WHEN LOWER(COALESCE(category, '')) IN ('nomina', 'nomina_sueldos', 'comisiones_ventas') THEN '5001'
                        WHEN LOWER(COALESCE(category, '')) IN ('honorarios_medicos', 'honorarios_contables') THEN '5002'
                        WHEN LOWER(COALESCE(category, '')) IN ('domicilios', 'transporte_fletes', 'marketing', 'publicidad', 'servicios', 'servicios_publicos', 'internet_software', 'mantenimiento', 'comisiones_pasarela') THEN '5004'
                        WHEN LOWER(COALESCE(category, '')) IN ('impuestos', 'gmf_4x1000') THEN '5015'
                        WHEN LOWER(COALESCE(category, '')) = 'gastos_bancarios' THEN '5006'
                        ELSE '5016'
                    END
                WHERE puc_code IS NULL OR TRIM(puc_code) = '';
            `);

            // Marcar documentos soporte legados (DS-%) fuera de FV y migrarlos de forma segura a support_documents
            await pool.query(`
                UPDATE invoices
                SET document_type = 'DS'
                WHERE invoice_number LIKE 'DS-%'
                  AND COALESCE(document_type, 'FV') != 'DS';
            `);

            await pool.query(`
                INSERT INTO support_documents (
                    client_id, document_number, provider_name, provider_doc_type, provider_doc_number,
                    concept, puc_code, dian_concept_code, subtotal_amount, withholding_concept,
                    withholding_rate, withholding_amount, net_payable_amount, payment_method,
                    status, cuds, external_document_id, external_pdf_url, issue_date, created_by
                )
                SELECT
                    i.client_id,
                    i.invoice_number,
                    COALESCE(NULLIF(i.customer_name, ''), 'Proveedor / Contratista'),
                    COALESCE(NULLIF(i.customer_document_type, ''), 'CC'),
                    COALESCE(NULLIF(i.customer_document_number, ''), '222222222222'),
                    'Documento Soporte migrado de historial',
                    '511025',
                    '5002',
                    COALESCE(i.total_amount, 0),
                    'honorarios',
                    0,
                    COALESCE(i.withholding_amount, 0),
                    GREATEST(0, COALESCE(i.total_amount, 0) - COALESCE(i.withholding_amount, 0)),
                    COALESCE(i.payment_method, 'transferencia'),
                    CASE
                        WHEN i.electronic_status IN ('accepted', 'sandbox') THEN i.electronic_status
                        WHEN i.status = 'annulled' THEN 'annulled'
                        ELSE 'draft'
                    END,
                    i.cufe,
                    i.external_invoice_id,
                    i.external_pdf_url,
                    COALESCE(i.created_at::date, CURRENT_DATE),
                    'migracion_historica'
                FROM invoices i
                WHERE (i.invoice_number LIKE 'DS-%' OR i.document_type = 'DS')
                  AND NOT EXISTS (
                      SELECT 1 FROM support_documents sd
                      WHERE sd.client_id = i.client_id AND sd.document_number = i.invoice_number
                  );
            `);
        } catch (seedErr: any) {
            console.warn("[DB Init] ⚠️ Advertencia ejecutando seed PUC / backfill Fase 1:", seedErr?.message);
        }

        // Sincronización de contact_name a full_name en users para corregir nombres de tienda en accesos
        await pool.query(`
            UPDATE users u
            SET full_name = c.contact_name
            FROM clients c
            WHERE LOWER(u.username) = LOWER(c.username)
              AND c.contact_name IS NOT NULL
              AND c.contact_name != ''
              AND (u.full_name IS NULL OR u.full_name != c.contact_name);
        `);

        // Almacén JSON aislado por usuario para la tienda plantilla Tutorial (/aprende)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS tutorial_workspaces (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                owner_key VARCHAR(220) UNIQUE NOT NULL,
                email VARCHAR(180),
                password_hash VARCHAR(255),
                display_name VARCHAR(120),
                progress_json JSONB DEFAULT '{}'::jsonb,
                sandbox_state_json JSONB DEFAULT '{}'::jsonb,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // Formularios Híbridos para WhatsApp (Link Móvil + Meta Flow nativo opcional)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS whatsapp_forms (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                slug VARCHAR(120) NOT NULL UNIQUE,
                title VARCHAR(160) NOT NULL,
                description TEXT DEFAULT '',
                cta_label VARCHAR(60) DEFAULT 'Abrir formulario',
                success_message TEXT DEFAULT 'Gracias, recibimos tus datos correctamente.',
                fields_json JSONB NOT NULL DEFAULT '[]'::jsonb,
                ai_trigger_hint TEXT DEFAULT '',
                is_active BOOLEAN DEFAULT TRUE,
                sync_to_crm BOOLEAN DEFAULT TRUE,
                send_organic_wa_confirmation BOOLEAN DEFAULT TRUE,
                meta_flow_id VARCHAR(120),
                meta_flow_status VARCHAR(32) DEFAULT 'none',
                meta_flow_error TEXT,
                submissions_count INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_wa_forms_client ON whatsapp_forms (client_id, is_active);`);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS whatsapp_form_submissions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                form_id UUID NOT NULL REFERENCES whatsapp_forms(id) ON DELETE CASCADE,
                client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
                source VARCHAR(32) NOT NULL DEFAULT 'web_link',
                respondent_phone VARCHAR(40),
                respondent_name VARCHAR(160),
                respondent_email VARCHAR(160),
                answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                crm_customer_id TEXT,
                wa_confirmation_sent BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_wa_form_subs_form ON whatsapp_form_submissions (form_id, created_at DESC);`);
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_wa_form_subs_client ON whatsapp_form_submissions (client_id, created_at DESC);`);

        // Lista negra de remitentes en Webhooks de WhatsApp (anti-spam / bloqueo de raíz)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS whatsapp_blocked_senders (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                client_id VARCHAR(50) NOT NULL DEFAULT '*',
                sender_identifier VARCHAR(120) NOT NULL,
                reason TEXT DEFAULT 'Remitente bloqueado',
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (client_id, sender_identifier)
            );
        `);
        await pool.query(`
            INSERT INTO whatsapp_blocked_senders (client_id, sender_identifier, reason, is_active)
            VALUES ('*', 'CO.1178707468197291', 'Remitente no autorizado / Spam al Super-Admin', TRUE)
            ON CONFLICT (client_id, sender_identifier) DO UPDATE
              SET is_active = TRUE, reason = EXCLUDED.reason;
        `);
        await pool.query(`
            UPDATE ai_change_requests
            SET status = 'rejected',
                rejection_reason = 'Remitente no autorizado / Bloqueado',
                updated_at = CURRENT_TIMESTAMP
            WHERE status = 'pending'
              AND (
                UPPER(REPLACE(COALESCE(requested_by_id, ''), '+', '')) LIKE '%CO.1178707468197291%'
                OR UPPER(REPLACE(COALESCE(requested_by_name, ''), '+', '')) LIKE '%CO.1178707468197291%'
                OR UPPER(REPLACE(COALESCE(customer_name, ''), '+', '')) LIKE '%CO.1178707468197291%'
                OR UPPER(REPLACE(COALESCE(summary, ''), '+', '')) LIKE '%CO.1178707468197291%'
              );
        `).catch(() => {});

        // Columnas para Traspaso Humano Despertador ($0 fuera de ventana 24h) + Telegram Bot opcional
        await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS email VARCHAR(160);`).catch(() => {});
        await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS telegram_chat_id VARCHAR(80);`).catch(() => {});
        await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS telegram_username VARCHAR(80);`).catch(() => {});
        await pool.query(`ALTER TABLE agent_contacts ADD COLUMN IF NOT EXISTS telegram_link_code VARCHAR(16);`).catch(() => {});
        await pool.query(`ALTER TABLE takeover_sessions ADD COLUMN IF NOT EXISTS awaiting_agent_wakeup BOOLEAN DEFAULT FALSE;`).catch(() => {});
        await pool.query(`ALTER TABLE takeover_sessions ADD COLUMN IF NOT EXISTS pending_context_summary TEXT;`).catch(() => {});

        console.log("[DB Init] ✅ Tablas de Finanzas, Inversión, Préstamos, Tickets, Variantes y Comisiones inicializadas.");
        console.log("[DB Init] 🎉 ¡Inicialización completada con éxito!");

    } catch (error) {
        console.error("[DB Init] ❌ Error inicializando base de datos:", error);
        throw error;
    }
  })();

  return initDatabasePromise;
};
