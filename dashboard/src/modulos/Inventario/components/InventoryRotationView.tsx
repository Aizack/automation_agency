import React, { useEffect, useState } from 'react';
import { authFetch as fetch } from '../../../utils/api';

export interface RotationItem {
  product_id: string;
  product_name: string;
  current_stock: number;
  units_sold: number;
  rotation_rate: number;
  rotation_label: string;
  days_of_stock: number;
  recommendation: string;
}

export const InventoryRotationView: React.FC<{
  clientId: string;
  formatPrice: (v: string) => string;
}> = ({ clientId }) => {
  const [products, setProducts] = useState<RotationItem[]>([]);
  const [period, setPeriod] = useState<'month' | 'quarter' | 'year'>('month');
  const [loading, setLoading] = useState(true);

  const fetchRotation = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`/api/clients/${clientId}/inventory/rotation?period=${period}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.success) {
        setProducts(json.products || []);
      }
    } catch (err) {
      console.error('Error al cargar rotación:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRotation();
  }, [clientId, period]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-container/20 border border-outline/10 p-5 rounded-2xl">
        <div>
          <h3 className="font-bold text-sm text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-primary">sync_alt</span>
            Análisis de Rotación de Inventario
          </h3>
          <p className="text-xs text-on-surface-variant opacity-75">
            Supervisa el ritmo de ventas por producto, pronostica días de stock y detecta ítems candidatos a descontinuar.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-surface-container border border-outline/20 p-1 rounded-xl">
          {(['month', 'quarter', 'year'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer border-0 ${
                period === p
                  ? 'bg-primary text-white shadow'
                  : 'bg-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {p === 'month' ? 'Mensual' : p === 'quarter' ? 'Trimestral' : 'Anual'}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      ) : products.length === 0 ? (
        <div className="p-8 text-center bg-surface-container/20 rounded-2xl border border-outline/10 text-on-surface-variant opacity-60 text-xs italic">
          No hay productos o datos de ventas suficientes para este período.
        </div>
      ) : (
        <div className="bg-surface-container/30 border border-outline/10 rounded-2xl p-6 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-outline/10 text-on-surface-variant uppercase font-bold tracking-tight">
                <th className="py-3 px-2">Producto</th>
                <th className="py-3 px-2 text-center">Stock Actual</th>
                <th className="py-3 px-2 text-center">Unidades Vendidas</th>
                <th className="py-3 px-2 text-center">Índice de Rotación (ud/día)</th>
                <th className="py-3 px-2 text-center">Días de Stock Est.</th>
                <th className="py-3 px-2 text-right">Recomendación</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.product_id} className="border-b border-outline/5 hover:bg-surface-variant/20 transition-all">
                  <td className="py-3.5 px-2 font-bold text-on-surface">{p.product_name}</td>
                  <td className="py-3.5 px-2 text-center font-mono font-bold">{p.current_stock}</td>
                  <td className="py-3.5 px-2 text-center font-mono font-bold text-primary">{p.units_sold}</td>
                  <td className="py-3.5 px-2 text-center font-mono">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        p.rotation_label === 'Alta'
                          ? 'bg-green-500/15 text-green-500'
                          : p.rotation_label === 'Media'
                            ? 'bg-yellow-500/15 text-yellow-500'
                            : 'bg-red-500/15 text-red-500'
                      }`}
                    >
                      {p.rotation_rate} ({p.rotation_label})
                    </span>
                  </td>
                  <td className="py-3.5 px-2 text-center font-mono">
                    {p.days_of_stock >= 365 ? '+365 días' : `${p.days_of_stock} días`}
                  </td>
                  <td className="py-3.5 px-2 text-right">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                        p.recommendation.includes('Reabastecer')
                          ? 'bg-orange-500/15 text-orange-500 border border-orange-500/30'
                          : p.recommendation.includes('descontinuar')
                            ? 'bg-red-500/15 text-red-500 border border-red-500/30'
                            : 'bg-surface-container-highest text-on-surface-variant'
                      }`}
                    >
                      {p.recommendation}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
