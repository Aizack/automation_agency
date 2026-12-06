import React, { useState } from 'react';
import type { AiChangeRequest } from '../types/soporteIA.types';

export interface ChangeRequestCardProps {
  request: AiChangeRequest;
  isAdminReviewer: boolean;
  onReview?: (requestId: string, decision: 'approve' | 'reject', notes?: string) => Promise<void>;
}

const ACTION_META: Record<string, { label: string; cls: string }> = {
  update_invoice_amount: { label: 'CAMBIO MONTO', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FB923C]/40' },
  update_invoice_date: { label: 'CAMBIO FECHA', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#60A5FA]/40' },
  annul_invoice: { label: 'ANULACIÓN', cls: 'bg-[#FEF2F0] text-[#D9381E] border-[#D9381E]/40' },
  split_invoice: { label: 'DIVIDIR FACTURA', cls: 'bg-[#F5F3FF] text-[#7C3AED] border-[#A78BFA]/40' },
  update_payment_method: { label: 'MÉTODO DE PAGO', cls: 'bg-[#ECFDF5] text-[#047857] border-[#10B981]/40' },
  update_cash_opening_base: { label: 'BASE DE CAJA', cls: 'bg-[#FFFBEB] text-[#B45309] border-[#F59E0B]/40' },
  convert_invoice_to_credit: { label: 'A CRÉDITO / CARTERA', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#60A5FA]/40' },
};

const RISK_LABELS: Record<string, { text: string; cls: string }> = {
  REDUCE_CASH_AMOUNT: {
    text: '⚠️ Reduce monto en efectivo (revisar arqueo de caja)',
    cls: 'bg-[#FEF2F0] text-[#D9381E] border-[#D9381E]/30',
  },
  CASH_REGISTER_ADJUSTMENT: {
    text: '💵 Ajuste de base inicial y recálculo automático de arqueo de caja',
    cls: 'bg-[#FEF3C7] text-[#B45309] border-[#F59E0B]/40',
  },
  CREDIT_CONVERSION: {
    text: '📋 Activa plan de cuotas en Cartera y pasa factura a PENDIENTE',
    cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#60A5FA]/40',
  },
  PAST_MONTH_EDIT: {
    text: '📅 Cambia mes contable (octubre/noviembre)',
    cls: 'bg-[#FEF3C7] text-[#B45309] border-[#F59E0B]/40',
  },
  RESTORES_INVENTORY: {
    text: '📦 Restaura inventario de monturas/productos',
    cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#60A5FA]/40',
  },
  ANNUL_INVOICE: {
    text: '🚫 Anula factura y cancela cuotas pendientes',
    cls: 'bg-[#FEF2F0] text-[#D9381E] border-[#D9381E]/30',
  },
  SPLIT_INVOICE: {
    text: '✂️ Ajusta factura original y emite nueva factura por excedente',
    cls: 'bg-[#F5F3FF] text-[#7C3AED] border-[#A78BFA]/40',
  },
};

const fmtCOP = (val: any) => `$${Math.round(Number(val || 0)).toLocaleString('es-CO')}`;

export const ChangeRequestCard: React.FC<ChangeRequestCardProps> = ({
  request,
  isAdminReviewer,
  onReview,
}) => {
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const actionInfo = ACTION_META[request.action_type] || {
    label: request.action_type,
    cls: 'bg-[#FAF8F5] text-[#161616] border-[#E2DFD7]',
  };

  const statusBadge =
    request.status === 'approved'
      ? { label: '✓ APROBADA Y APLICADA', cls: 'bg-[#ECFDF5] text-[#137333] border-[#137333]/30' }
      : request.status === 'rejected'
      ? { label: '✕ RECHAZADA', cls: 'bg-[#FAF8F5] text-[#76746E] border-[#E2DFD7]' }
      : request.status === 'failed'
      ? { label: '⚠ ERROR AL APLICAR', cls: 'bg-[#FEF2F0] text-[#D9381E] border-[#D9381E]/40' }
      : { label: '⏳ PENDIENTE APROBACIÓN', cls: 'bg-[#FEF3C7] text-[#B45309] border-[#F59E0B]/40' };

  const before = request.before_snapshot || {};
  const proposed = request.proposed_changes || {};
  const risks = Array.isArray(request.risk_flags) ? request.risk_flags : [];

  const handleAction = async (decision: 'approve' | 'reject') => {
    if (!onReview) return;
    if (
      decision === 'approve' &&
      !confirm(`¿Confirmas aprobar y aplicar este cambio en producción?\n\n${request.summary}`)
    ) {
      return;
    }
    setBusy(true);
    try {
      await onReview(request.id, decision, notes.trim() || undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white border border-[#E2DFD7] p-4 space-y-3 shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E2DFD7] pb-2.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`px-2 py-0.5 border font-mono text-[10px] font-bold uppercase ${actionInfo.cls}`}>
              {actionInfo.label}
            </span>
            <span className="font-mono text-xs font-bold text-[#161616]">
              #{request.invoice_number || before.invoice_number || '—'}
            </span>
            {request.customer_name && (
              <span className="text-xs font-semibold text-[#161616]">• {request.customer_name}</span>
            )}
          </div>
          <p className="text-[11px] font-mono text-[#76746E]">
            Solicitado por <strong className="text-[#161616]">{request.requested_by_name}</strong> •{' '}
            {new Date(request.created_at).toLocaleString('es-CO', {
              dateStyle: 'short',
              timeStyle: 'short',
            })}
          </p>
        </div>

        <span className={`px-2.5 py-1 border font-mono text-[10px] font-bold uppercase ${statusBadge.cls}`}>
          {statusBadge.label}
        </span>
      </div>

      {/* Resumen & Motivo */}
      <div className="space-y-1 text-xs">
        <p className="font-semibold text-[#161616]">{request.summary}</p>
        <p className="text-[#76746E]">
          <strong className="font-mono text-[10px] uppercase mr-1">Motivo:</strong>
          {request.reason}
        </p>
      </div>

      {/* Risk flags */}
      {risks.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {risks.map((rf) => {
            const meta = RISK_LABELS[rf] || {
              text: rf,
              cls: 'bg-[#FAF8F5] text-[#76746E] border-[#E2DFD7]',
            };
            return (
              <span key={rf} className={`px-2 py-0.5 border font-mono text-[10px] font-bold ${meta.cls}`}>
                {meta.text}
              </span>
            );
          })}
        </div>
      )}

      {/* Comparativa Antes -> Después */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-xs bg-[#FAF8F5] border border-[#E2DFD7] p-3">
        <div>
          <span className="text-[10px] font-bold uppercase text-[#76746E] block mb-1">ANTES (ACTUAL EN BD)</span>
          {before.target === 'installment' && before.installment_number != null && (
            <p className="text-[#161616]">
              Objetivo: <strong>Abono / Cuota #{before.installment_number}</strong>
            </p>
          )}
          {before.payment_method && (
            <p className="text-[#161616]">
              Método Pago: <strong className="uppercase">{before.payment_method}</strong>
            </p>
          )}
          {before.initial_cash != null && (
            <>
              <p className="text-[#161616]">
                Base Inicial: <strong>{fmtCOP(before.initial_cash)}</strong>
              </p>
              {before.expected_cash != null && (
                <p className="text-[#76746E]">Esperado: {fmtCOP(before.expected_cash)}</p>
              )}
              {before.cash_difference != null && (
                <p className="text-[#D9381E] font-bold">
                  Diferencia: {Number(before.cash_difference) > 0 ? '+' : ''}
                  {fmtCOP(before.cash_difference)}
                </p>
              )}
            </>
          )}
          {before.total_amount != null && (
            <p className="text-[#161616]">
              Monto: <strong>{fmtCOP(before.total_amount)}</strong>
            </p>
          )}
          {before.paid_amount != null && before.target === 'installment' && (
            <p className="text-[#76746E]">
              Abonado: {fmtCOP(before.paid_amount)}
            </p>
          )}
          {before.issue_date && (
            <p className="text-[#161616]">
              Emisión: <strong>{before.issue_date}</strong>
            </p>
          )}
          {before.due_date && (
            <p className="text-[#76746E]">Vencimiento: {before.due_date}</p>
          )}
          {before.status && (
            <p className="text-[#76746E]">Estado: {String(before.status).toUpperCase()}</p>
          )}
        </div>

        <div className="sm:border-l sm:border-[#E2DFD7] sm:pl-3">
          <span className="text-[10px] font-bold uppercase text-[#D9381E] block mb-1">DESPUÉS (PROPUESTA IA)</span>
          {proposed.payment_method && (
            <p className="text-[#137333] font-bold">
              Nuevo Método: <span className="uppercase">{proposed.payment_method}</span>
              {proposed.transfer_bank ? ` (${proposed.transfer_bank})` : ''}
            </p>
          )}
          {proposed.initial_cash != null && (
            <>
              <p className="text-[#137333] font-bold">
                Nueva Base: {fmtCOP(proposed.initial_cash)}
              </p>
              {proposed.expected_cash != null && (
                <p className="text-[#161616]">Nuevo Esperado: {fmtCOP(proposed.expected_cash)}</p>
              )}
              {proposed.cash_difference != null && (
                <p className="text-[#137333] font-bold">
                  Nueva Diferencia: {Number(proposed.cash_difference) > 0 ? '+' : ''}
                  {fmtCOP(proposed.cash_difference)}
                </p>
              )}
            </>
          )}
          {proposed.total_amount != null && (
            <p className="text-[#137333] font-bold">Nuevo Monto: {fmtCOP(proposed.total_amount)}</p>
          )}
          {proposed.issue_date && (
            <p className="text-[#137333] font-bold">Nueva Emisión: {proposed.issue_date}</p>
          )}
          {proposed.due_date && (
            <p className="text-[#137333]">Nuevo Vencimiento: {proposed.due_date}</p>
          )}
          {proposed.status && (
            <p className="text-[#D9381E] font-bold">Nuevo Estado: {String(proposed.status).toUpperCase()}</p>
          )}
          {proposed.remaining_balance != null && (
            <>
              <p className="text-[#137333] font-bold">
                Abono Inicial (#0): {fmtCOP(proposed.initial_payment_amount || 0)} (
                <span className="uppercase">{proposed.initial_payment_method || 'efectivo'}</span>)
              </p>
              <p className="text-[#1D4ED8] font-bold">
                Saldo en Cartera: {fmtCOP(proposed.remaining_balance)} ({proposed.num_installments || 1} cuota
                {Number(proposed.num_installments || 1) > 1 ? 's' : ''} {proposed.frequency || 'quincenal'})
              </p>
              {proposed.first_due_date && (
                <p className="text-[10px] text-[#76746E]">1er Vencimiento: {proposed.first_due_date}</p>
              )}
            </>
          )}
          {proposed.updated_original_amount != null && (
            <>
              <p className="text-[#137333] font-bold">
                Original → {fmtCOP(proposed.updated_original_amount)}
              </p>
              <p className="text-[#7C3AED] font-bold">
                Nueva Factura → {fmtCOP(proposed.second_invoice_amount)} ({proposed.second_invoice_date})
              </p>
              <p className="text-[10px] text-[#76746E] truncate">{proposed.second_invoice_description}</p>
            </>
          )}
        </div>
      </div>

      {/* Resultado aplicado o decisión previa */}
      {request.status !== 'pending' && (
        request.status === 'approved' ? (
          <div className="text-[11px] font-mono bg-[#ECFDF5] border border-[#137333]/40 text-[#137333] px-3 py-2.5 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold uppercase tracking-wider">✅ APLICADO EN PRODUCCIÓN</span>
              {request.reviewed_at && (
                <span className="text-[10px] text-[#047857]">
                  {new Date(request.reviewed_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}
                </span>
              )}
            </div>
            <p className="text-[#161616]">
              Aprobado por <strong>{request.reviewed_by_name || 'Admin'}</strong>
              {request.applied_result?.new_payment_method ? ` • Nuevo método: ${String(request.applied_result.new_payment_method).toUpperCase()}` : ''}
              {request.applied_result?.new_total != null ? ` • Nuevo total: ${fmtCOP(request.applied_result.new_total)}` : ''}
              {request.applied_result?.new_issue_date ? ` • Nueva emisión: ${request.applied_result.new_issue_date}` : ''}
              {request.applied_result?.annulled_invoice ? ` • Anulada #${request.applied_result.annulled_invoice}` : ''}
              {request.applied_result?.created_invoice_number ? ` • Creada #${request.applied_result.created_invoice_number}` : ''}
              {' • Registrado en auditoría'}
              {request.review_notes ? ` — Nota: "${request.review_notes}"` : ''}
            </p>
          </div>
        ) : (
          <div className="text-[11px] font-mono text-[#76746E] bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <span>
              Revisado por <strong className="text-[#161616]">{request.reviewed_by_name || 'Admin'}</strong>
              {request.review_notes ? ` — Nota: "${request.review_notes}"` : ''}
            </span>
          </div>
        )
      )}

      {/* Barra de progreso en vivo al ejecutar aprobación/rechazo */}
      {busy && (
        <div className="bg-[#ECFDF5] border border-[#137333]/30 px-3 py-2 space-y-1.5 animate-fade-in">
          <div className="flex items-center justify-between text-[11px] font-mono font-bold text-[#137333]">
            <span>⏳ Aplicando cambios atómicos en base de datos y registrando auditoría...</span>
          </div>
          <div className="w-full h-1.5 bg-[#D1FAE5] overflow-hidden">
            <div className="h-full w-2/3 bg-[#137333] animate-pulse" />
          </div>
        </div>
      )}

      {/* Acciones para Admin/Gerente cuando está pendiente */}
      {request.status === 'pending' && (
        isAdminReviewer ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E2DFD7]">
            <input
              type="text"
              value={notes}
              disabled={busy}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nota opcional de auditoría..."
              className="flex-1 min-w-[180px] bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono outline-none focus:border-[#161616] disabled:opacity-50"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAction('reject')}
                className="px-3 py-1.5 bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#76746E] hover:text-[#161616] text-[11px] font-mono font-bold uppercase cursor-pointer disabled:opacity-50"
              >
                ✕ Rechazar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAction('approve')}
                className="px-4 py-1.5 bg-[#137333] hover:bg-[#0f5c28] text-white text-[11px] font-mono font-bold uppercase cursor-pointer disabled:opacity-50 border-0"
              >
                {busy ? '⏳ Aplicando en BD...' : '✓ Aprobar y Aplicar'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] font-mono text-[#B45309] bg-[#FEF3C7]/40 border border-[#F59E0B]/30 px-3 py-1.5">
            ⏳ En espera de aprobación por parte de Administración o Gerencia.
          </p>
        )
      )}
    </div>
  );
};
