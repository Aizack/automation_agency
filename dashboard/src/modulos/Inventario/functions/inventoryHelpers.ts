import type { ColorOption, Product } from '../types/inventory.types';

export const colorOptions: ColorOption[] = [
  { name: 'Negro', value: 'Negro', preview: '#000000' },
  {
    name: 'Carey (Animal Print)',
    value: 'Carey',
    preview: 'repeating-linear-gradient(45deg, #1f1107, #1f1107 4px, #8c5827 4px, #8c5827 8px)',
  },
  {
    name: 'Havana',
    value: 'Havana',
    preview: 'linear-gradient(135deg, #2b180d 0%, #a66a38 50%, #2b180d 100%)',
  },
  { name: 'Dorado', value: 'Dorado', preview: '#d4af37' },
  { name: 'Plateado', value: 'Plateado', preview: '#c0c0c0' },
  { name: 'Café / Marrón', value: 'Cafe', preview: '#5c4033' },
  { name: 'Azul Marino', value: 'Azul Marino', preview: '#000080' },
  { name: 'Rosado', value: 'Rosado', preview: '#ffc0cb' },
  {
    name: 'Transparente',
    value: 'Transparente',
    preview:
      'linear-gradient(45deg, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0.1) 40%, rgba(255,0,0,0.6) 45%, rgba(255,0,0,0.6) 55%, rgba(255,255,255,0.1) 60%, rgba(255,255,255,0.1) 100%)',
  },
  { name: 'Gris', value: 'Gris', preview: '#808080' },
  { name: 'Rojo', value: 'Rojo', preview: '#ff0000' },
];

export const getColorHex = (colorName?: string, colorHex?: string): string => {
  if (colorHex && colorHex.startsWith('#')) return colorHex;
  if (!colorName) return '#6b7280';
  const name = colorName.toLowerCase();
  if (name.includes('negro') || name.includes('black')) return '#111111';
  if (name.includes('café') || name.includes('cafe') || name.includes('marrón') || name.includes('marron') || name.includes('brown'))
    return '#5c3a21';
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

export const getColorPreview = (name: string, colorHex?: string): string => {
  if (colorHex && colorHex.startsWith('#')) return colorHex;
  if (!name) return '#808080';
  const clean = name.trim().toLowerCase();
  const opt = colorOptions.find(
    (o) =>
      o.value.toLowerCase() === clean ||
      o.name.toLowerCase() === clean ||
      clean.includes(o.value.toLowerCase()) ||
      o.value.toLowerCase().includes(clean)
  );
  if (opt) return opt.preview;
  return getColorHex(name, colorHex);
};

export const getProductGender = (prod: Product): string => {
  if (prod.gender && typeof prod.gender === 'string' && prod.gender.trim()) return prod.gender.trim();
  if (prod.attributes && typeof prod.attributes === 'object' && prod.attributes.gender) {
    return String(prod.attributes.gender).trim();
  }
  return '';
};

export const formatInventoryPrice = (val: string | number): string => {
  const num = typeof val === 'string' ? parseFloat(val || '0') : val || 0;
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
  }).format(num);
};
