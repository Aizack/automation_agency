import React from 'react';
import type { InvoiceItemInput } from '../../types/invoice.types';

export interface OpticaLensItemShape {
    productType?: string;
    lensDesign?: string;
    lensMaterial?: string;
    lensTreatment?: string;
}

export type OpticaLensField = 'lensDesign' | 'lensMaterial' | 'lensTreatment';
export const DEFAULT_LENS_SERVICE_NAME = 'Servicio de Lentes';

interface OpticaStep2ActionsProps {
    onAddLensService: () => void;
}

export const OpticaStep2Actions: React.FC<OpticaStep2ActionsProps> = ({ onAddLensService }) => {
    return (
        <button
            type="button"
            onClick={onAddLensService}
            className="bg-[#161616] hover:bg-[#2c2c2c] text-white text-xs font-bold py-2.5 px-4 rounded-none flex items-center gap-1.5 cursor-pointer transition uppercase tracking-wider shadow-sm"
        >
            <span className="material-symbols-outlined text-[16px] text-[#E2DFD7]">visibility</span>
            + AGREGAR SERVICIO DE LENTES (LABORATORIO)
        </button>
    );
};

interface OpticaItemFieldsProps<T extends OpticaLensItemShape = InvoiceItemInput> {
    item: T;
    index: number;
    handleItemChange: (index: number, field: OpticaLensField, value: string) => void;
}

export function OpticaItemFields<T extends OpticaLensItemShape>({
    item,
    index,
    handleItemChange,
}: OpticaItemFieldsProps<T>) {
    if (item.productType !== 'lens') return null;

    return (
        <div className="mt-3 p-3 bg-[#FAF8F5] border border-[#E2DFD7] grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
                <label className="text-[10px] text-[#161616] font-bold uppercase tracking-wider">Tipo de Uso</label>
                <select
                    value={item.lensDesign || ''}
                    onChange={(e) => handleItemChange(index, 'lensDesign', e.target.value)}
                    className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] focus:border-[#161616] outline-none rounded-none font-sans"
                >
                    <option value="">-- Seleccionar Uso --</option>
                    <option value="Monofocal">Monofocal</option>
                    <option value="Bifocal">Bifocal</option>
                    <option value="Progresivo">Progresivo</option>
                    <option value="Lectura">Lectura</option>
                    <option value="Deportivo">Deportivo</option>
                    <option value="Trabajo">Trabajo</option>
                    <option value="Sin Especificar">Sin Especificar</option>
                </select>
            </div>
            <div className="flex flex-col gap-1">
                <label className="text-[10px] text-[#161616] font-bold uppercase tracking-wider">Material del Cristal</label>
                <select
                    value={item.lensMaterial || ''}
                    onChange={(e) => handleItemChange(index, 'lensMaterial', e.target.value)}
                    className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] focus:border-[#161616] outline-none rounded-none font-sans"
                >
                    <option value="">-- Seleccionar Material --</option>
                    <option value="CR-39 (Estándar)">CR-39 (Estándar)</option>
                    <option value="Policarbonato">Policarbonato</option>
                    <option value="Alto Índice 1.67">Alto Índice 1.67</option>
                    <option value="Alto Índice 1.74">Alto Índice 1.74</option>
                    <option value="Trivex">Trivex</option>
                    <option value="Cristal Mineral">Cristal Mineral</option>
                </select>
            </div>
            <div className="flex flex-col gap-1">
                <label className="text-[10px] text-[#161616] font-bold uppercase tracking-wider">Tratamiento / Filtro</label>
                <select
                    value={item.lensTreatment || ''}
                    onChange={(e) => handleItemChange(index, 'lensTreatment', e.target.value)}
                    className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] focus:border-[#161616] outline-none rounded-none font-sans"
                >
                    <option value="">-- Seleccionar Tratamiento --</option>
                    <option value="Sencillo / Blanco">Sencillo / Blanco (Sin Filtro)</option>
                    <option value="Antirreflejo (AR)">Antirreflejo (AR)</option>
                    <option value="AR-Blue (Filtro Azul)">AR-Blue (Filtro Azul / AR Blue)</option>
                    <option value="Fotocromático (Transitions)">Fotocromático (Transitions)</option>
                    <option value="Fotocromático AR-Blue">Fotocromático AR-Blue (Transitions + AR Blue)</option>
                    <option value="Polarizado">Polarizado</option>
                    <option value="Espejado">Espejado</option>
                </select>
            </div>
        </div>
    );
}

interface OpticaItemSummaryProps {
    item: OpticaLensItemShape;
}

export const OpticaItemSummary: React.FC<OpticaItemSummaryProps> = ({ item }) => {
    if (item.productType !== 'lens') return null;

    return (
        <span className="block text-[10px] text-[#6B6862] italic mt-0.5">
            Lente: {item.lensDesign || 'Estándar'} • {item.lensMaterial || 'CR-39'} • {item.lensTreatment || 'Blanco'}
        </span>
    );
};
