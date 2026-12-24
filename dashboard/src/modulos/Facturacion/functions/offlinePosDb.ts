import { authFetch as fetch } from '../../../utils/api';
import { createInvoiceApi } from './invoiceApi';

const DB_NAME = 'frant_pos_offline_v1';
const DB_VERSION = 1;
const STORE_CATALOG = 'catalog_snapshots';
const STORE_QUEUE = 'offline_invoices';
const ANCHOR_STORAGE_KEY = 'frant_offline_clock_anchor_v1';
export const OFFLINE_POS_EVENT = 'frant:offline-pos-updated';

export interface CatalogSnapshot {
  clientId: string;
  updatedAt: string;
  products: any[];
  customers: any[];
  bankAccounts: any[];
  employees: any[];
  storeProfile: any;
  nextInvoiceNumber: string;
}

export interface OfflineInvoiceRecord {
  localId: string;
  clientId: string;
  invoiceNumber: string;
  customerName: string;
  totalAmount: number;
  createdAtIso: string;
  status: 'queued' | 'syncing' | 'error';
  errorMessage?: string;
  payload: Record<string, any>;
  antiCheat: {
    offlineClientRef: string;
    serverAnchorMs: number | null;
    offlineClientTs: number;
    elapsedSinceAnchorMs: number | null;
    clockTamperSuspected: boolean;
    integrityDigest: string;
  };
}

interface ClockAnchor {
  serverNowMs: number;
  anchorPerfMs: number;
  anchorEpochMs: number;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB no disponible en este navegador.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CATALOG)) {
        db.createObjectStore(STORE_CATALOG, { keyPath: 'clientId' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        const store = db.createObjectStore(STORE_QUEUE, { keyPath: 'localId' });
        store.createIndex('by_client', 'clientId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Error abriendo IndexedDB.'));
  });
}

function dispatchOfflineUpdate(clientId: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_POS_EVENT, { detail: { clientId } }));
  }
}

export function recordServerClockAnchor(serverNowMs: number): void {
  if (typeof window === 'undefined' || !serverNowMs || isNaN(serverNowMs)) return;
  try {
    const anchor: ClockAnchor = {
      serverNowMs,
      anchorPerfMs: typeof performance !== 'undefined' ? performance.now() : 0,
      anchorEpochMs: Date.now(),
    };
    window.localStorage.setItem(ANCHOR_STORAGE_KEY, JSON.stringify(anchor));
  } catch {
    // Ignorar en almacenamiento restringido
  }
}

export async function refreshServerClockAnchor(clientId: string): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    const res = await fetch(`/api/clients/${clientId}/offline-time-anchor`);
    const json = await res.json();
    if (json?.success && json?.serverNowMs) {
      recordServerClockAnchor(Number(json.serverNowMs));
    }
  } catch {
    // Silencioso cuando está offline
  }
}

function readClockAnchor(): ClockAnchor | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ANCHOR_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ClockAnchor) : null;
  } catch {
    return null;
  }
}

async function computeIntegrityDigest(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(input);
      const buf = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 24);
    }
  } catch {
    // Fallback sin SubtleCrypto
  }
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return `fb-${Math.abs(hash).toString(16)}`;
}

export async function saveCatalogSnapshot(snapshot: CatalogSnapshot): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CATALOG, 'readwrite');
      tx.objectStore(STORE_CATALOG).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // No bloquear operación principal si IndexedDB falla
  }
}

export async function loadCatalogSnapshot(clientId: string): Promise<CatalogSnapshot | null> {
  try {
    const db = await openOfflineDb();
    return await new Promise<CatalogSnapshot | null>((resolve) => {
      const tx = db.transaction(STORE_CATALOG, 'readonly');
      const req = tx.objectStore(STORE_CATALOG).get(clientId);
      req.onsuccess = () => resolve((req.result as CatalogSnapshot) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function enqueueOfflineInvoice(
  clientId: string,
  payload: Record<string, any>
): Promise<OfflineInvoiceRecord> {
  const localId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `off-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const offlineClientRef = `pwa-off-${localId}`;
  const offlineClientTs = Date.now();
  const anchor = readClockAnchor();
  const currentPerf = typeof performance !== 'undefined' ? performance.now() : 0;

  let elapsedSinceAnchorMs: number | null = null;
  let clockTamperSuspected = false;
  if (anchor && currentPerf >= anchor.anchorPerfMs) {
    elapsedSinceAnchorMs = Math.round(currentPerf - anchor.anchorPerfMs);
    const expectedNow = anchor.serverNowMs + elapsedSinceAnchorMs;
    if (Math.abs(offlineClientTs - expectedNow) > 300_000) {
      clockTamperSuspected = true;
    }
  }

  const totalAmount = Number(payload.totalAmount || 0);
  const integrityDigest = await computeIntegrityDigest(
    `${clientId}|${offlineClientRef}|${totalAmount}|${offlineClientTs}|${payload.invoiceNumber || ''}`
  );

  const record: OfflineInvoiceRecord = {
    localId,
    clientId,
    invoiceNumber: String(payload.invoiceNumber || `OFF-${Date.now().toString().slice(-5)}`),
    customerName: String(payload.customerName || 'Consumidor Final'),
    totalAmount,
    createdAtIso: new Date(offlineClientTs).toISOString(),
    status: 'queued',
    payload: {
      ...payload,
      offlineClientRef,
      offlineAntiCheatMeta: {
        offlineClientRef,
        serverAnchorMs: anchor?.serverNowMs || null,
        offlineClientTs,
        elapsedSinceAnchorMs,
        clockTamperSuspected,
        integrityDigest,
      },
    },
    antiCheat: {
      offlineClientRef,
      serverAnchorMs: anchor?.serverNowMs || null,
      offlineClientTs,
      elapsedSinceAnchorMs,
      clockTamperSuspected,
      integrityDigest,
    },
  };

  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  dispatchOfflineUpdate(clientId);
  return record;
}

export async function listQueuedOfflineInvoices(clientId: string): Promise<OfflineInvoiceRecord[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise<OfflineInvoiceRecord[]>((resolve) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const idx = tx.objectStore(STORE_QUEUE).index('by_client');
      const req = idx.getAll(IDBKeyRange.only(clientId));
      req.onsuccess = () => {
        const list = (req.result as OfflineInvoiceRecord[]) || [];
        list.sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function deleteOfflineRecord(localId: string, clientId: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).delete(localId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  dispatchOfflineUpdate(clientId);
}

async function updateOfflineRecord(record: OfflineInvoiceRecord): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  dispatchOfflineUpdate(record.clientId);
}

export async function syncQueuedOfflineInvoices(
  clientId: string
): Promise<{ syncedCount: number; failedCount: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { syncedCount: 0, failedCount: 0 };
  }

  const queued = await listQueuedOfflineInvoices(clientId);
  if (queued.length === 0) return { syncedCount: 0, failedCount: 0 };

  let syncedCount = 0;
  let failedCount = 0;

  for (const item of queued) {
    try {
      await updateOfflineRecord({ ...item, status: 'syncing', errorMessage: undefined });
      const res = await createInvoiceApi(clientId, item.payload);
      if (res?.success) {
        await deleteOfflineRecord(item.localId, clientId);
        syncedCount += 1;
      } else {
        failedCount += 1;
        await updateOfflineRecord({
          ...item,
          status: 'error',
          errorMessage: res?.error || 'Rechazada por el servidor al sincronizar.',
        });
      }
    } catch (err: any) {
      failedCount += 1;
      await updateOfflineRecord({
        ...item,
        status: 'queued',
        errorMessage: err?.message || 'Error temporal de red al sincronizar.',
      });
    }
  }

  if (syncedCount > 0) {
    await refreshServerClockAnchor(clientId);
  }
  return { syncedCount, failedCount };
}

/**
 * Emite una factura en línea y, si no hay señal o falla la red, la resguarda automáticamente
 * en IndexedDB con sello Anti-Cheat para sincronización automática al reconectar.
 */
export async function submitInvoiceWithOfflineFallback(
  clientId: string,
  payload: Record<string, any>
): Promise<{
  success: boolean;
  offlineQueued?: boolean;
  offlineRecord?: OfflineInvoiceRecord;
  invoice?: any;
  error?: string;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const rec = await enqueueOfflineInvoice(clientId, payload);
    return {
      success: true,
      offlineQueued: true,
      offlineRecord: rec,
      invoice: {
        id: rec.localId,
        invoice_number: rec.invoiceNumber,
        customer_name: rec.customerName,
        total_amount: rec.totalAmount,
        status: 'offline_queued',
        created_at: rec.createdAtIso,
      },
    };
  }

  try {
    const res = await createInvoiceApi(clientId, payload);
    return res;
  } catch (err: any) {
    const isNetworkError =
      (typeof navigator !== 'undefined' && !navigator.onLine) ||
      err?.name === 'TypeError' ||
      /failed to fetch|network|load failed/i.test(String(err?.message || ''));

    if (isNetworkError) {
      const rec = await enqueueOfflineInvoice(clientId, payload);
      return {
        success: true,
        offlineQueued: true,
        offlineRecord: rec,
        invoice: {
          id: rec.localId,
          invoice_number: rec.invoiceNumber,
          customer_name: rec.customerName,
          total_amount: rec.totalAmount,
          status: 'offline_queued',
          created_at: rec.createdAtIso,
        },
      };
    }

    return {
      success: false,
      error: err?.message || 'Error de conexión al emitir factura.',
    };
  }
}
