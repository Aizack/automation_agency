import React from 'react';
import type { CarteraInvoice } from '../../types/cartera.types';

export interface RestaurantCarteraBadgeProps {
    invoice: CarteraInvoice;
}

export const RestaurantCarteraBadge: React.FC<RestaurantCarteraBadgeProps> = () => {
    return (
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#D9381E] bg-[#FCE8E6] px-2 py-0.5 border border-[#D9381E]/20">
            <span className="material-symbols-outlined text-[13px]">restaurant</span>
            <span>GASTRO • EVENTO/CATERING</span>
        </div>
    );
};
