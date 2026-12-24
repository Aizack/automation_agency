# 📐 Especificación Técnica Completa (Listo para Ingeniería): Contabilidad PUC/NIIF, Tesorería, Nómina DIAN y Planeación IA CFO

> **Documento Complementario a:** `docs/PLAN_OFICIAL_CONTABILIDAD_PUC_DIAN_Y_GASTOS.md`  
> **Fecha:** 15 de diciembre de 2026  
> **Propósito:** Eliminar toda ambigüedad de diseño. Contiene los DDL SQL exactos verificados contra `src/database/initDb.ts`, el seed completo de cuentas PUC/NIIF sin nodos huérfanos (`src/data/pucColombiaSeed.ts`), el mapa exacto de categorías y retenciones, los contratos REST de `src/server.ts`, la matriz de partida doble de `accountingService.ts` y las fórmulas determinísticas + esquema IA CFO de `financialPlanningService.ts`.

---

## 1. 🗄️ DDL SQL Exacto y No Destructivo (`src/database/initDb.ts`)

> **Verificación de tipos reales del repositorio:** `clients.id` es `VARCHAR(50)`. Todas las tablas operativas hijas (`products`, `invoices`, `employees`, `suppliers`, `purchase_orders`, `lab_jobs`, `business_bank_accounts`, `monthly_fixed_expenses`, `enterprise_initial_investment`, `enterprise_loans`, `business_assets`, `business_liabilities`, `cash_shifts`) usan `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`.

```sql
-- ============================================================================
-- 1.1 CATÁLOGO CONTABLE JERÁRQUICO PUC / NIIF COLOMBIA
-- ============================================================================
CREATE TABLE IF NOT EXISTS accounting_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    puc_code VARCHAR(20) NOT NULL,
    name VARCHAR(180) NOT NULL,
    account_class SMALLINT NOT NULL, -- 1..8
    level SMALLINT NOT NULL DEFAULT 4, -- 1=Clase, 2=Grupo, 3=Cuenta, 4=Subcuenta, 5=Auxiliar
    allows_entries BOOLEAN NOT NULL DEFAULT TRUE, -- FALSE en nodos agrupadores (Clase/Grupo/Cuenta)
    nature VARCHAR(10) NOT NULL CHECK (nature IN ('debito', 'credito')),
    financial_statement VARCHAR(25) NOT NULL DEFAULT 'balance_general', -- 'balance_general' | 'estado_resultados' | 'cuentas_orden'
    parent_code VARCHAR(20),
    account_use VARCHAR(40) DEFAULT 'ninguno', -- 'ninguno' | 'bancos_efectivo' | 'bancos' | 'bancos_pasarela' | 'bancos_credito' | 'inventario' | 'propiedad_planta_equipo' | 'cxc' | 'cxp' | 'impuestos' | 'nomina'
    niif_reference VARCHAR(160),
    requires_third_party BOOLEAN NOT NULL DEFAULT TRUE,
    requires_cost_center BOOLEAN NOT NULL DEFAULT FALSE,
    is_reconcilable BOOLEAN NOT NULL DEFAULT FALSE,
    tax_category VARCHAR(30) DEFAULT 'no_aplica', -- 'no_aplica' | 'iva_generado' | 'iva_descontable' | 'impoconsumo' | 'retefuente' | 'reteiva' | 'reteica'
    default_withholding_concept VARCHAR(30), -- 'honorarios' | 'servicios' | 'compras' | 'arriendo' | 'salarios' | NULL
    category_key VARCHAR(60),
    dian_exogena_format VARCHAR(10), -- '1001' | '1005' | '1006' | '1007' | '1008' | '1009' | '1010' | NULL
    dian_exogena_concept VARCHAR(10),
    linked_entity_type VARCHAR(40), -- 'business_bank_account' | 'enterprise_loan' | 'enterprise_asset'
    linked_entity_id UUID,
    default_tax_rate NUMERIC(5,2) DEFAULT 0.00,
    deductible_pct NUMERIC(5,2) NOT NULL DEFAULT 100.00, -- 100.00 | 50.00 (GMF) | 0.00 (No deducible)
    is_deductible_default BOOLEAN DEFAULT TRUE,
    is_system BOOLEAN DEFAULT TRUE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(client_id, puc_code)
);
CREATE INDEX IF NOT EXISTS idx_accounting_accounts_client ON accounting_accounts(client_id);
CREATE INDEX IF NOT EXISTS idx_accounting_accounts_parent ON accounting_accounts(client_id, parent_code);

-- ============================================================================
-- 1.2 LIBRO DIARIO, LÍNEAS AUXILIARES Y CIERRES CONTABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS accounting_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    cost_center_id VARCHAR(50),
    entry_number VARCHAR(40) NOT NULL,
    entry_date DATE NOT NULL,
    period_month_year VARCHAR(7) NOT NULL, -- 'YYYY-MM'
    source_type VARCHAR(40) NOT NULL, -- 'invoice' | 'installment_payment' | 'credit_note' | 'expense' | 'support_document' | 'purchase_order' | 'lab_job' | 'payroll_run' | 'treasury_transfer' | 'gateway_settlement' | 'loan_disbursement' | 'loan_payment' | 'asset_purchase' | 'opening_balance' | 'manual'
    source_id UUID,
    description TEXT NOT NULL,
    total_debit NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_credit NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    status VARCHAR(20) DEFAULT 'posted', -- 'posted' | 'reversed'
    reversed_by_entry_id UUID,
    created_by VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_acc_entries_client_period ON accounting_entries(client_id, period_month_year);
CREATE INDEX IF NOT EXISTS idx_acc_entries_source ON accounting_entries(client_id, source_type, source_id);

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

-- ============================================================================
-- 1.3 DOCUMENTOS SOPORTE (SEPARADOS DE INVOICES) Y TRASLADOS DE TESORERÍA
-- ============================================================================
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
    status VARCHAR(20) DEFAULT 'draft', -- 'draft' | 'transmitted' | 'accepted' | 'rejected' | 'annulled'
    cuds VARCHAR(150),
    external_document_id VARCHAR(100),
    external_pdf_url TEXT,
    linked_expense_id UUID,
    issue_date DATE DEFAULT CURRENT_DATE,
    created_by VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_support_docs_client_date ON support_documents(client_id, issue_date DESC);

CREATE TABLE IF NOT EXISTS treasury_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    transfer_date DATE NOT NULL DEFAULT CURRENT_DATE,
    period_month_year VARCHAR(7) NOT NULL,
    source_type VARCHAR(40) NOT NULL DEFAULT 'caja_general', -- 'caja_general' | 'caja_menor' | 'banco'
    source_puc_code VARCHAR(20) NOT NULL DEFAULT '110505',
    destination_bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL,
    destination_puc_code VARCHAR(20) NOT NULL DEFAULT '112005',
    destination_label VARCHAR(150) NOT NULL,
    amount NUMERIC(14,2) NOT NULL,
    reference_number VARCHAR(80),
    notes TEXT,
    receipt_url TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'active', -- 'active' | 'annulled'
    created_by_user_id VARCHAR(100),
    created_by_user_name VARCHAR(150),
    annulled_reason TEXT,
    annulled_by VARCHAR(150),
    annulled_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_treasury_transfers_client_date ON treasury_transfers(client_id, transfer_date);

-- ============================================================================
-- 1.4 NÓMINA PERSISTIDA (RESOLUCIÓN 000013 DIAN Y CONTROL MULTI-NIT FACTUS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS payroll_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE, -- Tenant propietario del NIT (matriz si has_custom_tax_id=false, o sede si tiene NIT propio)
    issuer_tax_id VARCHAR(50) NOT NULL, -- NIT emisor efectivo ante DIAN
    period_month_year VARCHAR(7) NOT NULL,
    frequency VARCHAR(20) NOT NULL DEFAULT 'mensual', -- 'mensual' | 'quincenal_consolidada'
    status VARCHAR(20) NOT NULL DEFAULT 'draft', -- 'draft' | 'closed' | 'transmitting' | 'completed' | 'annulled'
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
-- Evita crear dos corridas mensuales para el mismo NIT desde sedes hijas que comparten NIT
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
    consecutive_number VARCHAR(40), -- Ej. NE-1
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
    dian_status VARCHAR(30) DEFAULT 'pending', -- 'pending' | 'accepted' | 'rejected' | 'excluded_services'
    dian_error_message TEXT,
    adjustment_type VARCHAR(20), -- NULL | 'reemplazo' | 'eliminacion'
    predecessor_cune VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 1.5 HISTORIAL DE PLANES ESTRATÉGICOS IA CFO (FASE 4)
-- ============================================================================
CREATE TABLE IF NOT EXISTS financial_ai_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    period_month_year VARCHAR(7) NOT NULL,
    model_used VARCHAR(80),
    prompt_tokens INT DEFAULT 0,
    output_tokens INT DEFAULT 0,
    snapshot_metrics JSONB NOT NULL, -- KPIs determinísticos base usados por Gemini
    ai_plan JSONB NOT NULL, -- JSON estructurado devuelto por Gemini (Equilibrio, Liquidez, Acciones)
    created_by VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 1.6 ALTER TABLE NO DESTRUCTIVOS SOBRE TABLAS EXISTENTES
-- ============================================================================
-- A. clients (Perfil fiscal + multi-NIT nómina + paquete Factus)
ALTER TABLE clients ADD COLUMN IF NOT EXISTS tax_regime VARCHAR(40) DEFAULT 'no_responsable_iva';
ALTER TABLE clients ADD COLUMN IF NOT EXISTS default_tax_rate NUMERIC(5,2) DEFAULT 0.00;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS prices_include_tax BOOLEAN DEFAULT TRUE;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS is_withholding_agent BOOLEAN DEFAULT FALSE;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS municipality_code VARCHAR(10);
ALTER TABLE clients ADD COLUMN IF NOT EXISTS ciiu_code VARCHAR(10);
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_dian_status VARCHAR(30) DEFAULT 'pendiente'; -- 'pendiente' | 'en_pruebas' | 'habilitado'
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_test_set_id VARCHAR(100);
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_numbering_range_id VARCHAR(50);
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_dian_enabled BOOLEAN DEFAULT FALSE;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_numbering_prefix VARCHAR(10) DEFAULT 'NE';
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_last_consecutive INT DEFAULT 0;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_package_name VARCHAR(60);
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_docs_limit INT DEFAULT 120;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_docs_used INT DEFAULT 0;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_package_expires_at DATE;

-- B. suppliers (Tercero DIAN obligatorio)
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS document_type VARCHAR(10) DEFAULT 'NIT';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS document_number VARCHAR(30);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS dv VARCHAR(2);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS tax_regime VARCHAR(40) DEFAULT 'no_responsable_iva';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS municipality_code VARCHAR(10);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS is_withholding_exempt BOOLEAN DEFAULT FALSE;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS default_puc_code VARCHAR(20) DEFAULT '519525';

-- C. product_categories & products (Impuestos reales + PUC costo/inventario/ingreso)
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS income_puc_code VARCHAR(20) DEFAULT '413503';
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS inventory_puc_code VARCHAR(20) DEFAULT '143503';
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS cogs_puc_code VARCHAR(20) DEFAULT '613501';
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS default_tax_rate NUMERIC(5,2) DEFAULT 0.00;

ALTER TABLE products ADD COLUMN IF NOT EXISTS tax_type VARCHAR(20) DEFAULT 'exento'; -- 'iva' | 'exento' | 'excluido' | 'impoconsumo'
ALTER TABLE products ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,2) DEFAULT 0.00;
ALTER TABLE products ADD COLUMN IF NOT EXISTS tax_included BOOLEAN DEFAULT TRUE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS income_puc_code VARCHAR(20);
ALTER TABLE products ADD COLUMN IF NOT EXISTS inventory_puc_code VARCHAR(20);
ALTER TABLE products ADD COLUMN IF NOT EXISTS cogs_puc_code VARCHAR(20);

-- D. invoices & invoice_items
-- NOTA: invoices YA posee customer_document_type y customer_document_number en initDb.ts; usar esas columnas existentes (NO crear duplicadas).
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS document_type VARCHAR(10) DEFAULT 'FV'; -- 'FV' | 'POS' | 'NC' | 'ND' | 'DS'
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

-- E. Compras, Laboratorios y Arqueos de Caja (purchase_orders, lab_jobs, cash_shifts)
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS supplier_invoice_number VARCHAR(60);
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14,2) DEFAULT 0.00;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(14,2) DEFAULT 0.00;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS withholding_amount NUMERIC(14,2) DEFAULT 0.00;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'por_pagar'; -- 'pagado' | 'por_pagar' | 'parcial'
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(30) DEFAULT 'transferencia';
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL;

ALTER TABLE lab_jobs ADD COLUMN IF NOT EXISTS lab_cost NUMERIC(14,2) DEFAULT 0.00;
ALTER TABLE lab_jobs ADD COLUMN IF NOT EXISTS lab_invoice_number VARCHAR(60);
ALTER TABLE lab_jobs ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'por_pagar';

ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS cash_transfers NUMERIC(12,2) DEFAULT 0.00; -- Traslados/consignaciones a banco separados de cash_expenses

-- F. monthly_fixed_expenses (Incluye payment_method faltante + campos PUC/DIAN/Soporte)
-- CONVENCIÓN OBLIGATORIA: amount = Total Causado Bruto (subtotal_amount + tax_amount). El desembolso neto de Caja/Banco es (amount - withholding_amount).
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS payment_method VARCHAR(40) DEFAULT 'efectivo';
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS dian_concept_code VARCHAR(10);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS external_source VARCHAR(30); -- NULL | 'support_document' (evita doble contabilización)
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
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'active'; -- 'active' | 'por_pagar' | 'annulled'
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS created_by_user_id VARCHAR(100);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS created_by_user_name VARCHAR(150);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS annulled_reason TEXT;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS annulled_by VARCHAR(150);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS annulled_at TIMESTAMP;

-- G. Tesorería (Cuentas Bancarias del Negocio) & Planeación Empresarial
ALTER TABLE business_bank_accounts ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20);
ALTER TABLE business_bank_accounts ADD COLUMN IF NOT EXISTS initial_balance NUMERIC(14,2) DEFAULT 0.00;

ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20) DEFAULT '210530';
ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL;
ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS linked_entry_id UUID;
ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS creditor_nit VARCHAR(30);

ALTER TABLE enterprise_initial_investment ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20) DEFAULT '152405';
ALTER TABLE enterprise_initial_investment ADD COLUMN IF NOT EXISTS linked_entry_id UUID;

ALTER TABLE business_assets ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20) DEFAULT '152405';
ALTER TABLE business_liabilities ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20) DEFAULT '210530';

-- H. Empleados (Nómina Electrónica DIAN - nombres unificados con Plan Maestro)
ALTER TABLE employees ADD COLUMN IF NOT EXISTS document_type VARCHAR(10) DEFAULT 'CC';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS document_number VARCHAR(30);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS email VARCHAR(150);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS address VARCHAR(200);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS municipality_code VARCHAR(10);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS worker_type_code VARCHAR(10) DEFAULT '01'; -- '01'=Dependiente, '12'=Aprendiz SENA
ALTER TABLE employees ADD COLUMN IF NOT EXISTS worker_subtype_code VARCHAR(10) DEFAULT '00';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS integral_salary BOOLEAN DEFAULT FALSE;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS high_risk_pension BOOLEAN DEFAULT FALSE;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS eps_name VARCHAR(100);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS afp_name VARCHAR(100);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS arl_risk_level SMALLINT DEFAULT 1;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_name VARCHAR(100);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_account_type VARCHAR(20) DEFAULT 'ahorros'; -- 'ahorros' | 'corriente' | 'billetera'
ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_account_number VARCHAR(50);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS termination_date DATE;
```

---

## 2. 🌳 Seed Completo y Exacto del PUC Colombia (`src/data/pucColombiaSeed.ts`)

> **Regla:** Copiar exactamente este esquema y listado completo en `src/data/pucColombiaSeed.ts`. Todos los nodos padre (`level` 1, 2 y 3) están presentes en el array para que ninguna subcuenta quede huérfana y el árbol estilo Alegra funcione sin adaptaciones.

```typescript
export interface PucSeedAccount {
  puc_code: string;
  name: string;
  account_class: 1 | 2 | 3 | 4 | 5 | 6;
  level: 1 | 2 | 3 | 4;
  allows_entries: boolean;
  nature: 'debito' | 'credito';
  financial_statement: 'balance_general' | 'estado_resultados';
  parent_code: string | null;
  account_use:
    | 'ninguno'
    | 'bancos_efectivo'
    | 'bancos'
    | 'bancos_pasarela'
    | 'bancos_credito'
    | 'inventario'
    | 'propiedad_planta_equipo'
    | 'cxc'
    | 'cxp'
    | 'impuestos'
    | 'nomina';
  niif_reference: string;
  requires_third_party: boolean;
  requires_cost_center: boolean;
  is_reconcilable: boolean;
  tax_category: 'no_aplica' | 'iva_generado' | 'iva_descontable' | 'impoconsumo' | 'retefuente' | 'reteiva' | 'reteica';
  default_withholding_concept: 'honorarios' | 'servicios' | 'compras' | 'arriendo' | 'salarios' | null;
  category_key: string | null;
  dian_exogena_format: '1001' | '1005' | '1006' | '1007' | '1008' | '1009' | '1010' | null;
  dian_exogena_concept: string | null;
  default_tax_rate: number;
  deductible_pct: number;
}
```

### Listado Oficial PUC/NIIF Colombia (196 Nodos Exactos)

| `puc_code` | `name` | `class` | `lvl` | `entries` | `nature` | `statement` | `parent` | `account_use` | `niif_reference` | `3ro` | `concil` | `tax_cat` | `wh_concept` | `category_key` | `fmt` | `conc_dian` | `ded%` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `1` | ACTIVO | 1 | 1 | `false` | `debito` | `balance_general` | `null` | `ninguno` | Estado de Situación Financiera - Activos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `11` | Disponible | 1 | 2 | `false` | `debito` | `balance_general` | `1` | `ninguno` | NIIF PYMES Sec. 7 Efectivo y equivalentes | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `1105` | Caja | 1 | 3 | `false` | `debito` | `balance_general` | `11` | `bancos_efectivo` | Efectivo en caja | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `110505` | Caja General | 1 | 4 | `true` | `debito` | `balance_general` | `1105` | `bancos_efectivo` | Efectivo principal POS | `false` | `true` | `no_aplica` | `null` | `caja_general` | `null` | `null` | `100` |
| `110510` | Caja Menor | 1 | 4 | `true` | `debito` | `balance_general` | `1105` | `bancos_efectivo` | Fondo fijo caja menor | `false` | `true` | `no_aplica` | `null` | `caja_menor` | `null` | `null` | `100` |
| `1110` | Bancos | 1 | 3 | `false` | `debito` | `balance_general` | `11` | `bancos` | Depósitos en bancos corrientes | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `111005` | Bancos Nacionales (Cuentas Corrientes) | 1 | 4 | `true` | `debito` | `balance_general` | `1110` | `bancos` | Cuentas corrientes moneda nacional | `true` | `true` | `no_aplica` | `null` | `bancos` | `null` | `null` | `100` |
| `1115` | Remesas y Pasarelas en Tránsito | 1 | 3 | `false` | `debito` | `balance_general` | `11` | `bancos_pasarela` | Efectivo en tránsito / Adquirencias | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `111505` | Datáfono / Bold / Sistecrédito / Addi por Conciliar | 1 | 4 | `true` | `debito` | `balance_general` | `1115` | `bancos_pasarela` | Recaudos electrónicos pendientes de abono | `true` | `true` | `no_aplica` | `null` | `pasarelas_transito` | `null` | `null` | `100` |
| `1120` | Cuentas de Ahorro | 1 | 3 | `false` | `debito` | `balance_general` | `11` | `bancos` | Cuentas de ahorro y billeteras | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `112005` | Cuentas de Ahorro Nacionales y Billeteras (Nequi/Daviplata) | 1 | 4 | `true` | `debito` | `balance_general` | `1120` | `bancos` | Ahorros Bancolombia / Nequi / Daviplata | `true` | `true` | `no_aplica` | `null` | `bancos_ahorro` | `null` | `null` | `100` |
| `12` | Inversiones | 1 | 2 | `false` | `debito` | `balance_general` | `1` | `ninguno` | NIIF PYMES Sec. 11 Inversiones | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `1225` | Certificados | 1 | 3 | `false` | `debito` | `balance_general` | `12` | `ninguno` | Certificados financieros | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `122505` | Certificados de Depósito a Término (CDT) y Fiducuenta | 1 | 4 | `true` | `debito` | `balance_general` | `1225` | `ninguno` | Inversiones renta fija / reserva liquidez | `true` | `true` | `no_aplica` | `null` | `inversiones_cdt` | `1008` | `1318` | `100` |
| `13` | Deudores | 1 | 2 | `false` | `debito` | `balance_general` | `1` | `ninguno` | NIIF Sec. 11 Deudores comerciales y cuentas por cobrar | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `1305` | Clientes | 1 | 3 | `false` | `debito` | `balance_general` | `13` | `cxc` | Cartera clientes nacionales | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `130505` | Clientes Nacionales (Cartera y Cuotas) | 1 | 4 | `true` | `debito` | `balance_general` | `1305` | `cxc` | Cuentas por cobrar ventas a crédito | `true` | `false` | `no_aplica` | `null` | `cartera_clientes` | `1008` | `1315` | `100` |
| `1355` | Anticipo de Impuestos y Contribuciones | 1 | 3 | `false` | `debito` | `balance_general` | `13` | `impuestos` | Activos por impuestos corrientes | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `135515` | Retención en la Fuente (A favor) | 1 | 4 | `true` | `debito` | `balance_general` | `1355` | `impuestos` | Retenciones practicadas por clientes | `true` | `false` | `retefuente` | `null` | `retefuente_favor` | `1008` | `1318` | `100` |
| `135517` | Impuesto a las Ventas Retenido (ReteIVA a favor) | 1 | 4 | `true` | `debito` | `balance_general` | `1355` | `impuestos` | ReteIVA descontable | `true` | `false` | `reteiva` | `null` | `reteiva_favor` | `1008` | `1318` | `100` |
| `135518` | Impuesto de Industria y Comercio Retenido (ReteICA a favor) | 1 | 4 | `true` | `debito` | `balance_general` | `1355` | `impuestos` | ReteICA a favor | `true` | `false` | `reteica` | `null` | `reteica_favor` | `1008` | `1318` | `100` |
| `1365` | Cuentas por Cobrar a Trabajadores | 1 | 3 | `false` | `debito` | `balance_general` | `13` | `nomina` | Préstamos y anticipos laborales | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `136595` | Anticipos y Préstamos a Empleados | 1 | 4 | `true` | `debito` | `balance_general` | `1365` | `nomina` | Anticipos descontables en nómina | `true` | `false` | `no_aplica` | `null` | `anticipos_empleados` | `1008` | `1318` | `100` |
| `14` | Inventarios | 1 | 2 | `false` | `debito` | `balance_general` | `1` | `inventario` | NIIF PYMES Sec. 13 Inventarios | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `1435` | Mercancías No Fabricadas por la Empresa | 1 | 3 | `false` | `debito` | `balance_general` | `14` | `inventario` | Existencias disponibles para la venta | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `143501` | Inventario — Monturas y Gafas | 1 | 4 | `true` | `debito` | `balance_general` | `1435` | `inventario` | Inventario monturas oftálmicas y sol | `true` | `false` | `no_aplica` | `compras` | `inv_monturas` | `1001` | `5007` | `100` |
| `143502` | Inventario — Lentes Oftálmicos y Contacto | 1 | 4 | `true` | `debito` | `balance_general` | `1435` | `inventario` | Inventario lentes y líquidos | `true` | `false` | `no_aplica` | `compras` | `inv_lentes` | `1001` | `5007` | `100` |
| `143503` | Inventario — Accesorios, Estuches e Insumos | 1 | 4 | `true` | `debito` | `balance_general` | `1435` | `inventario` | Inventario comercio general | `true` | `false` | `no_aplica` | `compras` | `inv_insumos` | `1001` | `5007` | `100` |
| `15` | Propiedades, Planta y Equipo | 1 | 2 | `false` | `debito` | `balance_general` | `1` | `propiedad_planta_equipo` | NIIF PYMES Sec. 17 Propiedades, planta y equipo | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `1520` | Maquinaria y Equipo | 1 | 3 | `false` | `debito` | `balance_general` | `15` | `propiedad_planta_equipo` | Maquinaria clínica/taller | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `152005` | Equipos de Optometría, Tallado y Biseladora | 1 | 4 | `true` | `debito` | `balance_general` | `1520` | `propiedad_planta_equipo` | Autorrefractómetros, biseladoras, unidades | `true` | `false` | `no_aplica` | `compras` | `maquinaria` | `1001` | `5008` | `100` |
| `1524` | Equipo de Oficina | 1 | 3 | `false` | `debito` | `balance_general` | `15` | `propiedad_planta_equipo` | Mobiliario y equipo administrativo | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `152405` | Muebles, Enseres, Vitrinas y Estantería | 1 | 4 | `true` | `debito` | `balance_general` | `1524` | `propiedad_planta_equipo` | Activos fijos mobiliario tienda | `true` | `false` | `no_aplica` | `compras` | `activos_fijos` | `1001` | `5008` | `100` |
| `1528` | Equipo de Computación y Comunicación | 1 | 3 | `false` | `debito` | `balance_general` | `15` | `propiedad_planta_equipo` | Cómputo, POS y telecomunicaciones | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `152805` | Equipos de Cómputo, POS, Impresoras y Redes | 1 | 4 | `true` | `debito` | `balance_general` | `1528` | `propiedad_planta_equipo` | Computadores, datáfonos propios, POS | `true` | `false` | `no_aplica` | `compras` | `equipos_computo` | `1001` | `5008` | `100` |
| `1592` | Depreciación Acumulada (CR) | 1 | 3 | `false` | `credito` | `balance_general` | `15` | `propiedad_planta_equipo` | Depreciación acumulada NIIF | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `159215` | Depreciación Acumulada Maquinaria y Equipos | 1 | 4 | `true` | `credito` | `balance_general` | `1592` | `propiedad_planta_equipo` | Desgaste mensual activos fijos | `false` | `false` | `no_aplica` | `null` | `depreciacion` | `null` | `null` | `100` |
| `16` | Intangibles | 1 | 2 | `false` | `debito` | `balance_general` | `1` | `ninguno` | NIIF PYMES Sec. 18 Activos intangibles | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `1610` | Licencias, Marcas y Derechos | 1 | 3 | `false` | `debito` | `balance_general` | `16` | `ninguno` | Activos intangibles adquiridos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `161005` | Licencias de Software, Dominios y Marcas Registradas | 1 | 4 | `true` | `debito` | `balance_general` | `1610` | `ninguno` | Licencias capitalizables y registros SIC | `true` | `false` | `no_aplica` | `compras` | `intangibles` | `1001` | `5008` | `100` |
| `17` | Diferidos | 1 | 2 | `false` | `debito` | `balance_general` | `1` | `ninguno` | Gastos pagados por anticipado y cargos diferidos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `1705` | Gastos Pagados por Anticipado | 1 | 3 | `false` | `debito` | `balance_general` | `17` | `ninguno` | Seguros / arriendos pagados por anticipado | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `170520` | Seguros y Pólizas Pagadas por Anticipado | 1 | 4 | `true` | `debito` | `balance_general` | `1705` | `ninguno` | Pólizas anuales amortizables mes a mes | `true` | `false` | `no_aplica` | `null` | `seguros_anticipados` | `1001` | `5016` | `100` |
| `1710` | Cargos Diferidos | 1 | 3 | `false` | `debito` | `balance_general` | `17` | `ninguno` | Adecuaciones en propiedad ajena | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `171048` | Mejoras y Adecuaciones en Local Arrendado | 1 | 4 | `true` | `debito` | `balance_general` | `1710` | `ninguno` | CAPEX remodelación local arrendado | `true` | `false` | `no_aplica` | `servicios` | `adecuaciones` | `1001` | `5008` | `100` |
| `2` | PASIVO | 2 | 1 | `false` | `credito` | `balance_general` | `null` | `ninguno` | Estado de Situación Financiera - Pasivos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `21` | Obligaciones Financieras | 2 | 2 | `false` | `credito` | `balance_general` | `2` | `ninguno` | NIIF Sec. 11 Obligaciones financieras | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `2105` | Bancos Nacionales | 2 | 3 | `false` | `credito` | `balance_general` | `21` | `ninguno` | Créditos con entidades bancarias locales | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `210505` | Sobregiros Bancarios | 2 | 4 | `true` | `credito` | `balance_general` | `2105` | `bancos_credito` | Cupos sobregiro cuenta corriente | `true` | `true` | `no_aplica` | `null` | `sobregiros` | `1009` | `2206` | `100` |
| `210510` | Pagarés Bancarios | 2 | 4 | `true` | `credito` | `balance_general` | `2105` | `ninguno` | Obligaciones con pagaré | `true` | `false` | `no_aplica` | `null` | `pagares` | `1009` | `2206` | `100` |
| `210515` | Cartas de Crédito | 2 | 4 | `true` | `credito` | `balance_general` | `2105` | `ninguno` | Cartas de crédito bancarias | `true` | `false` | `no_aplica` | `null` | `cartas_credito` | `1009` | `2206` | `100` |
| `210520` | Aceptaciones Bancarias | 2 | 4 | `true` | `credito` | `balance_general` | `2105` | `ninguno` | Aceptaciones bancarias | `true` | `false` | `no_aplica` | `null` | `aceptaciones` | `1009` | `2206` | `100` |
| `210525` | Tarjetas con Entidades Bancarias (Crédito) | 2 | 4 | `true` | `credito` | `balance_general` | `2105` | `bancos_credito` | Tarjetas de crédito empresariales | `true` | `true` | `no_aplica` | `null` | `tarjetas_credito` | `1009` | `2206` | `100` |
| `210530` | Préstamos Bancarios | 2 | 4 | `true` | `credito` | `balance_general` | `2105` | `ninguno` | Créditos bancarios libre inversión/fomento | `true` | `false` | `no_aplica` | `null` | `prestamos_bancarios` | `1009` | `2206` | `100` |
| `2110` | Bancos del Exterior | 2 | 3 | `false` | `credito` | `balance_general` | `21` | `ninguno` | Financiación bancos extranjeros | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `211005` | Obligaciones con Bancos del Exterior | 2 | 4 | `true` | `credito` | `balance_general` | `2110` | `ninguno` | Deudas financieras exterior | `true` | `false` | `no_aplica` | `null` | `deuda_exterior` | `1009` | `2206` | `100` |
| `2120` | Compañías de Financiamiento Comercial | 2 | 3 | `false` | `credito` | `balance_general` | `21` | `ninguno` | Leasing y financieras no bancarias | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `212005` | Compañías de Financiamiento / Leasing Equipos | 2 | 4 | `true` | `credito` | `balance_general` | `2120` | `ninguno` | Leasing financiero maquinaria | `true` | `false` | `no_aplica` | `null` | `leasing` | `1009` | `2206` | `100` |
| `22` | Proveedores | 2 | 2 | `false` | `credito` | `balance_general` | `2` | `cxp` | NIIF Sec. 11 Cuentas comerciales por pagar | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `2205` | Proveedores Nacionales | 2 | 3 | `false` | `credito` | `balance_general` | `22` | `cxp` | Proveedores locales | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `220505` | Proveedores Nacionales — Mercancía / Monturas | 2 | 4 | `true` | `credito` | `balance_general` | `2205` | `cxp` | CxP compra inventario | `true` | `false` | `no_aplica` | `null` | `proveedores` | `1009` | `2201` | `100` |
| `220510` | Laboratorios Ópticos por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2205` | `cxp` | CxP talleres y biselado externo | `true` | `false` | `no_aplica` | `null` | `laboratorios_cxp` | `1009` | `2201` | `100` |
| `2210` | Proveedores del Exterior | 2 | 3 | `false` | `credito` | `balance_general` | `22` | `cxp` | Importación directa | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `221005` | Proveedores del Exterior (Importaciones) | 2 | 4 | `true` | `credito` | `balance_general` | `2210` | `cxp` | CxP importación monturas/equipos | `true` | `false` | `no_aplica` | `null` | `proveedores_ext` | `1009` | `2202` | `100` |
| `23` | Cuentas por Pagar | 2 | 2 | `false` | `credito` | `balance_general` | `2` | `cxp` | Acreedores y retenciones por pagar | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `2335` | Costos y Gastos por Pagar | 2 | 3 | `false` | `credito` | `balance_general` | `23` | `cxp` | Servicios y gastos causados por pagar | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `233525` | Honorarios por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2335` | `cxp` | CxP contadores/optómetras externos | `true` | `false` | `no_aplica` | `null` | `honorarios_cxp` | `1009` | `2203` | `100` |
| `233540` | Arrendamientos por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2335` | `cxp` | CxP canon mensual local | `true` | `false` | `no_aplica` | `null` | `arriendo_cxp` | `1009` | `2203` | `100` |
| `233550` | Servicios Públicos por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2335` | `cxp` | CxP energía/agua/internet | `true` | `false` | `no_aplica` | `null` | `servicios_cxp` | `1009` | `2203` | `100` |
| `233595` | Otros Costos y Gastos por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2335` | `cxp` | CxP gastos varios | `true` | `false` | `no_aplica` | `null` | `gastos_cxp` | `1009` | `2203` | `100` |
| `2365` | Retención en la Fuente por Pagar | 2 | 3 | `false` | `credito` | `balance_general` | `23` | `impuestos` | Formulario 350 DIAN | `false` | `false` | `retefuente` | `null` | `null` | `null` | `null` | `100` |
| `236505` | Retefuente Salarios y Pagos Laborales | 2 | 4 | `true` | `credito` | `balance_general` | `2365` | `impuestos` | Retención laboral | `true` | `false` | `retefuente` | `salarios` | `rete_salarios` | `1001` | `5001` | `100` |
| `236515` | Retefuente Honorarios | 2 | 4 | `true` | `credito` | `balance_general` | `2365` | `impuestos` | 10% o 11% | `true` | `false` | `retefuente` | `honorarios` | `rete_honorarios` | `1001` | `5002` | `100` |
| `236525` | Retefuente Servicios | 2 | 4 | `true` | `credito` | `balance_general` | `2365` | `impuestos` | 4% o 6% | `true` | `false` | `retefuente` | `servicios` | `rete_servicios` | `1001` | `5004` | `100` |
| `236530` | Retefuente Arrendamientos | 2 | 4 | `true` | `credito` | `balance_general` | `2365` | `impuestos` | 3.5% inmuebles | `true` | `false` | `retefuente` | `arriendo` | `rete_arriendo` | `1001` | `5005` | `100` |
| `236540` | Retefuente Compras | 2 | 4 | `true` | `credito` | `balance_general` | `2365` | `impuestos` | 2.5% o 3.5% | `true` | `false` | `retefuente` | `compras` | `rete_compras` | `1001` | `5007` | `100` |
| `236575` | Autorretención Especial en Renta | 2 | 4 | `true` | `credito` | `balance_general` | `2365` | `impuestos` | Decreto 2201 | `true` | `false` | `retefuente` | `null` | `autorretencion` | `null` | `null` | `100` |
| `2367` | Impuesto a las Ventas Retenido (ReteIVA) | 2 | 3 | `false` | `credito` | `balance_general` | `23` | `impuestos` | ReteIVA 15% por pagar | `false` | `false` | `reteiva` | `null` | `null` | `null` | `null` | `100` |
| `236701` | ReteIVA Practicado por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2367` | `impuestos` | ReteIVA régimen común/gran contribuyente | `true` | `false` | `reteiva` | `null` | `reteiva` | `1001` | `null` | `100` |
| `2368` | Impuesto de Industria y Comercio Retenido (ReteICA) | 2 | 3 | `false` | `credito` | `balance_general` | `23` | `impuestos` | ReteICA municipal | `false` | `false` | `reteica` | `null` | `null` | `null` | `null` | `100` |
| `236805` | ReteICA Practicado por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2368` | `impuestos` | ReteICA por pagar | `true` | `false` | `reteica` | `null` | `reteica` | `null` | `null` | `100` |
| `2370` | Retenciones y Aportes de Nómina | 2 | 3 | `false` | `credito` | `balance_general` | `23` | `nomina` | PILA seguridad social y parafiscales | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `237005` | Aportes Seguridad Social (EPS) | 2 | 4 | `true` | `credito` | `balance_general` | `2370` | `nomina` | Aportes salud por pagar | `true` | `false` | `no_aplica` | `null` | `seguridad_social_cxp` | `1009` | `2204` | `100` |
| `237006` | Aportes Administradoras de Riesgos (ARL) | 2 | 4 | `true` | `credito` | `balance_general` | `2370` | `nomina` | Aportes ARL por pagar | `true` | `false` | `no_aplica` | `null` | `arl_cxp` | `1009` | `2204` | `100` |
| `237010` | Aportes Parafiscales (CCF / SENA / ICBF) | 2 | 4 | `true` | `credito` | `balance_general` | `2370` | `nomina` | Parafiscales por pagar | `true` | `false` | `no_aplica` | `null` | `parafiscales_cxp` | `1009` | `2204` | `100` |
| `2380` | Acreedores Varios | 2 | 3 | `false` | `credito` | `balance_general` | `23` | `nomina` | Fondos de pensiones y acreedores | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `238030` | Fondos de Cesantías y Pensiones (AFP) por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2380` | `nomina` | Pensión empleado + empleador por pagar | `true` | `false` | `no_aplica` | `null` | `fondos_cxp` | `1009` | `2204` | `100` |
| `24` | Impuestos, Gravámenes y Tasas | 2 | 2 | `false` | `credito` | `balance_general` | `2` | `impuestos` | NIIF Sec. 29 Pasivos por impuestos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `2404` | De Renta y Complementarios | 2 | 3 | `false` | `credito` | `balance_general` | `24` | `impuestos` | Impuesto de renta | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `240405` | Impuesto de Renta y Complementarios por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2404` | `impuestos` | Renta / Simple por pagar | `true` | `false` | `no_aplica` | `null` | `renta_cxp` | `1009` | `2207` | `100` |
| `2408` | Impuesto sobre las Ventas por Pagar (IVA) | 2 | 3 | `false` | `credito` | `balance_general` | `24` | `impuestos` | Formulario 300 DIAN | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `240801` | IVA Generado por Pagar (Ventas) | 2 | 4 | `true` | `credito` | `balance_general` | `2408` | `impuestos` | IVA cobrado en ventas | `true` | `false` | `iva_generado` | `null` | `iva_generado` | `1006` | `null` | `100` |
| `240802` | IVA Descontable (Compras y Gastos — DB) | 2 | 4 | `true` | `debito` | `balance_general` | `2408` | `impuestos` | IVA descontable compras/gastos | `true` | `false` | `iva_descontable` | `null` | `iva_descontable` | `1005` | `null` | `100` |
| `2412` | De Industria y Comercio | 2 | 3 | `false` | `credito` | `balance_general` | `24` | `impuestos` | ICA municipal | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `241205` | Impuesto de Industria y Comercio (ICA) por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2412` | `impuestos` | ICA por pagar | `true` | `false` | `no_aplica` | `null` | `ica_cxp` | `1009` | `2207` | `100` |
| `2495` | Otros Impuestos | 2 | 3 | `false` | `credito` | `balance_general` | `24` | `impuestos` | Impoconsumo y otros | `false` | `false` | `impoconsumo` | `null` | `null` | `null` | `null` | `100` |
| `249505` | Impuesto Nacional al Consumo (8%) | 2 | 4 | `true` | `credito` | `balance_general` | `2495` | `impuestos` | Impoconsumo restaurante/bar | `true` | `false` | `impoconsumo` | `null` | `impoconsumo` | `1006` | `null` | `100` |
| `25` | Obligaciones Laborales | 2 | 2 | `false` | `credito` | `balance_general` | `2` | `nomina` | NIIF Sec. 28 Beneficios a empleados | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `2505` | Salarios por Pagar | 2 | 3 | `false` | `credito` | `balance_general` | `25` | `nomina` | Nómina neta por pagar | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `250505` | Salarios y Nómina por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2505` | `nomina` | Saldo neto nómina del mes | `true` | `false` | `no_aplica` | `null` | `nomina_cxp` | `1009` | `2204` | `100` |
| `2510` | Cesantías Consolidadas | 2 | 3 | `false` | `credito` | `balance_general` | `25` | `nomina` | Cesantías consolidadas | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `251005` | Cesantías Consolidadas por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2510` | `nomina` | Cesantías consolidadas | `true` | `false` | `no_aplica` | `null` | `cesantias_cxp` | `1009` | `2204` | `100` |
| `2515` | Intereses sobre Cesantías | 2 | 3 | `false` | `credito` | `balance_general` | `25` | `nomina` | 12% anual cesantías | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `251505` | Intereses sobre Cesantías por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2515` | `nomina` | Intereses cesantías | `true` | `false` | `no_aplica` | `null` | `int_cesantias_cxp` | `1009` | `2204` | `100` |
| `2520` | Prima de Servicios | 2 | 3 | `false` | `credito` | `balance_general` | `25` | `nomina` | Prima legal junio/diciembre | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `252005` | Prima de Servicios por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2520` | `nomina` | Prima por pagar | `true` | `false` | `no_aplica` | `null` | `prima_cxp` | `1009` | `2204` | `100` |
| `2525` | Vacaciones Consolidadas | 2 | 3 | `false` | `credito` | `balance_general` | `25` | `nomina` | Vacaciones causadas | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `252505` | Vacaciones Consolidadas por Pagar | 2 | 4 | `true` | `credito` | `balance_general` | `2525` | `nomina` | Vacaciones por pagar | `true` | `false` | `no_aplica` | `null` | `vacaciones_cxp` | `1009` | `2204` | `100` |
| `26` | Pasivos Estimados y Provisiones | 2 | 2 | `false` | `credito` | `balance_general` | `2` | `nomina` | NIIF Sec. 21 Provisiones | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `2610` | Para Obligaciones Laborales | 2 | 3 | `false` | `credito` | `balance_general` | `26` | `nomina` | Provisiones mensuales prestaciones | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `261005` | Provisiones Prestaciones Sociales | 2 | 4 | `true` | `credito` | `balance_general` | `2610` | `nomina` | Prima/Cesantías/Vacaciones mes | `true` | `false` | `no_aplica` | `null` | `provisiones_nomina` | `null` | `null` | `100` |
| `28` | Otros Pasivos | 2 | 2 | `false` | `credito` | `balance_general` | `2` | `cxc` | Anticipos y avances recibidos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `2805` | Anticipos y Avances Recibidos | 2 | 3 | `false` | `credito` | `balance_general` | `28` | `cxc` | Abonos de clientes antes de facturar | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `280505` | Anticipos / Señas de Clientes por Trabajos en Curso | 2 | 4 | `true` | `credito` | `balance_general` | `2805` | `cxc` | Señas de trabajos de lentes aún sin entregar | `true` | `false` | `no_aplica` | `null` | `anticipos_clientes` | `1009` | `2208` | `100` |
| `3` | PATRIMONIO | 3 | 1 | `false` | `credito` | `balance_general` | `null` | `ninguno` | Estado de Situación Financiera - Patrimonio | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `31` | Capital Social | 3 | 2 | `false` | `credito` | `balance_general` | `3` | `ninguno` | NIIF Sec. 22 Pasivos y Patrimonio | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `3105` | Capital Suscrito y Pagado | 3 | 3 | `false` | `credito` | `balance_general` | `31` | `ninguno` | Aportes socios/accionistas | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `310505` | Capital Social / Aportes Iniciales de Socios | 3 | 4 | `true` | `credito` | `balance_general` | `3105` | `ninguno` | Capital inicial y saldos apertura | `true` | `false` | `no_aplica` | `null` | `capital_social` | `1010` | `3001` | `100` |
| `33` | Reservas | 3 | 2 | `false` | `credito` | `balance_general` | `3` | `ninguno` | Reservas estatutarias/legales | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `3305` | Reservas Obligatorias | 3 | 3 | `false` | `credito` | `balance_general` | `33` | `ninguno` | Reserva legal 10% | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `330505` | Reserva Legal (10%) | 3 | 4 | `true` | `credito` | `balance_general` | `3305` | `ninguno` | Reserva legal Código de Comercio | `false` | `false` | `no_aplica` | `null` | `reserva_legal` | `null` | `null` | `100` |
| `36` | Resultados del Ejercicio | 3 | 2 | `false` | `credito` | `balance_general` | `3` | `ninguno` | Cierre contable anual | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `3605` | Utilidad del Ejercicio | 3 | 3 | `false` | `credito` | `balance_general` | `36` | `ninguno` | Resultado positivo del año | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `360505` | Utilidad del Ejercicio | 3 | 4 | `true` | `credito` | `balance_general` | `3605` | `ninguno` | Utilidad neta anual | `false` | `false` | `no_aplica` | `null` | `utilidad_ejercicio` | `null` | `null` | `100` |
| `3610` | Pérdida del Ejercicio | 3 | 3 | `false` | `debito` | `balance_general` | `36` | `ninguno` | Resultado negativo del año | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `361005` | Pérdida del Ejercicio (Naturaleza DB) | 3 | 4 | `true` | `debito` | `balance_general` | `3610` | `ninguno` | Pérdida neta anual | `false` | `false` | `no_aplica` | `null` | `perdida_ejercicio` | `null` | `null` | `100` |
| `37` | Resultados de Ejercicios Anteriores | 3 | 2 | `false` | `credito` | `balance_general` | `3` | `ninguno` | Utilidades acumuladas | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `3705` | Utilidades Acumuladas | 3 | 3 | `false` | `credito` | `balance_general` | `37` | `ninguno` | Resultados años previos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `370505` | Utilidades Acumuladas de Ejercicios Anteriores | 3 | 4 | `true` | `credito` | `balance_general` | `3705` | `ninguno` | Resultados retenidos | `false` | `false` | `no_aplica` | `null` | `utilidades_acumuladas` | `null` | `null` | `100` |
| `4` | INGRESOS | 4 | 1 | `false` | `credito` | `estado_resultados` | `null` | `ninguno` | NIIF Sec. 23 Ingresos de actividades ordinarias | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `41` | Operacionales | 4 | 2 | `false` | `credito` | `estado_resultados` | `4` | `ninguno` | Ingresos actividad principal | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `4135` | Comercio al por Mayor y al por Menor | 4 | 3 | `false` | `credito` | `estado_resultados` | `41` | `ninguno` | Venta de mercancía | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `413501` | Ingresos Venta de Monturas y Gafas | 4 | 4 | `true` | `credito` | `estado_resultados` | `4135` | `ninguno` | Ingresos monturas y gafas sol | `true` | `false` | `no_aplica` | `null` | `venta_monturas` | `1007` | `4001` | `100` |
| `413502` | Ingresos Venta de Lentes Oftálmicos | 4 | 4 | `true` | `credito` | `estado_resultados` | `4135` | `ninguno` | Ingresos lentes formulados/contacto | `true` | `false` | `no_aplica` | `null` | `venta_lentes` | `1007` | `4001` | `100` |
| `413503` | Ingresos Venta Accesorios y Comercio General | 4 | 4 | `true` | `credito` | `estado_resultados` | `4135` | `ninguno` | Otros productos comerciales | `true` | `false` | `no_aplica` | `null` | `venta_general` | `1007` | `4001` | `100` |
| `4165` | Servicios Sociales y de Salud | 4 | 3 | `false` | `credito` | `estado_resultados` | `41` | `ninguno` | Servicios clínicos/optometría | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `416501` | Ingresos Servicios de Optometría y Consultas | 4 | 4 | `true` | `credito` | `estado_resultados` | `4165` | `ninguno` | Exámenes visuales excluidos de IVA | `true` | `false` | `no_aplica` | `null` | `servicios_salud` | `1007` | `4001` | `100` |
| `4175` | Devoluciones en Ventas (DB) | 4 | 3 | `false` | `debito` | `estado_resultados` | `41` | `ninguno` | Menor valor de ingresos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `417501` | Devoluciones / Notas Crédito en Ventas | 4 | 4 | `true` | `debito` | `estado_resultados` | `4175` | `ninguno` | Devoluciones y descuentos en ventas | `true` | `false` | `no_aplica` | `null` | `devoluciones` | `1007` | `4004` | `100` |
| `42` | No Operacionales | 4 | 2 | `false` | `credito` | `estado_resultados` | `4` | `ninguno` | Otros ingresos NIIF | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `4210` | Financieros | 4 | 3 | `false` | `credito` | `estado_resultados` | `42` | `ninguno` | Rendimientos bancarios | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `421005` | Rendimientos Financieros e Intereses | 4 | 4 | `true` | `credito` | `estado_resultados` | `4210` | `ninguno` | Intereses cuentas ahorro / CDT | `true` | `false` | `no_aplica` | `null` | `rendimientos_fin` | `1007` | `4002` | `100` |
| `4295` | Diversos | 4 | 3 | `false` | `credito` | `estado_resultados` | `42` | `ninguno` | Sobrantes y aprovechamientos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `429581` | Ajuste al Peso y Sobrantes de Caja | 4 | 4 | `true` | `credito` | `estado_resultados` | `4295` | `ninguno` | Aprovechamientos / redondeos | `false` | `false` | `no_aplica` | `null` | `aprovechamientos` | `1007` | `4002` | `100` |
| `5` | GASTOS | 5 | 1 | `false` | `debito` | `estado_resultados` | `null` | `ninguno` | Estado de Resultados Integral - Gastos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `51` | Operacionales de Administración | 5 | 2 | `false` | `debito` | `estado_resultados` | `5` | `ninguno` | Gastos administrativos por sede | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `5105` | Gastos de Personal (Administración) | 5 | 3 | `false` | `debito` | `estado_resultados` | `51` | `nomina` | Nómina y seguridad social | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `510506` | Sueldos y Salarios | 5 | 4 | `true` | `debito` | `estado_resultados` | `5105` | `nomina` | Sueldo básico | `true` | `false` | `no_aplica` | `salarios` | `nomina_sueldos` | `1001` | `5001` | `100` |
| `510515` | Horas Extras y Recargos | 5 | 4 | `true` | `debito` | `estado_resultados` | `5105` | `nomina` | Extras, dominicales, nocturnos | `true` | `false` | `no_aplica` | `salarios` | `nomina_extras` | `1001` | `5001` | `100` |
| `510527` | Auxilio de Transporte | 5 | 4 | `true` | `debito` | `estado_resultados` | `5105` | `nomina` | Auxilio legal de transporte | `true` | `false` | `no_aplica` | `null` | `nomina_transporte` | `1001` | `5001` | `100` |
| `510530` | Cesantías e Intereses sobre Cesantías | 5 | 4 | `true` | `debito` | `estado_resultados` | `5105` | `nomina` | Provisión/pago cesantías e intereses | `true` | `false` | `no_aplica` | `null` | `nomina_cesantias` | `1001` | `5001` | `100` |
| `510536` | Prima de Servicios y Vacaciones | 5 | 4 | `true` | `debito` | `estado_resultados` | `5105` | `nomina` | Prestaciones sociales | `true` | `false` | `no_aplica` | `null` | `nomina_prestaciones` | `1001` | `5001` | `100` |
| `510568` | Aportes Seguridad Social (EPS/AFP/ARL) y Parafiscales | 5 | 4 | `true` | `debito` | `estado_resultados` | `5105` | `nomina` | Aportes patronales PILA | `true` | `false` | `no_aplica` | `null` | `nomina_aportes` | `1001` | `5010` | `100` |
| `5110` | Honorarios | 5 | 3 | `false` | `debito` | `estado_resultados` | `51` | `ninguno` | Servicios profesionales | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `511025` | Asesoría Contable, Jurídica y Auditoría | 5 | 4 | `true` | `debito` | `estado_resultados` | `5110` | `ninguno` | Contador / asesor externo | `true` | `false` | `no_aplica` | `honorarios` | `honorarios_contables` | `1001` | `5002` | `100` |
| `511030` | Honorarios Profesionales Optómetras / Médicos Externos | 5 | 4 | `true` | `debito` | `estado_resultados` | `5110` | `ninguno` | Consultas médicas por prestación servicios | `true` | `false` | `no_aplica` | `honorarios` | `honorarios_medicos` | `1001` | `5002` | `100` |
| `5115` | Impuestos | 5 | 3 | `false` | `debito` | `estado_resultados` | `51` | `impuestos` | Impuestos asumidos deducibles | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `511505` | Impuesto de Industria y Comercio (ICA) / Cámara / Tasas | 5 | 4 | `true` | `debito` | `estado_resultados` | `5115` | `impuestos` | ICA, avisos y tableros, renovación mercantil | `true` | `false` | `no_aplica` | `null` | `impuestos` | `1001` | `5015` | `100` |
| `5120` | Arrendamientos | 5 | 3 | `false` | `debito` | `estado_resultados` | `51` | `ninguno` | Cánones de arrendamiento | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `512010` | Arrendamiento de Local / Construcciones | 5 | 4 | `true` | `debito` | `estado_resultados` | `5120` | `ninguno` | Canon mensual local comercial | `true` | `false` | `no_aplica` | `arriendo` | `arriendo` | `1001` | `5005` | `100` |
| `5130` | Seguros | 5 | 3 | `false` | `debito` | `estado_resultados` | `51` | `ninguno` | Pólizas del establecimiento | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `513025` | Seguros (Incendio, Robo, Responsabilidad Civil) | 5 | 4 | `true` | `debito` | `estado_resultados` | `5130` | `ninguno` | Primas de seguros | `true` | `false` | `no_aplica` | `null` | `seguros` | `1001` | `5016` | `100` |
| `5135` | Servicios | 5 | 3 | `false` | `debito` | `estado_resultados` | `51` | `ninguno` | Servicios públicos y tecnológicos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `513525` | Acueducto, Alcantarillado y Energía Eléctrica | 5 | 4 | `true` | `debito` | `estado_resultados` | `5135` | `ninguno` | Servicios públicos del local | `true` | `false` | `no_aplica` | `null` | `servicios_publicos` | `1001` | `5004` | `100` |
| `513535` | Teléfono, Internet, Hosting y Licencias SaaS | 5 | 4 | `true` | `debito` | `estado_resultados` | `5135` | `ninguno` | Fibra óptica, telefonía y software | `true` | `false` | `no_aplica` | `servicios` | `internet_software` | `1001` | `5004` | `100` |
| `5140` | Gastos Legales | 5 | 3 | `false` | `debito` | `estado_resultados` | `51` | `ninguno` | Trámites legales y notariales | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `514005` | Gastos Legales (Notaría, Registro Mercantil, Trámites) | 5 | 4 | `true` | `debito` | `estado_resultados` | `5140` | `ninguno` | Notaría y cámara comercio | `true` | `false` | `no_aplica` | `null` | `gastos_legales` | `1001` | `5016` | `100` |
| `5145` | Mantenimiento y Reparaciones | 5 | 3 | `false` | `debito` | `estado_resultados` | `51` | `ninguno` | Mantenimiento preventivo/correctivo | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `514520` | Mantenimiento, Adecuaciones y Reparaciones | 5 | 4 | `true` | `debito` | `estado_resultados` | `5145` | `ninguno` | Mantenimiento equipos y local | `true` | `false` | `no_aplica` | `servicios` | `mantenimiento` | `1001` | `5004` | `100` |
| `5160` | Depreciaciones | 5 | 3 | `false` | `debito` | `estado_resultados` | `51` | `ninguno` | Gasto depreciación mensual | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `516015` | Depreciaciones (Maquinaria, Muebles y Cómputo) | 5 | 4 | `true` | `debito` | `estado_resultados` | `5160` | `ninguno` | Depreciación NIIF vs Fiscal | `false` | `false` | `no_aplica` | `null` | `depreciacion_gasto` | `1001` | `5020` | `100` |
| `5195` | Diversos Administrativos | 5 | 3 | `false` | `debito` | `estado_resultados` | `51` | `ninguno` | Gastos operativos menores | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `519525` | Elementos de Aseo, Cafetería e Insumos Operativos | 5 | 4 | `true` | `debito` | `estado_resultados` | `5195` | `ninguno` | Café, aseo e insumos generales | `true` | `false` | `no_aplica` | `compras` | `insumos_aseo` | `1001` | `5016` | `100` |
| `519530` | Útiles, Papelería y Fotocopias | 5 | 4 | `true` | `debito` | `estado_resultados` | `5195` | `ninguno` | Papelería, tóner, sobres | `true` | `false` | `no_aplica` | `compras` | `papeleria` | `1001` | `5016` | `100` |
| `519545` | Transporte, Fletes, Envíos y Domicilios | 5 | 4 | `true` | `debito` | `estado_resultados` | `5195` | `ninguno` | Mensajería, envíos, domicilios | `true` | `false` | `no_aplica` | `servicios` | `transporte_fletes` | `1001` | `5004` | `100` |
| `52` | Operacionales de Ventas | 5 | 2 | `false` | `debito` | `estado_resultados` | `5` | `ninguno` | Gastos comerciales y marketing | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `5205` | Gastos de Personal (Ventas) | 5 | 3 | `false` | `debito` | `estado_resultados` | `52` | `nomina` | Comisiones de venta | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `520518` | Comisiones a Vendedores y Asesores Comerciales | 5 | 4 | `true` | `debito` | `estado_resultados` | `5205` | `nomina` | Comisiones comerciales | `true` | `false` | `no_aplica` | `salarios` | `comisiones_ventas` | `1001` | `5001` | `100` |
| `5295` | Diversos de Ventas | 5 | 3 | `false` | `debito` | `estado_resultados` | `52` | `ninguno` | Gastos de mercadeo y venta | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `529560` | Publicidad, Pauta Digital (Meta/Google) y Marketing | 5 | 4 | `true` | `debito` | `estado_resultados` | `5295` | `ninguno` | Pauta, volantes, material POP | `true` | `false` | `no_aplica` | `servicios` | `publicidad` | `1001` | `5004` | `100` |
| `529595` | Otros Gastos Operativos de Venta | 5 | 4 | `true` | `debito` | `estado_resultados` | `5295` | `ninguno` | Gastos diversos de ventas | `true` | `false` | `no_aplica` | `null` | `otros` | `1001` | `5016` | `100` |
| `53` | Gastos No Operacionales | 5 | 2 | `false` | `debito` | `estado_resultados` | `5` | `ninguno` | Gastos financieros y extraordinarios | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `5305` | Financieros | 5 | 3 | `false` | `debito` | `estado_resultados` | `53` | `ninguno` | Costos bancarios e intereses | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `530505` | Cuotas de Manejo y Gastos Bancarios | 5 | 4 | `true` | `debito` | `estado_resultados` | `5305` | `ninguno` | Manejo de cuentas y transferencias | `true` | `false` | `no_aplica` | `null` | `gastos_bancarios` | `1001` | `5006` | `100` |
| `530515` | Comisiones Datáfono, Addi, Sistecrédito y Pasarelas | 5 | 4 | `true` | `debito` | `estado_resultados` | `5305` | `ninguno` | Descuento adquirencia / financiación | `true` | `false` | `no_aplica` | `null` | `comisiones_pasarela` | `1001` | `5004` | `100` |
| `530520` | Intereses sobre Préstamos Bancarios | 5 | 4 | `true` | `debito` | `estado_resultados` | `5305` | `ninguno` | Intereses corrientes créditos `2105` | `true` | `false` | `no_aplica` | `null` | `intereses_bancarios` | `1001` | `5006` | `100` |
| `530595` | Gravamen a los Movimientos Financieros (GMF 4x1000) | 5 | 4 | `true` | `debito` | `estado_resultados` | `5305` | `ninguno` | Art. 115 E.T. (50% deducible en Renta) | `true` | `false` | `no_aplica` | `null` | `gmf_4x1000` | `1001` | `5015` | **`50`** |
| `5395` | Gastos Diversos / No Deducibles Fiscalmente | 5 | 3 | `false` | `debito` | `estado_resultados` | `53` | `ninguno` | Conciliación Fiscal NIIF vs DIAN | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `0` |
| `539520` | Multas, Sanciones, Litigios y Gastos Sin Soporte DIAN | 5 | 4 | `true` | `debito` | `estado_resultados` | `5395` | `ninguno` | Gasto real de caja pero **0% deducible** | `true` | `false` | `no_aplica` | `null` | `no_deducibles` | `1001` | `5016` | **`0`** |
| `6` | COSTOS DE VENTAS | 6 | 1 | `false` | `debito` | `estado_resultados` | `null` | `ninguno` | Costo directo de mercancía y servicio | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `61` | Costo de Ventas y Prestación de Servicios | 6 | 2 | `false` | `debito` | `estado_resultados` | `6` | `ninguno` | Costo directo operativo | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `6135` | Comercio al por Mayor y al por Menor | 6 | 3 | `false` | `debito` | `estado_resultados` | `61` | `ninguno` | Costo inventario vendido | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `613501` | Costo de Ventas — Monturas y Mercancía Vendida | 6 | 4 | `true` | `debito` | `estado_resultados` | `6135` | `ninguno` | Descarga automática de `1435xx` al vender | `true` | `false` | `no_aplica` | `null` | `costo_mercancia` | `1001` | `5007` | `100` |
| `613502` | Costo de Ventas — Laboratorio de Lentes | 6 | 4 | `true` | `debito` | `estado_resultados` | `6135` | `ninguno` | Costo `lab_jobs` y tallado de lentes | `true` | `false` | `no_aplica` | `null` | `costo_laboratorio` | `1001` | `5004` | `100` |
| `6165` | Servicios Sociales y de Salud | 6 | 3 | `false` | `debito` | `estado_resultados` | `61` | `ninguno` | Costo directo servicios clínicos | `false` | `false` | `no_aplica` | `null` | `null` | `null` | `null` | `100` |
| `616501` | Costo de Prestación de Servicios Clínicos / Optometría | 6 | 4 | `true` | `debito` | `estado_resultados` | `6165` | `ninguno` | Insumos directos por consulta | `true` | `false` | `no_aplica` | `null` | `costo_servicios` | `1001` | `5004` | `100` |

> **Set `requires_cost_center = true`** (en cuentas `41xx`, `51xx`, `52xx`, `61xx`) automáticamente cuando el tenant tenga sucursales hijas (`SELECT COUNT(*) FROM clients WHERE parent_client_id = $1 > 0`).

### 2.1. Catálogo UX de Categorías de Gasto (`EXPENSE_CATEGORY_MAP`)

En `SaaSErpExpenses.tsx` y `POST /fixed-expenses`, el usuario ve la etiqueta amigable; el sistema asigna automáticamente `puc_code` y `dian_concept_code`:

```typescript
export const EXPENSE_CATEGORY_MAP = [
  { key: 'arriendo',             label: 'Arriendo / Local',                  puc_code: '512010', dian_concept: '5005', default_type: 'fijo',      suggest_wh: 'arriendo',   deductible_pct: 100 },
  { key: 'servicios_publicos',   label: 'Servicios Públicos (Agua/Luz)',     puc_code: '513525', dian_concept: '5004', default_type: 'fijo',      suggest_wh: null,         deductible_pct: 100 },
  { key: 'internet_software',    label: 'Internet, Telefonía y Software',    puc_code: '513535', dian_concept: '5004', default_type: 'fijo',      suggest_wh: 'servicios',  deductible_pct: 100 },
  { key: 'nomina_sueldos',       label: 'Nómina y Salarios',                 puc_code: '510506', dian_concept: '5001', default_type: 'fijo',      suggest_wh: 'salarios',   deductible_pct: 100 },
  { key: 'honorarios_medicos',   label: 'Honorarios Médicos / Optometría',   puc_code: '511030', dian_concept: '5002', default_type: 'ocasional', suggest_wh: 'honorarios', deductible_pct: 100 },
  { key: 'honorarios_contables', label: 'Honorarios Contables / Legales',    puc_code: '511025', dian_concept: '5002', default_type: 'fijo',      suggest_wh: 'honorarios', deductible_pct: 100 },
  { key: 'papeleria',            label: 'Papelería y Útiles de Oficina',     puc_code: '519530', dian_concept: '5016', default_type: 'ocasional', suggest_wh: 'compras',    deductible_pct: 100 },
  { key: 'insumos_aseo',         label: 'Aseo, Cafetería e Insumos',         puc_code: '519525', dian_concept: '5016', default_type: 'ocasional', suggest_wh: 'compras',    deductible_pct: 100 },
  { key: 'mantenimiento',        label: 'Mantenimiento y Reparaciones',      puc_code: '514520', dian_concept: '5004', default_type: 'ocasional', suggest_wh: 'servicios',  deductible_pct: 100 },
  { key: 'transporte_fletes',    label: 'Transporte, Envíos y Domicilios',   puc_code: '519545', dian_concept: '5004', default_type: 'ocasional', suggest_wh: 'servicios',  deductible_pct: 100 },
  { key: 'publicidad',           label: 'Publicidad y Pauta Digital',        puc_code: '529560', dian_concept: '5004', default_type: 'ocasional', suggest_wh: 'servicios',  deductible_pct: 100 },
  { key: 'comisiones_ventas',    label: 'Comisiones a Vendedores',           puc_code: '520518', dian_concept: '5001', default_type: 'ocasional', suggest_wh: 'salarios',   deductible_pct: 100 },
  { key: 'impuestos',            label: 'Impuestos Asumidos (ICA / Cámara)', puc_code: '511505', dian_concept: '5015', default_type: 'ocasional', suggest_wh: null,         deductible_pct: 100 },
  { key: 'gastos_bancarios',     label: 'Cuotas de Manejo y Bancarios',      puc_code: '530505', dian_concept: '5006', default_type: 'fijo',      suggest_wh: null,         deductible_pct: 100 },
  { key: 'comisiones_pasarela',  label: 'Comisiones Datáfono / Addi / Bold', puc_code: '530515', dian_concept: '5004', default_type: 'ocasional', suggest_wh: null,         deductible_pct: 100 },
  { key: 'gmf_4x1000',           label: 'GMF 4x1000 Bancario (50% ded.)',    puc_code: '530595', dian_concept: '5015', default_type: 'ocasional', suggest_wh: null,         deductible_pct: 50  },
  { key: 'no_deducibles',        label: 'Multas / Gastos Sin Soporte DIAN',  puc_code: '539520', dian_concept: '5016', default_type: 'ocasional', suggest_wh: null,         deductible_pct: 0   },
  { key: 'otros',                label: 'Otros Gastos Operativos',           puc_code: '529595', dian_concept: '5016', default_type: 'ocasional', suggest_wh: null,         deductible_pct: 100 }
];
```

### 2.2. Sugerencias Paramétricas de Retefuente (Editables en UI)

| Concepto | `puc_code` Pasivo | Tasa Referencial Sugerida | Nota Operativa (Solo aplica si `client.is_withholding_agent = true`) |
| :--- | :---: | :---: | :--- |
| `honorarios` | `236515` | `10%` (PN no declarante) / `11%` (PJ o PN declarante) | Permite seleccionar `0%`, `10%` o `11%` sin quemar porcentaje fijo. |
| `servicios` | `236525` | `4%` (declarante) / `6%` (no declarante) | Sujeto a base mínima UVT vigente o régimen simple (exento de retención). |
| `arriendo` | `236530` | `3.5%` | Aplica sobre arrendamiento de bienes inmuebles. |
| `compras` | `236540` | `2.5%` (declarante) / `3.5%` (no declarante) | Editable a `0%` si proveedor es Régimen Simple o bajo tope UVT. |

---

## 3. ⚙️ Especificación de Helpers, Permisos y Endpoints (`src/server.ts`)

### 3.1. Corrección de Fecha Local Colombia y Rangos (`src/server.ts`)

Reemplazar todo `new Date().toISOString().split('T')[0]` y el parsing UTC dentro de `getAccountingDateRange`:

```typescript
export function getTenantLocalDateStr(timeZone = 'America/Bogota'): string {
  // 'en-CA' devuelve exactamente 'YYYY-MM-DD'
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
}

// Reemplazo seguro para getAccountingDateRange (trabajando solo con calendario 'YYYY-MM-DD' local)
```

### 3.2. Permisos y Auditoría (`ROLE_PERMISSIONS` + `logReqAudit`)

1. En `ROLE_PERMISSIONS` (`src/server.ts` líneas 2214–2223): mantener `registro_gastos` solo si el admin habilita al cajero/recepción crear gastos de caja menor, pero **bloquear por middleware en backend**:
   - `DELETE /api/clients/:clientId/fixed-expenses/:id`:
     - **Solo roles `['admin', 'superadmin', 'contabilidad']`** (`403` a vendedor/recepción).
     - Exigir `{ reason: string }` en body (`>= 5` caracteres).
     - Verificar `accounting_period_locks` del mes del gasto (`403` si está cerrado).
     - **Prohibido `DELETE FROM monthly_fixed_expenses`**: ejecutar `UPDATE monthly_fixed_expenses SET status = 'annulled', annulled_reason = $1, annulled_by = $2, annulled_at = NOW() WHERE id = $3 AND client_id = $4`.
     - Si tiene asiento en `accounting_entries`, crear asiento de reversión automática (`accountingService.reverseEntryForSource`).
     - Llamar `await logReqAudit(req, clientId, 'ANULAR_GASTO', 'Contabilidad', ..., { id, reason, amount }, 'expense', id)`.
   - `PUT /api/clients/:clientId/fixed-expenses/:id`:
     - Si el rol NO está en `['admin', 'superadmin', 'contabilidad']`, devolver `403` al intentar modificar `amount`, `expense_date`, `payment_method`, `puc_code`, `dian_concept_code`, `third_party_doc_number` o `tax_amount`.
   - `POST /api/clients/:clientId/fixed-expenses`:
     - Validar `Number.isFinite(Number(amount)) && Number(amount) > 0` (`400` si `<= 0`).
     - Validar mes abierto en `accounting_period_locks`.

### 3.3. Contratos Exactos de Endpoints

| Método y Ruta | Roles | Validaciones & Comportamiento Clave |
| :--- | :--- | :--- |
| `GET /api/clients/:clientId/accounting/accounts` | `admin, superadmin, contabilidad, vendedor` (lectura) | Parámetros `?tree=true&class=&search=&allowsEntriesOnly=`. `search` filtra por `puc_code`, `name` o `niif_reference`. Si no tiene cuentas, ejecuta `seedAccountingAccountsForClient` idempotente. |
| `POST /api/clients/:clientId/accounting/accounts` | `admin, superadmin, contabilidad` | Body: `{ parent_code, puc_code, name, account_use?, niif_reference?, requires_third_party?, is_reconcilable?, dian_exogena_format?, dian_exogena_concept?, deductible_pct? }`. Hereda `account_class`, `nature`, `financial_statement` del padre; asigna `level = parent.level + 1` (máx 5). Exige `puc_code` único y prefijo consistente con `parent_code`. |
| `PUT /api/clients/:clientId/accounting/accounts/:id` | `admin, superadmin, contabilidad` | Permite editar `name`, `account_use`, `dian_exogena_format`, `dian_exogena_concept`, `deductible_pct`, `requires_third_party`, `is_active`. Bloquea cambio de `nature` o `puc_code` si ya tiene líneas en `accounting_entry_lines`. |
| `GET /api/clients/:clientId/accounting/entries` | `admin, superadmin, contabilidad` | Filtros: `month`, `year`, `pucCode`, `thirdPartyDoc`, `sourceType`, `costCenterId`. Devuelve `{ entries, lines, totals: { debit, credit } }`. |
| `POST /api/clients/:clientId/accounting/entries` | `admin, superadmin, contabilidad` | **Comprobante Contable Manual**. Body: `{ entry_date, description, cost_center_id?, lines: [{ puc_code, debit, credit, third_party_doc_type?, third_party_doc_number?, third_party_dv?, third_party_name?, base_amount?, tax_amount?, line_notes? }] }`. Valida: 1) período abierto; 2) mínimo 2 líneas; 3) todas las cuentas tienen `allows_entries = TRUE`; 4) si `requires_third_party = TRUE`, `third_party_doc_number` y `third_party_name` obligatorios; 5) `Math.abs(sumDebit - sumCredit) < 0.01`. |
| `POST /api/clients/:clientId/accounting/entries/:id/reverse` | `admin, superadmin, contabilidad` | Exige `{ reason }`, valida mes abierto, crea contra-asiento invertido (`debit ↔ credit`) y marca original `status = 'reversed'`. |
| `PATCH /api/clients/:clientId/accounting/entries/reconcile` | `admin, superadmin, contabilidad` | Body: `{ lineIds: string[], reconciled: boolean }`. Actualiza `is_reconciled` y `reconciled_at` en líneas de cuentas con `is_reconcilable = TRUE`. |
| `GET /api/clients/:clientId/accounting/exogena` | `admin, superadmin, contabilidad` | Query: `?year=2026&format=1001|1005|1006|1007|1008|1009`. Agrupa `accounting_entry_lines` (`status='posted'`) por `(dian_concept_code, third_party_doc_type, third_party_doc_number, third_party_dv, third_party_name)`. |
| `GET /api/clients/:clientId/accounting/conciliacion-fiscal` | `admin, superadmin, contabilidad` | Agrupa ingresos NIIF, costos y gastos clasificados en `100% deducible`, `50% GMF (530595)` y `0% no deducible (539520)`, mostrando Utilidad Contable NIIF vs Renta Líquida Estimada. |
| `GET / POST / DELETE /api/clients/:clientId/accounting/period-locks` | `admin, superadmin, contabilidad` | Bloquea/desbloquea meses `YYYY-MM` (`DELETE` solo `admin`/`superadmin` con `logReqAudit`). |
| `GET / POST / DELETE /api/clients/:clientId/treasury-transfers` | `admin, superadmin, contabilidad, vendedor (solo POST)` | Consignación o traslado de efectivo entre cajas y `business_bank_accounts`. Crea asiento `treasury_transfer`, incrementa `cash_shifts.cash_transfers` (separado de `cash_expenses`, donde `expected_cash = initial_cash + total_cash_sales - cash_expenses - cash_transfers`) y registra `logReqAudit`. `DELETE` hace anulación lógica + reversión (solo admin/contabilidad). |
| `GET / POST / PUT /api/clients/:clientId/bank-accounts` | `admin, superadmin, contabilidad` | Al crear/editar cuenta en `business_bank_accounts`: auto-crea auxiliar `112005xx` (si `ahorros`/`nequi`/`daviplata`) o `111005xx` (si `corriente`) con `account_use = 'bancos'`, `is_reconcilable = TRUE`, `linked_entity_type = 'business_bank_account'`. Si `initial_balance > 0`, crea asiento de apertura `opening_balance` (`DB Banco / CR 310505`). `GET` retorna cada banco con `current_balance = initial_balance + SUM(debit - credit)`. |
| `GET / POST /api/clients/:clientId/support-documents` | `admin, superadmin, contabilidad` | Reemplaza el hack de enviar `DS` a `POST /invoices`. Calcula `withholding_amount = subtotal * withholding_rate / 100`, `net_payable_amount = subtotal - withholding_amount`. Al emitirse/aprobarse, crea **un único asiento contable** (`source_type = 'support_document'`) y si se refleja en bitácora de `monthly_fixed_expenses` (`linked_expense_id`), marcar `external_source = 'support_document'` para prohibir que dispare el Evento #4. |
| `POST /api/clients/:clientId/accounting/gateway-settlements` | `admin, superadmin, contabilidad` | **Disparador oficial del Evento #10 (`gateway_settlement`)**: conciliación asistida desde *Bancos y Pasarelas* al recibir la dispersión real en extracto bancario (`111505` -> Banco destino + `530515` Comisiones + `1355` Retenciones). Ver regla en Sección 4. |
| `POST /api/clients/:clientId/fixed-expenses/clone-previous-fixed` | `admin, superadmin, contabilidad` | Clona gastos del mes anterior con `expense_type = 'fijo'` y `status = 'active'` al mes destino con `status = 'por_pagar'` evitando duplicados por `(concept, period_month_year)`. |
| `POST /api/clients/:clientId/fixed-expenses/:id/receipt` | `admin, superadmin, contabilidad, vendedor` | Sube foto/PDF a R2 vía `src/services/storageService.ts` y actualiza `receipt_url`. |
| `GET /api/clients/:clientId/payroll/runs` & `POST /preliquidate`, `POST /close`, `POST /transmit-pending`, `POST /adjustment` | `admin, superadmin, contabilidad` | Consolida empleados por NIT emisor (`has_custom_tax_id`), excluye contratos `servicios`, contabiliza nómina `5105`/`2505`/`2370`/`2610`, transmite secuencialmente CUNE pendientes controlando cupo `payroll_docs_used / payroll_docs_limit`. |
| `GET /api/clients/:clientId/planning/financial-model`, `POST /planning/ai-strategy`, `POST /planning/simulate` | `admin, superadmin, contabilidad` | Ver fórmulas y contratos exactos en **Sección 5**. |

---

## 4. 📒 Matriz Exacta de Partida Doble (`src/services/accountingService.ts`)

### Reglas Generales Obligatorias de `accountingService.ts`

1. **Idempotencia**: antes de insertar un asiento automático para `(clientId, sourceType, sourceId)`, consultar si ya existe un asiento `status = 'posted'`. Si existe y hubo edición, primero revertir el anterior y emitir uno nuevo o retornar existente si no cambió.
2. **Integridad**: toda llamada verifica `ROUND(SUM(debit), 2) === ROUND(SUM(credit), 2)` antes de hacer `COMMIT` en transacción SQL (`BEGIN ... COMMIT / ROLLBACK`).
3. **Regla Colombiana de IVA Descontable según Régimen (`clients.tax_regime`) y Convención de Gastos**:
   - Si `client.tax_regime === 'responsable_iva'` y el gasto/compra es deducible con factura electrónica válida: el IVA va por separado a **Débito `240802`** (Formato `1005`) y la cuenta `5xxx` o `1435xx` recibe solo `subtotal`.
   - Si `client.tax_regime !== 'responsable_iva'` (`no_responsable_iva`, `regimen_simple`, `impoconsumo`) **o** es compra de activo fijo sin IVA descontable: el IVA pagado **NO va a `240802`**; se suma como **mayor valor del costo o gasto** (`amount = subtotal + tax_amount`).
   - **Convención en `monthly_fixed_expenses`**: `amount` siempre guarda el **Total Causado Bruto (`subtotal_amount + tax_amount`)**; la salida neta de Caja/Banco o CxP `2335` es **`net_paid = amount - withholding_amount`**. (Igualmente, `cash_shifts.cash_expenses` descuenta `net_paid` efectivo real salido de caja).
4. **Regla Anti-Doble Contabilización en Documento Soporte (`support_documents`)**:
   - Cuando `monthly_fixed_expenses.external_source === 'support_document'`, `accountingService.ts` **OMITE el Evento #4 (`expense`)**; el **Evento #5 (`support_document`)** es la única fuente de asiento contable para ese documento.
5. **Disparador Oficial del Evento #10 (`gateway_settlement` en `111505`)**:
   - **Al aprobar venta POS o webhook Bold `SALE_APPROVED`**: solo entra dinero bruto por conciliar a **Débito `111505`** (Evento #1 o #2), porque `bold_payment_links` / `SALE_APPROVED` aún no liquidan comisiones ni extracto bancario.
   - **El Evento #10 (`gateway_settlement`)** se dispara **únicamente mediante conciliación desde Bancos y Pasarelas** (`POST /accounting/gateway-settlements`) cuando el dinero cae al extracto bancario, cruzando `gross_amount` (`CR 111505`) contra `net_bank_deposit` (`DB bank.puc_code`), `gateway_commission` (`DB 530515`) y retenciones descontadas (`DB 135515/17/18`).

### Causación Línea por Línea (13 Eventos)

| `#` | Evento (`source_type`) | Líneas Débito (`DB`) | Líneas Crédito (`CR`) | Notas Clave |
| :---: | :--- | :--- | :--- | :--- |
| **1** | `invoice` (`document_type = 'FV'`) | `110505` Caja (efectivo pagado) / `111005` o `112005` Banco (transferencia directa) / `111505` Pasarelas en tránsito (datáfono/Bold/Addi/Sistecrédito) / `130505` Clientes (saldo a crédito) / `280505` Anticipo cliente (si cruza seña previa). **+ Costo:** `613501` Costo Monturas (`SUM(cost_price * qty)` si `> 0`). | `413501` / `413502` / `413503` / `416501` (base gravable neta por categoría) + `240801` IVA Generado (si `tax_type='iva'` y `>0`) + `249505` Impoconsumo (si `tax_type='impoconsumo'`). **+ Inventario:** `143501/02/03` (mismo costo de venta). | Nunca incluir `DS-%`. Incluye `cost_center_id` de la sede emisora. Usa `customer_document_type` y `customer_document_number`. |
| **2** | `installment_payment` | `110505` Caja o `111005`/`112005` Banco o `111505` Pasarela. | `130505` Clientes (NIT/CC del cliente). | No toca Clase `4`; reduce cartera y aumenta Flujo de Caja. |
| **3** | `credit_note` | `417501` Devoluciones en Ventas (subtotal) + `240801` IVA Generado (reversado) + `1435xx` Inventario (si reingresa mercancía). | `130505` Clientes (si reduce cartera) o `110505`/`111005` (si devuelve dinero) + `613501` Costo Ventas (reversión). | Nunca borrar factura original. |
| **4** | `expense` | `expense.puc_code` (`subtotal_amount` si responsable IVA, o `amount` bruto si no responsable) + `240802` IVA Descontable (solo si responsable IVA). | `2365xx` Retefuente (`withholding_amount` si `> 0`) + **`net_paid = amount - withholding_amount`** en `110510`/`110505` Caja, `bank.puc_code` o `2335xx` CxP (`status='por_pagar'`). | Copia `deductible_pct` de `accounting_accounts`. **Se omite** si `external_source = 'support_document'`. |
| **5** | `support_document` | `support_doc.puc_code` (`subtotal_amount`). | `236515`/`236525`/`236540` Retefuente (`withholding_amount`) + `bank.puc_code`/`110505`/`233525` (`net_payable_amount`). | **Único asiento contable** para el DS y su gasto espejo `linked_expense_id`. Tercero obligatorio. |
| **6** | `purchase_order` (Recibida) | `143501/02/03` Inventario (`subtotal + fletes`) + `240802` IVA Descontable (si responsable IVA). | `236540` Retefuente Compras (`withholding_amount`) + `net_payable = total - withholding` en `220505` Proveedores o `111005`/`110505`. | Tercero = Proveedor con NIT/DV. |
| **7** | `lab_job` (`lab_cost > 0`) | `613502` Costo de Ventas — Laboratorio de Lentes (`lab_cost`). | `220510` Laboratorios Ópticos por Pagar (`lab_cost`). | Tercero = `supplier_id` del laboratorio. |
| **8** | `payroll_run` (Al cerrar) | `510506` Sueldos + `510515` Extras + `510527` Aux. Transp + `510568` Aportes Empleador + `510530`/`510536` Provisiones + `520518` Comisiones (si ventas). | `136595` Anticipos descontados + `236505` Retefuente + `237005/06/10` EPS/ARL/Parafiscales + `238030` AFP + `261005` Provisiones + `250505` Salarios por Pagar (`net_payment`). | Consolida 1 corrida por `(issuer_tax_id, period)`. Excluye `servicios`. |
| **9** | `treasury_transfer` | `destination_puc_code` (`111005xx` / `112005xx` Banco destino). | `source_puc_code` (`110505` Caja General o `110510` Caja Menor). | No toca Clase `5`. Incrementa `cash_shifts.cash_transfers`. |
| **10** | `gateway_settlement` | `bank.puc_code` (`net_bank_deposit`) + `530515` Comisiones Pasarela/Datáfono + `135515/17/18` Retenciones descontadas por red. | `111505` Pasarelas en Tránsito (`gross_amount`). | Disparado desde **Conciliación Bancos/Pasarelas** cuando llega la dispersión al extracto. |
| **11** | `loan_disbursement` | `bank.puc_code` (`1110`/`1120` Banco donde ingresa dinero). | `loan.puc_code` (subcuenta `210530` / `210510` con `linked_entity_id = loan.id`). | Tercero = NIT entidad financiera (`creditor_nit`). |
| **12** | `loan_payment` | `loan.puc_code` (`2105xx` abono capital) + `530520` Intereses bancarios. | `bank.puc_code` (total cuota pagada). | Tercero = NIT banco; intereses van a Formato `1001` (`5006`). |
| **13** | `asset_purchase` | `152005`/`152405`/`152805` Activo Fijo (incluyendo IVA como mayor valor fiscal en PPE). | `bank.puc_code` / `110505` / `233595` CxP. | Concepto DIAN `5008`. |

---

## 5. 📈 Fórmulas Determinísticas Exactas (`financialPlanningService.ts`) e IA CFO

### 5.1. Cálculos Determinísticos Exactos en `GET /api/clients/:clientId/planning/financial-model`

1. **Gastos Fijos Mensuales Depurados (`fixedExpensesCurrentMonth`)**:
   ```sql
   SELECT COALESCE(SUM(amount), 0) AS total_fixed
   FROM monthly_fixed_expenses
   WHERE client_id = $1
     AND COALESCE(status, 'active') != 'annulled'
     AND expense_type = 'fijo'
     AND TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM') = $2 -- $2 = YYYY-MM local Colombia
   ```
   *(Excluye `ocasional`, `annulled` y `treasury_transfers`.)*
2. **Nómina Real del Mes (`totalPayrollCost`)**:
   - Si existe `payroll_runs` cerrado del mes o mes inmediatamente anterior: tomar `total_devengado + total_aportes_empleador + total_provisiones`.
   - Fallback si aún no hay corrida cerrada: sumar empleados activos **`WHERE is_active = true AND COALESCE(contract_type, 'indefinido') != 'servicios'`** multiplicado por `1.495`. (Los contratos `servicios` se reflejan en honorarios/documentos soporte, no con carga prestacional falsa).
3. **Margen Bruto Ponderado Real (`weightedGrossMarginRatio`)**:
   - Sobre facturas reales de últimos 90 días (`invoices` con `document_type = 'FV'` y `status NOT IN ('cancelled', 'annulled', 'anulada')`):
     - `ventasNetas90d = SUM(COALESCE(NULLIF(subtotal, 0), total_amount - COALESCE(tax_amount, 0)))`
     - `costoProductos90d = SUM(total_cost_amount)` (o `SUM(ii.quantity * COALESCE(ii.cost_price, p.cost_price, 0))`)
     - `costoLab90d = SELECT COALESCE(SUM(lab_cost), 0) FROM lab_jobs WHERE client_id = $1 AND created_at >= NOW() - INTERVAL '90 days' AND status != 'cancelado'`
     - Si `ventasNetas90d > 0`: `weightedGrossMarginRatio = CLAMP((ventasNetas90d - costoProductos90d - costoLab90d) / ventasNetas90d, 0.10, 0.90)`.
     - Fallback (si el tenant aún no tiene ventas): promedio simple de `products` como antes (`0.40` default).
4. **Puntos de Equilibrio y Meta Diaria**:
   - `totalOperationalFixedCosts = totalPayrollCost + fixedExpensesCurrentMonth`
   - `breakEvenAccounting = totalOperationalFixedCosts / weightedGrossMarginRatio`
   - `breakEvenFinancialReal = (totalOperationalFixedCosts + totalMonthlyDebtService) / weightedGrossMarginRatio`
5. **Liquidez Actual & Flujo de Caja Proyectado 30 / 60 / 90 días (Cero Doble Conteo)**:
   - `cashAndBanksBalance` = suma de saldos actuales (`initial_balance + SUM(debit - credit)`) de cuentas `1105` y `business_bank_accounts` (`1110`/`1120`) + `111505` en tránsito.
   - `receivables(days)` = suma de `(amount - paid_amount)` en `invoice_installments` pendientes con `due_date <= NOW() + days`. *(Única fuente para cartera; no se mezcla con promedio de ventas nuevas).*
   - `avgMonthlyNewCashSales` = promedio mensual de los últimos 90 días **exclusivamente de ventas nuevas de contado / abono inicial facturado al instante** (`invoices` FV con `payment_method != 'credito'` o `initial_payment`, **EXCLUYENDO abonos posteriores de `invoice_installments`** para evitar doble conteo con `receivables`).
   - `existingPayablesBalanceToday`: si hay contabilidad activa (Fase 4), leer **únicamente del Libro Auxiliar** los saldos por pagar actuales (`SUM(credit - debit)` en `2205` Proveedores/Labs + `2335`/`2365`/`2367`/`2368` Gastos y Retenciones por pagar + `2408`/`2412`/`2495` Impuestos por pagar + `2505`/`2370`/`2380` Nómina y aportes ya causados). **Regla estricta anti-duplicidad:** jamás sumar encima `monthly_fixed_expenses (por_pagar)` si ese gasto ya generó su Evento #4 en `2335`.
   - `futurePayrollOutflow(days)`:
     - `payrollPayableToday` (`2505 + 2370 + 2380`) ya va dentro de `existingPayablesBalanceToday` (cubre el período actual si ya está causado).
     - Sumar nómina de períodos futuros dentro de la ventana: `totalPayrollCost * Math.max(0, (days / 30) - (payrollPayableToday > 0 ? 1 : 0))`. *(Para `days = 30`, si ya se causó nómina en `2505`, no suma otra nómina completa encima).*
   - `futureFixedExpensesOutflow(days)`: `(fixedExpensesCurrentMonth * (days / 30)) - existing2335CurrentMonth` (mínimo `0`, evitando contar doble un arriendo/servicio del mes vigente que ya figure en `2335` por pagar).
   - `futureDebtServiceOutflow(days)`: cuotas programadas `totalMonthlyDebtService * (days / 30)` de `enterprise_loans` (capital + intereses del período, nunca el capital total de largo plazo `2105`).
   - **Fórmula Consolidada Depurada:**
     - `projectedCash(days) = cashAndBanksBalance + receivables(days) + (avgMonthlyNewCashSales * (days / 30) * weightedGrossMarginRatio) - existingPayablesBalanceToday - futurePayrollOutflow(days) - futureFixedExpensesOutflow(days) - futureDebtServiceOutflow(days)`.
   - `runwayMonths` = `totalOperationalFixedCosts + totalMonthlyDebtService > 0 ? cashAndBanksBalance / (totalOperationalFixedCosts + totalMonthlyDebtService) : 0`.
   - `realMonthlyFreeCash` = promedio mensual de `(ventasNetas90d - costoProductos90d - costoLab90d)/3 - fixedExpensesAvg3m - totalPayrollCost - totalMonthlyDebtService`.
   - `paybackMonths` = `realMonthlyFreeCash > 0 ? Math.ceil(totalInitialInvestment / realMonthlyFreeCash) : null`. *(Eliminar definitivamente la fórmula sintética `breakEvenReal * 1.2` en `EnterprisePlanningModule.tsx`).*

### 5.2. Endpoint `POST /api/clients/:clientId/planning/ai-strategy` (Contrato IA CFO con `@google/genai`)

- **Selector Estándar del Proyecto (`src/config/geminiModels.ts`)**: iterar `GEMINI_TOOLS_MODELS` (`gemini-3.8-flash` con fallback automático a `gemini-3.5-flash-lite` y `gemini-flash-lite-latest`), construyendo `config` mediante **`buildGeminiConfig(modelName, { responseMimeType: 'application/json' })`** (aplica `thinkingBudget: 0` solo a `gemini-3.8-flash` y evita HTTP 400 en `*-flash-lite*`).
- **Registro Obligatorio de Consumo de Tokens**: extraer `usageMetadata.promptTokenCount` y `candidatesTokenCount` y registrarlos en `financial_ai_plans` (`model_used`, `prompt_tokens`, `output_tokens`) **y** en el medidor estándar de consumo del tenant (`INSERT INTO interactions (client_id, sender_phone, message_text, response_text, tokens_input, tokens_output, api_cost)` usando `'IA_CFO_PLANNING'` para contabilizarlo en reportes de cuota/gasto IA del negocio).
- **Entrada (`req.body`)**: `{ desiredMonthlyProfit?: number, focusGoal?: 'equilibrio' | 'liquidez' | 'pagar_deuda' }`.
- **Prompt al Modelo**: pasa exclusivamente el objeto `snapshot_metrics` determinístico calculado arriba + top 5 rubros PUC de gasto vs mes anterior + préstamos ordenados por `monthly_interest_rate DESC` + `growth-insights` (`lowest_sales_day`, `real_avg_ticket`). **Prohíbe expresamente inventar cifras** fuera del JSON entregado.
- **Esquema JSON Estricto de Respuesta (`ai_plan`)**:
```json
{
  "diagnostico_ejecutivo": "Resumen directo de máximo 3 líneas basado solo en métricas reales.",
  "semaforo_liquidez": "critico | alerta | saludable",
  "etapa_1_equilibrio": {
    "meta_venta_mensual": 0,
    "meta_venta_diaria_26d": 0,
    "brecha_actual_pesos": 0,
    "acciones_concretas": [
      { "titulo": "...", "detalle": "...", "impacto_estimado_mes": 0, "modulo_erp": "Cartera | Gastos | Precios | Ventas" }
    ]
  },
  "etapa_2_liquidez_y_deuda": {
    "fondo_reserva_objetivo_3m": 0,
    "meses_estimados_para_meta": 0,
    "estrategia_excedentes_pct": { "reserva_liquidez": 50, "abono_deuda_2105": 35, "reinversion_inventario": 15 },
    "orden_pago_prestamos": [{ "banco": "...", "puc_code": "210530", "tasa_mensual": 1.8, "motivo": "..." }]
  },
  "alertas_riesgo_puc": ["..."]
}
```
- **Simulador Determinístico (`POST /api/clients/:clientId/planning/simulate`)**:
  - **Sin IA obligatoria** (respuesta inmediata < 50ms): acepta `{ extraMonthlyPayroll?, extraMonthlyExpense?, newLoanAmount?, newLoanRateMonthly?, newLoanTermMonths?, priceIncreasePct?, capexPurchaseAmount? }` y recalcula exactamente `newBreakEvenReal`, `newPaybackMonths`, `newCash30d/60d/90d` y `deltaRunwayMonths` usando las mismas funciones de `financialPlanningService.ts`.

---

## 6. 🖥️ Lista Exacta de Cambios por Archivo Frontend (`dashboard/src/components/`)

| Archivo | Cambios Exactos Requeridos | Fase |
| :--- | :--- | :---: |
| `SaaSErpStoreSettings.tsx` | Perfil fiscal completo del negocio (`tax_regime`, `default_tax_rate`, `prices_include_tax`, `is_withholding_agent`, `municipality_code`, `ciiu_code`). En `BankAccountsManager`: agregar campo `initial_balance`, mostrar badge con subcuenta PUC (`1110`/`1120`) y saldo actual, incluir `daviplata` en `account_type`. | **1** |
| `SaaSErpSuppliers.tsx` | Agregar `document_type` (`NIT/CC/CE`), `document_number`, `dv` calculado automáticamente, `tax_regime`, `municipality_code` y `default_puc_code`. | **1** |
| `SaaSErpProductFormModal.tsx` | Conectar `tax_type` (`iva`, `exento`, `excluido`, `impoconsumo`), `tax_rate`, `tax_included` y categoría PUC a columnas reales de `POST/PUT /products` (sin depender solo de `attributes`). | **1** |
| `SaaSErpInvoices.tsx` | Eliminar `taxRate = 0` forzado para no-restaurantes; calcular línea por línea según `product.tax_rate` y régimen del cliente (`clients.tax_regime`), guardando `subtotal`, `tax_amount`, `total_cost_amount`. | **1** |
| `SaaSErpSupportDocuments.tsx` | Dejar de llamar a `/invoices`; consumir `/api/clients/:clientId/support-documents` con cálculo dinámico de retención (`withholding_rate`), tercero real y selección de cuenta PUC (`511025`/`511030`/`514520`). | **1** |
| `SaaSErpExpenses.tsx` | Defaults seguros (`expenseType = 'ocasional'`, `expenseCategory = ''` obligatorio); selector Mes/Año + Sede + filtros por Método/Tipo/Estado/PUC; captura rápida + panel expandible fiscal (NIT/CC, IVA %, Retefuente %, `bank_account_id`, upload foto recibo); botón rápido **Consignación / Traslado a Banco** (`/treasury-transfers`); botón **Clonar fijos mes anterior**; etiquetas legibles desde `EXPENSE_CATEGORY_MAP`; fecha local usando `dateTime.ts`; exportador Excel completo vía `exportUtils.ts`. | **1** |
| `SaaSErpCashShifts.tsx` | En turno abierto y cierre de arqueo: agregar acción **Consignación / Traslado a Banco** (`/treasury-transfers`) y mostrar sección separada *Consignaciones del Turno* + filtrar gastos efectivo únicamente por `expense_date = shift_date` y `status = 'active'`. | **1** |
| `SaaSErpAccounting.tsx` | **Fase 1:** eliminar modal muerto `isExpenseModalOpen` y agregar columnas `Método de Pago`, `PUC` y `Responsable` en bitácora de gastos. **Fase 2:** 5 sub-pestañas (*Resumen & P&G Real Causación vs Flujo*, *Libro Auxiliar PUC/Tercero/Sede*, *Impuestos, Conciliación Fiscal & Pre-Exógena DIAN `1001–1009`*, *Bancos `1110/1120`, Conciliación, Pasarelas `1115`, Anticipos `2805`, Activos `15xx`, Préstamos `2105` y CxP*, y *Árbol Catálogo PUC/NIIF estilo Alegra + Comprobante Contable Manual + Cierres*) + botones Excel contador en `exportUtils.ts`. *(En rama modular: `dashboard/src/modulos/Finanzas/linkContabilidad.tsx` y `linkGastos.tsx`).* | **1–2** |
| `SaaSErpEmployees.tsx` (`dashboard/src/modulos/Empleados/linkEmpleados.tsx`) | Campos laborales DIAN completos; medidor cupo paquete Factus por NIT emisor (`payroll_docs_used / payroll_docs_limit`); flujo 3 pasos (Pre-liquidar mes consolidando mismo NIT o aislando NIT propio aplicando normativa 2026 de Sección 7 → Cerrar y contabilizar `5105` → **Transmitir CUNE a todos los pendientes** en lote con barra de progreso) + Notas de Ajuste. | **3** |
| `EnterprisePlanningModule.tsx` → **Modularizar en `dashboard/src/modulos/Planeacion/`** | **Fase 1:** reemplazar NIT `'901.456.789-1'` y razón social quemados en `legal_hub` leyendo de `clients`; agregar selector/badge de subcuenta PUC `2105` / `15xx` en préstamos y CAPEX. **Fase 4:** migrar/modularizar en `dashboard/src/modulos/Planeacion/` (`linkPlaneacion.tsx`, sub-vistas, `orquestadorPlaneacion.tsx`), eliminar `estimatedMonthlyFreeCash` sintética, agregar sub-vista **Liquidez 30/60/90 días**, botón **Generar Plan Objetivo IA CFO** (`/planning/ai-strategy`) y **Simulador "¿Qué pasa si...?"** (`/planning/simulate`). | **1 & 4** |

---

## 7. ⚖️ Normativa Laboral Colombia (Dic 2026) y Arquitectura Modular del Repositorio

### 7.1. Parámetros Legales Vigentes de Nómina (`src/config/colombiaPayrollConstants.ts`)
Centralizar las variables legales para evitar valores quemados en `src/routes/hrAndEmployees.routes.ts` y `dashboard/src/modulos/Empleados/`:

| Parámetro Legal (Vigencia Dic 2026) | Valor Exacto | Norma / Regla Aplicable |
| :--- | :--- | :--- |
| **Jornada laboral mensual** | **`210` horas/mes** *(42 h/semana)* | Ley 2101 de 2021 (vigente desde jul 2026). Reemplaza `/ 240`: `hourlyRate = basicSalary / 210`. |
| **Recargo nocturno (+35%)** | **Desde las `19:00` hasta las `06:00`** | Ley 2466 de 2025 (Reforma Laboral). Reemplaza `>= 21:00`. |
| **Recargo dominical y festivo** | **`90%`** *(sobre valor hora ordinario)* | Ley 2466 de 2025 (etapa vigente dic 2026; configurable como parámetro anual para transición a `100%` en 2027) + calendario oficial de festivos Colombia. |
| **Exoneración Salud (8.5%) + SENA (2%) + ICBF (3%)** | **`< 10 * SMLMV` = `< $17.509.050`** | Art. 114-1 E.T. (SMLMV 2026 base `$1.750.905`). Reemplaza `< 14000000` en `hrAndEmployees.routes.ts`. |
| **Fondo de Solidaridad Pensional (FSP)** | **Descuento empleado si `IBC >= 4 * SMLMV`** | `1%` (`4`–`16` SMLMV), `1.2%` (`16`–`17`), `1.4%` (`17`–`18`), `1.6%` (`18`–`19`), `1.8%` (`19`–`20`), `2%` (`> 20` SMLMV). |
| **Salario Integral (`integral_salary = TRUE`)** | **`IBC = 70%` del salario integral** | Aplica si salario ≥ 13 SMLMV. Aportes seguridad social, ARL y parafiscales sobre 70% IBC; exento de prima, cesantías e intereses (sí provisiona vacaciones `4.17%`). |

### 7.2. Mapeo Exacto hacia la Arquitectura Modular (`feature/responsive-astryx-modulado`)
Todos los cambios deben implementarse respetando la separación modular activa del proyecto:
- **Backend (`src/routes/`)**:
  - `src/routes/accountingAndFinance.routes.ts`: catálogo PUC `/accounting/accounts`, Libro Diario `/accounting/entries`, conciliaciones, Exógena, cierres, `/bank-accounts`, `/support-documents`, `/treasury-transfers`, `/fixed-expenses`, `/planning/financial-model`, `/planning/ai-strategy`, `/planning/simulate`. *(Si crece demasiado, extraer planeación a `src/routes/financialPlanning.routes.ts` registrándolo junto al resto de módulos).*
  - `src/routes/cashShifts.routes.ts`: arqueos, lectura de `cash_transfers` y filtro `COALESCE(expense_date, created_at::date) = shift_date`.
  - `src/routes/inventoryAndPurchasing.routes.ts`, `src/routes/billingAndCartera.routes.ts`, `src/routes/bold.routes.ts`: disparo de Eventos #1, #2, #3, #6, #7 hacia `accountingService.ts` + webhook `SALE_APPROVED` a `111505`.
  - `src/routes/hrAndEmployees.routes.ts`: parámetros 2026 (`colombiaPayrollConstants.ts`) + endpoints de `payroll_runs` / Factus multi-NIT.
- **Frontend (`dashboard/src/modulos/`)**:
  - `dashboard/src/modulos/Finanzas/` (`linkContabilidad.tsx`, `linkGastos.tsx`, sub-componentes y `linkDocumentosSoporte.tsx`)
  - **Nuevo módulo `dashboard/src/modulos/Planeacion/`** (modularizar `EnterprisePlanningModule.tsx` con `linkPlaneacion.tsx`, `orquestadorPlaneacion.tsx` y registro en `mainOrquestador.tsx`)
  - `dashboard/src/modulos/Caja/`, `dashboard/src/modulos/Configuracion/`, `dashboard/src/modulos/Facturacion/`, `dashboard/src/modulos/Empleados/`.
