import React from 'react';
import type { DeliveryInvoice } from '../types/domicilios.types';

interface ReagendaDeliveryModalProps {
  invoice: DeliveryInvoice | null;
  reagendaDate: string;
  setReagendaDate: (date: string) => void;
  reagendaNotes: string;
  setReagendaNotes: (notes: string) => void;
  onClose: () => void;
  onSave: () => void;
}

const QUICK_REASONS = [
  'Cliente ausente / no estaba',
  'Cliente solicitó otra fecha',
  'Dirección errónea o incompleta',
  'Lluvia / Tráfico / Imprevisto',
];

export const ReagendaDeliveryModal: React.FC<ReagendaDeliveryModalProps> = ({
  invoice,
  reagendaDate,
  setReagendaDate,
  reagendaNotes,
  setReagendaNotes,
  onClose,
  onSave,
}) => {
  if (!invoice) return null;

  const setRelativeDays = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    setReagendaDate(d.toISOString().split('T')[0]);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="bg-[#F6F4EE] border border-[#161616] rounded-none p-6 max-w-md w-full space-y-4 shadow-2xl">
        <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
          <div>
            <span className="text-[10px] font-mono tracking-widest text-[#D9381E] uppercase block font-bold">
              LOGÍSTICA
            </span>
            <h4 className="font-serif text-lg font-bold text-[#161616] flex items-center gap-2">
              <span className="material-symbols-outlined text-[#D9381E] text-[18px]">calendar_month</span>
              Reagendar Entrega
            </h4>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#76746E] hover:text-[#161616] p-1 cursor-pointer bg-transparent border-0"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div className="space-y-3">
          <p className="text-xs text-[#76746E]">
            Selecciona la nueva fecha y el motivo por el cual se reagenda la entrega para la factura{' '}
            <strong className="text-[#161616] font-mono">#{invoice.invoice_number}</strong> ({invoice.customer_name}):
          </p>

          <div className="space-y-1">
            <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">
              Nueva Fecha de Entrega
            </label>
            <input
              type="date"
              value={reagendaDate}
              onChange={(e) => setReagendaDate(e.target.value)}
              className="w-full bg-white border border-[#E2DFD7] rounded-none p-2.5 text-xs font-mono text-[#161616] outline-none focus:border-[#161616]"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setRelativeDays(1)}
              className="px-2.5 py-1 bg-white border border-[#E2DFD7] rounded-none text-[10px] font-mono font-bold text-[#161616] cursor-pointer hover:bg-[#FAF8F5] uppercase tracking-wider"
            >
              Mañana
            </button>
            <button
              type="button"
              onClick={() => setRelativeDays(2)}
              className="px-2.5 py-1 bg-white border border-[#E2DFD7] rounded-none text-[10px] font-mono font-bold text-[#161616] cursor-pointer hover:bg-[#FAF8F5] uppercase tracking-wider"
            >
              En 2 días
            </button>
          </div>

          <div className="space-y-1 pt-2">
            <label className="text-[10px] font-mono font-bold uppercase text-[#76746E] tracking-wider block">
              Motivo / Razón del Reagendamiento <span className="text-[#D9381E]">*</span>
            </label>
            <div className="flex flex-wrap gap-1.5 mb-1.5">
              {QUICK_REASONS.map((motivo) => (
                <button
                  key={motivo}
                  type="button"
                  onClick={() => setReagendaNotes(motivo)}
                  className="px-2 py-1 bg-white hover:bg-[#FAF8F5] border border-[#E2DFD7] text-[10px] font-mono text-[#161616] cursor-pointer shadow-xs"
                >
                  + {motivo}
                </button>
              ))}
            </div>
            <textarea
              value={reagendaNotes}
              onChange={(e) => setReagendaNotes(e.target.value)}
              placeholder="Escribe la razón detallada de por qué se reagendó la entrega (obligatorio)..."
              rows={2}
              className="w-full bg-white border border-[#E2DFD7] rounded-none p-2 text-xs font-mono text-[#161616] outline-none focus:border-[#161616]"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-4 border-t border-[#E2DFD7]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-[#E2DFD7] bg-white text-[#161616] font-mono font-bold text-xs rounded-none cursor-pointer hover:bg-[#FAF8F5] uppercase tracking-wider"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onSave}
            className="px-4 py-2 bg-[#D9381E] hover:bg-[#b82e18] text-white font-mono font-bold text-xs rounded-none cursor-pointer shadow-xs uppercase tracking-wider border-0"
          >
            Guardar Reagenda
          </button>
        </div>
      </div>
    </div>
  );
};
