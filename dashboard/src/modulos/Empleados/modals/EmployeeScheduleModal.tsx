import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { authFetch as fetch } from '../../../utils/api';

export interface DaySchedule {
  off: boolean;
  start: string;
  end: string;
}

export interface WorkSchedule {
  grace_minutes: number;
  days: {
    mon: DaySchedule;
    tue: DaySchedule;
    wed: DaySchedule;
    thu: DaySchedule;
    fri: DaySchedule;
    sat: DaySchedule;
    sun: DaySchedule;
  };
}

const DAY_META: Array<{ key: keyof WorkSchedule['days']; label: string }> = [
  { key: 'mon', label: 'Lunes' },
  { key: 'tue', label: 'Martes' },
  { key: 'wed', label: 'Miércoles' },
  { key: 'thu', label: 'Jueves' },
  { key: 'fri', label: 'Viernes' },
  { key: 'sat', label: 'Sábado' },
  { key: 'sun', label: 'Domingo' },
];

export const DEFAULT_WORK_SCHEDULE: WorkSchedule = {
  grace_minutes: 20,
  days: {
    mon: { off: false, start: '08:00', end: '17:00' },
    tue: { off: false, start: '08:00', end: '17:00' },
    wed: { off: false, start: '08:00', end: '17:00' },
    thu: { off: false, start: '08:00', end: '17:00' },
    fri: { off: false, start: '08:00', end: '17:00' },
    sat: { off: false, start: '08:00', end: '14:00' },
    sun: { off: true, start: '09:00', end: '14:00' },
  },
};

export interface EmployeeScheduleModalProps {
  isOpen: boolean;
  clientId: string;
  employee: { id: string; name: string; last_name?: string; work_schedule?: WorkSchedule | null } | null;
  onClose: () => void;
  onSaved: () => void;
}

export const EmployeeScheduleModal: React.FC<EmployeeScheduleModalProps> = ({
  isOpen,
  clientId,
  employee,
  onClose,
  onSaved,
}) => {
  const [schedule, setSchedule] = useState<WorkSchedule>(DEFAULT_WORK_SCHEDULE);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !employee) return;
    const raw = employee.work_schedule;
    if (raw && raw.days) {
      setSchedule({
        grace_minutes: Number(raw.grace_minutes ?? 20),
        days: {
          mon: raw.days.mon || DEFAULT_WORK_SCHEDULE.days.mon,
          tue: raw.days.tue || DEFAULT_WORK_SCHEDULE.days.tue,
          wed: raw.days.wed || DEFAULT_WORK_SCHEDULE.days.wed,
          thu: raw.days.thu || DEFAULT_WORK_SCHEDULE.days.thu,
          fri: raw.days.fri || DEFAULT_WORK_SCHEDULE.days.fri,
          sat: raw.days.sat || DEFAULT_WORK_SCHEDULE.days.sat,
          sun: raw.days.sun || DEFAULT_WORK_SCHEDULE.days.sun,
        },
      });
    } else {
      setSchedule(DEFAULT_WORK_SCHEDULE);
    }
  }, [isOpen, employee]);

  if (!isOpen || !employee) return null;

  const updateDay = (key: keyof WorkSchedule['days'], patch: Partial<DaySchedule>) => {
    setSchedule((prev) => ({
      ...prev,
      days: {
        ...prev.days,
        [key]: { ...prev.days[key], ...patch },
      },
    }));
  };

  const applyPreset = (start: string, end: string, satEnd?: string) => {
    setSchedule((prev) => ({
      ...prev,
      days: {
        mon: { off: false, start, end },
        tue: { off: false, start, end },
        wed: { off: false, start, end },
        thu: { off: false, start, end },
        fri: { off: false, start, end },
        sat: { off: false, start, end: satEnd || end },
        sun: { off: true, start, end: satEnd || end },
      },
    }));
  };

  const copyMondayToSaturday = () => {
    const mon = schedule.days.mon;
    setSchedule((prev) => ({
      ...prev,
      days: {
        ...prev.days,
        tue: { ...mon },
        wed: { ...mon },
        thu: { ...mon },
        fri: { ...mon },
        sat: { ...mon },
      },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/employees/${employee.id}/schedule`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ work_schedule: schedule }),
      });
      const json = await res.json();
      if (json.success) {
        onSaved();
        onClose();
      } else {
        alert(json.error || 'Error guardando el horario.');
      }
    } catch {
      alert('Error de conexión al guardar horario.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 bg-[#161616]/60 backdrop-blur-xs z-[9999] flex items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="bg-[#F6F4EE] border border-[#161616] w-full max-w-xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between border-b border-[#E2DFD7] pb-3">
          <div>
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D9381E] block">
              HORARIO SEMANAL & CIERRE AUTOMÁTICO
            </span>
            <h3 className="font-serif text-xl font-bold text-[#161616]">
              {employee.name} {employee.last_name || ''}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#76746E] hover:text-[#161616] bg-transparent border-0 cursor-pointer p-1"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Plantillas Rápidas */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyPreset('08:00', '17:00', '14:00')}
            className="px-2.5 py-1 bg-white border border-[#E2DFD7] hover:border-[#161616] text-[10px] font-mono font-bold uppercase cursor-pointer"
          >
            Apertura (8am–5pm)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('10:00', '19:00', '18:00')}
            className="px-2.5 py-1 bg-white border border-[#E2DFD7] hover:border-[#161616] text-[10px] font-mono font-bold uppercase cursor-pointer"
          >
            Cierre (10am–7pm)
          </button>
          <button
            type="button"
            onClick={copyMondayToSaturday}
            className="px-2.5 py-1 bg-[#FAF8F5] border border-[#E2DFD7] hover:border-[#161616] text-[10px] font-mono font-bold uppercase cursor-pointer"
          >
            Copiar Lun → Sáb
          </button>
        </div>

        {/* Tabla 7 días */}
        <div className="bg-white border border-[#E2DFD7] divide-y divide-[#E2DFD7]">
          {DAY_META.map(({ key, label }) => {
            const d = schedule.days[key];
            return (
              <div key={key} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono font-bold w-24 text-[#161616]">{label}</span>
                <label className="flex items-center gap-1.5 text-[11px] font-mono cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={d.off}
                    onChange={(e) => updateDay(key, { off: e.target.checked })}
                  />
                  <span className={d.off ? 'text-[#7C3AED] font-bold' : 'text-[#76746E]'}>Día Libre</span>
                </label>
                {d.off ? (
                  <span className="text-[11px] font-mono text-[#7C3AED] font-bold px-2 py-1 bg-[#F5F3FF] border border-[#7C3AED]/20">
                    DESCANSO PROGRAMADO
                  </span>
                ) : (
                  <div className="flex items-center gap-2 font-mono">
                    <input
                      type="time"
                      value={d.start}
                      onChange={(e) => updateDay(key, { start: e.target.value })}
                      className="border border-[#E2DFD7] px-2 py-1 text-xs bg-[#FAF8F5]"
                    />
                    <span className="text-[#76746E]">a</span>
                    <input
                      type="time"
                      value={d.end}
                      onChange={(e) => updateDay(key, { end: e.target.value })}
                      className="border border-[#E2DFD7] px-2 py-1 text-xs bg-[#FAF8F5]"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Ventana de gracia */}
        <div className="bg-white border border-[#E2DFD7] p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <span className="font-mono font-bold uppercase text-[10px] text-[#161616] block">
              Ventana de gracia antes de cierre automático (min)
            </span>
            <span className="text-[11px] text-[#76746E]">
              Si olvida marcar salida, el sistema cierra el turno tras este margen sin cortar ventas activas.
            </span>
          </div>
          <input
            type="number"
            min={5}
            max={120}
            value={schedule.grace_minutes}
            onChange={(e) => setSchedule({ ...schedule, grace_minutes: Math.max(5, Number(e.target.value) || 20) })}
            className="w-20 border border-[#E2DFD7] px-2.5 py-1.5 text-center font-mono font-bold text-xs"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E2DFD7]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white border border-[#E2DFD7] text-xs font-mono font-bold uppercase cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 bg-[#161616] hover:bg-[#333] text-[#F6F4EE] text-xs font-mono font-bold uppercase cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar Horario'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};
