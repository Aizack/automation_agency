import React, { useCallback, useEffect, useState } from 'react';
import { authFetch as fetch } from '../../utils/api';

interface MySalesInvoiceRow {
  id: string;
  invoice_number: string;
  customer_name: string;
  total_amount: string | number;
  total_paid?: string | number;
  balance_due?: string | number;
  status: string;
  payment_method?: string;
  created_at: string;
}

interface MySalesSummary {
  total_count: number;
  total_billed: number;
  total_collected: number;
  total_pending: number;
  target_amount: number;
  achievement_pct: number;
  commissions_earned: number;
}

interface MobileMySalesCardProps {
  clientId: string;
  employeeId: string;
}

const MONTH_NAMES = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
];

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

const fmtCOP = (v: number) => `$${Math.round(Number(v) || 0).toLocaleString('es-CO')}`;

const isUuid = (str: string) =>
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(str);

export const MobileMySalesCard: React.FC<MobileMySalesCardProps> = ({
  clientId,
  employeeId,
}) => {
  const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' })
    .format(new Date())
    .slice(0, 7);

  const [monthYear, setMonthYear] = useState<string>(currentMonth);
  const [availableMonths, setAvailableMonths] = useState<string[]>([currentMonth]);
  const [summary, setSummary] = useState<MySalesSummary | null>(null);
  const [invoices, setInvoices] = useState<MySalesInvoiceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [showList, setShowList] = useState(false);

  const loadMySales = useCallback(async () => {
    if (!clientId || !employeeId || !isUuid(employeeId)) return;
    try {
      setLoading(true);
      const res = await fetch(
        `/api/clients/${clientId}/employees/${employeeId}/invoices?month_year=${encodeURIComponent(monthYear)}`
      );
      const json = await res.json();
      if (json.success) {
        setInvoices(json.invoices || []);
        const s = json.summary || {};
        setSummary({
          total_count: Number(s.total_count || 0),
          total_billed: Number(s.total_billed ?? s.total_sales_amount ?? 0),
          total_collected: Number(s.total_collected || 0),
          total_pending: Number(s.total_pending || 0),
          target_amount: Number(s.target_amount || 0),
          achievement_pct: Number(s.achievement_pct || 0),
          commissions_earned: Number(s.commissions_earned || 0),
        });
        if (Array.isArray(json.available_months) && json.available_months.length > 0) {
          setAvailableMonths(json.available_months);
        }
      }
    } catch (err) {
      console.error('[MobileMySalesCard] Error cargando ventas del empleado:', err);
    } finally {
      setLoading(false);
    }
  }, [clientId, employeeId, monthYear]);

  useEffect(() => {
    loadMySales();
  }, [loadMySales]);

  if (!employeeId || !isUuid(employeeId)) return null;

  const pctBar = Math.min(100, Math.max(0, summary?.achievement_pct || 0));

  return (
    <div className="bg-white border border-[#E2DFD7] rounded-2xl p-4 space-y-3 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl mobile-soft-red flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[18px]">trending_up</span>
          </div>
          <div className="min-w-0">
            <strong className="text-xs font-extrabold text-[#121417] block leading-tight">
              Mis Ventas del Mes
            </strong>
            <span className="text-[10px] text-[#5F5C55] block">
              Solo tus facturas activas
            </span>
          </div>
        </div>

        <select
          value={monthYear}
          onChange={(e) => setMonthYear(e.target.value)}
          aria-label="Seleccionar mes de ventas"
          className="bg-[#FAF8F3] border border-[#E2DFD7] rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-[#121417] outline-none shrink-0"
        >
          {availableMonths.map((ym) => (
            <option key={ym} value={ym}>
              {formatMonthLabel(ym)}
            </option>
          ))}
        </select>
      </div>

      {loading && !summary ? (
        <div className="py-4 text-center text-xs text-[#5F5C55]">Calculando tus ventas...</div>
      ) : (
        <>
          <div className="bg-[#121417] text-white rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#D6D2C9]">
              <span>Total Facturado</span>
              <span
                className="px-2 py-0.5 rounded-full font-bold"
                style={{ backgroundColor: 'rgba(34,197,94,0.20)', color: '#86EFAC' }}
              >
                {summary?.total_count || 0} facturas
              </span>
            </div>
            <div className="font-mono text-2xl font-extrabold tabular-nums">
              {fmtCOP(summary?.total_billed || 0)}
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-[11px]">
              <div>
                <span className="text-[#A8A49B] block text-[10px]">Pagado</span>
                <strong className="font-mono text-[#86EFAC]">
                  {fmtCOP(summary?.total_collected || 0)}
                </strong>
              </div>
              <div>
                <span className="text-[#A8A49B] block text-[10px]">Pend. Cartera</span>
                <strong className="font-mono text-[#FDE047]">
                  {fmtCOP(summary?.total_pending || 0)}
                </strong>
              </div>
            </div>
          </div>

          {(summary?.target_amount || 0) > 0 && (
            <div className="bg-[#FAF8F3] border border-[#E2DFD7] rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-[#121417]">
                  Meta: <span className="font-mono">{fmtCOP(summary!.target_amount)}</span>
                </span>
                <span
                  className={`font-mono font-extrabold ${
                    summary!.achievement_pct >= 100 ? 'text-[#15803D]' : 'text-[#D9381E]'
                  }`}
                >
                  {summary!.achievement_pct}%
                </span>
              </div>
              <div className="w-full h-2 bg-[#E2DFD7] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${pctBar}%`,
                    backgroundColor: summary!.achievement_pct >= 100 ? '#15803D' : '#D9381E',
                  }}
                />
              </div>
              {(summary?.commissions_earned || 0) > 0 && (
                <div className="text-[10.5px] text-[#5F5C55] font-mono">
                  Comisiones registradas: <strong className="text-[#15803D]">{fmtCOP(summary!.commissions_earned)}</strong>
                </div>
              )}
            </div>
          )}

          {invoices.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowList((v) => !v)}
                className="w-full py-2 px-3 rounded-xl bg-[#F2F1ED] border border-[#E2DFD7] text-[11px] font-bold text-[#121417] flex items-center justify-between cursor-pointer"
              >
                <span>
                  {showList ? 'Ocultar detalle' : `Ver mis facturas (${invoices.length})`}
                </span>
                <span className="material-symbols-outlined text-[16px]">
                  {showList ? 'expand_less' : 'expand_more'}
                </span>
              </button>

              {showList && (
                <div className="mt-2 space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {invoices.map((inv) => {
                    const bal = Number(inv.balance_due || 0);
                    return (
                      <div
                        key={inv.id}
                        className="bg-[#FAF8F3] border border-[#E2DFD7] rounded-xl p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] font-extrabold text-[#D9381E]">
                              {inv.invoice_number}
                            </span>
                            <span className="text-[10px] text-[#5F5C55] font-mono">
                              {new Date(inv.created_at).toLocaleDateString('es-CO', {
                                day: '2-digit',
                                month: 'short',
                              })}
                            </span>
                          </div>
                          <strong className="text-xs font-bold text-[#121417] block truncate">
                            {inv.customer_name}
                          </strong>
                        </div>
                        <div className="text-right shrink-0">
                          <strong className="font-mono text-xs font-extrabold text-[#121417] block">
                            {fmtCOP(Number(inv.total_amount || 0))}
                          </strong>
                          <span
                            className={`text-[9.5px] font-bold uppercase ${
                              bal > 0 ? 'text-[#B45309]' : 'text-[#15803D]'
                            }`}
                          >
                            {bal > 0 ? `Saldo ${fmtCOP(bal)}` : 'Pagada'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
