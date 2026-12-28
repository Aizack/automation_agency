import { pool } from '../database/postgres';
import { COLOMBIA_PAYROLL_2026, calculateFspRate } from '../config/colombiaPayrollConstants';
import { emitFactusPayrollDocument, resolveFactusConfigForClient } from './factusService';
import { getEffectiveTenantPlan, resolveFiscalRootId } from './subscriptionService';
import { isPeriodLocked } from './accountingService';
import { recordPayrollAccountingEntry } from './accountingAutomationService';

export interface PayrollSummaryCalculation {
  employeeId: string;
  employeeName: string;
  role: string;
  monthYear: string;
  contractType: string;
  paymentType: string;
  payPeriod: string;
  integralSalary: boolean;
  documentType: string;
  documentNumber: string;
  base_salary: number;
  hours_worked: number;
  lunch_discount_minutes: number;
  net_hours_worked: number;
  hourly_rate_applied: number;
  base_payment: number;
  night_surcharge: number;
  sunday_surcharge: number;
  extra_hours_surcharge: number;
  commissions_amount: number;
  surcharges_total: number;
  gross_earnings: number;
  transport_allowance: number;
  ibc_amount: number;
  deductions: {
    health: number;
    pension: number;
    fsp: number;
    withholding: number;
    advances: number;
  };
  total_deductions: number;
  net_payment: number;
  employer_contributions: {
    pension: number;
    health: number;
    arl: number;
    arl_percentage: number;
    exonerated_health_sena: boolean;
    sena: number;
    icbf: number;
    caja_compensacion: number;
    total: number;
  };
  provisions: {
    prima: number;
    cesantias: number;
    intereses_cesantias: number;
    vacaciones: number;
    total: number;
  };
  totalEmployerCost: number;
  excludedFromLaborPayroll: boolean;
  metrics: {
    totalHoursWorked: number;
    extraHours: number;
    nightHours: number;
    sundayHours: number;
    monthlyWorkingHoursConst: number;
    nightStartHourConst: number;
    sundayRateConst: number;
    exonerationThresholdCop: number;
  };
}

/**
 * Calcula las horas nocturnas exactas dentro de un rango timestamp en zona horaria Colombia (America/Bogota),
 * aplicando Ley 2466 de 2025 (desde `NIGHT_START_HOUR = 19:00` hasta `NIGHT_END_HOUR = 06:00`).
 */
function calculateOverlapHoursByNightAndSunday(inTime: Date, outTime: Date, lunchMinutes: number): {
  netHours: number;
  nightHours: number;
  sundayHours: number;
} {
  const grossMs = Math.max(0, outTime.getTime() - inTime.getTime());
  const netMs = Math.max(0, grossMs - lunchMinutes * 60_000);
  const netHours = netMs / 3_600_000;
  if (netHours <= 0) return { netHours: 0, nightHours: 0, sundayHours: 0 };

  // Muestreo en pasos de 15 minutos sobre zona horaria America/Bogota
  const stepMs = 15 * 60_000;
  let nightSteps = 0;
  let sundaySteps = 0;
  let totalSteps = 0;

  const fmtHour = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    hour: 'numeric',
    hour12: false,
  });
  const fmtWeekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    weekday: 'short',
  });

  for (let t = inTime.getTime(); t < outTime.getTime(); t += stepMs) {
    const dt = new Date(t);
    const h = Number(fmtHour.format(dt)) % 24;
    const wd = fmtWeekday.format(dt);
    if (h >= COLOMBIA_PAYROLL_2026.NIGHT_START_HOUR || h < COLOMBIA_PAYROLL_2026.NIGHT_END_HOUR) {
      nightSteps += 1;
    }
    if (wd === 'Sun') {
      sundaySteps += 1;
    }
    totalSteps += 1;
  }

  if (totalSteps === 0) return { netHours, nightHours: 0, sundayHours: 0 };
  const nightHours = netHours * (nightSteps / totalSteps);
  const sundayHours = netHours * (sundaySteps / totalSteps);
  return { netHours, nightHours, sundayHours };
}

function getArlRate(emp: any): number {
  const levelMap: Record<number, keyof typeof COLOMBIA_PAYROLL_2026.ARL_RATES> = {
    1: 'I',
    2: 'II',
    3: 'III',
    4: 'IV',
    5: 'V',
  };
  const cls = String(emp.arl_class || levelMap[Number(emp.arl_risk_level || 1)] || 'I').toUpperCase();
  return COLOMBIA_PAYROLL_2026.ARL_RATES[cls] ?? COLOMBIA_PAYROLL_2026.ARL_RATES.I;
}

/**
 * Liquida nómina individual de un colaborador bajo parámetros legales Colombia 2026
 * (`src/config/colombiaPayrollConstants.ts`).
 */
export async function calculateEmployeeColombiaPayroll(
  employeeClientId: string,
  emp: any,
  monthYear: string
): Promise<PayrollSummaryCalculation> {
  const basicSalary = parseFloat(emp.basic_salary || '0') || 0;
  const allowances = parseFloat(emp.allowances || '0') || 0;
  const transportConfigured = parseFloat(emp.transport_allowance || '0') || 0;
  const contractType = String(emp.contract_type || 'indefinido').toLowerCase();
  const isServices = contractType === 'servicios';
  const isApprentice = contractType === 'aprendizaje';
  const isIntegral = Boolean(emp.integral_salary);
  const isHourly = emp.payment_type === 'hourly';

  const shiftRes = await pool.query(
    `SELECT clock_in, clock_out, lunch_start, lunch_end
     FROM shift_logs
     WHERE employee_id = $1
       AND clock_out IS NOT NULL
       AND TO_CHAR(clock_in AT TIME ZONE 'America/Bogota', 'YYYY-MM') = $2`,
    [emp.id, monthYear]
  );

  let totalHours = 0;
  let sundayHours = 0;
  let nightHours = 0;
  let extraHours = 0;
  let totalLunchMinutes = 0;

  for (const shift of shiftRes.rows) {
    const inTime = new Date(shift.clock_in);
    const outTime = new Date(shift.clock_out);
    let lunchMin = 0;
    if (shift.lunch_start && shift.lunch_end) {
      lunchMin = Math.max(0, (new Date(shift.lunch_end).getTime() - new Date(shift.lunch_start).getTime()) / 60_000);
    }
    totalLunchMinutes += lunchMin;
    const stats = calculateOverlapHoursByNightAndSunday(inTime, outTime, lunchMin);
    totalHours += stats.netHours;
    nightHours += stats.nightHours;
    sundayHours += stats.sundayHours;
    if (stats.netHours > 8) {
      extraHours += stats.netHours - 8;
    }
  }

  // Ley 2101 de 2021: 210 horas laborales mensuales en 2026 (42h/semana)
  const monthlyHours = COLOMBIA_PAYROLL_2026.MONTHLY_WORKING_HOURS;
  const hourlyRate =
    basicSalary > 0
      ? basicSalary / monthlyHours
      : parseFloat(emp.hourly_rate || '0') || Math.round(COLOMBIA_PAYROLL_2026.SMLMV / monthlyHours);

  const basicEarned = isHourly ? totalHours * hourlyRate : basicSalary;
  const extraEarned = isServices || isIntegral ? 0 : extraHours * hourlyRate * COLOMBIA_PAYROLL_2026.EXTRA_DAY_RATE;
  const nightEarned = isServices || isIntegral ? 0 : nightHours * hourlyRate * COLOMBIA_PAYROLL_2026.NIGHT_SURCHARGE_RATE;
  const sundayEarned = isServices || isIntegral ? 0 : sundayHours * hourlyRate * COLOMBIA_PAYROLL_2026.SUNDAY_HOLIDAY_RATE;
  const surchargesTotal = extraEarned + nightEarned + sundayEarned;

  // Comisiones acumuladas en ventas si aplica (o 0 si no hay registro explícito)
  const commissionsAmount = 0;

  // Auxilio de transporte: solo si NO es servicios, NO aprendizaje, NO salario integral y salario <= 2 SMLMV
  const transportCap = COLOMBIA_PAYROLL_2026.TRANSPORT_ALLOWANCE_LIMIT_SMLMV * COLOMBIA_PAYROLL_2026.SMLMV;
  const actualTransportAllowance =
    isServices || isApprentice || isIntegral || basicSalary > transportCap ? 0 : transportConfigured;

  const grossEarnings = basicEarned + surchargesTotal + allowances + commissionsAmount + actualTransportAllowance;
  const ibcRaw = basicEarned + surchargesTotal + allowances + commissionsAmount;
  const ibcAmount = isIntegral ? ibcRaw * COLOMBIA_PAYROLL_2026.INTEGRAL_IBC_FACTOR : ibcRaw;

  let employeeHealth = 0;
  let employeePension = 0;
  let employeeFsp = 0;
  const employeeWithholding = 0;

  if (!isServices && !isApprentice) {
    employeeHealth = ibcAmount * COLOMBIA_PAYROLL_2026.EMP_HEALTH_RATE;
    employeePension = ibcAmount * COLOMBIA_PAYROLL_2026.EMP_PENSION_RATE;
    employeeFsp = ibcAmount * calculateFspRate(ibcAmount, COLOMBIA_PAYROLL_2026.SMLMV);
  }

  const advRes = await pool.query(
    `SELECT COALESCE(SUM(amount), 0) AS total_advances
     FROM employee_advances
     WHERE employee_id = $1 AND client_id = $2
       AND status = 'delivered'
       AND confirmed_by_admin = TRUE
       AND confirmed_by_employee = TRUE
       AND TO_CHAR(COALESCE(delivered_at, created_at) AT TIME ZONE 'America/Bogota', 'YYYY-MM') = $3`,
    [emp.id, employeeClientId, monthYear]
  );
  const advancesDeduction = parseFloat(advRes.rows[0]?.total_advances || '0') || 0;

  const totalDeductions = employeeHealth + employeePension + employeeFsp + employeeWithholding + advancesDeduction;
  const netPayment = Math.max(0, grossEarnings - totalDeductions);

  const arlRate = getArlRate(emp);
  // Exoneración Art. 114-1 E.T.: < 10 SMLMV ($17.509.050 en 2026) sobre IBC/salario ordinario
  const exonerationLimit = COLOMBIA_PAYROLL_2026.EXONERATION_114_1_SMLMV * COLOMBIA_PAYROLL_2026.SMLMV;
  const isExonerated = !isServices && !isApprentice && !isIntegral && ibcRaw < exonerationLimit;

  let employerHealth = 0;
  let employerPension = 0;
  let employerArl = 0;
  let employerCaja = 0;
  let employerSena = 0;
  let employerIcbf = 0;

  let provisionPrima = 0;
  let provisionCesantias = 0;
  let provisionIntCesantias = 0;
  let provisionVacaciones = 0;

  if (!isServices) {
    if (isApprentice) {
      employerHealth = ibcAmount * COLOMBIA_PAYROLL_2026.APPRENTICE_HEALTH_RATE;
      employerArl = ibcAmount * arlRate;
    } else {
      employerHealth = isExonerated ? 0 : ibcAmount * COLOMBIA_PAYROLL_2026.EMPR_HEALTH_RATE;
      employerPension = ibcAmount * COLOMBIA_PAYROLL_2026.EMPR_PENSION_RATE;
      employerArl = ibcAmount * arlRate;
      employerCaja = ibcAmount * COLOMBIA_PAYROLL_2026.EMPR_CAJA_RATE;
      employerSena = isExonerated ? 0 : ibcAmount * COLOMBIA_PAYROLL_2026.EMPR_SENA_RATE;
      employerIcbf = isExonerated ? 0 : ibcAmount * COLOMBIA_PAYROLL_2026.EMPR_ICBF_RATE;

      if (isIntegral) {
        // Salario integral incluye factor prestacional; solo provisiona vacaciones sobre salario base total
        provisionVacaciones = basicEarned * COLOMBIA_PAYROLL_2026.PROV_VACACIONES_RATE;
      } else {
        provisionPrima = grossEarnings * COLOMBIA_PAYROLL_2026.PROV_PRIMA_RATE;
        provisionCesantias = grossEarnings * COLOMBIA_PAYROLL_2026.PROV_CESANTIAS_RATE;
        provisionIntCesantias = provisionCesantias * COLOMBIA_PAYROLL_2026.PROV_INT_CESANTIAS_RATE;
        provisionVacaciones = basicEarned * COLOMBIA_PAYROLL_2026.PROV_VACACIONES_RATE;
      }
    }
  }

  const totalEmployerSocialSecurity =
    employerHealth + employerPension + employerArl + employerCaja + employerSena + employerIcbf;
  const totalEmployerProvisions = provisionPrima + provisionCesantias + provisionIntCesantias + provisionVacaciones;
  const totalEmployerCost = grossEarnings + totalEmployerSocialSecurity + totalEmployerProvisions;

  const r2 = (n: number) => Math.round(n * 100) / 100;

  return {
    employeeId: String(emp.id),
    employeeName: `${emp.name || ''} ${emp.last_name || ''}`.trim(),
    role: emp.role || '',
    monthYear,
    contractType,
    paymentType: emp.payment_type || 'fixed',
    payPeriod: emp.pay_period || 'mensual',
    integralSalary: isIntegral,
    documentType: emp.document_type || 'CC',
    documentNumber: emp.document_number || '',
    base_salary: r2(basicSalary),
    hours_worked: r2(totalHours + totalLunchMinutes / 60),
    lunch_discount_minutes: Math.round(totalLunchMinutes),
    net_hours_worked: r2(totalHours),
    hourly_rate_applied: r2(hourlyRate),
    base_payment: r2(basicEarned),
    night_surcharge: r2(nightEarned),
    sunday_surcharge: r2(sundayEarned),
    extra_hours_surcharge: r2(extraEarned),
    commissions_amount: r2(commissionsAmount),
    surcharges_total: r2(surchargesTotal),
    gross_earnings: r2(grossEarnings),
    transport_allowance: r2(actualTransportAllowance),
    ibc_amount: r2(ibcAmount),
    deductions: {
      health: r2(employeeHealth),
      pension: r2(employeePension),
      fsp: r2(employeeFsp),
      withholding: r2(employeeWithholding),
      advances: r2(advancesDeduction),
    },
    total_deductions: r2(totalDeductions),
    net_payment: r2(netPayment),
    employer_contributions: {
      pension: r2(employerPension),
      health: r2(employerHealth),
      arl: r2(employerArl),
      arl_percentage: Number((arlRate * 100).toFixed(3)),
      exonerated_health_sena: isExonerated,
      sena: r2(employerSena),
      icbf: r2(employerIcbf),
      caja_compensacion: r2(employerCaja),
      total: r2(totalEmployerSocialSecurity),
    },
    provisions: {
      prima: r2(provisionPrima),
      cesantias: r2(provisionCesantias),
      intereses_cesantias: r2(provisionIntCesantias),
      vacaciones: r2(provisionVacaciones),
      total: r2(totalEmployerProvisions),
    },
    totalEmployerCost: r2(totalEmployerCost),
    excludedFromLaborPayroll: isServices,
    metrics: {
      totalHoursWorked: r2(totalHours),
      extraHours: r2(extraHours),
      nightHours: r2(nightHours),
      sundayHours: r2(sundayHours),
      monthlyWorkingHoursConst: monthlyHours,
      nightStartHourConst: COLOMBIA_PAYROLL_2026.NIGHT_START_HOUR,
      sundayRateConst: Math.round(COLOMBIA_PAYROLL_2026.SUNDAY_HOLIDAY_RATE * 100),
      exonerationThresholdCop: exonerationLimit,
    },
  };
}

export interface ResolvedPayrollIssuerGroup {
  fiscalClientId: string;
  issuerTaxId: string;
  issuerName: string;
  hasCustomTaxId: boolean;
  fiscalMode: string;
  branchIds: string[];
  branchNames: string[];
  payrollDocsLimit: number;
  payrollDocsUsed: number;
  payrollDianStatus: string;
  payrollBagExpiresAt: string | null;
}

/**
 * Resuelve el NIT empleador efectivo y las sedes consolidadas bajo ese mismo NIT.
 * - Si `has_custom_tax_id = TRUE`: la sede liquida y transmite de forma totalmente aislada.
 * - Si `has_custom_tax_id = FALSE`: consolida matriz + sedes hijas que comparten NIT para emitir 1 solo CUNE mensual por empleado.
 */
export async function resolvePayrollIssuerGroup(clientId: string): Promise<ResolvedPayrollIssuerGroup> {
  const fiscalClientId = await resolveFiscalRootId(clientId, true);
  const ownerRes = await pool.query(
    `SELECT id, name, nit, custom_tax_id, COALESCE(has_custom_tax_id, FALSE) AS has_custom_tax_id,
            COALESCE(fiscal_mode, 'disabled') AS fiscal_mode,
            COALESCE(payroll_docs_limit, 0) AS payroll_docs_limit,
            COALESCE(payroll_docs_used, 0) AS payroll_docs_used,
            COALESCE(payroll_dian_status, 'disabled') AS payroll_dian_status,
            payroll_bag_expires_at
     FROM clients WHERE id = $1 LIMIT 1`,
    [fiscalClientId]
  );

  const owner = ownerRes.rows[0];
  if (!owner) {
    throw new Error('Cliente emisor de nómina no encontrado.');
  }

  const issuerTaxId = String(owner.custom_tax_id || owner.nit || fiscalClientId)
    .replace(/-\d$/, '')
    .trim();

  let branchRows: any[] = [{ id: owner.id, name: owner.name }];
  if (!owner.has_custom_tax_id) {
    const brRes = await pool.query(
      `SELECT id, name
       FROM clients
       WHERE id = $1
          OR (parent_client_id = $1 AND COALESCE(has_custom_tax_id, FALSE) = FALSE)
       ORDER BY (id = $1) DESC, name ASC`,
      [fiscalClientId]
    );
    if (brRes.rows.length > 0) {
      branchRows = brRes.rows;
    }
  }

  return {
    fiscalClientId,
    issuerTaxId,
    issuerName: owner.name || fiscalClientId,
    hasCustomTaxId: Boolean(owner.has_custom_tax_id),
    fiscalMode: String(owner.fiscal_mode || 'disabled'),
    branchIds: branchRows.map((b) => String(b.id)),
    branchNames: branchRows.map((b) => String(b.name || b.id)),
    payrollDocsLimit: Number(owner.payroll_docs_limit || 0),
    payrollDocsUsed: Number(owner.payroll_docs_used || 0),
    payrollDianStatus: String(owner.payroll_dian_status || 'disabled'),
    payrollBagExpiresAt: owner.payroll_bag_expires_at ? new Date(owner.payroll_bag_expires_at).toISOString() : null,
  };
}

/**
 * Paso 1: Pre-liquidación mensual agrupada por NIT emisor (o actualización de borrador).
 * Consolida empleados por NIT, excluye `servicios` de CUNE laboral y calcula normativa Colombia 2026.
 */
export async function preliquidateMonthlyPayrollRun(
  clientId: string,
  periodMonthYear: string
) {
  if (!/^\d{4}-\d{2}$/.test(periodMonthYear)) {
    throw new Error('Período inválido. Usa formato YYYY-MM.');
  }

  const group = await resolvePayrollIssuerGroup(clientId);
  const existingRes = await pool.query(
    `SELECT * FROM payroll_runs
     WHERE issuer_tax_id = $1 AND period_month_year = $2 AND status != 'annulled'
     LIMIT 1`,
    [group.issuerTaxId, periodMonthYear]
  );

  const existing = existingRes.rows[0];
  if (existing && existing.status !== 'draft') {
    throw new Error(`Ya existe una nómina en estado "${existing.status}" para el NIT ${group.issuerTaxId} en ${periodMonthYear}.`);
  }

  const empRes = await pool.query(
    `SELECT * FROM employees
     WHERE client_id = ANY($1::varchar[])
       AND is_active = TRUE
       AND COALESCE(employment_status, 'vinculado') NOT IN ('unlinked', 'desvinculado')
     ORDER BY name ASC, created_at ASC`,
    [group.branchIds]
  );

  // Consolidar 1 única liquidación por colaborador dentro del mismo NIT si rotó entre sedes
  const dedupedEmployees = new Map<string, any>();
  for (const emp of empRes.rows) {
    const docKey = emp.document_number ? `doc:${String(emp.document_number).trim()}` : `id:${emp.id}`;
    if (!dedupedEmployees.has(docKey)) {
      dedupedEmployees.set(docKey, emp);
    }
  }

  const calculations: Array<{ emp: any; calc: PayrollSummaryCalculation }> = [];
  for (const emp of dedupedEmployees.values()) {
    const calc = await calculateEmployeeColombiaPayroll(String(emp.client_id), emp, periodMonthYear);
    calculations.push({ emp, calc });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let runId: string;
    if (existing) {
      runId = existing.id;
      await client.query(`DELETE FROM payroll_run_items WHERE payroll_run_id = $1`, [runId]);
    } else {
      const insRun = await client.query(
        `INSERT INTO payroll_runs (client_id, issuer_tax_id, period_month_year, frequency, status)
         VALUES ($1, $2, $3, 'mensual', 'draft')
         RETURNING id`,
        [group.fiscalClientId, group.issuerTaxId, periodMonthYear]
      );
      runId = insRun.rows[0].id;
    }

    let totalEmployees = 0;
    let totalDevengado = 0;
    let totalDeducido = 0;
    let totalNetoPagar = 0;
    let totalAportesEmpleador = 0;
    let totalProvisiones = 0;
    let seq = 1;

    for (const { emp, calc } of calculations) {
      const status = calc.excludedFromLaborPayroll ? 'excluded_services' : 'pending';
      const consec = calc.excludedFromLaborPayroll ? null : `NE-${periodMonthYear.replace('-', '')}-${String(seq++).padStart(3, '0')}`;

      if (!calc.excludedFromLaborPayroll) {
        totalEmployees += 1;
        totalDevengado += calc.gross_earnings;
        totalDeducido += calc.total_deductions;
        totalNetoPagar += calc.net_payment;
        totalAportesEmpleador += calc.employer_contributions.total;
        totalProvisiones += calc.provisions.total;
      }

      const breakdown = {
        source_client_id: emp.client_id,
        contract_type: calc.contractType,
        integral_salary: calc.integralSalary,
        worker_type_code: emp.worker_type_code || '01',
        worker_subtype_code: emp.worker_subtype_code || '00',
        document_type: emp.document_type || 'CC',
        document_number: emp.document_number || '',
        email: emp.email || '',
        ibc_amount: calc.ibc_amount,
        deductions: calc.deductions,
        employer_contributions: calc.employer_contributions,
        provisions: calc.provisions,
        metrics: calc.metrics,
      };

      await client.query(
        `INSERT INTO payroll_run_items (
           payroll_run_id, client_id, employee_id, employee_name, employee_document,
           document_number, consecutive_number, base_salary, transport_allowance,
           surcharges_amount, commissions_amount, gross_earnings, health_deduction,
           pension_deduction, advances_deduction, net_payment,
           employer_social_security, employer_provisions, total_employer_cost,
           dian_status, breakdown
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb)`,
        [
          runId,
          emp.client_id,
          emp.id,
          calc.employeeName,
          emp.document_number || null,
          emp.document_number || null,
          consec,
          calc.base_payment,
          calc.transport_allowance,
          calc.surcharges_total,
          calc.commissions_amount,
          calc.gross_earnings,
          calc.deductions.health,
          calc.deductions.pension + calc.deductions.fsp,
          calc.deductions.advances,
          calc.net_payment,
          calc.employer_contributions.total,
          calc.provisions.total,
          calc.totalEmployerCost,
          status,
          JSON.stringify(breakdown),
        ]
      );
    }

    const r2 = (n: number) => Math.round(n * 100) / 100;
    const updRun = await client.query(
      `UPDATE payroll_runs
       SET total_employees = $1,
           total_devengado = $2,
           total_deducido = $3,
           total_neto_pagar = $4,
           total_aportes_empleador = $5,
           total_provisiones = $6
       WHERE id = $7
       RETURNING *`,
      [
        totalEmployees,
        r2(totalDevengado),
        r2(totalDeducido),
        r2(totalNetoPagar),
        r2(totalAportesEmpleador),
        r2(totalProvisiones),
        runId,
      ]
    );

    const itemsRes = await client.query(
      `SELECT * FROM payroll_run_items WHERE payroll_run_id = $1 ORDER BY created_at ASC`,
      [runId]
    );

    await client.query('COMMIT');
    return { run: updRun.rows[0], items: itemsRes.rows, group };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Paso 2: Cerrar y contabilizar Nómina Mensual en PUC 5105 / 2505 / 2370 / 2380 / 2610 (Evento #8).
 */
export async function closeAndPostPayrollRun(
  clientId: string,
  runId: string,
  closedBy: string
) {
  const group = await resolvePayrollIssuerGroup(clientId);
  const runRes = await pool.query(
    `SELECT * FROM payroll_runs WHERE id = $1 AND client_id = $2 LIMIT 1`,
    [runId, group.fiscalClientId]
  );
  if (runRes.rows.length === 0) {
    throw new Error('Corrida de nómina no encontrada para este NIT emisor.');
  }
  const run = runRes.rows[0];
  if (run.status === 'annulled') {
    throw new Error('La nómina fue anulada.');
  }
  if (run.status !== 'draft') {
    // Permitir re-contabilizar corridas closed/transmitting que quedaron sin asiento contable
    if ((run.status === 'closed' || run.status === 'transmitting' || run.status === 'completed') && !run.accounting_entry_id) {
      if (await isPeriodLocked(group.fiscalClientId, run.period_month_year)) {
        throw new Error(`El período contable ${run.period_month_year} está cerrado. Desbloquéalo para contabilizar la nómina.`);
      }
      const retryEntry = await recordPayrollAccountingEntry(runId, group.fiscalClientId, closedBy);
      if (!retryEntry?.id) {
        throw new Error('No se pudo generar el asiento contable de la nómina (verifica empleados liquidados y período).');
      }
      await pool.query(`UPDATE payroll_runs SET accounting_entry_id = $1 WHERE id = $2`, [retryEntry.id, runId]);
      const updatedRes = await pool.query(`SELECT * FROM payroll_runs WHERE id = $1`, [runId]);
      return { run: updatedRes.rows[0], accountingEntry: retryEntry, alreadyClosed: true, repostedAccounting: true };
    }
    return { run, alreadyClosed: true };
  }

  if (await isPeriodLocked(group.fiscalClientId, run.period_month_year)) {
    throw new Error(`El período contable ${run.period_month_year} está cerrado. Desbloquéalo para cerrar nómina.`);
  }

  await pool.query(
    `UPDATE payroll_runs
     SET status = 'closed', closed_by = $1, closed_at = NOW()
     WHERE id = $2`,
    [closedBy, runId]
  );

  let entry: any = null;
  let accounting_error: string | undefined;
  try {
    entry = await recordPayrollAccountingEntry(runId, group.fiscalClientId, closedBy);
    if (!entry?.id) {
      accounting_error = 'La nómina se cerró, pero no se generó asiento contable en NIIF 5105 (sin ítems elegibles o período cerrado).';
    }
  } catch (err: any) {
    accounting_error = `Error contabilizando nómina en NIIF 5105: ${err?.message || 'Error interno'}`;
    console.error('[Payroll Close] Error contabilizando NIIF 5105:', err?.message);
  }

  if (entry?.id) {
    await pool.query(`UPDATE payroll_runs SET accounting_entry_id = $1 WHERE id = $2`, [entry.id, runId]);
  }

  const updatedRes = await pool.query(`SELECT * FROM payroll_runs WHERE id = $1`, [runId]);
  return {
    run: updatedRes.rows[0],
    accountingEntry: entry,
    alreadyClosed: false,
    ...(accounting_error ? { accounting_error } : {}),
  };
}

function buildFactusPayrollPayload(run: any, item: any, clientRow: any, cfg: any, adjustmentType?: 'reemplazo' | 'eliminacion') {
  const b = typeof item.breakdown === 'string' ? JSON.parse(item.breakdown || '{}') : item.breakdown || {};
  const [yearStr, monthStr] = String(run.period_month_year).split('-');
  const lastDay = new Date(Number(yearStr), Number(monthStr), 0).getDate();
  const startDate = `${run.period_month_year}-01`;
  const endDate = `${run.period_month_year}-${String(lastDay).padStart(2, '0')}`;

  const docTypeMap: Record<string, number> = {
    CC: 3,
    CE: 5,
    NIT: 6,
    PA: 7,
    PPT: 47,
  };

  const payload: Record<string, any> = {
    numbering_range_id: cfg.payrollRangeId || Number(clientRow?.payroll_numbering_range_id || 1),
    reference_code: item.consecutive_number || `NE-${item.id.slice(0, 8)}`,
    observation: `Nómina Electrónica ${run.period_month_year}`,
    settlement_start_date: startDate,
    settlement_end_date: endDate,
    payment_date: endDate,
    employee: {
      identification_document_id: docTypeMap[String(b.document_type || 'CC').toUpperCase()] || 3,
      identification: String(item.document_number || item.employee_document || '222222222'),
      first_name: String(item.employee_name || 'Empleado').split(' ')[0],
      surname: String(item.employee_name || 'Empleado').split(' ').slice(1).join(' ') || 'N/A',
      email: b.email || clientRow?.email || 'nomina@empresa.co',
      worker_type_code: b.worker_type_code || '01',
      worker_subtype_code: b.worker_subtype_code || '00',
      integral_salary: Boolean(b.integral_salary),
      salary: Number(item.base_salary || 0),
    },
    accrued: {
      salary: Number(item.base_salary || 0),
      transportation_allowance: Number(item.transport_allowance || 0),
      surcharges: Number(item.surcharges_amount || 0),
      commissions: Number(item.commissions_amount || 0),
      accrued_total: Number(item.gross_earnings || 0),
    },
    deductions: {
      health_deduction: Number(item.health_deduction || 0),
      pension_deduction: Number(item.pension_deduction || 0),
      advances_deduction: Number(item.advances_deduction || 0),
      deductions_total:
        Number(item.health_deduction || 0) + Number(item.pension_deduction || 0) + Number(item.advances_deduction || 0),
    },
  };

  if (adjustmentType) {
    payload.type_note = adjustmentType === 'eliminacion' ? 2 : 1;
    payload.predecessor_cune = item.cune || item.predecessor_cune || '';
  }

  return payload;
}

/**
 * Paso 3: Transmitir CUNE secuencialmente ante Factus solo para ítems `pending` o `rejected`.
 * Jamás retransmite ítems `accepted` ni descuenta del cupo anual de Facturación (FE/DS).
 */
function assertCuneTransmissionAllowed(
  group: Awaited<ReturnType<typeof resolvePayrollIssuerGroup>>,
  planState: Awaited<ReturnType<typeof getEffectiveTenantPlan>>,
  requiredCount: number
) {
  if (planState.status === 'suspended_readonly' || planState.status === 'cancelled') {
    throw new Error('Tu suscripción está suspendida. Reactiva tu cuenta para transmitir CUNE ante la DIAN.');
  }

  const isSandbox =
    group.fiscalMode === 'sandbox' ||
    (planState.status === 'trialing' && group.payrollDocsLimit <= 0 && group.payrollDianStatus !== 'enabled');
  if (isSandbox) return;

  if (group.fiscalMode === 'disabled' && group.payrollDianStatus !== 'enabled' && group.payrollDocsLimit <= 0) {
    throw new Error('Tu empresa aún no tiene bolsa anual de Nómina Electrónica DIAN (CUNE). Activa un paquete desde $79.000/año (24 CUNE) en Configuración -> Plan.');
  }
  if (planState.isBillingExempt) return;
  if (group.payrollBagExpiresAt && new Date(group.payrollBagExpiresAt).getTime() < Date.now()) {
    throw new Error('Tu paquete anual de Nómina Electrónica (CUNE) venció. Renuévalo para transmitir.');
  }
  const available = Math.max(0, group.payrollDocsLimit - group.payrollDocsUsed);
  if (group.payrollDocsLimit <= 0 || available < requiredCount) {
    throw new Error(
      `Cupo CUNE insuficiente (${available} disponibles de ${group.payrollDocsLimit} anuales para ${requiredCount} documento(s)). Adquiere un paquete CUNE anual desde $79.000/año en Configuración -> Plan.`
    );
  }
}

export async function transmitPendingPayrollRunItems(clientId: string, runId: string) {
  const group = await resolvePayrollIssuerGroup(clientId);
  const planState = await getEffectiveTenantPlan(group.fiscalClientId);

  const runRes = await pool.query(
    `SELECT * FROM payroll_runs WHERE id = $1 AND client_id = $2 LIMIT 1`,
    [runId, group.fiscalClientId]
  );
  if (runRes.rows.length === 0) throw new Error('Corrida de nómina no encontrada.');
  const run = runRes.rows[0];
  if (run.status === 'draft') {
    throw new Error('Debes cerrar y contabilizar la nómina antes de transmitir CUNE.');
  }

  const pendingRes = await pool.query(
    `SELECT * FROM payroll_run_items
     WHERE payroll_run_id = $1 AND dian_status IN ('pending', 'rejected')
     ORDER BY consecutive_number ASC`,
    [runId]
  );

  if (pendingRes.rows.length === 0) {
    return { transmitted: 0, rejected: 0, remainingQuota: Math.max(0, group.payrollDocsLimit - group.payrollDocsUsed), results: [] };
  }

  // Verificar cupo exclusivo de Nómina Electrónica (CUNE) — separado de FE/DS
  assertCuneTransmissionAllowed(group, planState, pendingRes.rows.length);

  const clRes = await pool.query(`SELECT * FROM clients WHERE id = $1 LIMIT 1`, [group.fiscalClientId]);
  const clientRow = clRes.rows[0] || {};
  const cfg = await resolveFactusConfigForClient(group.fiscalClientId);

  await pool.query(`UPDATE payroll_runs SET status = 'transmitting' WHERE id = $1`, [runId]);

  let transmitted = 0;
  let rejected = 0;
  const results: any[] = [];

  for (const item of pendingRes.rows) {
    const b = typeof item.breakdown === 'string' ? JSON.parse(item.breakdown || '{}') : item.breakdown || {};
    if (!item.document_number && !b.document_number) {
      await pool.query(
        `UPDATE payroll_run_items
         SET dian_status = 'rejected',
             dian_error_message = 'Falta número de documento de identidad del colaborador.'
         WHERE id = $1`,
        [item.id]
      );
      rejected += 1;
      results.push({ itemId: item.id, employee: item.employee_name, status: 'rejected', error: 'Sin documento de identidad' });
      continue;
    }

    const payload = buildFactusPayrollPayload(run, item, clientRow, cfg);
    const resp = await emitFactusPayrollDocument(group.fiscalClientId, payload, false);

    if (resp.success) {
      await pool.query(
        `UPDATE payroll_run_items
         SET dian_status = $1,
             cune = COALESCE(NULLIF($2, ''), cune),
             qr_code_url = COALESCE(NULLIF($3, ''), qr_code_url),
             external_document_id = COALESCE(NULLIF($4, ''), external_document_id),
             dian_error_message = NULL
         WHERE id = $5`,
        [resp.status, resp.cune || '', resp.qr || '', resp.externalId || '', item.id]
      );
      if (resp.status === 'accepted') {
        await pool.query(
          `UPDATE clients SET payroll_docs_used = COALESCE(payroll_docs_used, 0) + 1 WHERE id = $1`,
          [group.fiscalClientId]
        );
      }
      transmitted += 1;
      results.push({ itemId: item.id, employee: item.employee_name, status: resp.status, cune: resp.cune || '' });
    } else {
      await pool.query(
        `UPDATE payroll_run_items
         SET dian_status = 'rejected',
             dian_error_message = $1
         WHERE id = $2`,
        [resp.error || 'Error Factus CUNE', item.id]
      );
      rejected += 1;
      results.push({ itemId: item.id, employee: item.employee_name, status: 'rejected', error: resp.error });
    }
  }

  const finalCheck = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE dian_status IN ('pending', 'rejected'))::int AS pending_cnt FROM payroll_run_items WHERE payroll_run_id = $1`,
    [runId]
  );
  const newStatus = Number(finalCheck.rows[0]?.pending_cnt || 0) === 0 ? 'completed' : 'closed';
  await pool.query(`UPDATE payroll_runs SET status = $1 WHERE id = $2`, [newStatus, runId]);

  const updatedGroup = await resolvePayrollIssuerGroup(clientId);
  return {
    transmitted,
    rejected,
    runStatus: newStatus,
    quota: {
      used: updatedGroup.payrollDocsUsed,
      limit: updatedGroup.payrollDocsLimit,
      remaining: Math.max(0, updatedGroup.payrollDocsLimit - updatedGroup.payrollDocsUsed),
    },
    results,
  };
}

/**
 * Nota de Ajuste de Nómina Electrónica (`reemplazo` / `eliminacion`) sobre un CUNE previo aceptado.
 */
export async function transmitPayrollAdjustmentNote(
  clientId: string,
  runId: string,
  itemId: string,
  adjustmentType: 'reemplazo' | 'eliminacion',
  reason: string
) {
  const group = await resolvePayrollIssuerGroup(clientId);
  const planState = await getEffectiveTenantPlan(group.fiscalClientId);
  const runRes = await pool.query(
    `SELECT * FROM payroll_runs WHERE id = $1 AND client_id = $2 LIMIT 1`,
    [runId, group.fiscalClientId]
  );
  if (runRes.rows.length === 0) throw new Error('Corrida de nómina no encontrada.');
  const run = runRes.rows[0];

  const itemRes = await pool.query(
    `SELECT * FROM payroll_run_items WHERE id = $1 AND payroll_run_id = $2 LIMIT 1`,
    [itemId, runId]
  );
  if (itemRes.rows.length === 0) throw new Error('Ítem de nómina no encontrado.');
  const item = itemRes.rows[0];

  if (!item.cune) {
    throw new Error('Este empleado aún no tiene un CUNE transmitido para ajustar.');
  }

  assertCuneTransmissionAllowed(group, planState, 1);

  const clRes = await pool.query(`SELECT * FROM clients WHERE id = $1 LIMIT 1`, [group.fiscalClientId]);
  const cfg = await resolveFactusConfigForClient(group.fiscalClientId);
  const payload = buildFactusPayrollPayload(run, item, clRes.rows[0] || {}, cfg, adjustmentType);
  payload.observation = `Nota de Ajuste (${adjustmentType}): ${reason || 'Corrección nómina'}`;

  const resp = await emitFactusPayrollDocument(group.fiscalClientId, payload, true);
  if (!resp.success) {
    throw new Error(resp.error || 'Factus rechazó la Nota de Ajuste de Nómina.');
  }

  await pool.query(
    `UPDATE payroll_run_items
     SET adjustment_type = $1,
         predecessor_cune = COALESCE(predecessor_cune, cune),
         cune = COALESCE(NULLIF($2, ''), cune),
         qr_code_url = COALESCE(NULLIF($3, ''), qr_code_url),
         dian_status = $4,
         dian_error_message = NULL
     WHERE id = $5`,
    [adjustmentType, resp.cune || '', resp.qr || '', resp.status, itemId]
  );

  if (resp.status === 'accepted') {
    await pool.query(
      `UPDATE clients SET payroll_docs_used = COALESCE(payroll_docs_used, 0) + 1 WHERE id = $1`,
      [group.fiscalClientId]
    );
  }

  return { success: true, status: resp.status, cune: resp.cune, adjustmentType };
}
