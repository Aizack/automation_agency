import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

export const BarcodeSVG: React.FC<{ value: string; size?: 'sm' | 'md' }> = ({ value, size = 'md' }) => {
  const cleanValue = (value || '').toUpperCase().replace(/[^0-9A-Z\-\.\s]/g, '').trim();
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const svgNode = svgRef.current;
    if (!svgNode || !cleanValue) return;

    svgNode.innerHTML = '';
    JsBarcode(svgNode, cleanValue, {
      format: 'CODE128',
      displayValue: false,
      width: size === 'sm' ? 1.2 : 1.6,
      height: size === 'sm' ? 22 : 40,
      margin: 4,
      background: '#ffffff',
      lineColor: '#000000',
      fontSize: 12,
      textMargin: 0,
    });
  }, [cleanValue, size]);

  if (!cleanValue) return null;

  return (
    <div className="flex flex-col items-center gap-0.5 my-1">
      <svg
        ref={svgRef}
        width={size === 'sm' ? 120 : 170}
        height={size === 'sm' ? 24 : 44}
        viewBox={size === 'sm' ? '0 0 120 24' : '0 0 170 44'}
        className="bg-white p-0.5 rounded"
        aria-label={`Código de barras ${cleanValue}`}
      />
      <span className="text-[8px] font-mono tracking-widest text-on-surface-variant uppercase">
        {cleanValue}
      </span>
    </div>
  );
};
