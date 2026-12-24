import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BottomSheet } from '@astryxdesign/core';
import { TreasuryTransferModal } from '../../../modulos/Finanzas/modals/TreasuryTransferModal';
import {
  closeCashShiftApi,
  confirmCashShiftApi,
  fetchCashShiftAuditApi,
  fetchCashShiftsOverviewApi,
  openCashShiftApi,
} from '../../../modulos/Caja/functions/cajaApi';
import type {
  AuditShiftData,
  CashEmployee,
  CashShift,
  CurrentShiftData,
} from '../../../modulos/Caja/types/caja.types';
import { formatPrice } from '../../../modulos/Facturacion/functions/invoiceCalculators';
import { formatLocalDate, formatLocalTime, getClientTimeZone } from '../../../utils/dateTime';

interface MobileCashShiftViewProps {
  clientId: string;
  clientData?: any;
  activeUserName?: string;
}

export const MobileCashShiftView: React.FC<MobileCashShiftViewProps> = ({
  clientId,
  clientData,
  activeUserName,
}) => {
  const defaultResponsible =
    activeUserName ||
    localStorage.getItem('session_name') ||
    localStorage.getItem('employee_name') ||
    localStorage.getItem('emp_name') ||
    '';

  const employeeId =
    localStorage.getItem('employee_id') ||
    localStorage.getItem('emp_id') ||
    localStorage.getItem('user_id') ||
    undefined;

  const [shifts, setShifts] = useState<CashShift[]>([]);
  const [currentShift, setCurrentShift] = useState<CurrentShiftData | null>(null);
  const [employees, setEmployees] = useState<CashEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  // Apertura (inline card, nunca se reinicia mientras el usuario edita)
  const [openByName, setOpenByName] = useState(defaultResponsible);
  const [openInitialBase, setOpenInitialBase] = useState('50000');
  const [openNotes, setOpenNotes] = useState('');
  const [openingBusy, setOpeningBusy] = useState(false);
  const userEditedOpenBaseRef = useRef(false);

  // Cierre / Arqueo (panel colapsable en móvil)
  const [showClosePanel, setShowClosePanel] = useState(false);
  const [closeByName, setCloseByName] = useState(defaultResponsible);
  const [closeInName, setCloseInName] = useState('');
  const [closeReportedCash, setCloseReportedCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [closingBusy, setClosingBusy] = useState(false);
  const userEditedCloseCashRef = useRef(false);

  // Modal Consignación Tesorería compartido
  const [isTransferOpen, setIsTransferOpen] = useState(false);

  // Auditoría en BottomSheet
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditData, setAuditData] = useState<AuditShiftData | null>(null);

  const clientTz = getClientTimeZone(clientData?.country, clientData?.timezone);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    try {
      setLoading(true);
      const data = await fetchCashShiftsOverviewApi(clientId, signal);
      setShifts(data.shifts);
      setCurrentShift(data.currentShift);
      setEmployees(data.employees);

      const prevClosed = data.shifts.find((s) => s.status !== 'open');
      if (!userEditedOpenBaseRef.current) {
        const suggested = prevClosed
          ? Number(prevClosed.reported_cash_in_drawer ?? prevClosed.expected_cash ?? 50000)
          : 50000;
        setOpenInitialBase(String(suggested >= 0 ? suggested : 50000));
      }
      if (data.currentShift && !userEditedCloseCashRef.current) {
        setCloseReportedCash(
          data.currentShift.live_expected_cash !== undefined
            ? String(Math.round(Number(data.currentShift.live_expected_cash || 0)))
            : ''
        );
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setErrorMsg('No se pudo cargar la información de caja.');
      }
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  const lastClosedShift = shifts.find((s) => s.status !== 'open') || null;
  const previousClosingCash = lastClosedShift
    ? Number(lastClosedShift.reported_cash_in_drawer ?? lastClosedShift.expected_cash ?? 0)
    : 50000;
  const pendingShifts = shifts.filter((s) => s.status === 'pending_confirmation');

  const handleOpenCash = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedbackMsg('');

    const cleanName = openByName.trim();
    if (!cleanName) {
      setErrorMsg('Ingresa el nombre de quien abre la caja.');
      return;
    }
    const baseNum = parseFloat(openInitialBase || '0');
    if (isNaN(baseNum) || baseNum < 0) {
      setErrorMsg('Ingresa una base inicial válida ($0 o mayor).');
      return;
    }

    try {
      setOpeningBusy(true);
      const res = await openCashShiftApi(clientId, {
        openedByName: cleanName,
        employeeId,
        initialCash: baseNum,
        notes: openNotes.trim(),
        pcTimestamp: new Date().toISOString(),
      });
      if (!res?.success) {
        setErrorMsg(res?.error || 'No se pudo abrir la caja.');
        return;
      }
      userEditedOpenBaseRef.current = false;
      setOpenNotes('');
      setFeedbackMsg('Caja abierta correctamente.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error de conexión al abrir caja.');
    } finally {
      setOpeningBusy(false);
    }
  };

  const handleCloseCash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentShift) return;
    setErrorMsg('');
    setFeedbackMsg('');

    const cleanCloseName = closeByName.trim();
    if (!cleanCloseName) {
      setErrorMsg('Ingresa el nombre de quien realiza el cierre.');
      return;
    }
    const counted = parseFloat(closeReportedCash);
    if (isNaN(counted) || counted < 0) {
      setErrorMsg('Ingresa el valor físico contado en efectivo.');
      return;
    }

    try {
      setClosingBusy(true);
      const res = await closeCashShiftApi(clientId, {
        shiftId: currentShift.id,
        closedByName: cleanCloseName,
        employeeInName: closeInName.trim() || undefined,
        reportedCashInDrawer: counted,
        notes: closeNotes.trim(),
        pcTimestamp: new Date().toISOString(),
      });
      if (!res?.success) {
        setErrorMsg(res?.error || 'No se pudo cerrar el turno.');
        return;
      }
      userEditedCloseCashRef.current = false;
      setShowClosePanel(false);
      setCloseNotes('');
      setFeedbackMsg('Arqueo registrado y caja cerrada correctamente.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error de conexión al cerrar caja.');
    } finally {
      setClosingBusy(false);
    }
  };

  const handleConfirmHandoff = async (shift: CashShift) => {
    try {
      setErrorMsg('');
      const res = await confirmCashShiftApi(clientId, shift.id, {
        confirm: true,
        employee_in_name: defaultResponsible || shift.employee_in_name || 'Cajero entrante',
      });
      if (!res?.success) {
        setErrorMsg(res?.error || 'No se pudo confirmar el relevo.');
        return;
      }
      setFeedbackMsg('Relevo de caja confirmado.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error confirmando relevo.');
    }
  };

  const handleOpenAudit = async (shift: CashShift) => {
    setAuditOpen(true);
    setAuditLoading(true);
    setAuditData(null);
    const res = await fetchCashShiftAuditApi(clientId, shift.id);
    if (res.success && res.audit) {
      setAuditData(res.audit);
    } else {
      setErrorMsg(res.error || 'No se pudo cargar la auditoría.');
      setAuditOpen(false);
    }
    setAuditLoading(false);
  };

  const liveExpected = Number(currentShift?.live_expected_cash || 0);
  const closeDiff =
    closeReportedCash !== '' && !isNaN(parseFloat(closeReportedCash))
      ? parseFloat(closeReportedCash) - liveExpected
      : 0;

  return (
    <div className="space-y-4 select-text">
      {/* Encabezado limpio + refresh */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#D9381E] block">
            Control de Efectivo & Arqueo
          </span>
          <h2 className="text-lg font-extrabold text-[#121417] leading-tight">
            {currentShift ? 'Caja Activa en Turno' : 'Apertura de Caja'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => loadData()}
          disabled={loading}
          className="px-3 py-2 rounded-xl bg-white border border-[#E3E1DA] text-xs font-bold text-[#121417] flex items-center gap-1 cursor-pointer active:scale-95 transition"
        >
          <span className="material-symbols-outlined text-[16px]">refresh</span>
          <span>{loading ? '...' : 'Actualizar'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] rounded-2xl px-3.5 py-2.5 text-xs font-semibold">
          {errorMsg}
        </div>
      )}
      {feedbackMsg && (
        <div className="bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] rounded-2xl px-3.5 py-2.5 text-xs font-semibold">
          {feedbackMsg}
        </div>
      )}

      {/* Relevo pendiente por confirmar */}
      {pendingShifts.length > 0 && (
        <div className="bg-[#FFFBEB] border-[1.5px] border-[#FCD34D] rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#92400E] text-xs font-extrabold">
            <span className="material-symbols-outlined text-[18px]">swap_horiz</span>
            <span>Relevo Pendiente de Confirmación ({pendingShifts.length})</span>
          </div>
          {pendingShifts.map((ps) => (
            <div key={ps.id} className="bg-white rounded-xl p-3 border border-[#FDE68A] flex items-center justify-between gap-2">
              <div className="text-xs min-w-0">
                <strong className="block text-[#121417] truncate">
                  Entregado: {formatPrice(ps.reported_cash_in_drawer)}
                </strong>
                <span className="text-[11px] text-[#6B7280] block truncate">
                  Saliente: {ps.employee_out_name || ps.closed_by_name || 'N/A'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleConfirmHandoff(ps)}
                className="px-3 py-2 rounded-xl bg-[#D97706] text-white font-bold text-xs border-0 cursor-pointer shrink-0"
              >
                Confirmar
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ESTADO 1: NO HAY CAJA ABIERTA -> TARJETA DE APERTURA */}
      {!currentShift ? (
        <form
          onSubmit={handleOpenCash}
          className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-4 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F3F4F6] text-[#4B5563] text-[11px] font-bold">
              <span className="w-2 h-2 rounded-full bg-[#9CA3AF]" />
              Caja Cerrada
            </span>
            {lastClosedShift && (
              <span className="text-[11px] font-mono text-[#6B7280]">
                Último cierre: {formatPrice(previousClosingCash)}
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#4B5563] block">
              Responsable de Apertura *
            </label>
            <input
              type="text"
              value={openByName}
              onChange={(e) => setOpenByName(e.target.value)}
              placeholder="Ej: Shayra Ramírez"
              className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3.5 py-3 text-base font-semibold text-[#121417] outline-none focus:border-[#121417]"
              required
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#4B5563]">
                Base Inicial en Efectivo ($) *
              </label>
              {lastClosedShift && (
                <span className="text-[10.5px] font-mono text-[#15803D] font-bold">
                  Cierre previo: {formatPrice(previousClosingCash)}
                </span>
              )}
            </div>

            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={openInitialBase}
              onChange={(e) => {
                userEditedOpenBaseRef.current = true;
                setOpenInitialBase(e.target.value);
              }}
              placeholder="Ej: 50000"
              className="w-full bg-[#FAF9F6] border-[1.5px] border-[#121417] rounded-xl px-3.5 py-3 text-xl font-mono font-extrabold text-[#121417] outline-none"
              required
            />

            {/* Botones rápidos de selección táctil */}
            <div className="flex flex-wrap gap-1.5">
              {lastClosedShift && previousClosingCash > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    userEditedOpenBaseRef.current = true;
                    setOpenInitialBase(String(Math.round(previousClosingCash)));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[11px] font-bold cursor-pointer"
                >
                  Usar último cierre ({formatPrice(previousClosingCash)})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  userEditedOpenBaseRef.current = true;
                  setOpenInitialBase('50000');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#F3F4F6] border border-[#E5E7EB] text-[#121417] text-[11px] font-bold cursor-pointer"
              >
                $50.000
              </button>
              <button
                type="button"
                onClick={() => {
                  userEditedOpenBaseRef.current = true;
                  setOpenInitialBase('0');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#F3F4F6] border border-[#E5E7EB] text-[#121417] text-[11px] font-bold cursor-pointer"
              >
                Iniciar en $0
              </button>
            </div>

            <p className="text-[11px] text-[#6B7280] leading-snug">
              {lastClosedShift
                ? `Sugerido automático = efectivo contado al cierre anterior (${formatPrice(previousClosingCash)}). Puedes cambiarlo libremente si retiraste dinero.`
                : 'Efectivo físico dejado como base de cambio en la gaveta.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#4B5563] block">
              Notas de Apertura (Opcional)
            </label>
            <input
              type="text"
              value={openNotes}
              onChange={(e) => setOpenNotes(e.target.value)}
              placeholder="Ej: Turno mañana..."
              className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-base text-[#121417] outline-none focus:border-[#121417]"
            />
          </div>

          <button
            type="submit"
            disabled={openingBusy}
            className="w-full py-3.5 rounded-2xl bg-[#15803D] hover:bg-[#116932] text-white font-extrabold text-sm uppercase tracking-wider border-0 shadow-md cursor-pointer active:scale-[0.99] transition disabled:opacity-50"
          >
            {openingBusy ? 'Abriendo Caja...' : 'Abrir Caja del Día'}
          </button>
        </form>
      ) : (
        /* ESTADO 2: CAJA ABIERTA -> HERO DE ARQUEO + ACCIONES + CIERRE */
        <div className="space-y-3.5">
          <div className="bg-[#121417] text-white rounded-2xl p-4 shadow-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#15803D]/25 text-[#4ADE80] text-[10.5px] font-bold">
                <span className="w-2 h-2 rounded-full bg-[#4ADE80] animate-pulse" />
                Caja Abierta • {currentShift.opened_by_name}
              </span>
              <span className="text-[10.5px] font-mono text-white/70">
                {formatLocalTime(currentShift.start_time, clientTz)}
              </span>
            </div>

            <div>
              <span className="text-[10.5px] uppercase tracking-wider text-white/65 font-bold block">
                Efectivo Esperado en Gaveta
              </span>
              <div className="text-3xl font-mono font-extrabold text-white mt-0.5">
                {formatPrice(liveExpected)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/10 text-xs">
              <div className="bg-white/5 rounded-xl p-2.5">
                <span className="text-[10px] text-white/65 block">Base Inicial</span>
                <strong className="font-mono text-sm">{formatPrice(currentShift.initial_cash)}</strong>
              </div>
              <div className="bg-white/5 rounded-xl p-2.5">
                <span className="text-[10px] text-white/65 block">Ventas Efectivo</span>
                <strong className="font-mono text-sm text-[#4ADE80]">
                  +{formatPrice(currentShift.live_cash_sales)}
                </strong>
              </div>
              <div className="bg-white/5 rounded-xl p-2.5">
                <span className="text-[10px] text-white/65 block">Gastos Efectivo</span>
                <strong className="font-mono text-sm text-[#FCA5A5]">
                  -{formatPrice(currentShift.live_cash_expenses)}
                </strong>
              </div>
              <div className="bg-white/5 rounded-xl p-2.5">
                <span className="text-[10px] text-white/65 block">Consignado a Banco</span>
                <strong className="font-mono text-sm text-[#93C5FD]">
                  -{formatPrice(currentShift.live_cash_transfers || 0)}
                </strong>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-white/75 pt-1">
              <span>Transferencias: <strong className="text-white">{formatPrice(currentShift.live_transfer_sales)}</strong></span>
              <span>Tarjeta/Dataf.: <strong className="text-white">{formatPrice(currentShift.live_card_sales)}</strong></span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setIsTransferOpen(true)}
              className="py-3 px-3 rounded-2xl bg-white border-[1.5px] border-[#D4CFC5] text-[#121417] font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-[0.98]"
            >
              <span className="material-symbols-outlined text-[18px] text-[#15803D]">account_balance</span>
              <span>Consignar Banco</span>
            </button>

            <button
              type="button"
              onClick={() => setShowClosePanel((prev) => !prev)}
              className="py-3 px-3 rounded-2xl bg-[#D9381E] text-white font-extrabold text-xs flex items-center justify-center gap-1.5 border-0 cursor-pointer shadow-sm active:scale-[0.98]"
            >
              <span className="material-symbols-outlined text-[18px]">point_of_sale</span>
              <span>{showClosePanel ? 'Ocultar Cierre' : 'Cerrar / Arqueo'}</span>
            </button>
          </div>

          {showClosePanel && (
            <form
              onSubmit={handleCloseCash}
              className="bg-white border-[1.5px] border-[#121417] rounded-2xl p-4 space-y-3.5 shadow-sm"
            >
              <h3 className="text-sm font-extrabold text-[#121417]">Arqueo y Cierre de Turno</h3>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-[#4B5563] block">
                  Responsable del Cierre *
                </label>
                <input
                  type="text"
                  value={closeByName}
                  onChange={(e) => setCloseByName(e.target.value)}
                  className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-base font-semibold text-[#121417] outline-none"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-[#4B5563] block">
                  Efectivo Físico Contado en Gaveta ($) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={closeReportedCash}
                  onChange={(e) => {
                    userEditedCloseCashRef.current = true;
                    setCloseReportedCash(e.target.value);
                  }}
                  className="w-full bg-[#FAF9F6] border-[1.5px] border-[#121417] rounded-xl px-3.5 py-3 text-xl font-mono font-extrabold text-[#121417] outline-none"
                  required
                />
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-[#6B7280]">Diferencia calculada:</span>
                  <strong
                    className={`font-mono ${
                      Math.abs(closeDiff) < 1
                        ? 'text-[#15803D]'
                        : closeDiff > 0
                          ? 'text-[#1D4ED8]'
                          : 'text-[#D9381E]'
                    }`}
                  >
                    {Math.abs(closeDiff) < 1
                      ? 'Cuadre Exacto ($0)'
                      : `${closeDiff > 0 ? 'Sobra +' : 'Falta -'}${formatPrice(Math.abs(closeDiff))}`}
                  </strong>
                </div>
              </div>

              {employees.length > 0 && (
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-[#4B5563] block">
                    Entregar Turno a (Opcional Relevo)
                  </label>
                  <select
                    value={closeInName}
                    onChange={(e) => setCloseInName(e.target.value)}
                    className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3 py-2.5 text-base text-[#121417] outline-none"
                  >
                    <option value="">-- Cierre definitivo del día --</option>
                    {employees.map((emp) => {
                      const full = `${emp.name || ''} ${emp.last_name || ''}`.trim();
                      return (
                        <option key={emp.id} value={full}>
                          {full}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-[#4B5563] block">
                  Observaciones de Cierre
                </label>
                <input
                  type="text"
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder="Ej: Novedad en cambio o soporte..."
                  className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-base text-[#121417] outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={closingBusy}
                className="w-full py-3.5 rounded-xl bg-[#121417] text-white font-extrabold text-sm uppercase tracking-wider border-0 cursor-pointer disabled:opacity-50"
              >
                {closingBusy ? 'Cerrando Caja...' : 'Confirmar Cierre de Caja'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* HISTORIAL RECIENTE EN TARJETAS MÓVILES */}
      <section className="space-y-2.5 pt-2">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B7280] block">
          Turnos Recientes ({shifts.length})
        </span>
        {shifts.length === 0 ? (
          <div className="bg-white border border-[#E3E1DA] rounded-2xl p-5 text-center text-xs text-[#6B7280]">
            No hay turnos de caja registrados todavía.
          </div>
        ) : (
          <div className="space-y-2.5">
            {shifts.slice(0, 12).map((s) => {
              const diff = Number(s.cash_difference || 0);
              return (
                <div
                  key={s.id}
                  className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-3.5 space-y-2 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="text-xs font-extrabold text-[#121417] block truncate">
                        {formatLocalDate(s.shift_date || s.start_time, clientTz)} · {formatLocalTime(s.start_time, clientTz)}
                      </strong>
                      <span className="text-[11px] text-[#6B7280] block truncate">
                        Abrió: {s.opened_by_name || 'N/A'} {s.closed_by_name ? `· Cerró: ${s.closed_by_name}` : ''}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                        s.status === 'open'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : s.status === 'pending_confirmation'
                            ? 'bg-[#FEF3C7] text-[#B45309]'
                            : 'bg-[#F3F4F6] text-[#374151]'
                      }`}
                    >
                      {s.status === 'open' ? 'ABIERTA' : s.status === 'pending_confirmation' ? 'POR CONFIRMAR' : 'CERRADA'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 bg-[#FAF9F6] rounded-xl p-2 text-[11px] font-mono">
                    <div>
                      <span className="text-[9.5px] text-[#6B7280] block font-sans">Base</span>
                      <strong>{formatPrice(s.initial_cash)}</strong>
                    </div>
                    <div>
                      <span className="text-[9.5px] text-[#6B7280] block font-sans">Contado</span>
                      <strong>{formatPrice(s.reported_cash_in_drawer)}</strong>
                    </div>
                    <div>
                      <span className="text-[9.5px] text-[#6B7280] block font-sans">Diferencia</span>
                      <strong className={Math.abs(diff) < 1 ? 'text-[#15803D]' : 'text-[#D9381E]'}>
                        {formatPrice(diff)}
                      </strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenAudit(s)}
                    className="w-full py-2 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#121417] font-bold text-xs border-0 cursor-pointer transition"
                  >
                    Ver Movimientos del Turno
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <TreasuryTransferModal
        clientId={clientId}
        isOpen={isTransferOpen}
        onClose={() => setIsTransferOpen(false)}
        onSuccess={() => loadData()}
        shiftId={currentShift?.id || null}
      />

      <BottomSheet
        label="Detalle de Auditoría de Caja"
        isOpen={auditOpen}
        onOpenChange={(open) => setAuditOpen(open)}
        height="78vh"
      >
        <div className="p-4 bg-[#F2F1ED] text-[#121417] space-y-3 h-full overflow-y-auto select-text">
          {auditLoading || !auditData ? (
            <div className="bg-white rounded-2xl p-6 text-center text-xs text-[#6B7280]">
              Cargando movimientos de caja...
            </div>
          ) : (
            <>
              <div className="bg-white border border-[#E3E1DA] rounded-2xl p-3.5 grid grid-cols-2 gap-2 text-xs font-mono">
                <div>
                  <span className="text-[10px] text-[#6B7280] font-sans block">Base Inicial</span>
                  <strong>{formatPrice(auditData.summary.initial_cash)}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-[#6B7280] font-sans block">Ingresos Efectivo</span>
                  <strong className="text-[#15803D]">+{formatPrice(auditData.summary.total_cash_incomes)}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-[#6B7280] font-sans block">Gastos Efectivo</span>
                  <strong className="text-[#D9381E]">-{formatPrice(auditData.summary.total_cash_expenses)}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-[#6B7280] font-sans block">Esperado / Contado</span>
                  <strong>
                    {formatPrice(auditData.summary.expected_cash)} / {formatPrice(auditData.summary.reported_cash_in_drawer)}
                  </strong>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-extrabold uppercase text-[#6B7280] block">
                  Ingresos en Efectivo ({auditData.incomes.length})
                </span>
                {auditData.incomes.map((inc, idx) => (
                  <div key={`${inc.id}-${idx}`} className="bg-white rounded-xl p-2.5 border border-[#E3E1DA] flex justify-between items-center text-xs">
                    <div className="min-w-0 pr-2">
                      <strong className="block truncate">{inc.doc_number} · {inc.entity_name}</strong>
                      <span className="text-[10.5px] text-[#6B7280]">{inc.type}</span>
                    </div>
                    <strong className="font-mono text-[#15803D] shrink-0">+{formatPrice(inc.amount)}</strong>
                  </div>
                ))}
              </div>

              {auditData.expenses.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-extrabold uppercase text-[#6B7280] block">
                    Salidas / Gastos ({auditData.expenses.length})
                  </span>
                  {auditData.expenses.map((exp, idx) => (
                    <div key={`${exp.id}-${idx}`} className="bg-white rounded-xl p-2.5 border border-[#E3E1DA] flex justify-between items-center text-xs">
                      <div className="min-w-0 pr-2">
                        <strong className="block truncate">{exp.entity_name}</strong>
                        <span className="text-[10.5px] text-[#6B7280]">{exp.notes || exp.type}</span>
                      </div>
                      <strong className="font-mono text-[#D9381E] shrink-0">-{formatPrice(exp.amount)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </BottomSheet>
    </div>
  );
};
