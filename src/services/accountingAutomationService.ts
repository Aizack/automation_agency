import crypto from 'node:crypto';
import { pool } from '../database/postgres';
import { getTenantLocalDateStr } from '../utils/dateTime';
import {
  createJournalEntry,
  ensureBankSubaccountForBank,
  isPeriodLocked,
  JournalLineInput,
  recordBankOpeningBalanceEntry,
  reverseEntryForSource,
} from './accountingService';
import { resolveExpenseCategoryMeta, seedAccountingAccountsForClient } from '../data/pucColombiaSeed';

async function resolveValidPucCode(clientId: string, candidate: string, fallback: string): Promise<string> {
  const cntRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM accounting_accounts WHERE client_id = $1`,
    [clientId]
  );
  if ((cntRes.rows[0]?.cnt || 0) === 0) {
    await seedAccountingAccountsForClient(clientId);
  }
  const res = await pool.query(
    `SELECT puc_code, allows_entries FROM accounting_accounts WHERE client_id = $1 AND puc_code = $2 LIMIT 1`,
    [clientId, candidate]
  );
  if (res.rows[0]?.allows_entries) return candidate;
  return fallback;
}

export function resolveSupportDocWithholdingPuc(expensePucCode: string): string {
  const code = String(expensePucCode || '').trim();
  if (code.startsWith('5110')) return '236515';
  if (code.startsWith('5135') || code.startsWith('5145')) return '236525';
  if (code.startsWith('5120')) return '236530';
  if (code.startsWith('5195') || code.startsWith('6135')) return '236540';
  return '236540';
}

async function resolveClientFiscalRegime(clientId: string): Promise<string> {
  const res = await pool.query(`SELECT COALESCE(tax_regime, 'no_responsable_iva') as tax_regime FROM clients WHERE id = $1 LIMIT 1`, [clientId]);
  return String(res.rows[0]?.tax_regime || 'no_responsable_iva').toLowerCase();
}

async function resolveBankPucForPayment(
  clientId: string,
  bankAccountId?: string | null,
  bankHint?: string | null,
  accountNumberHint?: string | null
): Promise<string> {
  if (bankAccountId) {
    const bRes = await pool.query(`SELECT * FROM business_bank_accounts WHERE id = $1 AND client_id = $2 LIMIT 1`, [bankAccountId, clientId]);
    if (bRes.rows.length > 0) {
      const b = bRes.rows[0];
      return b.puc_code || ensureBankSubaccountForBank({
        clientId,
        bankAccountId: b.id,
        bankName: b.bank_name,
        accountType: b.account_type,
        accountNumber: b.account_number,
      });
    }
  }
  if (accountNumberHint || bankHint) {
    const bRes = await pool.query(
      `SELECT * FROM business_bank_accounts
       WHERE client_id = $1 AND is_active = true
         AND (account_number = $2 OR LOWER(bank_name) = LOWER($3))
       LIMIT 1`,
      [clientId, accountNumberHint || '', bankHint || '']
    );
    if (bRes.rows.length > 0) {
      const b = bRes.rows[0];
      return b.puc_code || ensureBankSubaccountForBank({
        clientId,
        bankAccountId: b.id,
        bankName: b.bank_name,
        accountType: b.account_type,
        accountNumber: b.account_number,
      });
    }
  }
  const h = String(bankHint || '').toLowerCase();
  if (h.includes('nequi') || h.includes('daviplata') || h.includes('ahorro')) return '112005';
  return '111005';
}

async function resolveReceiptChannelPuc(
  clientId: string,
  paymentMethodRaw?: string | null,
  bankAccountId?: string | null,
  bankHint?: string | null,
  accountNumberHint?: string | null
): Promise<{ channelPuc: string; normalizedMethod: string }> {
  const m = String(paymentMethodRaw || 'efectivo').toLowerCase().trim();
  if (m === 'transferencia' || m.includes('transfer') || m === 'nequi' || m === 'daviplata' || m === 'pse') {
    const channelPuc = await resolveBankPucForPayment(clientId, bankAccountId, bankHint, accountNumberHint);
    return { channelPuc, normalizedMethod: m };
  }
  if (['tarjeta', 'tarjeta_credito', 'tarjeta_debito', 'bold', 'addi', 'sistecredito'].some((k) => m.includes(k))) {
    return { channelPuc: '111505', normalizedMethod: m };
  }
  return { channelPuc: '110505', normalizedMethod: m || 'efectivo' };
}

export async function hasActiveExpensePayablePayments(
  clientId: string,
  expenseId: string,
  paidAmount?: number | string | null
): Promise<boolean> {
  if (Number(paidAmount || 0) > 0) return true;
  const res = await pool.query(
    `SELECT 1 FROM accounting_entries
     WHERE client_id = $1
       AND source_type = 'payable_payment'
       AND reference_doc_type = 'expense'
       AND reference_doc_id = $2
       AND status = 'posted'
     LIMIT 1`,
    [clientId, expenseId]
  );
  return res.rows.length > 0;
}

/**
 * Evento #1: Factura de Venta FV (contado, transferencia, pasarela o crédito) + Costo de Ventas e Inventario.
 */
export async function recordInvoiceAccountingEntry(
  invoiceId: string,
  clientId: string,
  createdBy?: string | null,
  options?: { deferLaterInstallments?: boolean }
) {
  const invRes = await pool.query(
    `SELECT i.*,
            TO_CHAR(
              (i.created_at AT TIME ZONE COALESCE(NULLIF(current_setting('TIMEZONE', true), ''), 'UTC'))
              AT TIME ZONE COALESCE(c.timezone, 'America/Bogota'),
              'YYYY-MM-DD'
            ) AS entry_date_str
     FROM invoices i
     LEFT JOIN clients c ON c.id = i.client_id
     WHERE i.id = $1 AND i.client_id = $2
     LIMIT 1`,
    [invoiceId, clientId]
  );
  if (invRes.rows.length === 0) return null;
  const inv = invRes.rows[0];

  if (
    (inv.document_type && inv.document_type !== 'FV') ||
    String(inv.invoice_number || '').startsWith('DS-') ||
    ['cancelled', 'annulled', 'anulada'].includes(String(inv.status || '').toLowerCase())
  ) {
    return null;
  }

  const totalAmount = Math.round(Number(inv.total_amount || 0) * 100) / 100;
  if (totalAmount <= 0) return null;

  const entryDate = inv.entry_date_str || getTenantLocalDateStr('America/Bogota');
  const periodYm = entryDate.slice(0, 7);
  if (await isPeriodLocked(clientId, periodYm)) return null;

  const itemsRes = await pool.query(
    `SELECT ii.*, p.income_puc_code as prod_income_puc, p.inventory_puc_code as prod_inv_puc, p.cogs_puc_code as prod_cogs_puc
     FROM invoice_items ii
     LEFT JOIN products p ON ii.product_id = p.id
     WHERE ii.invoice_id = $1`,
    [invoiceId]
  );

  const instRes = options?.deferLaterInstallments
    ? await pool.query(
        `SELECT COALESCE(SUM(ii.paid_amount), 0)::numeric as paid_sum
         FROM invoice_installments ii
         LEFT JOIN clients c ON c.id = $2
         WHERE ii.invoice_id = $1
           AND ii.status NOT IN ('cancelled', 'annulled', 'anulada')
           AND COALESCE(ii.paid_amount, 0) > 0
           AND (
             ii.paid_at IS NULL
             OR TO_CHAR(
                  (ii.paid_at AT TIME ZONE COALESCE(NULLIF(current_setting('TIMEZONE', true), ''), 'UTC'))
                  AT TIME ZONE COALESCE(c.timezone, 'America/Bogota'),
                  'YYYY-MM-DD'
                ) <= $3
           )`,
        [invoiceId, clientId, entryDate]
      )
    : await pool.query(
        `SELECT COALESCE(SUM(paid_amount), 0)::numeric as paid_sum
         FROM invoice_installments
         WHERE invoice_id = $1 AND status NOT IN ('cancelled', 'annulled', 'anulada')`,
        [invoiceId]
      );
  const instPaid = Math.round(Number(instRes.rows[0]?.paid_sum || 0) * 100) / 100;

  const payMethod = String(inv.payment_method || 'efectivo').toLowerCase().trim();
  const isCredit = ['credito', 'crédito', 'cuotas', 'por_cuotas'].includes(payMethod);
  const paidNow = isCredit ? Math.min(totalAmount, instPaid) : totalAmount;
  const creditDue = Math.max(0, Math.round((totalAmount - paidNow) * 100) / 100);

  const thirdPartyName = inv.customer_name || 'Consumidor Final';
  const thirdPartyDocType = inv.customer_document_type || 'CC';
  const thirdPartyDocNumber = inv.customer_document_number || '222222222222';

  const lines: JournalLineInput[] = [];

  if (paidNow > 0) {
    let effectiveMethod = payMethod;
    let effectiveBankId: string | null = null;
    if (isCredit) {
      const downInstRes = await pool.query(
        `SELECT payment_method, bank_account_id
         FROM invoice_installments
         WHERE invoice_id = $1 AND status IN ('paid', 'partially_paid')
         ORDER BY CASE WHEN installment_number = 0 THEN 0 ELSE 1 END, paid_at DESC NULLS LAST
         LIMIT 1`,
        [invoiceId]
      );
      const downInst = downInstRes.rows[0];
      if (downInst) {
        const rawM = String(downInst.payment_method || '').toLowerCase().trim();
        effectiveMethod = ['credito', 'crédito', 'cuotas', 'por_cuotas', ''].includes(rawM) ? 'efectivo' : rawM;
        effectiveBankId = downInst.bank_account_id || null;
      } else {
        effectiveMethod = 'efectivo';
      }
    }
    const { channelPuc, normalizedMethod } = await resolveReceiptChannelPuc(
      clientId,
      effectiveMethod,
      effectiveBankId,
      isCredit ? null : inv.transfer_bank,
      isCredit ? null : inv.transfer_destination_account
    );
    lines.push({
      puc_code: channelPuc,
      debit: paidNow,
      credit: 0,
      third_party_name: thirdPartyName,
      third_party_doc_type: thirdPartyDocType,
      third_party_doc_number: thirdPartyDocNumber,
      line_notes: `Recaudo Factura ${inv.invoice_number} (${normalizedMethod})`,
    });
  }

  if (creditDue > 0) {
    lines.push({
      puc_code: '130505',
      debit: creditDue,
      credit: 0,
      third_party_name: thirdPartyName,
      third_party_doc_type: thirdPartyDocType,
      third_party_doc_number: thirdPartyDocNumber,
      line_notes: `Cartera pendiente Factura ${inv.invoice_number}`,
    });
  }

  // Ingresos por cuenta PUC (413501 / 413502 / 413503 / 416501) + Impuestos generados (240801 / 249505)
  const incomeByPuc = new Map<string, number>();
  let computedTax = Number(inv.tax_amount || 0);
  let hasInc = false;

  if (itemsRes.rows.length > 0) {
    let sumItemTaxes = 0;
    for (const it of itemsRes.rows) {
      const qty = Math.max(1, Number(it.quantity || 1));
      const itTax = Number(it.tax_amount || 0);
      const itSub = Number(it.subtotal || 0) > 0
        ? Number(it.subtotal)
        : Math.max(0, Number(it.price || 0) * qty - itTax);
      sumItemTaxes += itTax;
      if (String(it.tax_type || '').toLowerCase() === 'inc' || String(it.tax_type || '').toLowerCase() === 'impoconsumo') {
        hasInc = true;
      }
      const rawPuc = it.puc_income_code || it.prod_income_puc || (it.product_type === 'lens' ? '413502' : '413501');
      const validPuc = await resolveValidPucCode(clientId, rawPuc, '413501');
      incomeByPuc.set(validPuc, (incomeByPuc.get(validPuc) || 0) + itSub);
    }
    if (computedTax <= 0 && sumItemTaxes > 0) computedTax = sumItemTaxes;
  }

  computedTax = Math.round(computedTax * 100) / 100;
  let totalIncomeAllocated = 0;
  for (const val of incomeByPuc.values()) totalIncomeAllocated += val;

  const expectedIncome = Math.round((totalAmount - computedTax) * 100) / 100;
  if (incomeByPuc.size === 0) {
    if (expectedIncome > 0) {
      incomeByPuc.set('413501', expectedIncome);
    }
  } else {
    const residual = Math.round((expectedIncome - totalIncomeAllocated) * 100) / 100;
    if (Math.abs(residual) >= 0.01) {
      if (residual > 0) {
        const targetPuc = incomeByPuc.has('413501')
          ? '413501'
          : Array.from(incomeByPuc.entries()).sort((a, b) => b[1] - a[1])[0][0];
        incomeByPuc.set(targetPuc, Math.round(((incomeByPuc.get(targetPuc) || 0) + residual) * 100) / 100);
      } else if (totalIncomeAllocated > 0) {
        // Distribuir descuentos globales sobre las cuentas existentes para no perder el descuento ni descuadrar DB=CR
        let remainingDiscount = Math.abs(residual);
        const sortedEntries = Array.from(incomeByPuc.entries()).sort((a, b) => b[1] - a[1]);
        for (let i = 0; i < sortedEntries.length && remainingDiscount > 0.005; i++) {
          const [puc, curVal] = sortedEntries[i];
          if (curVal <= 0) continue;
          const rawShare =
            i === sortedEntries.length - 1
              ? remainingDiscount
              : Math.round(((curVal / totalIncomeAllocated) * Math.abs(residual)) * 100) / 100;
          const applied = Math.min(curVal, remainingDiscount, Math.max(0, rawShare));
          incomeByPuc.set(puc, Math.max(0, Math.round((curVal - applied) * 100) / 100));
          remainingDiscount = Math.round((remainingDiscount - applied) * 100) / 100;
        }
        if (remainingDiscount > 0.005) {
          for (const [puc, curVal] of Array.from(incomeByPuc.entries()).sort((a, b) => b[1] - a[1])) {
            if (remainingDiscount <= 0.005) break;
            const cut = Math.min(curVal, remainingDiscount);
            if (cut > 0) {
              incomeByPuc.set(puc, Math.round((curVal - cut) * 100) / 100);
              remainingDiscount = Math.round((remainingDiscount - cut) * 100) / 100;
            }
          }
        }
      }
    }
  }

  for (const [puc, amt] of incomeByPuc.entries()) {
    const cleanAmt = Math.round(amt * 100) / 100;
    if (cleanAmt > 0) {
      lines.push({
        puc_code: puc,
        debit: 0,
        credit: cleanAmt,
        third_party_name: thirdPartyName,
        third_party_doc_type: thirdPartyDocType,
        third_party_doc_number: thirdPartyDocNumber,
        base_amount: cleanAmt,
        line_notes: `Ingreso gravable/exento Factura ${inv.invoice_number}`,
      });
    }
  }

  if (computedTax > 0) {
    lines.push({
      puc_code: hasInc ? '249505' : '240801',
      debit: 0,
      credit: computedTax,
      third_party_name: thirdPartyName,
      third_party_doc_type: thirdPartyDocType,
      third_party_doc_number: thirdPartyDocNumber,
      base_amount: expectedIncome,
      tax_amount: computedTax,
      line_notes: `${hasInc ? 'INC' : 'IVA'} generado Factura ${inv.invoice_number}`,
    });
  }

  // Costo de Ventas e Inventario (613501 DB / 143501 CR)
  const itemCostSum = itemsRes.rows.reduce((s, it) => s + Number(it.cost_price || 0) * Math.max(1, Number(it.quantity || 1)), 0);
  const totalCost = Math.round(Math.max(itemCostSum, Number(inv.total_cost_amount || 0)) * 100) / 100;
  if (totalCost > 0) {
    lines.push(
      { puc_code: '613501', debit: totalCost, credit: 0, line_notes: `Costo de ventas Factura ${inv.invoice_number}` },
      { puc_code: '143501', debit: 0, credit: totalCost, line_notes: `Salida de inventario Factura ${inv.invoice_number}` }
    );
  }

  // Ajuste de redondeo exacto a nivel centavos para garantizar DB === CR
  const debSum = Math.round(lines.reduce((s, l) => s + l.debit, 0) * 100) / 100;
  const credSum = Math.round(lines.reduce((s, l) => s + l.credit, 0) * 100) / 100;
  const diff = Math.round((debSum - credSum) * 100) / 100;
  if (Math.abs(diff) > 0 && Math.abs(diff) <= 5) {
    const firstIncomeLine = lines.find((l) => l.credit > 0 && l.puc_code.startsWith('4'));
    if (firstIncomeLine) {
      firstIncomeLine.credit = Math.round((firstIncomeLine.credit + diff) * 100) / 100;
    }
  }

  return createJournalEntry({
    clientId,
    costCenterId: inv.branch_id || clientId,
    entryDate,
    sourceType: 'invoice',
    sourceId: invoiceId,
    description: `Causación Factura de Venta #${inv.invoice_number} - ${thirdPartyName}`,
    createdBy: createdBy || inv.seller_name || 'Sistema POS',
    lines,
  });
}

/**
 * Evento #2: Abono o recaudo de cuota de cartera (DB Caja/Banco/Pasarela vs CR 130505).
 */
export async function recordInstallmentPaymentEntry(params: {
  clientId: string;
  invoiceId: string;
  sourceId: string;
  amount: number;
  paymentMethod: string;
  bankAccountId?: string | null;
  paymentDate?: string;
  createdBy?: string | null;
}) {
  const { clientId, invoiceId, sourceId, amount, paymentMethod, bankAccountId, paymentDate, createdBy } = params;
  const cleanAmount = Math.round(Number(amount || 0) * 100) / 100;
  if (cleanAmount <= 0) return null;

  const invRes = await pool.query(
    `SELECT invoice_number, customer_name, customer_document_type, customer_document_number, branch_id
     FROM invoices WHERE id = $1 AND client_id = $2 LIMIT 1`,
    [invoiceId, clientId]
  );
  if (invRes.rows.length === 0) return null;
  const inv = invRes.rows[0];

  const effDate = paymentDate || getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(clientId, effDate.slice(0, 7))) return null;

  const { channelPuc: debitPuc, normalizedMethod: m } = await resolveReceiptChannelPuc(
    clientId,
    paymentMethod,
    bankAccountId
  );

  return createJournalEntry({
    clientId,
    costCenterId: inv.branch_id || clientId,
    entryDate: effDate,
    sourceType: 'installment_payment',
    sourceId,
    referenceDocType: 'invoice',
    referenceDocId: invoiceId,
    description: `Abono a cartera Factura #${inv.invoice_number} (${m})`,
    createdBy: createdBy || 'Cobros ERP',
    lines: [
      {
        puc_code: debitPuc,
        debit: cleanAmount,
        credit: 0,
        third_party_name: inv.customer_name,
        third_party_doc_type: inv.customer_document_type || 'CC',
        third_party_doc_number: inv.customer_document_number || '222222222222',
        line_notes: `Ingreso abono cartera #${inv.invoice_number}`,
      },
      {
        puc_code: '130505',
        debit: 0,
        credit: cleanAmount,
        third_party_name: inv.customer_name,
        third_party_doc_type: inv.customer_document_type || 'CC',
        third_party_doc_number: inv.customer_document_number || '222222222222',
        line_notes: `Reducción saldo cliente #${inv.invoice_number}`,
      },
    ],
  });
}

/**
 * Evento #3: Nota Crédito / Devolución en Venta.
 */
export async function recordCreditNoteAccountingEntry(params: {
  clientId: string;
  invoiceId: string;
  sourceId: string;
  amount: number;
  taxAmount?: number;
  refundMethod?: string;
  bankAccountId?: string | null;
  reason?: string;
  restockItems?: Array<{ productId?: string; quantity: number }>;
  createdBy?: string | null;
}) {
  const cleanTotal = Math.round(Number(params.amount || 0) * 100) / 100;
  if (cleanTotal <= 0) return null;
  const taxAmt = Math.round(Number(params.taxAmount || 0) * 100) / 100;
  const subAmt = Math.max(0, Math.round((cleanTotal - taxAmt) * 100) / 100);

  const invRes = await pool.query(
    `SELECT invoice_number, customer_name, customer_document_type, customer_document_number, branch_id
     FROM invoices WHERE id = $1 AND client_id = $2 LIMIT 1`,
    [params.invoiceId, params.clientId]
  );
  const inv = invRes.rows[0] || {};
  const today = getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(params.clientId, today.slice(0, 7))) {
    throw new Error(`El período contable ${today.slice(0, 7)} se encuentra cerrado y no permite registrar Notas Crédito.`);
  }

  // Detectar cuenta de impuesto real de la factura original (INC 2495xx vs IVA 240801)
  let taxReversePuc = '240801';
  if (taxAmt > 0) {
    const origTaxRes = await pool.query(
      `SELECT l.puc_code
       FROM accounting_entry_lines l
       JOIN accounting_entries ae ON ae.id = l.entry_id
       WHERE ae.client_id = $1
         AND ae.source_type = 'invoice'
         AND ae.source_id::text = $2
         AND ae.status = 'posted'
         AND (l.puc_code LIKE '2495%' OR l.puc_code = '240801')
       LIMIT 1`,
      [params.clientId, params.invoiceId]
    );
    if (origTaxRes.rows[0]?.puc_code) {
      taxReversePuc = String(origTaxRes.rows[0].puc_code);
    } else {
      const incItemRes = await pool.query(
        `SELECT 1 FROM invoice_items ii LEFT JOIN products p ON p.id = ii.product_id
         WHERE ii.invoice_id = $1 AND (UPPER(COALESCE(ii.tax_type, p.tax_type, '')) = 'INC' OR COALESCE(ii.tax_rate, p.tax_rate, 0) = 8)
         LIMIT 1`,
        [params.invoiceId]
      );
      if (incItemRes.rows.length > 0) {
        taxReversePuc = await resolveValidPucCode(params.clientId, '249501', '249505');
      }
    }
  }

  const rm = String(params.refundMethod || 'credito').toLowerCase().trim();
  let creditPuc = '130505';
  if (rm.includes('caja_menor')) creditPuc = '110510';
  else if (rm.includes('efectivo')) creditPuc = '110505';
  else if (rm.includes('tarjeta') || rm.includes('bold') || rm.includes('pasarela')) creditPuc = '111505';
  else if (rm.includes('transferencia') || rm.includes('banco')) creditPuc = await resolveBankPucForPayment(params.clientId, params.bankAccountId);

  const lines: JournalLineInput[] = [
    {
      puc_code: '417501',
      debit: subAmt,
      credit: 0,
      third_party_name: inv.customer_name || 'Cliente',
      third_party_doc_type: inv.customer_document_type || 'CC',
      third_party_doc_number: inv.customer_document_number || '222222222222',
      line_notes: `Devolución / NC Factura ${inv.invoice_number || params.invoiceId}`,
    },
  ];
  if (taxAmt > 0) {
    lines.push({
      puc_code: taxReversePuc,
      debit: taxAmt,
      credit: 0,
      third_party_name: inv.customer_name || 'Cliente',
      third_party_doc_type: inv.customer_document_type || 'CC',
      third_party_doc_number: inv.customer_document_number || '222222222222',
      tax_amount: taxAmt,
      line_notes: `Reversión ${taxReversePuc.startsWith('2495') ? 'INC' : 'IVA'} por Nota Crédito`,
    });
  }
  lines.push({
    puc_code: creditPuc,
    debit: 0,
    credit: cleanTotal,
    third_party_name: inv.customer_name || 'Cliente',
    third_party_doc_type: inv.customer_document_type || 'CC',
    third_party_doc_number: inv.customer_document_number || '222222222222',
    line_notes: params.reason || 'Nota crédito en ventas',
  });

  // Si hubo devolución física al inventario, revertir CMV (DB 1435xx / CR 6135xx)
  if (Array.isArray(params.restockItems) && params.restockItems.length > 0) {
    const costByPair = new Map<string, { invPuc: string; cogsPuc: string; cost: number }>();
    for (const rItem of params.restockItems) {
      const qty = Math.max(0, Number(rItem.quantity || 0));
      if (qty <= 0 || !rItem.productId) continue;
      const pRes = await pool.query(
        `SELECT COALESCE(NULLIF(ii.cost_price, 0), p.cost_price, 0) AS unit_cost,
                COALESCE(p.inventory_puc_code, '143501') AS inv_puc,
                COALESCE(p.cogs_puc_code, '613501') AS cogs_puc
         FROM products p
         LEFT JOIN invoice_items ii ON ii.product_id = p.id AND ii.invoice_id = $2
         WHERE p.id = $1 AND p.client_id = $3
         LIMIT 1`,
        [rItem.productId, params.invoiceId, params.clientId]
      );
      const row = pRes.rows[0];
      if (!row) continue;
      const itemCost = Math.round(Number(row.unit_cost || 0) * qty * 100) / 100;
      if (itemCost <= 0) continue;
      const invPuc = await resolveValidPucCode(params.clientId, row.inv_puc || '143501', '143501');
      const cogsPuc = await resolveValidPucCode(params.clientId, row.cogs_puc || '613501', '613501');
      const pairKey = `${invPuc}__${cogsPuc}`;
      const prev = costByPair.get(pairKey) || { invPuc, cogsPuc, cost: 0 };
      prev.cost = Math.round((prev.cost + itemCost) * 100) / 100;
      costByPair.set(pairKey, prev);
    }
    for (const { invPuc, cogsPuc, cost } of costByPair.values()) {
      if (cost > 0) {
        lines.push(
          { puc_code: invPuc, debit: cost, credit: 0, line_notes: `Reingreso inventario por Nota Crédito ${inv.invoice_number || ''}`.trim() },
          { puc_code: cogsPuc, debit: 0, credit: cost, line_notes: `Reversión CMV por Nota Crédito ${inv.invoice_number || ''}`.trim() }
        );
      }
    }
  }

  return createJournalEntry({
    clientId: params.clientId,
    costCenterId: inv.branch_id || params.clientId,
    entryDate: today,
    sourceType: 'credit_note',
    sourceId: params.sourceId,
    description: `Nota Crédito sobre Factura ${inv.invoice_number || params.invoiceId}`,
    createdBy: params.createdBy || 'Sistema ERP',
    lines,
  });
}

/**
 * Evento #4: Gasto Operativo (con regla IVA Responsable vs Mayor Valor y bloqueo anti-doble conteo Documentos Soporte).
 */
export async function recordExpenseAccountingEntry(expenseId: string, clientId: string, createdBy?: string | null) {
  const res = await pool.query(
    `SELECT *, TO_CHAR(COALESCE(expense_date, created_at::date), 'YYYY-MM-DD') as eff_date
     FROM monthly_fixed_expenses WHERE id = $1 AND client_id = $2 LIMIT 1`,
    [expenseId, clientId]
  );
  if (res.rows.length === 0) return null;
  const exp = res.rows[0];

  // Regla crítica #4: Documento soporte ya genera Evento #5
  if (exp.external_source === 'support_document' || exp.status === 'annulled') {
    return null;
  }

  const grossAmount = Math.round(Number(exp.amount || 0) * 100) / 100;
  if (grossAmount <= 0) return null;

  const effDate = exp.eff_date || getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(clientId, effDate.slice(0, 7))) return null;

  const regime = await resolveClientFiscalRegime(clientId);
  const meta = resolveExpenseCategoryMeta(exp.category);
  const debitPuc = await resolveValidPucCode(clientId, exp.puc_code || meta.puc_code, '529595');

  const accRes = await pool.query(`SELECT deductible_pct FROM accounting_accounts WHERE client_id = $1 AND puc_code = $2 LIMIT 1`, [clientId, debitPuc]);
  const deductiblePct = Number(accRes.rows[0]?.deductible_pct ?? 100);

  const taxAmt = Math.round(Number(exp.tax_amount || 0) * 100) / 100;
  const subtotalAmt = Number(exp.subtotal_amount || 0) > 0 ? Math.round(Number(exp.subtotal_amount) * 100) / 100 : Math.max(0, grossAmount - taxAmt);
  const whAmt = Math.round(Number(exp.withholding_amount || 0) * 100) / 100;
  const netPaid = Math.max(0, Math.round((grossAmount - whAmt) * 100) / 100);

  const tName = exp.third_party_name || undefined;
  const tDocType = exp.third_party_doc_type || (tName ? 'NIT' : undefined);
  const tDocNum = exp.third_party_doc_number || undefined;

  const lines: JournalLineInput[] = [];
  if (regime === 'responsable_iva' && taxAmt > 0 && deductiblePct > 0) {
    lines.push({
      puc_code: debitPuc,
      debit: subtotalAmt,
      credit: 0,
      third_party_name: tName,
      third_party_doc_type: tDocType,
      third_party_doc_number: tDocNum,
      base_amount: subtotalAmt,
      line_notes: `Gasto: ${exp.concept}`,
    });
    lines.push({
      puc_code: '240802',
      debit: taxAmt,
      credit: 0,
      third_party_name: tName,
      third_party_doc_type: tDocType,
      third_party_doc_number: tDocNum,
      base_amount: subtotalAmt,
      tax_amount: taxAmt,
      line_notes: `IVA descontable gasto ${exp.concept}`,
    });
  } else {
    lines.push({
      puc_code: debitPuc,
      debit: grossAmount,
      credit: 0,
      third_party_name: tName,
      third_party_doc_type: tDocType,
      third_party_doc_number: tDocNum,
      base_amount: grossAmount,
      line_notes: `Gasto bruto (IVA mayor valor/no aplica): ${exp.concept}`,
    });
  }

  if (whAmt > 0) {
    let whPuc = '236525';
    if (debitPuc.startsWith('5120')) whPuc = '236530';
    else if (debitPuc.startsWith('5110')) whPuc = '236515';
    else if (debitPuc.startsWith('5195')) whPuc = '236540';
    lines.push({
      puc_code: whPuc,
      debit: 0,
      credit: whAmt,
      third_party_name: tName,
      third_party_doc_type: tDocType,
      third_party_doc_number: tDocNum,
      base_amount: subtotalAmt,
      line_notes: `Retefuente practicada ${exp.concept}`,
    });
  }

  if (netPaid > 0) {
    const pm = String(exp.payment_method || 'transferencia').toLowerCase();
    let creditPuc = '111005';
    if (pm.includes('caja_menor')) creditPuc = '110510';
    else if (pm.includes('efectivo')) creditPuc = '110505';
    else if (pm.includes('por_pagar') || pm === 'credito' || pm === 'crédito') {
      if (debitPuc.startsWith('5120')) creditPuc = '233540';
      else if (debitPuc.startsWith('5110')) creditPuc = '233525';
      else if (debitPuc.startsWith('5135')) creditPuc = '233550';
      else creditPuc = '233595';
    } else creditPuc = await resolveBankPucForPayment(clientId, exp.bank_account_id);

    lines.push({
      puc_code: creditPuc,
      debit: 0,
      credit: netPaid,
      third_party_name: tName,
      third_party_doc_type: tDocType,
      third_party_doc_number: tDocNum,
      line_notes: `Pago neto gasto (${pm})`,
    });
  }

  const entry = await createJournalEntry({
    clientId,
    costCenterId: exp.branch_id || clientId,
    entryDate: effDate,
    sourceType: 'expense',
    sourceId: expenseId,
    description: `Causación Gasto: ${exp.concept}`,
    createdBy: createdBy || exp.created_by_user_name || 'Sistema ERP',
    lines,
  });

  if (entry?.id) {
    await pool.query(`UPDATE monthly_fixed_expenses SET accounting_entry_id = $1 WHERE id = $2`, [entry.id, expenseId]).catch(() => {});
  }
  return entry;
}

/**
 * Evento #6: Recepción de Orden de Compra (143501 + 240802 vs 236540 + 220505 / Banco).
 */
export async function recordPurchaseOrderAccountingEntry(poId: string, clientId: string, createdBy?: string | null) {
  const res = await pool.query(
    `SELECT po.*, s.name as supplier_name, s.document_type as supplier_doc_type, s.document_number as supplier_doc_num, s.dv as supplier_dv,
            TO_CHAR(
              (COALESCE(po.received_at, po.created_at) AT TIME ZONE COALESCE(NULLIF(current_setting('TIMEZONE', true), ''), 'UTC'))
              AT TIME ZONE COALESCE(c.timezone, 'America/Bogota'),
              'YYYY-MM-DD'
            ) as eff_date
     FROM purchase_orders po
     LEFT JOIN suppliers s ON po.supplier_id = s.id
     LEFT JOIN clients c ON c.id = po.client_id
     WHERE po.id = $1 AND po.client_id = $2 LIMIT 1`,
    [poId, clientId]
  );
  if (res.rows.length === 0) return null;
  const po = res.rows[0];
  if (!['recibido', 'received'].includes(String(po.status || '').toLowerCase())) return null;

  const grossTotal = Math.round(Number(po.total_amount || 0) * 100) / 100;
  if (grossTotal <= 0) return null;

  const effDate = po.eff_date || getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(clientId, effDate.slice(0, 7))) return null;

  const regime = await resolveClientFiscalRegime(clientId);
  const taxAmt = Math.round(Number(po.tax_amount || 0) * 100) / 100;
  const subAmt = Number(po.subtotal || 0) > 0 ? Math.round(Number(po.subtotal) * 100) / 100 : Math.max(0, grossTotal - taxAmt);
  const whAmt = Math.round(Number(po.withholding_amount || 0) * 100) / 100;
  const netPayable = Math.max(0, Math.round((grossTotal - whAmt) * 100) / 100);

  const lines: JournalLineInput[] = [];
  if (regime === 'responsable_iva' && taxAmt > 0) {
    lines.push({
      puc_code: '143501',
      debit: subAmt,
      credit: 0,
      third_party_name: po.supplier_name || 'Proveedor',
      third_party_doc_type: po.supplier_doc_type || 'NIT',
      third_party_doc_number: po.supplier_doc_num || undefined,
      third_party_dv: po.supplier_dv || undefined,
      base_amount: subAmt,
      line_notes: `Ingreso Inventario OC ${po.order_number}`,
    });
    lines.push({
      puc_code: '240802',
      debit: taxAmt,
      credit: 0,
      third_party_name: po.supplier_name || 'Proveedor',
      third_party_doc_type: po.supplier_doc_type || 'NIT',
      third_party_doc_number: po.supplier_doc_num || undefined,
      base_amount: subAmt,
      tax_amount: taxAmt,
      line_notes: `IVA descontable compra OC ${po.order_number}`,
    });
  } else {
    lines.push({
      puc_code: '143501',
      debit: grossTotal,
      credit: 0,
      third_party_name: po.supplier_name || 'Proveedor',
      third_party_doc_type: po.supplier_doc_type || 'NIT',
      third_party_doc_number: po.supplier_doc_num || undefined,
      third_party_dv: po.supplier_dv || undefined,
      line_notes: `Ingreso Inventario bruto OC ${po.order_number}`,
    });
  }

  if (whAmt > 0) {
    lines.push({
      puc_code: '236540',
      debit: 0,
      credit: whAmt,
      third_party_name: po.supplier_name || 'Proveedor',
      third_party_doc_type: po.supplier_doc_type || 'NIT',
      third_party_doc_number: po.supplier_doc_num || undefined,
      base_amount: subAmt,
      line_notes: `Retefuente Compras OC ${po.order_number}`,
    });
  }

  if (netPayable > 0) {
    let creditPuc = '220505';
    if (po.payment_status === 'paid' || po.payment_status === 'pagado') {
      creditPuc = String(po.payment_method || '').includes('efectivo') ? '110505' : await resolveBankPucForPayment(clientId, po.bank_account_id);
    }
    lines.push({
      puc_code: creditPuc,
      debit: 0,
      credit: netPayable,
      third_party_name: po.supplier_name || 'Proveedor',
      third_party_doc_type: po.supplier_doc_type || 'NIT',
      third_party_doc_number: po.supplier_doc_num || undefined,
      third_party_dv: po.supplier_dv || undefined,
      line_notes: `Obligación Proveedor OC ${po.order_number}`,
    });
  }

  return createJournalEntry({
    clientId,
    entryDate: effDate,
    sourceType: 'purchase_order',
    sourceId: poId,
    description: `Recepción Orden de Compra ${po.order_number} - ${po.supplier_name || 'Proveedor'}`,
    createdBy: createdBy || 'Compras ERP',
    lines,
  });
}

/**
 * Evento #7: Costo de Trabajo de Laboratorio Óptico (613502 DB vs 220510 CR).
 */
export async function recordLabJobAccountingEntry(labJobId: string, clientId: string, createdBy?: string | null) {
  const res = await pool.query(
    `SELECT l.*, s.name as supplier_name, s.document_type as supplier_doc_type, s.document_number as supplier_doc_num,
            TO_CHAR(COALESCE(l.sent_at::date, l.created_at::date), 'YYYY-MM-DD') as eff_date
     FROM lab_jobs l
     LEFT JOIN suppliers s ON l.supplier_id = s.id
     WHERE l.id = $1 AND l.client_id = $2 LIMIT 1`,
    [labJobId, clientId]
  );
  if (res.rows.length === 0) return null;
  const job = res.rows[0];
  const labCost = Math.round(Number(job.lab_cost || 0) * 100) / 100;
  if (labCost <= 0 || String(job.status || '') === 'cancelled') return null;

  const effDate = job.eff_date || getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(clientId, effDate.slice(0, 7))) return null;

  return createJournalEntry({
    clientId,
    entryDate: effDate,
    sourceType: 'lab_job',
    sourceId: labJobId,
    description: `Costo Laboratorio Lentes (${job.product_name || 'Orden'}) - ${job.supplier_name || 'Laboratorio'}`,
    createdBy: createdBy || 'Laboratorio ERP',
    lines: [
      {
        puc_code: '613502',
        debit: labCost,
        credit: 0,
        third_party_name: job.supplier_name || 'Laboratorio',
        third_party_doc_type: job.supplier_doc_type || 'NIT',
        third_party_doc_number: job.supplier_doc_num || undefined,
        line_notes: `Costo lab ${job.product_name || ''}`,
      },
      {
        puc_code: '220510',
        debit: 0,
        credit: labCost,
        third_party_name: job.supplier_name || 'Laboratorio',
        third_party_doc_type: job.supplier_doc_type || 'NIT',
        third_party_doc_number: job.supplier_doc_num || undefined,
        line_notes: `CxP Laboratorio ${job.lab_invoice_number || ''}`.trim(),
      },
    ],
  });
}

/**
 * Evento #10: Conciliación / Dispersión de Pasarela (Bold, Datáfono, Addi, Sistecrédito) 111505 -> Banco + Comisiones + Retenciones.
 */
export async function recordGatewaySettlementEntry(params: {
  clientId: string;
  settlementDate: string;
  bankAccountId: string;
  grossAmount: number;
  netDeposit: number;
  commissionAmount: number;
  retefuenteAmount?: number;
  reteivaAmount?: number;
  reteicaAmount?: number;
  gatewayName?: string;
  gatewayPucCode?: string;
  reference?: string;
  lineIdsToReconcile?: string[];
  createdBy?: string | null;
}) {
  const gross = Math.round(Number(params.grossAmount || 0) * 100) / 100;
  const net = Math.round(Number(params.netDeposit || 0) * 100) / 100;
  const comm = Math.round(Number(params.commissionAmount || 0) * 100) / 100;
  const rf = Math.round(Number(params.retefuenteAmount || 0) * 100) / 100;
  const rIva = Math.round(Number(params.reteivaAmount || 0) * 100) / 100;
  const rIca = Math.round(Number(params.reteicaAmount || 0) * 100) / 100;

  const sumDebits = Math.round((net + comm + rf + rIva + rIca) * 100) / 100;
  if (gross <= 0 || Math.abs(sumDebits - gross) > 10) {
    throw new Error(`Dispersión descuadrada: Depósito (${net}) + Comisiones (${comm}) + Retenciones (${rf + rIva + rIca}) != Bruto Pasarela (${gross}).`);
  }

  const bankPuc = await resolveBankPucForPayment(params.clientId, params.bankAccountId);
  const gatewayTransitPuc = await resolveValidPucCode(params.clientId, params.gatewayPucCode || '111505', '111505');
  const lines: JournalLineInput[] = [];
  const gwLabel = params.gatewayName || 'Pasarela / Datáfono';

  if (net > 0) lines.push({ puc_code: bankPuc, debit: net, credit: 0, third_party_name: gwLabel, line_notes: `Ingreso neto dispersión ${gwLabel} ${params.reference || ''}`.trim() });
  if (comm > 0) lines.push({ puc_code: '530515', debit: comm, credit: 0, third_party_name: gwLabel, line_notes: `Comisión ${gwLabel}` });
  if (rf > 0) lines.push({ puc_code: '135515', debit: rf, credit: 0, third_party_name: gwLabel, line_notes: `Retefuente ${gwLabel}` });
  if (rIva > 0) lines.push({ puc_code: '135517', debit: rIva, credit: 0, third_party_name: gwLabel, line_notes: `ReteIVA ${gwLabel}` });
  if (rIca > 0) lines.push({ puc_code: '135518', debit: rIca, credit: 0, third_party_name: gwLabel, line_notes: `ReteICA ${gwLabel}` });

  // Ajustar diferencia de redondeo menor si existe
  const diff = Math.round((gross - sumDebits) * 100) / 100;
  if (Math.abs(diff) > 0 && Math.abs(diff) <= 10) {
    lines[0].debit = Math.round((lines[0].debit + diff) * 100) / 100;
  }

  lines.push({
    puc_code: gatewayTransitPuc,
    debit: 0,
    credit: gross,
    third_party_name: gwLabel,
    line_notes: `Cruce recaudo por conciliar ${gwLabel}`,
  });

  const sourceId = crypto.randomUUID();
  const entry = await createJournalEntry({
    clientId: params.clientId,
    entryDate: params.settlementDate,
    sourceType: 'gateway_settlement',
    sourceId,
    description: `Conciliación Dispersión ${gwLabel} ${params.reference ? `Ref: ${params.reference}` : ''}`.trim(),
    createdBy: params.createdBy || 'Tesorería ERP',
    lines,
    skipIfExists: false,
  });

  if (Array.isArray(params.lineIdsToReconcile) && params.lineIdsToReconcile.length > 0) {
    await pool.query(
      `UPDATE accounting_entry_lines SET is_reconciled = true WHERE client_id = $1 AND id = ANY($2::uuid[])`,
      [params.clientId, params.lineIdsToReconcile]
    );
  }
  return entry;
}

/**
 * Eventos #11 y #13: Desembolso de préstamo (2105) e Inversión inicial CAPEX (15xx).
 */
export async function recordLoanDisbursementEntry(loanId: string, clientId: string, createdBy?: string | null) {
  const res = await pool.query(`SELECT *, TO_CHAR(COALESCE(disbursement_date, created_at::date), 'YYYY-MM-DD') as eff_date FROM enterprise_loans WHERE id = $1 AND client_id = $2 LIMIT 1`, [loanId, clientId]);
  if (res.rows.length === 0) return null;
  const loan = res.rows[0];
  const amt = Math.round(Number(loan.loan_amount || 0) * 100) / 100;
  if (amt <= 0) return null;

  const effDate = loan.eff_date || getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(clientId, effDate.slice(0, 7))) return null;

  const bankPuc = await resolveBankPucForPayment(clientId, loan.bank_account_id, loan.bank_name);
  const loanPuc = await resolveValidPucCode(clientId, loan.puc_code || '210510', '210510');

  const entry = await createJournalEntry({
    clientId,
    entryDate: effDate,
    sourceType: 'loan_disbursement',
    sourceId: loanId,
    description: `Desembolso Crédito Financiero - ${loan.bank_name}`,
    createdBy: createdBy || 'Planeación ERP',
    lines: [
      { puc_code: bankPuc, debit: amt, credit: 0, third_party_name: loan.bank_name, third_party_doc_number: loan.creditor_nit || undefined, line_notes: `Ingreso desembolso ${loan.bank_name}` },
      { puc_code: loanPuc, debit: 0, credit: amt, third_party_name: loan.bank_name, third_party_doc_number: loan.creditor_nit || undefined, line_notes: `Obligación financiera ${loan.term_months} cuotas` },
    ],
  });

  if (entry?.id) {
    await pool.query(`UPDATE enterprise_loans SET linked_entry_id = $1 WHERE id = $2`, [entry.id, loanId]).catch(() => {});
  }
  return entry;
}

export async function recordLoanPaymentEntry(params: {
  clientId: string;
  loanId: string;
  principalAmount: number;
  interestAmount: number;
  bankAccountId?: string | null;
  paymentDate?: string;
  createdBy?: string | null;
}) {
  const res = await pool.query(`SELECT * FROM enterprise_loans WHERE id = $1 AND client_id = $2 LIMIT 1`, [params.loanId, params.clientId]);
  if (res.rows.length === 0) throw new Error('Préstamo no encontrado.');
  const loan = res.rows[0];

  const cap = Math.round(Number(params.principalAmount || 0) * 100) / 100;
  const intr = Math.round(Number(params.interestAmount || 0) * 100) / 100;
  const total = Math.round((cap + intr) * 100) / 100;
  if (total <= 0) throw new Error('El abono al préstamo debe ser mayor a cero.');

  const effDate = params.paymentDate || getTenantLocalDateStr('America/Bogota');
  const bankPuc = await resolveBankPucForPayment(params.clientId, params.bankAccountId || loan.bank_account_id, loan.bank_name);
  const loanPuc = await resolveValidPucCode(params.clientId, loan.puc_code || '210510', '210510');

  const lines: JournalLineInput[] = [];
  if (cap > 0) lines.push({ puc_code: loanPuc, debit: cap, credit: 0, third_party_name: loan.bank_name, third_party_doc_number: loan.creditor_nit || undefined, line_notes: `Abono capital ${loan.bank_name}` });
  if (intr > 0) lines.push({ puc_code: '530520', debit: intr, credit: 0, third_party_name: loan.bank_name, third_party_doc_number: loan.creditor_nit || undefined, base_amount: intr, line_notes: `Intereses ${loan.bank_name}` });
  lines.push({ puc_code: bankPuc, debit: 0, credit: total, third_party_name: loan.bank_name, line_notes: `Pago cuota crédito ${loan.bank_name}` });

  return createJournalEntry({
    clientId: params.clientId,
    entryDate: effDate,
    sourceType: 'loan_payment',
    sourceId: crypto.randomUUID(),
    referenceDocType: 'loan',
    referenceDocId: params.loanId,
    description: `Pago Cuota Préstamo - ${loan.bank_name}`,
    createdBy: params.createdBy || 'Tesorería ERP',
    lines,
    skipIfExists: false,
  });
}

/**
 * Pago / Abono a Cuenta por Pagar (CxP Proveedores 2205 / Costos y Gastos 2335) vs Banco o Caja.
 */
export async function recordPayablePaymentEntry(params: {
  clientId: string;
  payableType: 'expense' | 'purchase_order' | 'support_document' | 'manual';
  payableId?: string | null;
  payablePucCode?: string;
  amount: number;
  paymentMethod: string;
  bankAccountId?: string | null;
  thirdPartyName?: string | null;
  thirdPartyDocType?: string | null;
  thirdPartyDocNumber?: string | null;
  paymentDate?: string;
  notes?: string | null;
  createdBy?: string | null;
}) {
  const cleanAmount = Math.round(Number(params.amount || 0) * 100) / 100;
  if (cleanAmount <= 0) throw new Error('El monto del pago CxP debe ser mayor a cero.');

  const effDate = params.paymentDate && /^\d{4}-\d{2}-\d{2}/.test(params.paymentDate)
    ? params.paymentDate.slice(0, 10)
    : getTenantLocalDateStr('America/Bogota');

  if (await isPeriodLocked(params.clientId, effDate.slice(0, 7))) {
    throw new Error(`El período contable ${effDate.slice(0, 7)} se encuentra cerrado y no permite pagos CxP.`);
  }

  let debitPuc = params.payablePucCode || (params.payableType === 'purchase_order' ? '220505' : '233595');
  let thirdName = params.thirdPartyName || undefined;
  let thirdDocType = params.thirdPartyDocType || 'NIT';
  let thirdDocNum = params.thirdPartyDocNumber || undefined;
  let refLabel = '';

  if (params.payableType === 'expense' && params.payableId) {
    const expRes = await pool.query(
      `SELECT id, concept, status, payment_status, payment_method, amount, withholding_amount, paid_amount,
              puc_code, third_party_name, third_party_doc_type, third_party_doc_number
       FROM monthly_fixed_expenses WHERE id = $1 AND client_id = $2 LIMIT 1`,
      [params.payableId, params.clientId]
    );
    const e = expRes.rows[0];
    if (!e) throw new Error('Gasto por pagar no encontrado.');
    if (String(e.status || 'active').toLowerCase() === 'annulled') {
      throw new Error('No se puede abonar CxP a un gasto que ya fue anulado.');
    }
    const effPayStatus = String(
      e.payment_status ||
        (['por_pagar', 'credito', 'crédito'].includes(String(e.payment_method || '').toLowerCase().trim())
          ? 'por_pagar'
          : 'pagado')
    ).toLowerCase();
    const netPayable = Math.max(0, Number(e.amount || 0) - Number(e.withholding_amount || 0));
    const remaining = Math.max(0, Math.round((netPayable - Number(e.paid_amount || 0)) * 100) / 100);
    if (effPayStatus !== 'por_pagar' || remaining <= 0.01) {
      throw new Error('Este gasto no tiene saldo pendiente por pagar.');
    }
    if (cleanAmount > remaining + 1) {
      throw new Error(`El pago ($${cleanAmount.toLocaleString('es-CO')}) supera el saldo pendiente del gasto ($${remaining.toLocaleString('es-CO')}).`);
    }

    thirdName = thirdName || e.third_party_name || undefined;
    thirdDocType = e.third_party_doc_type || thirdDocType;
    thirdDocNum = thirdDocNum || e.third_party_doc_number || undefined;
    refLabel = e.concept;
    if (!params.payablePucCode) {
      const expPuc = String(e.puc_code || '');
      if (expPuc.startsWith('5120')) debitPuc = '233540';
      else if (expPuc.startsWith('5110')) debitPuc = '233525';
      else if (expPuc.startsWith('5135')) debitPuc = '233550';
      else debitPuc = '233595';
    }
  } else if (params.payableType === 'purchase_order' && params.payableId) {
    const poRes = await pool.query(
      `SELECT po.id, po.order_number, po.supplier_invoice_number, po.status, po.payment_status,
              po.total_amount, po.withholding_amount, po.paid_amount,
              s.name AS sup_name, s.document_type, s.document_number
       FROM purchase_orders po
       LEFT JOIN suppliers s ON po.supplier_id = s.id
       WHERE po.id = $1 AND po.client_id = $2 LIMIT 1`,
      [params.payableId, params.clientId]
    );
    const po = poRes.rows[0];
    if (!po) throw new Error('Orden de compra no encontrada.');
    if (['annulled', 'cancelled', 'anulada'].includes(String(po.status || '').toLowerCase())) {
      throw new Error('No se puede abonar CxP a una orden de compra anulada.');
    }
    const effPoStatus = String(po.payment_status || 'por_pagar').toLowerCase();
    const netPoPayable = Math.max(0, Number(po.total_amount || 0) - Number(po.withholding_amount || 0));
    const remainingPo = Math.max(0, Math.round((netPoPayable - Number(po.paid_amount || 0)) * 100) / 100);
    if (effPoStatus !== 'por_pagar' || remainingPo <= 0.01) {
      throw new Error('Esta orden de compra no tiene saldo pendiente por pagar.');
    }
    if (cleanAmount > remainingPo + 1) {
      throw new Error(`El pago ($${cleanAmount.toLocaleString('es-CO')}) supera el saldo pendiente de la orden ($${remainingPo.toLocaleString('es-CO')}).`);
    }

    thirdName = thirdName || po.sup_name || undefined;
    thirdDocType = po.document_type || thirdDocType;
    thirdDocNum = thirdDocNum || po.document_number || undefined;
    refLabel = po.supplier_invoice_number || po.order_number || 'OC';
    if (!params.payablePucCode) debitPuc = '220505';
  } else if (params.payableType === 'support_document' && params.payableId) {
    const dsRes = await pool.query(
      `SELECT id, document_number, concept, status, payment_status, payment_method,
              COALESCE(NULLIF(total_amount, 0), net_payable_amount) AS net_total,
              COALESCE(paid_amount, 0) AS paid_amount,
              puc_code, provider_name, provider_doc_type, provider_doc_number
       FROM support_documents WHERE id = $1 AND client_id = $2 LIMIT 1`,
      [params.payableId, params.clientId]
    );
    const ds = dsRes.rows[0];
    if (!ds) throw new Error('Documento Soporte por pagar no encontrado.');
    if (String(ds.status || '').toLowerCase() === 'annulled') {
      throw new Error('No se puede abonar CxP a un Documento Soporte anulado.');
    }
    const effDsStatus = String(
      ds.payment_status ||
        (['por_pagar', 'credito'].includes(String(ds.payment_method || '').toLowerCase().trim())
          ? 'por_pagar'
          : 'pagado')
    ).toLowerCase();
    const remainingDs = Math.max(0, Math.round((Number(ds.net_total || 0) - Number(ds.paid_amount || 0)) * 100) / 100);
    if (effDsStatus !== 'por_pagar' || remainingDs <= 0.01) {
      throw new Error('Este Documento Soporte no tiene saldo pendiente por pagar.');
    }
    if (cleanAmount > remainingDs + 1) {
      throw new Error(`El pago ($${cleanAmount.toLocaleString('es-CO')}) supera el saldo pendiente del Documento Soporte ($${remainingDs.toLocaleString('es-CO')}).`);
    }
    thirdName = thirdName || ds.provider_name || undefined;
    thirdDocType = ds.provider_doc_type || thirdDocType;
    thirdDocNum = thirdDocNum || ds.provider_doc_number || undefined;
    refLabel = `${ds.document_number} - ${ds.concept}`;
    if (!params.payablePucCode) {
      const dsPuc = String(ds.puc_code || '');
      debitPuc = dsPuc.startsWith('5110')
        ? '233525'
        : dsPuc.startsWith('5120')
          ? '233540'
          : dsPuc.startsWith('5135')
            ? '233550'
            : '233595';
    }
  }

  debitPuc = await resolveValidPucCode(params.clientId, debitPuc, params.payableType === 'purchase_order' ? '220505' : '233595');

  const pm = String(params.paymentMethod || 'transferencia').toLowerCase().trim();
  let creditPuc = '111005';
  if (pm.includes('caja_menor')) creditPuc = '110510';
  else if (pm.includes('efectivo')) creditPuc = '110505';
  else creditPuc = await resolveBankPucForPayment(params.clientId, params.bankAccountId);

  // Actualización atómica previa contra sobrepago por concurrencia
  if (params.payableType === 'expense' && params.payableId) {
    const updRes = await pool.query(
      `UPDATE monthly_fixed_expenses
       SET paid_amount = COALESCE(paid_amount, 0) + $3,
           payment_status = CASE
             WHEN (COALESCE(paid_amount, 0) + $3) >= (GREATEST(0, COALESCE(amount, 0) - COALESCE(withholding_amount, 0)) - 1)
               THEN 'pagado'
             ELSE 'por_pagar'
           END,
           paid_at = CASE
             WHEN (COALESCE(paid_amount, 0) + $3) >= (GREATEST(0, COALESCE(amount, 0) - COALESCE(withholding_amount, 0)) - 1)
               THEN CURRENT_TIMESTAMP
             ELSE paid_at
           END
       WHERE id = $1 AND client_id = $2
         AND COALESCE(status, 'active') != 'annulled'
         AND COALESCE(payment_status, CASE WHEN LOWER(COALESCE(payment_method, '')) IN ('por_pagar', 'credito', 'crédito') THEN 'por_pagar' ELSE 'pagado' END) = 'por_pagar'
         AND (COALESCE(paid_amount, 0) + $3) <= (GREATEST(0, COALESCE(amount, 0) - COALESCE(withholding_amount, 0)) + 1)
       RETURNING id`,
      [params.payableId, params.clientId, cleanAmount]
    );
    if (updRes.rows.length === 0) {
      throw new Error('Conflicto de concurrencia o saldo insuficiente al aplicar el pago al gasto CxP.');
    }
  } else if (params.payableType === 'purchase_order' && params.payableId) {
    const updPoRes = await pool.query(
      `UPDATE purchase_orders
       SET paid_amount = COALESCE(paid_amount, 0) + $4,
           payment_status = CASE
             WHEN (COALESCE(paid_amount, 0) + $4) >= (GREATEST(0, COALESCE(total_amount, 0) - COALESCE(withholding_amount, 0)) - 1)
               THEN 'pagado'
             ELSE 'por_pagar'
           END,
           bank_account_id = COALESCE($3, bank_account_id)
       WHERE id = $1 AND client_id = $2
         AND LOWER(COALESCE(status, '')) NOT IN ('annulled', 'cancelled', 'anulada')
         AND COALESCE(payment_status, 'por_pagar') = 'por_pagar'
         AND (COALESCE(paid_amount, 0) + $4) <= (GREATEST(0, COALESCE(total_amount, 0) - COALESCE(withholding_amount, 0)) + 1)
       RETURNING id`,
      [params.payableId, params.clientId, params.bankAccountId || null, cleanAmount]
    );
    if (updPoRes.rows.length === 0) {
      throw new Error('Conflicto de concurrencia o saldo insuficiente al aplicar el pago a la orden de compra.');
    }
  } else if (params.payableType === 'support_document' && params.payableId) {
    const updDsRes = await pool.query(
      `UPDATE support_documents
       SET paid_amount = COALESCE(paid_amount, 0) + $3,
           payment_status = CASE
             WHEN (COALESCE(paid_amount, 0) + $3) >= (COALESCE(NULLIF(total_amount, 0), net_payable_amount) - 1)
               THEN 'pagado'
             ELSE 'por_pagar'
           END,
           paid_at = CASE
             WHEN (COALESCE(paid_amount, 0) + $3) >= (COALESCE(NULLIF(total_amount, 0), net_payable_amount) - 1)
               THEN CURRENT_TIMESTAMP
             ELSE paid_at
           END
       WHERE id = $1 AND client_id = $2
         AND COALESCE(status, 'registered') != 'annulled'
         AND COALESCE(payment_status, 'por_pagar') = 'por_pagar'
         AND (COALESCE(paid_amount, 0) + $3) <= (COALESCE(NULLIF(total_amount, 0), net_payable_amount) + 1)
       RETURNING id`,
      [params.payableId, params.clientId, cleanAmount]
    );
    if (updDsRes.rows.length === 0) {
      throw new Error('Conflicto de concurrencia o saldo insuficiente al aplicar el pago al Documento Soporte.');
    }
  }

  try {
    return await createJournalEntry({
      clientId: params.clientId,
      entryDate: effDate,
      sourceType: 'payable_payment',
      sourceId: crypto.randomUUID(),
      referenceDocType: params.payableType,
      referenceDocId: params.payableId || null,
      description: `Pago CxP ${refLabel || thirdName || debitPuc}`.trim(),
      createdBy: params.createdBy || 'Tesorería ERP',
      lines: [
        {
          puc_code: debitPuc,
          debit: cleanAmount,
          credit: 0,
          third_party_name: thirdName,
          third_party_doc_type: thirdDocType,
          third_party_doc_number: thirdDocNum,
          line_notes: params.notes || `Cancelación / Abono CxP ${refLabel || ''}`.trim(),
        },
        {
          puc_code: creditPuc,
          debit: 0,
          credit: cleanAmount,
          third_party_name: thirdName,
          third_party_doc_type: thirdDocType,
          third_party_doc_number: thirdDocNum,
          line_notes: `Egreso pago CxP (${pm})`,
        },
      ],
      skipIfExists: false,
    });
  } catch (err) {
    if (params.payableType === 'expense' && params.payableId) {
      await pool.query(
        `UPDATE monthly_fixed_expenses
         SET paid_amount = GREATEST(0, COALESCE(paid_amount, 0) - $3),
             payment_status = CASE
               WHEN GREATEST(0, COALESCE(paid_amount, 0) - $3) >= (GREATEST(0, COALESCE(amount, 0) - COALESCE(withholding_amount, 0)) - 1) THEN 'pagado'
               ELSE 'por_pagar'
             END,
             paid_at = CASE WHEN GREATEST(0, COALESCE(paid_amount, 0) - $3) >= (GREATEST(0, COALESCE(amount, 0) - COALESCE(withholding_amount, 0)) - 1) THEN paid_at ELSE NULL END
         WHERE id = $1 AND client_id = $2`,
        [params.payableId, params.clientId, cleanAmount]
      ).catch(() => {});
    } else if (params.payableType === 'support_document' && params.payableId) {
      await pool.query(
        `UPDATE support_documents
         SET paid_amount = GREATEST(0, COALESCE(paid_amount, 0) - $3),
             payment_status = 'por_pagar',
             paid_at = NULL
         WHERE id = $1 AND client_id = $2`,
        [params.payableId, params.clientId, cleanAmount]
      ).catch(() => {});
    } else if (params.payableType === 'purchase_order' && params.payableId) {
      await pool.query(
        `UPDATE purchase_orders
         SET paid_amount = GREATEST(0, COALESCE(paid_amount, 0) - $3),
             payment_status = CASE
               WHEN GREATEST(0, COALESCE(paid_amount, 0) - $3) >= (GREATEST(0, COALESCE(total_amount, 0) - COALESCE(withholding_amount, 0)) - 1) THEN 'pagado'
               ELSE 'por_pagar'
             END
         WHERE id = $1 AND client_id = $2`,
        [params.payableId, params.clientId, cleanAmount]
      ).catch(() => {});
    }
    throw err;
  }
}

export async function recordPayrollAccountingEntry(payrollRunId: string, clientId: string, createdBy?: string | null) {
  const runRes = await pool.query(`SELECT * FROM payroll_runs WHERE id = $1 AND client_id = $2 LIMIT 1`, [payrollRunId, clientId]);
  if (runRes.rows.length === 0) return null;
  const run = runRes.rows[0];
  if (run.status === 'annulled') return null;

  const [yStr, mStr] = String(run.period_month_year).split('-');
  const lastDay = new Date(Number(yStr), Number(mStr), 0).getDate();
  const entryDate = `${run.period_month_year}-${String(lastDay).padStart(2, '0')}`;

  if (await isPeriodLocked(clientId, run.period_month_year)) return null;

  const itemsRes = await pool.query(
    `SELECT * FROM payroll_run_items
     WHERE payroll_run_id = $1 AND dian_status != 'excluded_services'
     ORDER BY consecutive_number ASC`,
    [payrollRunId]
  );
  if (itemsRes.rows.length === 0) return null;

  const lines: JournalLineInput[] = [];
  const r2 = (n: number) => Math.round(n * 100) / 100;

  for (const item of itemsRes.rows) {
    const b = typeof item.breakdown === 'string' ? JSON.parse(item.breakdown || '{}') : item.breakdown || {};
    const empContrib = b.employer_contributions || {};
    const empDed = b.deductions || {};
    const prov = b.provisions || {};
    const tName = String(item.employee_name || 'Colaborador');
    const tDocType = String(b.document_type || 'CC');
    const tDocNum = String(item.document_number || b.document_number || '222222222');

    const baseSal = r2(Number(item.base_salary || 0));
    const surcharges = r2(Number(item.surcharges_amount || 0));
    const transport = r2(Number(item.transport_allowance || 0));
    const commissions = r2(Number(item.commissions_amount || 0));
    const emprSS = r2(Number(item.employer_social_security || 0));
    const cesantiasTotal = r2(Number(prov.cesantias || 0) + Number(prov.intereses_cesantias || 0));
    const primaVacTotal = r2(Number(prov.prima || 0) + Number(prov.vacaciones || 0));

    // Débitos Gasto Personal (Clase 5)
    if (baseSal > 0) lines.push({ puc_code: '510506', debit: baseSal, credit: 0, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, base_amount: baseSal, line_notes: `Sueldo ${run.period_month_year} - ${tName}` });
    if (surcharges > 0) lines.push({ puc_code: '510515', debit: surcharges, credit: 0, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, base_amount: surcharges, line_notes: `Extras/Recargos - ${tName}` });
    if (transport > 0) lines.push({ puc_code: '510527', debit: transport, credit: 0, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, base_amount: transport, line_notes: `Aux. Transporte - ${tName}` });
    if (commissions > 0) lines.push({ puc_code: '520518', debit: commissions, credit: 0, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, base_amount: commissions, line_notes: `Comisiones - ${tName}` });
    if (emprSS > 0) lines.push({ puc_code: '510568', debit: emprSS, credit: 0, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, base_amount: emprSS, line_notes: `Seg. Social y Parafiscales - ${tName}` });
    if (cesantiasTotal > 0) lines.push({ puc_code: '510530', debit: cesantiasTotal, credit: 0, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, base_amount: cesantiasTotal, line_notes: `Cesantías e Int. - ${tName}` });
    if (primaVacTotal > 0) lines.push({ puc_code: '510536', debit: primaVacTotal, credit: 0, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, base_amount: primaVacTotal, line_notes: `Prima y Vacaciones - ${tName}` });

    // Créditos Pasivo / Deducciones (Clase 1 / 2)
    const advDed = r2(Number(item.advances_deduction || 0));
    const whDed = r2(Number(empDed.withholding || 0));
    const epsPayable = r2(Number(item.health_deduction || 0) + Number(empContrib.health || 0));
    const arlPayable = r2(Number(empContrib.arl || 0));
    const parafPayable = r2(Number(empContrib.caja_compensacion || 0) + Number(empContrib.sena || 0) + Number(empContrib.icbf || 0));
    const afpPayable = r2(Number(item.pension_deduction || 0) + Number(empContrib.pension || 0));
    const provPayable = r2(cesantiasTotal + primaVacTotal);
    const netPay = r2(Number(item.net_payment || 0));

    if (advDed > 0) lines.push({ puc_code: '136595', debit: 0, credit: advDed, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, line_notes: `Descuento anticipos - ${tName}` });
    if (whDed > 0) lines.push({ puc_code: '236505', debit: 0, credit: whDed, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, line_notes: `Retefuente salarios - ${tName}` });
    if (epsPayable > 0) lines.push({ puc_code: '237005', debit: 0, credit: epsPayable, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, line_notes: `Aportes EPS (Emp + Empr) - ${tName}` });
    if (arlPayable > 0) lines.push({ puc_code: '237006', debit: 0, credit: arlPayable, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, line_notes: `Aportes ARL - ${tName}` });
    if (parafPayable > 0) lines.push({ puc_code: '237010', debit: 0, credit: parafPayable, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, line_notes: `Parafiscales Caja/SENA/ICBF - ${tName}` });
    if (afpPayable > 0) lines.push({ puc_code: '238030', debit: 0, credit: afpPayable, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, line_notes: `Aportes AFP + FSP - ${tName}` });
    if (provPayable > 0) lines.push({ puc_code: '261005', debit: 0, credit: provPayable, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, line_notes: `Provisiones prestaciones - ${tName}` });
    if (netPay > 0) lines.push({ puc_code: '250505', debit: 0, credit: netPay, third_party_name: tName, third_party_doc_type: tDocType, third_party_doc_number: tDocNum, line_notes: `Salario neto por pagar - ${tName}` });
  }

  // Cuadre de centavos por redondeo
  const sumD = r2(lines.reduce((s, l) => s + l.debit, 0));
  const sumC = r2(lines.reduce((s, l) => s + l.credit, 0));
  const diff = r2(sumD - sumC);
  if (Math.abs(diff) > 0 && Math.abs(diff) <= 5) {
    const netLine = lines.find((l) => l.puc_code === '250505');
    if (netLine) {
      netLine.credit = r2(Math.max(0, netLine.credit + diff));
    }
  }

  if (lines.length < 2) return null;

  return createJournalEntry({
    clientId,
    entryDate,
    sourceType: 'payroll_run',
    sourceId: payrollRunId,
    description: `Causación Nómina Mensual ${run.period_month_year} (NIT ${run.issuer_tax_id})`,
    createdBy: createdBy || 'Nómina ERP',
    lines,
  });
}

/**
 * Contabiliza el pago real de Nómina (DR 250505 Salarios por pagar / CR Banco o Caja)
 * y opcionalmente el pago de Seguridad Social y Parafiscales (DR 237005/237006/237010/238030 / CR Banco o Caja).
 */
export async function recordPayrollPaymentEntry(params: {
  clientId: string;
  payrollRunId: string;
  paymentMethod: string;
  bankAccountId?: string | null;
  paymentDate?: string;
  includeSocialSecurity?: boolean;
  reference?: string | null;
  createdBy?: string | null;
}) {
  const runRes = await pool.query(
    `SELECT * FROM payroll_runs WHERE id = $1 AND client_id = $2 LIMIT 1`,
    [params.payrollRunId, params.clientId]
  );
  if (runRes.rows.length === 0) throw new Error('Corrida de nómina no encontrada.');
  const run = runRes.rows[0];
  if (run.status === 'draft' || run.status === 'annulled') {
    throw new Error('Debes cerrar y causar la nómina antes de registrar su pago.');
  }

  const effDate = params.paymentDate || getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(params.clientId, effDate.slice(0, 7))) {
    throw new Error(`El período contable ${effDate.slice(0, 7)} está cerrado.`);
  }

  const itemsRes = await pool.query(
    `SELECT * FROM payroll_run_items WHERE payroll_run_id = $1 AND dian_status != 'excluded_services'`,
    [params.payrollRunId]
  );
  if (itemsRes.rows.length === 0) throw new Error('No hay empleados liquidados en esta nómina.');

  const r2 = (n: number) => Math.round(n * 100) / 100;
  let totalNetSalaries = 0;
  let totalEps = 0;
  let totalArl = 0;
  let totalParaf = 0;
  let totalAfp = 0;

  for (const item of itemsRes.rows) {
    const b = typeof item.breakdown === 'string' ? JSON.parse(item.breakdown || '{}') : item.breakdown || {};
    const empContrib = b.employer_contributions || {};
    totalNetSalaries = r2(totalNetSalaries + Number(item.net_payment || 0));
    totalEps = r2(totalEps + Number(item.health_deduction || 0) + Number(empContrib.health || 0));
    totalArl = r2(totalArl + Number(empContrib.arl || 0));
    totalParaf = r2(totalParaf + Number(empContrib.caja_compensacion || 0) + Number(empContrib.sena || 0) + Number(empContrib.icbf || 0));
    totalAfp = r2(totalAfp + Number(item.pension_deduction || 0) + Number(empContrib.pension || 0));
  }

  const method = String(params.paymentMethod || 'transferencia').toLowerCase();
  const creditPuc =
    method === 'efectivo' || method === 'caja'
      ? '110505'
      : await resolveBankPucForPayment(params.clientId, params.bankAccountId);

  const lines: JournalLineInput[] = [];
  if (totalNetSalaries > 0) {
    lines.push({
      puc_code: '250505',
      debit: totalNetSalaries,
      credit: 0,
      line_notes: `Pago salarios netos nómina ${run.period_month_year}`,
    });
  }

  let totalOutflow = totalNetSalaries;
  if (params.includeSocialSecurity) {
    if (totalEps > 0) {
      lines.push({ puc_code: '237005', debit: totalEps, credit: 0, line_notes: `Pago PILA EPS ${run.period_month_year}` });
      totalOutflow = r2(totalOutflow + totalEps);
    }
    if (totalArl > 0) {
      lines.push({ puc_code: '237006', debit: totalArl, credit: 0, line_notes: `Pago PILA ARL ${run.period_month_year}` });
      totalOutflow = r2(totalOutflow + totalArl);
    }
    if (totalParaf > 0) {
      lines.push({ puc_code: '237010', debit: totalParaf, credit: 0, line_notes: `Pago Parafiscales ${run.period_month_year}` });
      totalOutflow = r2(totalOutflow + totalParaf);
    }
    if (totalAfp > 0) {
      lines.push({ puc_code: '238030', debit: totalAfp, credit: 0, line_notes: `Pago PILA AFP/FSP ${run.period_month_year}` });
      totalOutflow = r2(totalOutflow + totalAfp);
    }
  }

  if (totalOutflow <= 0) throw new Error('El monto total de pago de nómina es $0.');

  lines.push({
    puc_code: creditPuc,
    debit: 0,
    credit: totalOutflow,
    line_notes: `Desembolso nómina ${run.period_month_year}${params.reference ? ` Ref: ${params.reference}` : ''}`,
  });

  const paymentSourceId = crypto.randomUUID();
  return createJournalEntry({
    clientId: params.clientId,
    entryDate: effDate,
    sourceType: 'payroll_payment',
    sourceId: paymentSourceId,
    description: `Pago Nómina ${run.period_month_year}${params.includeSocialSecurity ? ' + PILA' : ''}${params.reference ? ` (${params.reference})` : ''}`,
    createdBy: params.createdBy || 'Tesorería Nómina',
    lines,
  });
}

export async function recordTreasuryTransferAccountingEntry(transferId: string, clientId: string, createdBy?: string | null) {
  const res = await pool.query(
    `SELECT *, TO_CHAR(transfer_date, 'YYYY-MM-DD') AS eff_date FROM treasury_transfers WHERE id = $1 AND client_id = $2 LIMIT 1`,
    [transferId, clientId]
  );
  if (res.rows.length === 0) return null;
  const tr = res.rows[0];
  if (tr.status !== 'active') return null;

  const amt = Math.round(Number(tr.amount || 0) * 100) / 100;
  if (amt <= 0) return null;

  const effDate = tr.eff_date || getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(clientId, effDate.slice(0, 7))) return null;

  const destPuc = await resolveValidPucCode(clientId, tr.destination_puc_code || '112005', '112005');
  const srcPuc = await resolveValidPucCode(clientId, tr.source_puc_code || '110505', '110505');

  const entry = await createJournalEntry({
    clientId,
    entryDate: effDate,
    sourceType: 'treasury_transfer',
    sourceId: tr.id,
    description: `Traslado Tesorería (${tr.source_type || 'caja_a_banco'}) -> ${tr.destination_label}${tr.reference_number ? ` Ref: ${tr.reference_number}` : ''}`,
    createdBy: createdBy || tr.created_by_user_name || 'Tesorería ERP',
    lines: [
      { puc_code: destPuc, debit: amt, credit: 0, line_notes: `Ingreso traslado: ${tr.destination_label}` },
      { puc_code: srcPuc, debit: 0, credit: amt, line_notes: `Salida traslado desde ${srcPuc}` },
    ],
  });
  if (entry?.id) {
    await pool.query(`UPDATE treasury_transfers SET accounting_entry_id = $1 WHERE id = $2`, [entry.id, tr.id]).catch(() => {});
  }
  return entry;
}

export async function recordSupportDocumentAccountingEntry(docId: string, clientId: string, createdBy?: string | null) {
  const res = await pool.query(
    `SELECT *, TO_CHAR(issue_date, 'YYYY-MM-DD') AS eff_date FROM support_documents WHERE id = $1 AND client_id = $2 LIMIT 1`,
    [docId, clientId]
  );
  if (res.rows.length === 0) return null;
  const doc = res.rows[0];
  if (doc.status === 'annulled') return null;

  const subtotal = Math.round(Number(doc.subtotal_amount ?? doc.subtotal ?? 0) * 100) / 100;
  if (subtotal <= 0) return null;

  const effDate = doc.eff_date || getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(clientId, effDate.slice(0, 7))) return null;

  const expensePuc = await resolveValidPucCode(clientId, doc.puc_code || '511030', '511030');
  const wAmt = Math.round(Number(doc.withholding_amount || 0) * 100) / 100;
  const iAmt = Math.round(Number(doc.ica_amount || 0) * 100) / 100;
  const netTotal = Math.round(Math.max(0, subtotal - wAmt - iAmt) * 100) / 100;

  const pm = String(doc.payment_method || 'efectivo').toLowerCase();
  let creditAccount = '110505';
  if (pm === 'transferencia' || pm === 'banco' || pm === 'nequi' || pm === 'daviplata') {
    creditAccount = await resolveBankPucForPayment(clientId, doc.bank_account_id);
  } else if (pm === 'por_pagar' || pm === 'credito') {
    creditAccount = expensePuc.startsWith('5110')
      ? '233525'
      : expensePuc.startsWith('5120')
        ? '233540'
        : expensePuc.startsWith('5135')
          ? '233550'
          : '233595';
  }

  const wPuc = await resolveValidPucCode(clientId, resolveSupportDocWithholdingPuc(expensePuc), '236540');

  const lines: JournalLineInput[] = [
    {
      puc_code: expensePuc,
      debit: subtotal,
      credit: 0,
      line_notes: doc.description || `Documento Soporte ${doc.document_number}`,
      third_party_doc_type: doc.provider_doc_type || 'CC',
      third_party_doc_number: doc.provider_doc_number || '222222222',
      third_party_name: doc.provider_name || 'Proveedor',
      base_amount: subtotal,
    },
  ];
  if (wAmt > 0) {
    lines.push({
      puc_code: wPuc,
      debit: 0,
      credit: wAmt,
      line_notes: `Retefuente ${doc.withholding_rate || 0}% DS ${doc.document_number}`,
      third_party_doc_type: doc.provider_doc_type || 'CC',
      third_party_doc_number: doc.provider_doc_number || '222222222',
      third_party_name: doc.provider_name || 'Proveedor',
      base_amount: subtotal,
    });
  }
  if (iAmt > 0) {
    lines.push({
      puc_code: '236805',
      debit: 0,
      credit: iAmt,
      line_notes: `ReteICA ${doc.ica_rate || 0}x1000 DS ${doc.document_number}`,
      third_party_doc_type: doc.provider_doc_type || 'CC',
      third_party_doc_number: doc.provider_doc_number || '222222222',
      third_party_name: doc.provider_name || 'Proveedor',
      base_amount: subtotal,
    });
  }
  if (netTotal > 0) {
    lines.push({
      puc_code: creditAccount,
      debit: 0,
      credit: netTotal,
      line_notes: `Neto DS ${doc.document_number}`,
      third_party_doc_type: doc.provider_doc_type || 'CC',
      third_party_doc_number: doc.provider_doc_number || '222222222',
      third_party_name: doc.provider_name || 'Proveedor',
    });
  }

  const entry = await createJournalEntry({
    clientId,
    entryDate: effDate,
    sourceType: 'support_document',
    sourceId: doc.id,
    description: `Documento Soporte ${doc.document_number} - ${doc.provider_name}`,
    createdBy: createdBy || doc.created_by || 'Documento Soporte ERP',
    lines,
  });
  if (entry?.id) {
    await pool.query(`UPDATE support_documents SET accounting_entry_id = $1 WHERE id = $2`, [entry.id, doc.id]).catch(() => {});
  }
  return entry;
}

export async function recordAssetPurchaseEntry(investmentId: string, clientId: string, createdBy?: string | null) {
  const res = await pool.query(`SELECT *, TO_CHAR(created_at::date, 'YYYY-MM-DD') as eff_date FROM enterprise_initial_investment WHERE id = $1 AND client_id = $2 LIMIT 1`, [investmentId, clientId]);
  if (res.rows.length === 0) return null;
  const inv = res.rows[0];
  const amt = Math.round(Number(inv.amount || 0) * 100) / 100;
  if (amt <= 0) return null;

  const effDate = inv.eff_date || getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(clientId, effDate.slice(0, 7))) return null;

  const assetPuc = await resolveValidPucCode(clientId, inv.puc_code || '152405', '152405');
  const bankPuc = inv.bank_account_id ? await resolveBankPucForPayment(clientId, inv.bank_account_id) : '310505';

  const entry = await createJournalEntry({
    clientId,
    entryDate: effDate,
    sourceType: 'asset_purchase',
    sourceId: investmentId,
    description: `Activo Fijo / Inversión CAPEX: ${inv.concept}`,
    createdBy: createdBy || 'Planeación ERP',
    lines: [
      { puc_code: assetPuc, debit: amt, credit: 0, line_notes: `${inv.category}: ${inv.concept}` },
      { puc_code: bankPuc, debit: 0, credit: amt, line_notes: `Contrapartida CAPEX ${inv.concept}` },
    ],
  });

  if (entry?.id) {
    await pool.query(`UPDATE enterprise_initial_investment SET linked_entry_id = $1 WHERE id = $2`, [entry.id, investmentId]).catch(() => {});
  }
  return entry;
}

/**
 * Backfill histórico idempotente de registros contables anteriores a la activación de Fase 2.
 */
export async function backfillAccountingEntriesForClient(clientId: string, createdBy?: string | null) {
  const cntRes = await pool.query(`SELECT COUNT(*)::int as cnt FROM accounting_accounts WHERE client_id = $1`, [clientId]);
  if ((cntRes.rows[0]?.cnt || 0) === 0) {
    await seedAccountingAccountsForClient(clientId);
  }

  let posted = 0;
  let skippedLocked = 0;
  const errors: string[] = [];

  const tryPost = async (label: string, fn: () => Promise<any>) => {
    try {
      const res = await fn();
      if (res?.id) posted += 1;
      else if (res === null) skippedLocked += 1;
    } catch (err: any) {
      if (String(err?.message || '').includes('cerrado')) skippedLocked += 1;
      else errors.push(`${label}: ${err?.message}`);
    }
  };

  // 1. Facturas FV activas sin asiento
  const invs = await pool.query(
    `SELECT id, invoice_number FROM invoices
     WHERE client_id = $1
       AND COALESCE(document_type, 'FV') = 'FV'
       AND invoice_number NOT LIKE 'DS-%'
       AND status NOT IN ('cancelled', 'annulled', 'anulada')
       AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'invoice' AND ae.source_id::text = invoices.id::text AND ae.status = 'posted')
     ORDER BY created_at ASC`,
    [clientId]
  );
  for (const r of invs.rows) {
    await tryPost(`FV ${r.invoice_number}`, () =>
      recordInvoiceAccountingEntry(r.id, clientId, createdBy, { deferLaterInstallments: true })
    );
  }

  // 1b. Abonos históricos de cartera (invoice_installments) pagados en fecha posterior a la emisión de la factura
  const laterInsts = await pool.query(
    `SELECT ii.id, ii.invoice_id, ii.paid_amount,
            COALESCE(NULLIF(TRIM(ii.payment_method), ''), 'efectivo') AS payment_method,
            ii.bank_account_id,
            i.invoice_number,
            TO_CHAR(
              (ii.paid_at AT TIME ZONE COALESCE(NULLIF(current_setting('TIMEZONE', true), ''), 'UTC'))
              AT TIME ZONE COALESCE(c.timezone, 'America/Bogota'),
              'YYYY-MM-DD'
            ) AS paid_date_str
     FROM invoice_installments ii
     JOIN invoices i ON i.id = ii.invoice_id
     LEFT JOIN clients c ON c.id = i.client_id
     WHERE i.client_id = $1
       AND COALESCE(i.document_type, 'FV') = 'FV'
       AND i.invoice_number NOT LIKE 'DS-%'
       AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
       AND LOWER(COALESCE(i.payment_method, 'efectivo')) IN ('credito', 'crédito', 'cuotas', 'por_cuotas')
       AND ii.status IN ('paid', 'partially_paid')
       AND COALESCE(ii.paid_amount, 0) > 0
       AND ii.paid_at IS NOT NULL
       AND TO_CHAR(
             (ii.paid_at AT TIME ZONE COALESCE(NULLIF(current_setting('TIMEZONE', true), ''), 'UTC'))
             AT TIME ZONE COALESCE(c.timezone, 'America/Bogota'),
             'YYYY-MM-DD'
           ) > TO_CHAR(
             (i.created_at AT TIME ZONE COALESCE(NULLIF(current_setting('TIMEZONE', true), ''), 'UTC'))
             AT TIME ZONE COALESCE(c.timezone, 'America/Bogota'),
             'YYYY-MM-DD'
           )
       AND EXISTS (
         SELECT 1 FROM accounting_entries ae_inv
         JOIN accounting_entry_lines ael_inv ON ael_inv.entry_id = ae_inv.id
         WHERE ae_inv.client_id = $1
           AND ae_inv.source_type = 'invoice'
           AND ae_inv.source_id::text = i.id::text
           AND ae_inv.status = 'posted'
           AND ael_inv.puc_code = '130505'
           AND ael_inv.debit > 0
       )
       AND NOT EXISTS (
         SELECT 1 FROM accounting_entries ae
         WHERE ae.client_id = $1
           AND ae.source_type = 'installment_payment'
           AND ae.source_id::text = ii.id::text
           AND ae.status = 'posted'
       )
     ORDER BY ii.paid_at ASC`,
    [clientId]
  );
  for (const inst of laterInsts.rows) {
    const rawM = String(inst.payment_method || 'efectivo').toLowerCase().trim();
    const safeMethod = ['credito', 'crédito', 'cuotas', 'por_cuotas', ''].includes(rawM) ? 'efectivo' : rawM;
    await tryPost(`Abono FV ${inst.invoice_number}`, () =>
      recordInstallmentPaymentEntry({
        clientId,
        invoiceId: inst.invoice_id,
        sourceId: inst.id,
        amount: Number(inst.paid_amount || 0),
        paymentMethod: safeMethod,
        bankAccountId: inst.bank_account_id || null,
        paymentDate: inst.paid_date_str,
        createdBy: createdBy || 'Backfill NIIF',
      })
    );
  }

  // 2. Gastos activos sin asiento (omitiendo external_source = 'support_document')
  const exps = await pool.query(
    `SELECT id, concept FROM monthly_fixed_expenses
     WHERE client_id = $1
       AND COALESCE(status, 'active') != 'annulled'
       AND COALESCE(external_source, '') != 'support_document'
       AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'expense' AND ae.source_id::text = monthly_fixed_expenses.id::text AND ae.status = 'posted')
     ORDER BY COALESCE(expense_date, created_at::date) ASC`,
    [clientId]
  );
  for (const r of exps.rows) await tryPost(`Gasto ${r.concept}`, () => recordExpenseAccountingEntry(r.id, clientId, createdBy));

  // 3. Órdenes de compra recibidas sin asiento
  const pos = await pool.query(
    `SELECT id, order_number FROM purchase_orders
     WHERE client_id = $1 AND LOWER(status) IN ('recibido', 'received')
       AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'purchase_order' AND ae.source_id::text = purchase_orders.id::text AND ae.status = 'posted')`,
    [clientId]
  );
  for (const r of pos.rows) await tryPost(`OC ${r.order_number}`, () => recordPurchaseOrderAccountingEntry(r.id, clientId, createdBy));

  // 4. Trabajos de laboratorio con costo > 0 sin asiento
  const labs = await pool.query(
    `SELECT id FROM lab_jobs
     WHERE client_id = $1 AND COALESCE(lab_cost, 0) > 0 AND COALESCE(status, '') != 'cancelled'
       AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'lab_job' AND ae.source_id::text = lab_jobs.id::text AND ae.status = 'posted')`,
    [clientId]
  );
  for (const r of labs.rows) await tryPost(`Lab ${r.id}`, () => recordLabJobAccountingEntry(r.id, clientId, createdBy));

  // 5. CAPEX y Préstamos sin asiento
  const caps = await pool.query(
    `SELECT id, concept FROM enterprise_initial_investment
     WHERE client_id = $1
       AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'asset_purchase' AND ae.source_id::text = enterprise_initial_investment.id::text AND ae.status = 'posted')`,
    [clientId]
  );
  for (const r of caps.rows) await tryPost(`CAPEX ${r.concept}`, () => recordAssetPurchaseEntry(r.id, clientId, createdBy));

  const loans = await pool.query(
    `SELECT id, bank_name FROM enterprise_loans
     WHERE client_id = $1 AND is_active = true
       AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'loan_disbursement' AND ae.source_id::text = enterprise_loans.id::text AND ae.status = 'posted')`,
    [clientId]
  );
  for (const r of loans.rows) await tryPost(`Loan ${r.bank_name}`, () => recordLoanDisbursementEntry(r.id, clientId, createdBy));

  // 6. Nóminas cerradas / en transmisión sin asiento contable
  const payrollRuns = await pool.query(
    `SELECT id, period_month_year FROM payroll_runs
     WHERE client_id = $1 AND status IN ('closed', 'completed', 'transmitting')
       AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'payroll_run' AND ae.source_id::text = payroll_runs.id::text AND ae.status = 'posted')`,
    [clientId]
  );
  for (const r of payrollRuns.rows) await tryPost(`Nómina ${r.period_month_year}`, () => recordPayrollAccountingEntry(r.id, clientId, createdBy));

  // 7. Traslados / Transferencias de Tesorería activos sin asiento contable
  const transfers = await pool.query(
    `SELECT id, destination_label FROM treasury_transfers
     WHERE client_id = $1 AND status = 'active'
       AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'treasury_transfer' AND ae.source_id::text = treasury_transfers.id::text AND ae.status = 'posted')
     ORDER BY transfer_date ASC`,
    [clientId]
  );
  for (const r of transfers.rows) await tryPost(`Traslado ${r.destination_label}`, () => recordTreasuryTransferAccountingEntry(r.id, clientId, createdBy));

  // 8. Saldos iniciales de cuentas bancarias > 0 sin asiento de apertura (usando fecha histórica created_at en America/Bogota)
  const openingBanks = await pool.query(
    `SELECT b.id, b.bank_name, b.account_type, b.account_number, b.puc_code, b.initial_balance,
            TO_CHAR(
              (b.created_at AT TIME ZONE COALESCE(NULLIF(current_setting('TIMEZONE', true), ''), 'UTC'))
              AT TIME ZONE COALESCE(c.timezone, 'America/Bogota'),
              'YYYY-MM-DD'
            ) AS opening_date_str
     FROM business_bank_accounts b
     LEFT JOIN clients c ON c.id = b.client_id
     WHERE b.client_id = $1 AND COALESCE(b.initial_balance, 0) > 0
       AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'opening_balance' AND ae.source_id::text = b.id::text AND ae.status = 'posted')`,
    [clientId]
  );
  for (const b of openingBanks.rows) {
    await tryPost(`Saldo Inicial ${b.bank_name}`, async () => {
      const bankPuc =
        b.puc_code ||
        (await ensureBankSubaccountForBank({
          clientId,
          bankAccountId: b.id,
          bankName: b.bank_name,
          accountType: b.account_type,
          accountNumber: b.account_number,
        }));
      return recordBankOpeningBalanceEntry({
        clientId,
        bankAccountId: b.id,
        bankPucCode: bankPuc,
        bankName: b.bank_name,
        initialBalance: Number(b.initial_balance || 0),
        entryDate: b.opening_date_str || null,
        createdBy: createdBy || 'Backfill NIIF',
      });
    });
  }

  // 9. Documentos Soporte activos sin asiento contable
  const supportDocs = await pool.query(
    `SELECT id, document_number FROM support_documents
     WHERE client_id = $1 AND COALESCE(status, 'active') != 'annulled'
       AND NOT EXISTS (SELECT 1 FROM accounting_entries ae WHERE ae.client_id = $1 AND ae.source_type = 'support_document' AND ae.source_id::text = support_documents.id::text AND ae.status = 'posted')
     ORDER BY issue_date ASC`,
    [clientId]
  );
  for (const r of supportDocs.rows) await tryPost(`DS ${r.document_number}`, () => recordSupportDocumentAccountingEntry(r.id, clientId, createdBy));

  return { posted, skippedLocked, errors: errors.slice(0, 15) };
}

/**
 * Asiento automático al cerrar turno cuando existe sobrante o faltante de caja (>= $1 COP).
 */
export async function recordCashShiftDifferenceEntry(params: {
  clientId: string;
  shiftId: string;
  cashDifference: number;
  shiftDate?: string;
  createdBy?: string | null;
}) {
  const diff = Math.round(Number(params.cashDifference || 0) * 100) / 100;
  if (Math.abs(diff) < 1) return null;

  const effDate = params.shiftDate || getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(params.clientId, effDate.slice(0, 7))) return null;

  // Garantizar cuenta 539595 en tenants existentes antes de asentar
  await pool.query(
    `INSERT INTO accounting_accounts (
       client_id, puc_code, name, account_class, level, allows_entries, nature,
       financial_statement, parent_code, account_use, niif_reference,
       requires_third_party, requires_cost_center, is_reconcilable, tax_category,
       category_key, dian_exogena_format, dian_exogena_concept, default_tax_rate, deductible_pct,
       is_system, is_active
     ) VALUES (
       $1, '539595', 'Faltantes de Caja y Pérdidas en Arqueo', 5, 4, TRUE, 'debito',
       'estado_resultados', '5395', 'ninguno', 'Conciliación Arqueo de Caja vs 110505',
       FALSE, FALSE, FALSE, 'no_aplica',
       'no_deducibles', '1001', '5016', 0, 0,
       TRUE, TRUE
     )
     ON CONFLICT (client_id, puc_code) DO NOTHING`,
    [params.clientId]
  );

  const absDiff = Math.abs(diff);
  const isSurplus = diff > 0;
  const lines: JournalLineInput[] = isSurplus
    ? [
        { puc_code: '110505', debit: absDiff, credit: 0, line_notes: 'Sobrante detectado en arqueo de caja' },
        { puc_code: '429581', debit: 0, credit: absDiff, line_notes: 'Ajuste sobrante de caja' },
      ]
    : [
        { puc_code: '539595', debit: absDiff, credit: 0, line_notes: 'Faltante detectado en arqueo de caja' },
        { puc_code: '110505', debit: 0, credit: absDiff, line_notes: 'Descargo de efectivo faltante en turno' },
      ];

  return createJournalEntry({
    clientId: params.clientId,
    entryDate: effDate,
    sourceType: 'cash_shift_adjustment',
    sourceId: params.shiftId,
    referenceDocType: 'cash_shift',
    referenceDocId: params.shiftId,
    description: isSurplus
      ? `Sobrante de Caja en Cierre de Turno ($${absDiff.toLocaleString('es-CO')})`
      : `Faltante de Caja en Cierre de Turno ($${absDiff.toLocaleString('es-CO')})`,
    createdBy: params.createdBy || 'Cierre de Caja ERP',
    lines,
  });
}

export { reverseEntryForSource };
