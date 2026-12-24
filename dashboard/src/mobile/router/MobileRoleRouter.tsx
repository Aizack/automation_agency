import React, { useMemo, useState } from 'react';
import { MobileWaiterView } from '../views/waiter/MobileWaiterView';
import { MobileEmployeePortal } from '../views/employee/MobileEmployeePortal';
import { MobileDeliveryView } from '../views/delivery/MobileDeliveryView';
import { MobileAdminView } from '../views/admin/MobileAdminView';
import { MobileErpWorkspace } from '../components/MobileErpWorkspace';
import { getPermittedMobileErpModules, type MobileErpModuleKey } from '../utils/mobileErpModules';
import { isBrowserDesktopSiteEmulation } from '../utils/deviceViewport';

export interface MobileRoleRouterProps {
  clientId: string;
  clientData: any;
  activeTab: string;
  setActiveTab: (tab: any) => void;
  activeUserName: string;
  activeUserRole: string;
  shiftStatus: string;
  shiftTimer: string;
  shiftStartTs?: number | null;
  onBack?: () => void;
  onSwitchToPc?: () => void;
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
    shiftStartTs,
    hasPermission,
    onLogout,
    onBack,
    onSwitchToPc,
  } = props;

  const [dismissDesktopTip, setDismissDesktopTip] = useState(false);
  const desktopEmulationDetected = useMemo(
    () => !dismissDesktopTip && isBrowserDesktopSiteEmulation(),
    [dismissDesktopTip]
  );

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
  const [activeErpModule, setActiveErpModule] = useState<MobileErpModuleKey | null>(null);

  const permittedErpModules = useMemo(
    () => getPermittedMobileErpModules(hasPermission, clientData?.category),
    [hasPermission, clientData?.category]
  );

  const handleOpenErpModule = (moduleKey: MobileErpModuleKey) => {
    if (moduleKey === 'modo_guia') {
      const qs = new URLSearchParams();
      qs.set('fromErp', '1');
      if (clientId) qs.set('erpClientId', clientId);
      window.open(`/aprende?${qs.toString()}`, '_blank', 'noopener');
      return;
    }
    if (permittedErpModules.some((m) => m.key === moduleKey)) {
      setActiveErpModule(moduleKey);
    }
  };

  const handleSwitchOverrideRole = (r: string) => {
    setOverrideRole(r);
    setActiveErpModule(null);
    // Todos los empleados arrancan en su vista de Turno (entrada/salida/RRHH)
    // y pasan a Mesas o Entregas en 1 toque desde el dock inferior o banner.
    setEmployeeSubView('turno');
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

      {/* Acceso a Módulos ERP completos desde celular (Facturación, Inventario, CRM, Caja, etc.) */}
      {activeErpModule && permittedErpModules.some((m) => m.key === activeErpModule) ? (
        <MobileErpWorkspace
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
          activeModule={activeErpModule}
          permittedModules={permittedErpModules}
          onSelectModule={setActiveErpModule}
          onBack={() => setActiveErpModule(null)}
          onLogout={onLogout}
        />
      ) : isWaiter ? (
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
            permittedErpModules={permittedErpModules}
            onOpenErpModule={handleOpenErpModule}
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
            shiftStartTs={shiftStartTs}
            onLogout={onLogout}
            isDelivery={true}
            onGoToDeliveryView={() => setEmployeeSubView('entregas')}
            permittedErpModules={permittedErpModules}
            onOpenErpModule={handleOpenErpModule}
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
          shiftStartTs={shiftStartTs}
          onLogout={onLogout}
          permittedErpModules={permittedErpModules}
          onOpenErpModule={handleOpenErpModule}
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
          permittedErpModules={permittedErpModules}
          onOpenErpModule={handleOpenErpModule}
        />
      )}
      {desktopEmulationDetected && (
        <div className="fixed bottom-20 left-3 right-3 z-[60] bg-[#161616] text-white border border-white/15 rounded-2xl px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="font-bold block text-[11px] text-[#FDE047]">📱 Estás usando Chrome &ldquo;Sitio para computadora&rdquo;</span>
            <span className="text-[10.5px] text-white/80 block">Desactívalo en ⋮ para ver el módulo móvil a tamaño real.</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onSwitchToPc && (
              <button
                type="button"
                onClick={onSwitchToPc}
                className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold text-[10px] border-0 cursor-pointer"
              >
                Vista PC
              </button>
            )}
            <button
              type="button"
              onClick={() => setDismissDesktopTip(true)}
              className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-xs border-0 cursor-pointer"
              aria-label="Cerrar aviso"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
