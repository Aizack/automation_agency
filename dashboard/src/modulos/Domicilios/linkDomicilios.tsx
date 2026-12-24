import React, { useState, useEffect, useMemo } from 'react';
import type {
  DeliveryEmployee,
  DeliveryInvoice,
  DeliverySortBy,
  DomiciliosModuleProps,
} from './types/domicilios.types';
import {
  assignDeliveryGuyApi,
  batchAssignDeliveryGuyApi,
  fetchDeliveriesApi,
  fetchDeliveryEmployeesApi,
  updateDeliveryStatusApi,
} from './functions/domiciliosApi';
import {
  buildBatchGoogleMapsUrl,
  filterAndSortDeliveries,
} from './functions/domiciliosCalculators';
import { DeliveryStopCard } from './components/DeliveryStopCard';
import { ReagendaDeliveryModal } from './modals/ReagendaDeliveryModal';
import { PaywallUpgradeBanner } from '../../components/PaywallUpgradeBanner';

const BATCH_SIZE = 10;

export const LinkDomicilios: React.FC<DomiciliosModuleProps> = ({
  clientId: rawClientId,
  defaultDeliveryGuyId,
  isPro = true,
  currentPlanLabel,
}) => {
  const clientId =
    rawClientId && rawClientId !== 'undefined'
      ? rawClientId
      : localStorage.getItem('current_client_id') ||
        localStorage.getItem('emp_client_id') ||
        'client_test_optica';

  const userRole = (
    localStorage.getItem('session_role') ||
    localStorage.getItem('emp_role') ||
    localStorage.getItem('employee_role') ||
    ''
  )
    .toLowerCase()
    .trim();

  const isDeliveryDriver =
    ['delivery', 'domiciliario', 'mensajero', 'driver', 'repartidor'].includes(userRole) ||
    !!defaultDeliveryGuyId;

  const [deliveries, setDeliveries] = useState<DeliveryInvoice[]>([]);
  const [employees, setEmployees] = useState<DeliveryEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<DeliverySortBy>('distance');
  const [selectedGuyFilter, setSelectedGuyFilter] = useState<string>(defaultDeliveryGuyId || 'all');
  const [batchPage, setBatchPage] = useState<number>(1);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [batchTargetGuyId, setBatchTargetGuyId] = useState<string>('');
  const [batchUpdating, setBatchUpdating] = useState<boolean>(false);

  // Modal Reagendar
  const [reagendaInvoice, setReagendaInvoice] = useState<DeliveryInvoice | null>(null);
  const [reagendaDate, setReagendaDate] = useState<string>('');
  const [reagendaNotes, setReagendaNotes] = useState<string>('');

  useEffect(() => {
    if (defaultDeliveryGuyId) {
      setSelectedGuyFilter(defaultDeliveryGuyId);
    }
  }, [defaultDeliveryGuyId]);

  const loadDeliveries = async () => {
    try {
      setLoading(true);
      const list = await fetchDeliveriesApi(clientId);
      setDeliveries(list);
    } catch (err) {
      console.error('Error cargando domicilios:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadEmployees = async () => {
    try {
      const list = await fetchDeliveryEmployeesApi(clientId);
      setEmployees(list);
    } catch (err) {
      console.error('Error cargando empleados para asignación:', err);
    }
  };

  useEffect(() => {
    loadDeliveries();
    loadEmployees();
  }, [clientId]);

  const sortedDeliveries = useMemo(
    () => filterAndSortDeliveries(deliveries, selectedGuyFilter, sortBy),
    [deliveries, selectedGuyFilter, sortBy]
  );

  const totalBatches = Math.max(1, Math.ceil(sortedDeliveries.length / BATCH_SIZE));
  const currentBatchPage = Math.min(batchPage, totalBatches);

  const currentBatchDeliveries = useMemo(
    () =>
      sortedDeliveries.slice(
        (currentBatchPage - 1) * BATCH_SIZE,
        currentBatchPage * BATCH_SIZE
      ),
    [sortedDeliveries, currentBatchPage]
  );

  const batchGoogleMapsUrl = useMemo(
    () => buildBatchGoogleMapsUrl(currentBatchDeliveries),
    [currentBatchDeliveries]
  );

  const handleUpdateStatus = async (
    invoiceId: string,
    status: string,
    newDate?: string,
    notes?: string
  ) => {
    setUpdatingId(invoiceId);
    try {
      const json = await updateDeliveryStatusApi(clientId, invoiceId, status, newDate, notes);
      if (json.success) {
        loadDeliveries();
      } else {
        alert(json.error || 'Error al actualizar despacho.');
      }
    } catch {
      alert('Error de conexión al actualizar.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleAssignDeliveryGuy = async (invoiceId: string, guyId: string) => {
    setUpdatingId(invoiceId);
    try {
      const json = await assignDeliveryGuyApi(clientId, invoiceId, guyId || null);
      if (json.success) {
        loadDeliveries();
      } else {
        alert(json.error || 'Error asignando repartidor.');
      }
    } catch {
      alert('Error de conexión.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleBatchAssignDeliveryGuy = async () => {
    if (!batchTargetGuyId) {
      alert('Por favor selecciona un repartidor para asignar al lote completo.');
      return;
    }
    if (currentBatchDeliveries.length === 0) return;

    const guyObj = employees.find((e) => e.id === batchTargetGuyId);
    const guyName = guyObj
      ? `${guyObj.name} ${guyObj.last_name || ''}`.trim()
      : 'el repartidor seleccionado';

    if (
      !window.confirm(
        `¿Deseas asignar los ${currentBatchDeliveries.length} envíos del Lote #${currentBatchPage} a ${guyName}?`
      )
    ) {
      return;
    }

    setBatchUpdating(true);
    try {
      await batchAssignDeliveryGuyApi(
        clientId,
        currentBatchDeliveries.map((d) => d.id),
        batchTargetGuyId
      );
      loadDeliveries();
    } catch {
      alert('Error al asignar envíos en lote.');
    } finally {
      setBatchUpdating(false);
    }
  };

  const handleCopyAddress = async (address: string, invoiceId: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopiedId(invoiceId);
      setTimeout(() => setCopiedId(null), 1200);
    } catch (err) {
      console.error('Error copiando dirección:', err);
    }
  };

  const handleOpenReagendaModal = (dev: DeliveryInvoice) => {
    setReagendaInvoice(dev);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    setReagendaDate(tomorrow.toISOString().split('T')[0]);
    setReagendaNotes(dev.reschedule_notes || '');
  };

  const handleSaveReagenda = async () => {
    if (!reagendaInvoice || !reagendaDate) return;
    if (!reagendaNotes.trim()) {
      alert('Por favor indica el motivo o razón del reagendamiento para mantener trazabilidad.');
      return;
    }
    await handleUpdateStatus(reagendaInvoice.id, 'reagendado', reagendaDate, reagendaNotes.trim());
    setReagendaInvoice(null);
    setReagendaNotes('');
  };

  return (
    <div className="space-y-6 text-[#161616] font-sans antialiased">
      {/* Cabecera Principal */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2DFD7] pb-5">
        <div>
          <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-mono block mb-1">
            LOGÍSTICA & DESPACHOS
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-normal text-[#161616] tracking-tight leading-none">
            Rutas de Entrega y Asignación
          </h2>
          <p className="text-xs text-[#76746E] mt-2">
            Asigna repartidores, organiza lotes de 10 direcciones por cercanía Haversine y gestiona o reagenda entregas en tiempo real.
          </p>
        </div>

        <button
          type="button"
          onClick={loadDeliveries}
          className="bg-white hover:bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] text-[11px] font-mono font-bold py-2 px-3.5 flex items-center gap-1.5 transition cursor-pointer uppercase tracking-wider rounded-none shrink-0 shadow-xs h-9"
          title="Refrescar Lista de Despachos"
        >
          <span className="material-symbols-outlined text-[16px] text-[#D9381E]">refresh</span>
          Refrescar
        </button>
      </div>

      {/* Barra de Filtros, Ordenamiento y Lotes */}
      <div className="bg-white border border-[#E2DFD7] p-3 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider flex items-center gap-1">
              <span className="material-symbols-outlined text-[#D9381E] text-[16px]">two_wheeler</span>
              Repartidor:
            </span>
            <div className="relative">
              <select
                value={selectedGuyFilter}
                onChange={(e) => {
                  setSelectedGuyFilter(e.target.value);
                  setBatchPage(1);
                }}
                className="bg-[#FAF8F5] border border-[#E2DFD7] text-xs font-mono font-bold text-[#161616] pl-3 pr-7 py-1.5 outline-none cursor-pointer hover:border-[#161616] transition-colors appearance-none"
              >
                <option value="all">Todos los Repartidores</option>
                <option value="unassigned">Sin Asignar</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} {emp.last_name || ''}
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined text-[16px] text-[#76746E] absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none">
                expand_more
              </span>
            </div>
          </div>

          <div className="hidden md:block h-5 w-px bg-[#E2DFD7]" />

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider">
              Ordenar por:
            </span>
            <div className="inline-flex border border-[#E2DFD7] bg-[#FAF8F5] p-0.5">
              <button
                type="button"
                onClick={() => setSortBy('distance')}
                className={`px-3 py-1 text-xs font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer border-0 ${
                  sortBy === 'distance'
                    ? 'bg-[#161616] text-[#F6F4EE]'
                    : 'text-[#76746E] hover:text-[#161616] bg-transparent'
                }`}
              >
                Distancia (Km)
              </button>
              <button
                type="button"
                onClick={() => setSortBy('date')}
                className={`px-3 py-1 text-xs font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer border-0 ${
                  sortBy === 'date'
                    ? 'bg-[#161616] text-[#F6F4EE]'
                    : 'text-[#76746E] hover:text-[#161616] bg-transparent'
                }`}
              >
                Fecha Programada
              </button>
            </div>
          </div>
        </div>

        {sortedDeliveries.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-mono font-bold text-[#76746E] uppercase tracking-wider">
              Lotes ({sortedDeliveries.length} envíos):
            </span>
            <div className="flex items-center gap-1 overflow-x-auto max-w-full">
              {Array.from({ length: totalBatches }).map((_, idx) => {
                const pNum = idx + 1;
                const isSelected = pNum === currentBatchPage;
                const startIdx = idx * BATCH_SIZE + 1;
                const endIdx = Math.min((idx + 1) * BATCH_SIZE, sortedDeliveries.length);

                return (
                  <button
                    key={pNum}
                    type="button"
                    onClick={() => setBatchPage(pNum)}
                    className={`px-2.5 py-1 text-xs font-mono font-bold transition cursor-pointer border ${
                      isSelected
                        ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                        : 'bg-[#FAF8F5] text-[#76746E] hover:text-[#161616] hover:bg-white border-[#E2DFD7]'
                    }`}
                  >
                    #{pNum} ({startIdx}-{endIdx})
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Barra de Asignación Masiva / Hoja de Ruta Google Maps (Pro: Crecimiento+) */}
      {currentBatchDeliveries.length > 0 &&
        (!isPro ? (
          <PaywallUpgradeBanner
            title="Reparto Pro: Rutas Multi-Parada en Google Maps y Asignación Masiva"
            description="Optimiza lotes de hasta 10 paradas con ruta continua en Google Maps y asigna domicilios en 1 clic actualizando al Plan Crecimiento."
            requiredPlanLabel="Crecimiento"
            currentPlanLabel={currentPlanLabel}
          />
        ) : isDeliveryDriver ? (
          batchGoogleMapsUrl ? (
            <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-3 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-white border border-[#E2DFD7] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[#1E4620] text-[18px]">alt_route</span>
                </div>
                <div>
                  <p className="text-xs font-mono font-bold text-[#161616] uppercase tracking-wide">
                    Hoja de Ruta del Lote #{currentBatchPage} ({currentBatchDeliveries.length} entregas)
                  </p>
                  <p className="text-[11px] text-[#76746E]">
                    Abre la ruta continua de navegación en Google Maps para este lote de entregas.
                  </p>
                </div>
              </div>
              <a
                href={batchGoogleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 bg-[#1E4620] hover:bg-[#153417] text-white font-mono font-bold text-xs rounded-none cursor-pointer shadow-xs flex items-center gap-1.5 transition-colors whitespace-nowrap uppercase tracking-wider no-underline"
              >
                <span className="material-symbols-outlined text-[16px]">alt_route</span>
                Abrir Ruta Completa en Maps
              </a>
            </div>
          ) : null
        ) : (
          <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-4 rounded-none flex flex-col md:flex-row items-center justify-between gap-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-white border border-[#E2DFD7] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[#D9381E] text-[20px]">two_wheeler</span>
              </div>
              <div>
                <p className="text-xs font-mono font-bold text-[#161616] flex items-center gap-2 uppercase tracking-wide">
                  ASIGNACIÓN MASIVA DEL LOTE #{currentBatchPage}
                  <span className="bg-[#F6F4EE] text-[#D9381E] text-[10px] px-2 py-0.5 border border-[#E2DFD7] font-mono font-bold">
                    {currentBatchDeliveries.length} pedidos
                  </span>
                </p>
                <p className="text-[11px] text-[#76746E] mt-0.5">
                  Asigna los {currentBatchDeliveries.length} domicilios de este lote a un mismo repartidor con 1 solo clic.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto">
              <select
                value={batchTargetGuyId}
                onChange={(e) => setBatchTargetGuyId(e.target.value)}
                className="bg-white border border-[#E2DFD7] rounded-none px-3 py-2 text-xs font-mono font-medium text-[#161616] outline-none cursor-pointer flex-grow md:flex-grow-0 focus:border-[#161616]"
              >
                <option value="">-- Seleccionar Repartidor para el Lote --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    🛵 {emp.name} {emp.last_name || ''}
                  </option>
                ))}
              </select>

              {batchGoogleMapsUrl && (
                <a
                  href={batchGoogleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 bg-[#1E4620] hover:bg-[#153417] text-white font-mono font-bold text-xs rounded-none cursor-pointer shadow-xs flex items-center gap-1.5 transition-colors whitespace-nowrap uppercase tracking-wider no-underline"
                  title="Abrir hoja de ruta completa con todas las paradas en Google Maps ($0 costo)"
                >
                  <span className="material-symbols-outlined text-[16px]">alt_route</span>
                  Ruta Maps ({currentBatchDeliveries.length})
                </a>
              )}

              <button
                type="button"
                disabled={batchUpdating || !batchTargetGuyId}
                onClick={handleBatchAssignDeliveryGuy}
                className="px-4 py-2 bg-[#D9381E] hover:bg-[#b82e18] disabled:opacity-40 text-white font-mono font-bold text-xs rounded-none cursor-pointer shadow-xs flex items-center gap-1.5 transition-colors whitespace-nowrap border-0 uppercase tracking-wider"
              >
                <span className="material-symbols-outlined text-[16px]">assignment_turned_in</span>
                {batchUpdating ? 'Asignando...' : `Asignar Lote #${currentBatchPage} (${currentBatchDeliveries.length})`}
              </button>
            </div>
          </div>
        ))}

      {/* Grid de Direcciones */}
      {loading ? (
        <div className="p-16 text-center text-xs font-mono uppercase tracking-widest text-[#76746E]">
          Cargando logística de despachos...
        </div>
      ) : currentBatchDeliveries.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-20 bg-white border border-[#E2DFD7] rounded-none space-y-3">
          <span className="material-symbols-outlined text-5xl text-[#76746E]/40">local_shipping</span>
          <p className="text-xs font-mono uppercase tracking-wider text-[#76746E]">
            No hay entregas pendientes para este filtro.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {currentBatchDeliveries.map((dev, index) => (
            <DeliveryStopCard
              key={dev.id}
              delivery={dev}
              stopNumber={(currentBatchPage - 1) * BATCH_SIZE + index + 1}
              employees={employees}
              isDeliveryDriver={isDeliveryDriver}
              updatingId={updatingId}
              copiedId={copiedId}
              onCopyAddress={handleCopyAddress}
              onAssignDeliveryGuy={handleAssignDeliveryGuy}
              onOpenReagenda={handleOpenReagendaModal}
              onMarkDelivered={(id) => handleUpdateStatus(id, 'entregado')}
            />
          ))}
        </div>
      )}

      {/* Modal Reagendar Entrega */}
      <ReagendaDeliveryModal
        invoice={reagendaInvoice}
        reagendaDate={reagendaDate}
        setReagendaDate={setReagendaDate}
        reagendaNotes={reagendaNotes}
        setReagendaNotes={setReagendaNotes}
        onClose={() => setReagendaInvoice(null)}
        onSave={handleSaveReagenda}
      />
    </div>
  );
};
