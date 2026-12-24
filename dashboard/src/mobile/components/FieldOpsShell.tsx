import React from 'react';
import { PwaMobileShellBanner } from './PwaInstallButton';

export interface FieldOpsDockItem {
  id: string;
  icon: string;
  label: string;
  badge?: number;
  active: boolean;
  onClick: () => void;
}

interface FieldOpsShellProps {
  userName: string;
  userSubtitle: string;
  avatarText?: string;
  accentTheme?: 'vermilion' | 'blue';
  headerRight?: React.ReactNode;
  headerExtra?: React.ReactNode;
  fab?: React.ReactNode;
  onLogout: () => void;
  dockItems?: FieldOpsDockItem[];
  children: React.ReactNode;
}

/**
 * FieldOpsShell — Contenedor unificado estilo "Astryx Field Ops (Alto Contraste)"
 * Cabecera oscura (#121417) con bordes redondeados + cuerpo cálido (#F2F1ED) + dock oscuro fijo.
 * Incluye soporte safe-area-inset para barras de gestos iOS/Android y empaquetado APK Capacitor.
 */
export const FieldOpsShell: React.FC<FieldOpsShellProps> = ({
  userName,
  userSubtitle,
  avatarText,
  accentTheme = 'vermilion',
  headerRight,
  headerExtra,
  fab,
  onLogout,
  dockItems,
  children,
}) => {
  const isBlue = accentTheme === 'blue';
  const initials =
    avatarText ||
    (userName || 'U')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('');

  return (
    <div className="flex flex-col min-h-screen bg-[#F2F1ED] text-[#121417] font-sans select-none pb-28">
      {/* Cabecera Oscura de Alto Contraste */}
      <header className="sticky top-0 z-40 bg-[#121417] text-white rounded-b-[22px] px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-4 shadow-[0_8px_20px_rgba(0,0,0,0.16)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-full text-white flex items-center justify-center font-extrabold text-sm shrink-0 shadow-sm ${
                isBlue ? 'bg-[#2563EB]' : 'bg-[#D9381E]'
              }`}
            >
              {initials}
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-extrabold text-white leading-tight truncate">
                {userName}
              </h1>
              <span className="text-[11px] text-white/70 font-medium block truncate mt-0.5">
                {userSubtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={onLogout}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white/85 flex items-center justify-center border-0 cursor-pointer transition"
              title="Cerrar Sesión"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
            </button>
          </div>
        </div>

        {headerExtra && <div className="mt-3 pt-2.5 border-t border-white/10">{headerExtra}</div>}
      </header>

      {/* Contenido Principal */}
      <main className="flex-1 px-3.5 pt-4 space-y-4">
        <PwaMobileShellBanner />
        {children}
      </main>

      {/* Botón Flotante Opcional (FAB) */}
      {fab}

      {/* Dock Inferior Oscuro Fijo */}
      {dockItems && dockItems.length > 0 && (
        <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#121417] border-t border-white/10 px-1.5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-around shadow-[0_-6px_20px_rgba(0,0,0,0.2)]">
          {dockItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl border-0 cursor-pointer transition ${
                item.active
                  ? isBlue
                    ? 'bg-[#2563EB]/28 text-white font-bold'
                    : 'bg-[#D9381E]/25 text-white font-bold'
                  : 'bg-transparent text-[#9CA3AF] hover:text-white font-semibold'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[20px] ${
                  item.active
                    ? isBlue
                      ? 'text-[#60A5FA]'
                      : 'text-[#FF6B52]'
                    : 'text-[#9CA3AF]'
                }`}
              >
                {item.icon}
              </span>
              <span className="text-[9.5px] leading-tight tracking-tight truncate max-w-full">
                {item.label}
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="absolute top-0.5 right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#D9381E] text-white text-[9px] font-extrabold flex items-center justify-center">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
};
