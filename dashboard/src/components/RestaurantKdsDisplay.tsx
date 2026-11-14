import React, { useState, useEffect } from 'react';

interface KdsItem {
    name: string;
    quantity: number;
    notes?: string;
    removals?: string[];
    additions?: string[];
}

interface KdsOrder {
    id: string;
    order_number: string;
    station: 'kitchen' | 'bar';
    status: 'pending' | 'in_preparation' | 'ready';
    items: KdsItem[];
    notes?: string;
    table_number?: string;
    order_type?: 'mesa' | 'domicilio' | 'para_llevar';
    customer_name?: string;
    zone?: string;
    waiter_name?: string;
    created_at: string;
    prep_start_time?: string;
}

interface RestaurantKdsDisplayProps {
    clientId: string;
}

export const RestaurantKdsDisplay: React.FC<RestaurantKdsDisplayProps> = ({ clientId }) => {
    const [orders, setOrders] = useState<KdsOrder[]>([]);
    const [stationFilter, setStationFilter] = useState<'all' | 'kitchen' | 'bar'>('all');
    const [loading, setLoading] = useState(false);
    const [recipeModalProduct, setRecipeModalProduct] = useState<{ name: string; items: any[]; instructions: string } | null>(null);
    const [currentTime, setCurrentTime] = useState<Date>(new Date());

    const token = localStorage.getItem('auth_token');

    const handleViewRecipe = async (productId?: string, productName?: string) => {
        if (!productId) {
            setRecipeModalProduct({
                name: productName || 'Plato del Menú',
                items: [],
                instructions: 'Paso 1: Sazonar con sal marina y pimienta al gusto.\nPaso 2: Cocinar a fuego medio durante 8 minutos.\nPaso 3: Servir en plato térmico con guarnición fresca.'
            });
            return;
        }

        try {
            const res = await fetch(`/api/clients/${clientId}/restaurant/recipes/${productId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                const recipeItems = data.recipe_items || [];
                const instructions = recipeItems[0]?.preparation_instructions || 'Pasos estándar de preparación según recetario del Chef.';
                setRecipeModalProduct({
                    name: productName || 'Ficha Técnica del Plato',
                    items: recipeItems,
                    instructions
                });
            }
        } catch (e) {
            setRecipeModalProduct({
                name: productName || 'Plato',
                items: [],
                instructions: 'Instructivo estándar de cocina.'
            });
        }
    };

    const fetchOrders = async () => {
        try {
            setLoading(true);
            const url = stationFilter === 'all'
                ? `/api/clients/${clientId}/restaurant/kds`
                : `/api/clients/${clientId}/restaurant/kds?station=${stationFilter}`;
            
            const res = await fetch(url, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                // Parse items JSON if string
                const parsedOrders = (data.orders || []).map((ord: any) => ({
                    ...ord,
                    items: typeof ord.items === 'string' ? JSON.parse(ord.items) : ord.items
                }));
                setOrders(parsedOrders);
            }
        } catch (err) {
            console.error("Error fetching KDS orders:", err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchOrders();
        const interval = setInterval(fetchOrders, 10000); // Polling cada 10 segundos
        const timerInterval = setInterval(() => setCurrentTime(new Date()), 1000);
        return () => {
            clearInterval(interval);
            clearInterval(timerInterval);
        };
    }, [stationFilter]);

    const handleUpdateStatus = async (orderId: string, newStatus: string) => {
        try {
            const res = await fetch(`/api/clients/${clientId}/restaurant/kds/${orderId}/status`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ status: newStatus })
            });
            const data = await res.json();
            if (data.success) {
                fetchOrders();
            }
        } catch (err) {
            console.error("Error updating order status:", err);
        }
    };

    const parseUtcDate = (dateStr: string) => {
        if (!dateStr) return new Date();
        if (!dateStr.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(dateStr)) {
            return new Date(dateStr.replace(' ', 'T') + 'Z');
        }
        return new Date(dateStr);
    };

    // Semáforo de Tiempo
    const getTimerColor = (createdAt: string) => {
        const orderDate = parseUtcDate(createdAt);
        const elapsedMins = Math.max(0, (currentTime.getTime() - orderDate.getTime()) / (1000 * 60));
        if (elapsedMins < 8) return {
            cardBg: 'bg-white border-[#2D5A27]',
            badgeBg: 'bg-[#EAF2ED] text-[#2D5A27] border-[#2D5A27]/30',
            label: '🟢 En tiempo'
        };
        if (elapsedMins < 15) return {
            cardBg: 'bg-white border-[#B06000]',
            badgeBg: 'bg-[#FEF7E0] text-[#B06000] border-[#B06000]/30',
            label: '🟡 Atención'
        };
        return {
            cardBg: 'bg-[#FDF2F0] border-[#D9381E] ring-1 ring-[#D9381E]',
            badgeBg: 'bg-[#FCE8E6] text-[#D9381E] border-[#D9381E]/30',
            label: '🔴 Demorado'
        };
    };

    const getElapsedMinutes = (createdAt: string) => {
        const orderDate = parseUtcDate(createdAt);
        const diffMs = Math.max(0, currentTime.getTime() - orderDate.getTime());
        const mins = Math.floor(diffMs / 60000);
        const secs = Math.floor((diffMs % 60000) / 1000);
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    };

    return (
        <div className="space-y-6">
            {/* Encabezado Editorial Wabi-Sabi */}
            <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FAF8F5] p-5 rounded-2xl border border-[#E5E0D8] shadow-sm">
                <div className="flex items-center gap-3.5">
                    <div className="p-3 bg-[#FDF2F0] rounded-xl border border-[#F5C2BC] text-[#D9381E]">
                        <span className="material-symbols-outlined text-[26px]">restaurant_menu</span>
                    </div>
                    <div>
                        <h2 className="text-xl font-serif font-bold text-[#1C1B1A] flex items-center gap-2">
                            Pantalla KDS (Cocina & Barra)
                            <span className="bg-[#FDF2F0] text-[#D9381E] text-xs font-bold px-2.5 py-0.5 rounded-full border border-[#F5C2BC]">
                                {orders.length} comandas activas
                            </span>
                        </h2>
                        <p className="text-xs text-[#5E5A54]">Monitoreo de tiempos de preparación y estandarización de recetas SOP</p>
                    </div>
                </div>

                {/* Filtro de Estación & Actualización Wabi-Sabi */}
                <div className="flex items-center gap-2">
                    <div className="bg-[#F5F2EB] border border-[#DCD6CD] rounded-xl p-1 flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => setStationFilter('all')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${stationFilter === 'all' ? 'bg-[#D9381E] text-white shadow-sm' : 'text-[#5E5A54] hover:text-[#1C1B1A]'}`}
                        >
                            Todas
                        </button>
                        <button
                            type="button"
                            onClick={() => setStationFilter('kitchen')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 ${stationFilter === 'kitchen' ? 'bg-[#D9381E] text-white shadow-sm' : 'text-[#5E5A54] hover:text-[#1C1B1A]'}`}
                        >
                            <span>👨‍🍳</span> Cocina
                        </button>
                        <button
                            type="button"
                            onClick={() => setStationFilter('bar')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 ${stationFilter === 'bar' ? 'bg-[#D9381E] text-white shadow-sm' : 'text-[#5E5A54] hover:text-[#1C1B1A]'}`}
                        >
                            <span>🍹</span> Barra
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={fetchOrders}
                        className="p-2.5 bg-[#FAF8F5] border border-[#E5E0D8] hover:border-[#D9381E] text-[#1C1B1A] rounded-xl transition cursor-pointer flex items-center justify-center shadow-sm"
                        title="Refrescar Comandas"
                    >
                        <span className={`material-symbols-outlined text-[20px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
                    </button>
                </div>
            </div>

            {/* Grid de Comandas KDS */}
            {orders.length === 0 ? (
                <div className="text-center py-16 bg-surface-container/20 border border-dashed border-outline/20 rounded-3xl space-y-3">
                    <span className="material-symbols-outlined text-[48px] text-on-surface-variant/40">soup_kitchen</span>
                    <p className="text-on-surface-variant text-sm font-medium">No hay comandas pendientes en esta estación.</p>
                    <p className="text-xs text-on-surface-variant/60">Los nuevos pedidos enviados por los meseros o el QR aparecerán aquí en tiempo real.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {orders.map((ord) => {
                        const timer = getTimerColor(ord.created_at);
                        const elapsed = getElapsedMinutes(ord.created_at);
                        return (
                            <div
                                key={ord.id}
                                className={`p-4 space-y-4 flex flex-col justify-between transition-all shadow-md rounded-none border-2 ${timer.cardBg}`}
                            >
                                <div className="space-y-3">
                                    {/* Cabecera Tarjeta con Distinción de Tipo de Pedido */}
                                    <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-3">
                                        <div>
                                            <div className="flex items-center gap-1.5 mb-1">
                                                <span className="text-xs font-mono font-black text-[#D9381E] uppercase tracking-wider">
                                                    #{ord.order_number}
                                                </span>
                                                {ord.order_type === 'domicilio' || (!ord.table_number && ord.customer_name) ? (
                                                    <span className="bg-[#E8F4F8] text-[#006699] border border-[#006699]/30 text-[9px] font-mono font-bold px-2 py-0.5 rounded-none flex items-center gap-1">
                                                        🛵 DOMICILIO
                                                    </span>
                                                ) : ord.order_type === 'para_llevar' || !ord.table_number ? (
                                                    <span className="bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] text-[9px] font-mono font-bold px-2 py-0.5 rounded-none flex items-center gap-1">
                                                        🛍️ PARA LLEVAR
                                                    </span>
                                                ) : (
                                                    <span className="bg-[#E6F4EA] text-[#137333] border border-[#137333]/30 text-[9px] font-mono font-bold px-2 py-0.5 rounded-none flex items-center gap-1">
                                                        🪑 MESA {ord.table_number || 'SALÓN'}
                                                    </span>
                                                )}
                                            </div>

                                            <h3 className="text-base font-serif font-bold text-[#161616] flex items-center gap-1.5">
                                                <span>{ord.station === 'bar' ? '🍹' : '🍽️'}</span>
                                                {ord.table_number
                                                    ? `Mesa ${ord.table_number} (${ord.zone || 'Salón'})`
                                                    : (ord.customer_name ? `Cliente: ${ord.customer_name}` : 'Pedido Directo')}
                                            </h3>
                                        </div>

                                        {/* Temporizador */}
                                        <div className="text-right">
                                            <span className="font-mono text-base font-bold text-[#161616] block">
                                                ⏱️ {elapsed}
                                            </span>
                                            <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 border ${timer.badgeBg}`}>
                                                {timer.label}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Mesero Asignado */}
                                    {ord.waiter_name && (
                                        <div className="text-xs text-[#76746E] flex items-center gap-1 font-mono">
                                            <span className="material-symbols-outlined text-[14px]">person</span>
                                            Mesero: <strong className="text-[#161616]">{ord.waiter_name}</strong>
                                        </div>
                                    )}

                                    {/* Lista de Ítems / Platos */}
                                    <div className="space-y-2 my-2">
                                        {ord.items && ord.items.map((item, idx) => (
                                            <div key={idx} className="bg-[#FAF8F5] border border-[#E2DFD7] p-2.5 rounded-none text-xs space-y-1">
                                                <div className="flex items-center justify-between font-bold text-[#161616]">
                                                    <span className="font-serif text-sm">{item.name}</span>
                                                    <div className="flex items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleViewRecipe(undefined, item.name)}
                                                            className="text-[10px] font-mono bg-white hover:bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] px-1.5 py-0.5 rounded-none transition font-bold cursor-pointer"
                                                            title="Ver Receta e Instructivo SOP"
                                                        >
                                                            📖 SOP
                                                        </button>
                                                        <span className="bg-[#161616] text-[#F6F4EE] px-2 py-0.5 rounded-none font-mono font-bold text-xs">
                                                            x{item.quantity}
                                                        </span>
                                                    </div>
                                                </div>

                                                {/* Remociones (Notas en rojo) */}
                                                {item.removals && item.removals.length > 0 && (
                                                    <div className="text-[11px] text-[#C5221F] font-mono font-semibold flex items-start gap-1">
                                                        <span>🚫</span> Sin: {item.removals.join(', ')}
                                                    </div>
                                                )}

                                                {/* Adicionales (Notas en verde) */}
                                                {item.additions && item.additions.length > 0 && (
                                                    <div className="text-[11px] text-[#137333] font-mono font-semibold flex items-start gap-1">
                                                        <span>➕</span> Con: {item.additions.join(', ')}
                                                    </div>
                                                )}

                                                {/* Notas especiales del cliente */}
                                                {item.notes && (
                                                    <div className="text-[11px] text-[#B06000] font-mono italic">
                                                        📝 "{item.notes}"
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>

                                    {/* Notas generales de la comanda */}
                                    {ord.notes && (
                                        <div className="bg-[#FEF7E0] border border-[#B06000]/30 p-2.5 rounded-none text-xs text-[#B06000] font-mono">
                                            💡 Nota: {ord.notes}
                                        </div>
                                    )}
                                </div>

                                {/* Acciones KDS */}
                                <div className="pt-3 border-t border-[#E2DFD7] space-y-2">
                                    {ord.status === 'pending' && (
                                        <button
                                            type="button"
                                            onClick={() => handleUpdateStatus(ord.id, 'in_preparation')}
                                            className="w-full py-2.5 bg-[#B06000] hover:bg-[#8e4d00] text-white font-mono font-bold text-xs rounded-none transition cursor-pointer flex items-center justify-center gap-1.5 uppercase shadow-xs border-0"
                                        >
                                            <span className="material-symbols-outlined text-[16px]">skillet</span>
                                            Iniciar Preparación
                                        </button>
                                    )}

                                    {ord.status === 'in_preparation' && (
                                        <button
                                            type="button"
                                            onClick={() => handleUpdateStatus(ord.id, 'ready')}
                                            className="w-full py-2.5 bg-[#137333] hover:bg-[#0e5c27] text-white font-mono font-bold text-xs rounded-none transition cursor-pointer flex items-center justify-center gap-1.5 uppercase shadow-xs border-0"
                                        >
                                            <span className="material-symbols-outlined text-[16px]">check_circle</span>
                                            Marcar Listo para Servir
                                        </button>
                                    )}

                                    {ord.status === 'ready' && (
                                        <div className="bg-[#E6F4EA] border border-[#137333]/40 p-2.5 rounded-none text-center text-xs font-mono font-bold text-[#137333] flex flex-col items-center justify-center gap-2">
                                            <div className="flex items-center gap-1">
                                                <span className="material-symbols-outlined text-[18px]">notifications_active</span>
                                                ¡Listo! Esperando Recogida por Mesero
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleUpdateStatus(ord.id, 'delivered')}
                                                className="w-full py-2 bg-[#161616] hover:bg-[#2b2b2b] text-[#F6F4EE] rounded-none font-mono font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5 border-0 shadow-xs uppercase tracking-wider"
                                            >
                                                <span className="material-symbols-outlined text-[16px]">done_all</span>
                                                Marcar Entregado a Mesa (Archivar)
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Modal de Ficha Técnica / Receta Secreta SOP */}
            {recipeModalProduct && (
                <div className="fixed inset-0 z-[9999] backdrop-blur-sm bg-black/80 flex items-center justify-center p-4">
                    <div className="bg-surface-container border border-outline/20 w-full max-w-lg rounded-3xl p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar">
                        <div className="flex items-center justify-between border-b border-outline/10 pb-3">
                            <h3 className="font-extrabold text-on-surface text-base flex items-center gap-2">
                                <span>📖</span> Ficha Técnica & Receta SOP: {recipeModalProduct.name}
                            </h3>
                            <button type="button" onClick={() => setRecipeModalProduct(null)} className="text-on-surface-variant hover:text-on-surface">
                                <span className="material-symbols-outlined">close</span>
                            </button>
                        </div>

                        {/* Insumos Configurados en BOM */}
                        {recipeModalProduct.items && recipeModalProduct.items.length > 0 && (
                            <div className="space-y-1.5">
                                <h4 className="text-xs font-bold text-primary uppercase">Materia Prima & Cantidades (BOM):</h4>
                                <div className="bg-surface/50 border border-outline/10 p-3 rounded-2xl space-y-1 text-xs">
                                    {recipeModalProduct.items.map((item, idx) => (
                                        <div key={idx} className="flex items-center justify-between text-on-surface">
                                            <span>• {item.raw_product_name || 'Insumo'}</span>
                                            <span className="font-mono font-bold">{item.quantity_required} {item.unit_of_measure}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Procedimiento Paso a Paso */}
                        <div className="space-y-1.5">
                            <h4 className="text-xs font-bold text-amber-400 uppercase">Procedimiento Estándar de Preparación:</h4>
                            <div className="bg-surface/50 border border-outline/10 p-4 rounded-2xl text-xs text-on-surface whitespace-pre-line leading-relaxed font-medium">
                                {recipeModalProduct.instructions}
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => setRecipeModalProduct(null)}
                            className="w-full py-2.5 bg-primary text-on-primary font-bold text-xs rounded-xl hover:opacity-90 transition cursor-pointer"
                        >
                            Entendido / Cerrar Recetario
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};
