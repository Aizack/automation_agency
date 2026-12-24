import React, { useState } from 'react';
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
  onUpdateBillingAccess?: (clientId: string, payload: { isBillingExempt?: boolean; planTier?: string; billingExemptReason?: string | null }) => void;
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
      label: 'Consumo IA',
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

  return (
    <FieldOpsShell
      userName="Super Admin • Frant OS"
      userSubtitle={`Consola Multi-Tenant • ${activeCount}/${clients.length} activas`}
      avatarText="SA"
      accentTheme="blue"
      onLogout={onLogout}
      dockItems={dockItems}
      headerRight={
        <button
          type="button"
          onClick={onRefresh}
          className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white/90 flex items-center justify-center border-0 cursor-pointer transition"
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
        <div className="space-y-3 pb-14">
          {/* Buscador */}
          <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-xl px-3 py-2.5 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-[#5F5C55]">search</span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar tienda, ID o WhatsApp..."
              className="w-full bg-transparent border-0 outline-none text-xs font-medium text-[#121417]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs text-[#6B7280] bg-transparent border-0 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* Filtros Pill */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {[
              { id: 'all', label: `Todas (${clients.length})` },
              { id: 'active', label: `Activas (${activeCount})` },
              { id: 'suspended', label: `Suspendidas (${suspendedCount})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id as any)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap border cursor-pointer transition ${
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
                    className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-3.5 shadow-xs space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full bg-[#EAE7DF] text-[#3F3D38] text-[10px] font-extrabold uppercase">
                          {client.category || 'ERP'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            client.isBillingExempt
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : 'bg-[#F3F4F6] text-[#374151]'
                          }`}
                        >
                          {client.isBillingExempt ? '👑 VIP Full ∞' : (client.planTier || 'esencial')}
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          isActive
                            ? 'bg-[#E7F6EC] text-[#15803D]'
                            : 'bg-[#FEE2E2] text-[#B91C1C]'
                        }`}
                      >
                        {isActive ? '● ACTIVA' : '● SUSPENDIDA'}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-extrabold text-[#121417] leading-snug">
                        {client.name}
                      </h3>
                      <p className="text-[11px] text-[#5F5C55] font-mono mt-0.5 truncate">
                        {client.phoneNumber || 'Sin teléfono'} • {client.id}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onViewClient?.(client.id)}
                        className="py-2 px-3 rounded-xl bg-[#121417] text-white text-[11px] font-extrabold border-0 cursor-pointer flex items-center justify-center gap-1"
                      >
                        <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                        Entrar al ERP
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleStatus(client.id, client.status)}
                        className="py-2 px-3 rounded-xl bg-white text-[#121417] border-[1.5px] border-[#D5D1C8] text-[11px] font-extrabold cursor-pointer"
                      >
                        {isActive ? 'Suspender' : 'Activar'}
                      </button>
                    </div>

                    {onUpdateBillingAccess && (
                      <button
                        type="button"
                        disabled={updatingBillingId === client.id}
                        onClick={() =>
                          onUpdateBillingAccess(client.id, {
                            isBillingExempt: !client.isBillingExempt,
                            billingExemptReason: !client.isBillingExempt
                              ? 'Cortesía Full Indefinida (Sin Cobro)'
                              : null,
                          })
                        }
                        className={`w-full py-1.5 rounded-lg text-[10.5px] font-bold border cursor-pointer transition ${
                          client.isBillingExempt
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-[#F9FAFB] border-[#D5D1C8] text-[#121417]'
                        }`}
                      >
                        {client.isBillingExempt ? 'Quitar Cortesía VIP Full' : 'Dar Acceso Full Gratis ∞'}
                      </button>
                    )}

                    {client.id !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => onDeleteClient(client.id, client.name)}
                        className="w-full py-1.5 rounded-lg bg-transparent text-[#B91C1C] text-[10.5px] font-bold border-0 cursor-pointer hover:bg-[#FEE2E2]/50"
                      >
                        Eliminar tienda permanentemente
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ALERTAS NOC */}
      {activeTab === 'alertas' && (
        <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-3 overflow-x-hidden">
          <SystemAlertsPanel />
        </div>
      )}

      {/* TAB 3: CONSUMO IA & MÉTRICAS */}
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

            <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#5F5C55] block">
                Tokens Consumidos
              </span>
              <strong className="font-mono text-base font-extrabold text-[#121417] block mt-1">
                {metrics.totalTokensConsumed.toLocaleString('es-CO')}
              </strong>
            </div>

            <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#5F5C55] block">
                Usuarios Únicos
              </span>
              <strong className="font-mono text-base font-extrabold text-[#121417] block mt-1">
                {metrics.totalUniqueUsers.toLocaleString('es-CO')}
              </strong>
            </div>
          </div>

          <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl p-4 space-y-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#5F5C55] block">
              Resumen de Flota
            </span>
            <div className="flex items-center justify-between text-xs py-1.5 border-b border-[#EFECE5]">
              <span className="text-[#5F5C55]">Tiendas Activas</span>
              <strong className="font-mono text-[#15803D]">{activeCount}</strong>
            </div>
            <div className="flex items-center justify-between text-xs py-1.5 border-b border-[#EFECE5]">
              <span className="text-[#5F5C55]">Tiendas Suspendidas</span>
              <strong className="font-mono text-[#B91C1C]">{suspendedCount}</strong>
            </div>
            <div className="flex items-center justify-between text-xs py-1.5">
              <span className="text-[#5F5C55]">Alertas Activas</span>
              <strong className="font-mono text-[#B45309]">{activeAlertsCount}</strong>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SISTEMA & ACCESOS */}
      {activeTab === 'sistema' && (
        <div className="space-y-3">
          <div className="bg-white border-[1.5px] border-[#E2DFD7] rounded-2xl divide-y divide-[#EFECE5]">
            <button
              type="button"
              onClick={() => onViewClient?.('admin')}
              className="w-full p-4 flex items-center justify-between bg-transparent border-0 cursor-pointer text-left"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#FEE2E2] text-[#D9381E] flex items-center justify-center">
                  <span className="material-symbols-outlined text-[19px]">storefront</span>
                </div>
                <div>
                  <strong className="text-xs font-extrabold text-[#121417] block">
                    Mi Tienda (Diaz Lab)
                  </strong>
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
                <div className="w-9 h-9 rounded-xl bg-[#DBEAFE] text-[#1D4ED8] flex items-center justify-center">
                  <span className="material-symbols-outlined text-[19px]">add_business</span>
                </div>
                <div>
                  <strong className="text-xs font-extrabold text-[#121417] block">
                    Registrar Nueva Tienda
                  </strong>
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
                  <strong className="text-xs font-extrabold text-[#B91C1C] block">
                    Cerrar Sesión Super Admin
                  </strong>
                  <span className="text-[10.5px] text-[#5F5C55]">Salir de la consola global</span>
                </div>
              </div>
              <span className="material-symbols-outlined text-[#9CA3AF] text-[18px]">chevron_right</span>
            </button>
          </div>
        </div>
      )}
    </FieldOpsShell>
  );
};
