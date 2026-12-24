import React from 'react';
import type { AlegraCatalogsState } from '../types/electronicInvoicing.types';

interface AlegraOptionsFieldsProps {
  catalogs: AlegraCatalogsState;
  numberTemplateId: string;
  defaultBankAccountId: string;
  stampActive: boolean;
  loadingCatalogs?: boolean;
  onChangeNumberTemplate: (value: string) => void;
  onChangeBankAccount: (value: string) => void;
  onChangeStampActive: (checked: boolean) => void;
  onReloadCatalogs?: () => void;
}

export const AlegraOptionsFields: React.FC<AlegraOptionsFieldsProps> = ({
  catalogs,
  numberTemplateId,
  defaultBankAccountId,
  stampActive,
  loadingCatalogs = false,
  onChangeNumberTemplate,
  onChangeBankAccount,
  onChangeStampActive,
  onReloadCatalogs,
}) => (
  <div className="bg-[#FAF8F3] border border-[#E2DFD7] p-4 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#161616] block">
          Opciones de Facturación en Alegra Colombia
        </span>
        {catalogs.company && (
          <span className="text-[11px] text-[#15803d] font-medium">
            Empresa conectada: {catalogs.company.name} ({catalogs.company.regime || 'Colombia'})
          </span>
        )}
      </div>
      {onReloadCatalogs && (
        <button
          type="button"
          onClick={onReloadCatalogs}
          disabled={loadingCatalogs}
          className="px-2.5 py-1 border border-[#E2DFD7] bg-white hover:bg-[#F3EFE6] text-[10px] font-bold uppercase tracking-wider text-[#161616] cursor-pointer"
        >
          {loadingCatalogs ? 'Cargando...' : 'Actualizar Catálogos'}
        </button>
      )}
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="space-y-1.5">
        <label className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B6862] block">
          Plantilla / Numeración DIAN (Opcional)
        </label>
        <select
          value={numberTemplateId}
          onChange={(e) => onChangeNumberTemplate(e.target.value)}
          className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none"
        >
          <option value="">— Usar plantilla predeterminada de Alegra —</option>
          {catalogs.numberTemplates.map((tpl) => (
            <option key={String(tpl.id)} value={String(tpl.id)}>
              {tpl.name} {tpl.prefix ? `(${tpl.prefix})` : ''} {tpl.isElectronic ? '· Electrónica DIAN' : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <label className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B6862] block">
          Caja / Banco para Marcar Pago de Contado
        </label>
        <select
          value={defaultBankAccountId}
          onChange={(e) => onChangeBankAccount(e.target.value)}
          className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none"
        >
          <option value="">— Detectar automáticamente Caja / Banco activo —</option>
          {catalogs.bankAccounts.map((acc) => (
            <option key={String(acc.id)} value={String(acc.id)}>
              {acc.name} ({acc.type === 'cash' ? 'Efectivo' : 'Banco'})
            </option>
          ))}
        </select>
      </div>
    </div>

    <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
      <input
        type="checkbox"
        checked={stampActive}
        onChange={(e) => onChangeStampActive(e.target.checked)}
        className="mt-0.5 accent-[#D9381E]"
      />
      <span className="text-xs text-[#161616] leading-snug">
        <strong>Timbrar ante la DIAN al enviar a Alegra</strong> (Desactívalo si deseas enviar la factura únicamente como <em>Borrador / Sin emisión</em> para revisarla en Alegra antes de timbrarla).
      </span>
    </label>
  </div>
);
