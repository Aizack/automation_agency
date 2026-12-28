import { GoogleGenAI } from '@google/genai';
import { pool } from '../database/postgres';
import { GuardrailsService } from './guardrailsService';
import { logAudit } from './auditService';
import { reverseEntryForSource } from './accountingService';
import { GEMINI_TOOLS_MODELS, buildGeminiConfig } from '../config/geminiModels';
import { ERP_NAVIGATION_MANUAL } from '../config/erpManualCatalog';
import { getStoreOperationalContext } from './supportStoreContextService';

export interface SupportUserContext {
  clientId: string;
  userId: string;
  userName: string;
  userRole: string;
  clientName?: string;
}

export interface ChatTurnResult {
  reply: string;
  createdRequests: any[];
  blocked?: boolean;
}

const VALID_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_PAYMENT_METHODS = [
  'efectivo',
  'transferencia',
  'tarjeta_credito',
  'tarjeta_debito',
  'sistecredito',
  'addi',
  'credito',
] as const;

function isUuid(val: any): boolean {
  return typeof val === 'string' && VALID_UUID_REGEX.test(val);
}

function normalizeInvoiceNumber(raw: string): string {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  return s.replace(/^#/, '').trim();
}

function formatDateYmd(val: any): string | null {
  if (!val) return null;
  const d = new Date(val);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function isSameYearMonth(a: string | null, b: string | null): boolean {
  if (!a || !b) return true;
  return a.slice(0, 7) === b.slice(0, 7);
}

/**
 * Servicio aislado para el Agente de Soporte Operativo In-App.
 * Regla de oro (OWASP LLM06): la IA NUNCA ejecuta SQL directo ni modifica `invoices`;
 * únicamente lee por herramientas whitelist y crea solicitudes estructuradas en `ai_change_requests`
 * que solo se ejecutan de forma determinística tras aprobación de Admin/Gerente.
 */
export class SupportAiService {
  private static getAIClient(): GoogleGenAI {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'API_KEY_MISSING') {
      throw new Error('GEMINI_API_KEY no configurada en el servidor.');
    }
    return new GoogleGenAI({ apiKey });
  }

  // ── Herramientas de SOLO LECTURA (siempre filtradas por clientId de sesión) ──

  private static async toolGetInvoiceByNumber(clientId: string, invoiceNumber: string) {
    const cleanNum = normalizeInvoiceNumber(invoiceNumber);
    const isBareDigits = /^\d+$/.test(cleanNum);
    const invRes = await pool.query(
      isBareDigits
        ? `SELECT id, invoice_number, customer_name, customer_document_number, customer_phone, customer_email,
                  total_amount, status, payment_method, transfer_bank, cufe, electronic_status,
                  seller_employee_id, seller_name, delivery_method, delivery_fee,
                  TO_CHAR(created_at, 'YYYY-MM-DD') AS issue_date,
                  TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date
           FROM invoices
           WHERE client_id = $1 AND UPPER(REPLACE(invoice_number, '#', '')) IN ($2, $3)
           LIMIT 1`
        : `SELECT id, invoice_number, customer_name, customer_document_number, customer_phone, customer_email,
                  total_amount, status, payment_method, transfer_bank, cufe, electronic_status,
                  seller_employee_id, seller_name, delivery_method, delivery_fee,
                  TO_CHAR(created_at, 'YYYY-MM-DD') AS issue_date,
                  TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date
           FROM invoices
           WHERE client_id = $1 AND UPPER(REPLACE(invoice_number, '#', '')) = $2
           LIMIT 1`,
      isBareDigits ? [clientId, cleanNum, `FV-${cleanNum}`] : [clientId, cleanNum]
    );
    if (invRes.rows.length === 0) {
      return { found: false, error: `No se encontró la factura ${cleanNum} en esta sede.` };
    }
    const inv = invRes.rows[0];
    const [itemsRes, instRes] = await Promise.all([
      pool.query(
        `SELECT id, product_id, variant_id, quantity, price, product_name, product_type
         FROM invoice_items WHERE invoice_id = $1`,
        [inv.id]
      ),
      pool.query(
        `SELECT id, installment_number, TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date,
                amount, paid_amount, status, payment_method, TO_CHAR(paid_at, 'YYYY-MM-DD') AS paid_at
         FROM invoice_installments WHERE invoice_id = $1 ORDER BY installment_number ASC`,
        [inv.id]
      ),
    ]);

    return {
      found: true,
      invoice: {
        ...inv,
        total_amount: Number(inv.total_amount || 0),
        delivery_fee: Number(inv.delivery_fee || 0),
        has_dian_cufe: Boolean(inv.cufe && String(inv.cufe).trim().length > 0),
      },
      items: itemsRes.rows.map((it: any) => ({
        ...it,
        price: Number(it.price || 0),
        quantity: Number(it.quantity || 1),
      })),
      installments: instRes.rows.map((i: any) => ({
        ...i,
        amount: Number(i.amount || 0),
        paid_amount: Number(i.paid_amount || 0),
      })),
    };
  }

  private static async toolSearchInvoicesByCustomer(clientId: string, customerQuery: string) {
    const q = String(customerQuery || '').trim();
    if (!q) return { results: [] };
    const res = await pool.query(
      `SELECT id, invoice_number, customer_name, customer_document_number, total_amount, status, payment_method,
              cufe, TO_CHAR(created_at, 'YYYY-MM-DD') AS issue_date, TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date
       FROM invoices
       WHERE client_id = $1
         AND (customer_name ILIKE $2 OR COALESCE(customer_document_number, '') ILIKE $2 OR UPPER(invoice_number) LIKE UPPER($2))
       ORDER BY created_at DESC
       LIMIT 15`,
      [clientId, `%${q}%`]
    );
    return {
      results: res.rows.map((r: any) => ({
        ...r,
        total_amount: Number(r.total_amount || 0),
        has_dian_cufe: Boolean(r.cufe && String(r.cufe).trim().length > 0),
      })),
    };
  }

  private static async toolFindDuplicateInvoices(clientId: string, queryOrInvoice: string) {
    const clean = normalizeInvoiceNumber(queryOrInvoice);
    let targetCustomer = queryOrInvoice.trim();

    if (clean.startsWith('FV-') || /^\d+$/.test(clean)) {
      const invRes = await pool.query(
        `SELECT customer_name FROM invoices WHERE client_id = $1 AND UPPER(REPLACE(invoice_number, '#', '')) = $2 LIMIT 1`,
        [clientId, clean]
      );
      if (invRes.rows[0]?.customer_name) {
        targetCustomer = String(invRes.rows[0].customer_name).trim().split(/\s+/)[0] || targetCustomer;
      }
    }

    const res = await pool.query(
      `SELECT id, invoice_number, customer_name, customer_document_number, total_amount, status, payment_method,
              TO_CHAR(created_at, 'YYYY-MM-DD') AS issue_date, TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date
       FROM invoices
       WHERE client_id = $1
         AND status != 'annulled'
         AND (customer_name ILIKE $2 OR COALESCE(customer_document_number, '') ILIKE $2)
       ORDER BY created_at DESC
       LIMIT 20`,
      [clientId, `%${targetCustomer}%`]
    );

    return {
      search_term: targetCustomer,
      candidates: res.rows.map((r: any) => ({
        ...r,
        total_amount: Number(r.total_amount || 0),
      })),
    };
  }

  // ── Herramientas de PROPUESTA (NUNCA mutan `invoices`) ──

  private static async insertChangeRequest(
    ctx: SupportUserContext,
    params: {
      actionType: 'update_invoice_amount' | 'update_invoice_date' | 'annul_invoice' | 'split_invoice' | 'update_payment_method' | 'update_cash_opening_base' | 'convert_invoice_to_credit';
      entityType?: string;
      entityId: string;
      invoiceNumber: string;
      customerName: string;
      summary: string;
      reason: string;
      beforeSnapshot: any;
      proposedChanges: any;
      riskFlags: string[];
    }
  ) {
    const proposedJson = JSON.stringify(params.proposedChanges);
    const existing = await pool.query(
      `SELECT * FROM ai_change_requests
       WHERE client_id = $1 AND entity_id = $2 AND action_type = $3
         AND status = 'pending' AND proposed_changes = $4::jsonb
         AND created_at >= NOW() - INTERVAL '15 minutes'
       ORDER BY created_at DESC LIMIT 1`,
      [ctx.clientId, params.entityId, params.actionType, proposedJson]
    );
    if (existing.rows.length > 0) {
      return existing.rows[0];
    }

    const { isBlockedSender } = await import('./whatsappDenylistService');
    const isBlockedRequester =
      (ctx.userId ? await isBlockedSender(ctx.userId, ctx.clientId) : false) ||
      (ctx.userName ? await isBlockedSender(ctx.userName, ctx.clientId) : false) ||
      (params.customerName ? await isBlockedSender(params.customerName, ctx.clientId) : false);

    if (isBlockedRequester) {
      const blockedIns = await pool.query(
        `INSERT INTO ai_change_requests (
           client_id, requested_by_id, requested_by_name, requested_by_role,
           action_type, entity_type, entity_id, invoice_number, customer_name,
           summary, reason, before_snapshot, proposed_changes, risk_flags, status, rejection_reason
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14::jsonb, 'rejected', 'Remitente no autorizado / Bloqueado')
         RETURNING *`,
        [
          ctx.clientId,
          ctx.userId || null,
          ctx.userName || 'Bloqueado',
          ctx.userRole || 'employee',
          params.actionType,
          params.entityType || 'invoice',
          params.entityId,
          params.invoiceNumber,
          params.customerName,
          params.summary,
          params.reason,
          JSON.stringify(params.beforeSnapshot),
          proposedJson,
          JSON.stringify([...(params.riskFlags || []), 'blocked_sender']),
        ]
      );
      return blockedIns.rows[0];
    }

    const ins = await pool.query(
      `INSERT INTO ai_change_requests (
         client_id, requested_by_id, requested_by_name, requested_by_role,
         action_type, entity_type, entity_id, invoice_number, customer_name,
         summary, reason, before_snapshot, proposed_changes, risk_flags, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14::jsonb, 'pending')
       RETURNING *`,
      [
        ctx.clientId,
        ctx.userId || null,
        ctx.userName || 'Operador',
        ctx.userRole || 'employee',
        params.actionType,
        params.entityType || 'invoice',
        params.entityId,
        params.invoiceNumber,
        params.customerName,
        params.summary,
        params.reason,
        JSON.stringify(params.beforeSnapshot),
        proposedJson,
        JSON.stringify(params.riskFlags),
      ]
    );
    return ins.rows[0];
  }

  private static async toolProposeAmountFix(
    ctx: SupportUserContext,
    args: { invoice_number: string; new_total_amount: number; reason: string }
  ) {
    const lookup = await this.toolGetInvoiceByNumber(ctx.clientId, args.invoice_number);
    if (!lookup.found || !lookup.invoice) return { ok: false, error: lookup.error };
    const inv = lookup.invoice;

    if (inv.has_dian_cufe) {
      return {
        ok: false,
        error: `BLOQUEO DIAN: La factura ${inv.invoice_number} ya tiene CUFE electrónico (${inv.cufe}). Legalmente no puede modificarse; debe emitirse una Nota Crédito/Débito.`,
      };
    }
    if (inv.status === 'annulled') {
      return { ok: false, error: `La factura ${inv.invoice_number} ya está anulada.` };
    }
    const newTotal = Number(args.new_total_amount);
    if (!Number.isFinite(newTotal) || newTotal <= 0) {
      return { ok: false, error: 'El nuevo monto debe ser mayor que cero.' };
    }
    const oldTotal = Number(inv.total_amount || 0);
    if (Math.abs(newTotal - oldTotal) < 0.01) {
      return { ok: false, error: `La factura ${inv.invoice_number} ya tiene el monto $${oldTotal.toLocaleString('es-CO')}.` };
    }

    const riskFlags: string[] = [];
    if (newTotal < oldTotal && String(inv.payment_method || '').toLowerCase() === 'efectivo') {
      riskFlags.push('REDUCE_CASH_AMOUNT');
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    if (!isSameYearMonth(inv.issue_date, todayStr)) {
      riskFlags.push('PAST_MONTH_EDIT');
    }

    const reqRow = await this.insertChangeRequest(ctx, {
      actionType: 'update_invoice_amount',
      entityId: inv.id,
      invoiceNumber: inv.invoice_number,
      customerName: inv.customer_name || 'Cliente',
      summary: `Cambiar total de ${inv.invoice_number} (${inv.customer_name}) de $${oldTotal.toLocaleString('es-CO')} a $${newTotal.toLocaleString('es-CO')}`,
      reason: String(args.reason || 'Corrección de monto reportada en Soporte IA').trim(),
      beforeSnapshot: {
        invoice_number: inv.invoice_number,
        customer_name: inv.customer_name,
        total_amount: oldTotal,
        issue_date: inv.issue_date,
        due_date: inv.due_date,
        payment_method: inv.payment_method,
        status: inv.status,
        items_count: lookup.items?.length || 0,
      },
      proposedChanges: {
        total_amount: newTotal,
      },
      riskFlags,
    });

    return { ok: true, request: reqRow };
  }

  private static async toolProposeDateFix(
    ctx: SupportUserContext,
    args: { invoice_number: string; new_issue_date: string; new_due_date?: string; reason: string }
  ) {
    if (!DATE_YMD_REGEX.test(String(args.new_issue_date || '').trim())) {
      return { ok: false, error: 'La nueva fecha de emisión debe tener formato YYYY-MM-DD.' };
    }
    if (args.new_due_date && !DATE_YMD_REGEX.test(String(args.new_due_date).trim())) {
      return { ok: false, error: 'La nueva fecha de vencimiento debe tener formato YYYY-MM-DD.' };
    }

    const lookup = await this.toolGetInvoiceByNumber(ctx.clientId, args.invoice_number);
    if (!lookup.found || !lookup.invoice) return { ok: false, error: lookup.error };
    const inv = lookup.invoice;

    if (inv.has_dian_cufe) {
      return {
        ok: false,
        error: `BLOQUEO DIAN: La factura ${inv.invoice_number} tiene CUFE electrónico y su fecha ante la DIAN es inmutable.`,
      };
    }
    if (inv.status === 'annulled') {
      return { ok: false, error: `La factura ${inv.invoice_number} está anulada.` };
    }

    const riskFlags: string[] = [];
    if (!isSameYearMonth(inv.issue_date, args.new_issue_date)) {
      riskFlags.push('PAST_MONTH_EDIT');
    }

    const reqRow = await this.insertChangeRequest(ctx, {
      actionType: 'update_invoice_date',
      entityId: inv.id,
      invoiceNumber: inv.invoice_number,
      customerName: inv.customer_name || 'Cliente',
      summary: `Cambiar fecha de emisión de ${inv.invoice_number} (${inv.customer_name}) de ${inv.issue_date} a ${args.new_issue_date}`,
      reason: String(args.reason || 'Corrección de fecha reportada en Soporte IA').trim(),
      beforeSnapshot: {
        invoice_number: inv.invoice_number,
        customer_name: inv.customer_name,
        issue_date: inv.issue_date,
        due_date: inv.due_date,
        total_amount: inv.total_amount,
      },
      proposedChanges: {
        issue_date: args.new_issue_date.trim(),
        due_date: args.new_due_date ? args.new_due_date.trim() : null,
      },
      riskFlags,
    });

    return { ok: true, request: reqRow };
  }

  private static async toolProposeAnnulment(
    ctx: SupportUserContext,
    args: { invoice_number: string; reason: string }
  ) {
    const lookup = await this.toolGetInvoiceByNumber(ctx.clientId, args.invoice_number);
    if (!lookup.found || !lookup.invoice) return { ok: false, error: lookup.error };
    const inv = lookup.invoice;

    if (inv.has_dian_cufe) {
      return {
        ok: false,
        error: `BLOQUEO DIAN: La factura ${inv.invoice_number} ya tiene CUFE DIAN. Para anularla contablemente debes emitir una Nota Crédito electrónica.`,
      };
    }
    if (inv.status === 'annulled') {
      return { ok: false, error: `La factura ${inv.invoice_number} ya se encuentra anulada.` };
    }

    const riskFlags = ['ANNUL_INVOICE'];
    if ((lookup.items?.length || 0) > 0) riskFlags.push('RESTORES_INVENTORY');
    if (String(inv.payment_method || '').toLowerCase() === 'efectivo') riskFlags.push('REDUCE_CASH_AMOUNT');

    const reqRow = await this.insertChangeRequest(ctx, {
      actionType: 'annul_invoice',
      entityId: inv.id,
      invoiceNumber: inv.invoice_number,
      customerName: inv.customer_name || 'Cliente',
      summary: `Anular factura ${inv.invoice_number} (${inv.customer_name}, $${Number(inv.total_amount).toLocaleString('es-CO')})`,
      reason: String(args.reason || 'Anulación solicitada en Soporte IA').trim(),
      beforeSnapshot: {
        invoice_number: inv.invoice_number,
        customer_name: inv.customer_name,
        status: inv.status,
        total_amount: inv.total_amount,
        issue_date: inv.issue_date,
        items_count: lookup.items?.length || 0,
      },
      proposedChanges: {
        status: 'annulled',
      },
      riskFlags,
    });

    return { ok: true, request: reqRow };
  }

  private static async toolProposeSplitInvoice(
    ctx: SupportUserContext,
    args: {
      invoice_number: string;
      updated_original_amount: number;
      second_invoice_amount: number;
      second_invoice_date: string;
      second_invoice_description: string;
      reason: string;
    }
  ) {
    const origNew = Number(args.updated_original_amount);
    const secondNew = Number(args.second_invoice_amount);
    if (!Number.isFinite(origNew) || origNew <= 0 || !Number.isFinite(secondNew) || secondNew <= 0) {
      return { ok: false, error: 'Ambos montos de la división deben ser mayores que cero.' };
    }
    if (!DATE_YMD_REGEX.test(String(args.second_invoice_date || '').trim())) {
      return { ok: false, error: 'La fecha de la segunda factura debe tener formato YYYY-MM-DD.' };
    }

    const lookup = await this.toolGetInvoiceByNumber(ctx.clientId, args.invoice_number);
    if (!lookup.found || !lookup.invoice) return { ok: false, error: lookup.error };
    const inv = lookup.invoice;

    if (inv.has_dian_cufe) {
      return {
        ok: false,
        error: `BLOQUEO DIAN: La factura ${inv.invoice_number} tiene CUFE electrónico y no puede dividirse directamente.`,
      };
    }
    if (inv.status === 'annulled') {
      return { ok: false, error: `La factura ${inv.invoice_number} está anulada.` };
    }

    const riskFlags: string[] = ['SPLIT_INVOICE'];
    if (!isSameYearMonth(inv.issue_date, args.second_invoice_date)) {
      riskFlags.push('PAST_MONTH_EDIT');
    }

    const reqRow = await this.insertChangeRequest(ctx, {
      actionType: 'split_invoice',
      entityId: inv.id,
      invoiceNumber: inv.invoice_number,
      customerName: inv.customer_name || 'Cliente',
      summary: `Dividir ${inv.invoice_number} ($${Number(inv.total_amount).toLocaleString('es-CO')}): dejar en $${origNew.toLocaleString('es-CO')} (${inv.issue_date}) + nueva factura $${secondNew.toLocaleString('es-CO')} (${args.second_invoice_date})`,
      reason: String(args.reason || 'Separación de pago por cambio/excedente').trim(),
      beforeSnapshot: {
        invoice_number: inv.invoice_number,
        customer_name: inv.customer_name,
        total_amount: inv.total_amount,
        issue_date: inv.issue_date,
      },
      proposedChanges: {
        updated_original_amount: origNew,
        second_invoice_amount: secondNew,
        second_invoice_date: args.second_invoice_date.trim(),
        second_invoice_description: String(args.second_invoice_description || 'Excedente / Ajuste de lente').trim(),
      },
      riskFlags,
    });

    return { ok: true, request: reqRow };
  }

  private static async toolProposePaymentMethodFix(
    ctx: SupportUserContext,
    args: {
      invoice_number: string;
      new_payment_method: string;
      installment_number?: number | null;
      transfer_bank?: string | null;
      reason: string;
    }
  ) {
    const newMethod = String(args.new_payment_method || '').trim().toLowerCase();
    if (!(ALLOWED_PAYMENT_METHODS as readonly string[]).includes(newMethod)) {
      return {
        ok: false,
        error: `Método de pago '${args.new_payment_method}' no válido. Permitidos: ${ALLOWED_PAYMENT_METHODS.join(', ')}.`,
      };
    }

    const lookup = await this.toolGetInvoiceByNumber(ctx.clientId, args.invoice_number);
    if (!lookup.found || !lookup.invoice) return { ok: false, error: lookup.error };
    const inv = lookup.invoice;

    if (inv.has_dian_cufe) {
      return {
        ok: false,
        error: `BLOQUEO DIAN: La factura ${inv.invoice_number} ya tiene CUFE electrónico (${inv.cufe}). No puede modificarse directo.`,
      };
    }
    if (inv.status === 'annulled') {
      return { ok: false, error: `La factura ${inv.invoice_number} ya está anulada.` };
    }

    const hasInstNum =
      args.installment_number !== undefined &&
      args.installment_number !== null &&
      Number.isInteger(Number(args.installment_number)) &&
      Number(args.installment_number) >= 0;

    const cleanBank = args.transfer_bank ? String(args.transfer_bank).trim() : null;

    if (hasInstNum) {
      const targetNum = Number(args.installment_number);
      const inst = (lookup.installments || []).find((it: any) => Number(it.installment_number) === targetNum);
      if (!inst) {
        return {
          ok: false,
          error: `No se encontró la cuota/abono #${targetNum} en la factura ${inv.invoice_number}.`,
        };
      }
      const prevMethod = String(inst.payment_method || inv.payment_method || 'efectivo').toLowerCase();
      const riskFlags: string[] = [];
      if (['efectivo', 'contado'].includes(prevMethod) && !['efectivo', 'contado'].includes(newMethod)) {
        riskFlags.push('REDUCE_CASH_AMOUNT');
      }

      const reqRow = await this.insertChangeRequest(ctx, {
        actionType: 'update_payment_method',
        entityId: inv.id,
        invoiceNumber: inv.invoice_number,
        customerName: inv.customer_name || 'Cliente',
        summary: `Cambiar método de pago abono/cuota #${targetNum} en ${inv.invoice_number} (${inv.customer_name || 'Cliente'}): ${prevMethod} → ${newMethod}`,
        reason: String(args.reason || 'Corrección de método de pago de abono/cuota').trim(),
        beforeSnapshot: {
          invoice_number: inv.invoice_number,
          customer_name: inv.customer_name,
          target: 'installment',
          installment_id: inst.id,
          installment_number: targetNum,
          amount: inst.amount,
          paid_amount: inst.paid_amount,
          payment_method: prevMethod,
          paid_at: inst.paid_at,
        },
        proposedChanges: {
          target: 'installment',
          installment_id: inst.id,
          installment_number: targetNum,
          payment_method: newMethod,
          transfer_bank: cleanBank,
        },
        riskFlags,
      });

      return { ok: true, request: reqRow };
    }

    const prevMethod = String(inv.payment_method || 'efectivo').toLowerCase();
    if (
      (newMethod === 'credito' || newMethod === 'cuotas') &&
      (inv.status === 'paid' || (lookup.installments || []).length === 0)
    ) {
      return {
        ok: false,
        error:
          'Para pasar una factura a crédito con saldo pendiente y activar cuotas en Cartera, NO uses propose_update_payment_method; usa propose_convert_invoice_to_credit indicando el abono inicial, su método de pago y número de cuotas.',
      };
    }

    const riskFlags: string[] = [];
    if (['efectivo', 'contado'].includes(prevMethod) && !['efectivo', 'contado'].includes(newMethod)) {
      riskFlags.push('REDUCE_CASH_AMOUNT');
    }

    const reqRow = await this.insertChangeRequest(ctx, {
      actionType: 'update_payment_method',
      entityId: inv.id,
      invoiceNumber: inv.invoice_number,
      customerName: inv.customer_name || 'Cliente',
      summary: `Cambiar método de pago factura ${inv.invoice_number} (${inv.customer_name || 'Cliente'}): ${prevMethod} → ${newMethod}`,
      reason: String(args.reason || 'Corrección de método de pago').trim(),
      beforeSnapshot: {
        invoice_number: inv.invoice_number,
        customer_name: inv.customer_name,
        target: 'invoice',
        total_amount: inv.total_amount,
        payment_method: prevMethod,
        issue_date: inv.issue_date,
        status: inv.status,
      },
      proposedChanges: {
        target: 'invoice',
        payment_method: newMethod,
        transfer_bank: cleanBank,
      },
      riskFlags,
    });

    return { ok: true, request: reqRow };
  }

  private static async toolProposeConvertInvoiceToCredit(
    ctx: SupportUserContext,
    args: {
      invoice_number: string;
      initial_payment_amount: number;
      initial_payment_method?: string;
      num_installments?: number;
      frequency?: string;
      first_due_date?: string;
      reason: string;
    }
  ) {
    const lookup = await this.toolGetInvoiceByNumber(ctx.clientId, args.invoice_number);
    if (!lookup.found || !lookup.invoice) {
      return { ok: false, error: lookup.error || 'Factura no encontrada.' };
    }
    const inv = lookup.invoice;
    if (inv.has_dian_cufe) {
      return {
        ok: false,
        error: `Bloqueo DIAN: la factura ${inv.invoice_number} ya tiene CUFE y no puede modificarse directamente.`,
      };
    }
    if (inv.status === 'annulled' || inv.status === 'anulada') {
      return { ok: false, error: `La factura ${inv.invoice_number} está anulada.` };
    }
    if ((lookup.installments || []).length > 0) {
      return {
        ok: false,
        error: `La factura ${inv.invoice_number} ya tiene ${(lookup.installments || []).length} cuota(s)/abono(s) registrados en Cartera.`,
      };
    }

    const totalAmount = Number(inv.total_amount || 0);
    const initialPayment = Number(args.initial_payment_amount || 0);
    if (!Number.isFinite(initialPayment) || initialPayment < 0 || initialPayment >= totalAmount) {
      return {
        ok: false,
        error: `El abono inicial ($${initialPayment.toLocaleString('es-CO')}) debe ser mayor o igual a $0 y estrictamente menor al total de la factura ($${totalAmount.toLocaleString('es-CO')}).`,
      };
    }

    const rawMethod = String(args.initial_payment_method || inv.payment_method || 'efectivo').trim().toLowerCase();
    const initMethod = (ALLOWED_PAYMENT_METHODS as readonly string[]).includes(rawMethod) && rawMethod !== 'credito'
      ? rawMethod
      : 'efectivo';

    const numInstallments = Math.max(1, Math.min(24, Math.floor(Number(args.num_installments || 1))));
    const rawFreq = String(args.frequency || 'quincenal').trim().toLowerCase();
    const frequency: 'semanal' | 'quincenal' | 'mensual' =
      rawFreq === 'semanal' ? 'semanal' : rawFreq === 'mensual' ? 'mensual' : 'quincenal';

    let firstDueDate = String(args.first_due_date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDueDate)) {
      const d = new Date();
      if (frequency === 'semanal') d.setDate(d.getDate() + 7);
      else if (frequency === 'mensual') d.setMonth(d.getMonth() + 1);
      else d.setDate(d.getDate() + 15);
      firstDueDate = d.toISOString().slice(0, 10);
    }

    const remainingBalance = Math.round((totalAmount - initialPayment) * 100) / 100;
    const prevMethod = String(inv.payment_method || 'efectivo').toLowerCase();
    const riskFlags: string[] = ['CREDIT_CONVERSION'];
    if (['efectivo', 'contado'].includes(prevMethod) && (initMethod !== 'efectivo' || initialPayment < totalAmount)) {
      riskFlags.push('REDUCE_CASH_AMOUNT');
    }

    const reqRow = await this.insertChangeRequest(ctx, {
      actionType: 'convert_invoice_to_credit',
      entityType: 'invoice',
      entityId: inv.id,
      invoiceNumber: inv.invoice_number,
      customerName: inv.customer_name || 'Cliente',
      summary: `Convertir ${inv.invoice_number} (${inv.customer_name || 'Cliente'}) a CRÉDITO: abono $${initialPayment.toLocaleString('es-CO')} (${initMethod}) + saldo $${remainingBalance.toLocaleString('es-CO')} en ${numInstallments} cuota(s)`,
      reason: String(args.reason || 'Conversión de factura a crédito con abono inicial y cuotas en cartera').trim(),
      beforeSnapshot: {
        invoice_number: inv.invoice_number,
        customer_name: inv.customer_name,
        total_amount: totalAmount,
        payment_method: prevMethod,
        status: inv.status,
        installments_count: 0,
      },
      proposedChanges: {
        payment_method: 'credito',
        status: 'pending',
        initial_payment_amount: initialPayment,
        initial_payment_method: initMethod,
        remaining_balance: remainingBalance,
        num_installments: numInstallments,
        frequency,
        first_due_date: firstDueDate,
      },
      riskFlags,
    });

    return { ok: true, request: reqRow };
  }

  private static async toolGetCashShiftByDate(clientId: string, shiftDate?: string) {
    const cleanDate = String(shiftDate || '').trim();
    let rows: any[] = [];

    if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      const exactRes = await pool.query(
        `SELECT id, start_time, end_time, opened_by_name, closed_by_name,
                initial_cash, total_cash_sales, cash_expenses,
                expected_cash, reported_cash_in_drawer, cash_difference,
                status, notes,
                TO_CHAR(start_time AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') AS shift_date_local
         FROM cash_shifts
         WHERE client_id = $1
           AND (
             (start_time AT TIME ZONE 'America/Bogota')::date = $2::date
             OR (end_time AT TIME ZONE 'America/Bogota')::date = $2::date
           )
         ORDER BY start_time DESC`,
        [clientId, cleanDate]
      );
      rows = exactRes.rows;
    }

    if (rows.length === 0) {
      const recentRes = await pool.query(
        `SELECT id, start_time, end_time, opened_by_name, closed_by_name,
                initial_cash, total_cash_sales, cash_expenses,
                expected_cash, reported_cash_in_drawer, cash_difference,
                status, notes,
                TO_CHAR(start_time AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') AS shift_date_local
         FROM cash_shifts
         WHERE client_id = $1
         ORDER BY start_time DESC
         LIMIT 10`,
        [clientId]
      );
      rows = recentRes.rows;
    }

    if (rows.length === 0) {
      return { found: false, message: 'No se encontraron turnos o cierres de caja registrados para esta sede.' };
    }

    return {
      found: true,
      exact_date_requested: cleanDate || null,
      shifts: rows.map((s) => ({
        id: s.id,
        shift_date: s.shift_date_local,
        status: s.status,
        opened_by_name: s.opened_by_name,
        closed_by_name: s.closed_by_name,
        initial_cash: Number(s.initial_cash || 0),
        total_cash_sales: Number(s.total_cash_sales || 0),
        cash_expenses: Number(s.cash_expenses || 0),
        expected_cash: Number(s.expected_cash || 0),
        reported_cash_in_drawer: Number(s.reported_cash_in_drawer || 0),
        cash_difference: Number(s.cash_difference || 0),
        notes: s.notes || null,
      })),
    };
  }

  private static async toolProposeCashOpeningBaseFix(
    ctx: SupportUserContext,
    args: { shift_id?: string; shift_date?: string; new_initial_cash: number; reason: string }
  ) {
    const newBase = Number(args.new_initial_cash);
    if (!Number.isFinite(newBase) || newBase < 0) {
      return { ok: false, error: 'La nueva base inicial debe ser un monto válido mayor o igual a 0.' };
    }

    let shift: any = null;
    if (args.shift_id && isUuid(args.shift_id)) {
      const r = await pool.query(
        `SELECT *, TO_CHAR(start_time AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') AS shift_date_local
         FROM cash_shifts WHERE id = $1 AND client_id = $2 LIMIT 1`,
        [args.shift_id, ctx.clientId]
      );
      shift = r.rows[0] || null;
    } else if (args.shift_date && /^\d{4}-\d{2}-\d{2}$/.test(String(args.shift_date).trim())) {
      const r = await pool.query(
        `SELECT *, TO_CHAR(start_time AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') AS shift_date_local
         FROM cash_shifts
         WHERE client_id = $1
           AND (
             (start_time AT TIME ZONE 'America/Bogota')::date = $2::date
             OR (end_time AT TIME ZONE 'America/Bogota')::date = $2::date
           )
         ORDER BY start_time DESC
         LIMIT 1`,
        [ctx.clientId, String(args.shift_date).trim()]
      );
      shift = r.rows[0] || null;
    }

    if (!shift) {
      return {
        ok: false,
        error: 'No encontré el cierre/turno de caja indicado. Consulta primero con get_cash_shift_by_date.',
      };
    }

    const oldBase = Number(shift.initial_cash || 0);
    if (Math.abs(oldBase - newBase) < 0.01) {
      return {
        ok: false,
        error: `La base inicial del turno ya es $${oldBase.toLocaleString('es-CO')}.`,
      };
    }

    const cashSales = Number(shift.total_cash_sales || 0);
    const cashExpenses = Number(shift.cash_expenses || 0);
    const reported = Number(shift.reported_cash_in_drawer || 0);
    const oldExpected = Number(shift.expected_cash ?? (oldBase + cashSales - cashExpenses));
    const oldDiff = Number(shift.cash_difference ?? (shift.status === 'closed' ? reported - oldExpected : 0));
    const newExpected = newBase + cashSales - cashExpenses;
    const newDiff = shift.status === 'closed' ? reported - newExpected : 0;
    const dateLabel = shift.shift_date_local || String(args.shift_date || '').trim() || 'SIN-FECHA';

    const reqRow = await this.insertChangeRequest(ctx, {
      actionType: 'update_cash_opening_base',
      entityType: 'cash_shift',
      entityId: shift.id,
      invoiceNumber: `CAJA-${dateLabel}`,
      customerName: shift.closed_by_name || shift.opened_by_name || 'Arqueo de Caja',
      summary: `Corregir base inicial de caja (${dateLabel}): $${oldBase.toLocaleString('es-CO')} → $${newBase.toLocaleString('es-CO')}`,
      reason: String(args.reason || 'Ajuste de base inicial de caja solicitado por colaborador').trim(),
      beforeSnapshot: {
        shift_date: dateLabel,
        status: shift.status,
        initial_cash: oldBase,
        expected_cash: oldExpected,
        reported_cash_in_drawer: reported,
        cash_difference: oldDiff,
      },
      proposedChanges: {
        shift_date: dateLabel,
        initial_cash: newBase,
        expected_cash: newExpected,
        cash_difference: newDiff,
      },
      riskFlags: ['CASH_REGISTER_ADJUSTMENT'],
    });

    return { ok: true, request: reqRow };
  }

  // ── Flujo principal de chat con Gemini Function Calling ──

  static async handleChat(
    ctx: SupportUserContext,
    userMessage: string,
    contextInvoiceNumber?: string
  ): Promise<ChatTurnResult> {
    const cleanMsg = String(userMessage || '').trim();
    if (!cleanMsg) {
      return { reply: 'Escribe o dicta qué factura o novedad necesitas corregir.', createdRequests: [] };
    }

    // 1. Filtro de seguridad perimetral (Prompt Injection / Off-topic)
    const guardrail = GuardrailsService.validateIncoming(
      cleanMsg,
      ctx.clientName || 'Frant ERP',
      'erp_support'
    );
    if (!guardrail.allowed) {
      return {
        reply: guardrail.response || 'Solicitud bloqueada por política de seguridad interna.',
        createdRequests: [],
        blocked: true,
      };
    }

    // Guardar mensaje del usuario en ai_support_messages
    await pool.query(
      `INSERT INTO ai_support_messages (client_id, user_id, user_name, role, content)
       VALUES ($1, $2, $3, 'user', $4)`,
      [ctx.clientId, ctx.userId, ctx.userName, cleanMsg]
    );

    // Recuperar últimos 10 mensajes de esta sesión de usuario en esta sede
    const histRes = await pool.query(
      `SELECT role, content
       FROM ai_support_messages
       WHERE client_id = $1 AND user_id = $2
       ORDER BY created_at DESC
       LIMIT 12`,
      [ctx.clientId, ctx.userId]
    );
    const historyTurns = histRes.rows.reverse();
    const contents: any[] = [];
    for (const row of historyTurns) {
      const mappedRole = row.role === 'assistant' ? 'model' : 'user';
      // Evitar dos mensajes consecutivos del mismo rol
      if (contents.length > 0 && contents[contents.length - 1].role === mappedRole) {
        contents[contents.length - 1].parts.push({ text: row.content });
      } else {
        contents.push({ role: mappedRole, parts: [{ text: row.content }] });
      }
    }

    const todayYmd = new Date().toISOString().slice(0, 10);
    const systemInstruction = `Eres el Asistente Oficial de Soporte Operativo de Frant ERP para la sede "${ctx.clientName || ctx.clientId}".
Estás atendiendo a ${ctx.userName} (rol: ${ctx.userRole}). Fecha actual del sistema: ${todayYmd}.
${contextInvoiceNumber ? `El usuario abrió el soporte desde la factura #${contextInvoiceNumber}. Consúltala primero con get_invoice_by_number.` : ''}

REGLAS INQUEBRANTABLES DE SEGURIDAD, CERO ALUCINACIONES Y PLANES CONCRETOS:
1. NUNCA inventes números de factura, montos, fechas, bases de caja ni IDs. SIEMPRE consulta primero con get_invoice_by_number, search_invoices_by_customer, find_duplicate_invoices o get_cash_shift_by_date.
2. Si el usuario pregunta por SU configuración actual ("¿qué plan tengo?", "¿tengo envío automático DIAN?", "¿por qué no veo X módulo?", "¿qué cuentas bancarias tengo creadas?"), consulta PRIMERO con get_store_operational_context. NUNCA adivines permisos, bancos ni estado fiscal.
3. Tus herramientas de cambio NO aplican modificaciones directas; crean una Solicitud de Cambio que queda en Bandeja de Aprobación para que un Admin/Gerente la apruebe en 1 clic. Esto incluye correcciones de facturas, métodos de pago, **conversión de facturas pagadas/contado a crédito con abono inicial y cuotas en Cartera** (usando propose_convert_invoice_to_credit — NUNCA uses propose_update_payment_method para pasar una factura a crédito con saldo pendiente) y **base inicial de cierres/arqueos de caja** (usando get_cash_shift_by_date + propose_update_cash_opening_base). Deja claro que queda pendiente de aprobación gerencial.
4. Si el usuario da información incompleta para una corrección (sin número de factura o fecha/monto exacto), PREGUNTA brevemente el dato que falta ANTES de crear la solicitud.
5. Si una factura tiene CUFE DIAN (has_dian_cufe = true), explica que por norma legal DIAN no se puede editar ni anular directo y debe emitirse Nota Crédito/Débito.
6. PLANES CONCRETOS Y CERO ALUCINACIONES: Cuando expliques cómo hacer un proceso, qué planes comerciales existen o dónde está una función:
   - Usa EXCLUSIVAMENTE las rutas del menú lateral, botones reales, cuentas PUC, reglas DIAN y cifras exactas del CATÁLOGO OFICIAL adjunto abajo.
   - Entrega un plan concreto paso a paso adaptado al rol/vertical real y advierte sobre el impacto real (Caja 110505, Bancos, Inventario, Cartera 1305 o P&G).
   - Incluye el enlace Markdown a la Guía de Aprendizaje (/aprende?topic=...) para que practique sin miedo a crear datos falsos en producción.
   - Si pregunta por una función o botón que NO figura en el catálogo ni en herramientas, di con honestidad que no existe en esa pantalla y sugiere escalarlo en la pestaña **Tickets**.
7. Responde en español, conciso y verificable.

${ERP_NAVIGATION_MANUAL}`;

    const declarations: any[] = [
      {
        name: 'get_store_operational_context',
        description: 'Consulta en solo lectura la configuración REAL de la tienda actual: plan comercial y cupos IA, proveedor DIAN (Factus/Alegra/Siigo) y si está manual o automático al cobrar, régimen tributario, cuentas bancarias registradas y módulos permitidos para el rol del usuario.',
        parameters: {
          type: 'OBJECT',
          properties: {},
        },
      },
      {
        name: 'get_invoice_by_number',
        description: 'Consulta los detalles exactos, ítems, cuotas y estado DIAN (CUFE) de una factura por su número (ej. FV-7708).',
        parameters: {
          type: 'OBJECT',
          properties: {
            invoice_number: { type: 'STRING', description: 'Número de la factura (ej: FV-7708)' },
          },
          required: ['invoice_number'],
        },
      },
      {
        name: 'search_invoices_by_customer',
        description: 'Busca facturas del negocio actual por nombre o cédula del cliente.',
        parameters: {
          type: 'OBJECT',
          properties: {
            customer_query: { type: 'STRING', description: 'Nombre o cédula del cliente' },
          },
          required: ['customer_query'],
        },
      },
      {
        name: 'find_duplicate_invoices',
        description: 'Busca facturas activas que puedan estar duplicadas para un cliente o número de factura.',
        parameters: {
          type: 'OBJECT',
          properties: {
            query_or_invoice: { type: 'STRING', description: 'Nombre del cliente o número de factura' },
          },
          required: ['query_or_invoice'],
        },
      },
      {
        name: 'propose_invoice_amount_fix',
        description: 'Crea una solicitud formal (pendiente de aprobación gerencial) para corregir el monto total de una factura POS sin CUFE DIAN.',
        parameters: {
          type: 'OBJECT',
          properties: {
            invoice_number: { type: 'STRING', description: 'Número de factura (ej: FV-7708)' },
            new_total_amount: { type: 'NUMBER', description: 'Nuevo monto total en COP (sin puntos ni comas)' },
            reason: { type: 'STRING', description: 'Motivo claro de la corrección' },
          },
          required: ['invoice_number', 'new_total_amount', 'reason'],
        },
      },
      {
        name: 'propose_invoice_date_fix',
        description: 'Crea una solicitud formal para corregir la fecha de emisión (y opcionalmente vencimiento) de una factura POS sin CUFE DIAN.',
        parameters: {
          type: 'OBJECT',
          properties: {
            invoice_number: { type: 'STRING', description: 'Número de factura' },
            new_issue_date: { type: 'STRING', description: 'Nueva fecha de emisión en formato YYYY-MM-DD' },
            new_due_date: { type: 'STRING', description: 'Opcional: nueva fecha de vencimiento en formato YYYY-MM-DD' },
            reason: { type: 'STRING', description: 'Motivo claro de la corrección de fecha' },
          },
          required: ['invoice_number', 'new_issue_date', 'reason'],
        },
      },
      {
        name: 'propose_invoice_annulment',
        description: 'Crea una solicitud formal para anular una factura duplicada o errónea (devolverá stock y cancelará cuotas tras aprobación).',
        parameters: {
          type: 'OBJECT',
          properties: {
            invoice_number: { type: 'STRING', description: 'Número de factura a anular' },
            reason: { type: 'STRING', description: 'Motivo de la anulación' },
          },
          required: ['invoice_number', 'reason'],
        },
      },
      {
        name: 'propose_invoice_split',
        description: 'Crea una solicitud formal para dividir una factura en dos: actualiza el monto de la original y crea una segunda factura en la fecha indicada.',
        parameters: {
          type: 'OBJECT',
          properties: {
            invoice_number: { type: 'STRING', description: 'Número de la factura original' },
            updated_original_amount: { type: 'NUMBER', description: 'Nuevo monto de la factura original' },
            second_invoice_amount: { type: 'NUMBER', description: 'Monto de la segunda factura nueva' },
            second_invoice_date: { type: 'STRING', description: 'Fecha exacta YYYY-MM-DD de la segunda factura' },
            second_invoice_description: { type: 'STRING', description: 'Descripción del ítem de la segunda factura' },
            reason: { type: 'STRING', description: 'Motivo de la división' },
          },
          required: [
            'invoice_number',
            'updated_original_amount',
            'second_invoice_amount',
            'second_invoice_date',
            'second_invoice_description',
            'reason',
          ],
        },
      },
      {
        name: 'propose_update_payment_method',
        description:
          'Crea una solicitud de aprobación para corregir el método de pago de una factura o de un abono/cuota específico (efectivo, transferencia, tarjeta_credito, tarjeta_debito, sistecredito, addi, credito).',
        parameters: {
          type: 'OBJECT',
          properties: {
            invoice_number: { type: 'STRING', description: 'Número de la factura (ej: FV-1821)' },
            new_payment_method: {
              type: 'STRING',
              description: 'Nuevo método: efectivo, transferencia, tarjeta_credito, tarjeta_debito, sistecredito, addi o credito',
            },
            installment_number: {
              type: 'NUMBER',
              description: 'Número de cuota/abono (0 = abono inicial, 1 = cuota 1, etc.) si el cambio es sobre un abono específico; omitir si aplica a toda la factura',
            },
            transfer_bank: { type: 'STRING', description: 'Banco o entidad si aplica (opcional, ej: Bancolombia, Nequi)' },
            reason: { type: 'STRING', description: 'Motivo de la corrección' },
          },
          required: ['invoice_number', 'new_payment_method', 'reason'],
        },
      },
      {
        name: 'get_cash_shift_by_date',
        description: 'Consulta los turnos/cierres de caja (arqueos) de la sede por fecha (YYYY-MM-DD) o los más recientes, mostrando base inicial, ventas en efectivo, gastos, efectivo esperado, contado y diferencia (excedente/faltante).',
        parameters: {
          type: 'OBJECT',
          properties: {
            shift_date: { type: 'STRING', description: 'Fecha del turno o cierre de caja en formato YYYY-MM-DD (ej: 2026-12-03). Opcional.' },
          },
        },
      },
      {
        name: 'propose_update_cash_opening_base',
        description: 'Crea una solicitud de aprobación gerencial para corregir la base inicial (initial_cash) de un turno o cierre de caja y recalcular automáticamente el efectivo esperado y el excedente/faltante.',
        parameters: {
          type: 'OBJECT',
          properties: {
            shift_id: { type: 'STRING', description: 'UUID exacto del turno de caja obtenido con get_cash_shift_by_date (preferido)' },
            shift_date: { type: 'STRING', description: 'Fecha del turno de caja en formato YYYY-MM-DD (ej: 2026-12-03)' },
            new_initial_cash: { type: 'NUMBER', description: 'Nuevo valor exacto en COP de la base inicial (ej: 107600)' },
            reason: { type: 'STRING', description: 'Motivo detallado del ajuste de base inicial' },
          },
          required: ['new_initial_cash', 'reason'],
        },
      },
      {
        name: 'propose_convert_invoice_to_credit',
        description: 'Crea una solicitud de aprobación gerencial para convertir una factura pagada/contado (o sin cuotas) a CRÉDITO en estado pending, asentando el abono inicial (#0) con su método de pago y generando las cuotas pendientes (#1..N) en Cartera.',
        parameters: {
          type: 'OBJECT',
          properties: {
            invoice_number: { type: 'STRING', description: 'Número de la factura (ej: FV-7771)' },
            initial_payment_amount: { type: 'NUMBER', description: 'Valor en COP del abono inicial ya recibido (ej: 165000). Puede ser 0 si no hubo abono.' },
            initial_payment_method: { type: 'STRING', description: 'Método de pago del abono inicial: efectivo, transferencia, tarjeta_credito, tarjeta_debito, sistecredito o addi' },
            num_installments: { type: 'NUMBER', description: 'Número de cuotas pendientes para el saldo restante (default: 1)' },
            frequency: { type: 'STRING', description: 'Frecuencia de cuotas: semanal, quincenal (default) o mensual' },
            first_due_date: { type: 'STRING', description: 'Fecha de vencimiento de la primera cuota pendiente en formato YYYY-MM-DD (opcional)' },
            reason: { type: 'STRING', description: 'Motivo de la conversión a crédito' },
          },
          required: ['invoice_number', 'initial_payment_amount', 'reason'],
        },
      },
    ];

    const createdRequests: any[] = [];
    const ai = this.getAIClient();
    const candidateModels = GEMINI_TOOLS_MODELS;
    let replyText = '';

    for (const modelName of candidateModels) {
      try {
        const localContents = JSON.parse(JSON.stringify(contents));
        const genConfig = buildGeminiConfig(modelName, {
          systemInstruction,
          tools: [{ functionDeclarations: declarations }],
        });
        for (let turn = 0; turn < 6; turn++) {
          const result: any = await ai.models.generateContent({
            model: modelName,
            contents: localContents,
            config: genConfig,
          });

          const candidate = result.candidates?.[0];
          const parts = candidate?.content?.parts || [];
          const functionCalls = parts.filter((p: any) => p.functionCall).map((p: any) => p.functionCall);

          if (!functionCalls || functionCalls.length === 0) {
            replyText = result.text || parts.map((p: any) => p.text || '').join('') || '';
            break;
          }

          localContents.push({ role: 'model', parts });
          const functionResponseParts: any[] = [];

          for (const call of functionCalls) {
            const args = (call.args || {}) as Record<string, any>;
            let toolOutput: any;

            try {
              if (call.name === 'get_store_operational_context') {
                toolOutput = await getStoreOperationalContext({
                  clientId: ctx.clientId,
                  userName: ctx.userName,
                  userRole: ctx.userRole,
                });
              } else if (call.name === 'get_invoice_by_number') {
                toolOutput = await this.toolGetInvoiceByNumber(ctx.clientId, args.invoice_number);
              } else if (call.name === 'search_invoices_by_customer') {
                toolOutput = await this.toolSearchInvoicesByCustomer(ctx.clientId, args.customer_query);
              } else if (call.name === 'find_duplicate_invoices') {
                toolOutput = await this.toolFindDuplicateInvoices(ctx.clientId, args.query_or_invoice);
              } else if (call.name === 'propose_invoice_amount_fix') {
                toolOutput = await this.toolProposeAmountFix(ctx, args as any);
                if (toolOutput.ok && toolOutput.request) createdRequests.push(toolOutput.request);
              } else if (call.name === 'propose_invoice_date_fix') {
                toolOutput = await this.toolProposeDateFix(ctx, args as any);
                if (toolOutput.ok && toolOutput.request) createdRequests.push(toolOutput.request);
              } else if (call.name === 'propose_invoice_annulment') {
                toolOutput = await this.toolProposeAnnulment(ctx, args as any);
                if (toolOutput.ok && toolOutput.request) createdRequests.push(toolOutput.request);
              } else if (call.name === 'propose_invoice_split') {
                toolOutput = await this.toolProposeSplitInvoice(ctx, args as any);
                if (toolOutput.ok && toolOutput.request) createdRequests.push(toolOutput.request);
              } else if (call.name === 'propose_update_payment_method') {
                toolOutput = await this.toolProposePaymentMethodFix(ctx, args as any);
                if (toolOutput.ok && toolOutput.request) createdRequests.push(toolOutput.request);
              } else if (call.name === 'get_cash_shift_by_date') {
                toolOutput = await this.toolGetCashShiftByDate(ctx.clientId, args.shift_date);
              } else if (call.name === 'propose_update_cash_opening_base') {
                toolOutput = await this.toolProposeCashOpeningBaseFix(ctx, args as any);
                if (toolOutput.ok && toolOutput.request) createdRequests.push(toolOutput.request);
              } else if (call.name === 'propose_convert_invoice_to_credit') {
                toolOutput = await this.toolProposeConvertInvoiceToCredit(ctx, args as any);
                if (toolOutput.ok && toolOutput.request) createdRequests.push(toolOutput.request);
              } else {
                toolOutput = { ok: false, error: `Herramienta no autorizada: ${call.name}` };
              }
            } catch (toolErr: any) {
              toolOutput = { ok: false, error: toolErr.message || 'Error ejecutando herramienta' };
            }

            functionResponseParts.push({
              functionResponse: {
                name: call.name,
                response: { result: JSON.stringify(toolOutput) },
              },
            });
          }

          localContents.push({ role: 'user', parts: functionResponseParts });
        }

        if (replyText) break;
      } catch (modelErr: any) {
        console.warn(`[SupportAI] Falló modelo '${modelName}':`, modelErr?.message || modelErr);
        if (modelName === candidateModels[candidateModels.length - 1]) {
          throw modelErr;
        }
      }
    }

    const finalReply = GuardrailsService.maskSensitivePII(
      replyText || 'He revisado la información. Si necesitas generar una solicitud adicional, indícame el número de factura exacto.'
    );

    const requestIds = createdRequests.map((r) => r.id);
    await pool.query(
      `INSERT INTO ai_support_messages (client_id, user_id, user_name, role, content, created_request_ids)
       VALUES ($1, $2, $3, 'assistant', $4, $5::jsonb)`,
      [ctx.clientId, ctx.userId, 'Soporte IA', finalReply, JSON.stringify(requestIds)]
    );

    return { reply: finalReply, createdRequests };
  }

  // ── Ejecutor Determinístico Atómico tras Aprobación Gerencial ──

  static async applyApprovedChangeRequest(
    clientId: string,
    requestId: string,
    reviewer: { userId: string | null; userName: string; userRole: string },
    reviewNotes?: string
  ) {
    const dbClient = await pool.connect();
    try {
      await dbClient.query('BEGIN');

      const reqRes = await dbClient.query(
        `SELECT * FROM ai_change_requests WHERE id = $1 AND client_id = $2 FOR UPDATE`,
        [requestId, clientId]
      );
      if (reqRes.rows.length === 0) {
        throw new Error('Solicitud de cambio no encontrada en esta sede.');
      }
      const reqRow = reqRes.rows[0];
      if (reqRow.status !== 'pending') {
        throw new Error(`Esta solicitud ya fue procesada (estado actual: ${reqRow.status}).`);
      }

      const changes = typeof reqRow.proposed_changes === 'string'
        ? JSON.parse(reqRow.proposed_changes)
        : (reqRow.proposed_changes || {});

      let appliedResult: any = {};

      if (reqRow.action_type === 'update_cash_opening_base') {
        const shiftRes = await dbClient.query(
          `SELECT * FROM cash_shifts WHERE id = $1 AND client_id = $2 FOR UPDATE`,
          [reqRow.entity_id, clientId]
        );
        if (shiftRes.rows.length === 0) {
          throw new Error(`Turno/cierre de caja ${reqRow.entity_id} no encontrado.`);
        }
        const shift = shiftRes.rows[0];
        const newBase = Number(changes.initial_cash);
        if (!Number.isFinite(newBase) || newBase < 0) {
          throw new Error('Base inicial propuesta inválida.');
        }

        const oldBase = Number(shift.initial_cash || 0);
        const cashSales = Number(shift.total_cash_sales || 0);
        const cashExpenses = Number(shift.cash_expenses || 0);
        const reported = Number(shift.reported_cash_in_drawer || 0);
        const auditLine = `[Soporte IA aprobado por ${reviewer.userName}: Base inicial $${oldBase.toLocaleString('es-CO')} -> $${newBase.toLocaleString('es-CO')}]`;

        if (shift.status === 'closed') {
          const newExpected = newBase + cashSales - cashExpenses;
          const newDiff = reported - newExpected;
          await dbClient.query(
            `UPDATE cash_shifts
             SET initial_cash = $1,
                 expected_cash = $2,
                 cash_difference = $3,
                 notes = CASE WHEN COALESCE(notes, '') != '' THEN notes || E'\\n' || $4 ELSE $4 END
             WHERE id = $5 AND client_id = $6`,
            [newBase, newExpected, newDiff, auditLine, shift.id, clientId]
          );
          appliedResult = {
            shift_id: shift.id,
            old_initial_cash: oldBase,
            new_initial_cash: newBase,
            new_expected_cash: newExpected,
            new_cash_difference: newDiff,
          };
        } else {
          await dbClient.query(
            `UPDATE cash_shifts
             SET initial_cash = $1,
                 notes = CASE WHEN COALESCE(notes, '') != '' THEN notes || E'\\n' || $2 ELSE $2 END
             WHERE id = $3 AND client_id = $4`,
            [newBase, auditLine, shift.id, clientId]
          );
          appliedResult = {
            shift_id: shift.id,
            old_initial_cash: oldBase,
            new_initial_cash: newBase,
            status: shift.status,
          };
        }
      } else {
        const invRes = await dbClient.query(
          `SELECT * FROM invoices WHERE id = $1 AND client_id = $2 FOR UPDATE`,
          [reqRow.entity_id, clientId]
        );
        if (invRes.rows.length === 0) {
          throw new Error(`Factura ${reqRow.invoice_number || reqRow.entity_id} no encontrada.`);
        }
        const inv = invRes.rows[0];
        if (inv.cufe && String(inv.cufe).trim().length > 0) {
          throw new Error(`Bloqueo legal DIAN: la factura ${inv.invoice_number} ya tiene CUFE asignado.`);
        }

        if (reqRow.action_type === 'update_invoice_amount') {
        if (inv.status === 'annulled') throw new Error('No se puede editar el monto de una factura anulada.');
        const newTotal = Number(changes.total_amount);
        if (!Number.isFinite(newTotal) || newTotal <= 0) throw new Error('Monto propuesto inválido.');

        await dbClient.query(
          `UPDATE invoices
           SET total_amount = $1,
               updated_at = CASE WHEN status = 'paid' THEN updated_at ELSE NOW() END
           WHERE id = $2 AND client_id = $3`,
          [newTotal, inv.id, clientId]
        );

        const itemsRes = await dbClient.query(
          `SELECT id, quantity, price FROM invoice_items WHERE invoice_id = $1 ORDER BY id ASC`,
          [inv.id]
        );
        if (itemsRes.rows.length === 1) {
          const item = itemsRes.rows[0];
          const qty = Math.max(1, Number(item.quantity || 1));
          const unitPrice = Math.round((newTotal / qty) * 100) / 100;
          await dbClient.query(`UPDATE invoice_items SET price = $1 WHERE id = $2`, [unitPrice, item.id]);
        }

        appliedResult = {
          updated_invoice: inv.invoice_number,
          previous_total: Number(inv.total_amount),
          new_total: newTotal,
        };
      } else if (reqRow.action_type === 'update_invoice_date') {
        if (inv.status === 'annulled') throw new Error('No se puede editar la fecha de una factura anulada.');
        const newIssue = String(changes.issue_date || '').trim();
        if (!DATE_YMD_REGEX.test(newIssue)) throw new Error('Fecha de emisión propuesta inválida.');
        const newDue = changes.due_date && DATE_YMD_REGEX.test(String(changes.due_date))
          ? `${changes.due_date}T12:00:00`
          : null;

        await dbClient.query(
          `UPDATE invoices
           SET created_at = $1::timestamp,
               due_date = COALESCE($2::timestamp, due_date),
               updated_at = CASE WHEN status = 'paid' THEN NULL ELSE NOW() END
           WHERE id = $3 AND client_id = $4`,
          [`${newIssue}T12:00:00`, newDue, inv.id, clientId]
        );

        appliedResult = {
          updated_invoice: inv.invoice_number,
          previous_issue_date: formatDateYmd(inv.created_at),
          new_issue_date: newIssue,
          new_due_date: changes.due_date || formatDateYmd(inv.due_date),
        };
      } else if (reqRow.action_type === 'annul_invoice') {
        if (inv.status === 'annulled') throw new Error('La factura ya estaba anulada.');

        await dbClient.query(
          `UPDATE invoices SET status = 'annulled', updated_at = NOW() WHERE id = $1 AND client_id = $2`,
          [inv.id, clientId]
        );

        const itemsRes = await dbClient.query(
          `SELECT product_id, variant_id, quantity, product_name FROM invoice_items WHERE invoice_id = $1`,
          [inv.id]
        );
        let restockedCount = 0;
        for (const item of itemsRes.rows) {
          const qty = parseInt(item.quantity, 10) || 1;
          if (isUuid(item.variant_id)) {
            await dbClient.query(
              `UPDATE product_variants SET stock = stock + $1 WHERE id = $2 AND client_id = $3`,
              [qty, item.variant_id, clientId]
            );
          }
          if (isUuid(item.product_id)) {
            const prodRes = await dbClient.query(
              `UPDATE products SET stock = stock + $1 WHERE id = $2 AND client_id = $3 RETURNING stock`,
              [qty, item.product_id, clientId]
            );
            const currStock = Number(prodRes.rows[0]?.stock || 0);
            const prevStock = Math.max(0, currStock - qty);
            try {
              await dbClient.query(
                `INSERT INTO stock_movements (client_id, product_id, movement_type, quantity, previous_stock, new_stock, reference_id, reference_type, notes, created_by)
                 VALUES ($1, $2, 'annulment_restock', $3, $4, $5, $6, 'invoice', $7, $8)`,
                [
                  clientId,
                  item.product_id,
                  qty,
                  prevStock,
                  currStock,
                  inv.id,
                  `Reintegro por anulación vía Soporte IA (${inv.invoice_number}): ${reqRow.reason}`,
                  reviewer.userName,
                ]
              );
            } catch {
              // Ignorar si tabla auxiliar falla
            }
            restockedCount += 1;
          }
        }

        await dbClient.query(`UPDATE lab_jobs SET status = 'cancelled' WHERE invoice_id = $1 AND client_id = $2`, [inv.id, clientId]).catch(() => {});
        await dbClient.query(`UPDATE invoice_installments SET status = 'cancelled' WHERE invoice_id = $1`, [inv.id]).catch(() => {});

        const annulUserUuid = isUuid(reviewer.userId) ? reviewer.userId : null;
        await dbClient.query(
          `INSERT INTO invoice_annulments (client_id, invoice_id, annulled_by_user_id, annulled_by_name, reason)
           VALUES ($1, $2, $3, $4, $5)`,
          [clientId, inv.id, annulUserUuid, reviewer.userName, `[Soporte IA] ${reqRow.reason}`]
        ).catch(() => {});

        appliedResult = {
          annulled_invoice: inv.invoice_number,
          items_restocked: restockedCount,
        };
        await reverseEntryForSource({
          clientId,
          sourceType: 'invoice',
          sourceId: String(inv.id),
          reason: `[Soporte IA] ${reqRow.reason}`,
          createdBy: reviewer.userName,
        }).catch((err: any) => console.warn('[SupportAI Hook Annul FV]:', err?.message || err));
      } else if (reqRow.action_type === 'split_invoice') {
        if (inv.status === 'annulled') throw new Error('No se puede dividir una factura anulada.');
        const updatedOrig = Number(changes.updated_original_amount);
        const secondAmt = Number(changes.second_invoice_amount);
        const secondDate = String(changes.second_invoice_date || '').trim();
        const secondDesc = String(changes.second_invoice_description || 'Excedente / Cambio de fórmula').trim();

        if (!Number.isFinite(updatedOrig) || updatedOrig <= 0 || !Number.isFinite(secondAmt) || secondAmt <= 0) {
          throw new Error('Montos de división inválidos.');
        }
        if (!DATE_YMD_REGEX.test(secondDate)) {
          throw new Error('Fecha de segunda factura inválida.');
        }

        // 1. Actualizar factura original e ítem principal
        await dbClient.query(
          `UPDATE invoices SET total_amount = $1, updated_at = NOW() WHERE id = $2 AND client_id = $3`,
          [updatedOrig, inv.id, clientId]
        );
        const origItems = await dbClient.query(
          `SELECT id, quantity FROM invoice_items WHERE invoice_id = $1 ORDER BY id ASC`,
          [inv.id]
        );
        if (origItems.rows.length === 1) {
          const qty = Math.max(1, Number(origItems.rows[0].quantity || 1));
          await dbClient.query(
            `UPDATE invoice_items SET price = $1 WHERE id = $2`,
            [Math.round((updatedOrig / qty) * 100) / 100, origItems.rows[0].id]
          );
        }

        // 2. Calcular siguiente consecutivo FV-XXXX para la nueva factura
        const maxRes = await dbClient.query(
          `SELECT invoice_number FROM invoices WHERE client_id = $1`,
          [clientId]
        );
        let maxNum = 1000;
        for (const r of maxRes.rows) {
          const m = String(r.invoice_number || '').match(/(\d+)/);
          if (m) {
            const n = parseInt(m[1], 10);
            if (n > maxNum) maxNum = n;
          }
        }
        const nextInvNumber = `FV-${maxNum + 1}`;
        const ts = `${secondDate}T12:00:00`;

        const newInvRes = await dbClient.query(
          `INSERT INTO invoices (
             client_id, customer_id, crm_customer_id, invoice_number, customer_name, customer_phone,
             customer_document_type, customer_document_number, customer_email, customer_address,
             total_amount, status, due_date, payment_method, installments_count,
             delivery_method, delivery_fee, delivery_status,
             seller_employee_id, employee_id, seller_name, created_by_user_id, created_by_user_name, created_at
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'paid',$12,$13,1,'local',0,'entregado',$14,$15,$16,$17,$18,$19)
           RETURNING id, invoice_number`,
          [
            clientId,
            inv.customer_id || null,
            inv.crm_customer_id || null,
            nextInvNumber,
            inv.customer_name,
            inv.customer_phone || null,
            inv.customer_document_type || 'CC',
            inv.customer_document_number || null,
            inv.customer_email || null,
            inv.customer_address || null,
            secondAmt,
            ts,
            inv.payment_method || 'efectivo',
            inv.seller_employee_id || null,
            inv.employee_id || null,
            inv.seller_name || null,
            isUuid(reviewer.userId) ? reviewer.userId : null,
            reviewer.userName,
            ts,
          ]
        );
        const createdSecond = newInvRes.rows[0];
        await dbClient.query(
          `INSERT INTO invoice_items (invoice_id, quantity, price, product_name, product_type)
           VALUES ($1, 1, $2, $3, 'service')`,
          [createdSecond.id, secondAmt, secondDesc]
        );

        appliedResult = {
          updated_original_invoice: inv.invoice_number,
          updated_original_amount: updatedOrig,
          created_invoice_number: createdSecond.invoice_number,
          created_invoice_amount: secondAmt,
          created_invoice_date: secondDate,
        };
      } else if (reqRow.action_type === 'update_payment_method') {
        if (inv.status === 'annulled') throw new Error('No se puede editar el método de pago de una factura anulada.');
        const newMethod = String(changes.payment_method || '').trim().toLowerCase();
        if (!(ALLOWED_PAYMENT_METHODS as readonly string[]).includes(newMethod)) {
          throw new Error(`Método de pago inválido: ${newMethod}`);
        }
        const cleanBank = changes.transfer_bank ? String(changes.transfer_bank).trim() : null;

        if (changes.target === 'installment' && isUuid(changes.installment_id)) {
          await dbClient.query(
            `UPDATE invoice_installments SET payment_method = $1 WHERE id = $2 AND invoice_id = $3`,
            [newMethod, changes.installment_id, inv.id]
          );
          appliedResult = {
            updated_invoice: inv.invoice_number,
            target: 'installment',
            installment_number: changes.installment_number,
            new_payment_method: newMethod,
          };
        } else {
          await dbClient.query(
            `UPDATE invoices
             SET payment_method = $1,
                 transfer_bank = COALESCE($2, transfer_bank)
             WHERE id = $3 AND client_id = $4`,
            [newMethod, cleanBank, inv.id, clientId]
          );
          appliedResult = {
            updated_invoice: inv.invoice_number,
            target: 'invoice',
            new_payment_method: newMethod,
            transfer_bank: cleanBank,
          };
        }
      } else if (reqRow.action_type === 'convert_invoice_to_credit') {
          if (inv.status === 'annulled' || inv.status === 'anulada') {
            throw new Error('No se puede convertir a crédito una factura anulada.');
          }
          const existingInst = await dbClient.query(
            `SELECT COUNT(*)::int AS cnt FROM invoice_installments WHERE invoice_id = $1`,
            [inv.id]
          );
          if (Number(existingInst.rows[0]?.cnt || 0) > 0) {
            throw new Error(`La factura ${inv.invoice_number} ya tiene cuotas registradas en Cartera.`);
          }

          const totalAmt = Number(inv.total_amount || 0);
          const initPay = Number(changes.initial_payment_amount || 0);
          if (!Number.isFinite(initPay) || initPay < 0 || initPay >= totalAmt) {
            throw new Error('Abono inicial propuesto inválido frente al total de la factura.');
          }

          const initMethod = String(changes.initial_payment_method || 'efectivo').trim().toLowerCase();
          const numInst = Math.max(1, Math.min(24, Math.floor(Number(changes.num_installments || 1))));
          const freq = String(changes.frequency || 'quincenal').trim().toLowerCase();
          const firstDueRaw = String(changes.first_due_date || '').trim();
          const firstDueDate = /^\d{4}-\d{2}-\d{2}$/.test(firstDueRaw)
            ? new Date(`${firstDueRaw}T12:00:00`)
            : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);

          await dbClient.query(
            `UPDATE invoices
             SET payment_method = 'credito',
                 status = 'pending',
                 installments_count = $1,
                 installment_frequency = $2,
                 due_date = $3
             WHERE id = $4 AND client_id = $5`,
            [numInst, freq, firstDueDate, inv.id, clientId]
          );

          if (initPay > 0) {
            await dbClient.query(
              `INSERT INTO invoice_installments
                 (invoice_id, installment_number, due_date, amount, status, paid_amount, paid_at, payment_method)
               VALUES ($1, 0, COALESCE($2, NOW()), $3, 'paid', $3, COALESCE($2, NOW()), $4)`,
              [inv.id, inv.created_at || null, initPay, initMethod]
            );
          }

          const remaining = Math.round((totalAmt - initPay) * 100) / 100;
          const baseInst = Math.round((remaining / numInst) * 100) / 100;
          let allocated = 0;

          for (let i = 1; i <= numInst; i++) {
            const instAmount = i === numInst ? Math.round((remaining - allocated) * 100) / 100 : baseInst;
            allocated += instAmount;
            const instDate = new Date(firstDueDate.getTime());
            if (i > 1) {
              if (freq === 'semanal') instDate.setDate(instDate.getDate() + 7 * (i - 1));
              else if (freq === 'mensual') instDate.setMonth(instDate.getMonth() + (i - 1));
              else instDate.setDate(instDate.getDate() + 15 * (i - 1));
            }
            await dbClient.query(
              `INSERT INTO invoice_installments
                 (invoice_id, installment_number, due_date, amount, status, paid_amount)
               VALUES ($1, $2, $3, $4, 'pending', 0.00)`,
              [inv.id, i, instDate, instAmount]
            );
          }

          appliedResult = {
            updated_invoice: inv.invoice_number,
            status: 'pending',
            payment_method: 'credito',
            initial_payment_amount: initPay,
            initial_payment_method: initMethod,
            remaining_balance: remaining,
            num_installments: numInst,
            frequency: freq,
          };
        } else {
          throw new Error(`Acción no soportada: ${reqRow.action_type}`);
        }
      }

      const updReq = await dbClient.query(
        `UPDATE ai_change_requests
         SET status = 'approved',
             reviewed_by_id = $1,
             reviewed_by_name = $2,
             review_notes = $3,
             reviewed_at = NOW(),
             applied_result = $4::jsonb
         WHERE id = $5 AND client_id = $6
         RETURNING *`,
        [
          reviewer.userId || null,
          reviewer.userName,
          reviewNotes || null,
          JSON.stringify(appliedResult),
          requestId,
          clientId,
        ]
      );

      await dbClient.query('COMMIT');

      await logAudit({
        clientId,
        userId: isUuid(reviewer.userId) ? reviewer.userId : null,
        userName: reviewer.userName,
        userRole: reviewer.userRole,
        action: `SOPORTE_IA_${reqRow.action_type.toUpperCase()}`,
        module: reqRow.entity_type === 'cash_shift' ? 'Contabilidad' : 'Facturación',
        entityType: reqRow.entity_type || 'invoice',
        entityId: String(reqRow.entity_id),
        description: `[Soporte IA Aprobado] ${reqRow.summary} — Solicitado por ${reqRow.requested_by_name}, aprobado por ${reviewer.userName}`,
        details: {
          request_id: requestId,
          before: reqRow.before_snapshot,
          proposed: reqRow.proposed_changes,
          applied_result: appliedResult,
          reason: reqRow.reason,
          review_notes: reviewNotes || null,
        },
      });

      const approvalMsg =
        `✅ Cambio aplicado en base de datos (aprobado por ${reviewer.userName}):\n` +
        `• ${reqRow.summary}\n` +
        `• Estado: Ejecutado atómicamente y registrado en bitácora de auditoría.` +
        `${reviewNotes ? `\n• Nota: "${reviewNotes}"` : ''}\n\n` +
        `Si tienes otra factura o novedad pendiente, dime y continuamos.`;

      await SupportAiService.notifyChatThread(
        clientId,
        [reqRow.requested_by_id, reviewer.userId],
        approvalMsg,
        requestId
      );

      return updReq.rows[0];
    } catch (err) {
      await dbClient.query('ROLLBACK');
      throw err;
    } finally {
      dbClient.release();
    }
  }

  /**
   * Publica una confirmación automática en el hilo de chat de Soporte IA para el solicitante y el aprobador.
   */
  static async notifyChatThread(
    clientId: string,
    targetUserIds: Array<string | null | undefined>,
    content: string,
    relatedRequestId?: string
  ): Promise<void> {
    try {
      const uniqueIds = Array.from(
        new Set(
          targetUserIds
            .map((id) => (id ? String(id).trim() : ''))
            .filter((id) => id.length > 0)
        )
      );
      if (uniqueIds.length === 0) return;

      for (const uid of uniqueIds) {
        await pool.query(
          `INSERT INTO ai_support_messages (client_id, user_id, user_name, role, content, created_request_ids)
           VALUES ($1, $2, 'Soporte IA', 'assistant', $3, $4::jsonb)`,
          [clientId, uid, content, JSON.stringify(relatedRequestId ? [relatedRequestId] : [])]
        );
      }
    } catch (err) {
      console.warn('[SupportAI] No se pudo publicar notificación en hilo de chat:', err);
    }
  }
}
