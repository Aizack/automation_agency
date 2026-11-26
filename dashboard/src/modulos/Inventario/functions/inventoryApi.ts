import { authFetch as fetch } from '../../../utils/api';
import type { Product } from '../types/inventory.types';

export async function fetchInventoryProductsApi(clientId: string): Promise<Product[]> {
  const res = await fetch(`/api/clients/${clientId}/products`);
  const json = await res.json();
  return json.success ? json.products || json.data || [] : [];
}

export async function searchInventoryProductsApi(clientId: string, query: string): Promise<Product[]> {
  const all = await fetchInventoryProductsApi(clientId);
  const q = query.trim().toLowerCase();
  if (!q) return all;
  return all.filter(
    (p) =>
      (p.name || '').toLowerCase().includes(q) ||
      (p.sku || '').toLowerCase().includes(q) ||
      (p.brand || '').toLowerCase().includes(q) ||
      (p.variants || []).some(
        (v) =>
          (v.sku || '').toLowerCase().includes(q) ||
          (v.color || '').toLowerCase().includes(q)
      )
  );
}

export async function deleteInventoryProductApi(
  clientId: string,
  productId: string
): Promise<{ success: boolean; error?: string }> {
  const res = await fetch(`/api/clients/${clientId}/products/${productId}`, {
    method: 'DELETE',
  });
  return res.json();
}
