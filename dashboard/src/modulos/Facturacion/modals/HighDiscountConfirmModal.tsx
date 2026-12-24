import React from 'react';
import { createPortal } from 'react-dom';
import { formatPrice } from '../functions/invoiceCalculators';

export interface HighDiscountConfirmItem {
    name: string;
    discountPercentage: number;
    quantity: number;
    originalPrice: number;
    finalLineTotal: number;
}

interface HighDiscountConfirmModalProps {
    items: HighDiscountConfirmItem[];
    isSubmitting?: boolean;
    onCancel: () => void;
    onConfirm: () => void;
}

export const HighDiscountConfirmModal: React.FC<HighDiscountConfirmModalProps> = ({
    items,
    isSubmitting = false,
    onCancel,
    onConfirm,
}) => {
    if (items.length === 0) return null;

    return createPortal(
        <div
            className="fixed inset-0 bg-[#161616]/75 backdrop-blur-xs flex items-center justify-center p-4 z-[100020] text-left font-sans"
            onClick={() => !isSubmitting && onCancel()}
        >
            <div
                className="bg-[#F6F4EE] border-2 border-[#161616] shadow-2xl w-full max-w-lg p-6 space-y-4 animate-fade-in rounded-none"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between border-b border-[#E2DFD7] pb-3 gap-3">
                    <div>
                        <span className="text-[10px] font-bold uppercase tracking-widest text-[#D9381E] block">
                            VALIDACIÓN DE DESCUENTO ESPECIAL
                        </span>
                        <h4 className="font-serif text-xl text-[#161616] leading-tight mt-0.5 flex items-center gap-2">
                            <span className="material-symbols-outlined text-[#D9381E] text-[22px]">percent</span>
                            Confirmar Descuento Superior al 50%
                        </h4>
                    </div>
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={onCancel}
                        className="text-xl font-light text-[#6B6862] hover:text-[#161616] bg-transparent border-0 cursor-pointer leading-none"
                        title="Cerrar"
                    >
                        ×
                    </button>
                </div>

                <p className="text-xs text-[#6B6862] leading-relaxed">
                    Los siguientes artículos tienen un descuento mayor al <strong>50%</strong> (incluidos obsequios o combos al 100%). Confirma para emitir la factura definitivamente:
                </p>

                <div className="bg-white border border-[#E2DFD7] divide-y divide-[#FAF8F5] max-h-56 overflow-y-auto custom-scrollbar">
                    {items.map((item, idx) => (
                        <div key={idx} className="p-3 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                                <p className="font-bold text-[#161616] truncate">
                                    {item.quantity}x {item.name}
                                </p>
                                <p className="text-[11px] text-[#6B6862] font-mono">
                                    Precio lista: {formatPrice(item.originalPrice)} → Final: <strong className="text-[#161616]">{formatPrice(item.finalLineTotal)}</strong>
                                </p>
                            </div>
                            <span className="px-2 py-1 bg-[#FCE8E6] border border-[#D9381E]/30 text-[#D9381E] font-mono font-bold text-[11px] shrink-0">
                                -{item.discountPercentage}%
                            </span>
                        </div>
                    ))}
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[#E2DFD7]">
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={onCancel}
                        className="px-4 py-2.5 bg-white border border-[#E2DFD7] hover:border-[#161616] text-[#161616] text-xs font-bold uppercase tracking-wider cursor-pointer transition disabled:opacity-50"
                    >
                        Cancelar / Revisar
                    </button>
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={onConfirm}
                        className="px-5 py-2.5 bg-[#D9381E] hover:bg-[#b82e18] text-white border-0 text-xs font-bold uppercase tracking-wider cursor-pointer shadow-sm flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                        <span className="material-symbols-outlined text-[16px]">check_circle</span>
                        {isSubmitting ? 'Emitiendo...' : 'Sí, Confirmar y Emitir'}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
