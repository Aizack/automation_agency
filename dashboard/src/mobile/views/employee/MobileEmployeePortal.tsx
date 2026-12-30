import React, { useState, useEffect } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { EmployeeHrActionsModal } from '../../components/EmployeeHrActionsModal';
import type { HrActionType } from '../../components/EmployeeHrActionsModal';
import { FieldOpsShell } from '../../components/FieldOpsShell';
import type { FieldOpsDockItem } from '../../components/FieldOpsShell';
import { MobileErpWorkspace } from '../../components/MobileErpWorkspace';
import type { MobileErpModuleDefinition, MobileErpModuleKey } from '../../utils/mobileErpModules';
import { ShiftClockLabel } from '../../../components/ShiftClockLabel';
import { MobileMySalesCard } from '../../components/MobileMySalesCard';

interface MobileEmployeePortalProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  activeUserRole: string;
  shiftStatus: string;
  shiftTimer: string;
  shiftStartTs?: number | null;
  onLogout: () => void;
  onGoToWaiterView?: () => void;
  isWaiter?: boolean;
  onGoToDeliveryView?: () => void;
  isDelivery?: boolean;
  permittedErpModules?: MobileErpModuleDefinition[];
  onOpenErpModule?: (key: MobileErpModuleKey) => void;
}

interface TaskItem {
  id: string;
  title: string;
  description?: string;
  status: 'pending' | 'in_progress' | 'completed';
  due_time?: string;
  priority?: string;
}

type EmployeeDockTab = 'turno' | 'tareas' | 'solicitudes' | 'modulos';

export const MobileEmployeePortal: React.FC<MobileEmployeePortalProps> = ({
  clientId,
  clientData,
  activeUserName,
  activeUserRole,
  shiftStatus: initialShiftStatus,
  shiftTimer: initialShiftTimer,
  shiftStartTs: initialShiftStartTs = null,
  onLogout,
  onGoToWaiterView,
  isWaiter = false,
  onGoToDeliveryView,
  isDelivery = false,
  permittedErpModules = [],
}) => {
  const [activeTab, setActiveTab] = useState<EmployeeDockTab>('turno');
  const [openModuleKey, setOpenModuleKey] = useState<MobileErpModuleKey | null>(null);
  const [shiftState, setShiftState] = useState(initialShiftStatus || 'off');
  const [shiftStartTs, setShiftStartTs] = useState<number | null>(initialShiftStartTs);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [savingShift, setSavingShift] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [isHrModalOpen, setIsHrModalOpen] = useState(false);
  const [hrInitialAction, setHrInitialAction] = useState<HrActionType>('adelanto');

  const employeeId =
    localStorage.getItem('employee_id') ||
    localStorage.getItem('emp_id') ||
    localStorage.getItem('user_id') ||
    '';

  useEffect(() => {
    setShiftState(initialShiftStatus || 'off');
  }, [initialShiftStatus]);

  useEffect(() => {
    if (initialShiftStartTs !== null && initialShiftStartTs !== undefined) {
      setShiftStartTs(initialShiftStartTs);
    }
  }, [initialShiftStartTs]);

  const fetchTasks = async () => {
    if (!employeeId) return;
    try {
      setLoadingTasks(true);
      const res = await fetch(`/api/clients/${clientId}/employees/${employeeId}/tasks`);
      const data = await res.json();
      if (data.success) {
        setTasks(data.tasks || []);
      }
    } catch (e) {
      console.error('Error fetching employee tasks:', e);
    } finally {
      setLoadingTasks(false);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, [clientId, employeeId]);

  const handleToggleShift = async (action: 'clock-in' | 'clock-out' | 'lunch-start' | 'lunch-end') => {
    if (!employeeId) return;
    try {
      setSavingShift(true);
      setBanner(null);
      const res = await fetch(`/api/clients/${clientId}/employees/${employeeId}/shifts/${action}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        if (action === 'clock-in' || action === 'lunch-end') {
          setShiftState('working');
          if (!shiftStartTs || action === 'clock-in') setShiftStartTs(Date.now());
          setBanner({ type: 'success', text: 'Jornada laboral iniciada.' });
        } else if (action === 'lunch-start') {
          setShiftState('lunch');
          setBanner({ type: 'success', text: 'Pausa de almuerzo registrada.' });
        } else {
          setShiftState('off');
          setShiftStartTs(null);
          setBanner({ type: 'success', text: 'Salida de turno registrada.' });
        }
      } else {
        setBanner({ type: 'error', text: data.error || 'No se pudo actualizar el turno.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Error de conexión al marcar turno.' });
    } finally {
      setSavingShift(false);
    }
  };

  const handleToggleTaskStatus = async (task: TaskItem) => {
    try {
      const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
      const res = await fetch(
        `/api/clients/${clientId}/employees/${employeeId}/tasks/${task.id}/updates`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const data = await res.json();
      if (data.success) {
        setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)));
      }
    } catch (e) {
      console.error('Error updating task:', e);
    }
  };

  const openHrModal = (action: HrActionType) => {
    setHrInitialAction(action);
    setIsHrModalOpen(true);
  };

  const handleOpenModule = (key: MobileErpModuleKey) => {
    if (key === 'modo_guia') {
      const qs = new URLSearchParams({ fromErp: '1' });
      if (clientId) qs.set('erpClientId', clientId);
      window.open(`/aprende?${qs.toString()}`, '_blank', 'noopener');
      return;
    }
    setOpenModuleKey(key);
    setActiveTab('modulos');
  };

  const pendingTasksCount = tasks.filter((t) => t.status !== 'completed').length;

  // Dock fijo de 4 tabs: Mi Turno | Tareas | Solicitudes | Mis Módulos
  const stableDockItems: FieldOpsDockItem[] = [
    {
      id: 'turno',
      icon: 'schedule',
      label: 'Mi Turno',
      active: !openModuleKey && activeTab === 'turno',
      onClick: () => {
        setOpenModuleKey(null);
        setActiveTab('turno');
      },
    },
    {
      id: 'tareas',
      icon: 'checklist',
      label: 'Tareas',
      badge: pendingTasksCount,
      active: !openModuleKey && activeTab === 'tareas',
      onClick: () => {
        setOpenModuleKey(null);
        setActiveTab('tareas');
      },
    },
    {
      id: 'solicitudes',
      icon: 'description',
      label: 'Solicitudes',
      active: !openModuleKey && activeTab === 'solicitudes',
      onClick: () => {
        setOpenModuleKey(null);
        setActiveTab('solicitudes');
      },
    },
    {
      id: 'modulos',
      icon: 'apps',
      label: 'Mis Módulos',
      active: Boolean(openModuleKey) || activeTab === 'modulos',
      onClick: () => {
        setOpenModuleKey(null);
        setActiveTab('modulos');
      },
    },
  ];

  if (openModuleKey) {
    return (
      <MobileErpWorkspace
        clientId={clientId}
        clientData={clientData}
        activeUserName={activeUserName}
        activeModule={openModuleKey}
        permittedModules={permittedErpModules}
        onSelectModule={handleOpenModule}
        onBack={() => setOpenModuleKey(null)}
        onLogout={onLogout}
        stableDockItems={stableDockItems}
        backLabel="Mis Módulos"
      />
    );
  }

  return (
    <FieldOpsShell
      userName={activeUserName}
      userSubtitle={`${activeUserRole} · ${clientData?.name || 'Local'}`}
      onLogout={onLogout}
      dockItems={stableDockItems}
    >
      {banner && (
        <div
          className={`p-3 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 ${
            banner.type === 'success'
              ? 'bg-[#ECFDF3] border-[#A6F4C5] text-[#067647]'
              : 'bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-extrabold bg-transparent border-0 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* TAB 1: MI TURNO */}
      {activeTab === 'turno' && (
        <div className="space-y-3.5">
          {isWaiter && onGoToWaiterView && (
            <button
              type="button"
              onClick={onGoToWaiterView}
              className="w-full py-3.5 px-4 rounded-2xl bg-[#121417] text-white text-xs font-extrabold flex items-center justify-between border-0 cursor-pointer shadow-sm"
            >
              <span>🍽️ Ir al Comandero de Salón / Mesas</span>
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </button>
          )}
          {isDelivery && onGoToDeliveryView && (
            <button
              type="button"
              onClick={onGoToDeliveryView}
              className="w-full py-3.5 px-4 rounded-2xl bg-[#121417] text-white text-xs font-extrabold flex items-center justify-between border-0 cursor-pointer shadow-sm"
            >
              <span>🛵 Ir a Mi Ruta de Entregas</span>
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </button>
          )}

          <div className="bg-white border border-[#E2DFD7] rounded-2xl p-5 text-center space-y-3 shadow-xs">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F2F1ED] border border-[#E2DFD7] text-xs font-bold">
              <span
                className={`w-2 h-2 rounded-full ${
                  shiftState === 'working'
                    ? 'bg-[#15803D]'
                    : shiftState === 'lunch'
                    ? 'bg-amber-500'
                    : 'bg-[#9CA3AF]'
                }`}
              />
              <span
                className={
                  shiftState === 'working'
                    ? 'text-[#15803D]'
                    : shiftState === 'lunch'
                    ? 'text-amber-700'
                    : 'text-[#5F5C55]'
                }
              >
                {shiftState === 'working'
                  ? 'En Jornada Laboral'
                  : shiftState === 'lunch'
                  ? 'En Pausa de Almuerzo'
                  : 'Fuera de Turno'}
              </span>
            </div>

            <div className="font-mono text-4xl font-extrabold text-[#121417] tabular-nums">
              <ShiftClockLabel
                shiftStatus={shiftState}
                shiftStartTs={shiftStartTs}
                idleLabel={initialShiftTimer || '--:--:--'}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {shiftState === 'working' ? (
                <>
                  <button
                    type="button"
                    disabled={savingShift}
                    onClick={() => handleToggleShift('lunch-start')}
                    className="py-3 rounded-xl bg-[#F2F1ED] border border-[#E2DFD7] text-[#121417] font-bold text-xs cursor-pointer"
                  >
                    🍽️ Almuerzo
                  </button>
                  <button
                    type="button"
                    disabled={savingShift}
                    onClick={() => handleToggleShift('clock-out')}
                    className="py-3 rounded-xl bg-[#D9381E] text-white font-bold text-xs border-0 cursor-pointer"
                  >
                    Salir Turno
                  </button>
                </>
              ) : shiftState === 'lunch' ? (
                <button
                  type="button"
                  disabled={savingShift}
                  onClick={() => handleToggleShift('lunch-end')}
                  className="col-span-2 py-3.5 rounded-xl bg-[#15803D] text-white font-extrabold text-xs uppercase border-0 cursor-pointer"
                >
                  ▶ Regresar de Almuerzo
                </button>
              ) : (
                <button
                  type="button"
                  disabled={savingShift}
                  onClick={() => handleToggleShift('clock-in')}
                  className="col-span-2 py-3.5 rounded-xl bg-[#15803D] text-white font-extrabold text-xs uppercase border-0 cursor-pointer"
                >
                  ▶ Iniciar Mi Turno
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => openHrModal('adelanto')}
              className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 text-left cursor-pointer"
            >
              <span className="material-symbols-outlined text-[#15803D] text-[22px]">payments</span>
              <strong className="text-xs font-extrabold text-[#121417] block mt-1">Pedir Adelanto</strong>
            </button>
            <button
              type="button"
              onClick={() => openHrModal('permiso')}
              className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 text-left cursor-pointer"
            >
              <span className="material-symbols-outlined text-[#D97706] text-[22px]">event_available</span>
              <strong className="text-xs font-extrabold text-[#121417] block mt-1">Permiso / EPS</strong>
            </button>
          </div>

          <MobileMySalesCard clientId={clientId} employeeId={employeeId} />
        </div>
      )}

      {/* TAB 2: TAREAS DEL DÍA */}
      {activeTab === 'tareas' && (
        <div className="space-y-2.5">
          {loadingTasks ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              Cargando tus tareas...
            </div>
          ) : tasks.length === 0 ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              No tienes tareas asignadas para hoy.
            </div>
          ) : (
            tasks.map((t) => {
              const done = t.status === 'completed';
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleToggleTaskStatus(t)}
                  className="w-full text-left bg-white border border-[#E2DFD7] rounded-2xl p-3.5 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`material-symbols-outlined text-[22px] shrink-0 ${
                        done ? 'text-[#15803D]' : 'text-[#D9381E]'
                      }`}
                    >
                      {done ? 'check_circle' : 'radio_button_unchecked'}
                    </span>
                    <div className="min-w-0">
                      <strong
                        className={`text-xs font-extrabold block truncate ${
                          done ? 'line-through text-[#5F5C55]' : 'text-[#121417]'
                        }`}
                      >
                        {t.title}
                      </strong>
                      {t.description && (
                        <span className="text-[11px] text-[#5F5C55] block truncate">
                          {t.description}
                        </span>
                      )}
                    </div>
                  </div>
                  {t.priority === 'high' && !done && (
                    <span className="mobile-soft-amber px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0">
                      Alta
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: SOLICITUDES RRHH */}
      {activeTab === 'solicitudes' && (
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { key: 'adelanto' as HrActionType, t: 'Pedir Adelanto', s: 'Anticipo quincena', c: 'text-[#15803D]', i: 'payments' },
            { key: 'permiso' as HrActionType, t: 'Solicitar Permiso', s: 'Médico o personal', c: 'text-[#D97706]', i: 'event_available' },
            { key: 'incapacidad' as HrActionType, t: 'Incapacidad', s: 'Subir foto EPS', c: 'text-[#D9381E]', i: 'medical_information' },
            { key: 'carta_laboral' as HrActionType, t: 'Carta Laboral', s: 'Certificado al instante', c: 'text-[#121417]', i: 'description' },
          ].map((x) => (
            <button
              key={x.key}
              type="button"
              onClick={() => openHrModal(x.key)}
              className="bg-white border border-[#E2DFD7] rounded-2xl p-4 text-left cursor-pointer"
            >
              <span className={`material-symbols-outlined ${x.c} text-[24px]`}>{x.i}</span>
              <strong className="text-xs font-extrabold text-[#121417] block mt-1.5">{x.t}</strong>
              <span className="text-[10.5px] text-[#5F5C55] block">{x.s}</span>
            </button>
          ))}
        </div>
      )}

      {/* TAB 4: MIS MÓDULOS ERP AUTORIZADOS */}
      {activeTab === 'modulos' && (
        <div className="space-y-3">
          {permittedErpModules.length === 0 ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              Tu perfil actualmente tiene habilitado el portal de Turno y Solicitudes.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {permittedErpModules.map((mod) => (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => handleOpenModule(mod.key)}
                  className="bg-white border border-[#E2DFD7] rounded-2xl p-3 text-left flex items-start gap-2.5 shadow-xs cursor-pointer"
                >
                  <div
                    className={`w-9 h-9 rounded-xl ${mod.accentBg} flex items-center justify-center shrink-0`}
                  >
                    <span className="material-symbols-outlined text-[19px]">{mod.icon}</span>
                  </div>
                  <div className="min-w-0">
                    <strong className="text-xs font-extrabold text-[#121417] block leading-tight">
                      {mod.label}
                    </strong>
                    <span className="text-[10px] text-[#5F5C55] block mt-0.5 leading-snug">
                      {mod.description}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <EmployeeHrActionsModal
        isOpen={isHrModalOpen}
        onClose={() => setIsHrModalOpen(false)}
        clientId={clientId}
        employeeId={employeeId}
        initialAction={hrInitialAction}
        onSuccess={(msg) => setBanner({ type: 'success', text: msg })}
      />
    </FieldOpsShell>
  );
};
