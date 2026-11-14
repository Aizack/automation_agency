import React from 'react';
import { createPortal } from 'react-dom';

export interface UpgradePlanModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export const UpgradePlanModal: React.FC<UpgradePlanModalProps> = ({ isOpen, onClose }) => {
    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 bg-[#161616]/60 backdrop-blur-md z-[99999] flex items-center justify-center p-4">
            <div className="bg-[#F6F4EE] border border-[#161616] rounded-none max-w-lg w-full p-8 space-y-6 shadow-2xl relative animate-fade-in max-h-[85vh] overflow-y-auto custom-scrollbar my-auto text-left">
                <div className="text-center space-y-2">
                    <div className="w-14 h-14 bg-[#FAF8F5] border border-[#E2DFD7] rounded-none flex items-center justify-center mx-auto text-[#D9381E] shadow-sm">
                        <span className="material-symbols-outlined text-3xl">workspace_premium</span>
                    </div>
                    <span className="text-[10px] font-bold text-[#D9381E] uppercase tracking-widest block">FEATURE GATING</span>
                    <h3 className="text-2xl font-serif text-[#161616] font-normal">Límite del Plan Básico Alcanzado</h3>
                    <p className="text-xs text-[#6B6862] max-w-sm mx-auto">
                        Has emitido las 10 Facturas Electrónicas incluidas de este mes. Pásate al <strong className="text-[#161616]">Plan Pro</strong> para disfrutar de emisión ilimitada ante la DIAN.
                    </p>
                </div>

                <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
                    <div className="flex items-center gap-2.5 text-xs text-[#161616] font-medium">
                        <span className="material-symbols-outlined text-emerald-600 text-[18px]">check_circle</span>
                        Facturación Electrónica DIAN Ilimitada con CUFE & QR
                    </div>
                    <div className="flex items-center gap-2.5 text-xs text-[#161616] font-medium">
                        <span className="material-symbols-outlined text-emerald-600 text-[18px]">check_circle</span>
                        Envío automático de PDF por WhatsApp a tus clientes
                    </div>
                    <div className="flex items-center gap-2.5 text-xs text-[#161616] font-medium">
                        <span className="material-symbols-outlined text-emerald-600 text-[18px]">check_circle</span>
                        Impresiones Térmicas POS 80mm ilimitadas
                    </div>
                    <div className="flex items-center gap-2.5 text-xs text-[#161616] font-medium">
                        <span className="material-symbols-outlined text-emerald-600 text-[18px]">check_circle</span>
                        Soporte técnico prioritario 24/7 para habilitación fiscal
                    </div>
                </div>

                <div className="flex items-center gap-3 pt-2">
                    <button
                        type="button"
                        onClick={() => {
                            alert('🚀 ¡Solicitud enviada! Nuestro equipo se pondrá en contacto para activar tu Plan Pro.');
                            onClose();
                        }}
                        className="flex-1 bg-[#D9381E] hover:bg-[#b82e18] text-white font-bold text-xs py-3 rounded-none transition text-center cursor-pointer shadow-sm uppercase tracking-wider border-0"
                    >
                        Actualizar a Plan Pro Ahora
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-5 py-3 bg-transparent hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] font-semibold text-xs rounded-none transition cursor-pointer uppercase tracking-wider"
                    >
                        Cancelar
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
