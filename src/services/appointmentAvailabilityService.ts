import { pool } from '../database/postgres';

function timeToMinutes(timeStr: string): number {
  const parts = String(timeStr || '08:00').split(':').map(Number);
  return (parts[0] || 0) * 60 + (parts[1] || 0);
}

function minutesToTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface AppointmentAvailabilityResult {
  date: string;
  slotDurationMinutes: number;
  availableSlots: string[];
  unavailableSlots: string[];
  blocked: boolean;
  reason: string | null;
}

/**
 * Fuente única de verdad para calcular franjas disponibles y bloqueos de citas
 * compartida por las rutas HTTP (`/appointments/availability`) y `agendarCitaTool`.
 */
export async function getAppointmentAvailabilityForDate(
  clientId: string,
  date: string
): Promise<AppointmentAvailabilityResult> {
  const settingsRes = await pool.query(
    `SELECT slot_duration_minutes, opening_time, closing_time, working_days
     FROM appointment_settings
     WHERE client_id = $1`,
    [clientId]
  );

  const settings = settingsRes.rows[0] || {
    slot_duration_minutes: 30,
    opening_time: '08:00:00',
    closing_time: '19:00:00',
  };

  const slotDuration = Number(settings.slot_duration_minutes || 30);
  const openingTime = settings.opening_time || '08:00:00';
  const closingTime = settings.closing_time || '19:00:00';

  const fullDayBlock = await pool.query(
    `SELECT reason FROM appointment_schedule_blocks
     WHERE client_id = $1 AND is_active = TRUE AND block_type = 'day' AND target_date = $2`,
    [clientId, date]
  );

  if (fullDayBlock.rows.length > 0) {
    return {
      date,
      slotDurationMinutes: slotDuration,
      availableSlots: [],
      unavailableSlots: [],
      blocked: true,
      reason: fullDayBlock.rows[0].reason || 'Día bloqueado',
    };
  }

  const openingMinutes = timeToMinutes(openingTime);
  const closingMinutes = timeToMinutes(closingTime);
  const generatedSlots: string[] = [];

  for (let current = openingMinutes; current < closingMinutes; current += slotDuration) {
    const end = current + slotDuration;
    if (end > closingMinutes) break;
    generatedSlots.push(minutesToTime(current));
  }

  const occupiedRes = await pool.query(
    `SELECT to_char(appointment_date, 'HH24:MI') AS slot_time
     FROM appointments
     WHERE client_id = $1
       AND DATE(appointment_date) = $2
       AND status IN ('scheduled', 'confirmed', 'completed')`,
    [clientId, date]
  );

  const occupiedSlots = new Set<string>(occupiedRes.rows.map((r) => r.slot_time));

  const selectedDate = new Date(`${date}T00:00:00`);
  const dayOfWeek = selectedDate.getDay();
  const normalizedDay = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

  const blockRes = await pool.query(
    `SELECT start_time, end_time
     FROM appointment_schedule_blocks
     WHERE client_id = $1
       AND is_active = TRUE
       AND block_type = 'slot'
       AND (
         (target_date = $2)
         OR (target_date IS NULL AND day_of_week = $3)
       )`,
    [clientId, date, normalizedDay]
  );

  const blockedRanges: Array<{ start: number; end: number }> = blockRes.rows.map((row) => ({
    start: timeToMinutes(row.start_time),
    end: timeToMinutes(row.end_time),
  }));

  const availableSlots: string[] = [];
  const unavailableSlots: string[] = [];

  for (const slot of generatedSlots) {
    const startMinutes = timeToMinutes(slot);
    const endMinutes = startMinutes + slotDuration;
    const occupied = occupiedSlots.has(slot);
    const blocked = blockedRanges.some((range) => startMinutes < range.end && endMinutes > range.start);

    if (occupied || blocked) {
      unavailableSlots.push(slot);
    } else {
      availableSlots.push(slot);
    }
  }

  return {
    date,
    slotDurationMinutes: slotDuration,
    availableSlots,
    unavailableSlots,
    blocked: false,
    reason: null,
  };
}
