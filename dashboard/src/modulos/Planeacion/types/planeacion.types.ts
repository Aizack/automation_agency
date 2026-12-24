export interface InvestmentItem {
  id: string;
  category: string;
  concept: string;
  amount: string;
  puc_code?: string;
  bank_account_id?: string | null;
  notes?: string;
  created_at: string;
}

export interface LoanItem {
  id: string;
  bank_name: string;
  loan_amount: string;
  monthly_interest_rate: string;
  term_months: number;
  monthly_installment_amount: string;
  puc_code?: string;
  creditor_nit?: string;
  bank_account_id?: string | null;
  disbursement_date?: string | null;
  notes?: string;
  created_at: string;
}

export interface FinancialModelData {
  payroll: {
    basePayroll: number;
    socialBenefitsRate: number;
    totalPayrollCost: number;
    payrollSource?: 'payroll_run' | 'estimate_1495';
    lastClosedPeriod?: string | null;
  };
  fixedExpenses: {
    totalFixedExpenses: number;
    fixedExpensesAvg3m?: number;
  };
  investments: {
    list: InvestmentItem[];
    totalInitialInvestment: number;
  };
  loans: {
    list: LoanItem[];
    totalMonthlyDebtService: number;
  };
  metrics: {
    avgMarginRatio: number;
    marginSource?: 'real_sales_90d' | 'catalog_fallback';
    ventasNetas90d?: number;
    costoProductos90d?: number;
    costoLab90d?: number;
    totalOperationalFixedCosts: number;
    breakEvenAccounting: number;
    breakEvenFinancialReal: number;
  };
  liquidity?: {
    cashAndBanksBalance: number;
    cashOnHand1105: number;
    cashInBanks1110_1120: number;
    gatewayTransit1115: number;
    existingPayablesBalanceToday: number;
    payrollPayableToday: number;
    existing2335CurrentMonth: number;
    avgMonthlyNewCashSales: number;
    receivables30d: number;
    receivables60d: number;
    receivables90d: number;
    projectedCash30d: number;
    projectedCash60d: number;
    projectedCash90d: number;
    runwayMonths: number;
    realMonthlyFreeCash: number;
    paybackMonths: number | null;
    liquidityStatus: 'saludable' | 'alerta' | 'critico';
  };
  context?: {
    topExpenseCategories: Array<{ puc_code: string; category: string; current_month: number; previous_month: number }>;
    growthInsights: {
      real_avg_ticket: number;
      total_invoices: number;
      lowest_sales_day: string;
    };
  };
}

export interface PlaneacionModuleProps {
  clientId: string;
}
