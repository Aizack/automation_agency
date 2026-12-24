/**
 * Utilidades centralizadas de fecha local multi-tenant (Colombia UTC-5 por defecto)
 * y cumplimiento horario Ley 2300 de 2023 ("Dejen de Fregar").
 * Evita bugs UTC tras las 7:00 p. m. (`toISOString().split('T')[0]`).
 */

export function getTenantLocalDateStr(
  timeZone: string = 'America/Bogota',
  date: Date = new Date()
): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(date);
  }
}

export function getTenantLocalYearMonth(
  timeZone: string = 'America/Bogota',
  date: Date = new Date()
): string {
  return getTenantLocalDateStr(timeZone, date).slice(0, 7);
}

export interface TenantLocalClock {
  dateStr: string;
  yearMonth: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dayOfWeek: number; // 0 = Domingo .. 6 = Sábado
}

export function getTenantLocalClock(
  timeZone: string = 'America/Bogota',
  date: Date = new Date()
): TenantLocalClock {
  const safeTz = timeZone || 'America/Bogota';
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    }).formatToParts(date);
  }

  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = Number(map.get('year') || date.getUTCFullYear());
  const month = Number(map.get('month') || date.getUTCMonth() + 1);
  const day = Number(map.get('day') || date.getUTCDate());
  const rawHour = Number(map.get('hour') || 0);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.get('minute') || 0);
  const wk = (map.get('weekday') || 'Mon').toLowerCase();
  const wkMap: Record<string, number> = {
    sun: 0,
    mon: 1,
    tue: 2,
    wed: 3,
    thu: 4,
    fri: 5,
    sat: 6,
  };
  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return {
    dateStr,
    yearMonth: dateStr.slice(0, 7),
    year,
    month,
    day,
    hour,
    minute,
    dayOfWeek: wkMap[wk] ?? 1,
  };
}

/** Calcula el domingo de Pascua (algoritmo gregoriano estándar) para festivos móviles. */
function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function addDaysUtc(d: Date, days: number): Date {
  const copy = new Date(d.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

/** Ley Emiliani (Ley 51 de 1983): traslada el festivo al siguiente lunes si no cae lunes. */
function moveToNextMondayUtc(d: Date): Date {
  const dow = d.getUTCDay(); // 0=dom, 1=lun..6=sab
  if (dow === 1) return d;
  const diff = dow === 0 ? 1 : 8 - dow;
  return addDaysUtc(d, diff);
}

function fmtUtcYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const holidayCache = new Map<number, Set<string>>();

/** Devuelve los festivos oficiales de Colombia (Ley 51/1983) para un año `YYYY-MM-DD`. */
export function getColombiaHolidaysSet(year: number): Set<string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;

  const set = new Set<string>();
  const fixedDates = [
    [1, 1],   // Año Nuevo
    [5, 1],   // Día del Trabajo
    [7, 20],  // Independencia
    [8, 7],   // Batalla de Boyacá
    [12, 8],  // Inmaculada Concepción
    [12, 25], // Navidad
  ];
  for (const [m, d] of fixedDates) {
    set.add(fmtUtcYmd(new Date(Date.UTC(year, m - 1, d))));
  }

  const emilianiFixed = [
    [1, 6],   // Reyes Magos
    [3, 19],  // San José
    [6, 29],  // San Pedro y San Pablo
    [8, 15],  // Asunción
    [10, 12], // Día de la Raza
    [11, 1],  // Todos los Santos
    [11, 11], // Independencia de Cartagena
  ];
  for (const [m, d] of emilianiFixed) {
    set.add(fmtUtcYmd(moveToNextMondayUtc(new Date(Date.UTC(year, m - 1, d)))));
  }

  const easter = getEasterSunday(year);
  set.add(fmtUtcYmd(addDaysUtc(easter, -3))); // Jueves Santo
  set.add(fmtUtcYmd(addDaysUtc(easter, -2))); // Viernes Santo
  set.add(fmtUtcYmd(moveToNextMondayUtc(addDaysUtc(easter, 39)))); // Ascensión
  set.add(fmtUtcYmd(moveToNextMondayUtc(addDaysUtc(easter, 60)))); // Corpus Christi
  set.add(fmtUtcYmd(moveToNextMondayUtc(addDaysUtc(easter, 68)))); // Sagrado Corazón

  holidayCache.set(year, set);
  return set;
}

export function isColombiaHoliday(dateStr: string): boolean {
  const year = Number(dateStr.slice(0, 4));
  if (!Number.isFinite(year)) return false;
  return getColombiaHolidaysSet(year).has(dateStr);
}

/**
 * Ley 2300 de 2023 Colombia:
 * - Lunes a viernes: 07:00 a 19:00
 * - Sábados: 08:00 a 15:00
 * - Domingos y festivos: PROHIBIDO envío comercial / cobranza proactiva.
 */
export function isWithinLey2300ContactWindow(
  timeZone: string = 'America/Bogota',
  date: Date = new Date()
): { allowed: boolean; reason?: string; clock: TenantLocalClock } {
  const clock = getTenantLocalClock(timeZone, date);
  if (clock.dayOfWeek === 0) {
    return { allowed: false, reason: 'Domingo restringido por Ley 2300', clock };
  }
  if (isColombiaHoliday(clock.dateStr)) {
    return { allowed: false, reason: `Festivo Colombia (${clock.dateStr}) restringido por Ley 2300`, clock };
  }
  const minutes = clock.hour * 60 + clock.minute;
  if (clock.dayOfWeek === 6) {
    const allowed = minutes >= 8 * 60 && minutes < 15 * 60;
    return allowed
      ? { allowed: true, clock }
      : { allowed: false, reason: 'Sábado fuera de ventana 08:00-15:00 Ley 2300', clock };
  }
  const allowed = minutes >= 7 * 60 && minutes < 19 * 60;
  return allowed
    ? { allowed: true, clock }
    : { allowed: false, reason: 'Lunes-Viernes fuera de ventana 07:00-19:00 Ley 2300', clock };
}
