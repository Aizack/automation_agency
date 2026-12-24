import React, { useState, useEffect } from 'react';
import {
  ANGLE_CONFIG,
  checkClientMetaPolicy,
  renderCreativeSlidePngBase64,
} from '../functions/marketingCalculators';
import { marketingApi } from '../functions/marketingApi';
import type {
  CreativeAngleKey,
  CreativeFormatKey,
  SkuViabilityItem,
} from '../types/marketing.types';

interface MarketingStudioPanelProps {
  clientId: string;
  brandName: string;
  skus: SkuViabilityItem[];
  initialTray?: SkuViabilityItem[];
  initialCopy?: { hook?: string; primaryText?: string } | null;
  onAssetSaved: () => void;
  onNotify: (msg: string) => void;
}

export const MarketingStudioPanel: React.FC<MarketingStudioPanelProps> = ({
  clientId,
  brandName,
  skus,
  initialTray,
  initialCopy,
  onAssetSaved,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [trayIds, setTrayIds] = useState<string[]>([]);
  const [slideIdx, setSlideIdx] = useState(0);
  const [angle, setAngle] = useState<CreativeAngleKey>('oferta');
  const [format, setFormat] = useState<CreativeFormatKey>('reel');
  const [channel, setChannel] = useState<'instagram_fb' | 'instagram' | 'facebook' | 'whatsapp_status'>('instagram_fb');
  const [hookText, setHookText] = useState('');
  const [copyText, setCopyText] = useState('');
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [dragOver, setDragOver] = useState(false);

  // Remotion live player simulation state
  const [remotionPlaying, setRemotionPlaying] = useState(false);
  const [remotionFrame, setRemotionFrame] = useState(0);
  const [geminiPrompt, setGeminiPrompt] = useState('');
  const [busyAction, setBusyAction] = useState('');

  useEffect(() => {
    if (initialTray && initialTray.length > 0) {
      setTrayIds(initialTray.map((s) => s.id));
      setSlideIdx(0);
      if (initialCopy?.hook) setHookText(initialCopy.hook);
      if (initialCopy?.primaryText) setCopyText(initialCopy.primaryText);
    }
  }, [initialTray, initialCopy]);

  useEffect(() => {
    if (skus.length === 0) return;
    setTrayIds((prev) => {
      if (prev.length > 0) return prev;
      const preferred =
        skus.find((s) => s.availableStock > 2 || s.productType === 'service') || skus[0];
      setHookText((h) => h || ANGLE_CONFIG.oferta.buildHook(preferred));
      setCopyText((c) => c || ANGLE_CONFIG.oferta.buildCopy(preferred));
      return [preferred.id];
    });
  }, [skus]);

  const traySkus = trayIds
    .map((id) => skus.find((s) => s.id === id))
    .filter(Boolean) as SkuViabilityItem[];
  const activeSku = traySkus[slideIdx] || traySkus[0] || null;
  const filteredSkus = skus.filter(
    (s) => !search.trim() || s.name.toLowerCase().includes(search.toLowerCase())
  );

  // Remotion frame ticker
  useEffect(() => {
    if (!remotionPlaying || format !== 'reel') return;
    const totalFrames = Math.max(1, traySkus.length) * 90;
    const timer = window.setInterval(() => {
      setRemotionFrame((prev) => {
        const next = (prev + 6) % totalFrames;
        const nextSlide = Math.floor(next / 90);
        setSlideIdx(nextSlide);
        return next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [remotionPlaying, format, traySkus.length]);

  const applyAngleDefaults = (ang: CreativeAngleKey, sku: SkuViabilityItem | null) => {
    if (!sku) return;
    setHookText(ANGLE_CONFIG[ang].buildHook(sku));
    setCopyText(ANGLE_CONFIG[ang].buildCopy(sku));
  };

  const handleAddProduct = (skuId: string) => {
    if (!trayIds.includes(skuId)) {
      if (trayIds.length >= 5) {
        onNotify('Máximo 5 productos por carrusel/video para mantener retención.');
        return;
      }
      const next = [...trayIds, skuId];
      setTrayIds(next);
      const nextIdx = next.length - 1;
      setSlideIdx(nextIdx);
      if (next.length > 1 && format === 'post') setFormat('carousel');
      const skuObj = skus.find((s) => s.id === skuId) || null;
      applyAngleDefaults(angle, skuObj);
    }
  };

  const handleRemoveProduct = (skuId: string) => {
    const next = trayIds.filter((id) => id !== skuId);
    setTrayIds(next);
    const nextIdx = Math.max(0, Math.min(slideIdx, next.length - 1));
    setSlideIdx(nextIdx);
    const skuObj = next[nextIdx] ? skus.find((s) => s.id === next[nextIdx]) || null : null;
    applyAngleDefaults(angle, skuObj);
  };

  const handleSelectAngle = (ang: CreativeAngleKey) => {
    setAngle(ang);
    applyAngleDefaults(ang, activeSku);
  };

  const handleGenerateGeminiAngle = async () => {
    try {
      setBusyAction('gemini');
      const res = await marketingApi.generateAngleScene(clientId, {
        productIds: trayIds.length > 0 ? trayIds : skus.slice(0, 1).map((s) => s.id),
        angle,
        format,
      });
      if (res.generated.hook) setHookText(res.generated.hook);
      if (res.generated.primaryText) setCopyText(res.generated.primaryText);
      setGeminiPrompt(res.generated.imagePrompt);
      onNotify(`Copy y prompt visual generados con foto real (${res.generated.modelUsed}).`);
    } catch (err: any) {
      onNotify(`Error IA: ${err.message}`);
    } finally {
      setBusyAction('');
    }
  };

  const handleExportAndSave = async (publishNow: boolean) => {
    const policy = checkClientMetaPolicy(`${hookText} ${copyText}`);
    if (policy.blocked && publishNow) {
      onNotify(`Bloqueado por Policy Guardrail: ${policy.reason}`);
      return;
    }
    try {
      setBusyAction(publishNow ? 'publish' : 'save');
      const mediaUrls: string[] = [];

      // Renderizar PNGs desde Canvas local (0 carga al VPS) y subir a Cloudflare R2
      const targets = format === 'carousel' && traySkus.length > 1 ? traySkus : [activeSku];
      for (let i = 0; i < targets.length; i++) {
        const tSku = targets[i];
        const pngData = await renderCreativeSlidePngBase64({
          brandName,
          angle,
          format,
          hook: i === slideIdx || targets.length === 1 ? hookText : tSku ? ANGLE_CONFIG[angle].buildHook(tSku) : hookText,
          copy: i === slideIdx || targets.length === 1 ? copyText : tSku ? ANGLE_CONFIG[angle].buildCopy(tSku) : copyText,
          sku: tSku,
        });
        if (pngData) {
          const up = await marketingApi.uploadMediaBase64(clientId, {
            fileName: `mkt_${angle}_${format}_${Date.now()}_${i}.png`,
            base64Data: pngData,
            mimeType: 'image/png',
          });
          mediaUrls.push(up.url);
        }
      }

      const saved = await marketingApi.saveOrPublishAsset(clientId, {
        title: `${ANGLE_CONFIG[angle].label} · ${activeSku?.name || 'Campaña'}`,
        format,
        angle,
        productIds: trayIds,
        hookText,
        primaryText: copyText,
        mediaUrls,
        remotionSpec:
          format === 'reel'
            ? { durationSeconds: Math.max(1, traySkus.length) * 3, fps: 30, angle }
            : {},
        channel: format === 'wa_status' ? 'whatsapp_status' : channel,
        publishNow,
      });

      onAssetSaved();
      if (saved.warnings?.length) {
        onNotify(`Guardado (${saved.asset.status}): ${saved.warnings[0]}`);
      } else {
        onNotify(
          publishNow
            ? `Pieza enviada (${saved.asset.status}) y registrada en biblioteca.`
            : 'Pieza exportada a Cloudflare R2 y guardada como Kit / Planificador.'
        );
      }
    } catch (err: any) {
      onNotify(`Error guardando/publicando: ${err.message}`);
    } finally {
      setBusyAction('');
    }
  };

  const lowStockWarnings = traySkus.filter(
    (s) => s.productType !== 'service' && s.availableStock <= 2
  );
  const policyStatus = checkClientMetaPolicy(`${hookText} ${copyText}`);
  const angMeta = ANGLE_CONFIG[angle];
  const kenBurnsScale =
    format === 'reel' ? (1 + ((remotionFrame % 90) / 90) * 0.12).toFixed(3) : '1';
  const totalRemotionFrames = Math.max(1, traySkus.length) * 90;

  return (
    <div className="space-y-5">
      {/* FILA 1: IZQUIERDA PRODUCTOS ERP ===(arrastrar)===> DERECHA BANDEJA DROPZONE */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        <div className="md:col-span-5 ax-card p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold">1. Productos del ERP</h2>
              <p className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>
                Arrastra a la derecha o pulsa <code>+</code>
              </p>
            </div>
            <span className="ax-mono text-xs px-2 py-0.5 rounded-full font-semibold" style={{ backgroundColor: 'var(--ax-surface-soft)' }}>
              {skus.length} SKUs
            </span>
          </div>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar producto o servicio..."
            className="ax-input w-full px-3 py-1.5 text-xs"
          />

          <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1 flex-1">
            {filteredSkus.map((s) => {
              const inTray = trayIds.includes(s.id);
              return (
                <div
                  key={s.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', s.id)}
                  className="ax-inset p-2.5 flex items-center gap-2.5 cursor-grab active:cursor-grabbing"
                >
                  {s.imageUrl ? (
                    <img
                      src={s.imageUrl}
                      alt={s.name}
                      className="w-11 h-11 rounded-lg object-cover shrink-0 border"
                      style={{ borderColor: 'var(--ax-border)' }}
                    />
                  ) : (
                    <div
                      className="w-11 h-11 rounded-lg flex items-center justify-center font-bold text-xs shrink-0"
                      style={{ backgroundColor: 'var(--ax-info-soft)', color: 'var(--ax-info-fg)' }}
                    >
                      {s.name.substring(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold truncate">{s.name}</div>
                    <div className="flex items-center gap-1.5 mt-0.5 text-xs">
                      <span className="ax-mono font-semibold">${s.effectivePrice.toLocaleString('es-CO')}</span>
                      <span
                        className="px-1.5 py-0.5 rounded font-bold"
                        style={{
                          backgroundColor:
                            s.availableStock <= 2 && s.productType !== 'service'
                              ? 'var(--ax-danger-soft)'
                              : 'var(--ax-success-soft)',
                          color:
                            s.availableStock <= 2 && s.productType !== 'service'
                              ? 'var(--ax-danger-fg)'
                              : 'var(--ax-success-fg)',
                        }}
                      >
                        {s.productType === 'service' ? 'Servicio' : `${s.availableStock} uds`}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddProduct(s.id)}
                    className="ax-btn-soft px-2.5 py-1 text-xs shrink-0"
                  >
                    {inTray ? '✓' : '+'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* DROPZONE DERECHO */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const id = e.dataTransfer.getData('text/plain');
            if (id) handleAddProduct(id);
          }}
          className="md:col-span-7 ax-card p-4 flex flex-col justify-between gap-3 border-2 border-dashed transition"
          style={{ borderColor: dragOver ? 'var(--ax-primary)' : 'var(--ax-border-strong)' }}
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">2. Bandeja de Anuncio / Carrusel (Suelta aquí →)</h2>
                <div className="text-xs" style={{ color: 'var(--ax-text-muted)' }}>
                  {traySkus.length === 0
                    ? 'Arrastra productos desde la izquierda'
                    : traySkus.length === 1
                    ? 'Modo Producto Único (Imagen o Reel)'
                    : `Modo Multi-Producto (${traySkus.length} slides/escenas)`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTrayIds([]);
                  setSlideIdx(0);
                  setRemotionPlaying(false);
                }}
                className="ax-btn-soft px-2.5 py-1 text-xs"
              >
                Limpiar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {traySkus.map((s, idx) => (
                <div
                  key={s.id}
                  onClick={() => {
                    setSlideIdx(idx);
                    applyAngleDefaults(angle, s);
                  }}
                  className="p-2 rounded-[10px] border flex items-center gap-2 cursor-pointer"
                  style={{
                    backgroundColor: idx === slideIdx ? 'var(--ax-info-soft)' : 'var(--ax-surface-soft)',
                    borderColor: idx === slideIdx ? 'var(--ax-primary)' : 'var(--ax-border)',
                  }}
                >
                  {s.imageUrl ? (
                    <img src={s.imageUrl} alt={s.name} className="w-9 h-9 rounded-md object-cover shrink-0" />
                  ) : (
                    <div className="w-9 h-9 rounded-md bg-black/10 flex items-center justify-center text-xs font-bold shrink-0">
                      {idx + 1}
                    </div>
                  )}
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="font-bold truncate">
                      Slide {idx + 1}: {s.name}
                    </div>
                    <div className="ax-mono" style={{ color: 'var(--ax-text-muted)' }}>
                      ${s.effectivePrice.toLocaleString('es-CO')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveProduct(s.id);
                    }}
                    className="text-xs px-1.5 py-0.5 bg-transparent border-0 cursor-pointer font-bold"
                  >
                    ✕
                  </button>
                </div>
              ))}

              {traySkus.length < 5 && (
                <div
                  className="p-2.5 rounded-[10px] border border-dashed flex items-center justify-center text-xs text-center"
                  style={{ borderColor: 'var(--ax-border-strong)', color: 'var(--ax-text-muted)' }}
                >
                  + Arrastra otro producto aquí para Slide {traySkus.length + 1}
                </div>
              )}
            </div>
          </div>

          {lowStockWarnings.length > 0 && (
            <div
              className="p-2.5 rounded-lg text-xs font-medium"
              style={{ backgroundColor: 'var(--ax-danger-soft)', color: 'var(--ax-danger-fg)' }}
            >
              ⚠️ <strong>Alerta Stock:</strong> <em>{lowStockWarnings[0].name}</em> tiene{' '}
              {lowStockWarnings[0].availableStock} ud(s). Recomendar solo Estado WA / Orgánico local.
            </div>
          )}
        </div>
      </div>

      {/* FILA 2: CONTROLES ÁNGULO/COPY (7 cols) | REMOTION/PREVIEW EN VIVO (5 cols) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        <div className="md:col-span-7 ax-card p-4 space-y-3.5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold">3. Ángulo Creativo</span>
              <span
                className="text-xs ax-mono font-semibold"
                style={{ color: policyStatus.blocked ? 'var(--ax-danger)' : 'var(--ax-success)' }}
              >
                {policyStatus.blocked ? 'Alerta Policy Meta' : angMeta.safetyNote}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {(Object.keys(ANGLE_CONFIG) as CreativeAngleKey[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleSelectAngle(k)}
                  className="py-1.5 px-2 rounded-[10px] border text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: angle === k ? 'var(--ax-nav-active-bg)' : 'var(--ax-surface)',
                    color: angle === k ? 'var(--ax-nav-active-fg)' : 'var(--ax-text)',
                    borderColor: 'var(--ax-border-strong)',
                  }}
                >
                  {ANGLE_CONFIG[k].emoji} {ANGLE_CONFIG[k].label.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--ax-border)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold">4. Formato de Salida (Imagen · Slides · Remotion)</span>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as any)}
                className="ax-input px-2.5 py-1 text-xs font-semibold"
              >
                <option value="instagram_fb">Facebook + Instagram</option>
                <option value="instagram">Solo Instagram</option>
                <option value="facebook">Solo Facebook Page</option>
              </select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {(
                [
                  ['post', 'Imagen 4:5'],
                  ['carousel', 'Carrusel'],
                  ['reel', 'Video Remotion'],
                  ['story', 'Story 9:16'],
                  ['wa_status', 'Estado WA'],
                ] as Array<[CreativeFormatKey, string]>
              ).map(([fmtKey, lbl]) => (
                <button
                  key={fmtKey}
                  type="button"
                  onClick={() => {
                    setFormat(fmtKey);
                    if (fmtKey !== 'reel') setRemotionPlaying(false);
                  }}
                  className="py-2 px-2 rounded-[10px] border text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: format === fmtKey ? 'var(--ax-nav-active-bg)' : 'var(--ax-surface)',
                    color: format === fmtKey ? 'var(--ax-nav-active-fg)' : 'var(--ax-text)',
                    borderColor: 'var(--ax-border-strong)',
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 text-xs pt-1">
            <div>
              <div className="flex justify-between mb-1">
                <label className="font-semibold">Titular / Gancho (Slide {slideIdx + 1})</label>
                <span className="ax-mono font-semibold" style={{ color: hookText.length > 40 ? 'var(--ax-warning)' : 'var(--ax-success)' }}>
                  {hookText.length}/40
                </span>
              </div>
              <input
                type="text"
                value={hookText}
                onChange={(e) => setHookText(e.target.value)}
                className="ax-input w-full px-3 py-2"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label className="font-semibold">Copy Principal (Ideal ≤125–150 chars)</label>
                <span className="ax-mono font-semibold" style={{ color: copyText.length > 150 ? 'var(--ax-warning)' : 'var(--ax-success)' }}>
                  {copyText.length}/150
                </span>
              </div>
              <textarea
                rows={2}
                value={copyText}
                onChange={(e) => setCopyText(e.target.value)}
                className="ax-input w-full px-3 py-2"
              />
            </div>
          </div>

          {policyStatus.blocked && (
            <div className="p-2.5 rounded-lg text-xs" style={{ backgroundColor: 'var(--ax-danger-soft)', color: 'var(--ax-danger-fg)' }}>
              {policyStatus.reason}
            </div>
          )}

          <div className="ax-inset p-3 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSafeZones}
                  onChange={(e) => setShowSafeZones(e.target.checked)}
                />
                Mostrar Safe Zones Meta
              </label>
              <button
                type="button"
                disabled={busyAction === 'gemini'}
                onClick={() => void handleGenerateGeminiAngle()}
                className="ax-btn-soft px-3 py-1.5 text-xs"
              >
                {busyAction === 'gemini' ? 'Generando IA...' : '🪄 Sugerir Copy + Prompt Foto Real (Gemini)'}
              </button>
            </div>
            {geminiPrompt && (
              <div className="ax-mono text-xs p-2 rounded border" style={{ backgroundColor: 'var(--ax-surface)', borderColor: 'var(--ax-border)' }}>
                {geminiPrompt}
              </div>
            )}
          </div>
        </div>

        {/* DERECHA: LIVE PREVIEW / REMOTION */}
        <div className="md:col-span-5 flex flex-col items-center">
          <div className="relative w-full max-w-sm">
            <div
              className="ax-float-card px-3 py-1 rounded-full inline-flex items-center gap-1.5 text-xs font-bold absolute -top-3 right-3 z-20"
              style={{ backgroundColor: '#0064E0', color: '#FFFFFF', border: 0 }}
            >
              <span>{format === 'reel' ? (remotionPlaying ? '▶ Remotion Vivo' : '🎬 Remotion 9:16') : format === 'carousel' ? `🖼️ Slide ${slideIdx + 1}/${Math.max(1, traySkus.length)}` : format === 'wa_status' ? '🟢 Estado WA 9:16' : '📸 Feed 4:5'}</span>
            </div>

            <div className="ax-float-card p-3.5">
              {format === 'post' || format === 'carousel' ? (
                <div className="rounded-xl overflow-hidden border bg-white text-[#111827]" style={{ borderColor: 'var(--ax-border)' }}>
                  <div className="px-3 py-2 flex items-center justify-between border-b border-gray-100 text-xs font-bold">
                    <span>{brandName}</span>
                    <span className="ax-mono">
                      {traySkus.length > 0 ? `${slideIdx + 1}/${traySkus.length}` : '0/0'}
                    </span>
                  </div>
                  <div
                    className="relative aspect-[4/5] text-white flex flex-col items-center justify-between p-5 text-center"
                    style={{ background: angMeta.gradient }}
                  >
                    {showSafeZones && (
                      <div className="absolute inset-2.5 border-2 border-dashed border-white/60 pointer-events-none" />
                    )}
                    {activeSku && (
                      <span className="z-10 ax-mono font-bold px-2.5 py-1 rounded-full text-xs text-black" style={{ backgroundColor: angMeta.badgeBg }}>
                        ${activeSku.effectivePrice.toLocaleString('es-CO')} · {angMeta.label}
                      </span>
                    )}
                    <div className="z-10 rounded-2xl p-2 bg-white/15 backdrop-blur-sm">
                      {activeSku?.imageUrl ? (
                        <img src={activeSku.imageUrl} alt={activeSku.name} className="w-28 h-28 object-cover rounded-xl" />
                      ) : (
                        <div className="w-28 h-28 flex items-center justify-center text-sm font-bold">
                          {activeSku?.name || 'Arrastra un SKU'}
                        </div>
                      )}
                    </div>
                    <div className="z-10 text-base font-bold leading-snug">{hookText}</div>
                  </div>
                  <div className="p-3 text-xs leading-relaxed text-[#374151]">
                    <strong>{brandName}</strong> {copyText.slice(0, 140)}
                  </div>
                </div>
              ) : (
                <div
                  className="w-60 mx-auto rounded-2xl text-white relative overflow-hidden flex flex-col justify-between"
                  style={{ height: '396px', background: angMeta.gradient }}
                >
                  {showSafeZones && (
                    <div className="absolute top-0 inset-x-0 bg-black/30 border-b border-dashed border-white/50 flex items-center justify-center text-xs ax-mono z-20" style={{ height: '13%' }}>
                      14% Safe Top
                    </div>
                  )}
                  <div className="pt-14 px-4 flex justify-center z-10">
                    {activeSku && (
                      <span className="ax-mono font-bold px-2.5 py-1 rounded-full text-xs text-black" style={{ backgroundColor: angMeta.badgeBg }}>
                        ${activeSku.effectivePrice.toLocaleString('es-CO')}
                      </span>
                    )}
                  </div>
                  <div
                    className="my-auto flex flex-col items-center gap-3 px-4 z-10"
                    style={{ transform: `scale(${kenBurnsScale})`, transition: 'transform 100ms linear' }}
                  >
                    <div className="p-2 rounded-2xl bg-white/20 backdrop-blur-md shadow-xl">
                      {activeSku?.imageUrl ? (
                        <img src={activeSku.imageUrl} alt={activeSku.name} className="w-24 h-24 object-cover rounded-xl" />
                      ) : (
                        <div className="w-24 h-24 flex items-center justify-center text-xs font-bold text-center">
                          {activeSku?.name || 'Escena'}
                        </div>
                      )}
                    </div>
                    <div className="text-center text-sm font-bold leading-snug bg-black/45 px-3 py-1.5 rounded-lg">
                      {hookText}
                    </div>
                  </div>
                  <div className={`${showSafeZones ? 'pb-20' : 'pb-6'} px-4 text-center z-10`}>
                    <div className="inline-block bg-[#F59E0B] text-black font-bold px-3 py-1 rounded-full text-xs">
                      {copyText.slice(0, 56)}
                    </div>
                  </div>
                  {showSafeZones && (format === 'reel' || format === 'story') && (
                    <div
                      className="absolute bottom-0 inset-x-0 bg-black/30 border-t border-dashed border-white/50 flex items-end justify-center pb-1.5 text-xs ax-mono"
                      style={{ height: format === 'reel' ? '26%' : '18%' }}
                    >
                      {format === 'reel' ? '35% UI Reels Libre' : '20% Respuesta Libre'}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="ax-card mt-3 p-3 space-y-2 text-xs">
              {format === 'reel' ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setRemotionPlaying((p) => !p)}
                      className="ax-btn-primary px-3 py-1.5 text-xs"
                    >
                      {remotionPlaying ? '⏸ Pausar Remotion' : '▶ Play Remotion'}
                    </button>
                    <span className="ax-mono font-semibold">
                      {remotionFrame}f / {totalRemotionFrames}f
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--ax-border-strong)' }}>
                    <div
                      className="h-full transition-all duration-100"
                      style={{ width: `${Math.round((remotionFrame / totalRemotionFrames) * 100)}%`, backgroundColor: 'var(--ax-primary)' }}
                    />
                  </div>
                </>
              ) : format === 'carousel' ? (
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                    className="ax-btn-soft px-3 py-1 text-xs"
                  >
                    ◀ Anterior
                  </button>
                  <span className="ax-mono font-bold">
                    Slide {slideIdx + 1} / {Math.max(1, traySkus.length)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => Math.min(Math.max(0, traySkus.length - 1), i + 1))}
                    className="ax-btn-soft px-3 py-1 text-xs"
                  >
                    Siguiente ▶
                  </button>
                </div>
              ) : (
                <div className="text-center" style={{ color: 'var(--ax-text-muted)' }}>
                  Exportación PNG a Cloudflare R2 en 1 clic
                </div>
              )}
            </div>

            <div className="flex justify-between items-center mt-3 gap-2">
              <button
                type="button"
                disabled={busyAction !== ''}
                onClick={() => void handleExportAndSave(false)}
                className="ax-btn-soft flex-1 py-2.5 text-xs"
              >
                {busyAction === 'save' ? 'Subiendo a R2...' : 'Guardar Kit + Subir R2'}
              </button>
              <button
                type="button"
                disabled={busyAction !== ''}
                onClick={() => void handleExportAndSave(true)}
                className="px-4 py-2.5 rounded-xl font-bold text-xs shadow-md border-0 cursor-pointer"
                style={{ backgroundColor: '#F59E0B', color: '#111827' }}
              >
                {busyAction === 'publish' ? 'Enviando...' : format === 'wa_status' ? 'Enviar a mi WA ↗' : 'Publicar Meta ↗'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
