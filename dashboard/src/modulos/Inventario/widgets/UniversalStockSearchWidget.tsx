import React, { useEffect, useMemo, useState } from 'react';
import type { Product } from '../types/inventory.types';
import { fetchInventoryProductsApi } from '../functions/inventoryApi';
import { formatInventoryPrice } from '../functions/inventoryHelpers';

export interface UniversalStockSearchWidgetProps {
  clientId: string;
  onSelectProduct?: (product: Product) => void;
  onOpenFullModule?: () => void;
}

/**
 * Widget buscador universal de stock/SKU reutilizable para el Módulo Todo-en-Uno (Cockpit).
 */
export const UniversalStockSearchWidget: React.FC<UniversalStockSearchWidgetProps> = ({
  clientId,
  onSelectProduct,
  onOpenFullModule,
}) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetchInventoryProductsApi(clientId)
      .then((list) => {
        if (mounted) setProducts(list);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [clientId]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products.slice(0, 8);
    return products
      .filter(
        (p) =>
          (p.name || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [products, query]);

  return (
    <div className="bg-white border border-[#E2DFD7] p-4 space-y-3 shadow-xs">
      <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
        <div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D9381E] block">
            CATÁLOGO & STOCK
          </span>
          <h4 className="font-serif text-base font-bold text-[#161616]">Buscador Rápido de Inventario</h4>
        </div>
        {onOpenFullModule && (
          <button
            type="button"
            onClick={onOpenFullModule}
            className="px-2 py-1 text-[10px] font-mono font-bold uppercase bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] hover:border-[#161616] cursor-pointer"
          >
            Ir a Inventario →
          </button>
        )}
      </div>

      <input
        type="text"
        data-tour="cockpit-search-input"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar por nombre, SKU, marca o escanear código..."
        className="w-full bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-2 text-xs font-mono text-[#161616] outline-none focus:border-[#161616]"
      />

      {loading ? (
        <p className="text-xs font-mono text-[#76746E] py-3 text-center">Cargando catálogo...</p>
      ) : results.length === 0 ? (
        <p className="text-xs font-mono text-[#76746E] py-3 text-center">Sin coincidencias.</p>
      ) : (
        <div className="divide-y divide-[#E2DFD7] max-h-64 overflow-y-auto">
          {results.map((p) => (
            <div
              key={p.id}
              onClick={() => onSelectProduct?.(p)}
              className="py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#FAF8F5] px-1 cursor-pointer transition-colors"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-[#161616] truncate">{p.name}</p>
                <p className="text-[10px] font-mono text-[#76746E]">
                  SKU: {p.sku || 'N/A'} {p.brand ? `• ${p.brand}` : ''}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono font-bold text-[#161616]">{formatInventoryPrice(p.price)}</p>
                <span
                  className={`text-[10px] font-mono font-bold ${
                    (p.stock || 0) <= (p.min_stock ?? 1) ? 'text-[#D9381E]' : 'text-[#137333]'
                  }`}
                >
                  Stock: {p.stock ?? 0}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
