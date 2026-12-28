export interface NiifCompanyHeader {
  name?: string;
  nit?: string;
  address?: string;
  phone?: string;
  legal_representative_name?: string;
  legal_representative_doc?: string;
  accountant_name?: string;
  accountant_tp?: string;
}

const fmtCop = (v: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(Number(v) || 0));

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

function openFormalNiifPrintWindow(params: {
  title: string;
  subtitle: string;
  company?: NiifCompanyHeader;
  bodyHtml: string;
}) {
  const c = params.company || {};
  const generatedAt = new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date());

  const w = window.open('', '_blank', 'width=980,height=780');
  if (!w) {
    alert('Por favor permite ventanas emergentes para generar el PDF oficial NIIF.');
    return;
  }

  w.document.write(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${esc(params.title)} — ${esc(c.name || 'Frant ERP')}</title>
  <style>
    @page { size: letter portrait; margin: 14mm; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #161616; margin: 0; padding: 24px; background: #fff; font-size: 11px; }
    .header { text-align: center; border-bottom: 2px solid #161616; padding-bottom: 12px; margin-bottom: 16px; }
    .company { font-size: 17px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; }
    .nit { font-size: 12px; color: #444; margin-top: 2px; font-family: monospace; }
    .doc-title { font-size: 14px; font-weight: 700; margin-top: 8px; text-transform: uppercase; color: #161616; }
    .doc-sub { font-size: 11px; color: #555; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 10.5px; }
    th, td { border-bottom: 1px solid #e2dfd7; padding: 5px 6px; text-align: left; }
    th { background: #f6f4ee; border-top: 1px solid #161616; border-bottom: 1px solid #161616; font-weight: 700; text-transform: uppercase; font-size: 9.5px; }
    .num { text-align: right; font-family: 'Consolas', monospace; white-space: nowrap; }
    .subrow { background: #faf8f5; font-weight: 700; }
    .totalrow { background: #161616; color: #fff; font-weight: 700; }
    .totalrow td { border: 0; padding: 7px 6px; }
    .section-title { font-weight: 700; font-size: 11.5px; text-transform: uppercase; margin-top: 14px; margin-bottom: 4px; padding-bottom: 3px; border-bottom: 1px solid #161616; }
    .signatures { margin-top: 44px; display: flex; justify-content: space-between; gap: 36px; page-break-inside: avoid; }
    .sig-box { flex: 1; border-top: 1px solid #161616; padding-top: 6px; font-size: 10.5px; }
    .sig-role { font-weight: 700; text-transform: uppercase; font-size: 9.5px; color: #555; }
    .footer-note { margin-top: 20px; font-size: 9px; color: #777; text-align: center; }
    .no-print { text-align: right; margin-bottom: 12px; }
    .no-print button { background: #161616; color: #fff; border: 0; padding: 8px 16px; font-weight: 700; cursor: pointer; font-size: 11px; }
    @media print { .no-print { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="no-print">
    <button onclick="window.print()">Imprimir / Guardar PDF Oficial</button>
  </div>
  <div class="header">
    <div class="company">${esc(c.name || 'RAZÓN SOCIAL')}</div>
    ${c.nit ? `<div class="nit">NIT: ${esc(c.nit)}</div>` : ''}
    ${c.address ? `<div class="doc-sub">${esc(c.address)}${c.phone ? ` · Tel: ${esc(c.phone)}` : ''}</div>` : ''}
    <div class="doc-title">${esc(params.title)}</div>
    <div class="doc-sub">${esc(params.subtitle)} · Cifras expresadas en Pesos Colombianos (COP) · Estándar NIIF Colombia</div>
  </div>
  ${params.bodyHtml}
  <div class="signatures">
    <div class="sig-box">
      <div><strong>${esc(c.legal_representative_name || '_______________________________')}</strong></div>
      <div class="sig-role">Representante Legal</div>
      <div>${c.legal_representative_doc ? `Doc: ${esc(c.legal_representative_doc)}` : 'C.C. _______________________'}</div>
    </div>
    <div class="sig-box">
      <div><strong>${esc(c.accountant_name || '_______________________________')}</strong></div>
      <div class="sig-role">Contador Público</div>
      <div>T.P. No. ${esc(c.accountant_tp || '__________________')}</div>
    </div>
  </div>
  <div class="footer-note">Documento contable bajo NIIF Colombia generado por Frant ERP el ${esc(generatedAt)}</div>
</body>
</html>`);
  w.document.close();
}

export function printTrialBalancePdf(data: any) {
  const showThird = Boolean(data?.includeThirdParties);
  const rowsHtml = (data?.rows || [])
    .map(
      (r: any) => `
    <tr class="${r.is_subtotal ? 'subrow' : ''}">
      <td style="font-family:monospace;">${esc(r.puc_code)}</td>
      <td>${esc(r.account_name)}</td>
      ${showThird ? `<td>${esc(r.third_party_name || '')} ${r.third_party_doc_number ? `(${esc(r.third_party_doc_number)})` : ''}</td>` : ''}
      <td class="num">${fmtCop(r.opening_net)}</td>
      <td class="num">${fmtCop(r.period_debit)}</td>
      <td class="num">${fmtCop(r.period_credit)}</td>
      <td class="num">${fmtCop(r.closing_net)}</td>
    </tr>`
    )
    .join('');

  const t = data?.totals || {};
  const bodyHtml = `
    <table>
      <thead>
        <tr>
          <th>Cód. NIIF</th>
          <th>Cuenta NIIF</th>
          ${showThird ? '<th>Tercero</th>' : ''}
          <th class="num">Saldo Inicial</th>
          <th class="num">Débitos</th>
          <th class="num">Créditos</th>
          <th class="num">Saldo Final</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr class="totalrow">
          <td colspan="${showThird ? 3 : 2}">SUMAS IGUALES (DÉBITOS = CRÉDITOS)</td>
          <td class="num">D: ${fmtCop(t.openingDebit)} / C: ${fmtCop(t.openingCredit)}</td>
          <td class="num">${fmtCop(t.periodDebit)}</td>
          <td class="num">${fmtCop(t.periodCredit)}</td>
          <td class="num">D: ${fmtCop(t.closingDebit)} / C: ${fmtCop(t.closingCredit)}</td>
        </tr>
      </tbody>
    </table>`;

  openFormalNiifPrintWindow({
    title: 'Balance de Prueba NIIF',
    subtitle: `Del ${data?.dateFrom || ''} al ${data?.dateTo || ''}`,
    company: data?.company,
    bodyHtml,
  });
}

export function printIncomeStatementPdf(data: any) {
  const s = data?.summary || {};
  const accs: any[] = data?.accounts || [];
  const renderGroup = (title: string, groups: string[]) => {
    const items = accs.filter((a) => groups.includes(a.parent_group));
    if (items.length === 0) return '';
    return `
      <div class="section-title">${esc(title)}</div>
      <table>
        <thead><tr><th>Cód. NIIF</th><th>Cuenta NIIF</th><th class="num">Saldo Período</th></tr></thead>
        <tbody>
          ${items
            .map(
              (a) =>
                `<tr><td style="font-family:monospace;">${esc(a.puc_code)}</td><td>${esc(a.account_name)}</td><td class="num">${fmtCop(a.net_balance)}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>`;
  };

  const bodyHtml = `
    ${renderGroup('Ingresos Operacionales (Grupo 41)', ['41', '4175'])}
    ${renderGroup('Costos de Ventas y Producción (Clases 6 y 7)', ['61', '7'])}
    ${renderGroup('Gastos Operacionales de Administración y Ventas (Grupos 51 y 52)', ['51', '52'])}
    ${renderGroup('Otros Ingresos y Gastos No Operacionales (Grupos 42 y 53)', ['42', '53'])}
    <div class="section-title">Resumen Estado de Resultados Integral (Cascada NIIF)</div>
    <table>
      <tbody>
        <tr><td>Ingresos Operacionales Brutos (41)</td><td class="num">${fmtCop(s.operatingIncome)}</td></tr>
        <tr><td>(-) Devoluciones y Descuentos en Ventas (4175)</td><td class="num">-${fmtCop(s.salesReturns)}</td></tr>
        <tr class="subrow"><td>Ingresos Operacionales Netos</td><td class="num">${fmtCop(s.netOperatingRevenue)}</td></tr>
        <tr><td>(-) Costo de Ventas y Producción (6 / 7)</td><td class="num">-${fmtCop(s.totalCosts ?? s.costOfSales)}</td></tr>
        <tr class="subrow"><td>Utilidad Bruta (${s.grossMarginPct || 0}%)</td><td class="num">${fmtCop(s.grossProfit)}</td></tr>
        <tr><td>(-) Gastos de Administración (51)</td><td class="num">-${fmtCop(s.adminExpenses)}</td></tr>
        <tr><td>(-) Gastos de Ventas (52)</td><td class="num">-${fmtCop(s.salesExpenses)}</td></tr>
        <tr class="subrow"><td>Utilidad Operacional (EBIT)</td><td class="num">${fmtCop(s.operatingProfit)}</td></tr>
        <tr><td>(+) Otros Ingresos No Operacionales (42)</td><td class="num">${fmtCop(s.nonOperatingIncome)}</td></tr>
        <tr><td>(-) Gastos Financieros y Diversos (53)</td><td class="num">-${fmtCop(s.financialExpenses)}</td></tr>
        <tr class="totalrow"><td>UTILIDAD ANTES DE IMPUESTOS (${s.netMarginPct || 0}%)</td><td class="num">${fmtCop(s.netIncomeBeforeTaxes)}</td></tr>
      </tbody>
    </table>`;

  openFormalNiifPrintWindow({
    title: 'Estado de Resultados Integral (P&G NIIF)',
    subtitle: `Período: ${data?.period || ''} (${data?.dateFrom || ''} a ${data?.dateTo || ''})`,
    company: data?.company,
    bodyHtml,
  });
}

export function printBalanceSheetPdf(data: any) {
  const s = data?.summary || {};
  const renderSection = (title: string, rows: any[], totalLabel: string, totalVal: number) => `
    <div class="section-title">${esc(title)}</div>
    <table>
      <thead><tr><th>Cód. NIIF</th><th>Cuenta NIIF</th><th class="num">Saldo al Corte</th></tr></thead>
      <tbody>
        ${(rows || [])
          .map(
            (r) =>
              `<tr><td style="font-family:monospace;">${esc(r.puc_code)}</td><td>${esc(r.account_name)}</td><td class="num">${fmtCop(r.balance)}</td></tr>`
          )
          .join('')}
        <tr class="subrow"><td colspan="2">${esc(totalLabel)}</td><td class="num">${fmtCop(totalVal)}</td></tr>
      </tbody>
    </table>`;

  const bodyHtml = `
    ${renderSection('ACTIVOS (CLASE 1)', data?.assets || [], 'TOTAL ACTIVOS', s.totalAssets || 0)}
    ${renderSection('PASIVOS (CLASE 2)', data?.liabilities || [], 'TOTAL PASIVOS', s.totalLiabilities || 0)}
    ${renderSection(
      'PATRIMONIO (CLASE 3)',
      [
        ...(data?.equity || []),
        { puc_code: '3605', account_name: 'Resultado del Ejercicio Actual', balance: s.currentYearResult ?? s.netProfitAccumulated ?? 0 },
        ...(Math.abs(Number(s.priorYearsResult || 0)) > 0.01
          ? [{ puc_code: '3705', account_name: 'Resultados Acumulados Ejercicios Anteriores', balance: s.priorYearsResult }]
          : []),
      ],
      'TOTAL PATRIMONIO',
      s.totalEquity || 0
    )}
    <table style="margin-top:14px;">
      <tbody>
        <tr class="totalrow">
          <td>VERIFICACIÓN ECUACIÓN PATRIMONIAL (PASIVO + PATRIMONIO) · Dif: ${fmtCop(s.accountingDifference || 0)}</td>
          <td class="num">${fmtCop((s.totalLiabilities || 0) + (s.totalEquity || 0))}</td>
        </tr>
      </tbody>
    </table>`;

  openFormalNiifPrintWindow({
    title: 'Estado de Situación Financiera (Balance General NIIF)',
    subtitle: `Corte al ${data?.asOfDate || ''}`,
    company: data?.company,
    bodyHtml,
  });
}
