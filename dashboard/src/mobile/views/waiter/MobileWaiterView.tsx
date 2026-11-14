import React, { useState, useEffect, useRef } from 'react';
import { Badge, Card, BottomSheet } from '@astryxdesign/core';
import { authFetch as fetch } from '../../../utils/api';
import { playAlertSound } from '../../utils/audioAlert';

interface MobileWaiterViewProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  shiftStatus: string;
  shiftTimer: string;
  onLogout: () => void;
  onGoToEmployeePortal?: () => void;
}

interface TableData {
  id: string;
  table_number: string;
  zone: string;
  capacity: number;
  status: 'free' | 'occupied' | 'waiting_food' | 'served' | 'billing';
  waiter_name?: string;
  assigned_waiter_id?: string;
}

interface KitchenOrder {
  id: string;
  table_id: string;
  order_number: string;
  station: string;
  status: 'pending' | 'in_preparation' | 'ready' | 'delivered' | 'cancelled';
  items: Array<{
    product_name?: string;
    name?: string;
    quantity: number;
    price: number | string;
    notes?: string;
  }>;
  notes: string;
  created_at: string;
  table_number?: string;
  zone?: string;
  waiter_name?: string;
}

export const MobileWaiterView: React.FC<MobileWaiterViewProps> = ({
  clientId,
  clientData,
  activeUserName,
  onLogout,
  onGoToEmployeePortal
}) => {
  const [tables, setTables] = useState<TableData[]>([]);
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedTable, setSelectedTable] = useState<TableData | null>(null);
  const [isTableSheetOpen, setIsTableSheetOpen] = useState(false);

  // Sonido y control de alertas
  const previousPendingCount = useRef<number>(0);
  const previousReadyCount = useRef<number>(0);

  const fetchTablesAndOrders = async () => {
    try {
      const [tablesRes, kdsRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/restaurant/tables`),
        fetch(`/api/clients/${clientId}/restaurant/kds?includeDelivered=true`)
      ]);

      const tablesData = await tablesRes.json();
      const kdsData = await kdsRes.json();

      if (tablesData.success) {
        setTables(tablesData.tables || []);
      }

      if (kdsData.success) {
        const fetchedOrders: KitchenOrder[] = (kdsData.orders || []).map((o: any) => ({
          ...o,
          items: typeof o.items === 'string' ? JSON.parse(o.items) : (o.items || [])
        }));

        // Detectar si llegaron órdenes nuevas para sonar alarma
        const pendingOrders = fetchedOrders.filter(o => o.status === 'pending');
        const readyOrders = fetchedOrders.filter(o => o.status === 'ready');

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

  // Acción 1: Mesero confirma la orden en la mesa y la envía a cocina
  const handleConfirmOrder = async (orderId: string, tableId?: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/restaurant/kds/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'in_preparation' })
      });
      const data = await res.json();
      if (data.success) {
        if (tableId) {
          await fetch(`/api/clients/${clientId}/restaurant/tables/${tableId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'waiting_food' })
          });
        }
        playAlertSound('success');
        await fetchTablesAndOrders();
        setIsTableSheetOpen(false);
      }
    } catch (err) {
      console.error('Error confirming order:', err);
    } finally {
      setLoading(false);
    }
  };

  // Acción 2: Mesero entrega el plato en la mesa
  // "cuando el mesero marca que ya entregó el plato en la mesa es cuando pasa a la facturación"
  const handleMarkDelivered = async (orderId: string, tableId?: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/restaurant/kds/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'delivered' })
      });
      const data = await res.json();
      if (data.success) {
        if (tableId) {
          await fetch(`/api/clients/${clientId}/restaurant/tables/${tableId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'served' })
          });
        }
        playAlertSound('success');
        await fetchTablesAndOrders();
        setIsTableSheetOpen(false);
      }
    } catch (err) {
      console.error('Error marking delivered:', err);
    } finally {
      setLoading(false);
    }
  };

  // Cálculo de propinas acumuladas del día
  const deliveredOrders = orders.filter(o => o.status === 'delivered');
  const totalDeliveredRevenue = deliveredOrders.reduce((sum, ord) => {
    const ordTotal = ord.items.reduce((s, it) => s + (parseFloat(String(it.price || 0)) * (it.quantity || 1)), 0);
    return sum + ordTotal;
  }, 0);
  const estimatedTips = totalDeliveredRevenue * 0.10;

  // Filtrado de órdenes urgentes
  const pendingOrders = orders.filter(o => o.status === 'pending');
  const readyOrders = orders.filter(o => o.status === 'ready');

  // Encontrar orden activa de la mesa seleccionada
  const selectedTableOrders = selectedTable 
    ? orders.filter(o => o.table_id === selectedTable.id || o.table_number === selectedTable.table_number)
    : [];

  return (
    <div className="flex flex-col min-h-screen bg-[#FAF8F5] text-[#161616] font-sans pb-24 select-none">
      {/* 1. Header del Mesero: Enfocado 100% en Salón */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5] border-b border-[#E2DFD7] px-4 py-3 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-[#161616] text-[#FAF8F5] flex items-center justify-center font-bold text-xs font-serif">
            {activeUserName.charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className="text-xs font-bold text-[#161616] leading-tight">{activeUserName}</h1>
            <span className="text-[10px] text-[#D9381E] font-bold uppercase tracking-wider block">
              Comandero de Mesas • {clientData?.name || 'Pizzería Napoli'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onGoToEmployeePortal && (
            <button
              type="button"
              onClick={onGoToEmployeePortal}
              className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-white border border-[#161616] text-[#161616] cursor-pointer hover:bg-[#FAF8F5]"
            >
              👤 Mi Turno
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-7 h-7 flex items-center justify-center border border-[#E2DFD7] text-[#6B6862] hover:text-[#D9381E] text-xs cursor-pointer"
            title="Cerrar Sesión"
          >
            ✕
          </button>
        </div>
      </header>

      {/* 2. BANNERS DE NOTIFICACIÓN DE ACCIÓN INMEDIATA */}
      <div className="px-3 pt-3 space-y-2">
        {/* Alerta A: Platos listos en cocina (URGENTE: Recoger y llevar a la mesa) */}
        {readyOrders.map((ord) => (
          <div
            key={ord.id}
            className="bg-[#EBF7EE] border-2 border-[#137333] p-3 text-xs shadow-md animate-pulse"
          >
            <div className="flex justify-between items-start mb-2">
              <div className="flex items-center gap-2">
                <span className="text-base">🔔</span>
                <div>
                  <span className="font-bold text-[#137333] uppercase text-xs block">
                    ¡Plato Listo en Cocina!
                  </span>
                  <span className="text-sm font-bold text-[#161616]">
                    Mesa #{ord.table_number || 'Salón'} ({ord.order_number})
                  </span>
                </div>
              </div>
              <Badge variant="green" label="Listo para Servir" />
            </div>

            <div className="bg-white p-2 border border-[#CDEEDB] mb-2 font-mono text-[11px]">
              {ord.items.map((it, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>{it.quantity}x {it.product_name || it.name}</span>
                  <span className="text-[#6B6862]">{it.notes || ''}</span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleMarkDelivered(ord.id, ord.table_id)}
              disabled={loading}
              className="w-full bg-[#137333] hover:bg-[#0f5c29] text-white py-2.5 text-xs font-bold uppercase tracking-wider text-center cursor-pointer transition"
            >
              🍽️ Marcar Plato Entregado en Mesa
            </button>
          </div>
        ))}

        {/* Alerta B: Nueva orden entrante desde código QR en mesa (Confirmar en mesa) */}
        {pendingOrders.map((ord) => (
          <div
            key={ord.id}
            className="bg-[#FFF8E6] border-2 border-[#B06000] p-3 text-xs shadow-md"
          >
            <div className="flex justify-between items-start mb-2">
              <div className="flex items-center gap-2">
                <span className="text-base">🛎️</span>
                <div>
                  <span className="font-bold text-[#B06000] uppercase text-xs block">
                    Nueva Orden Recibida (QR)
                  </span>
                  <span className="text-sm font-bold text-[#161616]">
                    Mesa #{ord.table_number || 'Salón'} ({ord.order_number})
                  </span>
                </div>
              </div>
              <Badge variant="orange" label="Pendiente Confirmar" />
            </div>

            <div className="bg-white p-2 border border-[#FFE0A3] mb-2 font-mono text-[11px]">
              {ord.items.map((it, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>{it.quantity}x {it.product_name || it.name}</span>
                  <span className="text-[#6B6862]">{it.notes || ''}</span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleConfirmOrder(ord.id, ord.table_id)}
              disabled={loading}
              className="w-full bg-[#B06000] hover:bg-[#8f4e00] text-white py-2.5 text-xs font-bold uppercase tracking-wider text-center cursor-pointer transition"
            >
              ✅ Acercarme a Mesa, Confirmar y Enviar a Cocina
            </button>
          </div>
        ))}
      </div>

      {/* 3. Panel Operativo de Mesas y Propinas (Sin trámites de RRHH aquí) */}
      <section className="p-3">
        <Card padding={3}>
          <div className="flex justify-between items-center">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B6862] block">
                Mis Propinas Hoy (10%)
              </span>
              <span className="text-lg font-serif font-bold text-[#137333]">
                ${Math.round(estimatedTips).toLocaleString('es-CO')} COP
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-[#6B6862] block">Comandas Entregadas:</span>
              <span className="text-sm font-mono font-bold text-[#161616]">
                {deliveredOrders.length}
              </span>
            </div>
          </div>
        </Card>
      </section>

      {/* 4. MAPA DE MESAS EN SALÓN */}
      <section className="px-3 flex-1">
        <div className="flex justify-between items-center mb-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#6B6862]">
            Mesas en Salón ({tables.length})
          </span>
          <button
            type="button"
            onClick={fetchTablesAndOrders}
            className="text-[10px] font-bold text-[#D9381E] hover:underline cursor-pointer"
          >
            Actualizar
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {tables.map((tbl) => {
            const tableActiveOrders = orders.filter(
              o => (o.table_id === tbl.id || o.table_number === tbl.table_number) && o.status !== 'delivered' && o.status !== 'cancelled'
            );
            const hasPending = tableActiveOrders.some(o => o.status === 'pending');
            const hasReady = tableActiveOrders.some(o => o.status === 'ready');
            const hasCooking = tableActiveOrders.some(o => o.status === 'in_preparation');
            const isServed = tbl.status === 'served';

            return (
              <div
                key={tbl.id}
                onClick={() => {
                  setSelectedTable(tbl);
                  setIsTableSheetOpen(true);
                }}
                className={`p-3 bg-white border-2 cursor-pointer transition flex flex-col justify-between min-h-[110px] ${
                  hasReady 
                    ? 'border-[#137333] shadow-md bg-[#F4FBF6]' 
                    : hasPending 
                    ? 'border-[#B06000] shadow-md bg-[#FFFDF5]' 
                    : hasCooking 
                    ? 'border-[#161616] bg-white' 
                    : isServed
                    ? 'border-[#6B21A8] bg-[#FAF5FF]'
                    : tbl.status === 'free' 
                    ? 'border-[#E2DFD7] opacity-85' 
                    : 'border-[#E2DFD7]'
                }`}
              >
                <div className="flex justify-between items-start mb-1">
                  <span className="font-serif font-bold text-sm text-[#161616]">
                    Mesa #{tbl.table_number}
                  </span>
                  <span className={`w-2.5 h-2.5 rounded-full ${
                    hasReady ? 'bg-[#137333] animate-ping' :
                    hasPending ? 'bg-[#B06000] animate-pulse' :
                    hasCooking ? 'bg-[#D9381E]' :
                    isServed ? 'bg-[#6B21A8]' :
                    tbl.status === 'free' ? 'bg-[#137333]' : 'bg-[#6B6862]'
                  }`} />
                </div>

                <div className="text-[11px] text-[#6B6862]">
                  {tbl.zone || 'Salón Principal'} • {tbl.capacity || 4}p
                </div>

                <div className="mt-2 pt-1.5 border-t border-[#E2DFD7] flex justify-between items-center">
                  <span className="text-[10px] font-bold uppercase">
                    {hasReady ? '🔥 PLATO LISTO' :
                     hasPending ? '🛎️ NUEVA ORDEN' :
                     hasCooking ? '🍳 EN COCINA' :
                     isServed ? '🍽️ SERVIDO' :
                     tbl.status === 'free' ? 'LIBRE' : 'OCUPADA'}
                  </span>
                  {tableActiveOrders.length > 0 && (
                    <span className="text-[10px] font-mono font-bold bg-[#FAF8F5] px-1.5 py-0.5 border border-[#E2DFD7]">
                      {tableActiveOrders.length} cmd
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. BOTTOM SHEET: DETALLE DE MESA Y COMANDA */}
      {selectedTable && (
        <BottomSheet
          label={`Mesa #${selectedTable.table_number}`}
          isOpen={isTableSheetOpen}
          onOpenChange={(open) => setIsTableSheetOpen(open)}
          height="80vh"
        >
          <div className="p-4 flex flex-col h-full bg-[#FAF8F5] text-[#161616] font-sans">
            <div className="flex justify-between items-baseline mb-3 pb-2 border-b border-[#E2DFD7]">
              <div>
                <h2 className="font-serif font-bold text-lg">Mesa #{selectedTable.table_number}</h2>
                <span className="text-xs text-[#6B6862]">{selectedTable.zone || 'Salón Principal'}</span>
              </div>
              <Badge
                variant={selectedTable.status === 'free' ? 'green' : selectedTable.status === 'served' ? 'purple' : 'orange'}
                label={selectedTable.status === 'free' ? 'Libre' : selectedTable.status === 'served' ? 'Platos Servidos' : 'Ocupada'}
              />
            </div>

            {/* Listado de Comandas de la Mesa */}
            <div className="flex-1 overflow-y-auto space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B6862]">
                Comandas de la Mesa
              </h3>

              {selectedTableOrders.length === 0 ? (
                <div className="bg-white border border-[#E2DFD7] p-4 text-center text-xs text-[#6B6862]">
                  No hay comandas pendientes o en curso para esta mesa.
                </div>
              ) : (
                selectedTableOrders.map((ord) => (
                  <div key={ord.id} className="bg-white border border-[#E2DFD7] p-3 text-xs space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-sm text-[#161616]">{ord.order_number}</span>
                      <Badge
                        variant={
                          ord.status === 'ready' ? 'green' :
                          ord.status === 'in_preparation' ? 'yellow' :
                          ord.status === 'delivered' ? 'purple' : 'orange'
                        }
                        label={
                          ord.status === 'ready' ? 'Listo en Cocina' :
                          ord.status === 'in_preparation' ? 'En Preparación' :
                          ord.status === 'delivered' ? 'Entregado a Mesa' : 'Pendiente Confirmar'
                        }
                      />
                    </div>

                    <div className="space-y-1 font-mono text-[11px] bg-[#FAF8F5] p-2 border border-[#E2DFD7]">
                      {ord.items.map((it, idx) => (
                        <div key={idx} className="flex justify-between">
                          <span>{it.quantity}x {it.product_name || it.name}</span>
                          <span>${(parseFloat(String(it.price || 0)) * it.quantity).toLocaleString('es-CO')}</span>
                        </div>
                      ))}
                    </div>

                    {/* Botones de acción contextual del Mesero */}
                    {ord.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleConfirmOrder(ord.id, selectedTable.id)}
                        disabled={loading}
                        className="w-full bg-[#B06000] hover:bg-[#8f4e00] text-white py-2 text-xs font-bold uppercase transition cursor-pointer"
                      >
                        ✅ Confirmar Pedido en Mesa y Enviar a Cocina
                      </button>
                    )}

                    {ord.status === 'ready' && (
                      <button
                        type="button"
                        onClick={() => handleMarkDelivered(ord.id, selectedTable.id)}
                        disabled={loading}
                        className="w-full bg-[#137333] hover:bg-[#0f5c29] text-white py-2 text-xs font-bold uppercase transition cursor-pointer"
                      >
                        🍽️ Marcar Plato Entregado en Mesa
                      </button>
                    )}

                    {ord.status === 'delivered' && (
                      <div className="bg-[#FAF5FF] border border-[#E9D5FF] text-[#6B21A8] p-2 text-center text-xs font-bold">
                        ✓ Plato entregado conforme. Listo en Caja para facturar.
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Acciones Rápidas de la Mesa */}
            <div className="pt-3 border-t border-[#E2DFD7] space-y-2">
              <button
                type="button"
                onClick={() => {
                  window.open(`/m/t_${selectedTable.id}`, '_blank');
                }}
                className="w-full border border-[#161616] text-[#161616] py-2 text-xs font-bold uppercase hover:bg-white cursor-pointer"
              >
                📱 Ver Carta Digital / Código QR de la Mesa
              </button>
            </div>
          </div>
        </BottomSheet>
      )}

      {/* Barra de Navegación Inferior del Mesero */}
      {onGoToEmployeePortal && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#E2DFD7] p-2 flex justify-around items-center z-30">
          <button
            type="button"
            onClick={onGoToEmployeePortal}
            className="flex-1 py-1.5 text-center text-xs font-bold text-[#6B6862] hover:text-[#161616] cursor-pointer"
          >
            👤 Mi Turno & Trámites
          </button>
          <div className="w-[1px] h-6 bg-[#E2DFD7]" />
          <button
            type="button"
            className="flex-1 py-1.5 text-center text-xs font-bold text-[#D9381E] cursor-default"
          >
            🛎️ Mis Mesas ({tables.length})
          </button>
        </div>
      )}
    </div>
  );
};
