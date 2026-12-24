import React, { useEffect, useState } from 'react';

interface AuthFastProps {
  onAuthenticated?: () => void;
}

export const AuthFast: React.FC<AuthFastProps> = ({ onAuthenticated }) => {
  const [phone, setPhone] = useState('');
  const [clientId, setClientId] = useState('');
  const [authMode, setAuthMode] = useState<'credentials' | 'biometric' | 'pin'>('credentials');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pin, setPin] = useState('');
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
      const res = await fetch('/api/auth/verify-whatsapp-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
          phone,
          ...(clientId ? { clientId } : {}),
        }),
      });
      const data = await res.json();
      if (data.success) {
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
              Ya puedes cerrar esta pestaña y escribirle a Frant en WhatsApp (sesión válida 20 min).
            </p>
          </div>
        ) : (
          <>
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
