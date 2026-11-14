import React, { useState, useEffect } from 'react';
import { Card, Badge } from '@astryxdesign/core';
import { authFetch as fetch } from '../../../utils/api';
import { SaaSErpInvoices } from '../../../components/SaaSErpInvoices';
import { SaaSErpInventory } from '../../../components/SaaSErpInventory';
import { SaaSErpCartera } from '../../../components/SaaSErpCartera';
import { NotificationBell } from '../../../components/NotificationBell';

interface MobileAdminViewProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  onLogout: () => void;
  onSwitchRoleView: (role: string) => void;
  onBackToPc?: () => void;
}

export const MobileAdminView: React.FC<MobileAdminViewProps> = ({
  clientId,
  clientData,
  activeUserName,
  onLogout,
  onSwitchRoleView
}) => {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'facturacion' | 'inventario' | 'cartera'>('dashboard');
  const [metrics, setMetrics] = useState({
    todaySales: 0,
    openOrdersCount: 0,
    cashStatus: 'OK'
  });

  const fetchMetrics = async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/restaurant/kds`);
      const data = await res.json();
      if (data.success) {
        setMetrics(prev => ({
          ...prev,
          openOrdersCount: (data.orders || []).length
        }));
      }
    } catch (e) {
      console.error('Error fetching admin metrics:', e);
    }
  };

  useEffect(() => {
    fetchMetrics();
  }, [clientId]);

  return (
    <div className="flex flex-col min-h-screen bg-[#FAF8F5] text-[#161616] font-sans pb-20 select-none">
      {/* Header Ejecutivo */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5] border-b border-[#E2DFD7] px-4 py-3 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-[#161616] text-white flex items-center justify-center font-bold text-xs font-serif">
            A
          </div>
          <div>
            <h1 className="text-xs font-bold text-[#161616] leading-tight">{activeUserName}</h1>
            <span className="text-[10px] text-[#D9381E] font-bold uppercase tracking-wider block">
              Admin Ejecutivo • {clientData?.name || 'Local'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <NotificationBell
            clientId={clientId}
            onConnectWhatsApp={() => {}}
            onNavigateTab={(t) => setActiveTab(t as any)}
          />
          <button
            type="button"
            onClick={onLogout}
            className="text-xs text-[#6B6862] hover:text-[#161616] cursor-pointer"
          >
            Salir
          </button>
        </div>
      </header>

      {/* Selector de Modo Empleado / Operativo */}
      <div className="bg-[#161616] text-[#FAF8F5] p-2.5 flex items-center justify-between text-xs">
        <span className="font-bold text-[11px] uppercase tracking-wider">Simular Vista:</span>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => onSwitchRoleView('mesero')}
            className="px-2 py-1 bg-white/10 hover:bg-white/20 text-[10px] font-bold uppercase border border-white/20 cursor-pointer"
          >
            🛎️ Mesero
          </button>
          <button
            type="button"
            onClick={() => onSwitchRoleView('empleado')}
            className="px-2 py-1 bg-white/10 hover:bg-white/20 text-[10px] font-bold uppercase border border-white/20 cursor-pointer"
          >
            👤 Empleado
          </button>
          <button
            type="button"
            onClick={() => onSwitchRoleView('domiciliario')}
            className="px-2 py-1 bg-white/10 hover:bg-white/20 text-[10px] font-bold uppercase border border-white/20 cursor-pointer"
          >
            🛵 Repartidor
          </button>
        </div>
      </div>

      {/* Navegación Modular Superior */}
      <nav className="p-2 bg-[#FAF8F5] border-b border-[#E2DFD7]">
        <div className="flex bg-[#EAE6DF] p-1 border border-[#E2DFD7] gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`flex-1 py-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-center border-0 cursor-pointer transition ${
              activeTab === 'dashboard' ? 'bg-white text-[#161616] shadow-xs' : 'text-[#6B6862] bg-transparent'
            }`}
          >
            Resumen
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('facturacion')}
            className={`flex-1 py-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-center border-0 cursor-pointer transition ${
              activeTab === 'facturacion' ? 'bg-white text-[#161616] shadow-xs' : 'text-[#6B6862] bg-transparent'
            }`}
          >
            Facturación
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inventario')}
            className={`flex-1 py-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-center border-0 cursor-pointer transition ${
              activeTab === 'inventario' ? 'bg-white text-[#161616] shadow-xs' : 'text-[#6B6862] bg-transparent'
            }`}
          >
            Stock
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cartera')}
            className={`flex-1 py-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-center border-0 cursor-pointer transition ${
              activeTab === 'cartera' ? 'bg-white text-[#161616] shadow-xs' : 'text-[#6B6862] bg-transparent'
            }`}
          >
            Cartera
          </button>
        </div>
      </nav>

      {/* Contenido según Tab */}
      <div className="flex-1 p-3">
        {activeTab === 'dashboard' && (
          <div className="space-y-3">
            <Card padding={3}>
              <div className="flex justify-between items-center mb-2">
                <span className="text-[10px] font-bold uppercase text-[#6B6862]">Métricas en Tiempo Real</span>
                <Badge variant="green" label="En Vivo" />
              </div>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-2.5">
                  <span className="text-[10px] font-bold text-[#6B6862] uppercase block">Comandas Activas</span>
                  <span className="text-xl font-bold font-serif text-[#161616]">{metrics.openOrdersCount}</span>
                </div>
                <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-2.5">
                  <span className="text-[10px] font-bold text-[#6B6862] uppercase block">Caja / Turno</span>
                  <span className="text-xl font-bold font-serif text-[#137333]">{metrics.cashStatus}</span>
                </div>
              </div>
            </Card>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('facturacion')}
                className="w-full bg-[#161616] hover:bg-[#333] text-white py-3 text-xs font-bold uppercase cursor-pointer transition"
              >
                🧾 Emitir Factura POS
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('inventario')}
                className="w-full border border-[#161616] text-[#161616] py-3 text-xs font-bold uppercase hover:bg-white cursor-pointer transition"
              >
                📦 Revisar Inventario
              </button>
            </div>
          </div>
        )}

        {activeTab === 'facturacion' && (
          <div className="bg-white border border-[#E2DFD7] p-2">
            <SaaSErpInvoices clientId={clientId} />
          </div>
        )}

        {activeTab === 'inventario' && (
          <div className="bg-white border border-[#E2DFD7] p-2">
            <SaaSErpInventory clientId={clientId} />
          </div>
        )}

        {activeTab === 'cartera' && (
          <div className="bg-white border border-[#E2DFD7] p-2">
            <SaaSErpCartera clientId={clientId} />
          </div>
        )}
      </div>
    </div>
  );
};
