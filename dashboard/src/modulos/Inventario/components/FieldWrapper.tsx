import React from 'react';

export const FieldWrapper: React.FC<{
  fieldId: string;
  label: string;
  hidden?: boolean;
  onToggleHidden?: (fieldId: string) => void;
  children: React.ReactNode;
}> = ({ fieldId, label, hidden = false, onToggleHidden, children }) => {
  if (hidden) return null;

  return (
    <div className="flex flex-col gap-1.5 relative group">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs text-on-surface-variant font-medium">{label}</label>
        {onToggleHidden && (
          <button
            type="button"
            onClick={() => onToggleHidden(fieldId)}
            className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-red-500/20 text-red-400 rounded transition cursor-pointer border-0 bg-transparent text-xs"
            title="Remover este campo"
          >
            <span className="material-symbols-outlined text-[14px]">close</span>
          </button>
        )}
      </div>
      {children}
    </div>
  );
};
