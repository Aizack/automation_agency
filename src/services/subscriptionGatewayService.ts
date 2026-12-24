import crypto from 'crypto';
import { createBoldPaymentLink, processBoldWebhookEvent } from './boldService';

export interface CardTokenInput {
  cardNumber: string;
  expYear: string;
  expMonth: string;
  cvc: string;
}

export interface TokenizedCardInput {
  tokenCard: string;
  brand?: string;
  last4?: string;
  mask?: string;
  expMonth: string;
  expYear: string;
}

export interface CustomerInput {
  tokenCard: string;
  name: string;
  lastName: string;
  email: string;
  phone: string;
  docType?: string;
  docNumber?: string;
  address?: string;
  city?: string;
  defaultCard?: boolean;
}

export interface ChargeTokenInput {
  tokenCard: string;
  customerId: string;
  docType: string;
  docNumber: string;
  name: string;
  lastName: string;
  email: string;
  billCode: string;
  description: string;
  value: number;
  tax?: number;
  taxBase?: number;
  currency?: string;
  dues?: string;
  ip?: string;
  urlResponse?: string;
  urlConfirmation?: string;
}

export interface GatewayTokenResult {
  cardTokenId: string;
  brand: string;
  last4: string;
  raw?: any;
}

export interface GatewayCustomerResult {
  customerGatewayId: string;
  raw?: any;
}

export interface GatewayChargeResult {
  status: 'approved' | 'pending' | 'rejected';
  transactionId?: string;
  paymentUrl?: string;
  requires3ds?: boolean;
  threeDsPayload?: Record<string, unknown>;
  rawTransactionData?: Record<string, unknown>;
  raw?: unknown;
  error?: string;
}

export interface GatewayTransactionStatusResult {
  status: 'approved' | 'pending' | 'rejected';
  transactionId?: string;
  referenceCode?: string;
  amount?: number;
  raw?: unknown;
}

export interface GatewayWebhookVerification {
  valid: boolean;
  referenceCode?: string;
  status?: 'approved' | 'pending' | 'rejected';
  transactionId?: string;
  eventType?: string;
  raw?: any;
}

/**
 * Interfaz agnóstica para pasarelas de suscripción recurrente (Carril Automático y Respaldo).
 * Permite conectar Davipay/ePayco (`epayco-sdk-node`), Bold o GOU Payments / Aval API Market sin cambiar la lógica de negocio.
 */
export interface SubscriptionGatewayAdapter {
  readonly gatewayName: 'davipay_epayco' | 'bold' | 'sandbox_mock';
  tokenizeCard(input: CardTokenInput): Promise<GatewayTokenResult>;
  createCustomer(input: CustomerInput): Promise<GatewayCustomerResult>;
  addTokenToCustomer?(input: {
    customerId: string;
    tokenCard: string;
    brand?: string;
    last4?: string;
    mask?: string;
  }): Promise<GatewayCustomerResult>;
  chargeToken(input: ChargeTokenInput): Promise<GatewayChargeResult>;
  getTransactionStatus?(referencePayco: string): Promise<GatewayTransactionStatusResult>;
  voidOrReverseTransaction?(
    transactionId: string,
    reason?: string
  ): Promise<{ success: boolean; raw?: unknown; error?: string }>;
  verifyWebhook(params: { rawBody: Buffer; body: any; headers: Record<string, any> }): Promise<GatewayWebhookVerification>;
}

export function getEpaycoPublicClientConfig() {
  const publicKey = String(process.env.EPAYCO_PUBLIC_KEY || process.env.DAVIPAY_PUBLIC_KEY || '').trim();
  const isTest = (process.env.EPAYCO_TEST ?? process.env.DAVIPAY_TEST_MODE ?? 'true').toLowerCase() !== 'false';
  const trialMicroAuthEnabled = String(process.env.TRIAL_MICRO_AUTH_ENABLED || 'false').toLowerCase() === 'true';
  const rawMicroCop = Number(process.env.TRIAL_MICRO_AUTH_AMOUNT_COP || 5000);
  // Verificado en Explorar Davipay: montos < $5.000 COP fallan con codError E014 (monto mínimo no superado)
  const microAuthAmountCop = Number.isFinite(rawMicroCop) && rawMicroCop >= 5000 ? Math.round(rawMicroCop) : 5000;
  return {
    configured: Boolean(publicKey),
    publicKey,
    isTest,
    trialMicroAuthEnabled,
    microAuthAmountCop,
  };
}

function parseEpaycoResponseError(res: Record<string, unknown>, fallback: string): string {
  const txData = (res?.data as Record<string, unknown> | undefined) || {};
  const dataErrors = Array.isArray(txData.errors) ? (txData.errors as Array<Record<string, unknown>>) : [];
  const rootErrors = Array.isArray(res?.errors) ? (res.errors as Array<Record<string, unknown>>) : [];
  const firstErr = dataErrors[0] || rootErrors[0];
  if (firstErr?.errorMessage) {
    const code = firstErr.codError ? `[${String(firstErr.codError)}] ` : '';
    return `${code}${String(firstErr.errorMessage)}`;
  }
  if (typeof txData.respuesta === 'string' && txData.respuesta.trim()) return txData.respuesta;
  if (typeof txData.description === 'string' && txData.description.trim()) return txData.description;
  if (typeof res?.textResponse === 'string' && res.textResponse.trim()) return res.textResponse;
  if (typeof res?.message === 'string' && res.message.trim()) return res.message;
  return fallback;
}

function extractThreeDsMetadata(txData: Record<string, unknown>): {
  requires3ds: boolean;
  paymentUrl?: string;
  threeDsPayload?: Record<string, unknown>;
} {
  const threeDsRaw = txData['3DS'] || txData['3ds'];
  const threeDsPayload =
    threeDsRaw && typeof threeDsRaw === 'object' ? (threeDsRaw as Record<string, unknown>) : undefined;
  const ccNet = txData.cc_network_response as Record<string, unknown> | undefined;
  const netCode = String(ccNet?.code || '');
  const paymentUrl =
    typeof txData.urlbanco === 'string' && txData.urlbanco.trim()
      ? txData.urlbanco.trim()
      : typeof txData.url === 'string' && txData.url.trim()
      ? txData.url.trim()
      : undefined;

  const requires3ds = Boolean(threeDsPayload || netCode === '187' || paymentUrl);
  return { requires3ds, paymentUrl, threeDsPayload };
}

function detectCardBrand(num: string): string {
  const digits = num.replace(/\D/g, '');
  if (/^4/.test(digits)) return 'VISA';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'MASTERCARD';
  if (/^3[47]/.test(digits)) return 'AMEX';
  if (/^3(?:0[0-5]|[68])/.test(digits)) return 'DINERS';
  return 'TARJETA';
}

/**
 * Adaptador Primario Carril Automático: Davipay / ePayco API estándar (Token + Cliente + Cobro bajo demanda).
 * Opera por defecto en modo `Explorar` (test: true) mientras no se habiliten llaves live.
 * IMPORTANTE: NO utiliza `epayco.plans` ni `epayco.subscriptions` del Portal de Suscripciones pago.
 */
export class EpaycoDavipayAdapter implements SubscriptionGatewayAdapter {
  public readonly gatewayName: 'davipay_epayco' | 'sandbox_mock';
  private readonly publicKey: string;
  private readonly privateKey: string;
  private readonly custId: string;
  private readonly pKey: string;
  private readonly isTest: boolean;

  constructor() {
    this.publicKey = String(process.env.EPAYCO_PUBLIC_KEY || process.env.DAVIPAY_PUBLIC_KEY || '').trim();
    this.privateKey = String(process.env.EPAYCO_PRIVATE_KEY || process.env.DAVIPAY_PRIVATE_KEY || '').trim();
    this.custId = String(process.env.EPAYCO_CUST_ID || process.env.EPAYCO_P_CUST_ID || process.env.DAVIPAY_P_CUST_ID || '').trim();
    this.pKey = String(process.env.EPAYCO_P_KEY || process.env.DAVIPAY_P_KEY || '').trim();
    this.isTest = (process.env.EPAYCO_TEST ?? process.env.DAVIPAY_TEST_MODE ?? 'true').toLowerCase() !== 'false';
    this.gatewayName = this.publicKey && this.privateKey ? 'davipay_epayco' : 'sandbox_mock';
  }

  private getClient(): any {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Epayco = require('epayco-sdk-node');
    return new Epayco({
      apiKey: this.publicKey,
      privateKey: this.privateKey,
      lang: 'ES',
      test: this.isTest,
    });
  }

  async tokenizeCard(input: CardTokenInput): Promise<GatewayTokenResult> {
    const cleanNum = String(input.cardNumber || '').replace(/\D/g, '');
    if (cleanNum.length < 13) {
      throw new Error('Número de tarjeta inválido.');
    }
    const last4 = cleanNum.slice(-4);
    const brand = detectCardBrand(cleanNum);

    if (this.gatewayName === 'sandbox_mock') {
      return {
        cardTokenId: `mock_tok_${crypto.randomBytes(10).toString('hex')}`,
        brand,
        last4,
        raw: { sandboxMock: true, mode: 'Explorar' },
      };
    }

    const epayco = this.getClient();
    const res = await epayco.token.create({
      'card[number]': cleanNum,
      'card[exp_year]': String(input.expYear).trim(),
      'card[exp_month]': String(input.expMonth).trim().padStart(2, '0'),
      'card[cvc]': String(input.cvc).trim(),
    });

    const tokenId = res?.id || res?.data?.id || res?.card?.id;
    if (!tokenId || res?.status === false) {
      throw new Error(res?.message || res?.data?.description || 'Davipay rechazó la tokenización de la tarjeta.');
    }

    return {
      cardTokenId: String(tokenId),
      brand: String(res?.card?.name || brand).toUpperCase(),
      last4: String(res?.card?.mask || last4).slice(-4),
      raw: res,
    };
  }

  async createCustomer(input: CustomerInput): Promise<GatewayCustomerResult> {
    if (this.gatewayName === 'sandbox_mock') {
      return {
        customerGatewayId: `mock_cus_${crypto.randomBytes(8).toString('hex')}`,
        raw: { sandboxMock: true },
      };
    }

    const epayco = this.getClient();
    const res = await epayco.customers.create({
      token_card: input.tokenCard,
      name: input.name,
      last_name: input.lastName || input.name,
      email: input.email,
      phone: input.phone,
      default: input.defaultCard !== false,
      city: input.city || 'Bogotá',
      address: input.address || 'Colombia',
      cell_phone: input.phone,
    });

    const customerId = res?.data?.customerId || res?.customerId;
    if (!customerId || res?.status === false) {
      throw new Error(res?.message || res?.data?.description || 'No se pudo registrar el cliente en Davipay.');
    }

    return {
      customerGatewayId: String(customerId),
      raw: res,
    };
  }

  async addTokenToCustomer(input: {
    customerId: string;
    tokenCard: string;
    brand?: string;
    last4?: string;
    mask?: string;
  }): Promise<GatewayCustomerResult> {
    if (this.gatewayName === 'sandbox_mock') {
      return { customerGatewayId: input.customerId, raw: { sandboxMock: true, addedToken: true } };
    }

    const epayco = this.getClient();
    const res = await epayco.customers.addNewToken({
      token_card: input.tokenCard,
      customer_id: input.customerId,
    });

    if (res?.status === false && !res?.data?.customerId) {
      throw new Error(res?.message || res?.data?.description || 'Davipay no pudo asociar la nueva tarjeta al cliente.');
    }

    const cardMask = input.mask || input.last4;
    if (input.brand && cardMask) {
      await epayco.customers
        .addDefaultCard({
          franchise: input.brand.toLowerCase(),
          mask: cardMask,
          customer_id: input.customerId,
        })
        .catch(() => null);
    }

    return {
      customerGatewayId: String(res?.data?.customerId || input.customerId),
      raw: res,
    };
  }

  async voidOrReverseTransaction(
    transactionId: string,
    _reason = 'Micro-validación 3DS Trial Día 1'
  ): Promise<{ success: boolean; raw?: unknown; error?: string }> {
    if (this.gatewayName === 'sandbox_mock' || !transactionId) {
      return { success: true, raw: { sandboxMock: true, voided: transactionId } };
    }
    const refPaycoNum = Number(String(transactionId).replace(/\D/g, ''));
    if (!Number.isFinite(refPaycoNum) || refPaycoNum <= 0) {
      return { success: false, error: `Referencia ref_payco inválida para reverso: ${transactionId}` };
    }
    try {
      const authRes = await fetch('https://apify.epayco.co/login', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.publicKey}:${this.privateKey}`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
      });
      const authJson = (await authRes.json().catch(() => ({}))) as Record<string, unknown>;
      const bearer = typeof authJson?.token === 'string' ? authJson.token : '';
      if (!bearer) {
        return { success: false, error: 'No se pudo obtener token Apify para reversar transacción.' };
      }

      // Verificado contra Apify live: el endpoint real es /transaction/reversion y exige referencePayco entero
      const revRes = await fetch('https://apify.epayco.co/transaction/reversion', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ referencePayco: refPaycoNum }),
      });
      const revJson = (await revRes.json().catch(() => ({}))) as Record<string, unknown>;
      const revData = (revJson?.data as Record<string, unknown> | undefined) || {};
      const ok = revRes.ok && revJson?.success === true;
      return {
        success: ok,
        raw: revJson,
        error: ok
          ? undefined
          : String(revData?.texto || revJson?.textResponse || 'Davipay no pudo reversar la transacción automáticamente.'),
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error reversando micro-validación en Davipay.';
      return { success: false, error: msg };
    }
  }

  async chargeToken(input: ChargeTokenInput): Promise<GatewayChargeResult> {
    if (this.gatewayName === 'sandbox_mock') {
      return {
        status: 'approved',
        transactionId: `mock_tx_${Date.now()}`,
        raw: { sandboxMock: true, mode: 'Explorar', amount: input.value },
      };
    }

    const epayco = this.getClient();
    const baseUrl = (process.env.PUBLIC_APP_URL || 'https://frant.app').replace(/\/$/, '');
    const res = (await epayco.charge.create({
      token_card: input.tokenCard,
      customer_id: input.customerId,
      doc_type: input.docType || 'CC',
      doc_number: input.docNumber,
      name: input.name,
      last_name: input.lastName || input.name,
      email: input.email,
      bill: input.billCode,
      description: input.description,
      value: String(Math.round(input.value)),
      tax: String(Math.round(input.tax || 0)),
      tax_base: String(Math.round(input.taxBase || input.value)),
      currency: input.currency || 'COP',
      dues: input.dues || '1',
      ip: input.ip || '127.0.0.1',
      url_response: input.urlResponse || `${baseUrl}/app`,
      url_confirmation: input.urlConfirmation || `${baseUrl}/api/webhooks/davipay`,
      use_default_card_customer: true,
    })) as Record<string, unknown>;

    const txData = (res?.data as Record<string, unknown> | undefined) || {};
    const txId = String(txData.ref_payco || txData.transaction_id || txData.recibo || '');

    if (res?.status === false || String(txData.status || '').toLowerCase() === 'error') {
      return {
        status: 'rejected',
        transactionId: txId || undefined,
        raw: res,
        error: parseEpaycoResponseError(res, 'Pago rechazado por la pasarela Davipay.'),
      };
    }

    const txStatus = String(txData.estado || txData.status || '').toLowerCase();
    const codResp = Number(txData.cod_respuesta || 0);
    const threeDs = extractThreeDsMetadata(txData);

    if (threeDs.requires3ds || txStatus.includes('pendient') || codResp === 3) {
      return {
        status: 'pending',
        transactionId: txId || undefined,
        paymentUrl: threeDs.paymentUrl,
        requires3ds: threeDs.requires3ds,
        threeDsPayload: threeDs.threeDsPayload,
        rawTransactionData: txData,
        raw: res,
      };
    }

    if (txStatus.includes('aceptad') || txStatus === 'approved' || codResp === 1) {
      return { status: 'approved', transactionId: txId || undefined, rawTransactionData: txData, raw: res };
    }

    return {
      status: 'rejected',
      transactionId: txId || undefined,
      rawTransactionData: txData,
      raw: res,
      error: parseEpaycoResponseError(res, 'Pago rechazado por la pasarela Davipay.'),
    };
  }

  async getTransactionStatus(referencePayco: string): Promise<GatewayTransactionStatusResult> {
    if (this.gatewayName === 'sandbox_mock') {
      return { status: 'approved', transactionId: referencePayco, raw: { sandboxMock: true } };
    }

    const epayco = this.getClient();
    const res = (await epayco.charge.get(referencePayco)) as Record<string, unknown>;
    const tx = (res?.data as Record<string, unknown> | undefined) || {};
    const cod = Number(tx.x_cod_response || tx.x_cod_respuesta || tx.x_cod_transaction_state || 0);
    const estado = String(tx.x_response || tx.x_transaction_state || tx.x_respuesta || '').toLowerCase();

    let status: 'approved' | 'pending' | 'rejected' = 'rejected';
    if (cod === 1 || estado.includes('aceptad')) status = 'approved';
    else if (cod === 3 || estado.includes('pendient') || (!cod && !estado)) status = 'pending';

    return {
      status,
      transactionId: String(tx.x_ref_payco || tx.x_transaction_id || referencePayco),
      referenceCode: String(tx.x_id_invoice || tx.x_id_factura || ''),
      amount: Number(tx.x_amount || tx.x_amount_ok || 0),
      raw: res,
    };
  }

  async verifyWebhook(params: {
    rawBody: Buffer;
    body: any;
    headers: Record<string, any>;
  }): Promise<GatewayWebhookVerification> {
    const b = params.body || {};
    const refPayco = String(b.x_ref_payco || b.ref_payco || '').trim();
    const txId = String(b.x_transaction_id || b.transaction_id || '').trim();
    const amount = String(b.x_amount || b.amount || '').trim();
    const currency = String(b.x_currency_code || 'COP').trim();
    const signature = String(b.x_signature || '').trim().toLowerCase();
    const invoiceRef = String(b.x_id_invoice || b.x_extra1 || '').trim();

    if (this.custId && this.pKey && signature) {
      const rawSig = `${this.custId}^${this.pKey}^${refPayco}^${txId}^${amount}^${currency}`;
      const expected = crypto.createHash('sha256').update(rawSig, 'utf8').digest('hex').toLowerCase();
      const a = Buffer.from(signature, 'utf8');
      const e = Buffer.from(expected, 'utf8');
      if (a.length !== e.length || !crypto.timingSafeEqual(a, e)) {
        return { valid: false };
      }
    } else if (this.gatewayName !== 'sandbox_mock') {
      // Nunca aceptar webhooks reales sin P_CUST_ID / P_KEY / x_signature
      return { valid: false };
    }

    const cod = Number(b.x_cod_response || b.x_cod_respuesta || 0);
    const estado = String(b.x_response || b.estado || '').toLowerCase();
    let status: 'approved' | 'pending' | 'rejected' = 'rejected';
    if (cod === 1 || estado.includes('acept')) status = 'approved';
    else if (cod === 3 || estado.includes('pend')) status = 'pending';

    return {
      valid: true,
      referenceCode: invoiceRef || refPayco,
      transactionId: txId || refPayco,
      status,
      eventType: estado || String(cod),
      raw: b,
    };
  }
}

/**
 * Adaptador Carril Manual (Respaldo PSE / Nequi / Bre-B / Trimestral / Anual): Bold.
 */
export class BoldSubscriptionAdapter {
  async createManualCheckoutLink(params: {
    platformClientId?: string;
    amount: number;
    description: string;
    referenceCode: string;
  }) {
    const ownerClient = params.platformClientId || 'admin';
    return createBoldPaymentLink(ownerClient, {
      amount: params.amount,
      description: params.description,
      targetType: 'subscription',
      referenceCode: params.referenceCode,
      expirationMinutes: 1440,
    });
  }

  async processWebhook(params: {
    clientIdHint?: string;
    rawBody: Buffer;
    body: any;
    signatureHeader?: string;
  }) {
    return processBoldWebhookEvent(params);
  }
}

export function getPrimarySubscriptionAdapter(): SubscriptionGatewayAdapter {
  return new EpaycoDavipayAdapter();
}
