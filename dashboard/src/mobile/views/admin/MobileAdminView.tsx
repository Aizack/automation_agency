import React, { useState, useEffect } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { NotificationBell } from '../../../components/NotificationBell';
import { UniversalStockSearchWidget } from '../../../modulos/Inventario/widgets/UniversalStockSearchWidget';
import { TodayDeliveriesWidget } from '../../../modulos/Domicilios/widgets/TodayDeliveriesWidget';
import { FieldOpsShell } from '../../components/FieldOpsShell';
import type { FieldOpsDockItem } from '../../components/FieldOpsShell';

interface MobileAdminViewProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  onLogout: () => void;
  onSwitchRoleView: (role: string) => void;
  onBackToPc?: () => void;
}

interface QuickInvoice {
  id: string;
  invoice_number: string;
  customer_name: string;
  total_amount: string | number;
  balance_due?: string | number;
  status: string;
  created_at: string;
}

export const MobileAdminView: React.FC<MobileAdminViewProps> = ({
  clientId,
  clientData,
  activeUserName,
  onLogout,
  onSwitchRoleView,
}) => {
  const [activeTab, setActiveTab] = useState<'resumen' | 'stock' | 'envios' | 'cartera'>('resumen');
  const [invoices, setInvoices] = useState<QuickInvoice[]>([]);
  const [pendingDeliveriesCount, setPendingDeliveriesCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadExecutivePulse = async () => {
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
  };

  useEffect(() => {
    loadExecutivePulse();
  }, [clientId]);

  const todayStr = new Date().toISOString().split('T')[0];
  const validInvoices = invoices.filter((i) => i.status !== 'annulled' && i.status !== 'anulada');
  const todayInvoices = validInvoices.filter((i) => (i.created_at || '').startsWith(todayStr));
  const todayRevenue = todayInvoices.reduce((s, i) => s + (parseFloat(String(i.total_amount)) || 0), 0);

  const pendingCartera = validInvoices.filter((i) => i.status !== 'paid');
  const pendingCarteraTotal = pendingCartera.reduce(
    (s, i) => s + (parseFloat(String(i.balance_due ?? i.total_amount)) || 0),
    0
  );

  const dockItems: FieldOpsDockItem[] = [
    {
      id: 'resumen',
      icon: 'dashboard',
      label: 'Resumen',
      active: activeTab === 'resumen',
      onClick: () => setActiveTab('resumen'),
    },
    {
      id: 'stock',
      icon: 'inventory_2',
      label: 'Stock',
      active: activeTab === 'stock',
      onClick: () => setActiveTab('stock'),
    },
    {
      id: 'envios',
      icon: 'two_wheeler',
      label: 'Envíos',
      badge: pendingDeliveriesCount,
      active: activeTab === 'envios',
      onClick: () => setActiveTab('envios'),
    },
    {
      id: 'cartera',
      icon: 'account_balance_wallet',
      label: 'Cartera',
      badge: pendingCartera.length,
      active: activeTab === 'cartera',
      onClick: () => setActiveTab('cartera'),
    },
  ];

  return (
    <FieldOpsShell
      userName={activeUserName}
      userSubtitle={`Admin • Consulta Rápida (${clientData?.name || 'Local'})`}
      onLogout={onLogout}
      dockItems={dockItems}
      headerRight={
        <NotificationBell
          clientId={clientId}
          onConnectWhatsApp={() => {}}
          onNavigateTab={() => {}}
        />
      }
      headerExtra={
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/60">
            Probar Vista:
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSwitchRoleView('empleado')}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold border-0 cursor-pointer"
            >
              👤 Empleado
            </button>
            <button
              type="button"
              onClick={() => onSwitchRoleView('mesero')}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold border-0 cursor-pointer"
            >
              🛎️ Mesero
            </button>
            <button
              type="button"
              onClick={() => onSwitchRoleView('domiciliario')}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold border-0 cursor-pointer"
            >
              🛵 Repartidor
            </button>
          </div>
        </div>
      }
    >
      {/* TAB 1: RESUMEN EJECUTIVO */}
      {activeTab === 'resumen' && (
        <div className="space-y-4">
          <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B7280]">
                Pulso del Negocio Hoy
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#E7F6EC] text-[#0F763A] text-[10px] font-bold">
                ● En Vivo
              </span>
            </div>

            {loading ? (
              <p className="text-xs text-[#6B7280] text-center py-4">Consultando métricas...</p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-[#F7F6F2] border border-[#E7E5DE] rounded-xl p-3">
                  <span className="text-[10px] font-bold uppercase text-[#6B7280] block">Ventas Hoy</span>
                  <strong className="font-mono text-base font-extrabold text-[#121417] block mt-0.5">
                    ${Math.round(todayRevenue).toLocaleString('es-CO')}
                  </strong>
                  <span className="text-[10px] font-bold text-[#15803D]">
                    {todayInvoices.length} facturas
                  </span>
                </div>

                <div className="bg-[#F7F6F2] border border-[#E7E5DE] rounded-xl p-3">
                  <span className="text-[10px] font-bold uppercase text-[#6B7280] block">Cartera Pendiente</span>
                  <strong className="font-mono text-base font-extrabold text-[#D9381E] block mt-0.5">
                    ${Math.round(pendingCarteraTotal).toLocaleString('es-CO')}
                  </strong>
                  <span className="text-[10px] text-[#6B7280]">
                    {pendingCartera.length} cuentas
                  </span>
                </div>

                <div
                  onClick={() => setActiveTab('envios')}
                  className="bg-[#F7F6F2] border border-[#E7E5DE] rounded-xl p-3 cursor-pointer"
                >
                  <span className="text-[10px] font-bold uppercase text-[#6B7280] block">Domicilios Activos</span>
                  <strong className="font-mono text-base font-extrabold text-[#121417] block mt-0.5">
                    {pendingDeliveriesCount}
                  </strong>
                  <span className="text-[10px] font-bold text-[#15803D]">Ver ruta →</span>
                </div>

                <div
                  onClick={() => setActiveTab('stock')}
                  className="bg-[#F7F6F2] border border-[#E7E5DE] rounded-xl p-3 cursor-pointer"
                >
                  <span className="text-[10px] font-bold uppercase text-[#6B7280] block">Consulta Stock</span>
                  <strong className="text-sm font-extrabold text-[#121417] block mt-1">
                    Buscar SKU
                  </strong>
                  <span className="text-[10px] font-bold text-[#D9381E]">Abrir buscador →</span>
                </div>
              </div>
            )}
          </div>

          {/* Últimas Facturas del Día */}
          <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B7280]">
                Últimas Ventas Registradas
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
              <p className="text-xs text-[#6B7280] text-center py-4">Sin ventas registradas aún.</p>
            ) : (
              <div className="divide-y divide-[#ECEAE3]">
                {validInvoices.slice(0, 6).map((inv) => (
                  <div key={inv.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-[#121417] truncate">{inv.customer_name}</p>
                      <p className="font-mono text-[10px] text-[#6B7280]">#{inv.invoice_number}</p>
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

      {/* TAB 2: STOCK RÁPIDO (WIDGET MODULAR) */}
      {activeTab === 'stock' && (
        <div className="rounded-2xl overflow-hidden">
          <UniversalStockSearchWidget clientId={clientId} />
        </div>
      )}

      {/* TAB 3: DOMICILIOS DEL DÍA (WIDGET MODULAR) */}
      {activeTab === 'envios' && (
        <div className="rounded-2xl overflow-hidden">
          <TodayDeliveriesWidget clientId={clientId} limit={12} />
        </div>
      )}

      {/* TAB 4: CARTERA PENDIENTE (TARJETAS MÓVILES) */}
      {activeTab === 'cartera' && (
        <div className="space-y-3">
          <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-extrabold uppercase text-[#6B7280] block">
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
            <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-6 text-center text-xs text-[#6B7280]">
              ¡Excelente! No hay cuentas pendientes en cartera.
            </div>
          ) : (
            pendingCartera.slice(0, 15).map((inv) => (
              <div
                key={inv.id}
                className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-4 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#121417] truncate">{inv.customer_name}</p>
                  <p className="font-mono text-[11px] text-[#6B7280]">Factura #{inv.invoice_number}</p>
                </div>
                <div className="text-right shrink-0">
                  <strong className="font-mono text-sm font-extrabold text-[#D9381E] block">
                    ${Math.round(parseFloat(String(inv.balance_due ?? inv.total_amount)) || 0).toLocaleString('es-CO')}
                  </strong>
                  <span className="text-[10px] font-bold text-[#B45309]">Saldo pendiente</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </FieldOpsShell>
  );
};
