import React, { useCallback, useEffect, useState } from 'react';
import { FieldOpsShell } from '../../components/FieldOpsShell';
import type { FieldOpsDockItem } from '../../components/FieldOpsShell';
import { MobileBillingView } from '../pos/MobileBillingView';
import { MobileCashShiftView } from '../pos/MobileCashShiftView';
import { OrquestadorInventario } from '../../../modulos/orquestadorInventario';
import { OrquestadorCRM } from '../../../modulos/orquestadorCRM';
import { fetchCashShiftsOverviewApi } from '../../../modulos/Caja/functions/cajaApi';
import { authFetch as fetch } from '../../../utils/api';
import { ShiftClockLabel } from '../../../components/ShiftClockLabel';
import { EmployeeHrActionsModal, type HrActionType } from '../../components/EmployeeHrActionsModal';

interface MobileCashierViewProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  shiftStatus: string;
  shiftTimer: string;
  shiftStartTs?: number | null;
  onLogout: () => void;
}

type CashierTab = 'facturar' | 'caja' | 'stock_crm' | 'turno';

export const MobileCashierView: React.FC<MobileCashierViewProps> = ({
  clientId,
  clientData,
  activeUserName,
  shiftStatus: initialShiftStatus,
  shiftTimer,
  shiftStartTs: initialShiftStartTs = null,
  onLogout,
}) => {
  // Cajero entra DIRECTO a Facturar (no a RRHH)
  const [activeTab, setActiveTab] = useState<CashierTab>('facturar');
  const [stockCrmSub, setStockCrmSub] = useState<'stock' | 'crm'>('stock');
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
  }, [clientId]);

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

  // Dock fijo de 4 tabs: Facturar | Mi Caja | Stock/CRM | Mi Turno
  const dockItems: FieldOpsDockItem[] = [
    {
      id: 'facturar',
      icon: 'point_of_sale',
      label: 'Facturar',
      active: activeTab === 'facturar',
      onClick: () => setActiveTab('facturar'),
    },
    {
      id: 'caja',
      icon: 'payments',
      label: 'Mi Caja',
      active: activeTab === 'caja',
      onClick: () => setActiveTab('caja'),
    },
    {
      id: 'stock_crm',
      icon: 'inventory_2',
      label: 'Stock/CRM',
      active: activeTab === 'stock_crm',
      onClick: () => setActiveTab('stock_crm'),
    },
    {
      id: 'turno',
      icon: 'schedule',
      label: 'Mi Turno',
      active: activeTab === 'turno',
      onClick: () => setActiveTab('turno'),
    },
  ];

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
              style={{ backgroundColor: hasOpenCashShift ? '#34D399' : '#FBBF24' }}
            />
            <span className="truncate">
              {hasOpenCashShift && liveCashExpected !== null
                ? `Caja abierta · $${Math.round(liveCashExpected).toLocaleString('es-CO')}`
                : 'Caja sin abrir'}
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

      {activeTab === 'facturar' && (
        <MobileBillingView
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
        />
      )}

      {activeTab === 'caja' && (
        <MobileCashShiftView
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
        />
      )}

      {activeTab === 'stock_crm' && (
        <div className="space-y-3">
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

          <div className="mobile-erp-card-scope bg-[#FAF8F3] border border-[#E2DFD7] rounded-2xl p-3">
            {stockCrmSub === 'stock' ? (
              <OrquestadorInventario clientId={clientId} category={clientData?.category} />
            ) : (
              <OrquestadorCRM clientId={clientId} category={clientData?.category} />
            )}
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
