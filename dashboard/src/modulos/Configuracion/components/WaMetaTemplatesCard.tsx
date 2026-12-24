import React, { useCallback, useEffect, useState } from 'react';
import { authFetch } from '../../../utils/api';

interface TemplateStatusRow {
  name: string;
  purpose: string;
  status: string;
  action?: string;
  error?: string;
}

interface WaMetaTemplatesCardProps {
  clientId: string;
  isMetaConnected: boolean;
}

export const WaMetaTemplatesCard: React.FC<WaMetaTemplatesCardProps> = ({
  clientId,
  isMetaConnected,
}) => {
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [templates, setTemplates] = useState<TemplateStatusRow[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadStatuses = useCallback(async () => {
    if (!clientId || !isMetaConnected) return;
    try {
      setLoading(true);
      const res = await authFetch(`/api/clients/${clientId}/meta/templates-status`);
      const json = await res.json();
      if (json.success) {
        setConfigured(Boolean(json.configured));
        setTemplates(Array.isArray(json.templates) ? json.templates : []);
      }
    } catch {
      // Silencioso si no hay WABA ID configurado aún
    } finally {
      setLoading(false);
    }
  }, [clientId, isMetaConnected]);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  if (!isMetaConnected) return null;

  const handleProvision = async () => {
    try {
      setSyncing(true);
      setFeedback(null);
      const res = await authFetch(`/api/clients/${clientId}/meta/provision-templates`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!json.success) {
        throw new Error(json.error || 'No se pudieron sincronizar las plantillas Meta.');
      }
      const rows: TemplateStatusRow[] = Array.isArray(json.templates) ? json.templates : [];
      setConfigured(true);
      setTemplates(rows);
      const failedCount = rows.filter((r) => r.status === 'FAILED').length;
      if (failedCount > 0) {
        setFeedback(
          'Meta reportó observación en una plantilla (revisa que tu WABA ID esté conectado).'
        );
      } else {
        setFeedback(
          'Plantillas UTILITY sincronizadas automáticamente en tu cuenta WABA de Meta.'
        );
      }
    } catch (err: unknown) {
      setFeedback(
        err instanceof Error ? err.message : 'Error sincronizando plantillas con Meta.'
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="p-4 bg-[#FAF8F3] border border-[#E2DFD7] rounded-2xl space-y-3 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#15803D] block">
            Plantillas Meta Automáticas (Fuera de 24h)
          </span>
          <p className="text-[11px] text-[#475569] m-0 mt-0.5">
            Para responder cuando el cliente escribe primero (24h) no necesitas plantillas. Para
            cobros de cartera, citas y cierre nocturno al dueño, Frant las crea por ti en Meta:
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleProvision()}
          disabled={syncing || loading}
          className="px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer border-0 shrink-0 transition"
        >
          {syncing ? 'Sincronizando...' : 'Sincronizar Plantillas Meta'}
        </button>
      </div>

      {configured && templates.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {templates.map((tpl) => {
            const ok = tpl.status === 'APPROVED';
            const pending = tpl.status === 'PENDING';
            return (
              <div
                key={tpl.name}
                className="p-2.5 rounded-xl bg-white border border-[#E2DFD7] space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <code className="font-mono text-[10px] font-bold text-[#161616] truncate">
                    {tpl.name}
                  </code>
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold uppercase ${
                      ok
                        ? 'bg-[#DCFCE7] text-[#15803D]'
                        : pending
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-red-100 text-[#B91C1C]'
                    }`}
                  >
                    {tpl.status}
                  </span>
                </div>
                <div className="text-[10px] text-[#6E6B65] leading-snug">{tpl.purpose}</div>
                {tpl.error && (
                  <div className="text-[10px] text-[#B91C1C] leading-snug">{tpl.error}</div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {feedback && (
        <div className="text-[11px] font-semibold text-[#161616] bg-white border border-[#E2DFD7] rounded-xl px-3 py-2">
          {feedback}
        </div>
      )}
    </div>
  );
};
