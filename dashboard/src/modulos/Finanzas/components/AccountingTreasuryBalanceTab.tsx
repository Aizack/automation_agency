import React, { useEffect, useMemo, useState } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { exportMultiSheetExcel } from '../../../utils/exportUtils';
import { getClientTimeZone } from '../../../utils/dateTime';
import { TreasuryTransferModal } from '../modals/TreasuryTransferModal';
import { printBalanceSheetPdf } from '../utils/niifPdfExport';

interface AccountingTreasuryBalanceTabProps {
  clientId: string;
  onOpenFinancialStatements?: () => void;
}

const getLocalDateStr = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: getClientTimeZone() }).format(new Date());

const getCurrentYearNum = () => Number(getLocalDateStr().slice(0, 4)) || new Date().getFullYear();

type TreasurySubTab = 'balance' | 'reconcile' | 'transfers' | 'loans' | 'payables';

export const AccountingTreasuryBalanceTab: React.FC<AccountingTreasuryBalanceTabProps> = ({ clientId, onOpenFinancialStatements }) => {
  const [asOfDate, setAsOfDate] = useState(() => getLocalDateStr());
  const [subTab, setSubTab] = useState<TreasurySubTab>('balance');
  const [balanceSheet, setBalanceSheet] = useState<any>(null);
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [gateways, setGateways] = useState<any[]>([]);
  const [pendingGatewayLines, setPendingGatewayLines] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal Conciliación Pasarela 111505 -> Banco (Evento #10)
  const [showGatewayModal, setShowGatewayModal] = useState(false);
  const [gwDate, setGwDate] = useState(() => getLocalDateStr());
  const [gwBankId, setGwBankId] = useState('');
  const [gwName, setGwName] = useState('');
  const [gwGross, setGwGross] = useState('');
  const [gwNet, setGwNet] = useState('');
  const [gwCommission, setGwCommission] = useState('');
  const [gwRetefuente, setGwRetefuente] = useState('');
  const [gwReteica, setGwReteica] = useState('');
  const [gwRef, setGwRef] = useState('');
  const [selectedGwLineIds, setSelectedGwLineIds] = useState<string[]>([]);
  const [savingGw, setSavingGw] = useState(false);

  // Agregar nueva pasarela validada en BD
  const [showAddGatewayForm, setShowAddGatewayForm] = useState(false);
  const [newGwName, setNewGwName] = useState('');
  const [newGwType, setNewGwType] = useState('pasarela');
  const [newGwCommPct, setNewGwCommPct] = useState('');
  const [newGwRfPct, setNewGwRfPct] = useState('');
  const [addingGw, setAddingGw] = useState(false);
  const [addGwError, setAddGwError] = useState('');

  // Sub-vista Conciliación Bancaria
  const [recBankPuc, setRecBankPuc] = useState('1110');
  const [recYear, setRecYear] = useState(() => getCurrentYearNum());
  const [recMonth, setRecMonth] = useState<string>('');
  const [recFilter, setRecFilter] = useState<'all' | 'pending' | 'reconciled'>('all');
  const [recMovements, setRecMovements] = useState<any[]>([]);
  const [loadingRec, setLoadingRec] = useState(false);
  const [selectedRecIds, setSelectedRecIds] = useState<string[]>([]);
  const [savingRec, setSavingRec] = useState(false);

  // Sub-vista Consignaciones Caja -> Banco
  const [transfers, setTransfers] = useState<any[]>([]);
  const [loadingTransfers, setLoadingTransfers] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);

  // Sub-vista Préstamos Bancarios 2105
  const [loans, setLoans] = useState<any[]>([]);
  const [loanMovements, setLoanMovements] = useState<any[]>([]);
  const [loadingLoans, setLoadingLoans] = useState(false);
  const [payingLoan, setPayingLoan] = useState<any | null>(null);
  const [loanPayDate, setLoanPayDate] = useState(() => getLocalDateStr());
  const [loanPayPrincipal, setLoanPayPrincipal] = useState('');
  const [loanPayInterest, setLoanPayInterest] = useState('');
  const [loanPayBankId, setLoanPayBankId] = useState('');
  const [savingLoanPay, setSavingLoanPay] = useState(false);

  // Sub-vista Cuentas por Pagar (2205 / 2335)
  const [payablesMovements, setPayablesMovements] = useState<any[]>([]);
  const [pendingExpensesCxP, setPendingExpensesCxP] = useState<any[]>([]);
  const [pendingPoCxP, setPendingPoCxP] = useState<any[]>([]);
  const [pendingDsCxP, setPendingDsCxP] = useState<any[]>([]);
  const [loadingPayables, setLoadingPayables] = useState(false);

  // Modal Pago / Abono Cuentas por Pagar (CxP 2205 / 2335)
  const [payingCxP, setPayingCxP] = useState<{
    payable_type: 'expense' | 'purchase_order' | 'support_document' | 'manual';
    payable_id?: string | null;
    puc_code: string;
    amount: string;
    third_party_name: string;
    third_party_doc_type?: string;
    third_party_doc_number?: string;
    concept_label: string;
  } | null>(null);
  const [cxpPayDate, setCxpPayDate] = useState(() => getLocalDateStr());
  const [cxpPayMethod, setCxpPayMethod] = useState<'transferencia' | 'efectivo' | 'caja_menor'>('transferencia');
  const [cxpPayBankId, setCxpPayBankId] = useState('');
  const [cxpPayNotes, setCxpPayNotes] = useState('');
  const [savingCxpPay, setSavingCxpPay] = useState(false);

  const formatCOP = (val: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(val || 0);

  const loadData = async (dateOverride?: string) => {
    try {
      setLoading(true);
      const cutDate = dateOverride || asOfDate;
      const [bsRes, bankRes, gwRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/accounting/balance-sheet?asOfDate=${encodeURIComponent(cutDate)}`),
        fetch(`/api/clients/${clientId}/bank-accounts`),
        fetch(`/api/clients/${clientId}/accounting/gateways`),
      ]);
      const bsJson = await bsRes.json();
      const bankJson = await bankRes.json();
      const gwJson = await gwRes.json();
      if (bsJson.success) setBalanceSheet(bsJson);
      if (bankJson.success) {
        setBankAccounts(bankJson.accounts || []);
      }
      if (gwJson.success) {
        const list = gwJson.gateways || [];
        setGateways(list);
        setPendingGatewayLines(gwJson.pendingLines || []);
        if (list.length > 0 && !gwName) {
          setGwName(list[0].name);
        }
      }
    } catch (err: any) {
      alert(err?.message || 'Error cargando Balance General, cuentas bancarias y pasarelas.');
    } finally {
      setLoading(false);
    }
  };

  const loadReconciliation = async (pucOverride?: string) => {
    try {
      setLoadingRec(true);
      const puc = pucOverride || recBankPuc || '1110';
      const qs = new URLSearchParams({ pucCode: puc, year: String(recYear) });
      if (recMonth) qs.set('month', recMonth);
      const res = await fetch(`/api/clients/${clientId}/accounting/ledger?${qs.toString()}`);
      const json = await res.json();
      if (json.success) {
        setRecMovements(json.movements || []);
        setSelectedRecIds([]);
      } else {
        alert(json.error || 'No se pudieron consultar los movimientos bancarios.');
      }
    } catch (err: any) {
      alert(err?.message || 'Error de conexión consultando conciliación bancaria.');
    } finally {
      setLoadingRec(false);
    }
  };

  const loadTransfers = async () => {
    try {
      setLoadingTransfers(true);
      const res = await fetch(`/api/clients/${clientId}/treasury-transfers`);
      const json = await res.json();
      if (json.success) {
        setTransfers(json.transfers || []);
      } else {
        alert(json.error || 'No se pudieron consultar las consignaciones.');
      }
    } catch (err: any) {
      alert(err?.message || 'Error de conexión consultando consignaciones Caja→Banco.');
    } finally {
      setLoadingTransfers(false);
    }
  };

  const loadLoans = async () => {
    try {
      setLoadingLoans(true);
      const [finRes, ledRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/planning/financial-model`),
        fetch(`/api/clients/${clientId}/accounting/ledger?pucCode=2105&year=all`),
      ]);
      const finJson = await finRes.json();
      const ledJson = await ledRes.json();
      if (finJson.success) {
        setLoans(finJson.data?.loans?.list || []);
      } else {
        alert(finJson.error || 'No se pudieron consultar los préstamos bancarios.');
      }
      if (ledJson.success) {
        setLoanMovements(ledJson.movements || []);
      }
    } catch (err: any) {
      alert(err?.message || 'Error de conexión consultando préstamos bancarios (2105).');
    } finally {
      setLoadingLoans(false);
    }
  };

  const loadPayables = async () => {
    try {
      setLoadingPayables(true);
      const [p2205Res, p2335Res, expRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/accounting/ledger?pucCode=2205&year=all`),
        fetch(`/api/clients/${clientId}/accounting/ledger?pucCode=2335&year=all`),
        fetch(`/api/clients/${clientId}/fixed-expenses?pendingPayment=true&year=all&month=all`),
      ]);
      const p2205 = await p2205Res.json();
      const p2335 = await p2335Res.json();
      const expJson = await expRes.json();
      const merged = [
        ...(p2205.success ? p2205.movements || [] : []),
        ...(p2335.success ? p2335.movements || [] : []),
      ];
      setPayablesMovements(merged);
      if (expJson.success) {
        setPendingExpensesCxP(expJson.expenses || []);
        setPendingPoCxP(expJson.pendingPurchaseOrders || []);
        setPendingDsCxP(expJson.pendingSupportDocuments || []);
      }
    } catch (err: any) {
      alert(err?.message || 'Error cargando Cuentas por Pagar.');
    } finally {
      setLoadingPayables(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [clientId, asOfDate]);

  useEffect(() => {
    if (subTab === 'reconcile') loadReconciliation();
    if (subTab === 'transfers') loadTransfers();
    if (subTab === 'loans') loadLoans();
    if (subTab === 'payables') loadPayables();
  }, [subTab, clientId]);

  const openGatewayModal = () => {
    setGwDate(getLocalDateStr());
    setGwBankId('');
    if (gateways.length > 0 && !gwName) setGwName(gateways[0].name);
    setSelectedGwLineIds([]);
    setGwGross('');
    setGwNet('');
    setGwCommission('');
    setGwRetefuente('');
    setGwReteica('');
    setGwRef('');
    setShowAddGatewayForm(false);
    setAddGwError('');
    setShowGatewayModal(true);
  };

  const selectedLinesTotal = useMemo(() => {
    const idSet = new Set(selectedGwLineIds);
    return pendingGatewayLines
      .filter((l) => idSet.has(l.id))
      .reduce((sum, l) => sum + Number(l.debit || 0), 0);
  }, [selectedGwLineIds, pendingGatewayLines]);

  const toggleGwLine = (lineId: string) => {
    setSelectedGwLineIds((prev) => {
      const next = prev.includes(lineId) ? prev.filter((id) => id !== lineId) : [...prev, lineId];
      const nextSet = new Set(next);
      const nextTotal = pendingGatewayLines
        .filter((l) => nextSet.has(l.id))
        .reduce((sum, l) => sum + Number(l.debit || 0), 0);
      if (nextTotal > 0) {
        setGwGross(String(Math.round(nextTotal)));
      }
      return next;
    });
  };

  const handleCreateGateway = async () => {
    setAddGwError('');
    const trimmed = newGwName.trim();
    if (trimmed.length < 3) {
      setAddGwError('El nombre debe tener al menos 3 caracteres.');
      return;
    }
    try {
      setAddingGw(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/gateways`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          provider_type: newGwType,
          default_commission_pct: newGwCommPct === '' ? 0 : Number(newGwCommPct),
          default_retefuente_pct: newGwRfPct === '' ? 0 : Number(newGwRfPct),
        }),
      });
      const json = await res.json();
      if (json.success && json.gateway) {
        setGateways((prev) => [...prev, json.gateway]);
        setGwName(json.gateway.name);
        setNewGwName('');
        setNewGwCommPct('');
        setNewGwRfPct('');
        setShowAddGatewayForm(false);
      } else {
        setAddGwError(json.error || 'No se pudo crear la pasarela.');
      }
    } catch (err: any) {
      setAddGwError(err?.message || 'Error de conexión al registrar pasarela.');
    } finally {
      setAddingGw(false);
    }
  };

  const gwGrossNum = parseFloat(gwGross) || 0;
  const gwNetNum = parseFloat(gwNet) || 0;
  const gwCommNum = parseFloat(gwCommission) || 0;
  const gwRfNum = parseFloat(gwRetefuente) || 0;
  const gwRicaNum = parseFloat(gwReteica) || 0;
  const gwDifference = Math.round((gwGrossNum - (gwNetNum + gwCommNum + gwRfNum + gwRicaNum)) * 100) / 100;

  const handleSettleGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gwBankId) {
      alert('Selecciona la cuenta bancaria destino de la dispersión.');
      return;
    }
    const selectedGw = gateways.find((g) => g.name === gwName);
    const selectedLinePuc = pendingGatewayLines.find((l) => selectedGwLineIds.includes(l.id))?.puc_code;
    const resolvedGatewayPuc = selectedGw?.puc_code || selectedLinePuc || '111505';
    try {
      setSavingGw(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/gateway-settlements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settlement_date: gwDate,
          bank_account_id: gwBankId,
          gateway_name: gwName,
          gateway_puc_code: resolvedGatewayPuc,
          gross_amount: gwGrossNum,
          net_deposit: gwNetNum,
          commission_amount: gwCommNum,
          retefuente_amount: gwRfNum,
          reteica_amount: gwRicaNum,
          reference: gwRef.trim() || undefined,
          line_ids: selectedGwLineIds,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setShowGatewayModal(false);
        await loadData();
      } else {
        alert(json.error || 'Error al conciliar pasarela.');
      }
    } catch (err: any) {
      alert(err?.message || 'Error de conexión al conciliar pasarela.');
    } finally {
      setSavingGw(false);
    }
  };

  const handleBulkReconcile = async (markAsReconciled: boolean) => {
    if (selectedRecIds.length === 0) return;
    try {
      setSavingRec(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/reconcile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ line_ids: selectedRecIds, is_reconciled: markAsReconciled }),
      });
      const json = await res.json();
      if (json.success) {
        await loadReconciliation();
      } else {
        alert(json.error || 'Error actualizando conciliación.');
      }
    } catch (err: any) {
      alert(err?.message || 'Error de conexión actualizando conciliación.');
    } finally {
      setSavingRec(false);
    }
  };

  const handleAnnulTransfer = async (transferId: string) => {
    const reason = prompt('Motivo de anulación de la consignación (mínimo 5 caracteres):');
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) alert('Debes ingresar un motivo válido de al menos 5 caracteres.');
      return;
    }
    try {
      const res = await fetch(`/api/clients/${clientId}/treasury-transfers/${transferId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const json = await res.json();
      if (json.success) {
        await Promise.all([loadTransfers(), loadData()]);
      } else {
        alert(json.error || 'No se pudo anular la consignación.');
      }
    } catch (err: any) {
      alert(err?.message || 'Error de conexión anulando consignación.');
    }
  };

  const openLoanPaymentModal = (loan: any) => {
    setPayingLoan(loan);
    setLoanPayDate(getLocalDateStr());
    setLoanPayBankId(loan.bank_account_id || '');
    const monthlyFee = Number(loan.monthly_installment_amount || 0);
    const ratePct = Number(loan.monthly_interest_rate || 0) / 100;
    const estInterest = Math.round(Number(loan.loan_amount || 0) * ratePct);
    const estPrincipal = monthlyFee > estInterest ? Math.round(monthlyFee - estInterest) : Math.round(monthlyFee);
    setLoanPayPrincipal(estPrincipal > 0 ? String(estPrincipal) : '');
    setLoanPayInterest(estInterest > 0 ? String(estInterest) : '');
  };

  const handleSubmitLoanPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingLoan) return;
    try {
      setSavingLoanPay(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/loan-payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loan_id: payingLoan.id,
          principal_amount: parseFloat(loanPayPrincipal) || 0,
          interest_amount: parseFloat(loanPayInterest) || 0,
          bank_account_id: loanPayBankId || null,
          payment_date: loanPayDate,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setPayingLoan(null);
        await Promise.all([loadLoans(), loadData()]);
      } else {
        alert(json.error || 'No se pudo contabilizar el abono al préstamo.');
      }
    } catch (err: any) {
      alert(err?.message || 'Error de conexión contabilizando abono al préstamo.');
    } finally {
      setSavingLoanPay(false);
    }
  };

  const openCxpPaymentModal = (target: {
    payable_type: 'expense' | 'purchase_order' | 'support_document' | 'manual';
    payable_id?: string | null;
    puc_code: string;
    amount: number;
    third_party_name: string;
    third_party_doc_type?: string;
    third_party_doc_number?: string;
    concept_label: string;
  }) => {
    setPayingCxP({
      payable_type: target.payable_type,
      payable_id: target.payable_id || null,
      puc_code: target.puc_code || '233595',
      amount: target.amount > 0 ? String(Math.round(target.amount)) : '',
      third_party_name: target.third_party_name || 'Proveedor',
      third_party_doc_type: target.third_party_doc_type || 'NIT',
      third_party_doc_number: target.third_party_doc_number || '',
      concept_label: target.concept_label || target.third_party_name,
    });
    setCxpPayDate(getLocalDateStr());
    setCxpPayMethod('transferencia');
    setCxpPayBankId(bankAccounts[0]?.id || '');
    setCxpPayNotes('');
  };

  const handleSubmitCxpPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingCxP) return;
    const amtNum = parseFloat(payingCxP.amount) || 0;
    if (amtNum <= 0) {
      alert('El valor del pago CxP debe ser mayor a $0.');
      return;
    }
    try {
      setSavingCxpPay(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/payable-payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payable_type: payingCxP.payable_type,
          payable_id: payingCxP.payable_id || null,
          puc_code: payingCxP.puc_code,
          amount: amtNum,
          payment_method: cxpPayMethod,
          bank_account_id: cxpPayMethod === 'transferencia' ? (cxpPayBankId || null) : null,
          third_party_name: payingCxP.third_party_name,
          third_party_doc_type: payingCxP.third_party_doc_type || 'NIT',
          third_party_doc_number: payingCxP.third_party_doc_number || null,
          payment_date: cxpPayDate,
          notes: cxpPayNotes.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setPayingCxP(null);
        await Promise.all([loadPayables(), loadData()]);
      } else {
        alert(json.error || 'No se pudo contabilizar el pago CxP.');
      }
    } catch (err: any) {
      alert(err?.message || 'Error de conexión contabilizando pago CxP.');
    } finally {
      setSavingCxpPay(false);
    }
  };

  const handleExportBalance = () => {
    if (!balanceSheet) return;
    exportMultiSheetExcel(`balance_general_${balanceSheet.asOfDate}.xlsx`, [
      {
        name: 'Activos',
        headers: ['PUC', 'Cuenta', 'Saldo'],
        rows: (balanceSheet.assets || []).map((a: any) => [a.puc_code, a.account_name, a.balance]),
      },
      {
        name: 'Pasivos y Patrimonio',
        headers: ['Clase', 'PUC', 'Cuenta', 'Saldo'],
        rows: [
          ...(balanceSheet.liabilities || []).map((l: any) => ['Pasivo', l.puc_code, l.account_name, l.balance]),
          ...(balanceSheet.equity || []).map((eq: any) => ['Patrimonio', eq.puc_code, eq.account_name, eq.balance]),
          ['Patrimonio', '360505', 'Resultado del Ejercicio', balanceSheet.summary?.netProfitAccumulated || 0],
        ],
      },
    ]);
  };

  const filteredRecMovements = useMemo(() => {
    return recMovements.filter((m) => {
      if (recFilter === 'pending') return !m.is_reconciled;
      if (recFilter === 'reconciled') return Boolean(m.is_reconciled);
      return true;
    });
  }, [recMovements, recFilter]);

  const payablesByThirdParty = useMemo(() => {
    const map = new Map<string, { name: string; doc: string; puc: string; credits: number; debits: number; net: number }>();
    payablesMovements.forEach((m) => {
      const doc = String(m.third_party_doc_number || '').trim() || 'SIN-DOC';
      const name = String(m.third_party_name || 'Tercero sin identificar').trim();
      const key = `${doc}__${m.puc_code}`;
      const prev = map.get(key) || { name, doc, puc: m.puc_code, credits: 0, debits: 0, net: 0 };
      const cr = Number(m.credit || 0);
      const db = Number(m.debit || 0);
      prev.credits += cr;
      prev.debits += db;
      prev.net = Math.round((prev.credits - prev.debits) * 100) / 100;
      map.set(key, prev);
    });
    return Array.from(map.values()).filter((r) => Math.abs(r.net) > 1 || r.credits > 0);
  }, [payablesMovements]);

  if (loading) {
    return <div className="bg-white border border-[#E2DFD7] p-12 text-center text-xs font-mono text-[#76746E]">Calculando Balance General y Tesorería...</div>;
  }

  const s = balanceSheet?.summary || { totalAssets: 0, totalLiabilities: 0, totalEquity: 0, netProfitAccumulated: 0, accountingDifference: 0 };

  return (
    <div className="space-y-6">
      {/* Navegación interna de Tesorería */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2DFD7] pb-3">
        {[
          { id: 'balance', label: 'Balance & Pasarelas (1115)' },
          { id: 'reconcile', label: 'Conciliación Bancaria (1110)' },
          { id: 'transfers', label: 'Consignaciones Caja→Banco' },
          { id: 'loans', label: 'Préstamos Bancarios (2105)' },
          { id: 'payables', label: 'Cuentas por Pagar (2205 / 2335)' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id as TreasurySubTab)}
            className={`px-3 py-1.5 text-xs font-mono font-bold cursor-pointer border ${
              subTab === tab.id ? 'bg-[#161616] text-white border-[#161616]' : 'bg-[#FAF8F5] text-[#6B6862] border-[#E2DFD7] hover:border-[#161616]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SUB-VISTA 1: BALANCE GENERAL Y PASARELAS */}
      {subTab === 'balance' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E2DFD7] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
            <div className="flex items-center gap-2">
              <label className="text-[10px] uppercase text-[#76746E] font-bold">Fecha de Corte Balance NIIF:</label>
              <input
                type="date"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
                className="border border-[#E2DFD7] px-2.5 py-1 text-xs font-mono"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={handleExportBalance} className="px-2.5 py-1 bg-[#FAF8F5] border border-[#E2DFD7] hover:border-[#161616] text-[11px] font-bold cursor-pointer">
                ↓ Balance .XLSX
              </button>
              <button type="button" onClick={() => balanceSheet && printBalanceSheetPdf(balanceSheet)} className="px-2.5 py-1 bg-[#D9381E] text-white text-[11px] font-bold uppercase cursor-pointer border-0">
                🖨️ Balance PDF NIIF
              </button>
              {onOpenFinancialStatements && (
                <button type="button" onClick={onOpenFinancialStatements} className="px-2.5 py-1 bg-[#161616] text-white text-[11px] font-bold uppercase cursor-pointer border-0">
                  Ver Estados Financieros →
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E2DFD7] p-4">
              <span className="text-[10px] font-mono uppercase text-[#76746E] font-bold">Total Activos (Clase 1)</span>
              <p className="text-xl font-mono font-bold text-[#1E4620]">{formatCOP(s.totalAssets)}</p>
            </div>
            <div className="bg-white border border-[#E2DFD7] p-4">
              <span className="text-[10px] font-mono uppercase text-[#76746E] font-bold">Total Pasivos (Clase 2)</span>
              <p className="text-xl font-mono font-bold text-[#D9381E]">{formatCOP(s.totalLiabilities)}</p>
            </div>
            <div className="bg-white border border-[#E2DFD7] p-4">
              <span className="text-[10px] font-mono uppercase text-[#76746E] font-bold">Patrimonio + Utilidad</span>
              <p className="text-xl font-mono font-bold text-[#161616]">{formatCOP(s.totalEquity)}</p>
            </div>
            <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-4 flex flex-col justify-between">
              <span className="text-[10px] font-mono uppercase text-[#76746E] font-bold">Cuadre Contable (A - P - Pt)</span>
              <div className="flex items-center justify-between">
                <p className="text-sm font-mono font-bold text-[#137333]">{formatCOP(s.accountingDifference)}</p>
                <button type="button" onClick={handleExportBalance} className="text-[11px] font-mono underline cursor-pointer bg-transparent border-0">
                  ↓ .XLSX
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
                <h3 className="font-serif font-bold text-base text-[#161616]">Saldos Bancarios Reales (1110 / 1120)</h3>
                <button
                  type="button"
                  onClick={() => setShowTransferModal(true)}
                  className="px-2.5 py-1 bg-[#FAF8F5] border border-[#E2DFD7] hover:border-[#161616] text-[11px] font-mono font-bold cursor-pointer"
                >
                  + Consignar Caja→Banco
                </button>
              </div>
              {bankAccounts.length === 0 ? (
                <p className="text-xs font-mono text-[#76746E]">Sin cuentas registradas en Configuración → Bancos.</p>
              ) : (
                <div className="space-y-2">
                  {bankAccounts.map((b) => (
                    <div key={b.id} className="flex items-center justify-between bg-[#FAF8F5] p-3 border border-[#E2DFD7] text-xs font-mono">
                      <div>
                        <strong className="font-sans text-sm">{b.bank_name}</strong>
                        <span className="text-[#76746E] block">#{b.account_number} • PUC {b.puc_code || '111005'}</span>
                      </div>
                      <strong className="text-sm text-[#1E4620]">{formatCOP(Number(b.current_balance ?? b.initial_balance ?? 0))}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
                <div>
                  <h3 className="font-serif font-bold text-base text-[#161616]">Pasarelas por Conciliar (111505)</h3>
                  <p className="text-[11px] font-mono text-[#76746E]">
                    {pendingGatewayLines.length} movimientos pendientes • {gateways.length} pasarelas activas
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openGatewayModal}
                  className="px-3 py-1.5 bg-[#161616] text-white text-xs font-mono font-bold uppercase cursor-pointer"
                >
                  + Conciliar Dispersión
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-[#EFECE6] text-xs font-mono">
                {pendingGatewayLines.length === 0 ? (
                  <p className="text-[#76746E] italic py-4 text-center">No hay cobros pendientes por conciliar en 1115%.</p>
                ) : (
                  pendingGatewayLines.slice(0, 12).map((g: any) => (
                    <div key={g.id} className="py-2 flex justify-between items-center gap-2">
                      <div className="truncate">
                        <span className="font-bold">{g.entry_date}</span> • {g.entry_number} • {g.line_notes || g.description}
                      </div>
                      <span className="text-[#B45309] font-bold whitespace-nowrap">+{formatCOP(Number(g.debit || 0))}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E2DFD7] p-5 space-y-2">
              <h4 className="font-serif font-bold text-sm border-b border-[#E2DFD7] pb-2">Detalle Activos</h4>
              {(balanceSheet?.assets || []).map((a: any) => (
                <div key={a.puc_code} className="flex justify-between text-xs font-mono py-1 border-b border-[#FAF8F5]">
                  <span><strong>{a.puc_code}</strong> {a.account_name}</span>
                  <span>{formatCOP(a.balance)}</span>
                </div>
              ))}
            </div>
            <div className="bg-white border border-[#E2DFD7] p-5 space-y-2">
              <h4 className="font-serif font-bold text-sm border-b border-[#E2DFD7] pb-2">Detalle Pasivos & Patrimonio</h4>
              {(balanceSheet?.liabilities || []).map((l: any) => (
                <div key={l.puc_code} className="flex justify-between text-xs font-mono py-1 border-b border-[#FAF8F5]">
                  <span><strong>{l.puc_code}</strong> {l.account_name}</span>
                  <span className="text-[#D9381E]">{formatCOP(l.balance)}</span>
                </div>
              ))}
              {(balanceSheet?.equity || []).map((eq: any) => (
                <div key={eq.puc_code} className="flex justify-between text-xs font-mono py-1 border-b border-[#FAF8F5]">
                  <span><strong>{eq.puc_code}</strong> {eq.account_name}</span>
                  <span>{formatCOP(eq.balance)}</span>
                </div>
              ))}
              <div className="flex justify-between text-xs font-mono pt-2 font-bold">
                <span>Resultado Acumulado del Ejercicio</span>
                <span className="text-[#1E4620]">{formatCOP(s.netProfitAccumulated)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-VISTA 2: CONCILIACIÓN BANCARIA */}
      {subTab === 'reconcile' && (
        <div className="bg-white border border-[#E2DFD7] p-5 space-y-4">
          <div className="flex flex-wrap gap-3 items-end justify-between border-b border-[#E2DFD7] pb-3">
            <div className="flex flex-wrap gap-3 items-end">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Cuenta Bancaria / PUC</label>
                <select
                  value={recBankPuc}
                  onChange={(e) => {
                    setRecBankPuc(e.target.value);
                    loadReconciliation(e.target.value);
                  }}
                  className="bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-1.5 text-xs font-mono"
                >
                  <option value="1110">1110 - Todos los Bancos Corrientes</option>
                  <option value="1120">1120 - Cuentas de Ahorro / Digitales</option>
                  {bankAccounts.map((b) => (
                    <option key={b.id} value={b.puc_code || '111005'}>
                      {b.puc_code || '111005'} — {b.bank_name} ({b.account_number})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Año</label>
                <input
                  type="number"
                  value={recYear}
                  onChange={(e) => setRecYear(Number(e.target.value) || getCurrentYearNum())}
                  className="bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono w-20"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Mes</label>
                <select
                  value={recMonth}
                  onChange={(e) => setRecMonth(e.target.value)}
                  className="bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono"
                >
                  <option value="">Todo el año</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={String(m)}>{String(m).padStart(2, '0')}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Estado</label>
                <select
                  value={recFilter}
                  onChange={(e) => setRecFilter(e.target.value as any)}
                  className="bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono"
                >
                  <option value="all">Todas</option>
                  <option value="pending">Pendientes</option>
                  <option value="reconciled">Conciliadas</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => loadReconciliation()}
                className="px-3 py-1.5 bg-[#161616] text-white text-xs font-mono font-bold uppercase cursor-pointer"
              >
                Consultar
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={savingRec || selectedRecIds.length === 0}
                onClick={() => handleBulkReconcile(true)}
                className="px-3 py-1.5 bg-[#137333] text-white text-xs font-mono font-bold uppercase cursor-pointer disabled:opacity-40"
              >
                ✓ Conciliar ({selectedRecIds.length})
              </button>
              <button
                type="button"
                disabled={savingRec || selectedRecIds.length === 0}
                onClick={() => handleBulkReconcile(false)}
                className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] text-xs font-mono font-bold uppercase cursor-pointer disabled:opacity-40"
              >
                Marcar Pendiente
              </button>
            </div>
          </div>

          {loadingRec ? (
            <p className="text-xs font-mono text-[#76746E] py-8 text-center">Cargando movimientos bancarios...</p>
          ) : (
            <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
              <table className="w-full text-left text-xs font-mono border-collapse">
                <thead>
                  <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E] sticky top-0">
                    <th className="p-2 w-8">
                      <input
                        type="checkbox"
                        checked={filteredRecMovements.length > 0 && selectedRecIds.length === filteredRecMovements.length}
                        onChange={(e) => setSelectedRecIds(e.target.checked ? filteredRecMovements.map((m) => m.id) : [])}
                      />
                    </th>
                    <th className="p-2">Fecha</th>
                    <th className="p-2">Comprobante</th>
                    <th className="p-2">NIIF / Concepto</th>
                    <th className="p-2 text-right">Entrada (DB)</th>
                    <th className="p-2 text-right">Salida (CR)</th>
                    <th className="p-2 text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {filteredRecMovements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-[#76746E] italic">No hay movimientos bancarios en este filtro.</td>
                    </tr>
                  ) : (
                    filteredRecMovements.map((m) => (
                      <tr key={m.id} className="hover:bg-[#FAF8F5]">
                        <td className="p-2">
                          <input
                            type="checkbox"
                            checked={selectedRecIds.includes(m.id)}
                            onChange={(e) =>
                              setSelectedRecIds((prev) =>
                                e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                              )
                            }
                          />
                        </td>
                        <td className="p-2">{String(m.entry_date || '').slice(0, 10)}</td>
                        <td className="p-2 font-bold">{m.entry_number}</td>
                        <td className="p-2 font-sans">
                          <span className="font-mono text-[11px] font-bold">{m.puc_code}</span> • {m.line_notes || m.description}
                        </td>
                        <td className="p-2 text-right text-[#137333]">{Number(m.debit) > 0 ? formatCOP(Number(m.debit)) : '—'}</td>
                        <td className="p-2 text-right text-[#D9381E]">{Number(m.credit) > 0 ? formatCOP(Number(m.credit)) : '—'}</td>
                        <td className="p-2 text-center">
                          <span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${m.is_reconciled ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                            {m.is_reconciled ? 'Conciliada' : 'Pendiente'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-VISTA 3: CONSIGNACIONES CAJA -> BANCO */}
      {subTab === 'transfers' && (
        <div className="bg-white border border-[#E2DFD7] p-5 space-y-4">
          <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
            <div>
              <h3 className="font-serif font-bold text-base">Consignaciones Caja General (110505) → Banco (1110 / 1120)</h3>
              <p className="text-[11px] font-mono text-[#76746E]">Descuenta efectivo de caja sin contabilizarlo como gasto operativo.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowTransferModal(true)}
              className="px-3 py-1.5 bg-[#161616] text-white text-xs font-mono font-bold uppercase cursor-pointer"
            >
              + Nueva Consignación
            </button>
          </div>
          {loadingTransfers ? (
            <p className="text-xs font-mono text-[#76746E] py-8 text-center">Cargando consignaciones...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono border-collapse">
                <thead>
                  <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E]">
                    <th className="p-2">Fecha</th>
                    <th className="p-2">Banco Destino</th>
                    <th className="p-2">Cuenta NIIF Destino</th>
                    <th className="p-2">Referencia</th>
                    <th className="p-2">Registrado por</th>
                    <th className="p-2 text-right">Monto</th>
                    <th className="p-2 text-center">Estado</th>
                    <th className="p-2 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {transfers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-[#76746E] italic">No hay consignaciones registradas aún.</td>
                    </tr>
                  ) : (
                    transfers.map((t) => (
                      <tr key={t.id} className={t.status === 'annulled' ? 'opacity-50' : ''}>
                        <td className="p-2">{String(t.transfer_date || '').slice(0, 10)}</td>
                        <td className="p-2 font-sans font-bold">{t.bank_name || t.destination_label}</td>
                        <td className="p-2">{t.destination_puc_code || t.bank_puc_code}</td>
                        <td className="p-2">{t.reference || t.reference_number || '—'}</td>
                        <td className="p-2">{t.created_by || t.created_by_user_name || '—'}</td>
                        <td className="p-2 text-right font-bold text-[#1E4620]">{formatCOP(Number(t.amount || 0))}</td>
                        <td className="p-2 text-center">
                          <span className={`px-2 py-0.5 text-[10px] uppercase ${t.status === 'annulled' ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-800'}`}>
                            {t.status === 'annulled' ? 'Anulada' : 'Activa'}
                          </span>
                        </td>
                        <td className="p-2 text-right">
                          {t.status !== 'annulled' && (
                            <button
                              type="button"
                              onClick={() => handleAnnulTransfer(t.id)}
                              className="text-[11px] underline text-[#D9381E] bg-transparent border-0 cursor-pointer"
                            >
                              Anular
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-VISTA 4: PRÉSTAMOS BANCARIOS (2105) */}
      {subTab === 'loans' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2DFD7] p-5 space-y-4">
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
              <div>
                <h3 className="font-serif font-bold text-base">Obligaciones Financieras &amp; Créditos Bancarios (NIIF 2105)</h3>
                <p className="text-[11px] font-mono text-[#76746E]">Registra pagos de cuota separando Abono a Capital (2105) e Intereses (530520).</p>
              </div>
              <button
                type="button"
                onClick={loadLoans}
                className="px-3 py-1 bg-[#FAF8F5] border border-[#E2DFD7] text-xs font-mono cursor-pointer"
              >
                Actualizar
              </button>
            </div>
            {loadingLoans ? (
              <p className="text-xs font-mono text-[#76746E] py-6 text-center">Cargando créditos activos...</p>
            ) : loans.length === 0 ? (
              <p className="text-xs font-mono text-[#76746E] py-6 text-center">No hay créditos registrados en Planeación Financiera.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {loans.map((loan) => {
                  const paidCapital = loanMovements
                    .filter((m) =>
                      m.reference_doc_id
                        ? String(m.reference_doc_id) === String(loan.id)
                        : String(m.third_party_name || '').toLowerCase() === String(loan.bank_name || '').toLowerCase()
                    )
                    .reduce((sum, m) => {
                      const src = String(m.source_type || '');
                      if (src.includes('loan_payment_reversal')) {
                        return sum - Number(m.credit || 0);
                      }
                      if (!src || src === 'loan_payment') {
                        return sum + Number(m.debit || 0);
                      }
                      return sum;
                    }, 0);
                  const balanceEst = Math.max(0, Number(loan.loan_amount || 0) - Math.max(0, paidCapital));

                  return (
                    <div key={loan.id} className="bg-[#FAF8F5] border border-[#E2DFD7] p-4 space-y-2 text-xs font-mono">
                      <div className="flex justify-between items-start">
                        <div>
                          <strong className="font-sans text-sm text-[#161616]">{loan.bank_name}</strong>
                          <span className="block text-[11px] text-[#76746E]">
                            NIIF {loan.puc_code || '210510'} • Plazo {loan.term_months} meses • Tasa {loan.monthly_interest_rate}% mes
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openLoanPaymentModal(loan)}
                          className="px-3 py-1.5 bg-[#161616] text-white text-[11px] font-bold uppercase cursor-pointer"
                        >
                          Registrar Pago Cuota
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E2DFD7]">
                        <div>
                          <span className="text-[10px] text-[#76746E] block">Monto Inicial</span>
                          <strong>{formatCOP(Number(loan.loan_amount || 0))}</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#76746E] block">Cuota Pactada</span>
                          <strong>{formatCOP(Number(loan.monthly_installment_amount || 0))}</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#76746E] block">Saldo Capital Est.</span>
                          <strong className="text-[#D9381E]">{formatCOP(balanceEst)}</strong>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
            <h4 className="font-serif font-bold text-sm border-b border-[#E2DFD7] pb-2">
              Documentos Soporte Pendientes de Pago — NIIF 2335 ({pendingDsCxP.length})
            </h4>
            {pendingDsCxP.length === 0 ? (
              <p className="text-xs font-mono text-[#76746E]">No hay Documentos Soporte marcados "Por Pagar" con saldo pendiente.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E]">
                      <th className="p-2">Fecha</th>
                      <th className="p-2">N° DS / Concepto</th>
                      <th className="p-2">Proveedor</th>
                      <th className="p-2">Cód. NIIF</th>
                      <th className="p-2 text-right">Saldo por Pagar</th>
                      <th className="p-2 text-center">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {pendingDsCxP.map((ds) => {
                      const remainingDs = Number(ds.remaining_payable ?? 0);
                      const paidDs = Number(ds.paid_amount || 0);
                      const dsPuc = String(ds.puc_code || '');
                      const mappedPuc = dsPuc.startsWith('5110')
                        ? '233525'
                        : dsPuc.startsWith('5120')
                          ? '233540'
                          : dsPuc.startsWith('5135')
                            ? '233550'
                            : '233595';
                      return (
                        <tr key={ds.id}>
                          <td className="p-2">{ds.issue_date || '—'}</td>
                          <td className="p-2 font-bold">{ds.document_number} • <span className="font-normal font-sans">{ds.concept}</span></td>
                          <td className="p-2 font-sans">{ds.provider_name} ({ds.provider_doc_number})</td>
                          <td className="p-2">{ds.puc_code || '511030'} → {mappedPuc}</td>
                          <td className="p-2 text-right font-bold text-[#D9381E]">
                            {formatCOP(remainingDs)}
                            {paidDs > 0 && (
                              <span className="block text-[9px] font-normal text-[#137333]">
                                Abonado: {formatCOP(paidDs)} / {formatCOP(Number(ds.net_payable || 0))}
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                openCxpPaymentModal({
                                  payable_type: 'support_document',
                                  payable_id: ds.id,
                                  puc_code: mappedPuc,
                                  amount: remainingDs,
                                  third_party_name: ds.provider_name || 'Proveedor',
                                  third_party_doc_type: ds.provider_doc_type || 'CC',
                                  third_party_doc_number: ds.provider_doc_number || '',
                                  concept_label: `DS ${ds.document_number} - ${ds.concept}`,
                                })
                              }
                              className="px-2 py-1 bg-[#161616] text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
                            >
                              Registrar Pago
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-VISTA 5: CUENTAS POR PAGAR (2205 / 2335) */}
      {subTab === 'payables' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
            <h3 className="font-serif font-bold text-base border-b border-[#E2DFD7] pb-2">
              Cartera de Proveedores y Acreedores en Contabilidad (NIIF 2205 / 2335)
            </h3>
            {loadingPayables ? (
              <p className="text-xs font-mono text-[#76746E] py-6 text-center">Consultando cuentas por pagar...</p>
            ) : payablesByThirdParty.length === 0 ? (
              <p className="text-xs font-mono text-[#76746E] py-4 text-center">Sin movimientos de cuentas por pagar en el año seleccionado.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E]">
                      <th className="p-2">Cód. NIIF</th>
                      <th className="p-2">Tercero</th>
                      <th className="p-2">NIT / CC</th>
                      <th className="p-2 text-right">Causado (CR)</th>
                      <th className="p-2 text-right">Pagado (DB)</th>
                      <th className="p-2 text-right">Saldo Pendiente</th>
                      <th className="p-2 text-center">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {payablesByThirdParty.map((row, idx) => (
                      <tr key={`${row.doc}_${row.puc}_${idx}`}>
                        <td className="p-2 font-bold">{row.puc}</td>
                        <td className="p-2 font-sans">{row.name}</td>
                        <td className="p-2">{row.doc}</td>
                        <td className="p-2 text-right">{formatCOP(row.credits)}</td>
                        <td className="p-2 text-right text-[#137333]">{formatCOP(row.debits)}</td>
                        <td className={`p-2 text-right font-bold ${row.net > 0 ? 'text-[#D9381E]' : 'text-[#137333]'}`}>
                          {formatCOP(row.net)}
                        </td>
                        <td className="p-2 text-center">
                          {row.net > 1 ? (
                            <button
                              type="button"
                              onClick={() =>
                                openCxpPaymentModal({
                                  payable_type: 'manual',
                                  puc_code: row.puc,
                                  amount: row.net,
                                  third_party_name: row.name,
                                  third_party_doc_number: row.doc === 'SIN-DOC' ? '' : row.doc,
                                  concept_label: `Saldo ${row.puc} - ${row.name}`,
                                })
                              }
                              className="px-2 py-1 bg-[#161616] text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
                            >
                              Pagar / Abonar
                            </button>
                          ) : (
                            <span className="text-[10px] text-[#137333] font-bold">Saldado</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
            <h4 className="font-serif font-bold text-sm border-b border-[#E2DFD7] pb-2">
              Gastos y Facturas Marcadas "Por Pagar" — NIIF 2335 ({pendingExpensesCxP.length})
            </h4>
            {pendingExpensesCxP.length === 0 ? (
              <p className="text-xs font-mono text-[#76746E]">No hay gastos operativos pendientes de pago.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E]">
                      <th className="p-2">Fecha</th>
                      <th className="p-2">Concepto</th>
                      <th className="p-2">Proveedor / Tercero</th>
                      <th className="p-2">Cód. NIIF</th>
                      <th className="p-2 text-right">Neto por Pagar</th>
                      <th className="p-2 text-center">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {pendingExpensesCxP.map((exp) => {
                      const netOriginal = Number(exp.net_paid ?? exp.amount ?? 0);
                      const paidPrev = Number(exp.paid_amount || 0);
                      const remainingCxP = Number(
                        exp.remaining_payable ?? Math.max(0, Math.round((netOriginal - paidPrev) * 100) / 100)
                      );
                      const expPuc = String(exp.puc_code || '');
                      const mappedCxPPuc = expPuc.startsWith('5120')
                        ? '233540'
                        : expPuc.startsWith('5110')
                        ? '233525'
                        : expPuc.startsWith('5135')
                        ? '233550'
                        : '233595';
                      return (
                        <tr key={exp.id}>
                          <td className="p-2">{String(exp.effective_date || exp.expense_date || '').slice(0, 10)}</td>
                          <td className="p-2 font-sans">{exp.concept}</td>
                          <td className="p-2">{exp.supplier_name || exp.third_party_name || '—'}</td>
                          <td className="p-2">{exp.puc_code || '—'} → {mappedCxPPuc}</td>
                          <td className="p-2 text-right font-bold text-[#D9381E]">
                            {formatCOP(remainingCxP)}
                            {paidPrev > 0 && (
                              <span className="block text-[9px] font-normal text-[#137333]">
                                Abonado: {formatCOP(paidPrev)} / {formatCOP(netOriginal)}
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                openCxpPaymentModal({
                                  payable_type: 'expense',
                                  payable_id: exp.id,
                                  puc_code: mappedCxPPuc,
                                  amount: remainingCxP,
                                  third_party_name: exp.supplier_name || exp.third_party_name || 'Proveedor',
                                  third_party_doc_type: exp.third_party_doc_type || 'NIT',
                                  third_party_doc_number: exp.supplier_document || exp.third_party_doc_number || '',
                                  concept_label: exp.concept,
                                })
                              }
                              className="px-2 py-1 bg-[#D9381E] text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
                            >
                              Registrar Pago
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
            <h4 className="font-serif font-bold text-sm border-b border-[#E2DFD7] pb-2">
              Órdenes de Compra Pendientes de Pago — NIIF 2205 ({pendingPoCxP.length})
            </h4>
            {pendingPoCxP.length === 0 ? (
              <p className="text-xs font-mono text-[#76746E]">No hay órdenes de compra recibidas pendientes de pago.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E]">
                      <th className="p-2">Fecha Recibo</th>
                      <th className="p-2">Orden / Factura</th>
                      <th className="p-2">Proveedor</th>
                      <th className="p-2">Vence</th>
                      <th className="p-2 text-right">Neto por Pagar</th>
                      <th className="p-2 text-center">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {pendingPoCxP.map((po) => {
                      const netPoOriginal = Number(po.net_payable ?? po.total_amount ?? 0);
                      const paidPoPrev = Number(po.paid_amount || 0);
                      const remainingPo = Number(
                        po.remaining_payable ?? Math.max(0, Math.round((netPoOriginal - paidPoPrev) * 100) / 100)
                      );
                      return (
                        <tr key={po.id}>
                          <td className="p-2">{String(po.received_date || '').slice(0, 10) || '—'}</td>
                          <td className="p-2 font-bold">
                            {po.order_number}
                            {po.supplier_invoice_number ? ` • ${po.supplier_invoice_number}` : ''}
                          </td>
                          <td className="p-2 font-sans">{po.supplier_name || 'Proveedor'}</td>
                          <td className="p-2">{po.due_date || '—'}</td>
                          <td className="p-2 text-right font-bold text-[#D9381E]">
                            {formatCOP(remainingPo)}
                            {paidPoPrev > 0 && (
                              <span className="block text-[9px] font-normal text-[#137333]">
                                Abonado: {formatCOP(paidPoPrev)} / {formatCOP(netPoOriginal)}
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                openCxpPaymentModal({
                                  payable_type: 'purchase_order',
                                  payable_id: po.id,
                                  puc_code: '220505',
                                  amount: remainingPo,
                                  third_party_name: po.supplier_name || 'Proveedor',
                                  third_party_doc_type: po.supplier_doc_type || 'NIT',
                                  third_party_doc_number: po.supplier_document || '',
                                  concept_label: `OC ${po.order_number}${po.supplier_invoice_number ? ` (${po.supplier_invoice_number})` : ''}`,
                                })
                              }
                              className="px-2 py-1 bg-[#161616] text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
                            >
                              Registrar Pago
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
            <h4 className="font-serif font-bold text-sm border-b border-[#E2DFD7] pb-2">
              Documentos Soporte Pendientes de Pago — NIIF 2335 ({pendingDsCxP.length})
            </h4>
            {pendingDsCxP.length === 0 ? (
              <p className="text-xs font-mono text-[#76746E]">No hay Documentos Soporte marcados "Por Pagar" con saldo pendiente.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E]">
                      <th className="p-2">Fecha</th>
                      <th className="p-2">N° DS / Concepto</th>
                      <th className="p-2">Proveedor</th>
                      <th className="p-2">Cód. NIIF</th>
                      <th className="p-2 text-right">Saldo por Pagar</th>
                      <th className="p-2 text-center">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {pendingDsCxP.map((ds) => {
                      const remainingDs = Number(ds.remaining_payable ?? 0);
                      const paidDs = Number(ds.paid_amount || 0);
                      const dsPuc = String(ds.puc_code || '');
                      const mappedPuc = dsPuc.startsWith('5110')
                        ? '233525'
                        : dsPuc.startsWith('5120')
                          ? '233540'
                          : dsPuc.startsWith('5135')
                            ? '233550'
                            : '233595';
                      return (
                        <tr key={ds.id}>
                          <td className="p-2">{ds.issue_date || '—'}</td>
                          <td className="p-2 font-bold">{ds.document_number} • <span className="font-normal font-sans">{ds.concept}</span></td>
                          <td className="p-2 font-sans">{ds.provider_name} ({ds.provider_doc_number})</td>
                          <td className="p-2">{ds.puc_code || '511030'} → {mappedPuc}</td>
                          <td className="p-2 text-right font-bold text-[#D9381E]">
                            {formatCOP(remainingDs)}
                            {paidDs > 0 && (
                              <span className="block text-[9px] font-normal text-[#137333]">
                                Abonado: {formatCOP(paidDs)} / {formatCOP(Number(ds.net_payable || 0))}
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                openCxpPaymentModal({
                                  payable_type: 'support_document',
                                  payable_id: ds.id,
                                  puc_code: mappedPuc,
                                  amount: remainingDs,
                                  third_party_name: ds.provider_name || 'Proveedor',
                                  third_party_doc_type: ds.provider_doc_type || 'CC',
                                  third_party_doc_number: ds.provider_doc_number || '',
                                  concept_label: `DS ${ds.document_number} - ${ds.concept}`,
                                })
                              }
                              className="px-2 py-1 bg-[#161616] text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
                            >
                              Registrar Pago
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL CONCILIACIÓN PASARELA EVENTO #10 */}
      {showGatewayModal && (
        <div className="fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center p-4">
          <form onSubmit={handleSettleGateway} className="bg-[#FAF8F3] border border-[#161616] p-6 w-full max-w-2xl space-y-3 text-xs max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2">
              <h4 className="font-serif font-bold text-base">Conciliar Dispersión Pasarela (Evento #10)</h4>
              <button type="button" onClick={() => setShowGatewayModal(false)} className="cursor-pointer bg-transparent border-0">✕</button>
            </div>
            <p className="text-[11px] text-[#76746E]">
              Descarga fondos en tránsito (111505) hacia el banco destino separando comisión bancaria (530515) y retenciones practicadas (1355).
            </p>

            {bankAccounts.length === 0 && (
              <div className="bg-amber-50 border border-amber-300 text-amber-900 p-3 text-[11px] font-mono">
                No tienes cuentas bancarias configuradas. Ve a <strong>Configuración → Bancos / Tesorería</strong> para crear tu cuenta bancaria antes de conciliar.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Cuenta Bancaria Destino *</label>
                <select value={gwBankId} onChange={(e) => setGwBankId(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono" required>
                  <option value="">— Selecciona cuenta bancaria destino —</option>
                  {bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bank_name} ****{String(b.account_number || '').slice(-4)} (NIIF {b.puc_code || '111005'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Fecha de Dispersión *</label>
                <input type="date" value={gwDate} onChange={(e) => setGwDate(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono" required />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-[10px] font-mono uppercase text-[#76746E]">Pasarela / Datáfono *</label>
                <button
                  type="button"
                  onClick={() => { setShowAddGatewayForm((p) => !p); setAddGwError(''); }}
                  className="text-[11px] font-mono font-bold underline text-[#D9381E] bg-transparent border-0 cursor-pointer"
                >
                  {showAddGatewayForm ? 'Cancelar nueva pasarela' : '+ Agregar pasarela'}
                </button>
              </div>
              <select value={gwName} onChange={(e) => setGwName(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono" required>
                <option value="">— Selecciona pasarela —</option>
                {gateways.map((gw) => (
                  <option key={gw.id} value={gw.name}>
                    {gw.name} ({gw.provider_type})
                  </option>
                ))}
              </select>

              {showAddGatewayForm && (
                <div className="mt-2 bg-white border border-[#161616] p-3 space-y-2">
                  <p className="text-[10px] font-mono uppercase text-[#76746E] font-bold">Registrar Nueva Pasarela / Datáfono</p>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={newGwName}
                      onChange={(e) => setNewGwName(e.target.value)}
                      placeholder="Nombre (ej: Credibanco Móvil)"
                      className="sm:col-span-2 bg-[#FAF8F5] border border-[#E2DFD7] p-1.5"
                    />
                    <select value={newGwType} onChange={(e) => setNewGwType(e.target.value)} className="bg-[#FAF8F5] border border-[#E2DFD7] p-1.5 font-mono">
                      <option value="pasarela">Pasarela Web</option>
                      <option value="datafono">Datáfono</option>
                      <option value="bnpl">Crédito BNPL</option>
                      <option value="qr">QR / Billetera</option>
                    </select>
                    <input
                      type="number"
                      step="any"
                      value={newGwCommPct}
                      onChange={(e) => setNewGwCommPct(e.target.value)}
                      placeholder="% Comisión"
                      className="bg-[#FAF8F5] border border-[#E2DFD7] p-1.5 font-mono"
                    />
                  </div>
                  {addGwError && <p className="text-[11px] font-mono text-[#D9381E] font-bold">{addGwError}</p>}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={addingGw}
                      onClick={handleCreateGateway}
                      className="px-3 py-1 bg-[#161616] text-white font-mono font-bold uppercase cursor-pointer disabled:opacity-50"
                    >
                      {addingGw ? 'Validando...' : 'Guardar Pasarela'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {pendingGatewayLines.length > 0 && (
              <div className="bg-white border border-[#E2DFD7] p-3 space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] font-mono uppercase text-[#76746E] font-bold">
                    Movimientos pendientes en 1115% ({selectedGwLineIds.length} seleccionados: {formatCOP(selectedLinesTotal)})
                  </label>
                  {selectedLinesTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => setGwGross(String(Math.round(selectedLinesTotal)))}
                      className="text-[10px] font-mono underline bg-transparent border-0 cursor-pointer text-[#161616]"
                    >
                      Usar suma como Bruto
                    </button>
                  )}
                </div>
                <div className="max-h-32 overflow-y-auto divide-y divide-[#EFECE6]">
                  {pendingGatewayLines.map((line) => (
                    <label key={line.id} className="flex items-center justify-between py-1.5 px-1 text-[11px] font-mono cursor-pointer hover:bg-[#FAF8F5]">
                      <span className="flex items-center gap-2 truncate pr-2">
                        <input
                          type="checkbox"
                          checked={selectedGwLineIds.includes(line.id)}
                          onChange={() => toggleGwLine(line.id)}
                        />
                        <span>{line.entry_date}</span>
                        <span className="text-[#76746E] truncate">{line.entry_number} • {line.line_notes || line.description}</span>
                      </span>
                      <strong className="whitespace-nowrap">{formatCOP(Number(line.debit || 0))}</strong>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Valor Bruto Vendido (111505) *</label>
                <input
                  type="number"
                  step="any"
                  value={gwGross}
                  onChange={(e) => setGwGross(e.target.value)}
                  placeholder="Ej: 150000"
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Valor Neto Consignado en Banco *</label>
                <input
                  type="number"
                  step="any"
                  value={gwNet}
                  onChange={(e) => setGwNet(e.target.value)}
                  placeholder="Ej: 143265"
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Comisión Pasarela (530515)</label>
                <input
                  type="number"
                  step="any"
                  value={gwCommission}
                  onChange={(e) => setGwCommission(e.target.value)}
                  placeholder="Ej: 4485"
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Retefuente / Renta (135515)</label>
                <input
                  type="number"
                  step="any"
                  value={gwRetefuente}
                  onChange={(e) => setGwRetefuente(e.target.value)}
                  placeholder="Ej: 2250"
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">ReteICA (135518)</label>
                <input
                  type="number"
                  step="any"
                  value={gwReteica}
                  onChange={(e) => setGwReteica(e.target.value)}
                  placeholder="Ej: 0"
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Referencia Extracto Bancario</label>
              <input
                type="text"
                value={gwRef}
                onChange={(e) => setGwRef(e.target.value)}
                placeholder="Ej: DISP-BOLD-20261217"
                className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
              />
            </div>

            <div className="flex justify-between items-center bg-white p-2.5 border border-[#E2DFD7] font-mono text-[11px]">
              <span>Diferencia (Bruto - Neto - Com. - Ret.):</span>
              <strong className={Math.abs(gwDifference) <= 10 && gwGrossNum > 0 ? 'text-[#137333]' : 'text-[#D9381E]'}>
                {formatCOP(gwDifference)} {Math.abs(gwDifference) <= 10 && gwGrossNum > 0 ? '✓ Cuadrado' : '(máx ±$10)'}
              </strong>
            </div>

            <button type="submit" disabled={savingGw || !gwBankId} className="w-full py-2.5 bg-[#161616] text-white font-mono font-bold uppercase cursor-pointer disabled:opacity-50">
              {savingGw ? 'Contabilizando...' : 'Contabilizar Dispersión'}
            </button>
          </form>
        </div>
      )}

      {/* MODAL PAGO CUOTA PRÉSTAMO (EVENTO #12) */}
      {payingLoan && (
        <div className="fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center p-4">
          <form onSubmit={handleSubmitLoanPayment} className="bg-[#FAF8F3] border border-[#161616] p-6 w-full max-w-md space-y-3 text-xs">
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2">
              <h4 className="font-serif font-bold text-base">Pago Cuota: {payingLoan.bank_name}</h4>
              <button type="button" onClick={() => setPayingLoan(null)} className="cursor-pointer bg-transparent border-0">✕</button>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Fecha del Pago</label>
              <input type="date" value={loanPayDate} onChange={(e) => setLoanPayDate(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono" required />
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Cuenta Bancaria Salida *</label>
              <select value={loanPayBankId} onChange={(e) => setLoanPayBankId(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono" required>
                <option value="">— Selecciona cuenta bancaria —</option>
                {bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bank_name} ****{String(b.account_number || '').slice(-4)}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Abono a Capital (2105)</label>
                <input
                  type="number"
                  step="any"
                  value={loanPayPrincipal}
                  onChange={(e) => setLoanPayPrincipal(e.target.value)}
                  placeholder="Ej: 450000"
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Intereses (530520)</label>
                <input
                  type="number"
                  step="any"
                  value={loanPayInterest}
                  onChange={(e) => setLoanPayInterest(e.target.value)}
                  placeholder="Ej: 95000"
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                />
              </div>
            </div>
            <div className="bg-white border border-[#E2DFD7] p-2.5 flex justify-between font-mono">
              <span>Total Débito Banco:</span>
              <strong className="text-[#D9381E]">{formatCOP((parseFloat(loanPayPrincipal) || 0) + (parseFloat(loanPayInterest) || 0))}</strong>
            </div>
            <button type="submit" disabled={savingLoanPay} className="w-full py-2.5 bg-[#161616] text-white font-mono font-bold uppercase cursor-pointer disabled:opacity-50">
              {savingLoanPay ? 'Contabilizando...' : 'Contabilizar Pago Cuota'}
            </button>
          </form>
        </div>
      )}

      {/* MODAL PAGO / ABONO CUENTA POR PAGAR (2205 / 2335) */}
      {payingCxP && (
        <div className="fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center p-4">
          <form onSubmit={handleSubmitCxpPayment} className="bg-[#FAF8F3] border border-[#161616] p-6 w-full max-w-md space-y-3 text-xs">
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2">
              <h4 className="font-serif font-bold text-base">Pago CxP ({payingCxP.puc_code})</h4>
              <button type="button" onClick={() => setPayingCxP(null)} className="cursor-pointer bg-transparent border-0">✕</button>
            </div>
            <p className="text-[11px] font-mono text-[#76746E]">
              <strong>{payingCxP.concept_label}</strong> • {payingCxP.third_party_name}
              {payingCxP.third_party_doc_number ? ` (${payingCxP.third_party_doc_number})` : ''}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Fecha de Pago *</label>
                <input
                  type="date"
                  value={cxpPayDate}
                  onChange={(e) => setCxpPayDate(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Valor a Pagar (COP) *</label>
                <input
                  type="number"
                  step="any"
                  min={0.01}
                  value={payingCxP.amount}
                  onChange={(e) => setPayingCxP({ ...payingCxP, amount: e.target.value })}
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono font-bold text-[#D9381E]"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Medio de Salida *</label>
              <select
                value={cxpPayMethod}
                onChange={(e) => setCxpPayMethod(e.target.value as 'transferencia' | 'efectivo' | 'caja_menor')}
                className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
              >
                <option value="transferencia">🏦 Transferencia Bancaria (1110)</option>
                <option value="efectivo">💵 Efectivo Caja General (110505)</option>
                <option value="caja_menor">🧾 Caja Menor (110510)</option>
              </select>
            </div>
            {cxpPayMethod === 'transferencia' && (
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Cuenta Bancaria Salida</label>
                <select
                  value={cxpPayBankId}
                  onChange={(e) => setCxpPayBankId(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                >
                  <option value="">Cuenta bancaria principal (111005)</option>
                  {bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bank_name} ****{String(b.account_number || '').slice(-4)} (NIIF {b.puc_code || '111005'})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Referencia / Nota de Egreso</label>
              <input
                type="text"
                value={cxpPayNotes}
                onChange={(e) => setCxpPayNotes(e.target.value)}
                placeholder="Ej: Transf. Bancolombia Ref 9941"
                className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
              />
            </div>
            <button type="submit" disabled={savingCxpPay} className="w-full py-2.5 bg-[#161616] text-white font-mono font-bold uppercase cursor-pointer disabled:opacity-50">
              {savingCxpPay ? 'Contabilizando Pago...' : 'Contabilizar Egreso CxP'}
            </button>
          </form>
        </div>
      )}

      {/* MODAL CONSIGNACIÓN CAJA -> BANCO */}
      <TreasuryTransferModal
        clientId={clientId}
        isOpen={showTransferModal}
        onClose={() => setShowTransferModal(false)}
        onSuccess={() => {
          loadData();
          if (subTab === 'transfers') loadTransfers();
        }}
      />
    </div>
  );
};
