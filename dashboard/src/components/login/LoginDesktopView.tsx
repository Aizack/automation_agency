import React from 'react';
import { FrantLogo } from '../FrantLogo';
import { LANDING_ASSETS } from '../landing/frantLandingData';
import { COUNTRY_LIST, type CountryDialItem } from './countryCodes';
import {
  buildWhatsAppSalesUrl,
  WHATSAPP_SALES_DISPLAY,
} from '../../utils/marketingTracking';

export interface LoginSharedViewProps {
  isRegisterOpen: boolean;
  onSwitchMode: (isRegister: boolean) => void;
  onBackToLanding?: () => void;
  onOpenLegal: (tab: 'terminos' | 'privacidad' | 'ia_transparency') => void;
  // Login state
  username: string;
  onChangeUsername: (val: string) => void;
  password: string;
  onChangePassword: (val: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  selectedCountry: string;
  onChangeSelectedCountry: (code: string) => void;
  isNumericPhone: boolean;
  error: string | null;
  loading: boolean;
  onSubmitLogin: (e: React.FormEvent) => void;
  // Register state
  regContactName: string;
  onChangeRegContactName: (val: string) => void;
  regBusinessName: string;
  onChangeRegBusinessName: (val: string) => void;
  regCategory: string;
  onChangeRegCategory: (val: string) => void;
  regCountry: string;
  onChangeRegCountry: (val: string) => void;
  regSelectedCountryObj: CountryDialItem;
  regUsername: string;
  onChangeRegUsername: (val: string) => void;
  regPhone: string;
  onChangeRegPhone: (val: string) => void;
  regEmail: string;
  onChangeRegEmail: (val: string) => void;
  regPassword: string;
  onChangeRegPassword: (val: string) => void;
  regAcceptTerms: boolean;
  onChangeRegAcceptTerms: (checked: boolean) => void;
  regError: string | null;
  regSuccess: string | null;
  regLoading: boolean;
  onSubmitRegister: (e: React.FormEvent) => void;
}

export const LoginDesktopView: React.FC<LoginSharedViewProps> = ({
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
    <div className="frant-scope frant-login-desktop relative min-h-screen flex flex-col items-center justify-center p-6 laptop-stage-pad">
      {/* Foto ambiental cálida difuminada */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <img
          src={LANDING_ASSETS.pricingGrowth}
          alt=""
          className="w-full h-full object-cover bg-editorial-photo"
        />
        <div className="bg-editorial-scrim absolute inset-0" />
      </div>

      {/* TARJETA SPLIT PRINCIPAL DE ACCESO (/login) */}
      <main className="login-shell relative z-10 grid grid-cols-12">
        {/* COLUMNA IZQUIERDA (5 COLS): RETRATO LIMPIO ARRIBA + TARJETA ABAJO */}
        <section className="col-span-5 relative flex flex-col justify-between p-6 laptop-panel-pad text-white overflow-hidden min-h-[600px]">
          <img
            src={LANDING_ASSETS.heroMobile}
            alt="Dueña de negocio sonriendo con celular y POS en su boutique"
            className="absolute inset-0 w-full h-full object-cover object-top"
          />
          <div className="left-grad absolute inset-0" />

          <div className="relative z-10">
            <div className="status-pill-live inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-mono font-semibold text-white">
              <span className="w-2 h-2 rounded-full bg-[#34D399]" />
              <span>Tu negocio conectado 24/7</span>
            </div>
          </div>

          <div className="relative z-10 space-y-2.5 pt-48">
            <div className="left-glass-panel rounded-2xl p-4 space-y-2.5 shadow-2xl">
              <h2 className="font-serif text-[1.75rem] leading-[1.06] font-normal text-white m-0">
                Bienvenido de vuelta a tu negocio.
                <span className="italic text-[#FF8C73] block mt-0.5">
                  Caja, inventario y WhatsApp listos.
                </span>
              </h2>
              <div className="space-y-1.5 text-xs pt-2 border-t border-white/10">
                <div className="flex items-center gap-2 text-[#F5F2EB]">
                  <span className="text-[#34D399] font-bold">✓</span>
                  <span>
                    <strong>WhatsApp Oficial Meta</strong> vendiendo con stock real
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[#F5F2EB]">
                  <span className="text-[#34D399] font-bold">✓</span>
                  <span>
                    <strong>Facturación DIAN lista</strong> (certificado incluido en packs anuales)
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[#F5F2EB]">
                  <span className="text-[#34D399] font-bold">✓</span>
                  <span>
                    <strong>Soporte directo en Colombia</strong> · {WHATSAPP_SALES_DISPLAY}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-[#EDE9E0] px-1">
              <span>Operado por Diaz Lab Automation</span>
              <span>Barranquilla, Col.</span>
            </div>
          </div>
        </section>

        {/* COLUMNA DERECHA (7 COLS): FORMULARIO WABI-SABI */}
        <section className="col-span-7 bg-[#FAF8F3] p-8 laptop-panel-pad flex flex-col justify-between gap-5 text-[#161616]">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-[#E2DFD7] gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <FrantLogo variant="light" size={40} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-serif text-2xl tracking-tight text-[#161616] leading-none">
                      Frant
                    </span>
                    <span className="portal-badge-soft font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md">
                      Acceso seguro
                    </span>
                  </div>
                  <p className="text-xs text-[#4A4742] mt-1 mb-0 truncate">
                    {isRegisterOpen
                      ? 'Crea la cuenta de tu empresa y prueba 14 días sin compromiso'
                      : 'Ingresa con tu usuario, correo o número móvil de sede'}
                  </p>
                </div>
              </div>

              {onBackToLanding && (
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href="/"
                    onClick={handleBackClick}
                    className="text-xs font-semibold text-[#4A4742] hover:text-[#D9381E] transition whitespace-nowrap no-underline shrink-0"
                  >
                    ← Volver a frant.app
                  </a>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#E9E5DC] border border-[#E2DFD7]">
              <button
                type="button"
                onClick={() => onSwitchMode(false)}
                className={`py-2.5 rounded-lg text-sm transition cursor-pointer border-0 ${
                  !isRegisterOpen
                    ? 'font-bold bg-white text-[#161616] shadow-sm'
                    : 'font-semibold bg-transparent text-[#4A4742] hover:text-[#161616]'
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => onSwitchMode(true)}
                className={`py-2.5 rounded-lg text-sm transition cursor-pointer border-0 ${
                  isRegisterOpen
                    ? 'font-bold bg-white text-[#161616] shadow-sm'
                    : 'font-semibold bg-transparent text-[#4A4742] hover:text-[#161616]'
                }`}
              >
                Crear cuenta (14 días gratis)
              </button>
            </div>
          </div>

          {!isRegisterOpen ? (
            <div className="space-y-4">
              {error && (
                <div className="px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#D9381E]/30 border-l-4 border-l-[#D9381E] text-[#B82B14] text-xs font-semibold">
                  {error}
                </div>
              )}

              <form onSubmit={onSubmitLogin} className="space-y-4">
                <div>
                  <label className="block font-mono text-xs font-bold text-[#2F2D29] uppercase tracking-wider mb-1.5">
                    Usuario, correo o teléfono móvil
                  </label>
                  <div className="flex items-center border border-[#D4CFC4] focus-within:border-[#161616] rounded-xl bg-white overflow-hidden shadow-sm transition">
                    <select
                      value={selectedCountry}
                      onChange={(e) => onChangeSelectedCountry(e.target.value)}
                      aria-label="Indicativo de país"
                      className="bg-[#F6F4EE] border-0 border-r border-[#E2DFD7] text-[#161616] text-xs font-mono font-bold py-3 px-3 cursor-pointer outline-none"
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
                      className="flex-1 border-0 outline-none py-3 px-3.5 text-sm text-[#161616] bg-white font-medium placeholder:text-[#8C8983]"
                    />
                  </div>
                  {username.trim() && (
                    <div className="mt-2 flex items-center gap-2 px-3 py-1.5 bg-[#F6F4EE] border border-[#E2DFD7] rounded-lg text-xs text-[#2F2D29] font-mono">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isNumericPhone ? 'bg-[#D9381E]' : 'bg-[#161616]'
                        }`}
                      />
                      <span>
                        {isNumericPhone
                          ? 'Modo Teléfono · Búsqueda inteligente por 10 dígitos'
                          : 'Modo Usuario o Correo Alfanumérico'}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="font-mono text-xs font-bold text-[#2F2D29] uppercase tracking-wider">
                      Contraseña o PIN de acceso
                    </label>
                    <a
                      href={buildWhatsAppSalesUrl(
                        'Hola, necesito ayuda para recuperar mi acceso a Frant ERP'
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-[#D9381E] hover:underline no-underline"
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
                      className="w-full py-3 pl-3.5 pr-11 border border-[#D4CFC4] focus:border-[#161616] rounded-xl bg-white text-sm text-[#161616] outline-none shadow-sm transition"
                    />
                    <button
                      type="button"
                      onClick={onToggleShowPassword}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4A4742] hover:text-[#161616] cursor-pointer p-1 bg-transparent border-0"
                      title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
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
                  className="w-full py-3.5 px-5 rounded-xl bg-[#161616] hover:bg-[#D9381E] text-white text-sm font-bold tracking-wide transition shadow-lg cursor-pointer flex items-center justify-center gap-2 border-0"
                >
                  <span>{loading ? 'Verificando...' : 'Entrar a mi negocio'}</span>
                  <span>→</span>
                </button>
              </form>

              <div className="rounded-2xl bg-white border border-[#E2DFD7] p-4 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-[#161616]">
                    ¿Todavía no tienes tu cuenta?
                  </div>
                  <div className="text-xs text-[#4A4742]">
                    Activa tu prueba gratis de 14 días sin configuraciones complejas.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSwitchMode(true)}
                  className="px-4 py-2 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-xs font-bold whitespace-nowrap transition cursor-pointer border-0"
                >
                  Crear cuenta gratis
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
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

              <form onSubmit={onSubmitRegister} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-mono text-[11px] font-bold text-[#2F2D29] uppercase tracking-wider mb-1">
                      Nombre completo *
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Laura Gómez"
                      value={regContactName}
                      onChange={(e) => onChangeRegContactName(e.target.value)}
                      className="w-full py-2.5 px-3 border border-[#D4CFC4] rounded-xl text-sm bg-white text-[#161616] outline-none focus:border-[#161616]"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] font-bold text-[#2F2D29] uppercase tracking-wider mb-1">
                      Nombre del negocio *
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Óptica Visión Clara"
                      value={regBusinessName}
                      onChange={(e) => onChangeRegBusinessName(e.target.value)}
                      className="w-full py-2.5 px-3 border border-[#D4CFC4] rounded-xl text-sm bg-white text-[#161616] outline-none focus:border-[#161616]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-mono text-[11px] font-bold text-[#2F2D29] uppercase tracking-wider mb-1">
                      País *
                    </label>
                    <select
                      value={regCountry}
                      onChange={(e) => onChangeRegCountry(e.target.value)}
                      className="w-full py-2.5 px-3 border border-[#D4CFC4] rounded-xl text-sm bg-white text-[#161616] outline-none cursor-pointer"
                    >
                      {COUNTRY_LIST.map((c) => (
                        <option key={c.country} value={c.country}>
                          {c.country} (+{c.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] font-bold text-[#2F2D29] uppercase tracking-wider mb-1">
                      Sector *
                    </label>
                    <select
                      value={regCategory}
                      onChange={(e) => onChangeRegCategory(e.target.value)}
                      className="w-full py-2.5 px-3 border border-[#D4CFC4] rounded-xl text-sm bg-white text-[#161616] outline-none cursor-pointer"
                    >
                      <option value="optica">Óptica y Salud Visual</option>
                      <option value="moda">Moda, Calzado y Retail</option>
                      <option value="restaurante">Restaurante y Café</option>
                      <option value="pos">Comercio POS General</option>
                      <option value="general">Almacén y Distribuidora</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-mono text-[11px] font-bold text-[#2F2D29] uppercase tracking-wider mb-1">
                      Usuario de acceso *
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. optica_vision"
                      value={regUsername}
                      onChange={(e) => onChangeRegUsername(e.target.value)}
                      className="w-full py-2.5 px-3 border border-[#D4CFC4] rounded-xl text-sm bg-white text-[#161616] outline-none focus:border-[#161616]"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] font-bold text-[#2F2D29] uppercase tracking-wider mb-1">
                      WhatsApp / Móvil *
                    </label>
                    <div className="flex border border-[#D4CFC4] rounded-xl overflow-hidden bg-white">
                      <span className="bg-[#F6F4EE] border-r border-[#E2DFD7] px-2.5 py-2.5 text-xs font-mono font-bold text-[#161616] whitespace-nowrap">
                        {regSelectedCountryObj.iso} +{regSelectedCountryObj.code}
                      </span>
                      <input
                        type="tel"
                        placeholder="3116718652"
                        value={regPhone}
                        onChange={(e) => onChangeRegPhone(e.target.value.replace(/\D/g, ''))}
                        className="flex-1 py-2.5 px-3 text-sm text-[#161616] outline-none min-w-0 border-0"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-mono text-[11px] font-bold text-[#2F2D29] uppercase tracking-wider mb-1">
                      Correo electrónico
                    </label>
                    <input
                      type="email"
                      placeholder="gerencia@tunegocio.com"
                      value={regEmail}
                      onChange={(e) => onChangeRegEmail(e.target.value)}
                      className="w-full py-2.5 px-3 border border-[#D4CFC4] rounded-xl text-sm bg-white text-[#161616] outline-none focus:border-[#161616]"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] font-bold text-[#2F2D29] uppercase tracking-wider mb-1">
                      Contraseña o PIN *
                    </label>
                    <input
                      type="password"
                      placeholder="Mínimo 6 caracteres"
                      value={regPassword}
                      onChange={(e) => onChangeRegPassword(e.target.value)}
                      className="w-full py-2.5 px-3 border border-[#D4CFC4] rounded-xl text-sm bg-white text-[#161616] outline-none focus:border-[#161616]"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 rounded-xl bg-white border border-[#E2DFD7] p-3 text-xs text-[#2F2D29] leading-relaxed cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regAcceptTerms}
                    onChange={(e) => onChangeRegAcceptTerms(e.target.checked)}
                    className="mt-0.5 accent-[#D9381E] shrink-0 cursor-pointer"
                  />
                  <span>
                    Acepto los{' '}
                    <button
                      type="button"
                      onClick={() => onOpenLegal('terminos')}
                      className="underline font-bold text-[#D9381E] cursor-pointer bg-transparent border-0 p-0 text-xs"
                    >
                      Términos (Ley 1480)
                    </button>
                    , la{' '}
                    <button
                      type="button"
                      onClick={() => onOpenLegal('privacidad')}
                      className="underline font-bold text-[#D9381E] cursor-pointer bg-transparent border-0 p-0 text-xs"
                    >
                      Política de Datos (Habeas Data)
                    </button>{' '}
                    y las{' '}
                    <button
                      type="button"
                      onClick={() => onOpenLegal('ia_transparency')}
                      className="underline font-bold text-[#D9381E] cursor-pointer bg-transparent border-0 p-0 text-xs"
                    >
                      Políticas de IA
                    </button>
                    . *
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={regLoading}
                  className="w-full py-3.5 px-5 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] text-white text-sm font-bold transition shadow-lg cursor-pointer border-0"
                >
                  {regLoading
                    ? 'Activando cuenta...'
                    : 'Activar mi prueba de 14 días gratis →'}
                </button>
              </form>
            </div>
          )}

          {/* Footer Legal obligatorio */}
          <footer className="border-t border-[#E2DFD7] pt-4 flex items-center justify-between gap-4 text-xs text-[#4A4742]">
            <span className="font-mono">FRANT ERP © 2026</span>
            <div className="flex items-center gap-4 font-medium">
              <button
                type="button"
                onClick={() => onOpenLegal('terminos')}
                className="hover:text-[#D9381E] cursor-pointer bg-transparent border-0 p-0 text-xs text-[#4A4742]"
              >
                Términos
              </button>
              <span className="text-[#E2DFD7]">•</span>
              <button
                type="button"
                onClick={() => onOpenLegal('privacidad')}
                className="hover:text-[#D9381E] cursor-pointer bg-transparent border-0 p-0 text-xs text-[#4A4742]"
              >
                Privacidad (Habeas Data)
              </button>
              <span className="text-[#E2DFD7]">•</span>
              <button
                type="button"
                onClick={() => onOpenLegal('ia_transparency')}
                className="text-[#D9381E] font-bold hover:underline cursor-pointer bg-transparent border-0 p-0 text-xs"
              >
                Transparencia IA
              </button>
            </div>
          </footer>
        </section>
      </main>
    </div>
  );
};
