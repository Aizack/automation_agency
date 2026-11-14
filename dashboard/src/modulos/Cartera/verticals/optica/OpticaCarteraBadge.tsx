import React from 'react';
import type { CarteraInvoice } from '../../types/cartera.types';

export interface OpticaCarteraBadgeProps {
    invoice: CarteraInvoice;
}

export const OpticaCarteraBadge: React.FC<OpticaCarteraBadgeProps> = ({ invoice }) => {
    // Si la factura tiene ítems relacionados con óptica (lentes, armazón, cristales)
    const hasLabOrFrames = invoice.items?.some((item: any) =>
        /lente|armazón|armazon|cristal|montura|examen/i.test(item.description || item.name || '')
    );

    return (
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#006699] bg-[#E8F4F8] px-2 py-0.5 border border-[#006699]/20">
            <span className="material-symbols-outlined text-[13px]">visibility</span>
            <span>ÓPTICA {hasLabOrFrames ? '• LAB/MONTURA' : 'CRÉDITO'}</span>
        </div>
    );
};
