import { authFetch as fetch } from '../../../utils/api';
import type { AuditShiftData, CashEmployee, CashShift, CurrentShiftData } from '../types/caja.types';

export const fetchCashShiftsOverviewApi = async (
  clientId: string,
  signal?: AbortSignal
): Promise<{
  shifts: CashShift[];
  currentShift: CurrentShiftData | null;
  employees: CashEmployee[];
}> => {
  const [shiftsRes, currentRes, empRes] = await Promise.all([
    fetch(`/api/clients/${clientId}/cash-shifts`, { signal }).then((r) => r.json()).catch(() => ({ success: false })),
    fetch(`/api/clients/${clientId}/cash-shifts/current`, { signal }).then((r) => r.json()).catch(() => ({ success: false })),
    fetch(`/api/clients/${clientId}/employees`, { signal }).then((r) => r.json()).catch(() => ({ success: false })),
  ]);

  return {
    shifts: shiftsRes?.success && Array.isArray(shiftsRes.shifts) ? shiftsRes.shifts : [],
    currentShift: currentRes?.success ? currentRes.current_shift || null : null,
    employees: empRes?.success && Array.isArray(empRes.employees) ? empRes.employees : [],
  };
};

export const fetchCashShiftAuditApi = async (
  clientId: string,
  shiftId: string
): Promise<{ success: boolean; audit?: AuditShiftData; error?: string }> => {
  const res = await fetch(`/api/clients/${clientId}/cash-shifts/${shiftId}/audit`);
  const data = await res.json();
  if (!data?.success) {
    return { success: false, error: data?.error || 'No se pudo cargar el detalle de auditoría.' };
  }
  return { success: true, audit: data.audit };
};

export const openCashShiftApi = async (
  clientId: string,
  payload: {
    openedByName: string;
    employeeId?: string;
    initialCash: number;
    notes?: string;
    pcTimestamp?: string;
  }
) => {
  const res = await fetch(`/api/clients/${clientId}/cash-shifts/open`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
};

export const closeCashShiftApi = async (
  clientId: string,
  payload: {
    shiftId?: string;
    closedByName: string;
    employeeInName?: string;
    reportedCashInDrawer: number;
    notes?: string;
    pcTimestamp?: string;
  }
) => {
  const res = await fetch(`/api/clients/${clientId}/cash-shifts/close`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
};

export const confirmCashShiftApi = async (
  clientId: string,
  shiftId: string,
  payload: { employee_in_name?: string; confirm?: boolean; notes?: string }
) => {
  const res = await fetch(`/api/clients/${clientId}/cash-shifts/${shiftId}/confirm`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
};
