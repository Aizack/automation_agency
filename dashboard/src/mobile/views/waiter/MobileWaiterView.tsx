import React, { useState, useEffect, useRef } from 'react';
import { BottomSheet } from '@astryxdesign/core';
import { authFetch as fetch } from '../../../utils/api';
import { playAlertSound } from '../../utils/audioAlert';
import { FieldOpsShell } from '../../components/FieldOpsShell';
import type { FieldOpsDockItem } from '../../components/FieldOpsShell';

interface MobileWaiterViewProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  shiftStatus: string;
  shiftTimer: string;
  onLogout: () => void;
  onGoToEmployeePortal?: () => void;
}

interface TableItem {
  id: string;
  table_number: string;
  zone: string;
  capacity: number;
  status: 'free' | 'occupied' | 'waiting_food' | 'served' | 'billing';
  waiter_id?: string;
  waiter_name?: string;
}

interface OrderItem {
  id: string;
  order_number: string;
  table_id?: string;
  table_number?: string;
  zone?: string;
  waiter_name?: string;
  status: 'pending' | 'in_preparation' | 'ready' | 'delivered' | 'cancelled';
  items: Array<{ name?: string; product_name?: string; quantity: number; price?: number; notes?: string }>;
  notes?: string;
  created_at: string;
}

export const MobileWaiterView: React.FC<MobileWaiterViewProps> = ({
  clientId,
  clientData,
  activeUserName,
  onLogout,
  onGoToEmployeePortal,
}) => {
  const [tables, setTables] = useState<TableItem[]>([]);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [selectedTable, setSelectedTable] = useState<TableItem | null>(null);
  const [isTableSheetOpen, setIsTableSheetOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const previousPendingCount = useRef<number>(-1);
  const previousReadyCount = useRef<number>(-1);

  const fetchTablesAndOrders = async () => {
    try {
      const [tRes, oRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/restaurant/tables`),
        fetch(`/api/clients/${clientId}/restaurant/kds?includeDelivered=true`),
      ]);
      const tData = await tRes.json();
      const oData = await oRes.json();

      if (tData.success) setTables(tData.tables || []);
      if (oData.success) {
        const fetchedOrders: OrderItem[] = (oData.orders || []).map((o: any) => ({
          ...o,
          items: typeof o.items === 'string' ? JSON.parse(o.items) : o.items || [],
        }));

        const pendingOrders = fetchedOrders.filter((o) => o.status === 'pending');
        const readyOrders = fetchedOrders.filter((o) => o.status === 'ready');

        if (pendingOrders.length > previousPendingCount.current && previousPendingCount.current >= 0) {
          playAlertSound('new_order');
        }
        if (readyOrders.length > previousReadyCount.current && previousReadyCount.current >= 0) {
          playAlertSound('kitchen_ready');
        }

        previousPendingCount.current = pendingOrders.length;
        previousReadyCount.current = readyOrders.length;
        setOrders(fetchedOrders);
      }
    } catch (err) {
      console.error('[MobileWaiterView] Error fetching data:', err);
    }
  };

  useEffect(() => {
    fetchTablesAndOrders();
    const interval = setInterval(fetchTablesAndOrders, 4000);
    return () => clearInterval(interval);
  }, [clientId]);

  const handleConfirmOrder = async (orderId: string, tableId?: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/restaurant/kds/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'in_preparation' }),
      });
      const data = await res.json();
      if (data.success) {
        if (tableId) {
          await fetch(`/api/clients/${clientId}/restaurant/tables/${tableId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'waiting_food' }),
          });
        }
        playAlertSound('success');
        await fetchTablesAndOrders();
        setIsTableSheetOpen(false);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleMarkDelivered = async (orderId: string, tableId?: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/restaurant/kds/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'delivered' }),
      });
      const data = await res.json();
      if (data.success) {
        if (tableId) {
          await fetch(`/api/clients/${clientId}/restaurant/tables/${tableId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'served' }),
          });
        }
        playAlertSound('success');
        await fetchTablesAndOrders();
        setIsTableSheetOpen(false);
      }
    } finally {
      setLoading(false);
    }
  };

  const readyAlerts = orders.filter((o) => o.status === 'ready');
  const pendingQrAlerts = orders.filter((o) => o.status === 'pending');

  const occupiedCount = tables.filter((t) => t.status !== 'free').length;
  const servedCount = tables.filter((t) => t.status === 'served').length;

  const selectedTableOrders = selectedTable
    ? orders.filter(
        (o) =>
          o.table_id === selectedTable.id ||
          String(o.table_number) === String(selectedTable.table_number)
      )
    : [];

  const dockItems: FieldOpsDockItem[] = [
    ...(onGoToEmployeePortal
      ? [
          {
            id: 'turno',
            icon: 'schedule',
            label: 'Mi Turno',
            active: false,
            onClick: onGoToEmployeePortal,
          },
        ]
      : []),
    {
      id: 'mesas',
      icon: 'table_restaurant',
      label: 'Mesas',
      badge: readyAlerts.length + pendingQrAlerts.length,
      active: true,
      onClick: () => {},
    },
  ];

  return (
    <FieldOpsShell
      userName={activeUserName}
      userSubtitle={`Mesero de Salón • ${clientData?.name || 'Restaurante'}`}
      onLogout={onLogout}
      dockItems={dockItems}
      headerRight={
        <button
          type="button"
          onClick={fetchTablesAndOrders}
          className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center border-0 cursor-pointer transition"
          title="Actualizar Mesas"
        >
          <span className="material-symbols-outlined text-[18px]">refresh</span>
        </button>
      }
    >
      {/* 1. Alertas Prioritarias de Cocina (Listo para Servir) */}
      {readyAlerts.map((ord) => (
        <div
          key={ord.id}
          className="rounded-2xl p-4 bg-gradient-to-br from-[#0F763A] to-[#15803D] text-white shadow-md flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/85 block">
              🔔 LISTO EN COCINA
            </span>
            <p className="text-base font-extrabold truncate mt-0.5">
              Mesa #{ord.table_number || 'Salón'} — {ord.order_number}
            </p>
            <p className="text-[11px] text-white/90 truncate">
              {ord.items.map((i) => `${i.quantity}x ${i.product_name || i.name}`).join(', ')}
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleMarkDelivered(ord.id, ord.table_id)}
            className="px-3.5 py-2.5 rounded-xl bg-white text-[#0F763A] font-extrabold text-xs uppercase border-0 cursor-pointer shrink-0 shadow-sm"
          >
            Entregar
          </button>
        </div>
      ))}

      {/* 2. Alertas de Pedidos QR sin confirmar */}
      {pendingQrAlerts.map((ord) => (
        <div
          key={ord.id}
          className="rounded-2xl p-4 bg-[#FEF3C7] border-2 border-[#D97706] text-[#121417] shadow-xs flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#B45309] block">
              📲 PEDIDO QR NUEVO
            </span>
            <p className="text-sm font-extrabold truncate">
              Mesa #{ord.table_number || 'Salón'} — {ord.order_number}
            </p>
            <p className="text-[11px] text-[#78350F] truncate">
              {ord.items.map((i) => `${i.quantity}x ${i.product_name || i.name}`).join(', ')}
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleConfirmOrder(ord.id, ord.table_id)}
            className="px-3 py-2.5 rounded-xl bg-[#D9381E] text-white font-extrabold text-xs uppercase border-0 cursor-pointer shrink-0"
          >
            Confirmar
          </button>
        </div>
      ))}

      {/* 3. KPIs de Salón */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-3 text-center">
          <div className="text-xl font-extrabold text-[#D9381E]">{occupiedCount}</div>
          <div className="text-[10px] font-bold uppercase text-[#6B7280]">Ocupadas</div>
        </div>
        <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-3 text-center">
          <div className="text-xl font-extrabold text-[#15803D]">{readyAlerts.length}</div>
          <div className="text-[10px] font-bold uppercase text-[#6B7280]">Por Servir</div>
        </div>
        <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-3 text-center">
          <div className="text-xl font-extrabold text-[#7E22CE]">{servedCount}</div>
          <div className="text-[10px] font-bold uppercase text-[#6B7280]">Servidas</div>
        </div>
      </div>

      {/* 4. Mapa de Mesas (2 Columnas) */}
      <section>
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B7280] block mb-2 px-0.5">
          Mapa de Mesas ({tables.length})
        </span>

        <div className="grid grid-cols-2 gap-2.5">
          {tables.map((t) => {
            const tableOrders = orders.filter(
              (o) =>
                (o.table_id === t.id || String(o.table_number) === String(t.table_number)) &&
                o.status !== 'cancelled'
            );
            const hasReady = tableOrders.some((o) => o.status === 'ready');
            const hasPending = tableOrders.some((o) => o.status === 'pending');

            const borderAccent = hasReady
              ? 'border-l-4 border-l-[#15803D]'
              : hasPending
                ? 'border-l-4 border-l-[#D97706]'
                : t.status === 'served'
                  ? 'border-l-4 border-l-[#7E22CE]'
                  : t.status !== 'free'
                    ? 'border-l-4 border-l-[#D9381E]'
                    : '';

            const pillClass = hasReady
              ? 'bg-[#E7F6EC] text-[#0F763A]'
              : hasPending
                ? 'bg-[#FEF3C7] text-[#B45309]'
                : t.status === 'served'
                  ? 'bg-[#F3E8FF] text-[#7E22CE]'
                  : t.status === 'free'
                    ? 'bg-[#ECEEF1] text-[#4B5563]'
                    : 'bg-[#FEE2E2] text-[#B91C1C]';

            const pillLabel = hasReady
              ? 'Listo'
              : hasPending
                ? 'QR Nuevo'
                : t.status === 'served'
                  ? 'Servida'
                  : t.status === 'waiting_food'
                    ? 'Cocina'
                    : t.status === 'free'
                      ? 'Libre'
                      : 'Ocupada';

            return (
              <div
                key={t.id}
                onClick={() => {
                  setSelectedTable(t);
                  setIsTableSheetOpen(true);
                }}
                className={`bg-white border-[1.5px] border-[#E3E1DA] ${borderAccent} rounded-2xl p-3.5 shadow-xs cursor-pointer active:scale-[0.98] transition flex flex-col justify-between gap-2.5`}
              >
                <div className="flex items-center justify-between gap-1">
                  <strong className="text-sm font-extrabold text-[#121417] truncate">
                    Mesa #{t.table_number}
                  </strong>
                  <span className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${pillClass}`}>
                    {pillLabel}
                  </span>
                </div>
                <div className="text-[11px] text-[#6B7280]">
                  {t.capacity}p • {t.zone || 'Salón'}
                </div>
                <div className="text-[11px] font-bold text-[#121417] bg-[#F7F6F2] rounded-xl py-1.5 text-center">
                  {tableOrders.length > 0 ? `Ver ${tableOrders.length} comanda(s)` : 'Abrir detalle'}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. BottomSheet Detalle de Mesa */}
      {selectedTable && (
        <BottomSheet
          label={`Mesa #${selectedTable.table_number}`}
          isOpen={isTableSheetOpen}
          onOpenChange={(open) => setIsTableSheetOpen(open)}
          height="78vh"
        >
          <div className="p-4 bg-[#F2F1ED] text-[#121417] font-sans space-y-3 h-full overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E3E1DA] pb-3">
              <div>
                <h2 className="text-lg font-extrabold">Mesa #{selectedTable.table_number}</h2>
                <span className="text-xs text-[#6B7280]">{selectedTable.zone || 'Salón Principal'}</span>
              </div>
              <span className="px-3 py-1 rounded-full bg-white border border-[#E3E1DA] text-xs font-bold">
                {selectedTable.status}
              </span>
            </div>

            {selectedTableOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E3E1DA] p-6 text-center text-xs text-[#6B7280]">
                No hay comandas activas para esta mesa.
              </div>
            ) : (
              selectedTableOrders.map((ord) => (
                <div key={ord.id} className="bg-white rounded-2xl border-[1.5px] border-[#E3E1DA] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-extrabold text-sm">{ord.order_number}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F7F6F2] text-[10.5px] font-bold">
                      {ord.status}
                    </span>
                  </div>

                  <div className="bg-[#F7F6F2] rounded-xl p-3 space-y-1.5 text-xs font-mono">
                    {ord.items.map((it, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>{it.quantity}x {it.product_name || it.name}</span>
                        <strong>${(parseFloat(String(it.price || 0)) * it.quantity).toLocaleString('es-CO')}</strong>
                      </div>
                    ))}
                  </div>

                  {ord.status === 'pending' && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleConfirmOrder(ord.id, selectedTable.id)}
                      className="w-full py-3 rounded-xl bg-[#D9381E] text-white font-extrabold text-xs uppercase border-0 cursor-pointer"
                    >
                      ✅ Confirmar y Enviar a Cocina
                    </button>
                  )}

                  {ord.status === 'ready' && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleMarkDelivered(ord.id, selectedTable.id)}
                      className="w-full py-3 rounded-xl bg-[#15803D] text-white font-extrabold text-xs uppercase border-0 cursor-pointer"
                    >
                      🍽️ Marcar Plato Entregado en Mesa
                    </button>
                  )}

                  {ord.status === 'delivered' && (
                    <div className="rounded-xl bg-[#F3E8FF] text-[#7E22CE] p-2.5 text-center text-xs font-bold">
                      ✓ Servido en mesa — listo para facturar en caja.
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </BottomSheet>
      )}
    </FieldOpsShell>
  );
};
