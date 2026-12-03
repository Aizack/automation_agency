import React, { useState, useEffect, useMemo } from 'react';
import type { CarteraModuleProps, CarteraInvoice, CarteraInstallment, CarteraTab } from './types/cartera.types';
import {
    formatCOP,
    filterActiveCreditInvoices,
    calculateCarteraKPIs,
    calculateInvoiceInstallmentSummary,
    getInstallmentVisualState
} from './functions/carteraCalculators';
import {
    fetchCreditInvoicesApi,
    fetchInstallmentsApi,
    generateWhatsAppReminderLink
} from './functions/carteraApi';
import { PaymentInstallmentModal } from './modals/PaymentInstallmentModal';
import { CarteraVerticalBadge } from './verticals/verticalResolver';
import { getPaymentMethodMeta } from '../../utils/paymentMethodBadge';

/**
 * * linkCartera
 * -------------------------------------------------------------
 * Enlace Interno y Orquestador de Pantalla del Módulo de Cartera (Nivel 3).
 * Gestiona el ciclo de vida de facturas a crédito, cuotas, planes de
 * amortización, cobranzas y modales de pago.
 */
export const LinkCartera: React.FC<CarteraModuleProps> = ({ clientId: rawClientId }) => {
    const clientId = (rawClientId && rawClientId !== 'undefined')
        ? rawClientId
        : (localStorage.getItem('current_client_id') || localStorage.getItem('emp_client_id') || 'client_test_optica');

    const [invoices, setInvoices] = useState<CarteraInvoice[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedInvoice, setSelectedInvoice] = useState<CarteraInvoice | null>(null);
    const [installments, setInstallments] = useState<CarteraInstallment[]>([]);
    const [loadingInstallments, setLoadingInstallments] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [carteraTab, setCarteraTab] = useState<CarteraTab>('pendientes');

    // Estado del modal de abono / pago de cuota
    const [showPayModal, setShowPayModal] = useState(false);
    const [selectedInstallment, setSelectedInstallment] = useState<CarteraInstallment | null>(null);

    // Carga de facturas de crédito
    const loadCreditInvoices = async () => {
        try {
            setLoading(true);
            const allInvoices = await fetchCreditInvoicesApi(clientId);
            const creditList = filterActiveCreditInvoices(allInvoices);
            setInvoices(creditList);

            // Auto-seleccionar la primera pendiente si existe
            const pendingList = creditList.filter(inv => (inv.status || '').toLowerCase() !== 'paid');
            if (pendingList.length > 0) {
                handleSelectInvoice(pendingList[0]);
            } else if (creditList.length > 0) {
                handleSelectInvoice(creditList[0]);
            } else {
                setSelectedInvoice(null);
                setInstallments([]);
            }
        } catch (err) {
            console.error('[LinkCartera] Error al cargar cartera:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadCreditInvoices();
    }, [clientId]);

    // Selección de factura y carga de sus cuotas
    const handleSelectInvoice = async (invoice: CarteraInvoice) => {
        setSelectedInvoice(invoice);
        setLoadingInstallments(true);
        try {
            const data = await fetchInstallmentsApi(clientId, invoice.id);
            setInstallments(data);
        } catch (err) {
            console.error('[LinkCartera] Error al cargar cuotas:', err);
            setInstallments([]);
        } finally {
            setLoadingInstallments(false);
        }
    };

    // Apertura del modal de pago
    const handleOpenPayModal = (inst: CarteraInstallment) => {
        setSelectedInstallment(inst);
        setShowPayModal(true);
    };

    // Callback de éxito tras abonar/liquidar una cuota
    const handlePaymentSuccess = () => {
        if (selectedInvoice) {
            handleSelectInvoice(selectedInvoice);
        }
        loadCreditInvoices();
    };

    // Cálculos de KPIs y filtrado
    const kpis = useMemo(() => calculateCarteraKPIs(invoices), [invoices]);

    const activeInvoices = useMemo(() => filterActiveCreditInvoices(invoices), [invoices]);
    const pendingInvoices = useMemo(
        () => activeInvoices.filter(inv => (inv.status || '').toLowerCase() !== 'paid'),
        [activeInvoices]
    );
    const paidInvoices = useMemo(
        () => activeInvoices.filter(inv => (inv.status || '').toLowerCase() === 'paid'),
        [activeInvoices]
    );

    const tabInvoices = carteraTab === 'pendientes' ? pendingInvoices : paidInvoices;

    const filteredInvoices = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        if (!query) return tabInvoices;
        return tabInvoices.filter(inv =>
            (inv.invoice_number || '').toLowerCase().includes(query) ||
            (inv.customer_name || '').toLowerCase().includes(query) ||
            (inv.customer_document_number && inv.customer_document_number.includes(query))
        );
    }, [tabInvoices, searchQuery]);

    const installmentSummary = useMemo(
        () => calculateInvoiceInstallmentSummary(installments),
        [installments]
    );

    return (
        <div className="space-y-6 text-[#161616] font-sans antialiased">
            {/* Header Editorial Wabi-Sabi */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2DFD7] pb-4">
                <div>
                    <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-mono block mb-1">
                        GESTIÓN DE CRÉDITOS & CUOTAS
                    </span>
                    <h2 className="font-serif text-2xl sm:text-3xl font-normal text-[#161616] tracking-tight leading-none">
                        Módulo de Cartera & Cobranza
                    </h2>
                    <p className="text-xs text-[#76746E] mt-1.5">
                        Monitorea el plan de amortización, abonos iniciales y cobro de cuotas a clientes con compras financiadas.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={loadCreditInvoices}
                        className="px-3.5 py-2 bg-white hover:bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] hover:border-[#161616] rounded-none flex items-center justify-center transition cursor-pointer text-xs font-mono font-bold uppercase tracking-wider shadow-xs"
                        title="Refrescar Cartera"
                    >
                        <span className="material-symbols-outlined text-[16px] mr-1.5">refresh</span>
                        Refrescar
                    </button>
                </div>
            </div>

            {/* KPI Cards Consolidado de Cartera */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex flex-col justify-between shadow-xs">
                    <span className="text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">Total Cartera por Cobrar</span>
                    <p className="text-2xl font-bold font-mono text-[#D9381E] mt-1">{formatCOP(kpis.totalCarteraPendiente)}</p>
                    <p className="text-[10px] text-[#76746E] font-mono mt-2 border-t border-[#E2DFD7] pt-1.5">
                        Saldo pendiente en facturas a crédito
                    </p>
                </div>

                <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex flex-col justify-between shadow-xs">
                    <span className="text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">Créditos Pendientes</span>
                    <p className="text-2xl font-bold font-mono text-[#161616] mt-1">{kpis.pendingCount} Facturas</p>
                    <p className="text-[10px] text-[#76746E] font-mono mt-2 border-t border-[#E2DFD7] pt-1.5">
                        Clientes con cuotas activas por recaudar
                    </p>
                </div>

                <div className="bg-white border border-[#E2DFD7] p-4.5 rounded-none flex flex-col justify-between shadow-xs">
                    <span className="text-[10px] text-[#76746E] font-mono font-bold uppercase tracking-wider">Créditos Liquidados</span>
                    <p className="text-2xl font-bold font-mono text-[#137333] mt-1">{kpis.paidCount} Finalizados</p>
                    <p className="text-[10px] text-[#76746E] font-mono mt-2 border-t border-[#E2DFD7] pt-1.5">
                        Créditos pagados al 100%
                    </p>
                </div>
            </div>

            {/* Layout Principal: Lista de Deudores (5 cols) + Plan de Amortización (7 cols) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Columna Izquierda: Lista de Facturas a Crédito */}
                <div className="lg:col-span-5 bg-white p-4 rounded-none border border-[#E2DFD7] space-y-3 shadow-xs">
                    {/* Sub-pestañas de Cartera: Pendientes vs Liquidadas */}
                    <div className="flex border-b border-[#E2DFD7] gap-2 select-none pb-2">
                        <button
                            type="button"
                            onClick={() => {
                                setCarteraTab('pendientes');
                                if (pendingInvoices.length > 0) handleSelectInvoice(pendingInvoices[0]);
                            }}
                            className={`px-3 py-1.5 text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer border ${
                                carteraTab === 'pendientes'
                                    ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                                    : 'bg-[#FAF8F5] text-[#76746E] hover:text-[#161616] border-[#E2DFD7]'
                            }`}
                        >
                            Pendientes ({pendingInvoices.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setCarteraTab('liquidadas');
                                if (paidInvoices.length > 0) handleSelectInvoice(paidInvoices[0]);
                            }}
                            className={`px-3 py-1.5 text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer border ${
                                carteraTab === 'liquidadas'
                                    ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                                    : 'bg-[#FAF8F5] text-[#76746E] hover:text-[#161616] border-[#E2DFD7]'
                            }`}
                        >
                            Liquidadas ({paidInvoices.length})
                        </button>
                    </div>

                    {/* Search box */}
                    <div className="flex items-center gap-2 bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5">
                        <span className="material-symbols-outlined text-[16px] text-[#76746E]">search</span>
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Buscar por cliente o factura..."
                            className="bg-transparent text-xs text-[#161616] outline-none w-full font-mono placeholder:text-[#76746E]"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                className="text-[14px] text-[#76746E] hover:text-[#161616] cursor-pointer"
                            >
                                <span className="material-symbols-outlined text-[14px]">cancel</span>
                            </button>
                        )}
                    </div>

                    {loading ? (
                        <div className="p-8 text-center text-xs font-mono uppercase text-[#76746E] tracking-wider flex items-center justify-center gap-2">
                            <div className="w-4 h-4 border-2 border-[#161616] border-t-transparent rounded-full animate-spin"></div>
                            Cargando cartera...
                        </div>
                    ) : filteredInvoices.length === 0 ? (
                        <div className="p-8 text-center text-xs text-[#76746E] font-mono">
                            {carteraTab === 'pendientes' ? 'No hay facturas a crédito pendientes de cobro.' : 'No hay créditos liquidados aún.'}
                        </div>
                    ) : (
                        <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1 custom-scrollbar">
                            {filteredInvoices.map((inv) => {
                                const isSelected = selectedInvoice?.id === inv.id;
                                const isPaid = (inv.status || '').toLowerCase() === 'paid';

                                return (
                                    <div
                                        key={inv.id}
                                        onClick={() => handleSelectInvoice(inv)}
                                        className={`p-3.5 rounded-none border cursor-pointer transition shadow-xs relative ${
                                            isSelected
                                                ? 'bg-[#FAF8F5] border-[#161616] ring-1 ring-[#161616]'
                                                : 'bg-white border-[#E2DFD7] hover:border-[#161616]'
                                        }`}
                                    >
                                        <div className="flex justify-between items-start">
                                            <div className="flex items-center gap-2">
                                                <p className="font-mono font-bold text-xs text-[#161616]">#{inv.invoice_number}</p>
                                                <CarteraVerticalBadge clientId={clientId} invoice={inv} />
                                            </div>
                                            <span className={`px-2 py-0.5 rounded-none text-[9px] font-mono font-bold uppercase tracking-wider border ${
                                                isPaid
                                                    ? 'bg-[#E6F4EA] text-[#137333] border-[#137333]/30'
                                                    : 'bg-[#FEF7E0] text-[#B06000] border-[#B06000]/30'
                                            }`}>
                                                {isPaid ? 'PAGADA' : 'PENDIENTE'}
                                            </span>
                                        </div>

                                        <h5 className="font-serif font-bold text-sm text-[#161616] mt-1.5 truncate">{inv.customer_name}</h5>

                                        {isPaid && inv.paid_at && (
                                            <p className="text-[10px] text-[#137333] font-mono flex items-center gap-1 mt-1">
                                                <span className="material-symbols-outlined text-[12px]">check_circle</span>
                                                Pagada: {new Date(inv.paid_at).toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: 'numeric' })}
                                            </p>
                                        )}

                                        <div className="flex justify-between items-end mt-2 pt-2 border-t border-[#E2DFD7] text-[11px]">
                                            <span className="text-[#76746E] font-mono">
                                                {inv.installments_count ? `${inv.installments_count} cuotas` : 'Crédito'} {inv.installment_frequency ? `(${inv.installment_frequency})` : ''}
                                            </span>
                                            <div className="text-right">
                                                <span className="font-mono font-bold text-[#D9381E] block">
                                                    {formatCOP(inv.total_amount)}
                                                </span>
                                                {inv.balance_due !== undefined && !isPaid && (
                                                    <span className="text-[9px] font-mono text-[#76746E]">
                                                        Saldo: {formatCOP(inv.balance_due)}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Columna Derecha: Plan de Amortización & Liquidación de Cuotas */}
                <div className="lg:col-span-7 bg-white p-6 rounded-none border border-[#E2DFD7] space-y-4 shadow-xs">
                    {selectedInvoice ? (
                        <>
                            {/* Cabecera de la Factura Seleccionada */}
                            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-[#E2DFD7] pb-4 gap-4">
                                <div>
                                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#D9381E] font-bold block">
                                        PLAN DE AMORTIZACIÓN
                                    </span>
                                    <h4 className="font-serif font-bold text-xl text-[#161616] mt-0.5">
                                        {selectedInvoice.customer_name}
                                    </h4>
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#76746E] font-mono mt-0.5">
                                        <span>Factura: <strong className="text-[#161616]">#{selectedInvoice.invoice_number}</strong></span>
                                        <span>•</span>
                                        <span>Doc: {selectedInvoice.customer_document_number || 'N/A'}</span>
                                        {selectedInvoice.status === 'paid' && selectedInvoice.paid_at && (
                                            <span className="text-[#137333] font-bold inline-flex items-center gap-1">
                                                • <span className="material-symbols-outlined text-[13px]">event_available</span> Liquidada: {new Date(selectedInvoice.paid_at).toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: 'numeric' })}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Resumen Financiero Rápido */}
                                <div className="text-right space-y-1 bg-[#FAF8F5] p-3 border border-[#E2DFD7] min-w-[220px]">
                                    <div className="flex justify-between text-xs">
                                        <span className="text-[#76746E]">Total Facturado:</span>
                                        <span className="font-mono font-bold text-[#161616]">{formatCOP(selectedInvoice.total_amount)}</span>
                                    </div>
                                    {!loadingInstallments && installments.length > 0 && (() => {
                                        const initialRow = installments.find(i => i.installment_number === 0);
                                        const initialMethodMeta = getPaymentMethodMeta(initialRow?.payment_method);
                                        return (
                                            <>
                                                <div className="flex justify-between items-center gap-2 text-xs">
                                                    <span className="text-[#76746E]">
                                                        Abono Inicial{initialMethodMeta ? ` (${initialMethodMeta.shortLabel})` : ''}:
                                                    </span>
                                                    <span className="font-mono font-bold text-[#137333]">{formatCOP(installmentSummary.initialAbonoAmount)}</span>
                                                </div>
                                                <div className="flex justify-between text-xs border-t border-[#E2DFD7] pt-1 mt-1">
                                                    <span className="font-bold text-[#D9381E]">Saldo Pendiente:</span>
                                                    <span className="font-mono font-bold text-sm text-[#D9381E]">
                                                        {formatCOP(installmentSummary.pendingBalance)}
                                                    </span>
                                                </div>
                                            </>
                                        );
                                    })()}
                                </div>
                            </div>

                            {/* Tabla de Cuotas / Estado de Amortización */}
                            {loadingInstallments ? (
                                <div className="flex flex-col items-center justify-center p-12 space-y-2">
                                    <div className="w-6 h-6 border-2 border-[#D9381E] border-t-transparent rounded-full animate-spin"></div>
                                    <p className="text-xs font-mono uppercase text-[#76746E] tracking-wider">Cargando cuotas del cliente...</p>
                                </div>
                            ) : installments.length === 0 ? (
                                <div className="p-8 text-center text-xs text-[#76746E] font-mono">
                                    No hay tabla de cuotas discriminada para esta factura.
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full border-collapse text-left text-xs min-w-[500px]">
                                        <thead>
                                            <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[#76746E] font-mono text-[10px] uppercase font-bold tracking-wider">
                                                <th className="p-3">Cuota #</th>
                                                <th className="p-3">Vencimiento</th>
                                                <th className="p-3">Fecha de Pago</th>
                                                <th className="p-3 text-center">Método Pago</th>
                                                <th className="p-3 text-right">Valor Cuota</th>
                                                <th className="p-3 text-right">Abonado</th>
                                                <th className="p-3 text-center">Estado</th>
                                                <th className="p-3 text-right">Acción</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#E2DFD7]">
                                            {installments.map((inst) => {
                                                const amountVal = parseFloat(String(inst.amount || '0'));
                                                const paidVal = parseFloat(String(inst.paid_amount || '0'));
                                                const visualState = getInstallmentVisualState(inst);
                                                const methodMeta = getPaymentMethodMeta(inst.payment_method);
                                                const isFullyPaid = (inst.status || '').toLowerCase() === 'paid';
                                                const isPartiallyPaid = (inst.status || '').toLowerCase() === 'partially_paid';

                                                return (
                                                    <tr key={inst.id} className="hover:bg-[#FAF8F5]/80 transition-colors">
                                                        <td className="p-3 font-mono font-bold text-[#161616]">
                                                            {inst.installment_number === 0 ? 'Abono Inicial' : `Cuota #${inst.installment_number}`}
                                                        </td>
                                                        <td className="p-3 font-mono text-[#76746E]">
                                                            {new Date(inst.due_date).toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: 'numeric' })}
                                                        </td>
                                                        <td className="p-3 font-mono text-xs">
                                                            {inst.paid_at ? (
                                                                <span title={new Date(inst.paid_at).toLocaleString('es-CO')} className="text-[#137333] font-medium inline-flex items-center gap-1">
                                                                    <span className="material-symbols-outlined text-[13px]">check_circle</span>
                                                                    {new Date(inst.paid_at).toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: 'numeric' })}
                                                                </span>
                                                            ) : (
                                                                <span className="text-[#76746E]/50 font-mono">—</span>
                                                            )}
                                                        </td>
                                                        <td className="p-3 text-center">
                                                            {methodMeta ? (
                                                                <span className={`px-2 py-0.5 rounded-none text-[10px] font-mono font-bold uppercase tracking-wider border inline-block ${methodMeta.className}`}>
                                                                    {methodMeta.label}
                                                                </span>
                                                            ) : (
                                                                <span className="text-[#76746E]/50 font-mono">—</span>
                                                            )}
                                                        </td>
                                                        <td className="p-3 text-right font-mono font-bold text-[#161616]">{formatCOP(amountVal)}</td>
                                                        <td className="p-3 text-right font-mono font-bold text-[#137333]">{formatCOP(paidVal)}</td>
                                                        <td className="p-3 text-center">
                                                            <span className={`px-2 py-0.5 rounded-none text-[9px] font-mono font-bold uppercase tracking-wider border ${visualState.className}`}>
                                                                {visualState.label}
                                                            </span>
                                                        </td>
                                                        <td className="p-3 text-right">
                                                            <div className="flex items-center justify-end gap-1.5">
                                                                {!isFullyPaid && !isPartiallyPaid && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleOpenPayModal(inst)}
                                                                        className="px-2.5 py-1 bg-[#161616] hover:bg-[#2b2b2b] text-[#F6F4EE] text-[10px] font-mono font-bold rounded-none transition-colors cursor-pointer inline-flex items-center gap-1 shadow-xs uppercase tracking-wider border-0"
                                                                        title="Liquidar o abonar cuota"
                                                                    >
                                                                        <span className="material-symbols-outlined text-[12px]">point_of_sale</span>
                                                                        Recibir Pago
                                                                    </button>
                                                                )}
                                                                {!isFullyPaid && selectedInvoice.customer_phone && (
                                                                    <a
                                                                        href={generateWhatsAppReminderLink(selectedInvoice, inst)}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="p-1 bg-white hover:bg-[#E8F5E9] text-[#137333] border border-[#137333]/30 rounded-none transition-colors cursor-pointer inline-flex items-center justify-center shadow-xs"
                                                                        title="Enviar recordatorio de cobro por WhatsApp"
                                                                    >
                                                                        <span className="material-symbols-outlined text-[14px]">chat</span>
                                                                    </a>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="flex flex-col items-center justify-center py-20 text-[#76746E] space-y-2 text-center">
                            <span className="material-symbols-outlined text-4xl text-[#76746E]/40">payments</span>
                            <p className="font-serif text-sm font-bold text-[#161616]">Selecciona una factura financiada</p>
                            <p className="text-xs text-[#76746E] font-mono">Haz clic en una factura de la izquierda para ver y liquidar sus cuotas.</p>
                        </div>
                    )}
                </div>
            </div>

            {/* Modal de Transacción sobre Cuota */}
            {selectedInvoice && selectedInstallment && (
                <PaymentInstallmentModal
                    isOpen={showPayModal}
                    onClose={() => setShowPayModal(false)}
                    clientId={clientId}
                    invoice={selectedInvoice}
                    installment={selectedInstallment}
                    onPaymentSuccess={handlePaymentSuccess}
                />
            )}
        </div>
    );
};

export default LinkCartera;
