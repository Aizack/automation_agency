import type { GuideProgressState, GuideVertical } from '../types/recorrido.types';

export const TUTORIAL_CLIENT_ID = 'tutorial';
export const TUTORIAL_AUTH_STORAGE_KEY = 'frant_tutorial_auth_v1';
export const TUTORIAL_LOCAL_DATA_PREFIX = 'frant_tutorial_workspace_v2_';

export interface TutorialAuthSession {
  token: string;
  email: string;
  displayName: string;
}

export interface TutorialSandboxState {
  vertical: GuideVertical;
  client: Record<string, any>;
  bankAccounts: any[];
  products: any[];
  customers: any[];
  invoices: any[];
  quotes: any[];
  cashShifts: any[];
  expenses: any[];
  supportDocuments: any[];
  suppliers: any[];
  purchaseOrders: any[];
  labJobs: any[];
  deliveries: any[];
  appointments: any[];
  employees: any[];
  agents: any[];
  accountingAccounts: any[];
  accountingEntries: any[];
  aiChangeRequests: any[];
}

export function createInitialTutorialSandbox(vertical: GuideVertical = 'optica'): TutorialSandboxState {
  const isRest = vertical === 'restaurante';
  const isGen = vertical === 'general';

  const businessName = isRest
    ? 'Restaurante Sabor Tutorial'
    : isGen
      ? 'Urban Moda Tutorial'
      : 'Óptica Horizonte Tutorial';

  const initialProducts = isRest
    ? [
        {
          id: 'tut-prod-1',
          name: 'Bandeja Ejecutiva del Día',
          sku: 'PLATO-001',
          price: 28000,
          cost_price: 12000,
          stock: 25,
          category: 'Platos Fuertes',
          tax_rate: 8,
          tax_regime: 'inc',
        },
        {
          id: 'tut-prod-2',
          name: 'Jugo Natural en Leche',
          sku: 'BEB-002',
          price: 9000,
          cost_price: 3500,
          stock: 40,
          category: 'Bebidas',
          tax_rate: 8,
          tax_regime: 'inc',
        },
      ]
    : isGen
      ? [
          {
            id: 'tut-prod-1',
            name: 'Tenis Urbanos Negro Talla 40',
            sku: 'MOD-40-BLK',
            price: 185000,
            cost_price: 95000,
            stock: 12,
            category: 'Calzado',
            brand: 'Urban',
            color: 'Negro',
            tax_rate: 19,
            tax_regime: 'iva',
          },
          {
            id: 'tut-prod-2',
            name: 'Chaqueta Denim Clásica M',
            sku: 'MOD-CHQ-M',
            price: 160000,
            cost_price: 82000,
            stock: 8,
            category: 'Chaquetas',
            brand: 'Urban',
            color: 'Azul',
            tax_rate: 19,
            tax_regime: 'iva',
          },
        ]
      : [
          {
            id: 'tut-prod-1',
            name: 'Montura Acetate Black Premium',
            sku: 'OPT-MNT-01',
            price: 190000,
            cost_price: 85000,
            stock: 12,
            category: 'Monturas',
            brand: 'RayFlex',
            material: 'Acetato',
            color: 'Negro',
            tax_rate: 0,
            tax_regime: 'no_responsable',
          },
          {
            id: 'tut-prod-2',
            name: 'Líquido Limpiador + Estuche Rígido',
            sku: 'OPT-ACC-02',
            price: 35000,
            cost_price: 12000,
            stock: 20,
            category: 'Accesorios',
            tax_rate: 19,
            tax_regime: 'iva',
          },
        ];

  const todayIso = new Date().toISOString();

  return {
    vertical,
    client: {
      id: TUTORIAL_CLIENT_ID,
      name: businessName,
      branch_name: 'Sede Principal (Tutorial)',
      category: vertical === 'general' ? 'comercio' : vertical,
      nit: '900888777-1',
      address: 'Cra 15 # 84-20 Local 2',
      phoneNumber: '3332792837',
      email: 'tutorial@frant.app',
      person_type: 'persona_juridica',
      tax_regime: isRest ? 'impoconsumo' : 'iva',
      prices_include_tax: true,
      is_main_branch: true,
      has_accepted_legal_terms: true,
      legal_consent: { accepted: true },
      mfa_enabled: true,
      mfa_methods: ['email'],
      invoice_footer: 'Gracias por probar Frant ERP en modo Tutorial.',
      systemPrompt:
        'Eres el asistente oficial de atención al cliente en esta tienda tutorial de Frant ERP.',
      enabledModules: {
        billing: true,
        inventory: true,
        crm: true,
        appointments: true,
        employees: true,
        marketing: true,
        field_visits: true,
      },
    },
    bankAccounts: [
      {
        id: 'tut-bank-1',
        bank_name: 'Bancolombia Ahorros',
        account_number: '•••• 4521',
        account_type: 'ahorros',
        puc_code: '112005',
        initial_balance: 1200000,
        current_balance: 1200000,
        is_default: true,
      },
      {
        id: 'tut-bank-2',
        bank_name: 'Nequi Negocio',
        account_number: '333 279 2837',
        account_type: 'billetera',
        puc_code: '112010',
        initial_balance: 350000,
        current_balance: 350000,
        is_default: false,
      },
    ],
    products: initialProducts,
    customers: [
      {
        id: 'tut-cust-1',
        name: 'Consumidor Final',
        last_name: '',
        full_name: 'Consumidor Final',
        document_type: 'NIT',
        document_number: '222222222222',
        phone: '3000000000',
        email: 'consumidorfinal@frant.app',
        address: 'Mostrador Sede Principal',
      },
      {
        id: 'tut-cust-2',
        name: 'Laura',
        last_name: 'Gómez Martínez',
        full_name: 'Laura Gómez Martínez',
        document_type: 'CC',
        document_number: '1018456921',
        phone: '3105551234',
        email: 'laura.gomez@ejemplo.co',
        address: 'Calle 72 # 11-40 Apto 302',
      },
    ],
    invoices: [
      {
        id: 'tut-inv-1',
        invoice_number: 'FV-TUT-1001',
        customer_id: 'tut-cust-2',
        customer_name: 'Laura Gómez Martínez',
        customer_document_number: '1018456921',
        total_amount: 320000,
        balance_due: 120000,
        status: 'pending',
        payment_method: 'credito',
        electronic_status: 'sandbox',
        delivery_method: 'domicilio',
        delivery_status: 'pending',
        created_at: todayIso,
      },
    ],
    quotes: [
      {
        id: 'tut-quote-1',
        quote_number: 'COT-001',
        customer_name: 'Laura Gómez Martínez',
        customer_phone: '3105551234',
        total_amount: 245000,
        status: 'pending',
        created_at: todayIso,
      },
    ],
    cashShifts: [],
    expenses: [
      {
        id: 'tut-exp-1',
        concept: 'Servicio Internet Fibra Óptica',
        category: 'internet_software',
        puc_code: '513535',
        expense_type: 'fijo',
        amount: 95000,
        withholding_amount: 0,
        net_paid: 95000,
        payment_method: 'transferencia',
        payment_status: 'pagado',
        status: 'active',
        expense_date: todayIso.slice(0, 10),
        created_at: todayIso,
      },
    ],
    supportDocuments: [
      {
        id: 'tut-ds-1',
        document_number: 'DS-001',
        provider_name: 'Transportes Rápidos Local',
        provider_doc_type: 'CC',
        provider_doc_number: '79541200',
        concept: 'Flete mercancía sede',
        puc_code: '519545',
        subtotal_amount: 35000,
        withholding_amount: 0,
        net_payable_amount: 35000,
        status: 'draft',
        issue_date: todayIso.slice(0, 10),
        created_at: todayIso,
      },
    ],
    suppliers: [
      {
        id: 'tut-sup-1',
        name: 'Distribuidora Nacional Mayorista',
        nit: '900111222-3',
        phone: '3159998877',
      },
    ],
    purchaseOrders: [
      {
        id: 'tut-po-1',
        order_number: 'OC-204',
        supplier_id: 'tut-sup-1',
        supplier_name: 'Distribuidora Nacional Mayorista',
        status: 'pending',
        total_amount: 425000,
        payment_status: 'por_pagar',
        created_at: todayIso,
        items: [
          {
            product_id: 'tut-prod-1',
            product_name: initialProducts[0].name,
            quantity: 5,
            unit_cost: 85000,
          },
        ],
      },
    ],
    labJobs:
      vertical === 'optica'
        ? [
            {
              id: 'tut-lab-1',
              customer_name: 'Laura Gómez Martínez',
              invoice_number: 'FV-TUT-1001',
              lens_details: 'Monofocal AR-Blue OD -1.25 / OI -1.00',
              status: 'pendiente_envio',
              created_at: todayIso,
            },
          ]
        : [],
    deliveries: [
      {
        id: 'tut-del-1',
        invoice_id: 'tut-inv-1',
        invoice_number: 'FV-TUT-1001',
        customer_name: 'Laura Gómez Martínez',
        delivery_address: 'Calle 72 # 11-40 Apto 302',
        delivery_status: 'pending',
        balance_due: 120000,
        created_at: todayIso,
      },
    ],
    appointments: [
      {
        id: 'tut-appt-1',
        customer_name: 'Carlos Mendoza',
        customer_phone: '3124445566',
        appointment_date: todayIso.slice(0, 10),
        appointment_time: '15:00',
        status: 'confirmed',
        visit_reason: isRest ? 'reserva_mesa' : isGen ? 'asesoria_comercial' : 'examen_vista',
      },
    ],
    employees: [
      {
        id: 'tut-emp-1',
        name: 'Carolina Ventas',
        role: 'vendedor',
        phone: '3001112233',
        is_active: true,
        base_salary: 1750905,
      },
      {
        id: 'tut-emp-2',
        name: 'Carlos Mensajero',
        role: 'domiciliario',
        phone: '3004445566',
        is_active: true,
        base_salary: 1750905,
      },
    ],
    agents: [
      {
        id: 'tut-ag-1',
        name: 'Asesor Comercial Tutorial',
        phone: '573332792837',
        priority: 1,
        status: 'online',
      },
    ],
    accountingAccounts: [
      { id: 'acc-1', code: '110505', name: 'Caja General', nature: 'debito', account_use: 'bancos_efectivo', is_active: true, allows_entries: true },
      { id: 'acc-2', code: '112005', name: 'Bancolombia Ahorros', nature: 'debito', account_use: 'bancos_efectivo', is_active: true, allows_entries: true },
      { id: 'acc-3', code: '130505', name: 'Clientes Nacionales', nature: 'debito', account_use: 'cartera', is_active: true, allows_entries: true },
      { id: 'acc-4', code: '413501', name: 'Comercio al por Menor', nature: 'credito', account_use: 'ingresos', is_active: true, allows_entries: true },
      { id: 'acc-5', code: '513535', name: 'Servicios Internet y Software', nature: 'debito', account_use: 'gastos', is_active: true, allows_entries: true },
    ],
    accountingEntries: [
      {
        id: 'ent-1',
        entry_number: 'CMP-0001',
        entry_date: todayIso.slice(0, 10),
        description: 'Factura Venta Crédito #FV-TUT-1001',
        total_debit: 320000,
        total_credit: 320000,
        status: 'posted',
        source_type: 'invoice',
      },
    ],
    aiChangeRequests: [
      {
        id: 'tut-req-1',
        client_id: TUTORIAL_CLIENT_ID,
        employee_name: 'Carolina Ventas',
        action_type: 'cash_base_adjustment',
        reason: 'Solicitud de práctica: ajustar base inicial de gaveta de $0 a $50.000',
        status: 'pending',
        created_at: todayIso,
      },
    ],
  };
}

export function getTutorialLocalStorageKey(ownerIdentity?: string | null): string {
  const safeId = (ownerIdentity || 'guest').replace(/[^a-zA-Z0-9_@.-]/g, '_');
  return `${TUTORIAL_LOCAL_DATA_PREFIX}${safeId}`;
}

export function loadStoredTutorialAuth(): TutorialAuthSession | null {
  try {
    const raw = localStorage.getItem(TUTORIAL_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.token && parsed?.email) return parsed as TutorialAuthSession;
  } catch {
    // Ignorar
  }
  return null;
}

export function saveStoredTutorialAuth(session: TutorialAuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(TUTORIAL_AUTH_STORAGE_KEY);
    } else {
      localStorage.setItem(TUTORIAL_AUTH_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignorar
  }
}

export function loadLocalTutorialSnapshot(ownerIdentity?: string | null): {
  progress?: GuideProgressState;
  sandboxState?: TutorialSandboxState;
} {
  try {
    const raw = localStorage.getItem(getTutorialLocalStorageKey(ownerIdentity));
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function saveLocalTutorialSnapshot(
  ownerIdentity: string | null | undefined,
  data: { progress: GuideProgressState; sandboxState: TutorialSandboxState }
): void {
  try {
    localStorage.setItem(getTutorialLocalStorageKey(ownerIdentity), JSON.stringify(data));
  } catch {
    // Ignorar
  }
}
