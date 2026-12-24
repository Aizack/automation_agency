import React, { useEffect, useState } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { exportDataToExcel } from '../../../utils/exportUtils';

interface AccountingTaxExogenaTabProps {
  clientId: string;
  month: number;
  year: number;
}

export const AccountingTaxExogenaTab: React.FC<AccountingTaxExogenaTabProps> = ({ clientId, month, year }) => {
  const [fiscal, setFiscal] = useState<any>(null);
  const [exogenaFormat, setExogenaFormat] = useState<'1001' | '1005' | '1006' | '1007' | '1008' | '1009'>('1001');
  const [exogenaMeta, setExogenaMeta] = useState<any>(null);
  const [exogenaRows, setExogenaRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const formatCOP = (val: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(val || 0);

  const loadData = async () => {
    try {
      setLoading(true);
      const [fRes, eRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/accounting/conciliacion-fiscal?year=${year}&month=${month}`),
        fetch(`/api/clients/${clientId}/accounting/exogena?year=${year}&format=${exogenaFormat}`),
      ]);
      const fJson = await fRes.json();
      const eJson = await eRes.json();
      if (fJson.success) setFiscal(fJson.fiscal);
      if (eJson.success) {
        setExogenaMeta(eJson);
        setExogenaRows(eJson.rows || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [clientId, month, year, exogenaFormat]);

  const handleExportExogena = () => {
    exportDataToExcel(
      `exogena_dian_${exogenaFormat}_${year}.xlsx`,
      [
        { header: 'Formato DIAN', accessor: (r) => r.format },
        { header: 'Concepto', accessor: (r) => r.concept_code },
        { header: 'Tipo Doc', accessor: (r) => r.doc_type },
        { header: 'Número Doc', accessor: (r) => r.doc_number },
        { header: 'DV', accessor: (r) => r.dv || '' },
        { header: 'Razón Social / Nombre', accessor: (r) => r.third_party_name },
        { header: 'Pago / Ingreso Bruto', accessor: (r) => r.gross_amount },
        { header: 'Valor Deducible', accessor: (r) => r.deductible_amount },
        { header: 'No Deducible', accessor: (r) => r.non_deductible_amount },
        { header: 'IVA / Impuesto Asociado', accessor: (r) => r.tax_amount },
      ],
      exogenaRows
    );
  };

  return (
    <div className="space-y-6">
      {fiscal && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E2DFD7] p-4 space-y-1">
            <span className="text-[10px] font-mono uppercase text-[#76746E] font-bold">IVA Neto por Pagar (2408)</span>
            <p className="text-xl font-mono font-bold text-[#D9381E]">{formatCOP(fiscal.ivaNetoPorPagar)}</p>
            <p className="text-[11px] font-mono text-[#76746E]">Gen: {formatCOP(fiscal.ivaGenerado)} • Desc: {formatCOP(fiscal.ivaDescontable)}</p>
          </div>
          <div className="bg-white border border-[#E2DFD7] p-4 space-y-1">
            <span className="text-[10px] font-mono uppercase text-[#76746E] font-bold">Retefuente Practicada (2365)</span>
            <p className="text-xl font-mono font-bold text-[#161616]">{formatCOP(fiscal.retefuentePorPagar)}</p>
            <p className="text-[11px] font-mono text-[#76746E]">ReteICA: {formatCOP(fiscal.reteicaPorPagar)} • INC: {formatCOP(fiscal.impoconsumo)}</p>
          </div>
          <div className="bg-white border border-[#E2DFD7] p-4 space-y-1">
            <span className="text-[10px] font-mono uppercase text-[#76746E] font-bold">Utilidad Contable NIIF</span>
            <p className="text-xl font-mono font-bold text-[#1E4620]">{formatCOP(fiscal.accountingProfit)}</p>
            <p className="text-[11px] font-mono text-[#76746E]">Ajuste No Deducible: +{formatCOP(fiscal.nonDeductibleAdjustment)}</p>
          </div>
          <div className="bg-white border border-[#161616]/25 p-4 space-y-1">
            <span className="text-[10px] font-mono uppercase text-[#D9381E] font-bold">Renta Líquida Gravable Est.</span>
            <p className="text-xl font-mono font-bold text-[#161616]">{formatCOP(fiscal.estimatedTaxableIncome)}</p>
            <p className="text-[11px] font-mono text-[#76746E]">Anticipos / Ret. a Favor: {formatCOP(fiscal.anticiposAFavor)}</p>
          </div>
        </div>
      )}

      <div className="bg-white border border-[#E2DFD7] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD7] pb-3">
          <div>
            <h3 className="font-serif font-bold text-base text-[#161616]">
              Información Exógena DIAN Año {year} (Res. 000162 / 000188)
            </h3>
            {exogenaMeta && (
              <p className="text-[11px] font-mono text-[#76746E] mt-0.5">
                UVT Vigente: {formatCOP(exogenaMeta.uvtValue)} • Umbral Cuantías Menores (3 UVT → NIT 222222222): {formatCOP(exogenaMeta.minorThresholdCop)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <select
              value={exogenaFormat}
              onChange={(e) => setExogenaFormat(e.target.value as any)}
              className="bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-1.5 text-xs font-mono font-bold"
            >
              <option value="1001">Formato 1001 — Pagos y Retenciones</option>
              <option value="1005">Formato 1005 — IVA Descontable</option>
              <option value="1006">Formato 1006 — IVA / INC Generado</option>
              <option value="1007">Formato 1007 — Ingresos Recibidos</option>
              <option value="1008">Formato 1008 — Saldo Cuentas por Cobrar</option>
              <option value="1009">Formato 1009 — Saldo Cuentas por Pagar</option>
            </select>
            <button
              type="button"
              onClick={handleExportExogena}
              className="px-4 py-1.5 bg-[#161616] text-white text-xs font-mono font-bold uppercase cursor-pointer"
            >
              ↓ Exportar Prevalidador .XLSX
            </button>
          </div>
        </div>

        {loading ? (
          <p className="text-xs font-mono text-[#76746E] py-8 text-center">Calculando anexos Exógena DIAN...</p>
        ) : exogenaRows.length === 0 ? (
          <p className="text-xs font-mono text-[#76746E] py-8 text-center italic">
            No hay movimientos con formato DIAN {exogenaFormat} en {year}.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono border-collapse">
              <thead>
                <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E]">
                  <th className="p-2.5">Concepto</th>
                  <th className="p-2.5">Tipo Doc</th>
                  <th className="p-2.5">NIT / Cédula</th>
                  <th className="p-2.5">Tercero</th>
                  <th className="p-2.5 text-right">Valor Bruto</th>
                  <th className="p-2.5 text-right">Deducible</th>
                  <th className="p-2.5 text-right">No Deducible</th>
                  <th className="p-2.5 text-right">IVA / Imp.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DFD7]">
                {exogenaRows.map((r, idx) => (
                  <tr key={`${r.concept_code}-${r.doc_number}-${idx}`} className="hover:bg-[#FAF8F5]">
                    <td className="p-2.5 font-bold text-[#D9381E]">{r.concept_code}</td>
                    <td className="p-2.5">{r.doc_type}</td>
                    <td className="p-2.5">{r.doc_number}{r.dv ? `-${r.dv}` : ''}</td>
                    <td className="p-2.5 font-sans font-semibold">{r.third_party_name}</td>
                    <td className="p-2.5 text-right font-bold">{formatCOP(r.gross_amount)}</td>
                    <td className="p-2.5 text-right text-[#137333]">{formatCOP(r.deductible_amount)}</td>
                    <td className="p-2.5 text-right text-[#B45309]">{formatCOP(r.non_deductible_amount)}</td>
                    <td className="p-2.5 text-right">{formatCOP(r.tax_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
