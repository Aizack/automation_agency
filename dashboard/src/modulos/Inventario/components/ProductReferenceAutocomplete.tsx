import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { matchesFuzzyTokens, normalizeSearchText } from '../../Cockpit/utils/textSearch';

export interface ProductReferenceCandidate {
    id: string;
    name: string;
    sku?: string | null;
    brand?: string | null;
    stock?: number | string | null;
    price?: number | string | null;
    cost_price?: number | string | null;
    category_id?: string | null;
    material?: string | null;
    style?: string | null;
    color?: string | null;
    description?: string | null;
    product_type?: string | null;
    has_variants?: boolean;
    tax_type?: string | null;
    tax_rate?: number | string | null;
    tax_included?: boolean;
    income_puc_code?: string | null;
    cogs_puc_code?: string | null;
    attributes?: Record<string, any> | null;
    variants?: Array<{
        id?: string;
        variant_name?: string;
        color?: string;
        sku?: string;
        stock?: number;
    }>;
}

interface ProductReferenceAutocompleteProps {
    label?: string;
    value: string;
    onChange: (newValue: string) => void;
    selectedBrand?: string;
    products: ProductReferenceCandidate[];
    editingProductId?: string | null;
    isDraftMode?: boolean;
    onSelectExistingProduct?: (product: ProductReferenceCandidate) => void;
    onApplyTemplate?: (product: ProductReferenceCandidate) => void;
    placeholder?: string;
    required?: boolean;
}

const MAX_RENDERED_ITEMS = 80;

export const ProductReferenceAutocomplete: React.FC<ProductReferenceAutocompleteProps> = ({
    label = 'Nombre / Referencia / Modelo *',
    value,
    onChange,
    selectedBrand = '',
    products,
    editingProductId = null,
    isDraftMode = false,
    onSelectExistingProduct,
    onApplyTemplate,
    placeholder = 'Ej: VIC10 o Montura Acetato...',
    required = false,
}) => {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const [isOpen, setIsOpen] = useState(false);
    const [filterTerm, setFilterTerm] = useState<string>('');
    const [filterMode, setFilterMode] = useState<'input' | 'all'>('all');
    const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);
    const [pickedCandidate, setPickedCandidate] = useState<ProductReferenceCandidate | null>(null);
    const [dismissedBannerForValue, setDismissedBannerForValue] = useState<string>('');

    const updateDropdownCoords = () => {
        if (!wrapperRef.current) return;
        const rect = wrapperRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        const estimatedHeight = 320;
        const top = spaceBelow < 220 && rect.top > estimatedHeight
            ? Math.max(8, rect.top - estimatedHeight - 4)
            : rect.bottom + 4;
        setCoords({ top, left: rect.left, width: rect.width });
    };

    useEffect(() => {
        if (!isOpen) return;
        updateDropdownCoords();
        const handleReposition = () => updateDropdownCoords();
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsOpen(false);
        };
        window.addEventListener('resize', handleReposition);
        window.addEventListener('scroll', handleReposition, true);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('resize', handleReposition);
            window.removeEventListener('scroll', handleReposition, true);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    const availableProducts = useMemo(() => {
        return products.filter((p) => p && p.name && (!editingProductId || String(p.id) !== String(editingProductId)));
    }, [products, editingProductId]);

    const effectiveQuery = filterMode === 'input' ? value : filterTerm;

    const { brandMatches, otherMatches, totalFilteredCount } = useMemo(() => {
        const cleanQuery = effectiveQuery.trim();
        const normalizedSelectedBrand = normalizeSearchText(selectedBrand);

        const filtered = availableProducts.filter((p) => {
            if (!cleanQuery) return true;
            const fields: Array<string | null | undefined> = [
                p.name,
                p.brand,
                p.sku,
                ...(Array.isArray(p.variants)
                    ? p.variants.flatMap((v) => [v.sku, v.variant_name, v.color])
                    : []),
            ];
            return matchesFuzzyTokens(cleanQuery, fields);
        });

        const sorted = [...filtered].sort((a, b) =>
            (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' })
        );

        const byBrand: ProductReferenceCandidate[] = [];
        const others: ProductReferenceCandidate[] = [];

        for (const p of sorted) {
            if (normalizedSelectedBrand && normalizeSearchText(p.brand) === normalizedSelectedBrand) {
                byBrand.push(p);
            } else {
                others.push(p);
            }
        }

        const limitedBrand = byBrand.slice(0, MAX_RENDERED_ITEMS);
        const remainingSlots = Math.max(0, MAX_RENDERED_ITEMS - limitedBrand.length);
        const limitedOthers = others.slice(0, remainingSlots);

        return {
            brandMatches: limitedBrand,
            otherMatches: limitedOthers,
            totalFilteredCount: byBrand.length + others.length,
        };
    }, [availableProducts, effectiveQuery, selectedBrand]);

    const exactMatch = useMemo(() => {
        const normalizedVal = normalizeSearchText(value);
        if (!normalizedVal) return null;
        const normalizedBrand = normalizeSearchText(selectedBrand);
        const exactBrandMatch = availableProducts.find(
            (p) =>
                normalizeSearchText(p.name) === normalizedVal &&
                (!normalizedBrand || normalizeSearchText(p.brand) === normalizedBrand)
        );
        if (exactBrandMatch) return exactBrandMatch;
        return availableProducts.find((p) => normalizeSearchText(p.name) === normalizedVal) || null;
    }, [availableProducts, value, selectedBrand]);

    const activeExistingMatch = useMemo(() => {
        const normalizedVal = normalizeSearchText(value);
        if (!normalizedVal) return null;
        if (pickedCandidate && normalizeSearchText(pickedCandidate.name) === normalizedVal) {
            return pickedCandidate;
        }
        return exactMatch;
    }, [pickedCandidate, exactMatch, value]);

    const showBanner = Boolean(
        activeExistingMatch &&
        normalizeSearchText(dismissedBannerForValue) !== normalizeSearchText(value)
    );

    const handleToggleDropdown = () => {
        if (isOpen) {
            setIsOpen(false);
            return;
        }
        setFilterMode('all');
        setFilterTerm('');
        updateDropdownCoords();
        setIsOpen(true);
    };

    const handleSelectCandidate = (prod: ProductReferenceCandidate) => {
        setPickedCandidate(prod);
        setDismissedBannerForValue('');
        onChange(prod.name);
        setIsOpen(false);
    };

    const renderCandidateRow = (prod: ProductReferenceCandidate) => {
        const isCurrentValue = normalizeSearchText(prod.name) === normalizeSearchText(value);
        const variantCount = Array.isArray(prod.variants) ? prod.variants.length : 0;
        const stockNum = Number(prod.stock || 0);
        return (
            <button
                key={prod.id}
                type="button"
                onClick={() => handleSelectCandidate(prod)}
                className={`w-full text-left px-3 py-2 border-b border-[#E2DFD7]/60 last:border-b-0 cursor-pointer transition flex items-center justify-between gap-2 ${
                    isCurrentValue ? 'bg-[#161616] text-white' : 'bg-white hover:bg-[#FAF8F5] text-[#161616]'
                }`}
            >
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold truncate">{prod.name}</span>
                        {prod.brand && (
                            <span
                                className={`text-[10px] px-1.5 py-0.5 font-mono uppercase tracking-wider ${
                                    isCurrentValue
                                        ? 'bg-white/15 text-white'
                                        : 'bg-[#FAF8F5] border border-[#E2DFD7] text-[#6B6862]'
                                }`}
                            >
                                {prod.brand}
                            </span>
                        )}
                    </div>
                    <div className={`text-[10px] font-mono mt-0.5 ${isCurrentValue ? 'text-white/75' : 'text-[#6B6862]'}`}>
                        SKU: {prod.sku || 'Variantes'} · Stock: {stockNum}
                        {variantCount > 0 ? ` · ${variantCount} color/var.` : ''}
                    </div>
                </div>
                <span
                    className={`text-[10px] font-bold uppercase tracking-wider shrink-0 px-2 py-0.5 ${
                        isCurrentValue ? 'text-[#FAF8F5]' : 'text-[#D9381E]'
                    }`}
                >
                    Seleccionar
                </span>
            </button>
        );
    };

    return (
        <div className="flex flex-col gap-1.5 relative">
            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold flex items-center justify-between">
                <span>{label}</span>
                {availableProducts.length > 0 && (
                    <span className="text-[10px] font-mono text-[#8C877D] normal-case tracking-normal">
                        {availableProducts.length} en catálogo
                    </span>
                )}
            </label>

            <div ref={wrapperRef} className="flex items-stretch gap-1">
                <div className="relative flex-1">
                    <input
                        ref={inputRef}
                        type="text"
                        value={value}
                        onChange={(e) => {
                            const next = e.target.value;
                            setPickedCandidate(null);
                            setDismissedBannerForValue('');
                            onChange(next);
                            setFilterMode('input');
                            if (next.trim().length > 0 && availableProducts.length > 0) {
                                updateDropdownCoords();
                                setIsOpen(true);
                            } else if (!next.trim()) {
                                setIsOpen(false);
                            }
                        }}
                        placeholder={placeholder}
                        required={required}
                        autoComplete="off"
                        className="w-full bg-white border border-[#E2DFD7] p-2.5 pr-7 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-sans font-semibold"
                    />
                    {value && (
                        <button
                            type="button"
                            onClick={() => {
                                setPickedCandidate(null);
                                setDismissedBannerForValue('');
                                onChange('');
                                inputRef.current?.focus();
                            }}
                            title="Limpiar referencia"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8C877D] hover:text-[#161616] text-xs cursor-pointer bg-transparent border-0"
                        >
                            ✕
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    onClick={handleToggleDropdown}
                    title="Desplegar y seleccionar referencias existentes"
                    className={`px-2.5 border transition cursor-pointer flex items-center justify-center shrink-0 ${
                        isOpen
                            ? 'bg-[#161616] text-white border-[#161616]'
                            : 'bg-white hover:bg-[#FAF8F5] text-[#161616] border-[#E2DFD7] hover:border-[#161616]'
                    }`}
                >
                    <span className="material-symbols-outlined text-[18px]">
                        {isOpen ? 'expand_less' : 'expand_more'}
                    </span>
                </button>
            </div>

            {showBanner && activeExistingMatch && (
                <div className="bg-[#FFF9F6] border border-[#D9381E]/50 p-2.5 text-xs space-y-2 animate-fade-in">
                    <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                            <p className="font-bold text-[#D9381E] text-[11px] uppercase tracking-wider flex items-center gap-1">
                                <span className="material-symbols-outlined text-[15px]">inventory_2</span>
                                Esta referencia ya existe en el catálogo
                            </p>
                            <p className="text-[11px] text-[#161616] mt-0.5">
                                <strong>{activeExistingMatch.name}</strong>
                                {activeExistingMatch.brand ? ` · Marca: ${activeExistingMatch.brand}` : ''}
                                {activeExistingMatch.sku ? ` · SKU: ${activeExistingMatch.sku}` : ''}
                                {` · Stock actual: ${Number(activeExistingMatch.stock || 0)}`}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setDismissedBannerForValue(value)}
                            className="text-[#6B6862] hover:text-[#161616] text-xs bg-transparent border-0 cursor-pointer shrink-0"
                            title="Ocultar aviso y continuar creando como referencia aparte"
                        >
                            ✕
                        </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        {onSelectExistingProduct && (
                            <button
                                type="button"
                                onClick={() => onSelectExistingProduct(activeExistingMatch)}
                                className="px-2.5 py-1.5 bg-[#161616] hover:bg-[#2c2c2c] text-white text-[10px] font-bold uppercase tracking-wider cursor-pointer border-0 flex items-center gap-1 transition"
                            >
                                <span className="material-symbols-outlined text-[14px]">check_circle</span>
                                {isDraftMode
                                    ? 'Usar este producto en la Orden (No duplicar)'
                                    : 'Abrir producto existente (Agregar color / stock)'}
                            </button>
                        )}
                        {onApplyTemplate && (
                            <button
                                type="button"
                                onClick={() => {
                                    onApplyTemplate(activeExistingMatch);
                                    setDismissedBannerForValue(value);
                                }}
                                className="px-2.5 py-1.5 bg-white hover:bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] hover:border-[#161616] text-[10px] font-bold uppercase tracking-wider cursor-pointer flex items-center gap-1 transition"
                            >
                                <span className="material-symbols-outlined text-[14px]">content_copy</span>
                                Usar como plantilla (Crear SKU nuevo)
                            </button>
                        )}
                    </div>
                </div>
            )}

            {isOpen && coords && createPortal(
                <>
                    <div className="fixed inset-0 z-[100019]" onClick={() => setIsOpen(false)} />
                    <div
                        style={{
                            position: 'fixed',
                            top: `${coords.top}px`,
                            left: `${coords.left}px`,
                            width: `${Math.max(coords.width, 280)}px`,
                        }}
                        className="bg-white border-2 border-[#161616] shadow-2xl z-[100020] flex flex-col max-h-[320px] animate-fade-in"
                    >
                        {filterMode === 'all' && (
                            <div className="p-2 bg-[#FAF8F5] border-b border-[#E2DFD7] flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[15px] text-[#6B6862]">search</span>
                                <input
                                    type="text"
                                    autoFocus
                                    value={filterTerm}
                                    onChange={(e) => setFilterTerm(e.target.value)}
                                    placeholder="Buscar por referencia, marca o SKU..."
                                    className="w-full bg-white border border-[#E2DFD7] px-2 py-1 text-[11px] text-[#161616] outline-none focus:border-[#161616] font-sans"
                                />
                            </div>
                        )}

                        <div className="overflow-y-auto custom-scrollbar flex-1">
                            {totalFilteredCount === 0 ? (
                                <div className="p-3 text-center space-y-1.5">
                                    <p className="text-[11px] text-[#6B6862]">
                                        {effectiveQuery.trim()
                                            ? `No se encontró "${effectiveQuery.trim()}" en el catálogo actual.`
                                            : 'Aún no hay productos guardados en el catálogo.'}
                                    </p>
                                    {effectiveQuery.trim() && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (filterMode === 'all' && filterTerm.trim()) {
                                                    onChange(filterTerm.trim());
                                                }
                                                setIsOpen(false);
                                            }}
                                            className="px-2.5 py-1 bg-[#FAF8F5] border border-[#161616] text-[10px] font-bold text-[#161616] uppercase tracking-wider cursor-pointer"
                                        >
                                            + Crear como referencia nueva
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <>
                                    {brandMatches.length > 0 && (
                                        <>
                                            <div className="px-3 py-1 bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] font-bold text-[#D9381E] uppercase tracking-wider">
                                                Referencias de {selectedBrand}
                                            </div>
                                            {brandMatches.map(renderCandidateRow)}
                                        </>
                                    )}
                                    {otherMatches.length > 0 && (
                                        <>
                                            {brandMatches.length > 0 && (
                                                <div className="px-3 py-1 bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] font-bold text-[#6B6862] uppercase tracking-wider">
                                                    Otras referencias en catálogo
                                                </div>
                                            )}
                                            {otherMatches.map(renderCandidateRow)}
                                        </>
                                    )}
                                    {totalFilteredCount > MAX_RENDERED_ITEMS && (
                                        <div className="px-3 py-1.5 bg-[#FAF8F5] border-t border-[#E2DFD7] text-[10px] text-[#6B6862] text-center font-mono">
                                            Mostrando {MAX_RENDERED_ITEMS} de {totalFilteredCount} — escribe para afinar búsqueda
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                </>,
                document.body
            )}
        </div>
    );
};
