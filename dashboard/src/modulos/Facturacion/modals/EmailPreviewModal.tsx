import React from 'react';
import { createPortal } from 'react-dom';

export interface EmailPreviewModalProps {
    isOpen: boolean;
    previewData: any | null;
    emailRecipient: string;
    setEmailRecipient: (val: string) => void;
    emailSubject: string;
    setEmailSubject: (val: string) => void;
    isSending: boolean;
    onClose: () => void;
    onConfirmSend: () => void;
}

export const EmailPreviewModal: React.FC<EmailPreviewModalProps> = ({
    isOpen,
    previewData,
    emailRecipient,
    setEmailRecipient,
    emailSubject,
    setEmailSubject,
    isSending,
    onClose,
    onConfirmSend
}) => {
    if (!isOpen || !previewData) return null;

    return createPortal(
        <div className="fixed inset-0 z-[100000] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-fade-in text-left">
            <div className="bg-white border border-[#E2DFD7] shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col animate-in fade-in duration-200">
                {/* Header Modal */}
                <div className="p-4 sm:p-5 border-b border-[#E2DFD7] flex items-center justify-between bg-white shrink-0">
                    <div>
                        <h3 className="text-base sm:text-lg font-serif font-bold text-[#161616] m-0 flex items-center gap-2">
                            <span className="material-symbols-outlined text-blue-600 text-[20px]">preview</span>
                            Vista Previa del Correo • Factura #{previewData.invoiceNumber}
                        </h3>
                        <div className="flex items-center gap-2 mt-1">
                            <span className="text-[11px] text-[#6B6862]">
                                De: <strong>{previewData.senderEmail}</strong>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2">
                                ● GMAIL VINCULADO
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-[#6B6862] hover:text-[#D9381E] text-2xl font-light cursor-pointer border-0 bg-transparent leading-none"
                    >
                        &times;
                    </button>
                </div>

                {/* Campos de Destinatario y Asunto */}
                <div className="p-4 bg-[#FAF8F5] border-b border-[#E2DFD7] space-y-3 shrink-0">
                    <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#161616] mb-1">
                            Para (Correo del Cliente):
                        </label>
                        <div className="relative">
                            <input
                                type="email"
                                value={emailRecipient}
                                onChange={(e) => setEmailRecipient(e.target.value)}
                                placeholder="ejemplo@gmail.com"
                                className="w-full bg-white border border-[#E2DFD7] text-xs px-3 py-2 text-[#161616] focus:border-blue-600 focus:outline-none"
                            />
                            {emailRecipient.toLowerCase().includes('gamil.com') && (
                                <p className="text-[11px] text-amber-700 mt-1 flex items-center gap-1 font-semibold">
                                    <span className="material-symbols-outlined text-[14px]">warning</span>
                                    Atención: Se detectó "gamil.com". ¿Quisiste escribir "gmail.com"?
                                </p>
                            )}
                        </div>
                        <span className="text-[10px] text-[#6B6862] mt-0.5 block">
                            Verifica la dirección antes de enviar. Puedes corregirla directamente aquí si notas algún error.
                        </span>
                    </div>

                    <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#161616] mb-1">
                            Asunto del Correo:
                        </label>
                        <input
                            type="text"
                            value={emailSubject}
                            onChange={(e) => setEmailSubject(e.target.value)}
                            className="w-full bg-white border border-[#E2DFD7] text-xs px-3 py-2 text-[#161616] focus:border-blue-600 focus:outline-none"
                        />
                    </div>
                </div>

                {/* Visor HTML de la Factura */}
                <div className="flex-1 overflow-y-auto p-4 bg-slate-100/70">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-[#6B6862] mb-2 flex items-center justify-between">
                        <span>Diseño visual que recibirá el cliente:</span>
                        <span className="font-mono text-emerald-800 bg-emerald-100/60 px-2 py-0.5">Total: {previewData.total}</span>
                    </div>
                    <div className="bg-white border border-[#E2DFD7] shadow-xs p-1">
                        <iframe
                            srcDoc={previewData.html}
                            title="Vista Previa de Factura"
                            className="w-full h-[320px] sm:h-[400px] border-0"
                        />
                    </div>
                </div>

                {/* Footer Botones */}
                <div className="p-4 bg-white border-t border-[#E2DFD7] flex items-center justify-between gap-3 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="py-2.5 px-5 text-xs font-semibold uppercase tracking-wider text-[#6B6862] bg-white border border-[#E2DFD7] hover:bg-[#FAF8F5] transition cursor-pointer"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        disabled={isSending}
                        onClick={onConfirmSend}
                        className="py-2.5 px-6 text-xs font-bold uppercase tracking-wider text-white bg-[#161616] hover:bg-blue-600 transition cursor-pointer flex items-center gap-2 shadow-sm disabled:opacity-50"
                    >
                        <span className={`material-symbols-outlined text-[16px] ${isSending ? 'animate-spin' : ''}`}>
                            {isSending ? 'sync' : 'send'}
                        </span>
                        <span>{isSending ? 'Enviando correo...' : 'Confirmar y Enviar Email'}</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
