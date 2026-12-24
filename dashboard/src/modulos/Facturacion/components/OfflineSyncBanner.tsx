import React, { useCallback, useEffect, useState } from 'react';
import {
  listQueuedOfflineInvoices,
  OFFLINE_POS_EVENT,
  refreshServerClockAnchor,
  syncQueuedOfflineInvoices,
  type OfflineInvoiceRecord,
} from '../functions/offlinePosDb';
import { formatPrice } from '../functions/invoiceCalculators';

interface OfflineSyncBannerProps {
  clientId: string;
  onSynced?: () => void;
}

export const OfflineSyncBanner: React.FC<OfflineSyncBannerProps> = ({ clientId, onSynced }) => {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [queuedItems, setQueuedItems] = useState<OfflineInvoiceRecord[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncNote, setLastSyncNote] = useState('');

  const refreshQueue = useCallback(async () => {
    const list = await listQueuedOfflineInvoices(clientId);
    setQueuedItems(list);
  }, [clientId]);

  const handleSyncNow = useCallback(async () => {
    if (syncing || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    try {
      setSyncing(true);
      setLastSyncNote('');
      const { syncedCount, failedCount } = await syncQueuedOfflineInvoices(clientId);
      await refreshQueue();
      if (syncedCount > 0) {
        setLastSyncNote(`${syncedCount} factura(s) sincronizada(s) con el servidor.`);
        onSynced?.();
      } else if (failedCount > 0) {
        setLastSyncNote(`${failedCount} comprobante(s) requieren revisión.`);
      }
    } finally {
      setSyncing(false);
    }
  }, [clientId, onSynced, refreshQueue, syncing]);

  useEffect(() => {
    refreshQueue();
    refreshServerClockAnchor(clientId);

    const onOnline = () => {
      setIsOnline(true);
      void handleSyncNow();
    };
    const onOffline = () => setIsOnline(false);
    const onQueueChange = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.clientId || detail.clientId === clientId) {
        void refreshQueue();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(OFFLINE_POS_EVENT, onQueueChange);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(OFFLINE_POS_EVENT, onQueueChange);
    };
  }, [clientId, handleSyncNow, refreshQueue]);

  if (isOnline && queuedItems.length === 0 && !lastSyncNote) {
    return null;
  }

  return (
    <div
      className={`rounded-2xl px-3.5 py-2.5 border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs ${
        !isOnline
          ? 'bg-[#121417] text-white border-[#D9381E]/60'
          : queuedItems.length > 0
            ? 'bg-[#FFFBEB] text-[#92400E] border-[#F59E0B]'
            : 'bg-[#ECFDF5] text-[#065F46] border-[#10B981]'
      }`}
    >
      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
        <span className="material-symbols-outlined text-[18px] shrink-0">
          {!isOnline ? 'cloud_off' : queuedItems.length > 0 ? 'sync_problem' : 'cloud_done'}
        </span>
        <div className="min-w-0">
          {!isOnline ? (
            <>
              <strong className="block font-extrabold">
                Modo POS Offline Activo · Sin conexión a internet
              </strong>
              <span className="text-[11px] opacity-85 block">
                Puedes facturar normalmente; tus ventas quedan guardadas en este equipo ({queuedItems.length} en cola) y se subirán al volver la señal. Las DIAN quedan pendientes hasta reconectar.
              </span>
            </>
          ) : queuedItems.length > 0 ? (
            <>
              <strong className="block font-extrabold">
                {queuedItems.length} factura(s) emitida(s) sin internet lista(s) para sincronizar
              </strong>
              <span className="text-[11px] block">
                Última en cola: #{queuedItems[queuedItems.length - 1].invoiceNumber} ·{' '}
                {formatPrice(queuedItems[queuedItems.length - 1].totalAmount)}
                {queuedItems.some((q) => q.errorMessage)
                  ? ` — Error: ${queuedItems.find((q) => q.errorMessage)?.errorMessage}`
                  : ''}
              </span>
            </>
          ) : (
            <strong className="block font-bold">{lastSyncNote}</strong>
          )}
        </div>
      </div>

      {isOnline && queuedItems.length > 0 && (
        <button
          type="button"
          disabled={syncing}
          onClick={() => void handleSyncNow()}
          className="px-3.5 py-2 rounded-xl bg-[#D9381E] hover:bg-[#B82E17] text-white font-extrabold text-[11px] uppercase tracking-wider border-0 cursor-pointer shrink-0 disabled:opacity-50"
        >
          {syncing ? 'Sincronizando...' : `Sincronizar ahora (${queuedItems.length})`}
        </button>
      )}
    </div>
  );
};
