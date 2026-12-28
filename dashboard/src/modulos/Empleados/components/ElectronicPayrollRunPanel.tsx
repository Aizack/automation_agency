import React, { useEffect, useState } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { getClientTimeZone } from '../../../utils/dateTime';
import { exportDataToExcel } from '../../../utils/exportUtils';

interface ElectronicPayrollRunPanelProps {
  clientId: string;
}

export const ElectronicPayrollRunPanel: React.FC<ElectronicPayrollRunPanelProps> = ({ clientId }) => {
  const [period, setPeriod] = useState<string>(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: getClientTimeZone() }).format(new Date()).slice(0, 7)
  );
  const [runs, setRuns] = useState<any[]>([]);
  const [issuerInfo, setIssuerInfo] = useState<any>(null);
  const [quota, setQuota] = useState<{ used: number; limit: number; remaining: number; fiscalMode: string; dianStatus: string; expiresAt: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'preliquidate' | 'close' | 'transmit' | 'pay' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bankAccounts, setBankAccounts] = useState<Array<{ id: string; bank_name: string; account_number: string; puc_code?: string }>>([]);
  const [showPayModal, setShowPayModal] = useState(false);
  const [payMethod, setPayMethod] = useState<'transferencia' | 'efectivo'>('transferencia');
  const [payBankId, setPayBankId] = useState('');
  const [payDate, setPayDate] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: getClientTimeZone() }).format(new Date()));
  const [payIncludePila, setPayIncludePila] = useState(false);
  const [payRef, setPayRef] = useState('');

  const loadRuns = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/payroll/runs`);
      const json = await res.json();
      if (json.success) {
        setRuns(json.runs || []);
        setIssuerInfo(json.issuerInfo || null);
        setQuota(json.quota || null);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error consultando corridas de nómina.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRuns();
    fetch(`/api/clients/${clientId}/bank-accounts`)
      .then((r) => r.json())
      .then((j) => {
        if (j.success && Array.isArray(j.accounts)) {
          setBankAccounts(j.accounts);
          if (j.accounts[0]?.id) setPayBankId(j.accounts[0].id);
        }
      })
      .catch(() => {});
  }, [clientId]);

  const activeRun = runs.find((r) => r.period_month_year === period) || runs[0] || null;
  const activeRunMatchesPeriod = runs.find((r) => r.period_month_year === period) || null;

  const formatCOP = (val: number | string) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(Number(val) || 0);

  const handlePreliquidate = async () => {
    try {
      setBusyAction('preliquidate');
      setErrorMsg(null);
      setStatusMsg(null);
      const res = await fetch(`/api/clients/${clientId}/payroll/runs/preliquidate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period_month_year: period }),
      });
      const json = await res.json();
      if (!json.success) {
        setErrorMsg(json.error || 'No se pudo pre-liquidar la nómina.');
      } else {
        setStatusMsg(`Pre-liquidación ${period} generada (${json.run?.total_employees || 0} colaboradores bajo NIT ${json.group?.issuerTaxId}).`);
        await loadRuns();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error de red pre-liquidando.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCloseAndPost = async (runId: string) => {
    if (!confirm('¿Cerrar nómina del período y generar el asiento contable en NIIF 5105 / 2505 / 2370 / 2610?')) return;
    try {
      setBusyAction('close');
      setErrorMsg(null);
      setStatusMsg(null);
      const res = await fetch(`/api/clients/${clientId}/payroll/runs/${runId}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json();
      if (!json.success) {
        setErrorMsg(json.error || 'Error cerrando y contabilizando nómina.');
      } else {
        if (json.accounting_error) {
          setErrorMsg(json.accounting_error);
        }
        setStatusMsg(
          json.accountingEntry?.entry_number
            ? `Nómina cerrada y contabilizada con Comprobante ${json.accountingEntry.entry_number}. Lista para pago bancario y transmisión CUNE.`
            : 'Nómina cerrada correctamente. Verifica el asiento contable en Contabilidad.'
        );
        await loadRuns();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error de conexión cerrando nómina.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePayPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shownRun) return;
    try {
      setBusyAction('pay');
      setErrorMsg(null);
      setStatusMsg(null);
      const res = await fetch(`/api/clients/${clientId}/payroll/runs/${shownRun.id}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payment_method: payMethod,
          bank_account_id: payMethod === 'transferencia' ? payBankId || null : null,
          payment_date: payDate,
          include_social_security: payIncludePila,
          reference: payRef.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setErrorMsg(json.error || 'No se pudo registrar el pago de nómina.');
      } else {
        setStatusMsg(
          `Pago de nómina contabilizado (${json.accountingEntry?.entry_number || 'OK'}) en NIIF 250505${payIncludePila ? ' + PILA 2370/2380' : ''}.`
        );
        setShowPayModal(false);
        setPayRef('');
        await loadRuns();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error registrando pago de nómina.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTransmitPending = async (runId: string) => {
    try {
      setBusyAction('transmit');
      setErrorMsg(null);
      setStatusMsg(null);
      const res = await fetch(`/api/clients/${clientId}/payroll/runs/${runId}/transmit-pending`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json();
      if (!json.success) {
        setErrorMsg(json.error || 'No se pudo transmitir CUNE.');
      } else {
        setStatusMsg(`Transmisión CUNE completada: ${json.transmitted} enviados, ${json.rejected} con error.`);
        await loadRuns();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error transmitiendo CUNE ante Factus.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdjustment = async (runId: string, itemId: string, adjustmentType: 'reemplazo' | 'eliminacion') => {
    const reason = prompt(`Motivo de Nota de Ajuste (${adjustmentType.toUpperCase()}) ante DIAN (mín. 5 caracteres):`);
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) alert('Debes indicar un motivo de al menos 5 caracteres.');
      return;
    }
    try {
      setErrorMsg(null);
      const res = await fetch(`/api/clients/${clientId}/payroll/runs/${runId}/items/${itemId}/adjustment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adjustment_type: adjustmentType, reason: reason.trim() }),
      });
      const json = await res.json();
      if (!json.success) {
        setErrorMsg(json.error || 'No se pudo emitir la Nota de Ajuste.');
      } else {
        setStatusMsg(`Nota de Ajuste (${adjustmentType}) procesada con estado ${json.status}.`);
        await loadRuns();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error transmitiendo Nota de Ajuste.');
    }
  };

  const quotaPct = quota && quota.limit > 0 ? Math.min(100, Math.round((quota.used / quota.limit) * 100)) : 0;
  const shownRun = activeRunMatchesPeriod || activeRun;
  const shownItems: any[] = shownRun?.items || [];
  const pendingCount = shownItems.filter((i) => i.dian_status === 'pending' || i.dian_status === 'rejected').length;

  return (
    <div className="space-y-5 text-left">
      {/* Banner superior: NIT Emisor, Consolidación Sedes y Medidor CUNE separado de FE */}
      <div className="bg-white border border-[#E2DFD7] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D9381E] block">
              NÓMINA ELECTRÓNICA DIAN (RES. 000013 · NORMATIVA COLOMBIA 2026)
            </span>
            <h3 className="font-serif text-xl sm:text-2xl text-[#161616] mt-0.5">
              Liquidación Mensual, Contabilización PUC 5105 y CUNE
            </h3>
            {issuerInfo && (
              <p className="text-xs text-[#76746E] mt-1 font-mono">
                NIT Emisor: <strong className="text-[#161616]">{issuerInfo.issuerTaxId}</strong> ·{' '}
                {issuerInfo.hasCustomTaxId
                  ? 'Sede con NIT Independiente (bolsa CUNE aislada)'
                  : `Consolidando ${issuerInfo.branchNames?.length || 1} sede(s) bajo mismo NIT (${(issuerInfo.branchNames || []).join(', ')})`}
              </p>
            )}
          </div>

          {/* Medidor Cupo Paquete Anual CUNE */}
          <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-3 min-w-[270px]">
            <div className="flex justify-between items-center text-[11px] font-mono mb-1">
              <span className="font-bold text-[#161616] uppercase">Bolsa Anual CUNE</span>
              <span className="font-bold text-[#D9381E]">
                {quota ? `${quota.used} / ${quota.limit} docs` : 'Sin paquete'}
              </span>
            </div>
            <div className="w-full h-2 bg-[#E2DFD7] overflow-hidden">
              <div
                className={`h-full transition-all ${quotaPct >= 90 ? 'bg-[#D9381E]' : 'bg-[#161616]'}`}
                style={{ width: `${quotaPct}%` }}
              />
            </div>
            <div className="flex justify-between items-center text-[10px] font-mono text-[#76746E] mt-1.5">
              <span>Modo: {quota?.fiscalMode || 'disabled'}</span>
              <span>
                {quota && quota.limit > 0
                  ? `${quota.remaining} CUNE disponibles`
                  : 'Bolsas CUNE aparte desde $79.000/año (24 CUNE) o 120 CUNE ⭐ $129.000/año'}
              </span>
            </div>
          </div>
        </div>

        {/* Barra de Flujo Seguro en 3 Pasos */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E2DFD7]">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[11px] font-mono font-bold uppercase text-[#76746E]">Período:</label>
            <input
              type="month"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E2DFD7] text-xs font-mono font-bold text-[#161616] outline-none"
            />
            <button
              type="button"
              onClick={handlePreliquidate}
              disabled={busyAction !== null}
              className="px-4 py-2 bg-[#161616] hover:bg-[#333] disabled:opacity-50 text-[#F6F4EE] text-xs font-mono font-bold uppercase tracking-wider cursor-pointer border-0"
            >
              {busyAction === 'preliquidate' ? 'Liquidando...' : '1. Pre-liquidar Mes (210h / 2026)'}
            </button>

            {activeRunMatchesPeriod?.status === 'draft' && (
              <button
                type="button"
                onClick={() => handleCloseAndPost(activeRunMatchesPeriod.id)}
                disabled={busyAction !== null}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-mono font-bold uppercase tracking-wider cursor-pointer border-0"
              >
                {busyAction === 'close' ? 'Contabilizando...' : '2. Cerrar y Contabilizar (5105)'}
              </button>
            )}

            {activeRunMatchesPeriod && activeRunMatchesPeriod.status !== 'draft' && !activeRunMatchesPeriod.accounting_entry_id && (
              <button
                type="button"
                onClick={() => handleCloseAndPost(activeRunMatchesPeriod.id)}
                disabled={busyAction !== null}
                className="px-4 py-2 bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-mono font-bold uppercase tracking-wider cursor-pointer border-0"
              >
                {busyAction === 'close' ? 'Contabilizando...' : '⟳ Re-contabilizar en NIIF 5105'}
              </button>
            )}

            {activeRunMatchesPeriod && activeRunMatchesPeriod.status !== 'draft' && (
              <button
                type="button"
                onClick={() => setShowPayModal(true)}
                disabled={busyAction !== null}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-mono font-bold uppercase tracking-wider cursor-pointer border-0"
              >
                💸 Registrar Pago Bancario / Caja
              </button>
            )}

            {activeRunMatchesPeriod && activeRunMatchesPeriod.status !== 'draft' && pendingCount > 0 && (
              <button
                type="button"
                onClick={() => handleTransmitPending(activeRunMatchesPeriod.id)}
                disabled={busyAction !== null}
                className="px-4 py-2 bg-[#D9381E] hover:bg-[#b82d16] disabled:opacity-50 text-white text-xs font-mono font-bold uppercase tracking-wider cursor-pointer border-0"
              >
                {busyAction === 'transmit'
                  ? 'Transmitiendo Factus...'
                  : `3. Transmitir CUNE a Pendientes (${pendingCount})`}
              </button>
            )}
          </div>

          {shownItems.length > 0 && (
            <button
              type="button"
              onClick={() =>
                exportDataToExcel(
                  `Nomina_${period}_${issuerInfo?.issuerTaxId || clientId}`,
                  [
                    { header: 'Consecutivo', accessor: (it: any) => it.consecutive_number || 'EXCLUIDO-DS' },
                    { header: 'Colaborador', accessor: (it: any) => it.employee_name },
                    { header: 'Documento', accessor: (it: any) => it.document_number || '' },
                    { header: 'Base', accessor: (it: any) => Number(it.base_salary || 0) },
                    { header: 'Aux Transporte', accessor: (it: any) => Number(it.transport_allowance || 0) },
                    { header: 'Recargos', accessor: (it: any) => Number(it.surcharges_amount || 0) },
                    { header: 'Total Devengado', accessor: (it: any) => Number(it.gross_earnings || 0) },
                    { header: 'Salud', accessor: (it: any) => Number(it.health_deduction || 0) },
                    { header: 'Pensión + FSP', accessor: (it: any) => Number(it.pension_deduction || 0) },
                    { header: 'Anticipos', accessor: (it: any) => Number(it.advances_deduction || 0) },
                    { header: 'Neto a Pagar', accessor: (it: any) => Number(it.net_payment || 0) },
                    { header: 'Aportes Empleador', accessor: (it: any) => Number(it.employer_social_security || 0) },
                    { header: 'Provisiones', accessor: (it: any) => Number(it.employer_provisions || 0) },
                    { header: 'Estado DIAN', accessor: (it: any) => it.dian_status },
                    { header: 'CUNE', accessor: (it: any) => it.cune || '' },
                  ],
                  shownItems
                )
              }
              className="px-3 py-1.5 bg-white border border-[#E2DFD7] hover:border-[#161616] text-xs font-mono font-bold text-[#161616] cursor-pointer"
            >
              Exportar Excel
            </button>
          )}
        </div>

        {statusMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-mono">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-mono">
            {errorMsg}
          </div>
        )}

        {showPayModal && shownRun && (
          <form onSubmit={handlePayPayroll} className="p-4 bg-[#FAF8F5] border border-[#161616] space-y-3 text-xs">
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2">
              <strong className="font-serif text-sm">Registrar Desembolso de Nómina ({shownRun.period_month_year})</strong>
              <button type="button" onClick={() => setShowPayModal(false)} className="bg-transparent border-0 cursor-pointer font-bold">✕</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Medio de Pago</label>
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as any)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono">
                  <option value="transferencia">Banco / Transferencia</option>
                  <option value="efectivo">Caja General (110505)</option>
                </select>
              </div>
              {payMethod === 'transferencia' && (
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Cuenta Bancaria</label>
                  <select value={payBankId} onChange={(e) => setPayBankId(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono">
                    {bankAccounts.map((b) => (
                      <option key={b.id} value={b.id}>{b.bank_name} ****{String(b.account_number || '').slice(-4)} ({b.puc_code || '111005'})</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Fecha de Pago</label>
                <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono" required />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Referencia / Comprobante</label>
                <input type="text" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Ej: ACH-4821" className="w-full bg-white border border-[#E2DFD7] p-2 font-mono" />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-mono cursor-pointer">
              <input type="checkbox" checked={payIncludePila} onChange={(e) => setPayIncludePila(e.target.checked)} />
              Incluir pago de Seguridad Social y Parafiscales PILA (NIIF 237005 / 237006 / 237010 / 238030)
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowPayModal(false)} className="px-3 py-1.5 bg-white border border-[#E2DFD7] text-xs font-mono cursor-pointer">Cancelar</button>
              <button type="submit" disabled={busyAction === 'pay'} className="px-4 py-1.5 bg-[#161616] text-white text-xs font-mono font-bold uppercase cursor-pointer border-0">
                {busyAction === 'pay' ? 'Contabilizando...' : 'Confirmar Pago NIIF 250505'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Corrida activa */}
      {loading ? (
        <div className="py-16 bg-white border border-[#E2DFD7] text-center text-xs font-mono text-[#76746E]">
          Cargando historial de nómina electrónica...
        </div>
      ) : !shownRun ? (
        <div className="p-10 bg-white border border-[#E2DFD7] text-center text-xs text-[#76746E] space-y-2">
          <p className="font-bold text-[#161616]">Aún no has pre-liquidado ningún período para el NIT {issuerInfo?.issuerTaxId}.</p>
          <p>Selecciona un mes arriba y presiona <strong>"1. Pre-liquidar Mes"</strong> para consolidar turnos, recargos (19:00 / +90% Dom), FSP y aportes Colombia 2026.</p>
        </div>
      ) : (
        <div className="bg-white border border-[#E2DFD7] p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
              <div className="text-[10px] font-mono uppercase text-[#76746E]">Estado Corrida ({shownRun.period_month_year})</div>
              <div className="text-sm font-mono font-bold text-[#161616] uppercase mt-0.5">{shownRun.status}</div>
            </div>
            <div className="p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
              <div className="text-[10px] font-mono uppercase text-[#76746E]">Empleados Laborales</div>
              <div className="text-sm font-mono font-bold text-[#161616] mt-0.5">{shownRun.total_employees}</div>
            </div>
            <div className="p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
              <div className="text-[10px] font-mono uppercase text-[#76746E]">Total Devengado</div>
              <div className="text-sm font-mono font-bold text-[#161616] mt-0.5">{formatCOP(shownRun.total_devengado)}</div>
            </div>
            <div className="p-3 bg-[#FAF8F5] border border-[#E2DFD7]">
              <div className="text-[10px] font-mono uppercase text-[#76746E]">Neto a Pagar (2505)</div>
              <div className="text-sm font-mono font-bold text-emerald-700 mt-0.5">{formatCOP(shownRun.total_neto_pagar)}</div>
            </div>
            <div className="p-3 bg-[#161616] text-[#F6F4EE] border border-[#161616]">
              <div className="text-[10px] font-mono uppercase text-[#A09D95]">Aportes + Provisiones</div>
              <div className="text-sm font-mono font-bold mt-0.5">
                {formatCOP(Number(shownRun.total_aportes_empleador || 0) + Number(shownRun.total_provisiones || 0))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E2DFD7] text-[10px] font-mono uppercase text-[#76746E] bg-[#FAF8F5]">
                  <th className="py-2.5 px-2 text-left">Consecutivo</th>
                  <th className="py-2.5 px-2 text-left">Colaborador & Doc</th>
                  <th className="py-2.5 px-2 text-right">Devengado</th>
                  <th className="py-2.5 px-2 text-right">Deducciones</th>
                  <th className="py-2.5 px-2 text-right">Neto</th>
                  <th className="py-2.5 px-2 text-right">Costo Total</th>
                  <th className="py-2.5 px-2 text-center">DIAN / CUNE</th>
                  <th className="py-2.5 px-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DFD7]">
                {shownItems.map((it) => {
                  const totalDed =
                    Number(it.health_deduction || 0) +
                    Number(it.pension_deduction || 0) +
                    Number(it.advances_deduction || 0);
                  return (
                    <tr key={it.id} className="hover:bg-[#FAF8F5]/70">
                      <td className="py-2.5 px-2 font-mono font-bold text-[#161616]">
                        {it.consecutive_number || '—'}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-bold text-[#161616]">{it.employee_name}</div>
                        <div className="text-[10px] font-mono text-[#76746E]">
                          {it.document_number ? `Doc ${it.document_number}` : '⚠️ Sin documento'}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono">{formatCOP(it.gross_earnings)}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-[#D9381E]">-{formatCOP(totalDed)}</td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-700">{formatCOP(it.net_payment)}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-[#76746E]">{formatCOP(it.total_employer_cost)}</td>
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 text-[10px] font-mono font-bold uppercase ${
                            it.dian_status === 'accepted'
                              ? 'bg-emerald-100 text-emerald-800'
                              : it.dian_status === 'sandbox'
                              ? 'bg-amber-100 text-amber-800'
                              : it.dian_status === 'rejected'
                              ? 'bg-red-100 text-red-700'
                              : it.dian_status === 'excluded_services'
                              ? 'bg-stone-200 text-stone-700'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {it.dian_status === 'excluded_services' ? 'Servicios -> Doc. Soporte' : it.dian_status}
                        </span>
                        {it.cune && (
                          <div className="text-[9px] font-mono text-[#76746E] truncate max-w-[140px] mx-auto mt-0.5" title={it.cune}>
                            CUNE: {it.cune}
                          </div>
                        )}
                        {it.dian_error_message && (
                          <div className="text-[9px] text-red-600 mt-0.5 max-w-[160px] mx-auto">{it.dian_error_message}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right space-x-1">
                        {it.cune && it.dian_status !== 'excluded_services' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAdjustment(shownRun.id, it.id, 'reemplazo')}
                              className="px-2 py-1 text-[10px] font-mono border border-[#E2DFD7] hover:border-[#161616] bg-white cursor-pointer"
                              title="Nota de Ajuste de Reemplazo"
                            >
                              Reemplazar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdjustment(shownRun.id, it.id, 'eliminacion')}
                              className="px-2 py-1 text-[10px] font-mono border border-red-200 text-red-700 hover:border-red-500 bg-white cursor-pointer"
                              title="Nota de Ajuste de Eliminación"
                            >
                              Eliminar CUNE
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
