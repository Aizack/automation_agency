import React from 'react';
import type { DeliveryEmployee, DeliveryInvoice } from '../types/domicilios.types';
import {
  buildStopGoogleMapsUrl,
  buildWhatsAppDeliveryUrl,
  getDistanceKm,
} from '../functions/domiciliosCalculators';

interface DeliveryStopCardProps {
  delivery: DeliveryInvoice;
  stopNumber: number;
  employees: DeliveryEmployee[];
  isDeliveryDriver: boolean;
  updatingId: string | null;
  copiedId: string | null;
  onCopyAddress: (address: string, invoiceId: string) => void;
  onAssignDeliveryGuy: (invoiceId: string, guyId: string) => void;
  onOpenReagenda: (delivery: DeliveryInvoice) => void;
  onMarkDelivered: (invoiceId: string) => void;
}

export const DeliveryStopCard: React.FC<DeliveryStopCardProps> = ({
  delivery: dev,
  stopNumber,
  employees,
  isDeliveryDriver,
  updatingId,
  copiedId,
  onCopyAddress,
  onAssignDeliveryGuy,
  onOpenReagenda,
  onMarkDelivered,
}) => {
  const distance = getDistanceKm(dev);
  const isCompleted = dev.delivery_status === 'entregado';
  const isRescheduled = dev.delivery_status === 'reagendado';
  const address = dev.delivery_address || dev.customer_address || '';
  const mapsUrl = buildStopGoogleMapsUrl(address);
  const waUrl = buildWhatsAppDeliveryUrl(dev);

  return (
    <div
      className={`bg-white border rounded-none p-5 transition-all duration-200 relative flex flex-col justify-between shadow-xs ${
        isCompleted
          ? 'border-[#E2DFD7] bg-[#FAF8F5]/60 opacity-75'
          : isRescheduled
            ? 'border-[#D9381E]/40 hover:border-[#D9381E]'
            : 'border-[#E2DFD7] hover:border-[#161616]'
      }`}
    >
      <div>
        {/* Top Header Card */}
        <div className="flex justify-between items-start mb-3 pb-3 border-b border-[#E2DFD7]">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 bg-[#161616] text-[#F6F4EE] font-mono font-bold text-[11px] flex items-center justify-center rounded-none shrink-0">
              #{stopNumber}
            </span>
            <div>
              <span className="text-[10px] text-[#76746E] font-mono uppercase tracking-wider block">
                FACTURA #{dev.invoice_number}
              </span>
              <div className="flex items-center gap-2 mt-0.5">
                <h4 className="font-serif font-bold text-sm text-[#161616] truncate max-w-[150px]" title={dev.customer_name}>
                  {dev.customer_name}
                </h4>
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#25D366] hover:text-[#128C7E] inline-flex items-center p-0.5"
                    title={`Enviar WhatsApp a ${dev.customer_phone}`}
                  >
                    <span className="material-symbols-outlined text-[16px]">chat</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          <span
            className={`px-2 py-0.5 rounded-none text-[9px] font-mono font-bold uppercase border tracking-wider ${
              isCompleted
                ? 'bg-[#E6F4EA] text-[#137333] border-[#CEEAD6]'
                : isRescheduled
                  ? 'bg-[#FCE8E6] text-[#C5221F] border-[#FAD2CF]'
                  : 'bg-[#FEF7E0] text-[#B45309] border-[#FDE68A]'
            }`}
          >
            {dev.delivery_status}
          </span>
        </div>

        {/* Detalle de Dirección & Haversine */}
        <div className="space-y-2 text-xs py-1 my-2">
          <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center justify-between bg-[#FAF8F5] p-2.5 border border-[#E2DFD7]">
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex gap-2 min-w-0 flex-1 hover:text-[#D9381E] transition-colors no-underline group"
              title="Abrir ubicación en Google Maps / GPS de tu teléfono"
            >
              <span className="material-symbols-outlined text-[#D9381E] text-[18px] shrink-0 mt-0.5 group-hover:scale-110 transition-transform">
                pin_drop
              </span>
              <span className="text-[#161616] font-medium leading-snug break-words text-xs group-hover:underline">
                {address}
              </span>
            </a>
            <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 bg-[#1E4620] hover:bg-[#153417] text-white text-[10px] font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-colors rounded-none uppercase tracking-wider no-underline shadow-xs"
                title="Abrir directamente en Google Maps / Navegación GPS"
              >
                <span className="material-symbols-outlined text-[14px]">map</span>
                Google Maps
              </a>
              <button
                type="button"
                onClick={() => onCopyAddress(address, dev.id)}
                className="px-2 py-1.5 bg-white border border-[#E2DFD7] text-[10px] font-mono font-bold text-[#76746E] hover:text-[#161616] hover:bg-[#EAE6DF] cursor-pointer transition-colors rounded-none uppercase tracking-wider"
                title="Copiar dirección al portapapeles"
              >
                {copiedId === dev.id ? '✓' : 'Copiar'}
              </button>
            </div>
          </div>

          <div className="flex justify-between items-center text-[11px] pt-1">
            <span className="text-[#76746E]">Distancia de Tienda:</span>
            <span className="font-mono font-bold text-[#161616]">{distance.toFixed(2)} km</span>
          </div>

          <div className="flex justify-between items-center text-[11px]">
            <span className="text-[#76746E]">Costo Domicilio:</span>
            <span className="font-mono font-bold text-[#D9381E]">
              {parseFloat(dev.delivery_fee) > 0 ? `$${parseFloat(dev.delivery_fee).toLocaleString('es-CO')}` : 'Gratis'}
            </span>
          </div>

          <div className="flex justify-between items-center text-[11px]">
            <span className="text-[#76746E]">Fecha Programada:</span>
            <span className="font-mono font-bold text-[#161616]">
              {dev.delivery_date
                ? new Date(dev.delivery_date).toLocaleDateString('es-CO', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : 'No programada'}
            </span>
          </div>

          {/* Asignación de Repartidor */}
          <div className="flex justify-between items-center text-[11px] pt-2 border-t border-[#E2DFD7]">
            <span className="text-[#76746E] flex items-center gap-1 font-mono uppercase text-[10px]">
              <span className="material-symbols-outlined text-[13px] text-[#D9381E]">person</span>
              Repartidor:
            </span>
            {isDeliveryDriver ? (
              <span className="font-mono font-bold text-[#161616] text-[10px] bg-[#FAF8F5] border border-[#E2DFD7] px-2 py-0.5">
                🛵 {dev.delivery_guy_name || employees.find((e) => e.id === dev.delivery_guy_id)?.name || 'Asignado a ti'}
              </span>
            ) : (
              <select
                value={dev.delivery_guy_id || ''}
                disabled={updatingId === dev.id}
                onChange={(e) => onAssignDeliveryGuy(dev.id, e.target.value)}
                className="bg-[#FAF8F5] border border-[#E2DFD7] rounded-none text-[10px] font-mono font-bold text-[#161616] p-1 outline-none cursor-pointer max-w-[140px] focus:border-[#161616]"
              >
                <option value="">Sin Asignar</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} {emp.last_name || ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Nota de Reagendamiento */}
          {(dev.reschedule_notes || dev.delivery_status === 'reagendado') && (
            <div className="bg-[#FFF8E1] border border-[#FFE082] p-2 text-[10px] text-[#795548] font-mono mt-2">
              <span className="font-bold text-[#B78103] uppercase tracking-wider block mb-0.5">Motivo Reagenda:</span>
              {dev.reschedule_notes || 'Fecha de entrega reprogramada'}
            </div>
          )}
        </div>
      </div>

      {/* Acciones del Domicilio */}
      <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E2DFD7] mt-2">
        {!isCompleted ? (
          <>
            <button
              type="button"
              disabled={updatingId === dev.id}
              onClick={() => onOpenReagenda(dev)}
              className="px-3 py-1.5 bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] font-mono font-bold rounded-none text-[11px] cursor-pointer flex items-center gap-1 transition-colors uppercase tracking-wider"
              title="Cambiar fecha de entrega"
            >
              <span className="material-symbols-outlined text-[15px] text-[#76746E]">calendar_month</span>
              Reagendar
            </button>

            <button
              type="button"
              disabled={updatingId === dev.id}
              onClick={() => onMarkDelivered(dev.id)}
              className="px-3 py-1.5 bg-[#D9381E] hover:bg-[#b82e18] text-white font-mono font-bold rounded-none text-[11px] cursor-pointer flex items-center gap-1 transition-colors shadow-xs uppercase tracking-wider border-0"
            >
              <span className="material-symbols-outlined text-[15px]">check_circle</span>
              ENTREGADO
            </button>
          </>
        ) : (
          <div className="flex items-center gap-1.5 text-xs text-[#137333] font-mono font-bold py-1">
            <span className="material-symbols-outlined text-[16px]">verified</span>
            ENTREGA COMPLETADA
          </div>
        )}
      </div>
    </div>
  );
};
