import React, { useState, useCallback } from 'react';
import type { Product } from '../Inventario/types/inventory.types';
import { UniversalStockSearchWidget } from '../Inventario/widgets/UniversalStockSearchWidget';
import { TodayDeliveriesWidget } from '../Domicilios/widgets/TodayDeliveriesWidget';
import { QuickCarteraWidget } from './widgets/QuickCarteraWidget';
import { QuickPosCheckoutWidget } from './widgets/QuickPosCheckoutWidget';
import type { CockpitCartItem } from './widgets/QuickPosCheckoutWidget';
import { OpticaCockpit } from './verticals/OpticaCockpit';

export interface CockpitModuleProps {
  clientId: string;
  clientProfile?: any;
  onNavigateTab?: (tab: string) => void;
}

const isRestaurantOrRetail = (category?: string) => {
  if (!category) return false;
  const c = category.toLowerCase().trim();
  return (
    c.includes('restauran') ||
    c.includes('gastro') ||
    c.includes('bar') ||
    c.includes('cafeteria') ||
    c.includes('comercio') ||
    c.includes('retail')
  );
};

/**
 * * linkCockpit — Módulo Todo-en-Uno ("Cockpit Mostrador 360°")
 * -------------------------------------------------------------
 * Enruta por vertical (Aislamiento estricto):
 *  - Óptica (default): OpticaCockpit (Turno + KPIs + Buscador Pacientes + Ficha/Rx/HC Imprimible + Arqueo Caja + Cartera + Domicilios)
 *  - Restaurante / Retail: POS Express + Buscador Stock + Cartera + Domicilios
 */
export const LinkCockpit: React.FC<CockpitModuleProps> = ({
  clientId,
  clientProfile,
  onNavigateTab,
}) => {
  const [cart, setCart] = useState<CockpitCartItem[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);

  const handleAddProductToCart = useCallback((product: Product) => {
    const unitPrice = parseFloat(String(product.price || '0')) || 0;
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1, unitPrice }];
    });
  }, []);

  const handleUpdateQty = useCallback((productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) =>
          i.product.id === productId ? { ...i, quantity: i.quantity + delta } : i
        )
        .filter((i) => i.quantity > 0)
    );
  }, []);

  const handleRemoveItem = useCallback((productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  }, []);

  const handleClearCart = useCallback(() => setCart([]), []);

  const triggerGlobalRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  // Aislamiento por vertical: Óptica usa su Cockpit dedicado
  if (!isRestaurantOrRetail(clientProfile?.category)) {
    return (
      <OpticaCockpit
        clientId={clientId}
        clientProfile={clientProfile}
        onNavigateTab={onNavigateTab}
      />
    );
  }

  return (
    <div className="space-y-5 text-[#161616] font-sans antialiased">
      {/* Cabecera Cockpit 360° */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E2DFD7] pb-4">
        <div>
          <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-mono block mb-1">
            MÓDULO TODO-EN-UNO • MOSTRADOR 360°
          </span>
          <h2 className="font-serif text-3xl font-normal text-[#161616] tracking-tight leading-none">
            Centro Operativo Unificado
          </h2>
          <p className="text-xs text-[#76746E] mt-1.5">
            Vende, busca stock, cobra abonos de cartera y despacha domicilios desde una sola pantalla sin cambiar de pestaña.
          </p>
        </div>

        <button
          type="button"
          data-tour="cockpit-refresh-btn"
          onClick={triggerGlobalRefresh}
          className="bg-white hover:bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] text-[11px] font-mono font-bold py-2 px-3.5 flex items-center gap-1.5 transition cursor-pointer uppercase tracking-wider rounded-none shrink-0 shadow-xs h-9"
        >
          <span className="material-symbols-outlined text-[16px] text-[#D9381E]">refresh</span>
          Sincronizar Todo
        </button>
      </div>

      {/* Layout 360° de 2 columnas (7/12 Operación Venta + Stock | 5/12 Cartera + Domicilios) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Columna Izquierda / Centro: Venta Express + Buscador de Stock */}
        <div className="lg:col-span-7 space-y-5">
          <QuickPosCheckoutWidget
            clientId={clientId}
            clientProfile={clientProfile}
            cart={cart}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveItem}
            onClearCart={handleClearCart}
            onSaleCompleted={triggerGlobalRefresh}
            onOpenFullBilling={onNavigateTab ? () => onNavigateTab('facturacion') : undefined}
          />

          <UniversalStockSearchWidget
            key={`stock-${refreshTick}`}
            clientId={clientId}
            onSelectProduct={handleAddProductToCart}
            onOpenFullModule={onNavigateTab ? () => onNavigateTab('inventario') : undefined}
          />
        </div>

        {/* Columna Derecha: Cartera Rápida + Domicilios del Día */}
        <div className="lg:col-span-5 space-y-5">
          <QuickCarteraWidget
            key={`cartera-${refreshTick}`}
            clientId={clientId}
            limit={6}
            onPaymentCompleted={triggerGlobalRefresh}
            onOpenFullModule={onNavigateTab ? () => onNavigateTab('cartera') : undefined}
          />

          <TodayDeliveriesWidget
            key={`domicilios-${refreshTick}`}
            clientId={clientId}
            limit={6}
            onOpenFullModule={onNavigateTab ? () => onNavigateTab('domicilios') : undefined}
          />
        </div>
      </div>
    </div>
  );
};
