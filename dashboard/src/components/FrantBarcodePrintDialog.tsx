import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { 
    buildBarcodePrintHtml, 
    printBarcodeDocumentNatively,
    LABEL_PRINT_PROFILES, 
    type LabelProfileId, 
    type PrintItem 
} from '../utils/barcodePrinter';
import { 
    printDirectLabelsViaAgent,
    printTestLabelViaAgent,
} from '../utils/frantPrintClient';

interface ProductVariantItem {
    id?: string;
    variant_name?: string;
    color?: string;
    sku: string;
    stock: number;
    price?: number | string;
}

interface FrantBarcodePrintDialogProps {
    isOpen: boolean;
    onClose: () => void;
    product: {
        id?: string;
        name: string;
        sku?: string | null;
        price: number | string;
        stock?: number;
        has_variants?: boolean;
        variants?: ProductVariantItem[];
    };
    variant?: {
        sku?: string | null;
        variant_name?: string;
        color?: string;
        stock?: number;
    } | null;
    initialQuantity?: number;
}

export const FrantBarcodePrintDialog: React.FC<FrantBarcodePrintDialogProps> = ({
    isOpen,
    onClose,
    product,
    variant,
    initialQuantity = 1
}) => {
    // Variantes
    const hasMultipleVariants = Boolean(product.variants && product.variants.length > 0);
    const [selectedVariantMode, setSelectedVariantMode] = useState<'single' | 'all'>('single');
    const [activeVariantSku, setActiveVariantSku] = useState<string>(
        variant?.sku || (product.variants && product.variants.length > 0 ? product.variants[0].sku : (product.sku || ''))
    );

    const [copies, setCopies] = useState<number>(initialQuantity || 1);
    const [zoom, setZoom] = useState<number>(150); // Zoom porcentual para ver la etiqueta con claridad
    
    const [isPrinting, setIsPrinting] = useState<boolean>(false);
    const [printStatus, setPrintStatus] = useState<string | null>(null);

    if (!isOpen) return null;

    const profileId: LabelProfileId = 'two-column';
    const profile = LABEL_PRINT_PROFILES[profileId];

    // Construir la lista de artículos a imprimir según la variante seleccionada o todas
    let printItems: PrintItem[] = [];
    if (selectedVariantMode === 'all' && hasMultipleVariants && product.variants) {
        printItems = product.variants.map(v => ({
            name: product.name,
            sku: v.sku,
            price: v.price || product.price,
            quantity: copies
        }));
    } else {
        const currentVariant = product.variants?.find(v => v.sku === activeVariantSku);
        const skuToPrint = activeVariantSku || product.sku || '';
        const nameToPrint = product.name;
        printItems = [
            {
                name: nameToPrint,
                sku: skuToPrint,
                price: currentVariant?.price || product.price,
                quantity: copies
            }
        ];
    }

    const totalLabelsToPrint = printItems.reduce((acc, item) => acc + item.quantity, 0);
    const totalRows = Math.ceil(totalLabelsToPrint / 2);
    // Altura total del liner: N filas de 15mm + (N - 1) saltos de 2.5mm
    const totalHeightMm = totalRows * 15.0 + Math.max(0, totalRows - 1) * 2.5;

    // Generar el HTML 100% exacto para el preview y para la impresión física
    const labelHtml = buildBarcodePrintHtml(printItems, profile, false);

    const handleTestPrint = async () => {
        setIsPrinting(true);
        setPrintStatus('✓ Firmando en servidor y enviando prueba...');
        try {
            const res = await printTestLabelViaAgent(undefined, false);
            setPrintStatus(res.success ? `✓ ${res.message}` : `✗ ${res.message}`);
        } catch (err: any) {
            setPrintStatus(`✗ ${err?.message || 'Error enviando etiqueta de prueba.'}`);
        } finally {
            setIsPrinting(false);
            setTimeout(() => setPrintStatus(null), 3500);
        }
    };

    const handleBrowserNativePrint = () => {
        setIsPrinting(true);
        setPrintStatus('✓ Abriendo diálogo de impresión de Windows / Mozilla...');
        try {
            printBarcodeDocumentNatively(printItems, profile);
        } catch (e) {
            console.error('Error al invocar impresión nativa:', e);
        } finally {
            setTimeout(() => {
                setIsPrinting(false);
                setPrintStatus(null);
            }, 1200);
        }
    };

    const handleExecuteAgentPrint = async () => {
        setIsPrinting(true);
        setPrintStatus('✓ Firmando orden en VPS y enviando al cabezal...');
        try {
            const res = await printDirectLabelsViaAgent(printItems);
            setPrintStatus(`✓ ${res.message}`);
            setTimeout(() => {
                onClose();
            }, 1200);
        } catch (err: any) {
            console.error('Error en impresión firmada:', err);
            setPrintStatus(`✗ ${err?.message || 'Error firmando impresión. Abriendo diálogo Windows...'}`);
            printBarcodeDocumentNatively(printItems, profile);
        } finally {
            setIsPrinting(false);
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-[999999] bg-[#1E1E1E] text-[#E0E0E0] flex flex-col font-sans select-none animate-fade-in">
            {/* Barra Superior Estilo Diálogo de Impresión */}
            <div className="h-12 border-b border-[#333333] px-5 flex items-center justify-between bg-[#181818] shrink-0">
                <div className="flex items-center gap-3">
                    <span className="material-symbols-outlined text-[#D9381E] text-[22px]">print</span>
                    <h2 className="text-sm font-semibold text-white tracking-wide">
                        Imprimir Código de Barras — Frant Print
                    </h2>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono text-neutral-400">
                    <span>
                        {totalLabelsToPrint} {totalLabelsToPrint === 1 ? 'etiqueta' : 'etiquetas'} ({totalRows} {totalRows === 1 ? 'fila' : 'filas'})
                    </span>
                    <button 
                        onClick={onClose} 
                        className="text-neutral-400 hover:text-white transition p-1 cursor-pointer"
                        title="Cerrar diálogo"
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>
            </div>

            {/* Contenido Principal: Dividido en 2 Columnas */}
            <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
                {/* Panel Izquierdo: Lienzo de Previsualización (Fondo Gris Neutro con Scroll) */}
                <div className="flex-1 bg-[#2D2D2D] p-6 flex flex-col items-center justify-start overflow-y-auto relative">
                    {/* Control de Zoom Flotante */}
                    <div className="sticky top-0 z-10 self-start mb-4 bg-[#1E1E1E]/95 border border-[#3E3E42] px-2.5 py-1 rounded text-xs font-mono flex items-center gap-2 text-neutral-300 shadow-md">
                        <span>Zoom:</span>
                        <button 
                            type="button" 
                            onClick={() => setZoom(Math.max(80, zoom - 20))}
                            className="px-1.5 py-0.5 hover:bg-[#333] rounded cursor-pointer"
                        >
                            -
                        </button>
                        <span className="w-10 text-center">{zoom}%</span>
                        <button 
                            type="button" 
                            onClick={() => setZoom(Math.min(300, zoom + 20))}
                            className="px-1.5 py-0.5 hover:bg-[#333] rounded cursor-pointer"
                        >
                            +
                        </button>
                        <button 
                            type="button" 
                            onClick={() => setZoom(100)}
                            className="ml-1 text-[10px] text-neutral-400 hover:text-white underline cursor-pointer"
                        >
                            100% Real
                        </button>
                    </div>

                    {/* Regla de Cotas y Medidas Físicas Reales */}
                    <div className="mb-4 bg-[#1E1E1E]/90 border border-[#3E3E42] px-3 py-1.5 rounded text-[11px] font-mono flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-neutral-300 shadow-md">
                        <span className="text-amber-400 font-bold">Margen Izq: 3.0 mm</span>
                        <span className="text-neutral-500">•</span>
                        <span>Sticker 1: 31.5 mm</span>
                        <span className="text-neutral-500">•</span>
                        <span className="text-amber-400 font-bold">Gap Central: 2.5 mm</span>
                        <span className="text-neutral-500">•</span>
                        <span>Sticker 2: 31.5 mm</span>
                        <span className="text-neutral-500">•</span>
                        <span className="text-amber-400 font-bold">Margen Der: 1.0 mm</span>
                        <span className="text-neutral-500">|</span>
                        <span className="text-emerald-400 font-bold">Salto Vertical: 2.5 mm</span>
                    </div>

                    {/* El Papel Físico Simulado (Rollo continuo con liner y stickers troquelados) */}
                    <div 
                        className="bg-[#FAF7F0] shadow-2xl border border-neutral-500 transition-all origin-top my-2"
                        style={{
                            transform: `scale(${zoom / 100})`,
                            width: '70.5mm',
                            height: `${totalHeightMm}mm`,
                            minHeight: `${totalHeightMm}mm`,
                            boxSizing: 'border-box'
                        }}
                    >
                        <iframe
                            title="Vista Previa de Etiqueta"
                            srcDoc={labelHtml}
                            className="w-full h-full border-0 block pointer-events-none"
                            style={{
                                width: '70.5mm',
                                height: `${totalHeightMm}mm`,
                                overflow: 'visible'
                            }}
                        />
                    </div>

                    {/* Indicador de Dimensiones Exactas y Salto Vertical */}
                    <div className="mt-4 text-center space-y-1">
                        <p className="text-[11px] font-mono text-neutral-300 tracking-wider">
                            Rollo Físico Total: <strong className="text-white">70.5 mm × {totalHeightMm.toFixed(1)} mm</strong>
                        </p>
                        <p className="text-[10px] font-mono text-neutral-400">
                            {totalRows} {totalRows === 1 ? 'fila' : 'filas'} • Alto por etiqueta: 15.0 mm • <span className="text-emerald-400 font-semibold">Salto entre filas (GAP): 2.5 mm</span>
                        </p>
                    </div>
                </div>

                {/* Panel Derecho: Configuración de Impresión */}
                <div className="w-full md:w-80 lg:w-96 bg-[#1F1F1F] border-l border-[#333333] p-6 flex flex-col justify-between overflow-y-auto">
                    <div className="space-y-6">
                        {/* 1. Modo de Impresión Inteligente */}
                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-neutral-300 uppercase tracking-wider block">
                                Impresión Directa Térmica
                            </label>

                            <div className="bg-[#262626] border border-[#3E3E42] rounded-lg p-3 space-y-2">
                                <div className="flex items-center gap-2 text-emerald-400 font-mono text-xs font-bold">
                                    <span className="material-symbols-outlined text-[18px]">bolt</span>
                                    <span>Agente FrantPrint Activo (Windows)</span>
                                </div>
                                <p className="text-[11px] text-neutral-300 font-mono leading-relaxed">
                                    Envío silencioso y directo al cabezal. El agente <strong>detecta automáticamente por driver la impresora térmica que tengas conectada</strong> en este computador (en tu casa, en Ciudadela o en cualquier sede) sin mostrar cuadros de diálogo ni pedir nombres.
                                </p>
                                <div className="pt-2 border-t border-[#383838] flex items-center justify-between text-[10px] font-mono text-neutral-400">
                                    <span className="flex items-center gap-1 text-emerald-400">
                                        <span className="inline-block w-2 h-2 rounded-full bg-emerald-400"></span>
                                        Calibrado a 70.5 × 15.0 mm (Dual)
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* 2. Selector de Variantes (si el producto tiene variantes) */}
                        {hasMultipleVariants && product.variants && (
                            <div className="space-y-2">
                                <label className="text-xs font-semibold text-neutral-300 uppercase tracking-wider block">
                                    Variantes del Producto ({product.variants.length})
                                </label>
                                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                                    <button
                                        type="button"
                                        onClick={() => setSelectedVariantMode('single')}
                                        className={`py-2 px-2.5 text-center rounded border transition cursor-pointer ${
                                            selectedVariantMode === 'single'
                                                ? 'bg-[#D9381E] border-[#D9381E] text-white font-bold'
                                                : 'bg-[#2A2A2A] border-[#3E3E42] text-neutral-300 hover:bg-[#333]'
                                        }`}
                                    >
                                        Una Variante
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedVariantMode('all')}
                                        className={`py-2 px-2.5 text-center rounded border transition cursor-pointer ${
                                            selectedVariantMode === 'all'
                                                ? 'bg-[#D9381E] border-[#D9381E] text-white font-bold'
                                                : 'bg-[#2A2A2A] border-[#3E3E42] text-neutral-300 hover:bg-[#333]'
                                        }`}
                                    >
                                        Todas Juntas
                                    </button>
                                </div>

                                {selectedVariantMode === 'single' && (
                                    <select
                                        value={activeVariantSku}
                                        onChange={(e) => setActiveVariantSku(e.target.value)}
                                        className="w-full bg-[#2A2A2A] border border-[#3E3E42] text-white p-2 text-xs font-mono rounded outline-none focus:border-[#D9381E] cursor-pointer mt-1"
                                    >
                                        {product.variants.map((v) => (
                                            <option key={v.sku} value={v.sku}>
                                                {v.color || v.variant_name || 'Variante'} — SKU: {v.sku} ({v.stock} uds)
                                            </option>
                                        ))}
                                    </select>
                                )}

                                {selectedVariantMode === 'all' && (
                                    <p className="text-[10px] text-emerald-400 font-mono">
                                        ✓ Se imprimirán {copies} {copies === 1 ? 'copia' : 'copias'} de cada una de las {product.variants.length} variantes ({copies * product.variants.length} etiquetas en total).
                                    </p>
                                )}
                            </div>
                        )}

                        {/* 3. Selector de Copias */}
                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-neutral-300 uppercase tracking-wider block">
                                Copias {selectedVariantMode === 'all' ? '(Por cada variante)' : ''}
                            </label>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setCopies(Math.max(1, copies - 1))}
                                    className="w-10 h-10 bg-[#2A2A2A] hover:bg-[#333333] border border-[#3E3E42] text-white text-base font-bold rounded flex items-center justify-center transition cursor-pointer"
                                >
                                    -
                                </button>
                                <input
                                    type="number"
                                    min="1"
                                    max="500"
                                    value={copies}
                                    onChange={(e) => setCopies(Math.max(1, parseInt(e.target.value) || 1))}
                                    className="flex-1 h-10 bg-[#2A2A2A] border border-[#3E3E42] text-white text-center text-sm font-mono font-bold rounded outline-none focus:border-[#D9381E]"
                                />
                                <button
                                    type="button"
                                    onClick={() => setCopies(copies + 1)}
                                    className="w-10 h-10 bg-[#2A2A2A] hover:bg-[#333333] border border-[#3E3E42] text-white text-base font-bold rounded flex items-center justify-center transition cursor-pointer"
                                >
                                    +
                                </button>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => setCopies(1)}
                                    className="flex-1 py-1.5 bg-[#2A2A2A] hover:bg-[#333] border border-[#3E3E42] text-[11px] font-mono text-neutral-300 rounded transition cursor-pointer"
                                >
                                    1 Copia
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const currentStock = variant?.stock ?? product.stock ?? 1;
                                        setCopies(Math.max(1, currentStock));
                                    }}
                                    className="flex-1 py-1.5 bg-[#2A2A2A] hover:bg-[#333] border border-[#3E3E42] text-[11px] font-mono text-neutral-300 rounded transition cursor-pointer"
                                >
                                    Stock ({variant?.stock ?? product.stock ?? 1})
                                </button>
                            </div>
                        </div>

                        {/* 4. Especificaciones de Calibración Bloqueadas */}
                        <div className="bg-[#2A2A2A] border border-[#3E3E42] p-3 rounded space-y-1.5 font-mono text-xs">
                            <p className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider">
                                Tamaño de Papel (Calibración Física)
                            </p>
                            <p className="text-white font-bold">
                                70.5 mm × 15.0 mm (Liner) • 2 Columnas
                            </p>
                            <p className="text-[10px] text-neutral-400">
                                Margen Izq: 3.0mm | Gap: 2.5mm | Salto: 2.5mm
                            </p>
                            <p className="text-[10px] text-emerald-400">
                                ✓ Alineación y saltos bloqueados con precisión
                            </p>
                        </div>

                        {/* 5. Datos del Producto */}
                        <div className="text-xs font-mono space-y-1 text-neutral-400 border-t border-[#333333] pt-4">
                            <div className="flex justify-between">
                                <span>Producto:</span>
                                <span className="text-white truncate max-w-[170px]" title={product.name}>
                                    {product.name}
                                </span>
                            </div>
                            <div className="flex justify-between">
                                <span>Código SKU:</span>
                                <span className="text-white">{activeVariantSku || product.sku || 'N/A'}</span>
                            </div>
                            <div className="flex justify-between">
                                <span>Avances de rollo:</span>
                                <span className="text-white">{totalRows} {totalRows === 1 ? 'fila' : 'filas'}</span>
                            </div>
                        </div>
                    </div>

                    {/* Botones de Acción Abajo */}
                    <div className="pt-6 border-t border-[#333333] space-y-2.5">
                        {printStatus && (
                            <div className="p-2 text-center text-xs font-mono font-bold bg-emerald-950/80 border border-emerald-700 text-emerald-300 rounded">
                                {printStatus}
                            </div>
                        )}
                        
                        {/* BOTÓN PRINCIPAL: Impresión directa silenciosa al cabezal */}
                        <button
                            type="button"
                            onClick={handleExecuteAgentPrint}
                            disabled={isPrinting}
                            className="w-full py-3 bg-[#D9381E] hover:bg-[#B82E17] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition cursor-pointer flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                        >
                            <span className="material-symbols-outlined text-[18px]">bolt</span>
                            <span>{isPrinting ? 'Enviando a la impresora...' : 'Imprimir Etiquetas (Directo al Cabezal)'}</span>
                        </button>

                        {/* ACCIONES SECUNDARIAS */}
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={handleTestPrint}
                                disabled={isPrinting}
                                title="Lanzar 1 etiqueta de prueba a la impresora térmica"
                                className="flex-1 py-2 bg-[#2A2A2A] hover:bg-[#333333] border border-[#3E3E42] text-[11px] font-mono text-amber-400 hover:text-amber-300 rounded transition cursor-pointer flex items-center justify-center gap-1"
                            >
                                <span className="material-symbols-outlined text-[14px]">electric_bolt</span>
                                <span>Probar</span>
                            </button>
                            <button
                                type="button"
                                onClick={handleBrowserNativePrint}
                                disabled={isPrinting}
                                title="Abrir cuadro de impresión de Windows como alternativa"
                                className="flex-1 py-2 bg-[#2A2A2A] hover:bg-[#333333] border border-[#3E3E42] text-[11px] font-mono text-neutral-300 hover:text-white rounded transition cursor-pointer flex items-center justify-center gap-1"
                            >
                                <span className="material-symbols-outlined text-[14px] text-neutral-400">print</span>
                                <span>Diálogo Windows</span>
                            </button>
                            <button
                                type="button"
                                onClick={onClose}
                                disabled={isPrinting}
                                className="py-2 px-3 bg-[#2A2A2A] hover:bg-[#333333] border border-[#3E3E42] text-[11px] font-mono text-neutral-400 hover:text-white rounded transition cursor-pointer"
                            >
                                Cerrar
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};
