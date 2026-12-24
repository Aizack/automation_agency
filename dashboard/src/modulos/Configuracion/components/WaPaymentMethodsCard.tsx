import React, { useEffect, useState } from 'react';

interface WaPaymentConfigData {
  waPaymentKey: string;
  waPaymentLink: string;
  waPaymentQrUrl: string;
  waPaymentNotes: string;
}

interface WaPaymentMethodsCardProps {
  clientId: string;
}

function getAuthHeaders(): Record<string, string> {
  const token =
    localStorage.getItem('auth_token') ||
    localStorage.getItem('token') ||
    localStorage.getItem('emp_token') ||
    '';
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const WaPaymentMethodsCard: React.FC<WaPaymentMethodsCardProps> = ({ clientId }) => {
  const [waPaymentKey, setWaPaymentKey] = useState('');
  const [waPaymentLink, setWaPaymentLink] = useState('');
  const [waPaymentQrUrl, setWaPaymentQrUrl] = useState('');
  const [waPaymentNotes, setWaPaymentNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    const loadConfig = async () => {
      try {
        setLoading(true);
        const res = await fetch(`/api/clients/${clientId}/wa-payment-config`, {
          headers: getAuthHeaders(),
        });
        const json = await res.json();
        if (!active || !json?.success || !json.config) return;
        const cfg = json.config as WaPaymentConfigData;
        setWaPaymentKey(cfg.waPaymentKey || '');
        setWaPaymentLink(cfg.waPaymentLink || '');
        setWaPaymentQrUrl(cfg.waPaymentQrUrl || '');
        setWaPaymentNotes(cfg.waPaymentNotes || '');
      } catch {
        // Silencioso en carga inicial
      } finally {
        if (active) setLoading(false);
      }
    };
    loadConfig();
    return () => {
      active = false;
    };
  }, [clientId]);

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setStatusMsg(null);
    try {
      setSaving(true);
      const res = await fetch(`/api/clients/${clientId}/wa-payment-config`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          waPaymentKey,
          waPaymentLink,
          waPaymentQrUrl,
          waPaymentNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'No se pudo guardar la configuración de cobro.');
      }
      setStatusMsg({
        type: 'ok',
        text: 'Medios de cobro libres guardados. El bot ya los comparte en pedidos y métodos de pago.',
      });
    } catch (err: unknown) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error guardando configuración.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    try {
      setUploadingQr(true);
      const formData = new FormData();
      formData.append('qr', file);
      const res = await fetch(`/api/clients/${clientId}/wa-payment-qr`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Error subiendo imagen QR.');
      }
      setWaPaymentQrUrl(json.qrUrl || '');
      setStatusMsg({
        type: 'ok',
        text: 'Imagen QR cargada. WhatsApp la enviará automáticamente al cliente tras crear su pedido.',
      });
    } catch (err: unknown) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo subir el código QR.',
      });
    } finally {
      setUploadingQr(false);
      e.target.value = '';
    }
  };

  const handleClearQr = async () => {
    setWaPaymentQrUrl('');
    try {
      await fetch(`/api/clients/${clientId}/wa-payment-config`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ waPaymentQrUrl: '' }),
      });
      setStatusMsg({ type: 'ok', text: 'Imagen QR removida.' });
    } catch {}
  };

  return (
    <div className="bg-white border border-[#E2DFD7] rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E2DFD7]/70 pb-4">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#C84B31] font-bold">
            Cobro Flexible en WhatsApp
          </span>
          <h4 className="text-xl font-display font-normal text-[#1C1B1A] mt-0.5">
            Llave Bre-B / BanRep, Código QR o Link de Pago Libre
          </h4>
          <p className="text-xs text-[#6E6B65] mt-1">
            Configura con total libertad cómo quieres que tu bot cobre por WhatsApp (sin amarrarte a una sola pasarela). El asistente enviará estos medios junto a tus cuentas bancarias al crear un pedido.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="text-xs text-[#6E6B65] py-4">Cargando configuración de cobro...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#1C1B1A] mb-1.5">
                Llave Bre-B / BanRep / Nequi / Daviplata
              </label>
              <input
                type="text"
                value={waPaymentKey}
                onChange={(e) => setWaPaymentKey(e.target.value)}
                placeholder="Ej: @mitienda, 3001234567 o correo llave"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2DFD7] bg-[#FAF8F3] text-xs text-[#1C1B1A] focus:outline-none focus:border-[#C84B31]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#1C1B1A] mb-1.5">
                Link de Pago Externo (Wompi, MercadoPago, PayU, Bold, etc.)
              </label>
              <input
                type="url"
                value={waPaymentLink}
                onChange={(e) => setWaPaymentLink(e.target.value)}
                placeholder="https://checkout.tu-pasarela.com/tu-comercio"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2DFD7] bg-[#FAF8F3] text-xs text-[#1C1B1A] focus:outline-none focus:border-[#C84B31]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#1C1B1A] mb-1.5">
                Instrucciones adicionales para el cliente
              </label>
              <textarea
                rows={3}
                value={waPaymentNotes}
                onChange={(e) => setWaPaymentNotes(e.target.value)}
                placeholder="Ej: Aceptamos Bre-B al instante sin costo adicional o abono del 50% para iniciar pedido."
                className="w-full px-3.5 py-2 rounded-xl border border-[#E2DFD7] bg-[#FAF8F3] text-xs text-[#1C1B1A] focus:outline-none focus:border-[#C84B31]"
              />
            </div>
          </div>

          <div className="space-y-4">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#1C1B1A]">
              Imagen de Código QR (Bancolombia, Bre-B, Nequi, Daviplata)
            </label>
            <div className="border border-dashed border-[#D4CFC4] bg-[#FAF8F3] rounded-2xl p-4 flex flex-col items-center justify-center gap-3 min-h-[180px]">
              {waPaymentQrUrl ? (
                <>
                  <img
                    src={waPaymentQrUrl}
                    alt="Código QR de pago configurado"
                    className="max-h-36 rounded-xl border border-[#E2DFD7] bg-white p-1 object-contain"
                  />
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-1.5 rounded-lg bg-[#161616] text-white text-[11px] font-semibold cursor-pointer">
                      Cambiar QR
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleQrUpload}
                        className="hidden"
                        disabled={uploadingQr}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleClearQr}
                      className="px-3 py-1.5 rounded-lg border border-[#E2DFD7] bg-white text-[#D9381E] text-[11px] font-semibold cursor-pointer"
                    >
                      Quitar QR
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-3xl text-[#C84B31]">qr_code_2</span>
                  <p className="text-[11px] text-[#6E6B65] text-center max-w-xs m-0">
                    Sube la imagen de tu QR oficial. WhatsApp la enviará al cliente cuando pida pagar.
                  </p>
                  <label className="px-4 py-2 rounded-xl bg-[#C84B31] hover:bg-[#A83B25] text-white text-xs font-bold cursor-pointer">
                    {uploadingQr ? 'Subiendo QR...' : 'Subir Imagen QR'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleQrUpload}
                      className="hidden"
                      disabled={uploadingQr}
                    />
                  </label>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {statusMsg && (
        <div
          className={`p-3 rounded-xl text-xs font-medium border ${
            statusMsg.type === 'ok'
              ? 'bg-[#f0fdf4] border-[#15803d]/30 text-[#14532d]'
              : 'bg-[#fef2f2] border-[#D9381E]/30 text-[#991b1b]'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="flex justify-end pt-2 border-t border-[#E2DFD7]/60">
        <button
          type="button"
          onClick={() => handleSave()}
          disabled={saving || loading}
          className="px-5 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {saving ? 'Guardando...' : 'Guardar Medios de Cobro WhatsApp'}
        </button>
      </div>
    </div>
  );
};
