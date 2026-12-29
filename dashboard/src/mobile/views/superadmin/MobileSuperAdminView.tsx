import React, { useState } from 'react';
import { BottomSheet } from '@astryxdesign/core';
import { FieldOpsShell } from '../../components/FieldOpsShell';
import type { FieldOpsDockItem } from '../../components/FieldOpsShell';
import { SystemAlertsPanel } from '../../../components/SystemAlertsPanel';

export interface SuperAdminClientItem {
  id: string;
  name: string;
  phoneNumber: string;
  status: string;
  category?: string;
  contact_name?: string;
  agentPhone?: string;
  planTier?: string;
  isBillingExempt?: boolean;
  billingExemptReason?: string | null;
}

export interface SuperAdminMetrics {
  totalInteractions: number;
  totalApiCost: number;
  totalTokensConsumed: number;
  totalUniqueUsers: number;
}

interface MobileSuperAdminViewProps {
  clients: SuperAdminClientItem[];
  metrics: SuperAdminMetrics;
  activeAlertsCount: number;
  loading: boolean;
  onRefresh: () => void;
  onViewClient?: (clientId: string) => void;
  onToggleStatus: (clientId: string, currentStatus: string) => void;
  onUpdateBillingAccess?: (
    clientId: string,
    payload: { isBillingExempt?: boolean; planTier?: string; billingExemptReason?: string | null }
  ) => void;
  updatingBillingId?: string | null;
  onDeleteClient: (clientId: string, clientName: string) => void;
  onOpenCreateModal: () => void;
  onLogout: () => void;
}

export const MobileSuperAdminView: React.FC<MobileSuperAdminViewProps> = ({
  clients,
  metrics,
  activeAlertsCount,
  loading,
  onRefresh,
  onViewClient,
  onToggleStatus,
  onUpdateBillingAccess,
  updatingBillingId,
  onDeleteClient,
  onOpenCreateModal,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<'tiendas' | 'alertas' | 'consumo' | 'sistema'>('tiendas');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [manageClient, setManageClient] = useState<SuperAdminClientItem | null>(null);

  const filteredClients = clients.filter((c) => {
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && c.status === 'active') ||
      (statusFilter === 'suspended' && c.status !== 'active');
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      (c.name || '').toLowerCase().includes(q) ||
      (c.id || '').toLowerCase().includes(q) ||
      (c.phoneNumber || '').includes(q);
    return matchesStatus && matchesQuery;
  });

  const activeCount = clients.filter((c) => c.status === 'active').length;
  const suspendedCount = clients.length - activeCount;
  const totalHoursSaved = ((metrics.totalInteractions * 3) / 60).toFixed(1);
  const avgCostPerMsg = (metrics.totalApiCost / (metrics.totalInteractions || 1)).toFixed(6);

  // Dock fijo de 4 tabs con acento azul (#2563EB): Tiendas | Alertas | IA Costo | Sistema
  const dockItems: FieldOpsDockItem[] = [
    {
      id: 'tiendas',
      icon: 'store',
      label: 'Tiendas',
      active: activeTab === 'tiendas',
      onClick: () => setActiveTab('tiendas'),
    },
    {
      id: 'alertas',
      icon: 'warning',
      label: 'Alertas',
      badge: activeAlertsCount,
      active: activeTab === 'alertas',
      onClick: () => setActiveTab('alertas'),
    },
    {
      id: 'consumo',
      icon: 'monitoring',
      label: 'IA Costo',
      active: activeTab === 'consumo',
      onClick: () => setActiveTab('consumo'),
    },
    {
      id: 'sistema',
      icon: 'settings_suggest',
      label: 'Sistema',
      active: activeTab === 'sistema',
      onClick: () => setActiveTab('sistema'),
    },
  ];

  const liveManageClient = manageClient
    ? clients.find((c) => c.id === manageClient.id) || manageClient
    : null;

  return (
    <FieldOpsShell
      userName="Super Admin · Frant OS"
      userSubtitle={`Flota Multi-Tenant · ${activeCount}/${clients.length} activas`}
      avatarText="SA"
      accentTheme="blue"
      onLogout={onLogout}
      dockItems={dockItems}
      headerRight={
        <button
          type="button"
          onClick={onRefresh}
          className="mobile-header-glass-btn w-9 h-9 rounded-xl text-white flex items-center justify-center cursor-pointer"
          title="Refrescar datos"
        >
          <span className="material-symbols-outlined text-[18px]">refresh</span>
        </button>
      }
      fab={
        activeTab === 'tiendas' ? (
          <button
            type="button"
            onClick={onOpenCreateModal}
            className="fixed right-4 bottom-[calc(5.2rem+env(safe-area-inset-bottom))] z-30 bg-[#2563EB] hover:bg-[#1D4ED8] text-white border-0 rounded-2xl px-4 py-3 text-xs font-extrabold flex items-center gap-1.5 shadow-[0_8px_20px_rgba(37,99,235,0.4)] cursor-pointer active:scale-95 transition"
          >
            <span className="material-symbols-outlined text-[18px]">add_business</span>
            <span>Nueva Tienda</span>
          </button>
        ) : undefined
      }
    >
      {/* TAB 1: FLOTA DE TIENDAS */}
      {activeTab === 'tiendas' && (
        <div className="space-y-3 pb-16">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-white border border-[#E2DFD7] rounded-xl p-3">
              <span className="text-[10px] text-[#5F5C55] block">Tiendas Activas</span>
              <strong className="font-mono text-lg text-[#121417]">
                {activeCount} / {clients.length}
              </strong>
            </div>
            <div className="bg-white border border-[#E2DFD7] rounded-xl p-3">
              <span className="text-[10px] text-[#5F5C55] block">Alertas Activas</span>
              <strong className="font-mono text-lg text-[#2563EB]">{activeAlertsCount}</strong>
            </div>
          </div>

          <div className="bg-white border border-[#E2DFD7] rounded-xl px-3 py-2 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-[#5F5C55]">search</span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar tienda, ID o WhatsApp..."
              className="w-full bg-transparent border-0 outline-none text-base font-medium text-[#121417]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs text-[#5F5C55] bg-transparent border-0 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'all', label: `Todas (${clients.length})` },
              { id: 'active', label: `Activas (${activeCount})` },
              { id: 'suspended', label: `Pausadas (${suspendedCount})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id as any)}
                className={`py-2 px-1 rounded-xl text-[11px] font-bold border cursor-pointer truncate ${
                  statusFilter === f.id
                    ? 'bg-[#121417] text-white border-[#121417]'
                    : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              Cargando flota de tiendas...
            </div>
          ) : filteredClients.length === 0 ? (
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-6 text-center text-xs text-[#5F5C55]">
              No se encontraron tiendas con ese filtro.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredClients.map((client) => {
                const isActive = client.status === 'active';
                return (
                  <div
                    key={client.id}
                    className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5 shadow-xs space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="text-xs font-extrabold text-[#121417] block truncate">
                          {client.name}
                        </strong>
                        <span className="text-[11px] text-[#5F5C55] block truncate">
                          {client.category || 'ERP'} ·{' '}
                          {client.isBillingExempt ? '👑 VIP Full ∞' : client.planTier || 'esencial'}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          isActive ? 'mobile-soft-green' : 'mobile-soft-red'
                        }`}
                      >
                        {isActive ? 'Activa' : 'Suspendida'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onViewClient?.(client.id)}
                        className="py-2 rounded-xl bg-[#F2F1ED] text-[#121417] text-[11px] font-bold border border-[#E2DFD7] cursor-pointer"
                      >
                        👁️ Entrar como Admin
                      </button>
                      <button
                        type="button"
                        onClick={() => setManageClient(client)}
                        className="py-2 rounded-xl bg-[#2563EB] text-white text-[11px] font-bold border-0 cursor-pointer"
                      >
                        Ajustar Plan
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ALERTAS */}
      {activeTab === 'alertas' && (
        <div className="mobile-erp-card-scope bg-white border border-[#E2DFD7] rounded-2xl p-3 overflow-x-hidden">
          <SystemAlertsPanel />
        </div>
      )}

      {/* TAB 3: IA COSTO */}
      {activeTab === 'consumo' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-[#121417] text-white rounded-2xl p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/60 block">
                Costo API Total
              </span>
              <strong className="font-mono text-lg font-extrabold text-[#86EFAC] block mt-1">
                ${metrics.totalApiCost.toFixed(4)}
              </strong>
              <span className="text-[10px] text-white/60 font-mono block mt-0.5">
                Prom: ${avgCostPerMsg}/msj
              </span>
            </div>
            <div className="bg-[#121417] text-white rounded-2xl p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/60 block">
                Interacciones
              </span>
              <strong className="font-mono text-lg font-extrabold text-white block mt-1">
                {metrics.totalInteractions.toLocaleString('es-CO')}
              </strong>
              <span className="text-[10px] text-[#60A5FA] font-bold block mt-0.5">
                {totalHoursSaved} hrs ahorradas
              </span>
            </div>
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5">
              <span className="text-[10px] font-extrabold uppercase text-[#5F5C55] block">
                Tokens Consumidos
              </span>
              <strong className="font-mono text-base font-extrabold text-[#121417] block mt-1">
                {metrics.totalTokensConsumed.toLocaleString('es-CO')}
              </strong>
            </div>
            <div className="bg-white border border-[#E2DFD7] rounded-2xl p-3.5">
              <span className="text-[10px] font-extrabold uppercase text-[#5F5C55] block">
                Usuarios Únicos
              </span>
              <strong className="font-mono text-base font-extrabold text-[#121417] block mt-1">
                {metrics.totalUniqueUsers.toLocaleString('es-CO')}
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SISTEMA */}
      {activeTab === 'sistema' && (
        <div className="bg-white border border-[#E2DFD7] rounded-2xl divide-y divide-[#EFECE5]">
          <button
            type="button"
            onClick={() => onViewClient?.('admin')}
            className="w-full p-4 flex items-center justify-between bg-transparent border-0 cursor-pointer text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl mobile-soft-red flex items-center justify-center">
                <span className="material-symbols-outlined text-[19px]">storefront</span>
              </div>
              <div>
                <strong className="text-xs font-extrabold text-[#121417] block">Mi Tienda (Diaz Lab)</strong>
                <span className="text-[10.5px] text-[#5F5C55]">Abrir ERP y Bot Global</span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[#9CA3AF] text-[18px]">chevron_right</span>
          </button>

          <button
            type="button"
            onClick={onOpenCreateModal}
            className="w-full p-4 flex items-center justify-between bg-transparent border-0 cursor-pointer text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl mobile-soft-blue flex items-center justify-center">
                <span className="material-symbols-outlined text-[19px]">add_business</span>
              </div>
              <div>
                <strong className="text-xs font-extrabold text-[#121417] block">Registrar Nueva Tienda</strong>
                <span className="text-[10.5px] text-[#5F5C55]">Crear tenant y credenciales</span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[#9CA3AF] text-[18px]">chevron_right</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="w-full p-4 flex items-center justify-between bg-transparent border-0 cursor-pointer text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F2F1ED] text-[#B91C1C] flex items-center justify-center">
                <span className="material-symbols-outlined text-[19px]">logout</span>
              </div>
              <div>
                <strong className="text-xs font-extrabold text-[#B91C1C] block">Cerrar Sesión Super Admin</strong>
                <span className="text-[10.5px] text-[#5F5C55]">Salir de la consola global</span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[#9CA3AF] text-[18px]">chevron_right</span>
          </button>
        </div>
      )}

      {/* BottomSheet de Gestión de Plan, Exención y Estado */}
      <BottomSheet
        isOpen={Boolean(liveManageClient)}
        onOpenChange={(open) => {
          if (!open) setManageClient(null);
        }}
        label={liveManageClient ? `Gestionar · ${liveManageClient.name}` : 'Gestionar Tienda'}
        height="72vh"
      >
        {liveManageClient && (
          <div className="p-4 bg-[#FAF8F3] text-[#121417] space-y-3 h-full overflow-y-auto text-xs select-text">
            <div className="bg-[#F2F1ED] rounded-xl p-3 font-mono text-[11px] text-[#5F5C55]">
              ID: {liveManageClient.id} · WA: {liveManageClient.phoneNumber || 'Sin teléfono'}
            </div>

            {onUpdateBillingAccess && (
              <>
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#5F5C55] block mb-1.5">
                    Cambiar Tier de Plan
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['esencial', 'crecimiento', 'escala'] as const).map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        disabled={updatingBillingId === liveManageClient.id}
                        onClick={() => onUpdateBillingAccess(liveManageClient.id, { planTier: tier })}
                        className={`py-2 rounded-xl font-bold capitalize border cursor-pointer ${
                          (liveManageClient.planTier || 'esencial') === tier
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-white text-[#121417] border-[#E2DFD7]'
                        }`}
                      >
                        {tier}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={updatingBillingId === liveManageClient.id}
                  onClick={() =>
                    onUpdateBillingAccess(liveManageClient.id, {
                      isBillingExempt: !liveManageClient.isBillingExempt,
                      billingExemptReason: !liveManageClient.isBillingExempt
                        ? 'Cortesía Full Indefinida (Sin Cobro)'
                        : null,
                    })
                  }
                  className={`w-full py-2.5 rounded-xl font-bold border cursor-pointer ${
                    liveManageClient.isBillingExempt
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-white border-[#E2DFD7] text-[#121417]'
                  }`}
                >
                  {liveManageClient.isBillingExempt
                    ? 'Quitar Cortesía VIP Full'
                    : '👑 Dar Acceso Full Gratis ∞'}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                onToggleStatus(liveManageClient.id, liveManageClient.status);
                setManageClient(null);
              }}
              className="w-full py-2.5 rounded-xl bg-[#121417] text-white font-bold border-0 cursor-pointer"
            >
              {liveManageClient.status === 'active' ? 'Suspender Tienda' : 'Activar Tienda'}
            </button>

            {liveManageClient.id !== 'admin' && (
              <button
                type="button"
                onClick={() => {
                  const id = liveManageClient.id;
                  const name = liveManageClient.name;
                  setManageClient(null);
                  onDeleteClient(id, name);
                }}
                className="w-full py-2.5 rounded-xl bg-red-50 text-[#B91C1C] font-bold border border-red-200 cursor-pointer"
              >
                Eliminar tienda permanentemente
              </button>
            )}
          </div>
        )}
      </BottomSheet>
    </FieldOpsShell>
  );
};
