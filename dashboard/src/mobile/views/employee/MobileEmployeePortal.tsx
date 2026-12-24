import React, { useState, useEffect } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { EmployeeHrActionsModal } from '../../components/EmployeeHrActionsModal';
import type { HrActionType } from '../../components/EmployeeHrActionsModal';
import { FieldOpsShell } from '../../components/FieldOpsShell';
import type { FieldOpsDockItem } from '../../components/FieldOpsShell';
import type { MobileErpModuleDefinition, MobileErpModuleKey } from '../../utils/mobileErpModules';
import { ShiftClockLabel } from '../../../components/ShiftClockLabel';
import { FrantBotMascot } from '../../../modulos/orquestadorModoRecorrido';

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
  onOpenErpModule,
}) => {
  const [shiftState, setShiftState] = useState(initialShiftStatus || 'off');
  const [shiftStartTs, setShiftStartTs] = useState<number | null>(initialShiftStartTs);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [savingShift, setSavingShift] = useState(false);

  // Modal de RRHH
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
      const res = await fetch(`/api/clients/${clientId}/employees/${employeeId}/shifts/${action}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        if (action === 'clock-in' || action === 'lunch-end') {
          setShiftState('working');
          if (!shiftStartTs || action === 'clock-in') {
            setShiftStartTs(Date.now());
          }
        } else if (action === 'lunch-start') {
          setShiftState('lunch');
        } else {
          setShiftState('off');
          setShiftStartTs(null);
        }
      }
    } catch (e) {
      console.error('Error modifying shift:', e);
    } finally {
      setSavingShift(false);
    }
  };

  const handleToggleTaskStatus = async (task: TaskItem) => {
    try {
      const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
      const res = await fetch(`/api/clients/${clientId}/employees/${employeeId}/tasks/${task.id}/updates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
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

  const pendingTasksCount = tasks.filter((t) => t.status !== 'completed').length;
  const canOpenErp = Boolean(onOpenErpModule && permittedErpModules.length > 0);
  const billingMod = permittedErpModules.find((m) => m.key === 'facturacion');
  const stockMod = permittedErpModules.find((m) => m.key === 'inventario');

  // Dock inferior contextual por rol (Turno + módulos ERP permitidos + Trámites)
  const dockItems: FieldOpsDockItem[] = [
    {
      id: 'turno',
      icon: 'schedule',
      label: 'Mi Turno',
      active: true,
      onClick: () => {},
    },
    ...(canOpenErp && billingMod
      ? [
          {
            id: 'erp_billing',
            icon: billingMod.icon,
            label: billingMod.shortLabel,
            active: false,
            onClick: () => onOpenErpModule?.(billingMod.key),
          },
        ]
      : []),
    ...(canOpenErp && stockMod
      ? [
          {
            id: 'erp_stock',
            icon: stockMod.icon,
            label: stockMod.shortLabel,
            active: false,
            onClick: () => onOpenErpModule?.(stockMod.key),
          },
        ]
      : []),
    ...(isWaiter && onGoToWaiterView
      ? [
          {
            id: 'mesas',
            icon: 'table_restaurant',
            label: 'Mesas',
            active: false,
            onClick: onGoToWaiterView,
          },
        ]
      : []),
    ...(isDelivery && onGoToDeliveryView
      ? [
          {
            id: 'entregas',
            icon: 'two_wheeler',
            label: 'Entregas',
            active: false,
            onClick: onGoToDeliveryView,
          },
        ]
      : []),
    {
      id: 'tramites',
      icon: 'description',
      label: 'Trámites',
      active: false,
      onClick: () => openHrModal('adelanto'),
    },
  ];

  return (
    <FieldOpsShell
      userName={activeUserName}
      userSubtitle={`${activeUserRole} • ${clientData?.name || 'Local'}`}
      onLogout={onLogout}
      dockItems={dockItems}
    >
      {/* 1. Acceso Rápido Operativo (Mesero o Domiciliario) */}
      {isWaiter && onGoToWaiterView && (
        <button
          type="button"
          onClick={onGoToWaiterView}
          className="w-full p-4 rounded-2xl bg-[#D9381E] hover:bg-[#B82E17] text-white border-0 shadow-md flex items-center justify-between cursor-pointer transition text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]">table_restaurant</span>
            </div>
            <div>
              <span className="font-extrabold text-xs uppercase tracking-wider block">
                Ir al Comandero de Mesas
              </span>
              <span className="text-[11px] text-white/85 block mt-0.5">
                Ver mesas, pedidos QR y alertas de cocina
              </span>
            </div>
          </div>
          <span className="material-symbols-outlined text-[22px]">arrow_forward</span>
        </button>
      )}

      {isDelivery && onGoToDeliveryView && (
        <button
          type="button"
          onClick={onGoToDeliveryView}
          className="w-full p-4 rounded-2xl bg-[#15803D] hover:bg-[#116932] text-white border-0 shadow-md flex items-center justify-between cursor-pointer transition text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]">two_wheeler</span>
            </div>
            <div>
              <span className="font-extrabold text-xs uppercase tracking-wider block">
                Mis Entregas del Día
              </span>
              <span className="text-[11px] text-white/85 block mt-0.5">
                Ruta por cercanía, Google Maps y cobros
              </span>
            </div>
          </div>
          <span className="material-symbols-outlined text-[22px]">arrow_forward</span>
        </button>
      )}

      {/* 1.5 Operación & Módulos ERP habilitados para este colaborador */}
      {canOpenErp && (
        <section>
          <div className="flex items-center justify-between mb-2 px-0.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B7280]">
              Módulos ERP Habilitados ({permittedErpModules.length})
            </span>
            <span className="text-[10px] font-bold text-[#D9381E]">Operar en móvil</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {permittedErpModules.map((mod) => {
              const isPrimaryBilling = mod.key === 'facturacion';
              return (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => onOpenErpModule?.(mod.key)}
                  className={`rounded-2xl p-3 text-left cursor-pointer transition shadow-xs flex items-center gap-2.5 border ${
                    isPrimaryBilling
                      ? 'col-span-2 bg-[#121417] text-white border-[#121417] hover:bg-[#1E2228]'
                      : 'bg-white text-[#121417] border-[1.5px] border-[#E3E1DA] hover:border-[#121417]'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isPrimaryBilling ? 'bg-[#D9381E] text-white' : `${mod.accentBg} ${mod.accentColor}`
                    }`}
                  >
                    {mod.key === 'modo_guia' ? (
                      <FrantBotMascot size={26} animateFloat={false} />
                    ) : (
                      <span className="material-symbols-outlined text-[19px]">{mod.icon}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <strong className={`text-xs font-extrabold block truncate ${isPrimaryBilling ? 'text-white' : 'text-[#121417]'}`}>
                      {mod.label}
                    </strong>
                    <span className={`text-[10px] block truncate ${isPrimaryBilling ? 'text-white/75' : 'text-[#6B7280]'}`}>
                      {mod.description}
                    </span>
                  </div>
                  <span className={`material-symbols-outlined text-[18px] shrink-0 ${isPrimaryBilling ? 'text-white/80' : 'text-[#9CA3AF]'}`}>
                    arrow_forward
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Tarjeta Principal: Control de Turno (Reloj Smart) */}
      <section className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-5 shadow-xs text-center">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold mb-2 bg-[#F7F6F2] border border-[#E7E5DE]">
          <span
            className={`w-2 h-2 rounded-full ${
              shiftState === 'working'
                ? 'bg-[#15803D]'
                : shiftState === 'lunch'
                  ? 'bg-[#D97706]'
                  : 'bg-[#9CA3AF]'
            }`}
          />
          <span
            className={
              shiftState === 'working'
                ? 'text-[#15803D]'
                : shiftState === 'lunch'
                  ? 'text-[#B45309]'
                  : 'text-[#6B7280]'
            }
          >
            {shiftState === 'working'
              ? 'En Jornada Laboral'
              : shiftState === 'lunch'
                ? 'En Pausa de Almuerzo'
                : 'Fuera de Turno'}
          </span>
        </div>

        <div className="font-mono text-4xl font-extrabold tracking-tight text-[#121417] my-1">
          {shiftState === 'working' && shiftStartTs ? (
            <ShiftClockLabel shiftStatus={shiftState} shiftStartTs={shiftStartTs} idleLabel="--:--:--" />
          ) : (
            <span>{shiftState === 'working' ? (initialShiftTimer || 'En curso') : '--:--:--'}</span>
          )}
        </div>
        <p className="text-[11px] text-[#6B7280] mb-4">
          {shiftState === 'working'
            ? 'Jornada en curso registrada en el sistema'
            : 'Marca tu entrada al iniciar tu turno laboral'}
        </p>

        <div className="grid grid-cols-2 gap-2.5">
          {shiftState !== 'working' ? (
            <button
              type="button"
              disabled={savingShift}
              onClick={() => handleToggleShift(shiftState === 'lunch' ? 'lunch-end' : 'clock-in')}
              className="col-span-2 w-full py-3.5 rounded-xl bg-[#15803D] hover:bg-[#116932] text-white font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 border-0 cursor-pointer transition shadow-sm disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]">play_arrow</span>
              {shiftState === 'lunch' ? 'Reanudar Turno' : 'Iniciar Mi Turno'}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={savingShift}
                onClick={() => handleToggleShift('lunch-start')}
                className="w-full py-3 rounded-xl bg-[#ECEAE3] hover:bg-[#E2DFD7] text-[#121417] font-bold text-xs flex items-center justify-center gap-1.5 border-0 cursor-pointer transition"
              >
                <span className="material-symbols-outlined text-[17px]">restaurant</span>
                Almuerzo
              </button>
              <button
                type="button"
                disabled={savingShift}
                onClick={() => handleToggleShift('clock-out')}
                className="w-full py-3 rounded-xl bg-[#D9381E] hover:bg-[#B82E17] text-white font-bold text-xs flex items-center justify-center gap-1.5 border-0 cursor-pointer transition"
              >
                <span className="material-symbols-outlined text-[17px]">logout</span>
                Salir Turno
              </button>
            </>
          )}
        </div>
      </section>

      {/* 3. Mis Tareas Programadas */}
      <section>
        <div className="flex items-center justify-between mb-2 px-0.5">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B7280]">
            Mis Tareas de Hoy ({pendingTasksCount})
          </span>
          <button
            type="button"
            onClick={fetchTasks}
            className="text-[11px] font-bold text-[#D9381E] bg-transparent border-0 cursor-pointer"
          >
            Actualizar
          </button>
        </div>

        <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-3.5 shadow-xs">
          {loadingTasks ? (
            <p className="text-xs text-[#6B7280] text-center py-4">Cargando tareas...</p>
          ) : tasks.length === 0 ? (
            <div className="text-center py-4 space-y-1">
              <span className="material-symbols-outlined text-3xl text-[#15803D]/50">task_alt</span>
              <p className="text-xs font-bold text-[#121417]">Sin tareas pendientes hoy</p>
              <p className="text-[11px] text-[#6B7280]">Cuando te asignen tareas aparecerán aquí.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#ECEAE3]">
              {tasks.map((task) => {
                const done = task.status === 'completed';
                return (
                  <div
                    key={task.id}
                    onClick={() => handleToggleTaskStatus(task)}
                    className="py-2.5 flex items-center justify-between gap-2.5 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`material-symbols-outlined text-[20px] shrink-0 ${
                          done ? 'text-[#15803D]' : 'text-[#D9381E]'
                        }`}
                      >
                        {done ? 'check_circle' : 'radio_button_unchecked'}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-bold truncate ${
                            done ? 'line-through text-[#9CA3AF]' : 'text-[#121417]'
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.description && (
                          <p className="text-[11px] text-[#6B7280] truncate">{task.description}</p>
                        )}
                      </div>
                    </div>
                    {task.priority === 'high' && !done && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-bold shrink-0">
                        Alta
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 4. Autoservicio RRHH (Para TODOS los empleados) */}
      <section>
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B7280] block mb-2 px-0.5">
          Autoservicio & Solicitudes RRHH
        </span>
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { action: 'adelanto' as HrActionType, icon: 'payments', color: 'text-[#15803D]', title: 'Pedir Adelanto', desc: 'Anticipo quincena' },
            { action: 'permiso' as HrActionType, icon: 'event_available', color: 'text-[#D97706]', title: 'Solicitar Permiso', desc: 'Médico o personal' },
            { action: 'incapacidad' as HrActionType, icon: 'medical_information', color: 'text-[#D9381E]', title: 'Incapacidad', desc: 'Subir foto EPS' },
            { action: 'carta_laboral' as HrActionType, icon: 'description', color: 'text-[#121417]', title: 'Carta Laboral', desc: 'PDF al instante' },
          ].map((card) => (
            <button
              key={card.action}
              type="button"
              onClick={() => openHrModal(card.action)}
              className="bg-white border-[1.5px] border-[#E3E1DA] hover:border-[#121417] rounded-2xl p-3.5 text-left cursor-pointer transition shadow-xs flex flex-col gap-1"
            >
              <span className={`material-symbols-outlined text-[22px] ${card.color}`}>
                {card.icon}
              </span>
              <span className="text-xs font-extrabold text-[#121417]">{card.title}</span>
              <span className="text-[10.5px] text-[#6B7280]">{card.desc}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Modal de Trámites RRHH */}
      <EmployeeHrActionsModal
        clientId={clientId}
        employeeId={employeeId}
        isOpen={isHrModalOpen}
        initialAction={hrInitialAction}
        onClose={() => setIsHrModalOpen(false)}
        onSuccess={(msg) => alert(msg)}
      />
    </FieldOpsShell>
  );
};
