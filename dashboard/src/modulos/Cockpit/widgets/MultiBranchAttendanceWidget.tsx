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
  shift_status: 'working' | 'lunch' | 'finished' | 'no_started';
  clock_in: string | null;
  lunch_start: string | null;
  clock_out: string | null;
  work_modality: string;
  elapsed_seconds: number;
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

  const visibleEmployees =
    activeTab === 'all' ? employees : employees.filter((e) => e.branch_id === activeTab);

  const countOnline = visibleEmployees.filter((e) => e.is_online).length;
  const countWorking = visibleEmployees.filter((e) => e.shift_status === 'working').length;
  const countLunch = visibleEmployees.filter((e) => e.shift_status === 'lunch').length;
  const countNoStarted = visibleEmployees.filter((e) => e.shift_status === 'no_started').length;
  const countFinished = visibleEmployees.filter((e) => e.shift_status === 'finished').length;

  return (
    <div className="bg-white border border-[#E2DFD7] p-4 space-y-3 shadow-xs">
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFD7] pb-2.5">
        <div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D9381E] block">
            MONITOR GERENCIAL MULTI-SEDE • ASISTENCIA & CONEXIÓN EN VIVO
          </span>
          <h4 className="font-serif text-base font-bold text-[#161616]">
            Control de Turnos y Sesiones ({branches.length} {branches.length === 1 ? 'sede' : 'sedes'})
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              Vista General ({employees.filter((e) => e.shift_status === 'working' || e.shift_status === 'lunch').length}/{employees.length})
            </button>
            {branches.map((b) => {
              const bEmps = employees.filter((e) => e.branch_id === b.id);
              const bActive = bEmps.filter((e) => e.shift_status === 'working' || e.shift_status === 'lunch').length;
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
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-0.5">
              {visibleEmployees.map((emp) => {
                const statusBadge =
                  emp.shift_status === 'working'
                    ? { label: 'EN TURNO', cls: 'bg-[#ECFDF5] text-[#137333] border-[#137333]/30', dot: 'bg-[#137333]' }
                    : emp.shift_status === 'lunch'
                    ? { label: 'ALMUERZO', cls: 'bg-[#FEF3C7] text-[#B45309] border-[#F59E0B]/40', dot: 'bg-[#D97706]' }
                    : emp.shift_status === 'finished'
                    ? { label: 'FINALIZÓ', cls: 'bg-[#FAF8F5] text-[#76746E] border-[#E2DFD7]', dot: 'bg-[#76746E]' }
                    : { label: 'SIN MARCAR', cls: 'bg-[#FEF2F0] text-[#D9381E] border-[#D9381E]/30', dot: 'bg-[#D9381E]' };

                return (
                  <div
                    key={emp.id}
                    className="border border-[#E2DFD7] bg-[#FAF8F5]/50 p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${statusBadge.dot}`} />
                        <p className="font-semibold text-[#161616] truncate">
                          {emp.name} {emp.last_name}
                        </p>
                      </div>
                      <p className="text-[10px] font-mono text-[#76746E] truncate mt-0.5">
                        {emp.role}
                        {activeTab === 'all' ? ` • ${emp.branch_name}` : ''}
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
                    <span className={`px-2 py-0.5 border font-mono text-[9px] font-bold uppercase shrink-0 ${statusBadge.cls}`}>
                      {statusBadge.label}
                    </span>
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
