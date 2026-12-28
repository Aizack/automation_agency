import React, { useEffect, useState } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { exportDataToExcel } from '../../../utils/exportUtils';

interface AccountingLedgersTabProps {
  clientId: string;
  month: number;
  year: number;
}

export const AccountingLedgersTab: React.FC<AccountingLedgersTabProps> = ({ clientId, month, year }) => {
  const [viewMode, setViewMode] = useState<'journal' | 'auxiliary'>('journal');
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Libro Auxiliar states
  const [pucSearch, setPucSearch] = useState('1105');
  const [thirdPartyFilter, setThirdPartyFilter] = useState('');
  const [ledgerData, setLedgerData] = useState<any>(null);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const formatCOP = (val: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(val || 0);

  const fetchEntries = async () => {
    try {
      setLoading(true);
      const qs = new URLSearchParams({
        month: String(month),
        year: String(year),
        sourceType: sourceFilter,
      });
      if (search.trim()) qs.set('search', search.trim());
      const res = await fetch(`/api/clients/${clientId}/accounting/entries?${qs.toString()}`);
      const json = await res.json();
      if (json.success) setEntries(json.entries || []);
    } finally {
      setLoading(false);
    }
  };

  const fetchAuxiliary = async () => {
    try {
      setLoadingLedger(true);
      const qs = new URLSearchParams({
        pucCode: pucSearch.trim(),
        month: String(month),
        year: String(year),
      });
      if (thirdPartyFilter.trim()) qs.set('thirdPartyDoc', thirdPartyFilter.trim());
      const res = await fetch(`/api/clients/${clientId}/accounting/ledger?${qs.toString()}`);
      const json = await res.json();
      if (json.success) setLedgerData(json);
    } finally {
      setLoadingLedger(false);
    }
  };

  useEffect(() => {
    fetchEntries();
  }, [clientId, month, year, sourceFilter]);

  useEffect(() => {
    if (viewMode === 'auxiliary') fetchAuxiliary();
  }, [viewMode, clientId, month, year]);

  const handleBackfill = async () => {
    try {
      setSyncing(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/backfill`, { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        const errs: string[] = Array.isArray(json.errors) ? json.errors : [];
        const errBlock = errs.length > 0 ? `\n\n⚠️ Errores detectados (${errs.length}):\n• ${errs.join('\n• ')}` : '';
        alert(`✅ Sincronización completada: ${json.posted} comprobante(s) generado(s), ${json.skippedLocked || 0} omitido(s) por período cerrado.${errBlock}`);
        fetchEntries();
      } else {
        alert(json.error || 'Error ejecutando backfill.');
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleReverse = async (entry: any) => {
    const reason = prompt(`Motivo de reversión para el comprobante ${entry.entry_number} (mínimo 5 caracteres):`);
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) alert('Debes ingresar un motivo válido (mínimo 5 caracteres).');
      return;
    }
    const res = await fetch(`/api/clients/${clientId}/accounting/entries/${entry.id}/reverse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    const json = await res.json();
    if (json.success) {
      fetchEntries();
    } else {
      alert(json.error || 'No se pudo revertir el asiento.');
    }
  };

  const handleExportJournal = () => {
    const rows: any[] = [];
    for (const e of entries) {
      for (const l of e.lines || []) {
        rows.push({
          numero: e.entry_number,
          fecha: String(e.entry_date || '').slice(0, 10),
          fuente: e.source_type,
          puc: l.puc_code,
          cuenta: l.account_name,
          tercero: l.third_party_name || '',
          documento: l.third_party_doc_number || '',
          debito: Number(l.debit || 0),
          credito: Number(l.credit || 0),
          detalle: l.line_notes || e.description,
        });
      }
    }
    exportDataToExcel(
      `libro_diario_${year}_${String(month).padStart(2, '0')}.xlsx`,
      [
        { header: 'Comprobante', accessor: (r) => r.numero },
        { header: 'Fecha', accessor: (r) => r.fecha },
        { header: 'Fuente', accessor: (r) => r.fuente },
        { header: 'Cód. NIIF', accessor: (r) => r.puc },
        { header: 'Cuenta', accessor: (r) => r.cuenta },
        { header: 'Tercero', accessor: (r) => r.tercero },
        { header: 'NIT/CC', accessor: (r) => r.documento },
        { header: 'Débito', accessor: (r) => r.debito },
        { header: 'Crédito', accessor: (r) => r.credito },
        { header: 'Detalle', accessor: (r) => r.detalle },
      ],
      rows
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E2DFD7] p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('journal')}
            className={`px-3 py-1.5 text-xs font-mono font-bold uppercase cursor-pointer border ${
              viewMode === 'journal' ? 'bg-[#161616] text-white border-[#161616]' : 'bg-[#FAF8F5] text-[#6B6862] border-[#E2DFD7]'
            }`}
          >
            Libro Diario ({entries.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('auxiliary')}
            className={`px-3 py-1.5 text-xs font-mono font-bold uppercase cursor-pointer border ${
              viewMode === 'auxiliary' ? 'bg-[#161616] text-white border-[#161616]' : 'bg-[#FAF8F5] text-[#6B6862] border-[#E2DFD7]'
            }`}
          >
            Libro Auxiliar NIIF
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleBackfill}
            disabled={syncing}
            className="px-3 py-1.5 bg-[#E6F4EA] border border-[#A8DADC] text-[#1E4620] text-xs font-mono font-bold cursor-pointer uppercase"
          >
            {syncing ? 'Sincronizando...' : '⟳ Sincronizar Históricos'}
          </button>
          <button
            type="button"
            onClick={handleExportJournal}
            className="px-3 py-1.5 bg-white border border-[#E2DFD7] text-[#161616] text-xs font-mono font-bold cursor-pointer uppercase"
          >
            ↓ Exportar .XLSX
          </button>
        </div>
      </div>

      {viewMode === 'journal' ? (
        <div className="bg-white border border-[#E2DFD7] p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-1.5 text-xs font-mono"
            >
              <option value="all">Todas las Fuentes</option>
              <option value="invoice">Facturas de Venta</option>
              <option value="credit_note">Notas Crédito / Devoluciones</option>
              <option value="installment_payment">Abonos de Cartera</option>
              <option value="expense">Gastos Operativos</option>
              <option value="support_document">Documentos Soporte</option>
              <option value="treasury_transfer">Consignaciones Caja-Banco</option>
              <option value="purchase_order">Órdenes de Compra</option>
              <option value="lab_job">Órdenes de Laboratorio</option>
              <option value="payroll_run">Nómina Electrónica</option>
              <option value="gateway_settlement">Conciliación Pasarelas</option>
              <option value="asset_purchase">Compra Activos (CAPEX 15xx)</option>
              <option value="loan_disbursement">Desembolsos Préstamos (2105)</option>
              <option value="loan_payment">Pago Cuota Préstamo</option>
              <option value="opening_balance">Saldos Iniciales</option>
              <option value="manual">Comprobantes Manuales</option>
            </select>
            <input
              type="text"
              placeholder="Buscar comprobante o descripción..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchEntries()}
              className="flex-1 min-w-[200px] bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-1.5 text-xs font-mono outline-none"
            />
            <button
              type="button"
              onClick={fetchEntries}
              className="px-4 py-1.5 bg-[#161616] text-white text-xs font-mono font-bold uppercase cursor-pointer"
            >
              Filtrar
            </button>
          </div>

          {loading ? (
            <p className="text-xs font-mono text-[#76746E] py-8 text-center">Cargando asientos contables...</p>
          ) : entries.length === 0 ? (
            <div className="text-center py-10 space-y-2">
              <p className="text-xs font-mono text-[#76746E]">No hay asientos contables en este período aún.</p>
              <p className="text-[11px] text-[#76746E]">Haz clic en "Sincronizar Históricos" arriba para contabilizar tus facturas y gastos existentes.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {entries.map((entry) => {
                const isOpen = expandedId === entry.id;
                const isRev = entry.status === 'reversed';
                return (
                  <div key={entry.id} className="border border-[#E2DFD7] bg-[#FAF8F5]">
                    <div
                      onClick={() => setExpandedId(isOpen ? null : entry.id)}
                      className="p-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-white transition"
                    >
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-mono font-bold text-xs text-[#D9381E]">{entry.entry_number}</span>
                        <span className="font-mono text-[11px] text-[#76746E]">{String(entry.entry_date || '').slice(0, 10)}</span>
                        <span className="text-[10px] px-2 py-0.5 bg-white border border-[#E2DFD7] font-mono uppercase">{entry.source_type}</span>
                        {isRev && <span className="text-[10px] px-2 py-0.5 bg-red-50 text-red-700 border border-red-200 font-mono uppercase">Revertido</span>}
                        <span className={`text-xs font-serif font-bold ${isRev ? 'line-through text-[#76746E]' : 'text-[#161616]'}`}>{entry.description}</span>
                      </div>
                      <div className="flex items-center gap-3 font-mono text-xs">
                        <span className="font-bold text-[#161616]">{formatCOP(Number(entry.total_debit))}</span>
                        {!isRev && !String(entry.source_type).endsWith('_reversal') && (
                          <button
                            type="button"
                            onClick={(ev) => { ev.stopPropagation(); handleReverse(entry); }}
                            className="text-[10px] px-2 py-0.5 border border-red-200 bg-white text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Revertir
                          </button>
                        )}
                      </div>
                    </div>
                    {isOpen && (
                      <div className="bg-white border-t border-[#E2DFD7] p-3 overflow-x-auto">
                        <table className="w-full text-left text-[11px] font-mono">
                          <thead>
                            <tr className="text-[#76746E] border-b border-[#E2DFD7]">
                              <th className="py-1.5 px-2">Cód. NIIF</th>
                              <th className="py-1.5 px-2">Cuenta Contable</th>
                              <th className="py-1.5 px-2">Tercero</th>
                              <th className="py-1.5 px-2">Detalle</th>
                              <th className="py-1.5 px-2 text-right">Débito</th>
                              <th className="py-1.5 px-2 text-right">Crédito</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EFECE6]">
                            {(entry.lines || []).map((l: any) => (
                              <tr key={l.id}>
                                <td className="py-1.5 px-2 font-bold">{l.puc_code}</td>
                                <td className="py-1.5 px-2 font-sans">{l.account_name}</td>
                                <td className="py-1.5 px-2">{l.third_party_name ? `${l.third_party_name} (${l.third_party_doc_number || ''})` : '—'}</td>
                                <td className="py-1.5 px-2 text-[#76746E]">{l.line_notes || '—'}</td>
                                <td className="py-1.5 px-2 text-right text-[#137333]">{Number(l.debit) > 0 ? formatCOP(Number(l.debit)) : '—'}</td>
                                <td className="py-1.5 px-2 text-right text-[#D9381E]">{Number(l.credit) > 0 ? formatCOP(Number(l.credit)) : '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#E2DFD7] p-5 space-y-4">
          <div className="flex flex-wrap gap-2 items-end">
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Prefijo / Cuenta NIIF</label>
              <input
                type="text"
                value={pucSearch}
                onChange={(e) => setPucSearch(e.target.value)}
                placeholder="Ej: 1105, 1110, 130505, 4135..."
                className="bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-1.5 text-xs font-mono outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Tercero (NIT/CC/Nombre)</label>
              <input
                type="text"
                value={thirdPartyFilter}
                onChange={(e) => setThirdPartyFilter(e.target.value)}
                placeholder="Opcional"
                className="bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-1.5 text-xs font-mono outline-none"
              />
            </div>
            <button
              type="button"
              onClick={fetchAuxiliary}
              className="px-4 py-1.5 bg-[#161616] text-white text-xs font-mono font-bold uppercase cursor-pointer"
            >
              Consultar Auxiliar
            </button>
          </div>

          {loadingLedger ? (
            <p className="text-xs font-mono text-[#76746E] py-8 text-center">Consultando movimientos...</p>
          ) : ledgerData && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3 bg-[#FAF8F5] p-3 border border-[#E2DFD7] font-mono text-xs">
                <div>Cuenta: <strong>{ledgerData.pucCode || 'Todas'} - {ledgerData.accountName}</strong></div>
                <div>Saldo Anterior: <strong>{formatCOP(ledgerData.openingBalance)}</strong></div>
                <div>Saldo Final: <strong className="text-[#D9381E]">{formatCOP(ledgerData.closingBalance)}</strong></div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E]">
                      <th className="p-2">Fecha</th>
                      <th className="p-2">Comprobante</th>
                      <th className="p-2">Cód. NIIF</th>
                      <th className="p-2">Tercero / Detalle</th>
                      <th className="p-2 text-right">Débito</th>
                      <th className="p-2 text-right">Crédito</th>
                      <th className="p-2 text-right">Saldo Acum.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DFD7]">
                    {(ledgerData.movements || []).map((m: any) => (
                      <tr key={m.id} className="hover:bg-[#FAF8F5]">
                        <td className="p-2">{String(m.entry_date || '').slice(0, 10)}</td>
                        <td className="p-2 font-bold">{m.entry_number}</td>
                        <td className="p-2">{m.puc_code}</td>
                        <td className="p-2 font-sans">{m.third_party_name ? `${m.third_party_name} — ` : ''}{m.line_notes || m.description}</td>
                        <td className="p-2 text-right text-[#137333]">{Number(m.debit) > 0 ? formatCOP(Number(m.debit)) : '—'}</td>
                        <td className="p-2 text-right text-[#D9381E]">{Number(m.credit) > 0 ? formatCOP(Number(m.credit)) : '—'}</td>
                        <td className="p-2 text-right font-bold">{formatCOP(Number(m.running_balance))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
