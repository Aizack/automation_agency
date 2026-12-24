import React, { useEffect, useState } from 'react';

interface AuthFastProps {
  onAuthenticated?: () => void;
}

export const AuthFast: React.FC<AuthFastProps> = ({ onAuthenticated }) => {
  const [phone, setPhone] = useState('');
  const [clientId, setClientId] = useState('');
  const [authMode, setAuthMode] = useState<'credentials' | 'mfa' | 'biometric' | 'pin'>('credentials');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pin, setPin] = useState('');
  const [mfaTempToken, setMfaTempToken] = useState('');
  const [mfaMethods, setMfaMethods] = useState<string[]>(['totp']);
  const [mfaSelectedMethod, setMfaSelectedMethod] = useState<'totp' | 'email' | 'backup'>('totp');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaEmailHint, setMfaEmailHint] = useState('');
  const [mfaInfo, setMfaInfo] = useState('');
  const [rememberDevice, setRememberDevice] = useState(true);
  const [status, setStatus] = useState<'idle' | 'scanning' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const phoneParam = params.get('phone') || '';
    const clientParam = params.get('clientId') || '';
    setPhone(phoneParam.replace(/\D/g, ''));
    setClientId(clientParam.trim());
  }, []);

  const finishSuccess = (msgText: string, token?: string | null) => {
    if (token && phone) {
      localStorage.setItem(`frant_wa_device_${phone}`, token);
    }
    setStatus('success');
    setMessage(msgText);
    if (onAuthenticated) {
      setTimeout(onAuthenticated, 2000);
    }
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone) {
      setStatus('error');
      setMessage('Falta el número de WhatsApp en el enlace. Abre el enlace directo que te envió el bot.');
      return;
    }
    if (!username.trim() || !password) {
      setStatus('error');
      setMessage('Ingresa tu usuario y contraseña de administrador.');
      return;
    }

    setLoading(true);
    setStatus('idle');
    setMessage('');

    try {
      const savedToken = localStorage.getItem(`frant_wa_device_${phone}`) || '';
      const res = await fetch('/api/auth/verify-whatsapp-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
          phone,
          ...(clientId ? { clientId } : {}),
          ...(savedToken ? { deviceToken: savedToken } : {}),
        }),
      });
      const data = await res.json();
      if (data.success && data.mfaRequired && data.tempToken) {
        setPassword('');
        const methods: string[] = Array.isArray(data.availableMethods) && data.availableMethods.length > 0
          ? data.availableMethods
          : ['totp'];
        setMfaTempToken(data.tempToken);
        setMfaMethods(methods);
        setMfaSelectedMethod(methods.includes('totp') ? 'totp' : 'email');
        setMfaEmailHint(data.userEmail || '');
        setMfaCode('');
        setMfaInfo('');
        setAuthMode('mfa');
      } else if (data.success) {
        setPassword('');
        finishSuccess(
          data.message || 'Modo Dueño activado. Ya puedes regresar a WhatsApp.',
          data.trustedDeviceToken
        );
      } else {
        setStatus('error');
        setMessage(
          data.error ||
            'Usuario o contraseña incorrectos, o el usuario no tiene rol Administrador/Gerente.'
        );
      }
    } catch {
      setStatus('error');
      setMessage('Error de conexión con el servidor. Inténtalo de nuevo.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendMfaEmailOtp = async () => {
    if (!mfaTempToken) return;
    setLoading(true);
    setStatus('idle');
    setMessage('');
    try {
      const res = await fetch('/api/auth/mfa/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempToken: mfaTempToken, method: 'email' }),
      });
      const data = await res.json();
      if (data.success) {
        setMfaInfo(data.message || 'Código enviado a tu correo.');
      } else {
        setStatus('error');
        setMessage(data.error || 'No se pudo enviar el código al correo.');
      }
    } catch {
      setStatus('error');
      setMessage('Error enviando código OTP al correo.');
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaTempToken || !mfaCode.trim()) return;
    setLoading(true);
    setStatus('idle');
    setMessage('');
    try {
      const res = await fetch('/api/auth/mfa/verify-whatsapp-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tempToken: mfaTempToken,
          method: mfaSelectedMethod === 'backup' ? undefined : mfaSelectedMethod,
          code: mfaCode.trim(),
          rememberDevice,
        }),
      });
      const data = await res.json();
      if (data.success) {
        finishSuccess(
          data.message || 'Verificación 2FA completada. Ya puedes regresar a WhatsApp.',
          data.trustedDeviceToken
        );
      } else {
        setStatus('error');
        setMessage(data.error || 'Código 2FA incorrecto o expirado.');
      }
    } catch {
      setStatus('error');
      setMessage('Error verificando código 2FA.');
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricAuth = async () => {
    if (!phone) {
      setStatus('error');
      setMessage('Número de teléfono ausente en el enlace.');
      return;
    }

    setStatus('scanning');
    setMessage('Verificando dispositivo confiable...');

    try {
      const deviceToken = localStorage.getItem(`frant_wa_device_${phone}`) || '';
      const res = await fetch('/api/auth/verify-biometric', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, deviceToken }),
      });
      const data = await res.json();

      if (data.success) {
        finishSuccess(data.message || 'Sesión de Modo Dueño reanudada con éxito.');
      } else {
        if (data.requirePin) {
          setAuthMode('credentials');
        }
        setStatus('error');
        setMessage(
          data.error || 'Este navegador aún no está enrolado. Ingresa con tu usuario y contraseña.'
        );
      }
    } catch {
      setStatus('error');
      setMessage('Error de red. Ingresa con tu usuario y contraseña.');
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone || pin.length !== 4) {
      setStatus('error');
      setMessage('Ingresa un PIN válido de 4 dígitos.');
      return;
    }

    setLoading(true);
    setStatus('idle');

    try {
      const res = await fetch('/api/auth/verify-fast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, pin }),
      });
      const data = await res.json();

      if (data.success) {
        finishSuccess(
          data.message || 'Sesión de Modo Dueño reanudada con éxito.',
          data.trustedDeviceToken
        );
      } else {
        setStatus('error');
        setMessage(data.error || 'El PIN ingresado es incorrecto.');
      }
    } catch {
      setStatus('error');
      setMessage('Error de conexión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F4EE] text-[#161616] flex flex-col items-center justify-center font-sans px-4 py-8">
      <div className="w-full max-w-md bg-white border border-[#E2DFD7] p-7 sm:p-8 rounded-3xl shadow-xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E2DFD7] text-[#D9381E] flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px]">lock_open_right</span>
          </div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#D9381E]">
            Modo Dueño · WhatsApp Seguro
          </span>
          <h1 className="font-serif text-3xl text-[#161616] font-normal m-0">
            Acceso Administrador
          </h1>
          <p className="text-xs text-[#6B6862] m-0">
            {phone ? (
              <>
                WhatsApp solicitante:{' '}
                <strong className="font-mono text-[#161616]">+{phone}</strong>
              </>
            ) : (
              'Inicia sesión para consultar tu negocio por WhatsApp'
            )}
          </p>
        </div>

        {status === 'success' ? (
          <div className="rounded-2xl bg-[#F0FDF4] border border-[#BBF7D0] p-6 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#DCFCE7] text-[#15803D] flex items-center justify-center">
              <span className="material-symbols-outlined text-[30px]">check_circle</span>
            </div>
            <h2 className="font-serif text-2xl text-[#14532D] m-0">Modo Dueño Activado</h2>
            <p className="text-xs text-[#166534] leading-relaxed m-0">{message}</p>
            <p className="text-[11px] font-mono text-[#6B6862] pt-2 m-0">
              Ya puedes cerrar esta pestaña y escribirle a Frant en WhatsApp.
            </p>
          </div>
        ) : (
          <>
            {authMode === 'mfa' && (
              <form onSubmit={handleMfaSubmit} className="space-y-4">
                <div className="rounded-2xl bg-[#FAF8F3] border border-[#E2DFD7] p-3.5 text-xs text-[#4E4B46]">
                  Tu cuenta tiene <strong className="text-[#161616]">Verificación en 2 Pasos (MFA)</strong> activa. Confirma tu identidad para habilitar Modo Dueño.
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {mfaMethods.includes('totp') && (
                    <button
                      type="button"
                      onClick={() => { setMfaSelectedMethod('totp'); setStatus('idle'); setMessage(''); }}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold border cursor-pointer transition ${mfaSelectedMethod === 'totp' ? 'bg-[#161616] text-white border-[#161616]' : 'bg-[#FAF8F3] text-[#4E4B46] border-[#E2DFD7]'}`}
                    >
                      App Auth
                    </button>
                  )}
                  {mfaMethods.includes('email') && (
                    <button
                      type="button"
                      onClick={() => { setMfaSelectedMethod('email'); setStatus('idle'); setMessage(''); }}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold border cursor-pointer transition ${mfaSelectedMethod === 'email' ? 'bg-[#161616] text-white border-[#161616]' : 'bg-[#FAF8F3] text-[#4E4B46] border-[#E2DFD7]'}`}
                    >
                      Correo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setMfaSelectedMethod('backup'); setStatus('idle'); setMessage(''); }}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold border cursor-pointer transition ${mfaSelectedMethod === 'backup' ? 'bg-[#161616] text-white border-[#161616]' : 'bg-[#FAF8F3] text-[#4E4B46] border-[#E2DFD7]'}`}
                  >
                    Respaldo
                  </button>
                </div>

                {mfaSelectedMethod === 'email' && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleSendMfaEmailOtp}
                    className="w-full py-2.5 rounded-xl bg-[#FAF8F3] hover:bg-[#EFECE4] border border-[#E2DFD7] text-[#161616] text-xs font-bold cursor-pointer transition"
                  >
                    ✉️ Enviar código OTP a {mfaEmailHint ? mfaEmailHint.replace(/(.{2})(.*)(@.*)/, '$1***$3') : 'tu correo'}
                  </button>
                )}

                {mfaInfo && (
                  <div className="bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] p-2.5 rounded-xl text-[11px] text-center">
                    {mfaInfo}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-[#4E4B46] mb-1.5 text-center">
                    {mfaSelectedMethod === 'backup' ? 'Código de respaldo (8 caracteres)' : 'Código de 6 dígitos'}
                  </label>
                  <input
                    type="text"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.toUpperCase())}
                    placeholder={mfaSelectedMethod === 'backup' ? 'Ej. 3C54908B' : '000000'}
                    maxLength={10}
                    className="w-full bg-[#FAF8F3] border border-[#E2DFD7] focus:border-[#161616] rounded-2xl py-3 px-3 text-center text-xl font-mono font-extrabold tracking-[0.25em] outline-none transition"
                    required
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-[#4E4B46] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="accent-[#D9381E]"
                  />
                  Recordar este navegador por 30 días
                </label>

                <button
                  type="submit"
                  disabled={loading || !mfaCode.trim()}
                  className="w-full py-3.5 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] disabled:opacity-50 text-white text-sm font-bold cursor-pointer border-0 shadow-md transition"
                >
                  {loading ? 'Validando 2FA...' : 'Confirmar y Activar Modo Dueño'}
                </button>

                <button
                  type="button"
                  onClick={() => { setAuthMode('credentials'); setStatus('idle'); setMessage(''); }}
                  className="w-full text-center text-xs text-[#4E4B46] underline bg-transparent border-0 cursor-pointer"
                >
                  ← Volver a usuario y contraseña
                </button>
              </form>
            )}

            {authMode === 'credentials' && (
              <form onSubmit={handleCredentialsSubmit} className="space-y-4">
                <div>
                  <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-[#4E4B46] mb-1.5">
                    Usuario del ERP (Admin / Gerente)
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ej. isacdiaz o miempresa"
                    autoComplete="username"
                    className="w-full bg-[#FAF8F3] border border-[#E2DFD7] focus:border-[#161616] rounded-xl px-4 py-3 text-base text-[#161616] outline-none transition"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-[#4E4B46] mb-1.5">
                    Contraseña
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      className="w-full bg-[#FAF8F3] border border-[#E2DFD7] focus:border-[#161616] rounded-xl px-4 py-3 pr-12 text-base text-[#161616] outline-none transition"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6862] hover:text-[#161616] bg-transparent border-0 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {showPassword ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] disabled:opacity-50 text-white text-sm font-bold cursor-pointer border-0 shadow-md transition"
                >
                  {loading ? 'Verificando credenciales...' : 'Activar Modo Dueño en WhatsApp'}
                </button>

                <div className="pt-2 border-t border-[#E2DFD7] flex items-center justify-between text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('pin');
                      setStatus('idle');
                      setMessage('');
                    }}
                    className="text-[#4E4B46] hover:text-[#161616] underline bg-transparent border-0 cursor-pointer"
                  >
                    Tengo un PIN de 4 dígitos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('biometric');
                      setStatus('idle');
                      setMessage('');
                    }}
                    className="text-[#4E4B46] hover:text-[#161616] underline bg-transparent border-0 cursor-pointer"
                  >
                    Dispositivo confiable
                  </button>
                </div>
              </form>
            )}

            {authMode === 'pin' && (
              <form onSubmit={handlePinSubmit} className="space-y-4">
                <div>
                  <label className="block text-[11px] font-mono font-bold uppercase tracking-wider text-[#4E4B46] mb-2 text-center">
                    PIN rápido de 4 dígitos
                  </label>
                  <input
                    type="password"
                    maxLength={4}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    className="w-full bg-[#FAF8F3] border border-[#E2DFD7] focus:border-[#161616] rounded-2xl py-3.5 px-3 text-center text-2xl font-extrabold tracking-[0.7em] outline-none transition"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading || pin.length !== 4}
                  className="w-full py-3.5 rounded-xl bg-[#161616] hover:bg-black disabled:opacity-50 text-white text-sm font-bold cursor-pointer border-0 transition"
                >
                  {loading ? 'Validando PIN...' : 'Validar PIN'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('credentials');
                    setStatus('idle');
                    setMessage('');
                  }}
                  className="w-full text-center text-xs text-[#D9381E] font-semibold underline bg-transparent border-0 cursor-pointer"
                >
                  ← Ingresar con Usuario y Contraseña
                </button>
              </form>
            )}

            {authMode === 'biometric' && (
              <div className="space-y-4 text-center">
                <button
                  type="button"
                  onClick={handleBiometricAuth}
                  disabled={status === 'scanning'}
                  className="w-24 h-24 mx-auto rounded-full bg-[#FAF8F3] border-2 border-[#E2DFD7] hover:border-[#D9381E] flex items-center justify-center cursor-pointer transition"
                >
                  <span className="material-symbols-outlined text-[40px] text-[#D9381E]">
                    fingerprint
                  </span>
                </button>
                <p className="text-xs text-[#4E4B46] m-0">
                  {status === 'scanning'
                    ? 'Verificando dispositivo confiable...'
                    : 'Toca para validar este dispositivo previamente enrolado.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('credentials');
                    setStatus('idle');
                    setMessage('');
                  }}
                  className="text-xs text-[#D9381E] font-semibold underline bg-transparent border-0 cursor-pointer"
                >
                  ← Ingresar con Usuario y Contraseña
                </button>
              </div>
            )}

            {message && status === 'error' && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] p-3.5 rounded-xl text-xs text-center font-medium">
                ⚠️ {message}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
