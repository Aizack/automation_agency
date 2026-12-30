import React, { useCallback, useEffect, useState } from 'react';
import { BottomSheet } from '@astryxdesign/core';
import { authFetch as fetch } from '../../../../utils/api';
import { MobileCashShiftView } from '../../pos/MobileCashShiftView';
import {
  fetchCarteraBankAccountsApi,
  fetchInstallmentsApi,
  payFullInvoiceDirectApi,
  registerInstallmentPaymentApi,
} from '../../../../modulos/Cartera/functions/carteraApi';
import type { BankAccountOption, CarteraInstallment } from '../../../../modulos/Cartera/types/cartera.types';
import { EXPENSE_CATEGORY_OPTIONS } from '../../../../data/pucExpenseCategories';
import { detectExpenseKeywordHint } from '../../../../modulos/Finanzas/functions/expenseKeywordDetector';
import { TreasuryTransferModal } from '../../../../modulos/Finanzas/modals/TreasuryTransferModal';
import { exportDataToExcel } from '../../../../utils/exportUtils';
import type { MobileErpModuleKey } from '../../../utils/mobileErpModules';

export type DineroSubTab = 'caja' | 'cartera' | 'gastos' | 'contab';

export interface MobileDineroInvoice {
  id: string;
  invoice_number: string;
  customer_name: string;
  customer_phone?: string;
  total_amount: string | number;
  balance_due?: string | number;
  payment_method?: string;
  status: string;
  created_at: string;
}

interface MobileDineroHubProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  subTab: DineroSubTab;
  onChangeSubTab: (tab: DineroSubTab) => void;
  pendingCartera: MobileDineroInvoice[];
  onRefreshParent: () => void;
  onOpenErpModule?: (key: MobileErpModuleKey) => void;
  openExpenseSheetSignal?: number;
  allowedSubTabs?: DineroSubTab[];
}

interface ExpenseRow {
  id: string;
  concept: string;
  category: string;
  amount: number | string;
  payment_method?: string;
  receipt_url?: string | null;
  expense_date?: string;
  created_at?: string;
  status?: string;
}

interface NiifAccountRow {
  puc_code: string;
  name: string;
  nature: string;
  movement_balance?: number | string;
  balance?: number | string;
}

const fmtCOP = (v: number) => `$${Math.round(Number(v) || 0).toLocaleString('es-CO')}`;

export const MobileDineroHub: React.FC<MobileDineroHubProps> = ({
  clientId,
  clientData,
  activeUserName,
  subTab,
  onChangeSubTab,
  pendingCartera,
  onRefreshParent,
  onOpenErpModule,
  openExpenseSheetSignal = 0,
  allowedSubTabs = ['caja', 'cartera', 'gastos', 'contab'],
}) => {
  const effectiveSubTab: DineroSubTab = allowedSubTabs.includes(subTab)
    ? subTab
    : (allowedSubTabs[0] || 'caja');
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Cartera: Registrar Abono en BottomSheet
  const [selectedCarteraInv, setSelectedCarteraInv] = useState<MobileDineroInvoice | null>(null);
  const [installments, setInstallments] = useState<CarteraInstallment[]>([]);
  const [banks, setBanks] = useState<BankAccountOption[]>([]);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'efectivo' | 'transferencia' | 'tarjeta_debito'>('efectivo');
  const [payBankId, setPayBankId] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  // Gastos: Lista real + BottomSheet foto rápida
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [isExpenseSheetOpen, setIsExpenseSheetOpen] = useState(false);
  const [expConcept, setExpConcept] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState('otros');
  const [expPayMethod, setExpPayMethod] = useState<'efectivo' | 'transferencia' | 'por_pagar'>('efectivo');
  const [expReceiptFile, setExpReceiptFile] = useState<File | null>(null);
  const [savingExpense, setSavingExpense] = useState(false);
  const [isTransferOpen, setIsTransferOpen] = useState(false);

  // Contabilidad: P&L + cuentas NIIF en tarjetas verticales
  const [pnlData, setPnlData] = useState<any | null>(null);
  const [niifAccounts, setNiifAccounts] = useState<NiifAccountRow[]>([]);
  const [loadingContab, setLoadingContab] = useState(false);

  const loadExpenses = useCallback(async () => {
    try {
      setLoadingExpenses(true);
      const res = await fetch(`/api/clients/${clientId}/fixed-expenses`);
      const json = await res.json();
      if (json.success) {
        const list = (json.expenses || json.data || []).filter((e: any) => e.status !== 'annulled');
        setExpenses(list.slice(0, 30));
      }
    } catch (err) {
      console.error('[MobileDineroHub] Error cargando gastos:', err);
    } finally {
      setLoadingExpenses(false);
    }
  }, [clientId]);

  const loadContab = useCallback(async () => {
    try {
      setLoadingContab(true);
      const now = new Date();
      const y = now.getFullYear();
      const m = now.getMonth() + 1;
      const ym = `${y}-${String(m).padStart(2, '0')}`;
      const [isRes, accRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/accounting/income-statement?year=${y}&month=${m}`),
        fetch(`/api/clients/${clientId}/accounting/accounts?period=${ym}`),
      ]);
      const isJson = await isRes.json().catch(() => ({}));
      const accJson = await accRes.json().catch(() => ({}));
      if (isJson.success) setPnlData(isJson);
      if (accJson.success) {
        const rows: NiifAccountRow[] = accJson.accounts || accJson.data || [];
        const withMov = rows.filter((a) => Math.abs(Number(a.movement_balance ?? a.balance ?? 0)) > 0);
        setNiifAccounts(withMov.slice(0, 20));
      }
    } catch (err) {
      console.error('[MobileDineroHub] Error cargando contabilidad:', err);
    } finally {
      setLoadingContab(false);
    }
  }, [clientId]);

  useEffect(() => {
    if (effectiveSubTab === 'gastos' && allowedSubTabs.includes('gastos')) loadExpenses();
    if (effectiveSubTab === 'contab' && allowedSubTabs.includes('contab')) loadContab();
  }, [effectiveSubTab, allowedSubTabs, loadExpenses, loadContab]);

  useEffect(() => {
    if (openExpenseSheetSignal > 0 && allowedSubTabs.includes('gastos')) {
      onChangeSubTab('gastos');
      setIsExpenseSheetOpen(true);
    }
  }, [openExpenseSheetSignal, allowedSubTabs, onChangeSubTab]);

  const openCarteraPaymentSheet = async (inv: MobileDineroInvoice) => {
    setSelectedCarteraInv(inv);
    const due = Math.round(Number(inv.balance_due ?? inv.total_amount ?? 0));
    setPayAmount(String(due > 0 ? due : 0));
    setPayMethod('efectivo');
    setStatusBanner(null);
    try {
      const [instList, bankList] = await Promise.all([
        fetchInstallmentsApi(clientId, inv.id).catch(() => []),
        fetchCarteraBankAccountsApi(clientId).catch(() => []),
      ]);
      setInstallments(instList);
      setBanks(bankList);
      if (bankList.length > 0) setPayBankId(bankList[0].id);
    } catch {
      setInstallments([]);
    }
  };

  const handleConfirmCarteraPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCarteraInv) return;
    const amt = parseFloat(payAmount);
    if (isNaN(amt) || amt <= 0) {
      setStatusBanner({ type: 'error', text: 'Ingresa un monto de abono válido mayor a $0.' });
      return;
    }

    try {
      setPayBusy(true);
      setStatusBanner(null);
      const nextPendingInst = installments.find(
        (i) => i.status !== 'paid' && i.installment_number !== 0
      );

      if (nextPendingInst) {
        await registerInstallmentPaymentApi(clientId, selectedCarteraInv.id, nextPendingInst.id, {
          amount: amt,
          actionType: 'pay',
          paymentMethod: payMethod,
          bankAccountId: payMethod === 'transferencia' ? payBankId || null : null,
        });
      } else {
        await payFullInvoiceDirectApi(clientId, selectedCarteraInv.id, {
          paid_by_name: activeUserName,
          payment_method: payMethod,
          bank_account_id: payMethod === 'transferencia' ? payBankId || null : null,
          amount: amt,
        });
      }

      setStatusBanner({
        type: 'success',
        text: `Abono de ${fmtCOP(amt)} registrado en #${selectedCarteraInv.invoice_number}.`,
      });
      setSelectedCarteraInv(null);
      onRefreshParent();
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Error registrando el abono.' });
    } finally {
      setPayBusy(false);
    }
  };

  const handleCreateQuickExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(expAmount);
    if (!expConcept.trim() || isNaN(amt) || amt <= 0) {
      setStatusBanner({ type: 'error', text: 'Ingresa concepto y monto válido.' });
      return;
    }
    const hint = detectExpenseKeywordHint(expConcept, expNotes, expCategory);
    if (hint?.kind === 'transfer_block') {
      setIsExpenseSheetOpen(false);
      setIsTransferOpen(true);
      return;
    }

    const catMeta = EXPENSE_CATEGORY_OPTIONS.find((c) => c.key === expCategory);
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

    try {
      setSavingExpense(true);
      setStatusBanner(null);
      const res = await fetch(`/api/clients/${clientId}/fixed-expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concept: expConcept.trim(),
          category: expCategory,
          puc_code: catMeta?.puc_code || '529595',
          dian_concept_code: catMeta?.dian_concept,
          expense_type: catMeta?.default_type || 'variable',
          expense_date: todayStr,
          payment_method: expPayMethod,
          amount: amt,
          subtotal: amt,
          net_paid: amt,
          notes: expNotes.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setStatusBanner({ type: 'error', text: json.error || 'No se pudo guardar el gasto.' });
        return;
      }

      if (expReceiptFile && json.expense?.id) {
        const fd = new FormData();
        fd.append('file', expReceiptFile);
        await fetch(`/api/clients/${clientId}/fixed-expenses/${json.expense.id}/receipt`, {
          method: 'POST',
          body: fd,
        }).catch(() => {});
      }

      setExpConcept('');
      setExpNotes('');
      setExpAmount('');
      setExpReceiptFile(null);
      setIsExpenseSheetOpen(false);
      setStatusBanner({
        type: 'success',
        text: json.accounting_warning
          ? `Gasto guardado (${json.accounting_warning})`
          : 'Gasto registrado y contabilizado correctamente.',
      });
      await loadExpenses();
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Error guardando gasto.' });
    } finally {
      setSavingExpense(false);
    }
  };

  const handleExportContabExcel = () => {
    exportDataToExcel(
      `Resumen_NIIF_${new Date().toISOString().slice(0, 7)}`,
      [
        { header: 'Código NIIF', accessor: (a) => a.puc_code },
        { header: 'Cuenta NIIF', accessor: (a) => a.name },
        { header: 'Naturaleza', accessor: (a) => a.nature },
        { header: 'Saldo Período (COP)', accessor: (a) => Number(a.movement_balance ?? a.balance ?? 0) },
      ],
      niifAccounts
    );
  };

  const totalCarteraDue = pendingCartera.reduce(
    (s, c) => s + (parseFloat(String(c.balance_due ?? c.total_amount)) || 0),
    0
  );

  const keywordHint = detectExpenseKeywordHint(expConcept, expNotes, expCategory);
  const pnlSummary = pnlData?.summary || {};
  const netProfit = Number(pnlSummary.netIncomeBeforeTaxes ?? 0);
  const netRev = Number(pnlSummary.netOperatingRevenue ?? 0);
  const totalOut = Number(pnlSummary.totalCosts ?? 0) + Number(pnlSummary.totalOpExpenses ?? 0);

  const visibleDineroTabs = (
    [
      { id: 'caja', label: 'Caja' },
      { id: 'cartera', label: `Cartera${pendingCartera.length > 0 ? `(${pendingCartera.length})` : ''}` },
      { id: 'gastos', label: 'Gastos' },
      { id: 'contab', label: 'Contab.' },
    ] as Array<{ id: DineroSubTab; label: string }>
  ).filter((t) => allowedSubTabs.includes(t.id));

  const dineroGridClass =
    visibleDineroTabs.length <= 1
      ? 'grid-cols-1'
      : visibleDineroTabs.length === 2
      ? 'grid-cols-2'
      : visibleDineroTabs.length === 3
      ? 'grid-cols-3'
      : 'grid-cols-4';

  return (
    <div className="space-y-3.5">
      {/* Sub-tabs filtrados por permiso (cero cortes en 390px) */}
      {visibleDineroTabs.length > 1 && (
        <div className={`grid ${dineroGridClass} gap-1.5`}>
          {visibleDineroTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeSubTab(tab.id)}
              className={`py-2 px-1 rounded-xl text-[11px] font-extrabold text-center border cursor-pointer truncate transition ${
                effectiveSubTab === tab.id
                  ? 'bg-[#121417] text-white border-[#121417]'
                  : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {statusBanner && (
        <div
          className={`p-3 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 ${
            statusBanner.type === 'success'
              ? 'bg-[#ECFDF3] border-[#A6F4C5] text-[#067647]'
              : 'bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="font-extrabold bg-transparent border-0 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* 1. CAJA */}
      {effectiveSubTab === 'caja' && allowedSubTabs.includes('caja') && (
        <MobileCashShiftView
          clientId={clientId}
          clientData={clientData}
          activeUserName={activeUserName}
        />
      )}

      {/* 2. CARTERA ACCIONABLE */}
      {effectiveSubTab === 'cartera' && allowedSubTabs.includes('cartera') && (
        <div className="space-y-3">
          <div className="bg-white border border-[#E2DFD7] rounded-2xl p-4 flex items-center justify-between gap-2 shadow-xs">
            <div>
              <span className="text-[10px] font-extrabold uppercase text-[#5F5C55] block">
                Total por Cobrar ({pendingCartera.length})
              </span>
              <strong className="font-mono text-xl font-extrabold text-[#D9381E]">
                {fmtCOP(totalCarteraDue)}
              </strong>
            </div>
            {onOpenErpModule && (
              <button
                type="button"
                onClick={() => onOpenErpModule('documentos_soporte')}
                className="px-3 py-2 rounded-xl bg-[#F2F1ED] border border-[#E2DFD7] text-[11px] font-bold text-[#121417] cursor-pointer"
              >
                Doc. Soporte
              </button>
            )}
          </div>

          {pendingCartera.length === 0 ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              <span className="material-symbols-outlined text-3xl text-[#15803D] block mb-1">
                verified
              </span>
              Sin cuentas vencidas ni saldos pendientes por cobrar.
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingCartera.slice(0, 30).map((inv) => {
                const due = parseFloat(String(inv.balance_due ?? inv.total_amount)) || 0;
                const cleanPhone = String(inv.customer_phone || '').replace(/\D/g, '');
                const waUrl = cleanPhone
                  ? `https://wa.me/${cleanPhone.length === 10 ? `57${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(
                      `Hola ${inv.customer_name}, te recordamos tu saldo pendiente de ${fmtCOP(due)} correspondiente a la Factura #${inv.invoice_number}.`
                    )}`
                  : null;
                return (
                  <div
                    key={inv.id}
                    className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 space-y-2.5 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="text-sm font-extrabold text-[#121417] block truncate">
                          {inv.customer_name}
                        </strong>
                        <span className="font-mono text-[11px] text-[#5F5C55] block">
                          #{inv.invoice_number} ·{' '}
                          <span className="text-[#D9381E] font-bold uppercase">{inv.status}</span>
                        </span>
                      </div>
                      <strong className="font-mono text-base font-extrabold text-[#D9381E] shrink-0">
                        {fmtCOP(due)}
                      </strong>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E2DFD7]">
                      {waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="py-2 rounded-xl mobile-soft-green text-xs font-bold text-center no-underline"
                        >
                          💬 Cobrar WhatsApp
                        </a>
                      ) : (
                        <span className="py-2 rounded-xl bg-[#F2F1ED] text-[#5F5C55] text-[11px] font-semibold text-center">
                          Sin teléfono
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => openCarteraPaymentSheet(inv)}
                        className="py-2 rounded-xl bg-[#121417] text-white text-xs font-bold cursor-pointer border-0"
                      >
                        + Registrar Abono
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. GASTOS CON CÁMARA PRIORITARIA */}
      {effectiveSubTab === 'gastos' && allowedSubTabs.includes('gastos') && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setIsExpenseSheetOpen(true)}
            className="w-full py-3.5 px-4 rounded-2xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm cursor-pointer border-0"
          >
            <span className="material-symbols-outlined text-[18px]">photo_camera</span>
            <span>Registrar Nuevo Gasto con Foto del Recibo</span>
          </button>

          {loadingExpenses ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              Cargando gastos recientes...
            </div>
          ) : expenses.length === 0 ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              Aún no hay gastos registrados.
            </div>
          ) : (
            <div className="space-y-2">
              {expenses.map((g) => (
                <div
                  key={g.id}
                  className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 flex items-center justify-between gap-2 shadow-xs"
                >
                  <div className="min-w-0">
                    <strong className="text-xs font-extrabold text-[#121417] block truncate">
                      {g.concept}
                    </strong>
                    <span className="text-[11px] text-[#5F5C55] block truncate">
                      {g.category} · {g.payment_method || 'efectivo'}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <strong className="font-mono text-xs font-extrabold text-[#D9381E] block">
                      -{fmtCOP(Number(g.amount || 0))}
                    </strong>
                    <span
                      className={`text-[10px] font-bold ${
                        g.receipt_url ? 'text-[#15803D]' : 'text-[#B45309]'
                      }`}
                    >
                      {g.receipt_url ? '✓ Con soporte' : 'Pendiente foto'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {onOpenErpModule && (
            <button
              type="button"
              onClick={() => onOpenErpModule('registro_gastos')}
              className="w-full py-2.5 rounded-xl bg-white border border-[#E2DFD7] text-xs font-bold text-[#121417] cursor-pointer"
            >
              Ver bitácora completa de Gastos →
            </button>
          )}
        </div>
      )}

      {/* 4. CONTABILIDAD & P&L EN TARJETAS VERTICALES */}
      {effectiveSubTab === 'contab' && allowedSubTabs.includes('contab') && (
        <div className="space-y-3">
          <div className="bg-[#121417] text-white rounded-2xl p-4 space-y-2.5 shadow-md">
            <span className="font-mono text-[10px] uppercase text-[#FF8C73] font-bold block">
              Utilidad Real en Vivo (P&amp;L Mes)
            </span>
            {loadingContab ? (
              <p className="text-xs text-white/60 py-2">Consultando estado de resultados NIIF...</p>
            ) : (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <strong
                    className={`font-mono text-2xl font-extrabold ${
                      netProfit >= 0 ? 'text-[#34D399]' : 'text-[#FF6B52]'
                    }`}
                  >
                    {netProfit >= 0 ? '+' : ''}
                    {fmtCOP(netProfit)}
                  </strong>
                  <span className="text-xs font-bold text-[#D6D2C9]">
                    Margen {Number(pnlSummary.netMarginPct || 0).toFixed(1)}%
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-[11px]">
                  <div>
                    <span className="text-[#A8A49B] block">Ingresos NIIF (41)</span>
                    <strong className="font-mono">{fmtCOP(netRev)}</strong>
                  </div>
                  <div>
                    <span className="text-[#A8A49B] block">Costos + Gastos</span>
                    <strong className="font-mono">{fmtCOP(totalOut)}</strong>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="space-y-2">
            <div className="font-mono text-[10.5px] font-extrabold uppercase text-[#5F5C55] px-0.5">
              Cuentas NIIF / PUC con movimiento ({niifAccounts.length})
            </div>
            {niifAccounts.length === 0 ? (
              <div className="bg-white border border-[#E2DFD7] rounded-2xl p-4 text-xs text-[#5F5C55] text-center">
                Sin movimientos contabilizados en el mes actual. Abre Contabilidad para sincronizar.
              </div>
            ) : (
              niifAccounts.map((acc) => (
                <div
                  key={acc.puc_code}
                  className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 flex items-center justify-between gap-2 shadow-xs"
                >
                  <div className="min-w-0">
                    <strong className="text-xs font-extrabold text-[#121417] block truncate">
                      {acc.puc_code} · {acc.name}
                    </strong>
                    <span className="text-[10.5px] text-[#5F5C55] uppercase">{acc.nature}</span>
                  </div>
                  <strong className="font-mono text-xs font-extrabold text-[#121417] shrink-0">
                    {fmtCOP(Number(acc.movement_balance ?? acc.balance ?? 0))}
                  </strong>
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={handleExportContabExcel}
              disabled={niifAccounts.length === 0}
              className="w-full py-3 rounded-xl bg-white border border-[#121417] text-xs font-extrabold text-[#121417] disabled:opacity-40 cursor-pointer"
            >
              📥 Exportar Excel para Contador
            </button>
            {onOpenErpModule && (
              <button
                type="button"
                onClick={() => onOpenErpModule('contabilidad')}
                className="w-full py-3 rounded-xl bg-[#121417] text-white text-xs font-extrabold border-0 cursor-pointer"
              >
                Abrir Estados Financieros NIIF Completos →
              </button>
            )}
          </div>
        </div>
      )}

      {/* BottomSheet: Registrar Abono Cartera */}
      <BottomSheet
        isOpen={Boolean(selectedCarteraInv)}
        onOpenChange={(open) => {
          if (!open) setSelectedCarteraInv(null);
        }}
        label={selectedCarteraInv ? `Abono · ${selectedCarteraInv.customer_name}` : 'Registrar Abono'}
        height="72vh"
      >
        {selectedCarteraInv && (
          <form onSubmit={handleConfirmCarteraPayment} className="p-4 bg-[#FAF8F3] text-[#121417] space-y-3 h-full overflow-y-auto text-xs select-text">
            <p className="text-[#5F5C55]">
              Saldo actual en <strong>#{selectedCarteraInv.invoice_number}</strong>:{' '}
              <strong className="font-mono text-[#D9381E]">
                {fmtCOP(Number(selectedCarteraInv.balance_due ?? selectedCarteraInv.total_amount ?? 0))}
              </strong>
            </p>
            <div>
              <label className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1">
                Monto del Abono ($ COP) *
              </label>
              <input
                type="number"
                step="any"
                min="1"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full py-2.5 px-3 rounded-xl bg-white border border-[#E2DFD7] font-mono text-base font-bold outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1">
                Medio de Pago
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { key: 'efectivo', label: 'Efectivo' },
                    { key: 'transferencia', label: 'Transf.' },
                    { key: 'tarjeta_debito', label: 'Tarjeta' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setPayMethod(m.key)}
                    className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      payMethod === m.key
                        ? 'bg-[#121417] text-white border-[#121417]'
                        : 'bg-[#F2F1ED] text-[#121417] border-[#E2DFD7]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            {payMethod === 'transferencia' && banks.length > 0 && (
              <div>
                <label className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1">
                  Cuenta Destino
                </label>
                <select
                  value={payBankId}
                  onChange={(e) => setPayBankId(e.target.value)}
                  className="w-full py-2.5 px-3 rounded-xl bg-white border border-[#E2DFD7] text-base outline-none"
                >
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bank_name} ({b.account_number?.slice(-4)})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="submit"
              disabled={payBusy}
              className="w-full py-3.5 rounded-xl bg-[#15803D] text-white text-xs font-extrabold border-0 cursor-pointer disabled:opacity-50"
            >
              {payBusy ? 'Registrando...' : '✓ Registrar Abono'}
            </button>
          </form>
        )}
      </BottomSheet>

      {/* BottomSheet: Foto de Gasto Rápido */}
      <BottomSheet
        isOpen={isExpenseSheetOpen}
        onOpenChange={(open) => setIsExpenseSheetOpen(open)}
        label="Foto de Gasto Rápido"
        height="82vh"
      >
        <form onSubmit={handleCreateQuickExpense} className="p-4 bg-[#FAF8F3] text-[#121417] space-y-3 h-full overflow-y-auto text-xs select-text">
          <label className="w-full py-5 rounded-2xl border-2 border-dashed border-[#D9381E] bg-white text-[#D9381E] font-bold flex flex-col items-center gap-1 cursor-pointer">
            <span className="material-symbols-outlined text-[28px]">photo_camera</span>
            <span>{expReceiptFile ? `✓ ${expReceiptFile.name}` : 'Tomar foto al recibo o factura'}</span>
            <input
              type="file"
              accept="image/*,application/pdf"
              capture="environment"
              onChange={(e) => setExpReceiptFile(e.target.files?.[0] || null)}
              className="hidden"
            />
          </label>
          <input
            type="number"
            step="any"
            min="1"
            required
            placeholder="Valor total ($ COP)"
            value={expAmount}
            onChange={(e) => setExpAmount(e.target.value)}
            className="w-full py-2.5 px-3 rounded-xl bg-white border border-[#E2DFD7] font-mono text-base font-bold outline-none"
          />
          <input
            type="text"
            required
            placeholder="Concepto (Ej. Mensajero, Papel POS, Luz)"
            value={expConcept}
            onChange={(e) => setExpConcept(e.target.value)}
            className="w-full py-2.5 px-3 rounded-xl bg-white border border-[#E2DFD7] text-base outline-none"
          />
          {keywordHint && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-[11px] space-y-1.5">
              <div>
                <strong>{keywordHint.title}:</strong> {keywordHint.message}
              </div>
              {keywordHint.kind === 'transfer_block' ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsExpenseSheetOpen(false);
                    setIsTransferOpen(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#121417] text-white text-[10px] font-bold border-0 cursor-pointer"
                >
                  Abrir Traslado Bancario →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setExpCategory(keywordHint.suggestedCategory)}
                  className="px-2.5 py-1 rounded-lg bg-[#D9381E] text-white text-[10px] font-bold border-0 cursor-pointer"
                >
                  Cambiar a {keywordHint.suggestedLabel}
                </button>
              )}
            </div>
          )}
          <select
            value={expCategory}
            onChange={(e) => setExpCategory(e.target.value)}
            className="w-full py-2.5 px-3 rounded-xl bg-white border border-[#E2DFD7] text-base outline-none"
          >
            {EXPENSE_CATEGORY_OPTIONS.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label} ({c.puc_code})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-1.5">
            {(['efectivo', 'transferencia', 'por_pagar'] as const).map((pm) => (
              <button
                key={pm}
                type="button"
                onClick={() => setExpPayMethod(pm)}
                className={`py-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                  expPayMethod === pm
                    ? 'bg-[#121417] text-white border-[#121417]'
                    : 'bg-[#F2F1ED] text-[#121417] border-[#E2DFD7]'
                }`}
              >
                {pm === 'por_pagar' ? 'Por Pagar' : pm === 'efectivo' ? 'Efectivo' : 'Transf.'}
              </button>
            ))}
          </div>
          <input
            type="text"
            placeholder="Notas (opcional)"
            value={expNotes}
            onChange={(e) => setExpNotes(e.target.value)}
            className="w-full py-2 px-3 rounded-xl bg-white border border-[#E2DFD7] text-base outline-none"
          />
          <button
            type="submit"
            disabled={savingExpense}
            className="w-full py-3.5 rounded-xl bg-[#121417] text-white text-xs font-extrabold border-0 cursor-pointer disabled:opacity-50"
          >
            {savingExpense ? 'Guardando...' : 'Guardar Gasto'}
          </button>
        </form>
      </BottomSheet>

      <TreasuryTransferModal
        clientId={clientId}
        isOpen={isTransferOpen}
        onClose={() => setIsTransferOpen(false)}
        onSuccess={() => {
          setIsTransferOpen(false);
          setStatusBanner({ type: 'success', text: 'Traslado de tesorería registrado correctamente.' });
        }}
      />
    </div>
  );
};
