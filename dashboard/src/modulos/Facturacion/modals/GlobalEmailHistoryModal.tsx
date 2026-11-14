import React from 'react';
import { createPortal } from 'react-dom';

export interface GlobalEmailHistoryModalProps {
    isOpen: boolean;
    loading: boolean;
    emailLogs: any[];
    onClose: () => void;
    onSelectInvoice: (invoiceId: string) => void;
}

export const GlobalEmailHistoryModal: React.FC<GlobalEmailHistoryModalProps> = ({
    isOpen,
    loading,
    emailLogs,
    onClose,
    onSelectInvoice
}) => {
    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 z-[100000] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-fade-in text-left">
            <div className="bg-white border border-[#E2DFD7] shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col animate-in fade-in duration-200">
                {/* Header */}
                <div className="p-4 sm:p-5 border-b border-[#E2DFD7] flex items-center justify-between bg-white shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                            <span className="material-symbols-outlined text-[20px]">history_edu</span>
                        </div>
                        <div>
                            <h3 className="text-base sm:text-lg font-serif font-bold text-[#161616] m-0">Historial de Facturas Enviadas por Email</h3>
                            <p className="text-xs text-[#6B6862] m-0 mt-0.5">Haz clic sobre cualquier factura para ver su detalle completo</p>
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

                {/* Contenido Tabla */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                    {loading ? (
                        <div className="py-16 text-center text-[#6B6862]">
                            <span className="material-symbols-outlined text-[32px] animate-spin text-blue-600 mb-2">sync</span>
                            <p className="text-xs m-0">Cargando historial de envíos...</p>
                        </div>
                    ) : emailLogs.length === 0 ? (
                        <div className="py-16 text-center bg-[#FAF8F5] border border-[#E2DFD7]">
                            <span className="material-symbols-outlined text-[36px] text-slate-400 mb-2">mail_lock</span>
                            <p className="text-sm font-semibold text-[#161616] m-0">No hay registros de envíos de correo</p>
                            <p className="text-xs text-[#6B6862] m-0 mt-1">Los comprobantes que despaches por email a tus clientes aparecerán aquí automáticamente.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto border border-[#E2DFD7]">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[#6B6862] uppercase tracking-wider text-[10px]">
                                        <th className="py-3 px-3">Fecha y Hora</th>
                                        <th className="py-3 px-3">Factura</th>
                                        <th className="py-3 px-3">Cliente</th>
                                        <th className="py-3 px-3">Destinatario</th>
                                        <th className="py-3 px-3">Canal</th>
                                        <th className="py-3 px-3 text-center">Estado</th>
                                        <th className="py-3 px-3 text-right">Acción</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[#E2DFD7] text-[#161616]">
                                    {emailLogs.map((log: any) => (
                                        <tr
                                            key={log.id}
                                            onClick={() => onSelectInvoice(log.invoice_id)}
                                            className="hover:bg-blue-50/60 cursor-pointer transition-colors"
                                            title="Haz clic para abrir el detalle de esta factura"
                                        >
                                            <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap text-[#6B6862]">
                                                {new Date(log.created_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}
                                            </td>
                                            <td className="py-3 px-3 font-mono font-bold whitespace-nowrap text-blue-700">
                                                #{log.invoice_number || 'S/N'}
                                            </td>
                                            <td className="py-3 px-3 font-medium max-w-[140px] truncate">
                                                {log.customer_name || 'Consumidor Final'}
                                            </td>
                                            <td className="py-3 px-3 font-mono text-[11px] text-slate-700 max-w-[160px] truncate">
                                                {log.recipient_email}
                                            </td>
                                            <td className="py-3 px-3 whitespace-nowrap">
                                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#161616] bg-slate-100 px-1.5 py-0.5 border border-slate-200">
                                                    {log.channel === 'gmail' ? 'Google Gmail' : 'Servidor Central'}
                                                </span>
                                            </td>
                                            <td className="py-3 px-3 text-center whitespace-nowrap">
                                                <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                                    log.status === 'sent' 
                                                        ? 'bg-emerald-100 text-emerald-800' 
                                                        : 'bg-red-100 text-red-800'
                                                }`}>
                                                    {log.status === 'sent' ? 'ENVIADO' : 'ERROR'}
                                                </span>
                                            </td>
                                            <td className="py-3 px-3 text-right whitespace-nowrap">
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onSelectInvoice(log.invoice_id);
                                                    }}
                                                    className="text-xs text-blue-600 hover:text-blue-800 font-semibold inline-flex items-center gap-1 border-0 bg-transparent cursor-pointer p-0"
                                                >
                                                    <span className="material-symbols-outlined text-[16px]">visibility</span>
                                                    Ver Factura
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="p-4 bg-[#FAF8F5] border-t border-[#E2DFD7] flex items-center justify-between text-xs text-[#6B6862] shrink-0">
                    <span>Total registros mostrados: {emailLogs.length}</span>
                    <button
                        type="button"
                        onClick={onClose}
                        className="py-1.5 px-4 text-xs font-semibold uppercase tracking-wider text-[#161616] bg-white border border-[#E2DFD7] hover:bg-white transition cursor-pointer"
                    >
                        Cerrar
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
