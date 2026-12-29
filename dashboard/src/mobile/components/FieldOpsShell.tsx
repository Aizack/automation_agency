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
  bottomPaddingClass?: string;
  onLogout: () => void;
  dockItems?: FieldOpsDockItem[];
  children: React.ReactNode;
}

/**
 * FieldOpsShell — Contenedor unificado Wabi-Sabi Alto Contraste (390px nativo)
 * Cabecera oscura (#121417) + cuerpo papel (#F2F1ED) + dock oscuro fijo (máx. 4 tabs).
 * Usa clases explícitas de mobile.css (cero opacidades Tailwind no estándar).
 */
export const FieldOpsShell: React.FC<FieldOpsShellProps> = ({
  userName,
  userSubtitle,
  avatarText,
  accentTheme = 'vermilion',
  headerRight,
  headerExtra,
  fab,
  bottomPaddingClass = 'pb-28',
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
    <div
      className={`flex flex-col min-h-screen w-full max-w-full overflow-x-hidden bg-[#F2F1ED] text-[#121417] font-sans select-none ${bottomPaddingClass}`}
    >
      {/* Cabecera Oscura de Alto Contraste */}
      <header className="sticky top-0 z-40 mobile-shell-header text-white px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-full text-white flex items-center justify-center font-extrabold text-xs shrink-0 shadow-sm"
              style={{ backgroundColor: isBlue ? '#2563EB' : '#D9381E' }}
            >
              {initials}
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-extrabold text-white leading-tight truncate">
                {userName}
              </h1>
              <span className="text-[11px] text-[#D6D2C9] font-medium block truncate mt-0.5">
                {userSubtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={onLogout}
              className="mobile-header-glass-btn w-9 h-9 rounded-xl text-white flex items-center justify-center cursor-pointer"
              title="Cerrar Sesión"
              aria-label="Cerrar Sesión"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
            </button>
          </div>
        </div>

        {headerExtra && (
          <div className="mt-2.5 pt-2 border-t border-white/10">{headerExtra}</div>
        )}
      </header>

      {/* Contenido Principal */}
      <main className="flex-1 w-full max-w-full overflow-x-hidden px-3.5 pt-3.5 space-y-3.5">
        <PwaMobileShellBanner />
        {children}
      </main>

      {/* Botón Flotante / Barra Sticky Opcional */}
      {fab}

      {/* Dock Inferior Oscuro Fijo (máx. 4 tabs estables) */}
      {dockItems && dockItems.length > 0 && (
        <nav
          aria-label="Navegación principal móvil"
          className="fixed bottom-0 left-0 right-0 z-40 mobile-dock-bar px-2 pt-2 pb-[max(0.7rem,env(safe-area-inset-bottom))] flex items-center justify-around gap-1"
        >
          {dockItems.slice(0, 4).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl border-0 cursor-pointer transition ${
                item.active
                  ? isBlue
                    ? 'mobile-dock-active-blue font-bold'
                    : 'mobile-dock-active-vermilion font-bold'
                  : 'bg-transparent text-[#A8A49B] hover:text-white font-semibold'
              }`}
            >
              <span
                className="material-symbols-outlined text-[21px]"
                style={{
                  color: item.active
                    ? isBlue
                      ? '#60A5FA'
                      : '#FF785A'
                    : '#A8A49B',
                }}
              >
                {item.icon}
              </span>
              <span className="text-[10px] leading-tight tracking-tight truncate max-w-full">
                {item.label}
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="absolute top-0.5 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D9381E] text-white text-[9px] font-extrabold flex items-center justify-center">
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
