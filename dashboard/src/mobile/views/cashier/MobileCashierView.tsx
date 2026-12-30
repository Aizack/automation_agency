import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FieldOpsShell } from '../../components/FieldOpsShell';
import type { FieldOpsDockItem } from '../../components/FieldOpsShell';
import { MobileBillingView } from '../pos/MobileBillingView';
import { MobileCashShiftView } from '../pos/MobileCashShiftView';
import { MobileErpWorkspace } from '../../components/MobileErpWorkspace';
import { OrquestadorInventario } from '../../../modulos/orquestadorInventario';
import { OrquestadorCRM } from '../../../modulos/orquestadorCRM';
import { fetchCashShiftsOverviewApi } from '../../../modulos/Caja/functions/cajaApi';
import { authFetch as fetch } from '../../../utils/api';
import { ShiftClockLabel } from '../../../components/ShiftClockLabel';
import { EmployeeHrActionsModal, type HrActionType } from '../../components/EmployeeHrActionsModal';
import { MobileMySalesCard } from '../../components/MobileMySalesCard';
import type { MobileErpModuleDefinition, MobileErpModuleKey } from '../../utils/mobileErpModules';

interface MobileCashierViewProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  shiftStatus: string;
  shiftTimer: string;
  shiftStartTs?: number | null;
  onLogout: () => void;
  hasPermission: (permKey: string) => boolean;
  permittedErpModules: MobileErpModuleDefinition[];
}

type CashierTab = 'facturar' | 'caja' | 'stock_crm' | 'modulos' | 'turno';

export const MobileCashierView: React.FC<MobileCashierViewProps> = ({
  clientId,
  clientData,
  activeUserName,
  shiftStatus: initialShiftStatus,
  shiftTimer,
  shiftStartTs: initialShiftStartTs = null,
  onLogout,
  hasPermission,
  permittedErpModules,
}) => {
  const canBilling = hasPermission('billing') || hasPermission('billing_reports');
  const canCaja = hasPermission('arqueo_caja') || hasPermission('caja');
  const canInventory = hasPermission('inventory');
  const canCrm = hasPermission('crm');

  const extraPermittedModules = useMemo(
    () =>
      permittedErpModules.filter(
        (m) => !['facturacion', 'arqueo_caja', 'modo_guia'].includes(m.key)
      ),
    [permittedErpModules]
  );

  const hasExtraBeyondStockCrm = useMemo(
    () => extraPermittedModules.some((m) => m.key !== 'inventario' && m.key !== 'clientes'),
    [extraPermittedModules]
  );

  const defaultTab: CashierTab = canBilling
    ? 'facturar'
    : canCaja
    ? 'caja'
    : hasExtraBeyondStockCrm
    ? 'modulos'
    : canInventory || canCrm
    ? 'stock_crm'
    : 'turno';

  const [activeTab, setActiveTab] = useState<CashierTab>(defaultTab);
  const [openModuleKey, setOpenModuleKey] = useState<MobileErpModuleKey | null>(null);
  const [stockCrmSub, setStockCrmSub] = useState<'stock' | 'crm'>(() =>
    canInventory ? 'stock' : 'crm'
  );
  const [liveCashExpected, setLiveCashExpected] = useState<number | null>(null);
  const [hasOpenCashShift, setHasOpenCashShift] = useState(false);

  // Estado de jornada del cajero
  const [shiftState, setShiftState] = useState(initialShiftStatus || 'off');
  const [shiftStartTs, setShiftStartTs] = useState<number | null>(initialShiftStartTs);
  const [savingShift, setSavingShift] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal RRHH
  const [isHrOpen, setIsHrOpen] = useState(false);
  const [hrAction, setHrAction] = useState<HrActionType>('adelanto');

  const employeeId =
    localStorage.getItem('employee_id') ||
    localStorage.getItem('emp_id') ||
    localStorage.getItem('user_id') ||
    '';

  const loadCashPill = useCallback(async () => {
    if (!canCaja) return;
    try {
      const overview = await fetchCashShiftsOverviewApi(clientId);
      if (overview.currentShift) {
        setHasOpenCashShift(true);
        setLiveCashExpected(Number(overview.currentShift.live_expected_cash || 0));
      } else {
        setHasOpenCashShift(false);
        setLiveCashExpected(null);
      }
    } catch {
      // Silencioso en pill superior
    }
  }, [clientId, canCaja]);

  useEffect(() => {
    loadCashPill();
  }, [loadCashPill, activeTab]);

  const handleShiftAction = async (action: 'clock-in' | 'clock-out' | 'lunch-start' | 'lunch-end') => {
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
          if (!shiftStartTs || action === 'clock-in') setShiftStartTs(Date.now());
          setBanner({ type: 'success', text: 'Turno activo registrado.' });
        } else if (action === 'lunch-start') {
          setShiftState('lunch');
          setBanner({ type: 'success', text: 'Pausa de almuerzo iniciada.' });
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

  const handleOpenPermittedModule = (key: MobileErpModuleKey) => {
    if (key === 'modo_guia') {
      const qs = new URLSearchParams({ fromErp: '1' });
      if (clientId) qs.set('erpClientId', clientId);
      window.open(`/aprende?${qs.toString()}`, '_blank', 'noopener');
      return;
    }
    if (!permittedErpModules.some((m) => m.key === key)) return;
    if (key === 'facturacion' && canBilling) {
      setOpenModuleKey(null);
      setActiveTab('facturar');
      return;
    }
    if (key === 'arqueo_caja' && canCaja) {
      setOpenModuleKey(null);
      setActiveTab('caja');
      return;
    }
    setOpenModuleKey(key);
    setActiveTab('modulos');
  };

  // Dock fijo filtrado estrictamente por módulos aprobados en el perfil del empleado
  const dockItems: FieldOpsDockItem[] = [
    ...(canBilling
      ? [
          {
            id: 'facturar',
            icon: 'point_of_sale',
            label: 'Facturar',
            active: !openModuleKey && activeTab === 'facturar',
            onClick: () => {
              setOpenModuleKey(null);
              setActiveTab('facturar');
            },
          },
        ]
      : []),
    ...(canCaja
      ? [
          {
            id: 'caja',
            icon: 'payments',
            label: 'Mi Caja',
            active: !openModuleKey && activeTab === 'caja',
            onClick: () => {
              setOpenModuleKey(null);
              setActiveTab('caja');
            },
          },
        ]
      : []),
    ...(hasExtraBeyondStockCrm
      ? [
          {
            id: 'modulos',
            icon: 'apps',
            label: 'Módulos',
            active: Boolean(openModuleKey) || activeTab === 'modulos',
            onClick: () => {
              setOpenModuleKey(null);
              setActiveTab('modulos');
            },
          },
        ]
      : canInventory || canCrm
      ? [
          {
            id: 'stock_crm',
            icon: canInventory ? 'inventory_2' : 'groups',
            label: canInventory && canCrm ? 'Stock/CRM' : canInventory ? 'Stock' : 'CRM',
            active: !openModuleKey && activeTab === 'stock_crm',
            onClick: () => {
              setOpenModuleKey(null);
              setActiveTab('stock_crm');
            },
          },
        ]
      : []),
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
  ];

  if (openModuleKey) {
    return (
      <MobileErpWorkspace
        clientId={clientId}
        clientData={clientData}
        activeUserName={activeUserName}
        activeModule={openModuleKey}
        permittedModules={permittedErpModules}
        onSelectModule={handleOpenPermittedModule}
        onBack={() => setOpenModuleKey(null)}
        onLogout={onLogout}
        stableDockItems={dockItems}
        backLabel="Mis Módulos"
      />
    );
  }

  return (
    <FieldOpsShell
      userName={activeUserName}
      userSubtitle={`Cajero Mostrador · ${clientData?.name || 'Sede Activa'}`}
      onLogout={onLogout}
      dockItems={dockItems}
      bottomPaddingClass={activeTab === 'facturar' ? 'pb-40' : 'pb-28'}
      headerExtra={
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[#86EFAC] font-bold flex items-center gap-1.5 min-w-0 truncate">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: canCaja
                  ? hasOpenCashShift
                    ? '#34D399'
                    : '#FBBF24'
                  : shiftState === 'working'
                  ? '#34D399'
                  : '#9CA3AF',
              }}
            />
            <span className="truncate">
              {canCaja
                ? hasOpenCashShift && liveCashExpected !== null
                  ? `Caja abierta · $${Math.round(liveCashExpected).toLocaleString('es-CO')}`
                  : 'Caja sin abrir'
                : shiftState === 'working'
                ? 'Turno activo'
                : 'Fuera de turno'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setActiveTab('turno')}
            className="text-[#FF8C73] font-bold cursor-pointer bg-transparent border-0 shrink-0"
          >
            Almuerzo / Salir
          </button>
        </div>
      }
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

      {activeTab === 'facturar' && canBilling && (
        <MobileBillingView
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
        />
      )}

      {activeTab === 'caja' && canCaja && (
        <MobileCashShiftView
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
        />
      )}

      {activeTab === 'stock_crm' && (canInventory || canCrm) && (
        <div className="space-y-3">
          {canInventory && canCrm && (
            <div className="grid grid-cols-2 gap-1.5 bg-white border border-[#E2DFD7] rounded-2xl p-1">
              <button
                type="button"
                onClick={() => setStockCrmSub('stock')}
                className={`py-2 rounded-xl text-xs font-extrabold cursor-pointer border-0 ${
                  stockCrmSub === 'stock' ? 'bg-[#121417] text-white' : 'bg-transparent text-[#5F5C55]'
                }`}
              >
                Inventario / Stock
              </button>
              <button
                type="button"
                onClick={() => setStockCrmSub('crm')}
                className={`py-2 rounded-xl text-xs font-extrabold cursor-pointer border-0 ${
                  stockCrmSub === 'crm' ? 'bg-[#121417] text-white' : 'bg-transparent text-[#5F5C55]'
                }`}
              >
                Clientes CRM
              </button>
            </div>
          )}

          <div className="mobile-erp-card-scope bg-[#FAF8F3] border border-[#E2DFD7] rounded-2xl p-3">
            {canInventory && (!canCrm || stockCrmSub === 'stock') ? (
              <OrquestadorInventario clientId={clientId} category={clientData?.category} />
            ) : (
              <OrquestadorCRM clientId={clientId} category={clientData?.category} />
            )}
          </div>
        </div>
      )}

      {activeTab === 'modulos' && (
        <div className="space-y-3">
          <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-[#5F5C55] block px-0.5">
            Módulos aprobados en tu perfil
          </span>
          <div className="grid grid-cols-2 gap-2.5">
            {permittedErpModules.map((mod) => (
              <button
                key={mod.key}
                type="button"
                onClick={() => handleOpenPermittedModule(mod.key)}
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
        </div>
      )}

      {activeTab === 'turno' && (
        <div className="space-y-3.5">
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
              <span>
                {shiftState === 'working'
                  ? 'En Jornada Laboral'
                  : shiftState === 'lunch'
                  ? 'En Pausa de Almuerzo'
                  : 'Fuera de Turno'}
              </span>
            </div>

            <div className="font-mono text-3xl font-extrabold text-[#121417] tabular-nums">
              <ShiftClockLabel
                shiftStatus={shiftState}
                shiftStartTs={shiftStartTs}
                idleLabel={shiftTimer || '--:--:--'}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {shiftState === 'working' ? (
                <>
                  <button
                    type="button"
                    disabled={savingShift}
                    onClick={() => handleShiftAction('lunch-start')}
                    className="py-3 rounded-xl bg-[#F2F1ED] text-[#121417] font-bold text-xs border border-[#E2DFD7] cursor-pointer"
                  >
                    🍽️ Almuerzo
                  </button>
                  <button
                    type="button"
                    disabled={savingShift}
                    onClick={() => handleShiftAction('clock-out')}
                    className="py-3 rounded-xl bg-[#D9381E] text-white font-bold text-xs border-0 cursor-pointer"
                  >
                    Salir Turno
                  </button>
                </>
              ) : shiftState === 'lunch' ? (
                <button
                  type="button"
                  disabled={savingShift}
                  onClick={() => handleShiftAction('lunch-end')}
                  className="col-span-2 py-3.5 rounded-xl bg-[#15803D] text-white font-extrabold text-xs uppercase border-0 cursor-pointer"
                >
                  ▶ Regresar de Almuerzo
                </button>
              ) : (
                <button
                  type="button"
                  disabled={savingShift}
                  onClick={() => handleShiftAction('clock-in')}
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
              onClick={() => {
                setHrAction('adelanto');
                setIsHrOpen(true);
              }}
              className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 text-left cursor-pointer"
            >
              <span className="material-symbols-outlined text-[#15803D] text-[22px]">payments</span>
              <strong className="text-xs font-extrabold text-[#121417] block mt-1">Pedir Adelanto</strong>
            </button>
            <button
              type="button"
              onClick={() => {
                setHrAction('permiso');
                setIsHrOpen(true);
              }}
              className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 text-left cursor-pointer"
            >
              <span className="material-symbols-outlined text-[#D97706] text-[22px]">event_available</span>
              <strong className="text-xs font-extrabold text-[#121417] block mt-1">Permiso / EPS</strong>
            </button>
          </div>

          <MobileMySalesCard clientId={clientId} employeeId={employeeId} />
        </div>
      )}

      <EmployeeHrActionsModal
        isOpen={isHrOpen}
        onClose={() => setIsHrOpen(false)}
        clientId={clientId}
        employeeId={employeeId}
        initialAction={hrAction}
        onSuccess={(msg) => setBanner({ type: 'success', text: msg })}
      />
    </FieldOpsShell>
  );
};
