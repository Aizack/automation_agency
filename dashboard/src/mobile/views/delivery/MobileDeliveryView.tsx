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

const fmtCOP = (v: number) => `$${Math.round(Number(v) || 0).toLocaleString('es-CO')}`;

export const MobileDeliveryView: React.FC<MobileDeliveryViewProps> = ({
  clientId,
  clientData,
  activeUserName,
  onLogout,
  onGoToEmployeePortal,
}) => {
  const [deliveryTab, setDeliveryTab] = useState<'en_ruta' | 'entregados'>('en_ruta');
  const [deliveries, setDeliveries] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedCollectDelivery, setSelectedCollectDelivery] = useState<DeliveryOrder | null>(null);
  const [isCollectModalOpen, setIsCollectModalOpen] = useState(false);
  const [collectMethod, setCollectMethod] = useState<'efectivo' | 'transferencia'>('efectivo');
  const [receivedAmount, setReceivedAmount] = useState('');
  const [collectNotes, setCollectNotes] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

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

  useEffect(() => {
    fetchDeliveries();
  }, [clientId, employeeId]);

  const handleUpdateStatus = async (invoiceId: string, status: string) => {
    try {
      setLoading(true);
      setBanner(null);
      const res = await fetch(`/api/clients/${clientId}/deliveries/${invoiceId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          delivery_status: status,
          delivery_date: null,
          notes: `Actualizado a '${status}' por ${activeUserName}`,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setBanner({ type: 'success', text: 'Estado de entrega actualizado correctamente.' });
        await fetchDeliveries();
      } else {
        setBanner({ type: 'error', text: data.error || 'Error al actualizar el estado de entrega.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Error de conexión al actualizar la entrega.' });
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmCollectPayment = async () => {
    if (!selectedCollectDelivery) return;
    try {
      setLoading(true);
      setBanner(null);
      const res = await fetch(
        `/api/clients/${clientId}/deliveries/${selectedCollectDelivery.invoice_id}/collect-payment`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            payment_method: collectMethod,
            received_amount: receivedAmount
              ? parseFloat(receivedAmount)
              : selectedCollectDelivery.total_amount,
            notes: collectNotes,
            employee_name: activeUserName,
          }),
        }
      );
      const data = await res.json();
      if (data.success) {
        setBanner({ type: 'success', text: 'Cobro registrado y entrega completada con éxito.' });
        setIsCollectModalOpen(false);
        setSelectedCollectDelivery(null);
        setCollectNotes('');
        await fetchDeliveries();
      } else {
        setBanner({ type: 'error', text: data.error || 'Error al registrar el cobro.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Error de conexión al registrar el cobro.' });
    } finally {
      setLoading(false);
    }
  };

  // Filtrar SIEMPRE por delivery_status (nunca por status de factura)
  const pendingDeliveries = deliveries.filter(
    (d) => d.delivery_status !== 'delivered' && d.delivery_status !== 'entregado'
  );
  const completedDeliveries = deliveries.filter(
    (d) => d.delivery_status === 'delivered' || d.delivery_status === 'entregado'
  );
  const totalCount = deliveries.length;
  const progressPct = totalCount > 0 ? Math.round((completedDeliveries.length / totalCount) * 100) : 0;

  const collectedCashToday = completedDeliveries
    .filter((d) => (d.payment_method || '').toLowerCase().includes('efectivo'))
    .reduce((sum, d) => sum + (parseFloat(String(d.total_amount)) || 0), 0);

  // Dock fijo de 3 tabs: En Ruta | Entregados | Mi Turno
  const dockItems: FieldOpsDockItem[] = [
    {
      id: 'en_ruta',
      icon: 'two_wheeler',
      label: 'En Ruta',
      badge: pendingDeliveries.length,
      active: deliveryTab === 'en_ruta',
      onClick: () => setDeliveryTab('en_ruta'),
    },
    {
      id: 'entregados',
      icon: 'task_alt',
      label: 'Entregados',
      active: deliveryTab === 'entregados',
      onClick: () => setDeliveryTab('entregados'),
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
      userSubtitle={`Domiciliario · ${clientData?.name || 'Local'}`}
      onLogout={onLogout}
      dockItems={dockItems}
      headerRight={
        <button
          type="button"
          onClick={fetchDeliveries}
          className="mobile-header-glass-btn w-9 h-9 rounded-xl text-white flex items-center justify-center cursor-pointer"
          title="Actualizar Ruta"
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

      {deliveryTab === 'en_ruta' && (
        <div className="space-y-3">
          {/* Progreso de Ruta */}
          <section className="bg-white border border-[#E2DFD7] rounded-2xl p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#5F5C55] block">
                  Progreso de Ruta Hoy
                </span>
                <span className="text-lg font-extrabold text-[#121417]">
                  {completedDeliveries.length} de {totalCount} paradas
                </span>
              </div>
              <span className="px-3 py-1 rounded-full mobile-soft-green text-[11px] font-bold">
                {pendingDeliveries.length > 0 ? 'En Ruta' : 'Completada'}
              </span>
            </div>
            <div className="h-2 bg-[#ECEAE3] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#15803D] rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </section>

          {loading && deliveries.length === 0 ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              Cargando entregas asignadas...
            </div>
          ) : pendingDeliveries.length === 0 ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              <span className="material-symbols-outlined text-3xl text-[#15803D] block mb-1">
                verified
              </span>
              No tienes entregas pendientes en ruta.
            </div>
          ) : (
            pendingDeliveries.map((d, idx) => {
              const isPaid = d.payment_status === 'paid';
              const cleanPhone = String(d.customer_phone || '').replace(/\D/g, '');
              const waHref = cleanPhone
                ? `https://wa.me/${cleanPhone.length === 10 ? `57${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(
                    `Hola ${d.customer_name}, voy en camino con tu pedido #${d.invoice_number}.`
                  )}`
                : null;
              const mapsHref = `https://maps.google.com/?q=${encodeURIComponent(d.delivery_address || '')}`;

              return (
                <div
                  key={d.invoice_id}
                  className={`bg-white rounded-2xl p-4 space-y-3 shadow-xs ${
                    idx === 0 ? 'border-2 border-[#D9381E]' : 'border border-[#E2DFD7]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-xs font-extrabold ${
                        idx === 0 ? 'text-[#D9381E]' : 'text-[#121417]'
                      }`}
                    >
                      {idx === 0 ? '📍 SIGUIENTE PARADA · ' : ''}#{d.invoice_number}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        isPaid ? 'mobile-soft-green' : 'mobile-soft-amber'
                      }`}
                    >
                      {isPaid ? 'Ya pagado' : `Cobrar ${fmtCOP(d.total_amount)}`}
                    </span>
                  </div>

                  <div>
                    <strong className="text-sm font-extrabold text-[#121417] block">
                      {d.customer_name}
                    </strong>
                    <span className="text-xs text-[#5F5C55] block mt-0.5">
                      {d.delivery_address || 'Sin dirección registrada'}
                    </span>
                    {d.notes && (
                      <span className="text-[11px] text-[#5F5C55] italic block mt-1">{d.notes}</span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noreferrer"
                      className="py-2.5 rounded-xl bg-[#F2F1ED] text-[#121417] text-xs font-bold text-center no-underline"
                    >
                      🗺️ Google Maps
                    </a>
                    {waHref ? (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noreferrer"
                        className="py-2.5 rounded-xl mobile-soft-green text-xs font-bold text-center no-underline"
                      >
                        💬 WhatsApp
                      </a>
                    ) : (
                      <span className="py-2.5 rounded-xl bg-[#F2F1ED] text-[#5F5C55] text-xs text-center">
                        Sin teléfono
                      </span>
                    )}
                  </div>

                  {isPaid ? (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleUpdateStatus(d.invoice_id, 'delivered')}
                      className="w-full py-3 rounded-xl bg-[#121417] text-white text-xs font-extrabold border-0 cursor-pointer disabled:opacity-50"
                    >
                      ✓ Marcar como Entregado
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setSelectedCollectDelivery(d);
                        setReceivedAmount(String(Math.round(Number(d.total_amount || 0))));
                        setCollectMethod('efectivo');
                        setIsCollectModalOpen(true);
                      }}
                      className="w-full py-3 rounded-xl bg-[#D9381E] text-white text-xs font-extrabold border-0 cursor-pointer disabled:opacity-50"
                    >
                      💵 Cobrar {fmtCOP(d.total_amount)} y Entregar
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {deliveryTab === 'entregados' && (
        <div className="space-y-3">
          <div className="bg-white border border-[#E2DFD7] rounded-2xl p-4 text-center text-xs text-[#5F5C55]">
            Hoy has entregado <strong className="text-[#121417]">{completedDeliveries.length} pedido(s)</strong> ·
            Recaudo efectivo: <strong className="font-mono text-[#121417]">{fmtCOP(collectedCashToday)}</strong>
          </div>
          {completedDeliveries.map((d) => (
            <div
              key={d.invoice_id}
              className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <strong className="text-xs font-extrabold text-[#121417] block truncate">
                  #{d.invoice_number} · {d.customer_name}
                </strong>
                <span className="text-[11px] text-[#5F5C55] block truncate">{d.delivery_address}</span>
              </div>
              <span className="mobile-soft-green px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0">
                Entregado
              </span>
            </div>
          ))}
        </div>
      )}

      {/* BottomSheet de Cobro Contra-Entrega (cero window.alert) */}
      <BottomSheet
        isOpen={isCollectModalOpen}
        onOpenChange={(open) => setIsCollectModalOpen(open)}
        label={
          selectedCollectDelivery
            ? `Cobro · #${selectedCollectDelivery.invoice_number}`
            : 'Confirmar Cobro'
        }
        height="72vh"
      >
        {selectedCollectDelivery && (
          <div className="p-4 bg-[#FAF8F3] text-[#121417] space-y-3 h-full overflow-y-auto text-xs select-text">
            <div className="bg-[#F2F1ED] rounded-xl p-3">
              <strong className="text-[#121417] block">{selectedCollectDelivery.customer_name}</strong>
              <span className="text-[#5F5C55]">
                Valor a cobrar:{' '}
                <strong className="font-mono text-[#D9381E]">
                  {fmtCOP(selectedCollectDelivery.total_amount)}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['efectivo', 'transferencia'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCollectMethod(m)}
                  className={`py-2.5 rounded-xl font-bold capitalize border cursor-pointer ${
                    collectMethod === m
                      ? 'bg-[#121417] text-white border-[#121417]'
                      : 'bg-white text-[#121417] border-[#E2DFD7]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1">
                Monto Recibido ($ COP)
              </label>
              <input
                type="number"
                step="any"
                value={receivedAmount}
                onChange={(e) => setReceivedAmount(e.target.value)}
                className="w-full py-2.5 px-3 rounded-xl bg-white border border-[#E2DFD7] font-mono text-base font-bold outline-none"
              />
            </div>

            <input
              type="text"
              value={collectNotes}
              onChange={(e) => setCollectNotes(e.target.value)}
              placeholder="Nota o referencia de transferencia (opcional)"
              className="w-full py-2.5 px-3 rounded-xl bg-white border border-[#E2DFD7] text-base outline-none"
            />

            <button
              type="button"
              disabled={loading}
              onClick={handleConfirmCollectPayment}
              className="w-full py-3.5 rounded-xl bg-[#15803D] text-white text-xs font-extrabold border-0 cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Registrando...' : '✓ Confirmar Cobro y Entregar'}
            </button>
          </div>
        )}
      </BottomSheet>
    </FieldOpsShell>
  );
};
