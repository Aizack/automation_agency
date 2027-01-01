import React, { useEffect, useState } from 'react';
import { LegalDocsModal, type LegalDocTab } from './LegalDocsModal';
import { getStoredToken } from '../utils/api';
import {
  COOKIE_PREFERENCES_EVENT,
  getCookieConsentPreferences,
  saveCookieConsentPreferences,
} from '../utils/marketingTracking';

/**
 * Banner de Cookies y Privacidad en landing pública con consentimiento real:
 * - Aceptar todas (esenciales + analítica/marketing)
 * - Solo esenciales (rechaza rastreo opcional / Meta Pixel / UTM)
 * - Configurar (preferencias granulares)
 * Reabrible en cualquier momento desde el footer ("Preferencias de cookies").
 */
export const LegalConsentBanner: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const [marketingEnabled, setMarketingEnabled] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<LegalDocTab>('cookies');

  useEffect(() => {
    const existing = getCookieConsentPreferences();
    if (!existing) {
      setVisible(true);
    } else {
      setAnalyticsEnabled(existing.analytics);
      setMarketingEnabled(existing.marketing);
    }

    const handleOpenPrefs = () => {
      const current = getCookieConsentPreferences();
      setAnalyticsEnabled(Boolean(current?.analytics));
      setMarketingEnabled(Boolean(current?.marketing));
      setShowPrefs(true);
      setVisible(true);
    };
    window.addEventListener(COOKIE_PREFERENCES_EVENT, handleOpenPrefs);
    return () => window.removeEventListener(COOKIE_PREFERENCES_EVENT, handleOpenPrefs);
  }, []);

  const handleAcceptAll = () => {
    saveCookieConsentPreferences({ analytics: true, marketing: true });
    setAnalyticsEnabled(true);
    setMarketingEnabled(true);
    setShowPrefs(false);
    setVisible(false);
  };

  const handleEssentialOnly = () => {
    saveCookieConsentPreferences({ analytics: false, marketing: false });
    setAnalyticsEnabled(false);
    setMarketingEnabled(false);
    setShowPrefs(false);
    setVisible(false);
  };

  const handleSaveCustom = () => {
    saveCookieConsentPreferences({
      analytics: analyticsEnabled,
      marketing: marketingEnabled,
    });
    setShowPrefs(false);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <>
      <aside
        role="region"
        aria-label="Aviso de cookies y privacidad"
        className="fixed bottom-4 left-4 right-4 z-[90] max-w-4xl mx-auto bg-[#12141A]/95 text-white border border-white/15 rounded-2xl shadow-2xl backdrop-blur-md px-5 py-4 space-y-3.5"
      >
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="text-xs leading-relaxed text-gray-200">
            <span className="font-bold text-white">Cookies y Privacidad:</span> Usamos cookies técnicas esenciales para operar el sitio y, solo con tu permiso, cookies opcionales de analítica y medición publicitaria. Consulta nuestra{' '}
            <button
              type="button"
              onClick={() => { setModalTab('cookies'); setModalOpen(true); }}
              className="underline text-[#FF8C73] hover:text-white cursor-pointer bg-transparent border-0 p-0 font-semibold"
            >
              Política de Cookies
            </button>
            ,{' '}
            <button
              type="button"
              onClick={() => { setModalTab('privacidad'); setModalOpen(true); }}
              className="underline text-[#FF8C73] hover:text-white cursor-pointer bg-transparent border-0 p-0 font-semibold"
            >
              Privacidad (Ley 1581)
            </button>
            ,{' '}
            <button
              type="button"
              onClick={() => { setModalTab('reembolsos'); setModalOpen(true); }}
              className="underline text-[#FF8C73] hover:text-white cursor-pointer bg-transparent border-0 p-0 font-semibold"
            >
              Reembolsos y Retracto
            </button>{' '}
            y{' '}
            <button
              type="button"
              onClick={() => { setModalTab('terminos'); setModalOpen(true); }}
              className="underline text-[#FF8C73] hover:text-white cursor-pointer bg-transparent border-0 p-0 font-semibold"
            >
              Términos
            </button>.
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 w-full md:w-auto">
            <button
              type="button"
              onClick={() => setShowPrefs((v) => !v)}
              className="px-3 py-2 rounded-xl border border-white/25 bg-transparent hover:bg-white/10 text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              {showPrefs ? 'Ocultar' : 'Configurar'}
            </button>
            <button
              type="button"
              onClick={handleEssentialOnly}
              className="px-3.5 py-2 rounded-xl border border-white/30 bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              Solo esenciales
            </button>
            <button
              type="button"
              onClick={handleAcceptAll}
              className="px-4 py-2 rounded-xl bg-[#D9381E] hover:bg-[#b82b14] text-white text-xs font-bold border-0 cursor-pointer transition-colors"
            >
              Aceptar todas
            </button>
          </div>
        </div>

        {showPrefs && (
          <div className="pt-3 border-t border-white/15 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1">
              <div className="flex items-center justify-between font-bold text-white">
                <span>Esenciales</span>
                <span className="text-[10px] font-mono text-[#34D399] uppercase">Siempre activas</span>
              </div>
              <p className="text-[11px] text-gray-300 m-0 leading-snug">
                Sesión segura, tema visual, idioma y preferencia de cookies. No se pueden desactivar.
              </p>
            </div>

            <label className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1 cursor-pointer block">
              <div className="flex items-center justify-between font-bold text-white">
                <span>Analítica</span>
                <input
                  type="checkbox"
                  checked={analyticsEnabled}
                  onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                  className="accent-[#D9381E] w-4 h-4 cursor-pointer"
                />
              </div>
              <p className="text-[11px] text-gray-300 m-0 leading-snug">
                Nos ayuda a medir qué secciones son útiles y detectar errores de experiencia.
              </p>
            </label>

            <label className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1 cursor-pointer block">
              <div className="flex items-center justify-between font-bold text-white">
                <span>Medición publicitaria</span>
                <input
                  type="checkbox"
                  checked={marketingEnabled}
                  onChange={(e) => setMarketingEnabled(e.target.checked)}
                  className="accent-[#D9381E] w-4 h-4 cursor-pointer"
                />
              </div>
              <p className="text-[11px] text-gray-300 m-0 leading-snug">
                Atribución de anuncios (parámetros UTM / Meta Pixel). Desactivado hasta que lo autorices.
              </p>
            </label>

            <div className="sm:col-span-3 flex justify-end">
              <button
                type="button"
                onClick={handleSaveCustom}
                className="px-4 py-2 rounded-xl bg-white text-[#12141A] hover:bg-gray-100 text-xs font-bold border-0 cursor-pointer transition-colors"
              >
                Guardar mis preferencias
              </button>
            </div>
          </div>
        )}
      </aside>

      <LegalDocsModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        initialTab={modalTab}
      />
    </>
  );
};

interface LegalConsentModalProps {
  clientId: string;
}

/**
 * Modal de primera entrada al panel: verifica si la cuenta ya aceptó la versión
 * vigente de Términos, Habeas Data y Políticas de Seguridad/IA en BD.
 */
export const LegalConsentModal: React.FC<LegalConsentModalProps> = ({ clientId }) => {
  const [needsConsent, setNeedsConsent] = useState(false);
  const [checkedTerms, setCheckedTerms] = useState(false);
  const [checkedPrivacy, setCheckedPrivacy] = useState(false);
  const [checkedSecurity, setCheckedSecurity] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docModalTab, setDocModalTab] = useState<'terminos' | 'privacidad' | 'ia_transparency'>('terminos');

  useEffect(() => {
    let cancelled = false;
    const checkStatus = async () => {
      if (!clientId) return;
      const token = getStoredToken();
      if (!token) return;
      try {
        const res = await fetch(`/api/auth/legal-consent?clientId=${encodeURIComponent(clientId)}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data.success && data.accepted === false) {
          setNeedsConsent(true);
        }
      } catch {
        // No bloquear el panel si hay un fallo temporal de red
      }
    };
    checkStatus();
    return () => { cancelled = true; };
  }, [clientId]);

  const allChecked = checkedTerms && checkedPrivacy && checkedSecurity;

  const handleConfirm = async () => {
    setError('');
    if (!allChecked) {
      setError('Debes marcar las 3 casillas para continuar.');
      return;
    }
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    try {
      const res = await fetch('/api/auth/legal-consent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ accept_terms: true, clientId })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo registrar tu aceptación.');
      }
      setNeedsConsent(false);
    } catch (err: any) {
      setError(err.message || 'Error guardando la aceptación.');
    } finally {
      setSaving(false);
    }
  };

  if (!needsConsent) return null;

  return (
    <>
      <div className="fixed inset-0 z-[95] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white border border-[#E2DFD7] rounded-2xl max-w-lg w-full p-6 sm:p-7 shadow-2xl space-y-5">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#D9381E] font-bold mb-1">
              Cumplimiento Legal y Seguridad
            </p>
            <h2 className="text-xl font-bold text-[#141518]">
              Antes de comenzar, confirma nuestras políticas
            </h2>
            <p className="text-xs text-[#6B6862] mt-1 leading-relaxed">
              Para proteger tus datos y cumplir con la Ley 1581 de 2012 (Habeas Data), necesitamos tu autorización expresa por única vez.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div className="space-y-3 bg-[#FAF9F6] border border-[#E2DFD7] rounded-xl p-4">
            <label className="flex items-start gap-2.5 text-xs text-[#141518] cursor-pointer">
              <input
                type="checkbox"
                checked={checkedTerms}
                onChange={(e) => setCheckedTerms(e.target.checked)}
                className="mt-0.5 accent-[#D9381E] cursor-pointer"
              />
              <span>
                He leído y acepto los{' '}
                <button
                  type="button"
                  onClick={() => { setDocModalTab('terminos'); setDocModalOpen(true); }}
                  className="underline font-bold text-[#D9381E] bg-transparent border-0 p-0 cursor-pointer"
                >
                  Términos y Condiciones de Servicio
                </button>.
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-[#141518] cursor-pointer">
              <input
                type="checkbox"
                checked={checkedPrivacy}
                onChange={(e) => setCheckedPrivacy(e.target.checked)}
                className="mt-0.5 accent-[#D9381E] cursor-pointer"
              />
              <span>
                Autorizo el tratamiento de datos personales conforme a la{' '}
                <button
                  type="button"
                  onClick={() => { setDocModalTab('privacidad'); setDocModalOpen(true); }}
                  className="underline font-bold text-[#D9381E] bg-transparent border-0 p-0 cursor-pointer"
                >
                  Política de Privacidad y Tratamiento de Datos (Habeas Data)
                </button>.
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-[#141518] cursor-pointer">
              <input
                type="checkbox"
                checked={checkedSecurity}
                onChange={(e) => setCheckedSecurity(e.target.checked)}
                className="mt-0.5 accent-[#D9381E] cursor-pointer"
              />
              <span>
                Conozco y acepto las{' '}
                <button
                  type="button"
                  onClick={() => { setDocModalTab('ia_transparency'); setDocModalOpen(true); }}
                  className="underline font-bold text-[#D9381E] bg-transparent border-0 p-0 cursor-pointer"
                >
                  Políticas de Seguridad de la Información y Transparencia de IA
                </button>.
              </span>
            </label>
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={!allChecked || saving}
            className={`w-full py-3 px-4 rounded-xl font-mono text-xs font-bold uppercase tracking-wider border-0 transition-all ${
              allChecked && !saving
                ? 'bg-[#D9381E] hover:bg-[#b82b14] text-white cursor-pointer'
                : 'bg-[#E2DFD7] text-[#8A867E] cursor-not-allowed'
            }`}
          >
            {saving ? 'Guardando autorización...' : 'Aceptar y continuar al panel'}
          </button>
        </div>
      </div>

      <LegalDocsModal
        isOpen={docModalOpen}
        onClose={() => setDocModalOpen(false)}
        initialTab={docModalTab}
      />
    </>
  );
};
