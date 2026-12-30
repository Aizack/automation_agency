import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { NotificationBell } from '../../../components/NotificationBell';
import { FieldOpsShell } from '../../components/FieldOpsShell';
import type { FieldOpsDockItem } from '../../components/FieldOpsShell';
import { MobileErpWorkspace } from '../../components/MobileErpWorkspace';
import { MobileBillingView } from '../pos/MobileBillingView';
import { MobileDineroHub, type DineroSubTab, type MobileDineroInvoice } from './components/MobileDineroHub';
import {
  fetchChangeRequestsApi,
  reviewChangeRequestApi,
} from '../../../modulos/SoporteIA/functions/soporteIAApi';
import type { AiChangeRequest } from '../../../modulos/SoporteIA/types/soporteIA.types';
import {
  getCategorizedMobileHubGroups,
  resolveStoreVertical,
  type MobileErpModuleDefinition,
  type MobileErpModuleKey,
} from '../../utils/mobileErpModules';

interface MobileAdminViewProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  onLogout: () => void;
  onSwitchRoleView: (role: string) => void;
  onBackToPc?: () => void;
  permittedErpModules?: MobileErpModuleDefinition[];
  onOpenErpModule?: (key: MobileErpModuleKey) => void;
  hasPermission?: (permKey: string) => boolean;
  isFullAdmin?: boolean;
}

type AdminDockTab = 'pulso' | 'facturar' | 'dinero' | 'modulos';

const fmtCOP = (v: number) => `$${Math.round(Number(v) || 0).toLocaleString('es-CO')}`;

export const MobileAdminView: React.FC<MobileAdminViewProps> = ({
  clientId,
  clientData,
  activeUserName,
  onLogout,
  onSwitchRoleView,
  onBackToPc,
  permittedErpModules = [],
  hasPermission,
  isFullAdmin = true,
}) => {
  const canPerm = useCallback(
    (permKey: string) => (isFullAdmin || !hasPermission ? true : hasPermission(permKey)),
    [isFullAdmin, hasPermission]
  );

  const canBilling = canPerm('billing') || canPerm('billing_reports');
  const canCaja = canPerm('arqueo_caja') || canPerm('caja');
  const canCartera = canPerm('cartera');
  const canGastos = canPerm('registro_gastos');
  const canContab = canPerm('contabilidad');
  const canInventory = canPerm('inventory');
  const canSoporteIa = isFullAdmin || canPerm('settings');

  const allowedDineroTabs = useMemo<DineroSubTab[]>(() => {
    const tabs: DineroSubTab[] = [];
    if (canCaja) tabs.push('caja');
    if (canCartera) tabs.push('cartera');
    if (canGastos) tabs.push('gastos');
    if (canContab) tabs.push('contab');
    return tabs;
  }, [canCaja, canCartera, canGastos, canContab]);

  const [activeTab, setActiveTab] = useState<AdminDockTab>('pulso');
  const [dineroSubTab, setDineroSubTab] = useState<DineroSubTab>(() => allowedDineroTabs[0] || 'caja');
  const [expenseSheetSignal, setExpenseSheetSignal] = useState(0);
  const [openModuleKey, setOpenModuleKey] = useState<MobileErpModuleKey | null>(null);

  const [invoices, setInvoices] = useState<MobileDineroInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [aiRequests, setAiRequests] = useState<AiChangeRequest[]>([]);
  const [pendingAiCount, setPendingAiCount] = useState(0);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const vertical = resolveStoreVertical(clientData?.category);
  const verticalName =
    vertical === 'optica' ? 'Óptica' : vertical === 'restaurante' ? 'Restaurante' : 'Retail';

  const loadExecutivePulse = useCallback(async () => {
    if (!canBilling && !canCartera) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const invRes = await fetch(`/api/clients/${clientId}/invoices`);
      const invJson = await invRes.json();
      if (invJson.success) {
        setInvoices(invJson.invoices || invJson.data || []);
      }
    } catch (e) {
      console.error('[MobileAdminView] Error loading pulse:', e);
    } finally {
      setLoading(false);
    }
  }, [clientId, canBilling, canCartera]);

  const loadAiRequests = useCallback(async () => {
    if (!canSoporteIa) return;
    try {
      const { requests, pendingCount } = await fetchChangeRequestsApi(clientId, 'pending');
      setAiRequests(requests.filter((r) => r.status === 'pending'));
      setPendingAiCount(pendingCount);
    } catch (e) {
      console.error('[MobileAdminView] Error loading AI requests:', e);
    }
  }, [clientId, canSoporteIa]);

  useEffect(() => {
    loadExecutivePulse();
    loadAiRequests();
    const interval = setInterval(loadAiRequests, 30000);
    return () => clearInterval(interval);
  }, [loadExecutivePulse, loadAiRequests]);

  const handleReviewDecision = async (requestId: string, decision: 'approve' | 'reject') => {
    try {
      setDecidingId(requestId);
      setActionBanner(null);
      const res = await reviewChangeRequestApi(clientId, requestId, decision);
      if (res.success) {
        setActionBanner({
          type: 'success',
          text:
            decision === 'approve'
              ? 'Solicitud aprobada y aplicada correctamente.'
              : 'Solicitud rechazada.',
        });
        await Promise.all([loadAiRequests(), loadExecutivePulse()]);
      } else {
        setActionBanner({ type: 'error', text: res.error || 'No se pudo procesar la solicitud.' });
      }
    } catch (err: any) {
      setActionBanner({ type: 'error', text: err?.message || 'Error de conexión.' });
    } finally {
      setDecidingId(null);
    }
  };

  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const validInvoices = invoices.filter((i) => i.status !== 'annulled' && i.status !== 'anulada');
  const todayInvoices = validInvoices.filter((i) => (i.created_at || '').startsWith(todayStr));
  const todayRevenue = todayInvoices.reduce((s, i) => s + (parseFloat(String(i.total_amount)) || 0), 0);
  const todayCash = todayInvoices
    .filter((i) => (i.payment_method || '').toLowerCase().includes('efectivo'))
    .reduce((s, i) => s + (parseFloat(String(i.total_amount)) || 0), 0);
  const todayTransfer = todayInvoices
    .filter((i) => /transf|nequi|davi/i.test(i.payment_method || ''))
    .reduce((s, i) => s + (parseFloat(String(i.total_amount)) || 0), 0);
  const todayCredit = Math.max(0, todayRevenue - todayCash - todayTransfer);

  const pendingCartera = validInvoices.filter((i) => i.status !== 'paid');
  const pendingCarteraTotal = pendingCartera.reduce(
    (s, i) => s + (parseFloat(String(i.balance_due ?? i.total_amount)) || 0),
    0
  );

  const handleOpenModule = (key: MobileErpModuleKey) => {
    if (key === 'modo_guia') {
      const qs = new URLSearchParams({ fromErp: '1' });
      if (clientId) qs.set('erpClientId', clientId);
      window.open(`/aprende?${qs.toString()}`, '_blank', 'noopener');
      return;
    }
    const isPermitted = permittedErpModules.some((m) => m.key === key);
    if (!isFullAdmin && !isPermitted) return;

    if (key === 'facturacion' && canBilling) {
      setOpenModuleKey(null);
      setActiveTab('facturar');
      return;
    }
    if (key === 'arqueo_caja' && canCaja) {
      setOpenModuleKey(null);
      setDineroSubTab('caja');
      setActiveTab('dinero');
      return;
    }
    if (key === 'cartera' && canCartera) {
      setOpenModuleKey(null);
      setDineroSubTab('cartera');
      setActiveTab('dinero');
      return;
    }
    setOpenModuleKey(key);
    setActiveTab('modulos');
  };

  // Dock estable filtrado estrictamente por permisos del perfil
  const stableDockItems: FieldOpsDockItem[] = [
    {
      id: 'pulso',
      icon: 'dashboard',
      label: 'Pulso',
      badge: canSoporteIa ? pendingAiCount : 0,
      active: !openModuleKey && activeTab === 'pulso',
      onClick: () => {
        setOpenModuleKey(null);
        setActiveTab('pulso');
      },
    },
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
    ...(allowedDineroTabs.length > 0
      ? [
          {
            id: 'dinero',
            icon: 'account_balance_wallet',
            label: 'Dinero',
            badge: canCartera ? pendingCartera.length : 0,
            active: !openModuleKey && activeTab === 'dinero',
            onClick: () => {
              setOpenModuleKey(null);
              if (!allowedDineroTabs.includes(dineroSubTab)) {
                setDineroSubTab(allowedDineroTabs[0]);
              }
              setActiveTab('dinero');
            },
          },
        ]
      : []),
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
  ];

  const categorizedGroups = useMemo(
    () =>
      getCategorizedMobileHubGroups(permittedErpModules, clientData?.category, [
        'arqueo_caja',
        'cartera',
        'registro_gastos',
        'contabilidad',
      ]),
    [permittedErpModules, clientData?.category]
  );

  // Sub-módulo abierto conservando el mismo dock fijo de 4 tabs y mostrando ← Módulos en el header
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
        backLabel="Módulos"
      />
    );
  }

  return (
    <FieldOpsShell
      userName={activeUserName}
      userSubtitle={`Admin · ${clientData?.name || verticalName}`}
      onLogout={onLogout}
      dockItems={stableDockItems}
      bottomPaddingClass={activeTab === 'facturar' ? 'pb-40' : 'pb-28'}
      headerRight={
        <div className="flex items-center gap-1.5">
          <NotificationBell
            clientId={clientId}
            variant="dark"
            onConnectWhatsApp={() => handleOpenModule('configuracion')}
            onNavigateTab={(tab) => {
              if (tab.includes('soporte')) handleOpenModule('soporte_ia');
              else if (tab.includes('cartera')) {
                setDineroSubTab('cartera');
                setActiveTab('dinero');
              }
            }}
          />
          <button
            type="button"
            onClick={() => handleOpenModule('modo_guia')}
            className="mobile-header-glass-btn w-9 h-9 rounded-xl text-white flex items-center justify-center cursor-pointer"
            title="Modo Guía"
            aria-label="Modo Guía"
          >
            <span className="material-symbols-outlined text-[18px]">school</span>
          </button>
        </div>
      }
    >
      {actionBanner && (
        <div
          className={`p-3 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 ${
            actionBanner.type === 'success'
              ? 'bg-[#ECFDF3] border-[#A6F4C5] text-[#067647]'
              : 'bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]'
          }`}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="font-extrabold bg-transparent border-0 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* TAB 1: PULSO */}
      {activeTab === 'pulso' && (
        <div className="space-y-4">
          {/* Hero compacto Ventas Hoy */}
          <div className="bg-[#121417] text-white rounded-2xl p-4 space-y-3 shadow-md">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#D6D2C9] font-bold">
                Ventas Hoy · {verticalName}
              </span>
              <span
                className="px-2.5 py-0.5 rounded-full text-[10px] font-bold"
                style={{ backgroundColor: 'rgba(34,197,94,0.20)', color: '#86EFAC' }}
              >
                ● {todayInvoices.length} facturas
              </span>
            </div>
            {loading ? (
              <p className="text-xs text-white/60 py-2">Consultando ventas de hoy...</p>
            ) : (
              <>
                <div className="font-mono text-3xl font-extrabold tracking-tight tabular-nums">
                  {fmtCOP(todayRevenue)}
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-white/10 text-[11px]">
                  <div>
                    <span className="text-[#A8A49B] block">Efectivo</span>
                    <strong className="font-mono">{fmtCOP(todayCash)}</strong>
                  </div>
                  <div>
                    <span className="text-[#A8A49B] block">Transf.</span>
                    <strong className="font-mono">{fmtCOP(todayTransfer)}</strong>
                  </div>
                  <div>
                    <span className="text-[#A8A49B] block">Crédito</span>
                    <strong className="font-mono">{fmtCOP(todayCredit)}</strong>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Acciones 1-Tap filtradas estrictamente por permiso */}
          {(canBilling || canGastos || canCartera || canInventory) && (
            <div>
              <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-[#5F5C55] block mb-2 px-0.5">
                Operación rápida desde celular
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {canBilling && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('facturar')}
                    className="bg-[#D9381E] text-white rounded-2xl p-3.5 text-left flex items-center gap-2.5 shadow-sm cursor-pointer border-0"
                  >
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: 'rgba(255,255,255,0.18)' }}
                    >
                      <span className="material-symbols-outlined text-[20px]">add_shopping_cart</span>
                    </div>
                    <div className="min-w-0">
                      <strong className="text-xs font-extrabold block">+ Nueva Venta</strong>
                      <span className="text-[10px] text-[#FFE4DF] block">POS / DIAN rápido</span>
                    </div>
                  </button>
                )}

                {canGastos && (
                  <button
                    type="button"
                    onClick={() => {
                      setDineroSubTab('gastos');
                      setActiveTab('dinero');
                      setExpenseSheetSignal((n) => n + 1);
                    }}
                    className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-xl mobile-soft-red flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px]">photo_camera</span>
                    </div>
                    <div className="min-w-0">
                      <strong className="text-xs font-extrabold text-[#121417] block">+ Foto Gasto</strong>
                      <span className="text-[10px] text-[#5F5C55] block">Subir comprobante</span>
                    </div>
                  </button>
                )}

                {canCartera && (
                  <button
                    type="button"
                    onClick={() => {
                      setDineroSubTab('cartera');
                      setActiveTab('dinero');
                    }}
                    className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-xl mobile-soft-amber flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px]">payments</span>
                    </div>
                    <div className="min-w-0">
                      <strong className="text-xs font-extrabold text-[#121417] block">Cobrar Cartera</strong>
                      <span className="text-[10px] font-mono text-[#5F5C55] block truncate">
                        {fmtCOP(pendingCarteraTotal)}
                      </span>
                    </div>
                  </button>
                )}

                {canInventory && (
                  <button
                    type="button"
                    onClick={() => handleOpenModule('inventario')}
                    className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-xl mobile-soft-blue flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px]">qr_code_scanner</span>
                    </div>
                    <div className="min-w-0">
                      <strong className="text-xs font-extrabold text-[#121417] block">Ver Stock</strong>
                      <span className="text-[10px] text-[#5F5C55] block">Buscar / Escanear</span>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Bandeja directa de Aprobaciones IA (solo perfiles con permiso de gerencia/configuración) */}
          {canSoporteIa && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-[#5F5C55]">
                  Pendientes por aprobar ({aiRequests.length})
                </span>
                <button
                  type="button"
                  onClick={() => handleOpenModule('soporte_ia')}
                  className="text-[11px] font-bold text-[#D9381E] cursor-pointer bg-transparent border-0"
                >
                  Chat IA →
                </button>
              </div>

              {aiRequests.length === 0 ? (
                <div className="mobile-soft-green rounded-2xl p-3.5 text-xs font-bold flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">verified</span>
                  <span>Todo al día. Sin aprobaciones pendientes.</span>
                </div>
              ) : (
                aiRequests.slice(0, 8).map((req) => (
                  <div
                    key={req.id}
                    className="bg-white border border-[#E2DFD7] border-l-4 border-l-[#D9381E] rounded-2xl p-3.5 space-y-2.5 shadow-xs"
                  >
                    <div>
                      <span className="text-[10px] font-mono font-bold text-[#D9381E] uppercase block">
                        {req.requested_by_name || 'Colaborador'} · #{req.invoice_number || req.entity_type}
                      </span>
                      <h3 className="text-xs font-extrabold text-[#121417] mt-0.5">{req.summary}</h3>
                      {req.reason && (
                        <p className="text-[11px] text-[#5F5C55] mt-0.5 leading-snug">{req.reason}</p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2DFD7]">
                      <span className="font-mono text-[10px] font-bold text-[#121417] truncate">
                        {req.customer_name || req.action_type}
                      </span>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={decidingId === req.id}
                          onClick={() => handleReviewDecision(req.id, 'reject')}
                          className="px-2.5 py-1.5 rounded-lg bg-[#F2F1ED] border border-[#E2DFD7] text-[11px] font-bold text-[#121417] cursor-pointer disabled:opacity-50"
                        >
                          Rechazar
                        </button>
                        <button
                          type="button"
                          disabled={decidingId === req.id}
                          onClick={() => handleReviewDecision(req.id, 'approve')}
                          className="px-3 py-1.5 rounded-lg bg-[#15803D] text-white text-[11px] font-bold cursor-pointer border-0 disabled:opacity-50"
                        >
                          Aprobar
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FACTURAR (4 PASOS REALES) */}
      {activeTab === 'facturar' && canBilling && (
        <MobileBillingView
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
        />
      )}

      {/* TAB 3: DINERO UNIFICADO */}
      {activeTab === 'dinero' && allowedDineroTabs.length > 0 && (
        <MobileDineroHub
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
          subTab={dineroSubTab}
          onChangeSubTab={setDineroSubTab}
          pendingCartera={pendingCartera}
          onRefreshParent={loadExecutivePulse}
          onOpenErpModule={handleOpenModule}
          openExpenseSheetSignal={expenseSheetSignal}
          allowedSubTabs={allowedDineroTabs}
        />
      )}

      {/* TAB 4: HUB CATEGORIZADO EN 4 ÁREAS */}
      {activeTab === 'modulos' && (
        <div className="space-y-4">
          {categorizedGroups.map((group) => (
            <div key={group.id} className="space-y-2">
              <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-[#5F5C55] block px-0.5">
                {group.title}
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {group.items.map((mod) => (
                  <button
                    key={mod.key}
                    type="button"
                    onClick={() => handleOpenModule(mod.key)}
                    className="bg-white border border-[#E2DFD7] hover:border-[#121417] rounded-2xl p-3 text-left flex items-start gap-2.5 shadow-xs cursor-pointer transition"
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
          ))}

          {/* Bloque oscuro separado exclusivo Admin: Simulador de vistas de otros roles */}
          {isFullAdmin && (
            <div className="bg-[#121417] text-white rounded-2xl p-4 space-y-2.5 mt-2">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF8C73]">
                Solo Administrador · Probar otros roles
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => onSwitchRoleView('cajero')}
                  className="mobile-header-glass-btn py-2 rounded-xl text-white cursor-pointer"
                >
                  Cajero
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchRoleView('mesero')}
                  className="mobile-header-glass-btn py-2 rounded-xl text-white cursor-pointer"
                >
                  Mesero
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchRoleView('domiciliario')}
                  className="mobile-header-glass-btn py-2 rounded-xl text-white cursor-pointer"
                >
                  Reparto
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => onSwitchRoleView('empleado')}
                  className="mobile-header-glass-btn py-2 rounded-xl text-white cursor-pointer"
                >
                  Empleado General
                </button>
                {onBackToPc && (
                  <button
                    type="button"
                    onClick={onBackToPc}
                    className="py-2 rounded-xl bg-[#2563EB] text-white border-0 cursor-pointer"
                  >
                    Consola SuperAdmin
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </FieldOpsShell>
  );
};
