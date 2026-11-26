import React, { useEffect, useState } from 'react';
import type { DeliveryInvoice } from '../types/domicilios.types';
import { fetchDeliveriesApi, updateDeliveryStatusApi } from '../functions/domiciliosApi';
import { buildStopGoogleMapsUrl, getDistanceKm } from '../functions/domiciliosCalculators';

export interface TodayDeliveriesWidgetProps {
  clientId: string;
  limit?: number;
  onOpenFullModule?: () => void;
}

/**
 * Widget compacto reutilizable para el Módulo Todo-en-Uno (Cockpit).
 * Muestra las entregas pendientes del día con acceso a Google Maps y cierre en 1 clic.
 */
export const TodayDeliveriesWidget: React.FC<TodayDeliveriesWidgetProps> = ({
  clientId,
  limit = 6,
  onOpenFullModule,
}) => {
  const [deliveries, setDeliveries] = useState<DeliveryInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      const list = await fetchDeliveriesApi(clientId);
      setDeliveries(list.filter((d) => d.delivery_status !== 'entregado'));
    } catch (err) {
      console.error('[TodayDeliveriesWidget] Error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [clientId]);

  const handleComplete = async (id: string) => {
    setUpdatingId(id);
    try {
      const res = await updateDeliveryStatusApi(clientId, id, 'entregado');
      if (res.success) await load();
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="bg-white border border-[#E2DFD7] p-4 space-y-3 shadow-xs">
      <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
        <div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D9381E] block">
            DESPACHOS ACTIVOS
          </span>
          <h4 className="font-serif text-base font-bold text-[#161616]">
            Domicilios Pendientes ({deliveries.length})
          </h4>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="text-[10px] font-mono font-bold uppercase text-[#76746E] hover:text-[#161616] cursor-pointer bg-transparent border-0"
          >
            Refrescar
          </button>
          {onOpenFullModule && (
            <button
              type="button"
              onClick={onOpenFullModule}
              className="px-2 py-1 text-[10px] font-mono font-bold uppercase bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] hover:border-[#161616] cursor-pointer"
            >
              Ver Todos →
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <p className="text-xs font-mono text-[#76746E] py-4 text-center">Cargando domicilios...</p>
      ) : deliveries.length === 0 ? (
        <p className="text-xs font-mono text-[#76746E] py-4 text-center">No hay domicilios pendientes.</p>
      ) : (
        <div className="divide-y divide-[#E2DFD7]">
          {deliveries.slice(0, limit).map((d) => {
            const addr = d.delivery_address || d.customer_address || '';
            return (
              <div key={d.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-[#161616]">#{d.invoice_number}</span>
                    <span className="font-medium text-[#161616] truncate">{d.customer_name}</span>
                  </div>
                  <p className="text-[11px] text-[#76746E] truncate">
                    {addr} • {getDistanceKm(d).toFixed(1)} km
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={buildStopGoogleMapsUrl(addr)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-1 bg-[#1E4620] text-white text-[10px] font-mono font-bold uppercase no-underline"
                  >
                    Maps
                  </a>
                  <button
                    type="button"
                    disabled={updatingId === d.id}
                    onClick={() => handleComplete(d.id)}
                    className="px-2 py-1 bg-[#D9381E] text-white text-[10px] font-mono font-bold uppercase border-0 cursor-pointer disabled:opacity-40"
                  >
                    ✓
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
