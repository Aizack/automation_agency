import React from 'react';

interface RetailStep2BadgeProps {
    itemsCount: number;
}

export const RetailStep2Badge: React.FC<RetailStep2BadgeProps> = ({ itemsCount }) => {
    return (
        <div className="bg-[#FAF8F5] border border-[#E2DFD7] px-3 py-1.5 flex items-center justify-between text-xs text-[#6B6862]">
            <span className="flex items-center gap-1.5 font-medium">
                <span className="material-symbols-outlined text-[16px] text-[#161616]">qr_code_scanner</span>
                Modo Retail: Lector de código de barras activo y control de stock inmediato
            </span>
            <span className="font-bold text-[#161616]">
                {itemsCount} {itemsCount === 1 ? 'artículo' : 'artículos'} agregados
            </span>
        </div>
    );
};
