import React, { useState, useEffect } from 'react';
import { BottomSheet } from '@astryxdesign/core';
import { authFetch as fetch } from '../../../utils/api';
import { FieldOpsShell } from '../../components/FieldOpsShell';
import type { FieldOpsDockItem } from '../../components/FieldOpsShell';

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
  onGoToEmployeePortal,
}) => {
  const [deliveries, setDeliveries] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedCollectDelivery, setSelectedCollectDelivery] = useState<DeliveryOrder | null>(null);
  const [isCollectModalOpen, setIsCollectModalOpen] = useState(false);
  const [collectMethod, setCollectMethod] = useState<'efectivo' | 'transferencia'>('efectivo');
  const [receivedAmount, setReceivedAmount] = useState('');
  const [collectNotes, setCollectNotes] = useState('');

  const employeeId =
    localStorage.getItem('employee_id') ||
    localStorage.getItem('emp_id') ||
    localStorage.getItem('user_id') ||
    '';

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

  const handleUpdateStatus = async (invoiceId: string, status: string, customDate?: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/deliveries/${invoiceId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          delivery_status: status,
          delivery_date: customDate || null,
          notes: `Actualizado a '${status}' por ${activeUserName}`,
        }),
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
          employee_name: activeUserName,
        }),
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

  const pendingDeliveries = deliveries.filter(
    (d) => d.delivery_status !== 'delivered' && d.delivery_status !== 'entregado'
  );
  const completedDeliveries = deliveries.filter(
    (d) => d.delivery_status === 'delivered' || d.delivery_status === 'entregado'
  );
  const totalCount = deliveries.length;
  const progressPct = totalCount > 0 ? Math.round((completedDeliveries.length / totalCount) * 100) : 0;

  const pendingCashCollection = pendingDeliveries
    .filter((d) => d.payment_status !== 'paid')
    .reduce((sum, d) => sum + (parseFloat(String(d.total_amount)) || 0), 0);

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
      id: 'entregas',
      icon: 'two_wheeler',
      label: 'Entregas',
      badge: pendingDeliveries.length,
      active: true,
      onClick: () => {},
    },
  ];

  return (
    <FieldOpsShell
      userName={activeUserName}
      userSubtitle={`Domiciliario • ${clientData?.name || 'Local'}`}
      onLogout={onLogout}
      dockItems={dockItems}
      headerRight={
        <button
          type="button"
          onClick={fetchDeliveries}
          className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center border-0 cursor-pointer transition"
          title="Actualizar Ruta"
        >
          <span className="material-symbols-outlined text-[18px]">refresh</span>
        </button>
      }
    >
      {/* 1. Tarjeta de Progreso de Ruta */}
      <section className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#6B7280] block">
              Progreso de Ruta Hoy
            </span>
            <span className="text-xl font-extrabold text-[#121417]">
              {completedDeliveries.length} de {totalCount} paradas
            </span>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#E7F6EC] text-[#0F763A] text-[11px] font-bold">
            {pendingDeliveries.length > 0 ? 'En Ruta' : 'Completada'}
          </span>
        </div>

        <div className="h-2 bg-[#ECEAE3] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#15803D] rounded-full transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-xs pt-0.5">
          <span className="text-[#6B7280] font-medium">Por recaudar en efectivo:</span>
          <strong className="font-mono text-sm font-extrabold text-[#D9381E]">
            ${Math.round(pendingCashCollection).toLocaleString('es-CO')} COP
          </strong>
        </div>
      </section>

      {/* 2. Encabezado de Paradas */}
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B7280]">
          Mis Entregas por Cercanía
        </span>
        <button
          type="button"
          onClick={handleSeedTestDeliveries}
          disabled={loading}
          className="text-[11px] font-bold text-[#15803D] bg-transparent border-0 cursor-pointer"
        >
          + 6 de Prueba
        </button>
      </div>

      {/* 3. Listado de Paradas */}
      {loading && deliveries.length === 0 ? (
        <div className="text-center py-10 text-xs text-[#6B7280]">Cargando tu ruta de entregas...</div>
      ) : deliveries.length === 0 ? (
        <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-6 text-center space-y-2.5">
          <span className="material-symbols-outlined text-4xl text-[#15803D]/60">check_circle</span>
          <p className="text-sm font-extrabold text-[#121417]">Sin entregas pendientes hoy</p>
          <p className="text-xs text-[#6B7280]">
            Cuando te asignen despachos a domicilio aparecerán aquí ordenados por cercanía.
          </p>
          <button
            type="button"
            onClick={handleSeedTestDeliveries}
            className="mt-2 w-full py-3 rounded-xl bg-[#15803D] text-white font-bold text-xs uppercase tracking-wider border-0 cursor-pointer"
          >
            🧪 Cargar 6 Entregas de Prueba
          </button>
        </div>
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
            const isNextStop = !isDelivered && idx === deliveries.findIndex((d) => d.delivery_status !== 'delivered' && d.delivery_status !== 'entregado');

            return (
              <div
                key={del.invoice_id}
                className={`bg-white rounded-2xl p-4 space-y-3 transition ${
                  isDelivered
                    ? 'border border-[#E3E1DA] opacity-65'
                    : isNextStop
                      ? 'border-2 border-[#121417] shadow-md'
                      : 'border-[1.5px] border-[#E3E1DA] shadow-xs'
                }`}
              >
                {/* Header Parada */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-[#E7F6EC] text-[#0F763A] text-[10.5px] font-extrabold">
                      Parada #{del.route_order || idx + 1}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-[#6B7280]">
                      #{del.invoice_number}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      isDelivered
                        ? 'bg-[#E7F6EC] text-[#0F763A]'
                        : isInTransit
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : isAbsent
                            ? 'bg-[#FEE2E2] text-[#B91C1C]'
                            : 'bg-[#ECEEF1] text-[#4B5563]'
                    }`}
                  >
                    {isDelivered ? 'Entregado' : isInTransit ? 'En Camino' : isAbsent ? 'Ausente' : 'Pendiente'}
                  </span>
                </div>

                {/* Cliente & Dirección */}
                <div>
                  <h3 className="text-[15px] font-extrabold text-[#121417]">{del.customer_name}</h3>
                  <p className="text-xs text-[#374151] mt-1 leading-snug">
                    📍 {del.delivery_address}
                  </p>
                  {del.notes && (
                    <p className="text-[11px] text-[#6B7280] italic mt-1">💡 {del.notes}</p>
                  )}
                </div>

                {/* Bloque Cobro */}
                <div className="bg-[#F7F6F2] border border-[#E7E5DE] rounded-xl p-3 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-[#6B7280] block">
                      {isPaid ? 'Estado del Pago' : 'Cobrar Contra-Entrega'}
                    </span>
                    <strong className={`font-mono text-base font-extrabold ${isPaid ? 'text-[#15803D]' : 'text-[#D9381E]'}`}>
                      ${parseFloat(String(del.total_amount)).toLocaleString('es-CO')} COP
                    </strong>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10.5px] font-extrabold ${
                      isPaid ? 'bg-[#E7F6EC] text-[#0F763A]' : 'bg-[#FEF3C7] text-[#B45309]'
                    }`}
                  >
                    {isPaid ? 'Ya Pagado' : 'Efectivo'}
                  </span>
                </div>

                {/* Botones Google Maps + WhatsApp */}
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 rounded-xl bg-[#ECEAE3] hover:bg-[#E2DFD7] text-[#121417] font-bold text-xs flex items-center justify-center gap-1.5 no-underline"
                  >
                    <span className="material-symbols-outlined text-[17px]">map</span>
                    Google Maps
                  </a>
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 rounded-xl bg-[#15803D] hover:bg-[#116932] text-white font-bold text-xs flex items-center justify-center gap-1.5 no-underline"
                  >
                    <span className="material-symbols-outlined text-[17px]">chat</span>
                    WhatsApp
                  </a>
                </div>

                {/* Botón Principal de Cobro o Entrega */}
                {!isDelivered && (
                  <>
                    {!isPaid ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCollectDelivery(del);
                          setReceivedAmount(String(del.total_amount));
                          setIsCollectModalOpen(true);
                        }}
                        className="w-full py-3 rounded-xl bg-[#121417] hover:bg-[#25282e] text-white font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 border-0 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">payments</span>
                        Confirmar Cobro y Entrega
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(del.invoice_id, 'delivered')}
                        className="w-full py-3 rounded-xl bg-[#121417] hover:bg-[#25282e] text-white font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 border-0 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">check_circle</span>
                        Marcar Como Entregado
                      </button>
                    )}

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(del.invoice_id, 'in_transit')}
                        className={`py-2 rounded-xl text-[11px] font-bold border-0 cursor-pointer ${
                          isInTransit ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-[#F7F6F2] text-[#374151]'
                        }`}
                      >
                        🚀 En Camino
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(del.invoice_id, 'absent')}
                        className={`py-2 rounded-xl text-[11px] font-bold border-0 cursor-pointer ${
                          isAbsent ? 'bg-[#FEE2E2] text-[#B91C1C]' : 'bg-[#F7F6F2] text-[#374151]'
                        }`}
                      >
                        ⚠️ Cliente Ausente
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Cobro Contra-Entrega */}
      {selectedCollectDelivery && (
        <BottomSheet
          label="Registrar Cobro de Domicilio"
          isOpen={isCollectModalOpen}
          onOpenChange={(open) => setIsCollectModalOpen(open)}
          height="68vh"
        >
          <div className="p-4 bg-[#F2F1ED] text-[#121417] font-sans space-y-4">
            <div>
              <h2 className="text-base font-extrabold">
                Cobro Factura #{selectedCollectDelivery.invoice_number}
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                {selectedCollectDelivery.customer_name} • {selectedCollectDelivery.delivery_address}
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-[#6B7280] mb-1">
                Método de Pago Recibido
              </label>
              <select
                value={collectMethod}
                onChange={(e) => setCollectMethod(e.target.value as any)}
                className="w-full bg-white border-[1.5px] border-[#E3E1DA] rounded-xl p-3 text-xs font-bold outline-none"
              >
                <option value="efectivo">💵 Efectivo (Dinero en Mano)</option>
                <option value="transferencia">📲 Transferencia (Nequi / Daviplata / Bancolombia)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-[#6B7280] mb-1">
                Monto Recibido (COP)
              </label>
              <input
                type="number"
                step="any"
                value={receivedAmount}
                onChange={(e) => setReceivedAmount(e.target.value)}
                className="w-full bg-white border-[1.5px] border-[#E3E1DA] rounded-xl p-3 text-base font-mono font-extrabold outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-[#6B7280] mb-1">
                Notas / Referencia (Opcional)
              </label>
              <input
                type="text"
                value={collectNotes}
                onChange={(e) => setCollectNotes(e.target.value)}
                placeholder="Ej: Aprobación #1234 o pago completo"
                className="w-full bg-white border-[1.5px] border-[#E3E1DA] rounded-xl p-3 text-xs outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleConfirmCollectPayment}
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-[#15803D] hover:bg-[#116932] text-white font-extrabold text-xs uppercase tracking-wider border-0 cursor-pointer shadow-md"
            >
              {loading ? 'Guardando...' : '✓ Confirmar Cobro y Entrega'}
            </button>
          </div>
        </BottomSheet>
      )}
    </FieldOpsShell>
  );
};
