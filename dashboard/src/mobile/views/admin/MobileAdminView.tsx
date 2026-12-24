import React, { useState, useEffect, useCallback } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { NotificationBell } from '../../../components/NotificationBell';
import { UniversalStockSearchWidget } from '../../../modulos/Inventario/widgets/UniversalStockSearchWidget';
import { TodayDeliveriesWidget } from '../../../modulos/Domicilios/widgets/TodayDeliveriesWidget';
import { FieldOpsShell } from '../../components/FieldOpsShell';
import type { FieldOpsDockItem } from '../../components/FieldOpsShell';
import {
  fetchChangeRequestsApi,
  reviewChangeRequestApi,
} from '../../../modulos/SoporteIA/functions/soporteIAApi';
import { ChangeRequestCard } from '../../../modulos/SoporteIA/components/ChangeRequestCard';
import { LinkSoporteIA } from '../../../modulos/SoporteIA/linkSoporteIA';
import type { AiChangeRequest } from '../../../modulos/SoporteIA/types/soporteIA.types';
import { getPaymentMethodMeta } from '../../../utils/paymentMethodBadge';
import type { MobileErpModuleDefinition, MobileErpModuleKey } from '../../utils/mobileErpModules';
import { FrantBotMascot } from '../../../modulos/orquestadorModoRecorrido';

interface MobileAdminViewProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  onLogout: () => void;
  onSwitchRoleView: (role: string) => void;
  onBackToPc?: () => void;
  permittedErpModules?: MobileErpModuleDefinition[];
  onOpenErpModule?: (key: MobileErpModuleKey) => void;
}

interface QuickInvoice {
  id: string;
  invoice_number: string;
  customer_name: string;
  customer_phone?: string;
  total_amount: string | number;
  balance_due?: string | number;
  payment_method?: string;
  status: string;
  created_at: string;
}

export const MobileAdminView: React.FC<MobileAdminViewProps> = ({
  clientId,
  clientData,
  activeUserName,
  onLogout,
  onSwitchRoleView,
  onBackToPc,
  permittedErpModules = [],
  onOpenErpModule,
}) => {
  const [activeTab, setActiveTab] = useState<'inicio' | 'aprobar' | 'finanzas' | 'operacion' | 'mas'>('inicio');
  const [approveSubTab, setApproveSubTab] = useState<'pending' | 'approved' | 'rejected' | 'chat'>('pending');
  const [financeSubTab, setFinanceSubTab] = useState<'cartera' | 'facturas'>('cartera');
  const [opsSubTab, setOpsSubTab] = useState<'stock' | 'envios'>('stock');
  const [hubQuery, setHubQuery] = useState('');

  const [invoices, setInvoices] = useState<QuickInvoice[]>([]);
  const [pendingDeliveriesCount, setPendingDeliveriesCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // Soporte IA — Solicitudes de aprobación reales
  const [aiRequests, setAiRequests] = useState<AiChangeRequest[]>([]);
  const [pendingAiCount, setPendingAiCount] = useState(0);
  const [loadingAi, setLoadingAi] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadExecutivePulse = useCallback(async () => {
    try {
      setLoading(true);
      const [invRes, delRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/invoices`),
        fetch(`/api/clients/${clientId}/deliveries`),
      ]);
      const invJson = await invRes.json();
      const delJson = await delRes.json();

      if (invJson.success) {
        setInvoices(invJson.invoices || invJson.data || []);
      }
      if (delJson.success) {
        const activeDels = (delJson.deliveries || []).filter(
          (d: any) => d.delivery_status !== 'entregado' && d.delivery_status !== 'delivered'
        );
        setPendingDeliveriesCount(activeDels.length);
      }
    } catch (e) {
      console.error('[MobileAdminView] Error loading executive pulse:', e);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  const loadAiRequests = useCallback(async (statusFilter: string = 'all') => {
    try {
      setLoadingAi(true);
      const { requests, pendingCount } = await fetchChangeRequestsApi(clientId, statusFilter);
      setAiRequests(requests);
      setPendingAiCount(pendingCount);
    } catch (e) {
      console.error('[MobileAdminView] Error loading Soporte IA requests:', e);
    } finally {
      setLoadingAi(false);
    }
  }, [clientId]);

  useEffect(() => {
    loadExecutivePulse();
    loadAiRequests('all');
    const interval = setInterval(() => {
      loadAiRequests('all');
    }, 30000);
    return () => clearInterval(interval);
  }, [loadExecutivePulse, loadAiRequests]);

  const handleReviewDecision = async (
    requestId: string,
    decision: 'approve' | 'reject',
    notes?: string
  ) => {
    try {
      setActionBanner(null);
      const res = await reviewChangeRequestApi(clientId, requestId, decision, notes);
      if (res.success) {
        setActionBanner({
          type: 'success',
          text:
            decision === 'approve'
              ? 'Cambio aprobado, aplicado en base de datos y notificado al chat del colaborador.'
              : 'Solicitud rechazada correctamente.',
        });
        await Promise.all([loadAiRequests('all'), loadExecutivePulse()]);
      } else {
        setActionBanner({
          type: 'error',
          text: res.error || 'No se pudo procesar la solicitud.',
        });
      }
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        text: err?.message || 'Error de conexión procesando la solicitud.',
      });
    }
  };

  // Métricas en vivo
  const todayStr = new Date().toISOString().split('T')[0];
  const validInvoices = invoices.filter((i) => i.status !== 'annulled' && i.status !== 'anulada');
  const todayInvoices = validInvoices.filter((i) => (i.created_at || '').startsWith(todayStr));
  const todayRevenue = todayInvoices.reduce((s, i) => s + (parseFloat(String(i.total_amount)) || 0), 0);

  const todayCash = todayInvoices
    .filter((i) => (i.payment_method || '').toLowerCase().includes('efectivo'))
    .reduce((s, i) => s + (parseFloat(String(i.total_amount)) || 0), 0);
  const todayTransfer = todayInvoices
    .filter((i) => (i.payment_method || '').toLowerCase().includes('transf') || (i.payment_method || '').toLowerCase().includes('nequi') || (i.payment_method || '').toLowerCase().includes('davi'))
    .reduce((s, i) => s + (parseFloat(String(i.total_amount)) || 0), 0);
  const todayOther = Math.max(0, todayRevenue - todayCash - todayTransfer);

  const pendingCartera = validInvoices.filter((i) => i.status !== 'paid');
  const pendingCarteraTotal = pendingCartera.reduce(
    (s, i) => s + (parseFloat(String(i.balance_due ?? i.total_amount)) || 0),
    0
  );

  const filteredAiRequests = aiRequests.filter((r) => {
    if (approveSubTab === 'pending') return r.status === 'pending';
    if (approveSubTab === 'approved') return r.status === 'approved';
    if (approveSubTab === 'rejected') return r.status === 'rejected';
    return true;
  });

  const handleNotificationNavigate = (tabKey: string) => {
    const k = (tabKey || '').toLowerCase();
    if (k.includes('soporte') || k.includes('aprob') || k.includes('ai')) {
      setActiveTab('aprobar');
      setApproveSubTab('pending');
    } else if (k.includes('cartera') || k.includes('factur') || k.includes('caja')) {
      setActiveTab('finanzas');
    } else if (k.includes('stock') || k.includes('invent') || k.includes('domicil')) {
      setActiveTab('operacion');
    }
  };

  const dockItems: FieldOpsDockItem[] = [
    {
      id: 'inicio',
      icon: 'dashboard',
      label: 'Inicio',
      active: activeTab === 'inicio',
      onClick: () => setActiveTab('inicio'),
    },
    {
      id: 'aprobar',
      icon: 'fact_check',
      label: 'Aprobar IA',
      badge: pendingAiCount,
      active: activeTab === 'aprobar',
      onClick: () => setActiveTab('aprobar'),
    },
    {
      id: 'finanzas',
      icon: 'account_balance_wallet',
      label: 'Finanzas',
      badge: pendingCartera.length,
      active: activeTab === 'finanzas',
      onClick: () => setActiveTab('finanzas'),
    },
    {
      id: 'operacion',
      icon: 'inventory_2',
      label: 'Operación',
      badge: pendingDeliveriesCount,
      active: activeTab === 'operacion',
      onClick: () => setActiveTab('operacion'),
    },
    {
      id: 'mas',
      icon: 'apps',
      label: 'Más',
      active: activeTab === 'mas',
      onClick: () => setActiveTab('mas'),
    },
  ];

  const erpQuickKeys: MobileErpModuleKey[] = ['facturacion', 'registro_gastos', 'arqueo_caja', 'clientes'];
  const quickStartModules = erpQuickKeys
    .map((key) => permittedErpModules.find((m) => m.key === key))
    .filter((m): m is MobileErpModuleDefinition => Boolean(m));

  const hubLinks = [
    ...permittedErpModules.map((mod) => ({
      id: `erp_${mod.key}`,
      icon: mod.icon,
      title: mod.label,
      sub: mod.description,
      onClick: () => onOpenErpModule?.(mod.key),
    })),
    {
      id: 'sim_emp',
      icon: 'person',
      title: 'Simular Vista Empleado',
      sub: 'Probar portal de turno y RRHH',
      onClick: () => onSwitchRoleView('empleado'),
    },
    {
      id: 'sim_mesero',
      icon: 'restaurant',
      title: 'Simular Vista Mesero',
      sub: 'Probar comandero de salón',
      onClick: () => onSwitchRoleView('mesero'),
    },
    {
      id: 'sim_delivery',
      icon: 'two_wheeler',
      title: 'Simular Vista Domiciliario',
      sub: 'Probar ruta de entregas',
      onClick: () => onSwitchRoleView('domiciliario'),
    },
    ...(onBackToPc
      ? [
          {
            id: 'back_super',
            icon: 'admin_panel_settings',
            title: 'Volver a Consola Super Admin',
            sub: 'Regresar a flota multi-tenant',
            onClick: onBackToPc,
          },
        ]
      : []),
  ].filter(
    (item) =>
      !hubQuery.trim() ||
      item.title.toLowerCase().includes(hubQuery.toLowerCase()) ||
      item.sub.toLowerCase().includes(hubQuery.toLowerCase())
  );

  return (
    <FieldOpsShell
      userName={activeUserName}
      userSubtitle={`Admin • ${clientData?.name || 'Sede Activa'}`}
      onLogout={onLogout}
      dockItems={dockItems}
      headerRight={
        <NotificationBell
          clientId={clientId}
          onConnectWhatsApp={() => {}}
          onNavigateTab={handleNotificationNavigate}
        />
      }
    >
      {/* TAB 1: INICIO — PULSO EJECUTIVO */}
      {activeTab === 'inicio' && (
        <div className="space-y-3.5">
          {/* Hero Oscuro Ventas de Hoy */}
          <div className="bg-[#121417] text-white rounded-2xl p-4 shadow-[0_6px_16px_rgba(18,20,23,0.16)]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/65">
                Ventas de Hoy
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#22C55E]/20 text-[#86EFAC] text-[10px] font-bold">
                ● {todayInvoices.length} facturas
              </span>
            </div>

            {loading ? (
              <p className="text-xs text-white/60 py-3">Consultando pulso en vivo...</p>
            ) : (
              <>
                <div className="font-mono text-2xl font-extrabold text-white mt-1 tracking-tight">
                  ${Math.round(todayRevenue).toLocaleString('es-CO')}
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-white/10 text-[10.5px]">
                  <div>
                    <span className="text-white/55 block">Efectivo</span>
                    <strong className="font-mono text-white">
                      ${Math.round(todayCash).toLocaleString('es-CO')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-white/55 block">Transf.</span>
                    <strong className="font-mono text-white">
                      ${Math.round(todayTransfer).toLocaleString('es-CO')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-white/55 block">Crédito/Otros</span>
                    <strong className="font-mono text-white">
                      ${Math.round(todayOther).toLocaleString('es-CO')}
                    </strong>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Tira de Urgencia Accionable: Solicitudes IA Pendientes */}
          {pendingAiCount > 0 ? (
            <button
              type="button"
              onClick={() => {
                setActiveTab('aprobar');
                setApproveSubTab('pending');
              }}
              className="w-full text-left bg-[#FEF2F2] border-[1.5px] border-[#FCA5A5] border-l-[5px] border-l-[#D9381E] rounded-2xl p-3.5 flex items-center justify-between gap-2 cursor-pointer shadow-xs"
            >
              <div>
                <p className="text-xs font-extrabold text-[#991B1B]">
                  ⚡ {pendingAiCount} solicitud(es) IA esperando tu aprobación
                </p>
                <p className="text-[11px] text-[#7F1D1D] mt-0.5">
                  Toca aquí para revisar y aprobar en 1 clic con registro contable.
                </p>
              </div>
              <span className="material-symbols-outlined text-[#D9381E] text-[22px] shrink-0">
                chevron_right
              </span>
            </button>
          ) : (
            <div className="bg-[#E7F6EC] border border-[#86EFAC] rounded-2xl px-3.5 py-2.5 flex items-center gap-2">
              <span className="material-symbols-outlined text-[#15803D] text-[18px]">verified</span>
              <span className="text-[11.5px] font-bold text-[#14532D]">
                Sin aprobaciones IA pendientes. Todo al día.
              </span>
            </div>
          )}

          {/* KPIs Rápidos 2x2 */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab('finanzas');
                setFinanceSubTab('cartera');
              }}
              className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-3.5 text-left cursor-pointer"
            >
              <span className="text-[10px] font-extrabold uppercase text-[#5F5C55] block">
                Cartera Pendiente
              </span>
              <strong className="font-mono text-base font-extrabold text-[#D9381E] block mt-1">
                ${Math.round(pendingCarteraTotal).toLocaleString('es-CO')}
              </strong>
              <span className="text-[10px] font-bold text-[#5F5C55]">{pendingCartera.length} cuentas →</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('operacion');
                setOpsSubTab('envios');
              }}
              className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-3.5 text-left cursor-pointer"
            >
              <span className="text-[10px] font-extrabold uppercase text-[#5F5C55] block">
                Envíos Activos
              </span>
              <strong className="font-mono text-base font-extrabold text-[#121417] block mt-1">
                {pendingDeliveriesCount}
              </strong>
              <span className="text-[10px] font-bold text-[#15803D]">Ver entregas →</span>
            </button>
          </div>

          {/* Acciones Rápidas ERP desde Celular */}
          {onOpenErpModule && quickStartModules.length > 0 && (
            <div>
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#5F5C55] block mb-1.5 px-0.5">
                Acciones Rápidas POS & ERP
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {quickStartModules.map((mod) => (
                  <button
                    key={mod.key}
                    type="button"
                    onClick={() => onOpenErpModule(mod.key)}
                    className="bg-white border-[1.5px] border-[#E2DFD7] hover:border-[#121417] rounded-2xl p-3 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${mod.accentBg} ${mod.accentColor}`}>
                      <span className="material-symbols-outlined text-[19px]">{mod.icon}</span>
                    </div>
                    <div className="min-w-0">
                      <strong className="text-xs font-extrabold text-[#121417] block truncate">
                        {mod.key === 'facturacion' ? '+ Nueva Venta' : mod.shortLabel}
                      </strong>
                      <span className="text-[10px] text-[#5F5C55] block truncate">{mod.description}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Acciones Rápidas 2x2 */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab('aprobar');
                setApproveSubTab('pending');
              }}
              className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-3 flex items-center gap-2.5 text-left cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-[#FEE2E2] text-[#D9381E] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[19px]">fact_check</span>
              </div>
              <div className="min-w-0">
                <strong className="text-xs font-extrabold text-[#121417] block truncate">Aprobar IA</strong>
                <span className="text-[10px] text-[#5F5C55] block truncate">Correcciones</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('aprobar');
                setApproveSubTab('chat');
              }}
              className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-3 flex items-center gap-2.5 text-left cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-[#121417] text-[#FF6B52] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[19px]">smart_toy</span>
              </div>
              <div className="min-w-0">
                <strong className="text-xs font-extrabold text-[#121417] block truncate">Chat IA</strong>
                <span className="text-[10px] text-[#5F5C55] block truncate">Soporte operativo</span>
              </div>
            </button>
          </div>

          {/* Últimas Ventas */}
          <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#5F5C55]">
                Últimas Ventas
              </span>
              <button
                type="button"
                onClick={loadExecutivePulse}
                className="text-[11px] font-bold text-[#D9381E] bg-transparent border-0 cursor-pointer"
              >
                Refrescar
              </button>
            </div>
            {validInvoices.length === 0 ? (
              <p className="text-xs text-[#5F5C55] text-center py-3">Sin ventas registradas aún.</p>
            ) : (
              <div className="divide-y divide-[#ECEAE3]">
                {validInvoices.slice(0, 5).map((inv) => (
                  <div key={inv.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-[#121417] truncate">{inv.customer_name}</p>
                      <p className="font-mono text-[10px] text-[#5F5C55]">#{inv.invoice_number}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-extrabold text-[#121417]">
                        ${Math.round(parseFloat(String(inv.total_amount)) || 0).toLocaleString('es-CO')}
                      </p>
                      <span
                        className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full ${
                          inv.status === 'paid'
                            ? 'bg-[#E7F6EC] text-[#0F763A]'
                            : 'bg-[#FEF3C7] text-[#B45309]'
                        }`}
                      >
                        {inv.status === 'paid' ? 'Pagada' : 'Pendiente'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: APROBAR IA (CENTRO DE CORRECCIONES + CHAT SOPORTE IA) */}
      {activeTab === 'aprobar' && (
        <div className="space-y-3">
          {/* Sub-pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {[
              { id: 'pending', label: `Pendientes (${pendingAiCount})` },
              { id: 'approved', label: 'Aprobadas' },
              { id: 'rejected', label: 'Rechazadas' },
              { id: 'chat', label: '🤖 Chat IA' },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setApproveSubTab(pill.id as any)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap border cursor-pointer transition ${
                  approveSubTab === pill.id
                    ? 'bg-[#121417] text-white border-[#121417]'
                    : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {actionBanner && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 ${
                actionBanner.type === 'success'
                  ? 'bg-[#E7F6EC] text-[#14532D] border border-[#86EFAC]'
                  : 'bg-[#FEF2F2] text-[#991B1B] border border-[#FCA5A5]'
              }`}
            >
              <span>{actionBanner.text}</span>
              <button
                type="button"
                onClick={() => setActionBanner(null)}
                className="bg-transparent border-0 text-current font-extrabold cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {approveSubTab === 'chat' ? (
            <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl overflow-hidden">
              <LinkSoporteIA clientId={clientId} />
            </div>
          ) : loadingAi ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              Cargando solicitudes de Soporte IA...
            </div>
          ) : filteredAiRequests.length === 0 ? (
            <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-6 text-center space-y-2">
              <span className="material-symbols-outlined text-[30px] text-[#15803D]">
                check_circle
              </span>
              <p className="text-xs font-bold text-[#121417]">
                {approveSubTab === 'pending'
                  ? 'No hay solicitudes pendientes por aprobar.'
                  : 'No hay solicitudes en esta categoría.'}
              </p>
              <button
                type="button"
                onClick={() => loadAiRequests('all')}
                className="px-3 py-1.5 rounded-lg bg-[#121417] text-white text-[11px] font-bold border-0 cursor-pointer"
              >
                Actualizar lista
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAiRequests.map((req) => (
                <ChangeRequestCard
                  key={req.id}
                  request={req}
                  isAdminReviewer={true}
                  onReview={handleReviewDecision}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: FINANZAS (CARTERA + FACTURAS HOY) */}
      {activeTab === 'finanzas' && (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFinanceSubTab('cartera')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                financeSubTab === 'cartera'
                  ? 'bg-[#121417] text-white border-[#121417]'
                  : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
              }`}
            >
              Cartera ({pendingCartera.length})
            </button>
            <button
              type="button"
              onClick={() => setFinanceSubTab('facturas')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                financeSubTab === 'facturas'
                  ? 'bg-[#121417] text-white border-[#121417]'
                  : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
              }`}
            >
              Facturas Hoy ({todayInvoices.length})
            </button>
            {onOpenErpModule && permittedErpModules.some((m) => m.key === 'facturacion') && (
              <button
                type="button"
                onClick={() => onOpenErpModule('facturacion')}
                className="ml-auto px-3 py-1.5 rounded-xl text-[11px] font-bold bg-[#D9381E] text-white border-0 cursor-pointer shrink-0"
              >
                + Facturar POS
              </button>
            )}
          </div>

          {financeSubTab === 'cartera' ? (
            <>
              <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-extrabold uppercase text-[#5F5C55] block">
                    Total por Cobrar
                  </span>
                  <strong className="font-mono text-xl font-extrabold text-[#D9381E]">
                    ${Math.round(pendingCarteraTotal).toLocaleString('es-CO')} COP
                  </strong>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#FEF3C7] text-[#B45309] text-xs font-bold">
                  {pendingCartera.length} cuentas
                </span>
              </div>

              {pendingCartera.length === 0 ? (
                <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
                  ¡Excelente! No hay cuentas pendientes en cartera.
                </div>
              ) : (
                pendingCartera.slice(0, 20).map((inv) => {
                  const badge = inv.payment_method ? getPaymentMethodMeta(inv.payment_method) : null;
                  return (
                    <div
                      key={inv.id}
                      className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-3.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-extrabold text-[#121417] truncate">
                          {inv.customer_name}
                        </p>
                        <p className="font-mono text-[11px] text-[#5F5C55]">
                          Factura #{inv.invoice_number}
                        </p>
                        {badge && (
                          <span className="inline-block text-[9.5px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-[#F2F1ED] text-[#3F3D38]">
                            {badge.label}
                          </span>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <strong className="font-mono text-sm font-extrabold text-[#D9381E] block">
                          ${Math.round(parseFloat(String(inv.balance_due ?? inv.total_amount)) || 0).toLocaleString('es-CO')}
                        </strong>
                        <span className="text-[10px] font-bold text-[#B45309]">Saldo pendiente</span>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          ) : (
            <div className="space-y-2.5">
              {todayInvoices.length === 0 ? (
                <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
                  Sin facturas emitidas hoy.
                </div>
              ) : (
                todayInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-3.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[#121417] truncate">
                        {inv.customer_name}
                      </p>
                      <p className="font-mono text-[11px] text-[#5F5C55]">#{inv.invoice_number}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <strong className="font-mono text-sm font-extrabold text-[#121417] block">
                        ${Math.round(parseFloat(String(inv.total_amount)) || 0).toLocaleString('es-CO')}
                      </strong>
                      <span className="text-[10px] font-bold text-[#15803D]">
                        {inv.status === 'paid' ? 'Pagada' : 'Crédito / Pend.'}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: OPERACIÓN (STOCK + ENVÍOS) */}
      {activeTab === 'operacion' && (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOpsSubTab('stock')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                opsSubTab === 'stock'
                  ? 'bg-[#121417] text-white border-[#121417]'
                  : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
              }`}
            >
              Stock / SKU
            </button>
            <button
              type="button"
              onClick={() => setOpsSubTab('envios')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                opsSubTab === 'envios'
                  ? 'bg-[#121417] text-white border-[#121417]'
                  : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
              }`}
            >
              Envíos ({pendingDeliveriesCount})
            </button>
            {onOpenErpModule && permittedErpModules.some((m) => m.key === (opsSubTab === 'stock' ? 'inventario' : 'domicilios')) && (
              <button
                type="button"
                onClick={() => onOpenErpModule(opsSubTab === 'stock' ? 'inventario' : 'domicilios')}
                className="ml-auto px-3 py-1.5 rounded-xl text-[11px] font-bold bg-[#121417] text-white border-0 cursor-pointer shrink-0"
              >
                Abrir Completo →
              </button>
            )}
          </div>

          <div className="rounded-2xl overflow-hidden">
            {opsSubTab === 'stock' ? (
              <UniversalStockSearchWidget clientId={clientId} />
            ) : (
              <TodayDeliveriesWidget clientId={clientId} limit={12} />
            )}
          </div>
        </div>
      )}

      {/* TAB 5: MÁS (HUB + SIMULAR VISTAS + ACCESOS) */}
      {activeTab === 'mas' && (
        <div className="space-y-3">
          <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-xl px-3 py-2.5 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-[#5F5C55]">search</span>
            <input
              type="text"
              value={hubQuery}
              onChange={(e) => setHubQuery(e.target.value)}
              placeholder="Buscar acceso o vista..."
              className="w-full bg-transparent border-0 outline-none text-xs font-medium text-[#121417]"
            />
          </div>

          <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl divide-y divide-[#EFECE5]">
            {hubLinks.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="w-full p-3.5 flex items-center justify-between gap-2 bg-transparent border-0 cursor-pointer text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#F2F1ED] text-[#121417] flex items-center justify-center shrink-0">
                    {item.id === 'erp_modo_guia' ? (
                      <FrantBotMascot size={26} animateFloat={false} />
                    ) : (
                      <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <strong className="text-xs font-extrabold text-[#121417] block truncate">
                      {item.title}
                    </strong>
                    <span className="text-[10.5px] text-[#5F5C55] block truncate">{item.sub}</span>
                  </div>
                </div>
                <span className="material-symbols-outlined text-[#9CA3AF] text-[18px] shrink-0">
                  chevron_right
                </span>
              </button>
            ))}

            <button
              type="button"
              onClick={onLogout}
              className="w-full p-3.5 flex items-center justify-between gap-2 bg-transparent border-0 cursor-pointer text-left"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]">logout</span>
                </div>
                <div>
                  <strong className="text-xs font-extrabold text-[#B91C1C] block">Cerrar Sesión</strong>
                  <span className="text-[10.5px] text-[#5F5C55]">Salir de {clientData?.name || 'la tienda'}</span>
                </div>
              </div>
              <span className="material-symbols-outlined text-[#9CA3AF] text-[18px]">chevron_right</span>
            </button>
          </div>
        </div>
      )}
    </FieldOpsShell>
  );
};
