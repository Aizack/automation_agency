import React, { useState, useEffect, useMemo } from 'react';
import { authFetch as fetch } from '../../utils/api';
import { exportDataToExcel } from '../../utils/exportUtils';
import type { SupportDocument, SupportDocumentsModuleProps } from './types/finanzas.types';

const MONTHS_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const FALLBACK_NIIF_OPTIONS = [
  { puc_code: '511030', name: 'Asesoría / Honorarios' },
  { puc_code: '512010', name: 'Arrendamientos' },
  { puc_code: '513535', name: 'Servicios Técnicos' },
  { puc_code: '514520', name: 'Mantenimiento y Reparaciones' },
  { puc_code: '519545', name: 'Transporte, Fletes y Acarreos' },
  { puc_code: '613501', name: 'Compra de Mercancía / Inventario' },
];

export const LinkDocumentosSoporte: React.FC<SupportDocumentsModuleProps> = ({ clientId }) => {
  const now = new Date();
  const [filterMonth, setFilterMonth] = useState<string>(String(now.getMonth() + 1));
  const [filterYear, setFilterYear] = useState<string>(String(now.getFullYear()));
  const [documents, setDocuments] = useState<any[]>([]);
  const [bankAccounts, setBankAccounts] = useState<Array<{ id: string; bank_name: string; account_number: string; puc_code?: string }>>([]);
  const [niifAccounts, setNiifAccounts] = useState<Array<{ puc_code: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [transmittingId, setTransmittingId] = useState<string | null>(null);

  // Campos completos del formulario
  const [providerName, setProviderName] = useState('');
  const [providerDocType, setProviderDocType] = useState('CC');
  const [providerDocument, setProviderDocument] = useState('');
  const [providerDv, setProviderDv] = useState('');
  const [providerPhone, setProviderPhone] = useState('');
  const [providerEmail, setProviderEmail] = useState('');
  const [providerAddress, setProviderAddress] = useState('');
  const [municipalityCode, setMunicipalityCode] = useState('11001');
  const [issueDate, setIssueDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [concept, setConcept] = useState('');
  const [description, setDescription] = useState('');
  const [pucCode, setPucCode] = useState('511030');
  const [grossAmount, setGrossAmount] = useState('');
  const [withholdingRate, setWithholdingRate] = useState('11');
  const [icaRate, setIcaRate] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('contado');
  const [bankAccountId, setBankAccountId] = useState('');

  const fetchSupportDocuments = async () => {
    try {
      setLoading(true);
      const qs = filterMonth && filterMonth !== 'all' ? `?month=${filterMonth}&year=${filterYear}` : '';
      const res = await fetch(`/api/clients/${clientId}/support-documents${qs}`);
      const data = await res.json();
      if (data.success) {
        const dsList = (data.documents || []).map((doc: any) => ({
          ...doc,
          subtotal: parseFloat(doc.subtotal || '0'),
          withholding_rate: parseFloat(doc.withholding_rate || '0'),
          withholding_amount: parseFloat(doc.withholding_amount || '0'),
          ica_rate: parseFloat(doc.ica_rate || '0'),
          ica_amount: parseFloat(doc.ica_amount || '0'),
          total_amount: parseFloat(doc.total_amount || '0'),
        }));
        setDocuments(dsList);
      }
    } catch (err) {
      console.error('Error al cargar documentos soporte:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSupportDocuments();
  }, [clientId, filterMonth, filterYear]);

  useEffect(() => {
    Promise.all([
      fetch(`/api/clients/${clientId}/bank-accounts`).then((r) => r.json()).catch(() => ({})),
      fetch(`/api/clients/${clientId}/accounting/accounts`).then((r) => r.json()).catch(() => ({})),
    ]).then(([bankJson, accJson]) => {
      if (bankJson?.success && Array.isArray(bankJson.accounts)) {
        setBankAccounts(bankJson.accounts);
        if (bankJson.accounts[0]?.id) setBankAccountId(bankJson.accounts[0].id);
      }
      if (accJson?.success && Array.isArray(accJson.accounts)) {
        const eligible = accJson.accounts
          .filter((a: any) => a.allows_entries && /^(51|52|61|14)/.test(String(a.puc_code || '')))
          .map((a: any) => ({ puc_code: String(a.puc_code), name: String(a.name) }));
        setNiifAccounts(eligible);
      }
    });
  }, [clientId]);

  const selectableNiifAccounts = useMemo(
    () => (niifAccounts.length > 0 ? niifAccounts : FALLBACK_NIIF_OPTIONS),
    [niifAccounts]
  );

  const grossNum = parseFloat(grossAmount) || 0;
  const wAmtPreview = Math.round(grossNum * ((parseFloat(withholdingRate) || 0) / 100));
  const iAmtPreview = Math.round(grossNum * ((parseFloat(icaRate) || 0) / 1000));
  const netPreview = Math.max(0, grossNum - wAmtPreview - iAmtPreview);

  const handleCreateDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!providerName || !providerDocument || grossNum <= 0) {
      alert('Por favor diligencia el nombre, documento del proveedor y subtotal mayor a cero.');
      return;
    }

    try {
      setLoading(true);
      const res = await fetch(`/api/clients/${clientId}/support-documents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider_name: providerName.trim(),
          provider_document_type: providerDocType,
          provider_document: providerDocument.trim(),
          provider_dv: providerDocType === 'NIT' ? providerDv.trim() || undefined : undefined,
          provider_phone: providerPhone.trim() || undefined,
          provider_email: providerEmail.trim() || undefined,
          provider_address: providerAddress.trim() || undefined,
          municipality_code: municipalityCode.trim() || '11001',
          issue_date: issueDate,
          concept: concept.trim() || 'Servicios / Bienes Persona No Obligada a Facturar',
          description: description.trim() || undefined,
          puc_code: pucCode,
          subtotal: grossNum,
          withholding_rate: parseFloat(withholdingRate) || 0,
          ica_rate: parseFloat(icaRate) || 0,
          payment_method: paymentMethod,
          bank_account_id: paymentMethod === 'transferencia' ? bankAccountId || undefined : undefined,
        }),
      });

      const data = await res.json();
      if (data.success) {
        alert(`✅ Documento Soporte ${data.document?.document_number || ''} creado y contabilizado bajo NIIF.`);
        setIsFormOpen(false);
        setProviderName('');
        setProviderDocument('');
        setProviderDv('');
        setProviderPhone('');
        setProviderEmail('');
        setProviderAddress('');
        setConcept('');
        setDescription('');
        setGrossAmount('');
        setIcaRate('0');
        fetchSupportDocuments();
      } else {
        alert(`Error: ${data.error}`);
      }
    } catch {
      alert('Error al crear el documento soporte.');
    } finally {
      setLoading(false);
    }
  };

  const handleAnnulDocument = async (doc: SupportDocument) => {
    const reason = prompt(`Motivo para anular el Documento Soporte ${doc.document_number} (mínimo 5 caracteres):`);
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) alert('El motivo debe tener al menos 5 caracteres.');
      return;
    }
    try {
      const res = await fetch(`/api/clients/${clientId}/support-documents/${doc.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const json = await res.json();
      if (json.success) {
        fetchSupportDocuments();
      } else {
        alert(json.error || 'No se pudo anular el Documento Soporte.');
      }
    } catch {
      alert('Error de conexión al anular documento.');
    }
  };

  const handleTransmitCuds = async (doc: SupportDocument) => {
    if (!confirm(`¿Transmitir Documento Soporte ${doc.document_number} a DIAN vía Factus? Consumirá 1 folio de tu bolsa anual FE/DS.`)) {
      return;
    }
    try {
      setTransmittingId(doc.id);
      const res = await fetch(`/api/clients/${clientId}/support-documents/${doc.id}/transmit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json();
      if (json.success) {
        alert(`✅ ${json.message || 'Documento Soporte transmitido ante la DIAN.'}${json.cuds ? `\nCUDS: ${json.cuds}` : ''}`);
        fetchSupportDocuments();
      } else {
        alert(`⚠️ ${json.error || 'No se pudo transmitir el Documento Soporte.'}`);
      }
    } catch {
      alert('Error de conexión al transmitir Documento Soporte a DIAN.');
    } finally {
      setTransmittingId(null);
    }
  };

  const formatCOP = (amt: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(amt || 0);

  const handlePrintLocalPdf = (doc: any) => {
    const w = window.open('', '_blank', 'width=860,height=740');
    if (!w) return;
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Documento Soporte ${doc.document_number}</title>
      <style>
        body { font-family: Arial, sans-serif; color: #161616; padding: 32px; max-width: 780px; margin: 0 auto; }
        h1 { font-size: 20px; margin: 0 0 4px 0; }
        .muted { color: #666; font-size: 12px; }
        .box { border: 1px solid #ddd; padding: 14px; margin-top: 16px; }
        table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
        th, td { border: 1px solid #ddd; padding: 8px 10px; text-align: left; }
        th { background: #f6f4ee; }
        .num { text-align: right; font-family: monospace; }
        @media print { .no-print { display: none; } }
      </style></head><body>
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #161616;padding-bottom:12px;">
        <div>
          <h1>DOCUMENTO SOPORTE EN ADQUISICIONES (NIIF / DIAN)</h1>
          <div class="muted">Resolución 000167 de 2021 · Soporte interno / contable</div>
        </div>
        <div style="text-align:right;font-family:monospace;">
          <strong>${doc.official_dian_number || doc.document_number}</strong><br/>
          Fecha: ${String(doc.issue_date || '').slice(0, 10)}<br/>
          Estado DIAN: ${doc.dian_status || 'pending'}
        </div>
      </div>
      <div class="box">
        <strong>Proveedor No Obligado a Facturar:</strong> ${doc.provider_name}<br/>
        <strong>Identificación:</strong> ${doc.provider_document_type || 'CC'} ${doc.provider_document}${doc.provider_dv ? `-${doc.provider_dv}` : ''}<br/>
        ${doc.provider_address ? `<strong>Dirección:</strong> ${doc.provider_address}<br/>` : ''}
        ${doc.provider_email ? `<strong>Correo:</strong> ${doc.provider_email}<br/>` : ''}
        <strong>Cuenta NIIF:</strong> ${doc.puc_code || '511030'} · <strong>Forma de Pago:</strong> ${doc.payment_method || 'contado'}
      </div>
      <table>
        <thead><tr><th>Concepto / Descripción</th><th class="num">Valor Bruto</th><th class="num">Retefuente</th><th class="num">ReteICA</th><th class="num">Neto a Pagar</th></tr></thead>
        <tbody><tr>
          <td><strong>${doc.concept}</strong>${doc.description ? `<br/><span class="muted">${doc.description}</span>` : ''}</td>
          <td class="num">${formatCOP(doc.subtotal)}</td>
          <td class="num">-${formatCOP(doc.withholding_amount)} (${doc.withholding_rate}%)</td>
          <td class="num">-${formatCOP(doc.ica_amount)} (${doc.ica_rate || 0}‰)</td>
          <td class="num"><strong>${formatCOP(doc.total_amount)}</strong></td>
        </tr></tbody>
      </table>
      ${doc.cuds ? `<div class="box" style="font-family:monospace;font-size:11px;word-break:break-all;"><strong>CUDS DIAN:</strong> ${doc.cuds}</div>` : ''}
      <div style="margin-top:40px;display:flex;justify-content:space-between;font-size:12px;">
        <div style="border-top:1px solid #161616;width:42%;padding-top:6px;">Firma Proveedor (${doc.provider_name})</div>
        <div style="border-top:1px solid #161616;width:42%;padding-top:6px;">Elaborado / Contabilidad</div>
      </div>
      <div class="no-print" style="margin-top:24px;text-align:right;">
        <button onclick="window.print()" style="padding:8px 16px;background:#161616;color:#fff;border:0;cursor:pointer;">Imprimir / Guardar PDF</button>
      </div>
    </body></html>`);
    w.document.close();
  };

  const handleExportExcel = () => {
    exportDataToExcel(
      `Documentos_Soporte_${filterYear}_${filterMonth}`,
      [
        { header: 'N° Interno', accessor: (d: any) => d.document_number },
        { header: 'N° Oficial DIAN', accessor: (d: any) => d.official_dian_number || '' },
        { header: 'Fecha', accessor: (d: any) => String(d.issue_date || '').slice(0, 10) },
        { header: 'Proveedor', accessor: (d: any) => d.provider_name },
        { header: 'Tipo Doc', accessor: (d: any) => d.provider_document_type || 'CC' },
        { header: 'Documento', accessor: (d: any) => d.provider_document },
        { header: 'Cuenta NIIF', accessor: (d: any) => d.puc_code || '' },
        { header: 'Concepto', accessor: (d: any) => d.concept },
        { header: 'Valor Bruto', accessor: (d: any) => d.subtotal },
        { header: 'Retefuente', accessor: (d: any) => d.withholding_amount },
        { header: 'ReteICA', accessor: (d: any) => d.ica_amount },
        { header: 'Neto a Pagar', accessor: (d: any) => d.total_amount },
        { header: 'Forma Pago', accessor: (d: any) => d.payment_method || '' },
        { header: 'Estado Pago', accessor: (d: any) => d.payment_status || 'pagado' },
        { header: 'Estado DIAN', accessor: (d: any) => d.dian_status || 'pending' },
        { header: 'CUDS', accessor: (d: any) => d.cuds || '' },
      ],
      documents
    );
  };

  return (
    <div className="space-y-6 text-[#161616] font-sans antialiased">
      {/* Header Editorial Wabi-Sabi */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E2DFD7] pb-5">
        <div>
          <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-mono block mb-1">
            DOCUMENTOS ELECTRÓNICOS DIAN · NIIF
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-normal text-[#161616] tracking-tight leading-none flex items-center gap-2">
            <span className="material-symbols-outlined text-[#D9381E] text-[28px]">description</span>
            Documentos Soporte Electrónicos (DS)
          </h2>
          <p className="text-xs text-[#76746E] mt-2">
            Soporta fiscalmente tus compras y contratación a Personas Naturales no obligadas a facturar (Res. 000167 de 2021 DIAN).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            className="h-9 px-2.5 bg-white border border-[#E2DFD7] text-xs font-mono text-[#161616]"
          >
            <option value="all">Todos los meses</option>
            {MONTHS_ES.map((m, i) => (
              <option key={m} value={String(i + 1)}>{m}</option>
            ))}
          </select>
          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            className="h-9 px-2.5 bg-white border border-[#E2DFD7] text-xs font-mono text-[#161616]"
          >
            {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => (
              <option key={y} value={String(y)}>{y}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={documents.length === 0}
            className="h-9 px-3 bg-white hover:bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] text-xs font-mono font-bold uppercase cursor-pointer disabled:opacity-40"
          >
            Excel .XLSX
          </button>
          <button
            type="button"
            onClick={fetchSupportDocuments}
            className="h-9 px-3 bg-white hover:bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] flex items-center transition cursor-pointer text-xs font-mono font-bold uppercase"
            title="Refrescar documentos"
          >
            <span className="material-symbols-outlined text-[16px] mr-1 text-[#D9381E]">refresh</span>
            Refrescar
          </button>
          <button
            data-tour="btn-new-cuds"
            onClick={() => setIsFormOpen(true)}
            className="h-9 px-4 bg-[#D9381E] hover:bg-[#b82e18] text-white font-mono font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer border-0 uppercase tracking-wider"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            Crear Documento Soporte
          </button>
        </div>
      </div>

      {/* Tabla de Documentos Soporte */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 bg-white border border-[#E2DFD7]">
          <div className="w-8 h-8 border-2 border-[#D9381E] border-t-transparent rounded-full animate-spin mb-3"></div>
          <p className="text-xs font-mono uppercase text-[#76746E] tracking-wider">Cargando documentos soporte...</p>
        </div>
      ) : documents.length === 0 ? (
        <div className="bg-white border border-[#E2DFD7] p-16 text-center space-y-3 shadow-xs">
          <span className="material-symbols-outlined text-[#76746E]/40 text-[48px]">assignment_turned_in</span>
          <p className="font-serif text-sm font-bold text-[#161616]">No registras Documentos Soporte en el período seleccionado.</p>
          <p className="text-xs text-[#76746E] max-w-md mx-auto">
            Utiliza este módulo cada vez que contrates un servicio profesional, mantenimiento o compra a una persona natural que no emita factura electrónica.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#E2DFD7] overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] font-mono text-[#76746E] uppercase font-bold tracking-wider">
                <th className="p-3">N° Documento</th>
                <th className="p-3">Proveedor / Contratista</th>
                <th className="p-3">Cód. NIIF</th>
                <th className="p-3">Valor Bruto</th>
                <th className="p-3">Retenciones</th>
                <th className="p-3">Valor Neto</th>
                <th className="p-3">Estado DIAN / Pago</th>
                <th className="p-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DFD7]">
              {documents.map((doc) => (
                <tr key={doc.id} className="hover:bg-[#FAF8F5]/80 transition-colors">
                  <td className="p-3 font-mono font-bold text-xs text-[#161616]">
                    <div className="flex items-center gap-1">
                      <span className="material-symbols-outlined text-[#D9381E] text-[15px]">receipt</span>
                      {doc.official_dian_number || doc.document_number}
                    </div>
                    <div className="text-[10px] font-normal text-[#76746E]">{String(doc.issue_date || '').slice(0, 10)}</div>
                  </td>
                  <td className="p-3">
                    <p className={`font-serif font-bold text-sm ${doc.status === 'annulled' ? 'line-through text-[#76746E]' : 'text-[#161616]'}`}>{doc.provider_name}</p>
                    <p className="text-[10px] text-[#76746E] font-mono">{doc.provider_document_type || 'CC'} {doc.provider_document} • {doc.concept}</p>
                  </td>
                  <td className="p-3 font-mono text-xs text-[#161616]">{doc.puc_code || '511030'}</td>
                  <td className="p-3 font-mono text-xs text-[#161616]">{formatCOP(doc.subtotal)}</td>
                  <td className="p-3 font-mono text-xs text-[#B45309]">
                    -{formatCOP(doc.withholding_amount)} ({doc.withholding_rate}%)
                    {doc.ica_amount > 0 && <div className="text-[10px]">ICA: -{formatCOP(doc.ica_amount)}</div>}
                  </td>
                  <td className="p-3 font-mono font-bold text-xs text-[#137333]">{formatCOP(doc.total_amount)}</td>
                  <td className="p-3 space-y-1">
                    {doc.status === 'annulled' ? (
                      <span className="px-2 py-0.5 text-[9px] font-mono font-bold uppercase bg-red-50 text-red-700 border border-red-200 inline-block">
                        Anulado
                      </span>
                    ) : doc.dian_status === 'accepted' ? (
                      <div>
                        <span className="px-2 py-0.5 text-[9px] font-mono font-bold uppercase bg-[#E6F4EA] text-[#137333] border border-[#CEEAD6] inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-[12px]">verified</span>
                          Aceptado DIAN (CUDS)
                        </span>
                        {doc.cuds && (
                          <p className="text-[9px] font-mono text-[#76746E] truncate max-w-[150px]" title={doc.cuds}>
                            CUDS: {doc.cuds}
                          </p>
                        )}
                      </div>
                    ) : doc.dian_status === 'sandbox' ? (
                      <span className="px-2 py-0.5 text-[9px] font-mono font-bold uppercase bg-blue-50 text-blue-800 border border-blue-200 inline-block">
                        Sandbox DIAN
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-[9px] font-mono font-bold uppercase bg-[#FEF7E0] text-[#B45309] border border-[#FDE68A] inline-block">
                        Contabilizado • Pend. CUDS
                      </span>
                    )}
                    {doc.payment_status === 'por_pagar' && doc.status !== 'annulled' && (
                      <span className="block px-2 py-0.5 text-[9px] font-mono font-bold uppercase bg-orange-50 text-orange-800 border border-orange-200 w-fit">
                        CxP Por Pagar
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex flex-wrap justify-end items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handlePrintLocalPdf(doc)}
                        className="px-2 py-1 bg-white hover:bg-[#FAF8F5] text-[#161616] font-mono font-bold text-[10px] border border-[#E2DFD7] uppercase cursor-pointer"
                        title="Imprimir PDF local"
                      >
                        PDF Local
                      </button>
                      {doc.external_pdf_url && (
                        <a
                          href={doc.external_pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 bg-white hover:bg-[#FAF8F5] text-[#161616] font-mono font-bold text-[10px] border border-[#E2DFD7] uppercase"
                        >
                          PDF DIAN
                        </a>
                      )}
                      {doc.external_xml_url && (
                        <a
                          href={doc.external_xml_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 bg-white hover:bg-[#FAF8F5] text-[#161616] font-mono font-bold text-[10px] border border-[#E2DFD7] uppercase"
                        >
                          XML
                        </a>
                      )}
                      {doc.status !== 'annulled' && doc.dian_status !== 'accepted' && (
                        <>
                          <button
                            type="button"
                            disabled={transmittingId === doc.id}
                            onClick={() => handleTransmitCuds(doc)}
                            className="px-2.5 py-1 bg-[#161616] hover:bg-[#D9381E] text-white font-mono font-bold text-[10px] border-0 cursor-pointer uppercase disabled:opacity-50"
                          >
                            {transmittingId === doc.id ? 'Enviando...' : 'Transmitir CUDS'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAnnulDocument(doc)}
                            className="px-2.5 py-1 bg-white hover:bg-red-50 text-red-700 font-mono font-bold text-[10px] border border-red-200 cursor-pointer uppercase"
                          >
                            Anular
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Nuevo Documento Soporte */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[9999] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#F6F4EE] border border-[#161616] p-6 w-full max-w-xl shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto custom-scrollbar my-auto text-left">
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
              <div>
                <span className="text-[10px] font-mono tracking-widest text-[#D9381E] uppercase block font-bold">DOCUMENTO SOPORTE NIIF / DIAN</span>
                <h3 className="font-serif text-lg font-bold text-[#161616] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#D9381E]">post_add</span>
                  Nuevo Documento Soporte Electrónico
                </h3>
              </div>
              <button onClick={() => setIsFormOpen(false)} className="text-[#76746E] hover:text-[#161616] bg-transparent border-0 cursor-pointer p-1">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleCreateDocument} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">
                    Nombre Completo del Contratista / Proveedor *
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: Fernando Carrillo"
                    value={providerName}
                    onChange={(e) => setProviderName(e.target.value)}
                    className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616]"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">
                    Fecha Emisión *
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-mono outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Tipo Doc *</label>
                  <select value={providerDocType} onChange={(e) => setProviderDocType(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs">
                    <option value="CC">C.C.</option>
                    <option value="CE">C.E.</option>
                    <option value="NIT">NIT</option>
                  </select>
                </div>
                <div className={providerDocType === 'NIT' ? 'space-y-1' : 'sm:col-span-2 space-y-1'}>
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">N° Documento *</label>
                  <input
                    type="text"
                    placeholder="Ej: 1143467534"
                    value={providerDocument}
                    onChange={(e) => setProviderDocument(e.target.value)}
                    className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs font-mono"
                    required
                  />
                </div>
                {providerDocType === 'NIT' && (
                  <div className="space-y-1">
                    <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">DV (NIT)</label>
                    <input
                      type="text"
                      maxLength={1}
                      placeholder="Auto"
                      value={providerDv}
                      onChange={(e) => setProviderDv(e.target.value.replace(/\D/g, '').slice(0, 1))}
                      className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs font-mono"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Cód. Municipio</label>
                  <input
                    type="text"
                    placeholder="11001"
                    value={municipalityCode}
                    onChange={(e) => setMunicipalityCode(e.target.value)}
                    className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Celular / WhatsApp</label>
                  <input type="text" placeholder="3001234567" value={providerPhone} onChange={(e) => setProviderPhone(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs font-mono" />
                </div>
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Correo Electrónico</label>
                  <input type="email" placeholder="proveedor@correo.com" value={providerEmail} onChange={(e) => setProviderEmail(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Dirección</label>
                  <input type="text" placeholder="Cra 10 #20-30" value={providerAddress} onChange={(e) => setProviderAddress(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Cuenta NIIF *</label>
                  <select value={pucCode} onChange={(e) => setPucCode(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs font-mono">
                    {selectableNiifAccounts.map((acc) => (
                      <option key={acc.puc_code} value={acc.puc_code}>
                        {acc.puc_code} — {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Forma de Pago *</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs">
                    <option value="contado">Contado (Caja 110505)</option>
                    <option value="transferencia">Transferencia Bancaria (1110)</option>
                    <option value="por_pagar">Crédito / Por Pagar (CxP 2335)</option>
                  </select>
                </div>
              </div>

              {paymentMethod === 'transferencia' && (
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Cuenta Bancaria de Pago *</label>
                  <select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs font-mono">
                    {bankAccounts.length === 0 ? (
                      <option value="">Cuenta Bancaria General (111005)</option>
                    ) : (
                      bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bank_name} ****{String(b.account_number || '').slice(-4)} (NIIF {b.puc_code || '111005'})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Concepto del Servicio o Compra *</label>
                <input
                  type="text"
                  placeholder="Ej: Asistencia técnica de sistemas / Honorarios de mantenimiento"
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Descripción / Detalle Adicional</label>
                <input
                  type="text"
                  placeholder="Observaciones o período del servicio (opcional)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Valor Bruto ($ COP) *</label>
                  <input
                    type="number"
                    step="any"
                    placeholder="Ej: 1500000"
                    value={grossAmount}
                    onChange={(e) => setGrossAmount(e.target.value)}
                    className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs font-mono font-bold"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">Retefuente %</label>
                  <select value={withholdingRate} onChange={(e) => setWithholdingRate(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs font-mono">
                    <option value="0">0% (Sin retención)</option>
                    <option value="2.5">2.5% (Compras declarantes)</option>
                    <option value="3.5">3.5% (Compras no declarantes)</option>
                    <option value="4">4% (Servicios declarantes)</option>
                    <option value="6">6% (Servicios no declarantes)</option>
                    <option value="10">10% (Honorarios declarantes)</option>
                    <option value="11">11% (Honorarios no declarantes)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] block">ReteICA (x 1.000)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Ej: 9.66"
                    value={icaRate}
                    onChange={(e) => setIcaRate(e.target.value)}
                    className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs font-mono"
                  />
                </div>
              </div>

              {grossAmount && (
                <div className="p-3.5 bg-white border border-[#E2DFD7] font-mono text-xs space-y-1.5">
                  <div className="flex justify-between text-[#76746E]">
                    <span>Valor Bruto:</span>
                    <span className="text-[#161616]">{formatCOP(grossNum)}</span>
                  </div>
                  <div className="flex justify-between text-[#B45309]">
                    <span>Retefuente ({withholdingRate}%):</span>
                    <span>-{formatCOP(wAmtPreview)}</span>
                  </div>
                  {iAmtPreview > 0 && (
                    <div className="flex justify-between text-[#B45309]">
                      <span>ReteICA ({icaRate}‰):</span>
                      <span>-{formatCOP(iAmtPreview)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-[#137333] border-t border-[#E2DFD7] pt-1.5 text-sm">
                    <span>Neto a Pagar:</span>
                    <span>{formatCOP(netPreview)}</span>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2DFD7]">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 bg-white hover:bg-[#FAF8F5] text-[#76746E] font-mono font-bold text-xs border border-[#E2DFD7] cursor-pointer uppercase"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-[#161616] hover:bg-[#D9381E] text-white font-mono font-bold text-xs border-0 cursor-pointer uppercase"
                >
                  Guardar &amp; Contabilizar NIIF
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
