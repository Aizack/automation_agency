import React from 'react';
import type { CarteraInvoice } from '../types/cartera.types';
import { OpticaCarteraBadge } from './optica/OpticaCarteraBadge';
import { RestaurantCarteraBadge } from './restaurante/RestaurantCarteraBadge';
import { RetailCarteraBadge } from './retail/RetailCarteraBadge';

export type VerticalType = 'optica' | 'restaurante' | 'retail';

export const resolveCarteraVerticalType = (clientId?: string): VerticalType => {
    const rawId = (clientId || localStorage.getItem('current_client_id') || '').toLowerCase();
    if (rawId.includes('optica') || rawId.includes('vision') || rawId.includes('oftalmo')) {
        return 'optica';
    }
    if (rawId.includes('restaurante') || rawId.includes('gastro') || rawId.includes('cafe') || rawId.includes('bar')) {
        return 'restaurante';
    }
    return 'retail';
};

export interface CarteraVerticalBadgeProps {
    clientId?: string;
    invoice: CarteraInvoice;
}

export const CarteraVerticalBadge: React.FC<CarteraVerticalBadgeProps> = ({ clientId, invoice }) => {
    const vertical = resolveCarteraVerticalType(clientId);
    switch (vertical) {
        case 'optica':
            return <OpticaCarteraBadge invoice={invoice} />;
        case 'restaurante':
            return <RestaurantCarteraBadge invoice={invoice} />;
        case 'retail':
        default:
            return <RetailCarteraBadge invoice={invoice} />;
    }
};
