import React, { useState, useEffect, useCallback } from 'react';
import { authFetch as fetch } from '../../../utils/api';

interface BranchInfo {
  id: string;
  label: string;
  is_main_branch: boolean;
}

interface AttendanceEmployee {
  id: string;
  branch_id: string;
  branch_name: string;
  name: string;
  last_name: string;
  role: string;
  phone: string;
  shift_id?: string | null;
  shift_status: 'working' | 'lunch' | 'overtime' | 'finished' | 'day_off' | 'no_started';
  clock_in: string | null;
  lunch_start: string | null;
  clock_out: string | null;
  elapsed_seconds: number;
  is_day_off?: boolean;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  is_late?: boolean;
  auto_closed?: boolean;
  is_overtime?: boolean;
  overtime_reason?: string | null;
  overtime_status?: 'pending' | 'approved' | 'rejected';
  is_online?: boolean;
  login_at?: string | null;
  last_seen_at?: string | null;
  device?: 'Móvil' | 'PC' | null;
}

export interface MultiBranchAttendanceWidgetProps {
  clientId: string;
}

function formatDurationShort(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds <= 0) return '—';
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

function formatTimeShort(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
}

export const MultiBranchAttendanceWidget: React.FC<MultiBranchAttendanceWidgetProps> = ({ clientId }) => {
  const [branches, setBranches] = useState<BranchInfo[]>([]);
  const [employees, setEmployees] = useState<AttendanceEmployee[]>([]);
  const [activeTab, setActiveTab] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(true);
  const [busyShiftId, setBusyShiftId] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/multi-branch-attendance`);
      const json = await res.json();
      if (json.success) {
        setBranches(json.branches || []);
        setEmployees(json.employees || []);
      }
    } catch (err) {
      console.error('[MultiBranchAttendanceWidget] Error:', err);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    loadAttendance();
    const id = setInterval(loadAttendance, 60000);
    return () => clearInterval(id);
  }, [loadAttendance]);

  const handleForceClose = async (shiftId: string, empName: string) => {
    if (!confirm(`¿Cerrar manualmente el turno activo de ${empName}?`)) return;
    setBusyShiftId(shiftId);
    try {
      const res = await fetch(`/api/clients/${clientId}/shifts/${shiftId}/force-close`, {
        method: 'POST',
      });
      const json = await res.json();
      if (json.success) await loadAttendance();
      else alert(json.error || 'No se pudo cerrar el turno.');
    } finally {
      setBusyShiftId(null);
    }
  };

  const handleOvertimeDecision = async (shiftId: string, status: 'approved' | 'rejected') => {
    setBusyShiftId(shiftId);
    try {
      const res = await fetch(`/api/clients/${clientId}/shifts/${shiftId}/overtime-status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (json.success) await loadAttendance();
      else alert(json.error || 'Error actualizando horas extras.');
    } finally {
      setBusyShiftId(null);
    }
  };

  const visibleEmployees =
    activeTab === 'all' ? employees : employees.filter((e) => e.branch_id === activeTab);

  const countOnline = visibleEmployees.filter((e) => e.is_online).length;
  const countWorking = visibleEmployees.filter(
    (e) => e.shift_status === 'working' || e.shift_status === 'overtime'
  ).length;
  const countLunch = visibleEmployees.filter((e) => e.shift_status === 'lunch').length;
  const countDayOff = visibleEmployees.filter((e) => e.shift_status === 'day_off').length;
  const countNoStarted = visibleEmployees.filter((e) => e.shift_status === 'no_started').length;
  const countFinished = visibleEmployees.filter((e) => e.shift_status === 'finished').length;

  return (
    <div className="bg-white border border-[#E2DFD7] p-4 space-y-3 shadow-xs">
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFD7] pb-2.5">
        <div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D9381E] block">
            MONITOR GERENCIAL MULTI-SEDE • ASISTENCIA, HORARIOS & SESIONES
          </span>
          <h4 className="font-serif text-base font-bold text-[#161616]">
            Control de Turnos y Sesiones ({branches.length} {branches.length === 1 ? 'sede' : 'sedes'})
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2 py-0.5 bg-[#EFF6FF] border border-[#2563EB]/30 text-[#1D4ED8] font-mono text-[10px] font-bold">
            ● {countOnline} En Línea
          </span>
          <span className="px-2 py-0.5 bg-[#ECFDF5] border border-[#137333]/30 text-[#137333] font-mono text-[10px] font-bold">
            ● {countWorking} En Turno
          </span>
          {countLunch > 0 && (
            <span className="px-2 py-0.5 bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#B45309] font-mono text-[10px] font-bold">
              ● {countLunch} Almuerzo
            </span>
          )}
          {countDayOff > 0 && (
            <span className="px-2 py-0.5 bg-[#F5F3FF] border border-[#7C3AED]/30 text-[#7C3AED] font-mono text-[10px] font-bold">
              ● {countDayOff} Día Libre
            </span>
          )}
          <span className="px-2 py-0.5 bg-[#FEF2F0] border border-[#D9381E]/30 text-[#D9381E] font-mono text-[10px] font-bold">
            ○ {countNoStarted} Sin Marcar
          </span>
          {countFinished > 0 && (
            <span className="px-2 py-0.5 bg-[#FAF8F5] border border-[#E2DFD7] text-[#76746E] font-mono text-[10px] font-bold">
              ✓ {countFinished} Salieron
            </span>
          )}
          <button
            type="button"
            onClick={loadAttendance}
            title="Refrescar asistencia"
            className="px-2 py-1 bg-[#FAF8F5] hover:bg-[#EFECE4] border border-[#E2DFD7] text-[#161616] text-[10px] font-mono font-bold cursor-pointer"
          >
            ↻
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-2 py-1 bg-white border border-[#E2DFD7] text-[#76746E] hover:text-[#161616] text-[10px] font-mono font-bold uppercase cursor-pointer"
          >
            {expanded ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>
      </div>

      {expanded && (
        <>
          {/* Pestañas: Vista General + 1 pestaña por sede */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E2DFD7] pb-2">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider border cursor-pointer transition ${
                activeTab === 'all'
                  ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                  : 'bg-[#FAF8F5] text-[#76746E] border-[#E2DFD7] hover:border-[#161616] hover:text-[#161616]'
              }`}
            >
              Vista General ({employees.filter((e) => ['working', 'lunch', 'overtime'].includes(e.shift_status)).length}/{employees.length})
            </button>
            {branches.map((b) => {
              const bEmps = employees.filter((e) => e.branch_id === b.id);
              const bActive = bEmps.filter((e) => ['working', 'lunch', 'overtime'].includes(e.shift_status)).length;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setActiveTab(b.id)}
                  className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider border cursor-pointer transition ${
                    activeTab === b.id
                      ? 'bg-[#D9381E] text-white border-[#D9381E]'
                      : 'bg-white text-[#161616] border-[#E2DFD7] hover:border-[#161616]'
                  }`}
                >
                  {b.label} ({bActive}/{bEmps.length})
                </button>
              );
            })}
          </div>

          {/* Listado de Empleados */}
          {loading && employees.length === 0 ? (
            <p className="text-xs font-mono text-[#76746E] py-4 text-center">
              Consultando asistencia en todas las sedes...
            </p>
          ) : visibleEmployees.length === 0 ? (
            <p className="text-xs font-mono text-[#76746E] py-4 text-center">
              No hay colaboradores activos registrados en esta vista.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-0.5">
              {visibleEmployees.map((emp) => {
                const statusBadge =
                  emp.shift_status === 'overtime'
                    ? { label: 'HORAS EXTRAS', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#2563EB]/30', dot: 'bg-[#2563EB]' }
                    : emp.shift_status === 'working'
                    ? { label: 'EN TURNO', cls: 'bg-[#ECFDF5] text-[#137333] border-[#137333]/30', dot: 'bg-[#137333]' }
                    : emp.shift_status === 'lunch'
                    ? { label: 'ALMUERZO', cls: 'bg-[#FEF3C7] text-[#B45309] border-[#F59E0B]/40', dot: 'bg-[#D97706]' }
                    : emp.shift_status === 'day_off'
                    ? { label: 'DÍA LIBRE', cls: 'bg-[#F5F3FF] text-[#7C3AED] border-[#7C3AED]/30', dot: 'bg-[#7C3AED]' }
                    : emp.shift_status === 'finished'
                    ? { label: emp.auto_closed ? 'CIERRE AUTO' : 'FINALIZÓ', cls: 'bg-[#FAF8F5] text-[#76746E] border-[#E2DFD7]', dot: 'bg-[#76746E]' }
                    : { label: 'SIN MARCAR', cls: 'bg-[#FEF2F0] text-[#D9381E] border-[#D9381E]/30', dot: 'bg-[#D9381E]' };

                const isOpenShift = Boolean(emp.shift_id && !emp.clock_out);

                return (
                  <div
                    key={emp.id}
                    className="border border-[#E2DFD7] bg-[#FAF8F5]/50 p-2.5 flex flex-col justify-between gap-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${statusBadge.dot}`} />
                          <p className="font-semibold text-[#161616] truncate">
                            {emp.name} {emp.last_name}
                          </p>
                          {emp.is_late && (
                            <span className="px-1.5 py-0.5 bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/40 font-mono text-[8px] font-bold uppercase">
                              TARDE
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] font-mono text-[#76746E] truncate mt-0.5">
                          {emp.role}
                          {activeTab === 'all' ? ` • ${emp.branch_name}` : ''}
                          {emp.scheduled_start && emp.scheduled_end ? ` • ${emp.scheduled_start}–${emp.scheduled_end}` : ''}
                        </p>
                        {emp.clock_in && (
                          <p className="text-[10px] font-mono text-[#161616] mt-0.5">
                            Turno: <strong>{formatTimeShort(emp.clock_in)}</strong>
                            {emp.clock_out ? ` → ${formatTimeShort(emp.clock_out)}` : ` • ${formatDurationShort(emp.elapsed_seconds)}`}
                          </p>
                        )}
                        <p className="text-[10px] font-mono mt-0.5">
                          {emp.is_online ? (
                            <span className="text-[#1D4ED8] font-bold">
                              ● En línea ({emp.device || 'Web'}) • Login {formatTimeShort(emp.login_at || null)}
                            </span>
                          ) : emp.login_at ? (
                            <span className="text-[#76746E]">
                              Login: {formatTimeShort(emp.login_at)} • Últ. act: {formatTimeShort(emp.last_seen_at || null)}
                            </span>
                          ) : (
                            <span className="text-[#9A9891]">Sin sesión en plataforma hoy</span>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className={`px-2 py-0.5 border font-mono text-[9px] font-bold uppercase ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                        {isOpenShift && emp.shift_id && (
                          <button
                            type="button"
                            disabled={busyShiftId === emp.shift_id}
                            onClick={() => handleForceClose(emp.shift_id!, `${emp.name} ${emp.last_name}`.trim())}
                            className="px-1.5 py-0.5 bg-white hover:bg-[#FEF2F0] border border-[#D9381E]/40 text-[#D9381E] font-mono text-[9px] font-bold uppercase cursor-pointer disabled:opacity-50"
                          >
                            Cerrar
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Aprobación de Horas Extras Pendientes */}
                    {emp.is_overtime && emp.shift_id && (
                      <div className="border-t border-[#E2DFD7] pt-1.5 flex items-center justify-between gap-2 text-[10px] font-mono">
                        <span className="text-[#1D4ED8] truncate" title={emp.overtime_reason || ''}>
                          HE: {emp.overtime_reason || 'Sin motivo'} ({emp.overtime_status === 'pending' ? 'Pendiente' : emp.overtime_status === 'approved' ? 'Aprobada' : 'Rechazada'})
                        </span>
                        {emp.overtime_status === 'pending' && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={busyShiftId === emp.shift_id}
                              onClick={() => handleOvertimeDecision(emp.shift_id!, 'approved')}
                              className="px-1.5 py-0.5 bg-[#137333] text-white font-bold cursor-pointer border-0"
                            >
                              ✓
                            </button>
                            <button
                              type="button"
                              disabled={busyShiftId === emp.shift_id}
                              onClick={() => handleOvertimeDecision(emp.shift_id!, 'rejected')}
                              className="px-1.5 py-0.5 bg-[#D9381E] text-white font-bold cursor-pointer border-0"
                            >
                              ✕
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
