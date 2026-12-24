export interface Employee {
  id: string;
  name: string;
  last_name?: string;
  phone: string;
  role: string;
  department_id: string | null;
  department_name: string | null;
  pin: string;
  allowed_modules?: string[] | any;
  allowed_branches?: string[] | any;
  is_active: boolean;
  created_at: string;
  hire_date?: string | null;
  basic_salary?: number;
  payment_type?: 'fixed' | 'hourly';
  pay_period?: 'quincenal' | 'mensual';
  cutoff_days?: string | null;
  pay_days?: string | null;
  vacation_days_accumulated?: number;
  hourly_rate?: number;
  employment_status?: 'linked' | 'unlinked';
  activity_status?: 'active' | 'inactive';
  payment_method?: 'cash' | 'transfer';
  bank_name?: string | null;
  bank_account_type?: string | null;
  bank_account_number?: string | null;
  document_type?: string | null;
  document_number?: string | null;
  email?: string | null;
  address?: string | null;
  municipality_code?: string | null;
  worker_type_code?: string | null;
  worker_subtype_code?: string | null;
  integral_salary?: boolean;
  high_risk_pension?: boolean;
  eps_name?: string | null;
  afp_name?: string | null;
  arl_risk_level?: number | null;
  termination_date?: string | null;
}

export interface Department {
  id: string;
  name: string;
  created_at: string;
}

export interface Shift {
  id: string;
  clock_in: string;
  clock_out: string | null;
  hours_worked: number;
  lunch_start?: string | null;
  lunch_end?: string | null;
}

export interface EmployeesModuleProps {
  clientId: string;
  category?: string;
  viewMode?: 'personal' | 'turnos';
  canPayroll?: boolean;
  canAiCv?: boolean;
  currentPlanLabel?: string;
}

export interface EmployeeTask {
  id: string;
  task_description?: string;
  title: string;
  description: string | null;
  status: string;
  created_by_name?: string;
  created_at: string;
  due_date?: string | null;
  task_type?: string;
}

export interface EmployeeDocRequest {
  id: string;
  doc_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'negotiating';
  created_at: string;
}

export interface EmployeeProfileModuleProps {
  clientId: string;
  employeeId?: string;
  employeeName?: string;
  employeeRole?: string;
}
