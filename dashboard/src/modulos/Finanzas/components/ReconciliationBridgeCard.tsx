import React from 'react';

export interface ReconciliationBridgeData {
  dateFrom: string;
  dateTo: string;
  revenue: {
    posBilled: number;
    posCollected: number;
    niifIncome41: number;
    diffBilledVsNiif: number;
  };
  expenses: {
    tableExpenses: number;
    niifOp5152: number;
    niifFin53: number;
    niifIva240802: number;
    niifTotalWithIva: number;
    diffTableVsNiif: number;
  };
  pending: {
    total: number;
    breakdown: {
      invoices: number;
      expenses: number;
      transfers: number;
      supportDocs: number;
      purchases: number;
      payrolls: number;
    };
  };
}

interface ReconciliationBridgeCardProps {
  data: ReconciliationBridgeData | null;
  loading: boolean;
  syncing: boolean;
  onSyncBackfill: () => void;
}

const fmtCOP = (v: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(
    Math.round(Number(v) || 0)
  );

export const ReconciliationBridgeCard: React.FC<ReconciliationBridgeCardProps> = ({
  data,
  loading,
  syncing,
  onSyncBackfill,
}) => {
  if (loading && !data) {
    return (
      <div className="bg-white border border-[#E2DFD7] p-4 text-xs text-[#6B6862]">
        Calculando puente de conciliación POS / Gastos vs NIIF...
      </div>
    );
  }
  if (!data) return null;

  const pendingTotal = Number(data.pending?.total || 0);
  const b = data.pending?.breakdown;
  const pendingParts = [
    b?.invoices ? `${b.invoices} FV` : null,
    b?.expenses ? `${b.expenses} gastos` : null,
    b?.transfers ? `${b.transfers} traslados` : null,
    b?.supportDocs ? `${b.supportDocs} DS` : null,
    b?.purchases ? `${b.purchases} OC` : null,
    b?.payrolls ? `${b.payrolls} nóminas` : null,
  ].filter(Boolean);

  return (
    <div
      className={`border p-4 space-y-3 ${
        pendingTotal > 0 ? 'bg-amber-50/70 border-amber-300' : 'bg-[#FAF8F3] border-[#E2DFD7]'
      }`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#D9381E] font-mono">
              Puente de Conciliación Operativo ↔ NIIF ({data.dateFrom} a {data.dateTo})
            </span>
            {pendingTotal > 0 ? (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-200 text-amber-900">
                {pendingTotal} documento(s) pendiente(s) por sincronizar ({pendingParts.join(' · ')})
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                ✓ 0 documentos pendientes en este rango
              </span>
            )}
          </div>
        </div>

        {pendingTotal > 0 && (
          <button
            type="button"
            disabled={syncing}
            onClick={onSyncBackfill}
            className="px-3.5 py-2 rounded text-xs font-bold bg-[#D9381E] hover:bg-[#B82D16] text-white disabled:opacity-50 cursor-pointer shrink-0 self-start md:self-auto"
          >
            {syncing ? 'Sincronizando...' : '⟳ Sincronizar Movimientos NIIF'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
        <div className="bg-white border border-[#E2DFD7] p-3 rounded">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B6862] mb-2">
            Ingresos: POS Facturado vs Caja vs NIIF (41)
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <div className="text-[10px] text-[#6B6862]">POS Facturado</div>
              <div className="font-mono font-bold text-[#161616]">{fmtCOP(data.revenue.posBilled)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#6B6862]">POS Recaudado Caja</div>
              <div className="font-mono font-bold text-emerald-700">{fmtCOP(data.revenue.posCollected)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#6B6862]">Ingresos NIIF (41)</div>
              <div className="font-mono font-bold text-blue-800">{fmtCOP(data.revenue.niifIncome41)}</div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-[#E2DFD7] p-3 rounded">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B6862] mb-2">
            Gastos: Tabla Operativa vs NIIF (51/52 + 53 + IVA 240802)
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <div className="text-[10px] text-[#6B6862]">Gastos Tabla</div>
              <div className="font-mono font-bold text-[#161616]">{fmtCOP(data.expenses.tableExpenses)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#6B6862]">NIIF 51/52 + 53</div>
              <div className="font-mono font-bold text-[#161616]">
                {fmtCOP(data.expenses.niifOp5152 + data.expenses.niifFin53)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#6B6862]">NIIF + IVA 240802</div>
              <div className="font-mono font-bold text-blue-800">{fmtCOP(data.expenses.niifTotalWithIva)}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
