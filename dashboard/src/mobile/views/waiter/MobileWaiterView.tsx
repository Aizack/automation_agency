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
  const [waiterTab, setWaiterTab] = useState<'salon' | 'listos'>('salon');
  const [tables, setTables] = useState<TableItem[]>([]);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [selectedTable, setSelectedTable] = useState<TableItem | null>(null);
  const [isTableSheetOpen, setIsTableSheetOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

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
        setBanner({ type: 'success', text: 'Pedido QR confirmado y enviado a cocina.' });
        await fetchTablesAndOrders();
        setIsTableSheetOpen(false);
      } else {
        setBanner({ type: 'error', text: data.error || 'No se pudo confirmar el pedido.' });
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
        setBanner({ type: 'success', text: 'Pedido marcado como servido en mesa.' });
        await fetchTablesAndOrders();
        setIsTableSheetOpen(false);
      } else {
        setBanner({ type: 'error', text: data.error || 'No se pudo marcar como servido.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleFreeTable = async (tableId: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/restaurant/tables/${tableId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'free' }),
      });
      const data = await res.json();
      if (data.success) {
        setBanner({ type: 'success', text: 'Mesa liberada correctamente.' });
        await fetchTablesAndOrders();
        setIsTableSheetOpen(false);
      }
    } finally {
      setLoading(false);
    }
  };

  const readyAlerts = orders.filter((o) => o.status === 'ready');
  const pendingQrAlerts = orders.filter((o) => o.status === 'pending');

  const getTableVisualState = (t: TableItem) => {
    const tableOrders = orders.filter(
      (o) => o.table_id === t.id || String(o.table_number) === String(t.table_number)
    );
    const hasReady = tableOrders.some((o) => o.status === 'ready');
    const hasQrNew = tableOrders.some((o) => o.status === 'pending');
    const hasCooking = tableOrders.some((o) => o.status === 'in_preparation') || t.status === 'waiting_food';
    const orderTotal = tableOrders
      .filter((o) => o.status !== 'cancelled')
      .reduce(
        (sum, o) =>
          sum + o.items.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 1), 0),
        0
      );

    if (hasReady) {
      return {
        label: 'Listo cocina',
        borderClass: 'border-l-[#15803D]',
        badgeClass: 'mobile-soft-green',
        total: orderTotal,
      };
    }
    if (hasQrNew) {
      return {
        label: 'Pedido QR nuevo',
        borderClass: 'border-l-[#D97706]',
        badgeClass: 'mobile-soft-amber',
        total: orderTotal,
      };
    }
    if (hasCooking || t.status === 'occupied' || t.status === 'billing') {
      return {
        label: hasCooking ? 'En cocina' : t.status === 'billing' ? 'Pide cuenta' : 'Ocupada',
        borderClass: 'border-l-[#D9381E]',
        badgeClass: 'mobile-soft-red',
        total: orderTotal,
      };
    }
    if (t.status === 'served') {
      return {
        label: 'Servida',
        borderClass: 'border-l-[#2563EB]',
        badgeClass: 'mobile-soft-blue',
        total: orderTotal,
      };
    }
    return {
      label: 'Libre',
      borderClass: 'border-l-[#D1D5DB]',
      badgeClass: 'bg-[#F2F1ED] text-[#5F5C55]',
      total: 0,
    };
  };

  const selectedTableOrders = selectedTable
    ? orders.filter(
        (o) =>
          o.table_id === selectedTable.id ||
          String(o.table_number) === String(selectedTable.table_number)
      )
    : [];

  // Dock fijo de 3 tabs: Salón | Listos | Mi Turno
  const dockItems: FieldOpsDockItem[] = [
    {
      id: 'salon',
      icon: 'table_restaurant',
      label: 'Salón',
      active: waiterTab === 'salon',
      onClick: () => setWaiterTab('salon'),
    },
    {
      id: 'listos',
      icon: 'notifications_active',
      label: 'Listos',
      badge: readyAlerts.length + pendingQrAlerts.length,
      active: waiterTab === 'listos',
      onClick: () => setWaiterTab('listos'),
    },
    {
      id: 'turno',
      icon: 'schedule',
      label: 'Mi Turno',
      active: false,
      onClick: () => onGoToEmployeePortal?.(),
    },
  ];

  return (
    <FieldOpsShell
      userName={activeUserName}
      userSubtitle={`Mesero de Salón · ${clientData?.name || 'Restaurante'}`}
      onLogout={onLogout}
      dockItems={dockItems}
      headerRight={
        <button
          type="button"
          onClick={fetchTablesAndOrders}
          className="mobile-header-glass-btn w-9 h-9 rounded-xl text-white flex items-center justify-center cursor-pointer"
          title="Actualizar Mesas"
        >
          <span className="material-symbols-outlined text-[18px]">refresh</span>
        </button>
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

      {/* TAB 1: SALÓN (Mapa de mesas en tarjetas con borde lateral de color) */}
      {waiterTab === 'salon' && (
        <div className="space-y-3">
          {readyAlerts.length > 0 && (
            <button
              type="button"
              onClick={() => setWaiterTab('listos')}
              className="w-full text-left rounded-2xl p-3.5 bg-[#15803D] text-white shadow-sm flex items-center justify-between gap-2 border-0 cursor-pointer"
            >
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/80 block">
                  🔔 Cocina lista para servir
                </span>
                <strong className="text-sm font-extrabold">
                  {readyAlerts.length} pedido(s) esperando entrega
                </strong>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-white text-[#15803D] text-xs font-extrabold shrink-0">
                Ver →
              </span>
            </button>
          )}

          {tables.length === 0 ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              No hay mesas configuradas en este restaurante.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {tables.map((t) => {
                const vis = getTableVisualState(t);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTable(t);
                      setIsTableSheetOpen(true);
                    }}
                    className={`bg-white border border-[#E2DFD7] border-l-4 ${vis.borderClass} rounded-2xl p-3.5 text-left space-y-2 shadow-xs cursor-pointer`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <strong className="text-sm font-extrabold text-[#121417] truncate">
                        Mesa {t.table_number}
                      </strong>
                      <span
                        className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full shrink-0 ${vis.badgeClass}`}
                      >
                        {vis.label}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#5F5C55] block truncate">
                      {t.capacity || 4} pers · {t.zone || 'Salón'}
                    </span>
                    {vis.total > 0 && (
                      <strong className="font-mono text-xs text-[#121417] block">
                        ${Math.round(vis.total).toLocaleString('es-CO')}
                      </strong>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LISTOS EN COCINA + PEDIDOS QR NUEVOS */}
      {waiterTab === 'listos' && (
        <div className="space-y-3">
          {readyAlerts.length === 0 && pendingQrAlerts.length === 0 ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              <span className="material-symbols-outlined text-3xl text-[#15803D] block mb-1">
                check_circle
              </span>
              Sin platos pendientes en cocina ni pedidos QR nuevos.
            </div>
          ) : (
            <>
              {readyAlerts.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-white border border-[#E2DFD7] border-l-4 border-l-[#15803D] rounded-2xl p-4 space-y-3 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm font-extrabold text-[#121417]">
                      Mesa {ord.table_number || 'Salón'} · Listo en Cocina
                    </strong>
                    <span className="mobile-soft-green px-2.5 py-0.5 rounded-full text-[10px] font-bold">
                      ¡Servir ya!
                    </span>
                  </div>
                  <p className="font-mono text-xs text-[#5F5C55] bg-[#F2F1ED] p-2.5 rounded-xl">
                    {ord.items.map((i) => `${i.quantity}x ${i.product_name || i.name}`).join(' · ')}
                  </p>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleMarkDelivered(ord.id, ord.table_id)}
                    className="w-full py-3 rounded-xl bg-[#15803D] text-white text-xs font-extrabold border-0 cursor-pointer disabled:opacity-50"
                  >
                    🍽️ Marcar Entregado en Mesa
                  </button>
                </div>
              ))}

              {pendingQrAlerts.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-white border border-[#E2DFD7] border-l-4 border-l-[#D97706] rounded-2xl p-4 space-y-3 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm font-extrabold text-[#121417]">
                      Mesa {ord.table_number || 'Salón'} · Pedido QR Nuevo
                    </strong>
                    <span className="mobile-soft-amber px-2.5 py-0.5 rounded-full text-[10px] font-bold">
                      Por confirmar
                    </span>
                  </div>
                  <p className="font-mono text-xs text-[#5F5C55] bg-[#F2F1ED] p-2.5 rounded-xl">
                    {ord.items.map((i) => `${i.quantity}x ${i.product_name || i.name}`).join(' · ')}
                  </p>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleConfirmOrder(ord.id, ord.table_id)}
                    className="w-full py-3 rounded-xl bg-[#D9381E] text-white text-xs font-extrabold border-0 cursor-pointer disabled:opacity-50"
                  >
                    ✓ Confirmar y Enviar a Cocina
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* BottomSheet de detalle y acciones de la Mesa */}
      <BottomSheet
        isOpen={isTableSheetOpen}
        onOpenChange={(open) => setIsTableSheetOpen(open)}
        label={selectedTable ? `Mesa ${selectedTable.table_number} · ${selectedTable.zone || 'Salón'}` : 'Detalle de Mesa'}
        height="72vh"
      >
        {selectedTable && (
          <div className="p-4 bg-[#FAF8F3] text-[#121417] space-y-3 h-full overflow-y-auto text-xs select-text">
            {selectedTableOrders.length === 0 ? (
              <p className="text-[#5F5C55] py-2">Mesa libre sin pedidos activos en este momento.</p>
            ) : (
              selectedTableOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-white border border-[#E2DFD7] rounded-xl p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <strong className="font-mono text-[#121417]">{ord.order_number}</strong>
                    <span className="px-2 py-0.5 rounded-full bg-[#F2F1ED] text-[10px] font-bold uppercase">
                      {ord.status}
                    </span>
                  </div>
                  <div className="text-[#5F5C55] space-y-1">
                    {ord.items.map((it, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>
                          {it.quantity}x {it.product_name || it.name}
                        </span>
                        {it.price ? (
                          <strong className="font-mono">
                            ${Math.round(it.price * it.quantity).toLocaleString('es-CO')}
                          </strong>
                        ) : null}
                      </div>
                    ))}
                  </div>
                  {ord.status === 'pending' && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleConfirmOrder(ord.id, selectedTable.id)}
                      className="w-full py-2.5 rounded-xl bg-[#D9381E] text-white font-extrabold border-0 cursor-pointer"
                    >
                      Confirmar a Cocina
                    </button>
                  )}
                  {ord.status === 'ready' && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleMarkDelivered(ord.id, selectedTable.id)}
                      className="w-full py-2.5 rounded-xl bg-[#15803D] text-white font-extrabold border-0 cursor-pointer"
                    >
                      Marcar Entregado en Mesa
                    </button>
                  )}
                </div>
              ))
            )}

            {selectedTable.status !== 'free' && (
              <button
                type="button"
                disabled={loading}
                onClick={() => handleFreeTable(selectedTable.id)}
                className="w-full py-2.5 rounded-xl bg-[#F2F1ED] border border-[#E2DFD7] text-[#121417] font-bold cursor-pointer"
              >
                Liberar Mesa
              </button>
            )}
          </div>
        )}
      </BottomSheet>
    </FieldOpsShell>
  );
};
