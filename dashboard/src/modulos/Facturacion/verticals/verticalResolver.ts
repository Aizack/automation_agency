import type { StoreVertical } from '../types/invoice.types';

/**
 * Resuelve y normaliza el rubro/vertical de la tienda a partir de la categoría del cliente.
 * Garantiza total compatibilidad y aislamiento entre tiendas.
 */
export function resolveStoreVertical(category?: string | null): StoreVertical {
    const cat = (category || '').toLowerCase().trim();
    
    if (cat.includes('restauran') || cat.includes('gastro') || cat.includes('food') || cat.includes('bar')) {
        return 'restaurante';
    }
    
    if (cat.includes('comercio') || cat.includes('retail') || cat.includes('tienda') || cat.includes('ropa') || cat.includes('calzado') || cat.includes('general')) {
        return 'retail';
    }
    
    // Por defecto es optica (Garantía Zero-Break alineada con VerticalRouter.tsx para tiendas en producción)
    return 'optica';
}

export interface VerticalConfig {
    name: string;
    description: string;
    icon: string;
    hasTables: boolean;
    hasWaiters: boolean;
    hasTip: boolean;
    hasImpoconsumo: boolean;
    hasOpticalLenses: boolean;
}

export function getVerticalConfig(vertical: StoreVertical): VerticalConfig {
    switch (vertical) {
        case 'restaurante':
            return {
                name: 'Restaurante / Gastronomía',
                description: 'Facturación con mesas, meseros, impoconsumo (8%) y propina voluntaria.',
                icon: 'restaurant',
                hasTables: true,
                hasWaiters: true,
                hasTip: true,
                hasImpoconsumo: true,
                hasOpticalLenses: false,
            };
        case 'optica':
            return {
                name: 'Óptica y Salud Visual',
                description: 'Facturación clínica con lentes de laboratorio, materiales y tratamientos.',
                icon: 'visibility',
                hasTables: false,
                hasWaiters: false,
                hasTip: false,
                hasImpoconsumo: false,
                hasOpticalLenses: true,
            };
        case 'retail':
        default:
            return {
                name: 'Comercio General / Retail',
                description: 'Facturación rápida de inventario, códigos de barra y venta al mostrador.',
                icon: 'storefront',
                hasTables: false,
                hasWaiters: false,
                hasTip: false,
                hasImpoconsumo: false,
                hasOpticalLenses: false,
            };
    }
}
