import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  clearSupportMessagesApi,
  fetchChangeRequestsApi,
  fetchSupportMessagesApi,
  reviewChangeRequestApi,
  sendSupportChatApi,
} from './functions/soporteIAApi';
import { ChangeRequestCard } from './components/ChangeRequestCard';
import { RichChatMessageContent } from './components/RichChatMessageContent';
import { tryResolveZeroTokenHowTo } from './functions/copilotHowToResponder';
import type { AiChangeRequest, SoporteIAModuleProps, SupportChatMessage } from './types/soporteIA.types';

const QUICK_PROMPTS = [
  'Quiero corregir el valor total de una factura',
  'Necesito cambiar la fecha de emisión de una factura',
  'Creo que hay una factura duplicada y quiero anularla',
  'Dividir una factura en dos fechas/montos distintos',
  'Corregir el método de pago de una factura o abono',
  'Corregir la base inicial de un cierre o arqueo de caja',
  'Convertir una factura pagada a crédito con abono inicial y cuotas en cartera',
];

export const LinkSoporteIA: React.FC<SoporteIAModuleProps> = ({
  clientId: rawClientId,
  initialInvoiceNumber,
  onClearInitialInvoice,
}) => {
  const clientId =
    rawClientId && rawClientId !== 'undefined'
      ? rawClientId
      : localStorage.getItem('current_client_id') || localStorage.getItem('emp_client_id') || '';

  const sessionRole = (localStorage.getItem('session_role') || localStorage.getItem('emp_role') || '').toLowerCase();
  const isAdminReviewer =
    ['superadmin', 'admin', 'owner', 'client', 'tenant_admin', 'administrador'].includes(sessionRole) ||
    sessionRole.includes('admin') ||
    sessionRole.includes('gerent') ||
    sessionRole.includes('supervisor') ||
    !localStorage.getItem('emp_id');

  const [activeTab, setActiveTab] = useState<'chat' | 'approvals'>('chat');
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [requests, setRequests] = useState<AiChangeRequest[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [contextInvoice, setContextInvoice] = useState<string | null>(initialInvoiceNumber || null);
  const [isListening, setIsListening] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<{
    type: 'working' | 'success' | 'rejected' | 'error';
    message: string;
    summary?: string;
  } | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const localTurnsRef = useRef<SupportChatMessage[]>([]);

  const loadAll = useCallback(async () => {
    if (!clientId) return;
    const [msgs, reqData] = await Promise.all([
      fetchSupportMessagesApi(clientId),
      fetchChangeRequestsApi(clientId, statusFilter),
    ]);
    const combined = [...msgs, ...localTurnsRef.current].sort((a, b) =>
      String(a.created_at).localeCompare(String(b.created_at))
    );
    setMessages(combined);
    setRequests(reqData.requests);
    setPendingCount(reqData.pendingCount);
  }, [clientId, statusFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (initialInvoiceNumber) {
      setContextInvoice(initialInvoiceNumber);
      setActiveTab('chat');
      setInput(`Necesito revisar o corregir la factura #${initialInvoiceNumber}: `);
    }
  }, [initialInvoiceNumber]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || sending) return;

    const optimisticUserMsg: SupportChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
      localOnly: true,
    };

    const localHowTo = !contextInvoice
      ? tryResolveZeroTokenHowTo(text, {
          cash: true,
          billing: true,
          expenses: true,
          inventory: true,
          customers: true,
          accounting: true,
          settings: true,
        })
      : null;

    if (localHowTo) {
      const botMsg: SupportChatMessage = {
        id: `local-a-${Date.now()}`,
        role: 'assistant',
        content: localHowTo.reply,
        created_at: new Date(Date.now() + 2).toISOString(),
        localOnly: true,
        actionLinks: localHowTo.actionLinks,
      };
      localTurnsRef.current = [...localTurnsRef.current, optimisticUserMsg, botMsg];
      setMessages((prev) => [...prev, optimisticUserMsg, botMsg]);
      if (!customText) setInput('');
      return;
    }

    setMessages((prev) => [...prev, optimisticUserMsg]);
    if (!customText) setInput('');
    setSending(true);

    try {
      const res = await sendSupportChatApi(clientId, text, contextInvoice);
      if (res.success) {
        if (contextInvoice) {
          setContextInvoice(null);
          onClearInitialInvoice?.();
        }
        await loadAll();
      } else {
        await loadAll();
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: `⚠️ ${res.error || 'No se pudo procesar la consulta.'}`,
            created_at: new Date().toISOString(),
          },
        ]);
      }
    } catch {
      await loadAll().catch(() => {});
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: '⚠️ Error de conexión con el servidor al consultar Soporte IA.',
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleVoiceDictation = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert('Tu navegador no soporta dictado por voz. Puedes escribir o usar Chrome/Edge.');
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = 'es-CO';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setIsListening(true);
    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const handleReview = async (requestId: string, decision: 'approve' | 'reject', reviewNotes?: string) => {
    setReviewFeedback({
      type: 'working',
      message:
        decision === 'approve'
          ? 'Aplicando cambio atómico en base de datos y registrando auditoría...'
          : 'Registrando rechazo de solicitud...',
    });
    try {
      const res = await reviewChangeRequestApi(clientId, requestId, decision, reviewNotes);
      if (res.success) {
        setReviewFeedback({
          type: decision === 'approve' ? 'success' : 'rejected',
          message:
            decision === 'approve'
              ? '✅ Cambio aplicado en producción y notificado en el chat.'
              : 'Solicitud rechazada y notificada en el chat.',
          summary: res.request?.summary,
        });
        await loadAll();
      } else {
        setReviewFeedback({
          type: 'error',
          message: res.error || 'No se pudo aplicar la revisión.',
        });
      }
    } catch {
      setReviewFeedback({
        type: 'error',
        message: 'Error de conexión al procesar la revisión.',
      });
    }
  };

  const requestMap = new Map(requests.map((r) => [r.id, r]));

  return (
    <div className="space-y-5 text-[#161616] font-sans antialiased">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E2DFD7] pb-4">
        <div>
          <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-mono block mb-1">
            SOPORTE OPERATIVO IN-APP • AUDITORÍA & CUMPLIMIENTO DIAN
          </span>
          <h2 className="font-serif text-3xl font-normal text-[#161616] tracking-tight leading-none">
            Centro de Correcciones IA
          </h2>
          <p className="text-xs text-[#76746E] mt-1.5">
            Reporta errores de facturación por chat o voz. La IA valida tus datos y genera la solicitud exacta; Gerencia aprueba en 1 clic con registro contable.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-wider border cursor-pointer transition ${
              activeTab === 'chat'
                ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                : 'bg-white text-[#161616] border-[#E2DFD7] hover:border-[#161616]'
            }`}
          >
            💬 Chat Diagnóstico
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('approvals')}
            className={`px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-wider border cursor-pointer transition flex items-center gap-1.5 ${
              activeTab === 'approvals'
                ? 'bg-[#D9381E] text-white border-[#D9381E]'
                : 'bg-white text-[#161616] border-[#E2DFD7] hover:border-[#161616]'
            }`}
          >
            <span>✅ Aprobaciones</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.5 bg-[#161616] text-white text-[10px] font-mono">
                {pendingCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Banner de progreso y confirmación en vivo */}
      {reviewFeedback && (
        <div
          className={`border px-4 py-3 text-xs font-mono space-y-2 animate-fade-in ${
            reviewFeedback.type === 'working'
              ? 'bg-[#FEF3C7]/60 border-[#F59E0B]/40 text-[#92400E]'
              : reviewFeedback.type === 'success'
              ? 'bg-[#ECFDF5] border-[#137333]/40 text-[#137333]'
              : reviewFeedback.type === 'rejected'
              ? 'bg-[#FAF8F5] border-[#E2DFD7] text-[#161616]'
              : 'bg-[#FEF2F0] border-[#D9381E]/40 text-[#D9381E]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="font-bold">
                {reviewFeedback.type === 'working' ? `⏳ ${reviewFeedback.message}` : reviewFeedback.message}
              </p>
              {reviewFeedback.summary && (
                <p className="text-[11px] text-[#161616] font-sans">{reviewFeedback.summary}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {(reviewFeedback.type === 'success' || reviewFeedback.type === 'rejected') && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveTab('chat')}
                    className="px-2.5 py-1 bg-white border border-[#E2DFD7] hover:border-[#161616] text-[#161616] text-[10px] font-bold uppercase cursor-pointer"
                  >
                    💬 Ver confirmación en Chat
                  </button>
                  {reviewFeedback.type === 'success' && (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('approved');
                        setActiveTab('approvals');
                      }}
                      className="px-2.5 py-1 bg-[#137333] text-white border-0 text-[10px] font-bold uppercase cursor-pointer"
                    >
                      ✓ Ver en Aprobadas
                    </button>
                  )}
                </>
              )}
              {reviewFeedback.type !== 'working' && (
                <button
                  type="button"
                  onClick={() => setReviewFeedback(null)}
                  className="px-2 py-0.5 bg-transparent border-0 text-[#76746E] hover:text-[#161616] text-sm font-bold cursor-pointer"
                  aria-label="Cerrar aviso"
                >
                  ×
                </button>
              )}
            </div>
          </div>
          {reviewFeedback.type === 'working' && (
            <div className="w-full h-1.5 bg-[#FDE68A] overflow-hidden">
              <div className="h-full w-2/3 bg-[#B45309] animate-pulse" />
            </div>
          )}
        </div>
      )}

      {activeTab === 'chat' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Chat izquierdo (7/12) */}
          <div className="lg:col-span-7 bg-white border border-[#E2DFD7] flex flex-col h-[600px] shadow-xs">
            <div className="px-4 py-3 border-b border-[#E2DFD7] bg-[#FAF8F5] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#137333]" />
                <span className="font-mono text-xs font-bold uppercase">
                  Asistente Operativo (Solo esta sede)
                </span>
                {contextInvoice && (
                  <span className="px-2 py-0.5 bg-[#FEF2F0] border border-[#D9381E]/30 text-[#D9381E] font-mono text-[10px] font-bold">
                    Contexto: #{contextInvoice}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={async () => {
                  localTurnsRef.current = [];
                  await clearSupportMessagesApi(clientId);
                  setMessages([]);
                }}
                className="text-[10px] font-mono uppercase text-[#76746E] hover:text-[#161616] cursor-pointer bg-transparent border-0"
              >
                Limpiar Chat
              </button>
            </div>

            {/* Mensajes */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F6F4EE]/50">
              {messages.length === 0 ? (
                <div className="py-8 px-4 text-center space-y-4">
                  <p className="font-serif text-lg text-[#161616]">
                    ¿Qué factura o movimiento necesitas corregir hoy?
                  </p>
                  <p className="text-xs text-[#76746E] max-w-md mx-auto">
                    Escribe el número de factura (ej. FV-7708) o nombre del cliente. Nunca se aplica ningún cambio sin revisión de Gerencia.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        onClick={() => setInput(qp + ': ')}
                        className="px-3 py-1.5 bg-white border border-[#E2DFD7] hover:border-[#161616] text-xs font-mono text-[#161616] cursor-pointer"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'} space-y-2`}
                  >
                    <div
                      className={`max-w-[85%] px-3.5 py-2.5 text-xs leading-relaxed border ${
                        m.role === 'user'
                          ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                          : 'bg-white text-[#161616] border-[#E2DFD7]'
                      }`}
                    >
                      <RichChatMessageContent
                        content={m.content}
                        isUser={m.role === 'user'}
                        onOpenTutorialSandbox={(topicId) => {
                          const qs = new URLSearchParams({ fromErp: '1' });
                          if (clientId) qs.set('erpClientId', clientId);
                          if (topicId) qs.set('topic', topicId);
                          window.open(`/aprende?${qs.toString()}`, '_blank', 'noopener');
                        }}
                      />
                    </div>
                    {Array.isArray(m.created_request_ids) &&
                      m.created_request_ids.map((rid) => {
                        const reqObj = requestMap.get(rid);
                        if (!reqObj) return null;
                        return (
                          <div key={rid} className="w-full max-w-[95%]">
                            <ChangeRequestCard
                              request={reqObj}
                              isAdminReviewer={isAdminReviewer}
                              onReview={handleReview}
                            />
                          </div>
                        );
                      })}
                  </div>
                ))
              )}
              {sending && (
                <div className="bg-white border border-[#E2DFD7] px-3 py-2.5 max-w-[85%] space-y-1.5 animate-fade-in">
                  <div className="text-xs font-mono text-[#161616] font-semibold">
                    🤖 Consultando facturas de tu sede y preparando propuesta...
                  </div>
                  <div className="w-full h-1.5 bg-[#FAF8F5] overflow-hidden border border-[#E2DFD7]">
                    <div className="h-full w-2/3 bg-[#D9381E] animate-pulse" />
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Caja de entrada */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-3 border-t border-[#E2DFD7] bg-white flex items-end gap-2"
            >
              <button
                type="button"
                onClick={handleVoiceDictation}
                title="Dictar por voz"
                className={`px-3 py-2.5 border font-mono text-xs cursor-pointer shrink-0 ${
                  isListening
                    ? 'bg-[#D9381E] text-white border-[#D9381E] animate-pulse'
                    : 'bg-[#FAF8F5] text-[#161616] border-[#E2DFD7] hover:border-[#161616]'
                }`}
              >
                {isListening ? '🎙 Oyendo...' : '🎙'}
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
                placeholder="Ej: En la FV-7708 de Doriam puse 260.000 y eran 280.000..."
                className="flex-1 bg-[#FAF8F5] border border-[#E2DFD7] focus:border-[#161616] px-3 py-2 text-xs outline-none resize-none"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="px-4 py-2.5 bg-[#D9381E] hover:bg-[#B82D16] disabled:opacity-40 text-white font-mono text-xs font-bold uppercase tracking-wider cursor-pointer border-0 shrink-0"
              >
                Enviar
              </button>
            </form>
          </div>

          {/* Columna derecha (5/12): Pendientes en vivo */}
          <div className="lg:col-span-5 space-y-3">
            <div className="bg-white border border-[#E2DFD7] p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
                <div>
                  <span className="text-[10px] font-mono font-bold uppercase text-[#D9381E] block">
                    CONTROL GERENCIAL
                  </span>
                  <h3 className="font-serif text-base font-bold">
                    Solicitudes Pendientes ({pendingCount})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('approvals')}
                  className="text-[10px] font-mono font-bold uppercase text-[#161616] underline cursor-pointer bg-transparent border-0"
                >
                  Ver Historial →
                </button>
              </div>

              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-0.5">
                {requests.filter((r) => r.status === 'pending').length === 0 ? (
                  <p className="text-xs font-mono text-[#76746E] py-6 text-center">
                    No hay solicitudes pendientes de aprobación en esta sede.
                  </p>
                ) : (
                  requests
                    .filter((r) => r.status === 'pending')
                    .map((req) => (
                      <ChangeRequestCard
                        key={req.id}
                        request={req}
                        isAdminReviewer={isAdminReviewer}
                        onReview={handleReview}
                      />
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 font-mono text-xs font-bold uppercase border cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#161616] text-white border-[#161616]'
                    : 'bg-white text-[#76746E] border-[#E2DFD7] hover:border-[#161616]'
                }`}
              >
                {st === 'pending'
                  ? `Pendientes (${pendingCount})`
                  : st === 'approved'
                  ? 'Aprobadas'
                  : st === 'rejected'
                  ? 'Rechazadas'
                  : 'Todas'}
              </button>
            ))}
          </div>

          {requests.length === 0 ? (
            <div className="bg-white border border-[#E2DFD7] p-8 text-center text-xs font-mono text-[#76746E]">
              Sin solicitudes registradas para este filtro.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {requests.map((req) => (
                <ChangeRequestCard
                  key={req.id}
                  request={req}
                  isAdminReviewer={isAdminReviewer}
                  onReview={handleReview}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
