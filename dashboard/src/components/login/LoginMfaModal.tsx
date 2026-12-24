import React from 'react';

export type MfaMethod = 'totp' | 'email' | 'backup';

interface LoginMfaModalProps {
  isOpen: boolean;
  availableMethods: string[];
  selectedMethod: MfaMethod;
  onSelectMethod: (method: MfaMethod) => void;
  code: string;
  onChangeCode: (value: string) => void;
  trustedDevice: boolean;
  onToggleTrustedDevice: (checked: boolean) => void;
  loading: boolean;
  error: string | null;
  successMsg: string | null;
  onSendOtp: (method: MfaMethod) => void;
  onVerify: () => void;
  onClose: () => void;
}

export const LoginMfaModal: React.FC<LoginMfaModalProps> = ({
  isOpen,
  availableMethods,
  selectedMethod,
  onSelectMethod,
  code,
  onChangeCode,
  trustedDevice,
  onToggleTrustedDevice,
  loading,
  error,
  successMsg,
  onSendOtp,
  onVerify,
  onClose,
}) => {
  if (!isOpen) return null;

  const showTotp = availableMethods.includes('totp') || availableMethods.length === 0;
  const showEmail = availableMethods.includes('email');
  const showBackup = availableMethods.includes('backup');

  return (
    <div className="fixed inset-0 z-50 modal-backdrop-glass flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-2xl sm:rounded-3xl bg-[#FAF8F3] border border-[#E2DFD7] p-5 sm:p-7 shadow-2xl space-y-4 sm:space-y-5 text-[#161616]">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-white border border-[#E2DFD7] text-[#D9381E] inline-flex items-center justify-center mx-auto shadow-sm">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
              />
            </svg>
          </div>
          <h3 className="font-serif text-2xl sm:text-3xl text-[#161616] font-normal m-0">
            Verificación en 2 pasos
          </h3>
          <p className="text-xs text-[#4A4742] m-0">
            Ingresa el código de seguridad para proteger la caja y facturación de tu negocio.
          </p>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#D9381E]/30 border-l-4 border-l-[#D9381E] text-[#B82B14] text-xs font-semibold">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#ECFDF5] border border-[#15803D]/30 border-l-4 border-l-[#15803D] text-[#15803D] text-xs font-semibold">
            {successMsg}
          </div>
        )}

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#E9E5DC] border border-[#E2DFD7] text-xs font-bold">
          {showTotp && (
            <button
              type="button"
              onClick={() => onSelectMethod('totp')}
              className={`py-2 rounded-lg cursor-pointer border-0 transition ${
                selectedMethod === 'totp'
                  ? 'bg-white text-[#161616] shadow-sm'
                  : 'bg-transparent text-[#4A4742]'
              }`}
            >
              🔑 App Auth
            </button>
          )}
          {showEmail && (
            <button
              type="button"
              onClick={() => onSelectMethod('email')}
              className={`py-2 rounded-lg cursor-pointer border-0 transition ${
                selectedMethod === 'email'
                  ? 'bg-white text-[#161616] shadow-sm'
                  : 'bg-transparent text-[#4A4742]'
              }`}
            >
              📧 Correo
            </button>
          )}
          {showBackup && (
            <button
              type="button"
              onClick={() => onSelectMethod('backup')}
              className={`py-2 rounded-lg cursor-pointer border-0 transition ${
                selectedMethod === 'backup'
                  ? 'bg-white text-[#161616] shadow-sm'
                  : 'bg-transparent text-[#4A4742]'
              }`}
            >
              🛡️ Respaldo
            </button>
          )}
        </div>

        {selectedMethod === 'totp' && (
          <div className="rounded-xl bg-white border border-[#E2DFD7] px-3 py-2.5 text-xs text-[#2F2D29] text-center font-medium">
            🔑 Abre Google Authenticator o Authy e ingresa el código actual de 6 dígitos.
          </div>
        )}

        {selectedMethod === 'email' && (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => onSendOtp('email')}
              disabled={loading}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-2 ${
                successMsg
                  ? 'bg-white border-[#161616] text-[#161616]'
                  : 'bg-[#161616] border-[#161616] text-white hover:bg-black'
              }`}
            >
              {loading
                ? 'Enviando código...'
                : successMsg
                  ? 'Reenviar código al correo'
                  : '📩 Solicitar / Enviar código al correo'}
            </button>
            <p className="text-[11px] text-[#6B6862] text-center m-0">
              Presiona el botón para recibir el código de 6 dígitos en tu bandeja de correo.
            </p>
          </div>
        )}

        <div>
          <label className="block font-mono text-[11px] font-bold text-[#6B6862] uppercase tracking-wider mb-1.5">
            {selectedMethod === 'backup'
              ? 'Código de respaldo (8 caracteres)'
              : 'Código de 6 dígitos'}
          </label>
          <input
            type="text"
            maxLength={selectedMethod === 'backup' ? 12 : 6}
            placeholder={selectedMethod === 'backup' ? 'A1B2C3D4' : '000 000'}
            value={code}
            onChange={(e) => onChangeCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onVerify();
              }
            }}
            className="w-full py-3.5 px-4 rounded-xl border border-[#D4CFC4] focus:border-[#161616] bg-white font-mono text-2xl font-bold text-center tracking-[0.35em] text-[#161616] outline-none"
          />
        </div>

        <label className="flex items-center gap-2.5 text-xs text-[#2F2D29] cursor-pointer">
          <input
            type="checkbox"
            checked={trustedDevice}
            onChange={(e) => onToggleTrustedDevice(e.target.checked)}
            className="accent-[#D9381E] cursor-pointer"
          />
          <span>Confiar en este equipo durante 30 días</span>
        </label>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-3 rounded-xl border border-[#E2DFD7] bg-white text-xs font-bold text-[#4A4742] hover:text-[#161616] cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onVerify}
            disabled={loading}
            className="flex-1 py-3 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-xs font-bold cursor-pointer border-0 transition"
          >
            {loading ? 'Verificando...' : 'Confirmar e ingresar →'}
          </button>
        </div>
      </div>
    </div>
  );
};
