import React, { useState } from 'react';

export const CustomDatePicker: React.FC<{
    value: string;
    onChange: (dateStr: string) => void;
    label?: string;
}> = ({ value, onChange, label }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [viewMode, setViewMode] = useState<'calendar' | 'monthYear'>('calendar');

    const parsedDate = value ? new Date(value + 'T00:00:00') : new Date();
    const [currentMonth, setCurrentMonth] = useState(isNaN(parsedDate.getTime()) ? new Date().getMonth() : parsedDate.getMonth());
    const [currentYear, setCurrentYear] = useState(isNaN(parsedDate.getTime()) ? new Date().getFullYear() : parsedDate.getFullYear());

    const monthNames = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];

    const shortMonthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sept', 'Oct', 'Nov', 'Dic'];
    const years = Array.from({ length: 70 }, (_, i) => 1970 + i);

    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const firstDayOfWeek = new Date(currentYear, currentMonth, 1).getDay();

    const handleSelectDay = (day: number) => {
        const mm = String(currentMonth + 1).padStart(2, '0');
        const dd = String(day).padStart(2, '0');
        onChange(`${currentYear}-${mm}-${dd}`);
        setIsOpen(false);
        setViewMode('calendar');
    };

    const formatDisplay = () => {
        if (!value) return 'DD/MM/AAAA';
        const parts = value.split('-');
        if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
        return value;
    };

    return (
        <div className="relative w-full">
            {label && <label className="text-[10px] text-[#76746E] font-medium block mb-1">{label}</label>}
            <div 
                onClick={() => setIsOpen(!isOpen)}
                className="bg-[#FAF8F5] border border-[#E2DFD7] rounded-none border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] flex items-center justify-between cursor-pointer hover:border-primary/50 transition shadow-sm"
            >
                <span className={value ? 'text-[#161616] font-mono font-bold' : 'text-[#76746E]'}>
                    {formatDisplay()}
                </span>
                <span className="material-symbols-outlined text-[18px] text-[#161616]">calendar_today</span>
            </div>

            {isOpen && (
                <>
                    <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
                    <div className="absolute left-0 mt-1.5 z-50 bg-[#F6F4EE] border border-[#E2DFD7] rounded-none shadow-2xl p-4 w-72 text-[#161616] text-xs select-none">
                        {viewMode === 'calendar' ? (
                            <div>
                                <div className="flex items-center justify-between mb-3 border-b border-[#E2DFD7] pb-2">
                                    <button 
                                        type="button" 
                                        onClick={() => {
                                            if (currentMonth === 0) {
                                                setCurrentMonth(11);
                                                setCurrentYear(y => y - 1);
                                            } else {
                                                setCurrentMonth(m => m - 1);
                                            }
                                        }}
                                        className="p-1 hover:bg-white/10 rounded-none text-gray-400 hover:text-white cursor-pointer transition"
                                    >
                                        <span className="material-symbols-outlined text-sm">chevron_left</span>
                                    </button>

                                    <button 
                                        type="button" 
                                        onClick={() => setViewMode('monthYear')}
                                        className="px-3 py-1 bg-[#FAF8F5] hover:bg-white text-white font-bold rounded-none border border-[#E2DFD7] cursor-pointer transition flex items-center gap-1 text-xs"
                                    >
                                        <span>{monthNames[currentMonth]} de {currentYear}</span>
                                        <span className="material-symbols-outlined text-xs">expand_more</span>
                                    </button>

                                    <button 
                                        type="button" 
                                        onClick={() => {
                                            if (currentMonth === 11) {
                                                setCurrentMonth(0);
                                                setCurrentYear(y => y + 1);
                                            } else {
                                                setCurrentMonth(m => m + 1);
                                            }
                                        }}
                                        className="p-1 hover:bg-white/10 rounded-none text-gray-400 hover:text-white cursor-pointer transition"
                                    >
                                        <span className="material-symbols-outlined text-sm">chevron_right</span>
                                    </button>
                                </div>

                                <div className="grid grid-cols-7 text-center font-bold text-[10px] text-gray-400 mb-1">
                                    <span className="text-red-400">dom</span>
                                    <span>lun</span>
                                    <span>mar</span>
                                    <span>mié</span>
                                    <span>jue</span>
                                    <span>vie</span>
                                    <span>sáb</span>
                                </div>

                                <div className="grid grid-cols-7 gap-1 text-center font-mono text-xs">
                                    {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                                        <div key={`empty-${i}`} className="p-1" />
                                    ))}
                                    {Array.from({ length: daysInMonth }).map((_, i) => {
                                        const day = i + 1;
                                        const mm = String(currentMonth + 1).padStart(2, '0');
                                        const dd = String(day).padStart(2, '0');
                                        const formattedDay = `${currentYear}-${mm}-${dd}`;
                                        const isSelected = value === formattedDay;
                                        const today = new Date();
                                        const isToday = today.getDate() === day && today.getMonth() === currentMonth && today.getFullYear() === currentYear;

                                        return (
                                            <button
                                                key={`day-${day}`}
                                                type="button"
                                                onClick={() => handleSelectDay(day)}
                                                className={`p-1.5 rounded-none text-xs font-bold cursor-pointer transition ${
                                                    isSelected ? 'bg-primary text-white font-black shadow-md' :
                                                    isToday ? 'border border-primary text-[#161616]' : 'hover:bg-white/10 text-gray-200'
                                                }`}
                                            >
                                                {day}
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="flex justify-between items-center mt-3 pt-2 border-t border-[#E2DFD7] text-[11px]">
                                    <button 
                                        type="button"
                                        onClick={() => {
                                            onChange('');
                                            setIsOpen(false);
                                        }}
                                        className="px-2.5 py-1 bg-red-500/10 text-red-400 hover:bg-red-500/20 rounded-none font-bold transition cursor-pointer"
                                    >
                                        Limpiar
                                    </button>
                                    <button 
                                        type="button"
                                        onClick={() => {
                                            const today = new Date();
                                            setCurrentMonth(today.getMonth());
                                            setCurrentYear(today.getFullYear());
                                            handleSelectDay(today.getDate());
                                        }}
                                        className="px-3 py-1 bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] hover:bg-primary/30 rounded-none font-bold transition cursor-pointer"
                                    >
                                        Hoy
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <div className="text-center font-extrabold text-xs border-b border-[#E2DFD7] pb-2 text-[#161616] uppercase">
                                    Seleccionar Mes y Año
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <div className="max-h-48 overflow-y-auto pr-1 space-y-1 custom-scrollbar">
                                        <p className="text-[10px] uppercase font-bold text-gray-400 mb-1 sticky top-0 bg-[#FAF8F5] py-0.5">Mes</p>
                                        {shortMonthNames.map((mName, idx) => (
                                            <button
                                                key={mName}
                                                type="button"
                                                onClick={() => setCurrentMonth(idx)}
                                                className={`w-full text-left px-2.5 py-1.5 rounded-none text-xs font-bold transition cursor-pointer ${
                                                    currentMonth === idx ? 'bg-primary text-white font-black' : 'hover:bg-white/10 text-gray-300'
                                                }`}
                                            >
                                                {mName}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="max-h-48 overflow-y-auto pr-1 space-y-1 custom-scrollbar">
                                        <p className="text-[10px] uppercase font-bold text-gray-400 mb-1 sticky top-0 bg-[#FAF8F5] py-0.5">Año</p>
                                        {years.map(yr => (
                                            <button
                                                key={yr}
                                                type="button"
                                                onClick={() => setCurrentYear(yr)}
                                                className={`w-full text-left px-2.5 py-1.5 rounded-none text-xs font-bold font-mono transition cursor-pointer ${
                                                    currentYear === yr ? 'bg-primary text-white font-black' : 'hover:bg-white/10 text-gray-300'
                                                }`}
                                            >
                                                {yr}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="pt-2 border-t border-[#E2DFD7] flex justify-center">
                                    <button
                                        type="button"
                                        onClick={() => setViewMode('calendar')}
                                        className="w-full py-2 bg-primary hover:bg-primary/90 text-white font-bold text-xs rounded-none shadow-lg transition cursor-pointer flex items-center justify-center gap-1.5 uppercase"
                                    >
                                        <span className="material-symbols-outlined text-sm">check_circle</span>
                                        Seleccionar
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
};

export const MODULES = [
    { key: 'inventory', label: '📦 Inventario' },
    { key: 'billing', label: '💵 Facturación' },
    { key: 'printing', label: '🖨️ Impresión & Hardware' },
    { key: 'cotizaciones', label: '📄 Cotizaciones' },
    { key: 'documentos_soporte', label: '📑 Documentos Soporte' },
    { key: 'arqueo_caja', label: '📟 Arqueo de Caja' },
    { key: 'contabilidad', label: '📈 Contabilidad' },
    { key: 'registro_gastos', label: '💸 Registro de Gastos' },
    { key: 'cartera', label: '📊 Cartera y Cobros' },
    { key: 'crm', label: '👥 Directorio de Clientes' },
    { key: 'metas_ventas', label: '👥 Metas & Ventas Personal' },
    { key: 'appointments', label: '📅 Agenda de Citas' },
    { key: 'formulas', label: '👁 Optometría / Fórmulas' },
    { key: 'lab', label: '🔬 Laboratorio' },
    { key: 'domicilios', label: '🚴 Despachos y Domicilios' },
    { key: 'employees', label: '👥 Administración Personal' },
    { key: 'trazabilidad', label: '🛡️ Trazabilidad & Bitácora' },
    { key: 'campaigns', label: '🗺️ Campañas' },
    { key: 'marketing', label: '📢 Difusión Promocional' },
    { key: 'system_status', label: '🔧 Estado del Sistema' },
] as const;


