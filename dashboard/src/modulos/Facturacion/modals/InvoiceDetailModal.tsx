import React from 'react';
import { createPortal } from 'react-dom';
import type { Invoice } from '../types/invoice.types';
import { formatPrice } from '../functions/invoiceCalculators';
import { formatLocalDate } from '../../../utils/dateTime';
import { getPaymentMethodMeta } from '../../../utils/paymentMethodBadge';

export interface InvoiceDetailModalProps {
    isOpen: boolean;
    selectedInvoice: Invoice | null;
    invoiceDetail: any | null;
    loadingDetail: boolean;
    receiptInputUrl: string;
    setReceiptInputUrl: (val: string) => void;
    isUpdatingReceipt: boolean;
    employees: any[];
    generatingElectronicId: string | null;
    emailPreviewLoading: boolean;
    onClose: () => void;
    onAssignSeller: (invoiceId: string, sellerId: string) => void;
    onSaveReceiptUrl: () => void;
    onOpenLightbox: (url: string) => void;
    onSendWhatsApp: (invoice: Invoice) => void;
    onOpenEmailPreview: (invoice: Invoice) => void;
    onPrintInvoice: (invoice: Invoice) => void;
    onPrintPOS: (invoiceId: string) => void;
    onOpenAnnulModal: (invoice: Invoice) => void;
    onGenerateElectronicInvoice: (invoiceId: string) => void;
    readOnly?: boolean;
}

export const InvoiceDetailModal: React.FC<InvoiceDetailModalProps> = ({
    isOpen,
    selectedInvoice,
    invoiceDetail,
    loadingDetail,
    receiptInputUrl,
    setReceiptInputUrl,
    isUpdatingReceipt,
    employees,
    generatingElectronicId,
    emailPreviewLoading,
    onClose,
    onAssignSeller,
    onSaveReceiptUrl,
    onOpenLightbox,
    onSendWhatsApp,
    onOpenEmailPreview,
    onPrintInvoice,
    onPrintPOS,
    onOpenAnnulModal,
    onGenerateElectronicInvoice,
    readOnly = false
}) => {
    if (!isOpen || !selectedInvoice) return null;

    return createPortal(
        <div className="fixed inset-0 bg-[#161616]/60 backdrop-blur-md flex items-center justify-center z-[9999] p-4 text-left">
            <div className="relative bg-[#F6F4EE] border border-[#161616] w-full max-w-4xl max-h-[90vh] flex flex-col rounded-none shadow-2xl overflow-hidden animate-fade-in">
                
                {/* Header Fijo Sticky del Modal */}
                <div className="sticky top-0 z-30 bg-[#F6F4EE] border-b border-[#E2DFD7] p-5 sm:p-6 flex items-center justify-between shadow-xs shrink-0">
                    <div>
                        <div className="flex items-center gap-3">
                            <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-sans block">DOCUMENTO DE FACTURACIÓN</span>
                            <span className={`px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                selectedInvoice.status === 'paid' ? 'bg-[#E6F4EA] text-[#1E4620] border border-[#A8DADC]' :
                                selectedInvoice.status === 'overdue' ? 'bg-[#FCE8E6] text-[#C5221F] border border-[#F5C6CB]' :
                                'bg-[#FEF7E0] text-[#7A5A00] border border-[#FEEFC3]'
                            }`}>
                                {selectedInvoice.status === ('annulled' as any) || selectedInvoice.status === ('anulada' as any) ? '🚫 ANULADA' : selectedInvoice.status === 'paid' ? 'PAGADO' : selectedInvoice.status === 'overdue' ? 'VENCIDO' : 'PENDIENTE'}
                            </span>
                        </div>
                        <h2 className="text-2xl sm:text-3xl font-serif font-normal text-[#161616] mt-1">
                            Factura #{selectedInvoice.invoice_number}
                        </h2>
                        <p className="text-xs text-[#6B6862] mt-1">
                            Emisión: {new Date(selectedInvoice.created_at || Date.now()).toLocaleString('es-CO')} | Vencimiento: {new Date(selectedInvoice.due_date).toLocaleDateString('es-CO')}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-[#161616] hover:text-[#D9381E] text-3xl font-light cursor-pointer border-0 bg-transparent leading-none"
                    >
                        &times;
                    </button>
                </div>

                {/* Cuerpo Escroleable del Modal */}
                <div className="p-5 sm:p-6 overflow-y-auto custom-scrollbar space-y-5 flex-grow bg-[#F6F4EE]">
                    {/* INFORMACIÓN DEL CLIENTE & CONDICIONES */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
                            <h3 className="font-serif text-lg text-[#161616] border-b border-[#E2DFD7] pb-2 font-normal flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[18px] text-[#D9381E]">person</span>
                                Información del Cliente
                            </h3>
                            <div className="text-xs space-y-2 text-[#6B6862]">
                                <p><strong className="text-[#161616]">Nombre:</strong> {selectedInvoice.customer_name}</p>
                                <p><strong className="text-[#161616]">Documento:</strong> {selectedInvoice.customer_document_type || 'CC'} {selectedInvoice.customer_document_number || 'N/A'}</p>
                                <p><strong className="text-[#161616]">WhatsApp:</strong> <span className="font-mono text-[#161616]">+{selectedInvoice.customer_phone}</span></p>
                                <p><strong className="text-[#161616]">Email:</strong> <span className="font-mono text-[#161616]">{selectedInvoice.customer_email || 'Sin correo'}</span></p>
                                {selectedInvoice.customer_address && (
                                    <p className="border-t border-[#E2DFD7] pt-2"><strong className="text-[#161616]">Dirección:</strong> {selectedInvoice.customer_address}</p>
                                )}
                            </div>
                        </div>

                        <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
                            <h3 className="font-serif text-lg text-[#161616] border-b border-[#E2DFD7] pb-2 font-normal flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[18px] text-[#D9381E]">local_shipping</span>
                                Condiciones de Pago & Logística
                            </h3>
                            <div className="text-xs space-y-2 text-[#6B6862]">
                                <p className="flex items-center gap-2">
                                    <strong className="text-[#161616]">Método de Pago:</strong> 
                                    <span className="uppercase font-bold bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] px-2 py-0.5 text-[10px]">
                                        {selectedInvoice.payment_method || 'Efectivo'}
                                    </span>
                                </p>
                                {(() => {
                                    const initInst = invoiceDetail?.installments?.find(
                                        (inst: any) => inst.installment_number === 0 && parseFloat(inst.paid_amount || '0') > 0
                                    );
                                    const initMethodMeta = getPaymentMethodMeta(initInst?.payment_method);
                                    if (!initMethodMeta) return null;
                                    return (
                                        <p className="flex items-center gap-2">
                                            <strong className="text-[#161616]">Abono Inicial:</strong>
                                            <span className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap ${initMethodMeta.className}`}>
                                                {initMethodMeta.label}
                                            </span>
                                        </p>
                                    );
                                })()}
                                <p className="flex items-center gap-2">
                                    <strong className="text-[#161616]">Estado:</strong>
                                    <span className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                                        selectedInvoice.status === 'paid' ? 'bg-[#E6F4EA] text-[#1E4620] border-[#A8DADC]' :
                                        selectedInvoice.status === 'overdue' ? 'bg-[#FCE8E6] text-[#C5221F] border-[#F5C6CB]' :
                                        'bg-[#FEF7E0] text-[#7A5A00] border-[#FEEFC3]'
                                    }`}>
                                        {selectedInvoice.status === 'paid' ? 'PAGADO' : selectedInvoice.status === 'overdue' ? 'MORA' : 'PENDIENTE'}
                                    </span>
                                </p>
                                {selectedInvoice.status === 'paid' && selectedInvoice.paid_at && (
                                    <p className="flex items-center gap-1.5 text-[#1E4620] font-medium">
                                        <span className="material-symbols-outlined text-[15px]">event_available</span>
                                        <strong className="text-[#161616]">Fecha de Pago:</strong>
                                        <span className="font-mono">{formatLocalDate(selectedInvoice.paid_at)}</span>
                                    </p>
                                )}
                                {selectedInvoice.transfer_bank && (
                                    <p><strong className="text-[#161616]">Banco Origen:</strong> {selectedInvoice.transfer_bank}</p>
                                )}
                                {selectedInvoice.transfer_destination_account && (
                                    <p><strong className="text-[#161616]">Cuenta Destino:</strong> {selectedInvoice.transfer_destination_account}</p>
                                )}
                                {selectedInvoice.installments_count && selectedInvoice.installments_count > 1 && (
                                    <p><strong className="text-[#161616]">Plan Cuotas:</strong> {selectedInvoice.installments_count} cuotas ({selectedInvoice.installment_frequency})</p>
                                )}
                                <p><strong className="text-[#161616]">Logística:</strong> {selectedInvoice.delivery_method === 'domicilio' ? '🚚 Envío a Domicilio' : '🏪 Entrega en Tienda / Local'}</p>
                                {selectedInvoice.delivery_address && (
                                    <p><strong className="text-[#161616]">Dirección Envío:</strong> {selectedInvoice.delivery_address}</p>
                                )}

                                <div className="border-t border-[#E2DFD7] pt-2 mt-2 space-y-1.5">
                                    <div className="flex items-center justify-between text-xs">
                                        <strong className="text-[#161616]">Vendedor Asignado:</strong>
                                        <span className="text-[#D9381E] font-bold">{selectedInvoice.seller_name || 'Sin asignar'}</span>
                                    </div>
                                    <select
                                        value={selectedInvoice.seller_employee_id || ''}
                                        onChange={(e) => onAssignSeller(selectedInvoice.id, e.target.value)}
                                        className="w-full bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] outline-none focus:border-[#161616] cursor-pointer font-medium rounded-none"
                                    >
                                        <option value="">-- Cambiar / Asignar Vendedor --</option>
                                        {employees.map(emp => (
                                            <option key={emp.id} value={emp.id}>
                                                👤 {emp.name} {emp.last_name || ''} ({emp.role})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* COMPROBANTE ADJUNTO */}
                    <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
                        <h3 className="font-serif text-lg text-[#161616] border-b border-[#E2DFD7] pb-2 font-normal flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[18px] text-[#D9381E]">receipt</span>
                            Comprobante de Pago / Soporte de Transferencia
                        </h3>

                        {selectedInvoice.payment_receipt_url ? (
                            <div className="flex items-center gap-4">
                                <img
                                    src={selectedInvoice.payment_receipt_url}
                                    alt="Comprobante"
                                    onClick={() => onOpenLightbox(selectedInvoice.payment_receipt_url || '')}
                                    className="w-20 h-20 object-cover border border-[#E2DFD7] cursor-pointer hover:border-[#161616] transition"
                                    title="Clic para ampliar"
                                />
                                <div className="text-xs space-y-1">
                                    <p className="text-[#1E4620] font-bold flex items-center gap-1">
                                        <span className="material-symbols-outlined text-[16px]">check_circle</span> Comprobante Adjunto
                                    </p>
                                    <a
                                        href={selectedInvoice.payment_receipt_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#D9381E] hover:underline font-mono text-[11px] block font-bold"
                                    >
                                        Ver foto en tamaño completo ↗
                                    </a>
                                </div>
                            </div>
                        ) : (
                            <p className="text-xs text-[#6B6862] italic">No hay comprobante de pago adjunto aún a esta factura.</p>
                        )}

                        <div className="flex gap-2 pt-2 border-t border-[#E2DFD7]">
                            <input
                                type="text"
                                placeholder="Pegar URL o enlace de la foto del comprobante..."
                                value={receiptInputUrl}
                                onChange={(e) => setReceiptInputUrl(e.target.value)}
                                className="flex-grow bg-white border border-[#E2DFD7] px-3 py-2 text-xs text-[#161616] outline-none focus:border-[#161616] font-medium rounded-none"
                            />
                            <button
                                type="button"
                                onClick={onSaveReceiptUrl}
                                disabled={isUpdatingReceipt || !receiptInputUrl.trim()}
                                className="bg-[#161616] hover:bg-[#333333] text-white text-xs font-bold px-4 py-2 rounded-none transition disabled:opacity-50 cursor-pointer shrink-0 uppercase tracking-wider border-0"
                            >
                                {isUpdatingReceipt ? 'Guardando...' : 'Guardar Comprobante'}
                            </button>
                        </div>
                    </div>

                    {/* DETALLE DE ÍTEMS COMPRADOS */}
                    <div className="space-y-3">
                        <h3 className="font-serif text-lg text-[#161616] border-b border-[#E2DFD7] pb-2 font-normal flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[18px] text-[#D9381E]">shopping_bag</span>
                            Productos e Ítems de la Factura
                        </h3>
                        {loadingDetail ? (
                            <div className="py-6 text-center text-xs text-[#6B6862] animate-pulse">Cargando productos de la factura...</div>
                        ) : invoiceDetail?.items?.length > 0 ? (
                            <div className="bg-white overflow-hidden border border-[#E2DFD7]">
                                <table className="w-full text-left text-xs border-collapse">
                                    <thead>
                                        <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[#6B6862] uppercase font-bold tracking-wider text-[11px]">
                                            <th className="p-3">PRODUCTO / DESCRIPCIÓN</th>
                                            <th className="p-3 text-center">CANT.</th>
                                            <th className="p-3 text-right">PRECIO UNIT.</th>
                                            <th className="p-3 text-right">TOTAL</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E2DFD7]">
                                        {invoiceDetail.items.map((item: any) => (
                                            <tr key={item.id} className="hover:bg-[#FAF8F5]">
                                                <td className="p-3">
                                                    <p className="font-bold text-[#161616]">{item.product_name || item.inventory_name}</p>
                                                    {item.product_type === 'optical_lens' && (
                                                        <div className="flex gap-1.5 mt-1 flex-wrap">
                                                            {item.lens_design && <span className="bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] text-[9px] px-1.5 py-0.5 font-mono">Diseño: {item.lens_design}</span>}
                                                            {item.lens_material && <span className="bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] text-[9px] px-1.5 py-0.5 font-mono">Mat: {item.lens_material}</span>}
                                                            {item.lens_treatment && <span className="bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] text-[9px] px-1.5 py-0.5 font-mono">Trat: {item.lens_treatment}</span>}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="p-3 text-center font-mono font-bold text-[#161616]">{item.quantity}</td>
                                                <td className="p-3 text-right font-mono text-[#6B6862]">{formatPrice(parseFloat(item.price))}</td>
                                                <td className="p-3 text-right font-bold text-[#161616] font-mono">{formatPrice(parseFloat(item.price) * item.quantity)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <p className="text-xs text-[#6B6862] italic">No se encontraron ítems detallados.</p>
                        )}
                    </div>

                    {/* TABLA DE CUOTAS / AMORTIZACIÓN SI ES A CRÉDITO */}
                    {invoiceDetail?.installments && invoiceDetail.installments.length > 0 && (
                        <div className="space-y-3">
                            <h3 className="font-serif text-lg text-[#161616] border-b border-[#E2DFD7] pb-2 font-normal flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[18px] text-[#D9381E]">calendar_month</span>
                                Plan de Cuotas & Registro de Pagos
                            </h3>
                            <div className="bg-white overflow-hidden border border-[#E2DFD7]">
                                <table className="w-full text-left text-xs border-collapse">
                                    <thead>
                                        <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[#6B6862] uppercase font-bold tracking-wider text-[11px]">
                                            <th className="p-3 whitespace-nowrap">CUOTA</th>
                                            <th className="p-3 whitespace-nowrap">VENCIMIENTO</th>
                                            <th className="p-3 whitespace-nowrap">FECHA DE PAGO</th>
                                            <th className="p-3 text-right whitespace-nowrap">VALOR</th>
                                            <th className="p-3 text-right whitespace-nowrap">ABONADO</th>
                                            <th className="p-3 text-center whitespace-nowrap">ESTADO</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E2DFD7]">
                                        {invoiceDetail.installments.map((inst: any) => {
                                            const methodMeta = getPaymentMethodMeta(inst.payment_method);
                                            return (
                                            <tr key={inst.id} className="hover:bg-[#FAF8F5]">
                                                <td className="p-3 font-mono font-bold text-[#161616] whitespace-nowrap">
                                                    {inst.installment_number === 0 ? 'Abono Inicial' : `Cuota #${inst.installment_number}`}
                                                </td>
                                                <td className="p-3 font-mono text-[#6B6862] whitespace-nowrap">
                                                    {formatLocalDate(inst.due_date)}
                                                </td>
                                                <td className="p-3 font-mono text-xs">
                                                    {(inst.paid_at || methodMeta) ? (
                                                        <div className="flex flex-col items-start gap-1">
                                                            {inst.paid_at ? (
                                                                <span title={new Date(inst.paid_at).toLocaleString('es-CO')} className="text-[#1E4620] font-medium inline-flex items-center gap-1 whitespace-nowrap">
                                                                    <span className="material-symbols-outlined text-[13px]">check_circle</span>
                                                                    {formatLocalDate(inst.paid_at)}
                                                                </span>
                                                            ) : (
                                                                <span className="text-[#6B6862]/50 font-mono whitespace-nowrap">—</span>
                                                            )}
                                                            {methodMeta && (
                                                                <span className={`px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider border whitespace-nowrap ${methodMeta.className}`}>
                                                                    {methodMeta.label}
                                                                </span>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="text-[#6B6862]/50 font-mono">—</span>
                                                    )}
                                                </td>
                                                <td className="p-3 text-right font-mono font-bold text-[#161616] whitespace-nowrap">
                                                    {formatPrice(parseFloat(inst.amount))}
                                                </td>
                                                <td className="p-3 text-right font-mono font-bold text-[#1E4620]">
                                                    {formatPrice(parseFloat(inst.paid_amount || '0'))}
                                                </td>
                                                <td className="p-3 text-center">
                                                    <span className={`px-2 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider border ${
                                                        inst.status === 'paid' 
                                                            ? 'bg-[#E6F4EA] text-[#1E4620] border-[#A8DADC]' 
                                                            : inst.status === 'partially_paid'
                                                                ? 'bg-[#FEF7E0] text-[#7A5A00] border-[#FEEFC3]'
                                                                : new Date(inst.due_date) < new Date()
                                                                    ? 'bg-[#FCE8E6] text-[#C5221F] border-[#F5C6CB]'
                                                                    : 'bg-[#FEF7E0] text-[#7A5A00] border-[#FEEFC3]'
                                                    }`}>
                                                        {inst.status === 'paid' ? 'PAGADO' : inst.status === 'partially_paid' ? 'ABONADO' : new Date(inst.due_date) < new Date() ? 'VENCIDO' : 'PENDIENTE'}
                                                    </span>
                                                </td>
                                            </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>

                {/* Pie Fijo Sticky del Modal con Grid de Botones Wabi-Sabi */}
                <div className="sticky bottom-0 z-30 bg-[#F6F4EE] border-t border-[#E2DFD7] p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-lg shrink-0">
                    <div className="shrink-0 min-w-[160px]">
                        <p className="text-xs text-[#6B6862]">
                            Envío Domicilio: <span className="font-semibold text-[#161616]">{formatPrice(parseFloat(selectedInvoice.delivery_fee || '0'))}</span>
                        </p>
                        <span className="text-[10px] text-[#6B6862] uppercase font-bold tracking-wider mt-0.5 block">TOTAL FACTURA</span>
                        <p className="text-2xl sm:text-3xl font-serif font-normal text-[#D9381E] font-mono tracking-tight">
                            {formatPrice(parseFloat(selectedInvoice.total_amount) + parseFloat(selectedInvoice.delivery_fee || '0'))}
                        </p>
                        {['credito', 'crédito', 'cuotas'].includes((selectedInvoice.payment_method || '').toLowerCase()) && (
                            <div className="text-xs font-mono mt-1 space-y-0.5">
                                <div className="text-[#137333] font-semibold">
                                    Abono: {formatPrice(selectedInvoice.total_paid || 0)}
                                </div>
                                <div className={`font-bold ${((parseFloat(selectedInvoice.total_amount) - Number(selectedInvoice.total_paid || 0)) > 0) ? 'text-[#C5221F]' : 'text-[#137333]'}`}>
                                    Saldo: {formatPrice(selectedInvoice.balance_due !== undefined ? selectedInvoice.balance_due : Math.max(0, parseFloat(selectedInvoice.total_amount) - Number(selectedInvoice.total_paid || 0)))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Grid 2x3 de Botones de Acción */}
                    <div className="grid grid-cols-3 gap-2 max-w-[460px] shrink-0 w-full sm:w-auto">
                        <button
                            type="button"
                            onClick={() => onSendWhatsApp(selectedInvoice)}
                            className="bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] font-semibold text-[11px] py-2 px-2.5 rounded-none transition cursor-pointer flex items-center justify-center gap-1 truncate uppercase tracking-wider"
                            title="Enviar factura por WhatsApp"
                        >
                            <span className="material-symbols-outlined text-[14px] text-emerald-600 shrink-0">chat</span>
                            <span className="truncate">WhatsApp</span>
                        </button>

                        <button
                            type="button"
                            disabled={emailPreviewLoading}
                            onClick={() => onOpenEmailPreview(selectedInvoice)}
                            className="bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] font-semibold text-[11px] py-2 px-2.5 rounded-none transition cursor-pointer flex items-center justify-center gap-1 truncate uppercase tracking-wider disabled:opacity-50"
                            title="Ver Vista Previa y Enviar por Correo Electrónico"
                        >
                            <span className={`material-symbols-outlined text-[14px] text-blue-600 shrink-0 ${emailPreviewLoading ? 'animate-spin' : ''}`}>
                                {emailPreviewLoading ? 'sync' : 'mail'}
                            </span>
                            <span className="truncate">{emailPreviewLoading ? 'Cargando...' : 'Email'}</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => onPrintInvoice(selectedInvoice)}
                            className="bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] font-semibold text-[11px] py-2 px-2.5 rounded-none transition cursor-pointer flex items-center justify-center gap-1 truncate uppercase tracking-wider"
                        >
                            <span className="material-symbols-outlined text-[14px] shrink-0">print</span>
                            <span className="truncate">Imprimir (80mm)</span>
                        </button>

                        {!readOnly && selectedInvoice.status !== ('annulled' as any) && selectedInvoice.status !== ('anulada' as any) && (
                            <button
                                type="button"
                                onClick={() => onOpenAnnulModal(selectedInvoice)}
                                className="bg-white hover:bg-red-50 border border-[#E2DFD7] hover:border-[#D9381E] text-[#D9381E] font-semibold text-[11px] py-2 px-2.5 rounded-none transition cursor-pointer flex items-center justify-center gap-1 truncate uppercase tracking-wider"
                                title="Anular Factura"
                            >
                                <span className="material-symbols-outlined text-[14px] shrink-0">block</span>
                                <span className="truncate">Anular</span>
                            </button>
                        )}

                        {!selectedInvoice.cufe ? (
                            !readOnly ? (
                                <button
                                    type="button"
                                    disabled={generatingElectronicId === selectedInvoice.id}
                                    onClick={() => onGenerateElectronicInvoice(selectedInvoice.id)}
                                    className="bg-[#D9381E] hover:bg-[#b82e18] text-white font-bold text-[11px] py-2 px-2.5 rounded-none transition cursor-pointer flex items-center justify-center gap-1 shadow-sm disabled:opacity-50 truncate uppercase tracking-wider border-0"
                                    title="Emitir factura electrónica DIAN oficial"
                                >
                                    <span className="material-symbols-outlined text-[14px] shrink-0">bolt</span>
                                    <span className="truncate">{generatingElectronicId === selectedInvoice.id ? 'Emitiendo...' : 'Factura DIAN'}</span>
                                </button>
                            ) : null
                        ) : (
                            <div 
                                className="bg-[#E6F4EA] text-[#1E4620] border border-[#A8DADC] font-bold text-[11px] py-2 px-2.5 rounded-none flex items-center justify-center gap-1 select-none truncate uppercase tracking-wider"
                                title="Factura validada ante la DIAN"
                            >
                                <span className="material-symbols-outlined text-[14px] shrink-0">verified</span>
                                <span className="truncate">DIAN OK</span>
                            </div>
                        )}

                        {selectedInvoice.external_pdf_url && (
                            <a
                                href={selectedInvoice.external_pdf_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] font-semibold text-[11px] py-2 px-2.5 rounded-none transition flex items-center justify-center gap-1 truncate uppercase tracking-wider no-underline"
                                title="Descargar PDF DIAN oficial"
                            >
                                <span className="material-symbols-outlined text-[14px] shrink-0 text-[#D9381E]">picture_as_pdf</span>
                                <span className="truncate">PDF DIAN</span>
                            </a>
                        )}

                        {selectedInvoice.external_xml_url && (
                            <a
                                href={selectedInvoice.external_xml_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] font-semibold text-[11px] py-2 px-2.5 rounded-none transition flex items-center justify-center gap-1 truncate uppercase tracking-wider no-underline"
                                title="Descargar archivo XML DIAN"
                            >
                                <span className="material-symbols-outlined text-[14px] shrink-0 text-[#1E4620]">code</span>
                                <span className="truncate">XML DIAN</span>
                            </a>
                        )}

                        <button
                            type="button"
                            onClick={() => onPrintPOS(selectedInvoice.id)}
                            className="bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] font-semibold text-[11px] py-2 px-2.5 rounded-none transition cursor-pointer flex items-center justify-center gap-1 truncate uppercase tracking-wider"
                        >
                            <span className="material-symbols-outlined text-[14px] shrink-0">receipt_long</span>
                            <span className="truncate">POS (80mm)</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                window.dispatchEvent(
                                    new CustomEvent('frant:open-support-ai', {
                                        detail: { invoiceNumber: selectedInvoice.invoice_number },
                                    })
                                );
                                onClose();
                            }}
                            className="bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FB923C]/50 text-[#C2410C] font-bold text-[11px] py-2 px-2.5 rounded-none transition cursor-pointer flex items-center justify-center gap-1 truncate uppercase tracking-wider"
                            title="Reportar error de fecha, monto o duplicado a Soporte IA"
                        >
                            <span className="material-symbols-outlined text-[14px] shrink-0">support_agent</span>
                            <span className="truncate">Reportar Error</span>
                        </button>

                        <button
                            type="button"
                            onClick={onClose}
                            className="bg-[#161616] hover:bg-[#333333] border-0 text-white font-semibold text-[11px] py-2 px-2.5 rounded-none transition cursor-pointer text-center truncate uppercase tracking-wider"
                        >
                            Cerrar
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};
