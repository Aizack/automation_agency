import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { authFetch as fetch } from '../../utils/api';
import { printBarcodes } from '../Impresion/functions/barcodePrinter';
import { SaaSErpProductFormModal, type ProductReferenceCandidate } from '../Inventario';
import { matchesFuzzyTokens } from '../Cockpit/utils/textSearch';

interface Supplier {
    id: string;
    name: string;
}

interface ProductVariant {
    id: string;
    variant_name: string;
    sku?: string;
    stock: number;
}

interface Product {
    id: string;
    name: string;
    sku: string;
    brand?: string | null;
    price: string | number;
    cost_price?: string | number;
    has_variants?: boolean;
    variants?: ProductVariant[];
}

interface NewProductData {
    name: string;
    sku?: string;
    price?: number;
    cost_price?: number;
    stock?: number;
    category_id?: string;
    product_type?: string;
    attributes?: Record<string, any>;
    variants?: any[];
    [key: string]: any;
}

interface VariantDistribution {
    variant_id?: string;
    variant_name: string;
    quantity: number;
    current_stock?: number;
}

interface PurchaseOrderItem {
    id?: string;
    product_id?: string | null;
    product_name?: string;
    sku?: string;
    quantity: number;
    cost_price: number;
    is_new_product?: boolean;
    new_product_data?: NewProductData | null;
    received_quantity?: number;
    item_status?: 'pendiente' | 'recibido' | 'faltante' | 'defectuoso' | 'reclamo';
    variant_distributions?: VariantDistribution[];
}

interface PurchaseOrder {
    id: string;
    supplier_id?: string;
    order_number: string;
    status: 'pendiente' | 'en_revision' | 'reclamo' | 'recibido' | 'pending' | 'received';
    total_amount: string | number;
    delivery_method: string;
    carrier_name: string | null;
    tracking_number: string | null;
    shipping_cost: string | number;
    notes: string | null;
    dispute_notes?: string | null;
    supplier_name: string | null;
    supplier_phone: string | null;
    items: PurchaseOrderItem[];
    created_at: string;
    received_at: string | null;
}

interface Category {
    id: string;
    name: string;
}

interface PurchaseOrdersProps {
    clientId: string;
}

export const LinkOrdenesCompra: React.FC<PurchaseOrdersProps> = ({ clientId }) => {
    const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
    const [suppliers, setSuppliers] = useState<Supplier[]>([]);
    const [products, setProducts] = useState<Product[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [loading, setLoading] = useState(true);

    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
    const [expandedOrder, setExpandedOrder] = useState<string | null>(null);

    // Modal para definir Producto Nuevo (JSON temporal)
    const [isNewProductModalOpen, setIsNewProductModalOpen] = useState(false);
    // Modal de Producto Nuevo Target Index
    const [newProductTargetIndex, setNewProductTargetIndex] = useState<number | null>(null);

    // Modal de Revisión y Verificación Físico
    const [reviewOrder, setReviewOrder] = useState<PurchaseOrder | null>(null);
    const [reviewItems, setReviewItems] = useState<PurchaseOrderItem[]>([]);
    const [newVariantNames, setNewVariantNames] = useState<{ [itemIdx: number]: string }>({});
    const [disputeNotesInput, setDisputeNotesInput] = useState('');
    const [isSubmittingReview, setIsSubmittingReview] = useState(false);

    // Campos fiscales y de tesorería al recibir Orden de Compra
    const [bankAccounts, setBankAccounts] = useState<Array<{ id: string; bank_name: string; account_number: string; puc_code?: string }>>([]);
    const [receiveInvoiceNum, setReceiveInvoiceNum] = useState('');
    const [receiveSubtotal, setReceiveSubtotal] = useState('');
    const [receiveTaxAmount, setReceiveTaxAmount] = useState('0');
    const [receiveWithholdingAmount, setReceiveWithholdingAmount] = useState('0');
    const [receivePaymentStatus, setReceivePaymentStatus] = useState<'por_pagar' | 'pagado'>('por_pagar');
    const [receiveDueDate, setReceiveDueDate] = useState('');
    const [receivePaymentMethod, setReceivePaymentMethod] = useState<'transferencia' | 'efectivo' | 'tarjeta'>('transferencia');
    const [receiveBankAccountId, setReceiveBankAccountId] = useState('');

    // Campos formulario Orden de Compra
    const [supplierId, setSupplierId] = useState('');
    const [orderNumber, setOrderNumber] = useState('');
    const [deliveryMethod, setDeliveryMethod] = useState('envio_tienda');
    const [carrierName, setCarrierName] = useState('');
    const [trackingNumber, setTrackingNumber] = useState('');
    const [shippingCost, setShippingCost] = useState<number | ''>('');
    const [notes, setNotes] = useState('');
    const [items, setItems] = useState<PurchaseOrderItem[]>([{ product_id: '', quantity: 1, cost_price: 0, is_new_product: false }]);
    const [itemSearchTerms, setItemSearchTerms] = useState<{ [index: number]: string }>({});

    const token = localStorage.getItem('auth_token') || localStorage.getItem('token') || '';

    const fetchData = async () => {
        try {
            setLoading(true);
            const [poRes, supRes, prodRes, catRes, bankRes] = await Promise.all([
                fetch(`/api/clients/${clientId}/purchase-orders`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }),
                fetch(`/api/clients/${clientId}/suppliers`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }),
                fetch(`/api/clients/${clientId}/products`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }),
                fetch(`/api/clients/${clientId}/categories`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }),
                fetch(`/api/clients/${clientId}/bank-accounts`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                })
            ]);

            const poJson = await poRes.json();
            const supJson = await supRes.json();
            const prodJson = await prodRes.json();
            const catJson = await catRes.json();
            const bankJson = await bankRes.json();

            if (poJson.success) setPurchaseOrders(poJson.purchaseOrders);
            if (supJson.success) setSuppliers(supJson.suppliers);
            if (prodJson.success) setProducts(prodJson.products);
            if (catJson.success && Array.isArray(catJson.categories)) setCategories(catJson.categories);
            if (bankJson.success && Array.isArray(bankJson.accounts)) setBankAccounts(bankJson.accounts);
        } catch (err) {
            console.error("Error loading purchase orders data:", err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [clientId]);

    const handleOpenCreateModal = () => {
        setEditingOrderId(null);
        setSupplierId('');
        setOrderNumber('');
        setDeliveryMethod('envio_tienda');
        setCarrierName('');
        setTrackingNumber('');
        setShippingCost('');
        setNotes('');
        setItems([{ product_id: '', quantity: 1, cost_price: 0, is_new_product: false }]);
        setIsCreateModalOpen(true);
    };

    const handleOpenEditModal = (po: PurchaseOrder) => {
        setEditingOrderId(po.id);
        const matchedSupplierId = po.supplier_id || suppliers.find(s => s.name === po.supplier_name)?.id || '';
        setSupplierId(matchedSupplierId);
        setOrderNumber(po.order_number || '');
        setDeliveryMethod(po.delivery_method || 'envio_tienda');
        setCarrierName(po.carrier_name || '');
        setTrackingNumber(po.tracking_number || '');
        setShippingCost(po.shipping_cost !== null && po.shipping_cost !== undefined ? Number(po.shipping_cost) : '');
        setNotes(po.notes || '');

        if (po.items && po.items.length > 0) {
            setItems(po.items.map(it => ({
                id: it.id,
                product_id: it.product_id || null,
                product_name: it.product_name || '',
                sku: it.sku || '',
                quantity: Number(it.quantity) || 1,
                cost_price: Number(it.cost_price) || 0,
                is_new_product: Boolean(it.is_new_product),
                new_product_data: it.new_product_data || null
            })));
        } else {
            setItems([{ product_id: '', quantity: 1, cost_price: 0, is_new_product: false }]);
        }

        setIsCreateModalOpen(true);
    };

    const handleAddItemField = () => {
        setItems([...items, { product_id: '', quantity: 1, cost_price: 0, is_new_product: false }]);
    };

    const handleRemoveItemField = (index: number) => {
        if (items.length === 1) return;
        setItems(items.filter((_, idx) => idx !== index));
    };

    const handleItemChange = (index: number, field: keyof PurchaseOrderItem, value: any) => {
        const newItems = [...items];
        if (field === 'quantity') {
            const val = parseInt(value) || 0;
            newItems[index].quantity = val;
            if (newItems[index].is_new_product && newItems[index].new_product_data) {
                newItems[index].new_product_data = {
                    ...newItems[index].new_product_data,
                    stock: val
                };
            }
        } else if (field === 'cost_price') {
            const val = parseFloat(value) || 0;
            newItems[index].cost_price = val;
            if (newItems[index].is_new_product && newItems[index].new_product_data) {
                newItems[index].new_product_data = {
                    ...newItems[index].new_product_data,
                    cost_price: val
                };
            }
        } else if (field === 'product_id') {
            const matchedProd = products.find(p => p.id === value);
            newItems[index].product_id = value;
            newItems[index].is_new_product = false;
            newItems[index].new_product_data = null;
            if (matchedProd) {
                newItems[index].product_name = matchedProd.name;
                newItems[index].sku = matchedProd.sku || '';
                if (!newItems[index].cost_price || Number(newItems[index].cost_price) === 0) {
                    const defaultCost = Number(matchedProd.cost_price || 0);
                    if (defaultCost > 0) newItems[index].cost_price = defaultCost;
                }
            }
        }
        setItems(newItems);
    };

    // Abrir Modal de Producto Nuevo para una fila específica
    const handleOpenNewProductModal = (index: number) => {
        setNewProductTargetIndex(index);
        setIsNewProductModalOpen(true);
    };

    // Vincular un producto ya existente elegido desde el buscador del modal en lugar de duplicarlo
    const handleSelectExistingProductFromModal = (prod: ProductReferenceCandidate) => {
        if (newProductTargetIndex === null) return;

        const updatedItems = [...items];
        const currentItem = updatedItems[newProductTargetIndex];
        const existingCost = Number(currentItem?.cost_price || 0);
        const prodCost = Number(prod.cost_price || 0);

        updatedItems[newProductTargetIndex] = {
            ...currentItem,
            product_id: prod.id,
            product_name: prod.name,
            sku: prod.sku || '',
            quantity: currentItem?.quantity && currentItem.quantity > 0 ? currentItem.quantity : 1,
            cost_price: existingCost > 0 ? existingCost : prodCost,
            is_new_product: false,
            new_product_data: null,
        };

        setItems(updatedItems);
        setItemSearchTerms((prev) => ({ ...prev, [newProductTargetIndex]: '' }));
        setIsNewProductModalOpen(false);
        setNewProductTargetIndex(null);
    };

    // Guardar borrador del Producto Nuevo (JSON sin insertar en catálogo) usando el formulario completo de Inventario
    const handleSaveProductDraftFromModal = (draftData: any, keepOpen?: boolean) => {
        if (newProductTargetIndex === null) return;

        const currentItem = items[newProductTargetIndex];
        const totalQty = draftData.stock > 0 ? draftData.stock : (currentItem?.quantity || 1);
        const costUnit = (draftData.cost_price !== undefined && draftData.cost_price !== '' && draftData.cost_price !== null) 
            ? Number(draftData.cost_price) 
            : (currentItem?.cost_price || 0);

        const rawSku = typeof draftData.sku === 'string' ? draftData.sku.trim() : '';
        const cleanSku = /^[0-9]{8}$/.test(rawSku) ? rawSku : '';

        const updatedItems = [...items];
        updatedItems[newProductTargetIndex] = {
            product_id: null,
            product_name: `✨ [NUEVO] ${draftData.name || 'Producto Sin Nombre'}`,
            sku: cleanSku,
            quantity: totalQty,
            cost_price: costUnit,
            is_new_product: true,
            new_product_data: {
                ...draftData,
                sku: cleanSku || null,
                stock: totalQty,
                cost_price: costUnit
            }
        };

        setItems(updatedItems);
        if (!keepOpen) {
            setIsNewProductModalOpen(false);
            setNewProductTargetIndex(null);
        }
    };

    // Guardar la Orden de Compra en Estado "Pendiente"
    const handleSaveOrder = async (e: React.FormEvent) => {
        e.preventDefault();
        
        if (!supplierId) {
            alert('Por favor selecciona un proveedor.');
            return;
        }

        const invalidItem = items.some(item => 
            (!item.is_new_product && !item.product_id) || 
            item.quantity <= 0 || 
            item.cost_price === undefined || 
            item.cost_price < 0
        );

        if (invalidItem) {
            alert('Por favor completa todos los productos con cantidades válidas mayores a 0.');
            return;
        }

        const body = {
            supplier_id: supplierId,
            order_number: orderNumber.trim() || undefined,
            delivery_method: deliveryMethod,
            carrier_name: carrierName.trim() || null,
            tracking_number: trackingNumber.trim() || null,
            shipping_cost: shippingCost === '' ? 0 : shippingCost,
            notes: notes.trim() || null,
            items
        };

        try {
            const url = editingOrderId 
                ? `/api/clients/${clientId}/purchase-orders/${editingOrderId}`
                : `/api/clients/${clientId}/purchase-orders`;
            const method = editingOrderId ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(body)
            });

            const json = await res.json();
            if (json.success) {
                setIsCreateModalOpen(false);
                setEditingOrderId(null);
                fetchData();
            } else {
                alert(`Error: ${json.error}`);
            }
        } catch (err) {
            alert('Error al guardar la orden de compra.');
        }
    };

    // Abrir Modal de Revisión / Recepción Físico
    const handleOpenReviewModal = (po: PurchaseOrder) => {
        setReviewOrder(po);
        setDisputeNotesInput(po.dispute_notes || '');
        setNewVariantNames({});
        const estSub = po.items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.cost_price || 0), 0) + Number(po.shipping_cost || 0);
        setReceiveInvoiceNum('');
        setReceiveSubtotal(estSub > 0 ? String(Math.round(estSub)) : String(Math.round(Number(po.total_amount || 0))));
        setReceiveTaxAmount('0');
        setReceiveWithholdingAmount('0');
        setReceivePaymentStatus('por_pagar');
        setReceiveDueDate('');
        setReceivePaymentMethod('transferencia');
        setReceiveBankAccountId('');
        setReviewItems(
            po.items.map(it => {
                const matchedProd = (!it.is_new_product && it.product_id)
                    ? products.find(p => p.id === it.product_id)
                    : undefined;
                const hasVars = Boolean(matchedProd?.has_variants && matchedProd.variants && matchedProd.variants.length > 0);
                const defaultQty = it.received_quantity !== undefined ? it.received_quantity : it.quantity;
                const variantDists = hasVars
                    ? matchedProd!.variants!.map((v, vIdx) => ({
                        variant_id: v.id,
                        variant_name: v.variant_name,
                        quantity: matchedProd!.variants!.length === 1 && vIdx === 0 ? defaultQty : 0,
                        current_stock: Number(v.stock) || 0
                    }))
                    : undefined;
                return {
                    ...it,
                    received_quantity: hasVars
                        ? (matchedProd!.variants!.length === 1 ? defaultQty : 0)
                        : defaultQty,
                    item_status: it.item_status || 'recibido',
                    variant_distributions: variantDists
                };
            })
        );
    };

    const handleUpdateVariantDistQty = (itemIdx: number, varIdx: number, qty: number) => {
        const cleanQty = Math.max(0, qty || 0);
        setReviewItems(prev => {
            const next = [...prev];
            const item = { ...next[itemIdx] };
            const dists = [...(item.variant_distributions || [])];
            dists[varIdx] = { ...dists[varIdx], quantity: cleanQty };
            item.variant_distributions = dists;
            item.received_quantity = dists.reduce((sum, d) => sum + (d.quantity || 0), 0);
            next[itemIdx] = item;
            return next;
        });
    };

    const handleAddVariantDist = (itemIdx: number) => {
        const rawName = (newVariantNames[itemIdx] || '').trim();
        if (!rawName) return;

        setReviewItems(prev => {
            const next = [...prev];
            const item = { ...next[itemIdx] };
            const dists = [...(item.variant_distributions || [])];
            const existsIdx = dists.findIndex(d => d.variant_name.toLowerCase() === rawName.toLowerCase());
            if (existsIdx >= 0) {
                dists[existsIdx] = { ...dists[existsIdx], quantity: (dists[existsIdx].quantity || 0) + 1 };
            } else {
                dists.push({ variant_name: rawName, quantity: 1, current_stock: 0 });
            }
            item.variant_distributions = dists;
            item.received_quantity = dists.reduce((sum, d) => sum + (d.quantity || 0), 0);
            next[itemIdx] = item;
            return next;
        });
        setNewVariantNames(prev => ({ ...prev, [itemIdx]: '' }));
    };

    // Declarar Reclamo a Proveedor
    const handleDeclareDispute = async () => {
        if (!reviewOrder) return;
        if (!disputeNotesInput.trim()) {
            alert('Por favor especifica las razones del reclamo (ej. faltaron 2 unidades, monturas partidas, etc.).');
            return;
        }

        setIsSubmittingReview(true);
        try {
            const res = await fetch(`/api/clients/${clientId}/purchase-orders/${reviewOrder.id}/dispute`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    dispute_notes: disputeNotesInput.trim(),
                    items: reviewItems
                })
            });

            const json = await res.json();
            if (json.success) {
                alert('⚠️ Orden marcada en Reclamo a Proveedor. No se ingresó stock hasta corregir el pedido.');
                setReviewOrder(null);
                fetchData();
            } else {
                alert(`Error: ${json.error}`);
            }
        } catch (err: any) {
            alert(`Error de red: ${err.message}`);
        } finally {
            setIsSubmittingReview(false);
        }
    };

    // Confirmar e Ingresar al Inventario (Pasa de JSON/Pendiente a Catálogo Real & Stock)
    const handleConfirmAndCompleteReceive = async () => {
        if (!reviewOrder) return;

        const hasZeroQty = reviewItems.every(it => (it.received_quantity || 0) <= 0);
        if (hasZeroQty) {
            alert('No hay unidades marcadas como recibidas.');
            return;
        }

        const missingColorItem = reviewItems.find(it => {
            if (!it.variant_distributions || it.variant_distributions.length === 0) return false;
            const distSum = it.variant_distributions.reduce((sum, d) => sum + (d.quantity || 0), 0);
            return (it.received_quantity || 0) > 0 && distSum === 0;
        });
        if (missingColorItem) {
            alert(`El producto "${missingColorItem.product_name || 'seleccionado'}" maneja colores/variantes. Por favor asigna las cantidades recibidas en cada color.`);
            return;
        }

        if (!confirm('¿Confirmar ingreso físico al inventario? Los productos borrador nuevos se crearán en el catálogo y el stock de los productos recibidos se actualizará.')) return;

        setIsSubmittingReview(true);
        try {
            const payloadItems = reviewItems.map(it => ({
                ...it,
                variant_distributions: it.variant_distributions
                    ? it.variant_distributions
                        .filter(d => (d.quantity || 0) > 0)
                        .map(d => ({
                            variant_id: d.variant_id,
                            variant_name: d.variant_name,
                            quantity: d.quantity
                        }))
                    : undefined
            }));

            const res = await fetch(`/api/clients/${clientId}/purchase-orders/${reviewOrder.id}/receive`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    reviewed_items: payloadItems,
                    supplier_invoice_number: receiveInvoiceNum.trim() || undefined,
                    subtotal: receiveSubtotal !== '' ? Number(receiveSubtotal) : undefined,
                    tax_amount: receiveTaxAmount !== '' ? Number(receiveTaxAmount) : 0,
                    withholding_amount: receiveWithholdingAmount !== '' ? Number(receiveWithholdingAmount) : 0,
                    payment_status: receivePaymentStatus,
                    due_date: receiveDueDate || undefined,
                    payment_method: receivePaymentMethod,
                    bank_account_id: receiveBankAccountId || undefined,
                })
            });

            const json = await res.json();
            if (json.success) {
                setReviewOrder(null);
                fetchData();
                
                if (json.products && json.products.length > 0) {
                    const printItems = json.products.map((p: any) => ({
                        name: p.name,
                        sku: p.sku,
                        price: p.price,
                        quantity: p.quantity
                    }));
                    
                    if (confirm(`✅ Mercancía recibida e ingresada al inventario exitosamente. Se crearon e ingresaron ${printItems.reduce((acc: number, curr: any) => acc + curr.quantity, 0)} unidades al stock. ¿Deseas imprimir las etiquetas de código de barras ahora?`)) {
                        printBarcodes(printItems);
                    }
                } else {
                    alert('✅ Mercancía recibida e ingresada al inventario exitosamente.');
                }
            } else {
                alert(`Error: ${json.error}`);
            }
        } catch (err: any) {
            alert(`Error de conexión: ${err.message}`);
        } finally {
            setIsSubmittingReview(false);
        }
    };

    const formatCurrency = (val: string | number) => {
        const num = typeof val === 'string' ? parseFloat(val) : val;
        return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(num || 0);
    };

    const getStatusBadge = (status: string) => {
        switch (status) {
            case 'recibido':
            case 'received':
                return <span className="bg-green-500/10 text-green-700 border border-green-500/20 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase">Recibido</span>;
            case 'reclamo':
                return <span className="bg-red-500/10 text-red-700 border border-red-500/20 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase">En Reclamo</span>;
            case 'en_revision':
                return <span className="bg-blue-500/10 text-blue-700 border border-blue-500/20 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase">En Revisión</span>;
            case 'pendiente':
            case 'pending':
            default:
                return <span className="bg-amber-500/10 text-amber-700 border border-amber-500/20 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase">Pendiente</span>;
        }
    };

    return (
        <div className="space-y-6 text-[#161616]">
            {/* Header Módulo */}
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-4">
                <div>
                    <h3 className="font-serif text-2xl font-bold text-[#161616]">Órdenes de Compra</h3>
                    <p className="text-xs text-[#6B6862]">
                        Genera pedidos a proveedores, registra productos borrador nuevos en JSON y confirma el ingreso físico al inventario.
                    </p>
                </div>
                <button 
                    onClick={handleOpenCreateModal}
                    className="bg-[#D9381E] hover:bg-[#b82e18] text-white font-bold text-xs px-4 py-2 rounded-md shadow transition cursor-pointer flex items-center gap-1.5"
                >
                    <span className="material-symbols-outlined text-[18px]">receipt_long</span>
                    NUEVA ORDEN DE COMPRA
                </button>
            </div>

            {loading ? (
                <div className="flex justify-center py-12">
                    <div className="w-8 h-8 border-2 border-[#D9381E] border-t-transparent rounded-full animate-spin"></div>
                </div>
            ) : purchaseOrders.length === 0 ? (
                <div className="bg-white border border-[#E2DFD7] p-12 text-center rounded-xl shadow-xs">
                    <span className="material-symbols-outlined text-4xl text-[#6B6862] opacity-40 mb-3">inventory_2</span>
                    <p className="text-sm text-[#6B6862]">No hay órdenes de compra registradas.</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {purchaseOrders.map(po => {
                        const isExpanded = expandedOrder === po.id;
                        const isPendingOrClaim = po.status !== 'recibido' && po.status !== 'received';

                        return (
                            <div key={po.id} className="bg-white rounded-xl border border-[#E2DFD7] overflow-hidden hover:border-[#161616]/30 transition shadow-xs">
                                <div 
                                    className="p-4 flex flex-wrap md:flex-nowrap justify-between items-center gap-4 cursor-pointer select-none"
                                    onClick={() => setExpandedOrder(isExpanded ? null : po.id)}
                                >
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-[#FAF8F3] border border-[#E2DFD7] flex items-center justify-center text-[#161616]">
                                            <span className="material-symbols-outlined text-[22px]">assignment</span>
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-sm text-[#161616]">{po.order_number}</span>
                                                {getStatusBadge(po.status)}
                                            </div>
                                            <p className="text-xs text-[#6B6862] mt-0.5">
                                                Proveedor: {po.supplier_name || 'N/A'} • {new Date(po.created_at).toLocaleDateString()}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-6">
                                        <div className="text-right">
                                            <p className="text-[10px] text-[#6B6862] uppercase tracking-wider">Total de Compra</p>
                                            <p className="font-bold text-sm text-[#161616] font-mono">{formatCurrency(po.total_amount)}</p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {isPendingOrClaim && (
                                                <>
                                                    <button 
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleOpenEditModal(po);
                                                        }}
                                                        className="bg-white hover:bg-[#FAF8F3] border border-[#E2DFD7] text-[#161616] font-bold text-xs px-3.5 py-2 rounded-md transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                                                    >
                                                        <span className="material-symbols-outlined text-[16px]">edit</span>
                                                        Editar
                                                    </button>
                                                    <button 
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleOpenReviewModal(po);
                                                        }}
                                                        className="bg-[#161616] hover:bg-[#333] text-white font-bold text-xs px-3.5 py-2 rounded-md transition flex items-center gap-1.5 border-0 cursor-pointer shadow-xs"
                                                    >
                                                        <span className="material-symbols-outlined text-[16px]">fact_check</span>
                                                        Revisar & Recibir
                                                    </button>
                                                </>
                                            )}
                                            <span className="material-symbols-outlined text-[#6B6862]">
                                                {isExpanded ? 'expand_less' : 'expand_more'}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {isExpanded && (
                                    <div className="bg-[#FAF8F5] border-t border-[#E2DFD7] p-4 space-y-4">
                                        {/* Detalle Logística y Reclamos */}
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white p-3.5 rounded-lg border border-[#E2DFD7] text-xs">
                                            <div>
                                                <span className="text-[#6B6862] font-semibold block">Logística / Transporte:</span>
                                                <span className="font-bold text-[#161616] mt-0.5 block">
                                                    {po.delivery_method === 'envio_tienda' ? '🚚 Envío por Proveedor' : '🏪 Recogida en Local'}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-[#6B6862] font-semibold block">Transportadora & Guía:</span>
                                                <span className="font-bold text-[#161616] mt-0.5 block">
                                                    {po.carrier_name || 'Sin especificar'} {po.tracking_number ? `(Guía: ${po.tracking_number})` : ''}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-[#6B6862] font-semibold block">Costo de Envío / Flete:</span>
                                                <span className="font-bold text-[#161616] font-mono mt-0.5 block">
                                                    {formatCurrency(po.shipping_cost)}
                                                </span>
                                            </div>
                                            {po.dispute_notes && (
                                                <div className="md:col-span-3 pt-2 border-t border-red-200 bg-red-50/50 p-2.5 rounded-md">
                                                    <span className="text-[#D9381E] font-bold block flex items-center gap-1">
                                                        <span className="material-symbols-outlined text-base">warning</span>
                                                        Notas de Reclamo a Proveedor:
                                                    </span>
                                                    <span className="text-[#161616] mt-0.5 block font-medium">{po.dispute_notes}</span>
                                                </div>
                                            )}
                                        </div>

                                        {/* Listado de ítems */}
                                        <div className="space-y-2">
                                            <h4 className="text-xs font-bold text-[#161616] uppercase tracking-wider block ml-1">Productos del Pedido</h4>
                                            <div className="border border-[#E2DFD7] rounded-lg overflow-hidden bg-white">
                                                <table className="w-full border-collapse text-left text-xs">
                                                    <thead>
                                                        <tr className="bg-[#F6F4EE] border-b border-[#E2DFD7]">
                                                            <th className="p-3 font-bold text-[#161616]">Producto</th>
                                                            <th className="p-3 font-bold text-[#161616]">SKU</th>
                                                            <th className="p-3 font-bold text-[#161616] text-center">Cantidad Pedida</th>
                                                            <th className="p-3 font-bold text-[#161616] text-center">Recibida</th>
                                                            <th className="p-3 font-bold text-[#161616] text-right">Costo Unitario</th>
                                                            <th className="p-3 font-bold text-[#161616] text-right">Subtotal</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {po.items.map((item, idx) => (
                                                            <tr key={idx} className="border-b border-[#E2DFD7] last:border-0">
                                                                <td className="p-3 text-[#161616] font-medium">
                                                                    {item.is_new_product ? (
                                                                        <span className="text-[#D9381E] font-bold flex items-center gap-1">
                                                                            <span className="material-symbols-outlined text-sm">new_releases</span>
                                                                            {item.product_name || item.new_product_data?.name || 'Producto Nuevo (Borrador JSON)'}
                                                                        </span>
                                                                    ) : (
                                                                        item.product_name || 'Producto del Catálogo'
                                                                    )}
                                                                </td>
                                                                <td className="p-3 text-[#6B6862] font-mono">
                                                                    {item.is_new_product && (!item.sku || item.sku === 'N/A')
                                                                        ? 'Auto (consecutivo al recibir)'
                                                                        : (item.sku || 'N/A')}
                                                                </td>
                                                                <td className="p-3 text-[#161616] text-center font-bold">{item.quantity} uds</td>
                                                                <td className="p-3 text-[#161616] text-center font-bold">
                                                                    {item.received_quantity !== undefined ? `${item.received_quantity} uds` : '--'}
                                                                </td>
                                                                <td className="p-3 text-[#161616] text-right font-mono">{formatCurrency(item.cost_price)}</td>
                                                                <td className="p-3 text-[#161616] text-right font-mono font-bold">{formatCurrency(item.quantity * item.cost_price)}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Modal Creación de Orden de Compra */}
            {isCreateModalOpen && createPortal(
                <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-[9999] p-4 text-left">
                    <form onSubmit={handleSaveOrder} className="bg-white border border-[#E2DFD7] p-6 rounded-2xl max-w-3xl w-full shadow-2xl flex flex-col max-h-[88vh] overflow-y-auto custom-scrollbar my-auto">
                        <div className="flex justify-between items-center mb-4 flex-shrink-0 border-b border-[#E2DFD7] pb-3">
                            <h3 className="font-serif text-xl font-bold text-[#161616]">
                                {editingOrderId ? `Editar Orden de Compra ${orderNumber ? `#${orderNumber}` : ''}` : 'Crear Orden de Compra'}
                            </h3>
                            <button 
                                type="button"
                                onClick={() => setIsCreateModalOpen(false)}
                                className="p-1 hover:bg-[#FAF8F3] rounded-md border-0 bg-transparent text-[#161616] cursor-pointer transition"
                            >
                                <span className="material-symbols-outlined text-[20px]">close</span>
                            </button>
                        </div>

                        {/* Contenido con scroll */}
                        <div className="space-y-4 overflow-y-auto pr-1 custom-scrollbar flex-grow text-xs">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="flex flex-col gap-1">
                                    <label className="text-[11px] font-bold text-[#6B6862] uppercase">Proveedor *</label>
                                    <select 
                                        required
                                        value={supplierId}
                                        onChange={(e) => setSupplierId(e.target.value)}
                                        className="bg-white border border-[#E2DFD7] rounded-md p-2.5 text-xs focus:border-[#161616] text-[#161616] outline-none transition cursor-pointer font-semibold"
                                    >
                                        <option value="">-- Selecciona Proveedor --</option>
                                        {suppliers.map(s => (
                                            <option key={s.id} value={s.id}>{s.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex flex-col gap-1">
                                    <label className="text-[11px] font-bold text-[#6B6862] uppercase">Código / Número de Orden (Opcional)</label>
                                    <input 
                                        type="text" 
                                        value={orderNumber}
                                        onChange={(e) => setOrderNumber(e.target.value)}
                                        placeholder="Ej: OC-9821 (Vacio para autogenerar)"
                                        className="bg-white border border-[#E2DFD7] rounded-md p-2.5 text-xs focus:border-[#161616] text-[#161616] outline-none font-mono"
                                    />
                                </div>
                                <div className="flex flex-col gap-1">
                                    <label className="text-[11px] font-bold text-[#6B6862] uppercase">Método de Transporte</label>
                                    <select 
                                        value={deliveryMethod}
                                        onChange={(e) => setDeliveryMethod(e.target.value)}
                                        className="bg-white border border-[#E2DFD7] rounded-md p-2.5 text-xs focus:border-[#161616] text-[#161616] outline-none transition cursor-pointer font-semibold"
                                    >
                                        <option value="envio_tienda">🚚 Envío por Proveedor</option>
                                        <option value="recogida_local">🏪 Recogida en Local / Chofer</option>
                                    </select>
                                </div>
                                <div className="flex flex-col gap-1">
                                    <label className="text-[11px] font-bold text-[#6B6862] uppercase">Costo de Envío / Flete (COP)</label>
                                    <input 
                                        type="number" 
                                        step="any"
                                        value={shippingCost}
                                        onChange={(e) => setShippingCost(e.target.value === '' ? '' : parseFloat(e.target.value))}
                                        placeholder="Ej: 15000"
                                        className="bg-white border border-[#E2DFD7] rounded-md p-2.5 text-xs focus:border-[#161616] text-[#161616] outline-none font-mono"
                                    />
                                </div>
                                <div className="flex flex-col gap-1">
                                    <label className="text-[11px] font-bold text-[#6B6862] uppercase">Transportadora / Chofer responsable</label>
                                    <input 
                                        type="text" 
                                        value={carrierName}
                                        onChange={(e) => setCarrierName(e.target.value)}
                                        placeholder="Ej: Servientrega / Juan Chofer"
                                        className="bg-white border border-[#E2DFD7] rounded-md p-2.5 text-xs focus:border-[#161616] text-[#161616] outline-none"
                                    />
                                </div>
                                <div className="flex flex-col gap-1">
                                    <label className="text-[11px] font-bold text-[#6B6862] uppercase">Número de Guía / Rastreo</label>
                                    <input 
                                        type="text" 
                                        value={trackingNumber}
                                        onChange={(e) => setTrackingNumber(e.target.value)}
                                        placeholder="Ej: 902381283"
                                        className="bg-white border border-[#E2DFD7] rounded-md p-2.5 text-xs focus:border-[#161616] text-[#161616] outline-none font-mono"
                                    />
                                </div>
                                <div className="flex flex-col gap-1 md:col-span-2">
                                    <label className="text-[11px] font-bold text-[#6B6862] uppercase">Observaciones de la Orden</label>
                                    <textarea 
                                        value={notes}
                                        onChange={(e) => setNotes(e.target.value)}
                                        placeholder="Instrucciones adicionales para el laboratorio o proveedor..."
                                        rows={2}
                                        className="bg-white border border-[#E2DFD7] rounded-md p-2.5 text-xs focus:border-[#161616] text-[#161616] outline-none resize-none"
                                    />
                                </div>
                            </div>

                            {/* Detalle de Productos */}
                            <div className="space-y-3 pt-2">
                                <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2">
                                    <h4 className="text-xs font-bold text-[#161616] uppercase tracking-wider">Productos del Pedido</h4>
                                    <button 
                                        type="button"
                                        onClick={handleAddItemField}
                                        className="bg-[#FAF8F3] hover:bg-[#EAE6DF] border border-[#E2DFD7] text-[#161616] text-xs font-bold px-3 py-1.5 rounded-md transition cursor-pointer flex items-center gap-1"
                                    >
                                        <span className="material-symbols-outlined text-[15px]">add_circle</span>
                                        Añadir Fila de Producto
                                    </button>
                                </div>

                                <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                                    {items.map((item, idx) => (
                                        <div key={idx} className="bg-[#FAF8F5] p-3 rounded-lg border border-[#E2DFD7] space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[11px] font-bold text-[#D9381E] uppercase">Ítem #{idx + 1}</span>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenNewProductModal(idx)}
                                                        className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition flex items-center gap-1 cursor-pointer border ${
                                                            item.is_new_product
                                                                ? 'bg-[#D9381E] text-white border-[#D9381E]'
                                                                : 'bg-white text-[#161616] border-[#E2DFD7] hover:bg-[#FAF8F3]'
                                                        }`}
                                                    >
                                                        <span className="material-symbols-outlined text-[14px]">add_box</span>
                                                        {item.is_new_product ? '✨ Producto Nuevo Definido' : '+ Producto Nuevo'}
                                                    </button>
                                                    <button 
                                                        type="button"
                                                        disabled={items.length === 1}
                                                        onClick={() => handleRemoveItemField(idx)}
                                                        className="p-1 hover:bg-red-50 text-[#D9381E] rounded-md transition border-0 bg-transparent cursor-pointer disabled:opacity-30"
                                                    >
                                                        <span className="material-symbols-outlined text-[18px]">delete</span>
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                                <div className="flex flex-col gap-1">
                                                    <div className="flex items-center justify-between">
                                                        <label className="text-[10px] text-[#6B6862] font-semibold">Producto del Pedido</label>
                                                        {!item.is_new_product && (
                                                            <span className="text-[9px] text-[#8C877D] font-mono">Búsqueda rápida</span>
                                                        )}
                                                    </div>
                                                    {item.is_new_product ? (
                                                        <div className="p-2 bg-white rounded-md border border-[#D9381E]/40 text-xs flex justify-between items-center h-[38px]">
                                                            <div className="overflow-hidden">
                                                                <p className="font-bold text-[#D9381E] truncate">{item.product_name}</p>
                                                                <p className="text-[10px] text-[#6B6862] truncate">
                                                                    SKU: {item.is_new_product && (!item.sku || item.sku === 'N/A') ? 'Auto (consecutivo al recibir)' : item.sku}
                                                                </p>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenNewProductModal(idx)}
                                                                className="text-[10px] font-bold text-[#161616] underline cursor-pointer shrink-0 ml-1"
                                                            >
                                                                Editar
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <div className="flex flex-col gap-1">
                                                            <div className="relative">
                                                                <input
                                                                    type="text"
                                                                    placeholder="🔍 Filtrar por marca, referencia o SKU..."
                                                                    value={itemSearchTerms[idx] || ''}
                                                                    onChange={(e) => setItemSearchTerms({ ...itemSearchTerms, [idx]: e.target.value })}
                                                                    className="w-full bg-[#FAF8F5] border border-[#E2DFD7] rounded-none px-2 py-1 text-[11px] text-[#161616] outline-none font-sans placeholder:text-[#8C877D]"
                                                                />
                                                                {itemSearchTerms[idx] && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setItemSearchTerms({ ...itemSearchTerms, [idx]: '' })}
                                                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#8C877D] hover:text-[#161616] text-xs cursor-pointer"
                                                                    >
                                                                        ✕
                                                                    </button>
                                                                )}
                                                            </div>
                                                            <select 
                                                                required={!item.is_new_product}
                                                                value={item.product_id || ''}
                                                                onChange={(e) => handleItemChange(idx, 'product_id', e.target.value)}
                                                                className="bg-white border border-[#E2DFD7] rounded-none p-2 text-xs text-[#161616] outline-none cursor-pointer h-[38px]"
                                                            >
                                                                <option value="">-- Selecciona del Catálogo --</option>
                                                                {products
                                                                    .filter(p => {
                                                                        const term = (itemSearchTerms[idx] || '').trim();
                                                                        if (!term) return true;
                                                                        if (p.id === item.product_id) return true;
                                                                        return matchesFuzzyTokens(term, [
                                                                            p.brand,
                                                                            p.name,
                                                                            p.sku,
                                                                            ...(p.variants || []).flatMap(v => [v.sku, v.variant_name])
                                                                        ]);
                                                                    })
                                                                    .map(p => (
                                                                        <option key={p.id} value={p.id}>
                                                                            {p.brand ? `[${p.brand}] ` : ''}{p.name} {p.sku ? `(${p.sku})` : ''}
                                                                        </option>
                                                                    ))}
                                                            </select>
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex flex-col gap-1">
                                                    <label className="text-[10px] text-[#6B6862] font-semibold">Cantidad a Pedir *</label>
                                                    <input 
                                                        type="number" 
                                                        required
                                                        min="1"
                                                        value={item.quantity}
                                                        onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                                                        className="bg-white border border-[#E2DFD7] rounded-md p-2 text-xs text-[#161616] outline-none font-bold h-[38px]"
                                                    />
                                                </div>
                                                <div className="flex flex-col gap-1">
                                                    <label className="text-[10px] text-[#6B6862] font-semibold">Costo Unitario (COP) *</label>
                                                    <input 
                                                        type="number" 
                                                        required
                                                        step="any"
                                                        min="0"
                                                        value={item.cost_price ?? 0}
                                                        onChange={(e) => handleItemChange(idx, 'cost_price', e.target.value)}
                                                        placeholder="Costo"
                                                        className="bg-white border border-[#E2DFD7] rounded-md p-2 text-xs text-[#161616] outline-none font-mono h-[38px]"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="flex justify-end gap-3 pt-4 border-t border-[#E2DFD7] flex-shrink-0 mt-4">
                            <button 
                                type="button"
                                onClick={() => setIsCreateModalOpen(false)}
                                className="px-4 py-2 bg-white hover:bg-[#FAF8F3] border border-[#E2DFD7] text-[#161616] text-xs font-bold rounded-md transition cursor-pointer"
                            >
                                Cancelar
                            </button>
                            <button 
                                type="submit"
                                className="px-5 py-2 bg-[#D9381E] hover:bg-[#b82e18] text-white font-bold text-xs rounded-md shadow-xs transition cursor-pointer"
                            >
                                {editingOrderId ? 'Guardar Cambios' : 'Guardar Orden en Pendiente'}
                            </button>
                        </div>
                    </form>
                </div>,
                document.body
            )}

            {/* Modal para Definir Producto Nuevo (Borrador JSON usando el Formulario Completo ERP) */}
            <SaaSErpProductFormModal
                isOpen={isNewProductModalOpen}
                onClose={() => {
                    setIsNewProductModalOpen(false);
                    setNewProductTargetIndex(null);
                }}
                clientId={clientId}
                categories={categories}
                token={token}
                isAdmin={true}
                editingProduct={newProductTargetIndex !== null && items[newProductTargetIndex]?.is_new_product ? items[newProductTargetIndex].new_product_data : null}
                isDraftMode={true}
                existingProducts={products}
                onSelectExistingProduct={handleSelectExistingProductFromModal}
                onSaveDraft={handleSaveProductDraftFromModal}
                fetchCategories={async () => {
                    try {
                        const res = await fetch(`/api/clients/${clientId}/categories`, {
                            headers: { 'Authorization': `Bearer ${token}` }
                        });
                        const json = await res.json();
                        if (json.success && Array.isArray(json.categories)) setCategories(json.categories);
                    } catch (e) {
                        console.error('Error refreshing categories:', e);
                    }
                }}
            />


            {/* Modal de Revisión y Verificación de Mercancía (Etapa de Recepción) */}
            {reviewOrder && createPortal(
                <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-[10000] p-4 text-left">
                    <div className="bg-white border border-[#E2DFD7] p-6 rounded-2xl max-w-4xl w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
                        <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
                            <div>
                                <h3 className="font-serif text-xl font-bold text-[#161616]">
                                    🔍 Revisión y Recepción Físico - Orden {reviewOrder.order_number}
                                </h3>
                                <p className="text-xs text-[#6B6862]">
                                    Proveedor: <strong>{reviewOrder.supplier_name}</strong> • Verifica las cantidades y estados recibidos antes de pasar al inventario.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setReviewOrder(null)}
                                className="p-1 hover:bg-[#FAF8F3] rounded-md border-0 bg-transparent text-[#161616] cursor-pointer"
                            >
                                <span className="material-symbols-outlined text-[20px]">close</span>
                            </button>
                        </div>

                        {/* Tabla de Conteo Físico */}
                        <div className="space-y-3 text-xs">
                            <div className="border border-[#E2DFD7] rounded-lg overflow-hidden bg-white">
                                <table className="w-full border-collapse text-left text-xs">
                                    <thead>
                                        <tr className="bg-[#F6F4EE] border-b border-[#E2DFD7]">
                                            <th className="p-3 font-bold text-[#161616]">Producto / Borrador</th>
                                            <th className="p-3 font-bold text-[#161616] text-center">Cant. Pedida</th>
                                            <th className="p-3 font-bold text-[#161616] text-center">Cant. Recibida Físicamente</th>
                                            <th className="p-3 font-bold text-[#161616] text-center">Estado del Ítem</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {reviewItems.map((item, idx) => {
                                            const hasVariantDist = Boolean(item.variant_distributions && item.variant_distributions.length > 0);
                                            const distTotal = (item.variant_distributions || []).reduce((sum, d) => sum + (d.quantity || 0), 0);

                                            return (
                                                <React.Fragment key={idx}>
                                                    <tr className="border-b border-[#E2DFD7] last:border-0">
                                                        <td className="p-3 font-medium text-[#161616]">
                                                            {item.is_new_product ? (
                                                                <span className="text-[#D9381E] font-bold block">
                                                                    ✨ {item.product_name || item.new_product_data?.name} (Borrador Nuevo)
                                                                </span>
                                                            ) : (
                                                                item.product_name || 'Producto del Catálogo'
                                                            )}
                                                            <span className="text-[10px] text-[#6B6862] block font-mono">
                                                                SKU: {item.is_new_product && (!item.sku || item.sku === 'N/A') ? 'Auto (consecutivo al recibir)' : (item.sku || 'N/A')}
                                                            </span>
                                                        </td>
                                                        <td className="p-3 text-center font-bold text-[#161616]">{item.quantity} uds</td>
                                                        <td className="p-3 text-center">
                                                            {hasVariantDist ? (
                                                                <div className="flex flex-col items-center">
                                                                    <span className={`px-2.5 py-1 rounded-md font-bold text-xs border ${distTotal === 0 ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-[#FAF8F3] border-[#E2DFD7] text-[#161616]'}`}>
                                                                        {distTotal} uds
                                                                    </span>
                                                                    <span className="text-[9px] text-[#6B6862] mt-0.5">Suma de colores</span>
                                                                </div>
                                                            ) : (
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    value={item.received_quantity !== undefined ? item.received_quantity : item.quantity}
                                                                    onChange={(e) => {
                                                                        const val = parseInt(e.target.value) || 0;
                                                                        setReviewItems(prev => {
                                                                            const next = [...prev];
                                                                            next[idx].received_quantity = val;
                                                                            return next;
                                                                        });
                                                                    }}
                                                                    className="w-20 text-center bg-white border border-[#E2DFD7] rounded-md p-1.5 font-bold text-[#161616] outline-none"
                                                                />
                                                            )}
                                                        </td>
                                                        <td className="p-3 text-center">
                                                            <select
                                                                value={item.item_status || 'recibido'}
                                                                onChange={(e) => {
                                                                    const val = e.target.value as any;
                                                                    setReviewItems(prev => {
                                                                        const next = [...prev];
                                                                        next[idx].item_status = val;
                                                                        return next;
                                                                    });
                                                                }}
                                                                className="bg-white border border-[#E2DFD7] rounded-md p-1.5 text-xs text-[#161616] font-semibold outline-none cursor-pointer"
                                                            >
                                                                <option value="recibido">✅ Recibido OK</option>
                                                                <option value="faltante">⚠️ Faltante</option>
                                                                <option value="defectuoso">❌ Defectuoso</option>
                                                            </select>
                                                        </td>
                                                    </tr>

                                                    {hasVariantDist && (
                                                        <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7]">
                                                            <td colSpan={4} className="p-3">
                                                                <div className="space-y-2">
                                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#161616]">
                                                                            🎨 Distribución por Color / Variante ({distTotal} / {item.quantity} pedidas)
                                                                        </span>
                                                                        {distTotal === 0 && (
                                                                            <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
                                                                                ⚠️ Asigna cuántas unidades entran de cada color
                                                                            </span>
                                                                        )}
                                                                    </div>

                                                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                                                                        {item.variant_distributions!.map((vd, vIdx) => (
                                                                            <div key={`${idx}-var-${vIdx}`} className="flex items-center justify-between gap-2 bg-white border border-[#E2DFD7] rounded-md px-2 py-1.5">
                                                                                <div className="min-w-0">
                                                                                    <p className="text-[11px] font-bold text-[#161616] truncate" title={vd.variant_name}>
                                                                                        {vd.variant_name}
                                                                                    </p>
                                                                                    <p className="text-[9px] text-[#6B6862]">
                                                                                        {vd.variant_id ? `Actual: ${vd.current_stock ?? 0}` : 'Color nuevo'}
                                                                                    </p>
                                                                                </div>
                                                                                <input
                                                                                    type="number"
                                                                                    min="0"
                                                                                    value={vd.quantity}
                                                                                    onChange={(e) => handleUpdateVariantDistQty(idx, vIdx, parseInt(e.target.value) || 0)}
                                                                                    className="w-14 text-center bg-[#FAF8F5] border border-[#E2DFD7] rounded p-1 text-xs font-bold text-[#161616] outline-none"
                                                                                />
                                                                            </div>
                                                                        ))}
                                                                    </div>

                                                                    <div className="flex items-center gap-2 pt-1">
                                                                        <input
                                                                            type="text"
                                                                            placeholder="+ Agregar otro color (ej. Blanco, Azul Claro...)"
                                                                            value={newVariantNames[idx] || ''}
                                                                            onChange={(e) => setNewVariantNames(prev => ({ ...prev, [idx]: e.target.value }))}
                                                                            onKeyDown={(e) => {
                                                                                if (e.key === 'Enter') {
                                                                                    e.preventDefault();
                                                                                    handleAddVariantDist(idx);
                                                                                }
                                                                            }}
                                                                            className="flex-1 max-w-xs bg-white border border-[#E2DFD7] rounded-md px-2.5 py-1 text-[11px] text-[#161616] outline-none"
                                                                        />
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleAddVariantDist(idx)}
                                                                            className="px-2.5 py-1 bg-[#161616] hover:bg-black text-white text-[10px] font-bold rounded-md cursor-pointer border-0"
                                                                        >
                                                                            + Agregar Color
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </React.Fragment>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Sección Fiscal y Tesorería de Recepción */}
                            <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-3.5 space-y-3">
                                <h5 className="text-[11px] font-mono font-bold text-[#161616] uppercase tracking-wider">
                                    Datos Fiscales de Factura Proveedor & Tesorería (PUC 1435 / 2408 / 2205)
                                </h5>
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                                    <div>
                                        <label className="block text-[10px] font-mono uppercase text-[#6B6862] mb-1">Nº Factura Proveedor</label>
                                        <input
                                            type="text"
                                            placeholder="Ej: FE-4501"
                                            value={receiveInvoiceNum}
                                            onChange={(e) => setReceiveInvoiceNum(e.target.value)}
                                            className="w-full bg-white border border-[#E2DFD7] p-2 font-mono text-xs outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-mono uppercase text-[#6B6862] mb-1">Subtotal ($ COP)</label>
                                        <input
                                            type="number"
                                            step="any"
                                            min={0}
                                            value={receiveSubtotal}
                                            onChange={(e) => setReceiveSubtotal(e.target.value)}
                                            className="w-full bg-white border border-[#E2DFD7] p-2 font-mono text-xs outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-mono uppercase text-[#6B6862] mb-1">IVA / Impuesto ($ COP)</label>
                                        <input
                                            type="number"
                                            step="any"
                                            min={0}
                                            value={receiveTaxAmount}
                                            onChange={(e) => setReceiveTaxAmount(e.target.value)}
                                            className="w-full bg-white border border-[#E2DFD7] p-2 font-mono text-xs outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-mono uppercase text-[#6B6862] mb-1">Retención ($ COP)</label>
                                        <input
                                            type="number"
                                            step="any"
                                            min={0}
                                            value={receiveWithholdingAmount}
                                            onChange={(e) => setReceiveWithholdingAmount(e.target.value)}
                                            className="w-full bg-white border border-[#E2DFD7] p-2 font-mono text-xs outline-none"
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs items-end">
                                    <div>
                                        <label className="block text-[10px] font-mono uppercase text-[#6B6862] mb-1">Estado de Pago</label>
                                        <select
                                            value={receivePaymentStatus}
                                            onChange={(e) => setReceivePaymentStatus(e.target.value as 'por_pagar' | 'pagado')}
                                            className="w-full bg-white border border-[#E2DFD7] p-2 font-mono text-xs outline-none"
                                        >
                                            <option value="por_pagar">Por Pagar (Crédito / CxP 2205)</option>
                                            <option value="pagado">Pagado de Contado</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-mono uppercase text-[#6B6862] mb-1">Fecha Vencimiento</label>
                                        <input
                                            type="date"
                                            value={receiveDueDate}
                                            onChange={(e) => setReceiveDueDate(e.target.value)}
                                            className="w-full bg-white border border-[#E2DFD7] p-2 font-mono text-xs outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-mono uppercase text-[#6B6862] mb-1">Método de Pago</label>
                                        <select
                                            value={receivePaymentMethod}
                                            onChange={(e) => setReceivePaymentMethod(e.target.value as any)}
                                            className="w-full bg-white border border-[#E2DFD7] p-2 font-mono text-xs outline-none"
                                        >
                                            <option value="transferencia">Transferencia / Banco</option>
                                            <option value="efectivo">Efectivo (Caja 110505)</option>
                                            <option value="tarjeta">Tarjeta Empresarial</option>
                                        </select>
                                    </div>
                                    <div>
                                        {receivePaymentStatus === 'pagado' && receivePaymentMethod !== 'efectivo' ? (
                                            <>
                                                <label className="block text-[10px] font-mono uppercase text-[#6B6862] mb-1">Cuenta Bancaria Salida</label>
                                                <select
                                                    value={receiveBankAccountId}
                                                    onChange={(e) => setReceiveBankAccountId(e.target.value)}
                                                    className="w-full bg-white border border-[#E2DFD7] p-2 font-mono text-xs outline-none"
                                                >
                                                    <option value="">Cuenta bancaria general (111005)</option>
                                                    {bankAccounts.map((b) => (
                                                        <option key={b.id} value={b.id}>
                                                            {b.bank_name} ****{String(b.account_number || '').slice(-4)}
                                                        </option>
                                                    ))}
                                                </select>
                                            </>
                                        ) : (
                                            <div className="bg-white border border-[#E2DFD7] p-2 font-mono text-[11px] text-[#161616]">
                                                Neto: <strong>${Math.max(0, (Number(receiveSubtotal) || 0) + (Number(receiveTaxAmount) || 0) - (Number(receiveWithholdingAmount) || 0)).toLocaleString('es-CO')}</strong>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Sección de Observaciones y Reclamo */}
                            <div className="space-y-1 pt-2">
                                <label className="text-[11px] font-bold text-[#6B6862] uppercase">
                                    Observaciones o Motivos de Reclamo (Si hay faltantes o defectos)
                                </label>
                                <textarea
                                    rows={2}
                                    placeholder="Ej. El laboratorio entregó 2 unidades menos y 1 montura llegó con el marco rayado..."
                                    value={disputeNotesInput}
                                    onChange={(e) => setDisputeNotesInput(e.target.value)}
                                    className="w-full bg-white border border-[#E2DFD7] rounded-md p-2.5 text-xs text-[#161616] outline-none resize-none"
                                />
                            </div>
                        </div>

                        {/* Botones de Acción */}
                        <div className="flex flex-wrap justify-between items-center gap-3 pt-4 border-t border-[#E2DFD7]">
                            <button
                                type="button"
                                disabled={isSubmittingReview}
                                onClick={handleDeclareDispute}
                                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-md shadow-xs transition cursor-pointer flex items-center gap-1.5"
                            >
                                <span className="material-symbols-outlined text-base">warning</span>
                                Declarar Reclamo a Proveedor
                            </button>

                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setReviewOrder(null)}
                                    className="px-4 py-2 bg-white border border-[#E2DFD7] text-[#161616] text-xs font-bold rounded-md"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="button"
                                    disabled={isSubmittingReview}
                                    onClick={handleConfirmAndCompleteReceive}
                                    className="px-5 py-2 bg-[#D9381E] hover:bg-[#b82e18] text-white font-bold text-xs rounded-md shadow-xs transition cursor-pointer flex items-center gap-1.5"
                                >
                                    <span className="material-symbols-outlined text-base">check_circle</span>
                                    {isSubmittingReview ? 'Procesando...' : 'Confirmar e Ingresar al Inventario'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
};

