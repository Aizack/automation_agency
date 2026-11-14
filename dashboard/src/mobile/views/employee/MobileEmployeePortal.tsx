import React, { useState, useEffect } from 'react';
import { Card, Badge } from '@astryxdesign/core';
import { authFetch as fetch } from '../../../utils/api';
import { EmployeeHrActionsModal } from '../../components/EmployeeHrActionsModal';
import type { HrActionType } from '../../components/EmployeeHrActionsModal';

interface MobileEmployeePortalProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  activeUserRole: string;
  shiftStatus: string;
  shiftTimer: string;
  onLogout: () => void;
  onGoToWaiterView?: () => void;
  isWaiter?: boolean;
  onGoToDeliveryView?: () => void;
  isDelivery?: boolean;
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
  onLogout,
  onGoToWaiterView,
  isWaiter = false,
  onGoToDeliveryView,
  isDelivery = false
}) => {
  const [shiftState, setShiftState] = useState(initialShiftStatus || 'working');
  const [shiftTime] = useState(initialShiftTimer || '00:00:00');
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);

  // Modal de RRHH
  const [isHrModalOpen, setIsHrModalOpen] = useState(false);
  const [hrInitialAction, setHrInitialAction] = useState<HrActionType>('adelanto');

  const employeeId = localStorage.getItem('employee_id') || localStorage.getItem('user_id') || '';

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
    try {
      if (!employeeId) return;
      const res = await fetch(`/api/clients/${clientId}/employees/${employeeId}/shifts/${action}`, {
        method: 'POST'
      });
      const data = await res.json();
      if (data.success) {
        if (action === 'clock-in' || action === 'lunch-end') setShiftState('working');
        else if (action === 'lunch-start') setShiftState('lunch');
        else setShiftState('off');
      }
    } catch (e) {
      console.error('Error modifying shift:', e);
    }
  };

  const handleToggleTaskStatus = async (task: TaskItem) => {
    try {
      const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
      const res = await fetch(`/api/clients/${clientId}/employees/${employeeId}/tasks/${task.id}/updates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (data.success) {
        setTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: nextStatus } : t));
      }
    } catch (e) {
      console.error('Error updating task:', e);
    }
  };

  const openHrModal = (action: HrActionType) => {
    setHrInitialAction(action);
    setIsHrModalOpen(true);
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#FAF8F5] text-[#161616] font-sans pb-24 select-none">
      {/* 1. Header Empleado */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5] border-b border-[#E2DFD7] px-4 py-3 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-[#161616] text-[#FAF8F5] flex items-center justify-center font-bold text-sm font-serif">
            {activeUserName.charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className="text-xs font-bold text-[#161616] leading-tight">{activeUserName}</h1>
            <span className="text-[10px] text-[#D9381E] font-bold uppercase tracking-wider block">
              {activeUserRole} • {clientData?.name || 'Local'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="px-2.5 py-1 text-[10px] font-bold uppercase border border-[#E2DFD7] hover:border-[#161616] text-[#6B6862] cursor-pointer"
        >
          Cerrar Sesión
        </button>
      </header>

      {/* 2. SI ES MESERO: Botón / Banner Destacado para ir a sus Mesas en Salón */}
      {isWaiter && onGoToWaiterView && (
        <section className="px-3 pt-3">
          <div
            onClick={onGoToWaiterView}
            className="p-3.5 bg-[#D9381E] text-white border border-[#B82E17] shadow-sm flex items-center justify-between cursor-pointer hover:bg-[#B82E17] transition"
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">🛎️</span>
              <div>
                <span className="font-bold text-xs uppercase tracking-wider block">
                  Comandero de Mesas en Salón
                </span>
                <span className="text-[11px] text-white/85 block">
                  Ver comandas activas, pedidos de clientes y cocina
                </span>
              </div>
            </div>
            <span className="text-base font-bold">→</span>
          </div>
        </section>
      )}

      {/* 2B. SI ES DOMICILIARIO: Botón / Banner Destacado para ir a su Ruta de Entregas */}
      {isDelivery && onGoToDeliveryView && (
        <section className="px-3 pt-3">
          <div
            onClick={onGoToDeliveryView}
            className="p-3.5 bg-[#137333] text-white border border-[#0F5C29] shadow-sm flex items-center justify-between cursor-pointer hover:bg-[#0F5C29] transition"
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">🛵</span>
              <div>
                <span className="font-bold text-xs uppercase tracking-wider block">
                  Mis Entregas del Día (Ruta de Domicilios)
                </span>
                <span className="text-[11px] text-white/85 block">
                  Ver ruta por cercanía, mapas de Google y WhatsApp
                </span>
              </div>
            </div>
            <span className="text-base font-bold">→</span>
          </div>
        </section>
      )}

      {/* 3. Marcar Turno & Jornada Hero */}
      <section className="p-3">
        <Card padding={3}>
          <div className="flex justify-between items-center mb-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#D9381E] text-lg">schedule</span>
              <span className="text-xs font-bold uppercase text-[#161616]">Control de Turno</span>
            </div>
            <Badge
              variant={shiftState === 'working' ? 'green' : shiftState === 'lunch' ? 'yellow' : 'neutral'}
              label={shiftState === 'working' ? 'En Jornada' : shiftState === 'lunch' ? 'En Almuerzo' : 'Fuera de Turno'}
            />
          </div>

          <div className="text-center py-2 bg-[#FAF8F5] border border-[#E2DFD7] mb-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B6862] block">
              Tiempo Registrado Hoy
            </span>
            <span className="text-2xl font-mono font-bold text-[#161616]">
              {shiftState === 'working' ? shiftTime : '--:--:--'}
            </span>
          </div>

          {/* Botones de acción del turno */}
          <div className="grid grid-cols-2 gap-2">
            {shiftState !== 'working' ? (
              <button
                type="button"
                onClick={() => handleToggleShift('clock-in')}
                className="w-full bg-[#137333] hover:bg-[#0f5c29] text-white py-2 text-xs font-bold uppercase col-span-2 cursor-pointer transition"
              >
                ▶️ Iniciar Mi Turno
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleToggleShift('lunch-start')}
                  className="w-full border border-[#161616] text-[#161616] py-2 text-xs font-bold uppercase hover:bg-white cursor-pointer transition"
                >
                  🥪 Pausa Almuerzo
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleShift('clock-out')}
                  className="w-full bg-[#D9381E] hover:bg-[#b02c17] text-white py-2 text-xs font-bold uppercase cursor-pointer transition"
                >
                  ⏹️ Finalizar Turno
                </button>
              </>
            )}
          </div>
        </Card>
      </section>

      {/* 4. Tareas Programadas del Turno */}
      <section className="px-3 mb-3">
        <Card padding={3}>
          <div className="flex justify-between items-center mb-2 pb-2 border-b border-[#E2DFD7]">
            <span className="text-xs font-bold uppercase tracking-wider text-[#161616]">
              📋 Mis Tareas Programadas ({tasks.filter(t => t.status !== 'completed').length} pendientes)
            </span>
            <button
              type="button"
              onClick={fetchTasks}
              className="text-[10px] font-bold text-[#D9381E] hover:underline cursor-pointer"
            >
              Actualizar
            </button>
          </div>

          {loadingTasks ? (
            <div className="text-center py-3 text-xs text-[#6B6862]">Cargando tareas...</div>
          ) : tasks.length === 0 ? (
            <div className="text-center py-3 text-xs text-[#6B6862]">
              No tienes tareas asignadas para el turno de hoy.
            </div>
          ) : (
            <div className="space-y-2">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  onClick={() => handleToggleTaskStatus(task)}
                  className={`p-2.5 border flex items-center justify-between cursor-pointer transition ${
                    task.status === 'completed'
                      ? 'bg-[#FAF8F5] border-[#E2DFD7] opacity-60'
                      : 'bg-white border-[#161616] shadow-xs'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={task.status === 'completed'}
                      onChange={() => {}}
                      className="cursor-pointer"
                    />
                    <div>
                      <span className={`text-xs font-bold block ${task.status === 'completed' ? 'line-through text-[#6B6862]' : 'text-[#161616]'}`}>
                        {task.title}
                      </span>
                      {task.description && (
                        <span className="text-[10px] text-[#6B6862] block">{task.description}</span>
                      )}
                    </div>
                  </div>
                  {task.due_time && (
                    <span className="text-[10px] font-mono text-[#6B6862]">{task.due_time}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>

      {/* 5. Solicitudes y Trámites de RRHH (Portal del Colaborador) */}
      <section className="px-3 flex-1">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#6B6862] mb-2">
          Gestión de Personal & Solicitudes
        </h2>

        <div className="grid grid-cols-2 gap-2">
          {/* Card 1: Pedir Adelanto */}
          <div
            onClick={() => openHrModal('adelanto')}
            className="p-3 bg-white border border-[#E2DFD7] hover:border-[#161616] cursor-pointer transition flex flex-col justify-between shadow-xs"
          >
            <div>
              <span className="text-xl block mb-1">💰</span>
              <span className="font-bold text-xs text-[#161616] block">Pedir Adelanto</span>
              <span className="text-[10px] text-[#6B6862] block mt-0.5">
                Anticipo de sueldo devengado
              </span>
            </div>
            <span className="text-[10px] font-bold text-[#D9381E] mt-2 block">
              Solicitar →
            </span>
          </div>

          {/* Card 2: Solicitar Permiso */}
          <div
            onClick={() => openHrModal('permiso')}
            className="p-3 bg-white border border-[#E2DFD7] hover:border-[#161616] cursor-pointer transition flex flex-col justify-between shadow-xs"
          >
            <div>
              <span className="text-xl block mb-1">📅</span>
              <span className="font-bold text-xs text-[#161616] block">Solicitar Permiso</span>
              <span className="text-[10px] text-[#6B6862] block mt-0.5">
                Médico, personal o estudio
              </span>
            </div>
            <span className="text-[10px] font-bold text-[#D9381E] mt-2 block">
              Solicitar →
            </span>
          </div>

          {/* Card 3: Subir Incapacidad */}
          <div
            onClick={() => openHrModal('incapacidad')}
            className="p-3 bg-white border border-[#E2DFD7] hover:border-[#161616] cursor-pointer transition flex flex-col justify-between shadow-xs"
          >
            <div>
              <span className="text-xl block mb-1">📄</span>
              <span className="font-bold text-xs text-[#161616] block">Subir Incapacidad</span>
              <span className="text-[10px] text-[#6B6862] block mt-0.5">
                Foto o PDF de certificado EPS
              </span>
            </div>
            <span className="text-[10px] font-bold text-[#D9381E] mt-2 block">
              Adjuntar →
            </span>
          </div>

          {/* Card 4: Pedir Carta Laboral */}
          <div
            onClick={() => openHrModal('carta_laboral')}
            className="p-3 bg-white border border-[#E2DFD7] hover:border-[#161616] cursor-pointer transition flex flex-col justify-between shadow-xs"
          >
            <div>
              <span className="text-xl block mb-1">📑</span>
              <span className="font-bold text-xs text-[#161616] block">Carta Laboral</span>
              <span className="text-[10px] text-[#6B6862] block mt-0.5">
                Certificado oficial al instante
              </span>
            </div>
            <span className="text-[10px] font-bold text-[#D9381E] mt-2 block">
              Generar →
            </span>
          </div>
        </div>

        {/* Card 5: Ver Historial */}
        <div
          onClick={() => openHrModal('historial')}
          className="mt-2 p-3 bg-white border border-[#E2DFD7] hover:border-[#161616] cursor-pointer transition flex justify-between items-center shadow-xs"
        >
          <div className="flex items-center gap-2">
            <span className="text-base">📋</span>
            <span className="text-xs font-bold text-[#161616]">Ver Historial y Estado de Mis Trámites</span>
          </div>
          <span className="text-xs text-[#6B6862]">→</span>
        </div>
      </section>

      {/* Barra de Navegación Inferior si es Mesero */}
      {isWaiter && onGoToWaiterView && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#E2DFD7] p-2 flex justify-around items-center z-30">
          <button
            type="button"
            className="flex-1 py-1.5 text-center text-xs font-bold text-[#D9381E] cursor-default"
          >
            👤 Mi Turno & Trámites
          </button>
          <div className="w-[1px] h-6 bg-[#E2DFD7]" />
          <button
            type="button"
            onClick={onGoToWaiterView}
            className="flex-1 py-1.5 text-center text-xs font-bold text-[#6B6862] hover:text-[#161616] cursor-pointer"
          >
            🛎️ Mis Mesas
          </button>
        </div>
      )}

      {/* Barra de Navegación Inferior si es Domiciliario */}
      {isDelivery && onGoToDeliveryView && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#E2DFD7] p-2 flex justify-around items-center z-30">
          <button
            type="button"
            className="flex-1 py-1.5 text-center text-xs font-bold text-[#137333] cursor-default"
          >
            👤 Mi Turno & Trámites
          </button>
          <div className="w-[1px] h-6 bg-[#E2DFD7]" />
          <button
            type="button"
            onClick={onGoToDeliveryView}
            className="flex-1 py-1.5 text-center text-xs font-bold text-[#6B6862] hover:text-[#161616] cursor-pointer"
          >
            🛵 Mis Entregas
          </button>
        </div>
      )}

      {/* Modal de Trámites RRHH */}
      <EmployeeHrActionsModal
        clientId={clientId}
        employeeId={employeeId}
        isOpen={isHrModalOpen}
        initialAction={hrInitialAction}
        onClose={() => setIsHrModalOpen(false)}
        onSuccess={(msg) => alert(msg)}
      />
    </div>
  );
};
