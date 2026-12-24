import React, { useEffect, useState } from 'react';
import type {
  CardHolderInput,
  CompanyBillingDefaults,
  EpaycoPublicConfig,
  FeedbackBannerState,
  SubscriptionTier,
  ThreeDsChallengeState,
} from '../types/subscription.types';
import { runEpayco3dsChallenge, tokenizeCardInBrowser } from '../functions/epaycoTokenizer';
import { startAutoTrialApi, verifyTrial3dsApi } from '../functions/subscriptionApi';

interface DavipayTrialCardFormProps {
  clientId: string;
  selectedTier: SubscriptionTier;
  hasDian?: boolean;
  consentAccepted: boolean;
  epaycoPublicCfg: EpaycoPublicConfig | null;
  companyProfile?: CompanyBillingDefaults | null;
  submitting: boolean;
  setSubmitting: (val: boolean) => void;
  setFeedback: (val: FeedbackBannerState | null) => void;
  onTrialActivated: () => Promise<void>;
  formatCop: (val: number | null | undefined) => string;
}

function detectDisplayBrand(rawCard: string): 'VISA' | 'MASTERCARD' | 'AMEX' | 'DINERS' | null {
  const digits = rawCard.replace(/\D/g, '');
  if (/^4/.test(digits)) return 'VISA';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'MASTERCARD';
  if (/^3[47]/.test(digits)) return 'AMEX';
  if (/^3(?:0[0-5]|[68])/.test(digits)) return 'DINERS';
  return null;
}

function formatCardDigits(rawCard: string): string {
  const digits = rawCard.replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiryInput(raw: string, prev: string): string {
  let digits = raw.replace(/\D/g, '');
  // Soportar autocompletado tipo MMYYYY (ej. 122027 -> 1227)
  if (digits.length === 6) {
    digits = `${digits.slice(0, 2)}${digits.slice(4, 6)}`;
  }
  digits = digits.slice(0, 4);

  if (raw.length < prev.length && prev.endsWith(' / ') && digits.length === 2) {
    digits = digits.slice(0, 1);
  }
  if (digits.length === 0) return '';
  if (digits.length === 1) {
    return Number(digits) > 1 ? `0${digits} / ` : digits;
  }
  if (digits.length === 2) {
    return raw.length < prev.length ? digits : `${digits} / `;
  }
  return `${digits.slice(0, 2)} / ${digits.slice(2)}`;
}

function buildDefaultHolder(companyProfile?: CompanyBillingDefaults | null): CardHolderInput {
  if (!companyProfile) {
    return { name: '', lastName: '', docType: 'CC', docNumber: '', email: '', phone: '' };
  }
  const full = (companyProfile.contactName || companyProfile.businessName || '').trim();
  const parts = full.split(/\s+/).filter(Boolean);
  const firstName = parts[0] || companyProfile.businessName || '';
  const restName = parts.slice(1).join(' ') || (companyProfile.businessName ? companyProfile.businessName : 'Empresa');
  const isJuridica = companyProfile.personType.includes('jurid');
  return {
    name: firstName,
    lastName: restName,
    docType: isJuridica ? 'NIT' : 'CC',
    docNumber: companyProfile.nit || '',
    email: companyProfile.email || '',
    phone: (companyProfile.phone || '').replace(/\D/g, ''),
  };
}

export const DavipayTrialCardForm: React.FC<DavipayTrialCardFormProps> = ({
  clientId,
  selectedTier,
  hasDian = false,
  consentAccepted,
  epaycoPublicCfg,
  companyProfile,
  submitting,
  setSubmitting,
  setFeedback,
  onTrialActivated,
  formatCop,
}) => {
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [useCompanyBilling, setUseCompanyBilling] = useState(true);
  const [editBillingManually, setEditBillingManually] = useState(false);

  const [holder, setHolder] = useState<CardHolderInput>(() => buildDefaultHolder(companyProfile));
  const [pending3ds, setPending3ds] = useState<ThreeDsChallengeState | null>(null);

  useEffect(() => {
    if (useCompanyBilling && companyProfile) {
      setHolder(buildDefaultHolder(companyProfile));
    }
  }, [useCompanyBilling, companyProfile]);

  const missingCompanyField = !holder.name.trim() || !holder.docNumber.trim() || !holder.email.trim() || !holder.phone.trim();
  const showHolderInputs = !useCompanyBilling || editBillingManually || missingCompanyField;
  const activeBrand = detectDisplayBrand(cardNumber);

  const updateHolder = <K extends keyof CardHolderInput>(key: K, val: CardHolderInput[K]) => {
    setHolder((prev) => ({ ...prev, [key]: val }));
  };

  const handleVerify3ds = async (stateToVerify?: ThreeDsChallengeState, refPaycoOverride?: string) => {
    const target = stateToVerify || pending3ds;
    if (!target) return;
    try {
      setSubmitting(true);
      const vJson = await verifyTrial3dsApi({
        clientId,
        referenceCode: target.referenceCode,
        transactionId: refPaycoOverride || target.transactionId,
      });
      if (!vJson.success) {
        throw new Error(vJson.error || 'No se pudo confirmar la verificación bancaria.');
      }
      if (vJson.status === 'trialing') {
        setPending3ds(null);
        setFeedback({ type: 'ok', text: vJson.message || 'Validación bancaria confirmada. Prueba de 14 días activada.' });
        await onTrialActivated();
        return;
      }
      setFeedback({
        type: 'err',
        text: 'Tu banco aún reporta la autorización pendiente. Completa la verificación en la ventana emergente e intenta de nuevo.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error verificando autorización 3DS';
      setFeedback({ type: 'err', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLaunchNative3dsModal = async (challenge: ThreeDsChallengeState) => {
    if (!challenge.rawTransactionData) return;
    const challengeOutcome = await runEpayco3dsChallenge({
      transactionData: challenge.rawTransactionData,
      isTest: challenge.isTest,
    });
    if (challengeOutcome.completed) {
      await handleVerify3ds(challenge, challengeOutcome.refPayco);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!consentAccepted) {
      setFeedback({ type: 'err', text: 'Debes aceptar las condiciones de renovación automática (Ley 1480 / SIC).' });
      return;
    }

    try {
      setSubmitting(true);
      const expDigits = expiry.replace(/\D/g, '');
      const expMonth = expDigits.slice(0, 2);
      const expYear = expDigits.length === 6 ? expDigits.slice(2, 6) : expDigits.slice(2, 4);

      const tokenizedCard = await tokenizeCardInBrowser({
        publicKey: epaycoPublicCfg?.publicKey || '',
        cardNumber: cardNumber.replace(/\D/g, ''),
        expMonth,
        expYear,
        cvc,
        holderName: `${holder.name} ${holder.lastName}`.trim(),
        holderEmail: holder.email,
      });

      setCardNumber('');
      setCvc('');

      const json = await startAutoTrialApi({
        clientId,
        planTier: selectedTier,
        hasDian: Boolean(hasDian),
        consentAccepted,
        tokenizedCard,
        holder,
      });

      if (!json.success) {
        throw new Error(json.error || 'No fue posible validar la tarjeta con la pasarela.');
      }

      if (json.requires3ds && json.referenceCode) {
        const challenge: ThreeDsChallengeState = {
          referenceCode: json.referenceCode,
          transactionId: json.transactionId || null,
          paymentUrl: json.paymentUrl || null,
          rawTransactionData: json.rawTransactionData || null,
          isTest: json.isTest !== false,
          amountCop: Number(json.microAuthAmountCop || epaycoPublicCfg?.microAuthAmountCop || 5000),
        };
        setPending3ds(challenge);
        setFeedback({
          type: 'ok',
          text: json.message || 'Completa la verificación bancaria 3D Secure en pantalla para activar tu prueba gratuita.',
          url: challenge.paymentUrl || undefined,
        });
        if (challenge.rawTransactionData?.['3DS'] || challenge.rawTransactionData?.['3ds']) {
          void handleLaunchNative3dsModal(challenge);
        }
        return;
      }

      setPending3ds(null);
      setFeedback({ type: 'ok', text: json.message || 'Prueba de 14 días activada ($0 hoy).' });
      await onTrialActivated();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error validando tarjeta en Davipay';
      setFeedback({ type: 'err', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-xs">
      {/* Barra superior con franquicias reconocidas y cifrado bancario */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFECE4]">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#161616]">
          <span className="material-symbols-outlined text-[16px] text-[#15803D]">lock</span>
          <span>Conexión cifrada Davipay / ePayco</span>
          {epaycoPublicCfg?.isTest && (
            <span className="ml-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
              Modo Pruebas
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {(['VISA', 'MASTERCARD', 'AMEX', 'DINERS'] as const).map((brand) => (
            <span
              key={brand}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold transition ${
                activeBrand === brand
                  ? 'border-[#D9381E] bg-[#D9381E]/10 text-[#D9381E]'
                  : 'border-[#E2DFD7] bg-[#FAF8F3] text-[#6B6862]'
              }`}
            >
              {brand}
            </span>
          ))}
        </div>
      </div>

      {/* Bloque principal de tarjeta con estética estándar fintech */}
      <div className="rounded-2xl border border-[#DFDCD3] bg-[#FAF8F3] p-4 space-y-3">
        <div>
          <label className="block text-[11px] font-bold text-[#161616] mb-1">
            Número de tarjeta débito o crédito
          </label>
          <div className="relative">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="cc-number"
              placeholder="4575 6231 8229 0326"
              value={cardNumber}
              onChange={(e) => setCardNumber(formatCardDigits(e.target.value))}
              className="w-full pl-3.5 pr-20 py-2.5 rounded-xl border border-[#D4CFC4] bg-white font-mono text-sm text-[#161616] focus:outline-none focus:border-[#161616]"
              required
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-[#6B6862]">
              {activeBrand || '••••'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#161616] mb-1">
              Fecha de vencimiento
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="cc-exp"
              placeholder="MM / AA"
              maxLength={7}
              value={expiry}
              onChange={(e) => setExpiry((prev) => formatExpiryInput(e.target.value, prev))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4CFC4] bg-white font-mono text-sm text-center text-[#161616] focus:outline-none focus:border-[#161616]"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#161616] mb-1">CVC / CVV</label>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="cc-csc"
              placeholder="•••"
              maxLength={4}
              value={cvc}
              onChange={(e) => setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4CFC4] bg-white font-mono text-sm text-center text-[#161616] focus:outline-none focus:border-[#161616]"
              required
            />
          </div>
        </div>
      </div>

      {/* Datos de Facturación: por defecto empresa, editable manualmente */}
      <div className="rounded-2xl border border-[#E2DFD7] bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs font-bold text-[#161616] cursor-pointer">
            <input
              type="checkbox"
              checked={useCompanyBilling}
              onChange={(e) => {
                const checked = e.target.checked;
                setUseCompanyBilling(checked);
                if (checked && companyProfile) {
                  setHolder(buildDefaultHolder(companyProfile));
                  setEditBillingManually(false);
                } else {
                  setEditBillingManually(true);
                }
              }}
              className="accent-[#D9381E]"
            />
            <span>Facturar a nombre de mi empresa ({companyProfile?.businessName || 'registrada'})</span>
          </label>
          <button
            type="button"
            onClick={() => setEditBillingManually((prev) => !prev)}
            className="text-[11px] font-bold text-[#D9381E] hover:underline bg-transparent border-0 cursor-pointer"
          >
            {showHolderInputs ? 'Ocultar detalle' : 'Editar datos manualmente'}
          </button>
        </div>

        {!showHolderInputs ? (
          <div className="text-[11px] text-[#4E4B46] bg-[#FAF8F3] rounded-xl px-3 py-2 flex flex-wrap gap-x-4 gap-y-1">
            <span>
              <strong>Titular:</strong> {holder.name} {holder.lastName}
            </span>
            <span>
              <strong>{holder.docType}:</strong> {holder.docNumber}
            </span>
            <span>
              <strong>Correo:</strong> {holder.email}
            </span>
            <span>
              <strong>Celular:</strong> {holder.phone}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <input
              type="text"
              placeholder="Nombre o Razón Social *"
              value={holder.name}
              onChange={(e) => updateHolder('name', e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#D4CFC4] bg-[#FAF8F3] text-xs"
              required
            />
            <input
              type="text"
              placeholder="Apellido / Tipo societario *"
              value={holder.lastName}
              onChange={(e) => updateHolder('lastName', e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#D4CFC4] bg-[#FAF8F3] text-xs"
              required
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={holder.docType}
                onChange={(e) => updateHolder('docType', e.target.value)}
                className="px-2 py-2 rounded-xl border border-[#D4CFC4] bg-[#FAF8F3] text-xs"
              >
                <option value="CC">CC</option>
                <option value="NIT">NIT</option>
                <option value="CE">CE</option>
              </select>
              <input
                type="text"
                placeholder="Documento / NIT *"
                value={holder.docNumber}
                onChange={(e) => updateHolder('docNumber', e.target.value)}
                className="col-span-2 px-3 py-2 rounded-xl border border-[#D4CFC4] bg-[#FAF8F3] text-xs"
                required
              />
            </div>
            <input
              type="email"
              placeholder="Correo electrónico de facturación *"
              value={holder.email}
              onChange={(e) => updateHolder('email', e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#D4CFC4] bg-[#FAF8F3] text-xs"
              required
            />
            <input
              type="text"
              placeholder="Celular WhatsApp *"
              value={holder.phone}
              onChange={(e) => updateHolder('phone', e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-xl border border-[#D4CFC4] bg-[#FAF8F3] text-xs"
              required
            />
          </div>
        )}
      </div>

      {epaycoPublicCfg?.trialMicroAuthEnabled && (
        <p className="text-[11px] text-[#4E4B46] bg-[#FAF8F3] border border-[#E2DFD7] rounded-xl px-3 py-2 m-0">
          Para validar autenticidad bancaria (3D Secure), se realiza una micro-validación reembolsable de{' '}
          <strong>{formatCop(epaycoPublicCfg.microAuthAmountCop)}</strong> que se reversa automáticamente el mismo día.
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full py-3.5 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-sm font-bold cursor-pointer disabled:opacity-50 border-0 shadow-md flex items-center justify-center gap-2 transition"
      >
        <span className="material-symbols-outlined text-[18px]">verified_user</span>
        <span>{submitting ? 'Validando tarjeta con Davipay...' : 'Activar 14 días gratis ($0 hoy)'}</span>
      </button>

      {pending3ds && (
        <div className="p-4 rounded-2xl border-l-4 border-l-[#D9381E] bg-[#FFFDFB] border border-[#E2DFD7] text-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold uppercase tracking-wider text-[10px] text-[#D9381E] block">
                Verificación Bancaria 3D Secure Requerida
              </span>
              <p className="text-[#161616] mt-0.5 m-0">
                Referencia <span className="font-mono font-bold">{pending3ds.referenceCode}</span> · Validación{' '}
                {formatCop(pending3ds.amountCop)} (se reversa automáticamente al aprobar).
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              {(pending3ds.rawTransactionData?.['3DS'] != null || pending3ds.rawTransactionData?.['3ds'] != null) && (
                <button
                  type="button"
                  onClick={() => void handleLaunchNative3dsModal(pending3ds)}
                  disabled={submitting}
                  className="px-3 py-2 rounded-xl bg-[#161616] text-white font-bold text-[11px] cursor-pointer"
                >
                  Abrir Verificación 3DS
                </button>
              )}
              {pending3ds.paymentUrl && (
                <a
                  href={pending3ds.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-xl bg-[#161616] text-white font-bold text-[11px] no-underline"
                >
                  Completar en Banco →
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleVerify3ds()}
                disabled={submitting}
                className="px-3 py-2 rounded-xl bg-[#15803d] text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Verificando...' : 'Ya aprobé · Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
