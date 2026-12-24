/**
 * Parámetros Legales Vigentes de Nómina Colombia (Dic 2026)
 * Fuentes: Ley 2101 de 2021 (42h/semana), Ley 2466 de 2025 (recargo nocturno 19:00 y dominical 90%),
 * Art. 114-1 E.T. (Exoneración < 10 SMLMV), Ley 100/797 (FSP) y C.S.T. Art. 132 (Salario Integral).
 */

export const COLOMBIA_PAYROLL_2026 = {
  YEAR: 2026,
  UVT: Number(process.env.CO_UVT || 52374),
  SMLMV: Number(process.env.CO_SMLMV || 1750905),
  TRANSPORT_ALLOWANCE_LIMIT_SMLMV: 2,
  EXONERATION_114_1_SMLMV: 10, // $17.509.050 en 2026
  INTEGRAL_MIN_SMLMV: 13,
  INTEGRAL_IBC_FACTOR: 0.70,

  // Jornada Ley 2101 de 2021 (vigente desde julio 2026)
  MONTHLY_WORKING_HOURS: Number(process.env.CO_MONTHLY_HOURS || 210),

  // Recargos Ley 2466 de 2025
  NIGHT_START_HOUR: 19, // 7:00 p. m.
  NIGHT_END_HOUR: 6,    // 6:00 a. m.
  EXTRA_DAY_RATE: 0.25,
  NIGHT_SURCHARGE_RATE: 0.35,
  EXTRA_NIGHT_RATE: 0.75,
  SUNDAY_HOLIDAY_RATE: Number(process.env.CO_SUNDAY_SURCHARGE_RATE || 0.90),

  // Aportes empleado y empleador
  EMP_HEALTH_RATE: 0.04,
  EMP_PENSION_RATE: 0.04,
  EMPR_HEALTH_RATE: 0.085,
  EMPR_PENSION_RATE: 0.12,
  EMPR_CAJA_RATE: 0.04,
  EMPR_SENA_RATE: 0.02,
  EMPR_ICBF_RATE: 0.03,
  APPRENTICE_HEALTH_RATE: 0.125,

  // Provisiones prestaciones sociales
  PROV_PRIMA_RATE: 0.0833,
  PROV_CESANTIAS_RATE: 0.0833,
  PROV_INT_CESANTIAS_RATE: 0.12,
  PROV_VACACIONES_RATE: 0.0417,

  ARL_RATES: {
    I: 0.00522,
    II: 0.01044,
    III: 0.02436,
    IV: 0.04350,
    V: 0.06960,
  } as Record<string, number>,
};

export function calculateFspRate(ibc: number, smlmv: number = COLOMBIA_PAYROLL_2026.SMLMV): number {
  if (ibc < 4 * smlmv) return 0;
  const mult = ibc / smlmv;
  if (mult <= 16) return 0.01;
  if (mult <= 17) return 0.012;
  if (mult <= 18) return 0.014;
  if (mult <= 19) return 0.016;
  if (mult <= 20) return 0.018;
  return 0.02;
}
