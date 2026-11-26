import React, { useState } from 'react';
import { MobileWaiterView } from '../views/waiter/MobileWaiterView';
import { MobileEmployeePortal } from '../views/employee/MobileEmployeePortal';
import { MobileDeliveryView } from '../views/delivery/MobileDeliveryView';
import { MobileAdminView } from '../views/admin/MobileAdminView';

export interface MobileRoleRouterProps {
  clientId: string;
  clientData: any;
  activeTab: string;
  setActiveTab: (tab: any) => void;
  activeUserName: string;
  activeUserRole: string;
  shiftStatus: string;
  shiftTimer: string;
  onBack?: () => void;
  hasPermission: (permKey: string) => boolean;
  onLogout: () => void;
  onConnectWhatsApp?: () => void;
}

export const MobileRoleRouter: React.FC<MobileRoleRouterProps> = (props) => {
  const {
    clientId,
    clientData,
    activeUserName,
    activeUserRole,
    shiftStatus,
    shiftTimer,
    onLogout,
    onBack
  } = props;

  // Detección estricta de sesión de empleado operativo
  const storedEmpName = (
    localStorage.getItem('session_name') ||
    localStorage.getItem('emp_name') ||
    localStorage.getItem('employee_name') ||
    activeUserName ||
    ''
  ).trim();

  const storedEmpRole = (
    localStorage.getItem('employee_role') ||
    localStorage.getItem('emp_role') ||
    ''
  ).toLowerCase().trim();

  const isNamedWaiter = storedEmpName.toLowerCase().includes('mesero') || activeUserName.toLowerCase().includes('mesero');
  const isNamedDelivery = storedEmpName.toLowerCase().includes('domiciliario') || 
                          activeUserName.toLowerCase().includes('domiciliario') ||
                          storedEmpName.toLowerCase().includes('delivery') ||
                          activeUserName.toLowerCase().includes('delivery') ||
                          storedEmpName.toLowerCase().includes('repartidor') ||
                          activeUserName.toLowerCase().includes('repartidor');

  const isEmployeeSession = 
    localStorage.getItem('is_employee_session') === 'true' ||
    Boolean(localStorage.getItem('employee_id')) ||
    Boolean(localStorage.getItem('emp_id')) ||
    isNamedWaiter ||
    isNamedDelivery ||
    ['waiter', 'mesero', 'delivery', 'domiciliario', 'repartidor', 'rider', 'mensajero', 'driver', 'cocinero', 'kitchen', 'cajero', 'operario'].includes(storedEmpRole);

  // Rol efectivo
  const effectiveRole = isEmployeeSession
    ? (storedEmpRole || (isNamedWaiter ? 'mesero' : isNamedDelivery ? 'delivery' : 'empleado'))
    : (localStorage.getItem('session_role') || activeUserRole || 'client').toLowerCase().trim();

  // Estado para alternar entre el portal de turno y la vista operativa (mesas para mesero / entregas para domiciliario)
  // La primera vista por defecto SIEMPRE es el portal de empleado para marcar turno
  const [employeeSubView, setEmployeeSubView] = useState<'turno' | 'mesas' | 'entregas'>('turno');

  // Estado de simulación para pruebas en caliente (solo administradores)
  const [overrideRole, setOverrideRole] = useState<string | null>(null);

  const handleSwitchOverrideRole = (r: string) => {
    setOverrideRole(r);
    if (['mesero', 'waiter'].includes(r)) setEmployeeSubView('mesas');
    else if (['domiciliario', 'delivery', 'repartidor'].includes(r)) setEmployeeSubView('entregas');
    else setEmployeeSubView('turno');
  };

  const activeRole = overrideRole || effectiveRole;

  const isWaiter = ['mesero', 'waiter', 'capitan_meseros'].includes(activeRole) || (isEmployeeSession && isNamedWaiter && !isNamedDelivery);
  const isDelivery = ['delivery', 'domiciliario', 'repartidor', 'rider', 'mensajero', 'driver'].includes(activeRole) || (isEmployeeSession && isNamedDelivery);
  const isGeneralEmployee = ['cocinero', 'kitchen', 'cajero', 'operario', 'vendedor_tienda', 'colaborador', 'empleado'].includes(activeRole);

  return (
    <div data-astryx-theme="neutral" className="w-full min-h-screen bg-[#FAF8F5]">
      {/* Botón flotante para restaurar rol si un admin simuló uno */}
      {overrideRole && (
        <div className="fixed bottom-12 right-2 z-50 bg-[#161616] text-white px-3 py-1.5 text-xs font-bold shadow-lg flex items-center gap-2">
          <span>Modo {overrideRole.toUpperCase()}</span>
          <button
            type="button"
            onClick={() => setOverrideRole(null)}
            className="text-[#D9381E] font-bold text-sm cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* CASO 1: Es Mesero */}
      {isWaiter ? (
        employeeSubView === 'turno' ? (
          /* Primera vista por defecto: Portal de Empleado (Marcar Turno, Tareas, Trámites RRHH) */
          <MobileEmployeePortal
            clientId={clientId}
            clientData={clientData}
            activeUserName={activeUserName}
            activeUserRole="Mesero de Salón"
            shiftStatus={shiftStatus}
            shiftTimer={shiftTimer}
            onLogout={onLogout}
            isWaiter={true}
            onGoToWaiterView={() => setEmployeeSubView('mesas')}
          />
        ) : (
          /* Segunda vista: Comandero de Mesas (100% Salón, sin adelantos ni permisos) */
          <MobileWaiterView
            clientId={clientId}
            clientData={clientData}
            activeUserName={activeUserName}
            shiftStatus={shiftStatus}
            shiftTimer={shiftTimer}
            onLogout={onLogout}
            onGoToEmployeePortal={() => setEmployeeSubView('turno')}
          />
        )
      ) : isDelivery ? (
        /* CASO 2: Es Domiciliario / Repartidor */
        employeeSubView === 'entregas' ? (
          /* Vista de Ruta de Domicilios (Google Maps, WhatsApp, Cercanía, Cobro) */
          <MobileDeliveryView
            clientId={clientId}
            clientData={clientData}
            activeUserName={activeUserName}
            onLogout={onLogout}
            onGoToEmployeePortal={() => setEmployeeSubView('turno')}
          />
        ) : (
          /* Primera vista por defecto: Portal de Empleado (Marcar Turno, Tareas, Banner a Entregas) */
          <MobileEmployeePortal
            clientId={clientId}
            clientData={clientData}
            activeUserName={activeUserName}
            activeUserRole="Repartidor / Domiciliario"
            shiftStatus={shiftStatus}
            shiftTimer={shiftTimer}
            onLogout={onLogout}
            isDelivery={true}
            onGoToDeliveryView={() => setEmployeeSubView('entregas')}
          />
        )
      ) : isGeneralEmployee || isEmployeeSession ? (
        /* CASO 3: Es Empleado General de Local (Cocinero, Cajero, Operario) */
        <MobileEmployeePortal
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
          activeUserRole={activeUserRole || 'Colaborador de Local'}
          shiftStatus={shiftStatus}
          shiftTimer={shiftTimer}
          onLogout={onLogout}
        />
      ) : (
        /* CASO 4: Es Administrador / Dueño */
        <MobileAdminView
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
          onLogout={onLogout}
          onSwitchRoleView={handleSwitchOverrideRole}
          onBackToPc={onBack}
        />
      )}
    </div>
  );
};
