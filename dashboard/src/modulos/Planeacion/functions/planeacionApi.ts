import { authFetch as fetch } from '../../../utils/api';
import type { FinancialModelData } from '../types/planeacion.types';

export function formatCop(amount: number | null | undefined): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

export async function fetchFinancialModelAndClientApi(clientId: string): Promise<{
  model: FinancialModelData | null;
  clientInfo: any | null;
}> {
  const [finRes, cliRes] = await Promise.all([
    fetch(`/api/clients/${clientId}/planning/financial-model`),
    fetch(`/api/clients/${clientId}`),
  ]);
  const [json, cliJson] = await Promise.all([finRes.json(), cliRes.json()]);
  return {
    model: json.success ? json.data : null,
    clientInfo: cliJson.success ? cliJson.data : null,
  };
}

export async function fetchBankAccountsApi(clientId: string): Promise<any[]> {
  const res = await fetch(`/api/clients/${clientId}/bank-accounts`);
  const json = await res.json();
  return json.success ? (json.accounts || []) : [];
}

export async function createInitialInvestmentApi(
  clientId: string,
  payload: { category: string; puc_code: string; concept: string; amount: number; bank_account_id?: string | null; notes?: string }
) {
  const res = await fetch(`/api/clients/${clientId}/planning/initial-investment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function deleteInitialInvestmentApi(clientId: string, id: string) {
  const res = await fetch(`/api/clients/${clientId}/planning/initial-investment/${id}`, {
    method: 'DELETE',
  });
  return res.json();
}

export async function createLoanApi(
  clientId: string,
  payload: {
    bank_name: string;
    puc_code: string;
    creditor_nit?: string;
    bank_account_id?: string | null;
    disbursement_date?: string | null;
    loan_amount: number;
    monthly_interest_rate: number;
    term_months: number;
    notes?: string;
  }
) {
  const res = await fetch(`/api/clients/${clientId}/planning/loans`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function deleteLoanApi(clientId: string, id: string) {
  const res = await fetch(`/api/clients/${clientId}/planning/loans/${id}`, {
    method: 'DELETE',
  });
  return res.json();
}

export async function runFinancialSimulationApi(
  clientId: string,
  payload: {
    extraMonthlyPayroll: number;
    extraMonthlyExpense: number;
    newLoanAmount: number;
    newLoanRateMonthly: number;
    newLoanTermMonths: number;
    priceIncreasePct: number;
    capexPurchaseAmount: number;
  }
) {
  const res = await fetch(`/api/clients/${clientId}/planning/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function fetchLatestAiCfoPlanApi(clientId: string) {
  const res = await fetch(`/api/clients/${clientId}/planning/ai-strategy/latest`);
  return res.json();
}

export async function generateAiCfoPlanApi(
  clientId: string,
  payload: { desiredMonthlyProfit: number; focusGoal: 'equilibrio' | 'liquidez' | 'pagar_deuda' }
) {
  const res = await fetch(`/api/clients/${clientId}/planning/ai-strategy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}
