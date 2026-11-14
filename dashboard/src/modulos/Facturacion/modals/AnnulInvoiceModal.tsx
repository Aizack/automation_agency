import React from 'react';
import { createPortal } from 'react-dom';
import type { Invoice } from '../types/invoice.types';

export interface AnnulInvoiceModalProps {
    isOpen: boolean;
    invoice: Invoice | null;
    annulReason: string;
    setAnnulReason: (reason: string) => void;
    annulError: string | null;
    annulLoading: boolean;
    onClose: () => void;
    onConfirm: () => void;
}

export const AnnulInvoiceModal: React.FC<AnnulInvoiceModalProps> = ({
    isOpen,
    invoice,
    annulReason,
    setAnnulReason,
    annulError,
    annulLoading,
    onClose,
    onConfirm
}) => {
    if (!isOpen || !invoice) return null;

    return createPortal(
        <div className="fixed inset-0 bg-[#161616]/65 backdrop-blur-xs flex items-center justify-center z-[99999] p-4 text-left font-sans">
            <div className="bg-[#F6F4EE] border border-[#161616] p-6 max-w-md w-full space-y-4 shadow-2xl rounded-none">
                <div className="flex items-center gap-2.5 text-[#D9381E] border-b border-[#E2DFD7] pb-3">
                    <span className="material-symbols-outlined text-2xl">block</span>
                    <div>
                        <h4 className="font-serif text-2xl text-[#161616] leading-none">Anular Factura #{invoice.invoice_number}</h4>
                        <span className="text-[10px] font-bold text-[#6B6862] uppercase tracking-wider">Cliente: {invoice.customer_name}</span>
                    </div>
                </div>

                <div className="bg-[#FAF8F3] border border-[#E2DFD7] p-3 text-xs space-y-1.5 text-[#6B6862]">
                    <p className="font-bold text-[#161616]">⚠️ ¿Estás seguro de anular esta factura?</p>
                    <ul className="list-disc list-inside space-y-1 text-[11px]">
                        <li>Los productos comprados se devolverán automáticamente al inventario.</li>
                        <li>Se registrará una Nota Crédito / registro de auditoría inalterable.</li>
                        <li>La factura cambiará su estado permanentemente a <strong>ANULADA</strong>.</li>
                    </ul>
                </div>

                {annulError && (
                    <div className="p-2.5 bg-[#FCE8E6] border-l-4 border-[#C5221F] text-[#C5221F] text-xs font-bold">
                        {annulError}
                    </div>
                )}

                <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#6B6862] uppercase tracking-wider block">
                        Motivo Obligatorio de Anulación *
                    </label>
                    <textarea
                        rows={3}
                        value={annulReason}
                        onChange={e => setAnnulReason(e.target.value)}
                        placeholder="Ej. Error en los datos del cliente, devolución de mercancía o factura duplicada..."
                        className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none font-sans"
                    />
                </div>

                <div className="flex gap-3 pt-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="flex-1 py-2.5 text-xs font-bold uppercase tracking-wider bg-white border border-[#E2DFD7] text-[#6B6862] hover:bg-[#FAF8F3] cursor-pointer"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={annulLoading}
                        className="flex-1 py-2.5 text-xs font-bold uppercase tracking-wider bg-[#D9381E] border border-[#D9381E] text-white hover:bg-[#b82b14] disabled:opacity-50 cursor-pointer"
                    >
                        {annulLoading ? 'Anulando...' : 'Confirmar Anulación'}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
