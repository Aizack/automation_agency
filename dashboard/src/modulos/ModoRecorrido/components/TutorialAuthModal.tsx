import React, { useState } from 'react';
import { FrantBotMascot } from './FrantBotMascot';

interface TutorialAuthModalProps {
  isOpen: boolean;
  isAfterChapterOne: boolean;
  loading: boolean;
  errorMsg: string | null;
  onSubmitAuth: (payload: {
    email: string;
    password: string;
    displayName?: string;
  }) => Promise<void>;
  onSkipForNow: () => void;
}

/**
 * Popup opcional después del Capítulo 1 para guardar avances de la Tienda Tutorial
 * con un login sencillo de correo y contraseña (sin exigir onboarding comercial).
 */
export const TutorialAuthModal: React.FC<TutorialAuthModalProps> = ({
  isOpen,
  isAfterChapterOne,
  loading,
  errorMsg,
  onSubmitAuth,
  onSkipForNow,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [localErr, setLocalErr] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalErr('Escribe un correo electrónico válido.');
      return;
    }
    if (!password || password.length < 6) {
      setLocalErr('La contraseña debe tener mínimo 6 caracteres.');
      return;
    }
    setLocalErr(null);
    await onSubmitAuth({
      email: cleanEmail,
      password,
      displayName: displayName.trim() || undefined,
    });
  };

  return (
    <div
      data-tutorial-layer="true"
      className="fixed inset-0 z-[100140] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-[#FAF8F3] border-2 border-[#161616] rounded-3xl shadow-2xl overflow-hidden text-[#161616]">
        <div className="bg-[#121417] text-white px-6 py-5 flex items-center gap-3.5">
          <FrantBotMascot size={52} mood="celebrating" isSpeaking={false} />
          <div className="min-w-0">
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FDE047] block">
              {isAfterChapterOne
                ? 'CAPÍTULO 1 COMPLETADO · NOVATO EN ASCENSO'
                : 'GUARDAR PROGRESO EN TIENDA TUTORIAL'}
            </span>
            <h3 className="font-serif text-xl font-bold text-white leading-tight m-0 mt-0.5">
              ¿Quieres guardar tu avance?
            </h3>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-[#57544E] leading-relaxed m-0">
            Con solo tu correo y una contraseña guardamos tus puntos XP, títulos desbloqueados y los documentos de prueba de tu tienda Tutorial aislada para que retomes cuando quieras.
          </p>

          {(localErr || errorMsg) && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-[#B91C1C]">
              {localErr || errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#57544E]">
              Tu nombre o negocio (opcional)
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ej. Óptica Horizonte"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DFDCD3] text-sm text-[#161616] outline-none focus:border-[#161616]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#57544E]">
              Correo electrónico *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tucorreo@empresa.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DFDCD3] text-sm text-[#161616] outline-none focus:border-[#161616]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#57544E]">
              Contraseña (para crear o retomar cuenta) *
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DFDCD3] text-sm text-[#161616] outline-none focus:border-[#161616]"
            />
          </div>

          <div className="pt-2 flex flex-col gap-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#D9381E] hover:bg-[#B82B14] disabled:opacity-60 text-white font-extrabold text-xs uppercase tracking-wider border-0 cursor-pointer transition shadow-md"
            >
              {loading ? 'Guardando cuenta tutorial...' : 'Guardar avance y continuar →'}
            </button>

            <button
              type="button"
              onClick={onSkipForNow}
              className="w-full py-2.5 rounded-xl bg-transparent hover:bg-[#EAE6DF] text-[#57544E] hover:text-[#161616] font-bold text-xs border border-[#DFDCD3] cursor-pointer transition"
            >
              Seguir probando sin cuenta
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
