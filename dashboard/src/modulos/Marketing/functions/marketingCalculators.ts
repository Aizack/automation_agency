import type { CreativeAngleKey, SkuViabilityItem } from '../types/marketing.types';

export const ANGLE_CONFIG: Record<
  CreativeAngleKey,
  {
    label: string;
    emoji: string;
    gradient: string;
    badgeBg: string;
    safetyNote: string;
    buildHook: (sku: SkuViabilityItem) => string;
    buildCopy: (sku: SkuViabilityItem) => string;
  }
> = {
  salud: {
    label: 'Salud y Cuidado',
    emoji: '🩺',
    gradient: 'linear-gradient(145deg, #065F46 0%, #0F766E 55%, #0B5CAD 100%)',
    badgeBg: '#34D399',
    safetyNote: 'Policy Meta OK (Prevención y confort sin promesas de cura)',
    buildHook: (s) => `Cuida tu bienestar con ${s.name.split(' ')[0]}`,
    buildCopy: (s) =>
      `${s.name}: comodidad y cuidado diario pensado para tu rutina sin promesas exageradas.`,
  },
  moda: {
    label: 'Moda y Estilo',
    emoji: '✨',
    gradient: 'linear-gradient(145deg, #1E1B4B 0%, #4338CA 55%, #7C3AED 100%)',
    badgeBg: '#C4B5FD',
    safetyNote: 'Policy Meta OK (Estética & Lifestyle)',
    buildHook: (s) => `Eleva tu estilo hoy · ${s.name.split(' ')[0]}`,
    buildCopy: () =>
      'Diseño actual que combina con tu outfit diario. Pide asesoría por WhatsApp o míralo en catálogo.',
  },
  nutricion: {
    label: 'Nutrición y Hábitos',
    emoji: '🥗',
    gradient: 'linear-gradient(145deg, #14532D 0%, #15803D 55%, #65A30D 100%)',
    badgeBg: '#A3E635',
    safetyNote: 'Policy Meta OK (Apoyo nutricional sin "resultado milagro")',
    buildHook: (s) => `Tu hábito inteligente: ${s.name.split(' ')[0]}`,
    buildCopy: () =>
      'Complementa tu rutina y energía diaria con respaldo real y envío directo a domicilio.',
  },
  gustos: {
    label: 'Gustos y Uso',
    emoji: '🎯',
    gradient: 'linear-gradient(145deg, #7C2D12 0%, #C2410C 55%, #EA580C 100%)',
    badgeBg: '#FDBA74',
    safetyNote: 'Policy Meta OK (Afinidad / Uso personal)',
    buildHook: (s) => `Hecho para tu ritmo · ${s.name.split(' ')[0]}`,
    buildCopy: (s) =>
      `Porque cada persona elige detalles distintos: conoce por qué ${s.name} es favorito hoy.`,
  },
  oferta: {
    label: 'Vitrina y Stock',
    emoji: '⚡',
    gradient: 'linear-gradient(145deg, #0F172A 0%, #0064E0 65%, #0284C7 100%)',
    badgeBg: '#FDE047',
    safetyNote: 'Policy Meta OK (Disponibilidad verificada)',
    buildHook: (s) =>
      s.availableStock <= 2 && s.productType !== 'service'
        ? `Última unidad: ${s.name}`
        : `Disponible hoy · $${s.effectivePrice.toLocaleString('es-CO')}`,
    buildCopy: (s) =>
      s.availableStock <= 2 && s.productType !== 'service'
        ? `Quedan ${s.availableStock} ud(s) en vitrina. Escríbenos hoy para apartarla.`
        : 'Stock real disponible para entrega rápida o asesoría directa por WhatsApp.',
  },
};

export function checkClientMetaPolicy(text: string): {
  blocked: boolean;
  reason: string;
} {
  const s = String(text || '');
  if (/\b(sabemos que tienes|sufres de|tu acn[eé]|tu dolor|tienes dolores)\b/i.test(s)) {
    return {
      blocked: true,
      reason: 'Riesgo "Atributos Personales": evita dirigirte afirmando dolencias del usuario.',
    };
  }
  if (/\b(cura|curan|elimina tu dolor|100% garantizado|en 24\s*h)/i.test(s)) {
    return {
      blocked: true,
      reason: 'Riesgo "Salud / Resultados Poco Realistas": evita prometer curas rápidas.',
    };
  }
  return { blocked: false, reason: '' };
}

/**
 * Renderiza en Canvas del navegador una pieza lista PNG (4:5 o 9:16) a $0 CPU VPS,
 * combinando foto real del producto (si permite CORS) + fondo del ángulo + precio + gancho.
 */
export async function renderCreativeSlidePngBase64(opts: {
  brandName: string;
  angle: CreativeAngleKey;
  format: 'post' | 'carousel' | 'reel' | 'story' | 'wa_status';
  hook: string;
  copy: string;
  sku?: SkuViabilityItem | null;
}): Promise<string> {
  const isFeed = opts.format === 'post' || opts.format === 'carousel';
  const width = 1080;
  const height = isFeed ? 1350 : 1920;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Fondo gradiente acorde al ángulo
  const grad = ctx.createLinearGradient(0, 0, width, height);
  if (opts.angle === 'salud') {
    grad.addColorStop(0, '#065F46');
    grad.addColorStop(1, '#0B5CAD');
  } else if (opts.angle === 'moda') {
    grad.addColorStop(0, '#1E1B4B');
    grad.addColorStop(1, '#7C3AED');
  } else if (opts.angle === 'nutricion') {
    grad.addColorStop(0, '#14532D');
    grad.addColorStop(1, '#65A30D');
  } else if (opts.angle === 'gustos') {
    grad.addColorStop(0, '#7C2D12');
    grad.addColorStop(1, '#EA580C');
  } else {
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(1, '#0284C7');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Marca superior
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(opts.brandName.toUpperCase(), width / 2, isFeed ? 110 : 280);

  // Intentar dibujar foto real del producto en el centro
  const boxSize = 540;
  const boxX = (width - boxSize) / 2;
  const boxY = isFeed ? 220 : 420;

  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxSize, boxSize, 40);
  ctx.fill();

  if (opts.sku?.imageUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = opts.sku!.imageUrl!;
      });
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(boxX + 24, boxY + 24, boxSize - 48, boxSize - 48, 28);
      ctx.clip();
      ctx.drawImage(img, boxX + 24, boxY + 24, boxSize - 48, boxSize - 48);
      ctx.restore();
    } catch {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 32px sans-serif';
      ctx.fillText(opts.sku.name.slice(0, 28), width / 2, boxY + boxSize / 2);
    }
  } else if (opts.sku) {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText(opts.sku.name.slice(0, 26), width / 2, boxY + boxSize / 2);
  }

  // Badge precio
  if (opts.sku) {
    const priceTxt = `$${opts.sku.effectivePrice.toLocaleString('es-CO')} COP`;
    ctx.fillStyle = ANGLE_CONFIG[opts.angle].badgeBg;
    ctx.beginPath();
    ctx.roundRect(width / 2 - 200, boxY + boxSize + 44, 400, 66, 33);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 32px monospace';
    ctx.fillText(priceTxt, width / 2, boxY + boxSize + 88);
  }

  // Titular / Gancho en zona segura central
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 48px sans-serif';
  const hookWords = (opts.hook || '').split(' ');
  let line = '';
  let y = boxY + boxSize + 190;
  for (const w of hookWords) {
    const test = line ? `${line} ${w}` : w;
    if (test.length > 26) {
      ctx.fillText(line, width / 2, y);
      line = w;
      y += 58;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, width / 2, y);

  // Copy corto inferior dentro de safe zone
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '500 30px sans-serif';
  ctx.fillText((opts.copy || '').slice(0, 62), width / 2, y + 80);

  return canvas.toDataURL('image/png');
}
