import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import type { BankAccountOption, InvoiceItemInput, Product } from '../types/invoice.types';
import { formatPrice } from '../functions/invoiceCalculators';
import {
    resolveStoreVertical,
    RestaurantStep1Fields,
    RestaurantTotalsBreakdown,
    RestaurantBillingModal,
    OpticaStep2Actions,
    OpticaItemFields,
    OpticaItemSummary,
    RetailStep2Badge
} from '../verticals';

export interface CreateInvoiceModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (e: React.FormEvent) => void;
    onRefresh?: () => void;
    
    // Stepper
    formStep: number;
    setFormStep: (step: number) => void;
    
    // Cliente
    invoiceNumber: string;
    setInvoiceNumber: (num: string) => void;
    issueDate: string;
    setIssueDate: (date: string) => void;
    customerName: string;
    setCustomerName: (name: string) => void;
    customerPhone: string;
    setCustomerPhone: (phone: string) => void;
    customerDocumentType: string;
    setCustomerDocumentType: (type: string) => void;
    customerDocumentNumber: string;
    setCustomerDocumentNumber: (num: string) => void;
    customerEmail: string;
    setCustomerEmail: (email: string) => void;
    customerAddress: string;
    setCustomerAddress: (addr: string) => void;
    
    // Autocompletado y Quick Customer
    activeDropdownField: 'name' | 'document' | 'phone' | null;
    setActiveDropdownField: (field: 'name' | 'document' | 'phone' | null) => void;
    renderSuggestions: (queryStr: string, currentFieldVal: string, onSelectNew: () => void) => React.ReactNode;
    openQuickCustomerModal: (prefill?: string) => void;

    // Restaurante
    clientProfile: any;
    tables: any[];
    selectedTableId: string;
    setSelectedTableId: (id: string) => void;
    selectedWaiterId: string;
    setSelectedWaiterId: (id: string) => void;
    taxMode: 'impoconsumo_8' | 'iva_19' | 'exento';
    setTaxMode: (mode: 'impoconsumo_8' | 'iva_19' | 'exento') => void;
    includeTip: boolean;
    setIncludeTip: (inc: boolean) => void;
    tipPercentage: number;
    setTipPercentage: (pct: number) => void;

    // Productos e Items
    products: Product[];
    selectedItems: InvoiceItemInput[];
    barcodeScanInput: string;
    setBarcodeScanInput: (code: string) => void;
    handleBarcodeScan: (e: React.KeyboardEvent<HTMLInputElement>) => void;
    handleItemChange: (index: number, field: keyof InvoiceItemInput, value: any) => void;
    handleSelectProduct: (index: number, sug: any) => void;
    handleRemoveItem: (index: number) => void;
    handleAddItem: () => void;
    handleAddLensServiceItem: () => void;

    // Pago & Financiamiento
    paymentMethod: 'efectivo' | 'transferencia' | 'tarjeta_credito' | 'tarjeta_debito' | 'credito' | 'sistecredito' | 'addi';
    setPaymentMethod: (pm: 'efectivo' | 'transferencia' | 'tarjeta_credito' | 'tarjeta_debito' | 'credito' | 'sistecredito' | 'addi') => void;
    transferBankSelect: string;
    setTransferBankSelect: (b: string) => void;
    setTransferBank: (b: string) => void;
    customTransferBank: string;
    setCustomTransferBank: (b: string) => void;
    transferDestinationAccount: string;
    setTransferDestinationAccount: (acc: string) => void;
    bankAccounts: BankAccountOption[];
    abono: string;
    setAbono: (a: string) => void;
    abonoPaymentMethod: 'efectivo' | 'transferencia' | 'tarjeta_credito' | 'tarjeta_debito' | 'sistecredito' | 'addi';
    setAbonoPaymentMethod: (pm: 'efectivo' | 'transferencia' | 'tarjeta_credito' | 'tarjeta_debito' | 'sistecredito' | 'addi') => void;
    abonoBankAccountId: string;
    setAbonoBankAccountId: (id: string) => void;
    installmentsCount: number | string;
    setInstallmentsCount: (c: number | string) => void;
    installmentFrequency: 'semanal' | 'quincenal' | 'mensual';
    setInstallmentFrequency: (freq: 'semanal' | 'quincenal' | 'mensual') => void;
    firstDueDate: string;
    setFirstDueDate: (d: string) => void;
    dueDate: string;
    setDueDate: (d: string) => void;
    getDefaultFirstDueDate: (freq: 'semanal' | 'quincenal' | 'mensual') => string;

    // Despacho & Notas
    deliveryMethod: 'local' | 'domicilio';
    setDeliveryMethod: (dm: 'local' | 'domicilio') => void;
    deliveryFee: string;
    setDeliveryFee: (fee: string) => void;
    deliveryDate: string;
    setDeliveryDate: (d: string) => void;
    notes: string;
    setNotes: (notes: string) => void;

    // Totales calculados
    subtotalItems: number;
    taxAmount: number;
    tipAmount: number;
    totalAmount: number;
    employees: any[];
    sellerEmployeeId?: string;
    setSellerEmployeeId?: (v: string) => void;
    isSubmitting?: boolean;
    submitError?: string | null;
}

export const CreateInvoiceModal: React.FC<CreateInvoiceModalProps> = ({
    isOpen,
    onClose,
    onSubmit,
    onRefresh,
    formStep,
    setFormStep,
    invoiceNumber,
    setInvoiceNumber,
    issueDate,
    setIssueDate,
    customerName,
    setCustomerName,
    customerPhone,
    setCustomerPhone,
    customerDocumentType,
    setCustomerDocumentType,
    customerDocumentNumber,
    setCustomerDocumentNumber,
    customerEmail,
    setCustomerEmail,
    customerAddress,
    setCustomerAddress,
    activeDropdownField,
    setActiveDropdownField,
    renderSuggestions,
    openQuickCustomerModal,
    clientProfile,
    tables,
    selectedTableId,
    setSelectedTableId,
    selectedWaiterId,
    setSelectedWaiterId,
    taxMode,
    setTaxMode,
    includeTip,
    setIncludeTip,
    tipPercentage,
    setTipPercentage,
    products,
    selectedItems,
    barcodeScanInput,
    setBarcodeScanInput,
    handleBarcodeScan,
    handleItemChange,
    handleSelectProduct,
    handleRemoveItem,
    handleAddItem,
    handleAddLensServiceItem,
    paymentMethod,
    setPaymentMethod,
    transferBankSelect,
    setTransferBankSelect,
    setTransferBank,
    customTransferBank,
    setCustomTransferBank,
    transferDestinationAccount,
    setTransferDestinationAccount,
    bankAccounts,
    abono,
    setAbono,
    abonoPaymentMethod,
    setAbonoPaymentMethod,
    abonoBankAccountId,
    setAbonoBankAccountId,
    installmentsCount,
    setInstallmentsCount,
    installmentFrequency,
    setInstallmentFrequency,
    firstDueDate,
    setFirstDueDate,
    dueDate,
    setDueDate,
    getDefaultFirstDueDate,
    deliveryMethod,
    setDeliveryMethod,
    deliveryFee,
    setDeliveryFee,
    deliveryDate,
    setDeliveryDate,
    notes,
    setNotes,
    subtotalItems,
    taxAmount,
    tipAmount,
    totalAmount,
    employees,
    sellerEmployeeId = '',
    setSellerEmployeeId,
    isSubmitting = false,
    submitError = null
}) => {
    const dropdownRef = useRef<HTMLDivElement>(null);
    const vertical = resolveStoreVertical(clientProfile?.category);

    if (!isOpen) return null;

    // Si el comercio es un Restaurante / Gastronomía, despachar al flujo especializado de Caja Gastronómica
    if (vertical === 'restaurante') {
        return (
            <RestaurantBillingModal
                isOpen={isOpen}
                onClose={onClose}
                clientId={clientProfile?.id || localStorage.getItem('current_client_id') || 'client_test_optica'}
                tables={tables}
                products={products}
                employees={employees}
                initialInvoiceNumber={invoiceNumber}
                onInvoiceCreated={() => {
                    if (onRefresh) {
                        onRefresh();
                    } else {
                        window.dispatchEvent(new CustomEvent('refresh_invoices'));
                    }
                }}
            />
        );
    }

    return createPortal(
        <div className="fixed inset-0 bg-[#161616]/60 backdrop-blur-md z-[9999] flex items-center justify-center p-2 sm:p-4 overflow-hidden text-left">
            <div className="bg-[#F6F4EE] border border-[#161616] w-full max-w-[1280px] max-h-[calc(100vh-2rem)] h-full sm:h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fade-in modal-stepper-mobile">
                
                {/* Header del Modal */}
                <div className="px-5 sm:px-8 py-3.5 border-b border-[#E2DFD7] flex justify-between items-center bg-[#F6F4EE] shrink-0">
                    <div>
                        <span className="text-[10px] sm:text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-sans block">FACTURACIÓN & CAJA POS / DIAN</span>
                        <h3 className="font-serif text-xl sm:text-2xl font-normal text-[#161616] leading-tight">
                            Emitir Factura de Venta POS / DIAN
                        </h3>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-[#161616] hover:text-[#D9381E] text-3xl font-light cursor-pointer border-0 bg-transparent leading-none"
                        title="Cerrar modal"
                    >
                        &times;
                    </button>
                </div>

                {/* Indicador Stepper de Pasos Wabi-Sabi */}
                <div className="px-4 py-2.5 bg-[#FAF8F5] border-b border-[#E2DFD7] flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-1.5 sm:gap-3 overflow-x-auto w-full custom-scrollbar pb-1">
                        <button
                            type="button"
                            onClick={() => setFormStep(1)}
                            className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition flex items-center gap-1.5 shrink-0 ${
                                formStep === 1
                                    ? 'bg-[#161616] text-white border-[#161616]'
                                    : formStep > 1
                                    ? 'bg-[#EAE6DF] text-[#161616] border-[#E2DFD7]'
                                    : 'bg-white text-[#6B6862] border-[#E2DFD7]'
                            }`}
                        >
                            <span className="w-4 h-4 rounded-full bg-[#D9381E] text-white text-[9px] flex items-center justify-center font-mono font-bold">1</span>
                            <span>1. Cliente</span>
                        </button>

                        <span className="text-[#E2DFD7] font-bold text-xs shrink-0">→</span>

                        <button
                            type="button"
                            onClick={() => setFormStep(2)}
                            className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition flex items-center gap-1.5 shrink-0 ${
                                formStep === 2
                                    ? 'bg-[#161616] text-white border-[#161616]'
                                    : formStep > 2
                                    ? 'bg-[#EAE6DF] text-[#161616] border-[#E2DFD7]'
                                    : 'bg-white text-[#6B6862] border-[#E2DFD7]'
                            }`}
                        >
                            <span className="w-4 h-4 rounded-full bg-[#D9381E] text-white text-[9px] flex items-center justify-center font-mono font-bold">2</span>
                            <span>2. Productos ({selectedItems.filter(i => i.productId || i.productName).length})</span>
                        </button>

                        <span className="text-[#E2DFD7] font-bold text-xs shrink-0">→</span>

                        <button
                            type="button"
                            onClick={() => setFormStep(3)}
                            className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition flex items-center gap-1.5 shrink-0 ${
                                formStep === 3
                                    ? 'bg-[#161616] text-white border-[#161616]'
                                    : formStep > 3
                                    ? 'bg-[#EAE6DF] text-[#161616] border-[#E2DFD7]'
                                    : 'bg-white text-[#6B6862] border-[#E2DFD7]'
                            }`}
                        >
                            <span className="w-4 h-4 rounded-full bg-[#D9381E] text-white text-[9px] flex items-center justify-center font-mono font-bold">3</span>
                            <span>3. Pago & Envío</span>
                        </button>

                        <span className="text-[#E2DFD7] font-bold text-xs shrink-0">→</span>

                        <button
                            type="button"
                            onClick={() => setFormStep(4)}
                            className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition flex items-center gap-1.5 shrink-0 ${
                                formStep === 4
                                    ? 'bg-[#D9381E] text-white border-[#D9381E]'
                                    : 'bg-white text-[#6B6862] border-[#E2DFD7]'
                            }`}
                        >
                            <span className="w-4 h-4 rounded-full bg-white text-[#161616] text-[9px] flex items-center justify-center font-mono font-bold">4</span>
                            <span>4. Confirmar & Emitir</span>
                        </button>
                    </div>
                </div>

                {/* Contenido Dinámico según el Paso */}
                <form onSubmit={onSubmit} className="flex-1 flex flex-col overflow-hidden min-h-0">
                    <div className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto custom-scrollbar" ref={dropdownRef}>
                        
                        {/* PASO 1: DATOS DEL CLIENTE */}
                        {formStep === 1 && (
                            <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
                                <div>
                                    <h4 className="font-serif text-xl text-[#161616] border-b border-[#E2DFD7] pb-2 mb-4 font-normal flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2.5">
                                            <span>1. Datos del Cliente / Comprador</span>
                                            <button
                                                type="button"
                                                data-tour="btn-pos-new-customer"
                                                onClick={() => openQuickCustomerModal()}
                                                className="px-2 py-0.5 bg-[#161616] text-[#F6F4EE] hover:bg-[#D9381E] text-[10px] font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-1 border-0"
                                                title="Registrar nuevo cliente sin salir de la factura"
                                            >
                                                <span className="material-symbols-outlined text-[13px]">person_add</span>
                                                + Nuevo Cliente
                                            </button>
                                        </div>
                                        <span className="text-[11px] text-[#6B6862] font-sans font-semibold uppercase tracking-wider">Requerido para DIAN</span>
                                    </h4>
                                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Factura N° *</label>
                                            <input 
                                                type="text" 
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-mono font-bold" 
                                                value={invoiceNumber} 
                                                onChange={(e) => setInvoiceNumber(e.target.value)} 
                                                required 
                                            />
                                        </div>
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Fecha de Emisión *</label>
                                            <input 
                                                type="date" 
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] font-mono outline-none focus:border-[#161616] transition rounded-none font-semibold" 
                                                value={issueDate} 
                                                onChange={(e) => setIssueDate(e.target.value)} 
                                                required 
                                            />
                                        </div>
                                        <div className="flex flex-col gap-1.5 relative">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Nombre del Cliente *</label>
                                            <input 
                                                type="text" 
                                                data-tour="input-pos-customer-name"
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-sans font-semibold w-full" 
                                                value={customerName} 
                                                onChange={(e) => {
                                                    setCustomerName(e.target.value);
                                                    setActiveDropdownField('name');
                                                }}
                                                onFocus={() => setActiveDropdownField('name')}
                                                placeholder="Buscar por nombre o cédula..."
                                                required 
                                            />
                                            {activeDropdownField === 'name' && renderSuggestions(customerName, customerName, () => openQuickCustomerModal(customerName))}
                                        </div>
                                        <div className="flex flex-col gap-1.5 relative">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Documento de Identidad (Opcional)</label>
                                            <div className="flex gap-1.5">
                                                <select 
                                                    className="bg-white border border-[#E2DFD7] px-2.5 text-xs focus:border-[#161616] outline-none text-[#161616] font-bold rounded-none cursor-pointer" 
                                                    value={customerDocumentType} 
                                                    onChange={(e) => setCustomerDocumentType(e.target.value)}
                                                >
                                                    <option value="CC">CC</option>
                                                    <option value="TI">TI</option>
                                                    <option value="NIT">NIT</option>
                                                    <option value="CE">CE</option>
                                                    <option value="PP">PP</option>
                                                </select>

                                                <input 
                                                    type="text" 
                                                    className="w-full bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-mono font-semibold" 
                                                    value={customerDocumentNumber} 
                                                    onChange={(e) => {
                                                        setCustomerDocumentNumber(e.target.value);
                                                        setActiveDropdownField('document');
                                                    }} 
                                                    onFocus={() => setActiveDropdownField('document')}
                                                    placeholder="Número..."
                                                />
                                            </div>
                                            {activeDropdownField === 'document' && renderSuggestions(customerDocumentNumber, customerDocumentNumber, () => openQuickCustomerModal(customerDocumentNumber))}
                                        </div>
                                        <div className="flex flex-col gap-1.5 relative">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">WhatsApp / Teléfono (Opcional)</label>
                                            <input 
                                                type="text" 
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-mono w-full" 
                                                value={customerPhone} 
                                                onChange={(e) => {
                                                    setCustomerPhone(e.target.value);
                                                    setActiveDropdownField('phone');
                                                }} 
                                                onFocus={() => setActiveDropdownField('phone')}
                                                placeholder="57300..."
                                            />
                                            {activeDropdownField === 'phone' && renderSuggestions(customerPhone, customerPhone, () => openQuickCustomerModal(customerPhone))}
                                        </div>
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Correo Electrónico (Opcional)</label>
                                            <input 
                                                type="email" 
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-sans" 
                                                value={customerEmail} 
                                                onChange={(e) => setCustomerEmail(e.target.value)} 
                                                placeholder="cliente@correo.com"
                                            />
                                        </div>
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Dirección de Residencia</label>
                                            <input 
                                                type="text" 
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-sans" 
                                                value={customerAddress} 
                                                onChange={(e) => setCustomerAddress(e.target.value)} 
                                                placeholder="Calle / Carrera / Ciudad..."
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Configuración Aislada Específica de Restaurantes & Gastronomía */}
                                {(vertical as string) === 'restaurante' && (
                                    <RestaurantStep1Fields
                                        tables={tables}
                                        selectedTableId={selectedTableId}
                                        setSelectedTableId={setSelectedTableId}
                                        employees={employees}
                                        selectedWaiterId={selectedWaiterId}
                                        setSelectedWaiterId={setSelectedWaiterId}
                                        taxMode={taxMode}
                                        setTaxMode={setTaxMode}
                                        includeTip={includeTip}
                                        setIncludeTip={setIncludeTip}
                                        tipPercentage={tipPercentage}
                                        setTipPercentage={setTipPercentage}
                                    />
                                )}

                                {/* Botones de Navegación del Paso 1 */}
                                <div className="pt-6 border-t border-[#E2DFD7] flex justify-end">
                                    <button
                                        type="button"
                                        data-tour="btn-pos-step1-next"
                                        onClick={() => setFormStep(2)}
                                        className="bg-[#161616] hover:bg-[#2c2c2c] text-white border-0 px-8 py-3 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer shadow-sm flex items-center gap-2 transition"
                                    >
                                        Siguiente
                                        <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* PASO 2: DETALLE DE PRODUCTOS */}
                        {formStep === 2 && (
                            <div className="space-y-6 max-w-5xl mx-auto animate-fade-in">
                                <h4 className="font-serif text-xl text-[#161616] border-b border-[#E2DFD7] pb-2 mb-4 font-normal">
                                    2. Detalle de la Venta e Inventario
                                </h4>

                                {/* Barcode Fast Scanner Banner */}
                                <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-4 flex flex-col md:flex-row items-center gap-4 justify-between mb-4">
                                    <div className="flex items-center gap-3">
                                        <span className="material-symbols-outlined text-[24px] text-[#D9381E]">barcode_scanner</span>
                                        <div className="text-left">
                                            <p className="text-xs font-bold text-[#161616] uppercase tracking-wider">Lector de Códigos de Barras SKU</p>
                                            <p className="text-[10px] text-[#6B6862]">Dispara tu pistola lectora para cargar artículos físicos al instante</p>
                                        </div>
                                    </div>
                                    <input 
                                        type="text"
                                        placeholder="Escanear SKU / Pistola..."
                                        value={barcodeScanInput}
                                        onChange={(e) => setBarcodeScanInput(e.target.value)}
                                        onKeyDown={handleBarcodeScan}
                                        className="bg-white border border-[#E2DFD7] py-2 px-3 text-xs text-[#161616] focus:border-[#161616] outline-none w-full md:w-72 font-mono uppercase rounded-none"
                                    />
                                </div>

                                {/* Lista de Items */}
                                {vertical === 'retail' && (
                                    <div className="mb-2">
                                        <RetailStep2Badge itemsCount={selectedItems.length} />
                                    </div>
                                )}
                                <div className="space-y-3">
                                    {selectedItems.map((item, index) => (
                                        <div key={index} className="bg-white p-4 border border-[#E2DFD7] space-y-3 transition hover:border-[#161616]">
                                            <div className="grid grid-cols-1 md:grid-cols-[3.4fr_0.7fr_1.2fr_0.7fr_44px] gap-3 items-end">
                                                
                                                {item.productType === 'lens' ? (
                                                    <div className="flex flex-col gap-1 relative">
                                                        <label className="text-[10px] text-[#161616] font-bold uppercase tracking-wider flex items-center gap-1">
                                                            <span className="material-symbols-outlined text-[14px] text-[#D9381E]">visibility</span>
                                                            CONCEPTO DEL SERVICIO DE LENTES
                                                        </label>
                                                        <div className="relative">
                                                            <input
                                                                type="text"
                                                                value={item.productName || 'Servicio de Lentes'}
                                                                onChange={(e) => handleItemChange(index, 'productName', e.target.value)}
                                                                className="bg-[#FAF8F5] border border-[#161616] px-3 py-2.5 text-xs text-[#161616] font-bold outline-none h-10 w-full rounded-none font-sans"
                                                                placeholder="Servicio de Lentes"
                                                            />
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="flex flex-col gap-1 relative">
                                                        <label className="text-[10px] text-[#6B6862] font-bold uppercase tracking-wider">Artículo del Inventario *</label>
                                                        <div className="relative">
                                                            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#6B6862] text-[16px] pointer-events-none">search</span>
                                                            <input
                                                                type="text"
                                                                data-tour="input-pos-product-search"
                                                                placeholder={products.length === 0 ? 'Sin productos en inventario...' : `Buscar entre ${products.length} producto(s)...`}
                                                                value={item.productSearch}
                                                                onChange={(e) => handleItemChange(index, 'productSearch', e.target.value)}
                                                                onBlur={() => setTimeout(() => {
                                                                    if (!item.productId) handleItemChange(index, 'productSearch', '');
                                                                }, 200)}
                                                                className={`bg-white border pl-9 pr-8 py-2.5 text-xs focus:border-[#161616] text-[#161616] outline-none h-10 w-full transition rounded-none font-sans ${
                                                                    item.productId ? 'border-[#161616] font-bold bg-[#FAF8F3]' : 'border-[#E2DFD7]'
                                                                }`}
                                                                autoComplete="off"
                                                            />
                                                            {item.productId && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => { handleItemChange(index, 'productId', ''); handleItemChange(index, 'productSearch', ''); }}
                                                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B6862] hover:text-[#D9381E] transition cursor-pointer border-0 bg-transparent p-0"
                                                                    title="Limpiar selección"
                                                                >
                                                                    <span className="material-symbols-outlined text-[16px]">close</span>
                                                                </button>
                                                            )}
                                                        </div>

                                                        {/* Dropdown de sugerencias de productos */}
                                                        {item.productSearch && !item.productId && (() => {
                                                            const rawQuery = item.productSearch.trim().toLowerCase();
                                                            if (!rawQuery) return null;
                                                            const terms = rawQuery.split(/\s+/).filter(Boolean);

                                                            const suggestions: any[] = [];
                                                            for (const p of products) {
                                                                if (Array.isArray(p.variants) && p.variants.length > 0) {
                                                                    for (const v of p.variants) {
                                                                        const varName = v.variant_name || v.name || v.color || v.options || '';
                                                                        const fullSearchable = `${p.name || ''} ${varName} ${v.sku || p.sku || ''} ${p.brand || ''} ${p.model || ''} ${v.color || p.color || ''} ${v.material || ''} ${v.description || ''}`.toLowerCase();
                                                                        if (terms.every(t => fullSearchable.includes(t))) {
                                                                            suggestions.push({
                                                                                productId: p.id,
                                                                                variantId: v.id || v.variant_id,
                                                                                variantName: varName,
                                                                                displayName: varName ? `${p.name} - Color: ${varName}` : p.name,
                                                                                sku: v.sku || p.sku || undefined,
                                                                                color: v.color || varName || p.color || undefined,
                                                                                brand: p.brand || undefined,
                                                                                material: p.material || undefined,
                                                                                stock: v.stock !== undefined && v.stock !== null ? Number(v.stock) : p.stock,
                                                                                price: v.price ? Number(v.price) : Number(p.price),
                                                                                discountPercentage: p.promo_discount ? Number(p.promo_discount) : 0,
                                                                                categoryId: p.category_id || undefined,
                                                                            });
                                                                        }
                                                                    }
                                                                } else if (p.color && p.color.includes(',')) {
                                                                    const colorList = p.color.split(',').map(c => c.trim()).filter(Boolean);
                                                                    for (const col of colorList) {
                                                                        const fullSearchable = `${p.name || ''} ${col} ${p.sku || ''} ${p.brand || ''} ${p.model || ''} ${p.material || ''} ${p.description || ''}`.toLowerCase();
                                                                        if (terms.every(t => fullSearchable.includes(t))) {
                                                                            suggestions.push({
                                                                                productId: p.id,
                                                                                displayName: `${p.name} - Color: ${col}`,
                                                                                sku: p.sku || undefined,
                                                                                color: col,
                                                                                brand: p.brand || undefined,
                                                                                material: p.material || undefined,
                                                                                stock: p.stock,
                                                                                price: Number(p.price),
                                                                                discountPercentage: p.promo_discount ? Number(p.promo_discount) : 0,
                                                                                categoryId: p.category_id || undefined,
                                                                            });
                                                                        }
                                                                    }
                                                                } else {
                                                                    const fullSearchable = `${p.name || ''} ${p.sku || ''} ${p.brand || ''} ${p.model || ''} ${p.color || ''} ${p.material || ''} ${p.description || ''}`.toLowerCase();
                                                                    if (terms.every(t => fullSearchable.includes(t))) {
                                                                        suggestions.push({
                                                                            productId: p.id,
                                                                            displayName: p.name,
                                                                            sku: p.sku || undefined,
                                                                            color: p.color || undefined,
                                                                            brand: p.brand || undefined,
                                                                            material: p.material || undefined,
                                                                            stock: p.stock,
                                                                            price: Number(p.price),
                                                                            discountPercentage: p.promo_discount ? Number(p.promo_discount) : 0,
                                                                            categoryId: p.category_id || undefined,
                                                                        });
                                                                    }
                                                                }
                                                            }

                                                            if (suggestions.length === 0) return null;

                                                            return (
                                                                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#161616] shadow-2xl z-50 max-h-52 overflow-y-auto divide-y divide-[#E2DFD7] custom-scrollbar">
                                                                    {suggestions.slice(0, 15).map((sug, sIdx) => (
                                                                        <div
                                                                            key={sIdx}
                                                                            data-tour="dropdown-pos-product-option"
                                                                            onMouseDown={(e) => {
                                                                                e.preventDefault();
                                                                                handleSelectProduct(index, sug);
                                                                            }}
                                                                            className="p-2.5 hover:bg-[#FAF8F3] cursor-pointer text-xs transition flex justify-between items-center"
                                                                        >
                                                                            <div>
                                                                                <span className="font-bold text-[#161616] block">{sug.displayName}</span>
                                                                                <span className="text-[10px] text-[#6B6862] font-mono">
                                                                                    {sug.sku ? `SKU: ${sug.sku} • ` : ''}Stock: {sug.stock} unid.
                                                                                </span>
                                                                            </div>
                                                                            <span className="font-mono font-bold text-[#D9381E] text-xs">
                                                                                {formatPrice(sug.price)}
                                                                            </span>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>
                                                )}

                                                <div className="flex flex-col gap-1">
                                                    <label className="text-[10px] text-[#6B6862] font-bold uppercase tracking-wider">Cant. *</label>
                                                    <input
                                                        type="number"
                                                        min="1"
                                                        value={item.quantity}
                                                        onFocus={(e) => e.target.select()}
                                                        onChange={(e) => handleItemChange(index, 'quantity', Math.max(1, parseInt(e.target.value) || 1))}
                                                        className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] font-mono font-bold outline-none h-10 rounded-none text-center"
                                                    />
                                                </div>

                                                <div className="flex flex-col gap-1">
                                                    <label className="text-[10px] text-[#6B6862] font-bold uppercase tracking-wider">Precio Unit. ($) *</label>
                                                    <input
                                                        type="number"
                                                        step="any"
                                                        min="0"
                                                        value={item.price}
                                                        onFocus={(e) => e.target.select()}
                                                        onChange={(e) => handleItemChange(index, 'price', parseFloat(e.target.value) || 0)}
                                                        className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] font-mono font-bold outline-none h-10 rounded-none text-right"
                                                    />
                                                </div>

                                                <div className="flex flex-col gap-1">
                                                    <label className="text-[10px] text-[#6B6862] font-bold uppercase tracking-wider">Dto. (%)</label>
                                                    <input
                                                        type="number"
                                                        step="any"
                                                        min="0"
                                                        max="100"
                                                        value={item.discountPercentage || 0}
                                                        onFocus={(e) => e.target.select()}
                                                        onChange={(e) => handleItemChange(index, 'discountPercentage', Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                                                        className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] font-mono font-bold outline-none h-10 rounded-none text-center"
                                                    />
                                                </div>

                                                <div>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveItem(index)}
                                                        disabled={selectedItems.length === 1}
                                                        className="w-11 h-10 bg-white border border-[#E2DFD7] text-[#6B6862] hover:text-[#D9381E] hover:border-[#D9381E] flex items-center justify-center transition cursor-pointer disabled:opacity-30 rounded-none"
                                                        title="Eliminar fila"
                                                    >
                                                        <span className="material-symbols-outlined text-[18px]">delete</span>
                                                    </button>
                                                </div>
                                            </div>

                                            {vertical === 'optica' && (
                                                <OpticaItemFields
                                                    item={item}
                                                    index={index}
                                                    handleItemChange={handleItemChange}
                                                />
                                            )}
                                        </div>
                                    ))}
                                </div>

                                <div data-tour="btn-pos-add-item-or-lens" className="pt-3 flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        onClick={handleAddItem}
                                        className="bg-white border border-[#E2DFD7] hover:border-[#161616] hover:bg-[#FAF8F5] text-[#161616] text-xs font-bold py-2.5 px-4 rounded-none flex items-center gap-1.5 cursor-pointer transition uppercase tracking-wider"
                                    >
                                        <span className="material-symbols-outlined text-[16px] text-[#D9381E]">add_circle</span>
                                        + AGREGAR OTRO PRODUCTO / LÍNEA
                                    </button>
                                    {vertical === 'optica' && (
                                        <OpticaStep2Actions onAddLensService={handleAddLensServiceItem} />
                                    )}
                                </div>

                                {/* Botones de Navegación del Paso 2 */}
                                <div className="pt-6 border-t border-[#E2DFD7] flex justify-between items-center">
                                    <button
                                        type="button"
                                        onClick={() => setFormStep(1)}
                                        className="bg-white border border-[#E2DFD7] hover:border-[#161616] text-[#161616] px-5 py-2.5 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer flex items-center gap-1.5 transition"
                                    >
                                        <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                                        Atrás
                                    </button>
                                    <button
                                        type="button"
                                        data-tour="btn-pos-step2-next"
                                        onClick={() => setFormStep(3)}
                                        className="bg-[#161616] hover:bg-[#2c2c2c] text-white border-0 px-8 py-3 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer shadow-sm flex items-center gap-2 transition"
                                    >
                                        Siguiente
                                        <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* PASO 3: CONDICIONES DE PAGO Y DESPACHO */}
                        {formStep === 3 && (
                            <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
                                <h4 className="font-serif text-xl text-[#161616] border-b border-[#E2DFD7] pb-2 mb-4 font-normal">
                                    3. Pago, Cuotas y Logística de Entrega
                                </h4>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="bg-white p-5 border border-[#E2DFD7] space-y-4">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#161616] block border-b border-[#E2DFD7] pb-2">
                                            Método de Pago & Financiamiento
                                        </span>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Método de Pago *</label>
                                            <select 
                                                data-tour="select-pos-payment-method"
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-bold cursor-pointer"
                                                value={paymentMethod}
                                                onChange={(e) => setPaymentMethod(e.target.value as any)}
                                            >
                                                <option value="efectivo">💵 Efectivo (Contado)</option>
                                                <option value="transferencia">📲 Transferencia Nequi / Bancolombia / Daviplata</option>
                                                <option value="tarjeta_credito">💳 Tarjeta de Crédito / Débito (Datáfono)</option>
                                                <option value="sistecredito">🛍️ Sistecrédito</option>
                                                <option value="addi">⚡ Addi</option>
                                                <option value="credito">📄 Crédito Directo (Pago a Cuotas)</option>
                                            </select>
                                        </div>

                                        {employees.length > 0 && setSellerEmployeeId && (
                                            <div className="flex flex-col gap-1.5">
                                                <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">
                                                    Asesor / Vendedor Responsable
                                                </label>
                                                <select
                                                    className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-semibold outline-none focus:border-[#161616] transition rounded-none cursor-pointer"
                                                    value={sellerEmployeeId}
                                                    onChange={(e) => setSellerEmployeeId(e.target.value)}
                                                >
                                                    <option value="">-- Usuario actual / Automático --</option>
                                                    {employees.map((emp: any) => (
                                                        <option key={emp.id} value={emp.id}>
                                                            {`${emp.name || ''} ${emp.last_name || ''}`.trim()} ({emp.role || 'Vendedor'})
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        )}

                                        {(paymentMethod === 'transferencia' || (paymentMethod === 'credito' && (parseFloat(abono) || 0) > 0 && abonoPaymentMethod === 'transferencia')) && (
                                            <div className="bg-[#FAF8F5] p-4 border border-[#E2DFD7] space-y-3 animate-fade-in">
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-[#D9381E]">Detalles de la Transferencia Bancaria</p>
                                                
                                                <div className="flex flex-col gap-1.5">
                                                    <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Banco / Entidad de Origen</label>
                                                    <select
                                                        className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-semibold outline-none cursor-pointer rounded-none"
                                                        value={transferBankSelect}
                                                        onChange={(e) => {
                                                            const val = e.target.value;
                                                            setTransferBankSelect(val);
                                                            if (val !== 'Otro') {
                                                                setTransferBank(val);
                                                            } else {
                                                                setTransferBank(customTransferBank);
                                                            }
                                                        }}
                                                    >
                                                        <option value="">-- Seleccionar Banco / App --</option>
                                                        <option value="Bancolombia">Bancolombia</option>
                                                        <option value="Nequi">Nequi</option>
                                                        <option value="Daviplata">Daviplata</option>
                                                        <option value="Davivienda">Davivienda</option>
                                                        <option value="Banco de Bogotá">Banco de Bogotá</option>
                                                        <option value="BBVA">BBVA</option>
                                                        <option value="Otro">Otro Banco / Entidad</option>
                                                    </select>
                                                </div>

                                                {transferBankSelect === 'Otro' && (
                                                    <div className="flex flex-col gap-1.5 animate-fade-in">
                                                        <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Nombre del Banco / Entidad</label>
                                                        <input
                                                            type="text"
                                                            placeholder="Ej: Lulo Bank, Bold, Nu, etc."
                                                            className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-bold outline-none rounded-none"
                                                            value={customTransferBank}
                                                            onChange={(e) => {
                                                                setCustomTransferBank(e.target.value);
                                                                setTransferBank(e.target.value);
                                                            }}
                                                        />
                                                    </div>
                                                )}

                                                <div className="flex flex-col gap-1.5">
                                                    <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Cuenta Destino de la Empresa</label>
                                                    {bankAccounts && bankAccounts.length > 0 ? (
                                                        <select
                                                            className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-semibold outline-none cursor-pointer rounded-none"
                                                            value={transferDestinationAccount}
                                                            onChange={(e) => {
                                                                const selectedLabel = e.target.value;
                                                                setTransferDestinationAccount(selectedLabel);
                                                                const matched = bankAccounts.find(
                                                                    (acc) => `${acc.bank_name} - ${acc.account_type} (${acc.account_number})` === selectedLabel
                                                                );
                                                                if (paymentMethod === 'credito' && abonoPaymentMethod === 'transferencia') {
                                                                    setAbonoBankAccountId(matched ? matched.id : '');
                                                                }
                                                            }}
                                                        >
                                                            <option value="">-- Seleccionar Cuenta Destino --</option>
                                                            {bankAccounts.map((acc) => (
                                                                <option key={acc.id} value={`${acc.bank_name} - ${acc.account_type} (${acc.account_number})`}>
                                                                    {acc.bank_name} - {acc.account_type} ({acc.account_number})
                                                                </option>
                                                            ))}
                                                        </select>
                                                    ) : (
                                                        <input
                                                            type="text"
                                                            placeholder="Ej: Nequi 3001234567 / Convenio Bancolombia"
                                                            className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-mono font-bold outline-none rounded-none"
                                                            value={transferDestinationAccount}
                                                            onChange={(e) => setTransferDestinationAccount(e.target.value)}
                                                        />
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {paymentMethod === 'credito' && (
                                            <div className="bg-[#FAF8F5] p-4 border border-[#E2DFD7] space-y-3">
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-[#D9381E]">Plan de Financiamiento a Cuotas</p>
                                                
                                                <div className="flex flex-col gap-1.5">
                                                    <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Abono Inicial ($)</label>
                                                    <input
                                                        type="number"
                                                        step="any"
                                                        min="0"
                                                        className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-mono font-bold outline-none rounded-none"
                                                        value={abono}
                                                        onChange={(e) => setAbono(e.target.value)}
                                                    />
                                                </div>

                                                {(parseFloat(abono) || 0) > 0 && (
                                                    <div className="space-y-3 animate-fade-in">
                                                        <div className="flex flex-col gap-1.5">
                                                            <label className="text-[11px] uppercase tracking-wider text-[#D9381E] font-bold">Método de Pago del Abono Inicial *</label>
                                                            <select
                                                                className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-semibold outline-none cursor-pointer rounded-none"
                                                                value={abonoPaymentMethod}
                                                                onChange={(e) => {
                                                                    const nextPm = e.target.value as 'efectivo' | 'transferencia' | 'tarjeta_credito' | 'tarjeta_debito' | 'sistecredito' | 'addi';
                                                                    setAbonoPaymentMethod(nextPm);
                                                                    if (nextPm !== 'transferencia') {
                                                                        setAbonoBankAccountId('');
                                                                    }
                                                                }}
                                                            >
                                                                <option value="efectivo">💵 Efectivo</option>
                                                                <option value="transferencia">🏦 Transferencia Bancaria</option>
                                                                <option value="tarjeta_debito">💳 Tarjeta de Débito</option>
                                                                <option value="tarjeta_credito">💳 Tarjeta de Crédito</option>
                                                                <option value="sistecredito">🛍️ Sistecrédito</option>
                                                                <option value="addi">⚡ Addi</option>
                                                            </select>
                                                        </div>

                                                        {abonoPaymentMethod === 'transferencia' && bankAccounts && bankAccounts.length > 0 && (
                                                            <div className="flex flex-col gap-1.5 animate-fade-in">
                                                                <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">
                                                                    Cuenta Bancaria Destino del Abono (Banco / Nequi)
                                                                </label>
                                                                <select
                                                                    className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-semibold outline-none cursor-pointer rounded-none"
                                                                    value={abonoBankAccountId}
                                                                    onChange={(e) => {
                                                                        const selectedId = e.target.value;
                                                                        setAbonoBankAccountId(selectedId);
                                                                        const matched = bankAccounts.find((acc) => acc.id === selectedId);
                                                                        setTransferDestinationAccount(
                                                                            matched ? `${matched.bank_name} - ${matched.account_type} (${matched.account_number})` : ''
                                                                        );
                                                                    }}
                                                                >
                                                                    <option value="">-- Seleccionar Cuenta Bancaria (1110 / 1120) --</option>
                                                                    {bankAccounts.map((acc) => (
                                                                        <option key={acc.id} value={acc.id}>
                                                                            {acc.bank_name} - {acc.account_type} ({acc.account_number})
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}

                                                <div className="grid grid-cols-2 gap-3">
                                                    <div className="flex flex-col gap-1.5">
                                                        <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Cuotas</label>
                                                        <input
                                                            type="number"
                                                            min="1"
                                                            className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-mono font-bold outline-none rounded-none"
                                                            value={installmentsCount}
                                                            onChange={(e) => setInstallmentsCount(parseInt(String(e.target.value), 10) || 1)}
                                                        />
                                                    </div>
                                                    <div className="flex flex-col gap-1.5">
                                                        <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Frecuencia</label>
                                                        <select
                                                            className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-semibold outline-none cursor-pointer rounded-none"
                                                            value={installmentFrequency}
                                                            onChange={(e) => {
                                                                const newFreq = e.target.value as any;
                                                                setInstallmentFrequency(newFreq);
                                                                setFirstDueDate(getDefaultFirstDueDate(newFreq));
                                                            }}
                                                        >
                                                            <option value="quincenal">Quincenal</option>
                                                            <option value="mensual">Mensual</option>
                                                            <option value="semanal">Semanal</option>
                                                        </select>
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">
                                                {paymentMethod === 'credito' ? 'Fecha Primer Vencimiento (Cuota #1)' : 'Fecha de Vencimiento'}
                                            </label>
                                            <input
                                                type="date"
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] font-mono outline-none rounded-none"
                                                value={paymentMethod === 'credito' ? firstDueDate : dueDate}
                                                onChange={(e) => {
                                                    if (paymentMethod === 'credito') {
                                                        setFirstDueDate(e.target.value);
                                                    } else {
                                                        setDueDate(e.target.value);
                                                    }
                                                }}
                                            />
                                        </div>
                                    </div>

                                    <div className="bg-white p-5 border border-[#E2DFD7] space-y-4">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#161616] block border-b border-[#E2DFD7] pb-2">
                                            Despacho & Notas Internas
                                        </span>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Modalidad de Entrega</label>
                                            <select
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-bold cursor-pointer"
                                                value={deliveryMethod}
                                                onChange={(e) => setDeliveryMethod(e.target.value as any)}
                                            >
                                                <option value="local">🏪 Retiro en Local / Tienda</option>
                                                <option value="domicilio">🛵 Despacho a Domicilio / Transportadora</option>
                                            </select>
                                        </div>

                                        {deliveryMethod === 'domicilio' && (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div className="flex flex-col gap-1.5">
                                                    <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Costo de Domicilio ($)</label>
                                                    <input
                                                        type="number"
                                                        step="any"
                                                        min="0"
                                                        className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] font-mono font-bold outline-none rounded-none"
                                                        value={deliveryFee}
                                                        onChange={(e) => setDeliveryFee(e.target.value)}
                                                    />
                                                </div>
                                                <div className="flex flex-col gap-1.5">
                                                    <label className="text-[11px] uppercase tracking-wider text-[#D9381E] font-semibold">Fecha Entrega Domicilio</label>
                                                    <input
                                                        type="date"
                                                        className="bg-white border border-[#E2DFD7] focus:border-[#161616] p-3 text-xs text-[#161616] font-mono font-bold outline-none rounded-none"
                                                        value={deliveryDate}
                                                        onChange={(e) => setDeliveryDate(e.target.value)}
                                                    />
                                                    <span className="text-[10px] text-[#76746E] leading-tight">
                                                        Independiente de la fecha de cobro.
                                                    </span>
                                                </div>
                                            </div>
                                        )}

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Observaciones / Notas Internas</label>
                                            <textarea
                                                rows={3}
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-sans"
                                                placeholder="Instrucciones especiales de entrega, garantía o empaque..."
                                                value={notes}
                                                onChange={(e) => setNotes(e.target.value)}
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Botones de Navegación del Paso 3 */}
                                <div className="pt-6 border-t border-[#E2DFD7] flex justify-between items-center">
                                    <button
                                        type="button"
                                        onClick={() => setFormStep(2)}
                                        className="bg-white border border-[#E2DFD7] hover:border-[#161616] text-[#161616] px-5 py-2.5 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer flex items-center gap-1.5 transition"
                                    >
                                        <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                                        Atrás
                                    </button>
                                    <button
                                        type="button"
                                        data-tour="btn-pos-step3-next"
                                        onClick={() => setFormStep(4)}
                                        className="bg-[#161616] hover:bg-[#2c2c2c] text-white border-0 px-8 py-3 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer shadow-sm flex items-center gap-2 transition"
                                    >
                                        Siguiente
                                        <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* PASO 4: RESUMEN Y LIQUIDACIÓN FINAL DE LA FACTURA */}
                        {formStep === 4 && (
                            <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
                                <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-4 flex items-center justify-between">
                                    <div>
                                        <h4 className="font-serif text-xl text-[#161616] font-normal">
                                            4. Confirmación & Resumen Final de Factura
                                        </h4>
                                        <p className="text-xs text-[#6B6862] mt-0.5">
                                            Revisa la información antes de emitir la factura de venta POS / DIAN.
                                        </p>
                                    </div>
                                    <span className="material-symbols-outlined text-[#D9381E] text-[28px]">fact_check</span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {/* Card 1: Cliente Asignado */}
                                    <div className="bg-white border border-[#E2DFD7] p-5 shadow-sm space-y-3">
                                        <span className="text-[10px] font-bold uppercase tracking-widest text-[#6B6862] block border-b border-[#E2DFD7] pb-2 flex items-center gap-1.5">
                                            <span className="material-symbols-outlined text-[15px] text-[#161616]">person</span>
                                            DATOS DEL CLIENTE
                                        </span>
                                        <div>
                                            <p className="text-sm font-bold text-[#161616]">{customerName || 'Consumidor Final / Sin Asignar'}</p>
                                            <p className="text-xs text-[#6B6862] mt-0.5 font-mono">
                                                {customerDocumentType}: {customerDocumentNumber || '222222222222'}
                                            </p>
                                            {customerPhone && (
                                                <p className="text-xs text-[#6B6862] font-mono mt-0.5">Tel/WhatsApp: +{customerPhone}</p>
                                            )}
                                            {customerEmail && (
                                                <p className="text-xs text-[#6B6862] mt-0.5">Correo: {customerEmail}</p>
                                            )}
                                            {customerAddress && (
                                                <p className="text-xs text-[#6B6862] mt-0.5">Dirección: {customerAddress}</p>
                                            )}
                                        </div>
                                    </div>

                                    {/* Card 2: Condiciones de Pago & Despacho */}
                                    <div className="bg-white border border-[#E2DFD7] p-5 shadow-sm space-y-3">
                                        <span className="text-[10px] font-bold uppercase tracking-widest text-[#6B6862] block border-b border-[#E2DFD7] pb-2 flex items-center gap-1.5">
                                            <span className="material-symbols-outlined text-[15px] text-[#161616]">payments</span>
                                            CONDICIONES & LOGÍSTICA
                                        </span>
                                        <div className="text-xs space-y-1.5 text-[#161616]">
                                            <p><strong>Método de Pago:</strong> <span className="uppercase font-semibold">{paymentMethod}</span></p>
                                            {paymentMethod === 'credito' && (
                                                <p className="text-[#6B6862]">
                                                    Abono: <strong className="font-mono text-[#161616]">{formatPrice(parseFloat(abono) || 0)}</strong> • {installmentsCount} cuotas ({installmentFrequency})
                                                </p>
                                            )}
                                            <p><strong>Modalidad:</strong> {deliveryMethod === 'domicilio' ? '🛵 Domicilio' : '🏪 Retiro en Local'}</p>
                                            {deliveryMethod === 'domicilio' && parseFloat(deliveryFee) > 0 && (
                                                <p className="text-[#6B6862]">Costo envío: <strong className="font-mono">{formatPrice(parseFloat(deliveryFee))}</strong></p>
                                            )}
                                            {notes && (
                                                <p className="text-[#6B6862] italic mt-1">Notas: "{notes}"</p>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Card 3: Resumen de Ítems Seleccionados */}
                                <div className="bg-white border border-[#E2DFD7] p-5 shadow-sm space-y-3">
                                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#6B6862] block border-b border-[#E2DFD7] pb-2 flex items-center gap-1.5">
                                        <span className="material-symbols-outlined text-[15px] text-[#161616]">inventory_2</span>
                                        PRODUCTOS Y SERVICIOS EN FACTURA ({selectedItems.filter(i => i.productId || i.productName).length} ÍTEMS)
                                    </span>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs border-collapse">
                                            <thead>
                                                <tr className="border-b border-[#E2DFD7] text-[#6B6862] text-[10px] uppercase font-mono">
                                                    <th className="py-2 pr-2">Producto / Concepto</th>
                                                    <th className="py-2 px-2 text-center">Cant.</th>
                                                    <th className="py-2 px-2 text-right">Precio Unit.</th>
                                                    <th className="py-2 pl-2 text-right">Subtotal</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-[#FAF8F5]">
                                                {selectedItems.filter(i => i.productId || i.productName).map((item, idx) => {
                                                    const qty = item.quantity || 1;
                                                    const price = item.price || 0;
                                                    const disc = item.discountPercentage || 0;
                                                    const itemTotal = qty * price * (1 - disc / 100);
                                                    return (
                                                        <tr key={idx} className="text-[#161616]">
                                                            <td className="py-2 pr-2 font-medium">
                                                                {item.productName || item.productSearch || 'Producto sin nombre'}
                                                                {vertical === 'optica' && (
                                                                    <OpticaItemSummary item={item} />
                                                                )}
                                                            </td>
                                                            <td className="py-2 px-2 text-center font-mono font-bold">{qty}</td>
                                                            <td className="py-2 px-2 text-right font-mono">{formatPrice(price)}</td>
                                                            <td className="py-2 pl-2 text-right font-mono font-bold text-[#161616]">{formatPrice(itemTotal)}</td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>

                                {/* Card 4: Liquidación de Factura ( Totales ) */}
                                <div className="bg-white border-2 border-[#161616] p-6 shadow-md space-y-4">
                                    <span className="text-[11px] font-bold uppercase tracking-widest text-[#161616] block border-b border-[#E2DFD7] pb-3">
                                        LIQUIDACIÓN TOTAL DE FACTURA DE VENTA
                                    </span>
                                    
                                    <div className="text-xs space-y-2 text-[#6B6862]">
                                        <div className="flex justify-between items-center">
                                            <span>Subtotal ({selectedItems.filter(i => i.productId || i.productName).length} ítems):</span>
                                            <span className="font-mono font-bold text-[#161616]">{formatPrice(subtotalItems)}</span>
                                        </div>

                                        {deliveryMethod === 'domicilio' && (
                                            <div className="flex justify-between items-center">
                                                <span>Despacho a Domicilio:</span>
                                                <span className="font-mono font-bold text-[#161616]">{formatPrice(parseFloat(deliveryFee) || 0)}</span>
                                            </div>
                                        )}

                                        {(vertical as string) === 'restaurante' && (
                                            <RestaurantTotalsBreakdown
                                                taxAmount={taxAmount}
                                                includeTip={includeTip}
                                                tipAmount={tipAmount}
                                                tipPercentage={tipPercentage}
                                            />
                                        )}
                                    </div>

                                    <div className="border-t border-[#161616] pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FAF8F5] p-4">
                                        <div>
                                            <span className="text-[11px] font-bold uppercase tracking-widest text-[#6B6862] block">
                                                TOTAL A COBRAR
                                            </span>
                                            <span className="text-[10px] text-[#6B6862]">Moneda: COP (Pesos Colombianos)</span>
                                        </div>
                                        <div className="font-serif text-3xl sm:text-4xl font-normal text-[#D9381E] font-mono leading-tight">
                                            {formatPrice(totalAmount)}
                                        </div>
                                    </div>
                                </div>

                                {/* Banner de Error Inline (visible aunque Chrome bloquee alertas) */}
                                {submitError && (
                                    <div className="p-3 bg-[#FFF5F5] border-l-4 border-[#D9381E] text-xs text-[#C5221F] font-medium flex items-start gap-2 animate-fade-in">
                                        <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
                                        <span>{submitError}</span>
                                    </div>
                                )}

                                {/* Botones de Navegación del Paso 4 */}
                                <div className="pt-6 border-t border-[#E2DFD7] flex justify-between items-center pb-4">
                                    <button
                                        type="button"
                                        disabled={isSubmitting}
                                        onClick={() => setFormStep(3)}
                                        className="bg-white border border-[#E2DFD7] hover:border-[#161616] text-[#161616] px-5 py-2.5 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer flex items-center gap-1.5 transition disabled:opacity-50"
                                    >
                                        <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                                        Atrás
                                    </button>
                                    <button 
                                        type="submit" 
                                        data-tour="btn-submit-invoice"
                                        disabled={isSubmitting}
                                        className="bg-[#D9381E] hover:bg-[#b82e18] text-white border-0 px-8 py-3.5 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer shadow-md flex items-center gap-2 transition disabled:opacity-60"
                                    >
                                        <span className={`material-symbols-outlined text-[16px] ${isSubmitting ? 'animate-spin' : ''}`}>
                                            {isSubmitting ? 'sync' : 'receipt_long'}
                                        </span>
                                        {isSubmitting ? 'EMITIENDO FACTURA...' : 'EMITIR FACTURA DE VENTA 🧾'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </form>
            </div>
        </div>,
        document.body
    );
};
