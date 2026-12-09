import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { generateInvoiceHtml } from '../utils/invoicePrintGenerator';
import type { InvoicePrintFormat, InvoicePrintData, InvoicePrintStore } from '../utils/invoicePrintGenerator';
import { printInvoiceViaAgent } from '../utils/frantPrintClient';

interface SaaSErpInvoicePrintModalProps {
    isOpen: boolean;
    onClose: () => void;
    invoice: any;
    store: InvoicePrintStore;
    clientId: string;
}

export const SaaSErpInvoicePrintModal: React.FC<SaaSErpInvoicePrintModalProps> = ({
    isOpen,
    onClose,
    invoice,
    store,
    clientId,
}) => {
    // Cargar preferencia guardada o default 'media_carta'
    const [format, setFormat] = useState<InvoicePrintFormat>(() => {
        const saved = localStorage.getItem(`frant_pref_invoice_format_${clientId}`) || localStorage.getItem('frant_pref_invoice_format');
        return (saved === 'pos_80' ? 'pos_80' : 'media_carta') as InvoicePrintFormat;
    });

    const [copies, setCopies] = useState<number>(1);
    const [rememberFormat, setRememberFormat] = useState<boolean>(true);
    const [loadingDetails, setLoadingDetails] = useState<boolean>(false);
    const [fullInvoiceData, setFullInvoiceData] = useState<InvoicePrintData | null>(null);

    // Cargar detalles completos de la factura (con items y cuotas)
    useEffect(() => {
        if (!isOpen || !invoice) return;

        let isMounted = true;
        const fetchDetails = async () => {
            try {
                setLoadingDetails(true);
                const res = await fetch(`/api/clients/${clientId}/invoices/${invoice.id}`);
                const json = await res.json();
                if (isMounted && json.success && json.data) {
                    setFullInvoiceData(json.data);
                } else if (isMounted) {
                    // Fallback con los datos disponibles del invoice prop
                    setFullInvoiceData(invoice);
                }
            } catch (err) {
                console.error('Error fetching invoice details for print:', err);
                if (isMounted) setFullInvoiceData(invoice);
            } finally {
                if (isMounted) setLoadingDetails(false);
            }
        };

        fetchDetails();

        return () => {
            isMounted = false;
        };
    }, [isOpen, invoice, clientId]);

    // Guardar preferencia de formato
    const handleFormatChange = (newFormat: InvoicePrintFormat) => {
        setFormat(newFormat);
        if (rememberFormat) {
            localStorage.setItem(`frant_pref_invoice_format_${clientId}`, newFormat);
            localStorage.setItem('frant_pref_invoice_format', newFormat);
        }
    };

    // Generar el HTML de vista previa
    const previewHtml = useMemo(() => {
        if (!fullInvoiceData) return '';
        return generateInvoiceHtml({
            invoice: fullInvoiceData,
            store,
            format,
            copies
        });
    }, [fullInvoiceData, store, format, copies]);

    // Ejecutar impresión por el diálogo del sistema
    const handlePrintBrowser = () => {
        if (!previewHtml) return;

        // Crear un iframe temporal invisible para imprimir sin desarmar la pantalla
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);

        const doc = iframe.contentWindow?.document;
        if (!doc) {
            // Fallback a ventana emergente
            const printWin = window.open('', '_blank', 'width=800,height=900');
            if (printWin) {
                printWin.document.write(previewHtml);
                printWin.document.close();
                printWin.onload = () => {
                    printWin.print();
                    setTimeout(() => printWin.close(), 1000);
                };
            }
            return;
        }

        doc.open();
        doc.write(previewHtml);
        doc.close();

        // Esperar a que renderice y llamar print
        setTimeout(() => {
            try {
                iframe.contentWindow?.focus();
                iframe.contentWindow?.print();
            } catch (e) {
                console.error('Error triggering print on iframe:', e);
            } finally {
                setTimeout(() => {
                    try {
                        document.body.removeChild(iframe);
                    } catch {}
                }, 3000);
            }
        }, 350);
    };

    // Impresión directa por Agente Windows (solo cuando sea POS térmico, firmada desde VPS)
    const handlePrintDirectAgent = async () => {
        if (!fullInvoiceData) return;
        try {
            await printInvoiceViaAgent(fullInvoiceData, store, copies);
        } catch (err: any) {
            alert(err?.message || 'No se pudo enviar la factura al agente local.');
        }
    };

    if (!isOpen || !invoice) return null;

    return createPortal(
        <div className="fixed inset-0 z-[100000] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fade-in font-sans">
            <div className="bg-white border border-[#E2DFD7] shadow-2xl max-w-4xl w-full max-h-[95vh] flex flex-col animate-in fade-in duration-200">
                {/* Header del Modal */}
                <div className="p-4 sm:p-5 border-b border-[#E2DFD7] flex items-center justify-between bg-white shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-[#FAF8F5] border border-[#E2DFD7] flex items-center justify-center text-[#D9381E]">
                            <span className="material-symbols-outlined text-[24px]">print</span>
                        </div>
                        <div>
                            <h3 className="text-base sm:text-lg font-serif font-bold text-[#161616] m-0 flex items-center gap-2">
                                Vista Previa & Impresión de Factura #{invoice.invoice_number}
                            </h3>
                            <p className="text-[11px] text-[#6B6862] font-mono mt-0.5 m-0">
                                Visualiza el documento exacto tal como saldrá en la impresora antes de enviar.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-[#6B6862] hover:text-[#D9381E] text-2xl font-light cursor-pointer border-0 bg-transparent leading-none px-2"
                        title="Cerrar vista previa"
                    >
                        &times;
                    </button>
                </div>

                {/* Barra de Configuración de Formato y Copias */}
                <div className="p-3 sm:p-4 bg-[#FAF8F5] border-b border-[#E2DFD7] shrink-0 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        {/* Selector de Formato */}
                        <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#161616] mr-1">
                                Formato:
                            </span>
                            <button
                                type="button"
                                onClick={() => handleFormatChange('media_carta')}
                                className={`px-3 py-2 border text-xs font-semibold flex items-center gap-2 cursor-pointer transition rounded-none ${
                                    format === 'media_carta'
                                        ? 'bg-white border-[#161616] text-[#161616] shadow-xs'
                                        : 'bg-transparent border-[#E2DFD7] text-[#6B6862] hover:border-[#161616]'
                                }`}
                            >
                                <span className="material-symbols-outlined text-[16px] text-blue-600">article</span>
                                <div>
                                    <div className="font-bold leading-tight">Media Carta (Láser / Tinta)</div>
                                    <div className="text-[10px] text-[#6B6862] font-mono font-normal">140 x 216 mm • Estilo Formal</div>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => handleFormatChange('pos_80')}
                                className={`px-3 py-2 border text-xs font-semibold flex items-center gap-2 cursor-pointer transition rounded-none ${
                                    format === 'pos_80'
                                        ? 'bg-white border-[#161616] text-[#161616] shadow-xs'
                                        : 'bg-transparent border-[#E2DFD7] text-[#6B6862] hover:border-[#161616]'
                                }`}
                            >
                                <span className="material-symbols-outlined text-[16px] text-emerald-600">receipt_long</span>
                                <div>
                                    <div className="font-bold leading-tight">Ticket Térmico POS</div>
                                    <div className="text-[10px] text-[#6B6862] font-mono font-normal">80 mm • Rollo Continuo</div>
                                </div>
                            </button>
                        </div>

                        {/* Selector de Copias */}
                        <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#161616]">
                                Copias:
                            </span>
                            <div className="flex items-center border border-[#E2DFD7] bg-white">
                                <button
                                    type="button"
                                    onClick={() => setCopies(Math.max(1, copies - 1))}
                                    className="px-2 py-1 text-sm text-[#161616] hover:bg-[#FAF8F5] cursor-pointer border-r border-[#E2DFD7]"
                                >
                                    -
                                </button>
                                <span className="px-3 py-1 text-xs font-mono font-bold text-[#161616] min-w-[28px] text-center">
                                    {copies}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setCopies(Math.min(5, copies + 1))}
                                    className="px-2 py-1 text-sm text-[#161616] hover:bg-[#FAF8F5] cursor-pointer border-l border-[#E2DFD7]"
                                >
                                    +
                                </button>
                            </div>
                            <span className="text-[10px] text-[#6B6862]">
                                {copies === 1 ? '(Original)' : '(Original + Copia)'}
                            </span>
                        </div>
                    </div>

                    {/* Checkbox de recordar */}
                    <div className="flex items-center justify-between text-[11px] text-[#6B6862] pt-1 border-t border-[#E2DFD7]/60">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={rememberFormat}
                                onChange={(e) => setRememberFormat(e.target.checked)}
                                className="accent-[#161616]"
                            />
                            <span>Recordar este formato para futuras facturas en este equipo</span>
                        </label>
                        <span className="font-mono text-[10px] text-stone-500">
                            {format === 'media_carta' ? '📄 Hoja estándar de oficina' : '🧾 Impresora de recibos USB / Red'}
                        </span>
                    </div>
                </div>

                {/* Área de Vista Previa (Iframe WYSIWYG) */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#3B3A36]/90 flex justify-center items-start min-h-[360px]">
                    {loadingDetails ? (
                        <div className="text-white text-center py-16 space-y-2">
                            <span className="material-symbols-outlined text-[32px] animate-spin">progress_activity</span>
                            <p className="text-xs font-mono">Cargando desglose de la factura...</p>
                        </div>
                    ) : (
                        <div
                            className={`bg-white shadow-2xl transition-all duration-200 border border-stone-400 p-1 ${
                                format === 'media_carta' ? 'w-full max-w-[540px]' : 'w-full max-w-[340px]'
                            }`}
                        >
                            <iframe
                                srcDoc={previewHtml}
                                title="Vista Previa Factura"
                                className="w-full border-0 block"
                                style={{
                                    height: format === 'media_carta' ? '520px' : '480px',
                                    backgroundColor: '#FFFFFF',
                                }}
                            />
                        </div>
                    )}
                </div>

                {/* Footer del Modal con Acciones de Impresión */}
                <div className="p-4 bg-white border-t border-[#E2DFD7] flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="text-[11px] text-[#6B6862] font-mono">
                        {format === 'media_carta' ? (
                            <span>💡 Abre la ventana de impresión configurada para <strong>Media Carta (5.5" x 8.5")</strong>.</span>
                        ) : (
                            <span>💡 Optimizado para rollos térmicos de <strong>80mm</strong> sin desborde.</span>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#6B6862] bg-white border border-[#E2DFD7] hover:bg-[#FAF8F5] transition cursor-pointer"
                        >
                            Cerrar
                        </button>

                        {/* Si es POS térmico, permitir envío directo por el agente */}
                        {format === 'pos_80' && (
                            <button
                                type="button"
                                onClick={handlePrintDirectAgent}
                                className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-white bg-[#D9381E] hover:bg-[#B82E17] transition cursor-pointer flex items-center gap-1.5 shadow-sm"
                                title="Envía directamente al cabezal de impresión de Windows sin abrir diálogo"
                            >
                                <span className="material-symbols-outlined text-[16px]">bolt</span>
                                <span>Agente Directo</span>
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={handlePrintBrowser}
                            className="px-6 py-2 text-xs font-bold uppercase tracking-wider text-white bg-[#161616] hover:bg-black transition cursor-pointer flex items-center gap-2 shadow-sm"
                        >
                            <span className="material-symbols-outlined text-[16px]">print</span>
                            <span>Imprimir Factura ({copies} {copies === 1 ? 'copia' : 'copias'})</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};
