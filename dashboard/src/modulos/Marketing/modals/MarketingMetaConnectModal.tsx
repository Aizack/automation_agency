import React, { useState, useEffect } from 'react';
import { marketingApi } from '../functions/marketingApi';
import type { MetaConnectionStatus } from '../types/marketing.types';

interface MarketingMetaConnectModalProps {
  clientId: string;
  isOpen: boolean;
  onClose: () => void;
  onUpdated: (status: MetaConnectionStatus) => void;
  onNotify: (msg: string) => void;
}

export const MarketingMetaConnectModal: React.FC<MarketingMetaConnectModalProps> = ({
  clientId,
  isOpen,
  onClose,
  onUpdated,
  onNotify,
}) => {
  const [status, setStatus] = useState<MetaConnectionStatus | null>(null);
  const [pixelId, setPixelId] = useState('');
  const [adAccountId, setAdAccountId] = useState('');
  const [pageId, setPageId] = useState('');
  const [igUserId, setIgUserId] = useState('');
  const [smokeResults, setSmokeResults] = useState<Array<{
    permission: string;
    ok: boolean;
    status: number;
    error: string | null;
  }>>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    marketingApi
      .getMetaStatus(clientId)
      .then((s) => {
        if (!active) return;
        setStatus(s);
        setPixelId(s.social.pixelId || '');
        setAdAccountId(s.social.adAccountId || '');
        setPageId(s.social.pageId || '');
        setIgUserId(s.social.igUserId || '');
      })
      .catch((err: any) => {
        if (active) onNotify(`Error consultando Meta: ${err.message}`);
      });
    return () => {
      active = false;
    };
  }, [isOpen, clientId, onNotify]);

  if (!isOpen) return null;

  const handleOAuthConnect = async () => {
    try {
      const res = await marketingApi.getMetaOAuthUrl(clientId);
      window.open(res.url, '_blank', 'width=680,height=760');
    } catch (err: any) {
      onNotify(`OAuth Meta: ${err.message}`);
    }
  };

  const handleSaveIds = async () => {
    try {
      setBusy(true);
      const updated = await marketingApi.saveMetaConfig(clientId, {
        metaPixelId: pixelId || undefined,
        metaAdAccountId: adAccountId || undefined,
        metaPageId: pageId || undefined,
        metaIgUserId: igUserId || undefined,
      });
      setStatus(updated);
      onUpdated(updated);
      onNotify('Configuración Meta Social / CAPI guardada.');
    } catch (err: any) {
      onNotify(`Error guardando: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSmokeTest = async () => {
    try {
      setBusy(true);
      const out = await marketingApi.runMetaSmokeTest(clientId);
      setSmokeResults(out.results);
      onNotify('Pruebas Graph API ejecutadas. Revisa resultados por permiso.');
    } catch (err: any) {
      onNotify(`Prueba API: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="ax-float-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold">Conexión Meta Tech Provider &amp; App Review</h3>
            <p className="text-xs" style={{ color: 'var(--ax-text-secondary)' }}>
              Paquete completo de permisos (FB Pages + Instagram + Insights + Ads + Leads + CAPI + WABA)
            </p>
          </div>
          <button type="button" onClick={onClose} className="ax-btn-soft px-3 py-1 text-xs">
            Cerrar ✕
          </button>
        </div>

        <div className="ax-inset p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-bold">
              Facebook / Instagram: {status?.social.connected ? `Conectado (${status.social.pageName || status.social.pageId})` : 'Pendiente OAuth Social'}
            </div>
            <div style={{ color: 'var(--ax-text-muted)' }}>
              WhatsApp WABA: {status?.whatsapp.connected ? `Activo (${status.whatsapp.wabaId || 'Env'})` : 'No conectado'}
            </div>
          </div>
          <button type="button" onClick={() => void handleOAuthConnect()} className="ax-btn-primary px-4 py-2 text-xs">
            Conectar Facebook &amp; IG (Paquete Completo) ↗
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Dataset / Pixel ID (Para Meta CAPI)</label>
            <input type="text" value={pixelId} onChange={(e) => setPixelId(e.target.value)} placeholder="Ej: 123456789012345" className="ax-input w-full px-3 py-2 ax-mono" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Ad Account ID (act_...)</label>
            <input type="text" value={adAccountId} onChange={(e) => setAdAccountId(e.target.value)} placeholder="Ej: act_57278443" className="ax-input w-full px-3 py-2 ax-mono" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Facebook Page ID</label>
            <input type="text" value={pageId} onChange={(e) => setPageId(e.target.value)} className="ax-input w-full px-3 py-2 ax-mono" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Instagram Business ID</label>
            <input type="text" value={igUserId} onChange={(e) => setIgUserId(e.target.value)} className="ax-input w-full px-3 py-2 ax-mono" />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void handleSaveIds()} className="ax-btn-primary px-4 py-2 text-xs">
            Guardar IDs en ERP
          </button>
          <button type="button" disabled={busy} onClick={() => void handleSmokeTest()} className="ax-btn-soft px-4 py-2 text-xs">
            Ejecutar Llamadas de Prueba (0 → 1 App Review)
          </button>
        </div>

        {smokeResults.length > 0 && (
          <div className="ax-inset p-3 space-y-1.5 text-xs">
            <div className="font-bold">Resultado llamadas reales Graph API (para App Review):</div>
            {smokeResults.map((r) => (
              <div key={r.permission} className="flex items-center justify-between gap-2 ax-mono">
                <span>{r.permission}</span>
                <span style={{ color: r.ok ? 'var(--ax-success)' : 'var(--ax-danger)' }}>
                  {r.ok ? `✓ ${r.status} OK` : `✕ ${r.status} (${r.error})`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
