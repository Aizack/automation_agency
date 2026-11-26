import React from 'react';

export const renderGenderBadge = (rawGender: string): React.ReactNode => {
  if (!rawGender) {
    return <span className="text-xs text-[#6B6862] font-mono">—</span>;
  }
  const upper = rawGender.toUpperCase();
  if (upper.includes('HOMBRE') && !upper.includes('MUJER')) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">
        Hombre
      </span>
    );
  }
  if (upper.includes('MUJER') && !upper.includes('HOMBRE')) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider bg-pink-50 text-pink-700 border border-pink-200">
        Mujer
      </span>
    );
  }
  if (upper.includes('NIÑ') || upper.includes('INFANTIL') || upper.includes('KIDS')) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
        Infantil
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7]">
      {rawGender}
    </span>
  );
};
