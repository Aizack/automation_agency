import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getStoredToken } from '../utils/api';

export interface AlertItem {
  id: string;
  alert_key: string;
  severity: string;
  message: string;
  details?: string;
  status: string;
  created_at: string;
  client_id?: string;
}

interface NotificationBellProps {
  clientId: string;
  onConnectWhatsApp: () => void;
  onNavigateTab?: (tab: string) => void;
  variant?: 'light' | 'dark';
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  clientId,
  onConnectWhatsApp,
  onNavigateTab,
  variant = 'light',
}) => {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobileViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const fetchAlerts = async () => {
    try {
      setLoading(true);
      const token = getStoredToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/clients/${clientId}/alerts/active`, { headers });
      const data = await res.json();
      if (data.success) {
        setAlerts(data.alerts || []);
      }
    } catch (err) {
      console.error('[NotificationBell] Error cargando alertas:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
    const handleAlertUpdate = () => {
      fetchAlerts();
    };
    window.addEventListener('sse:alert_update', handleAlertUpdate);
    return () => {
      window.removeEventListener('sse:alert_update', handleAlertUpdate);
    };
  }, [clientId]);

  useEffect(() => {
    if (!isOpen || isMobileViewport) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, isMobileViewport]);

  const handleResolve = async (alertId: string) => {
    try {
      const token = getStoredToken();
      const res = await fetch(`/api/clients/${clientId}/alerts/${alertId}/resolve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json();
      if (data.success) {
        setAlerts((prev) => prev.filter((a) => a.id !== alertId));
      }
    } catch (err) {
      console.error('[NotificationBell] Error resolviendo alerta:', err);
    }
  };

  const handleResolveAll = async () => {
    try {
      const token = getStoredToken();
      await Promise.all(
        alerts.map((alert) =>
          fetch(`/api/clients/${clientId}/alerts/${alert.id}/resolve`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          })
        )
      );
      setAlerts([]);
    } catch (err) {
      console.error('[NotificationBell] Error desestimando todas las alertas:', err);
    }
  };

  const handleActionClick = (alert: AlertItem) => {
    handleResolve(alert.id);
    if (
      alert.alert_key.includes('whatsapp') ||
      alert.message.toLowerCase().includes('whatsapp') ||
      alert.message.toLowerCase().includes('qr')
    ) {
      onConnectWhatsApp();
      if (onNavigateTab) onNavigateTab('resumen');
      setIsOpen(false);
    }
  };

  const visibleAlerts = alerts.filter((alert) => {
    const msg = (alert.message || '').toLowerCase();
    const details = (alert.details || '').toLowerCase();
    const key = (alert.alert_key || '').toLowerCase();
    return (
      !msg.includes('puppeteer') &&
      !details.includes('puppeteer') &&
      !key.includes('whatsapp_initialization_error')
    );
  });

  const activeCount = visibleAlerts.length;

  const panelBody = (
    <>
      <div className="flex items-center justify-between px-4 py-3.5 bg-[#FAF8F3] border-b border-[#E2DFD7] sticky top-0 z-10">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="font-serif text-xl font-normal text-[#121417] truncate"
            style={{ fontFamily: '"Instrument Serif", Georgia, serif' }}
          >
            Notificaciones
          </span>
          {activeCount > 0 && (
            <span className="mobile-soft-red text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0">
              {activeCount} pendientes
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={handleResolveAll}
              className="text-[#D9381E] hover:underline text-[11px] font-bold cursor-pointer bg-transparent border-0"
              title="Marcar todas las notificaciones como leídas"
            >
              Limpiar todas
            </button>
          )}
          <button
            type="button"
            onClick={() => fetchAlerts()}
            className="text-[#5F5C55] hover:text-[#121417] transition text-xs font-bold flex items-center cursor-pointer bg-transparent border-0"
            title="Actualizar"
          >
            <span className={`material-symbols-outlined text-[17px] ${loading ? 'animate-spin' : ''}`}>
              sync
            </span>
          </button>
          {isMobileViewport && (
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-7 h-7 rounded-lg bg-[#EAE7DF] text-[#121417] flex items-center justify-center border-0 cursor-pointer"
              aria-label="Cerrar notificaciones"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          )}
        </div>
      </div>

      <div className={isMobileViewport ? 'divide-y divide-[#E2DFD7]' : 'max-h-96 overflow-y-auto divide-y divide-[#E2DFD7]'}>
        {visibleAlerts.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#5F5C55]">
            <span className="material-symbols-outlined text-3xl mb-1 text-[#15803D] block">
              check_circle
            </span>
            No tienes notificaciones pendientes. Todo funciona correctamente.
          </div>
        ) : (
          visibleAlerts.map((alert) => {
            const isWa =
              alert.alert_key.includes('whatsapp') || alert.message.toLowerCase().includes('whatsapp');
            return (
              <div
                key={alert.id}
                className="p-4 hover:bg-[#FAF8F3] transition-colors flex flex-col gap-2 relative group bg-white"
              >
                <div className="flex items-start gap-2.5 pr-6">
                  <span
                    className={`material-symbols-outlined text-[20px] mt-0.5 shrink-0 ${
                      isWa ? 'text-[#D9381E]' : 'text-amber-600'
                    }`}
                  >
                    {isWa ? 'phonelink_erase' : 'warning'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <h4 className="text-xs font-extrabold text-[#121417] truncate">
                        {isWa ? 'Conexión de WhatsApp' : 'Alerta de Sistema'}
                      </h4>
                      <span className="text-[10px] font-mono text-[#5F5C55] shrink-0">
                        {new Date(alert.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-[#121417] mt-0.5 leading-relaxed">{alert.message}</p>
                    {alert.details && (
                      <p className="text-[11px] text-[#5F5C55] mt-1 italic">{alert.details}</p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleResolve(alert.id)}
                  className="absolute top-3 right-3 text-[#5F5C55] hover:text-[#D9381E] p-1 rounded transition cursor-pointer bg-transparent border-0"
                  title="Descartar notificación"
                >
                  <span className="material-symbols-outlined text-[16px]">close</span>
                </button>

                <div className="flex flex-wrap items-center justify-end gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => handleResolve(alert.id)}
                    className="px-2.5 py-1.5 bg-[#EAE7DF] hover:bg-[#dedad0] text-[#121417] text-[11px] font-bold rounded-lg transition cursor-pointer flex items-center gap-1 border-0"
                  >
                    <span className="material-symbols-outlined text-[14px]">check</span>
                    <span>Marcar leída</span>
                  </button>
                  {isWa && (
                    <button
                      type="button"
                      onClick={() => handleActionClick(alert)}
                      className="px-3 py-1.5 bg-[#D9381E] hover:bg-[#b82d16] text-white text-[11px] font-bold rounded-lg transition flex items-center gap-1 shadow-sm cursor-pointer border-0"
                    >
                      <span className="material-symbols-outlined text-[14px]">smart_toy</span>
                      <span>Ver Config. Meta</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <div className="relative inline-block text-left" ref={popoverRef}>
      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => {
            if (!prev) fetchAlerts();
            return !prev;
          });
        }}
        className={
          variant === 'dark'
            ? 'mobile-header-glass-btn relative w-9 h-9 rounded-xl text-white flex items-center justify-center cursor-pointer outline-none'
            : 'relative p-2 rounded-[4px] hover:bg-[#E2DFD7]/40 transition-colors flex items-center justify-center text-[#161616] cursor-pointer outline-none border border-transparent hover:border-[#E2DFD7]'
        }
        title="Notificaciones del Sistema"
        aria-label="Notificaciones del Sistema"
      >
        <span className="material-symbols-outlined text-[20px]">notifications</span>

        {activeCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-[#D9381E] text-[9.5px] font-extrabold text-white shadow-sm">
            {activeCount > 9 ? '9+' : activeCount}
          </span>
        )}
      </button>

      {/* En móvil (< 768px): Modal centrado en el medio de la pantalla vía Portal */}
      {isOpen &&
        isMobileViewport &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="mobile-center-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Notificaciones"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsOpen(false);
            }}
          >
            <div className="mobile-center-modal-card font-sans text-[#121417]">
              {panelBody}
            </div>
          </div>,
          document.body
        )}

      {/* En escritorio (>= 768px): Popover dropdown clásico */}
      {isOpen && !isMobileViewport && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-[6px] bg-[#F6F4EE] border border-[#E2DFD7] shadow-xl z-50 overflow-hidden font-sans text-[#161616]">
          {panelBody}
        </div>
      )}
    </div>
  );
};
