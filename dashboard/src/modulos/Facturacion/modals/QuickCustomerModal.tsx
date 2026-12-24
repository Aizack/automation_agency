import React from 'react';
import { createPortal } from 'react-dom';

export interface QuickCustomerModalProps {
    isOpen: boolean;
    onClose: () => void;
    quickCustType: 'persona' | 'empresa';
    setQuickCustType: (type: 'persona' | 'empresa') => void;
    quickCustName: string;
    setQuickCustName: (name: string) => void;
    quickCustLastName: string;
    setQuickCustLastName: (lastName: string) => void;
    quickCustDocType: string;
    setQuickCustDocType: (docType: string) => void;
    quickCustDocNum: string;
    setQuickCustDocNum: (docNum: string) => void;
    quickCustPhone: string;
    setQuickCustPhone: (phone: string) => void;
    quickCustEmail: string;
    setQuickCustEmail: (email: string) => void;
    quickCustAddress: string;
    setQuickCustAddress: (address: string) => void;
    quickCustSaving: boolean;
    quickCustError: string | null;
    onSubmit: (e: React.FormEvent) => void;
}

export const QuickCustomerModal: React.FC<QuickCustomerModalProps> = ({
    isOpen,
    onClose,
    quickCustType,
    setQuickCustType,
    quickCustName,
    setQuickCustName,
    quickCustLastName,
    setQuickCustLastName,
    quickCustDocType,
    setQuickCustDocType,
    quickCustDocNum,
    setQuickCustDocNum,
    quickCustPhone,
    setQuickCustPhone,
    quickCustEmail,
    setQuickCustEmail,
    quickCustAddress,
    setQuickCustAddress,
    quickCustSaving,
    quickCustError,
    onSubmit
}) => {
    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 bg-[#161616]/70 backdrop-blur-xs flex items-center justify-center z-[100000] p-4">
            <div className="bg-[#F6F4EE] border border-[#161616] max-w-lg w-full rounded-none p-6 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar my-auto text-left">
                <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3 mb-4">
                    <div>
                        <span className="text-[10px] font-mono uppercase font-bold text-[#D9381E] tracking-widest block">FACTURACIÓN RÁPIDA</span>
                        <h3 className="font-serif font-bold text-xl text-[#161616]">
                            {quickCustType === 'empresa' ? 'Registrar Empresa Cliente' : 'Registrar Cliente Nuevo'}
                        </h3>
                    </div>
                    <button 
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 flex items-center justify-center hover:bg-[#E2DFD7] transition border-0 cursor-pointer text-[#161616]"
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                {quickCustError && (
                    <div className="mb-4 p-3 bg-[#FFF5F5] border-l-4 border-[#D9381E] text-xs text-[#D9381E] font-mono">
                        {quickCustError}
                    </div>
                )}

                <form onSubmit={onSubmit} className="space-y-4">
                    {/* Selector Persona vs Empresa */}
                    <div className="flex bg-white border border-[#E2DFD7] p-1">
                        <button
                            type="button"
                            onClick={() => {
                                setQuickCustType('persona');
                                if (quickCustDocType === 'NIT') setQuickCustDocType('CC');
                            }}
                            className={`flex-1 py-1.5 text-xs font-mono font-bold uppercase transition border-0 cursor-pointer ${
                                quickCustType === 'persona' ? 'bg-[#161616] text-[#F6F4EE]' : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                            }`}
                        >
                            👤 Persona Natural
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setQuickCustType('empresa');
                                setQuickCustDocType('NIT');
                            }}
                            className={`flex-1 py-1.5 text-xs font-mono font-bold uppercase transition border-0 cursor-pointer ${
                                quickCustType === 'empresa' ? 'bg-[#161616] text-[#F6F4EE]' : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                            }`}
                        >
                            🏢 Empresa (NIT)
                        </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                            <label className="block text-[10px] font-mono font-bold text-[#76746E] uppercase mb-1">
                                {quickCustType === 'empresa' ? 'Razón Social / Nombre Empresa *' : 'Nombre *'}
                            </label>
                            <input 
                                type="text"
                                data-tour="input-quick-customer-name"
                                value={quickCustName}
                                onChange={(e) => setQuickCustName(e.target.value)}
                                placeholder={quickCustType === 'empresa' ? 'Ej: Distribuidora S.A.S.' : 'Ej: Juan Pablo'}
                                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616] font-sans font-semibold rounded-none"
                                required
                            />
                        </div>

                        {quickCustType === 'persona' && (
                            <div className="sm:col-span-2">
                                <label className="block text-[10px] font-mono font-bold text-[#76746E] uppercase mb-1">Apellidos</label>
                                <input 
                                    type="text"
                                    value={quickCustLastName}
                                    onChange={(e) => setQuickCustLastName(e.target.value)}
                                    placeholder="Ej: Pérez Gómez"
                                    className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616] font-sans rounded-none"
                                />
                            </div>
                        )}

                        <div>
                            <label className="block text-[10px] font-mono font-bold text-[#76746E] uppercase mb-1">Tipo Documento</label>
                            <select
                                value={quickCustDocType}
                                onChange={(e) => setQuickCustDocType(e.target.value)}
                                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616] font-mono font-bold rounded-none cursor-pointer"
                            >
                                <option value="CC">Cédula (CC)</option>
                                <option value="TI">Tarjeta id. (T.I.)</option>
                                <option value="NIT">NIT (Empresa)</option>
                                <option value="CE">Cédula Extranjería (CE)</option>
                                <option value="PP">Pasaporte (PP)</option>
                            </select>
                        </div>

                        <div>
                            <label className="block text-[10px] font-mono font-bold text-[#76746E] uppercase mb-1">Número Documento (Opcional)</label>
                            <input 
                                type="text"
                                value={quickCustDocNum}
                                onChange={(e) => setQuickCustDocNum(e.target.value)}
                                placeholder="Ej: 1020304050"
                                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616] font-mono font-bold rounded-none"
                            />
                        </div>

                        <div>
                            <label className="block text-[10px] font-mono font-bold text-[#76746E] uppercase mb-1">WhatsApp / Teléfono (Opcional)</label>
                            <input 
                                type="text"
                                value={quickCustPhone}
                                onChange={(e) => setQuickCustPhone(e.target.value)}
                                placeholder="Ej: 573001234567"
                                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616] font-mono rounded-none"
                            />
                        </div>

                        <div>
                            <label className="block text-[10px] font-mono font-bold text-[#76746E] uppercase mb-1">Correo Electrónico (Opcional)</label>
                            <input 
                                type="email"
                                value={quickCustEmail}
                                onChange={(e) => setQuickCustEmail(e.target.value)}
                                placeholder="cliente@correo.com"
                                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616] font-sans rounded-none"
                            />
                        </div>

                        <div className="sm:col-span-2">
                            <label className="block text-[10px] font-mono font-bold text-[#76746E] uppercase mb-1">Dirección de Residencia / Empresa</label>
                            <input 
                                type="text"
                                value={quickCustAddress}
                                onChange={(e) => setQuickCustAddress(e.target.value)}
                                placeholder="Calle / Carrera / Ciudad..."
                                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616] font-sans rounded-none"
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-[#E2DFD7] pt-4 mt-6">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-xs font-mono font-bold uppercase tracking-wider text-[#76746E] hover:text-[#161616] bg-transparent border border-[#E2DFD7] hover:border-[#161616] transition cursor-pointer"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            data-tour="btn-quick-customer-save"
                            disabled={quickCustSaving}
                            className="px-5 py-2 text-xs font-mono font-bold uppercase tracking-wider bg-[#D9381E] text-white hover:bg-[#b82a13] transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5 border-0"
                        >
                            {quickCustSaving ? (
                                <>
                                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                    Guardando...
                                </>
                            ) : (
                                <>
                                    <span className="material-symbols-outlined text-[16px]">check_circle</span>
                                    Guardar y Asignar a Factura
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body
    );
};
