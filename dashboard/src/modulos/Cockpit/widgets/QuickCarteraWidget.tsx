import React, { useEffect, useState } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { ProcessInstallmentPaymentModal } from '../../../components/ProcessInstallmentPaymentModal';

interface PendingCreditInvoice {
  id: string;
  invoice_number: string;
  customer_name: string;
  customer_phone?: string;
  total_amount: string | number;
  balance_due?: string | number;
  payment_method?: string;
  status: string;
}

export interface QuickCarteraWidgetProps {
  clientId: string;
  limit?: number;
  onPaymentCompleted?: () => void;
  onOpenFullModule?: () => void;
}

/**
 * Widget compacto de Cartera para el Cockpit Mostrador 360°.
 * Permite cobrar un abono o cuota con 1 clic usando el modal compartido ProcessInstallmentPaymentModal.
 */
export const QuickCarteraWidget: React.FC<QuickCarteraWidgetProps> = ({
  clientId,
  limit = 6,
  onPaymentCompleted,
  onOpenFullModule,
}) => {
  const [invoices, setInvoices] = useState<PendingCreditInvoice[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedInvoice, setSelectedInvoice] = useState<PendingCreditInvoice | null>(null);

  const loadPending = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/invoices`);
      const json = await res.json();
      if (json.success) {
        const list: PendingCreditInvoice[] = (json.invoices || json.data || []).filter(
          (inv: any) =>
            inv.status !== 'paid' && inv.status !== 'annulled' && inv.status !== 'anulada'
        );
        setInvoices(list);
      }
    } catch (err) {
      console.error('[QuickCarteraWidget] Error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPending();
  }, [clientId]);

  const filtered = invoices.filter((inv) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (inv.customer_name || '').toLowerCase().includes(q) ||
      String(inv.invoice_number || '').toLowerCase().includes(q)
    );
  });

  const totalPending = invoices.reduce(
    (s, i) => s + (parseFloat(String(i.balance_due ?? i.total_amount)) || 0),
    0
  );

  return (
    <div className="bg-white border border-[#E2DFD7] p-4 space-y-3 shadow-xs">
      <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
        <div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D9381E] block">
            COBRANZA RÁPIDA
          </span>
          <h4 className="font-serif text-base font-bold text-[#161616]">
            Cartera Pendiente ({invoices.length})
          </h4>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold text-[#D9381E]">
            ${Math.round(totalPending).toLocaleString('es-CO')}
          </span>
          {onOpenFullModule && (
            <button
              type="button"
              onClick={onOpenFullModule}
              className="px-2 py-1 text-[10px] font-mono font-bold uppercase bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] hover:border-[#161616] cursor-pointer"
            >
              Ver Todo →
            </button>
          )}
        </div>
      </div>

      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar cliente o # factura para abonar..."
        className="w-full bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-1.5 text-xs font-mono text-[#161616] outline-none focus:border-[#161616]"
      />

      {loading ? (
        <p className="text-xs font-mono text-[#76746E] py-4 text-center">Cargando cartera...</p>
      ) : filtered.length === 0 ? (
        <p className="text-xs font-mono text-[#76746E] py-4 text-center">Sin cuentas pendientes.</p>
      ) : (
        <div className="divide-y divide-[#E2DFD7] max-h-60 overflow-y-auto">
          {filtered.slice(0, limit).map((inv) => {
            const bal = parseFloat(String(inv.balance_due ?? inv.total_amount)) || 0;
            return (
              <div key={inv.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[#161616] truncate">{inv.customer_name}</p>
                  <p className="text-[10px] font-mono text-[#76746E]">
                    #{inv.invoice_number} • Saldo:{' '}
                    <strong className="text-[#D9381E]">${Math.round(bal).toLocaleString('es-CO')}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedInvoice(inv)}
                  className="px-2.5 py-1.5 bg-[#161616] hover:bg-[#333] text-[#F6F4EE] text-[10px] font-mono font-bold uppercase tracking-wider border-0 cursor-pointer shrink-0"
                >
                  💵 Abonar
                </button>
              </div>
            );
          })}
        </div>
      )}

      {selectedInvoice && (
        <ProcessInstallmentPaymentModal
          isOpen={true}
          onClose={() => setSelectedInvoice(null)}
          clientId={clientId}
          invoice={selectedInvoice}
          onSuccess={() => {
            setSelectedInvoice(null);
            loadPending();
            onPaymentCompleted?.();
          }}
        />
      )}
    </div>
  );
};
