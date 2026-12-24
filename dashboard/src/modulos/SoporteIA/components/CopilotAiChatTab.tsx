import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearSupportMessagesApi,
  fetchSupportMessagesApi,
  fetchSupportQuotaApi,
  sendSupportChatApi,
} from '../functions/soporteIAApi';
import { tryResolveZeroTokenHowTo } from '../functions/copilotHowToResponder';
import { getGuideForActiveTab } from '../functions/copilotLocalSearch';
import { ChangeRequestCard } from './ChangeRequestCard';
import { RichChatMessageContent } from './RichChatMessageContent';
import type {
  AiChangeRequest,
  CopilotChatActionLink,
  LocalGuideMatch,
  SupportAiQuotaInfo,
  SupportChatMessage,
} from '../types/soporteIA.types';

const QUICK_AI_CHIPS = [
  '¿Cómo hago el arqueo de caja?',
  'Corregir monto total de una factura',
  'Cambiar método de pago o abono',
  'Corregir base inicial de caja',
];

interface CopilotAiChatTabProps {
  clientId: string;
  storeCategory?: string;
  permissions: {
    cash: boolean;
    billing: boolean;
    expenses: boolean;
    inventory: boolean;
    customers: boolean;
    accounting: boolean;
    settings: boolean;
  };
  isAdminReviewer: boolean;
  requests: AiChangeRequest[];
  contextInvoice?: string | null;
  prefillMessage?: { text: string; autoSend?: boolean; nonce: number } | null;
  onClearPrefill?: () => void;
  onNavigateErp: (opts: { tab?: string; subMenu?: string; storeSubTab?: string }) => void;
  onStartProductionGuide: (guide: LocalGuideMatch) => void;
  onOpenTutorialSandbox: (topicId?: string) => void;
  onReviewRequest: (id: string, decision: 'approve' | 'reject', notes?: string) => Promise<void>;
  onRefreshRequests: () => Promise<void>;
  onEscalateToTicket: (title: string, description: string) => void;
}

export const CopilotAiChatTab: React.FC<CopilotAiChatTabProps> = ({
  clientId,
  storeCategory,
  permissions,
  isAdminReviewer,
  requests,
  contextInvoice,
  prefillMessage,
  onClearPrefill,
  onNavigateErp,
  onStartProductionGuide,
  onOpenTutorialSandbox,
  onReviewRequest,
  onRefreshRequests,
  onEscalateToTicket,
}) => {
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [quota, setQuota] = useState<SupportAiQuotaInfo | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const localTurnsRef = useRef<SupportChatMessage[]>([]);
  const onClearPrefillRef = useRef(onClearPrefill);
  onClearPrefillRef.current = onClearPrefill;

  const loadChat = useCallback(async () => {
    if (!clientId) return;
    const [msgs, q] = await Promise.all([
      fetchSupportMessagesApi(clientId),
      fetchSupportQuotaApi(clientId),
    ]);
    const combined = [...msgs, ...localTurnsRef.current].sort((a, b) =>
      String(a.created_at).localeCompare(String(b.created_at))
    );
    setMessages(combined);
    if (q) setQuota(q);
  }, [clientId]);

  useEffect(() => {
    loadChat();
  }, [loadChat]);

  const handleSendRef = useRef<(customText?: string) => Promise<void>>(async () => {});

  useEffect(() => {
    if (!prefillMessage) return;
    if (prefillMessage.autoSend) {
      handleSendRef.current(prefillMessage.text).catch(() => undefined);
    } else {
      setInput(prefillMessage.text);
    }
    onClearPrefillRef.current?.();
  }, [prefillMessage]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleActionLink = (act: CopilotChatActionLink) => {
    if (act.kind === 'tutorial_sandbox') {
      onOpenTutorialSandbox(act.topicId);
      return;
    }
    if (act.kind === 'production_guide') {
      const targetTab = act.tab || 'facturacion';
      onStartProductionGuide(getGuideForActiveTab(targetTab, storeCategory));
      return;
    }
    if (act.kind === 'erp_tab') {
      onNavigateErp({
        tab: act.tab,
        subMenu: act.subMenu,
        storeSubTab: act.storeSubTab,
      });
    }
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || sending) return;

    const nowIso = new Date().toISOString();
    const userMsg: SupportChatMessage = {
      id: `local-u-${Date.now()}`,
      role: 'user',
      content: text,
      created_at: nowIso,
      localOnly: true,
    };

    // Capa $0 tokens: preguntas de navegación o uso ("¿cómo hago el arqueo de caja?")
    const localHowTo = !contextInvoice
      ? tryResolveZeroTokenHowTo(text, permissions, storeCategory)
      : null;

    if (localHowTo) {
      const botIso = new Date(Date.now() + 2).toISOString();
      const botMsg: SupportChatMessage = {
        id: `local-a-${Date.now()}`,
        role: 'assistant',
        content: localHowTo.reply,
        created_at: botIso,
        localOnly: true,
        actionLinks: localHowTo.actionLinks,
      };
      localTurnsRef.current = [...localTurnsRef.current, userMsg, botMsg];
      setMessages((prev) => [...prev, userMsg, botMsg]);
      if (!customText) setInput('');
      return;
    }

    setMessages((prev) => [...prev, userMsg]);
    if (!customText) setInput('');
    setSending(true);

    try {
      const res = await sendSupportChatApi(clientId, text, contextInvoice);
      if (res.quota) setQuota(res.quota);
      await loadChat();
      await onRefreshRequests();
      if (!res.success) {
        const errMsg: SupportChatMessage = {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `⚠️ ${res.error || 'No se pudo procesar tu consulta.'}`,
          created_at: new Date().toISOString(),
          localOnly: true,
        };
        localTurnsRef.current = [...localTurnsRef.current, errMsg];
        setMessages((prev) => [...prev, errMsg]);
      }
    } catch {
      const errMsg: SupportChatMessage = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        content: '⚠️ Error de conexión con el servidor al consultar la IA.',
        created_at: new Date().toISOString(),
        localOnly: true,
      };
      localTurnsRef.current = [...localTurnsRef.current, errMsg];
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setSending(false);
    }
  };
  handleSendRef.current = handleSend;

  const handleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert('Tu navegador no soporta dictado por voz. Escribe o usa Chrome/Edge.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'es-CO';
    rec.interimResults = false;
    setIsListening(true);
    rec.onresult = (ev: any) => {
      const txt = ev.results?.[0]?.[0]?.transcript || '';
      if (txt) setInput((prev) => (prev ? `${prev} ${txt}` : txt));
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    rec.start();
  };

  const reqMap = new Map(requests.map((r) => [r.id, r]));

  return (
    <div className="flex flex-col h-[410px] text-xs">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2DFD7]">
        <span className="font-mono text-[10px] font-bold text-[#6B6862]">
          {quota
            ? `Cupo IA: ${quota.usedTurns}/${quota.limitTurns} turnos`
            : 'Soporte IA · Solicitudes seguras'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content || input;
              onEscalateToTicket(
                contextInvoice ? `Problema con factura #${contextInvoice}` : 'Consulta escalada a ticket técnico',
                lastUser || 'Solicito revisión técnica del sistema.'
              );
            }}
            className="px-2 py-0.5 bg-[#FAF8F3] border border-[#E2DFD7] hover:border-[#D9381E] text-[#D9381E] font-mono text-[10px] font-bold cursor-pointer"
          >
            🎫 Escalar a Ticket
          </button>
          <button
            type="button"
            onClick={async () => {
              localTurnsRef.current = [];
              await clearSupportMessagesApi(clientId);
              setMessages([]);
            }}
            className="text-[10px] font-mono text-[#6B6862] hover:text-[#161616] bg-transparent border-0 cursor-pointer"
          >
            Limpiar
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-3 space-y-2.5 pr-1 custom-scrollbar">
        {messages.length === 0 ? (
          <div className="text-center py-4 space-y-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#161616] m-0">
                Pregunta cómo usar un módulo ($0 tokens) o pide una corrección segura
              </p>
              <p className="text-[10.5px] text-[#6B6862] m-0">
                Las dudas de navegación incluyen enlace directo a la Guía de Aprendizaje para practicar sin afectar producción.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {QUICK_AI_CHIPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    if (c.startsWith('¿')) {
                      handleSend(c);
                    } else {
                      setInput(`${c}: `);
                    }
                  }}
                  className="px-2.5 py-1 bg-white border border-[#E2DFD7] hover:border-[#161616] text-[10.5px] font-mono cursor-pointer"
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'} space-y-1.5`}
            >
              <div
                className={`max-w-[94%] px-3 py-2 border ${
                  m.role === 'user'
                    ? 'bg-[#161616] text-white border-[#161616] text-[11.5px] leading-snug'
                    : 'bg-white text-[#161616] border-[#E2DFD7]'
                }`}
              >
                {m.localOnly && m.role === 'assistant' && (
                  <span className="inline-block mb-1.5 px-1.5 py-0.2 bg-[#E6F4EA] border border-[#CEEAD6] text-[#15803D] font-mono text-[9px] font-bold uppercase">
                    Guía Exacta Frant ERP · $0 tokens
                  </span>
                )}
                <RichChatMessageContent
                  content={m.content}
                  isUser={m.role === 'user'}
                  onOpenTutorialSandbox={onOpenTutorialSandbox}
                />
                {Array.isArray(m.actionLinks) && m.actionLinks.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-[#E2DFD7] flex flex-wrap gap-1.5">
                    {m.actionLinks.map((act) => (
                      <button
                        key={`${m.id}-${act.label}`}
                        type="button"
                        onClick={() => handleActionLink(act)}
                        className={`px-2 py-1 text-[10px] font-mono font-bold cursor-pointer border transition ${
                          act.variant === 'primary'
                            ? 'bg-[#161616] hover:bg-[#D9381E] text-white border-[#161616]'
                            : act.variant === 'sandbox'
                              ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] border-[#F59E0B]/50'
                              : 'bg-[#FAF8F3] hover:bg-[#EFECE4] text-[#D9381E] border-[#D9381E]/40'
                        }`}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {Array.isArray(m.created_request_ids) &&
                m.created_request_ids.map((rid) => {
                  const reqObj = reqMap.get(rid);
                  if (!reqObj) return null;
                  return (
                    <div key={rid} className="w-full">
                      <ChangeRequestCard
                        request={reqObj}
                        isAdminReviewer={isAdminReviewer}
                        onReview={onReviewRequest}
                      />
                    </div>
                  );
                })}
            </div>
          ))
        )}
        {sending && (
          <div className="bg-white border border-[#E2DFD7] px-3 py-2 text-[11px] font-mono text-[#6B6862]">
            🤖 Analizando datos reales de tu sede...
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="pt-2 border-t border-[#E2DFD7] flex items-end gap-1.5"
      >
        <button
          type="button"
          onClick={handleVoice}
          title="Dictar por voz"
          className={`px-2.5 py-2 border text-xs cursor-pointer shrink-0 ${
            isListening
              ? 'bg-[#D9381E] text-white border-[#D9381E] animate-pulse'
              : 'bg-white text-[#161616] border-[#E2DFD7]'
          }`}
        >
          🎙
        </button>
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="Escribe factura # o novedad..."
          className="flex-1 bg-white border border-[#E2DFD7] focus:border-[#161616] px-2.5 py-1.5 text-xs outline-none resize-none"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="px-3 py-2 bg-[#D9381E] hover:bg-[#B82B14] disabled:opacity-40 text-white font-mono text-[11px] font-bold uppercase border-0 cursor-pointer shrink-0"
        >
          Enviar
        </button>
      </form>
    </div>
  );
};
