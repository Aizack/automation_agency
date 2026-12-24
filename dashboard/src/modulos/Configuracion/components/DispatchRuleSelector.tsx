import React from 'react';

interface DispatchRuleSelectorProps {
  autoSendOnSale: boolean;
  onChange: (autoSend: boolean) => void;
}

export const DispatchRuleSelector: React.FC<DispatchRuleSelectorProps> = ({
  autoSendOnSale,
  onChange,
}) => (
  <div className="bg-[#FAF8F3] border border-[#E2DFD7] p-4 space-y-2.5">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#161616]">
        Regla de Despacho desde POS
      </span>
      <span
        className={`text-[10px] font-bold uppercase px-2 py-0.5 border ${
          autoSendOnSale
            ? 'bg-[#FFF5F3] border-[#D9381E] text-[#D9381E]'
            : 'bg-white border-[#E2DFD7] text-[#15803d]'
        }`}
      >
        {autoSendOnSale ? 'Envío Automático Activo' : 'Manual por Defecto'}
      </span>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <button
        type="button"
        onClick={() => onChange(false)}
        className={`p-3 border text-left transition-all cursor-pointer ${
          !autoSendOnSale
            ? 'bg-white border-[#161616] shadow-xs'
            : 'bg-[#FAF8F3] border-[#E2DFD7] opacity-80 hover:opacity-100'
        }`}
      >
        <div className="flex items-center gap-2 mb-1">
          <span className="material-symbols-outlined text-base text-[#161616]">
            {!autoSendOnSale ? 'radio_button_checked' : 'radio_button_unchecked'}
          </span>
          <span className="text-xs font-bold text-[#161616]">Envío Manual (Por Defecto)</span>
        </div>
        <p className="text-[11px] text-[#6B6862] leading-relaxed">
          Las ventas en POS quedan guardadas en Frant ERP. El equipo decide qué factura enviar desde el botón en <strong>Facturación</strong>.
        </p>
      </button>

      <button
        type="button"
        onClick={() => onChange(true)}
        className={`p-3 border text-left transition-all cursor-pointer ${
          autoSendOnSale
            ? 'bg-white border-[#D9381E] shadow-xs'
            : 'bg-[#FAF8F3] border-[#E2DFD7] opacity-80 hover:opacity-100'
        }`}
      >
        <div className="flex items-center gap-2 mb-1">
          <span className="material-symbols-outlined text-base text-[#D9381E]">
            {autoSendOnSale ? 'radio_button_checked' : 'radio_button_unchecked'}
          </span>
          <span className="text-xs font-bold text-[#161616]">Envío Automático al Cobrar</span>
        </div>
        <p className="text-[11px] text-[#6B6862] leading-relaxed">
          Apenas se cree una venta nueva en POS, se enviará automáticamente en segundo plano al proveedor configurado.
        </p>
      </button>
    </div>
  </div>
);
