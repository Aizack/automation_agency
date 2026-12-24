# 📄 Plan Oficial de Arquitectura y Remediación: Contabilidad PUC, Registro de Gastos y Cumplimiento DIAN

> **Fecha de diseño:** 14 de diciembre de 2026 (Actualizado: 15 de diciembre de 2026)  
> **Estado:** Especificación Oficial Aprobada para Implementación (Solo Diseño / Papel)  
> **Anexo Técnico ("Masticado para Ingeniería"):** [`ESPECIFICACION_TECNICA_CONTABILIDAD_PUC_Y_PLANEACION.md`](./ESPECIFICACION_TECNICA_CONTABILIDAD_PUC_Y_PLANEACION.md) — DDL SQL exacto, los 196 nodos de `src/data/pucColombiaSeed.ts`, mapa `EXPENSE_CATEGORY_MAP`, contratos REST, matriz de 13 asientos y fórmulas matemáticas IA CFO.  
> **Alcance:** Contabilidad (`SaaSErpAccounting.tsx`), Registro de Gastos (`SaaSErpExpenses.tsx`), Documentos Soporte (`SaaSErpSupportDocuments.tsx`), Proveedores/Compras (`SaaSErpSuppliers.tsx`, `SaaSErpPurchaseOrders.tsx`), Impuestos en Facturación e Inventario, Nómina y Planeación Financiera (`EnterprisePlanningModule.tsx`).  
> **Jurisdicción Fiscal Principal:** Colombia (PUC Decreto 2650 / NIIF PYMES, Información Exógena DIAN, Facturación Electrónica, Documento Soporte Res. 000167/2021 y Nómina Electrónica).  
> **Principio Rector:** Todas las intervenciones en base de datos y código deben ser **100% no destructivas** (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, compatibilidad hacia atrás con datos históricos multi-tenant).

---

## 1. 🎯 Propósito del Documento

Transformar el módulo financiero actual —que hoy funciona como una tabla básica de ventas facturadas vs. gastos digitados en texto libre— en un **subsistema contable real, auditable y útil para el contador y para la presentación de reportes ante la DIAN**, garantizando que cada operación del ERP quede clasificada por:

1. **Código Contable (PUC)** de 4 a 6+ dígitos (ej. `5105` Nómina, `519530` Papelería, `1435` Inventario de Monturas, `4135` Ingresos por Ventas, `6135` Costo de Ventas).
2. **Código de Concepto de Información Exógena DIAN** (ej. Formato `1001` conceptos `5001`, `5002`, `5004`, `5005`, `5007`, `5016`; Formato `1007` ingresos).
3. **Tercero Identificado** (Tipo de Documento, NIT/Cédula, Dígito de Verificación, Régimen Tributario).
4. **Desglose Tributario Real** (Base gravable, IVA generado/descontable, Impoconsumo, Exento/Excluido, Retefuente, ReteICA, ReteIVA).

---

## 2. 🔍 Auditoría Consolidada de Brechas y Bugs Actuales

A partir de la revisión estática del código fuente actual, se identificaron las siguientes fallas críticas que **deben corregirse desde la base**:

### 2.1. Bugs que distorsionan cifras o rompen cumplimiento fiscal

| # | Módulo / Archivo | Hallazgo Exacto | Impacto Contable / Operativo |
|---|---|---|---|
| **B1** | `SaaSErpSupportDocuments.tsx` y `POST /invoices` (`src/server.ts`) | Envía `document_type: 'DS'` al endpoint de facturas de venta. La tabla `invoices` no tiene columna `document_type`, mete al contratista al CRM de clientes, hardcodea retención del `11%` al leer, y `accounting/summary` / `accounting/invoices` / `cash_shifts` suman `invoices` sin excluir `DS-%`. | **Un egreso (Documento Soporte) se suma como ingreso/venta**, infla la caja y se transmite a DIAN usando el flujo de factura de venta en lugar de Documento Soporte (CUDS). |
| **B2** | `electronicInvoiceService.ts`, `siigoService.ts`, `alegraService.ts`, `factusService.ts` | Queman `IVA 19%` por defecto (`totalAmt * 0.19`, `tax_rate: '19.00'`, Siigo `id: 1270`, Alegra `id: 3`). Mientras tanto, `SaaSErpInvoices.tsx` fuerza `taxRate = 0` si el negocio no es `restaurante`. | Error tributario grave en ópticas y negocios no responsables de IVA o con productos/servicios excluidos o con tarifas mixtas (`0%`, `5%`, `19%`). |
| **B3** | `SaaSErpProductFormModal.tsx` vs `src/server.ts` y `invoices` (`initDb.ts`) | El modal envía `tax_rate`, pero `POST/PUT /products` no tiene columna propia `tax_rate` (solo queda en `attributes` JSONB si se envía), `invoices` no guarda `subtotal`, `discount_amount` ni `tax_amount`, e `invoice_items` no guarda `cost_price`, `tax_rate` ni `tax_amount`. | Imposible calcular IVA generado real, base gravable ni Costo de Ventas histórico real. |
| **B4** | `SaaSErpExpenses.tsx` vs `GET /fixed-expenses` (`src/server.ts`) | `SaaSErpExpenses.tsx` llama `/fixed-expenses` sin query params de fecha; `getAccountingDateRange` toma `period = 'month'` por defecto. No existe selector de mes/año en la UI de Registro de Gastos. | Los gastos registrados en meses pasados o futuros **desaparecen de la vista** y no se pueden consultar ni conciliar desde esa pantalla. |
| **B5** | `DELETE` y `PUT /fixed-expenses/:id` (`src/server.ts`) | `PUT` restringe monto y fecha a admins, pero `DELETE` no valida rol admin ni escribe en `system_audit_logs`. `vendedor` y `recepcion` tienen `registro_gastos` por defecto en `ROLE_PERMISSIONS`. Además `PUT` permite a empleados cambiar `payment_method`. | Cualquier empleado con acceso puede **borrar gastos permanentemente** sin dejar rastro o cambiar `efectivo` a `transferencia` alterando arqueos de caja. |
| **B6** | `cash_shifts` (`src/server.ts` líneas 12240, 12452, 12666) | Los arqueos filtran gastos en efectivo por `created_at` mientras Contabilidad filtra por `expense_date`. | Si hoy se digita un gasto en efectivo olvidado de hace 3 días ("Imputación Histórica"), se descuenta de la caja física de hoy. |
| **B7** | `monthly_fixed_expenses` (`initDb.ts` líneas 1481–1495) | La tabla se crea sin columna `payment_method` y no existe `ALTER TABLE ... ADD COLUMN IF NOT EXISTS payment_method` en `initDb.ts` ni `server.ts`. | En una base de datos limpia o nueva instancia, insertar/editar gastos y abrir/cerrar caja fallaría por columna faltante. |
| **B8** | `GET /planning/financial-model` (`src/server.ts` línea 13127) | Ejecuta `SELECT COALESCE(SUM(amount), 0) FROM monthly_fixed_expenses WHERE client_id = $1` sin filtrar mes ni `expense_type = 'fijo'`. | Suma todos los gastos fijos y ocasionales de **toda la historia** como si fueran gastos fijos mensuales, inflando el punto de equilibrio. |
| **B9** | `SaaSErpExpenses.tsx` y `src/server.ts` (fechas UTC) | Usa `new Date().toISOString().split('T')[0]` como fecha por defecto. | En Colombia (`UTC-5`), después de las 7:00 p. m. los gastos nuevos quedan prellenados con la fecha del día siguiente. |
| **B10** | `accounting/summary` y `accounting/top-products` (`src/server.ts`) | `summary` suma 100% de `total_amount` de ventas a `credito`/`cuotas` como ingreso inmediato e ignora recaudos mensuales de `invoice_installments`; `top-products` usa `INNER JOIN products` excluyendo lentes y servicios con `product_id IS NULL`. | Confunde causación con flujo de caja real e invisibiliza ventas de lentes formulados y servicios en el ranking. |
| **B11** | `SaaSErpAccounting.tsx` (código muerto y tablas huérfanas) | El modal interno `isExpenseModalOpen` quedó inaccesible porque el botón redirige a `registro_gastos`; los endpoints `business_assets` y `business_liabilities` (`server.ts` líneas 12011–12079) no tienen UI conectada, y la tabla de gastos allí no muestra `payment_method`. | Código duplicado sin mantenimiento, activos/pasivos invisibles y gastos sin canal de salida visible en Contabilidad. |
| **B12** | `SaaSErpExpenses.tsx` + `SaaSErpCashShifts.tsx` (sin traslados de caja) | No existe flujo de "Consignación / Traslado de Caja a Banco". Además, el formulario preselecciona por defecto `fijo` (`useState('fijo')`) y `operativo` (`useState('operativo')`). | En operación real, las **consignaciones a banco** (ej. Bancolombia) se digitan como "Gastos Operativos" para cuadrar el arqueo, inflando falsamente los gastos y destruyendo la utilidad; y domicilios, insumos o consultas terminan todos etiquetados como `📌 FIJO` + `OPERATIVO`. |
| **B13** | `EnterprisePlanningModule.tsx`, `business_bank_accounts` y `server.ts` (`/planning/*`) | `business_bank_accounts` no tiene enlace contable ni saldo; `EnterprisePlanningModule.tsx` quema razón social y NIT (`901.456.789-1`) en `legal_hub` y simula Payback sin leer flujo real (`estimatedMonthlyFreeCash`); `financial-model` usa margen simple de catálogo sin ventas reales ni `lab_jobs`, multiplica toda nómina por `1.495` sin excluir `servicios`, y `/growth-insights` no está conectado a ninguna UI ni IA. | La planeación financiera se basa en supuestos estáticos desconectados de Bancos (`1110`/`1120`), Cartera (`1305`), Laboratorios (`613502`) y Deuda (`2105`), impidiendo proyectar liquidez real o alimentar una IA CFO confiable. |

---

## 3. 🧱 Arquitectura Contable Objetivo (Modelo de Datos en PostgreSQL)

Todas las nuevas tablas y columnas deben agregarse en `src/database/initDb.ts` dentro del bloque `try` de inicialización usando `CREATE TABLE IF NOT EXISTS` y `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`.

### 3.1. Catálogo Contable Jerárquico PUC / NIIF & Variables DIAN (`accounting_accounts`)

Cada tenant tendrá su Plan Único de Cuentas jerárquico completo estilo Alegra (**Clase → Grupo → Cuenta → Subcuenta → Auxiliar**), inicializado automáticamente (seed idempotente desde `src/data/pucColombiaSeed.ts` con 196 nodos estándar Decreto 2650 / NIIF PYMES Colombia):

- **Regla de movimientos (`allows_entries`)**: las Clases (`1` Activo, `2` Pasivo, `3` Patrimonio, `4` Ingresos, `5` Gastos, `6` Costos de ventas, más `7` Costos de producción y `8` Cuentas de orden opcionales), los Grupos (`11`, `13`, `21`, `23`, `51`...) y las Cuentas padre (`1105`, `1110`, `2105`, `5105`...) solo consolidan saldos (`allows_entries = FALSE`). Los asientos y movimientos se imputan **únicamente en subcuentas o auxiliares** (`allows_entries = TRUE`, ej. `210530`, `519530`, `11200501`).
- **Columna `Uso de cuenta` (`account_use`)**: igual que en Alegra, indica en qué módulos operativos se expone la cuenta: **Bancos / Tesorería** (`bancos_efectivo`, `bancos`, `bancos_pasarela`, `bancos_credito`), **Inventarios** (`inventario`), **Activos Fijos** (`propiedad_planta_equipo`), **Cartera / Anticipos** (`cxc`), **Proveedores / Pasivos** (`cxp`), **Impuestos** (`impuestos`) o **Nómina** (`nomina`).
- **Tercero, Centro de Costo (Sede) y Conciliación Fiscal NIIF**:
  - `requires_third_party`: obliga NIT/Cédula en cada movimiento para garantizar Exógena DIAN completa en `13xx`, `21xx`, `22xx`, `23xx`, `24xx`, `25xx`, `41xx`, `51xx`, `52xx` y `53xx`.
  - `deductible_pct`: soporta **Conciliación Fiscal** entre utilidad NIIF y Renta (`100.00` deducible, `50.00` para GMF `4x1000` Art. 115 E.T., `0.00` para multas/sanciones/gastos no deducibles en `5395`).
  - `dian_exogena_format` + `dian_exogena_concept`: cubre **todos los formatos Exógena DIAN**, no solo `1001` (`1001` Pagos/Retenciones, `1005` IVA Descontable, `1006` IVA Generado/Impoconsumo, `1007` Ingresos, `1008` Cuentas por Cobrar, `1009` Pasivos y Deudas, `1010` Socios).

```sql
CREATE TABLE IF NOT EXISTS accounting_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    puc_code VARCHAR(20) NOT NULL,
    name VARCHAR(180) NOT NULL,
    account_class SMALLINT NOT NULL, -- 1=Activo, 2=Pasivo, 3=Patrimonio, 4=Ingresos, 5=Gastos, 6=Costos ventas, 7=Costos prod., 8=Orden
    level SMALLINT NOT NULL DEFAULT 4, -- 1=Clase, 2=Grupo, 3=Cuenta, 4=Subcuenta, 5=Auxiliar (banco/préstamo/proveedor específico)
    allows_entries BOOLEAN NOT NULL DEFAULT TRUE, -- FALSE en nodos padre; TRUE solo en subcuentas/auxiliares imputables
    nature VARCHAR(10) NOT NULL CHECK (nature IN ('debito', 'credito')),
    financial_statement VARCHAR(25) NOT NULL DEFAULT 'balance_general', -- 'balance_general' | 'estado_resultados' | 'cuentas_orden'
    parent_code VARCHAR(20),
    account_use VARCHAR(40) DEFAULT 'ninguno', -- 'ninguno' | 'bancos_efectivo' | 'bancos' | 'bancos_pasarela' | 'bancos_credito' | 'inventario' | 'propiedad_planta_equipo' | 'cxc' | 'cxp' | 'impuestos' | 'nomina'
    niif_reference VARCHAR(160),     -- Secciones NIIF PYMES para búsqueda contable (ej: 'Sec. 11 Instrumentos financieros / Obligaciones')
    requires_third_party BOOLEAN NOT NULL DEFAULT TRUE, -- Exige NIT/CC del tercero al imputar movimientos
    requires_cost_center BOOLEAN NOT NULL DEFAULT FALSE, -- Exige Sede / Centro de costo (multi-sede)
    is_reconcilable BOOLEAN NOT NULL DEFAULT FALSE, -- Habilita conciliación contra extracto bancario o liquidación de pasarela
    tax_category VARCHAR(30) DEFAULT 'no_aplica', -- 'no_aplica' | 'iva_generado' | 'iva_descontable' | 'impoconsumo' | 'retefuente' | 'reteiva' | 'reteica'
    default_withholding_concept VARCHAR(30), -- 'honorarios' | 'servicios' | 'compras' | 'arriendo' | 'salarios' | NULL
    category_key VARCHAR(60),        -- Mapeo amigable UI (ej: 'nomina', 'papeleria', 'arriendo', 'monturas', 'lentes')
    dian_exogena_format VARCHAR(10), -- '1001' | '1005' | '1006' | '1007' | '1008' | '1009' | '1010' | NULL
    dian_exogena_concept VARCHAR(10), -- Código concepto DIAN dentro del formato (ej: '5001', '5004', '4001', '1315', '2201')
    linked_entity_type VARCHAR(40),  -- 'business_bank_account' | 'enterprise_loan' | 'enterprise_asset'
    linked_entity_id UUID,           -- ID de la cuenta bancaria o préstamo vinculado automáticamente a esta subcuenta/auxiliar
    default_tax_rate NUMERIC(5,2) DEFAULT 0.00,
    deductible_pct NUMERIC(5,2) NOT NULL DEFAULT 100.00, -- 100%, 50% (GMF 4x1000) o 0% (No deducible en Renta)
    is_deductible_default BOOLEAN DEFAULT TRUE,
    is_system BOOLEAN DEFAULT TRUE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(client_id, puc_code)
);
CREATE INDEX IF NOT EXISTS idx_accounting_accounts_client ON accounting_accounts(client_id);
CREATE INDEX IF NOT EXISTS idx_accounting_accounts_parent ON accounting_accounts(client_id, parent_code);
```

#### Árbol Completo de Referencia PUC / NIIF Colombia (Seed en `src/data/pucColombiaSeed.ts` — Óptica, Comercio y Servicios)

> **Regla para Ingeniería:** El seed real en `src/data/pucColombiaSeed.ts` debe incluir **todos los nodos padre intermedios** (para que ninguna subcuenta quede huérfana en el árbol estilo Alegra) además de subcuentas específicas de óptica, comercio, pasarelas de pago y cumplimiento tributario colombiano:

| Código PUC | Nombre de Cuenta / Nodo | Nvl | Imp. | Nat. | `account_use` | 3ro | Ded.% | Formato / Concepto DIAN |
| :--- | :--- | :---: | :---: | :---: | :--- | :---: | :---: | :--- |
| **`1`** | **ACTIVO** *(Balance General)* | 1 | No | Débito | `ninguno` | — | — | Clase 1 (NIIF Activos) |
| `11` | **Disponible (Efectivo y equivalentes)** | 2 | No | Débito | `ninguno` | — | — | NIIF Sec. 7 |
| `1105` | Caja | 3 | No | Débito | `bancos_efectivo` | — | — | Padre `11` |
| `110505` | Caja General | 4 | Sí | Débito | `bancos_efectivo` | No | — | `caja_general` |
| `110510` | Caja Menor | 4 | Sí | Débito | `bancos_efectivo` | No | — | `caja_menor` |
| `1110` | Bancos | 3 | No | Débito | `bancos` | — | — | Conciliable |
| `111005` | Bancos Nacionales (Cuentas Corrientes) | 4 | Sí | Débito | `bancos` | Sí | — | `bancos` (Conciliable) |
| `1115` | Remesas y Pasarelas en Tránsito | 3 | No | Débito | `bancos_pasarela` | — | — | Conciliable |
| `111505` | Datáfono / Bold / Sistecrédito / Addi por Conciliar | 4 | Sí | Débito | `bancos_pasarela` | Sí | — | `pasarelas_transito` |
| `1120` | Cuentas de Ahorro | 3 | No | Débito | `bancos` | — | — | Conciliable |
| `112005` | Cuentas de Ahorro Nacionales y Billeteras (Nequi/Daviplata) | 4 | Sí | Débito | `bancos` | Sí | — | `bancos_ahorro` (Conciliable) |
| `12` | **Inversiones** | 2 | No | Débito | `ninguno` | — | — | NIIF Sec. 11 |
| `122505` | Certificados de Depósito a Término (CDT) y Fiducuenta | 4 | Sí | Débito | `ninguno` | Sí | — | `1008` / Cartera inversión |
| `13` | **Deudores Comerciales y Otras Cuentas por Cobrar** | 2 | No | Débito | `ninguno` | — | — | NIIF Sec. 11 |
| `1305` | Clientes | 3 | No | Débito | `cxc` | — | — | Padre `13` |
| `130505` | Clientes Nacionales (Cartera por Cobrar / Cuotas) | 4 | Sí | Débito | `cxc` | Sí | — | `1008` (`1315`) |
| `1355` | Anticipo de Impuestos y Contribuciones (Saldos a Favor) | 3 | No | Débito | `impuestos` | — | — | Padre `13` |
| `135515` | Retención en la Fuente (A favor por ventas/servicios) | 4 | Sí | Débito | `impuestos` | Sí | — | `1008` / Impuestos a favor |
| `135517` | Impuesto a las Ventas Retenido (ReteIVA a favor) | 4 | Sí | Débito | `impuestos` | Sí | — | `1008` |
| `135518` | Impuesto de Industria y Comercio Retenido (ReteICA a favor) | 4 | Sí | Débito | `impuestos` | Sí | — | `1008` |
| `1365` | Cuentas por Cobrar a Trabajadores | 3 | No | Débito | `nomina` | — | — | Padre `13` |
| `136595` | Anticipos y Préstamos a Empleados | 4 | Sí | Débito | `nomina` | Sí | — | `1008` |
| `14` | **Inventarios** | 2 | No | Débito | `inventario` | — | — | NIIF Sec. 13 |
| `1435` | Mercancías No Fabricadas por la Empresa | 3 | No | Débito | `inventario` | — | — | Padre `14` |
| `143501` | Inventario — Monturas y Gafas | 4 | Sí | Débito | `inventario` | Sí | — | `1001` (`5007` compra) |
| `143502` | Inventario — Lentes Oftálmicos y Contacto | 4 | Sí | Débito | `inventario` | Sí | — | `1001` (`5007` compra) |
| `143503` | Inventario — Accesorios, Líquidos e Insumos | 4 | Sí | Débito | `inventario` | Sí | — | `1001` (`5007` compra) |
| `15` | **Propiedades, Planta y Equipo** | 2 | No | Débito | `propiedad_planta_equipo` | — | — | NIIF Sec. 17 |
| `1520` | Maquinaria y Equipo | 3 | No | Débito | `propiedad_planta_equipo` | — | — | Padre `15` |
| `152005` | Equipos de Optometría, Tallado y Biseladora | 4 | Sí | Débito | `propiedad_planta_equipo` | Sí | — | `1001` (`5008` Activos fijos) |
| `1524` | Equipo de Oficina | 3 | No | Débito | `propiedad_planta_equipo` | — | — | Padre `15` |
| `152405` | Muebles, Enseres, Vitrinas y Estantería | 4 | Sí | Débito | `propiedad_planta_equipo` | Sí | — | `1001` (`5008`) |
| `1528` | Equipo de Computación y Comunicación | 3 | No | Débito | `propiedad_planta_equipo` | — | — | Padre `15` |
| `152805` | Equipos de Cómputo, POS, Impresoras y Redes | 4 | Sí | Débito | `propiedad_planta_equipo` | Sí | — | `1001` (`5008`) |
| `1592` | Depreciación Acumulada (Naturaleza CR) | 3 | No | Crédito | `propiedad_planta_equipo` | — | — | Padre `15` |
| `159215` | Depreciación Acumulada Maquinaria y Equipos | 4 | Sí | Crédito | `propiedad_planta_equipo` | No | — | NIIF Sec. 17 |
| `16` | **Intangibles** *(Marcas / Software)* | 2 | No | Débito | `ninguno` | — | — | NIIF Sec. 18 |
| `161005` | Licencias de Software, Dominios y Marcas Registradas | 4 | Sí | Débito | `ninguno` | Sí | — | `1001` (`5008`) |
| `17` | **Diferidos** *(Pagados por Anticipado / Adecuaciones Local)* | 2 | No | Débito | `ninguno` | — | — | Padre `1` |
| `170520` | Seguros y Pólizas Pagadas por Anticipado | 4 | Sí | Débito | `ninguno` | Sí | — | `1001` (`5016`) |
| `171048` | Mejoras y Adecuaciones en Local Arrendado | 4 | Sí | Débito | `ninguno` | Sí | — | `1001` (`5008` / `5016`) |
| **`2`** | **PASIVO** *(Balance General — **No es Gastos**)* | 1 | No | Crédito | `ninguno` | — | — | Clase 2 (NIIF Pasivos) |
| `21` | **Obligaciones Financieras** | 2 | No | Crédito | `ninguno` | — | — | NIIF Sec. 11 |
| `2105` | Bancos Nacionales | 3 | No | Crédito | `ninguno` | — | — | Padre `21` |
| `210505` | Sobregiros Bancarios | 4 | Sí | Crédito | `bancos_credito` | Sí | — | `1009` (`2206`) |
| `210510` | Pagarés Bancarios | 4 | Sí | Crédito | `ninguno` | Sí | — | `1009` (`2206`) |
| `210515` | Cartas de Crédito | 4 | Sí | Crédito | `ninguno` | Sí | — | `1009` (`2206`) |
| `210520` | Aceptaciones Bancarias | 4 | Sí | Crédito | `ninguno` | Sí | — | `1009` (`2206`) |
| `210525` | Tarjetas con Entidades Bancarias (Tarjetas de Crédito) | 4 | Sí | Crédito | `bancos_credito` | Sí | — | `1009` (`2206`) (Conciliable) |
| `210530` | Préstamos Bancarios / Créditos de Libre Inversión | 4 | Sí | Crédito | `ninguno` | Sí | — | `1009` (`2206`) |
| `211005` | Obligaciones Financieras con Bancos del Exterior | 4 | Sí | Crédito | `ninguno` | Sí | — | `1009` |
| `212005` | Compañías de Financiamiento Comercial / Leasing | 4 | Sí | Crédito | `ninguno` | Sí | — | `1009` |
| `22` | **Proveedores** | 2 | No | Crédito | `cxp` | — | — | NIIF Sec. 11 |
| `2205` | Proveedores Nacionales | 3 | No | Crédito | `cxp` | — | — | Padre `22` |
| `220505` | Proveedores Nacionales — Mercancía / Monturas | 4 | Sí | Crédito | `cxp` | Sí | — | `1009` (`2201`) |
| `220510` | Laboratorios Ópticos por Pagar | 4 | Sí | Crédito | `cxp` | Sí | — | `1009` (`2201`) |
| `221005` | Proveedores del Exterior (Importaciones) | 4 | Sí | Crédito | `cxp` | Sí | — | `1009` (`2202`) |
| `23` | **Cuentas por Pagar y Retenciones** | 2 | No | Crédito | `cxp` | — | — | Padre `2` |
| `2335` | Costos y Gastos por Pagar | 3 | No | Crédito | `cxp` | — | — | Padre `23` |
| `233525` | Honorarios por Pagar | 4 | Sí | Crédito | `cxp` | Sí | — | `1009` |
| `233540` | Arrendamientos por Pagar | 4 | Sí | Crédito | `cxp` | Sí | — | `1009` |
| `233550` | Servicios Públicos por Pagar | 4 | Sí | Crédito | `cxp` | Sí | — | `1009` |
| `233595` | Otros Costos y Gastos por Pagar | 4 | Sí | Crédito | `cxp` | Sí | — | `1009` |
| `2365` | Retención en la Fuente por Pagar (F. 350 DIAN) | 3 | No | Crédito | `impuestos` | — | — | Padre `23` |
| `236505` | Retefuente Salarios y Pagos Laborales | 4 | Sí | Crédito | `impuestos` | Sí | — | `1001` (Col. Rete) |
| `236515` | Retefuente Honorarios (10% / 11%) | 4 | Sí | Crédito | `impuestos` | Sí | — | `1001` |
| `236525` | Retefuente Servicios (4% / 6%) | 4 | Sí | Crédito | `impuestos` | Sí | — | `1001` |
| `236530` | Retefuente Arrendamientos (3.5%) | 4 | Sí | Crédito | `impuestos` | Sí | — | `1001` |
| `236540` | Retefuente Compras (2.5% / 3.5%) | 4 | Sí | Crédito | `impuestos` | Sí | — | `1001` |
| `236575` | Autorretención Especial en Renta (Dec. 2201) | 4 | Sí | Crédito | `impuestos` | Sí | — | Impuestos |
| `2367` | Impuesto a las Ventas Retenido (ReteIVA por Pagar) | 3 | No | Crédito | `impuestos` | — | — | Padre `23` |
| `236701` | ReteIVA Practicado (15%) | 4 | Sí | Crédito | `impuestos` | Sí | — | `1001` |
| `2368` | Impuesto de Industria y Comercio Retenido (ReteICA) | 3 | No | Crédito | `impuestos` | — | — | Padre `23` |
| `236805` | ReteICA Practicado por Pagar | 4 | Sí | Crédito | `impuestos` | Sí | — | Impuestos Municipales |
| `2370` | Retenciones y Aportes de Nómina | 3 | No | Crédito | `nomina` | — | — | Padre `23` |
| `237005` | Aportes a Entidades Promotoras de Salud (EPS) | 4 | Sí | Crédito | `nomina` | Sí | — | `1009` |
| `237006` | Aportes a Administradoras de Riesgos Laborales (ARL) | 4 | Sí | Crédito | `nomina` | Sí | — | `1009` |
| `237010` | Aportes Parafiscales (CCF / SENA / ICBF) | 4 | Sí | Crédito | `nomina` | Sí | — | `1009` |
| `2380` | Acreedores Varios | 3 | No | Crédito | `nomina` | — | — | Padre `23` |
| `238030` | Fondos de Cesantías y Pensiones por Pagar (AFP) | 4 | Sí | Crédito | `nomina` | Sí | — | `1009` |
| `24` | **Impuestos, Gravámenes y Tasas** | 2 | No | Crédito | `impuestos` | — | — | Padre `2` |
| `240405` | Impuesto de Renta y Complementarios Vigencia Fiscal | 4 | Sí | Crédito | `impuestos` | Sí | — | `1009` |
| `2408` | Impuesto sobre las Ventas por Pagar (IVA) | 3 | No | Crédito | `impuestos` | — | — | Padre `24` |
| `240801` | IVA Generado por Pagar (Ventas) | 4 | Sí | Crédito | `impuestos` | Sí | — | `1006` |
| `240802` | IVA Descontable (Compras y Gastos — Naturaleza DB) | 4 | Sí | Débito | `impuestos` | Sí | — | `1005` |
| `241205` | Impuesto de Industria y Comercio (ICA) por Pagar | 4 | Sí | Crédito | `impuestos` | Sí | — | Impuestos |
| `249505` | Impuesto Nacional al Consumo (8%) | 4 | Sí | Crédito | `impuestos` | Sí | — | `1006` |
| `25` | **Obligaciones Laborales** | 2 | No | Crédito | `nomina` | — | — | NIIF Sec. 28 |
| `250505` | Salarios y Nómina por Pagar | 4 | Sí | Crédito | `nomina` | Sí | — | `1009` (`2204`) |
| `251005` | Cesantías Consolidadas por Pagar | 4 | Sí | Crédito | `nomina` | Sí | — | `1009` |
| `251505` | Intereses sobre Cesantías por Pagar | 4 | Sí | Crédito | `nomina` | Sí | — | `1009` |
| `252005` | Prima de Servicios por Pagar | 4 | Sí | Crédito | `nomina` | Sí | — | `1009` |
| `252505` | Vacaciones Consolidadas por Pagar | 4 | Sí | Crédito | `nomina` | Sí | — | `1009` |
| `26` | **Pasivos Estimados y Provisiones** | 2 | No | Crédito | `nomina` | — | — | Padre `2` |
| `261005` | Provisiones Prestaciones Sociales | 4 | Sí | Crédito | `nomina` | Sí | — | Nómina |
| `28` | **Otros Pasivos** *(Anticipos Recibidos de Clientes)* | 2 | No | Crédito | `cxc` | — | — | Padre `2` |
| `280505` | Anticipos / Señas de Clientes por Trabajos en Curso | 4 | Sí | Crédito | `cxc` | Sí | — | `1009` (`2208`) |
| **`3`** | **PATRIMONIO** *(Balance General)* | 1 | No | Crédito | `ninguno` | — | — | Clase 3 (NIIF Patrimonio) |
| `31` | **Capital Social** | 2 | No | Crédito | `ninguno` | — | — | Padre `3` |
| `310505` | Capital Suscrito y Pagado / Aportes Iniciales | 4 | Sí | Crédito | `ninguno` | Sí | — | `1010` (`3001`) |
| `330505` | Reserva Legal (10%) | 4 | Sí | Crédito | `ninguno` | No | — | Patrimonio |
| `360505` | Utilidad del Ejercicio | 4 | Sí | Crédito | `ninguno` | No | — | Cierre anual |
| `370505` | Resultados Acumulados de Ejercicios Anteriores | 4 | Sí | Crédito | `ninguno` | No | — | Patrimonio |
| **`4`** | **INGRESOS** *(Estado de Resultados P&G)* | 1 | No | Crédito | `ninguno` | — | — | Clase 4 (NIIF Sec. 23) |
| `41` | **Ingresos Operacionales** | 2 | No | Crédito | `ninguno` | — | — | Padre `4` |
| `4135` | Comercio al por Mayor y al por Menor | 3 | No | Crédito | `ninguno` | — | — | Padre `41` |
| `413501` | Ingresos Venta de Monturas y Gafas | 4 | Sí | Crédito | `ninguno` | Sí | — | `1007` (`4001`) |
| `413502` | Ingresos Venta de Lentes Oftálmicos | 4 | Sí | Crédito | `ninguno` | Sí | — | `1007` (`4001`) |
| `413503` | Ingresos Venta Accesorios y Comercio General | 4 | Sí | Crédito | `ninguno` | Sí | — | `1007` (`4001`) |
| `4165` | Servicios Sociales y de Salud | 3 | No | Crédito | `ninguno` | — | — | Padre `41` |
| `416501` | Ingresos Servicios de Optometría y Consultas | 4 | Sí | Crédito | `ninguno` | Sí | — | `1007` (`4001`) |
| `417501` | Devoluciones / Notas Crédito en Ventas (Naturaleza DB) | 4 | Sí | Débito | `ninguno` | Sí | — | `1007` (`4004`) |
| `42` | **Ingresos No Operacionales** | 2 | No | Crédito | `ninguno` | — | — | Padre `4` |
| `421005` | Rendimientos Financieros e Intereses | 4 | Sí | Crédito | `ninguno` | Sí | — | `1007` (`4002`) |
| `429581` | Ajuste al Peso / Aprovechamientos y Sobrantes | 4 | Sí | Crédito | `ninguno` | No | — | `1007` |
| **`5`** | **GASTOS** *(Estado de Resultados P&G)* | 1 | No | Débito | `ninguno` | — | — | Clase 5 (NIIF Gastos) |
| `51` | **Operacionales de Administración** | 2 | No | Débito | `ninguno` | — | — | Padre `5` |
| `5105` | Gastos de Personal (Administración) | 3 | No | Débito | `nomina` | — | — | Padre `51` |
| `510506` | Sueldos y Salarios | 4 | Sí | Débito | `nomina` | Sí | 100 | `1001` (`5001`) |
| `510515` | Horas Extras y Recargos | 4 | Sí | Débito | `nomina` | Sí | 100 | `1001` (`5001`) |
| `510527` | Auxilio de Transporte | 4 | Sí | Débito | `nomina` | Sí | 100 | `1001` (`5001`) |
| `510530` | Cesantías e Intereses sobre Cesantías | 4 | Sí | Débito | `nomina` | Sí | 100 | `1001` (`5001`) |
| `510536` | Prima de Servicios y Vacaciones | 4 | Sí | Débito | `nomina` | Sí | 100 | `1001` (`5001`) |
| `510568` | Aportes Seguridad Social (EPS/AFP/ARL) y Parafiscales | 4 | Sí | Débito | `nomina` | Sí | 100 | `1001` (`5010`/`5011`/`5012`) |
| `5110` | Honorarios | 3 | No | Débito | `ninguno` | — | — | Padre `51` |
| `511025` | Asesoría Contable, Jurídica y Auditoría | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5002`) |
| `511030` | Honorarios Profesionales Optómetras / Médicos Externos | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5002`) |
| `5115` | Impuestos Asumidos | 3 | No | Débito | `impuestos` | — | — | Padre `51` |
| `511505` | Industria y Comercio (ICA) / Cámara / Tasas | 4 | Sí | Débito | `impuestos` | Sí | 100 | `1001` (`5015`) |
| `512010` | Arrendamiento de Local / Construcciones | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5005`) |
| `513025` | Seguros (Incendio, Robo, Responsabilidad Civil) | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5016`) |
| `5135` | Servicios | 3 | No | Débito | `ninguno` | — | — | Padre `51` |
| `513525` | Acueducto, Alcantarillado y Energía Eléctrica | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5004`) |
| `513535` | Teléfono, Internet, Hosting y Licencias SaaS | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5004`) |
| `514005` | Gastos Legales (Notaría, Registro Mercantil, Trámites) | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5016`) |
| `514520` | Mantenimiento, Adecuaciones y Reparaciones | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5004`) |
| `516015` | Depreciaciones (Maquinaria, Muebles y Cómputo) | 4 | Sí | Débito | `ninguno` | No | 100 | `1001` (`5020` / NIIF) |
| `5195` | Gastos Diversos Administrativos | 3 | No | Débito | `ninguno` | — | — | Padre `51` |
| `519525` | Elementos de Aseo, Cafetería e Insumos Operativos | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5016`) |
| `519530` | Útiles, Papelería y Fotocopias | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5016`) |
| `519545` | Transporte, Fletes, Envíos y Domicilios | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5004` / `5016`) |
| `52` | **Operacionales de Ventas** | 2 | No | Débito | `ninguno` | — | — | Padre `5` |
| `520518` | Comisiones a Vendedores y Asesores Comerciales | 4 | Sí | Débito | `nomina` | Sí | 100 | `1001` (`5001` / `5003`) |
| `529560` | Publicidad, Pauta Digital (Meta/Google) y Marketing | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5004` / `5016`) |
| `529595` | Otros Gastos Operativos de Venta | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5016`) |
| `53` | **Gastos No Operacionales** | 2 | No | Débito | `ninguno` | — | — | Padre `5` |
| `5305` | Gastos Financieros | 3 | No | Débito | `ninguno` | — | — | Padre `53` |
| `530505` | Cuotas de Manejo y Comisiones Bancarias | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5006`) |
| `530515` | Comisiones Datáfono, Addi, Sistecrédito y Pasarelas | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5004` / `5006`) |
| `530520` | Intereses sobre Préstamos Bancarios | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5006`) |
| `530595` | Gravamen a los Movimientos Financieros (GMF 4x1000) | 4 | Sí | Débito | `ninguno` | Sí | **50** | Art. 115 E.T. (50% ded.) |
| `5395` | Gastos Diversos / **No Deducibles Fiscalmente** | 3 | No | Débito | `ninguno` | — | — | Conciliación Fiscal |
| `539520` | Multas, Sanciones, Litigios y Gastos Sin Soporte DIAN | 4 | Sí | Débito | `ninguno` | Sí | **0** | No deducible en Renta |
| **`6`** | **COSTOS DE VENTAS** *(Estado de Resultados P&G)* | 1 | No | Débito | `ninguno` | — | — | Clase 6 (NIIF Costo) |
| `61` | **Costo de Ventas y de Prestación de Servicios** | 2 | No | Débito | `ninguno` | — | — | Padre `6` |
| `6135` | Comercio al por Mayor y al por Menor | 3 | No | Débito | `ninguno` | — | — | Padre `61` |
| `613501` | Costo de Ventas — Monturas y Mercancía Vendida | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5007`) |
| `613502` | Costo de Ventas — Laboratorio de Lentes | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5004` / `5007`) |
| `616501` | Costo de Prestación de Servicios Clínicos / Optometría | 4 | Sí | Débito | `ninguno` | Sí | 100 | `1001` (`5004`) |

> **Notas de Cumplimiento DIAN y Experiencia Alegra:**
> 1. Todos los nodos agrupadores (`1`, `11`, `1105`, `1110`... hasta `6135`) tienen `allows_entries = FALSE` para impedir contabilizar en cuentas padre y garantizar sumatorias jerárquicas limpias en Balance y P&G.
> 2. Además de `5001`–`5016` (Formato `1001`), el catálogo clasifica `1005`, `1006`, `1007`, `1008`, `1009` y `1010` y permite al contador crear nuevas subcuentas o importar/exportar su PUC personalizado en Excel/CSV sin tocar código.

---

### 3.2. Configuración Fiscal del Negocio (`clients`)

Agregar a `clients` (y exponer en `SaaSErpStoreSettings.tsx` + `SaaSErpHabilitacionDian.tsx`):

```sql
ALTER TABLE clients ADD COLUMN IF NOT EXISTS tax_regime VARCHAR(40) DEFAULT 'no_responsable_iva';
  -- Valores: 'no_responsable_iva' | 'responsable_iva' | 'regimen_simple' | 'impoconsumo'
ALTER TABLE clients ADD COLUMN IF NOT EXISTS default_tax_rate NUMERIC(5,2) DEFAULT 0.00;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS prices_include_tax BOOLEAN DEFAULT TRUE;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS is_withholding_agent BOOLEAN DEFAULT FALSE;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS municipality_code VARCHAR(10);
ALTER TABLE clients ADD COLUMN IF NOT EXISTS ciiu_code VARCHAR(10);
```

---

### 3.3. Terceros Completos en Proveedores (`suppliers`) y Productos (`products`, `product_categories`)

#### Proveedores / Laboratorios / Contratistas (`suppliers`)
```sql
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS document_type VARCHAR(10) DEFAULT 'NIT'; -- 'NIT' | 'CC' | 'CE' | 'PAS'
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS document_number VARCHAR(30);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS dv VARCHAR(2);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS person_type VARCHAR(20) DEFAULT 'juridica'; -- 'juridica' | 'natural'
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS tax_regime VARCHAR(40) DEFAULT 'responsable_iva';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS municipality VARCHAR(100);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS default_puc_code VARCHAR(20);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS default_dian_concept VARCHAR(10);
```

#### Categorías de Producto (`product_categories`) y Productos (`products`)
Cada categoría (ej. *Monturas*, *Lentes*, *Accesorios*, *Consultas*) define sus códigos PUC por defecto para que todo producto heredado quede automáticamente clasificado:

```sql
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS puc_inventory_code VARCHAR(20) DEFAULT '143501';
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS puc_income_code VARCHAR(20) DEFAULT '413501';
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS puc_cost_code VARCHAR(20) DEFAULT '613501';
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS dian_exogena_concept VARCHAR(10) DEFAULT '5007';
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS default_tax_rate NUMERIC(5,2) DEFAULT 0.00;

ALTER TABLE products ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,2) DEFAULT 0.00;
ALTER TABLE products ADD COLUMN IF NOT EXISTS tax_type VARCHAR(20) DEFAULT 'EXENTO'; -- 'EXENTO' | 'EXCLUIDO' | 'IVA' | 'INC'
ALTER TABLE products ADD COLUMN IF NOT EXISTS puc_inventory_code VARCHAR(20);
ALTER TABLE products ADD COLUMN IF NOT EXISTS puc_income_code VARCHAR(20);
ALTER TABLE products ADD COLUMN IF NOT EXISTS puc_cost_code VARCHAR(20);
```

---

### 3.4. Registro de Gastos Renovado (`monthly_fixed_expenses`)

Repara todos los bugs detectados y añade trazabilidad fiscal completa:

```sql
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS payment_method VARCHAR(30) DEFAULT 'transferencia';
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20) DEFAULT '529595';
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS dian_concept_code VARCHAR(10) DEFAULT '5016';
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS third_party_name VARCHAR(150);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS third_party_doc_type VARCHAR(10) DEFAULT 'NIT';
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS third_party_doc_number VARCHAR(30);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS invoice_reference VARCHAR(60);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS support_type VARCHAR(30) DEFAULT 'sin_soporte';
  -- 'factura_electronica' | 'documento_soporte' | 'recibo_caja' | 'planilla_pila' | 'cuenta_cobro' | 'sin_soporte'
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14,2) DEFAULT 0.00;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,2) DEFAULT 0.00;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(14,2) DEFAULT 0.00;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS withholding_rate NUMERIC(5,2) DEFAULT 0.00;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS withholding_amount NUMERIC(14,2) DEFAULT 0.00;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS net_paid NUMERIC(14,2);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS is_deductible BOOLEAN DEFAULT TRUE;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'pagado'; -- 'pagado' | 'por_pagar'
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS receipt_url TEXT;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'active'; -- 'active' | 'annulled'
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS annulled_reason TEXT;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS annulled_by VARCHAR(150);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS annulled_at TIMESTAMP;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS created_by_user_id UUID;
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS created_by_user_name VARCHAR(150);
ALTER TABLE monthly_fixed_expenses ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
```

> **Migración de compatibilidad para gastos viejos:** Un `UPDATE` idempotente en arranque (solo donde `puc_code IS NULL`) debe mapear las 7 categorías heredadas (`operativo -> 512010 / 5005`, `servicios -> 513525 / 5004`, `tecnologia -> 513535 / 5004`, `mantenimiento -> 514520 / 5004`, `insumos -> 519525 / 5016`, `transporte -> 519545 / 5004`, `otros -> 529595 / 5016`) e igualar `subtotal = amount`, `net_paid = amount` cuando `subtotal = 0`.

### 3.4.1. Traslados de Tesorería / Consignaciones (`treasury_transfers`)

Separar los movimientos internos de efectivo hacia bancos (consignaciones de ventas/recaudos) para que descuenten del efectivo en `cash_shifts` **sin inflar los Gastos Operativos ni aparecer como gasto deducible ante la DIAN**:

```sql
CREATE TABLE IF NOT EXISTS treasury_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    transfer_type VARCHAR(30) NOT NULL DEFAULT 'consignacion_banco', -- 'consignacion_banco' | 'fondo_caja_menor' | 'traslado_bancos'
    transfer_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC(14,2) NOT NULL,
    from_channel VARCHAR(30) NOT NULL DEFAULT 'caja_general', -- 'caja_general' | 'caja_menor' | 'banco'
    from_bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL,
    to_bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL,
    reference_number VARCHAR(80),
    notes TEXT,
    receipt_url TEXT,
    status VARCHAR(20) DEFAULT 'active', -- 'active' | 'annulled'
    created_by_user_id UUID,
    created_by_user_name VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_treasury_transfers_client_date ON treasury_transfers(client_id, transfer_date);
```

---

### 3.5. Documentos Soporte Separados de Ventas (`support_documents`)

Sacar el Documento Soporte de la tabla `invoices` para que jamás contamine ingresos ni arqueos:

```sql
CREATE TABLE IF NOT EXISTS support_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    document_number VARCHAR(50) NOT NULL,
    issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
    supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
    provider_name VARCHAR(150) NOT NULL,
    provider_doc_type VARCHAR(10) DEFAULT 'CC',
    provider_doc_number VARCHAR(30) NOT NULL,
    provider_phone VARCHAR(30),
    provider_email VARCHAR(120),
    concept TEXT NOT NULL,
    puc_code VARCHAR(20) DEFAULT '511030',
    dian_concept_code VARCHAR(10) DEFAULT '5002',
    gross_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    withholding_rate NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    withholding_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    net_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    payment_method VARCHAR(30) DEFAULT 'transferencia',
    bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL,
    cuds VARCHAR(150),
    qr_code_url TEXT,
    electronic_status VARCHAR(30) DEFAULT 'draft', -- 'draft' | 'accepted' | 'rejected'
    fe_provider_used VARCHAR(30),
    external_document_id VARCHAR(100),
    external_pdf_url TEXT,
    expense_id UUID REFERENCES monthly_fixed_expenses(id) ON DELETE SET NULL,
    created_by_user_id UUID,
    created_by_user_name VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(client_id, document_number)
);
```

- **Migración histórica segura**: Si existen filas en `invoices` con `invoice_number LIKE 'DS-%'`, copiarlas a `support_documents` si no existen aún, y en `invoices` marcarlas con `document_type = 'DS'` (agregando `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS document_type VARCHAR(10) DEFAULT 'FV'`) y filtrar siempre `COALESCE(document_type, 'FV') = 'FV'` en `accounting/summary`, `accounting/daily-trend`, `accounting/invoices` y `cash_shifts`.

---

### 3.6. Facturas, Detalle, Compras y Nómina Persistida

1. **En `invoices` e `invoice_items`** (congelar costo e impuesto al instante de venta):
   ```sql
   ALTER TABLE invoices ADD COLUMN IF NOT EXISTS document_type VARCHAR(10) DEFAULT 'FV'; -- 'FV' | 'POS' | 'NC' | 'ND'
   ALTER TABLE invoices ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14,2) DEFAULT 0.00;
   ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(14,2) DEFAULT 0.00;
   ALTER TABLE invoices ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(14,2) DEFAULT 0.00;
   ALTER TABLE invoices ADD COLUMN IF NOT EXISTS tax_breakdown JSONB DEFAULT '[]'::jsonb;
   ALTER TABLE invoices ADD COLUMN IF NOT EXISTS total_cost_amount NUMERIC(14,2) DEFAULT 0.00;
   ALTER TABLE invoices ADD COLUMN IF NOT EXISTS reference_invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL; -- Para Notas Crédito

   ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,2) DEFAULT 0.00;
   ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(14,2) DEFAULT 0.00;
   ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14,2) DEFAULT 0.00;
   ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS puc_income_code VARCHAR(20);
   ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS puc_cost_code VARCHAR(20);
   ```
   *(Nota: `invoice_items.cost_price` ya existe en `initDb.ts` línea 553, pero nunca se puebla en `POST /invoices`; debe poblarse obligatoriamente con el `cost_price` del producto o variante al vender).*

2. **En `purchase_orders`** (compras de monturas y mercancía):
   ```sql
   ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS supplier_invoice_number VARCHAR(60);
   ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14,2) DEFAULT 0.00;
   ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(14,2) DEFAULT 0.00;
   ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS withholding_amount NUMERIC(14,2) DEFAULT 0.00;
   ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'por_pagar'; -- 'pagado' | 'por_pagar' | 'parcial'
   ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS due_date DATE;
   ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(30) DEFAULT 'transferencia';
   ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES business_bank_accounts(id) ON DELETE SET NULL;
   ```

3. **En `lab_jobs`** (costos de laboratorio de lentes):
   ```sql
   ALTER TABLE lab_jobs ADD COLUMN IF NOT EXISTS lab_cost NUMERIC(14,2) DEFAULT 0.00; -- Costo real que cobra el taller (distinto al precio al paciente)
   ALTER TABLE lab_jobs ADD COLUMN IF NOT EXISTS lab_invoice_number VARCHAR(60);
   ALTER TABLE lab_jobs ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'por_pagar';
   ```

4. **Liquidaciones de Nómina Persistidas y Nómina Electrónica DIAN (Res. 000013/2021)**:
   Hoy `employees` no guarda cédula, correo ni municipio del trabajador, y `/payroll-summary` calcula al vuelo sin persistir ni transmitir **CUNE**. Se requiere:
   ```sql
   -- Campos DIAN obligatorios en employees para transmisión de Nómina Electrónica
   ALTER TABLE employees ADD COLUMN IF NOT EXISTS document_type VARCHAR(10) DEFAULT 'CC'; -- 'CC' | 'CE' | 'TI' | 'PAS'
   ALTER TABLE employees ADD COLUMN IF NOT EXISTS document_number VARCHAR(30);
   ALTER TABLE employees ADD COLUMN IF NOT EXISTS email VARCHAR(120);
   ALTER TABLE employees ADD COLUMN IF NOT EXISTS address VARCHAR(200);
   ALTER TABLE employees ADD COLUMN IF NOT EXISTS municipality_code VARCHAR(10);
   ALTER TABLE employees ADD COLUMN IF NOT EXISTS worker_type_code VARCHAR(10) DEFAULT '01'; -- '01'=Dependiente, '12'=Aprendiz SENA
   ALTER TABLE employees ADD COLUMN IF NOT EXISTS worker_subtype_code VARCHAR(10) DEFAULT '00';
   ALTER TABLE employees ADD COLUMN IF NOT EXISTS integral_salary BOOLEAN DEFAULT FALSE;
   ALTER TABLE employees ADD COLUMN IF NOT EXISTS high_risk_pension BOOLEAN DEFAULT FALSE;

   -- Configuración y cupos de Nómina Electrónica por NIT Emisor (Factus / Aliados API)
   ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_dian_status VARCHAR(30) DEFAULT 'pendiente'; -- 'pendiente' | 'en_pruebas' | 'habilitado'
   ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_test_set_id VARCHAR(100);
   ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_numbering_range_id VARCHAR(50);
   ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_docs_limit INT DEFAULT 120;
   ALTER TABLE clients ADD COLUMN IF NOT EXISTS payroll_docs_used INT DEFAULT 0;
   -- Nota: si una sede tiene has_custom_tax_id = true, usa sus propias credenciales/cupo Factus; si es false, hereda NIT y cupo de parent_client_id.

   CREATE TABLE IF NOT EXISTS payroll_runs (
       id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
       client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE, -- Propietario del NIT emisor (matriz o sede NIT propio)
       issuer_tax_id VARCHAR(50) NOT NULL, -- NIT efectivo emisor ante DIAN
       period_month_year VARCHAR(7) NOT NULL, -- 'YYYY-MM'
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
       consecutive_number VARCHAR(40), -- Ej. NE-1, NE-2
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
       adjustment_type VARCHAR(20), -- NULL (original) | 'reemplazo' | 'eliminacion'
       predecessor_cune VARCHAR(150),
       created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
   );
   ```

---

### 3.7. Libro Diario Automático (`accounting_entries` + `accounting_entry_lines`) y Cierre de Período

Para que el contador tenga **Libro Diario, Libro Auxiliar por código PUC, Balance de Comprobación y Pre-Exógena DIAN** sin que el usuario digite asientos a mano:

```sql
CREATE TABLE IF NOT EXISTS accounting_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    cost_center_id VARCHAR(50), -- Sede / Sucursal origen para P&G multi-sede
    entry_number VARCHAR(40) NOT NULL,
    entry_date DATE NOT NULL,
    period_month_year VARCHAR(7) NOT NULL,
    source_type VARCHAR(40) NOT NULL, -- 'invoice' | 'installment_payment' | 'credit_note' | 'expense' | 'support_document' | 'purchase_order' | 'lab_job' | 'payroll_run' | 'treasury_transfer' | 'loan_disbursement' | 'loan_payment' | 'asset_purchase' | 'manual'
    source_id UUID,
    description TEXT NOT NULL,
    total_debit NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_credit NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    status VARCHAR(20) DEFAULT 'posted', -- 'posted' | 'reversed'
    created_by VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_acc_entries_client_period ON accounting_entries(client_id, period_month_year);

CREATE TABLE IF NOT EXISTS accounting_entry_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_id UUID NOT NULL REFERENCES accounting_entries(id) ON DELETE CASCADE,
    client_id VARCHAR(50) NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    cost_center_id VARCHAR(50),
    puc_code VARCHAR(20) NOT NULL,
    account_name VARCHAR(180) NOT NULL,
    dian_exogena_format VARCHAR(10), -- '1001' | '1005' | '1006' | '1007' | '1008' | '1009' | '1010'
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
    period_month_year VARCHAR(7) NOT NULL, -- 'YYYY-MM'
    is_locked BOOLEAN DEFAULT TRUE,
    locked_by VARCHAR(150),
    locked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    notes TEXT,
    UNIQUE(client_id, period_month_year)
);
```

---

### 3.8. Vínculo con Cuentas Bancarias del Negocio (`business_bank_accounts`) y Planeación Empresarial (`EnterprisePlanningModule.tsx`)

El módulo de **Cuentas Bancarias del Negocio** (`SaaSErpStoreSettings.tsx` → tabla `business_bank_accounts`) y el módulo de **Planeación Empresarial** (`EnterprisePlanningModule.tsx` → tablas `enterprise_initial_investment`, `enterprise_loans`, más las tablas huérfanas `business_assets` y `business_liabilities` ya creadas en backend) operan hoy desconectados de la contabilidad:

1. **Cuentas Bancarias del Negocio (`business_bank_accounts` → Subcuentas PUC `1110` / `1120`)**:
   - Hoy `business_bank_accounts` solo guarda texto informativo (`bank_name`, `account_type`, `account_number`, `account_holder`) para mostrarlo al cliente en POS y cotizaciones; si hay `0` cuentas registradas, ni transferencias ni consignaciones tienen cuenta destino real ni saldo contable.
   - **Diseño de integración**:
     ```sql
     ALTER TABLE business_bank_accounts ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20); -- Ej: '11200501' (Ahorros/Nequi) o '11100501' (Corriente)
     ALTER TABLE business_bank_accounts ADD COLUMN IF NOT EXISTS initial_balance NUMERIC(14,2) DEFAULT 0.00;
     ```
     - Al crear o editar una cuenta en **Cuentas Bancarias del Negocio**, el backend crea/actualiza automáticamente una **subcuenta auxiliar** en `accounting_accounts` bajo `1120` (si `account_type` es `ahorros`, `nequi` o `daviplata`) o `1110` (si es `corriente`), con `account_use = 'bancos'`, `allows_entries = TRUE`, `linked_entity_type = 'business_bank_account'` y `linked_entity_id = bank_account.id`.
     - Si el usuario indica `initial_balance > 0`, se genera un **Comprobante de Apertura (`manual`)** contra `310505` (Capital Social / Saldos Iniciales).
     - Desde **Contabilidad → Bancos / Catálogo de Cuentas**, la contadora puede ver cada cuenta bancaria con su saldo calculado (`initial_balance + Débitos - Créditos` en `accounting_entry_lines`) y usarla como origen/destino para consignaciones (`treasury_transfers`), pagos de gastos o abonos a obligaciones financieras (`2105`).

2. **Planeación Empresarial (`EnterprisePlanningModule.tsx` → Activos `15xx`, Obligaciones Financieras `2105` y Legal Hub)**:
   - **Brechas detectadas en auditoría de `EnterprisePlanningModule.tsx` y `src/server.ts`**:
     - `enterprise_initial_investment` (CAPEX: `adecuacion`, `mobiliario`, `maquinaria`, `inventario_inicial`, `licencias`, `reserva_caja`) y `enterprise_loans` (`bank_name`, `loan_amount`, `monthly_interest_rate`, `term_months`, `monthly_installment_amount`) viven aislados: no crean subcuentas PUC ni asientos cuando entra un préstamo bancario o se paga una cuota.
     - Existen rutas backend `GET/POST/DELETE /api/clients/:clientId/financial-planning/assets` y `/liabilities` sobre tablas `business_assets` y `business_liabilities` (`initDb.ts` líneas 1359–1380) **que no se llaman en ninguna pantalla del frontend**.
     - El endpoint `GET /planning/financial-model` (`src/server.ts` líneas 13126–13132) suma **todos** los registros históricos de `monthly_fixed_expenses` sin filtrar por mes vigente.
     - La pestaña `legal_hub` de `EnterprisePlanningModule.tsx` (líneas 79–81) tiene quemados en código `'Óptica & Servicios S.A.S.'` y NIT `'901.456.789-1'` en lugar de leer los datos reales del tenant en `clients`.
   - **Diseño de integración**:
     ```sql
     ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20); -- Subcuenta bajo 210530 / 210510 / 210525
     ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES business_bank_accounts(id);
     ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS linked_entry_id UUID;
     ALTER TABLE enterprise_loans ADD COLUMN IF NOT EXISTS creditor_nit VARCHAR(30);
     ALTER TABLE enterprise_initial_investment ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20); -- 152005, 152405, 1435xx, 16xx
     ALTER TABLE enterprise_initial_investment ADD COLUMN IF NOT EXISTS linked_entry_id UUID;
     ALTER TABLE business_assets ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20);
     ALTER TABLE business_liabilities ADD COLUMN IF NOT EXISTS puc_code VARCHAR(20);
     ```
     - Cada obligación en `enterprise_loans` puede vincularse con un clic (o automáticamente si marca *"Registrar desembolso en contabilidad"*) a su subcuenta auxiliar en **`210530` Préstamos Bancarios** (o `210525` Tarjetas / `210510` Pagarés) ingresando el dinero al banco destino (`1110`/`1120`) e imputando el abono mensual en **capital (`2105xx` Débito)** + **intereses (`530520` Débito)**.
     - Cada activo fijo o inversión inicial de CAPEX (`maquinaria`, `mobiliario`, `adecuacion`, etc.) mapea a Clase `1` (`152005`, `152405`, `1435xx`) y se unifica la lectura de `business_assets` / `business_liabilities` dentro de **Contabilidad → Cuentas por Pagar, Activos y Pasivos** para no dejar tablas huérfanas.
     - Reemplazar los valores quemados del `legal_hub` en `EnterprisePlanningModule.tsx` por los campos reales de `clients` (`business_name`, `tax_id`, régimen fiscal, dominio) y restringir `GET /planning/financial-model` al mes vigente (`YYYY-MM`).

---

## 4. ⚙️ Reglas de Negocio, Contabilización Automática y Seguridad

### 4.1. Matriz de Causación Automática (Partida Doble Invisible al Usuario)

Un servicio central en backend (`src/services/accountingService.ts`) generará asientos balanceados (`SUM(debit) == SUM(credit)`) de manera idempotente ante cada evento:

1. **Venta POS / Factura (`invoice`)**:
   - **Débito**: `110505` Caja (efectivo), `111005` Bancos (transferencia/tarjeta/Sistecrédito/Addi) o `130505` Clientes (crédito/saldo pendiente).
   - **Crédito**: `4135xx` / `416501` Ingresos según categoría de cada ítem (sobre base gravable neta) + `240801` IVA Generado (o `249505` Impoconsumo) si aplica.
   - **Costo de Ventas** (si los ítems tienen `cost_price > 0`): **Débito** `613501` Costo de Ventas / **Crédito** `1435xx` Inventarios.
2. **Abono a Cartera / Cuota (`installment_payment`)**:
   - **Débito**: `110505` Caja o `111005` Bancos según método de pago del abono.
   - **Crédito**: `130505` Clientes. *(No vuelve a sumar ingreso en P&G porque ya se causó en la venta; sí suma en Flujo de Caja / Recaudo del período).*
3. **Anulación / Nota Crédito (`credit_note`)**:
   - Reversa ingreso (`417501` Devoluciones en Ventas DB), IVA generado (`240801` DB), saldo pendiente o devolución de caja (`1305`/`1105`/`1110` CR), y reintegra inventario (`1435` DB vs `6135` CR).
4. **Registro de Gasto (`expense`)**:
   - **Débito**: Cuenta de gasto `puc_code` (sobre `subtotal`) + `240802` IVA Descontable (si `tax_amount > 0` y es responsable de IVA; si no es responsable, el IVA se suma al gasto como mayor valor del costo/gasto).
   - **Crédito**: `2365xx` Retefuente por Pagar (`withholding_amount` si aplica) + `110510`/`110505` Caja (si `efectivo`), `111005` Bancos (si `transferencia`/`tarjeta`) o `233525` Costos y Gastos por Pagar (si `por_pagar`).
5. **Documento Soporte (`support_document`)**:
   - Genera registro vinculado en `monthly_fixed_expenses` / `accounting_entries` con tercero `CC/NIT`, retención exacta (`withholding_rate` y `withholding_amount`) y cuenta PUC seleccionada.
6. **Recepción de Orden de Compra (`purchase_order`)**:
   - **Débito**: `1435xx` Inventario (según categoría de los ítems + flete prorrateado) + `240802` IVA Descontable (si aplica).
   - **Crédito**: `236540` Retefuente Compras (si aplica) + `220505` Proveedores Nacionales (si `por_pagar`) o `111005`/`110505` (si pagada de contado).
7. **Orden de Laboratorio (`lab_job` cuando registra `lab_cost > 0`)**:
   - **Débito**: `613502` Costo de Laboratorio.
   - **Crédito**: `220510` Laboratorios Ópticos por Pagar (con `supplier_id` del taller).
8. **Cierre Mensual de Nómina (`payroll_run`)**:
   - **Débito**: `510506` Sueldos, `510515` Extras/Recargos, `510527` Aux. Transporte, `510568` Seguridad Social y Parafiscales, `510530`/`510536` Provisiones.
   - **Crédito**: `1365xx`/Anticipos (`employee_advances` descontados), `237005`/`238030` Aportes por Pagar, `261005` Provisiones, `250505` Salarios por Pagar (o `111005`/`110505` al marcar pagada).
9. **Traslados de Tesorería / Consignaciones (`treasury_transfer`)**:
   - **Débito**: Subcuenta bancaria destino bajo `1110` / `1120` (vinculada a `business_bank_accounts`, ej. Bancolombia Ahorros).
   - **Crédito**: `110505` Caja General. *(No toca cuentas Clase 5 de gastos ni reduce la utilidad del P&G; sí descuenta del efectivo esperado en `cash_shifts` del día).*
10. **Obligaciones Financieras y CAPEX (`loan_disbursement` / `loan_payment` / `asset_purchase`)**:
   - **Desembolso de préstamo bancario**: **Débito** `1110`/`1120` Banco destino / **Crédito** subcuenta `210530` (Préstamo bancario específico).
   - **Pago de cuota de obligación financiera**: **Débito** `2105xx` (abono a capital) + `530520` (intereses y comisiones, Concepto DIAN `5006`) con NIT del banco / **Crédito** `1110`/`1120` (banco desde donde se paga).
   - **Compra de activo fijo / CAPEX**: **Débito** `152005` / `152405` (Concepto DIAN `5008`) / **Crédito** `1110`/`1105` o `2205`/`2380` Cuentas por pagar.
11. **Comprobante Contable Manual (`manual`)**:
   - Permite a la contadora registrar saldos iniciales, ajustes NIIF, reclasificaciones o cargos directos desde **Bancos** hacia cualquier **subcuenta imputable (`allows_entries = TRUE`)** con exigencia de **Tercero (NIT/CC)** y **partida doble balanceada (`SUM(debit) == SUM(credit)`)**.

### 4.2. Reglas Estrictas de Control, Fechas y Permisos

1. **Bloqueo de Períodos Cerrados**: Antes de crear, editar o anular un gasto, factura o asiento en una fecha `YYYY-MM`, el backend verifica `accounting_period_locks`. Si el mes está cerrado, devuelve `403` indicando que el período está bloqueado por contabilidad.
2. **Prohibición de `DELETE` físico en Gastos**:
   - `DELETE /fixed-expenses/:id` solo puede ejecutarlo `admin`, `superadmin` o `contabilidad`, y en lugar de destruir la fila hace **anulación lógica** (`status = 'annulled'`, motivo obligatorio, reversión de asiento en `accounting_entries` y registro en `system_audit_logs`).
   - En `PUT /fixed-expenses/:id`, solo `admin`/`contabilidad` pueden alterar `amount`, `expense_date`, `payment_method`, `puc_code`, `dian_concept_code` o `third_party_doc_number`.
3. **Coherencia de Arqueo de Caja (`cash_shifts`)**:
   - Un gasto en efectivo (`efectivo` o `efectivo_caja`) afecta el arqueo de un turno abierto solo si `COALESCE(expense_date, created_at::date) = shift_date` (y `status = 'active'`). Los gastos históricos de días anteriores (`expense_date < shift_date`) se registran en contabilidad sin alterar la caja física del turno de hoy.
   - Los traslados en efectivo desde `caja_general` (`treasury_transfers` con `transfer_date = shift_date` y `status = 'active'`) también se descuentan del efectivo esperado del turno y se muestran desglosados en la auditoría del arqueo como *"Consignación / Traslado a Banco"* (separado de Gastos Operativos).
4. **Zona Horaria Colombia (`America/Bogota`) y Validación de Montos**:
   - Centralizar en backend un helper `getTenantLocalDate(timezone)` (usando `Intl.DateTimeFormat('en-CA', { timeZone })`) y en frontend un helper equivalente junto con `dashboard/src/utils/dateTime.ts`, eliminando todo uso de `.toISOString().split('T')[0]` para fechas locales.
   - Validar estrictamente en backend (`POST`/`PUT`) y frontend que `amount` sea finito y mayor a cero (`amount > 0`), impidiendo gastos en `$0` o negativos.

---

## 5. 🖥️ Especificación de UI y Exportadores para Contador

### 5.1. Mejoras en `SaaSErpExpenses.tsx` (Registro de Gastos)
- **Captura Progresiva (UX Rápida vs Completa)**:
  - *Defaults seguros*: cambiar `expenseType` inicial a `'ocasional'` y dejar `expenseCategory` vacío (`""`) como selección obligatoria para evitar que domicilios, insumos o consultas caigan por defecto en `Fijo` + `Operativo`.
  - *Acción dedicada de "Consignación / Traslado a Banco"* (en `Arqueo de Caja` y como botón rápido en `Registro de Gastos` / `Contabilidad`) para que las consignaciones a cuentas propias (`treasury_transfers`) nunca se registren como gastos operativos.
  - *Modo rápido (caja menor / mostrador)*: mantiene captura en segundos con **Categoría + Concepto + Monto + Método de Pago + Foto recibo (opcional)**, autocompletando por debajo Código PUC y Concepto DIAN.
  - *Panel expandible "Datos Tributarios / Factura"*: Tercero/Proveedor (NIT/Cédula), N° Factura soporte, Base + IVA % + Retefuente %, cuenta bancaria de origen y vencimiento si queda `por_pagar`. Si se elige **Honorarios / Consultas Médicas (`511030`)**, sugerir cédula del profesional y enlace directo a Documento Soporte si supera topes o aplica.
- **Selector de Período y Filtros Completos**: Mes / Año + Rango personalizado + filtros por **Método de Pago**, **Tipo** (`Fijo`/`Ocasional`), **Estado** (`Activos`, `Por Pagar`, `Anulados`), **Código PUC** y selector de **Sede / Consolidado** (para cuentas multi-sede).
- **Tarjetas Resumen por Canal**: desglosar el total filtrado en *Efectivo (Caja Menor)*, *Transferencias*, *Tarjetas* y *Por Pagar*.
- **Campos e Identidad Visual en Bitácora**:
  - Mostrar etiqueta legible de categoría (ej. `Arriendo / Local`, nunca la clave cruda `operativo`), código PUC + concepto DIAN, tercero con NIT, cuenta bancaria usada y usuario que registró (`created_by_user_name`).
  - Categorías ampliadas: *Nómina*, *Papelería*, *Arriendo / Local*, *Servicios Públicos*, *Internet / Software*, *Mantenimiento*, *Honorarios*, *Impuestos*, *Publicidad*, *Transporte / Fletes*, *Insumos / Materiales*, *Gastos Bancarios / Comisiones*, *Otros*.
  - Estado de pago (`Pagado` vs `Por Pagar` con fecha de vencimiento) + botón **"Cargar Fijos del Mes Anterior"** para clonar arriendos/servicios recurrentes como `por_pagar` en un clic sin duplicarlos.
- **Botón Exportar Excel/CSV** usando `exportUtils.ts` con columnas contables completas (Fecha, Sede, Tipo, Código PUC, Cuenta, Concepto DIAN, Tipo Doc, NIT/CC, Tercero, N° Soporte, Subtotal, IVA, Retefuente, Total, Método Pago, Cuenta Bancaria, Responsable, Estado) y opción de imprimir comprobante de egreso.

### 5.2. Rediseño de `SaaSErpAccounting.tsx` (Cerebro Contable)
Organizar en **5 sub-pestañas claras** (sin romper el diseño Wabi-Sabi existente):
1. **Resumen & P&G Real**:
   - Conmutador **Base Causación (Ventas Facturadas)** vs **Flujo de Caja Real (Recaudos + Abonos Carteras - Pagos Efectivos)**.
   - Tarjetas y Cascada P&G: `Ingresos Netos` - `Costo de Ventas (Monturas + Lab)` = `Utilidad Bruta` - `Gastos Operativos (por Grupo PUC)` - `Nómina Causada` = `Utilidad Operacional / Neta`.
   - Gráficos existentes (Tendencia diaria y Métodos de pago) + Top Productos corregido (`LEFT JOIN`).
2. **Libro Auxiliar (Por Código PUC & Tercero)**:
   - Tabla de `accounting_entry_lines` filtrable por Período, Código PUC, NIT/Tercero y Módulo Origen (`Venta`, `Gasto`, `Compra`, `Laboratorio`, `Nómina`, `Cartera`).
3. **Impuestos, Conciliación Fiscal & Pre-Exógena DIAN**:
   - Resumen de **IVA Generado (`240801`) vs IVA Descontable (`240802`) = Saldo a Pagar/Favor**, **Retefuente (`2365`) / ReteIVA (`2367`) / ReteICA (`2368`)** practicadas y a favor (`135515`/`135517`/`135518`).
   - **Conciliación Fiscal Automática**: desglose de utilidad contable NIIF vs renta líquida fiscal aplicando `deductible_pct` (`100%` deducible, `50%` GMF 4x1000 en `530595`, `0%` no deducibles en `539520`).
   - Vista preliminar agrupada por **Formato Exógena DIAN (`1001`, `1005`, `1006`, `1007`, `1008`, `1009`) + Concepto DIAN + NIT/CC Tercero**.
4. **Bancos, Conciliación, Pasarelas (`1115`), Anticipos (`2805`), Activos y Obligaciones (`2105`)**:
   - Vista de **Bancos y Tesorería** conectada a `business_bank_accounts` (subcuentas `1110`/`1120` con `account_use = 'bancos'`) + **`111505` Pasarelas/Datáfono en Tránsito** (para conciliar lo vendido con datáfono/Addi/Sistecrédito frente al depósito neto en banco menos comisión `530515`) y **`280505` Anticipos de Clientes** (señas de trabajos en curso).
   - **Conciliación Bancaria básica** sobre cuentas con `is_reconcilable = TRUE` (`1110`, `1120`, `1115`, `210525`) y botón directo para consignar (`treasury_transfers`), pagar un gasto o abonar a una obligación financiera (`2105`).
   - Facturas de proveedores y órdenes de laboratorio pendientes de pago (`2205`) + gastos `por_pagar` + interfaz unificada para `enterprise_initial_investment`, `enterprise_loans`, `business_assets` y `business_liabilities` (activos `15xx` y deudas `2105`).
5. **Catálogo de Cuentas (Árbol PUC/NIIF estilo Alegra), Comprobante Manual & Cierres**:
   - Árbol expandible completo **Clase (`1`–`6`, opcional `7`–`8`) → Grupo → Cuenta → Subcuenta → Auxiliar** con columna **`Uso de cuenta`**, indicadores de **Tercero obligatorio**, **`% Deducible`**, **Formato DIAN**, buscador rápido por código PUC o sección NIIF (`niif_reference`), creación de subcuentas hijas (heredando clase/naturaleza/estado financiero del padre), importación/exportación Excel y bloqueo que impide imputar en nodos agrupadores (`allows_entries = FALSE`).
   - Modal/vista de **Comprobante Contable Manual** (partida doble con validación `Débito = Crédito`, selección de subcuenta imputable y validación obligatoria de Tercero NIT/CC si `requires_third_party = TRUE`) + cierre mensual (`accounting_period_locks`).

### 5.3. Paquete de Exportación para Contador (`exportUtils.ts`)
Agregar botones en `SaaSErpAccounting.tsx` para descargar archivos `.xlsx` multi-hoja o dedicados listos para importar en **Siigo / Alegra / World Office / Helisa** o revisar en Excel:
- **Libro Auxiliar Contable (.xlsx)** (Comprobante, Fecha, PUC, Cuenta, Formato/Concepto DIAN, % Deducible, Tipo Doc, NIT/CC, DV, Tercero, Débito, Crédito, Base, IVA, Retención, Sede).
- **Anexos Pre-Exógena DIAN (.xlsx)** (Formato `1001` Pagos y Retenciones, `1005`/`1006` IVA, `1007` Ingresos, `1008` Saldos CxC y `1009` Saldos Pasivos/Obligaciones por NIT/CC y Concepto).
- **Balance de Comprobación & Estado de Resultados P&G (.xlsx)** + **Anexo Detallado de Ventas e Impuestos (.xlsx)**.

### 5.4. Motor de Liquidez Real, Punto de Equilibrio Ponderado e IA CFO (`EnterprisePlanningModule.tsx`)
Una vez que Contabilidad (`accounting_entries`), Bancos (`business_bank_accounts` `1110`/`1120`) y Gastos arrojen cifras limpias (Fases 1–3), `EnterprisePlanningModule.tsx` se conecta en **2 capas separadas** (la matemática exacta corre en backend; la IA interpreta y traza el plan):
- **Capa 1 — Motor Determinístico Backend (`src/services/financialPlanningService.ts`)**:
  - **Punto de Equilibrio Ponderado Real**: usa el **margen bruto ponderado real** de los últimos 30–90 días (`Ventas FV Netas - Costo Monturas 613501 - Costo Lab 613502`) sobre ventas reales, suma gastos fijos vigentes (`expense_type = 'fijo'` excluyendo anulados y `treasury_transfers`), nómina real causada (`5105` excluyendo `servicios`) y servicio de deuda (`enterprise_loans` / `2105`).
  - **Proyección de Liquidez y Flujo de Caja (30 / 60 / 90 días — sin doble conteo)**:
    - *Caja Disponible Hoy*: Caja (`1105`) + Bancos (`1110`/`1120` con `initial_balance + movimientos`) + Pasarelas (`111505`).
    - *Entradas Esperadas*: cuotas de cartera (`invoice_installments` por vencimiento) + promedio conservador **solo de ventas nuevas de contado** (excluyendo abonos de cartera para no duplicar `receivables`).
    - *Salidas Comprometidas*: saldo contable vivo de CxP (`2205`/`2335`/`2365`/`2408`/`2505`) + nómina de meses futuros aún no causados + fijos recurrentes futuros netos de `2335` vigente + cuotas `enterprise_loans` (`2105`).
    - *Métricas Reales*: Liquidez neta proyectada, *Runway* de caja en meses y **Payback ROI real** usando flujo de caja libre promedio histórico en reemplazo de la fórmula sintética actual en `EnterprisePlanningModule.tsx`.
- **Capa 2 — Planificador Estratégico IA CFO (`@google/genai` vía `GEMINI_TOOLS_MODELS` + `POST /api/clients/:clientId/planning/ai-strategy`)**:
  - Consume el JSON auditado del motor determinístico + estacionalidad de `/growth-insights` + deudas `2105` ordenadas por tasa + variaciones de gasto PUC mes contra mes usando `GEMINI_TOOLS_MODELS` y `buildGeminiConfig` de `src/config/geminiModels.ts` (`gemini-3.8-flash` con `thinkingBudget: 0` + fallback `gemini-3.5-flash-lite`), registrando tokens en `interactions` y `financial_ai_plans`.
  - Genera un plan por etapas: *(1) Alcanzar y sostener Punto de Equilibrio* (meta diaria por sede, control de fugas PUC y cartera vencida prioritaria) → *(2) Acumulación de Liquidez y Desapalancamiento* (fondo de reserva en `1120` equivalente a *X* meses de costo fijo + orden de abono a préstamos `210530` más caros) → *(3) Simulador "¿Qué pasa si...?"* (evaluar contratación, nuevo crédito o cambio de precios recalculando equilibrio y liquidez a 90 días antes de decidir).

---

## 6. 🗺️ Hoja de Ruta por Fases (Para Ejecución Modular)

> **Nota de Arquitectura Modular (`feature/responsive-astryx-modulado`):** Implementar respetando `src/routes/*.routes.ts` en backend (`accountingAndFinance.routes.ts`, `cashShifts.routes.ts`, `inventoryAndPurchasing.routes.ts`, `billingAndCartera.routes.ts`, `bold.routes.ts`, `hrAndEmployees.routes.ts`) y `dashboard/src/modulos/*` en frontend (incluyendo modularizar `EnterprisePlanningModule` en `dashboard/src/modulos/Planeacion/`). Ver DDL, 196 nodos PUC y fórmulas exactas en `docs/ESPECIFICACION_TECNICA_CONTABILIDAD_PUC_Y_PLANEACION.md`.

### Fase 1 — Remediación Crítica + Base PUC/NIIF, Terceros, Bancos y Gastos (Prioridad Máxima)
1. **BD (`src/database/initDb.ts` y `src/data/pucColombiaSeed.ts`)**:
   - Agregar `accounting_accounts` completo (`level`, `allows_entries`, `financial_statement`, `account_use`, `niif_reference`, `requires_third_party`, `requires_cost_center`, `is_reconcilable`, `tax_category`, `default_withholding_concept`, `dian_exogena_format`, `dian_exogena_concept`, `deductible_pct`, `linked_entity_type/id`), `support_documents`, `treasury_transfers`, `accounting_period_locks`.
   - Agregar columnas faltantes a `monthly_fixed_expenses` (`payment_method`, `puc_code`, `dian_concept_code`, `external_source`, tercero, impuestos, retenciones, `receipt_url`, `status`), `cash_shifts` (`cash_transfers`), `purchase_orders`, `lab_jobs`, `business_bank_accounts` (`puc_code`, `initial_balance`), `enterprise_loans` / `enterprise_initial_investment` / `business_assets` / `business_liabilities`, `suppliers`, `clients`, `product_categories`, `products`, `invoices` (reutilizando `customer_document_type` y `customer_document_number` ya existentes), `invoice_items`.
   - Seed idempotente desde `src/data/pucColombiaSeed.ts` (196 nodos en árbol completo 4 niveles Clases `1`–`6`) para tenants existentes y nuevos.
2. **Backend (`src/routes/*.routes.ts` y servicios)**:
   - Excluir `DS-%` / `document_type != 'FV'` de consultas contables y arqueos; migrar Documentos Soporte a `/support-documents` (con único asiento Evento #5 y `external_source = 'support_document'` si crea registro en bitácora de gastos).
   - Vincular `business_bank_accounts` CRUD con subcuenta auxiliar `1110`/`1120` y saldo inicial; integrar `/treasury-transfers` en `cash_shifts.cash_transfers` (separado de `cash_expenses`) sin contarlo como gasto; consolidar convención `amount = bruto` y `net_paid = amount - withholding_amount` en gastos.
   - Corregir `GET /planning/financial-model` (solo gastos fijos del mes vigente), `accounting/top-products` (`LEFT JOIN products`), helper de fecha local Colombia, permisos/anulación lógica + `logReqAudit` en `/fixed-expenses` y coherencia de `expense_date` en `cash_shifts`.
   - Implementar CRUD jerárquico `/accounting/accounts`, `/accounting/period-locks`, carga de comprobante en gastos (`/fixed-expenses/:id/receipt` vía `storageService.ts`), y corregir impuestos dinámicos en facturación (`electronicInvoiceService.ts`, `factusService.ts`, `siigoService.ts`, `alegraService.ts`).
3. **Frontend (`dashboard/src/modulos/`)**:
   - Actualizar Proveedores, Configuración Fiscal y Bancos (`initial_balance`/PUC), `EnterprisePlanningModule` (NIT/razón social real de `clients` en `legal_hub` + selector `2105`/`15xx`), Gastos (`ocasional` + categoría obligatoria, mes/año, PUC/DIAN, retención, traslado a banco, Excel), Arqueos de Caja (`cash_transfers`), Documentos Soporte y tabla de Contabilidad (sin modal muerto).

### Fase 2 — Libro Diario Automático, Árbol PUC estilo Alegra, Bancos/Pasivos y Exportadores DIAN
1. Implementar `src/services/accountingService.ts` con los 13 eventos exactos (incluyendo regla IVA descontable `240802` vs mayor valor por régimen, pasarelas `111505` al aprobar venta/Bold `SALE_APPROVED` y Evento #10 `gateway_settlement` disparado al conciliar extracto en Bancos/Pasarelas, préstamos `2105` + `5305` y Comprobante Contable Manual).
2. Script/endpoint de **backfill histórico seguro** para poblar `accounting_entries` de facturas y gastos anteriores sin duplicar registros.
3. Rediseñar Contabilidad (`dashboard/src/modulos/Finanzas/linkContabilidad.tsx`) con las 5 sub-pestañas y los exportadores `.xlsx` en `exportUtils.ts`.

### Fase 3 — Nómina Persistida, Normativa Colombia 2026, CUNE Masivo y Multi-NIT Factus
1. **Datos laborales DIAN, Normativa Dic 2026 y multi-NIT (`src/config/colombiaPayrollConstants.ts`, `hrAndEmployees.routes.ts`, `dashboard/src/modulos/Empleados/`)**:
   - Aplicar parámetros legales vigentes a diciembre 2026: **`210` h/mes** (Ley 2101), recargo nocturno desde **`19:00`** y dominical/festivo **`90%`** (Ley 2466), exoneración Art. 114-1 E.T. **`< 10 * SMLMV` (`$17.509.050`)**, **FSP** desde `>= 4` SMLMV y **Salario Integral al `70%` IBC**.
   - Agregar campos unificados en `employees` (`worker_type_code`, `worker_subtype_code`, `integral_salary`, `high_risk_pension`, `bank_account_type`, `termination_date`, cédula/correo/municipio) y en `clients` (`payroll_dian_status`, `payroll_test_set_id`, `payroll_numbering_range_id`, cupos Factus).
   - Consolidar `payroll_runs` mediante índice único **`(issuer_tax_id, period_month_year)`** (evitando duplicados desde sedes hijas `has_custom_tax_id = false`); aislar numeración/credenciales cuando `has_custom_tax_id = true`.
2. **Flujo en 3 pasos + Botón Masivo CUNE**:
   - **Pre-liquidación del mes** (excluyendo `servicios` que van a DS) → **Cerrar y Contabilizar Nómina** (`5105`/`2505`) → **Transmitir CUNE a pendientes** en lote + Notas de Ajuste + medidor de cupo Factus.
3. Conectar API real de Factus siguiendo `docs/ANALISIS_Y_DISENO_OFICIAL_CONTABILIDAD_Y_NOMINA_ELECTRONICA.md`.

### Fase 4 — Motor de Liquidez Real, Punto de Equilibrio Ponderado e IA CFO (`dashboard/src/modulos/Planeacion/`)
> **Prerrequisito:** Ejecutar únicamente después de estabilizar las Fases 1–3 para garantizar que egresos, consignaciones (`treasury_transfers`), costos de laboratorio, nómina y saldos bancarios (`1110`/`1120`) estén depurados.

1. **Motor Financiero Determinístico (`src/services/financialPlanningService.ts` y `/planning/financial-model`)**:
   - Margen bruto ponderado real de ventas FV (`613501` + `613502`), nómina real (sin aplicar `1.495` a `servicios`) y gastos fijos del mes vigente (excluyendo `ocasionales`, anulados y traslados bancarios).
   - Flujo de Caja 30/60/90 días **sin doble conteo** (`cashAndBanksBalance` + `receivables(days)` + solo ventas **nuevas** de contado - `existingPayablesBalanceToday` del Libro Auxiliar - nómina/fijos futuros sin traslape - cuotas `enterprise_loans`), *Runway* y **Payback ROI real**.
2. **Simulador "¿Qué pasa si...?" y Planificador IA CFO (`GEMINI_TOOLS_MODELS`)**:
   - Usar `GEMINI_TOOLS_MODELS` y `buildGeminiConfig` de `src/config/geminiModels.ts` (`gemini-3.8-flash` con `thinkingBudget: 0` y fallback), registrando consumo de tokens en `interactions` y `financial_ai_plans`; conectar `/growth-insights`, `/planning/ai-strategy` y `/planning/simulate`.
3. **Frontend (`dashboard/src/modulos/Planeacion/`)**:
   - Modularizar `EnterprisePlanningModule.tsx` en `dashboard/src/modulos/Planeacion/` (`linkPlaneacion.tsx`, `orquestadorPlaneacion.tsx`, `mainOrquestador.tsx`), añadiendo sub-vista de **Liquidez 30/60/90 días**, panel **IA CFO** y **Simulador "¿Qué pasa si...?"**.

---

## 7. ✅ Criterios de Verificación Técnica (Obligatorios tras Implementar)

1. `npx tsc --noEmit` sin errores en raíz (backend) y `npm run lint` dentro de `dashboard/`.
2. `npm run build:frontend` desde la raíz (que ejecuta `tsc -b && vite build` en `dashboard/`) exitoso sin errores.
3. Verificar en PostgreSQL que al crear un Documento Soporte no cambie el total de ingresos en `/accounting/summary`.
4. Verificar que una venta con producto exento (`0%`) y otro con IVA (`19%`) calcule correctamente `subtotal`, `tax_amount`, `total_cost_amount` y envíe los impuestos reales al proveedor electrónico sin quemar `19%`.
5. Verificar que un gasto en *Papelería* quede guardado con `puc_code = '519530'`, `dian_concept_code = '5016'`, NIT del tercero, aparezca en el filtro mensual, no descuadre la caja de hoy si su `expense_date` es de otro día, y no pueda ser borrado por un vendedor.
6. Verificar exportación `.xlsx` del Libro Auxiliar PUC y borrador Exógena `1001` abriendo correctamente en Excel Colombia.
7. Verificar que `GET /planning/financial-model` no sume gastos históricos ni consignaciones (`treasury_transfers`), refleje el margen bruto real y proyecte liquidez coherente con `1105`/`1110`/`1120`, cartera `1305` y deudas `2105`.
8. Ejecutar `graphify update .` al finalizar las modificaciones de código para mantener actualizado el grafo de conocimiento.
