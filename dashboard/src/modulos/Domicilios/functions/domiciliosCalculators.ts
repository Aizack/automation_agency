import type { DeliveryInvoice, DeliverySortBy } from '../types/domicilios.types';

// Coordenadas base de la tienda para cálculo de Haversine local
export const STORE_LAT = 4.60971;
export const STORE_LNG = -74.08175;

export function getCoordinates(invoice: DeliveryInvoice): { lat: number; lng: number } {
  let hash = 0;
  const str = invoice.delivery_address || invoice.customer_address || '';
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const latOffset = ((hash & 0xff) / 255) * 0.1 - 0.05;
  const lngOffset = (((hash >> 8) & 0xff) / 255) * 0.1 - 0.05;

  return {
    lat: STORE_LAT + latOffset,
    lng: STORE_LNG + lngOffset,
  };
}

export function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Radio de la Tierra en km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function getDistanceKm(invoice: DeliveryInvoice): number {
  const coords = getCoordinates(invoice);
  return calculateDistance(STORE_LAT, STORE_LNG, coords.lat, coords.lng);
}

export function buildStopGoogleMapsUrl(address: string): string {
  return `https://maps.google.com/?q=${encodeURIComponent(address || '')}`;
}

export function buildBatchGoogleMapsUrl(deliveries: DeliveryInvoice[]): string {
  if (deliveries.length === 0) return '';
  const stops = deliveries
    .map((d) => (d.delivery_address || d.customer_address || '').trim())
    .filter(Boolean)
    .map((addr) => encodeURIComponent(addr));
  if (stops.length === 0) return '';
  if (stops.length === 1) return `https://maps.google.com/?q=${stops[0]}`;
  return `https://www.google.com/maps/dir/${stops.join('/')}`;
}

export function buildWhatsAppDeliveryUrl(invoice: DeliveryInvoice): string {
  const cleanPhone = (invoice.customer_phone || '').replace(/\D/g, '');
  if (!cleanPhone) return '';
  const address = invoice.delivery_address || invoice.customer_address || '';
  const text = encodeURIComponent(
    `Hola ${invoice.customer_name}, soy tu domiciliario de la empresa. Estoy en camino a tu dirección (${address}) con el pedido #${invoice.invoice_number}.`
  );
  return `https://wa.me/${cleanPhone}?text=${text}`;
}

export function filterAndSortDeliveries(
  deliveries: DeliveryInvoice[],
  selectedGuyFilter: string,
  sortBy: DeliverySortBy
): DeliveryInvoice[] {
  const filtered = deliveries.filter((dev) => {
    if (selectedGuyFilter === 'all') return true;
    if (selectedGuyFilter === 'unassigned') return !dev.delivery_guy_id;
    return dev.delivery_guy_id === selectedGuyFilter;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'distance') {
      return getDistanceKm(a) - getDistanceKm(b);
    }
    const dateA = a.delivery_date ? new Date(a.delivery_date).getTime() : 0;
    const dateB = b.delivery_date ? new Date(b.delivery_date).getTime() : 0;
    return dateA - dateB;
  });
}
