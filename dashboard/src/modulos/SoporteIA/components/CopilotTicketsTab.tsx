import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  createSupportTicketApi,
  fetchSupportTicketsApi,
  retryTicketAutoFixApi,
} from '../functions/soporteIAApi';
import type { SupportTicketRecord } from '../types/soporteIA.types';

interface CopilotTicketsTabProps {
  clientId: string;
  activeTab: string;
  prefillDraft?: { title: string; description: string; nonce: number } | null;
  onClearPrefill?: () => void;
}

function getTicketStatusLabel(status: string): { label: string; cls: string } {
  switch (status) {
    case 'ai_resolved':
      return {
        label: 'Resuelto IA ⚡',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'ai_fixing':
      return {
        label: 'IA Evaluando...',
        cls: 'bg-purple-50 text-purple-700 border-purple-200 animate-pulse',
      };
    case 'escalated_human':
      return {
        label: 'Escalado a Ing. 🛠️',
        cls: 'bg-amber-50 text-amber-800 border-amber-300',
      };
    case 'closed':
      return {
        label: 'Cerrado ✓',
        cls: 'bg-stone-100 text-stone-700 border-stone-300',
      };
    default:
      return {
        label: 'Abierto',
        cls: 'bg-white text-[#161616] border-[#E2DFD7]',
      };
  }
}

export const CopilotTicketsTab: React.FC<CopilotTicketsTabProps> = ({
  clientId,
  activeTab,
  prefillDraft,
  onClearPrefill,
}) => {
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('general');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fixingId, setFixingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const onClearPrefillRef = useRef(onClearPrefill);
  onClearPrefillRef.current = onClearPrefill;

  const loadTickets = useCallback(async () => {
    if (!clientId) return;
    setLoading(true);
    try {
      const list = await fetchSupportTicketsApi(clientId);
      setTickets(list);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    if (!prefillDraft) return;
    setTitle(prefillDraft.title);
    setDescription(prefillDraft.description);
    setCategory('bug');
    setShowCreateForm(true);
    onClearPrefillRef.current?.();
  }, [prefillDraft]);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    try {
      setSubmitting(true);
      const res = await createSupportTicketApi(clientId, {
        title: title.trim(),
        description: description.trim(),
        category,
        contextMeta: {
          activeTab,
          urlPath: typeof window !== 'undefined' ? window.location.pathname : '',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        },
      });
      if (res.success) {
        setTitle('');
        setDescription('');
        setShowCreateForm(false);
        await loadTickets();
        window.setTimeout(() => {
          loadTickets().catch(() => undefined);
        }, 2800);
      } else {
        alert(res.error || 'No se pudo crear el ticket técnico.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryAutoFix = async (ticketId: string) => {
    try {
      setFixingId(ticketId);
      await retryTicketAutoFixApi(clientId, ticketId);
      await loadTickets();
    } finally {
      setFixingId(null);
    }
  };

  const handleCopyReport = (t: SupportTicketRecord) => {
    const text = [
      `TICKET: ${t.ticket_code} (${t.status})`,
      `TÍTULO: ${t.title}`,
      `MÓDULO: ${t.context_meta?.activeTab || t.category}`,
      `USUARIO: ${t.created_by_user_name}`,
      `DESCRIPCIÓN:\n${t.description}`,
      t.ai_diagnosis ? `DIAGNÓSTICO IA:\n${t.ai_diagnosis}` : '',
      t.ai_action_taken ? `ACCIÓN:\n${t.ai_action_taken}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(t.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    });
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-bold text-[#161616]">Tickets Técnicos & Diagnóstico Seguro</p>
          <p className="text-[11px] text-[#6B6862]">
            La IA evalúa primero sin tocar dinero ni contabilidad; casos complejos generan reporte a ingeniería.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="px-2.5 py-1.5 bg-[#D9381E] hover:bg-[#B82B14] text-white font-mono text-[10.5px] font-bold uppercase border-0 cursor-pointer shrink-0"
        >
          {showCreateForm ? 'Ver Lista' : '+ Reportar'}
        </button>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleSubmitTicket}
          className="bg-white border border-[#E2DFD7] p-3 space-y-2.5"
        >
          <div>
            <label className="text-[10px] font-mono font-bold uppercase text-[#6B6862] block mb-1">
              Resumen del problema *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej: No carga descarga PDF o falla botón en DIAN"
              className="w-full bg-[#FAF8F3] border border-[#E2DFD7] focus:border-[#161616] px-2.5 py-2 text-xs outline-none"
            />
          </div>

          <div>
            <label className="text-[10px] font-mono font-bold uppercase text-[#6B6862] block mb-1">
              Categoría
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-[#FAF8F3] border border-[#E2DFD7] px-2.5 py-1.5 text-xs outline-none cursor-pointer"
            >
              <option value="general">Fallo visual / Pantalla no responde</option>
              <option value="dian">Facturación Electrónica / DIAN / CUFE</option>
              <option value="printing">Impresora Térmica / PDF / Etiquetas</option>
              <option value="whatsapp">WhatsApp / Agente IA / Correo</option>
              <option value="bug">Error 500 o mensaje inesperado</option>
            </select>
          </div>

          <div>
            <label className="text-[10px] font-mono font-bold uppercase text-[#6B6862] block mb-1">
              ¿Qué pasó exactamente? *
            </label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe qué botón tocaste o si viste algún número de factura/mensaje..."
              className="w-full bg-[#FAF8F3] border border-[#E2DFD7] focus:border-[#161616] px-2.5 py-2 text-xs outline-none resize-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-3 py-1.5 border border-[#E2DFD7] bg-white text-[#6B6862] text-[11px] font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-3.5 py-1.5 bg-[#161616] hover:bg-[#D9381E] text-white font-mono text-[11px] font-bold uppercase border-0 cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Evaluando...' : 'Enviar y Diagnosticar →'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-center font-mono text-[11px] text-[#6B6862] py-6">
          Cargando tickets...
        </p>
      ) : tickets.length === 0 ? (
        <div className="bg-white border border-dashed border-[#E2DFD7] p-5 text-center text-[#6B6862] text-[11px]">
          No tienes tickets técnicos reportados en esta sede.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-0.5 custom-scrollbar">
          {tickets.map((t) => {
            const st = getTicketStatusLabel(t.status);
            return (
              <div key={t.id} className="bg-white border border-[#E2DFD7] p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold text-[#6B6862] block">
                      {t.ticket_code} · {new Date(t.created_at).toLocaleDateString('es-CO')}
                    </span>
                    <h5 className="font-bold text-xs text-[#161616] m-0">{t.title}</h5>
                  </div>
                  <span className={`px-2 py-0.5 border text-[9.5px] font-mono font-bold shrink-0 ${st.cls}`}>
                    {st.label}
                  </span>
                </div>

                <p className="text-[11px] text-[#57544E] m-0 line-clamp-2">{t.description}</p>

                {t.ai_diagnosis && (
                  <div className="bg-[#FAF8F3] border border-[#E2DFD7] p-2 text-[10.5px] text-[#161616] whitespace-pre-wrap leading-snug">
                    {t.ai_diagnosis}
                  </div>
                )}

                {t.ai_action_taken && (
                  <div className="text-[10px] text-[#15803D] font-medium">
                    ↳ {t.ai_action_taken}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {t.status !== 'closed' && (
                    <button
                      type="button"
                      disabled={fixingId === t.id}
                      onClick={() => handleRetryAutoFix(t.id)}
                      className="px-2 py-1 border border-[#E2DFD7] hover:border-[#161616] bg-[#FAF8F3] text-[10px] font-mono font-bold cursor-pointer"
                    >
                      {fixingId === t.id ? 'Evaluando...' : '↻ Re-evaluar IA'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopyReport(t)}
                    className="px-2 py-1 border border-[#E2DFD7] hover:border-[#161616] bg-white text-[10px] font-mono font-bold cursor-pointer"
                  >
                    {copiedId === t.id ? '✓ Copiado' : '📋 Copiar Reporte'}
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
