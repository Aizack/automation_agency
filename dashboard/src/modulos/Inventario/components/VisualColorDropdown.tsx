import React, { useEffect, useRef, useState } from 'react';

export const VisualColorDropdown: React.FC<{
  selectedColor: string;
  colors: Array<{ id: string; name: string; value: string; preview: string; isCustom?: boolean }>;
  onSelect: (colorName: string) => void;
  onOpenPaintNew: () => void;
  onEditColor: (item: { id: string; name: string; preview: string }) => void;
  onDeleteColor: (id: string) => void;
}> = ({ selectedColor, colors, onSelect, onOpenPaintNew, onEditColor, onDeleteColor }) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const currentItem =
    colors.find(
      (c) =>
        c.value.toLowerCase() === (selectedColor || '').toLowerCase() ||
        c.name.toLowerCase() === (selectedColor || '').toLowerCase()
    ) || { name: selectedColor || 'Negro', preview: '#000000' };

  return (
    <div className="relative w-full" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full bg-white border border-[#E2DFD7] hover:border-[#161616] p-2 text-xs text-[#161616] font-bold outline-none cursor-pointer flex items-center justify-between transition rounded-none shadow-2xs"
      >
        <div className="flex items-center gap-2 overflow-hidden">
          <span
            className="w-3.5 h-3.5 border border-[#E2DFD7] shrink-0 rounded-none shadow-2xs"
            style={{ background: currentItem.preview }}
          />
          <span className="truncate">{currentItem.name}</span>
        </div>
        <span className="material-symbols-outlined text-[16px] text-[#6B6862]">
          {isOpen ? 'expand_less' : 'expand_more'}
        </span>
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-[#E2DFD7] shadow-xl z-50 max-h-60 overflow-y-auto p-1.5 space-y-1 rounded-none custom-scrollbar">
          <div className="text-[10px] font-bold text-[#6B6862] uppercase px-2 py-1 tracking-wider border-b border-[#E2DFD7]">
            Colores Disponibles
          </div>

          <div className="space-y-0.5 max-h-40 overflow-y-auto custom-scrollbar">
            {colors.map((c) => (
              <div
                key={c.id}
                onClick={() => {
                  onSelect(c.name);
                  setIsOpen(false);
                }}
                className={`flex items-center justify-between p-2 cursor-pointer transition text-xs font-semibold rounded-none ${
                  (selectedColor || '').toLowerCase() === c.name.toLowerCase()
                    ? 'bg-[#FAF8F5] text-[#D9381E] font-bold border-l-2 border-l-[#D9381E]'
                    : 'text-[#161616] hover:bg-[#F6F4EE]'
                }`}
              >
                <div className="flex items-center gap-2.5 truncate">
                  <span
                    className="w-3.5 h-3.5 border border-[#E2DFD7] shrink-0 rounded-none shadow-2xs"
                    style={{ background: c.preview }}
                  />
                  <span className="truncate">{c.name}</span>
                </div>

                {c.isCustom && (
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onEditColor(c);
                      }}
                      className="p-1 text-[#6B6862] hover:text-[#161616] hover:bg-[#EAE7DE] rounded-none cursor-pointer border-0 bg-transparent flex items-center transition"
                      title="Editar este color"
                    >
                      <span className="material-symbols-outlined text-[13px]">edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteColor(c.id)}
                      className="p-1 text-[#D9381E] hover:bg-[#FCE8E6] rounded-none cursor-pointer border-0 bg-transparent flex items-center transition"
                      title="Eliminar este color"
                    >
                      <span className="material-symbols-outlined text-[13px]">delete</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="pt-1.5 border-t border-[#E2DFD7]">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onOpenPaintNew();
              }}
              className="w-full py-2 px-2 bg-[#FAF8F5] hover:bg-[#F6F4EE] text-[#D9381E] border border-dashed border-[#D9381E] font-bold text-[11px] uppercase tracking-wider rounded-none transition cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
            >
              <span className="material-symbols-outlined text-[15px]">palette</span>
              + Crear Nuevo Color (Paint)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
