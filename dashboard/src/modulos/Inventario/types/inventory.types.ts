export interface ProductVariant {
  id?: string;
  variant_name?: string;
  color: string;
  color_hex?: string;
  sku: string;
  stock: number;
  min_stock?: number;
  image_url?: string | null;
}

export interface Product {
  id: string;
  client_id: string;
  name: string;
  sku: string | null;
  description: string | null;
  price: string;
  stock: number;
  cost_price: string;
  min_stock?: number;
  supplier_name: string | null;
  supplier_phone: string | null;
  brand: string | null;
  model?: string | null;
  material: string | null;
  style: string | null;
  color: string | null;
  gender?: string | null;
  attributes?: Record<string, any> | null;
  promo_discount: string;
  category_id?: string | null;
  product_type?: 'product' | 'service';
  has_variants?: boolean;
  variants?: ProductVariant[];
  created_at: string;
}

export interface InventoryModuleProps {
  clientId: string;
  category?: string;
}

export interface ColorOption {
  name: string;
  value: string;
  preview: string;
}

export interface RotationProduct {
  id: string;
  name: string;
  sku: string;
  brand?: string;
  stock: number;
  cost_price: number;
  price: number;
  units_sold: number;
  last_sold_at?: string;
  days_since_sale?: number;
  abc_class?: 'A' | 'B' | 'C' | 'D';
  revenue?: number;
}
