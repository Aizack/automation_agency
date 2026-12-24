import React, { useState } from 'react';
import type { Product } from '../types/inventory.types';

export const PromoDiscountRow: React.FC<{
  prod: Product;
  formatPrice: (v: string) => string;
  onSave: (prod: Product, val: number) => void;
  category?: string;
}> = ({ prod, formatPrice, onSave, category = 'optica' }) => {
  const [pct, setPct] = useState(prod.promo_discount ? parseFloat(prod.promo_discount) : 0);
  const priceNum = parseFloat(prod.price);
  const promoPrice = priceNum * (1 - pct / 100);

  return (
    <tr className="hover:bg-surface-container/30 transition-colors">
      <td className="p-4">
        <p className="font-semibold text-on-surface text-sm">{prod.name}</p>
        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-on-surface-variant">
          {prod.sku && <span className="font-mono bg-surface-container px-1 py-0.5 rounded">SKU: {prod.sku}</span>}
          {category === 'optica' && prod.brand && <span>• Marca: {prod.brand}</span>}
          {category === 'optica' && prod.color && <span>• Color: {prod.color}</span>}
        </div>
      </td>
      <td className="p-4 font-semibold text-on-surface">{formatPrice(prod.price)}</td>
      <td className="p-4">
        <div className="flex items-center gap-1.5 max-w-[120px]">
          <input
            type="number"
            step="any"
            min={0}
            max={100}
            value={pct}
            onChange={(e) => setPct(Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)))}
            className="bg-surface-container border border-outline/20 rounded-lg p-1.5 w-16 text-center text-xs font-semibold text-on-surface focus:border-primary outline-none"
          />
          <span className="text-xs text-on-surface-variant">%</span>
        </div>
      </td>
      <td className="p-4">
        <div className="flex flex-col">
          <span className="font-bold text-primary text-sm">{formatPrice(promoPrice.toString())}</span>
          {pct > 0 && (
            <span className="text-[10px] text-green-400 font-medium">
              Ahorras: {formatPrice((priceNum - promoPrice).toString())}
            </span>
          )}
        </div>
      </td>
      <td className="p-4 text-right">
        <button
          type="button"
          onClick={() => onSave(prod, pct)}
          disabled={parseFloat(prod.promo_discount || '0') === pct}
          className="bg-primary disabled:bg-surface-container-high/65 disabled:text-on-surface-variant/40 hover:opacity-90 text-on-primary text-[11px] font-bold py-1.5 px-3.5 rounded-lg flex items-center gap-1 transition cursor-pointer ml-auto border-0"
        >
          <span className="material-symbols-outlined text-[14px]">save</span>
          {parseFloat(prod.promo_discount || '0') === pct ? 'Guardado' : 'Guardar'}
        </button>
      </td>
    </tr>
  );
};
