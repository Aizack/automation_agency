import React, { useMemo, useState } from 'react';
import { MobileWaiterView } from '../views/waiter/MobileWaiterView';
import { MobileEmployeePortal } from '../views/employee/MobileEmployeePortal';
import { MobileDeliveryView } from '../views/delivery/MobileDeliveryView';
import { MobileAdminView } from '../views/admin/MobileAdminView';
import { MobileCashierView } from '../views/cashier/MobileCashierView';
import { getPermittedMobileErpModules } from '../utils/mobileErpModules';
import { isBrowserDesktopSiteEmulation } from '../utils/deviceViewport';
import { getStoredSessionAccess } from '../../utils/roleAccess';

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

  const sessionAccess = getStoredSessionAccess();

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
    sessionAccess.actorRole ||
    ''
  )
    .toLowerCase()
    .trim();

  const isNamedWaiter =
    storedEmpName.toLowerCase().includes('mesero') || activeUserName.toLowerCase().includes('mesero');
  const isNamedDelivery =
    storedEmpName.toLowerCase().includes('domiciliario') ||
    activeUserName.toLowerCase().includes('domiciliario') ||
    storedEmpName.toLowerCase().includes('delivery') ||
    activeUserName.toLowerCase().includes('delivery') ||
    storedEmpName.toLowerCase().includes('repartidor') ||
    activeUserName.toLowerCase().includes('repartidor');

  const isEmployeeSession =
    sessionAccess.isEmployeeSession ||
    localStorage.getItem('is_employee_session') === 'true' ||
    Boolean(localStorage.getItem('employee_id')) ||
    Boolean(localStorage.getItem('emp_id')) ||
    isNamedWaiter ||
    isNamedDelivery ||
    [
      'waiter',
      'mesero',
      'delivery',
      'domiciliario',
      'repartidor',
      'rider',
      'mensajero',
      'driver',
      'cocinero',
      'kitchen',
      'cajero',
      'vendedor',
      'vendedor_tienda',
      'asesor_comercial',
      'operario',
    ].includes(storedEmpRole);

  const isRestrictedTenant = sessionAccess.isRestrictedTenantRole;
  const isFullAdmin = !isEmployeeSession && !isRestrictedTenant;

  const effectiveRole = isEmployeeSession
    ? storedEmpRole || (isNamedWaiter ? 'mesero' : isNamedDelivery ? 'delivery' : 'empleado')
    : isRestrictedTenant
    ? sessionAccess.tenantRole || 'empleado'
    : (localStorage.getItem('session_role') || activeUserRole || 'client').toLowerCase().trim();

  // Mesero y Domiciliario arrancan en su vista operativa y pueden pasar a Mi Turno desde su dock fijo
  const [employeeSubView, setEmployeeSubView] = useState<'operativo' | 'turno'>('operativo');
  const [overrideRole, setOverrideRole] = useState<string | null>(null);

  const permittedErpModules = useMemo(
    () =>
      getPermittedMobileErpModules(
        hasPermission,
        clientData?.category,
        clientData?.enabledModules
      ),
    [hasPermission, clientData?.category, clientData?.enabledModules]
  );

  const handleSwitchOverrideRole = (r: string) => {
    if (!isFullAdmin) return;
    setOverrideRole(r);
    setEmployeeSubView('operativo');
  };

  const activeRole = overrideRole || effectiveRole;

  const isCashier = ['cajero', 'vendedor', 'vendedor_tienda', 'asesor_comercial', 'cashier'].includes(activeRole);
  const isWaiter =
    ['mesero', 'waiter', 'capitan_meseros'].includes(activeRole) ||
    (isEmployeeSession && isNamedWaiter && !isNamedDelivery && !overrideRole);
  const isDelivery =
    ['delivery', 'domiciliario', 'repartidor', 'rider', 'mensajero', 'driver'].includes(activeRole) ||
    (isEmployeeSession && isNamedDelivery && !overrideRole);
  const isGeneralEmployee =
    ['cocinero', 'kitchen', 'operario', 'colaborador', 'empleado', 'optometra', 'laboratorio', 'recepcion', 'agent'].includes(activeRole) ||
    (isEmployeeSession && !isCashier && !isWaiter && !isDelivery && !overrideRole);

  return (
    <div data-astryx-theme="neutral" className="w-full min-h-screen bg-[#F2F1ED] overflow-x-hidden">
      {/* Pill discreta cuando el Admin está probando otro rol */}
      {overrideRole && (
        <div className="fixed bottom-20 right-3 z-50 bg-[#121417] text-white border border-white/15 rounded-xl px-3 py-1.5 text-xs font-bold shadow-lg flex items-center gap-2">
          <span>Modo {overrideRole.toUpperCase()}</span>
          <button
            type="button"
            onClick={() => setOverrideRole(null)}
            className="text-[#FF6B52] font-extrabold text-sm cursor-pointer bg-transparent border-0"
            title="Volver a vista Admin"
          >
            ✕
          </button>
        </div>
      )}

      {isCashier ? (
        /* ROL B: Cajero / Vendedor — respeta estrictamente los módulos aprobados en su perfil */
        <MobileCashierView
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
          shiftStatus={shiftStatus}
          shiftTimer={shiftTimer}
          shiftStartTs={shiftStartTs}
          onLogout={onLogout}
          hasPermission={hasPermission}
          permittedErpModules={permittedErpModules}
        />
      ) : isWaiter ? (
        /* ROL C: Mesero de Salón (Salón | Listos | Mi Turno) */
        employeeSubView === 'turno' ? (
          <MobileEmployeePortal
            clientId={clientId}
            clientData={clientData}
            activeUserName={activeUserName}
            activeUserRole="Mesero de Salón"
            shiftStatus={shiftStatus}
            shiftTimer={shiftTimer}
            shiftStartTs={shiftStartTs}
            onLogout={onLogout}
            isWaiter={true}
            onGoToWaiterView={() => setEmployeeSubView('operativo')}
            permittedErpModules={permittedErpModules}
          />
        ) : (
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
        /* ROL D: Domiciliario (En Ruta | Entregados | Mi Turno) */
        employeeSubView === 'turno' ? (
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
            onGoToDeliveryView={() => setEmployeeSubView('operativo')}
            permittedErpModules={permittedErpModules}
          />
        ) : (
          <MobileDeliveryView
            clientId={clientId}
            clientData={clientData}
            activeUserName={activeUserName}
            onLogout={onLogout}
            onGoToEmployeePortal={() => setEmployeeSubView('turno')}
          />
        )
      ) : isGeneralEmployee ? (
        /* ROL E: Empleado General (Mi Turno | Tareas | Solicitudes | Mis Módulos) */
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
        />
      ) : (
        /* ROL A: Admin / Dueño o Rol Tenant con permisos filtrados */
        <MobileAdminView
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
          onLogout={onLogout}
          onSwitchRoleView={handleSwitchOverrideRole}
          onBackToPc={isFullAdmin ? onBack : undefined}
          permittedErpModules={permittedErpModules}
          hasPermission={hasPermission}
          isFullAdmin={isFullAdmin}
        />
      )}

      {desktopEmulationDetected && (
        <div className="fixed bottom-20 left-3 right-3 z-[60] bg-[#121417] text-white border border-white/15 rounded-2xl px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="font-bold block text-[11px] text-[#FDE047]">
              📱 Estás usando Chrome &ldquo;Sitio para computadora&rdquo;
            </span>
            <span className="text-[10.5px] text-white/80 block">
              Desactívalo en ⋮ para ver el módulo móvil a tamaño real.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onSwitchToPc && (
              <button
                type="button"
                onClick={onSwitchToPc}
                className="px-2.5 py-1.5 rounded-lg mobile-header-glass-btn text-white font-bold text-[10px] cursor-pointer"
              >
                Vista PC
              </button>
            )}
            <button
              type="button"
              onClick={() => setDismissDesktopTip(true)}
              className="w-7 h-7 rounded-lg mobile-header-glass-btn text-white font-bold text-xs cursor-pointer"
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
