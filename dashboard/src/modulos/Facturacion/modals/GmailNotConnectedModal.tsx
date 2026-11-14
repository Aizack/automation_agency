import React from 'react';
import { createPortal } from 'react-dom';

export interface GmailNotConnectedModalProps {
    isOpen: boolean;
    isConnecting: boolean;
    onClose: () => void;
    onConnectRedirect: () => void;
}

export const GmailNotConnectedModal: React.FC<GmailNotConnectedModalProps> = ({
    isOpen,
    isConnecting,
    onClose,
    onConnectRedirect
}) => {
    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 text-left">
            <div className="bg-white border border-[#E2DFD7] shadow-2xl max-w-md w-full p-6 space-y-5 animate-in fade-in duration-200">
                <div className="flex items-center gap-3 border-b border-[#E2DFD7] pb-3">
                    <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                        <span className="material-symbols-outlined text-[22px]">warning</span>
                    </div>
                    <div>
                        <h3 className="text-base font-serif font-bold text-[#161616] m-0">Vinculación de Gmail Requerida</h3>
                        <p className="text-xs text-[#6B6862] m-0 mt-0.5">Envío de facturas por correo</p>
                    </div>
                </div>

                <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-4 text-xs text-[#333333] leading-relaxed">
                    <p className="m-0 font-medium text-slate-800">
                        Hola, en estos momentos tu cuenta de Gmail no está vinculada. Para completar el proceso y enviar el email a tu cliente por favor vincula tu cuenta con el botón a continuación.
                    </p>
                    <p className="mt-2 mb-0 text-[11px] text-[#6B6862]">
                        Al vincular tu cuenta oficial de Google, los correos saldrán directamente desde la dirección de tu tienda con tu propio nombre y comprobantes fiscales.
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="flex-1 py-2.5 px-4 text-xs font-semibold uppercase tracking-wider text-[#6B6862] bg-white border border-[#E2DFD7] hover:bg-[#FAF8F5] transition cursor-pointer"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        disabled={isConnecting}
                        onClick={onConnectRedirect}
                        className="flex-1 py-2.5 px-4 text-xs font-bold uppercase tracking-wider text-white bg-[#1A73E8] hover:bg-[#1557B0] transition cursor-pointer flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
                    >
                        <span className="material-symbols-outlined text-[16px]">
                            {isConnecting ? 'sync' : 'link'}
                        </span>
                        <span>{isConnecting ? 'Redirigiendo...' : 'Vincular Gmail'}</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
