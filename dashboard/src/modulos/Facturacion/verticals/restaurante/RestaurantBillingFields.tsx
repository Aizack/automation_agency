import React from 'react';
import { formatPrice } from '../../functions/invoiceCalculators';

interface RestaurantStep1FieldsProps {
    tables: any[];
    selectedTableId: string;
    setSelectedTableId: (id: string) => void;
    employees: any[];
    selectedWaiterId: string;
    setSelectedWaiterId: (id: string) => void;
    taxMode: 'impoconsumo_8' | 'iva_19' | 'exento';
    setTaxMode: (mode: 'impoconsumo_8' | 'iva_19' | 'exento') => void;
    includeTip: boolean;
    setIncludeTip: (inc: boolean) => void;
    tipPercentage: number;
    setTipPercentage: (pct: number) => void;
}

export const RestaurantStep1Fields: React.FC<RestaurantStep1FieldsProps> = ({
    tables,
    selectedTableId,
    setSelectedTableId,
    employees,
    selectedWaiterId,
    setSelectedWaiterId,
    taxMode,
    setTaxMode,
    includeTip,
    setIncludeTip,
    tipPercentage,
    setTipPercentage,
}) => {
    return (
        <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-5">
            <h4 className="font-serif text-lg text-[#161616] border-b border-[#E2DFD7] pb-2 mb-4 font-normal flex items-center gap-2">
                <span className="material-symbols-outlined text-[#D9381E] text-[20px]">restaurant</span>
                Servicio Gastronómico: Mesa, Impoconsumo 8% & Propina Sugerida
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Mesa de Servicio</label>
                    <select
                        className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-semibold outline-none focus:border-[#161616] cursor-pointer rounded-none"
                        value={selectedTableId}
                        onChange={(e) => setSelectedTableId(e.target.value)}
                    >
                        <option value="">🛒 Venta Directa (Barra / Llevar)</option>
                        {tables.map(t => (
                            <option key={t.id} value={t.id}>
                                🪑 Mesa #{t.table_number} ({t.zone})
                            </option>
                        ))}
                    </select>
                </div>

                <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Mesero Atribuidor</label>
                    <select
                        className="bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] font-semibold outline-none focus:border-[#161616] cursor-pointer rounded-none"
                        value={selectedWaiterId}
                        onChange={(e) => setSelectedWaiterId(e.target.value)}
                    >
                        <option value="">👤 Sin mesero asignado</option>
                        {employees.map(emp => (
                            <option key={emp.id} value={emp.id}>
                                👤 {emp.name} ({emp.employee_role || 'Mesero'})
                            </option>
                        ))}
                    </select>
                </div>

                <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Impuesto Gastronómico</label>
                    <select
                        className="bg-white border border-[#E2DFD7] p-2.5 text-xs font-bold outline-none focus:border-[#161616] cursor-pointer text-[#D9381E] rounded-none"
                        value={taxMode}
                        onChange={(e) => setTaxMode(e.target.value as any)}
                    >
                        <option value="impoconsumo_8">🏷️ Impoconsumo (8% E.T.)</option>
                        <option value="iva_19">🏷️ IVA (19%)</option>
                        <option value="exento">🛡️ Exento de Impuestos (RST)</option>
                    </select>
                </div>

                <div className="flex flex-col gap-1.5 justify-center">
                    <label className="text-[11px] uppercase tracking-wider text-[#6B6862] font-semibold">Propina (Ley 1935)</label>
                    <div className="flex items-center gap-2 pt-1">
                        <input
                            type="checkbox"
                            id="includeTipCheck"
                            checked={includeTip}
                            onChange={(e) => setIncludeTip(e.target.checked)}
                            className="w-4 h-4 accent-[#D9381E] cursor-pointer"
                        />
                        <label htmlFor="includeTipCheck" className="text-xs font-bold text-[#161616] cursor-pointer flex items-center gap-1">
                            <span>Incluir</span>
                            <input
                                type="number"
                                step="any"
                                min="0"
                                max="30"
                                value={tipPercentage}
                                onChange={(e) => setTipPercentage(parseFloat(e.target.value) || 0)}
                                className="w-12 bg-white border border-[#E2DFD7] px-1 py-0.5 text-xs text-center font-bold text-[#D9381E] outline-none rounded-none"
                            />
                            <span>% Voluntario</span>
                        </label>
                    </div>
                </div>
            </div>
        </div>
    );
};

interface RestaurantTotalsBreakdownProps {
    taxAmount: number;
    includeTip: boolean;
    tipAmount: number;
    tipPercentage: number;
}

export const RestaurantTotalsBreakdown: React.FC<RestaurantTotalsBreakdownProps> = ({
    taxAmount,
    includeTip,
    tipAmount,
    tipPercentage,
}) => {
    return (
        <>
            {taxAmount > 0 && (
                <div className="flex justify-between items-center text-xs text-[#6B6862]">
                    <span>Impoconsumo (8%):</span>
                    <span className="font-bold text-[#161616]">{formatPrice(taxAmount)}</span>
                </div>
            )}
            {includeTip && tipAmount > 0 && (
                <div className="flex justify-between items-center text-xs text-[#D9381E] font-medium">
                    <span>Propina Voluntaria ({tipPercentage}%):</span>
                    <span className="font-bold">{formatPrice(tipAmount)}</span>
                </div>
            )}
        </>
    );
};
