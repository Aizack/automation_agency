/**
 * Servicio de integración nativa con Alegra API v1 (Colombia - PostColombia)
 * Documentación oficial: https://developer.alegra.com/docs
 * - Basic Auth: Base64(email:token)
 * - Facturación Colombia (`/invoices` PostColombia): items[].id obligatorio,
 *   stamp.generateStamp, paymentForm, paymentMethod DIAN, payments[], /taxes, /number-templates.
 */

import crypto from 'crypto';

const ALEGRA_BASE_URL = 'https://api.alegra.com/api/v1';

export interface AlegraCredentials {
  email: string;
  token: string;
}

export interface AlegraSettings {
  autoSendOnSale?: boolean;
  stampActive?: boolean;
  numberTemplateId?: string;
  defaultBankAccountId?: string;
}

export interface AlegraUserSelf {
  id?: string | number;
  name?: string;
  email?: string;
}

export interface AlegraCompany {
  name?: string;
  identification?: string;
  regime?: string;
  currency?: { code?: string };
  timezone?: string;
}

export interface AlegraTax {
  id: string | number;
  name?: string;
  percentage?: string | number;
  status?: string;
  type?: string;
}

export interface AlegraNumberTemplate {
  id: string | number;
  name?: string;
  prefix?: string;
  documentType?: string;
  isElectronic?: boolean;
  nextInvoiceNumber?: string | number;
  status?: string;
}

export interface AlegraBankAccount {
  id: string | number;
  name?: string;
  type?: string;
  status?: string;
}

export interface AlegraCatalogs {
  company: AlegraCompany | null;
  taxes: AlegraTax[];
  numberTemplates: AlegraNumberTemplate[];
  bankAccounts: AlegraBankAccount[];
}

export interface AlegraTestConnectionResult {
  success: boolean;
  message: string;
  userData?: AlegraUserSelf;
  company?: AlegraCompany | null;
  numberTemplates?: AlegraNumberTemplate[];
  bankAccounts?: AlegraBankAccount[];
  taxes?: AlegraTax[];
}

export interface AlegraInvoiceCustomer {
  name: string;
  document: string;
  documentType?: string;
  email?: string;
  phone?: string;
}

export interface AlegraInvoiceItemInput {
  sku?: string;
  name: string;
  price: number;
  unitBasePrice?: number;
  quantity: number;
  taxRate?: number;
}

export interface AlegraInvoiceInput {
  invoiceId?: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  customer: AlegraInvoiceCustomer;
  items: AlegraInvoiceItemInput[];
  totalAmount: number;
  discountAmount?: number;
  paidAmount?: number;
  paymentMethod?: string;
  isNoIvaRegime?: boolean;
  notes?: string;
}

export interface AlegraEmitResult {
  success: boolean;
  cufe?: string;
  qrCodeUrl?: string;
  externalInvoiceId?: string;
  externalPdfUrl?: string;
  electronicStatus?: 'accepted' | 'pending_dian' | 'rejected' | 'sandbox';
  alegraNumber?: string;
  warning?: string;
  error?: string;
}

interface AlegraContactRecord {
  id?: string | number;
  identification?: string;
  identificationObject?: { type?: string; number?: string };
}

interface AlegraItemRecord {
  id?: string | number;
  name?: string;
  reference?: string;
}

interface AlegraLineItemPayload {
  id: string;
  description: string;
  price: number;
  quantity: number;
  discount?: number;
  tax?: Array<{ id: string }>;
}

interface AlegraPaymentMapping {
  paymentForm: 'CASH' | 'CREDIT';
  dianMethod: 'CASH' | 'DEBIT_TRANSFER_BANK' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'INSTRUMENT_NOT_DEFINED';
  paymentRecordMethod: 'cash' | 'transfer' | 'credit-card' | 'debit-card';
}

interface AlegraCreateInvoicePayload {
  date: string;
  dueDate: string;
  client: { id: string };
  items: AlegraLineItemPayload[];
  type: 'NATIONAL';
  paymentForm: AlegraPaymentMapping['paymentForm'];
  paymentMethod: AlegraPaymentMapping['dianMethod'];
  observations: string;
  status: 'open' | 'draft';
  numberTemplate?: { id: string };
  stamp?: { generateStamp: boolean };
  payments?: Array<{
    date: string;
    account: { id: string };
    amount: number;
    paymentMethod: AlegraPaymentMapping['paymentRecordMethod'];
  }>;
}

interface AlegraInvoiceResponse {
  id?: string | number;
  message?: string;
  pdfUrl?: string;
  qrCode?: string;
  cufe?: string;
  numberTemplate?: { fullNumber?: string };
  stamp?: {
    legalStatus?: string;
    cufe?: string;
    barCodeContent?: string;
    errors?: string[];
    message?: string;
  };
}

function getAlegraAuthHeader(credentials: AlegraCredentials): string {
  const raw = `${(credentials.email || '').trim()}:${(credentials.token || '').trim()}`;
  return `Basic ${Buffer.from(raw).toString('base64')}`;
}

function buildAlegraHeaders(credentials: AlegraCredentials, idempotencyKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: getAlegraAuthHeader(credentials),
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  return headers;
}

/**
 * Calcula Dígito de Verificación (DV) oficial DIAN para NIT colombiano (Módulo 11).
 */
export function computeColombiaNitDv(nitRaw: string): string {
  const digits = String(nitRaw || '').replace(/\D/g, '');
  if (!digits) return '0';
  const weights = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  let sum = 0;
  for (let i = 0; i < digits.length && i < weights.length; i++) {
    sum += parseInt(digits[digits.length - 1 - i], 10) * weights[i];
  }
  const mod = sum % 11;
  return String(mod > 1 ? 11 - mod : mod);
}

async function fetchAlegraJson<T>(url: string, headers: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(url, { method: 'GET', headers });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Lee catálogos operativos de Alegra en modo solo lectura (`GET`).
 */
export async function fetchAlegraCatalogs(credentials: AlegraCredentials): Promise<AlegraCatalogs> {
  if (!credentials?.email?.trim() || !credentials?.token?.trim()) {
    return { company: null, taxes: [], numberTemplates: [], bankAccounts: [] };
  }
  const headers = buildAlegraHeaders(credentials);
  const [companyRes, taxesRes, templatesRes, banksRes] = await Promise.allSettled([
    fetchAlegraJson<AlegraCompany>(`${ALEGRA_BASE_URL}/company`, headers),
    fetchAlegraJson<AlegraTax[]>(`${ALEGRA_BASE_URL}/taxes`, headers),
    fetchAlegraJson<AlegraNumberTemplate[]>(`${ALEGRA_BASE_URL}/number-templates`, headers),
    fetchAlegraJson<AlegraBankAccount[]>(`${ALEGRA_BASE_URL}/bank-accounts`, headers),
  ]);

  const company = companyRes.status === 'fulfilled' ? companyRes.value : null;
  const taxes = taxesRes.status === 'fulfilled' && Array.isArray(taxesRes.value) ? taxesRes.value : [];
  const rawTemplates = templatesRes.status === 'fulfilled' && Array.isArray(templatesRes.value) ? templatesRes.value : [];
  const numberTemplates = rawTemplates.filter(
    (t) => !t?.documentType || String(t.documentType).toLowerCase() === 'invoice'
  );
  const bankAccounts = banksRes.status === 'fulfilled' && Array.isArray(banksRes.value) ? banksRes.value : [];

  return { company, taxes, numberTemplates, bankAccounts };
}

/**
 * Verifica credenciales contra Alegra (`/users/self`) y devuelve catálogos de la cuenta.
 */
export async function testAlegraConnection(credentials: AlegraCredentials): Promise<AlegraTestConnectionResult> {
  if (!credentials?.email?.trim() || !credentials?.token?.trim()) {
    return { success: false, message: 'Ingresa tu correo y Token API de Alegra para validar la conexión.' };
  }

  try {
    const res = await fetch(`${ALEGRA_BASE_URL}/users/self`, {
      method: 'GET',
      headers: buildAlegraHeaders(credentials),
    });
    const data = (await res.json().catch(() => null)) as (AlegraUserSelf & { message?: string }) | null;
    if (!res.ok || !data) {
      return {
        success: false,
        message: data?.message || `Error HTTP ${res.status} al autenticar con Alegra. Verifica correo y token.`,
      };
    }

    const catalogs = await fetchAlegraCatalogs(credentials);
    const companyName = catalogs.company?.name || data.name || data.email || '';

    return {
      success: true,
      message: `Conexión exitosa con Alegra (${companyName}).`,
      userData: data,
      company: catalogs.company,
      numberTemplates: catalogs.numberTemplates,
      bankAccounts: catalogs.bankAccounts,
      taxes: catalogs.taxes,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, message: `Error de red conectando con Alegra: ${msg}` };
  }
}

function normalizeCustomerDocType(rawType?: string, cleanDoc?: string): 'NIT' | 'CC' | 'CE' | 'TI' | 'PP' {
  const up = String(rawType || '').trim().toUpperCase();
  if (up === 'NIT' || up === '31') return 'NIT';
  if (up === 'CE' || up === '22') return 'CE';
  if (up === 'TI' || up === '12') return 'TI';
  if (up === 'PP' || up === 'PASAPORTE' || up === '41') return 'PP';
  if (cleanDoc && cleanDoc.length === 9 && (cleanDoc.startsWith('8') || cleanDoc.startsWith('9'))) return 'NIT';
  return 'CC';
}

function splitPersonName(fullName: string): { firstName: string; lastName: string } {
  const parts = String(fullName || 'Cliente General').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] || 'Cliente', lastName: 'General' };
  const mid = Math.ceil(parts.length / 2);
  return { firstName: parts.slice(0, mid).join(' '), lastName: parts.slice(mid).join(' ') };
}

async function findExistingAlegraClient(headers: Record<string, string>, rawDoc: string, docNum: string): Promise<string | null> {
  for (const param of [`identification=${encodeURIComponent(docNum)}`, `query=${encodeURIComponent(docNum)}`]) {
    const list = await fetchAlegraJson<AlegraContactRecord[]>(`${ALEGRA_BASE_URL}/contacts?${param}&limit=20`, headers);
    if (!Array.isArray(list) || list.length === 0) continue;

    const exact = list.find((c) => {
      const cDoc = String(c?.identificationObject?.number || c?.identification || '').replace(/\D/g, '');
      return cDoc === docNum || String(c?.identification || '').trim() === rawDoc;
    });
    if (exact?.id !== undefined && exact?.id !== null) return String(exact.id);
    if (docNum === '222222222222' && list[0]?.id !== undefined) return String(list[0].id);
  }
  return null;
}

/**
 * Busca o crea el contacto del cliente en Alegra (`PostColombia` con fallback estándar).
 */
export async function getOrCreateAlegraClient(
  credentials: AlegraCredentials,
  customer: AlegraInvoiceCustomer
): Promise<string | null> {
  const headers = buildAlegraHeaders(credentials);
  const rawDoc = String(customer.document || '222222222222').trim();
  const docNum = rawDoc.replace(/\D/g, '') || rawDoc || '222222222222';
  const cleanName = (customer.name || 'Consumidor Final').trim();

  const existingId = await findExistingAlegraClient(headers, rawDoc, docNum);
  if (existingId) return existingId;

  const docType = docNum === '222222222222' ? 'CC' : normalizeCustomerDocType(customer.documentType, docNum);
  const isLegalEntity = docType === 'NIT';
  const safeEmail = (customer.email || '').trim();
  const safePhone = (customer.phone || '').trim() || '3000000000';

  const colombiaPayload: Record<string, unknown> = {
    name: cleanName,
    type: ['client'],
    kindOfPerson: isLegalEntity ? 'LEGAL_ENTITY' : 'PERSON_ENTITY',
    regime: isLegalEntity ? 'COMMON_REGIME' : 'SIMPLIFIED_REGIME',
    identificationObject: { type: docType, number: docNum, ...(isLegalEntity ? { dv: computeColombiaNitDv(docNum) } : {}) },
    phonePrimary: safePhone,
    ...(safeEmail ? { email: safeEmail } : {}),
    ...(!isLegalEntity ? { nameObject: splitPersonName(cleanName) } : {}),
  };

  try {
    const createRes = await fetch(`${ALEGRA_BASE_URL}/contacts`, { method: 'POST', headers, body: JSON.stringify(colombiaPayload) });
    if (createRes.ok) {
      const created = (await createRes.json()) as AlegraContactRecord;
      if (created?.id !== undefined) return String(created.id);
    }

    const simplePayload: Record<string, unknown> = {
      name: cleanName,
      identification: docNum,
      phonePrimary: safePhone,
      type: ['client'],
      ...(safeEmail ? { email: safeEmail } : {}),
    };
    const fallbackRes = await fetch(`${ALEGRA_BASE_URL}/contacts`, { method: 'POST', headers, body: JSON.stringify(simplePayload) });
    if (fallbackRes.ok) {
      const fallbackData = (await fallbackRes.json()) as AlegraContactRecord;
      if (fallbackData?.id !== undefined) return String(fallbackData.id);
    }
  } catch (err) {
    console.warn('[Alegra Client Create Warning]:', err);
  }
  return null;
}

async function findExistingAlegraItem(
  headers: Record<string, string>,
  rawSku: string,
  hasRealSku: boolean,
  safeName: string
): Promise<string | null> {
  if (hasRealSku) {
    const byRef = await fetchAlegraJson<AlegraItemRecord[]>(`${ALEGRA_BASE_URL}/items?reference=${encodeURIComponent(rawSku)}&limit=30`, headers);
    const match = Array.isArray(byRef) ? byRef.find((it) => String(it?.reference || '').trim().toLowerCase() === rawSku.toLowerCase()) : undefined;
    if (match?.id !== undefined) return String(match.id);
  }

  const byQuery = await fetchAlegraJson<AlegraItemRecord[]>(`${ALEGRA_BASE_URL}/items?query=${encodeURIComponent(safeName.slice(0, 60))}&limit=30`, headers);
  const nameMatch = Array.isArray(byQuery) ? byQuery.find((it) => String(it?.name || '').trim().toLowerCase() === safeName.toLowerCase()) : undefined;
  return nameMatch?.id !== undefined ? String(nameMatch.id) : null;
}

async function getOrCreateAlegraItem(
  credentials: AlegraCredentials,
  item: AlegraInvoiceItemInput,
  taxIds: string[],
  cache: Map<string, string>
): Promise<{ id: string | null; error?: string }> {
  const safeName = String(item.name || 'Producto / Servicio').trim().slice(0, 150) || 'Producto';
  const rawSku = String(item.sku || '').trim().slice(0, 50);
  const hasRealSku = Boolean(rawSku && !/^PROD-\d+$/i.test(rawSku));
  const cacheKey = `${rawSku.toLowerCase()}::${safeName.toLowerCase()}`;

  const cachedId = cache.get(cacheKey);
  if (cachedId) return { id: cachedId };

  const headers = buildAlegraHeaders(credentials);
  const existingId = await findExistingAlegraItem(headers, rawSku, hasRealSku, safeName);
  if (existingId) {
    cache.set(cacheKey, existingId);
    return { id: existingId };
  }

  const unitBase = Number((item.unitBasePrice ?? item.price ?? 0).toFixed(2));
  const createPayload: Record<string, unknown> = {
    name: safeName,
    description: safeName,
    type: 'simple',
    price: Math.max(0, unitBase),
    ...(hasRealSku ? { reference: rawSku } : {}),
    ...(taxIds.length > 0 ? { tax: taxIds.map((id) => ({ id })) } : {}),
  };

  const createRes = await fetch(`${ALEGRA_BASE_URL}/items`, { method: 'POST', headers, body: JSON.stringify(createPayload) });
  const created = (await createRes.json().catch(() => null)) as (AlegraItemRecord & { message?: string }) | null;
  if (createRes.ok && created?.id !== undefined) {
    const idStr = String(created.id);
    cache.set(cacheKey, idStr);
    return { id: idStr };
  }

  if (hasRealSku) {
    const retryPayload = { ...createPayload };
    delete retryPayload.reference;
    const retryRes = await fetch(`${ALEGRA_BASE_URL}/items`, { method: 'POST', headers, body: JSON.stringify(retryPayload) });
    const retryData = (await retryRes.json().catch(() => null)) as (AlegraItemRecord & { message?: string }) | null;
    if (retryRes.ok && retryData?.id !== undefined) {
      const idStr = String(retryData.id);
      cache.set(cacheKey, idStr);
      return { id: idStr };
    }
    return { id: null, error: retryData?.message || created?.message || `HTTP ${retryRes.status} creando ítem en Alegra.` };
  }
  return { id: null, error: created?.message || `HTTP ${createRes.status} creando ítem en Alegra.` };
}

function resolveTaxIdsFromCatalog(taxes: AlegraTax[], taxRate: number, isNoIvaRegime: boolean): string[] {
  if (isNoIvaRegime || !taxRate || taxRate <= 0) return [];
  const activeTaxes = taxes.filter((t) => !t?.status || String(t.status).toLowerCase() === 'active');
  const exact = activeTaxes.find((t) => Math.abs(Number(t?.percentage || 0) - taxRate) < 0.05);
  return exact?.id !== undefined ? [String(exact.id)] : [];
}

function mapColombiaPaymentToAlegra(methodRaw?: string, paidAmount?: number, totalAmount?: number): AlegraPaymentMapping {
  const m = String(methodRaw || 'efectivo').trim().toLowerCase();
  const isCreditMode = m.includes('credito') || m.includes('crédito') || m.includes('por_cobrar') || m.includes('separe') || m.includes('abono');
  const paidFull = Number(paidAmount || 0) >= Math.max(0, Number(totalAmount || 0) - 1);
  const paymentForm: 'CASH' | 'CREDIT' = !isCreditMode || paidFull ? 'CASH' : 'CREDIT';

  if (m.includes('tarjeta_credito') || m.includes('credit_card')) {
    return { paymentForm, dianMethod: 'CREDIT_CARD', paymentRecordMethod: 'credit-card' };
  }
  if (m.includes('tarjeta') || m.includes('datafono') || m.includes('datáfono') || m.includes('bold') || m.includes('debit')) {
    return { paymentForm, dianMethod: 'DEBIT_CARD', paymentRecordMethod: 'debit-card' };
  }
  if (m.includes('transfer') || m.includes('nequi') || m.includes('daviplata') || m.includes('pse') || m.includes('bre') || m.includes('qr')) {
    return { paymentForm, dianMethod: 'DEBIT_TRANSFER_BANK', paymentRecordMethod: 'transfer' };
  }
  if (isCreditMode && !paidFull) {
    return { paymentForm: 'CREDIT', dianMethod: 'INSTRUMENT_NOT_DEFINED', paymentRecordMethod: 'cash' };
  }
  return { paymentForm: 'CASH', dianMethod: 'CASH', paymentRecordMethod: 'cash' };
}

function resolveDefaultBankAccountId(bankAccounts: AlegraBankAccount[], preferredId?: string, paymentRecordMethod?: string): string | null {
  if (preferredId && String(preferredId).trim()) return String(preferredId).trim();
  const active = bankAccounts.filter((b) => !b?.status || String(b.status).toLowerCase() === 'active');
  if (active.length === 0) return null;

  if (paymentRecordMethod === 'cash') {
    const cashAcc = active.find((b) => String(b?.type || '').toLowerCase() === 'cash' || /caja/i.test(String(b?.name || '')));
    if (cashAcc?.id !== undefined) return String(cashAcc.id);
  }
  const bankAcc = active.find((b) => String(b?.type || '').toLowerCase() === 'bank');
  if (bankAcc?.id !== undefined) return String(bankAcc.id);
  return active[0]?.id !== undefined ? String(active[0].id) : null;
}

async function buildAlegraLineItems(
  credentials: AlegraCredentials,
  catalogs: AlegraCatalogs,
  invoiceData: AlegraInvoiceInput,
  isNoIva: boolean
): Promise<{ items?: AlegraLineItemPayload[]; error?: string }> {
  const rawItems = Array.isArray(invoiceData.items) && invoiceData.items.length > 0
    ? invoiceData.items
    : [{ sku: 'POS-GEN', name: 'Venta de Productos / Servicios', price: invoiceData.totalAmount, quantity: 1, taxRate: 0 }];

  const grossSum = rawItems.reduce((acc, it) => acc + Number(it.unitBasePrice ?? it.price ?? 0) * Math.max(1, Number(it.quantity || 1)), 0);
  const explicitDiscount = Number(invoiceData.discountAmount || 0);
  const globalDiscountPct = explicitDiscount > 0.5 && grossSum > 0
    ? Math.min(100, Math.max(0, Number(((explicitDiscount / grossSum) * 100).toFixed(4))))
    : 0;

  const itemCache = new Map<string, string>();
  const built: AlegraLineItemPayload[] = [];
  for (const it of rawItems) {
    const qty = Math.max(1, Number(it.quantity || 1));
    const unitBase = Number((it.unitBasePrice ?? it.price ?? 0).toFixed(2));
    const taxRate = isNoIva ? 0 : Number(it.taxRate || 0);
    const itemTaxIds = resolveTaxIdsFromCatalog(catalogs.taxes, taxRate, isNoIva);
    const resolved = await getOrCreateAlegraItem(credentials, it, itemTaxIds, itemCache);
    if (!resolved.id) {
      return { error: resolved.error || `No se pudo crear/resolver el ítem "${it.name}" en Alegra.` };
    }
    built.push({
      id: resolved.id,
      description: String(it.name || 'Producto').slice(0, 150),
      price: Math.max(0, unitBase),
      quantity: qty,
      ...(globalDiscountPct > 0 ? { discount: globalDiscountPct } : {}),
      ...(itemTaxIds.length > 0 ? { tax: itemTaxIds.map((id) => ({ id })) } : {}),
    });
  }
  return { items: built };
}

function buildAlegraInvoicePayload(
  alegraClientId: string,
  alegraItems: AlegraLineItemPayload[],
  catalogs: AlegraCatalogs,
  settings: AlegraSettings,
  invoiceData: AlegraInvoiceInput,
  shouldStamp: boolean
): { payload: AlegraCreateInvoicePayload; bankAccountId: string | null; paidAmount: number; paymentInfo: AlegraPaymentMapping } {
  const paidAmount = invoiceData.paidAmount !== undefined
    ? Math.max(0, Number(invoiceData.paidAmount || 0))
    : invoiceData.paymentMethod?.toLowerCase().includes('credito') ? 0 : invoiceData.totalAmount;

  const paymentInfo = mapColombiaPaymentToAlegra(invoiceData.paymentMethod, paidAmount, invoiceData.totalAmount);
  const bankAccountId = resolveDefaultBankAccountId(catalogs.bankAccounts, settings?.defaultBankAccountId, paymentInfo.paymentRecordMethod);

  const payload: AlegraCreateInvoicePayload = {
    date: invoiceData.issueDate,
    dueDate: invoiceData.dueDate || invoiceData.issueDate,
    client: { id: alegraClientId },
    items: alegraItems,
    type: 'NATIONAL',
    paymentForm: paymentInfo.paymentForm,
    paymentMethod: paymentInfo.dianMethod,
    observations: invoiceData.notes || `Emitida desde Frant ERP (Ref interna: ${invoiceData.invoiceNumber})`,
    status: shouldStamp ? 'open' : 'draft',
    ...(settings?.numberTemplateId?.trim() ? { numberTemplate: { id: settings.numberTemplateId.trim() } } : {}),
    ...(shouldStamp ? { stamp: { generateStamp: true } } : {}),
  };

  if (shouldStamp && paidAmount > 0 && bankAccountId) {
    payload.payments = [{
      date: invoiceData.issueDate,
      account: { id: bankAccountId },
      amount: Number(Math.min(paidAmount, invoiceData.totalAmount).toFixed(2)),
      paymentMethod: paymentInfo.paymentRecordMethod,
    }];
  }
  return { payload, bankAccountId, paidAmount, paymentInfo };
}

async function submitAlegraInvoiceWithFallback(
  credentials: AlegraCredentials,
  payload: AlegraCreateInvoicePayload,
  alegraClientId: string,
  bankAccountId: string | null,
  paidAmount: number,
  paymentRecordMethod: AlegraPaymentMapping['paymentRecordMethod'],
  invoiceData: AlegraInvoiceInput,
  settings: AlegraSettings,
  shouldStamp: boolean
): Promise<{ status: number; ok: boolean; data: AlegraInvoiceResponse | null; warning?: string }> {
  const idempotencyHash = crypto
    .createHash('sha256')
    .update(JSON.stringify({
      id: invoiceData.invoiceId || invoiceData.invoiceNumber,
      doc: invoiceData.customer.document,
      total: invoiceData.totalAmount,
      stamp: shouldStamp,
      template: settings?.numberTemplateId || '',
    }))
    .digest('hex')
    .slice(0, 32);

  let res = await fetch(`${ALEGRA_BASE_URL}/invoices`, {
    method: 'POST',
    headers: buildAlegraHeaders(credentials, `frant-${idempotencyHash}`),
    body: JSON.stringify(payload),
  });
  let resData = (await res.json().catch(() => null)) as AlegraInvoiceResponse | null;
  let warning: string | undefined;

  if (!res.ok && payload.payments) {
    const msg = String(resData?.message || '').toLowerCase();
    if (msg.includes('payment') || msg.includes('account') || msg.includes('pago')) {
      const retryPayload = { ...payload };
      delete retryPayload.payments;
      res = await fetch(`${ALEGRA_BASE_URL}/invoices`, {
        method: 'POST',
        headers: buildAlegraHeaders(credentials, `frant-np-${idempotencyHash}`),
        body: JSON.stringify(retryPayload),
      });
      resData = (await res.json().catch(() => null)) as AlegraInvoiceResponse | null;
      if (res.ok && resData?.id && bankAccountId) {
        const payRes = await fetch(`${ALEGRA_BASE_URL}/payments`, {
          method: 'POST',
          headers: buildAlegraHeaders(credentials),
          body: JSON.stringify({
            date: invoiceData.issueDate,
            client: { id: alegraClientId },
            bankAccount: { id: bankAccountId },
            paymentMethod: paymentRecordMethod,
            type: 'in',
            invoices: [{ id: String(resData.id), amount: Number(Math.min(paidAmount, invoiceData.totalAmount).toFixed(2)) }],
          }),
        });
        if (!payRes.ok) {
          warning = 'Factura creada en Alegra, pero no se pudo asociar el abono automático; verifica el recaudo en Alegra.';
        }
      }
    }
  }
  return { status: res.status, ok: res.ok, data: resData, warning };
}

function mapAlegraResponseToResult(
  httpResult: { status: number; ok: boolean; data: AlegraInvoiceResponse | null; warning?: string },
  shouldStamp: boolean
): AlegraEmitResult {
  const resData = httpResult.data;
  if (!httpResult.ok || !resData?.id) {
    return {
      success: false,
      electronicStatus: 'rejected',
      error: resData?.message || `Alegra rechazó la creación (HTTP ${httpResult.status}).`,
    };
  }

  const externalId = String(resData.id);
  const legalStatus = String(resData.stamp?.legalStatus || '').toUpperCase();
  const cufe = resData.stamp?.cufe || resData.cufe || '';
  const qrCodeUrl = resData.stamp?.barCodeContent || resData.qrCode || '';
  const externalPdfUrl = resData.pdfUrl || `https://app.alegra.com/invoice/view/id/${externalId}`;
  const alegraNumber = resData.numberTemplate?.fullNumber || '';

  if (shouldStamp && legalStatus === 'REJECTED') {
    return {
      success: false,
      externalInvoiceId: externalId,
      externalPdfUrl,
      alegraNumber,
      electronicStatus: 'rejected',
      error: resData.stamp?.errors?.join(' | ') || resData.stamp?.message || 'Alegra creó la factura pero la DIAN rechazó el timbrado.',
    };
  }

  const electronicStatus: 'accepted' | 'pending_dian' | 'sandbox' = !shouldStamp
    ? 'sandbox'
    : legalStatus === 'ACCEPTED' || Boolean(cufe)
      ? 'accepted'
      : 'pending_dian';

  return {
    success: true,
    cufe,
    qrCodeUrl,
    externalInvoiceId: externalId,
    externalPdfUrl,
    alegraNumber,
    electronicStatus,
    warning: httpResult.warning,
  };
}

/**
 * Emite una factura electrónica en Alegra (`PostColombia` OpenAPI oficial).
 */
export async function emitAlegraInvoice(
  credentials: AlegraCredentials,
  settings: AlegraSettings,
  invoiceData: AlegraInvoiceInput
): Promise<AlegraEmitResult> {
  try {
    const shouldStamp = settings?.stampActive !== false;
    const catalogs = await fetchAlegraCatalogs(credentials);
    const isNoIva = Boolean(invoiceData.isNoIvaRegime) || String(catalogs.company?.regime || '').toLowerCase().includes('no responsable');

    const alegraClientId = await getOrCreateAlegraClient(credentials, invoiceData.customer);
    if (!alegraClientId) {
      return { success: false, electronicStatus: 'rejected', error: 'No se pudo encontrar o crear el contacto cliente en Alegra.' };
    }

    const builtItems = await buildAlegraLineItems(credentials, catalogs, invoiceData, isNoIva);
    if (!builtItems.items) {
      return { success: false, electronicStatus: 'rejected', error: builtItems.error || 'No se pudieron preparar los ítems en Alegra.' };
    }

    const { payload, bankAccountId, paidAmount, paymentInfo } = buildAlegraInvoicePayload(
      alegraClientId,
      builtItems.items,
      catalogs,
      settings,
      invoiceData,
      shouldStamp
    );
    const httpResult = await submitAlegraInvoiceWithFallback(
      credentials,
      payload,
      alegraClientId,
      bankAccountId,
      paidAmount,
      paymentInfo.paymentRecordMethod,
      invoiceData,
      settings,
      shouldStamp
    );
    return mapAlegraResponseToResult(httpResult, shouldStamp);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Alegra Emit Error]:', err);
    return { success: false, electronicStatus: 'rejected', error: `Error procesando factura con Alegra: ${msg}` };
  }
}
