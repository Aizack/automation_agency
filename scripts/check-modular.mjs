import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT_DIR = process.cwd();
const errors = [];

const LEGACY_SAAS_ERP_BASELINE = new Map([
  ['SaaSErpSupportTickets.tsx', 303],
  ['SaaSErpSalesTargets.tsx', 387],
  ['SaaSErpMarketing.tsx', 414],
  ['SaaSErpAuditLogs.tsx', 483],
  ['SaaSErpAppearanceSettings.tsx', 502],
  ['SaaSErpECommerceWizard.tsx', 524],
  ['SaaSErpUsers.tsx', 676],
  ['SaaSErpCampaigns.tsx', 717],
  ['SaaSErpInvoices2.tsx', 1043],
  ['SaaSErpHabilitacionDian.tsx', 1210],
]);

const MIGRATED_WRAPPER_MAX_LINES = 35;
const LEGACY_GROWTH_MARGIN = 5;

function relPath(targetPath) {
  return path.relative(ROOT_DIR, targetPath).replace(/\\/g, '/');
}

function readUtf8(relativePath) {
  const fullPath = path.join(ROOT_DIR, relativePath);
  if (!fs.existsSync(fullPath)) {
    errors.push(`Archivo obligatorio faltante: ${relativePath}`);
    return null;
  }
  return fs.readFileSync(fullPath, 'utf8');
}

function countLines(content) {
  if (!content) return 0;
  return content.replace(/\r?\n$/, '').split(/\r?\n/).length;
}

function walkFiles(dirPath, extFilter) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, extFilter));
    } else if (entry.isFile() && extFilter(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function checkAlwaysOnRule(relativePath) {
  const content = readUtf8(relativePath);
  if (content === null) return;
  const normalized = content.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\ntrigger: always_on')) {
    errors.push(`Regla sin frontmatter "trigger: always_on": ${relativePath}`);
  }
}

function checkModularRulesAndCoreServices() {
  if (!fs.existsSync(path.join(ROOT_DIR, 'AGENTS.md'))) {
    errors.push('Archivo obligatorio faltante en raíz: AGENTS.md');
  }
  checkAlwaysOnRule('.agents/rules/erp_modular_architecture.md');
  checkAlwaysOnRule('.agents/rules/deploy_and_vps_safety.md');

  const requiredFiles = [
    '.agents/hooks.json',
    'scripts/modular-stop-hook.mjs',
    'dashboard/src/utils/roleAccess.ts',
    'dashboard/src/utils/subscriptionAccess.ts',
    'src/services/supportDocumentService.ts',
    'src/services/invoiceEmailDispatchService.ts',
    'scripts/deploy.ps1',
  ];
  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(ROOT_DIR, file))) {
      errors.push(`Archivo/servicio modular faltante: ${file}`);
    }
  }

  const deployScript = readUtf8('scripts/deploy.ps1');
  if (deployScript !== null) {
    if (!deployScript.includes('FrantPrintAgent.exe')) {
      errors.push('scripts/deploy.ps1 debe conservar la protección de FrantPrintAgent.exe');
    }
    if (!deployScript.includes('check:modular')) {
      errors.push('scripts/deploy.ps1 debe validar npm run check:modular antes de desplegar');
    }
  }
}

function checkSaasErpWrappers() {
  const componentsDir = path.join(ROOT_DIR, 'dashboard/src/components');
  if (!fs.existsSync(componentsDir)) {
    errors.push('Directorio faltante: dashboard/src/components');
    return;
  }

  const files = fs
    .readdirSync(componentsDir)
    .filter((name) => name.startsWith('SaaSErp') && name.endsWith('.tsx'))
    .sort();

  for (const fileName of files) {
    const fullPath = path.join(componentsDir, fileName);
    const content = fs.readFileSync(fullPath, 'utf8');
    const lines = countLines(content);

    if (LEGACY_SAAS_ERP_BASELINE.has(fileName)) {
      const baseline = LEGACY_SAAS_ERP_BASELINE.get(fileName);
      if (lines > baseline + LEGACY_GROWTH_MARGIN) {
        errors.push(
          `Wrapper legado congelado creció demasiado: dashboard/src/components/${fileName} (${lines} líneas > tope ${baseline + LEGACY_GROWTH_MARGIN}). Migrar lógica nueva a dashboard/src/modulos/.`
        );
      }
      continue;
    }

    if (lines > MIGRATED_WRAPPER_MAX_LINES) {
      errors.push(
        `Wrapper migrado excede ${MIGRATED_WRAPPER_MAX_LINES} líneas: dashboard/src/components/${fileName} (${lines} líneas). Debe ser puente mínimo hacia dashboard/src/modulos/.`
      );
    }
    if (/\b(?:fetch|authFetch|useState|useEffect)\s*\(/.test(content)) {
      errors.push(
        `Wrapper migrado contiene hooks/fetch inline prohibidos: dashboard/src/components/${fileName}`
      );
    }
  }
}

function checkModulosAndOrchestrators() {
  const modulosDir = path.join(ROOT_DIR, 'dashboard/src/modulos');
  if (!fs.existsSync(modulosDir)) {
    errors.push('Directorio faltante: dashboard/src/modulos');
    return;
  }
  if (!fs.existsSync(path.join(modulosDir, 'mainOrquestador.tsx'))) {
    errors.push('Archivo faltante: dashboard/src/modulos/mainOrquestador.tsx');
  }

  const dirs = fs
    .readdirSync(modulosDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const dirName of dirs) {
    const orchestratorPath = path.join(modulosDir, `orquestador${dirName}.tsx`);
    if (!fs.existsSync(orchestratorPath)) {
      errors.push(
        `Módulo sin orquestador Nivel 2: dashboard/src/modulos/${dirName} -> falta ${relPath(orchestratorPath)}`
      );
    }
  }
}

function checkBackendThinRoutes() {
  const routesDir = path.join(ROOT_DIR, 'src/routes');
  if (!fs.existsSync(routesDir)) {
    errors.push('Directorio faltante: src/routes');
    return;
  }

  const routeFiles = walkFiles(routesDir, (name) => name.endsWith('.routes.ts')).sort();
  for (const fullPath of routeFiles) {
    const relative = relPath(fullPath);
    const content = fs.readFileSync(fullPath, 'utf8');

    if (/\bcreateTransport\s*\(/.test(content)) {
      errors.push(`${relative} no debe crear transportes SMTP inline (usar un servicio en src/services/)`);
    }
    if (/(?:factus\.com\.co|api\.epayco|api\.bold\.co)/i.test(content)) {
      errors.push(`${relative} no debe llamar APIs externas Factus/ePayco/Bold inline (delegar a src/services/)`);
    }

    const htmlMatches = content.match(/<!DOCTYPE html>/gi) || [];
    const maxAllowedHtml = relative === 'src/routes/clientsAndAuth.routes.ts' ? 2 : 0;
    if (htmlMatches.length > maxAllowedHtml) {
      errors.push(
        `${relative} contiene plantillas <!DOCTYPE html> inline (${htmlMatches.length} > permitido ${maxAllowedHtml}). Mover HTML a src/services/.`
      );
    }
  }
}

function checkDelegationAndRbacCentralization() {
  const accountingDocsRoute = readUtf8('src/routes/accountingPeriodsAndDocs.routes.ts');
  if (accountingDocsRoute !== null) {
    if (!accountingDocsRoute.includes('supportDocumentService')) {
      errors.push('src/routes/accountingPeriodsAndDocs.routes.ts debe delegar CUDS a supportDocumentService.ts');
    }
    if (accountingDocsRoute.includes('v1/support-documents')) {
      errors.push('src/routes/accountingPeriodsAndDocs.routes.ts no debe incrustar payloads DIAN inline (usar supportDocumentService.ts)');
    }
  }

  const billingRoute = readUtf8('src/routes/billingAndCartera.routes.ts');
  if (billingRoute !== null) {
    if (!billingRoute.includes('invoiceEmailDispatchService')) {
      errors.push('src/routes/billingAndCartera.routes.ts debe delegar envíos/HTML de factura a invoiceEmailDispatchService.ts');
    }
    if (/function\s+buildInvoiceEmailContent\b/.test(billingRoute)) {
      errors.push('src/routes/billingAndCartera.routes.ts no debe redefinir buildInvoiceEmailContent inline');
    }
  }

  const clientDashboard = readUtf8('dashboard/src/components/ClientDashboard.tsx');
  if (clientDashboard !== null && !clientDashboard.includes('roleAccess')) {
    errors.push('dashboard/src/components/ClientDashboard.tsx debe usar dashboard/src/utils/roleAccess.ts');
  }

  const linkFacturacion = readUtf8('dashboard/src/modulos/Facturacion/linkFacturacion.tsx');
  if (linkFacturacion !== null && !linkFacturacion.includes('isBillingReadOnlyRole')) {
    errors.push('dashboard/src/modulos/Facturacion/linkFacturacion.tsx debe usar isBillingReadOnlyRole de roleAccess.ts');
  }

  const linkInventario = readUtf8('dashboard/src/modulos/Inventario/linkInventario.tsx');
  if (linkInventario !== null && !linkInventario.includes('isInventoryAdminSession')) {
    errors.push('dashboard/src/modulos/Inventario/linkInventario.tsx debe usar isInventoryAdminSession de roleAccess.ts');
  }

  const uiFiles = [
    ...walkFiles(path.join(ROOT_DIR, 'dashboard/src/modulos'), (n) => n.endsWith('.tsx') || n.endsWith('.ts')),
    ...walkFiles(path.join(ROOT_DIR, 'dashboard/src/components'), (n) => n.endsWith('.tsx') || n.endsWith('.ts')),
  ];
  for (const fullPath of uiFiles) {
    const content = fs.readFileSync(fullPath, 'utf8');
    if (/localStorage\.getItem\(\s*['"](?:employee_permissions|tenant_permissions)['"]\s*\)/.test(content)) {
      errors.push(
        `Lectura duplicada de permisos RBAC en ${relPath(fullPath)}. Usar dashboard/src/utils/roleAccess.ts.`
      );
    }
  }
}

checkModularRulesAndCoreServices();
checkSaasErpWrappers();
checkModulosAndOrchestrators();
checkBackendThinRoutes();
checkDelegationAndRbacCentralization();

if (errors.length > 0) {
  console.error('❌ FALLÓ check:modular — Se detectaron violaciones al estándar modular:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('✅ check:modular PASSED — Reglas always_on, Stop hook, deploy gate, wrappers SaaSErp*, orquestadores, rutas delgadas y roleAccess verificados.');
