import { getDefaultVertical } from '../data/recorridoCatalog';
import {
  TUTORIAL_CLIENT_ID,
  createInitialTutorialSandbox,
  type TutorialSandboxState,
} from './tutorialSandboxStore';

type StateGetter = () => TutorialSandboxState;
type StateUpdater = (updater: (prev: TutorialSandboxState) => TutorialSandboxState) => void;

function jsonOk(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify({ success: true, ...payload }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function parseJsonBody(init?: RequestInit): Record<string, any> {
  if (!init?.body || typeof init.body !== 'string') return {};
  try {
    return JSON.parse(init.body);
  } catch {
    return {};
  }
}

function extractUrlString(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url || '';
}

function handleTutorialApiRequest(
  rawUrl: string,
  init: RequestInit | undefined,
  getState: StateGetter,
  updateState: StateUpdater
): Response {
  const method = String(init?.method || 'GET').toUpperCase();
  const body = parseJsonBody(init);
  const url = rawUrl.split('?')[0];
  const state = getState();

  // Perfil principal de la tienda tutorial (lectura y guardado desde Perfil Comercial)
  if (
    url === `/api/clients/${TUTORIAL_CLIENT_ID}` ||
    url === `/api/clients/${TUTORIAL_CLIENT_ID}/profile-settings`
  ) {
    if (method === 'PUT') {
      const normalizedBody: Record<string, any> = {
        ...body,
        ...(body.phone_number !== undefined ? { phoneNumber: body.phone_number } : {}),
        ...(body.invoice_footer !== undefined ? { invoiceFooter: body.invoice_footer } : {}),
        ...(body.person_type !== undefined ? { personType: body.person_type } : {}),
      };
      const prevVertical = getState().vertical;
      const incomingCat = normalizedBody.category;
      const nextVertical = incomingCat ? getDefaultVertical(incomingCat) : prevVertical;
      const verticalChanged = Boolean(incomingCat) && nextVertical !== prevVertical;

      updateState((prev) => {
        const nextClient = { ...prev.client, ...normalizedBody };
        if (!verticalChanged) {
          return {
            ...prev,
            client: nextClient,
          };
        }
        const fresh = createInitialTutorialSandbox(nextVertical);
        const onlyStarterProducts = prev.products.every((p) => String(p.id).startsWith('tut-'));
        const onlyStarterLab = prev.labJobs.every((j) => String(j.id).startsWith('tut-'));
        const onlyStarterAppts = prev.appointments.every((a) => String(a.id).startsWith('tut-'));

        return {
          ...prev,
          vertical: nextVertical,
          client: nextClient,
          products: onlyStarterProducts ? fresh.products : prev.products,
          labJobs: onlyStarterLab ? fresh.labJobs : prev.labJobs,
          appointments: onlyStarterAppts ? fresh.appointments : prev.appointments,
        };
      });

      if (verticalChanged && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('frant:tutorial-vertical-changed', {
            detail: { vertical: nextVertical, category: incomingCat },
          })
        );
      }
    }
    const currentClient = getState().client;
    const normalizedCategory =
      currentClient?.category === 'general' ? 'comercio' : currentClient?.category || 'optica';
    return jsonOk({ data: { ...currentClient, category: normalizedCategory } });
  }

  // Plan ilimitado sin candados dentro del tutorial
  if (url === `/api/clients/${TUTORIAL_CLIENT_ID}/subscription`) {
    return jsonOk({
      subscription: {
        rootClientId: TUTORIAL_CLIENT_ID,
        planTier: 'escala',
        planName: 'Escala (Entorno Tutorial)',
        status: 'active',
        isBillingExempt: true,
        isUnlimited: true,
        billingRail: 'manual',
        billingCycle: 'monthly',
        hasDian: false,
        fiscalMode: 'sandbox',
        dianAnnualDocsLimit: 15000,
        dianAnnualDocsUsed: 1,
        payrollDocsLimit: 300,
        payrollDocsUsed: 0,
        limits: {
          maxBranches: 10,
          currentBranches: 1,
          maxOperationalUsers: null,
          currentOperationalUsers: 2,
          freeAccountantsIncluded: 1,
          currentAccountants: 1,
          maxAppEmployees: null,
          currentAppEmployees: 2,
          monthlyAiTurnsLimit: 4000,
          usedAiTurns: 0,
          monthlyAudioLimit: 800,
          usedAudios: 0,
        },
        features: {
          accounting_basic: true,
          support_documents_internal: true,
          support_documents_dian: true,
          pnl_real: true,
          cxp_and_withholdings: true,
          accounting_full_puc_diario: true,
          exogena_dian: true,
          period_locks: true,
          payroll_full: true,
          payroll_cune_dian: true,
          reparto_pro: true,
          multi_sede_same_nit: true,
          multi_sede_custom_nit: true,
          planning_elite_ai_cfo: true,
          owner_wa_basic: true,
          owner_wa_advanced: true,
          siigo_alegra_included: true,
          campaigns_capi: true,
          operations_purchases: true,
        },
        paymentMethod: null,
      },
    });
  }

  // Legal / MFA / Seguridad / Branches / Usuarios / Bancos
  if (url.endsWith('/legal-consent')) {
    return jsonOk({ accepted: true, consent: { accepted: true } });
  }
  if (url.endsWith('/mfa/status')) {
    return jsonOk({ enabled: true, methods: state.client.mfa_methods || ['email'] });
  }
  if (url.endsWith('/branches')) {
    return jsonOk({ branches: [state.client], data: [state.client] });
  }
  if (url.includes('/email-settings') || url.includes('/email/status')) {
    return jsonOk({ connected: false, isGmailConnected: false, settings: { connected: false } });
  }
  if (url.endsWith('/bank-accounts')) {
    if (method === 'POST') {
      const created = {
        id: `tut-bank-${Date.now()}`,
        bank_name: body.bank_name || 'Cuenta Tutorial',
        account_number: body.account_number || '•••• 9901',
        account_type: body.account_type || 'ahorros',
        puc_code: body.puc_code || '112015',
        initial_balance: Number(body.initial_balance || 0),
        current_balance: Number(body.initial_balance || 0),
      };
      updateState((prev) => ({ ...prev, bankAccounts: [...prev.bankAccounts, created] }));
      return jsonOk({ account: created });
    }
    return jsonOk({ accounts: state.bankAccounts, data: state.bankAccounts });
  }

  // WhatsApp & Agente IA
  if (rawUrl.includes('/api/whatsapp/status')) {
    return jsonOk({ data: { status: 'CONNECTED', phone: state.client.phoneNumber } });
  }
  if (url.endsWith('/agents')) {
    return jsonOk({ data: state.agents, agents: state.agents });
  }
  if (url.endsWith('/audios') || url.endsWith('/files') || url.endsWith('/logos')) {
    return jsonOk({ data: [], files: [], logos: [] });
  }
  if (url.endsWith('/metrics')) {
    return jsonOk({
      data: {
        totalInteractions: 14,
        todayRevenue: state.invoices.reduce((s, i) => s + Number(i.total_amount || 0), 0),
        totalInvoices: state.invoices.length,
      },
    });
  }
  if (url.endsWith('/logs') || url.endsWith('/audit-logs') || url.endsWith('/alerts')) {
    return jsonOk({ data: [], logs: [], alerts: [] });
  }

  // Productos e Inventario
  if (url.endsWith('/products') || url.endsWith('/inventory')) {
    if (method === 'POST') {
      const prod = {
        id: `tut-prod-${Date.now()}`,
        name: body.name || 'Producto Tutorial',
        sku: body.sku || `TUT-${Math.floor(Math.random() * 900 + 100)}`,
        price: Number(body.price || 50000),
        cost_price: Number(body.cost_price || 25000),
        stock: Number(body.stock || 10),
        category: body.category || 'General',
        tax_rate: Number(body.tax_rate ?? 0),
      };
      updateState((prev) => ({ ...prev, products: [prod, ...prev.products] }));
      return jsonOk({ product: prod, data: prod });
    }
    return jsonOk({ products: state.products, data: state.products });
  }

  if (url.endsWith('/suppliers')) {
    return jsonOk({ suppliers: state.suppliers, data: state.suppliers });
  }
  if (url.endsWith('/purchase-orders')) {
    return jsonOk({ orders: state.purchaseOrders, purchaseOrders: state.purchaseOrders, data: state.purchaseOrders });
  }
  if (url.includes('/purchase-orders/') && url.endsWith('/receive')) {
    updateState((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((po) => ({ ...po, status: 'received' })),
      products: prev.products.map((p, idx) => (idx === 0 ? { ...p, stock: Number(p.stock || 0) + 5 } : p)),
    }));
    return jsonOk({ message: 'Orden recibida en entorno tutorial (+5 stock).' });
  }

  // Facturación POS y Cartera
  if (url.endsWith('/invoices')) {
    if (method === 'POST') {
      const totalAmt = Number(body.totalAmount ?? body.total_amount ?? 190000);
      const newInv = {
        id: `tut-inv-${Date.now()}`,
        invoice_number: `FV-TUT-${1000 + state.invoices.length + 1}`,
        customer_name: body.customerName || body.customer_name || 'Consumidor Final',
        customer_document_number: body.customerDocumentNumber || body.customer_document_number || '222222222222',
        total_amount: totalAmt,
        balance_due: body.paymentMethod === 'credito' ? totalAmt - Number(body.abono || 0) : 0,
        status: body.paymentMethod === 'credito' ? 'pending' : 'paid',
        payment_method: body.paymentMethod || 'efectivo',
        electronic_status: 'sandbox',
        delivery_method: body.deliveryMethod || 'local',
        delivery_status: 'pending',
        created_at: new Date().toISOString(),
      };
      updateState((prev) => ({
        ...prev,
        invoices: [newInv, ...prev.invoices],
      }));
      return jsonOk({ invoice: newInv, data: newInv });
    }
    return jsonOk({ invoices: state.invoices, data: state.invoices });
  }

  if (url.includes('/invoices/') && url.endsWith('/pay')) {
    const idPart = url.split('/invoices/')[1]?.split('/')[0];
    updateState((prev) => ({
      ...prev,
      invoices: prev.invoices.map((inv) =>
        inv.id === idPart ? { ...inv, status: 'paid', balance_due: 0 } : inv
      ),
    }));
    return jsonOk({ message: 'Pago registrado en entorno tutorial.' });
  }

  if (url.endsWith('/quotes')) {
    if (method === 'POST') {
      const createdQuote = {
        id: `tut-quote-${Date.now()}`,
        quote_number: `COT-${state.quotes.length + 1}`,
        customer_name: body.customer_name || body.customerName || 'Cliente Tutorial',
        customer_phone: body.customer_phone || body.customerPhone || '3000000000',
        total_amount: Number(body.total_amount ?? body.totalAmount ?? 190000),
        status: 'pending',
        created_at: new Date().toISOString(),
      };
      updateState((prev) => ({ ...prev, quotes: [createdQuote, ...prev.quotes] }));
      return jsonOk({ quote: createdQuote, data: createdQuote });
    }
    return jsonOk({ quotes: state.quotes, data: state.quotes });
  }

  // Gastronomía & Mesas (para vertical Restaurante)
  if (url.endsWith('/restaurant/tables')) {
    return jsonOk({
      tables: [
        { id: 'tut-mesa-1', table_number: '1', zone: 'Salón', status: 'occupied', capacity: 4 },
        { id: 'tut-mesa-2', table_number: '2', zone: 'Terraza', status: 'free', capacity: 2 },
      ],
    });
  }
  if (url.includes('/restaurant/kds')) {
    return jsonOk({
      orders: [
        {
          id: 'tut-kds-1',
          table_id: 'tut-mesa-1',
          table_number: '1',
          status: 'preparing',
          items: [
            { id: 'ki-1', name: 'Bandeja Ejecutiva del Día', price: 28000, quantity: 2 },
          ],
          created_at: new Date().toISOString(),
        },
      ],
    });
  }
  if (url.endsWith('/restaurant/menu') || url.endsWith('/raw-materials')) {
    return jsonOk({ menu: state.products, items: state.products, materials: state.products });
  }

  // Turnos / Arqueo de Caja
  if (url.endsWith('/cash-shifts')) {
    return jsonOk({ shifts: state.cashShifts, data: state.cashShifts });
  }
  if (url.endsWith('/cash-shifts/current')) {
    const openShift = state.cashShifts.find((s) => s.status === 'open') || null;
    return jsonOk({ current_shift: openShift, shift: openShift });
  }
  if (url.endsWith('/cash-shifts/open')) {
    const openShift = {
      id: `tut-shift-${Date.now()}`,
      opened_by_name: body.openedByName || 'Aprendiz Tutorial',
      initial_cash: Number(body.initialCash || 50000),
      expected_cash: Number(body.initialCash || 50000),
      status: 'open',
      start_time: new Date().toISOString(),
    };
    updateState((prev) => ({
      ...prev,
      cashShifts: [openShift, ...prev.cashShifts.map((s) => (s.status === 'open' ? { ...s, status: 'closed' } : s))],
    }));
    return jsonOk({ shift: openShift });
  }
  if (url.endsWith('/cash-shifts/close')) {
    updateState((prev) => ({
      ...prev,
      cashShifts: prev.cashShifts.map((s) =>
        s.status === 'open'
          ? { ...s, status: 'closed', reported_cash_in_drawer: Number(body.reportedCash || s.expected_cash), end_time: new Date().toISOString() }
          : s
      ),
    }));
    return jsonOk({ message: 'Turno cerrado en entorno tutorial.' });
  }

  // Gastos y Documentos Soporte
  if (url.endsWith('/fixed-expenses')) {
    if (method === 'POST') {
      const exp = {
        id: `tut-exp-${Date.now()}`,
        concept: body.concept || 'Gasto Tutorial',
        category: body.category || 'servicios_publicos',
        puc_code: body.puc_code || '513535',
        expense_type: body.expense_type || 'ocasional',
        amount: Number(body.amount || 35000),
        withholding_amount: Number(body.withholding_amount || 0),
        net_paid: Number(body.amount || 35000),
        payment_method: body.payment_method || 'efectivo',
        payment_status: 'pagado',
        status: 'active',
        expense_date: new Date().toISOString().slice(0, 10),
        created_at: new Date().toISOString(),
      };
      updateState((prev) => ({ ...prev, expenses: [exp, ...prev.expenses] }));
      return jsonOk({ expense: exp, data: exp });
    }
    return jsonOk({ expenses: state.expenses, data: state.expenses });
  }

  if (url.endsWith('/support-documents')) {
    if (method === 'POST') {
      const ds = {
        id: `tut-ds-${Date.now()}`,
        document_number: `DS-${state.supportDocuments.length + 1}`,
        provider_name: body.provider_name || 'Proveedor Tutorial',
        provider_doc_number: body.provider_doc_number || '79541200',
        concept: body.concept || 'Servicio sin FE',
        subtotal_amount: Number(body.subtotal || 35000),
        net_payable_amount: Number(body.subtotal || 35000),
        status: 'accepted',
        cuds: 'CUDS-TUTORIAL-SANDBOX',
        issue_date: new Date().toISOString().slice(0, 10),
        created_at: new Date().toISOString(),
      };
      updateState((prev) => ({ ...prev, supportDocuments: [ds, ...prev.supportDocuments] }));
      return jsonOk({ document: ds, data: ds });
    }
    return jsonOk({ documents: state.supportDocuments, data: state.supportDocuments });
  }

  // Contabilidad PUC / Exógena / Tesorería / Planeación CFO
  if (url.includes('/accounting/accounts')) {
    return jsonOk({ accounts: state.accountingAccounts, data: state.accountingAccounts });
  }
  if (url.includes('/accounting/entries')) {
    return jsonOk({ entries: state.accountingEntries, data: state.accountingEntries });
  }
  if (url.includes('/accounting/treasury-transfers')) {
    if (method === 'POST') {
      return jsonOk({ message: 'Consignación registrada en entorno tutorial (sin gasto en P&G).' });
    }
    return jsonOk({ transfers: [] });
  }
  if (url.includes('/accounting/')) {
    return jsonOk({
      accounts: state.accountingAccounts,
      entries: state.accountingEntries,
      locks: [],
      gateways: [{ id: 'gw-1', name: 'Bold / Datáfono', puc_code: '111505', is_active: true }],
      rows: [],
      loans: [],
    });
  }
  if (url.includes('/planning/')) {
    return jsonOk({
      metrics: { avgMarginRatio: 0.48 },
      liquidity: { realMonthlyFreeCash: 2850000, paybackMonths: 4, day30: 4800000, day60: 7200000, day90: 9900000 },
      payroll: { payrollSource: 'estimated' },
    });
  }

  // CRM, Citas, Fórmulas, Lab, Domicilios, Empleados y Soporte IA
  if (url.endsWith('/crm-customers')) {
    if (method === 'POST') {
      const created = {
        id: `tut-cust-${Date.now()}`,
        name: body.name || 'Cliente Nuevo',
        last_name: body.last_name || '',
        full_name: `${body.name || 'Cliente Nuevo'} ${body.last_name || ''}`.trim(),
        document_type: body.document_type || 'CC',
        document_number: body.document_number || '222222222222',
        phone: body.phone || '3000000000',
        email: body.email || null,
        address: body.address || null,
        customer_type: body.customer_type || 'persona',
      };
      updateState((prev) => ({
        ...prev,
        customers: [created, ...prev.customers],
      }));
      return jsonOk({ customer: created, data: created });
    }
    return jsonOk({ customers: state.customers, data: state.customers });
  }
  if (url.endsWith('/lab-jobs')) return jsonOk({ jobs: state.labJobs, data: state.labJobs });
  if (url.endsWith('/deliveries')) return jsonOk({ deliveries: state.deliveries, data: state.deliveries });
  if (url.endsWith('/appointments')) return jsonOk({ appointments: state.appointments, data: state.appointments });
  if (url.endsWith('/formulas')) return jsonOk({ formulas: [], data: [] });
  if (url.endsWith('/employees')) return jsonOk({ employees: state.employees, data: state.employees });
  if (url.endsWith('/change-requests')) return jsonOk({ requests: state.aiChangeRequests, pendingCount: state.aiChangeRequests.length });

  // Cualquier otro GET/POST del ERP dentro del tutorial devuelve éxito seguro
  return jsonOk({ data: [], items: [], message: 'Acción simulada en Tienda Tutorial.' });
}

/**
 * Activa temporalmente el interceptor en memoria para la tienda `tutorial`
 * de modo que el ClientDashboard y TODOS sus módulos reales funcionen sin tocar la BD real.
 */
export function installTutorialFetchInterceptor(
  getState: StateGetter,
  updateState: StateUpdater
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const originalFetch = window.fetch.bind(window);
  const OriginalEventSource = window.EventSource;

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = extractUrlString(input);
    const isTutorialClientReq =
      rawUrl.includes(`/api/clients/${TUTORIAL_CLIENT_ID}`) ||
      rawUrl.includes(`clientId=${TUTORIAL_CLIENT_ID}`);

    if (isTutorialClientReq) {
      return handleTutorialApiRequest(rawUrl, init, getState, updateState);
    }
    return originalFetch(input, init);
  };

  // Evitar conexiones EventSource fallidas en la tienda virtual `tutorial`
  if (OriginalEventSource) {
    (window as any).EventSource = function (url: string | URL, eventSourceInitDict?: EventSourceInit) {
      const str = String(url);
      if (str.includes(`clientId=${TUTORIAL_CLIENT_ID}`)) {
        return {
          close: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
          readyState: 1,
          url: str,
          withCredentials: false,
          onopen: null,
          onmessage: null,
          onerror: null,
          CONNECTING: 0,
          OPEN: 1,
          CLOSED: 2,
        } as unknown as EventSource;
      }
      return new OriginalEventSource(url, eventSourceInitDict);
    };
  }

  return () => {
    window.fetch = originalFetch;
    if (OriginalEventSource) {
      window.EventSource = OriginalEventSource;
    }
  };
}
