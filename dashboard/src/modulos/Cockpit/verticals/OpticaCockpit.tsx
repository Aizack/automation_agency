import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { authFetch as fetch, getStoredToken } from '../../../utils/api';
import { TodayDeliveriesWidget } from '../../Domicilios/widgets/TodayDeliveriesWidget';
import { QuickCarteraWidget } from '../widgets/QuickCarteraWidget';
import { ProcessInstallmentPaymentModal } from '../../../components/ProcessInstallmentPaymentModal';
import { matchesFuzzyTokens } from '../utils/textSearch';

interface OpticaCustomer {
  id: string;
  name: string;
  last_name?: string;
  document_type?: string;
  document_number?: string;
  phone?: string;
  email?: string | null;
  address?: string | null;
  customer_type?: 'persona' | 'empresa';
  lens_prescription?: string | null;
}

interface OpticalFormula {
  id: string;
  customer_id: string;
  od_sphere?: string | null;
  od_cylinder?: string | null;
  od_axis?: string | null;
  od_addition?: string | null;
  od_prism?: string | null;
  od_av?: string | null;
  oi_sphere?: string | null;
  oi_cylinder?: string | null;
  oi_axis?: string | null;
  oi_addition?: string | null;
  oi_prism?: string | null;
  oi_av?: string | null;
  dp_distance?: string | null;
  height?: string | null;
  notes?: string | null;
  created_at: string;
}

interface ClinicalRecord {
  id: string;
  customer_name: string;
  customer_document?: string;
  customer_phone?: string;
  consultation_reason?: string;
  medical_antecedents?: string;
  ocular_antecedents?: string;
  visual_acuity_od?: string;
  visual_acuity_oi?: string;
  refraction_od?: string;
  refraction_oi?: string;
  tonometry_od?: string;
  tonometry_oi?: string;
  ophthalmoscopy_notes?: string;
  diagnosis?: string;
  treatment_plan?: string;
  optometrist_name?: string;
  created_at: string;
}

interface CashShiftLive {
  id?: string;
  opened_by_name?: string;
  initial_cash?: number | string;
  cash_sales_total?: number | string;
  cash_incomes?: number | string;
  cash_expenses?: number | string;
  expected_cash?: number | string;
  opened_at?: string;
}

export interface OpticaCockpitProps {
  clientId: string;
  clientProfile?: any;
  onNavigateTab?: (tab: string) => void;
}

const fmtCOP = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CO')}`;

/** Extrae fecha de examen externa opcional desde las notas (ej. "[Fecha Examen: 2025-06-15]") */
function extractExternalExamMeta(notes?: string | null): {
  isExternal: boolean;
  externalDate: string | null;
  cleanNotes: string;
} {
  if (!notes) return { isExternal: false, externalDate: null, cleanNotes: '' };
  const isExternal = /\[Fórmula Externa\]/i.test(notes);
  const dateMatch = notes.match(/\[Fecha Examen:\s*([0-9]{4}-[0-9]{2}-[0-9]{2})\]/i);
  const externalDate = dateMatch ? dateMatch[1] : null;
  const cleanNotes = notes
    .replace(/\[Fórmula Externa\]/gi, '')
    .replace(/\[Fecha Examen:\s*[^\]]+\]/gi, '')
    .trim();
  return { isExternal, externalDate, cleanNotes };
}

/** Evalúa antigüedad de la fórmula para sugerir nuevo examen si supera 12 meses */
function getFormulaAgeBadge(formula: OpticalFormula | null): {
  label: string;
  tone: 'green' | 'amber' | 'neutral';
  displayDate: string;
} {
  if (!formula) {
    return { label: 'Sin fórmula', tone: 'neutral', displayDate: '—' };
  }
  const meta = extractExternalExamMeta(formula.notes);
  const dateStr = meta.isExternal ? meta.externalDate : formula.created_at;

  if (meta.isExternal && !meta.externalDate) {
    return {
      label: 'Fórmula Externa • Sin fecha de examen',
      tone: 'neutral',
      displayDate: 'Sin fecha indicada',
    };
  }

  const parsed = dateStr ? new Date(dateStr) : null;
  if (!parsed || isNaN(parsed.getTime())) {
    return { label: 'Sin fecha', tone: 'neutral', displayDate: '—' };
  }

  const monthsDiff = (Date.now() - parsed.getTime()) / (1000 * 60 * 60 * 24 * 30.4375);
  const formatted = parsed.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  if (monthsDiff >= 12) {
    return {
      label: '> 12 meses • Sugerir nuevo examen',
      tone: 'amber',
      displayDate: formatted,
    };
  }
  return {
    label: meta.isExternal ? 'Fórmula Externa • Vigente' : 'Vigente',
    tone: 'green',
    displayDate: formatted,
  };
}

export const OpticaCockpit: React.FC<OpticaCockpitProps> = ({
  clientId,
  clientProfile,
  onNavigateTab,
}) => {
  const token = getStoredToken() || '';
  const employeeId = localStorage.getItem('emp_id') || localStorage.getItem('user_id') || '';
  const activeUserName =
    localStorage.getItem('session_name') ||
    sessionStorage.getItem('session_name') ||
    localStorage.getItem('emp_name') ||
    localStorage.getItem('employee_name') ||
    localStorage.getItem('user_name') ||
    'Asesor';
  const sessionRole = (localStorage.getItem('session_role') || localStorage.getItem('emp_role') || '').toLowerCase();
  const isAdminUser =
    sessionRole === 'superadmin' ||
    sessionRole === 'admin' ||
    sessionRole === 'owner' ||
    sessionRole === 'administrador' ||
    !localStorage.getItem('emp_id');

  // --- Refresh tick global ---
  const [refreshTick, setRefreshTick] = useState(0);

  // --- 1. Turno activo (Live Shift Timer) ---
  const [shiftStatus, setShiftStatus] = useState<'no_started' | 'working' | 'lunch' | 'finished'>('no_started');
  const [shiftStartTs, setShiftStartTs] = useState<number | null>(null);
  const [shiftClockInLabel, setShiftClockInLabel] = useState<string>('');
  const [shiftTimer, setShiftTimer] = useState('00:00:00');
  const [shiftBusy, setShiftBusy] = useState(false);

  // --- 2. KPIs superiores ---
  const [salesTodayTotal, setSalesTodayTotal] = useState(0);
  const [salesTodayCount, setSalesTodayCount] = useState(0);
  const [stockTotalUnits, setStockTotalUnits] = useState(0);
  const [stockTotalRefs, setStockTotalRefs] = useState(0);
  const [stockLowCount, setStockLowCount] = useState(0);
  const [stockTotalValue, setStockTotalValue] = useState(0);
  const [showStockValue, setShowStockValue] = useState(false);
  const [carteraTotal, setCarteraTotal] = useState(0);
  const [carteraCount, setCarteraCount] = useState(0);
  const [pendingDeliveriesCount, setPendingDeliveriesCount] = useState(0);

  // --- 3. Buscador de Pacientes (SIN lista precargada visible) ---
  const [allCustomers, setAllCustomers] = useState<OpticaCustomer[]>([]);
  const [allInvoices, setAllInvoices] = useState<any[]>([]);
  const [patientQuery, setPatientQuery] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<OpticaCustomer | null>(null);
  const [activeProfileTab, setActiveProfileTab] = useState<'formula' | 'historia' | 'pagos'>('formula');

  // --- 4. Datos del Paciente Seleccionado ---
  const [patientFormulas, setPatientFormulas] = useState<OpticalFormula[]>([]);
  const [selectedFormulaIdx, setSelectedFormulaIdx] = useState(0);
  const [patientClinicalRecords, setPatientClinicalRecords] = useState<ClinicalRecord[]>([]);
  const [patientLabJobs, setPatientLabJobs] = useState<any[]>([]);
  const [loadingPatientDetails, setLoadingPatientDetails] = useState(false);

  // --- Modales rápidos ---
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<any | null>(null);
  const [isNewPatientModalOpen, setIsNewPatientModalOpen] = useState(false);
  const [newPatientForm, setNewPatientForm] = useState({
    name: '',
    last_name: '',
    document_type: 'CC',
    document_number: '',
    phone: '',
    email: '',
  });
  const [savingNewPatient, setSavingNewPatient] = useState(false);

  // Modal Cargar Nueva Fórmula (Append-only, soporta fórmula externa + fecha opcional)
  const [isNewFormulaModalOpen, setIsNewFormulaModalOpen] = useState(false);
  const [savingFormula, setSavingFormula] = useState(false);
  const [formulaForm, setFormulaForm] = useState({
    isExternal: false,
    externalExamDate: '',
    odSphere: '',
    odCylinder: '',
    odAxis: '',
    odAddition: '',
    oiSphere: '',
    oiCylinder: '',
    oiAxis: '',
    oiAddition: '',
    dpDistance: '',
    height: '',
    notes: '',
  });

  // --- 5. Arqueo de Caja en vivo ---
  const [isCashOpen, setIsCashOpen] = useState(false);
  const [currentCashShift, setCurrentCashShift] = useState<CashShiftLive | null>(null);
  const [isOpenCashModal, setIsOpenCashModal] = useState(false);
  const [openCashBase, setOpenCashBase] = useState('50000');
  const [isCloseCashModal, setIsCloseCashModal] = useState(false);
  const [closeCashReported, setCloseCashReported] = useState('');
  const [closeCashNotes, setCloseCashNotes] = useState('');
  const [cashActionLoading, setCashActionLoading] = useState(false);

  // --- Cargar turno activo del empleado ---
  const loadShiftStatus = useCallback(async () => {
    if (!clientId || !employeeId) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/employees/${employeeId}/shifts`);
      const json = await res.json();
      if (json.success && Array.isArray(json.shifts) && json.shifts.length > 0) {
        const latest = json.shifts[0];
        if (!latest.clock_out) {
          if (typeof latest.elapsed_seconds === 'number' && !isNaN(latest.elapsed_seconds)) {
            setShiftStartTs(Date.now() - latest.elapsed_seconds * 1000);
          } else {
            setShiftStartTs(new Date(latest.clock_in).getTime());
          }
          setShiftClockInLabel(
            new Date(latest.clock_in).toLocaleTimeString('es-CO', {
              hour: '2-digit',
              minute: '2-digit',
            })
          );
          setShiftStatus(latest.lunch_start && !latest.lunch_end ? 'lunch' : 'working');
        } else {
          const outDate = new Date(latest.clock_out);
          const now = new Date();
          const sameDay =
            outDate.getFullYear() === now.getFullYear() &&
            outDate.getMonth() === now.getMonth() &&
            outDate.getDate() === now.getDate();
          setShiftStatus(sameDay ? 'finished' : 'no_started');
          setShiftStartTs(null);
        }
      } else {
        setShiftStatus('no_started');
        setShiftStartTs(null);
      }
    } catch (err) {
      console.error('[OpticaCockpit] Error cargando turno:', err);
    }
  }, [clientId, employeeId]);

  useEffect(() => {
    if (shiftStatus !== 'working' || !shiftStartTs) {
      if (shiftStatus === 'no_started' || shiftStatus === 'finished') setShiftTimer('00:00:00');
      return;
    }
    const tick = () => {
      const elapsed = Math.max(0, Date.now() - shiftStartTs);
      const h = Math.floor(elapsed / 3600000);
      const m = Math.floor((elapsed % 3600000) / 60000);
      const s = Math.floor((elapsed % 60000) / 1000);
      setShiftTimer(
        `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [shiftStatus, shiftStartTs]);

  const handleShiftAction = async (action: 'clock-in' | 'lunch-start' | 'lunch-end' | 'clock-out') => {
    if (!employeeId) return;
    if (action === 'clock-out' && !confirm('¿Seguro que deseas finalizar tu turno de trabajo por hoy?')) {
      return;
    }
    setShiftBusy(true);
    try {
      const body = action === 'clock-in' ? JSON.stringify({ work_modality: 'presencial' }) : undefined;
      let res = await fetch(`/api/clients/${clientId}/employees/${employeeId}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      if (res.status === 404) {
        res = await fetch(`/api/clients/${clientId}/employees/${employeeId}/shifts/${action}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
      }
      const json = await res.json();
      if (json.success) {
        await loadShiftStatus();
      } else {
        alert(json.error || 'No se pudo actualizar el turno.');
      }
    } catch {
      alert('Error de conexión al actualizar el turno.');
    } finally {
      setShiftBusy(false);
    }
  };

  // --- Carga global de KPIs, Clientes, Facturas y Caja ---
  const loadCockpitData = useCallback(async () => {
    try {
      const [custRes, invRes, prodRes, cashRes, delivRes] = await Promise.allSettled([
        fetch(`/api/clients/${clientId}/crm-customers`).then((r) => r.json()),
        fetch(`/api/clients/${clientId}/invoices`).then((r) => r.json()),
        fetch(`/api/clients/${clientId}/products`).then((r) => r.json()),
        fetch(`/api/clients/${clientId}/cash-shifts/current`).then((r) => r.json()),
        fetch(`/api/clients/${clientId}/deliveries`).then((r) => r.json()),
      ]);

      if (custRes.status === 'fulfilled' && custRes.value?.success) {
        setAllCustomers(custRes.value.customers || custRes.value.data || []);
      }

      if (invRes.status === 'fulfilled' && invRes.value?.success) {
        const list: any[] = invRes.value.invoices || invRes.value.data || [];
        setAllInvoices(list);

        const todayStr = new Date().toISOString().slice(0, 10);
        let todaySum = 0;
        let todayCnt = 0;
        let pendingSum = 0;
        let pendingCnt = 0;

        for (const inv of list) {
          const st = String(inv.status || '').toLowerCase();
          if (st === 'annulled' || st === 'anulada') continue;

          const createdDay = String(inv.created_at || inv.issue_date || '').slice(0, 10);
          if (createdDay === todayStr) {
            todaySum += parseFloat(String(inv.total_amount || 0)) || 0;
            todayCnt += 1;
          }

          if (st !== 'paid' && st !== 'pagada') {
            pendingSum += parseFloat(String(inv.balance_due ?? inv.total_amount ?? 0)) || 0;
            pendingCnt += 1;
          }
        }
        setSalesTodayTotal(todaySum);
        setSalesTodayCount(todayCnt);
        setCarteraTotal(pendingSum);
        setCarteraCount(pendingCnt);
      }

      if (prodRes.status === 'fulfilled' && prodRes.value?.success) {
        const products: any[] = prodRes.value.products || prodRes.value.data || [];
        let units = 0;
        let low = 0;
        let totalVal = 0;
        for (const p of products) {
          const stk = Number(p.stock ?? p.stock_quantity ?? 0) || 0;
          const minStk = Number(p.min_stock ?? 3) || 3;
          const costOrPrice = parseFloat(String(p.cost_price || p.price || 0)) || 0;
          units += Math.max(0, stk);
          if (stk <= minStk) low += 1;
          totalVal += Math.max(0, stk) * costOrPrice;
        }
        setStockTotalRefs(products.length);
        setStockTotalUnits(units);
        setStockLowCount(low);
        setStockTotalValue(totalVal);
      }

      if (cashRes.status === 'fulfilled' && cashRes.value?.success) {
        setIsCashOpen(Boolean(cashRes.value.isOpen));
        setCurrentCashShift(cashRes.value.currentShift || null);
      }

      if (delivRes.status === 'fulfilled' && delivRes.value?.success) {
        const deliveries: any[] = delivRes.value.deliveries || delivRes.value.data || [];
        const active = deliveries.filter(
          (d) => !['delivered', 'entregado', 'cancelled', 'cancelado'].includes(String(d.status || '').toLowerCase())
        );
        setPendingDeliveriesCount(active.length);
      }
    } catch (err) {
      console.error('[OpticaCockpit] Error cargando datos:', err);
    }
  }, [clientId]);

  useEffect(() => {
    loadShiftStatus();
    loadCockpitData();
  }, [loadShiftStatus, loadCockpitData, refreshTick]);

  // --- Cargar detalles del paciente SOLO al hacer clic en él ---
  const loadPatientDetails = useCallback(
    async (patient: OpticaCustomer) => {
      setLoadingPatientDetails(true);
      setSelectedFormulaIdx(0);
      try {
        const searchTerm = patient.document_number || patient.name;
        const [fRes, cRes, lRes] = await Promise.allSettled([
          fetch(`/api/clients/${clientId}/formulas?customerId=${patient.id}`).then((r) => r.json()),
          fetch(`/api/clients/${clientId}/clinical-records?search=${encodeURIComponent(searchTerm)}`).then((r) =>
            r.json()
          ),
          fetch(`/api/clients/${clientId}/lab-jobs`).then((r) => r.json()),
        ]);

        if (fRes.status === 'fulfilled' && fRes.value?.success) {
          setPatientFormulas(fRes.value.formulas || []);
        } else {
          setPatientFormulas([]);
        }

        if (cRes.status === 'fulfilled' && cRes.value?.success) {
          const recs: ClinicalRecord[] = cRes.value.records || [];
          // Filtrar con precisión tolerante a tildes por documento o nombre completo
          const fullName = `${patient.name} ${patient.last_name || ''}`.trim();
          const matched = recs.filter(
            (r) =>
              (patient.document_number &&
                r.customer_document &&
                r.customer_document.replace(/\D/g, '') === patient.document_number.replace(/\D/g, '')) ||
              matchesFuzzyTokens(fullName, [r.customer_name])
          );
          setPatientClinicalRecords(matched.length > 0 ? matched : recs);
        } else {
          setPatientClinicalRecords([]);
        }

        if (lRes.status === 'fulfilled' && lRes.value?.success) {
          const jobs: any[] = lRes.value.jobs || lRes.value.lab_jobs || lRes.value.data || [];
          const fullName = `${patient.name} ${patient.last_name || ''}`.trim();
          setPatientLabJobs(
            jobs.filter(
              (j) =>
                j.customer_id === patient.id ||
                matchesFuzzyTokens(fullName, [j.customer_name, j.patient_name])
            )
          );
        } else {
          setPatientLabJobs([]);
        }
      } catch (err) {
        console.error('[OpticaCockpit] Error cargando detalle del paciente:', err);
      } finally {
        setLoadingPatientDetails(false);
      }
    },
    [clientId]
  );

  const handleSelectPatient = (patient: OpticaCustomer) => {
    setSelectedPatient(patient);
    setActiveProfileTab('formula');
    loadPatientDetails(patient);
  };

  // --- Resultados de búsqueda tolerante a tildes/puntuación (solo cuando el usuario escribe) ---
  const searchResults = useMemo(() => {
    if (!patientQuery.trim()) return [];
    return allCustomers
      .filter((c) =>
        matchesFuzzyTokens(patientQuery, [
          c.name,
          c.last_name,
          `${c.name} ${c.last_name || ''}`,
          c.document_number,
          c.phone,
          c.email,
        ])
      )
      .slice(0, 12);
  }, [allCustomers, patientQuery]);

  // Facturas del paciente seleccionado
  const patientInvoices = useMemo(() => {
    if (!selectedPatient) return [];
    const fullName = `${selectedPatient.name} ${selectedPatient.last_name || ''}`.trim();
    return allInvoices.filter((inv) => {
      if (inv.customer_id && inv.customer_id === selectedPatient.id) return true;
      if (
        selectedPatient.document_number &&
        inv.customer_document &&
        String(inv.customer_document).replace(/\D/g, '') === selectedPatient.document_number.replace(/\D/g, '')
      ) {
        return true;
      }
      return matchesFuzzyTokens(fullName, [inv.customer_name]);
    });
  }, [allInvoices, selectedPatient]);

  const patientPendingInvoices = useMemo(
    () =>
      patientInvoices.filter(
        (inv) => !['paid', 'pagada', 'annulled', 'anulada'].includes(String(inv.status || '').toLowerCase())
      ),
    [patientInvoices]
  );

  const patientPendingTotal = useMemo(
    () =>
      patientPendingInvoices.reduce(
        (s, i) => s + (parseFloat(String(i.balance_due ?? i.total_amount ?? 0)) || 0),
        0
      ),
    [patientPendingInvoices]
  );

  // Fórmula actual seleccionada (o fallback desde customer.lens_prescription)
  const activeFormula: OpticalFormula | null = useMemo(() => {
    if (patientFormulas.length > 0) {
      return patientFormulas[selectedFormulaIdx] || patientFormulas[0];
    }
    if (selectedPatient?.lens_prescription && selectedPatient.lens_prescription.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(selectedPatient.lens_prescription);
        return {
          id: 'crm-inline',
          customer_id: selectedPatient.id,
          od_sphere: parsed.od?.esf || null,
          od_cylinder: parsed.od?.cil || null,
          od_axis: parsed.od?.eje || null,
          od_addition: parsed.od?.adi || null,
          od_prism: parsed.od?.prism || null,
          od_av: parsed.od?.av || null,
          oi_sphere: parsed.oi?.esf || null,
          oi_cylinder: parsed.oi?.cil || null,
          oi_axis: parsed.oi?.eje || null,
          oi_addition: parsed.oi?.adi || null,
          oi_prism: parsed.oi?.prism || null,
          oi_av: parsed.oi?.av || null,
          dp_distance: parsed.dp || null,
          height: null,
          notes: null,
          created_at: new Date().toISOString(),
        };
      } catch {
        return null;
      }
    }
    return null;
  }, [patientFormulas, selectedFormulaIdx, selectedPatient]);

  const formulaAge = useMemo(() => getFormulaAgeBadge(activeFormula), [activeFormula]);

  // --- Impresión de Fórmula Óptica ---
  const handlePrintFormula = (formula: OpticalFormula | null) => {
    if (!selectedPatient || !formula) {
      alert('Este paciente aún no tiene una fórmula registrada para imprimir.');
      return;
    }
    const printWin = window.open('', '_blank', 'width=800,height=850');
    if (!printWin) return;

    const fullName = `${selectedPatient.name} ${selectedPatient.last_name || ''}`.trim();
    const meta = extractExternalExamMeta(formula.notes);
    const bizName = clientProfile?.company_name || clientProfile?.name || 'ÓPTICA & CENTRO VISUAL';
    const bizNit = clientProfile?.nit || clientProfile?.customTaxId || '';
    const bizAddress = clientProfile?.address || '';
    const bizPhone = clientProfile?.phone || clientProfile?.phoneNumber || '';
    const bizLogo = clientProfile?.logo_url || '';

    const displayDate = meta.isExternal
      ? meta.externalDate
        ? new Date(meta.externalDate).toLocaleDateString('es-CO')
        : 'No especificada (Fórmula externa)'
      : new Date(formula.created_at).toLocaleDateString('es-CO');

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Fórmula Óptica - ${fullName}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; padding: 30px; color: #161616; font-size: 13px; line-height: 1.5; background: #fff; }
            .header { text-align: center; border-bottom: 2px solid #161616; padding-bottom: 14px; margin-bottom: 20px; }
            .logo { max-height: 65px; margin-bottom: 6px; object-fit: contain; }
            .brand { font-size: 20px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; font-family: Georgia, serif; }
            .subbrand { font-size: 11px; color: #555; font-family: monospace; margin-top: 3px; }
            .title { font-size: 12px; font-weight: bold; text-transform: uppercase; margin-top: 10px; background: #161616; color: #F6F4EE; padding: 4px 14px; display: inline-block; font-family: monospace; letter-spacing: 1px; }
            .patient-box { background: #FAF8F5; border: 1px solid #E2DFD7; padding: 12px; margin-bottom: 18px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px; }
            .table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            .table th, .table td { border: 1px solid #161616; padding: 9px; text-align: center; font-size: 12px; font-family: monospace; }
            .table th { background: #FAF8F5; font-weight: 800; text-transform: uppercase; font-size: 10px; color: #555; }
            .dp-box { margin-top: 14px; padding: 10px; background: #FAF8F5; border: 1px solid #E2DFD7; font-family: monospace; display: flex; justify-content: space-between; font-size: 12px; }
            .obs-box { margin-top: 12px; padding: 10px; border: 1px solid #E2DFD7; font-size: 12px; }
            .footer { margin-top: 48px; text-align: center; }
            .sig-line { display: inline-block; border-top: 1px solid #161616; width: 280px; padding-top: 6px; font-weight: bold; text-align: center; font-size: 11px; font-family: monospace; }
          </style>
        </head>
        <body>
          <div class="header">
            ${bizLogo ? `<img src="${bizLogo}" class="logo" />` : ''}
            <div class="brand">${bizName}</div>
            <div class="subbrand">
              ${bizNit ? `NIT: ${bizNit} | ` : ''}${bizAddress ? `${bizAddress} | ` : ''}${bizPhone ? `Tel: ${bizPhone}` : ''}
            </div>
            <div class="title">${meta.isExternal ? 'REGISTRO DE FÓRMULA ÓPTICA EXTERNA' : 'FÓRMULA ÓPTICA DE LENTES'}</div>
          </div>

          <div class="patient-box">
            <div><strong>Paciente:</strong> ${fullName}</div>
            <div><strong>Documento:</strong> ${selectedPatient.document_type || 'CC'} ${selectedPatient.document_number || 'N/A'}</div>
            <div><strong>Teléfono:</strong> ${selectedPatient.phone || 'N/A'}</div>
            <div><strong>Fecha del Examen:</strong> ${displayDate}</div>
          </div>

          <table class="table">
            <thead>
              <tr>
                <th>OJO</th>
                <th>ESFERA (ESF)</th>
                <th>CILINDRO (CIL)</th>
                <th>EJE (°)</th>
                <th>ADICIÓN (ADD)</th>
                <th>AV</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>OD (Derecho)</strong></td>
                <td>${formula.od_sphere || '0.00'}</td>
                <td>${formula.od_cylinder || '0.00'}</td>
                <td>${formula.od_axis || '—'}</td>
                <td>${formula.od_addition || '—'}</td>
                <td>${formula.od_av || '20/20'}</td>
              </tr>
              <tr>
                <td><strong>OI (Izquierdo)</strong></td>
                <td>${formula.oi_sphere || '0.00'}</td>
                <td>${formula.oi_cylinder || '0.00'}</td>
                <td>${formula.oi_axis || '—'}</td>
                <td>${formula.oi_addition || '—'}</td>
                <td>${formula.oi_av || '20/20'}</td>
              </tr>
            </tbody>
          </table>

          <div class="dp-box">
            <span><strong>Distancia Pupilar (DP):</strong> ${formula.dp_distance || 'N/A'} mm</span>
            <span><strong>Altura de Montaje:</strong> ${formula.height || 'N/A'} mm</span>
          </div>

          ${meta.cleanNotes ? `<div class="obs-box"><strong>Observaciones / Lente recomendado:</strong> ${meta.cleanNotes}</div>` : ''}

          <div class="footer">
            ${
              meta.isExternal
                ? `<div style="font-size:11px; color:#555; font-family:monospace;">Documento transcrito de fórmula externa suministrada por el paciente para fabricación de lentes.</div>`
                : `<div class="sig-line">Optómetra Especialista Tratante<br><span style="font-size:10px; font-weight:normal; color:#666;">Firma y Tarjeta Profesional (T.P.)</span></div>`
            }
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  // --- Impresión de Historia Clínica ---
  const handlePrintClinicalRecord = (record?: ClinicalRecord) => {
    const target = record || patientClinicalRecords[0];
    if (!target) {
      alert('Este paciente no tiene una historia clínica registrada aún.');
      setActiveProfileTab('historia');
      return;
    }
    const printWin = window.open('', '_blank', 'width=800,height=900');
    if (!printWin) return;

    const bizName = clientProfile?.company_name || clientProfile?.name || 'ÓPTICA & CENTRO VISUAL';
    const bizNit = clientProfile?.nit || clientProfile?.customTaxId || '';
    const bizAddress = clientProfile?.address || '';
    const bizPhone = clientProfile?.phone || clientProfile?.phoneNumber || '';
    const bizLogo = clientProfile?.logo_url || '';

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Historia Clínica Optométrica - ${target.customer_name}</title>
          <style>
            body { font-family: 'Helvetica Neue', Arial, sans-serif; padding: 30px; color: #161616; font-size: 12px; line-height: 1.5; }
            .header { text-align: center; border-bottom: 2px solid #161616; padding-bottom: 12px; margin-bottom: 15px; }
            .logo { max-height: 60px; margin-bottom: 6px; object-fit: contain; }
            .biz-name { font-size: 18px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; }
            .biz-details { font-size: 11px; color: #555; margin-top: 3px; font-family: monospace; }
            .title { font-size: 13px; font-weight: bold; text-transform: uppercase; background: #FAF8F5; padding: 6px; border: 1px solid #E2DFD7; margin-top: 10px; font-family: monospace; }
            .section-title { font-size: 11px; font-weight: bold; background: #FAF8F5; padding: 5px 10px; border-left: 3px solid #161616; margin-top: 14px; margin-bottom: 8px; text-transform: uppercase; font-family: monospace; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-family: monospace; font-size: 11px; }
            .field { margin-bottom: 6px; font-family: monospace; }
            .table { width: 100%; border-collapse: collapse; margin-top: 8px; font-family: monospace; font-size: 11px; }
            .table th, .table td { border: 1px solid #161616; padding: 6px; text-align: center; }
            .table th { background: #FAF8F5; font-size: 10px; text-transform: uppercase; }
            .footer { margin-top: 40px; text-align: center; }
            .signature { display: inline-block; border-top: 1px solid #161616; width: 250px; padding-top: 5px; font-weight: bold; font-family: monospace; }
          </style>
        </head>
        <body>
          <div class="header">
            ${bizLogo ? `<img src="${bizLogo}" class="logo" />` : ''}
            <div class="biz-name">${bizName}</div>
            <div class="biz-details">${bizNit ? `NIT: ${bizNit} | ` : ''}${bizAddress ? `${bizAddress} | ` : ''}${bizPhone ? `Tel: ${bizPhone}` : ''}</div>
            <div class="title">HISTORIA CLÍNICA OPTOMÉTRICA</div>
            <div style="font-size:11px; color:#666; margin-top:4px; font-family:monospace;">Fecha: ${new Date(target.created_at).toLocaleDateString('es-CO')}</div>
          </div>

          <div class="section-title">1. Datos del Paciente</div>
          <div class="grid">
            <div class="field"><strong>Paciente:</strong> ${target.customer_name}</div>
            <div class="field"><strong>Cédula:</strong> ${target.customer_document || selectedPatient?.document_number || 'N/A'}</div>
            <div class="field"><strong>Teléfono:</strong> ${target.customer_phone || selectedPatient?.phone || 'N/A'}</div>
            <div class="field"><strong>Profesional:</strong> ${target.optometrist_name || 'No especificado'}</div>
          </div>

          <div class="section-title">2. Anamnesis y Antecedentes</div>
          <div class="field"><strong>Motivo de Consulta:</strong> ${target.consultation_reason || 'Control visual'}</div>
          <div class="grid">
            <div class="field"><strong>Antecedentes Médicos:</strong> ${target.medical_antecedents || 'Ninguno reportado'}</div>
            <div class="field"><strong>Antecedentes Oculares:</strong> ${target.ocular_antecedents || 'Ninguno reportado'}</div>
          </div>

          <div class="section-title">3. Examen Clínico Ocular</div>
          <table class="table">
            <thead>
              <tr><th>Ojo</th><th>Agudeza Visual (AV)</th><th>Refracción</th><th>Tonometría (PIO)</th></tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>OD (Derecho)</strong></td>
                <td>${target.visual_acuity_od || '20/20'}</td>
                <td>${target.refraction_od || 'Plano'}</td>
                <td>${target.tonometry_od || '—'}</td>
              </tr>
              <tr>
                <td><strong>OI (Izquierdo)</strong></td>
                <td>${target.visual_acuity_oi || '20/20'}</td>
                <td>${target.refraction_oi || 'Plano'}</td>
                <td>${target.tonometry_oi || '—'}</td>
              </tr>
            </tbody>
          </table>

          ${target.ophthalmoscopy_notes ? `<div class="field" style="margin-top:8px;"><strong>Oftalmoscopía / Biomicroscopía:</strong> ${target.ophthalmoscopy_notes}</div>` : ''}

          <div class="section-title">4. Diagnóstico y Plan de Manejo</div>
          <div class="field"><strong>Diagnóstico:</strong> ${target.diagnosis || '—'}</div>
          <div class="field"><strong>Conducta / Plan:</strong> ${target.treatment_plan || '—'}</div>

          <div class="footer">
            <div class="signature">${target.optometrist_name || 'Optómetra Tratante'}<br><span style="font-size:10px; font-weight:normal; color:#666;">Firma y Registro Profesional</span></div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  // --- Crear paciente rápido ---
  const handleCreatePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPatientForm.name.trim()) return;
    setSavingNewPatient(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/crm-customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...newPatientForm,
          customer_type: 'persona',
        }),
      });
      const json = await res.json();
      if (json.success) {
        const created: OpticaCustomer = json.customer || json.data;
        setIsNewPatientModalOpen(false);
        setNewPatientForm({ name: '', last_name: '', document_type: 'CC', document_number: '', phone: '', email: '' });
        await loadCockpitData();
        if (created?.id) {
          handleSelectPatient(created);
        }
      } else {
        alert(json.error || 'No se pudo crear el paciente.');
      }
    } catch {
      alert('Error de conexión al crear el paciente.');
    } finally {
      setSavingNewPatient(false);
    }
  };

  // --- Guardar nueva fórmula (append-only, soporta externa + fecha opcional) ---
  const handleSaveNewFormula = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient) return;
    setSavingFormula(true);
    try {
      const metaTags: string[] = [];
      if (formulaForm.isExternal) metaTags.push('[Fórmula Externa]');
      if (formulaForm.isExternal && formulaForm.externalExamDate) {
        metaTags.push(`[Fecha Examen: ${formulaForm.externalExamDate}]`);
      }
      const composedNotes = [...metaTags, formulaForm.notes.trim()].filter(Boolean).join(' ');

      const res = await fetch(`/api/clients/${clientId}/formulas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          customerId: selectedPatient.id,
          odSphere: formulaForm.odSphere,
          odCylinder: formulaForm.odCylinder,
          odAxis: formulaForm.odAxis,
          odAddition: formulaForm.odAddition,
          oiSphere: formulaForm.oiSphere,
          oiCylinder: formulaForm.oiCylinder,
          oiAxis: formulaForm.oiAxis,
          oiAddition: formulaForm.oiAddition,
          dpDistance: formulaForm.dpDistance,
          height: formulaForm.height,
          notes: composedNotes,
        }),
      });
      const json = await res.json();
      if (json.success) {
        // Sincronizar lens_prescription vigente en CRM sin borrar el historial previo
        const currentPrescription = JSON.stringify({
          od: {
            esf: formulaForm.odSphere,
            cil: formulaForm.odCylinder,
            eje: formulaForm.odAxis,
            adi: formulaForm.odAddition,
          },
          oi: {
            esf: formulaForm.oiSphere,
            cil: formulaForm.oiCylinder,
            eje: formulaForm.oiAxis,
            adi: formulaForm.oiAddition,
          },
          dp: formulaForm.dpDistance,
        });
        await fetch(`/api/clients/${clientId}/crm-customers/${selectedPatient.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            name: selectedPatient.name,
            last_name: selectedPatient.last_name || '',
            document_type: selectedPatient.document_type || 'CC',
            document_number: selectedPatient.document_number || '',
            phone: selectedPatient.phone || '',
            email: selectedPatient.email || null,
            address: selectedPatient.address || null,
            customer_type: selectedPatient.customer_type || 'persona',
            lens_prescription: currentPrescription,
          }),
        }).catch(() => {});

        setIsNewFormulaModalOpen(false);
        setFormulaForm({
          isExternal: false,
          externalExamDate: '',
          odSphere: '',
          odCylinder: '',
          odAxis: '',
          odAddition: '',
          oiSphere: '',
          oiCylinder: '',
          oiAxis: '',
          oiAddition: '',
          dpDistance: '',
          height: '',
          notes: '',
        });
        await loadPatientDetails(selectedPatient);
      } else {
        alert(json.error || 'No se pudo guardar la fórmula.');
      }
    } catch {
      alert('Error de conexión al guardar la fórmula.');
    } finally {
      setSavingFormula(false);
    }
  };

  // --- Apertura / Cierre rápido de Caja ---
  const handleQuickOpenCash = async (e: React.FormEvent) => {
    e.preventDefault();
    setCashActionLoading(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/cash-shifts/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          openedByName: activeUserName,
          initialCash: parseFloat(openCashBase) || 0,
          notes: 'Apertura desde Cockpit Óptica 360°',
          pcTimestamp: new Date().toISOString(),
        }),
      });
      const json = await res.json();
      if (json.success) {
        setIsOpenCashModal(false);
        setRefreshTick((t) => t + 1);
      } else {
        alert(json.error || 'Error al abrir caja.');
      }
    } catch {
      alert('Error de conexión al abrir caja.');
    } finally {
      setCashActionLoading(false);
    }
  };

  const handleQuickCloseCash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (closeCashReported === '') return;
    setCashActionLoading(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/cash-shifts/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          closedByName: activeUserName,
          reportedCashInDrawer: parseFloat(closeCashReported) || 0,
          notes: closeCashNotes || 'Cierre desde Cockpit Óptica 360°',
          pcTimestamp: new Date().toISOString(),
        }),
      });
      const json = await res.json();
      if (json.success) {
        setIsCloseCashModal(false);
        setCloseCashReported('');
        setCloseCashNotes('');
        setRefreshTick((t) => t + 1);
      } else {
        alert(json.error || 'Error al cerrar caja.');
      }
    } catch {
      alert('Error de conexión al cerrar caja.');
    } finally {
      setCashActionLoading(false);
    }
  };

  // Cálculos de Arqueo en vivo
  const cashBase = Number(currentCashShift?.initial_cash || 0);
  const cashIncomes = Number(currentCashShift?.cash_sales_total ?? currentCashShift?.cash_incomes ?? 0);
  const cashExpenses = Number(currentCashShift?.cash_expenses || 0);
  const cashExpected =
    currentCashShift?.expected_cash != null
      ? Number(currentCashShift.expected_cash)
      : cashBase + cashIncomes - cashExpenses;

  const cleanWaPhone = (phone?: string) => {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return '';
    return digits.startsWith('57') ? digits : `57${digits}`;
  };

  return (
    <div className="space-y-4 text-[#161616] font-sans antialiased">
      {/* 1. BARRA SUPERIOR DE TURNO ACTIVO (Arriba de las tarjetas de resumen) */}
      <div className="bg-white border border-[#161616] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                shiftStatus === 'working'
                  ? 'bg-[#137333] animate-pulse'
                  : shiftStatus === 'lunch'
                  ? 'bg-[#D97706]'
                  : 'bg-[#76746E]'
              }`}
            />
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#161616]">
              {shiftStatus === 'working'
                ? 'MI TURNO ACTIVO:'
                : shiftStatus === 'lunch'
                ? 'EN ALMUERZO:'
                : shiftStatus === 'finished'
                ? 'TURNO FINALIZADO:'
                : 'TURNO SIN INICIAR:'}
            </span>
            <span className="font-mono text-base font-bold text-[#161616] tracking-wider">
              {shiftTimer}
            </span>
          </div>
          <span className="text-xs text-[#76746E] border-l border-[#E2DFD7] pl-3">
            {activeUserName}
            {shiftClockInLabel ? ` • Entrada ${shiftClockInLabel}` : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {employeeId && shiftStatus === 'no_started' && (
            <button
              type="button"
              disabled={shiftBusy}
              onClick={() => handleShiftAction('clock-in')}
              className="px-3 py-1.5 bg-[#137333] hover:bg-[#0f5c28] text-white font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              ▶ Iniciar Turno
            </button>
          )}
          {employeeId && (shiftStatus === 'working' || shiftStatus === 'lunch') && (
            <>
              <button
                type="button"
                disabled={shiftBusy}
                onClick={() => handleShiftAction(shiftStatus === 'working' ? 'lunch-start' : 'lunch-end')}
                className="px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#EFECE4] border border-[#E2DFD7] text-[#161616] font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                {shiftStatus === 'working' ? '🍽 Almuerzo' : '▶ Reanudar'}
              </button>
              <button
                type="button"
                disabled={shiftBusy}
                onClick={() => handleShiftAction('clock-out')}
                className="px-3 py-1.5 bg-white hover:bg-[#FEF2F0] border border-[#D9381E] text-[#D9381E] font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                ⏹ Cerrar Turno
              </button>
            </>
          )}
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('facturacion')}
              className="px-3.5 py-1.5 bg-[#D9381E] hover:bg-[#B82D16] text-white font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer"
            >
              + Nueva Factura
            </button>
          )}
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            title="Sincronizar datos"
            className="px-2.5 py-1.5 bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] font-mono text-[11px] font-bold uppercase cursor-pointer"
          >
            ↻
          </button>
        </div>
      </div>

      {/* 2. FRANJA DE 4 TARJETAS KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {/* Ventas Hoy */}
        <div className="bg-white border border-[#E2DFD7] p-3.5 shadow-2xs">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#76746E] block">
            Ventas Hoy
          </span>
          <div className="font-mono text-2xl font-bold text-[#161616] mt-1">{fmtCOP(salesTodayTotal)}</div>
          <div className="text-[11px] text-[#76746E] mt-1 font-mono">
            {salesTodayCount} {salesTodayCount === 1 ? 'factura emitida' : 'facturas emitidas'}
          </div>
        </div>

        {/* Stock Total Tienda (con toggle discreto Admin para valor en dinero) */}
        <div className="bg-white border border-[#E2DFD7] p-3.5 shadow-2xs">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#76746E] block">
            Stock Total Tienda
          </span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono text-2xl font-bold text-[#161616]">
              {stockTotalUnits.toLocaleString('es-CO')} uds
            </span>
            <span className="font-mono text-xs text-[#76746E]">({stockTotalRefs} ref)</span>
          </div>
          <div className="flex items-center justify-between gap-2 mt-1">
            <span className="text-[11px] font-mono font-bold text-[#D9381E]">
              {stockLowCount} stock bajo
            </span>
            {isAdminUser && (
              <button
                type="button"
                onClick={() => setShowStockValue((v) => !v)}
                className="text-[10px] font-mono text-[#76746E] hover:text-[#161616] underline cursor-pointer bg-transparent border-0 p-0"
              >
                {showStockValue ? `💰 ${fmtCOP(stockTotalValue)}` : '👁 Ver valor (Admin)'}
              </button>
            )}
          </div>
        </div>

        {/* Cartera Pendiente */}
        <div className="bg-white border border-[#E2DFD7] p-3.5 shadow-2xs">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#76746E] block">
            Cartera Pendiente
          </span>
          <div className="font-mono text-2xl font-bold text-[#D9381E] mt-1">{fmtCOP(carteraTotal)}</div>
          <div className="text-[11px] text-[#76746E] mt-1 font-mono">
            {carteraCount} {carteraCount === 1 ? 'cuenta activa' : 'cuentas activas'}
          </div>
        </div>

        {/* Domicilios Hoy */}
        <div className="bg-white border border-[#E2DFD7] p-3.5 shadow-2xs">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#76746E] block">
            Domicilios Pendientes
          </span>
          <div className="font-mono text-2xl font-bold text-[#161616] mt-1">
            {pendingDeliveriesCount} {pendingDeliveriesCount === 1 ? 'pendiente' : 'pendientes'}
          </div>
          <div className="text-[11px] text-[#76746E] mt-1 font-mono">
            Despachos activos en ruta
          </div>
        </div>
      </div>

      {/* 3. COCKPIT 3 COLUMNAS: Izquierda Buscador | Centro Ficha + Arqueo | Derecha Cartera + Domicilios */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* COLUMNA IZQUIERDA (3/12): BUSCADOR PURO DE PACIENTES (SIN LISTA PRECARGADA) */}
        <div className="lg:col-span-3 bg-white border border-[#E2DFD7] p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D9381E] block">
                DIRECTORIO PACIENTES
              </span>
              <h3 className="font-serif text-base font-bold text-[#161616]">Buscar Cliente</h3>
            </div>
            <button
              type="button"
              onClick={() => setIsNewPatientModalOpen(true)}
              className="px-2.5 py-1 bg-[#161616] hover:bg-[#333] text-[#F6F4EE] text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer"
            >
              + Nuevo
            </button>
          </div>

          <div className="relative">
            <input
              type="text"
              value={patientQuery}
              onChange={(e) => {
                const val = e.target.value;
                setPatientQuery(val);
                if (!val.trim()) {
                  setSelectedPatient(null);
                  setPatientFormulas([]);
                  setPatientClinicalRecords([]);
                  setPatientLabJobs([]);
                }
              }}
              placeholder="Nombre, cédula o WhatsApp..."
              className="w-full bg-[#FAF8F5] border border-[#E2DFD7] focus:border-[#161616] px-3 py-2 text-xs font-mono text-[#161616] outline-none"
            />
            {patientQuery && (
              <button
                type="button"
                onClick={() => {
                  setPatientQuery('');
                  setSelectedPatient(null);
                  setPatientFormulas([]);
                  setPatientClinicalRecords([]);
                  setPatientLabJobs([]);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#76746E] hover:text-[#161616] text-xs font-mono cursor-pointer bg-transparent border-0"
              >
                ✕
              </button>
            )}
          </div>

          {/* Sin lista visible por defecto: solo muestra resultados al escribir */}
          {!patientQuery.trim() ? (
            <div className="py-8 px-3 text-center border border-dashed border-[#E2DFD7] bg-[#FAF8F5]/60">
              <p className="text-xs font-medium text-[#161616]">Busca un paciente específico</p>
              <p className="text-[11px] text-[#76746E] mt-1 leading-relaxed">
                Escribe nombre (sin importar tildes), cédula o teléfono. Al hacer clic se abrirá su ficha completa.
              </p>
            </div>
          ) : searchResults.length === 0 ? (
            <div className="py-6 px-3 text-center border border-[#E2DFD7] bg-[#FAF8F5]">
              <p className="text-xs font-mono text-[#76746E]">
                Sin resultados para &ldquo;{patientQuery}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setNewPatientForm((f) => ({ ...f, name: patientQuery.trim() }));
                  setIsNewPatientModalOpen(true);
                }}
                className="mt-2 px-2.5 py-1 bg-[#161616] text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
              >
                + Registrar como nuevo
              </button>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-0.5">
              {searchResults.map((c) => {
                const isSelected = selectedPatient?.id === c.id;
                const fullName = `${c.name} ${c.last_name || ''}`.trim();
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectPatient(c)}
                    className={`w-full text-left p-2.5 border transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#FAF8F5] border-[#161616] border-l-4 border-l-[#D9381E]'
                        : 'bg-white border-[#E2DFD7] hover:border-[#161616]'
                    }`}
                  >
                    <p className="font-semibold text-xs text-[#161616] truncate">{fullName}</p>
                    <p className="text-[10px] font-mono text-[#76746E] mt-0.5 truncate">
                      {c.document_type || 'CC'} {c.document_number || '—'}
                      {c.phone ? ` • ${c.phone}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* COLUMNA CENTRAL (6/12): FICHA OPERATIVA DEL PACIENTE + ARQUEO DE CAJA */}
        <div className="lg:col-span-6 space-y-4">
          {/* FICHA DEL PACIENTE (SOLO SE MUESTRA AL HACER CLIC EN UN CLIENTE) */}
          <div className="bg-white border border-[#E2DFD7] p-4 shadow-xs">
            {!selectedPatient ? (
              <div className="py-10 px-4 text-center space-y-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D9381E]">
                  FICHA OPERATIVA DEL PACIENTE
                </span>
                <h3 className="font-serif text-xl text-[#161616]">Ningún paciente seleccionado</h3>
                <p className="text-xs text-[#76746E] max-w-md mx-auto">
                  Usa el buscador de la izquierda y haz clic sobre un paciente para consultar su fórmula óptica, historia clínica imprimible, laboratorio o registrar un abono.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Encabezado del Paciente */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2DFD7] pb-3">
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D9381E] block">
                      FICHA OPERATIVA DEL PACIENTE
                    </span>
                    <h3 className="font-serif text-xl font-bold text-[#161616] truncate">
                      {`${selectedPatient.name} ${selectedPatient.last_name || ''}`.trim()}
                    </h3>
                    <p className="text-[11px] font-mono text-[#76746E] mt-0.5">
                      {selectedPatient.document_type || 'CC'} {selectedPatient.document_number || 'N/A'}
                      {selectedPatient.phone ? ` • ${selectedPatient.phone}` : ''}
                      {selectedPatient.email ? ` • ${selectedPatient.email}` : ''}
                    </p>
                    {patientPendingTotal > 0 && (
                      <span className="inline-block mt-1.5 px-2 py-0.5 bg-[#FEF2F0] border border-[#D9381E]/30 text-[#D9381E] font-mono text-[10px] font-bold">
                        Saldo pendiente: {fmtCOP(patientPendingTotal)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {patientPendingInvoices.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPaymentModalInvoice(patientPendingInvoices[0])}
                        className="px-3 py-1.5 bg-[#D9381E] hover:bg-[#B82D16] text-white text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer"
                      >
                        💵 Pagar / Abonar
                      </button>
                    )}
                    {onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('facturacion')}
                        className="px-3 py-1.5 bg-[#161616] hover:bg-[#333] text-[#F6F4EE] text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer"
                      >
                        + Facturar
                      </button>
                    )}
                    {selectedPatient.phone && (
                      <a
                        href={`https://wa.me/${cleanWaPhone(selectedPatient.phone)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1.5 bg-[#137333] hover:bg-[#0f5c28] text-white text-[10px] font-mono font-bold uppercase tracking-wider no-underline"
                      >
                        WhatsApp
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPatient(null);
                        setPatientQuery('');
                        setPatientFormulas([]);
                        setPatientClinicalRecords([]);
                        setPatientLabJobs([]);
                      }}
                      title="Cerrar ficha"
                      className="px-2 py-1.5 bg-[#FAF8F5] hover:bg-[#EFECE4] border border-[#E2DFD7] text-[#76746E] hover:text-[#161616] text-[10px] font-mono font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Sub-pestañas de la Ficha */}
                <div className="flex items-center gap-4 border-b border-[#E2DFD7] text-[11px] font-mono font-bold uppercase">
                  <button
                    type="button"
                    onClick={() => setActiveProfileTab('formula')}
                    className={`pb-2 border-b-2 transition cursor-pointer bg-transparent ${
                      activeProfileTab === 'formula'
                        ? 'border-[#D9381E] text-[#D9381E]'
                        : 'border-transparent text-[#76746E] hover:text-[#161616]'
                    }`}
                  >
                    Fórmula Óptica ({patientFormulas.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveProfileTab('historia')}
                    className={`pb-2 border-b-2 transition cursor-pointer bg-transparent ${
                      activeProfileTab === 'historia'
                        ? 'border-[#D9381E] text-[#D9381E]'
                        : 'border-transparent text-[#76746E] hover:text-[#161616]'
                    }`}
                  >
                    Historia Clínica ({patientClinicalRecords.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveProfileTab('pagos')}
                    className={`pb-2 border-b-2 transition cursor-pointer bg-transparent ${
                      activeProfileTab === 'pagos'
                        ? 'border-[#D9381E] text-[#D9381E]'
                        : 'border-transparent text-[#76746E] hover:text-[#161616]'
                    }`}
                  >
                    Pagos & Lab ({patientInvoices.length + patientLabJobs.length})
                  </button>
                </div>

                {loadingPatientDetails ? (
                  <p className="text-xs font-mono text-[#76746E] py-6 text-center">
                    Cargando información clínica y comercial...
                  </p>
                ) : activeProfileTab === 'formula' ? (
                  <div className="space-y-3">
                    {activeFormula ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-[#76746E]">
                              Fecha examen: <strong className="text-[#161616]">{formulaAge.displayDate}</strong>
                            </span>
                            {patientFormulas.length > 1 && (
                              <select
                                value={selectedFormulaIdx}
                                onChange={(e) => setSelectedFormulaIdx(Number(e.target.value))}
                                className="bg-[#FAF8F5] border border-[#E2DFD7] text-[10px] font-mono px-1.5 py-0.5 text-[#161616]"
                              >
                                {patientFormulas.map((f, idx) => (
                                  <option key={f.id} value={idx}>
                                    #{patientFormulas.length - idx} —{' '}
                                    {new Date(f.created_at).toLocaleDateString('es-CO')}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <span
                            className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                              formulaAge.tone === 'amber'
                                ? 'bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/40'
                                : formulaAge.tone === 'green'
                                ? 'bg-[#ECFDF5] text-[#137333] border border-[#137333]/30'
                                : 'bg-[#FAF8F5] text-[#76746E] border border-[#E2DFD7]'
                            }`}
                          >
                            {formulaAge.label}
                          </span>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-center font-mono text-xs">
                            <thead>
                              <tr className="bg-[#FAF8F5] text-[10px] text-[#76746E] uppercase">
                                <th className="border border-[#E2DFD7] py-1.5 px-2">Ojo</th>
                                <th className="border border-[#E2DFD7] py-1.5 px-2">Esfera</th>
                                <th className="border border-[#E2DFD7] py-1.5 px-2">Cilindro</th>
                                <th className="border border-[#E2DFD7] py-1.5 px-2">Eje</th>
                                <th className="border border-[#E2DFD7] py-1.5 px-2">ADD</th>
                                <th className="border border-[#E2DFD7] py-1.5 px-2">DP</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr>
                                <td className="border border-[#E2DFD7] py-2 font-bold">OD (Der)</td>
                                <td className="border border-[#E2DFD7] py-2">{activeFormula.od_sphere || '0.00'}</td>
                                <td className="border border-[#E2DFD7] py-2">{activeFormula.od_cylinder || '0.00'}</td>
                                <td className="border border-[#E2DFD7] py-2">{activeFormula.od_axis || '—'}</td>
                                <td className="border border-[#E2DFD7] py-2">{activeFormula.od_addition || '—'}</td>
                                <td className="border border-[#E2DFD7] py-2" rowSpan={2}>
                                  {activeFormula.dp_distance ? `${activeFormula.dp_distance} mm` : '—'}
                                </td>
                              </tr>
                              <tr>
                                <td className="border border-[#E2DFD7] py-2 font-bold text-[#D9381E]">OI (Izq)</td>
                                <td className="border border-[#E2DFD7] py-2">{activeFormula.oi_sphere || '0.00'}</td>
                                <td className="border border-[#E2DFD7] py-2">{activeFormula.oi_cylinder || '0.00'}</td>
                                <td className="border border-[#E2DFD7] py-2">{activeFormula.oi_axis || '—'}</td>
                                <td className="border border-[#E2DFD7] py-2">{activeFormula.oi_addition || '—'}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        {extractExternalExamMeta(activeFormula.notes).cleanNotes && (
                          <div className="bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-2 text-xs text-[#161616]">
                            <strong className="font-mono text-[10px] uppercase text-[#76746E] mr-1.5">
                              Observaciones:
                            </strong>
                            {extractExternalExamMeta(activeFormula.notes).cleanNotes}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="py-5 text-center border border-dashed border-[#E2DFD7] bg-[#FAF8F5]/50 text-xs text-[#76746E]">
                        Este paciente todavía no tiene una fórmula óptica registrada.
                      </div>
                    )}

                    {/* Botones protagonistas de impresión y carga */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handlePrintFormula(activeFormula)}
                        disabled={!activeFormula}
                        className="px-3.5 py-2 bg-[#D9381E] hover:bg-[#B82D16] disabled:opacity-40 text-white text-[11px] font-mono font-bold uppercase tracking-wider cursor-pointer"
                      >
                        🖨 Imprimir Fórmula Óptica
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintClinicalRecord()}
                        className="px-3.5 py-2 bg-[#161616] hover:bg-[#333] text-[#F6F4EE] text-[11px] font-mono font-bold uppercase tracking-wider cursor-pointer"
                      >
                        🖨 Imprimir Historia Clínica
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsNewFormulaModalOpen(true)}
                        className="px-3 py-2 bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] hover:border-[#161616] text-[#161616] text-[11px] font-mono font-bold uppercase tracking-wider cursor-pointer"
                      >
                        + Cargar Nueva Fórmula
                      </button>
                    </div>
                  </div>
                ) : activeProfileTab === 'historia' ? (
                  <div className="space-y-2.5">
                    {patientClinicalRecords.length === 0 ? (
                      <div className="py-6 text-center border border-dashed border-[#E2DFD7] bg-[#FAF8F5]/50 space-y-2">
                        <p className="text-xs text-[#76746E]">
                          No se encontraron historias clínicas para este paciente.
                        </p>
                        {onNavigateTab && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab('formulas')}
                            className="px-3 py-1.5 bg-[#161616] text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
                          >
                            Ir a Módulo Clínico Completo →
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E2DFD7] max-h-60 overflow-y-auto">
                        {patientClinicalRecords.map((rec) => (
                          <div key={rec.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <p className="font-semibold text-[#161616] truncate">
                                {rec.diagnosis || rec.consultation_reason || 'Consulta Optométrica'}
                              </p>
                              <p className="text-[10px] font-mono text-[#76746E]">
                                {new Date(rec.created_at).toLocaleDateString('es-CO')}
                                {rec.optometrist_name ? ` • ${rec.optometrist_name}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handlePrintClinicalRecord(rec)}
                              className="px-2.5 py-1 bg-[#161616] hover:bg-[#333] text-white text-[10px] font-mono font-bold uppercase cursor-pointer shrink-0"
                            >
                              🖨 Imprimir
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 max-h-60 overflow-y-auto">
                    {patientInvoices.length === 0 && patientLabJobs.length === 0 ? (
                      <p className="text-xs font-mono text-[#76746E] py-4 text-center">
                        Sin facturas ni órdenes de laboratorio registradas.
                      </p>
                    ) : (
                      <>
                        {patientInvoices.slice(0, 6).map((inv) => {
                          const isPending = !['paid', 'pagada', 'annulled', 'anulada'].includes(
                            String(inv.status || '').toLowerCase()
                          );
                          const bal = parseFloat(String(inv.balance_due ?? inv.total_amount ?? 0)) || 0;
                          return (
                            <div
                              key={inv.id}
                              className="flex items-center justify-between gap-2 py-2 border-b border-[#E2DFD7] text-xs"
                            >
                              <div>
                                <p className="font-mono font-bold text-[#161616]">
                                  Factura #{inv.invoice_number}
                                </p>
                                <p className="text-[10px] font-mono text-[#76746E]">
                                  Total: {fmtCOP(Number(inv.total_amount || 0))} •{' '}
                                  {isPending ? (
                                    <span className="text-[#D9381E] font-bold">Saldo: {fmtCOP(bal)}</span>
                                  ) : (
                                    <span className="text-[#137333] font-bold">Pagada</span>
                                  )}
                                </p>
                              </div>
                              {isPending && (
                                <button
                                  type="button"
                                  onClick={() => setPaymentModalInvoice(inv)}
                                  className="px-2.5 py-1 bg-[#D9381E] text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
                                >
                                  💵 Abonar
                                </button>
                              )}
                            </div>
                          );
                        })}
                        {patientLabJobs.slice(0, 4).map((job) => (
                          <div
                            key={job.id}
                            className="flex items-center justify-between gap-2 py-2 border-b border-[#E2DFD7] text-xs"
                          >
                            <div>
                              <p className="font-semibold text-[#161616]">
                                Laboratorio: {job.lens_type || job.description || `#${job.id}`}
                              </p>
                              <p className="text-[10px] font-mono text-[#76746E]">
                                Estado: <strong>{job.status || 'En proceso'}</strong>
                              </p>
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ARQUEO DE CAJA DEL TURNO (Reemplaza Buscador de Inventario) */}
          <div className="bg-white border border-[#E2DFD7] p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D9381E] block">
                  CONTROL DE EFECTIVO EN TIEMPO REAL
                </span>
                <h4 className="font-serif text-base font-bold text-[#161616]">Arqueo de Caja del Turno</h4>
              </div>
              <span
                className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase ${
                  isCashOpen
                    ? 'bg-[#ECFDF5] text-[#137333] border border-[#137333]/30'
                    : 'bg-[#FAF8F5] text-[#76746E] border border-[#E2DFD7]'
                }`}
              >
                {isCashOpen ? '● Caja Abierta' : '○ Caja Cerrada'}
              </span>
            </div>

            {isCashOpen ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-2.5">
                    <span className="font-mono text-[9px] uppercase text-[#76746E] block">Base Inicial</span>
                    <span className="font-mono text-sm font-bold text-[#161616]">{fmtCOP(cashBase)}</span>
                  </div>
                  <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-2.5">
                    <span className="font-mono text-[9px] uppercase text-[#76746E] block">Ingresos Efec.</span>
                    <span className="font-mono text-sm font-bold text-[#137333]">+{fmtCOP(cashIncomes)}</span>
                  </div>
                  <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-2.5">
                    <span className="font-mono text-[9px] uppercase text-[#76746E] block">Gastos Efec.</span>
                    <span className="font-mono text-sm font-bold text-[#D9381E]">-{fmtCOP(cashExpenses)}</span>
                  </div>
                  <div className="bg-[#161616] text-[#F6F4EE] p-2.5">
                    <span className="font-mono text-[9px] uppercase text-[#C7C5BF] block">Esperado Cajón</span>
                    <span className="font-mono text-sm font-bold">{fmtCOP(cashExpected)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('registro_gastos')}
                      className="px-3 py-1.5 bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer"
                    >
                      − Registrar Gasto Rápido
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsCloseCashModal(true)}
                    className="px-3.5 py-1.5 bg-[#161616] hover:bg-[#333] text-[#F6F4EE] text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer"
                  >
                    🔒 Arquear / Cerrar Caja
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 py-2">
                <p className="text-xs text-[#76746E]">
                  No hay una caja abierta actualmente para esta sede. Abre caja para controlar el efectivo del turno.
                </p>
                <button
                  type="button"
                  onClick={() => setIsOpenCashModal(true)}
                  className="px-3.5 py-2 bg-[#161616] hover:bg-[#333] text-[#F6F4EE] text-[11px] font-mono font-bold uppercase tracking-wider cursor-pointer"
                >
                  ▶ Abrir Caja del Día
                </button>
              </div>
            )}
          </div>
        </div>

        {/* COLUMNA DERECHA (3/12): CARTERA PENDIENTE + DOMICILIOS PENDIENTES */}
        <div className="lg:col-span-3 space-y-4">
          <QuickCarteraWidget
            key={`cartera-${refreshTick}`}
            clientId={clientId}
            limit={5}
            onPaymentCompleted={() => setRefreshTick((t) => t + 1)}
            onOpenFullModule={onNavigateTab ? () => onNavigateTab('cartera') : undefined}
          />

          <TodayDeliveriesWidget
            key={`domicilios-${refreshTick}`}
            clientId={clientId}
            limit={5}
            onOpenFullModule={onNavigateTab ? () => onNavigateTab('domicilios') : undefined}
          />
        </div>
      </div>

      {/* MODAL: ABONO / PAGO DESDE LA FICHA DEL PACIENTE */}
      {paymentModalInvoice && (
        <ProcessInstallmentPaymentModal
          isOpen={true}
          onClose={() => setPaymentModalInvoice(null)}
          clientId={clientId}
          invoice={paymentModalInvoice}
          onSuccess={() => {
            setPaymentModalInvoice(null);
            setRefreshTick((t) => t + 1);
            if (selectedPatient) loadPatientDetails(selectedPatient);
          }}
        />
      )}

      {/* MODAL: CREAR PACIENTE RÁPIDO */}
      {isNewPatientModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePatient}
            className="bg-white border border-[#161616] w-full max-w-md p-5 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
              <h4 className="font-serif text-lg font-bold">Nuevo Paciente</h4>
              <button
                type="button"
                onClick={() => setIsNewPatientModalOpen(false)}
                className="text-xs font-mono text-[#76746E] hover:text-[#161616] cursor-pointer bg-transparent border-0"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Nombre *</label>
                <input
                  required
                  value={newPatientForm.name}
                  onChange={(e) => setNewPatientForm({ ...newPatientForm, name: e.target.value })}
                  className="w-full border border-[#E2DFD7] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Apellidos</label>
                <input
                  value={newPatientForm.last_name}
                  onChange={(e) => setNewPatientForm({ ...newPatientForm, last_name: e.target.value })}
                  className="w-full border border-[#E2DFD7] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Cédula / Doc</label>
                <input
                  value={newPatientForm.document_number}
                  onChange={(e) => setNewPatientForm({ ...newPatientForm, document_number: e.target.value })}
                  className="w-full border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">WhatsApp / Tel</label>
                <input
                  value={newPatientForm.phone}
                  onChange={(e) => setNewPatientForm({ ...newPatientForm, phone: e.target.value })}
                  className="w-full border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Correo electrónico</label>
              <input
                type="email"
                value={newPatientForm.email}
                onChange={(e) => setNewPatientForm({ ...newPatientForm, email: e.target.value })}
                className="w-full border border-[#E2DFD7] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsNewPatientModalOpen(false)}
                className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E2DFD7] text-xs font-mono uppercase cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingNewPatient}
                className="px-4 py-1.5 bg-[#161616] text-white text-xs font-mono font-bold uppercase cursor-pointer disabled:opacity-50"
              >
                {savingNewPatient ? 'Guardando...' : 'Guardar Paciente'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CARGAR NUEVA FÓRMULA (Append-only + Soporte Fórmula Externa y Fecha Opcional) */}
      {isNewFormulaModalOpen && selectedPatient && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveNewFormula}
            className="bg-white border border-[#161616] w-full max-w-xl p-5 space-y-3 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
              <div>
                <h4 className="font-serif text-lg font-bold">Cargar Nueva Fórmula Óptica</h4>
                <p className="text-[11px] font-mono text-[#76746E]">
                  Paciente: {selectedPatient.name} {selectedPatient.last_name || ''} (Se suma al historial sin borrar fórmulas previas)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsNewFormulaModalOpen(false)}
                className="text-xs font-mono text-[#76746E] hover:text-[#161616] cursor-pointer bg-transparent border-0"
              >
                ✕
              </button>
            </div>

            {/* Opción Fórmula Externa + Fecha opcional del examen */}
            <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-3 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={formulaForm.isExternal}
                  onChange={(e) => setFormulaForm({ ...formulaForm, isExternal: e.target.checked })}
                />
                <span>Fórmula externa (traída de otro establecimiento)</span>
              </label>
              {formulaForm.isExternal && (
                <div className="flex items-center gap-2">
                  <label className="text-[10px] font-mono uppercase text-[#76746E]">
                    Fecha examen (opcional):
                  </label>
                  <input
                    type="date"
                    value={formulaForm.externalExamDate}
                    onChange={(e) => setFormulaForm({ ...formulaForm, externalExamDate: e.target.value })}
                    className="border border-[#E2DFD7] bg-white px-2 py-1 text-xs font-mono"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-5 gap-2 text-center font-mono text-[10px] uppercase text-[#76746E]">
              <div className="text-left">Ojo</div>
              <div>Esfera</div>
              <div>Cilindro</div>
              <div>Eje (°)</div>
              <div>Adición</div>
            </div>
            <div className="grid grid-cols-5 gap-2 items-center">
              <span className="font-mono text-xs font-bold">OD (Der)</span>
              <input
                placeholder="-1.25"
                value={formulaForm.odSphere}
                onChange={(e) => setFormulaForm({ ...formulaForm, odSphere: e.target.value })}
                className="border border-[#E2DFD7] px-2 py-1.5 text-xs font-mono text-center"
              />
              <input
                placeholder="-0.50"
                value={formulaForm.odCylinder}
                onChange={(e) => setFormulaForm({ ...formulaForm, odCylinder: e.target.value })}
                className="border border-[#E2DFD7] px-2 py-1.5 text-xs font-mono text-center"
              />
              <input
                placeholder="180"
                value={formulaForm.odAxis}
                onChange={(e) => setFormulaForm({ ...formulaForm, odAxis: e.target.value })}
                className="border border-[#E2DFD7] px-2 py-1.5 text-xs font-mono text-center"
              />
              <input
                placeholder="+1.50"
                value={formulaForm.odAddition}
                onChange={(e) => setFormulaForm({ ...formulaForm, odAddition: e.target.value })}
                className="border border-[#E2DFD7] px-2 py-1.5 text-xs font-mono text-center"
              />
            </div>
            <div className="grid grid-cols-5 gap-2 items-center">
              <span className="font-mono text-xs font-bold text-[#D9381E]">OI (Izq)</span>
              <input
                placeholder="-1.50"
                value={formulaForm.oiSphere}
                onChange={(e) => setFormulaForm({ ...formulaForm, oiSphere: e.target.value })}
                className="border border-[#E2DFD7] px-2 py-1.5 text-xs font-mono text-center"
              />
              <input
                placeholder="-0.75"
                value={formulaForm.oiCylinder}
                onChange={(e) => setFormulaForm({ ...formulaForm, oiCylinder: e.target.value })}
                className="border border-[#E2DFD7] px-2 py-1.5 text-xs font-mono text-center"
              />
              <input
                placeholder="175"
                value={formulaForm.oiAxis}
                onChange={(e) => setFormulaForm({ ...formulaForm, oiAxis: e.target.value })}
                className="border border-[#E2DFD7] px-2 py-1.5 text-xs font-mono text-center"
              />
              <input
                placeholder="+1.50"
                value={formulaForm.oiAddition}
                onChange={(e) => setFormulaForm({ ...formulaForm, oiAddition: e.target.value })}
                className="border border-[#E2DFD7] px-2 py-1.5 text-xs font-mono text-center"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">
                  Distancia Pupilar (DP mm)
                </label>
                <input
                  placeholder="62"
                  value={formulaForm.dpDistance}
                  onChange={(e) => setFormulaForm({ ...formulaForm, dpDistance: e.target.value })}
                  className="w-full border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">
                  Altura de Montaje (mm)
                </label>
                <input
                  placeholder="18"
                  value={formulaForm.height}
                  onChange={(e) => setFormulaForm({ ...formulaForm, height: e.target.value })}
                  className="w-full border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">
                Observaciones / Tipo de lente recomendado
              </label>
              <textarea
                rows={2}
                value={formulaForm.notes}
                onChange={(e) => setFormulaForm({ ...formulaForm, notes: e.target.value })}
                placeholder="Ej. Progresivo digital antirreflejo blue block..."
                className="w-full border border-[#E2DFD7] px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsNewFormulaModalOpen(false)}
                className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E2DFD7] text-xs font-mono uppercase cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingFormula}
                className="px-4 py-1.5 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-mono font-bold uppercase cursor-pointer disabled:opacity-50"
              >
                {savingFormula ? 'Guardando...' : 'Guardar Fórmula'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ABRIR CAJA RÁPIDO */}
      {isOpenCashModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleQuickOpenCash}
            className="bg-white border border-[#161616] w-full max-w-sm p-5 space-y-3 shadow-xl"
          >
            <h4 className="font-serif text-lg font-bold border-b border-[#E2DFD7] pb-2">Abrir Caja del Turno</h4>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">
                Base Inicial en Efectivo (COP)
              </label>
              <input
                type="number"
                required
                value={openCashBase}
                onChange={(e) => setOpenCashBase(e.target.value)}
                className="w-full border border-[#E2DFD7] px-3 py-2 text-sm font-mono font-bold"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsOpenCashModal(false)}
                className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E2DFD7] text-xs font-mono uppercase cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={cashActionLoading}
                className="px-4 py-1.5 bg-[#161616] text-white text-xs font-mono font-bold uppercase cursor-pointer"
              >
                {cashActionLoading ? 'Abriendo...' : 'Confirmar Apertura'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CERRAR / ARQUEAR CAJA RÁPIDO */}
      {isCloseCashModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleQuickCloseCash}
            className="bg-white border border-[#161616] w-full max-w-sm p-5 space-y-3 shadow-xl"
          >
            <h4 className="font-serif text-lg font-bold border-b border-[#E2DFD7] pb-2">
              Arquear y Cerrar Caja
            </h4>
            <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-2.5 text-xs font-mono flex justify-between">
              <span>Esperado en cajón:</span>
              <strong>{fmtCOP(cashExpected)}</strong>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">
                Efectivo físico contado (COP) *
              </label>
              <input
                type="number"
                required
                value={closeCashReported}
                onChange={(e) => setCloseCashReported(e.target.value)}
                className="w-full border border-[#E2DFD7] px-3 py-2 text-sm font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Observaciones</label>
              <input
                value={closeCashNotes}
                onChange={(e) => setCloseCashNotes(e.target.value)}
                placeholder="Novedades del turno..."
                className="w-full border border-[#E2DFD7] px-3 py-1.5 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsCloseCashModal(false)}
                className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E2DFD7] text-xs font-mono uppercase cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={cashActionLoading}
                className="px-4 py-1.5 bg-[#D9381E] text-white text-xs font-mono font-bold uppercase cursor-pointer"
              >
                {cashActionLoading ? 'Cerrando...' : 'Cerrar Caja'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
