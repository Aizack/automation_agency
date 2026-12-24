import React, { useCallback, useEffect, useState } from 'react';
import {
  fetchAdminSupportTicketsApi,
  resolveAdminSupportTicketApi,
} from '../functions/soporteIAApi';
import type { SupportTicketRecord } from '../types/soporteIA.types';

export const SuperAdminTicketsPanel: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState<'escalated_human' | 'all' | 'ai_resolved' | 'closed'>('escalated_human');
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [escalatedCount, setEscalatedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminSupportTicketsApi(statusFilter);
      if (res.success) {
        setTickets(res.tickets);
        setEscalatedCount(res.escalatedCount);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleResolve = async (ticketId: string) => {
    try {
      setResolvingId(ticketId);
      const note = noteById[ticketId] || 'Revisado y atendido por ingeniería.';
      const res = await resolveAdminSupportTicketApi(ticketId, note, 'closed');
      if (res.success) {
        await loadTickets();
      } else {
        alert(res.error || 'No se pudo cerrar el ticket.');
      }
    } finally {
      setResolvingId(null);
    }
  };

  const handleCopy = (t: SupportTicketRecord) => {
    const report = [
      `[${t.ticket_code}] ${t.title}`,
      `Tienda: ${t.client_display_name || t.client_id} | Usuario: ${t.created_by_user_name}`,
      `Contexto: ${JSON.stringify(t.context_meta || {})}`,
      `Descripción:\n${t.description}`,
      t.ai_diagnosis ? `Diagnóstico IA:\n${t.ai_diagnosis}` : '',
      t.stack_trace ? `Stack:\n${t.stack_trace}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    navigator.clipboard?.writeText(report).then(() => {
      setCopiedId(t.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    });
  };

  return (
    <div className="space-y-5 text-[#161616]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD7] pb-4">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#D9381E] block">
            BANDEJA DE INGENIERÍA · ESCALAMIENTOS AUTOFIX IA
          </span>
          <h3 className="font-serif text-2xl font-normal text-[#161616] m-0">
            Tickets Técnicos Escalados ({escalatedCount})
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'escalated_human', label: `Escalados (${escalatedCount})` },
              { id: 'all', label: 'Todos' },
              { id: 'ai_resolved', label: 'Resueltos IA' },
              { id: 'closed', label: 'Cerrados' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 font-mono text-xs font-bold border cursor-pointer rounded-[4px] ${
                statusFilter === f.id
                  ? 'bg-[#161616] text-white border-[#161616]'
                  : 'bg-[#FAF8F3] text-[#6B6862] border-[#E2DFD7] hover:text-[#161616]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="text-xs font-mono text-[#6B6862] py-8 text-center">
          Cargando tickets globales...
        </p>
      ) : tickets.length === 0 ? (
        <div className="bg-[#FAF8F3] border border-[#E2DFD7] p-8 text-center text-xs font-mono text-[#6B6862]">
          No hay tickets en esta vista. ¡Plataforma operando sin escalamientos pendientes!
        </div>
      ) : (
        <div className="space-y-4">
          {tickets.map((t) => (
            <div
              key={t.id}
              className="bg-[#FAF8F3] border border-[#E2DFD7] p-4 rounded-[4px] space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 bg-[#161616] text-white font-mono text-[10px] font-bold">
                      {t.ticket_code}
                    </span>
                    <span className="text-xs font-bold text-[#D9381E]">
                      {t.client_display_name || t.client_id}
                    </span>
                    <span className="text-[11px] text-[#6B6862] font-mono">
                      · {t.created_by_user_name} ·{' '}
                      {new Date(t.created_at).toLocaleString('es-CO')}
                    </span>
                  </div>
                  <h4 className="font-serif text-lg text-[#161616] mt-1 mb-0">{t.title}</h4>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopy(t)}
                  className="px-2.5 py-1 bg-white border border-[#E2DFD7] hover:border-[#161616] text-[11px] font-mono font-bold cursor-pointer"
                >
                  {copiedId === t.id ? '✓ Reporte Copiado' : '📋 Copiar Reporte'}
                </button>
              </div>

              <p className="text-xs text-[#161616] bg-white border border-[#E2DFD7] p-3 m-0 whitespace-pre-wrap">
                {t.description}
              </p>

              {t.ai_diagnosis && (
                <div className="bg-white border-l-4 border-[#D9381E] p-3 text-xs text-[#161616] whitespace-pre-wrap">
                  <strong className="font-mono text-[10px] uppercase text-[#D9381E] block mb-1">
                    Diagnóstico Automático & Trazas
                  </strong>
                  {t.ai_diagnosis}
                </div>
              )}

              {t.status !== 'closed' && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2DFD7]">
                  <input
                    type="text"
                    value={noteById[t.id] || ''}
                    onChange={(e) =>
                      setNoteById((prev) => ({ ...prev, [t.id]: e.target.value }))
                    }
                    placeholder="Nota de solución para el historial de auditoría..."
                    className="flex-1 min-w-[220px] bg-white border border-[#E2DFD7] px-3 py-1.5 text-xs outline-none focus:border-[#161616]"
                  />
                  <button
                    type="button"
                    disabled={resolvingId === t.id}
                    onClick={() => handleResolve(t.id)}
                    className="px-4 py-1.5 bg-[#15803D] hover:bg-[#166534] text-white font-mono text-xs font-bold uppercase border-0 cursor-pointer disabled:opacity-50"
                  >
                    {resolvingId === t.id ? 'Cerrando...' : '✓ Marcar Resuelto'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
