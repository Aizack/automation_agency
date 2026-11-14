import React from 'react';
import { createPortal } from 'react-dom';

export interface PaymentReceiptLightboxProps {
    imageUrl: string | null;
    onClose: () => void;
}

export const PaymentReceiptLightbox: React.FC<PaymentReceiptLightboxProps> = ({ imageUrl, onClose }) => {
    if (!imageUrl) return null;

    return createPortal(
        <div 
            onClick={onClose}
            className="fixed inset-0 z-[999999] flex items-center justify-center bg-[#161616]/85 backdrop-blur-md p-4 cursor-pointer animate-fade-in"
        >
            <div className="relative max-w-4xl max-h-[90vh] p-2" onClick={(e) => e.stopPropagation()}>
                <button
                    type="button"
                    onClick={onClose}
                    className="absolute -top-10 right-0 text-white hover:text-[#D9381E] text-xs font-bold flex items-center gap-1 bg-[#161616] px-3 py-1.5 rounded-none border border-[#E2DFD7] cursor-pointer shadow-lg uppercase tracking-wider"
                >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                    Cerrar [ESC]
                </button>
                <img
                    src={imageUrl}
                    alt="Comprobante de Pago Completo"
                    className="max-w-full max-h-[85vh] object-contain rounded-none shadow-2xl border border-[#E2DFD7]"
                />
                <div className="mt-3 text-center">
                    <a
                        href={imageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-[#F6F4EE] hover:text-[#D9381E] font-semibold inline-flex items-center gap-1 transition"
                    >
                        <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                        Abrir imagen en pestaña nueva
                    </a>
                </div>
            </div>
        </div>,
        document.body
    );
};
