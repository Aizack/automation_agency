import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../database/postgres';
import { getTenantLocalDateStr, getTenantLocalYearMonth } from '../utils/dateTime';
import { recordCreditNoteAccountingEntry, recordInstallmentPaymentEntry, recordInvoiceAccountingEntry, reverseEntryForSource } from './accountingAutomationService';
import { isPeriodLocked } from './accountingService';
import { MarketingService } from './marketingService';

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function validUuidOrNull(val: unknown): string | null {
  return typeof val === 'string' && UUID_REGEX.test(val.trim()) ? val.trim() : null;
}

export class ServiceHttpError extends Error {
  public readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface PayFullInvoiceInput {
  clientId: string;
  invoiceId: string;
  paymentMethod?: string | null;
  bankAccountId?: string | null;
  amount?: number | string | null;
  paidByUserId?: string | null;
  paidByUserName: string;
}

export interface PayFullInvoiceResult {
  invoice: {
    id: string;
    invoice_number: string;
    customer_name: string;
    customer_phone: string | null;
    total_amount: string;
  };
  collectedAmount: number;
  accountingEntryId: string | null;
}

export async function payFullInvoiceWithAccounting(input: PayFullInvoiceInput): Promise<PayFullInvoiceResult> {
  const { clientId, invoiceId, paidByUserName } = input;
  const payDate = getTenantLocalDateStr('America/Bogota');
  if (await isPeriodLocked(clientId, payDate.slice(0, 7))) {
    throw new ServiceHttpError(409, `El período contable ${payDate.slice(0, 7)} está cerrado y no permite registrar pagos.`);
  }

  const dbClient = await pool.connect();
  let invoiceRow: PayFullInvoiceResult['invoice'];
  let collectedAmt = 0;
  let hasPostedInvoiceEntry = false;
  let cleanMethod = String(input.paymentMethod || 'efectivo').toLowerCase().trim() || 'efectivo';
  const cleanBankId = validUuidOrNull(input.bankAccountId);

  try {
    await dbClient.query('BEGIN');
    const invRes = await dbClient.query(
      `SELECT id, invoice_number, customer_name, customer_phone, total_amount, COALESCE(credit_note_total, 0) AS credit_note_total, status, payment_method
       FROM invoices WHERE id = $1 AND client_id = $2 FOR UPDATE`,
      [invoiceId, clientId]
    );
    if (invRes.rows.length === 0) throw new ServiceHttpError(404, 'Factura no encontrada.');

    const inv = invRes.rows[0] as PayFullInvoiceResult['invoice'] & {
      status: string;
      payment_method?: string;
      credit_note_total?: string;
    };
    const st = String(inv.status || '').toLowerCase();
    if (st === 'annulled' || st === 'cancelled' || st === 'anulada') {
      throw new ServiceHttpError(400, 'No se puede registrar pago sobre una factura anulada.');
    }
    if (st === 'paid') {
      throw new ServiceHttpError(400, 'Esta factura ya se encuentra pagada en su totalidad.');
    }

    if (!input.paymentMethod && inv.payment_method) {
      const invPm = String(inv.payment_method).toLowerCase().trim();
      cleanMethod = ['credito', 'crédito', 'cuotas', 'por_cuotas'].includes(invPm) ? 'efectivo' : invPm;
    }

    const instSummary = await dbClient.query(
      `SELECT COUNT(*)::int AS total_cnt,
              COALESCE(SUM(CASE WHEN status NOT IN ('paid', 'cancelled') THEN GREATEST(0, amount - COALESCE(paid_amount, 0)) ELSE 0 END), 0)::numeric AS pending_sum
       FROM invoice_installments WHERE invoice_id = $1`,
      [invoiceId]
    );
    const totalInstCnt = Number(instSummary.rows[0]?.total_cnt || 0);
    const pendingInstSum = Math.round(Number(instSummary.rows[0]?.pending_sum || 0) * 100) / 100;
    const creditNoteTotal = Math.round(Number(inv.credit_note_total || 0) * 100) / 100;
    const netInvoicePending = Math.max(0, Math.round((Number(inv.total_amount || 0) - creditNoteTotal) * 100) / 100);
    const realPending = totalInstCnt > 0 ? pendingInstSum : netInvoicePending;
    const reqAmt = input.amount !== undefined && input.amount !== null ? Math.round(Number(input.amount) * 100) / 100 : 0;
    if (reqAmt > 0 && reqAmt < realPending - 1) {
      throw new ServiceHttpError(
        400,
        `El monto recibido ($${reqAmt.toLocaleString('es-CO')}) es inferior al saldo pendiente ($${realPending.toLocaleString('es-CO')}). Para abonos parciales registra el pago mediante /installments/:id/pay.`
      );
    }
    collectedAmt = reqAmt > 0 && reqAmt <= realPending + 1 ? Math.min(realPending, reqAmt) : realPending;

    const postedEntryRes = await dbClient.query(
      `SELECT id FROM accounting_entries WHERE client_id = $1 AND source_type = 'invoice' AND source_id = $2 AND status = 'posted' LIMIT 1`,
      [clientId, invoiceId]
    );
    hasPostedInvoiceEntry = postedEntryRes.rows.length > 0;

    const updRes = await dbClient.query(
      `UPDATE invoices
       SET status = 'paid', paid_by_user_id = $3, paid_by_user_name = $4, updated_at = NOW()
       WHERE client_id = $1 AND id = $2
       RETURNING id, invoice_number, customer_name, customer_phone, total_amount`,
      [clientId, invoiceId, validUuidOrNull(input.paidByUserId), paidByUserName]
    );
    invoiceRow = updRes.rows[0] as PayFullInvoiceResult['invoice'];

    await dbClient.query(
      `UPDATE invoice_installments
       SET status = 'paid', paid_amount = amount, paid_at = NOW(), payment_method = $2, bank_account_id = COALESCE($3, bank_account_id)
       WHERE invoice_id = $1 AND status NOT IN ('paid', 'cancelled')`,
      [invoiceId, cleanMethod, cleanBankId]
    );

    await dbClient.query('COMMIT');
  } catch (err) {
    await dbClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    dbClient.release();
  }

  let accountingEntryId: string | null = null;
  if (hasPostedInvoiceEntry && collectedAmt > 0) {
    const entry = await recordInstallmentPaymentEntry({
      clientId,
      invoiceId,
      sourceId: crypto.randomUUID(),
      amount: collectedAmt,
      paymentMethod: cleanMethod,
      bankAccountId: cleanBankId,
      paymentDate: payDate,
      createdBy: paidByUserName,
    });
    accountingEntryId = (entry as { id?: string } | null)?.id || null;
  } else if (!hasPostedInvoiceEntry) {
    const entry = await recordInvoiceAccountingEntry(invoiceId, clientId, paidByUserName);
    accountingEntryId = (entry as { id?: string } | null)?.id || null;
  }

  if (invoiceRow?.customer_phone && Number(invoiceRow.total_amount || 0) > 0) {
    MarketingService.fireAutomaticPurchaseCapiIfAttributed({
      clientId,
      customerPhone: invoiceRow.customer_phone,
      customerName: invoiceRow.customer_name,
      revenueCop: Number(invoiceRow.total_amount || 0),
    }).catch((capiErr: unknown) => {
      console.warn('[Meta CAPI Auto Purchase PayFull]:', capiErr instanceof Error ? capiErr.message : String(capiErr));
    });
  }

  return { invoice: invoiceRow, collectedAmount: collectedAmt, accountingEntryId };
}

async function applyInstallmentRescheduleAction(
  dbClient: PoolClient,
  invoiceId: string,
  inst: { id: string; installment_number: number; due_date: Date | string },
  pendingAmount: number,
  actionType: 'refinance' | 'accumulate'
): Promise<void> {
  if (actionType === 'refinance') {
    const maxNumRes = await dbClient.query(
      `SELECT MAX(installment_number) AS max_num, MAX(due_date) AS max_date FROM invoice_installments WHERE invoice_id = $1`,
      [invoiceId]
    );
    const nextNum = Number(maxNumRes.rows[0]?.max_num || 0) + 1;
    const invRes = await dbClient.query(`SELECT installment_frequency FROM invoices WHERE id = $1`, [invoiceId]);
    const freq = String(invRes.rows[0]?.installment_frequency || 'mensual');
    const nextDate = new Date((maxNumRes.rows[0]?.max_date as string | Date) || new Date());
    if (freq === 'quincenal') nextDate.setDate(nextDate.getDate() + 15);
    else if (freq === 'semanal') nextDate.setDate(nextDate.getDate() + 7);
    else nextDate.setMonth(nextDate.getMonth() + 1);

    await dbClient.query(
      `INSERT INTO invoice_installments (invoice_id, installment_number, due_date, amount, status, paid_amount)
       VALUES ($1, $2, $3, $4, 'pending', 0.00)`,
      [invoiceId, nextNum, nextDate, pendingAmount]
    );
    await dbClient.query(`UPDATE invoice_installments SET status = 'paid', paid_amount = amount, paid_at = NOW() WHERE id = $1`, [inst.id]);
    return;
  }

  const nextInstRes = await dbClient.query(
    `SELECT id, amount FROM invoice_installments
     WHERE invoice_id = $1 AND installment_number > $2 AND status = 'pending'
     ORDER BY installment_number ASC LIMIT 1`,
    [invoiceId, inst.installment_number]
  );
  if (nextInstRes.rows.length > 0) {
    const nextInst = nextInstRes.rows[0] as { id: string; amount: string };
    await dbClient.query(`UPDATE invoice_installments SET amount = $1 WHERE id = $2`, [parseFloat(nextInst.amount) + pendingAmount, nextInst.id]);
    await dbClient.query(`UPDATE invoice_installments SET status = 'paid', paid_amount = amount, paid_at = NOW() WHERE id = $1`, [inst.id]);
    return;
  }

  const nextDate = new Date();
  nextDate.setMonth(nextDate.getMonth() + 1);
  await dbClient.query(
    `INSERT INTO invoice_installments (invoice_id, installment_number, due_date, amount, status, paid_amount)
     VALUES ($1, $2, $3, $4, 'pending', 0.00)`,
    [invoiceId, inst.installment_number + 1, nextDate, pendingAmount]
  );
  await dbClient.query(`UPDATE invoice_installments SET status = 'paid', paid_amount = amount, paid_at = NOW() WHERE id = $1`, [inst.id]);
}

async function syncParentInvoiceStatusAfterInstallment(dbClient: PoolClient, invoiceId: string): Promise<void> {
  const checkAllRes = await dbClient.query(
    `SELECT COUNT(id)::int AS pending_count FROM invoice_installments WHERE invoice_id = $1 AND status = 'pending'`,
    [invoiceId]
  );
  const pendingCount = Number(checkAllRes.rows[0]?.pending_count || 0);
  if (pendingCount === 0) {
    await dbClient.query(
      `UPDATE invoices
       SET status = 'paid',
           due_date = COALESCE((SELECT MAX(due_date) FROM invoice_installments WHERE invoice_id = $1 AND installment_number > 0), due_date),
           updated_at = NOW()
       WHERE id = $1`,
      [invoiceId]
    );
  } else {
    await dbClient.query(
      `UPDATE invoices
       SET status = 'pending',
           due_date = COALESCE((SELECT MIN(due_date) FROM invoice_installments WHERE invoice_id = $1 AND status = 'pending' AND installment_number > 0), due_date),
           updated_at = NOW()
       WHERE id = $1`,
      [invoiceId]
    );
  }
}

export async function paySingleInstallmentWithAccounting(params: {
  clientId: string;
  invoiceId: string;
  installmentId: string;
  amount: number;
  actionType?: string;
  paymentMethod?: string | null;
  bankAccountId?: string | null;
  createdBy?: string | null;
}): Promise<{ paidApplied: number }> {
  const { clientId, invoiceId, installmentId, actionType = 'pay' } = params;
  const cleanMethod = params.paymentMethod ? String(params.paymentMethod).toLowerCase().trim() : null;
  const cleanBankId = validUuidOrNull(params.bankAccountId);
  const todayCol = getTenantLocalDateStr('America/Bogota');

  if (actionType === 'pay' && (await isPeriodLocked(clientId, todayCol.slice(0, 7)))) {
    throw new ServiceHttpError(409, `El período contable ${todayCol.slice(0, 7)} está cerrado y no permite registrar abonos.`);
  }

  const dbClient = await pool.connect();
  let actualPaidDelta = 0;

  try {
    await dbClient.query('BEGIN');
    const invRes = await dbClient.query(`SELECT id, status FROM invoices WHERE id = $1 AND client_id = $2 FOR UPDATE`, [invoiceId, clientId]);
    if (invRes.rows.length === 0) throw new ServiceHttpError(404, 'Factura no encontrada.');
    const invStatus = String((invRes.rows[0] as { status: string }).status || '').toLowerCase();
    if (invStatus === 'annulled' || invStatus === 'cancelled' || invStatus === 'anulada') {
      throw new ServiceHttpError(400, 'No se pueden cobrar cuotas de una factura anulada.');
    }

    const instRes = await dbClient.query(
      `SELECT id, installment_number, due_date, amount, paid_amount, status
       FROM invoice_installments WHERE id = $1 AND invoice_id = $2 FOR UPDATE`,
      [installmentId, invoiceId]
    );
    if (instRes.rows.length === 0) throw new ServiceHttpError(404, 'Cuota no encontrada.');
    const inst = instRes.rows[0] as { id: string; installment_number: number; due_date: Date | string; amount: string; paid_amount: string; status: string };
    if (inst.status === 'paid' || inst.status === 'cancelled') {
      throw new ServiceHttpError(400, 'Esta cuota ya se encuentra pagada o cancelada.');
    }

    const currentAmount = Math.round(parseFloat(inst.amount) * 100) / 100;
    const currentPaid = Math.round(parseFloat(inst.paid_amount || '0') * 100) / 100;
    const pendingAmount = Math.max(0, Math.round((currentAmount - currentPaid) * 100) / 100);

    if (actionType === 'refinance' || actionType === 'accumulate') {
      await applyInstallmentRescheduleAction(dbClient, invoiceId, inst, pendingAmount, actionType);
    } else {
      const payVal = Math.round((Number(params.amount) || 0) * 100) / 100;
      if (payVal <= 0) throw new ServiceHttpError(400, 'El monto del abono debe ser mayor a cero.');
      if (payVal > pendingAmount + 1) {
        throw new ServiceHttpError(400, `El monto ($${payVal.toLocaleString('es-CO')}) supera el saldo pendiente de la cuota ($${pendingAmount.toLocaleString('es-CO')}).`);
      }
      const totalPaid = Math.min(currentAmount, Math.round((currentPaid + payVal) * 100) / 100);
      actualPaidDelta = Math.max(0, Math.round((totalPaid - currentPaid) * 100) / 100);

      if (totalPaid >= currentAmount - 0.01) {
        await dbClient.query(
          `UPDATE invoice_installments
           SET paid_amount = $1, status = 'paid', paid_at = NOW(), payment_method = $2, bank_account_id = COALESCE($3, bank_account_id)
           WHERE id = $4`,
          [currentAmount, cleanMethod, cleanBankId, installmentId]
        );
      } else {
        await dbClient.query(
          `UPDATE invoice_installments
           SET amount = $1, paid_amount = $1, status = 'partially_paid', paid_at = NOW(), payment_method = $2, bank_account_id = COALESCE($3, bank_account_id)
           WHERE id = $4`,
          [totalPaid, cleanMethod, cleanBankId, installmentId]
        );
        const remainingBalance = Math.max(0, Math.round((currentAmount - totalPaid) * 100) / 100);
        await dbClient.query(
          `UPDATE invoice_installments SET installment_number = installment_number + 1
           WHERE invoice_id = $1 AND installment_number > $2`,
          [invoiceId, inst.installment_number]
        );
        await dbClient.query(
          `INSERT INTO invoice_installments (invoice_id, installment_number, due_date, amount, status, paid_amount)
           VALUES ($1, $2, $3, $4, 'pending', 0.00)`,
          [invoiceId, inst.installment_number + 1, inst.due_date ? new Date(inst.due_date) : new Date(), remainingBalance]
        );
      }
    }

    await syncParentInvoiceStatusAfterInstallment(dbClient, invoiceId);
    await dbClient.query('COMMIT');
  } catch (err) {
    await dbClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    dbClient.release();
  }

  if (actionType !== 'refinance' && actionType !== 'accumulate' && actualPaidDelta > 0) {
    recordInstallmentPaymentEntry({
      clientId,
      invoiceId,
      sourceId: crypto.randomUUID(),
      amount: actualPaidDelta,
      paymentMethod: cleanMethod || 'efectivo',
      bankAccountId: cleanBankId,
      paymentDate: todayCol,
      createdBy: params.createdBy || null,
    }).catch((accErr: unknown) => {
      console.warn('[Accounting Hook Installment]:', accErr instanceof Error ? accErr.message : String(accErr));
    });
  }

  return { paidApplied: actualPaidDelta };
}

async function restockAnnulledInvoiceItems(
  dbClient: PoolClient,
  clientId: string,
  invoiceId: string,
  invoiceNumber: string,
  reason: string,
  createdBy: string
): Promise<number> {
  const itemsRes = await dbClient.query(
    `SELECT product_id, variant_id, quantity FROM invoice_items WHERE invoice_id = $1`,
    [invoiceId]
  );
  for (const item of itemsRes.rows as Array<{ product_id?: string; variant_id?: string; quantity?: string | number }>) {
    const qty = parseInt(String(item.quantity || '1'), 10) || 1;
    const validProdId = validUuidOrNull(item.product_id);
    const validVarId = validUuidOrNull(item.variant_id);
    if (validVarId) {
      await dbClient.query(`UPDATE product_variants SET stock = stock + $1 WHERE id = $2 AND client_id = $3`, [qty, validVarId, clientId]);
    }
    if (validProdId) {
      const prodRes = await dbClient.query(
        `UPDATE products SET stock = stock + $1 WHERE id = $2 AND client_id = $3 RETURNING stock`,
        [qty, validProdId, clientId]
      );
      const currentStock = Number((prodRes.rows[0] as { stock?: number } | undefined)?.stock || 0);
      await dbClient.query(
        `INSERT INTO stock_movements (client_id, product_id, movement_type, quantity, previous_stock, new_stock, reference_id, reference_type, notes, created_by)
         VALUES ($1, $2, 'annulment_restock', $3, $4, $5, $6, 'invoice', $7, $8)`,
        [clientId, validProdId, qty, Math.max(0, currentStock - qty), currentStock, invoiceId, `Reintegro por anulación de factura ${invoiceNumber}: ${reason}`, createdBy]
      ).catch(() => {});
    }
  }
  return itemsRes.rows.length;
}

export async function annulInvoiceWithAccounting(params: {
  clientId: string;
  invoiceId: string;
  reason: string;
  userId?: unknown;
  userRole?: string;
  userName: string;
}): Promise<{ invoiceNumber: string }> {
  const { clientId, invoiceId, userName } = params;
  const cleanReason = String(params.reason || '').trim();
  if (!cleanReason) throw new ServiceHttpError(400, 'Debes proporcionar la razón de anulación de la factura.');

  const currentPeriod = getTenantLocalYearMonth('America/Bogota');
  if (await isPeriodLocked(clientId, currentPeriod)) {
    throw new ServiceHttpError(409, `El período contable ${currentPeriod} está cerrado; no se pueden anular facturas.`);
  }

  const dbClient = await pool.connect();
  let invoiceNumber = '';

  try {
    await dbClient.query('BEGIN');
    const invCheck = await dbClient.query(
      `SELECT id, status, invoice_number, customer_name, COALESCE(credit_note_total, 0) AS credit_note_total
       FROM invoices WHERE client_id = $1 AND id = $2 FOR UPDATE`,
      [clientId, invoiceId]
    );
    if (invCheck.rows.length === 0) throw new ServiceHttpError(404, 'Factura no encontrada.');

    const inv = invCheck.rows[0] as { id: string; status: string; invoice_number: string; customer_name?: string; credit_note_total?: string | number };
    if (inv.status === 'annulled') throw new ServiceHttpError(400, 'Esta factura ya fue anulada previamente.');
    invoiceNumber = inv.invoice_number;

    const cnCheck = await dbClient.query(
      `SELECT 1 FROM accounting_entries
       WHERE client_id = $1 AND source_type = 'credit_note' AND status = 'posted'
         AND (reference_doc_id = $2 OR description = $3)
       LIMIT 1`,
      [clientId, invoiceId, `Nota Crédito sobre Factura ${inv.invoice_number}`]
    );
    if (Number(inv.credit_note_total || 0) > 0 || cnCheck.rows.length > 0) {
      throw new ServiceHttpError(409, 'Esta factura ya tiene Notas Crédito asociadas. Cierra o devuelve el saldo mediante Nota Crédito para no duplicar reversiones.');
    }

    await dbClient.query(`UPDATE invoices SET status = 'annulled', updated_at = NOW() WHERE client_id = $1 AND id = $2`, [clientId, invoiceId]);
    const restockedCount = await restockAnnulledInvoiceItems(dbClient, clientId, invoiceId, inv.invoice_number, cleanReason, userName);
    await dbClient.query(`UPDATE lab_jobs SET status = 'cancelled' WHERE invoice_id = $1 AND client_id = $2`, [invoiceId, clientId]).catch(() => {});
    await dbClient.query(`UPDATE invoice_installments SET status = 'cancelled' WHERE invoice_id = $1`, [invoiceId]).catch(() => {});

    const safeAuditUserId = validUuidOrNull(params.userId);
    await dbClient.query(
      `INSERT INTO invoice_annulments (client_id, invoice_id, annulled_by_user_id, annulled_by_name, reason) VALUES ($1, $2, $3, $4, $5)`,
      [clientId, invoiceId, safeAuditUserId, userName, cleanReason]
    );
    await dbClient.query(
      `INSERT INTO system_audit_logs (client_id, user_id, user_name, user_role, action, module, entity_type, entity_id, description, details)
       VALUES ($1, $2, $3, $4, 'ANULAR_FACTURA', 'Facturación', 'invoice', $5, $6, $7)`,
      [clientId, safeAuditUserId, userName, params.userRole || 'admin', invoiceId, `Anulación de factura ${inv.invoice_number} (Cliente: ${inv.customer_name || 'N/A'}). Motivo: ${cleanReason}`, JSON.stringify({ invoice_number: inv.invoice_number, reason: cleanReason, items_restocked: restockedCount })]
    ).catch(() => {});

    await dbClient.query('COMMIT');
  } catch (err) {
    await dbClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    dbClient.release();
  }

  // Revertir todos los abonos de cartera y el asiento original de la factura
  const instEntriesRes = await pool.query(
    `SELECT source_id FROM accounting_entries
     WHERE client_id = $1 AND source_type = 'installment_payment' AND status = 'posted'
       AND ((reference_doc_type = 'invoice' AND reference_doc_id = $2) OR description LIKE $3)`,
    [clientId, invoiceId, `Abono a cartera Factura #${invoiceNumber} (%`]
  );
  for (const row of instEntriesRes.rows as Array<{ source_id?: string }>) {
    if (!row.source_id) continue;
    await reverseEntryForSource({ clientId, sourceType: 'installment_payment', sourceId: String(row.source_id), reason: cleanReason, createdBy: userName });
  }
  await reverseEntryForSource({ clientId, sourceType: 'invoice', sourceId: invoiceId, reason: cleanReason, createdBy: userName });

  return { invoiceNumber };
}

async function reduceCreditInstallmentsProportionally(dbClient: PoolClient, invoiceId: string, cleanAmt: number): Promise<void> {
  const instRes = await dbClient.query(
    `SELECT id, amount, paid_amount FROM invoice_installments
     WHERE invoice_id = $1 AND status IN ('pending', 'partially_paid') AND (amount - COALESCE(paid_amount, 0)) > 0
     ORDER BY installment_number ASC`,
    [invoiceId]
  );
  const pendingList = instRes.rows as Array<{ id: string; amount: string; paid_amount: string }>;
  const totalPending = pendingList.reduce((s, r) => s + Math.max(0, Number(r.amount || 0) - Number(r.paid_amount || 0)), 0);
  if (totalPending <= 0 || pendingList.length === 0) return;

  let remainingReduction = Math.min(cleanAmt, totalPending);
  for (let i = 0; i < pendingList.length; i++) {
    const inst = pendingList[i];
    const paidNum = Number(inst.paid_amount || 0);
    const avail = Math.max(0, Number(inst.amount || 0) - paidNum);
    if (avail <= 0) continue;
    const isLast = i === pendingList.length - 1;
    const cut = isLast
      ? Math.min(avail, Math.round(remainingReduction * 100) / 100)
      : Math.min(avail, Math.round(((avail / totalPending) * Math.min(cleanAmt, totalPending)) * 100) / 100);
    remainingReduction = Math.max(0, Math.round((remainingReduction - cut) * 100) / 100);
    const nextInstAmt = Math.max(paidNum, Math.round((Number(inst.amount || 0) - cut) * 100) / 100);
    const nextStatus = nextInstAmt <= paidNum + 0.01 ? (paidNum > 0 ? 'paid' : 'cancelled') : 'pending';
    await dbClient.query(`UPDATE invoice_installments SET amount = $1, status = $2 WHERE id = $3`, [nextInstAmt, nextStatus, inst.id]);
  }
}

export async function applyCreditNoteWithAccounting(params: {
  clientId: string;
  invoiceId: string;
  amount: number;
  taxAmount?: number;
  refundMethod?: string;
  bankAccountId?: string | null;
  reason: string;
  restockItems?: Array<{ productId?: string; variantId?: string; quantity: number }>;
  userName: string;
}): Promise<{ creditNoteId: string; accountingEntryId: string | null; invoiceNumber: string }> {
  const { clientId, invoiceId, userName } = params;
  const cleanAmt = Math.round((Number(params.amount) || 0) * 100) / 100;
  const cleanReason = String(params.reason || '').trim();
  if (cleanAmt <= 0 || !cleanReason) throw new ServiceHttpError(400, 'Monto positivo y motivo de la Nota Crédito son obligatorios.');

  const currentPeriod = getTenantLocalDateStr('America/Bogota').slice(0, 7);
  if (await isPeriodLocked(clientId, currentPeriod)) {
    throw new ServiceHttpError(409, `El período contable ${currentPeriod} se encuentra cerrado y no permite emitir Notas Crédito.`);
  }

  const dbClient = await pool.connect();
  const creditNoteSourceId = crypto.randomUUID();

  try {
    await dbClient.query('BEGIN');
    const invRes = await dbClient.query(`SELECT * FROM invoices WHERE id = $1 AND client_id = $2 LIMIT 1 FOR UPDATE`, [invoiceId, clientId]);
    if (invRes.rows.length === 0) throw new ServiceHttpError(404, 'Factura no encontrada.');
    const inv = invRes.rows[0] as { invoice_number: string; status: string; credit_note_total?: string | number; total_amount?: string | number };
    if (inv.status === 'annulled') throw new ServiceHttpError(400, 'No se puede emitir Nota Crédito sobre una factura ya anulada.');

    const prevEntriesRes = await dbClient.query(
      `SELECT COALESCE(SUM(l.debit), 0)::numeric AS total_prev
       FROM accounting_entry_lines l
       JOIN accounting_entries ae ON l.entry_id = ae.id
       WHERE ae.client_id = $1 AND ae.source_type = 'credit_note' AND ae.status = 'posted'
         AND ae.description = $2 AND LEFT(l.puc_code, 4) IN ('4175', '2408', '2495')`,
      [clientId, `Nota Crédito sobre Factura ${inv.invoice_number}`]
    );
    const prevCreditTotal = Math.max(Number(inv.credit_note_total || 0), Number((prevEntriesRes.rows[0] as { total_prev?: string })?.total_prev || 0));
    const maxAmt = Number(inv.total_amount || 0);
    if (prevCreditTotal + cleanAmt > maxAmt + 1) {
      throw new ServiceHttpError(400, `El acumulado de Notas Crédito ($${(prevCreditTotal + cleanAmt).toLocaleString('es-CO')}) supera el total facturado ($${maxAmt.toLocaleString('es-CO')}).`);
    }

    const nextCreditTotal = Math.round((prevCreditTotal + cleanAmt) * 100) / 100;
    if (Array.isArray(params.restockItems)) {
      for (const rItem of params.restockItems) {
        const qty = Math.max(0, parseInt(String(rItem.quantity), 10) || 0);
        if (qty <= 0 || !rItem.productId) continue;
        if (rItem.variantId) await dbClient.query(`UPDATE product_variants SET stock = stock + $1 WHERE id = $2 AND client_id = $3`, [qty, rItem.variantId, clientId]);
        await dbClient.query(`UPDATE products SET stock = stock + $1 WHERE id = $2 AND client_id = $3`, [qty, rItem.productId, clientId]);
      }
    }

    if (nextCreditTotal >= maxAmt - 1) {
      await dbClient.query(`UPDATE invoices SET status = 'annulled', credit_note_total = $3, updated_at = NOW() WHERE id = $1 AND client_id = $2`, [invoiceId, clientId, nextCreditTotal]);
      await dbClient.query(`UPDATE invoice_installments SET status = 'cancelled' WHERE invoice_id = $1 AND status IN ('pending', 'partially_paid')`, [invoiceId]);
    } else {
      await dbClient.query(`UPDATE invoices SET credit_note_total = $3, updated_at = NOW() WHERE id = $1 AND client_id = $2`, [invoiceId, clientId, nextCreditTotal]);
      if (String(params.refundMethod || 'credito').toLowerCase().trim() === 'credito') {
        await reduceCreditInstallmentsProportionally(dbClient, invoiceId, cleanAmt);
      }
    }

    // Validar y generar el asiento contable antes de cerrar COMMIT (si falla, se revierte toda la NC)
    const entry = await recordCreditNoteAccountingEntry({
      clientId,
      invoiceId,
      sourceId: creditNoteSourceId,
      amount: cleanAmt,
      taxAmount: Number(params.taxAmount || 0),
      refundMethod: params.refundMethod || 'credito',
      bankAccountId: params.bankAccountId || null,
      reason: cleanReason,
      restockItems: Array.isArray(params.restockItems) ? params.restockItems : undefined,
      createdBy: userName,
    });

    await dbClient.query('COMMIT');
    return {
      creditNoteId: creditNoteSourceId,
      accountingEntryId: (entry as { id?: string } | null)?.id || null,
      invoiceNumber: inv.invoice_number,
    };
  } catch (err) {
    await dbClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    dbClient.release();
  }
}
