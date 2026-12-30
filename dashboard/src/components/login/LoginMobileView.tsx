import React from 'react';
import { FrantLogo } from '../FrantLogo';
import { LANDING_ASSETS } from '../landing/frantLandingData';
import { COUNTRY_LIST } from './countryCodes';
import type { LoginSharedViewProps } from './LoginDesktopView';
import { buildWhatsAppSalesUrl } from '../../utils/marketingTracking';
import { PwaInstallButton } from '../../mobile/components/PwaInstallButton';

export const LoginMobileView: React.FC<LoginSharedViewProps> = ({
  isRegisterOpen,
  onSwitchMode,
  onBackToLanding,
  onOpenLegal,
  username,
  onChangeUsername,
  password,
  onChangePassword,
  showPassword,
  onToggleShowPassword,
  selectedCountry,
  onChangeSelectedCountry,
  isNumericPhone,
  error,
  loading,
  onSubmitLogin,
  regContactName,
  onChangeRegContactName,
  regBusinessName,
  onChangeRegBusinessName,
  regCategory,
  onChangeRegCategory,
  regCountry,
  onChangeRegCountry,
  regSelectedCountryObj,
  regUsername,
  onChangeRegUsername,
  regPhone,
  onChangeRegPhone,
  regEmail,
  onChangeRegEmail,
  regPassword,
  onChangeRegPassword,
  regAcceptTerms,
  onChangeRegAcceptTerms,
  regError,
  regSuccess,
  regLoading,
  onSubmitRegister,
}) => {
  const handleBackClick = (e: React.MouseEvent) => {
    if (onBackToLanding) {
      e.preventDefault();
      onBackToLanding();
    }
  };

  return (
    <div className="frant-scope min-h-screen w-full bg-[#FAF8F3] text-[#161616]">
      {/* Cabecera inmersiva móvil (rostro y sonrisa 100% visibles) */}
      <div className="relative h-[265px] overflow-hidden bg-[#141210]">
        <img
          src={LANDING_ASSETS.heroMobile}
          alt="Dueña de negocio conectada con Frant ERP"
          className="absolute inset-0 w-full h-full object-cover object-[50%_14%]"
        />
        <div className="m-top-grad absolute inset-0" />

        <div className="relative z-10 px-4 pt-4 flex items-center justify-between text-white">
          {onBackToLanding ? (
            <a
              href="/"
              onClick={handleBackClick}
              className="m-pill-top px-3 py-1.5 rounded-full text-xs font-semibold text-white no-underline"
            >
              ← frant.app
            </a>
          ) : (
            <span className="m-pill-top px-3 py-1.5 rounded-full text-xs font-semibold text-white">
              Frant ERP
            </span>
          )}
          <div className="flex items-center gap-1.5">
            <PwaInstallButton variant="login-chip" />
            <span className="m-pill-top px-3 py-1.5 rounded-full text-[11px] font-mono font-semibold text-[#34D399]">
              ● En línea
            </span>
          </div>
        </div>
      </div>

      {/* Hoja principal elevada */}
      <div className="m-card-sheet -mt-7 relative z-20 px-5 pt-5 pb-6 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <FrantLogo variant="light" size={32} />
              <span className="font-serif text-2xl text-[#161616] leading-none">Frant</span>
            </div>
            <span className="m-portal-pill px-2.5 py-1 rounded-md font-mono text-[10px] font-bold uppercase tracking-wider">
              Portal seguro
            </span>
          </div>
          <h1 className="font-serif text-[1.65rem] leading-[1.1] text-[#161616] font-normal pt-1 m-0">
            Bienvenido a tu negocio.{' '}
            <span className="italic text-[#D9381E]">Caja, stock y WhatsApp listos.</span>
          </h1>
        </div>

        {/* Tabs Pulgar */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[#E9E5DC] border border-[#E2DFD7]">
          <button
            type="button"
            onClick={() => onSwitchMode(false)}
            className={`py-2.5 rounded-lg text-xs cursor-pointer border-0 ${
              !isRegisterOpen
                ? 'font-bold bg-white text-[#161616] shadow-sm'
                : 'font-semibold bg-transparent text-[#4A4742]'
            }`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode(true)}
            className={`py-2.5 rounded-lg text-xs cursor-pointer border-0 ${
              isRegisterOpen
                ? 'font-bold bg-white text-[#161616] shadow-sm'
                : 'font-semibold bg-transparent text-[#4A4742]'
            }`}
          >
            Crear cuenta (14d)
          </button>
        </div>

        {!isRegisterOpen ? (
          <form onSubmit={onSubmitLogin} className="space-y-4">
            {error && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#D9381E]/30 border-l-4 border-l-[#D9381E] text-[#B82B14] text-xs font-semibold">
                {error}
              </div>
            )}

            <div>
              <label className="block font-mono text-[11px] font-bold text-[#2F2D29] uppercase tracking-wider mb-1.5">
                Usuario, correo o celular
              </label>
              <div className="flex border border-[#D4CFC4] rounded-xl bg-white overflow-hidden">
                <select
                  value={selectedCountry}
                  onChange={(e) => onChangeSelectedCountry(e.target.value)}
                  aria-label="Indicativo de país"
                  className="bg-[#F6F4EE] border-0 border-r border-[#E2DFD7] px-2.5 py-3 text-xs font-mono font-bold text-[#161616] outline-none"
                >
                  {COUNTRY_LIST.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.iso} +{c.code}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Ej. optica_central o 3116718652"
                  value={username}
                  onChange={(e) => onChangeUsername(e.target.value)}
                  autoComplete="username"
                  className="flex-1 py-3 px-3 text-base text-[#161616] outline-none min-w-0 border-0 bg-white"
                />
              </div>
              {username.trim() && (
                <div className="mt-1.5 flex items-center gap-2 px-3 py-1.5 bg-[#F6F4EE] border border-[#E2DFD7] rounded-lg text-[11px] text-[#2F2D29] font-mono">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isNumericPhone ? 'bg-[#D9381E]' : 'bg-[#161616]'
                    }`}
                  />
                  <span>
                    {isNumericPhone ? 'Modo Teléfono (10 dígitos)' : 'Modo Usuario / Correo'}
                  </span>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-mono text-[11px] font-bold text-[#2F2D29] uppercase tracking-wider">
                  Contraseña o PIN
                </label>
                <a
                  href={buildWhatsAppSalesUrl(
                    'Hola, necesito ayuda con mi contraseña de Frant'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[#D9381E] no-underline"
                >
                  ¿Olvidaste tu clave?
                </a>
              </div>
              <div className="relative w-full">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => onChangePassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full py-3 pl-3.5 pr-11 border border-[#D4CFC4] rounded-xl bg-white text-base text-[#161616] outline-none"
                />
                <button
                  type="button"
                  onClick={onToggleShowPassword}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4A4742] p-1 bg-transparent border-0 cursor-pointer"
                  aria-label="Mostrar u ocultar contraseña"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 19 }}>
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-[#161616] text-white text-sm font-bold shadow-lg cursor-pointer border-0"
            >
              {loading ? 'Verificando...' : 'Entrar a mi negocio →'}
            </button>

            <div className="rounded-xl bg-white border border-[#E2DFD7] p-3.5 text-center space-y-2">
              <p className="text-xs text-[#4A4742] m-0">¿Primera vez usando Frant en tu negocio?</p>
              <button
                type="button"
                onClick={() => onSwitchMode(true)}
                className="w-full py-2.5 rounded-lg bg-[#D9381E] text-white text-xs font-bold cursor-pointer border-0"
              >
                Probar 14 días gratis ahora
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={onSubmitRegister} className="space-y-3">
            {regError && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#D9381E]/30 border-l-4 border-l-[#D9381E] text-[#B82B14] text-xs font-semibold">
                {regError}
              </div>
            )}

            {regSuccess && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#ECFDF5] border border-[#15803D]/30 border-l-4 border-l-[#15803D] text-[#15803D] text-xs font-semibold">
                {regSuccess}
              </div>
            )}

            <input
              type="text"
              placeholder="Tu nombre completo *"
              value={regContactName}
              onChange={(e) => onChangeRegContactName(e.target.value)}
              className="w-full py-3 px-3 border border-[#D4CFC4] rounded-xl text-base bg-white text-[#161616] outline-none"
            />
            <input
              type="text"
              placeholder="Nombre de tu negocio *"
              value={regBusinessName}
              onChange={(e) => onChangeRegBusinessName(e.target.value)}
              className="w-full py-3 px-3 border border-[#D4CFC4] rounded-xl text-base bg-white text-[#161616] outline-none"
            />
            <select
              value={regCountry}
              onChange={(e) => onChangeRegCountry(e.target.value)}
              aria-label="País"
              className="w-full py-3 px-3 border border-[#D4CFC4] rounded-xl text-base bg-white text-[#161616] outline-none"
            >
              {COUNTRY_LIST.map((c) => (
                <option key={c.country} value={c.country}>
                  {c.country} (+{c.code})
                </option>
              ))}
            </select>
            <select
              value={regCategory}
              onChange={(e) => onChangeRegCategory(e.target.value)}
              aria-label="Sector del negocio"
              className="w-full py-3 px-3 border border-[#D4CFC4] rounded-xl text-base bg-white text-[#161616] outline-none"
            >
              <option value="optica">Óptica y Salud Visual</option>
              <option value="moda">Moda, Calzado y Retail</option>
              <option value="restaurante">Restaurante y Café</option>
              <option value="pos">Comercio POS General</option>
              <option value="general">Almacén y Distribuidora</option>
            </select>
            <input
              type="text"
              placeholder="Usuario de acceso *"
              value={regUsername}
              onChange={(e) => onChangeRegUsername(e.target.value)}
              className="w-full py-3 px-3 border border-[#D4CFC4] rounded-xl text-base bg-white text-[#161616] outline-none"
            />
            <div className="flex border border-[#D4CFC4] rounded-xl overflow-hidden bg-white">
              <span className="bg-[#F6F4EE] border-r border-[#E2DFD7] px-3 py-3 text-xs font-mono font-bold text-[#161616] flex items-center whitespace-nowrap">
                {regSelectedCountryObj.iso} +{regSelectedCountryObj.code}
              </span>
              <input
                type="tel"
                placeholder="WhatsApp 3116718652 *"
                value={regPhone}
                onChange={(e) => onChangeRegPhone(e.target.value.replace(/\D/g, ''))}
                className="flex-1 py-3 px-3 text-base text-[#161616] outline-none min-w-0 border-0"
              />
            </div>
            <input
              type="email"
              placeholder="Correo electrónico (opcional)"
              value={regEmail}
              onChange={(e) => onChangeRegEmail(e.target.value)}
              className="w-full py-3 px-3 border border-[#D4CFC4] rounded-xl text-base bg-white text-[#161616] outline-none"
            />
            <input
              type="password"
              placeholder="Contraseña o PIN *"
              value={regPassword}
              onChange={(e) => onChangeRegPassword(e.target.value)}
              className="w-full py-3 px-3 border border-[#D4CFC4] rounded-xl text-base bg-white text-[#161616] outline-none"
            />

            <label className="flex items-start gap-2 text-xs text-[#2F2D29] cursor-pointer">
              <input
                type="checkbox"
                checked={regAcceptTerms}
                onChange={(e) => onChangeRegAcceptTerms(e.target.checked)}
                className="mt-0.5 accent-[#D9381E] shrink-0"
              />
              <span>
                Acepto{' '}
                <button
                  type="button"
                  onClick={() => onOpenLegal('terminos')}
                  className="font-bold underline text-[#D9381E] bg-transparent border-0 p-0 text-xs"
                >
                  Términos
                </button>
                ,{' '}
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacidad')}
                  className="font-bold underline text-[#D9381E] bg-transparent border-0 p-0 text-xs"
                >
                  Privacidad (Habeas Data)
                </button>{' '}
                y{' '}
                <button
                  type="button"
                  onClick={() => onOpenLegal('ia_transparency')}
                  className="font-bold underline text-[#D9381E] bg-transparent border-0 p-0 text-xs"
                >
                  Seguridad IA
                </button>
                . *
              </span>
            </label>

            <button
              type="submit"
              disabled={regLoading}
              className="w-full py-3.5 rounded-xl bg-[#D9381E] text-white text-sm font-bold shadow-lg cursor-pointer border-0"
            >
              {regLoading ? 'Activando...' : 'Activar mis 14 días gratis →'}
            </button>
          </form>
        )}

        {/* Footer Legal Móvil */}
        <div className="pt-3 border-t border-[#E2DFD7] text-center space-y-1.5 text-[11px] text-[#4A4742]">
          <div className="font-mono">FRANT ERP © 2026 · Diaz Lab Automation</div>
          <div className="flex justify-center gap-3 font-semibold text-[#161616]">
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                onOpenLegal('terminos');
              }}
              className="hover:underline text-[#161616]"
            >
              Términos
            </a>
            <span>•</span>
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onOpenLegal('privacidad');
              }}
              className="hover:underline text-[#161616]"
            >
              Privacidad
            </a>
            <span>•</span>
            <button
              type="button"
              onClick={() => onOpenLegal('ia_transparency')}
              className="text-[#D9381E] font-semibold bg-transparent border-0 p-0 text-[11px] cursor-pointer"
            >
              Transparencia IA
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
