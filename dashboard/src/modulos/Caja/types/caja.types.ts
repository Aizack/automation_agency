export interface CashShiftsModuleProps {
  clientId: string;
  modalOnlyMode?: {
    mode: 'open' | 'close';
    onClose: () => void;
    onCompleted?: () => void;
  };
}

export interface CashShift {
  id: string;
  opened_by_name?: string;
  closed_by_name?: string;
  employee_out_name?: string;
  employee_in_name?: string;
  shift_date?: string;
  start_time: string;
  end_time?: string;
  initial_cash: number;
  total_cash_sales: number;
  total_card_sales: number;
  total_transfer_sales: number;
  total_sales: number;
  cash_expenses?: number;
  cash_transfers?: number;
  expected_cash?: number;
  reported_cash_in_drawer: number;
  cash_difference: number;
  status: 'open' | 'closed' | 'pending_confirmation' | 'confirmed' | 'disputed';
  notes?: string;
  confirmed_at?: string;
  created_at: string;
}

export interface CurrentShiftData extends CashShift {
  live_cash_sales: number;
  live_card_sales: number;
  live_transfer_sales: number;
  live_total_sales: number;
  live_cash_expenses: number;
  live_cash_transfers?: number;
  live_expected_cash: number;
}

export interface AuditIncomeItem {
  id: string;
  time: string;
  type: string;
  doc_number: string;
  entity_name: string;
  amount: number;
  payment_method: string;
}

export interface AuditExpenseItem {
  id: string;
  time: string;
  type: string;
  doc_number: string;
  entity_name: string;
  notes?: string;
  amount: number;
  payment_method: string;
}

export interface AuditShiftData {
  shift: CashShift;
  incomes: AuditIncomeItem[];
  expenses: AuditExpenseItem[];
  transfers?: any[];
  summary: {
    initial_cash: number;
    total_cash_incomes: number;
    total_cash_expenses: number;
    total_cash_transfers?: number;
    expected_cash: number;
    reported_cash_indrawer?: number;
    reported_cash_in_drawer: number;
    cash_difference: number;
    status: string;
    notes?: string;
  };
}

export interface CashEmployee {
  id: string;
  name: string;
  last_name?: string;
  role?: string;
  allowed_modules?: string[];
  is_active?: boolean;
}
