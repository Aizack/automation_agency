import React, { useEffect, useState } from 'react';
import { authFetch as fetch } from '../../../utils/api';

export interface WakeupAgentContact {
  id: string;
  name: string;
  phone: string;
  priority: number;
  status: 'online' | 'offline';
  email?: string | null;
  telegram_chat_id?: string | null;
  telegram_username?: string | null;
}

interface AdvisorWakeupChannelsCardProps {
  clientId: string;
  agents: WakeupAgentContact[];
}

interface WakeupConfigInfo {
  waWakeupUrl: string | null;
  storePhone: string | null;
  storeEmail: string | null;
  telegramConfigured: boolean;
  telegramBotUsername: string;
}

export const AdvisorWakeupChannelsCard: React.FC<AdvisorWakeupChannelsCardProps> = ({
  clientId,
  agents,
}) => {
  const [configInfo, setConfigInfo] = useState<WakeupConfigInfo | null>(null);
  const [localAgents, setLocalAgents] = useState<WakeupAgentContact[]>(agents);
  const [emailDrafts, setEmailDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [linkingInfo, setLinkingInfo] = useState<Record<string, { code: string; deepLink: string; botUsername: string }>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLocalAgents(agents);
    setEmailDrafts((prev) => {
      const next = { ...prev };
      for (const a of agents) {
        if (next[a.id] === undefined) {
          next[a.id] = a.email || '';
        }
      }
      return next;
    });
  }, [agents]);

  useEffect(() => {
    let mounted = true;
    fetch(`/api/clients/${clientId}/takeover-wakeup-config`)
      .then((r) => r.json())
      .then((json) => {
        if (mounted && json?.success && json.data) {
          setConfigInfo(json.data);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [clientId]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleSaveEmail = async (agentId: string) => {
    try {
      setSavingId(agentId);
      setError(null);
      const email = (emailDrafts[agentId] || '').trim();
      const res = await fetch(`/api/clients/${clientId}/agents/${agentId}/notifications`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo guardar el correo.');
      setLocalAgents((prev) => prev.map((a) => (a.id === agentId ? { ...a, ...json.data } : a)));
      showToast('Correo despertador actualizado.');
    } catch (err: any) {
      setError(err?.message || 'Error guardando correo.');
    } finally {
      setSavingId(null);
    }
  };

  const handleGenerateTelegramCode = async (agentId: string) => {
    try {
      setSavingId(agentId);
      setError(null);
      const res = await fetch(`/api/clients/${clientId}/agents/${agentId}/telegram-link-code`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo generar código.');
      setLinkingInfo((prev) => ({
        ...prev,
        [agentId]: {
          code: json.data.code,
          deepLink: json.data.deepLink,
          botUsername: json.data.botUsername,
        },
      }));
      showToast('Código generado. Abre el enlace en Telegram y pulsa Iniciar.');
    } catch (err: any) {
      setError(err?.message || 'Error generando código Telegram.');
    } finally {
      setSavingId(null);
    }
  };

  const handleUnlinkTelegram = async (agentId: string) => {
    try {
      setSavingId(agentId);
      setError(null);
      const res = await fetch(`/api/clients/${clientId}/agents/${agentId}/notifications`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unlinkTelegram: true }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo desvincular Telegram.');
      setLocalAgents((prev) => prev.map((a) => (a.id === agentId ? { ...a, ...json.data } : a)));
      setLinkingInfo((prev) => {
        const copy = { ...prev };
        delete copy[agentId];
        return copy;
      });
      showToast('Telegram desvinculado.');
    } catch (err: any) {
      setError(err?.message || 'Error desvinculando Telegram.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="p-5 bg-[#FAF8F3] rounded-2xl border border-[#E2DFD7] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800">
            Traspaso Despertador · $0 fuera de 24h
          </span>
          <h4 className="text-sm font-bold text-[#1C1B1A] mt-1">
            Canales de Aviso si el Asesor lleva +24h sin escribir al Bot
          </h4>
          <p className="text-[11px] text-[#6B6862] mt-0.5">
            Si el asesor habló con el bot en las últimas 24h recibe el caso directo en WhatsApp ($0). Si pasaron +24h, le avisamos por <strong>Alerta ERP + Correo + Telegram</strong> con un botón que abre WhatsApp (<code>ok</code>) y le entrega el caso al instante.
          </p>
        </div>
        {configInfo?.waWakeupUrl && (
          <a
            href={configInfo.waWakeupUrl}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold shrink-0 self-start"
          >
            Probar link wa.me (ok)
          </a>
        )}
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
      )}
      {feedback && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          {feedback}
        </div>
      )}

      {localAgents.length === 0 ? (
        <p className="text-xs text-[#6B6862]">
          Agrega al menos un asesor arriba para configurar su correo despertador o Telegram.
        </p>
      ) : (
        <div className="space-y-3">
          {localAgents.map((agent) => {
            const linkData = linkingInfo[agent.id];
            const isLinked = Boolean(agent.telegram_chat_id);
            return (
              <div
                key={agent.id}
                className="p-3.5 bg-white rounded-xl border border-[#E2DFD7] flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#1C1B1A]">{agent.name}</div>
                    <div className="text-[11px] font-mono text-[#6B6862]">{agent.phone}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isLinked ? (
                      <>
                        <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-100 text-sky-800">
                          Telegram vinculado{agent.telegram_username ? ` (@${agent.telegram_username})` : ''}
                        </span>
                        <button
                          type="button"
                          disabled={savingId === agent.id}
                          onClick={() => handleUnlinkTelegram(agent.id)}
                          className="px-2.5 py-1 rounded-lg border border-red-200 text-red-700 text-[11px] font-semibold hover:bg-red-50 cursor-pointer"
                        >
                          Desvincular
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={savingId === agent.id}
                        onClick={() => handleGenerateTelegramCode(agent.id)}
                        className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        Vincular Telegram ($0)
                      </button>
                    )}
                  </div>
                </div>

                {/* Correo despertador del asesor */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    value={emailDrafts[agent.id] ?? ''}
                    onChange={(e) => setEmailDrafts((prev) => ({ ...prev, [agent.id]: e.target.value }))}
                    placeholder="Correo del asesor para avisos despertadores (opcional)"
                    className="flex-1 bg-[#FAF8F3] border border-[#E2DFD7] rounded-lg px-3 py-1.5 text-xs text-[#1C1B1A] outline-none focus:bg-white"
                  />
                  <button
                    type="button"
                    disabled={savingId === agent.id}
                    onClick={() => handleSaveEmail(agent.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#1C1B1A] hover:bg-black text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    Guardar correo
                  </button>
                </div>

                {linkData && !isLinked && (
                  <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-950 space-y-1.5">
                    <div>
                      <strong>Paso 1:</strong> Abre{' '}
                      <a
                        href={linkData.deepLink}
                        target="_blank"
                        rel="noreferrer"
                        className="underline font-bold text-sky-700"
                      >
                        {linkData.deepLink}
                      </a>{' '}
                      en el celular del asesor y pulsa <strong>Iniciar</strong>.
                    </div>
                    <div>
                      <strong>Paso 2 (manual):</strong> Si Telegram no envía el código automáticamente, escribe:{' '}
                      <code className="px-1.5 py-0.5 rounded bg-white border border-sky-200 font-bold">
                        {linkData.code}
                      </code>
                    </div>
                    {configInfo && !configInfo.telegramConfigured && (
                      <div className="text-[11px] text-amber-800">
                        Nota técnica: falta configurar <code>TELEGRAM_BOT_TOKEN</code> en el servidor para activar el envío automático de Telegram (Alerta ERP y Correo ya funcionan al 100%).
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
