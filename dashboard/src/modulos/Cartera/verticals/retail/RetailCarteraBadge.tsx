import React from 'react';
import type { CarteraInvoice } from '../../types/cartera.types';

export interface RetailCarteraBadgeProps {
    invoice: CarteraInvoice;
}

export const RetailCarteraBadge: React.FC<RetailCarteraBadgeProps> = () => {
    return (
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#161616] bg-[#FAF8F5] px-2 py-0.5 border border-[#E2DFD7]">
            <span className="material-symbols-outlined text-[13px]">storefront</span>
            <span>RETAIL • CRÉDITO COMERCIAL</span>
        </div>
    );
};
