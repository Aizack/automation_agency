import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { authFetch as fetch } from '../../../utils/api';
import { DynamicSelect } from '../../../components/DynamicSelect';
import { COLOMBIA_PRODUCT_TAX_TYPES, COLOMBIA_PRODUCT_TAX_RATES } from '../../../data/pucExpenseCategories';
import { fetchInventoryProductsApi } from '../functions/inventoryApi';
import {
    ProductReferenceAutocomplete,
    type ProductReferenceCandidate,
} from '../components/ProductReferenceAutocomplete';

export interface ColorOption {
    name: string;
    value: string;
    preview: string;
}

export const colorOptions: ColorOption[] = [
    { name: 'Negro', value: 'Negro', preview: '#000000' },
    { name: 'Carey (Animal Print)', value: 'Carey', preview: 'repeating-linear-gradient(45deg, #1f1107, #1f1107 4px, #8c5827 4px, #8c5827 8px)' },
    { name: 'Havana', value: 'Havana', preview: 'linear-gradient(135deg, #2b180d 0%, #a66a38 50%, #2b180d 100%)' },
    { name: 'Dorado', value: 'Dorado', preview: '#d4af37' },
    { name: 'Plateado', value: 'Plateado', preview: '#c0c0c0' },
    { name: 'Café / Marrón', value: 'Cafe', preview: '#5c4033' },
    { name: 'Azul Marino', value: 'Azul Marino', preview: '#000080' },
    { name: 'Rosado', value: 'Rosado', preview: '#ffc0cb' },
    { name: 'Transparente', value: 'Transparente', preview: 'linear-gradient(45deg, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0.1) 40%, rgba(255,0,0,0.6) 45%, rgba(255,0,0,0.6) 55%, rgba(255,255,255,0.1) 60%, rgba(255,255,255,0.1) 100%)' },
    { name: 'Gris', value: 'Gris', preview: '#808080' },
    { name: 'Rojo', value: 'Rojo', preview: '#ff0000' }
];

export const getColorHex = (colorName?: string, colorHex?: string) => {
    if (colorHex && colorHex.startsWith('#')) return colorHex;
    if (!colorName) return '#6b7280';
    const name = colorName.toLowerCase();
    if (name.includes('negro') || name.includes('black')) return '#111111';
    if (name.includes('café') || name.includes('cafe') || name.includes('marrón') || name.includes('marron') || name.includes('brown')) return '#5c3a21';
    if (name.includes('carey') || name.includes('tortoise')) return '#8b5a2b';
    if (name.includes('azul') || name.includes('blue')) return '#1e40af';
    if (name.includes('rojo') || name.includes('red')) return '#b91c1c';
    if (name.includes('verde') || name.includes('green')) return '#15803d';
    if (name.includes('amarillo') || name.includes('yellow')) return '#eab308';
    if (name.includes('dorado') || name.includes('gold')) return '#d97706';
    if (name.includes('plateado') || name.includes('silver')) return '#9ca3af';
    if (name.includes('rosa') || name.includes('pink')) return '#ec4899';
    if (name.includes('gris') || name.includes('gray')) return '#6b7280';
    if (name.includes('morado') || name.includes('purple')) return '#7e22ce';
    if (name.includes('blanco') || name.includes('white')) return '#ffffff';
    if (name.includes('habano') || name.includes('beige')) return '#d2b48c';
    if (name.includes('transparente') || name.includes('clear')) return '#e5e7eb';
    return '#6b7280';
};

export const getColorPreview = (name: string, colorHex?: string, customOptions?: ColorOption[]): string => {
    if (colorHex && colorHex.startsWith('#')) return colorHex;
    if (!name) return '#808080';
    const clean = name.trim().toLowerCase();
    const list = customOptions && customOptions.length > 0 ? customOptions : colorOptions;
    const opt = list.find(o => 
        o.value.toLowerCase() === clean || 
        o.name.toLowerCase() === clean || 
        clean.includes(o.value.toLowerCase()) || 
        o.value.toLowerCase().includes(clean)
    );
    if (opt) return opt.preview;
    return getColorHex(name, colorHex);
};

export interface SaaSErpProductFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    clientId: string;
    categories: any[];
    token?: string | null;
    isAdmin?: boolean;
    editingProduct?: any | null;
    isDraftMode?: boolean;
    onSaveDraft?: (draftPayload: any, keepOpen?: boolean) => void;
    onProductSaved?: () => void;
    fetchCategories?: () => Promise<void>;
    existingProducts?: ProductReferenceCandidate[];
    onSelectExistingProduct?: (product: ProductReferenceCandidate) => void;
}

export const SaaSErpProductFormModal: React.FC<SaaSErpProductFormModalProps> = ({
    isOpen,
    onClose,
    clientId,
    categories,
    token,
    isAdmin = true,
    editingProduct = null,
    isDraftMode = false,
    onSaveDraft,
    onProductSaved,
    fetchCategories,
    existingProducts,
    onSelectExistingProduct
}) => {
    // Bloquear edición manual de stock únicamente si el producto ya existe Y el usuario no es admin.
    // Al crear un producto nuevo, los colaboradores pueden definir libremente el stock inicial físico.
    const isStockBlocked = Boolean(editingProduct && !isAdmin);

    const [productFormStep, setProductFormStep] = useState<number>(1);
    const [name, setName] = useState('');
    const [sku, setSku] = useState('');
    const [brand, setBrand] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [price, setPrice] = useState<number | string>('');
    const [costPrice, setCostPrice] = useState<number | string>('');
    const [promoDiscount, setPromoDiscount] = useState<number | string>('');
    const [taxType, setTaxType] = useState<string>('EXENTO');
    const [taxRate, setTaxRate] = useState<number>(0);
    const [taxIncluded, setTaxIncluded] = useState<boolean>(true);
    const [incomePucCode, setIncomePucCode] = useState<string>('413501');
    const [cogsPucCode, setCogsPucCode] = useState<string>('613501');
    const [description, setDescription] = useState('');
    const [productType, setProductType] = useState<'product' | 'service'>('product');
    
    // Óptica / Lentes
    const [isLensMode, setIsLensMode] = useState<boolean>(false);
    const [lensDesign, setLensDesign] = useState<string>('');
    const [lensMaterial, setLensMaterial] = useState<string>('');
    const [lensTreatment, setLensTreatment] = useState<string>('');
    
    // Atributos de Marcos / Items
    const [material, setMaterial] = useState('');
    const [style, setStyle] = useState('');
    const [gender, setGender] = useState('');
    const [color, setColor] = useState('');

    // Variantes & Stock por Características (Color, Fórmula/Graduación, Presentación)
    const [hasVariants, setHasVariants] = useState<boolean>(true);
    const [useColorVariant, setUseColorVariant] = useState<boolean>(true);
    const [useFormulaVariant, setUseFormulaVariant] = useState<boolean>(false);
    const [useDetailVariant, setUseDetailVariant] = useState<boolean>(false);
    const [stock, setStock] = useState<number | string>('');
    const [minStock, setMinStock] = useState<number | string>(1);
    const [variantList, setVariantList] = useState<Array<{ id?: string, color: string, formula?: string, detail?: string, sku: string, stock: number | string, min_stock: number | string, image_url?: string }>>([
        { color: 'Negro', formula: '', detail: '', sku: '', stock: 10, min_stock: 1, image_url: '' }
    ]);
    const [activePhotoColorIdx, setActivePhotoColorIdx] = useState<number>(0);
    const [customAttrs, setCustomAttrs] = useState<Record<string, any>>({});

    // Selector de Color Personalizado & Lista de Opciones (Wabi-Sabi)
    const [availableColorOptions, setAvailableColorOptions] = useState<ColorOption[]>(colorOptions);
    const [openColorDropdownIdx, setOpenColorDropdownIdx] = useState<number | null>(null);
    const [colorDropdownCoords, setColorDropdownCoords] = useState<{ top: number; left: number; width: number } | null>(null);
    const [showCustomColorModal, setShowCustomColorModal] = useState<boolean>(false);
    const [customColorTargetIdx, setCustomColorTargetIdx] = useState<number | null>(null);
    const [newCustomColorName, setNewCustomColorName] = useState<string>('');
    const [newCustomColorHex, setNewCustomColorHex] = useState<string>('#D9381E');

    // Categoría modal rápida
    const [showCreateCategoryPrompt, setShowCreateCategoryPrompt] = useState<boolean>(false);
    const [newCategoryName, setNewCategoryName] = useState<string>('');
    const [fallbackProducts, setFallbackProducts] = useState<ProductReferenceCandidate[]>([]);

    const catalogProducts = useMemo<ProductReferenceCandidate[]>(() => {
        if (Array.isArray(existingProducts) && existingProducts.length > 0) return existingProducts;
        return fallbackProducts;
    }, [existingProducts, fallbackProducts]);

    useEffect(() => {
        if (!isOpen || !clientId) return;
        if (Array.isArray(existingProducts) && existingProducts.length > 0) return;
        let cancelled = false;
        fetchInventoryProductsApi(clientId)
            .then((items) => {
                if (!cancelled && Array.isArray(items)) {
                    setFallbackProducts(items);
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [isOpen, clientId, existingProducts]);

    const handleCreateCustomColor = () => {
        if (!newCustomColorName.trim()) return;
        const colorName = newCustomColorName.trim();
        const hex = newCustomColorHex;
        
        const newOpt: ColorOption = {
            name: colorName,
            value: colorName,
            preview: hex
        };

        setAvailableColorOptions(prev => {
            if (prev.some(o => o.value.toLowerCase() === colorName.toLowerCase())) return prev;
            return [...prev, newOpt];
        });

        if (customColorTargetIdx !== null && variantList[customColorTargetIdx]) {
            const updated = [...variantList];
            updated[customColorTargetIdx].color = colorName;
            setVariantList(updated);
        }

        setNewCustomColorName('');
        setNewCustomColorHex('#D9381E');
        setShowCustomColorModal(false);
        setCustomColorTargetIdx(null);
    };

    // Reset or initialize form when opened or editingProduct changes
    useEffect(() => {
        if (!isOpen) return;

        setProductFormStep(1);
        if (editingProduct) {
            setName(editingProduct.name || '');
            setSku(editingProduct.sku || '');
            setBrand(editingProduct.brand || '');
            setCategoryId(editingProduct.category_id ? String(editingProduct.category_id) : '');
            setPrice(editingProduct.price ?? '');
            setCostPrice(editingProduct.cost_price ?? '');
            setPromoDiscount(editingProduct.promo_discount ?? '');
            const initTaxRate = Number(editingProduct.tax_rate ?? 0);
            setTaxRate(initTaxRate);
            setTaxType(editingProduct.tax_type || (initTaxRate > 0 ? 'IVA' : 'EXENTO'));
            setTaxIncluded(editingProduct.tax_included !== undefined ? Boolean(editingProduct.tax_included) : true);
            setIncomePucCode(editingProduct.income_puc_code || (editingProduct.product_type === 'service' ? '413502' : '413501'));
            setCogsPucCode(editingProduct.cogs_puc_code || (editingProduct.product_type === 'service' ? '613502' : '613501'));
            setDescription(editingProduct.description || '');
            setProductType(editingProduct.product_type || 'product');

            const attrs = editingProduct.attributes || {};
            setCustomAttrs(attrs);
            const isLens = Boolean(attrs.is_lens) || (editingProduct.category_id && categories.find((c: any) => String(c.id) === String(editingProduct.category_id))?.name.toLowerCase().includes('lente'));
            setIsLensMode(Boolean(isLens));
            setLensDesign(attrs.lens_design || '');
            setLensMaterial(attrs.lens_material || '');
            setLensTreatment(attrs.lens_treatment || '');
            setMaterial(editingProduct.material || '');
            setStyle(editingProduct.style || '');
            setGender(attrs.gender || (editingProduct as any).gender || '');
            setColor(editingProduct.color || '');

            setHasVariants(editingProduct.has_variants ?? true);
            const cleanStock = (editingProduct.stock === 999999 || editingProduct.stock === '999999') ? '' : (editingProduct.stock ?? '');
            setStock(cleanStock);
            setMinStock(editingProduct.min_stock ?? 1);

            const catName = (categories.find((c: any) => String(c.id) === String(editingProduct.category_id))?.name || '').toLowerCase();
            const isLiquidOrAcc = catName.includes('liquido') || catName.includes('líquido') || catName.includes('solucion') || catName.includes('solución') || catName.includes('gotas') || catName.includes('accesorio') || catName.includes('limpiador');

            let hasFormulaFromVariants = false;
            let hasColorFromVariants = false;
            let hasDetailFromVariants = false;
            if (Array.isArray(editingProduct.variants) && editingProduct.variants.length > 0) {
                const mapped = editingProduct.variants.map((v: any) => {
                    let fVal = v.formula || '';
                    let cVal = v.color || '';
                    let dVal = '';
                    const vName = v.variant_name || '';

                    if (!fVal && vName.toLowerCase().includes('fórmula:')) {
                        const parts = vName.split(/fórmula:/i);
                        cVal = parts[0].replace(/[-–]\s*$/, '').trim();
                        fVal = parts[1].trim();
                    } else if (!cVal && vName && vName.toLowerCase() !== 'estándar' && vName.toLowerCase() !== 'variante') {
                        if (isLiquidOrAcc) dVal = vName;
                        else cVal = vName;
                    }
                    if (fVal) hasFormulaFromVariants = true;
                    if (cVal && cVal.toLowerCase() !== 'variante' && cVal.toLowerCase() !== 'sin color' && cVal.toLowerCase() !== 'estándar') {
                        hasColorFromVariants = true;
                    }
                    if (dVal) hasDetailFromVariants = true;
                    return {
                        id: v.id,
                        color: cVal || '',
                        formula: fVal,
                        detail: dVal,
                        sku: v.sku || '',
                        stock: (v.stock === 999999 || v.stock === '999999') ? 0 : (v.stock ?? 0),
                        min_stock: v.min_stock ?? 1,
                        image_url: v.image_url || ''
                    };
                });
                setVariantList(mapped);
                if (isLiquidOrAcc) {
                    setUseColorVariant(false);
                    setUseFormulaVariant(false);
                    setUseDetailVariant(hasDetailFromVariants);
                } else {
                    setUseFormulaVariant(Boolean(isLens || hasFormulaFromVariants));
                    setUseColorVariant(hasColorFromVariants || (!hasFormulaFromVariants && !isLens));
                    setUseDetailVariant(hasDetailFromVariants);
                }
            } else {
                setVariantList([{ color: isLens ? 'Transparente' : (isLiquidOrAcc ? '' : 'Negro'), formula: '', detail: '', sku: editingProduct.sku || '', stock: (editingProduct.stock === 999999 || editingProduct.stock === '999999') ? 10 : (editingProduct.stock || 10), min_stock: editingProduct.min_stock || 1, image_url: editingProduct.image_url || '' }]);
                if (isLiquidOrAcc) {
                    setUseColorVariant(false);
                    setUseFormulaVariant(false);
                    setUseDetailVariant(false);
                } else {
                    setUseFormulaVariant(Boolean(isLens));
                    setUseColorVariant(!isLens);
                    setUseDetailVariant(false);
                }
            }
            setActivePhotoColorIdx(0);
        } else {
            resetFormFields();
        }
    }, [isOpen, editingProduct]);

    const resetFormFields = () => {
        setProductFormStep(1);
        setName('');
        setSku('');
        setBrand('');
        setCategoryId('');
        setPrice('');
        setCostPrice('');
        setPromoDiscount('');
        setTaxType('EXENTO');
        setTaxRate(0);
        setTaxIncluded(true);
        setIncomePucCode('413501');
        setCogsPucCode('613501');
        setDescription('');
        setProductType('product');
        setIsLensMode(false);
        setLensDesign('');
        setLensMaterial('');
        setLensTreatment('');
        setMaterial('');
        setStyle('');
        setGender('');
        setColor('');
        setHasVariants(true);
        setUseColorVariant(true);
        setUseFormulaVariant(false);
        setUseDetailVariant(false);
        setStock('');
        setMinStock(5);
        setVariantList([{ color: 'Negro', formula: '', detail: '', sku: '', stock: 10, min_stock: 1, image_url: '' }]);
        setActivePhotoColorIdx(0);
        setCustomAttrs({});
    };

    const handleSelectCategory = (catId: string) => {
        setCategoryId(catId);
        const selectedCat = categories.find((c: any) => String(c.id) === String(catId));
        if (selectedCat) {
            const catLower = selectedCat.name.toLowerCase();
            if (catLower.includes('lente')) {
                setIsLensMode(true);
                setUseFormulaVariant(true);
                setUseColorVariant(catLower.includes('contacto'));
                setUseDetailVariant(false);
                if (productType === 'service') setProductType('product');
                if (stock === 999999) setStock('');
            } else if (catLower.includes('liquido') || catLower.includes('líquido') || catLower.includes('solucion') || catLower.includes('solución') || catLower.includes('gotas') || catLower.includes('accesorio') || catLower.includes('limpiador')) {
                setIsLensMode(false);
                setUseColorVariant(false);
                setUseFormulaVariant(false);
                setUseDetailVariant(false);
                if (stock === 999999) setStock('');
            } else {
                setIsLensMode(false);
                setUseColorVariant(true);
                setUseFormulaVariant(false);
                setUseDetailVariant(false);
            }
        }
    };

    const handleCreateCategory = async () => {
        if (!newCategoryName.trim()) return;
        try {
            const authToken = token || localStorage.getItem('emp_token') || localStorage.getItem('auth_token') || localStorage.getItem('token') || '';
            const res = await fetch(`/api/clients/${clientId}/categories`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${authToken}`
                },
                body: JSON.stringify({ name: newCategoryName })
            });
            const json = await res.json();
            if (json.success) {
                if (fetchCategories) await fetchCategories();
                setCategoryId(json.category.id.toString());
                setNewCategoryName('');
                setShowCreateCategoryPrompt(false);
            } else {
                alert(json.error || 'Error al crear la categoría.');
            }
        } catch (err: any) {
            alert('Error de conexión al crear categoría: ' + err.message);
        }
    };

    const handleApplyExistingTemplate = (prod: ProductReferenceCandidate) => {
        if (prod.name) setName(prod.name);
        if (prod.brand) setBrand(prod.brand);
        if (prod.category_id) {
            handleSelectCategory(String(prod.category_id));
        }
        if (prod.material) setMaterial(prod.material);
        if (prod.style) setStyle(prod.style);
        const attrs = prod.attributes || {};
        if (attrs.gender) setGender(String(attrs.gender));
        if (prod.price !== undefined && prod.price !== null && prod.price !== '') {
            setPrice(prod.price);
        }
        if (prod.cost_price !== undefined && prod.cost_price !== null && prod.cost_price !== '') {
            setCostPrice(prod.cost_price);
        }
        if (prod.description) setDescription(prod.description);
        if (prod.tax_type) setTaxType(prod.tax_type);
        if (prod.tax_rate !== undefined && prod.tax_rate !== null && prod.tax_rate !== '') {
            setTaxRate(Number(prod.tax_rate) || 0);
        }
        if (prod.tax_included !== undefined) setTaxIncluded(Boolean(prod.tax_included));
    };

    const handleSubmit = async (e: React.FormEvent, keepOpen: boolean = false) => {
        e.preventDefault();

        const isLensType = isLensMode || (categoryId && categories.find((c: any) => String(c.id) === String(categoryId))?.name.toLowerCase().includes('lente')) || Boolean(lensDesign || lensMaterial || lensTreatment);
        const resolvedProductType = productType === 'service' ? 'service' : 'product';
        const hasVarBool = hasVariants && resolvedProductType === 'product' && variantList.length > 0;

        const formattedVariants = hasVarBool ? variantList.map(v => {
            const parts: string[] = [];
            const cClean = v.color ? v.color.trim() : '';
            const fClean = v.formula ? v.formula.trim() : '';
            const dClean = v.detail ? v.detail.trim() : '';

            if (useColorVariant && cClean && cClean.toLowerCase() !== 'sin color') {
                parts.push(cClean);
            }
            if (useFormulaVariant && fClean) {
                parts.push(`Fórmula: ${fClean}`);
            }
            if (useDetailVariant && dClean) {
                parts.push(dClean);
            }
            // Fallback cuando ningún campo está seleccionado o todos están vacíos
            if (parts.length === 0) {
                if (dClean) parts.push(dClean);
                else if (fClean) parts.push(`Fórmula: ${fClean}`);
                else if (cClean && cClean.toLowerCase() !== 'sin color') parts.push(cClean);
                else parts.push('Estándar');
            }
            const vName = parts.join(' - ');

            return {
                ...(v.id ? { id: v.id } : {}),
                variant_name: vName,
                formula: useFormulaVariant && fClean ? fClean : null,
                color_hex: null,
                sku: v.sku ? v.sku.trim() : '',
                stock: v.stock === '' ? 0 : (parseInt(v.stock.toString()) || 0),
                min_stock: v.min_stock === '' ? 1 : (parseInt(v.min_stock.toString()) || 1),
                image_url: v.image_url || null
            };
        }) : [];

        const calculatedTotalStock = resolvedProductType === 'service'
            ? 0
            : (hasVarBool 
                ? variantList.reduce((sum, v) => sum + (parseInt(v.stock?.toString() || '0') || 0), 0)
                : (stock === '' ? 0 : (parseInt(stock.toString()) || 0)));

        const calculatedMinStock = resolvedProductType === 'service'
            ? 0
            : (hasVarBool 
                ? (variantList.length > 0 ? (parseInt(variantList[0].min_stock?.toString() || '1') || 1) : 2)
                : (minStock === '' ? 1 : (parseInt(minStock.toString()) || 1)));

        const finalSku = hasVarBool 
            ? null 
            : (sku.trim() || null);

        const primaryImageUrl = hasVarBool 
            ? (variantList.find(v => v.image_url?.trim())?.image_url || null) 
            : null;

        const lensDetailStr = [lensDesign, lensMaterial, lensTreatment].filter(Boolean).join(' - ');
        const finalName = name.trim() || (isLensType && lensDetailStr ? `Lente ${lensDetailStr}`.trim() : 'Producto Sin Nombre');

        const body = { 
            name: finalName, 
            sku: finalSku, 
            description: description.trim() || (isLensType ? lensTreatment : null), 
            price: price === '' ? 0 : (typeof price === 'string' ? parseFloat(price) : price), 
            stock: calculatedTotalStock,
            min_stock: calculatedMinStock,
            cost_price: costPrice === '' ? 0 : (typeof costPrice === 'string' ? parseFloat(costPrice) : costPrice),
            brand: brand.trim() || (isLensType ? 'Lentes' : null),
            material: isLensType ? (lensMaterial || material || null) : (material || null),
            style: isLensType ? (lensDesign || style || null) : (style || null),
            color: hasVarBool ? variantList.map(v => v.color).filter(Boolean).join(', ') : (color || null),
            image_url: primaryImageUrl,
            promo_discount: promoDiscount === '' ? 0 : (typeof promoDiscount === 'string' ? parseFloat(promoDiscount) : promoDiscount),
            tax_type: taxType,
            tax_rate: taxRate,
            tax_included: taxIncluded,
            income_puc_code: incomePucCode,
            cogs_puc_code: cogsPucCode,
            category_id: categoryId || null,
            product_type: resolvedProductType,
            has_variants: hasVarBool,
            variants: formattedVariants,
            attributes: {
                ...(customAttrs || {}),
                tax_rate: taxRate,
                is_lens: isLensType,
                lens_design: lensDesign,
                lens_material: lensMaterial,
                lens_treatment: lensTreatment,
                gender: gender || null
            }
        };

        if (isDraftMode) {
            if (onSaveDraft) {
                onSaveDraft(body, keepOpen);
            }
            if (keepOpen) {
                resetFormFields();
                alert('✓ Producto borrador guardado.\n\nFormulario preparado para agregar otro producto.');
            } else {
                onClose();
            }
            return;
        }

        try {
            const url = editingProduct 
                ? `/api/clients/${clientId}/products/${editingProduct.id}`
                : `/api/clients/${clientId}/products`;
            const method = editingProduct ? 'PUT' : 'POST';

            const authToken = token || localStorage.getItem('emp_token') || localStorage.getItem('auth_token') || localStorage.getItem('token') || '';
            const res = await fetch(url, {
                method,
                headers: { 
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${authToken}`
                },
                body: JSON.stringify(body)
            });
            const data = await res.json();

            if (data.success) {
                if (onProductSaved) onProductSaved();
                if (keepOpen) {
                    resetFormFields();
                    alert('✓ Producto guardado con éxito.\n\nFormulario despejado para ingresar un nuevo producto.');
                } else {
                    onClose();
                }
            } else {
                alert(data.error || 'Error al guardar el producto.');
            }
        } catch (err: any) {
            alert('Error al procesar la solicitud: ' + err.message);
        }
    };

    const formatPrice = (val: string | number) => {
        const num = typeof val === 'string' ? parseFloat(val) : val;
        if (isNaN(num)) return '$ 0 COP';
        return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(num);
    };

    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 bg-[#161616]/60 backdrop-blur-md z-[9999] flex items-center justify-center p-2 sm:p-4">
            
            {/* Modal Secundario Rápido para Crear Nueva Categoría */}
            {showCreateCategoryPrompt && (
                <div className="fixed inset-0 bg-black/50 z-[10005] flex items-center justify-center p-4">
                    <div className="bg-[#F6F4EE] border border-[#161616] p-6 w-full max-w-md shadow-xl space-y-4">
                        <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2">
                            <h4 className="font-serif text-lg text-[#161616]">Crear Nueva Categoría</h4>
                            <button 
                                type="button" 
                                onClick={() => setShowCreateCategoryPrompt(false)}
                                className="text-[#161616] hover:text-[#D9381E] text-2xl font-light cursor-pointer border-0 bg-transparent"
                            >
                                &times;
                            </button>
                        </div>
                        <div>
                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold block mb-1">Nombre de la Categoría</label>
                            <input 
                                type="text"
                                className="w-full bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] rounded-none font-sans font-semibold"
                                placeholder="Ej: Monturas Sol, Lentes de Contacto..."
                                value={newCategoryName}
                                onChange={(e) => setNewCategoryName(e.target.value)}
                                autoFocus
                            />
                        </div>
                        <div className="flex justify-end gap-3 pt-3 border-t border-[#E2DFD7]">
                            <button 
                                type="button"
                                onClick={() => setShowCreateCategoryPrompt(false)}
                                className="px-4 py-2 bg-transparent border border-[#E2DFD7] text-[#161616] text-xs font-semibold rounded-none transition cursor-pointer uppercase tracking-wider"
                            >
                                Cancelar
                            </button>
                            <button 
                                type="button"
                                onClick={handleCreateCategory}
                                disabled={!newCategoryName.trim()}
                                className="px-4 py-2 bg-[#D9381E] hover:bg-[#b82e18] disabled:opacity-50 text-white text-xs font-semibold rounded-none transition cursor-pointer border-0 flex items-center gap-1.5 uppercase tracking-wider"
                            >
                                Crear
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Crear / Personalizar Nuevo Color (Estilo Paint) - Wabi-Sabi */}
            {showCustomColorModal && (
                <div className="fixed inset-0 bg-black/60 z-[10005] flex items-center justify-center p-4 backdrop-blur-xs">
                    <div className="bg-[#F6F4EE] border border-[#161616] p-6 w-full max-w-md shadow-2xl space-y-5 animate-fade-in">
                        <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
                            <div className="flex items-center gap-2">
                                <span className="material-symbols-outlined text-[#D9381E] text-[22px]">palette</span>
                                <h4 className="font-serif text-lg text-[#161616] font-normal">
                                    Crear / Personalizar Nuevo Color
                                </h4>
                            </div>
                            <button 
                                type="button" 
                                onClick={() => {
                                    setShowCustomColorModal(false);
                                    setCustomColorTargetIdx(null);
                                }}
                                className="text-[#161616] hover:text-[#D9381E] text-2xl font-light cursor-pointer border-0 bg-transparent"
                            >
                                &times;
                            </button>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold block mb-1">
                                    Nombre del Color *
                                </label>
                                <input 
                                    type="text"
                                    className="w-full bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] rounded-none font-sans font-medium"
                                    placeholder="Ej. Violeta, Azul Rey, Verde Esmeralda"
                                    value={newCustomColorName}
                                    onChange={(e) => setNewCustomColorName(e.target.value)}
                                    autoFocus
                                />
                            </div>

                            <div>
                                <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold block mb-1">
                                    Color Interactivo (Paint) *
                                </label>
                                <div className="flex gap-3 items-center">
                                    <input 
                                        type="color"
                                        className="w-12 h-12 border border-[#E2DFD7] cursor-pointer p-0 bg-transparent rounded-none"
                                        value={newCustomColorHex}
                                        onChange={(e) => setNewCustomColorHex(e.target.value)}
                                    />
                                    <input 
                                        type="text"
                                        className="flex-1 bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] font-mono outline-none focus:border-[#161616] rounded-none uppercase font-semibold"
                                        value={newCustomColorHex}
                                        onChange={(e) => setNewCustomColorHex(e.target.value)}
                                        placeholder="#HEX"
                                    />
                                </div>
                            </div>

                            {/* Card de Vista Previa Wabi-Sabi */}
                            <div className="bg-white border border-[#E2DFD7] p-4 flex items-center justify-between">
                                <span className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">
                                    Vista Previa:
                                </span>
                                <div className="flex items-center gap-3">
                                    <span 
                                        className="w-7 h-7 rounded-none border border-black/20 shadow-xs"
                                        style={{ background: newCustomColorHex }}
                                    />
                                    <div className="text-right">
                                        <p className="text-xs font-bold text-[#161616]">
                                            {newCustomColorName.trim() || 'Sin Nombre'}
                                        </p>
                                        <p className="text-[10px] text-[#6B6862] font-mono uppercase">
                                            {newCustomColorHex}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="flex justify-end gap-3 pt-3 border-t border-[#E2DFD7]">
                            <button 
                                type="button"
                                onClick={() => {
                                    setShowCustomColorModal(false);
                                    setCustomColorTargetIdx(null);
                                }}
                                className="px-5 py-2.5 bg-transparent border border-[#E2DFD7] hover:border-[#161616] text-[#161616] text-xs font-bold rounded-none transition cursor-pointer uppercase tracking-wider"
                            >
                                Cancelar
                            </button>
                            <button 
                                type="button"
                                onClick={handleCreateCustomColor}
                                disabled={!newCustomColorName.trim()}
                                className="px-6 py-2.5 bg-[#161616] hover:bg-[#D9381E] disabled:opacity-50 text-white text-xs font-bold rounded-none transition cursor-pointer border-0 flex items-center gap-1.5 uppercase tracking-wider shadow-sm"
                            >
                                <span className="material-symbols-outlined text-[16px]">check</span>
                                Crear Color
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* WIDESCREEN EDITORIAL WABI-SABI PRODUCT FORM MODAL */}
            <div className="bg-[#F6F4EE] border border-[#161616] w-full max-w-[1540px] max-h-[calc(100vh-2.5rem)] h-full sm:h-[86vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fade-in modal-stepper-mobile">
                
                {/* Header del Modal */}
                <div className="px-6 sm:px-8 py-4 sm:py-5 border-b border-[#E2DFD7] flex justify-between items-center bg-[#F6F4EE] shrink-0">
                    <div>
                        <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-sans block">
                            {isDraftMode ? 'ORDEN DE COMPRA — PRODUCTO BORRADOR' : 'FORMULARIO DE INVENTARIO ERP'}
                        </span>
                        <h3 className="font-serif text-2xl sm:text-3xl font-normal text-[#161616] leading-tight">
                            {editingProduct ? 'Editar Producto o Servicio' : 'Crear / Editar Producto o Servicio de Venta'}
                        </h3>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-[#161616] hover:text-[#D9381E] text-3xl font-light cursor-pointer border-0 bg-transparent leading-none"
                        title="Cerrar modal"
                    >
                        &times;
                    </button>
                </div>

                {/* Indicador Stepper de Pasos — Grid exacto en móvil (0 cortes) + Editorial en PC */}
                <div className="px-3 md:px-4 py-2.5 bg-[#FAF8F5] border-b border-[#E2DFD7] shrink-0">
                    {/* Móvil (< 768px): grid-cols-3 (o grid-cols-2 si es Servicio), sin scroll horizontal */}
                    <div className={`grid gap-1.5 md:hidden ${productType === 'service' ? 'grid-cols-2' : 'grid-cols-3'}`}>
                        <button
                            type="button"
                            onClick={() => setProductFormStep(1)}
                            className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold border text-center cursor-pointer truncate transition ${
                                productFormStep === 1
                                    ? 'bg-[#D9381E] text-white border-[#D9381E]'
                                    : productFormStep > 1
                                    ? 'bg-[#EAE6DF] text-[#121417] border-[#E2DFD7]'
                                    : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
                            }`}
                        >
                            1. Datos
                        </button>
                        {productType === 'product' && (
                            <button
                                type="button"
                                onClick={() => setProductFormStep(2)}
                                className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold border text-center cursor-pointer truncate transition ${
                                    productFormStep === 2
                                        ? 'bg-[#D9381E] text-white border-[#D9381E]'
                                        : productFormStep > 2
                                        ? 'bg-[#EAE6DF] text-[#121417] border-[#E2DFD7]'
                                        : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
                                }`}
                            >
                                2. Stock/Foto
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setProductFormStep(3)}
                            className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold border text-center cursor-pointer truncate transition ${
                                productFormStep === 3
                                    ? 'bg-[#D9381E] text-white border-[#D9381E]'
                                    : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
                            }`}
                        >
                            {productType === 'service' ? '2. Precios' : '3. Precios'}
                        </button>
                    </div>

                    {/* Escritorio (>= 768px) */}
                    <div className="hidden md:flex items-center gap-3 w-full">
                        <button
                            type="button"
                            onClick={() => setProductFormStep(1)}
                            className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition flex items-center gap-1.5 shrink-0 ${
                                productFormStep === 1
                                    ? 'bg-[#161616] text-white border-[#161616]'
                                    : productFormStep > 1
                                    ? 'bg-[#EAE6DF] text-[#161616] border-[#E2DFD7]'
                                    : 'bg-white text-[#6B6862] border-[#E2DFD7]'
                            }`}
                        >
                            <span className="w-4 h-4 rounded-full bg-[#D9381E] text-white text-[9px] flex items-center justify-center font-mono font-bold">1</span>
                            <span>1. Datos Básicos</span>
                        </button>

                        {productType === 'product' && (
                            <>
                                <span className="text-[#E2DFD7] font-bold text-xs shrink-0">→</span>

                                <button
                                    type="button"
                                    onClick={() => setProductFormStep(2)}
                                    className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition flex items-center gap-1.5 shrink-0 ${
                                        productFormStep === 2
                                            ? 'bg-[#161616] text-white border-[#161616]'
                                            : productFormStep > 2
                                            ? 'bg-[#EAE6DF] text-[#161616] border-[#E2DFD7]'
                                            : 'bg-white text-[#6B6862] border-[#E2DFD7]'
                                    }`}
                                >
                                    <span className="w-4 h-4 rounded-full bg-[#D9381E] text-white text-[9px] flex items-center justify-center font-mono font-bold">2</span>
                                    <span>2. Variantes & Stock ({variantList.length})</span>
                                </button>
                            </>
                        )}

                        <span className="text-[#E2DFD7] font-bold text-xs shrink-0">→</span>

                        <button
                            type="button"
                            onClick={() => setProductFormStep(3)}
                            className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition flex items-center gap-1.5 shrink-0 ${
                                productFormStep === 3
                                    ? 'bg-[#D9381E] text-white border-[#D9381E]'
                                    : 'bg-white text-[#6B6862] border-[#E2DFD7]'
                            }`}
                        >
                            <span className="w-4 h-4 rounded-full bg-white text-[#161616] text-[9px] flex items-center justify-center font-mono font-bold">
                                {productType === 'service' ? '2' : '3'}
                            </span>
                            <span>{productType === 'service' ? '2. Precios & Guardar' : '3. Precios & Guardar'}</span>
                        </button>
                    </div>
                </div>

                {/* Formulario Dinámico por Pasos */}
                <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden min-h-0">
                    <div className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto custom-scrollbar">
                        
                        {/* PASO 1: DATOS BÁSICOS Y CLASIFICACIÓN */}
                        {productFormStep === 1 && (
                            <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
                                <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2 mb-4">
                                    <h4 className="font-serif text-xl text-[#161616] font-normal">
                                        1. Datos Básicos & Clasificación
                                    </h4>
                                    {editingProduct && (
                                        <button
                                            type="button"
                                            onClick={(e) => handleSubmit(e, false)}
                                            className="bg-[#161616] hover:bg-[#D9381E] text-white border-0 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer flex items-center gap-1.5 transition shadow-sm"
                                            title="Guardar Cambios Rápido"
                                        >
                                            <span className="material-symbols-outlined text-[16px]">save</span>
                                            <span>Guardar</span>
                                        </button>
                                    )}
                                </div>

                                {/* Selector Categoría + Selector Tipo de Ítem */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-4">
                                    <div className="flex flex-col gap-1.5">
                                        <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Tipo de Ítem *</label>
                                        <select
                                            value={isLensMode ? 'lens' : productType}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                if (val === 'lens') {
                                                    setIsLensMode(true);
                                                    setProductType('product');
                                                    if (stock === 999999) setStock('');
                                                    const lentesCat = categories.find((c: any) => c.name.toLowerCase().includes('lente'));
                                                    if (lentesCat && !categoryId) setCategoryId(String(lentesCat.id));
                                                } else if (val === 'service') {
                                                    setIsLensMode(false);
                                                    setProductType('service');
                                                    setStock(0);
                                                    setHasVariants(false);
                                                } else {
                                                    setIsLensMode(false);
                                                    setProductType('product');
                                                    if (stock === 999999) setStock('');
                                                }
                                            }}
                                            className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] font-semibold outline-none focus:border-[#161616] transition rounded-none"
                                        >
                                            <option value="product">Producto Inventariable (Físico)</option>
                                            <option value="lens">Lentes</option>
                                            <option value="service">Servicio / Honorario Médico (Sin Stock)</option>
                                        </select>
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                        <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold flex items-center justify-between">
                                            <span>Categoría del Producto *</span>
                                        </label>
                                        <div className="flex gap-2">
                                            <select 
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] font-semibold outline-none focus:border-[#161616] transition w-full rounded-none"
                                                value={categoryId}
                                                onChange={(e) => {
                                                    if (e.target.value === 'new') {
                                                        setShowCreateCategoryPrompt(true);
                                                    } else {
                                                        handleSelectCategory(e.target.value);
                                                    }
                                                }}
                                            >
                                                <option value="">-- Selecciona Categoría --</option>
                                                {categories.map((cat: any) => (
                                                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                                                ))}
                                                <option value="new" className="font-bold text-[#D9381E]">+ Crear Nueva Categoría</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>

                                {/* Características del Lente */}
                                {(isLensMode || (categoryId && categories.find((c: any) => String(c.id) === String(categoryId))?.name.toLowerCase().includes('lente'))) && (
                                    <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-4 space-y-4 mb-5 rounded-none text-[#161616]">
                                        <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2.5">
                                            <div className="flex items-center gap-2">
                                                <span className="material-symbols-outlined text-[#D9381E] text-[18px]">visibility</span>
                                                <span className="text-xs font-bold text-[#161616] uppercase tracking-wider">Características del Lente / Cristal</span>
                                            </div>
                                            <span className="text-[10px] bg-white text-[#161616] border border-[#E2DFD7] px-2 py-0.5 font-mono uppercase tracking-wider font-semibold">
                                                Atributos Ópticos
                                            </span>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div className="flex flex-col gap-1.5">
                                                <DynamicSelect
                                                    clientId={clientId}
                                                    categoryKey="lens_designs"
                                                    categoryTitle="Diseño / Tipo de Uso de Lente"
                                                    label="Tipo de Uso"
                                                    value={lensDesign}
                                                    onChange={(val) => setLensDesign(val)}
                                                    placeholder="– Seleccione Tipo de Uso –"
                                                />
                                            </div>

                                            <div className="flex flex-col gap-1.5">
                                                <DynamicSelect
                                                    clientId={clientId}
                                                    categoryKey="lens_materials"
                                                    categoryTitle="Material del Cristal / Lente"
                                                    label="Material del Cristal"
                                                    value={lensMaterial}
                                                    onChange={(val) => setLensMaterial(val)}
                                                    placeholder="– Seleccione Material –"
                                                />
                                            </div>

                                            <div className="flex flex-col gap-1.5 sm:col-span-2">
                                                <DynamicSelect
                                                    clientId={clientId}
                                                    categoryKey="lens_treatments"
                                                    categoryTitle="Tratamiento / Filtro de Lente"
                                                    label="Tratamiento / Filtro"
                                                    value={lensTreatment}
                                                    onChange={(val) => setLensTreatment(val)}
                                                    placeholder="– Seleccione Tratamiento –"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Marca & Referencia */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-4">
                                    {productType === 'product' && (
                                        <div className="flex flex-col gap-1.5">
                                            <DynamicSelect
                                                clientId={clientId}
                                                categoryKey="brands"
                                                categoryTitle="Marcas / Fabricantes"
                                                label="Marca / Fabricante"
                                                value={brand}
                                                onChange={(val) => setBrand(val)}
                                                placeholder="– Seleccionar / Escribir Marca –"
                                            />
                                        </div>
                                    )}

                                    <div className={productType === 'service' ? 'col-span-2' : ''}>
                                        <ProductReferenceAutocomplete
                                            label="Nombre / Referencia / Modelo *"
                                            value={name}
                                            onChange={setName}
                                            selectedBrand={brand}
                                            products={catalogProducts}
                                            editingProductId={editingProduct?.id || null}
                                            isDraftMode={isDraftMode}
                                            onSelectExistingProduct={onSelectExistingProduct}
                                            onApplyTemplate={handleApplyExistingTemplate}
                                            placeholder="Ej: Montura Acetato KOI Titanium Black"
                                            required
                                        />
                                    </div>
                                </div>

                                {/* Material de Montura / Ítem & Género */}
                                {productType === 'product' && Boolean(categoryId && (categories.find((c: any) => String(c.id) === String(categoryId))?.name || '').toLowerCase().includes('montura')) && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 mb-4">
                                        <div className="flex flex-col gap-1.5">
                                            <DynamicSelect
                                                clientId={clientId}
                                                categoryKey="frame_materials"
                                                categoryTitle="Materiales de Montura / Marco"
                                                label="Material de Montura / Marco"
                                                value={material}
                                                onChange={(val) => setMaterial(val)}
                                                placeholder="– Seleccionar Material –"
                                            />
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <DynamicSelect
                                                clientId={clientId}
                                                categoryKey="target_genders"
                                                categoryTitle="Género / Público Objetivo"
                                                label="Género / Público Objetivo"
                                                value={gender}
                                                onChange={(val) => setGender(val)}
                                                placeholder="– Seleccionar Género –"
                                            />
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <DynamicSelect
                                                clientId={clientId}
                                                categoryKey="frame_styles"
                                                categoryTitle="Estructura / Tipo de Montura"
                                                label="Tipo de Montura / Aro"
                                                value={style}
                                                onChange={(val) => setStyle(val)}
                                                placeholder="– Seleccionar Estructura –"
                                            />
                                        </div>
                                    </div>
                                )}

                                {/* SKU Producto Simple */}
                                {(!hasVariants || productType === 'service') ? (
                                    <div className="flex flex-col gap-1.5 mb-4">
                                        <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold flex items-center justify-between">
                                            <span>SKU / Código de Barras (Producto Simple)</span>
                                            <span className="text-[10px] text-[#D9381E] font-bold flex items-center gap-1">
                                                <span className="material-symbols-outlined text-[13px]">barcode_scanner</span>
                                                Pistola Lectora
                                            </span>
                                        </label>
                                        <input 
                                            type="text"
                                            maxLength={8}
                                            className="w-full bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition font-mono uppercase rounded-none"
                                            value={sku}
                                            onChange={(e) => setSku(e.target.value.replace(/[^0-9]/g, '').slice(0, 8))}
                                            placeholder="Automático (8 dígitos)..."
                                        />
                                    </div>
                                ) : (
                                    <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-3 flex items-center justify-between mb-4">
                                        <div className="flex items-center gap-2">
                                            <span className="material-symbols-outlined text-[#D9381E] text-[20px]">tune</span>
                                            <div>
                                                <p className="text-xs font-bold text-[#161616]">Producto con Variantes por Características Activas</p>
                                                <p className="text-[10px] text-[#6B6862]">Los códigos SKU y stock se definen individualmente por cada variante (color, fórmula, etc.) en el Paso 2.</p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setHasVariants(false)}
                                            className="px-3 py-1 bg-[#FCE8E6] hover:bg-[#F5C6CB] text-[#C5221F] border border-[#F5C6CB] text-[10px] font-bold transition flex items-center gap-1 cursor-pointer shrink-0 rounded-none uppercase tracking-wider"
                                            title="Convertir a Producto Simple"
                                        >
                                            <span className="material-symbols-outlined text-[14px]">close</span>
                                            Producto Simple
                                        </button>
                                    </div>
                                )}

                                {/* Navegación Paso 1 */}
                                <div className="pt-6 border-t border-[#E2DFD7] flex justify-between items-center">
                                    <div>
                                        {editingProduct && (
                                            <span className="text-[10px] text-[#6B6862] font-medium hidden sm:inline">
                                                * Puedes guardar cambios desde cualquier paso sin recorrer todo el formulario.
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {editingProduct && (
                                            <button 
                                                type="button"
                                                onClick={(e) => handleSubmit(e, false)}
                                                className="bg-[#D9381E] hover:bg-[#b82e18] text-white border-0 px-6 py-3 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer shadow-sm flex items-center gap-1.5 transition"
                                            >
                                                <span className="material-symbols-outlined text-[16px]">save</span>
                                                Guardar Cambios
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => setProductFormStep(productType === 'service' ? 3 : 2)}
                                            className="bg-[#161616] hover:bg-[#2c2c2c] text-white border-0 px-8 py-3 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer shadow-sm flex items-center gap-2 transition"
                                        >
                                            Siguiente
                                            <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* PASO 2: VARIANTES DE COLOR Y STOCK */}
                        {productFormStep === 2 && productType === 'product' && (
                            <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
                                <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2 mb-4">
                                    <h4 className="font-serif text-xl text-[#161616] font-normal">
                                        2. Variantes por Características, Fotografía & Control de Stock
                                    </h4>
                                    {editingProduct && (
                                        <button
                                            type="button"
                                            onClick={(e) => handleSubmit(e, false)}
                                            className="bg-[#161616] hover:bg-[#D9381E] text-white border-0 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer flex items-center gap-1.5 transition shadow-sm"
                                            title="Guardar Cambios Rápido"
                                        >
                                            <span className="material-symbols-outlined text-[16px]">save</span>
                                            <span>Guardar</span>
                                        </button>
                                    )}
                                </div>

                                {/* Sección de Fotografía del Producto por Variante */}
                                <div className="bg-white border border-[#E2DFD7] p-5 space-y-4 mb-4">
                                    <div className="flex justify-between items-baseline border-b border-[#E2DFD7] pb-2">
                                        <h4 className="font-serif text-lg text-[#161616] font-normal">Fotografía del Ítem</h4>
                                        <span className="text-[10px] text-[#D9381E] font-bold uppercase tracking-wider">
                                            COLOR: {variantList[activePhotoColorIdx]?.color || 'NEGRO'}
                                        </span>
                                    </div>

                                    <div className="flex flex-col md:flex-row items-center gap-6">
                                        <label className="photo-dropzone-compact relative group cursor-pointer shrink-0 w-[160px] h-[160px] border-2 border-dashed border-[#E2DFD7] flex flex-col items-center justify-center bg-[#FAF8F5] hover:border-[#161616] transition">
                                            {variantList[activePhotoColorIdx]?.image_url ? (
                                                <>
                                                    <img 
                                                        src={variantList[activePhotoColorIdx].image_url!} 
                                                        alt="Preview" 
                                                        className="w-full h-full object-cover" 
                                                    />
                                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                                                        <span className="material-symbols-outlined text-white text-2xl">edit</span>
                                                    </div>
                                                </>
                                            ) : (
                                                <>
                                                    <span className="material-symbols-outlined text-3xl text-[#6B6862] group-hover:text-[#D9381E]">photo_camera</span>
                                                    <span className="text-[11px] font-medium text-center px-3 text-[#6B6862] mt-1">
                                                        Subir foto para variante
                                                    </span>
                                                </>
                                            )}
                                            <input 
                                                type="file"
                                                accept="image/*"
                                                className="hidden"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    if (file) {
                                                        const reader = new FileReader();
                                                        reader.onloadend = () => {
                                                            if (reader.result) {
                                                                const updated = [...variantList];
                                                                if (updated[activePhotoColorIdx]) {
                                                                    updated[activePhotoColorIdx].image_url = reader.result.toString();
                                                                    setVariantList(updated);
                                                                }
                                                            }
                                                        };
                                                        reader.readAsDataURL(file);
                                                    }
                                                }}
                                            />
                                        </label>

                                        {variantList.length > 0 && (
                                            <div className="flex flex-col gap-2 flex-1">
                                                <span className="text-[10px] text-[#6B6862] font-semibold uppercase tracking-wider">
                                                    {useColorVariant 
                                                        ? `COLOR SELECCIONADO PARA FOTO: ${variantList[activePhotoColorIdx]?.color || 'NEGRO'}`
                                                        : `VARIANTE SELECCIONADA PARA FOTO: ${variantList[activePhotoColorIdx]?.formula || `Variante ${activePhotoColorIdx + 1}`}`}
                                                </span>
                                                <div className="flex flex-wrap gap-2">
                                                    {variantList.map((v, idx) => (
                                                        <button
                                                            key={idx}
                                                            type="button"
                                                            onClick={() => setActivePhotoColorIdx(idx)}
                                                            className={`px-3 py-1.5 text-xs font-bold border cursor-pointer transition flex items-center gap-1.5 ${
                                                                idx === activePhotoColorIdx
                                                                    ? 'bg-[#161616] text-white border-[#161616]'
                                                                    : 'bg-white text-[#161616] border-[#E2DFD7]'
                                                            }`}
                                                        >
                                                            {useColorVariant && (
                                                                <span 
                                                                    className="w-3.5 h-3.5 rounded-none border border-black/20 shrink-0" 
                                                                    style={{ background: getColorPreview(v.color) }}
                                                                />
                                                            )}
                                                            <span>
                                                                {useColorVariant && useFormulaVariant
                                                                    ? `${v.color || 'Color'} (${v.formula || 'Sin Fórm.'})`
                                                                    : (useColorVariant ? (v.color || `Color ${idx + 1}`) : (v.formula ? `Fórm: ${v.formula}` : `Var ${idx + 1}`))}
                                                            </span>
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {productType === 'product' && (
                                    <div className="space-y-4">
                                        {hasVariants ? (
                                            <div className="bg-white p-5 border border-[#E2DFD7] space-y-4">
                                                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-[#E2DFD7] pb-3">
                                                    <div>
                                                        <h5 className="font-bold text-xs uppercase tracking-wider text-[#161616]">Tabla de Existencias por Características</h5>
                                                        <p className="text-[11px] text-[#6B6862]">Asigna características (Color, Fórmula/Graduación), código SKU y cantidad para cada variante.</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setVariantList([...variantList, { color: useColorVariant ? (isLensMode ? 'Transparente' : 'Negro') : '', formula: '', detail: '', sku: '', stock: isStockBlocked ? 0 : 1, min_stock: 1, image_url: '' }])}
                                                        className="bg-white border border-[#E2DFD7] hover:border-[#161616] text-[#161616] text-[10px] font-bold py-2 px-3 rounded-none flex items-center gap-1 transition uppercase tracking-wider cursor-pointer"
                                                    >
                                                        <span className="material-symbols-outlined text-[14px] text-[#D9381E]">add</span>
                                                        + Agregar Variante
                                                    </button>
                                                </div>

                                                {/* Selector de Campos de Características Activos */}
                                                <div className="flex flex-wrap items-center gap-4 p-3 bg-[#FAF8F5] border border-[#E2DFD7] text-xs">
                                                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B6862] flex items-center gap-1">
                                                        <span className="material-symbols-outlined text-[15px] text-[#D9381E]">tune</span>
                                                        Campos de la Tabla:
                                                    </span>

                                                    <label className="flex items-center gap-2 cursor-pointer font-bold text-xs text-[#161616] select-none hover:text-[#D9381E] transition">
                                                        <input
                                                            type="checkbox"
                                                            checked={useColorVariant}
                                                            onChange={(e) => setUseColorVariant(e.target.checked)}
                                                            className="accent-[#D9381E] w-4 h-4 cursor-pointer"
                                                        />
                                                        <span className="flex items-center gap-1">
                                                            <span className="material-symbols-outlined text-[15px] text-[#6B6862]">palette</span>
                                                            Incluir Color
                                                        </span>
                                                    </label>

                                                    <label className="flex items-center gap-2 cursor-pointer font-bold text-xs text-[#161616] select-none hover:text-[#D9381E] transition">
                                                        <input
                                                            type="checkbox"
                                                            checked={useFormulaVariant}
                                                            onChange={(e) => setUseFormulaVariant(e.target.checked)}
                                                            className="accent-[#D9381E] w-4 h-4 cursor-pointer"
                                                        />
                                                        <span className="flex items-center gap-1">
                                                            <span className="material-symbols-outlined text-[15px] text-[#6B6862]">visibility</span>
                                                            Incluir Fórmula / Graduación
                                                        </span>
                                                    </label>

                                                    <label className="flex items-center gap-2 cursor-pointer font-bold text-xs text-[#161616] select-none hover:text-[#D9381E] transition">
                                                        <input
                                                            type="checkbox"
                                                            checked={useDetailVariant}
                                                            onChange={(e) => setUseDetailVariant(e.target.checked)}
                                                            className="accent-[#D9381E] w-4 h-4 cursor-pointer"
                                                        />
                                                        <span className="flex items-center gap-1">
                                                            <span className="material-symbols-outlined text-[15px] text-[#6B6862]">label</span>
                                                            Incluir Presentación / Medida
                                                        </span>
                                                    </label>

                                                    <span className="text-[10px] text-[#6B6862] ml-auto hidden md:inline italic">
                                                        * Puedes desmarcar todo si el producto no requiere color ni fórmula
                                                    </span>
                                                </div>

                                                {/* Móvil (< 768px): Tarjetas apiladas por variante (cero tabla horizontal) */}
                                                <div className="space-y-3 md:hidden">
                                                    {variantList.map((v, idx) => (
                                                        <div key={idx} className="bg-[#FAF8F3] border border-[#E2DFD7] rounded-xl p-3 space-y-2.5">
                                                            <div className="flex items-center justify-between gap-2">
                                                                <strong className="text-xs font-extrabold text-[#121417]">
                                                                    Variante #{idx + 1}{v.color ? ` · ${v.color}` : ''}
                                                                </strong>
                                                                <button
                                                                    type="button"
                                                                    disabled={variantList.length === 1}
                                                                    onClick={() => setVariantList(variantList.filter((_, i) => i !== idx))}
                                                                    className="text-xs font-bold text-[#D9381E] bg-transparent border-0 cursor-pointer disabled:opacity-30"
                                                                >
                                                                    Quitar
                                                                </button>
                                                            </div>

                                                            {useColorVariant && (
                                                                <div>
                                                                    <label className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1">Color</label>
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => {
                                                                            if (openColorDropdownIdx === idx) {
                                                                                setOpenColorDropdownIdx(null);
                                                                                setColorDropdownCoords(null);
                                                                            } else {
                                                                                const rect = e.currentTarget.getBoundingClientRect();
                                                                                setColorDropdownCoords({
                                                                                    top: rect.bottom + 4,
                                                                                    left: Math.max(12, rect.left),
                                                                                    width: Math.min(window.innerWidth - 24, Math.max(rect.width, 240))
                                                                                });
                                                                                setOpenColorDropdownIdx(idx);
                                                                            }
                                                                        }}
                                                                        className="w-full bg-white border border-[#E2DFD7] rounded-xl p-2.5 text-xs text-[#121417] flex items-center justify-between cursor-pointer"
                                                                    >
                                                                        <div className="flex items-center gap-2 overflow-hidden">
                                                                            <span
                                                                                className="w-4 h-4 rounded border border-black/20 shrink-0"
                                                                                style={{ background: getColorPreview(v.color, undefined, availableColorOptions) }}
                                                                            />
                                                                            <span className="truncate font-semibold">{v.color || 'Seleccionar Color'}</span>
                                                                        </div>
                                                                        <span className="material-symbols-outlined text-[16px] text-[#5F5C55]">expand_more</span>
                                                                    </button>
                                                                </div>
                                                            )}

                                                            {useFormulaVariant && (
                                                                <div>
                                                                    <label className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1">Fórmula / Graduación</label>
                                                                    <input
                                                                        type="text"
                                                                        value={v.formula || ''}
                                                                        onChange={(e) => {
                                                                            const updated = [...variantList];
                                                                            updated[idx].formula = e.target.value;
                                                                            setVariantList(updated);
                                                                        }}
                                                                        placeholder="Ej: -1.75 / +2.00"
                                                                        className="w-full bg-white border border-[#E2DFD7] rounded-xl px-3 py-2 text-base font-mono font-semibold outline-none"
                                                                    />
                                                                </div>
                                                            )}

                                                            {useDetailVariant && (
                                                                <div>
                                                                    <label className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1">Presentación / Medida</label>
                                                                    <input
                                                                        type="text"
                                                                        value={v.detail || ''}
                                                                        onChange={(e) => {
                                                                            const updated = [...variantList];
                                                                            updated[idx].detail = e.target.value;
                                                                            setVariantList(updated);
                                                                        }}
                                                                        placeholder="Ej: 60 ml, 120 ml..."
                                                                        className="w-full bg-white border border-[#E2DFD7] rounded-xl px-3 py-2 text-base outline-none"
                                                                    />
                                                                </div>
                                                            )}

                                                            <div>
                                                                <label className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1">Código SKU / Barras</label>
                                                                <input
                                                                    type="text"
                                                                    maxLength={8}
                                                                    value={v.sku || ''}
                                                                    onChange={(e) => {
                                                                        const updated = [...variantList];
                                                                        updated[idx].sku = e.target.value.replace(/[^0-9]/g, '').slice(0, 8);
                                                                        setVariantList(updated);
                                                                    }}
                                                                    placeholder="Auto (8 dígitos)"
                                                                    className="w-full bg-white border border-[#E2DFD7] rounded-xl px-3 py-2 text-base font-mono uppercase outline-none"
                                                                />
                                                            </div>

                                                            <div className="grid grid-cols-2 gap-2">
                                                                <div>
                                                                    <label className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1">
                                                                        {isDraftMode ? 'Cant. a Pedir' : 'Stock Inicial'}
                                                                    </label>
                                                                    <input
                                                                        type="number"
                                                                        min="0"
                                                                        disabled={isStockBlocked}
                                                                        value={v.stock}
                                                                        onChange={(e) => {
                                                                            if (isStockBlocked) return;
                                                                            const updated = [...variantList];
                                                                            updated[idx].stock = e.target.value === '' ? '' : (parseInt(e.target.value) || 0);
                                                                            setVariantList(updated);
                                                                        }}
                                                                        className={`w-full rounded-xl px-3 py-2 text-base font-mono font-bold outline-none border ${
                                                                            isStockBlocked ? 'bg-[#F2EFE9] text-[#8F8C84] border-[#D1CCC0]' : 'bg-white text-[#121417] border-[#E2DFD7]'
                                                                        }`}
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1">Stock Mínimo</label>
                                                                    <input
                                                                        type="number"
                                                                        min="0"
                                                                        value={v.min_stock}
                                                                        onChange={(e) => {
                                                                            const updated = [...variantList];
                                                                            updated[idx].min_stock = e.target.value === '' ? '' : (parseInt(e.target.value) || 0);
                                                                            setVariantList(updated);
                                                                        }}
                                                                        className="w-full bg-white border border-[#E2DFD7] rounded-xl px-3 py-2 text-base font-mono font-bold outline-none"
                                                                    />
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>

                                                {/* Escritorio (>= 768px): Tabla original */}
                                                <div className="hidden md:block overflow-x-auto">
                                                    <table className="w-full text-left text-xs border-collapse">
                                                        <thead>
                                                            <tr className="border-b border-[#E2DFD7] text-[#6B6862] text-[10px] uppercase font-mono">
                                                                {useColorVariant && <th className="py-2 pr-2">Color</th>}
                                                                {useFormulaVariant && <th className="py-2 px-2">Fórmula / Graduación</th>}
                                                                {useDetailVariant && <th className="py-2 px-2">Presentación / Medida</th>}
                                                                <th className="py-2 px-2">Código SKU / Barras</th>
                                                                <th className="py-2 px-2 text-center">{isDraftMode ? 'Cantidad a Pedir' : 'Stock'}</th>
                                                                <th className="py-2 px-2 text-center">Min. Stock</th>
                                                                <th className="py-2 pl-2 text-right">Acción</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-[#FAF8F5]">
                                                            {variantList.map((v, idx) => (
                                                                <tr key={idx}>
                                                                    {useColorVariant && (
                                                                        <td className="py-2 pr-2 min-w-[200px] relative">
                                                                            <button
                                                                                type="button"
                                                                                onClick={(e) => {
                                                                                    if (openColorDropdownIdx === idx) {
                                                                                        setOpenColorDropdownIdx(null);
                                                                                        setColorDropdownCoords(null);
                                                                                    } else {
                                                                                        const rect = e.currentTarget.getBoundingClientRect();
                                                                                        setColorDropdownCoords({
                                                                                            top: rect.bottom + 4,
                                                                                            left: rect.left,
                                                                                            width: Math.max(rect.width, 240)
                                                                                        });
                                                                                        setOpenColorDropdownIdx(idx);
                                                                                    }
                                                                                }}
                                                                                className="w-full bg-white border border-[#E2DFD7] hover:border-[#161616] p-2 text-xs text-[#161616] font-normal flex items-center justify-between transition rounded-none cursor-pointer"
                                                                            >
                                                                                <div className="flex items-center gap-2 overflow-hidden">
                                                                                    <span 
                                                                                        className="w-4 h-4 rounded-none border border-black/20 shrink-0 shadow-xs" 
                                                                                        style={{ background: getColorPreview(v.color, undefined, availableColorOptions) }}
                                                                                    />
                                                                                    <span className="truncate font-sans font-medium text-[#161616]">
                                                                                        {v.color || 'Seleccionar Color'}
                                                                                    </span>
                                                                                </div>
                                                                                <span className="material-symbols-outlined text-[16px] text-[#6B6862] shrink-0">
                                                                                    {openColorDropdownIdx === idx ? 'expand_less' : 'expand_more'}
                                                                                </span>
                                                                            </button>
                                                                        </td>
                                                                    )}

                                                                    {useFormulaVariant && (
                                                                        <td className="py-2 px-2 min-w-[150px]">
                                                                            <input
                                                                                type="text"
                                                                                value={v.formula || ''}
                                                                                onChange={(e) => {
                                                                                    const updated = [...variantList];
                                                                                    updated[idx].formula = e.target.value;
                                                                                    setVariantList(updated);
                                                                                }}
                                                                                placeholder="Ej: -1.75 / +2.00"
                                                                                className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] font-mono outline-none rounded-none w-full font-semibold focus:border-[#161616]"
                                                                            />
                                                                        </td>
                                                                    )}

                                                                    {useDetailVariant && (
                                                                        <td className="py-2 px-2 min-w-[160px]">
                                                                            <input
                                                                                type="text"
                                                                                value={v.detail || ''}
                                                                                onChange={(e) => {
                                                                                    const updated = [...variantList];
                                                                                    updated[idx].detail = e.target.value;
                                                                                    setVariantList(updated);
                                                                                }}
                                                                                placeholder="Ej: 60 ml, 120 ml, Pequeño..."
                                                                                className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] outline-none rounded-none w-full focus:border-[#161616]"
                                                                            />
                                                                        </td>
                                                                    )}

                                                                    <td className="py-2 px-2">
                                                                        <input
                                                                            type="text"
                                                                            maxLength={8}
                                                                            value={v.sku || ''}
                                                                            onChange={(e) => {
                                                                                const updated = [...variantList];
                                                                                updated[idx].sku = e.target.value.replace(/[^0-9]/g, '').slice(0, 8);
                                                                                setVariantList(updated);
                                                                            }}
                                                                            placeholder="Auto (8 dígitos)"
                                                                            className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] font-mono outline-none rounded-none w-full uppercase"
                                                                        />
                                                                    </td>
                                                                    <td className="py-2 px-2 text-center">
                                                                        <input
                                                                            type="number"
                                                                            min="0"
                                                                            disabled={isStockBlocked}
                                                                            value={v.stock}
                                                                            onChange={(e) => {
                                                                                if (isStockBlocked) return;
                                                                                const updated = [...variantList];
                                                                                updated[idx].stock = e.target.value === '' ? '' : (parseInt(e.target.value) || 0);
                                                                                setVariantList(updated);
                                                                            }}
                                                                            title={isStockBlocked ? 'El stock existente solo puede ser modificado por administradores' : undefined}
                                                                            className={`p-2 text-xs font-mono font-bold text-center outline-none rounded-none w-20 border transition ${
                                                                                isStockBlocked 
                                                                                    ? 'bg-[#F2EFE9] text-[#8F8C84] cursor-not-allowed border-[#D1CCC0] select-none opacity-80' 
                                                                                    : 'bg-white text-[#161616] border-[#E2DFD7] focus:border-[#161616]'
                                                                            }`}
                                                                        />
                                                                    </td>
                                                                    <td className="py-2 px-2 text-center">
                                                                        <input
                                                                            type="number"
                                                                            min="0"
                                                                            value={v.min_stock}
                                                                            onChange={(e) => {
                                                                                const updated = [...variantList];
                                                                                updated[idx].min_stock = e.target.value === '' ? '' : (parseInt(e.target.value) || 0);
                                                                                setVariantList(updated);
                                                                            }}
                                                                            className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] font-mono text-center outline-none rounded-none w-16"
                                                                        />
                                                                    </td>
                                                                    <td className="py-2 pl-2 text-right">
                                                                        <button
                                                                            type="button"
                                                                            disabled={variantList.length === 1}
                                                                            onClick={() => setVariantList(variantList.filter((_, i) => i !== idx))}
                                                                            className="text-[#6B6862] hover:text-[#D9381E] transition border-0 bg-transparent cursor-pointer disabled:opacity-30"
                                                                            title="Eliminar variante"
                                                                        >
                                                                            <span className="material-symbols-outlined text-[18px]">delete</span>
                                                                        </button>
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>

                                                <div className="pt-3 border-t border-[#E2DFD7] flex justify-between items-center">
                                                    <span className="text-[11px] font-bold uppercase tracking-widest text-[#6B6862]">
                                                        {isDraftMode ? 'Cantidad Total a Pedir:' : 'Stock Total Calculado:'}
                                                    </span>
                                                    <span className="font-mono text-base font-bold text-[#D9381E]">
                                                        {variantList.reduce((sum, v) => sum + (Number(v.stock) || 0), 0)} Unidades
                                                    </span>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="bg-white p-5 border border-[#E2DFD7] space-y-4">
                                                <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3 mb-3">
                                                    <div>
                                                        <h5 className="font-bold text-xs uppercase tracking-wider text-[#161616]">Control de Stock Único</h5>
                                                        <p className="text-[11px] text-[#6B6862]">Producto simple sin variantes de color.</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setHasVariants(true)}
                                                        className="bg-white border border-[#E2DFD7] hover:border-[#161616] text-[#161616] text-[10px] font-bold py-2 px-3 rounded-none flex items-center gap-1 transition uppercase tracking-wider cursor-pointer"
                                                    >
                                                        <span className="material-symbols-outlined text-[14px] text-[#D9381E]">palette</span>
                                                        + Activar Variantes por Características
                                                    </button>
                                                </div>

                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                    <div className="flex flex-col gap-1.5">
                                                        <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold flex items-center justify-between">
                                                            <span>{isDraftMode ? 'Cantidad a Pedir *' : 'Stock Disponible *'}</span>
                                                            {isStockBlocked && (
                                                                <span className="text-[9px] text-[#D9381E] font-bold tracking-normal uppercase bg-[#FFF5F5] px-1.5 py-0.5 border border-[#FAD2CF]">
                                                                    🔒 Solo Administrador
                                                                </span>
                                                            )}
                                                        </label>
                                                        <input 
                                                            type="number"
                                                            min="0"
                                                            disabled={isStockBlocked}
                                                            className={`p-3 text-xs font-mono font-bold outline-none rounded-none border transition ${
                                                                isStockBlocked 
                                                                    ? 'bg-[#F2EFE9] text-[#8F8C84] cursor-not-allowed border-[#D1CCC0] select-none opacity-80' 
                                                                    : 'bg-white text-[#161616] border-[#E2DFD7] focus:border-[#161616]'
                                                            }`}
                                                            value={stock}
                                                            onChange={(e) => {
                                                                if (isStockBlocked) return;
                                                                setStock(e.target.value === '' ? '' : (parseInt(e.target.value) || 0));
                                                            }}
                                                            placeholder="Ej: 15"
                                                            required
                                                        />
                                                        {isStockBlocked && (
                                                            <span className="text-[10px] text-[#8F8C84]">
                                                                El stock existente no puede modificarse directamente por colaboradores. Solo un administrador o compras/entradas pueden alterarlo.
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-col gap-1.5">
                                                        <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Stock Mínimo de Alerta</label>
                                                        <input 
                                                            type="number"
                                                            min="0"
                                                            className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] font-mono outline-none rounded-none"
                                                            value={minStock}
                                                            onChange={(e) => setMinStock(e.target.value === '' ? '' : (parseInt(e.target.value) || 0))}
                                                            placeholder="1"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Navegación Paso 2 */}
                                <div className="pt-6 border-t border-[#E2DFD7] flex justify-between items-center">
                                    <button
                                        type="button"
                                        onClick={() => setProductFormStep(1)}
                                        className="bg-white border border-[#E2DFD7] hover:border-[#161616] text-[#161616] px-5 py-2.5 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer flex items-center gap-1.5 transition"
                                    >
                                        <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                                        Atrás
                                    </button>
                                    <div className="flex items-center gap-2">
                                        {editingProduct && (
                                            <button 
                                                type="button"
                                                onClick={(e) => handleSubmit(e, false)}
                                                className="bg-[#D9381E] hover:bg-[#b82e18] text-white border-0 px-6 py-3 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer shadow-sm flex items-center gap-1.5 transition"
                                            >
                                                <span className="material-symbols-outlined text-[16px]">save</span>
                                                Guardar Cambios
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => setProductFormStep(3)}
                                            className="bg-[#161616] hover:bg-[#2c2c2c] text-white border-0 px-8 py-3 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer shadow-sm flex items-center gap-2 transition"
                                        >
                                            Siguiente
                                            <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* PASO 3: PRECIOS, IMPUESTOS Y CONFIRMACIÓN */}
                        {productFormStep === 3 && (
                            <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
                                <h4 className="font-serif text-xl text-[#161616] border-b border-[#E2DFD7] pb-2 mb-4 font-normal">
                                    3. Precios, Impuestos (DIAN) & Confirmación
                                </h4>

                                <div className="bg-white p-5 border border-[#E2DFD7] space-y-4">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                                        {isAdmin && (
                                            <div className="flex flex-col gap-1.5">
                                                <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Costo Unitario ($)</label>
                                                <input 
                                                    type="number"
                                                    step="any"
                                                    className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none font-mono focus:border-[#161616] transition rounded-none h-[42px]"
                                                    value={costPrice}
                                                    onFocus={(e) => e.target.select()}
                                                    onChange={(e) => setCostPrice(e.target.value === '' ? '' : (parseFloat(e.target.value) || 0))}
                                                    placeholder="Ej: 180000"
                                                />
                                            </div>
                                        )}

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Precio Venta ($) *</label>
                                            <input 
                                                type="number"
                                                step="any"
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none font-mono font-bold focus:border-[#161616] transition rounded-none h-[42px]"
                                                value={price}
                                                onFocus={(e) => e.target.select()}
                                                onChange={(e) => setPrice(e.target.value === '' ? '' : (parseFloat(e.target.value) || 0))}
                                                placeholder="Ej: 350000"
                                                required
                                            />
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Desc. Promo (%)</label>
                                            <input 
                                                type="number"
                                                step="any"
                                                min={0}
                                                max={100}
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none font-mono focus:border-[#161616] transition rounded-none h-[42px]"
                                                value={promoDiscount}
                                                onFocus={(e) => e.target.select()}
                                                onChange={(e) => setPromoDiscount(e.target.value === '' ? '' : Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)))}
                                                placeholder="0"
                                            />
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Tipo Tributario (DIAN)</label>
                                            <select
                                                value={taxType}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setTaxType(val);
                                                    if (val === 'EXENTO' || val === 'EXCLUIDO') setTaxRate(0);
                                                    else if (val === 'INC' && taxRate === 0) setTaxRate(8);
                                                    else if (val === 'IVA' && taxRate === 0) setTaxRate(19);
                                                }}
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-sans cursor-pointer h-[42px]"
                                            >
                                                {COLOMBIA_PRODUCT_TAX_TYPES.map((t) => (
                                                    <option key={t.value} value={t.value}>{t.label}</option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Tarifa Impuesto (%)</label>
                                            <select
                                                value={taxRate}
                                                disabled={taxType === 'EXENTO' || taxType === 'EXCLUIDO'}
                                                onChange={(e) => setTaxRate(parseFloat(e.target.value) || 0)}
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-sans cursor-pointer h-[42px] disabled:opacity-50"
                                            >
                                                {COLOMBIA_PRODUCT_TAX_RATES.map((r) => (
                                                    <option key={r.value} value={r.value}>{r.label}</option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="flex items-center gap-2 pt-4">
                                            <input
                                                id="tax_included_checkbox"
                                                type="checkbox"
                                                checked={taxIncluded}
                                                onChange={(e) => setTaxIncluded(e.target.checked)}
                                                className="w-4 h-4 accent-[#D9381E]"
                                            />
                                            <label htmlFor="tax_included_checkbox" className="text-xs text-[#161616] cursor-pointer">
                                                El precio ya incluye este impuesto
                                            </label>
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Cuenta PUC Ingreso</label>
                                            <input
                                                type="text"
                                                value={incomePucCode}
                                                onChange={(e) => setIncomePucCode(e.target.value)}
                                                placeholder="413501 / 413502 / 413503"
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none font-mono focus:border-[#161616] transition rounded-none h-[42px]"
                                            />
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Cuenta PUC Costo (CMV)</label>
                                            <input
                                                type="text"
                                                value={cogsPucCode}
                                                onChange={(e) => setCogsPucCode(e.target.value)}
                                                placeholder="613501 / 613502"
                                                className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none font-mono focus:border-[#161616] transition rounded-none h-[42px]"
                                            />
                                        </div>
                                    </div>

                                    <div className="flex flex-col gap-1.5 pt-2">
                                        <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Descripción Comercial</label>
                                        <textarea 
                                            rows={3}
                                            className="bg-white border border-[#E2DFD7] p-3 text-xs text-[#161616] outline-none focus:border-[#161616] transition rounded-none font-sans"
                                            value={description}
                                            onChange={(e) => setDescription(e.target.value)}
                                            placeholder="Detalles de garantía, ficha técnica, indicaciones para el cliente..."
                                        />
                                    </div>
                                </div>

                                {/* Live Resumen de Registro Card */}
                                <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-5 space-y-2">
                                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#6B6862] block">
                                        RESUMEN DE REGISTRO {isDraftMode ? '(BORRADOR ORDEN DE COMPRA)' : ''}
                                    </span>
                                    <p className="text-base font-bold text-[#161616]">{name || 'Montura / Producto Ejemplo'}</p>
                                    {brand && <p className="text-xs text-[#6B6862]">Marca: {brand}</p>}
                                    <div className="text-2xl font-serif text-[#D9381E] font-normal pt-1">
                                        {price ? formatPrice(price) : '$ 0 COP'}
                                    </div>
                                </div>

                                {/* Navegación Paso 3 (Guardar) */}
                                <div className="pt-6 border-t border-[#E2DFD7] flex justify-between items-center pb-4">
                                    <button
                                        type="button"
                                        onClick={() => setProductFormStep(productType === 'service' ? 1 : 2)}
                                        className="bg-white border border-[#E2DFD7] hover:border-[#161616] text-[#161616] px-5 py-2.5 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer flex items-center gap-1.5 transition"
                                    >
                                        <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                                        Atrás
                                    </button>
                                    <div className="flex items-center gap-2">
                                        <button 
                                            type="button"
                                            onClick={(e) => handleSubmit(e, false)}
                                            className="bg-[#161616] hover:bg-[#333333] text-white border-0 px-6 py-3 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer shadow-sm flex items-center gap-1.5 transition"
                                        >
                                            <span className="material-symbols-outlined text-[16px]">save</span>
                                            {isDraftMode 
                                                ? 'Guardar Producto Borrador' 
                                                : (editingProduct ? 'Guardar Cambios' : 'Guardar Producto')}
                                        </button>
                                        <button 
                                            type="button"
                                            onClick={(e) => handleSubmit(e, true)}
                                            className="bg-[#D9381E] hover:bg-[#b82e18] text-white border-0 px-6 py-3 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer shadow-sm flex items-center gap-1.5 transition"
                                        >
                                            <span className="material-symbols-outlined text-[16px]">add_circle</span>
                                            Guardar y Agregar Otro
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </form>
            </div>

            {/* Dropdown Flotante en Portal Sin Clipping (Z-Index alto) */}
            {openColorDropdownIdx !== null && colorDropdownCoords && (
                <>
                    <div 
                        className="fixed inset-0 z-[10008]" 
                        onClick={() => {
                            setOpenColorDropdownIdx(null);
                            setColorDropdownCoords(null);
                        }}
                    />
                    <div 
                        style={{
                            position: 'fixed',
                            top: `${colorDropdownCoords.top}px`,
                            left: `${colorDropdownCoords.left}px`,
                            width: `${colorDropdownCoords.width}px`,
                        }}
                        className="bg-[#F6F4EE] border border-[#161616] shadow-2xl z-[10009] animate-fade-in py-1 max-h-[260px] overflow-y-auto custom-scrollbar"
                    >
                        <div className="px-3 py-1.5 border-b border-[#E2DFD7] text-[10px] font-bold text-[#6B6862] uppercase tracking-wider">
                            COLORES DISPONIBLES
                        </div>
                        {availableColorOptions.map((opt, oIdx) => (
                            <button
                                key={oIdx}
                                type="button"
                                onClick={() => {
                                    const updated = [...variantList];
                                    if (updated[openColorDropdownIdx]) {
                                        updated[openColorDropdownIdx].color = opt.value;
                                        setVariantList(updated);
                                    }
                                    setOpenColorDropdownIdx(null);
                                    setColorDropdownCoords(null);
                                }}
                                className={`w-full text-left px-3 py-2 text-xs font-medium cursor-pointer flex items-center gap-2.5 transition ${
                                    (variantList[openColorDropdownIdx]?.color || '').toLowerCase() === opt.value.toLowerCase()
                                        ? 'bg-[#161616] text-white'
                                        : 'text-[#161616] hover:bg-[#FAF8F5]'
                                }`}
                            >
                                <span 
                                    className="w-4 h-4 rounded-none border border-black/20 shrink-0 shadow-xs" 
                                    style={{ background: opt.preview }}
                                />
                                <span className="truncate">{opt.name}</span>
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={() => {
                                setCustomColorTargetIdx(openColorDropdownIdx);
                                setShowCustomColorModal(true);
                                setOpenColorDropdownIdx(null);
                                setColorDropdownCoords(null);
                            }}
                            className="w-full text-left px-3 py-2 text-xs font-bold text-[#D9381E] border-t border-[#E2DFD7] hover:bg-[#FAF8F5] cursor-pointer flex items-center gap-2 transition uppercase tracking-wider mt-1"
                        >
                            <span className="material-symbols-outlined text-[16px]">palette</span>
                            + Crear / Personalizar Color
                        </button>
                    </div>
                </>
            )}
        </div>,
        document.body
    );
};

export const ProductFormModal = SaaSErpProductFormModal;
export type ProductFormModalProps = SaaSErpProductFormModalProps;
