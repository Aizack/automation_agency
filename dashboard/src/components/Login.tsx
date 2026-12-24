import React, { useState, useEffect, useMemo } from 'react';
import { LegalDocsModal } from './LegalDocsModal';
import { COUNTRY_LIST } from './login/countryCodes';
import { LoginMfaModal, type MfaMethod } from './login/LoginMfaModal';
import { LoginDesktopView, type LoginSharedViewProps } from './login/LoginDesktopView';
import { LoginMobileView } from './login/LoginMobileView';
import { captureAttributionParams, trackMetaPixelEvent } from '../utils/marketingTracking';
import './landing/frantLanding.css';

export { COUNTRY_LIST };

interface LoginProps {
  onLoginSuccess: (
    clientId: string,
    role: string,
    token: string,
    extra?: Record<string, unknown>
  ) => void;
  onBackToLanding?: () => void;
}

export const Login: React.FC<LoginProps> = ({ onLoginSuccess, onBackToLanding }) => {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [isLegalModalOpen, setIsLegalModalOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<'terminos' | 'privacidad' | 'ia_transparency'>(
    'terminos'
  );
  const [isRegisterOpen, setIsRegisterOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'register' || params.get('register') === '1';
  });
  const [selectedPlanIntent] = useState<{
    plan: 'esencial' | 'crecimiento' | 'escala';
    cycle: 'monthly' | 'annual';
    hasDian: boolean;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const p = (params.get('plan') || '').toLowerCase();
    if (p !== 'esencial' && p !== 'crecimiento' && p !== 'escala') return null;
    return {
      plan: p,
      cycle: params.get('cycle') === 'annual' ? 'annual' : 'monthly',
      hasDian: false,
    };
  });

  // Estados de Login
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedCountry, setSelectedCountry] = useState('57');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Estados de Desafío MFA (2FA)
  const [mfaModalOpen, setMfaModalOpen] = useState(false);
  const [mfaTempToken, setMfaTempToken] = useState('');
  const [mfaAvailableMethods, setMfaAvailableMethods] = useState<string[]>([]);
  const [mfaSelectedMethod, setMfaSelectedMethod] = useState<MfaMethod>('totp');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaTrustedDevice, setMfaTrustedDevice] = useState(true);
  const [mfaLoading, setMfaLoading] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaSuccessMsg, setMfaSuccessMsg] = useState<string | null>(null);

  // Estados de Registro
  const [regContactName, setRegContactName] = useState('');
  const [regBusinessName, setRegBusinessName] = useState('');
  const [regCategory, setRegCategory] = useState('optica');
  const [regCountry, setRegCountry] = useState('Colombia');
  const [regUsername, setRegUsername] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regAcceptTerms, setRegAcceptTerms] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<string | null>(null);
  const [regLoading, setRegLoading] = useState(false);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    captureAttributionParams();
  }, []);

  const regSelectedCountryObj = useMemo(() => {
    return (
      COUNTRY_LIST.find((c) => c.country.toLowerCase() === regCountry.toLowerCase()) ||
      COUNTRY_LIST[0]
    );
  }, [regCountry]);

  useEffect(() => {
    fetch('https://ipapi.co/json/')
      .then((res) => res.json())
      .then((data: { country_calling_code?: string }) => {
        if (data?.country_calling_code) {
          const cleanCode = data.country_calling_code.replace('+', '');
          const matched = COUNTRY_LIST.find((c) => c.code === cleanCode);
          if (matched) {
            setSelectedCountry(matched.code);
            setRegCountry(matched.country);
          }
        }
      })
      .catch(() => {});
  }, []);

  const isNumericPhone = useMemo(() => {
    const trimmed = username.trim();
    if (!trimmed) return false;
    return /^[0-9+\s-]+$/.test(trimmed);
  }, [username]);

  const handleSendMfaOtp = async (methodParam?: MfaMethod, tokenParam?: string) => {
    try {
      setMfaLoading(true);
      setMfaError(null);
      setMfaSuccessMsg(null);
      const activeMethod = methodParam || mfaSelectedMethod;
      const activeToken = tokenParam || mfaTempToken;

      const res = await fetch('/api/auth/mfa/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tempToken: activeToken,
          method: activeMethod,
        }),
      });
      const json = await res.json();

      if (json.success) {
        setMfaSuccessMsg(json.message || 'Código enviado exitosamente.');
      } else {
        setMfaError(json.error || 'No se pudo enviar el código OTP.');
      }
    } catch {
      setMfaError('Error de conexión al solicitar el código.');
    } finally {
      setMfaLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError('Ingresa tu usuario o teléfono y tu contraseña o PIN.');
      return;
    }

    try {
      setLoading(true);
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const json = await res.json();

      if (json.mfaRequired) {
        setMfaTempToken(json.tempToken);
        const rawMethods: string[] = json.availableMethods || ['totp', 'email'];
        const methods = rawMethods.filter((m: string) => m !== 'whatsapp');
        if (methods.length === 0) methods.push('totp', 'email');
        setMfaAvailableMethods(methods);

        let primaryMethod: MfaMethod = 'totp';
        if (methods.includes('totp')) primaryMethod = 'totp';
        else if (methods.includes('email')) primaryMethod = 'email';
        else if (methods.includes('backup')) primaryMethod = 'backup';

        setMfaSelectedMethod(primaryMethod);
        setMfaModalOpen(true);
        setMfaSuccessMsg(null);
        setMfaError(null);
        setMfaCode('');

        if (methods.length === 1 && primaryMethod === 'email') {
          handleSendMfaOtp('email', json.tempToken);
        }
        return;
      }

      if (json.success) {
        onLoginSuccess(json.data.id, json.data.role, json.data.token, json.data);
      } else {
        setError(json.error || 'Credenciales incorrectas.');
      }
    } catch {
      setError('Error de conexión al servidor.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyMfaChallenge = async () => {
    if (!mfaCode.trim()) {
      setMfaError('Por favor ingresa el código de verificación.');
      return;
    }

    try {
      setMfaLoading(true);
      setMfaError(null);
      const res = await fetch('/api/auth/mfa/verify-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tempToken: mfaTempToken,
          method: mfaSelectedMethod,
          code: mfaCode.trim(),
          trustedDevice: mfaTrustedDevice,
        }),
      });
      const json = await res.json();

      if (json.success) {
        setMfaModalOpen(false);
        onLoginSuccess(json.data.id, json.data.role, json.data.token, json.data);
      } else {
        setMfaError(json.error || 'Código de verificación incorrecto o expirado.');
      }
    } catch {
      setMfaError('Error de red al verificar el código MFA.');
    } finally {
      setMfaLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setRegSuccess(null);

    if (
      !regContactName.trim() ||
      !regBusinessName.trim() ||
      !regUsername.trim() ||
      !regPhone.trim() ||
      !regPassword
    ) {
      setRegError('Por favor completa todos los campos requeridos (*).');
      return;
    }

    if (!regAcceptTerms) {
      setRegError(
        'Debes aceptar los Términos y Condiciones, la Política de Tratamiento de Datos (Habeas Data) y las Políticas de Seguridad.'
      );
      return;
    }

    let cleanPhoneDigits = regPhone.replace(/\D/g, '');
    const callingCode = regSelectedCountryObj.code;
    if (cleanPhoneDigits.startsWith(callingCode) && cleanPhoneDigits.length > 10) {
      cleanPhoneDigits = cleanPhoneDigits.slice(callingCode.length);
    }

    try {
      setRegLoading(true);
      const res = await fetch('/api/auth/register-client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_name: regContactName.trim(),
          business_name: regBusinessName.trim(),
          category: regCategory,
          country: regCountry,
          country_code: callingCode,
          username: regUsername.trim(),
          phone_number: cleanPhoneDigits,
          email: regEmail.trim() || undefined,
          password: regPassword,
          accept_terms: regAcceptTerms,
          desired_plan: selectedPlanIntent?.plan,
          billing_cycle: selectedPlanIntent?.cycle,
          has_dian: false,
        }),
      });
      const json = await res.json();

      if (json.success) {
        try {
          const intentPayload = selectedPlanIntent || {
            plan: 'crecimiento',
            cycle: 'monthly',
            hasDian: false,
          };
          window.sessionStorage.setItem(
            'frant_pending_plan_intent',
            JSON.stringify(intentPayload)
          );
        } catch {
          // Ignorar si sessionStorage no está disponible
        }
        trackMetaPixelEvent('StartTrial', {
          content_name: selectedPlanIntent?.plan || regCategory,
          currency: 'COP',
          value: 0,
        });
        setRegSuccess('¡Cuenta creada exitosamente! Iniciando sesión...');
        setTimeout(async () => {
          try {
            const loginRes = await fetch('/api/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ username: regUsername.trim(), password: regPassword }),
            });
            const loginJson = await loginRes.json();
            if (loginJson.success) {
              onLoginSuccess(
                loginJson.data.id,
                loginJson.data.role,
                loginJson.data.token,
                loginJson.data
              );
            } else {
              setIsRegisterOpen(false);
              setUsername(regUsername.trim());
            }
          } catch {
            setIsRegisterOpen(false);
          }
        }, 1200);
      } else {
        setRegError(json.error || 'No se pudo crear la cuenta.');
      }
    } catch {
      setRegError('Error de red al intentar registrar.');
    } finally {
      setRegLoading(false);
    }
  };

  const viewProps: LoginSharedViewProps = {
    isRegisterOpen,
    onSwitchMode: (isReg) => {
      setError(null);
      setRegError(null);
      setIsRegisterOpen(isReg);
    },
    onBackToLanding,
    onOpenLegal: (tab) => {
      setLegalModalTab(tab);
      setIsLegalModalOpen(true);
    },
    username,
    onChangeUsername: setUsername,
    password,
    onChangePassword: setPassword,
    showPassword,
    onToggleShowPassword: () => setShowPassword((prev) => !prev),
    selectedCountry,
    onChangeSelectedCountry: setSelectedCountry,
    isNumericPhone,
    error,
    loading,
    onSubmitLogin: handleLogin,
    regContactName,
    onChangeRegContactName: setRegContactName,
    regBusinessName,
    onChangeRegBusinessName: setRegBusinessName,
    regCategory,
    onChangeRegCategory: setRegCategory,
    regCountry,
    onChangeRegCountry: setRegCountry,
    regSelectedCountryObj,
    regUsername,
    onChangeRegUsername: setRegUsername,
    regPhone,
    onChangeRegPhone: setRegPhone,
    regEmail,
    onChangeRegEmail: setRegEmail,
    regPassword,
    onChangeRegPassword: setRegPassword,
    regAcceptTerms,
    onChangeRegAcceptTerms: setRegAcceptTerms,
    regError,
    regSuccess,
    regLoading,
    onSubmitRegister: handleRegisterSubmit,
  };

  return (
    <>
      {isMobile ? <LoginMobileView {...viewProps} /> : <LoginDesktopView {...viewProps} />}

      <LegalDocsModal
        isOpen={isLegalModalOpen}
        onClose={() => setIsLegalModalOpen(false)}
        initialTab={legalModalTab}
      />

      <LoginMfaModal
        isOpen={mfaModalOpen}
        availableMethods={mfaAvailableMethods}
        selectedMethod={mfaSelectedMethod}
        onSelectMethod={(method) => {
          setMfaSelectedMethod(method);
          setMfaError(null);
          setMfaSuccessMsg(null);
        }}
        code={mfaCode}
        onChangeCode={setMfaCode}
        trustedDevice={mfaTrustedDevice}
        onToggleTrustedDevice={setMfaTrustedDevice}
        loading={mfaLoading}
        error={mfaError}
        successMsg={mfaSuccessMsg}
        onSendOtp={(method) => handleSendMfaOtp(method)}
        onVerify={handleVerifyMfaChallenge}
        onClose={() => setMfaModalOpen(false)}
      />
    </>
  );
};
