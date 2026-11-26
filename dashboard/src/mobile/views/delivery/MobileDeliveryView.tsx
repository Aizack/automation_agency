import React, { useState, useEffect } from 'react';
import { Card, Badge, BottomSheet } from '@astryxdesign/core';
import { authFetch as fetch } from '../../../utils/api';

interface MobileDeliveryViewProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  onLogout: () => void;
  onGoToEmployeePortal?: () => void;
}

interface DeliveryOrder {
  invoice_id: string;
  invoice_number: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  total_amount: number;
  delivery_fee: number;
  payment_method: string;
  payment_status: string;
  delivery_status: string;
  route_order?: number;
  notes?: string;
  created_at?: string;
}

export const MobileDeliveryView: React.FC<MobileDeliveryViewProps> = ({
  clientId,
  clientData,
  activeUserName,
  onLogout,
  onGoToEmployeePortal
}) => {
  const [deliveries, setDeliveries] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedCollectDelivery, setSelectedCollectDelivery] = useState<DeliveryOrder | null>(null);
  const [isCollectModalOpen, setIsCollectModalOpen] = useState(false);
  const [collectMethod, setCollectMethod] = useState<'efectivo' | 'transferencia'>('efectivo');
  const [receivedAmount, setReceivedAmount] = useState('');
  const [collectNotes, setCollectNotes] = useState('');

  const employeeId = localStorage.getItem('employee_id') || localStorage.getItem('emp_id') || localStorage.getItem('user_id') || '';

  const fetchDeliveries = async () => {
    try {
      setLoading(true);
      const url = employeeId 
        ? `/api/clients/${clientId}/employees/${employeeId}/deliveries`
        : `/api/clients/${clientId}/employees/all/deliveries`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setDeliveries(data.deliveries || []);
      }
    } catch (e) {
      console.error('Error fetching deliveries:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleSeedTestDeliveries = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/deliveries/seed-test`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        await fetchDeliveries();
      } else {
        alert(data.error || 'Error al generar entregas de prueba.');
      }
    } catch (e) {
      console.error('Error seeding deliveries:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDeliveries();
  }, [clientId, employeeId]);

  // Actualizar estado de despacho (en camino, entregado, ausente, etc.)
  const handleUpdateStatus = async (invoiceId: string, status: string, customDate?: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/deliveries/${invoiceId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          delivery_status: status,
          delivery_date: customDate || null,
          notes: `Actualizado a '${status}' por ${activeUserName}`
        })
      });
      const data = await res.json();
      if (data.success) {
        await fetchDeliveries();
      } else {
        alert(data.error || 'Error al actualizar el estado de entrega.');
      }
    } catch (e) {
      console.error('Error updating status:', e);
    } finally {
      setLoading(false);
    }
  };

  // Registrar cobro contra-entrega
  const handleConfirmCollectPayment = async () => {
    if (!selectedCollectDelivery) return;
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/deliveries/${selectedCollectDelivery.invoice_id}/collect-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payment_method: collectMethod,
          received_amount: receivedAmount ? parseFloat(receivedAmount) : selectedCollectDelivery.total_amount,
          notes: collectNotes,
          employee_name: activeUserName
        })
      });
      const data = await res.json();
      if (data.success) {
        alert('¡Cobro registrado y entrega completada con éxito!');
        setIsCollectModalOpen(false);
        setSelectedCollectDelivery(null);
        await fetchDeliveries();
      } else {
        alert(data.error || 'Error al registrar el cobro.');
      }
    } catch (e) {
      console.error('Error collecting payment:', e);
    } finally {
      setLoading(false);
    }
  };

  const pendingDeliveries = deliveries.filter(d => d.delivery_status !== 'delivered' && d.delivery_status !== 'entregado');
  const completedDeliveries = deliveries.filter(d => d.delivery_status === 'delivered' || d.delivery_status === 'entregado');

  const pendingCashCollection = pendingDeliveries
    .filter(d => d.payment_status !== 'paid')
    .reduce((sum, d) => sum + (parseFloat(String(d.total_amount)) || 0), 0);

  return (
    <div className="flex flex-col min-h-screen bg-[#FAF8F5] text-[#161616] font-sans pb-24 select-none">
      {/* 1. Header Repartidor */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5] border-b border-[#E2DFD7] px-4 py-3 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-[#137333] text-white flex items-center justify-center font-bold text-sm">
            🛵
          </div>
          <div>
            <h1 className="text-xs font-bold text-[#161616] leading-tight">{activeUserName}</h1>
            <span className="text-[10px] text-[#137333] font-bold uppercase tracking-wider block">
              Ruta de Domicilios • {clientData?.name || 'Local'}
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

      {/* 2. Resumen de la Jornada de Entregas */}
      <section className="p-3">
        <div className="grid grid-cols-3 gap-2 mb-2">
          <div className="bg-white border border-[#E2DFD7] p-2.5 text-center">
            <span className="text-[9px] uppercase font-bold text-[#6B6862] block">Por Entregar</span>
            <span className="text-lg font-bold font-serif text-[#D9381E]">{pendingDeliveries.length}</span>
          </div>
          <div className="bg-white border border-[#E2DFD7] p-2.5 text-center">
            <span className="text-[9px] uppercase font-bold text-[#6B6862] block">Entregados Hoy</span>
            <span className="text-lg font-bold font-serif text-[#137333]">{completedDeliveries.length}</span>
          </div>
          <div className="bg-white border border-[#E2DFD7] p-2.5 text-center">
            <span className="text-[9px] uppercase font-bold text-[#6B6862] block">Por Recaudar</span>
            <span className="text-xs font-mono font-bold text-[#161616] block mt-1">
              ${Math.round(pendingCashCollection).toLocaleString('es-CO')}
            </span>
          </div>
        </div>

        <div className="flex justify-between items-center my-2">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#161616]">
              Mis Entregas del Día (Ruta de Domicilios)
            </h2>
            <p className="text-[10px] text-[#6B6862]">Organizada automáticamente por orden de cercanía</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSeedTestDeliveries}
              disabled={loading}
              className="text-[10px] font-bold text-[#137333] hover:underline cursor-pointer"
              title="Generar 6 entregas de prueba organizadas por cercanía"
            >
              + Generar 6 de Prueba
            </button>
            <button
              type="button"
              onClick={fetchDeliveries}
              className="text-[10px] font-bold text-[#D9381E] hover:underline cursor-pointer"
            >
              Actualizar
            </button>
          </div>
        </div>

        {/* 3. Listado de Entregas */}
        {loading ? (
          <div className="text-center py-8 text-xs text-[#6B6862]">Cargando tu ruta de entregas...</div>
        ) : deliveries.length === 0 ? (
          <Card padding={3}>
            <div className="text-center py-6 space-y-2">
              <span className="text-3xl block mb-1">🎉</span>
              <p className="text-xs font-bold text-[#161616]">No tienes entregas pendientes asignadas para hoy.</p>
              <p className="text-[10px] text-[#6B6862]">
                ¡Buen trabajo! Si se asignan nuevas facturas con despacho aparecerán aquí automáticamente.
              </p>
              <button
                type="button"
                onClick={handleSeedTestDeliveries}
                disabled={loading}
                className="mt-2 px-3 py-2 bg-[#137333] hover:bg-[#0f5c29] text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer transition shadow-xs"
              >
                🧪 Cargar 6 Entregas de Prueba (Ruta Barranquilla)
              </button>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            {deliveries.map((del, idx) => {
              const cleanPhone = (del.customer_phone || '').replace(/\D/g, '');
              const waPhone = cleanPhone.startsWith('57') ? cleanPhone : '57' + cleanPhone;
              const waText = encodeURIComponent(
                `Hola ${del.customer_name}, soy tu domiciliario de ${clientData?.name || 'la empresa'}. Voy en camino a tu dirección (${del.delivery_address}) con el pedido #${del.invoice_number}.`
              );
              const waUrl = cleanPhone ? `https://wa.me/${waPhone}?text=${waText}` : '#';
              const mapsUrl = `https://maps.google.com/?q=${encodeURIComponent(del.delivery_address)}`;

              const isDelivered = del.delivery_status === 'delivered' || del.delivery_status === 'entregado';
              const isInTransit = del.delivery_status === 'in_transit';
              const isAbsent = del.delivery_status === 'absent';
              const isPaid = del.payment_status === 'paid';

              return (
                <div
                  key={del.invoice_id}
                  className={`bg-white border-2 p-3 text-xs space-y-3 shadow-sm transition ${
                    isDelivered 
                      ? 'border-[#E2DFD7] opacity-75 bg-[#FAF8F5]' 
                      : isInTransit 
                      ? 'border-[#B06000] bg-[#FFFDF5]' 
                      : 'border-[#161616]'
                  }`}
                >
                  {/* Encabezado Parada */}
                  <div className="flex justify-between items-start">
                    <div className="flex items-center gap-1.5">
                      <span className="bg-[#EBF7EE] text-[#137333] border border-[#CDEEDB] text-[10px] font-bold px-2 py-0.5 rounded font-mono">
                        Parada #{del.route_order || idx + 1} (Cercanía)
                      </span>
                      <span className="font-bold text-xs text-[#161616]">#{del.invoice_number}</span>
                    </div>

                    <Badge
                      variant={isDelivered ? 'green' : isInTransit ? 'yellow' : isAbsent ? 'orange' : 'neutral'}
                      label={isDelivered ? '✅ Entregado' : isInTransit ? '🚀 En Camino' : isAbsent ? '⚠️ Ausente' : '⏳ Pendiente'}
                    />
                  </div>

                  {/* Datos del Cliente y Dirección Destacada */}
                  <div className="space-y-1">
                    <div className="flex justify-between items-baseline">
                      <span className="font-bold text-sm text-[#161616] block">{del.customer_name}</span>
                      <span className="text-[11px] font-mono text-[#6B6862]">📞 +{del.customer_phone}</span>
                    </div>

                    <div className="bg-[#FAF8F5] p-2 border border-[#E2DFD7] space-y-0.5">
                      <span className="text-[9px] font-bold uppercase tracking-wider text-[#6B6862] block">
                        📍 Dirección de Entrega:
                      </span>
                      <span className="text-xs font-bold text-[#137333] leading-snug block">
                        {del.delivery_address}
                      </span>
                      {del.notes && (
                        <p className="text-[10px] text-[#6B6862] italic pt-1 border-t border-[#E2DFD7] mt-1">
                          💡 Indicación: {del.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Estado del Pago y Monto a Cobrar */}
                  <div className="pt-2 border-t border-[#E2DFD7] flex flex-wrap justify-between items-center gap-2">
                    <div>
                      <span className="text-[10px] text-[#6B6862] block">Monto a Recibir / Cobrar:</span>
                      <strong className={`font-mono text-base ${isPaid ? 'text-[#137333]' : 'text-[#D9381E]'}`}>
                        ${parseFloat(String(del.total_amount)).toLocaleString('es-CO')} COP
                      </strong>
                    </div>

                    <div>
                      {isPaid ? (
                        <span className="bg-[#EBF7EE] text-[#137333] text-[10px] font-bold px-2 py-1 border border-[#CDEEDB] uppercase tracking-wider block">
                          ✅ PAGADO PREVIAMENTE
                        </span>
                      ) : (
                        <span className="bg-[#FFF8E6] text-[#B06000] text-[10px] font-bold px-2 py-1 border border-[#FFE0A3] uppercase tracking-wider block">
                          ⚠️ COBRO CONTRA-ENTREGA
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Botones de Navegación y Comunicación (Google Maps + WhatsApp) */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2 bg-white border border-[#161616] text-[#161616] font-bold text-xs uppercase flex items-center justify-center gap-1.5 hover:bg-[#FAF8F5] text-center"
                    >
                      <span className="text-base">🗺️</span>
                      <span>Google Maps</span>
                    </a>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2 bg-[#137333] text-white font-bold text-xs uppercase flex items-center justify-center gap-1.5 hover:bg-[#0f5c29] text-center"
                    >
                      <span className="text-base">💬</span>
                      <span>WhatsApp</span>
                    </a>
                  </div>

                  {/* Botón de Cobro si está pendiente */}
                  {!isPaid && !isDelivered && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCollectDelivery(del);
                        setReceivedAmount(String(del.total_amount));
                        setIsCollectModalOpen(true);
                      }}
                      className="w-full bg-[#161616] hover:bg-[#333] text-white py-2 text-xs font-bold uppercase tracking-wider cursor-pointer transition flex items-center justify-center gap-1.5"
                    >
                      <span>💵</span>
                      <span>Registrar Cobro Recibido</span>
                    </button>
                  )}

                  {/* Acciones Rápidas de Estado de Entrega (1 toque) */}
                  {!isDelivered && (
                    <div className="pt-2 border-t border-[#E2DFD7] space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B6862] block">
                        Cambiar Estado de la Entrega:
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(del.invoice_id, 'in_transit')}
                          className={`py-1.5 px-1 font-bold text-[10px] border cursor-pointer text-center uppercase transition ${
                            isInTransit ? 'bg-[#B06000] text-white border-[#B06000]' : 'bg-white border-[#E2DFD7] text-[#161616]'
                          }`}
                        >
                          🚀 En Camino
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(del.invoice_id, 'delivered')}
                          className="py-1.5 px-1 font-bold text-[10px] bg-[#137333] text-white border border-[#137333] cursor-pointer text-center uppercase hover:bg-[#0f5c29] transition"
                        >
                          ✅ Entregado
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(del.invoice_id, 'absent')}
                          className={`py-1.5 px-1 font-bold text-[10px] border cursor-pointer text-center uppercase transition ${
                            isAbsent ? 'bg-[#D9381E] text-white border-[#D9381E]' : 'bg-white border-[#E2DFD7] text-[#161616]'
                          }`}
                        >
                          ⚠️ Ausente
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal para Registrar Cobro Contra-Entrega */}
      {selectedCollectDelivery && (
        <BottomSheet
          label="Registrar Cobro de Domicilio"
          isOpen={isCollectModalOpen}
          onOpenChange={(open) => setIsCollectModalOpen(open)}
          height="65vh"
        >
          <div className="p-4 bg-[#FAF8F5] text-[#161616] font-sans space-y-4">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider">
                Cobro Factura #{selectedCollectDelivery.invoice_number}
              </h2>
              <p className="text-xs text-[#6B6862]">
                Cliente: {selectedCollectDelivery.customer_name} ({selectedCollectDelivery.delivery_address})
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-[#6B6862] mb-1">
                Método de Pago Recibido *
              </label>
              <select
                value={collectMethod}
                onChange={(e) => setCollectMethod(e.target.value as any)}
                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs focus:border-[#161616] outline-none"
              >
                <option value="efectivo">💵 Efectivo (Dinero en Mano)</option>
                <option value="transferencia">📲 Transferencia (Nequi / Daviplata / Bancolombia)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-[#6B6862] mb-1">
                Monto Recibido (COP) *
              </label>
              <input
                type="number"
                value={receivedAmount}
                onChange={(e) => setReceivedAmount(e.target.value)}
                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-sm font-mono font-bold focus:border-[#161616] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-[#6B6862] mb-1">
                Notas / Referencia de Pago (Opcional)
              </label>
              <input
                type="text"
                value={collectNotes}
                onChange={(e) => setCollectNotes(e.target.value)}
                placeholder="Ej: Aprobación #1234 o billete de 50k"
                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs focus:border-[#161616] outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleConfirmCollectPayment}
              disabled={loading}
              className="w-full bg-[#137333] hover:bg-[#0f5c29] text-white py-3 text-xs font-bold uppercase tracking-wider cursor-pointer transition shadow-md"
            >
              {loading ? 'Guardando...' : '✓ Confirmar Cobro y Entrega'}
            </button>
          </div>
        </BottomSheet>
      )}

      {/* Barra de Navegación Inferior del Domiciliario */}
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
            className="flex-1 py-1.5 text-center text-xs font-bold text-[#137333] cursor-default"
          >
            🛵 Mis Entregas ({deliveries.length})
          </button>
        </div>
      )}
    </div>
  );
};
