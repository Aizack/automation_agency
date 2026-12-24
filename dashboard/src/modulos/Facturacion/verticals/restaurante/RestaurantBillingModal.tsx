import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { Product } from '../../types/invoice.types';
import { formatPrice } from '../../functions/invoiceCalculators';
import { authFetch as fetch } from '../../../../utils/api';

export interface RestaurantBillingModalProps {
    isOpen: boolean;
    onClose: () => void;
    clientId: string;
    tables: any[];
    products: Product[];
    employees: any[];
    onInvoiceCreated: () => void;
    initialInvoiceNumber?: string;
}

export type RestaurantBillingTab = 'mesas' | 'domicilios' | 'mostrador';

interface ComandaItem {
    id: string;
    product_id?: string;
    name: string;
    price: number;
    quantity: number;
    removals?: string[];
    additions?: string[] | { name: string; price: number }[];
    notes?: string;
    selected?: boolean;
    clientName?: string;
}

export const RestaurantBillingModal: React.FC<RestaurantBillingModalProps> = ({
    isOpen,
    onClose,
    clientId,
    tables: initialTables,
    products,
    employees,
    onInvoiceCreated,
    initialInvoiceNumber
}) => {
    const [activeTab, setActiveTab] = useState<RestaurantBillingTab>('mesas');
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    // Mesas & KDS data
    const [tables, setTables] = useState<any[]>(initialTables || []);
    const [kdsOrders, setKdsOrders] = useState<any[]>([]);
    const [selectedTable, setSelectedTable] = useState<any | null>(null);
    const [tableComandaItems, setTableComandaItems] = useState<ComandaItem[]>([]);

    // Domicilios data
    const [deliveryInvoices, setDeliveryInvoices] = useState<any[]>([]);
    const [selectedDelivery, setSelectedDelivery] = useState<any | null>(null);

    // Mostrador (Venta Rápida) data
    const [mostradorCart, setMostradorCart] = useState<{ product: Product; quantity: number; notes: string }[]>([]);
    const [selectedCategory, setSelectedCategory] = useState<string>('todos');
    const [searchDishQuery, setSearchDishQuery] = useState('');

    // Parámetros de Facturación Gastronómica
    const [taxMode, setTaxMode] = useState<'impoconsumo_8' | 'iva_19' | 'exento'>('impoconsumo_8');
    const [includeTip, setIncludeTip] = useState(true);
    const [tipPercentage, setTipPercentage] = useState(10);
    const [paymentMethod, setPaymentMethod] = useState<'efectivo' | 'transferencia' | 'tarjeta_debito' | 'tarjeta_credito'>('efectivo');
    const [cashReceived, setCashReceived] = useState<string>('');
    const [customerNameInput, setCustomerNameInput] = useState<string>('');
    const [customerPhoneInput, setCustomerPhoneInput] = useState<string>('');
    const [customerDocInput, setCustomerDocInput] = useState<string>('');
    const [selectedWaiterId, setSelectedWaiterId] = useState<string>('');

    // Función de limpieza para títulos de mesa (evita 'Mesa #Mesa 2')
    const formatTableTitle = (val: string) => {
        const s = String(val || '').trim();
        return s.toLowerCase().startsWith('mesa') ? s : `Mesa #${s}`;
    };

    // Fetch live tables and KDS active orders
    const fetchRestaurantData = async () => {
        try {
            setLoading(true);
            const [tablesRes, kdsRes, invoicesRes] = await Promise.all([
                fetch(`/api/clients/${clientId}/restaurant/tables`),
                fetch(`/api/clients/${clientId}/restaurant/kds?includeDelivered=true`),
                fetch(`/api/clients/${clientId}/invoices`)
            ]);

            const tablesData = await tablesRes.json();
            const kdsData = await kdsRes.json();
            const invoicesData = await invoicesRes.json();

            let activeTables: any[] = [];
            let activeOrders: any[] = [];

            if (tablesData.success) {
                activeTables = tablesData.tables || [];
                setTables(activeTables);
            }
            if (kdsData.success) {
                activeOrders = kdsData.orders || [];
                setKdsOrders(activeOrders);
            }
            if (invoicesData.success) {
                // Filtrar facturas de domicilios pendientes
                const pendingDeliveries = (invoicesData.invoices || []).filter(
                    (inv: any) => inv.delivery_method === 'domicilio' && inv.status !== 'paid' && inv.status !== 'annulled'
                );
                setDeliveryInvoices(pendingDeliveries);
            }

            // Auto-seleccionar la primera mesa ocupada o con comanda si no hay una seleccionada
            if (!selectedTable && activeTables.length > 0) {
                const occupiedTable = activeTables.find(t => t.status !== 'free') || activeTables[0];
                if (occupiedTable) {
                    handleSelectTableWithOrders(occupiedTable, activeOrders);
                }
            }
        } catch (err) {
            console.error('[RestaurantBillingModal] Error cargando datos de restaurante:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!isOpen) return;
        fetchRestaurantData();
    }, [clientId, isOpen]);

    const handleSelectTableWithOrders = (table: any, currentKds: any[]) => {
        setSelectedTable(table);
        setSelectedWaiterId(table.assigned_waiter_id || '');
        setCustomerNameInput(`${formatTableTitle(table.table_number)} (${table.zone || 'Salón'})`);

        const cleanNum = (val: any) => String(val || '').replace(/\D/g, '');
        const tabNum = cleanNum(table.table_number);

        // Buscar todas las comandas de KDS asociadas a esta mesa (por ID o por número)
        const matchingOrders = currentKds.filter((ord: any) => {
            if (ord.table_id && ord.table_id === table.id) return true;
            const ordNum = cleanNum(ord.table_number);
            if (ordNum && tabNum && ordNum === tabNum) return true;
            if (ord.notes && tabNum && ord.notes.includes(tabNum)) return true;
            return false;
        });

        const extractedItems: ComandaItem[] = [];

        matchingOrders.forEach((order, orderIdx) => {
            let parsedItems: any[] = [];
            if (Array.isArray(order.items)) {
                parsedItems = order.items;
            } else if (typeof order.items === 'string') {
                try {
                    parsedItems = JSON.parse(order.items);
                } catch {
                    parsedItems = [];
                }
            }

            parsedItems.forEach((it, itIdx) => {
                const matchedProd = products.find(p => p.name.trim().toLowerCase() === (it.name || '').trim().toLowerCase());
                const rawPrice = it.price ? parseFloat(it.price) : (matchedProd ? parseFloat(matchedProd.price) : 0);

                extractedItems.push({
                    id: `${order.id}-${orderIdx}-${itIdx}`,
                    product_id: matchedProd?.id || it.product_id,
                    name: it.name || 'Plato',
                    price: rawPrice,
                    quantity: parseInt(it.quantity) || 1,
                    removals: it.removals || [],
                    additions: it.additions || [],
                    notes: it.notes || '',
                    selected: true,
                    clientName: order.notes?.includes('Cliente:') ? order.notes.split('Cliente:')[1].trim() : `Comanda #${order.order_number}`
                });
            });
        });

        setTableComandaItems(extractedItems);
    };

    // Al seleccionar una mesa, cruzar sus datos con las comandas activas
    const handleSelectTable = (table: any) => {
        handleSelectTableWithOrders(table, kdsOrders);
    };

    // Toggle de selección individual de ítem (para dividir cuenta)
    const handleToggleItemSelection = (itemId: string) => {
        setTableComandaItems(prev => prev.map(item =>
            item.id === itemId ? { ...item, selected: !item.selected } : item
        ));
    };

    // Seleccionar o deseleccionar todos los ítems de la mesa
    const handleToggleAllItems = (selectAll: boolean) => {
        setTableComandaItems(prev => prev.map(item => ({ ...item, selected: selectAll })));
    };

    // Cálculos financieros
    const activeSelectedItems = useMemo(() => {
        if (activeTab === 'mesas') {
            return tableComandaItems.filter(i => i.selected);
        }
        if (activeTab === 'mostrador') {
            return mostradorCart.map((it, idx) => ({
                id: `mostrador-${idx}`,
                product_id: it.product.id,
                name: it.product.name,
                price: parseFloat(it.product.price) || 0,
                quantity: it.quantity,
                notes: it.notes,
                selected: true
            }));
        }
        return [];
    }, [activeTab, tableComandaItems, mostradorCart]);

    const subtotal = useMemo(() => {
        return activeSelectedItems.reduce((acc, it) => acc + (it.price * it.quantity), 0);
    }, [activeSelectedItems]);

    const taxAmount = useMemo(() => {
        if (taxMode === 'impoconsumo_8') return subtotal * 0.08;
        if (taxMode === 'iva_19') return subtotal * 0.19;
        return 0;
    }, [subtotal, taxMode]);

    const tipAmount = useMemo(() => {
        if (!includeTip || tipPercentage <= 0) return 0;
        return subtotal * (tipPercentage / 100);
    }, [subtotal, includeTip, tipPercentage]);

    const totalToPay = useMemo(() => {
        return subtotal + taxAmount + tipAmount;
    }, [subtotal, taxAmount, tipAmount]);

    const cashChange = useMemo(() => {
        const received = parseFloat(cashReceived) || 0;
        return Math.max(0, received - totalToPay);
    }, [cashReceived, totalToPay]);

    // Categorías de productos para Venta Rápida en Mostrador
    const categories = useMemo(() => {
        const cats = new Set<string>();
        products.forEach(p => {
            if (p.category_id) cats.add(p.category_id);
        });
        return ['todos', ...Array.from(cats)];
    }, [products]);

    const filteredDishes = useMemo(() => {
        return products.filter(p => {
            const matchesCat = selectedCategory === 'todos' || p.category_id === selectedCategory;
            const matchesSearch = !searchDishQuery || p.name.toLowerCase().includes(searchDishQuery.toLowerCase());
            return matchesCat && matchesSearch;
        });
    }, [products, selectedCategory, searchDishQuery]);

    // Agregar plato a venta rápida en mostrador
    const handleAddMostradorItem = (product: Product) => {
        setMostradorCart(prev => {
            const existing = prev.find(i => i.product.id === product.id);
            if (existing) {
                return prev.map(i => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
            }
            return [...prev, { product, quantity: 1, notes: '' }];
        });
    };

    // Procesar Cobro y Emisión de Factura
    const handleProcessPayment = async () => {
        if (activeSelectedItems.length === 0 && !selectedDelivery) {
            alert('No hay platos seleccionados para cobrar.');
            return;
        }

        try {
            setSubmitting(true);
            const invoiceNum = initialInvoiceNumber || `FACT-REST-${Math.floor(1000 + Math.random() * 9000)}`;

            const payload = {
                invoiceNumber: invoiceNum,
                issueDate: new Date().toISOString().split('T')[0],
                customerName: customerNameInput || (activeTab === 'mesas' ? `Mesa #${selectedTable?.table_number}` : 'Consumidor Final'),
                customerPhone: customerPhoneInput || '573000000000',
                customerDocumentType: 'CC',
                customerDocumentNumber: customerDocInput || '222222222222',
                customerEmail: 'facturacion.restaurante@local.com',
                customerAddress: activeTab === 'domicilios' ? selectedDelivery?.delivery_address : 'Consumo en Salón',
                totalAmount: totalToPay,
                paymentMethod,
                deliveryMethod: activeTab === 'domicilios' ? 'domicilio' : 'local',
                deliveryFee: activeTab === 'domicilios' ? (selectedDelivery?.delivery_fee || 0) : 0,
                deliveryAddress: activeTab === 'domicilios' ? selectedDelivery?.delivery_address : null,
                sellerEmployeeId: selectedWaiterId || null,
                items: activeSelectedItems.map(it => ({
                    productId: it.product_id || null,
                    productName: it.name,
                    quantity: it.quantity,
                    price: it.price,
                    productType: 'inventory'
                }))
            };

            const res = await fetch(`/api/clients/${clientId}/invoices`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const json = await res.json();
            if (!json.success) {
                throw new Error(json.error || 'Error al emitir la factura.');
            }

            // Si es cobro de mesa, liberar la mesa y marcar comandas como despachadas
            if (activeTab === 'mesas' && selectedTable) {
                // Liberar mesa
                await fetch(`/api/clients/${clientId}/restaurant/tables/${selectedTable.id}/status`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ status: 'free', assigned_waiter_id: null })
                });

                // Marcar comandas de la mesa como 'ready' o 'delivered'
                const relatedKds = kdsOrders.filter((ord: any) => ord.table_id === selectedTable.id);
                for (const ord of relatedKds) {
                    await fetch(`/api/clients/${clientId}/restaurant/kds/${ord.id}/status`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: 'ready' })
                    });
                }
            }

            alert(`✅ Factura ${invoiceNum} registrada con éxito. Total cobrado: ${formatPrice(totalToPay)}.`);
            onInvoiceCreated();
            onClose();
        } catch (err: any) {
            alert(`Error al cobrar: ${err.message}`);
        } finally {
            setSubmitting(false);
        }
    };

    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#161616]/70 backdrop-blur-xs p-2 sm:p-4 animate-fade-in">
            <div className="bg-[#F6F4EE] border border-[#161616] w-full max-w-6xl h-[94vh] flex flex-col shadow-2xl overflow-hidden">
                {/* Header Superior Editorial */}
                <div className="flex items-center justify-between px-6 py-3.5 border-b border-[#E2DFD7] bg-white">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-[#D9381E] text-white flex items-center justify-center">
                            <span className="material-symbols-outlined text-[20px]">restaurant</span>
                        </div>
                        <div>
                            <span className="text-[10px] font-mono font-bold tracking-widest text-[#D9381E] uppercase block">
                                PUNTO DE COBRO POS GASTRONÓMICO
                            </span>
                            <h3 className="font-serif text-xl font-bold text-[#161616] leading-none">
                                Centro de Facturación & Caja Restaurante
                            </h3>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="text-[#76746E] hover:text-[#161616] p-1.5 transition-colors cursor-pointer"
                        title="Cerrar ventana"
                    >
                        <span className="material-symbols-outlined text-[22px]">close</span>
                    </button>
                </div>

                {/* Sub-Header con Selector de las 3 Modalidades de Venta */}
                <div className="flex border-b border-[#E2DFD7] bg-[#FAF8F5] px-6 select-none">
                    <button
                        type="button"
                        onClick={() => { setActiveTab('mesas'); }}
                        className={`py-3 px-5 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
                            activeTab === 'mesas'
                                ? 'border-[#D9381E] text-[#D9381E] bg-white'
                                : 'border-transparent text-[#76746E] hover:text-[#161616]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[18px]">table_restaurant</span>
                        <span>Mesas en Salón</span>
                        <span className="px-1.5 py-0.2 text-[10px] bg-[#D9381E]/10 text-[#D9381E] font-bold">
                            {tables.filter(t => t.status !== 'free').length} Ocupadas
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => { setActiveTab('domicilios'); }}
                        className={`py-3 px-5 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
                            activeTab === 'domicilios'
                                ? 'border-[#D9381E] text-[#D9381E] bg-white'
                                : 'border-transparent text-[#76746E] hover:text-[#161616]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[18px]">delivery_dining</span>
                        <span>Domicilios & Web</span>
                        <span className="px-1.5 py-0.2 text-[10px] bg-[#161616]/10 text-[#161616] font-bold">
                            {deliveryInvoices.length} Pedidos
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => { setActiveTab('mostrador'); }}
                        className={`py-3 px-5 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
                            activeTab === 'mostrador'
                                ? 'border-[#D9381E] text-[#D9381E] bg-white'
                                : 'border-transparent text-[#76746E] hover:text-[#161616]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[18px]">shopping_bag</span>
                        <span>Mostrador / Para Llevar</span>
                    </button>
                </div>

                {/* Contenido Principal con Layout Dinámico */}
                <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
                    {/* Panel Izquierdo: Selección (Mesas / Domicilios / Catálogo Mostrador) */}
                    <div className="lg:col-span-7 border-r border-[#E2DFD7] p-5 overflow-y-auto custom-scrollbar bg-white">
                        {loading && (
                            <div className="p-12 text-center text-xs font-mono uppercase text-[#76746E] tracking-wider flex items-center justify-center gap-2">
                                <div className="w-4 h-4 border-2 border-[#D9381E] border-t-transparent rounded-full animate-spin"></div>
                                Sincronizando comandas y mesas...
                            </div>
                        )}

                        {/* VISTA 1: MESAS EN SALÓN */}
                        {!loading && activeTab === 'mesas' && (
                            <div className="space-y-4">
                                <div className="flex justify-between items-center">
                                    <h4 className="font-serif text-sm font-bold text-[#161616]">
                                        Selecciona la Mesa a Liquidar
                                    </h4>
                                    <button
                                        type="button"
                                        onClick={fetchRestaurantData}
                                        className="text-[11px] font-mono text-[#76746E] hover:text-[#161616] flex items-center gap-1 cursor-pointer"
                                    >
                                        <span className="material-symbols-outlined text-[14px]">refresh</span>
                                        Actualizar Comandas
                                    </button>
                                </div>

                                {/* Grilla de Mesas */}
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                    {tables.map(table => {
                                        const isSelected = selectedTable?.id === table.id;
                                        const isFree = table.status === 'free';
                                        const hasActiveKds = kdsOrders.some((ord: any) =>
                                            (ord.table_id && ord.table_id === table.id) ||
                                            (ord.table_number && String(ord.table_number) === String(table.table_number))
                                        );

                                        return (
                                            <div
                                                key={table.id}
                                                onClick={() => handleSelectTable(table)}
                                                className={`p-3.5 border transition cursor-pointer flex flex-col justify-between h-28 relative ${
                                                    isSelected
                                                        ? 'bg-[#FAF8F5] border-[#161616] ring-2 ring-[#161616]'
                                                        : isFree
                                                            ? 'bg-white border-[#E2DFD7] hover:border-[#161616] opacity-75'
                                                            : 'bg-[#FDF2F0] border-[#F5C2BC] hover:border-[#D9381E]'
                                                }`}
                                            >
                                                <div className="flex justify-between items-start">
                                                    <span className="font-mono font-bold text-sm text-[#161616]">
                                                        {formatTableTitle(table.table_number)}
                                                    </span>
                                                    <span className={`w-2.5 h-2.5 rounded-full ${
                                                        isFree
                                                            ? 'bg-[#137333]'
                                                            : table.status === 'billing'
                                                                ? 'bg-[#1D5288]'
                                                                : 'bg-[#D9381E]'
                                                    }`} title={table.status} />
                                                </div>

                                                <div>
                                                    <p className="text-[10px] text-[#76746E] font-mono truncate">{table.zone || 'Salón'}</p>
                                                    <p className="text-[9px] text-[#76746E] font-mono mt-0.5">
                                                        {table.waiter_name ? `Mesero: ${table.waiter_name}` : 'Sin mesero'}
                                                    </p>
                                                </div>

                                                <div className="flex justify-between items-center pt-1 border-t border-[#E2DFD7]/60 text-[10px] font-mono">
                                                    <span className={isFree ? 'text-[#137333] font-bold' : 'text-[#D9381E] font-bold'}>
                                                        {isFree ? 'LIBRE' : hasActiveKds ? 'CON COMANDA' : 'OCUPADA'}
                                                    </span>
                                                    <span className="text-[#76746E]">👥 {table.capacity || 4}</span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* VISTA 2: DOMICILIOS & PEDIDOS WEB */}
                        {!loading && activeTab === 'domicilios' && (
                            <div className="space-y-4">
                                <h4 className="font-serif text-sm font-bold text-[#161616]">
                                    Pedidos a Domicilio Pendientes de Cobro
                                </h4>

                                {deliveryInvoices.length === 0 ? (
                                    <div className="p-12 text-center text-xs font-mono text-[#76746E]">
                                        No hay pedidos a domicilio pendientes en este momento.
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {deliveryInvoices.map(deliv => {
                                            const isSelected = selectedDelivery?.id === deliv.id;
                                            return (
                                                <div
                                                    key={deliv.id}
                                                    onClick={() => {
                                                        setSelectedDelivery(deliv);
                                                        setCustomerNameInput(deliv.customer_name);
                                                        setCustomerPhoneInput(deliv.customer_phone);
                                                        setCustomerDocInput(deliv.customer_document_number || '');
                                                    }}
                                                    className={`p-4 border transition cursor-pointer ${
                                                        isSelected
                                                            ? 'bg-[#FAF8F5] border-[#161616] ring-1 ring-[#161616]'
                                                            : 'bg-white border-[#E2DFD7] hover:border-[#161616]'
                                                    }`}
                                                >
                                                    <div className="flex justify-between items-start">
                                                        <div>
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-mono font-bold text-xs text-[#161616]">
                                                                    #{deliv.invoice_number}
                                                                </span>
                                                                <span className="px-2 py-0.5 text-[9px] font-mono font-bold bg-[#FEF7E0] text-[#B06000] border border-[#B06000]/20">
                                                                    DOMICILIO PENDIENTE
                                                                </span>
                                                            </div>
                                                            <h5 className="font-serif font-bold text-sm text-[#161616] mt-1">
                                                                {deliv.customer_name}
                                                            </h5>
                                                            <p className="text-xs text-[#76746E] font-mono mt-0.5">
                                                                📍 {deliv.delivery_address || 'Dirección no especificada'}
                                                            </p>
                                                        </div>

                                                        <div className="text-right">
                                                            <span className="font-mono font-bold text-sm text-[#D9381E] block">
                                                                {formatPrice(deliv.total_amount)}
                                                            </span>
                                                            {deliv.customer_phone && (
                                                                <a
                                                                    href={`https://api.whatsapp.com/send?phone=${deliv.customer_phone.replace(/\D/g, '')}`}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    onClick={e => e.stopPropagation()}
                                                                    className="mt-1 text-[11px] font-mono text-[#137333] hover:underline inline-flex items-center gap-1"
                                                                >
                                                                    <span className="material-symbols-outlined text-[13px]">chat</span>
                                                                    WhatsApp
                                                                </a>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* VISTA 3: MOSTRADOR / FAST POS */}
                        {!loading && activeTab === 'mostrador' && (
                            <div className="space-y-4">
                                <div className="flex items-center gap-2">
                                    <div className="flex items-center gap-2 bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-1.5 flex-1">
                                        <span className="material-symbols-outlined text-[16px] text-[#76746E]">search</span>
                                        <input
                                            type="text"
                                            value={searchDishQuery}
                                            onChange={e => setSearchDishQuery(e.target.value)}
                                            placeholder="Buscar plato o bebida..."
                                            className="bg-transparent text-xs text-[#161616] outline-none w-full font-mono"
                                        />
                                    </div>
                                </div>

                                {/* Categorías Rápidas */}
                                <div className="flex gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
                                    {categories.map(cat => (
                                        <button
                                            key={cat}
                                            type="button"
                                            onClick={() => setSelectedCategory(cat)}
                                            className={`px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider border whitespace-nowrap cursor-pointer transition ${
                                                selectedCategory === cat
                                                    ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                                                    : 'bg-[#FAF8F5] text-[#76746E] hover:text-[#161616] border-[#E2DFD7]'
                                            }`}
                                        >
                                            {cat}
                                        </button>
                                    ))}
                                </div>

                                {/* Cuadrícula de Platos */}
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[480px] overflow-y-auto pr-1 custom-scrollbar">
                                    {filteredDishes.map(prod => (
                                        <button
                                            key={prod.id}
                                            type="button"
                                            onClick={() => handleAddMostradorItem(prod)}
                                            className="p-3 bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] hover:border-[#161616] text-left transition flex flex-col justify-between h-24 shadow-2xs cursor-pointer"
                                        >
                                            <p className="font-serif font-bold text-xs text-[#161616] line-clamp-2 leading-tight">
                                                {prod.name}
                                            </p>
                                            <div className="flex justify-between items-center pt-1 border-t border-[#E2DFD7]/60 text-xs font-mono font-bold">
                                                <span className="text-[#D9381E]">{formatPrice(prod.price)}</span>
                                                <span className="text-[#161616] text-[16px] leading-none">+</span>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Panel Derecho: Comanda Detallada + Liquidación y Cobro */}
                    <div className="lg:col-span-5 p-5 bg-[#FAF8F5] flex flex-col justify-between overflow-y-auto custom-scrollbar">
                        <div className="space-y-4">
                            {/* Cabecera del Resumen */}
                            <div className="border-b border-[#E2DFD7] pb-3">
                                <div className="flex justify-between items-start">
                                    <div>
                                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D9381E] block">
                                            {activeTab === 'mesas' ? 'COMANDA DE SALÓN' : activeTab === 'domicilios' ? 'PEDIDO A DOMICILIO' : 'PEDIDO EN MOSTRADOR'}
                                        </span>
                                        <h4 className="font-serif font-bold text-lg text-[#161616]">
                                            {activeTab === 'mesas'
                                                ? (selectedTable ? `${formatTableTitle(selectedTable.table_number)} (${selectedTable.zone || 'Salón'})` : 'Selecciona una Mesa')
                                                : activeTab === 'domicilios'
                                                    ? (selectedDelivery ? selectedDelivery.customer_name : 'Selecciona un Domicilio')
                                                    : 'Venta Rápida Mostrador'}
                                        </h4>
                                    </div>

                                    {activeTab === 'mesas' && tableComandaItems.length > 0 && (
                                        <div className="flex gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => handleToggleAllItems(true)}
                                                className="px-2 py-1 text-[10px] font-mono border border-[#E2DFD7] bg-white hover:bg-[#FAF8F5] text-[#161616] cursor-pointer"
                                            >
                                                Todo
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleToggleAllItems(false)}
                                                className="px-2 py-1 text-[10px] font-mono border border-[#E2DFD7] bg-white hover:bg-[#FAF8F5] text-[#76746E] cursor-pointer"
                                            >
                                                Desmarcar
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Lista de Ítems / Platos */}
                            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1 custom-scrollbar">
                                {activeTab === 'mesas' && (
                                    tableComandaItems.length === 0 ? (
                                        <p className="text-xs text-[#76746E] font-mono py-8 text-center">
                                            {selectedTable ? 'Esta mesa no tiene comandas pendientes en cocina.' : 'Selecciona una mesa en el plano de la izquierda.'}
                                        </p>
                                    ) : (
                                        tableComandaItems.map(item => (
                                            <div
                                                key={item.id}
                                                onClick={() => handleToggleItemSelection(item.id)}
                                                className={`p-2.5 border transition cursor-pointer flex items-start gap-2.5 ${
                                                    item.selected ? 'bg-white border-[#161616]' : 'bg-[#FAF8F5] border-[#E2DFD7] opacity-60'
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={item.selected}
                                                    onChange={() => {}}
                                                    className="mt-0.5 accent-[#D9381E] cursor-pointer"
                                                />
                                                <div className="flex-1 text-xs">
                                                    <div className="flex justify-between items-start font-mono">
                                                        <span className="font-bold text-[#161616]">
                                                            {item.quantity}x {item.name}
                                                        </span>
                                                        <span className="font-bold text-[#161616]">
                                                            {formatPrice(item.price * item.quantity)}
                                                        </span>
                                                    </div>
                                                    {item.notes && (
                                                        <p className="text-[10px] text-[#D9381E] font-mono mt-0.5">Nota: {item.notes}</p>
                                                    )}
                                                </div>
                                            </div>
                                        ))
                                    )
                                )}

                                {activeTab === 'mostrador' && (
                                    mostradorCart.length === 0 ? (
                                        <p className="text-xs text-[#76746E] font-mono py-8 text-center">
                                            Haz clic en los platos de la izquierda para agregarlos al pedido.
                                        </p>
                                    ) : (
                                        mostradorCart.map((it, idx) => (
                                            <div key={idx} className="p-2.5 bg-white border border-[#E2DFD7] flex justify-between items-center text-xs font-mono">
                                                <div>
                                                    <p className="font-bold text-[#161616]">{it.product.name}</p>
                                                    <p className="text-[10px] text-[#76746E]">{formatPrice(it.product.price)} c/u</p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setMostradorCart(prev => prev.map((p, i) => i === idx ? { ...p, quantity: Math.max(1, p.quantity - 1) } : p))}
                                                        className="w-5 h-5 bg-[#FAF8F5] border border-[#E2DFD7] flex items-center justify-center font-bold cursor-pointer"
                                                    >
                                                        -
                                                    </button>
                                                    <span className="font-bold">{it.quantity}</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setMostradorCart(prev => prev.map((p, i) => i === idx ? { ...p, quantity: p.quantity + 1 } : p))}
                                                        className="w-5 h-5 bg-[#FAF8F5] border border-[#E2DFD7] flex items-center justify-center font-bold cursor-pointer"
                                                    >
                                                        +
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setMostradorCart(prev => prev.filter((_, i) => i !== idx))}
                                                        className="text-[#C5221F] ml-1 cursor-pointer"
                                                    >
                                                        <span className="material-symbols-outlined text-[16px]">delete</span>
                                                    </button>
                                                </div>
                                            </div>
                                        ))
                                    )
                                )}
                            </div>

                            {/* Impuestos y Propinas (Ley 1935) */}
                            <div className="bg-white p-3.5 border border-[#E2DFD7] space-y-2 text-xs">
                                <div className="flex justify-between items-center font-mono">
                                    <span className="text-[#76746E]">Subtotal Consumo:</span>
                                    <span className="font-bold text-[#161616]">{formatPrice(subtotal)}</span>
                                </div>

                                <div className="flex justify-between items-center font-mono">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-[#76746E]">Impuesto:</span>
                                        <select
                                            value={taxMode}
                                            onChange={e => setTaxMode(e.target.value as any)}
                                            className="bg-[#FAF8F5] border border-[#E2DFD7] px-1.5 py-0.5 text-[10px] font-mono outline-none cursor-pointer"
                                        >
                                            <option value="impoconsumo_8">Impoconsumo (8%)</option>
                                            <option value="iva_19">IVA (19%)</option>
                                            <option value="exento">Exento (0%)</option>
                                        </select>
                                    </div>
                                    <span className="font-bold text-[#161616]">{formatPrice(taxAmount)}</span>
                                </div>

                                <div className="flex justify-between items-center font-mono border-t border-[#E2DFD7] pt-1.5">
                                    <label className="flex items-center gap-1.5 text-[#161616] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={includeTip}
                                            onChange={e => setIncludeTip(e.target.checked)}
                                            className="accent-[#D9381E] cursor-pointer"
                                        />
                                        <span>Propina Sugerida:</span>
                                        <input
                                            type="number"
                                            step="any"
                                            min="0"
                                            max="30"
                                            value={tipPercentage}
                                            onChange={e => setTipPercentage(parseFloat(e.target.value) || 0)}
                                            className="w-10 bg-[#FAF8F5] border border-[#E2DFD7] text-center font-bold px-1 py-0.5 text-xs outline-none"
                                        />
                                        <span>%</span>
                                    </label>
                                    <span className="font-bold text-[#D9381E]">{formatPrice(tipAmount)}</span>
                                </div>

                                {employees.length > 0 && (
                                    <div className="flex justify-between items-center font-mono border-t border-[#E2DFD7] pt-1.5 text-[11px]">
                                        <span className="text-[#76746E]">Mesero Atribuidor:</span>
                                        <select
                                            value={selectedWaiterId}
                                            onChange={e => setSelectedWaiterId(e.target.value)}
                                            className="bg-[#FAF8F5] border border-[#E2DFD7] px-2 py-0.5 text-[11px] font-mono outline-none cursor-pointer"
                                        >
                                            <option value="">Sin mesero asignado</option>
                                            {employees.map(emp => (
                                                <option key={emp.id} value={emp.id}>{emp.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div className="flex justify-between items-center text-sm font-mono font-bold border-t-2 border-[#161616] pt-2">
                                    <span>TOTAL A COBRAR:</span>
                                    <span className="text-base text-[#D9381E]">{formatPrice(totalToPay)}</span>
                                </div>
                            </div>

                            {/* Método de Pago */}
                            <div className="space-y-1.5 text-xs font-mono">
                                <label className="text-[10px] font-bold text-[#76746E] uppercase tracking-wider block">
                                    Método de Pago
                                </label>
                                <div className="grid grid-cols-2 gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => setPaymentMethod('efectivo')}
                                        className={`p-2 border text-left font-bold cursor-pointer transition ${
                                            paymentMethod === 'efectivo'
                                                ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                                                : 'bg-white text-[#161616] border-[#E2DFD7]'
                                        }`}
                                    >
                                        💵 Efectivo
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPaymentMethod('tarjeta_debito')}
                                        className={`p-2 border text-left font-bold cursor-pointer transition ${
                                            paymentMethod === 'tarjeta_debito'
                                                ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                                                : 'bg-white text-[#161616] border-[#E2DFD7]'
                                        }`}
                                    >
                                        💳 Datáfono / Tarjeta
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPaymentMethod('transferencia')}
                                        className={`p-2 border text-left font-bold cursor-pointer transition ${
                                            paymentMethod === 'transferencia'
                                                ? 'bg-[#161616] text-[#F6F4EE] border-[#161616]'
                                                : 'bg-white text-[#161616] border-[#E2DFD7]'
                                        }`}
                                    >
                                        🏦 Transferencia QR
                                    </button>
                                </div>

                                {paymentMethod === 'efectivo' && (
                                    <div className="flex items-center gap-2 pt-1">
                                        <div className="flex-1">
                                            <label className="text-[9px] text-[#76746E] uppercase">Recibido en Efectivo</label>
                                            <input
                                                type="number"
                                                step="any"
                                                value={cashReceived}
                                                onChange={e => setCashReceived(e.target.value)}
                                                placeholder="$ 0"
                                                className="w-full bg-white border border-[#E2DFD7] p-1.5 text-xs font-mono font-bold outline-none"
                                            />
                                        </div>
                                        <div className="flex-1 text-right">
                                            <label className="text-[9px] text-[#76746E] uppercase">Cambio a Devolver</label>
                                            <p className="text-xs font-mono font-bold text-[#137333] pt-1">
                                                {formatPrice(cashChange)}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Botón de Acción Principal de Cobro */}
                        <div className="pt-4 border-t border-[#E2DFD7]">
                            <button
                                type="button"
                                data-tour="btn-rest-pos-cobrar"
                                disabled={submitting || (activeSelectedItems.length === 0 && !selectedDelivery)}
                                onClick={handleProcessPayment}
                                className="w-full py-3.5 bg-[#D9381E] hover:bg-[#B82E17] text-white font-mono font-bold text-xs uppercase tracking-wider transition cursor-pointer shadow-md disabled:opacity-50 flex items-center justify-center gap-2 border-0"
                            >
                                {submitting && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
                                <span className="material-symbols-outlined text-[18px]">receipt_long</span>
                                <span>
                                    {submitting
                                        ? 'Emitiendo Factura...'
                                        : activeTab === 'mesas'
                                            ? `COBRAR MESA Y LIBERAR (${formatPrice(totalToPay)})`
                                            : activeTab === 'domicilios'
                                                ? `COBRAR DOMICILIO (${formatPrice(totalToPay)})`
                                                : `COBRAR EN CAJA (${formatPrice(totalToPay)})`}
                                </span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};
