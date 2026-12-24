import React, { useEffect, useState } from 'react';
import { findLocalGuideMatches, getGuideForActiveTab } from '../functions/copilotLocalSearch';
import { searchFlowPlaybooks } from '../functions/copilotHowToResponder';
import { searchCopilotEntitiesApi } from '../functions/soporteIAApi';
import type {
  CopilotDrawerTab,
  CopilotEntityMatch,
  ErpFlowPlaybook,
  LocalGuideMatch,
  TopBarCopilotProps,
} from '../types/soporteIA.types';

interface CopilotMenuTabProps {
  props: TopBarCopilotProps;
  onStartProductionGuide: (guide: LocalGuideMatch) => void;
  onSwitchTab: (tab: CopilotDrawerTab, prefillQuestion?: string, autoSend?: boolean) => void;
  onCloseDrawer: () => void;
}

export const CopilotMenuTab: React.FC<CopilotMenuTabProps> = ({
  props,
  onStartProductionGuide,
  onSwitchTab,
  onCloseDrawer,
}) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [entityResults, setEntityResults] = useState<CopilotEntityMatch[]>([]);
  const [guideResults, setGuideResults] = useState<LocalGuideMatch[]>([]);
  const [playbookResults, setPlaybookResults] = useState<ErpFlowPlaybook[]>([]);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setGuideResults([]);
      setPlaybookResults([]);
      setEntityResults([]);
      setSearching(false);
      return;
    }

    // Capa 1 ($0): playbooks concretos y guías locales según permisos
    setPlaybookResults(searchFlowPlaybooks(clean, 3));
    setGuideResults(
      findLocalGuideMatches(clean, {
        billing: props.canBilling,
        inventory: props.canInventory,
        customers: props.canCustomers,
        accounting: props.canAccounting,
        cash: props.canCashShift,
        settings: props.canSettings,
        expenses: props.canExpenses,
      })
    );

    // Capa 2 ($0): búsqueda debounced en productos / clientes / facturas del tenant
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchCopilotEntitiesApi(props.clientId, clean, {
        canInventory: props.canInventory,
        canBilling: props.canBilling,
        canCustomers: props.canCustomers,
        canAccounting: props.canAccounting,
      })
        .then((res) => {
          if (!cancelled) setEntityResults(res);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    query,
    props.clientId,
    props.canInventory,
    props.canBilling,
    props.canCustomers,
    props.canAccounting,
    props.canCashShift,
    props.canSettings,
    props.canExpenses,
  ]);

  const handleEntityAction = (item: CopilotEntityMatch) => {
    onCloseDrawer();
    if (item.kind === 'product') {
      if (props.canBilling) {
        props.onOpenQuickInvoice({
          productId: String(item.raw.id),
          productName: String(item.raw.name || ''),
        });
      } else {
        props.onNavigateErp({ tab: 'inventario' });
      }
      return;
    }
    if (item.kind === 'customer') {
      if (props.canBilling) {
        const full = `${item.raw.name || ''} ${item.raw.last_name || ''}`.trim();
        props.onOpenQuickInvoice({
          customerName: full || item.title,
          customerDocumentNumber: item.raw.document_number || '',
          customerPhone: item.raw.phone || '',
          customerEmail: item.raw.email || '',
          customerAddress: item.raw.address || '',
        });
      } else {
        props.onNavigateErp({ tab: 'clientes' });
      }
      return;
    }
    if (item.kind === 'invoice') {
      onSwitchTab(
        'chat',
        `Necesito revisar o corregir la factura #${item.raw.invoice_number}: `
      );
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Buscador Instantáneo $0 */}
      <div className="relative">
        <span className="material-symbols-outlined text-[16px] text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
          search
        </span>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="¿Cómo hago..., buscar producto, cliente o #FV?"
          className="w-full bg-white border border-[#E2DFD7] focus:border-[#161616] pl-9 pr-8 py-2.5 text-xs outline-none text-[#161616]"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B6862] hover:text-[#161616] bg-transparent border-0 cursor-pointer text-xs"
          >
            ✕
          </button>
        )}
      </div>

      {query.trim().length >= 2 ? (
        <div className="space-y-3 max-h-[370px] overflow-y-auto pr-0.5 custom-scrollbar">
          {/* Planes Reales y Respuestas Concretas ($0) */}
          {playbookResults.length > 0 && (
            <div className="space-y-1.5">
              <span className="font-mono text-[10px] font-bold uppercase text-[#D9381E] block">
                📋 Planes Reales del ERP ($0 tokens)
              </span>
              {playbookResults.map((pb) => (
                <div
                  key={pb.id}
                  className="w-full bg-white border border-[#E2DFD7] hover:border-[#161616] p-2.5 flex items-center justify-between gap-2 transition"
                >
                  <div className="min-w-0 flex-1">
                    <strong className="text-xs text-[#161616] block truncate">{pb.title}</strong>
                    <span className="text-[10px] font-mono text-[#15803D] block truncate">
                      {pb.routePath}
                    </span>
                    <span className="text-[10.5px] text-[#6B6862] block truncate">{pb.summary}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onCloseDrawer();
                        props.onOpenTutorialSandbox(pb.topicId);
                      }}
                      title="Practicar en Guía de Aprendizaje sin afectar producción"
                      className="px-2 py-1 bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#F59E0B]/40 text-[#92400E] font-mono text-[10px] font-bold cursor-pointer"
                    >
                      🎮
                    </button>
                    <button
                      type="button"
                      onClick={() => onSwitchTab('chat', `¿Cómo funciona ${pb.title}?`, true)}
                      className="px-2 py-1 bg-[#161616] hover:bg-[#D9381E] text-white font-mono text-[10px] font-bold border-0 cursor-pointer"
                    >
                      Ver Plan ▶
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Resultados de Guías en Vivo ($0) */}
          {guideResults.length > 0 && (
            <div className="space-y-1.5">
              <span className="font-mono text-[10px] font-bold uppercase text-[#15803D] block">
                🧭 Guías Interactivas ($0 tokens)
              </span>
              {guideResults.map((g) => (
                <div
                  key={g.topicId}
                  className="w-full bg-white border border-[#E2DFD7] hover:border-[#D9381E] p-2.5 flex items-center justify-between gap-2 transition"
                >
                  <button
                    type="button"
                    onClick={() => onStartProductionGuide(g)}
                    className="min-w-0 flex-1 text-left bg-transparent border-0 p-0 cursor-pointer"
                  >
                    <strong className="text-xs text-[#161616] block truncate">{g.title}</strong>
                    <span className="text-[10.5px] text-[#6B6862] block truncate">{g.summary}</span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onCloseDrawer();
                        props.onOpenTutorialSandbox(g.topicId);
                      }}
                      title="Practicar este módulo en Guía de Aprendizaje sin afectar producción"
                      className="px-2 py-1 bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#F59E0B]/40 text-[#92400E] font-mono text-[10px] font-bold cursor-pointer"
                    >
                      🎮 Sandbox ↗
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartProductionGuide(g)}
                      className="px-2 py-1 bg-[#D9381E] hover:bg-[#B82B14] text-white font-mono text-[10px] font-bold border-0 cursor-pointer"
                    >
                      Guiar ▶
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Resultados en Base de Datos ($0) */}
          <div className="space-y-1.5">
            <span className="font-mono text-[10px] font-bold uppercase text-[#6B6862] block">
              📦 Datos de tu Tienda ($0 tokens)
            </span>
            {searching ? (
              <p className="text-[11px] font-mono text-[#6B6862] py-2">Buscando...</p>
            ) : entityResults.length === 0 ? (
              <p className="text-[11px] text-[#6B6862] bg-white border border-dashed border-[#E2DFD7] p-2.5">
                Sin coincidencias directas en catálogo, clientes o facturas.
              </p>
            ) : (
              entityResults.map((item) => (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  onClick={() => handleEntityAction(item)}
                  className="w-full text-left bg-white border border-[#E2DFD7] hover:border-[#161616] p-2.5 flex items-center justify-between gap-2 cursor-pointer transition"
                >
                  <div className="min-w-0">
                    <strong className="text-xs text-[#161616] block truncate">{item.title}</strong>
                    <span className="text-[10.5px] font-mono text-[#6B6862] block truncate">
                      {item.subtitle}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 bg-[#FAF8F3] border border-[#E2DFD7] font-mono text-[10px] font-bold text-[#D9381E] shrink-0">
                    {item.kind === 'invoice'
                      ? 'Corregir →'
                      : props.canBilling
                        ? 'Facturar →'
                        : item.badge}
                  </span>
                </button>
              ))
            )}
          </div>

          {/* Escalamiento explícito a IA Gemini o Ticket Técnico */}
          <div className="bg-[#121417] text-white p-3 space-y-2 rounded-lg">
            <p className="text-[11px] text-[#D4CFC5] m-0">
              ¿Tu duda es muy específica o necesitas ayuda humana/IA?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSwitchTab('chat', query.trim())}
                className="flex-1 py-1.5 px-2.5 bg-[#D9381E] hover:bg-[#B82B14] text-white font-mono text-[10.5px] font-bold border-0 cursor-pointer rounded"
              >
                🤖 Preguntar a la IA
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab('tickets', query.trim())}
                className="py-1.5 px-2.5 bg-white/10 hover:bg-white/20 text-white font-mono text-[10.5px] font-bold border-0 cursor-pointer rounded"
              >
                🎫 Ticket
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Menú Determinista por Rol ($0 tokens) */
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {props.canBilling && (
              <button
                type="button"
                onClick={() => {
                  onCloseDrawer();
                  props.onOpenQuickInvoice();
                }}
                className="text-left bg-white border border-[#E2DFD7] hover:border-[#D9381E] p-3 space-y-1 cursor-pointer transition"
              >
                <span className="text-base block">🧾</span>
                <strong className="text-xs text-[#161616] block">Nueva Factura</strong>
                <span className="text-[10px] text-[#6B6862] block">Abrir POS paso a paso</span>
              </button>
            )}

            {props.canInventory && (
              <button
                type="button"
                onClick={() => {
                  onCloseDrawer();
                  props.onNavigateErp({ tab: 'inventario', subMenu: 'logistica' });
                }}
                className="text-left bg-white border border-[#E2DFD7] hover:border-[#161616] p-3 space-y-1 cursor-pointer transition"
              >
                <span className="text-base block">📦</span>
                <strong className="text-xs text-[#161616] block">Inventario & Stock</strong>
                <span className="text-[10px] text-[#6B6862] block">Crear o consultar SKU</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                onStartProductionGuide(getGuideForActiveTab(props.activeTab, props.storeCategory))
              }
              className="text-left bg-[#FAF8F3] border border-[#15803D]/40 hover:border-[#15803D] p-3 space-y-1 cursor-pointer transition"
            >
              <span className="text-base block">🧭</span>
              <strong className="text-xs text-[#161616] block">Guía de esta pantalla</strong>
              <span className="text-[10px] text-[#15803D] font-semibold block">
                FrantBot en vivo ($0)
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSwitchTab('chat')}
              className="text-left bg-white border border-[#E2DFD7] hover:border-[#D9381E] p-3 space-y-1 cursor-pointer transition"
            >
              <span className="text-base block">🤖</span>
              <strong className="text-xs text-[#161616] block">Preguntar a la IA</strong>
              <span className="text-[10px] text-[#6B6862] block">
                Corregir factura, caja o duda
              </span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2DFD7]">
            <button
              type="button"
              onClick={() => onSwitchTab('tickets')}
              className="px-3 py-1.5 bg-white border border-[#E2DFD7] hover:border-[#161616] text-[11px] font-bold text-[#161616] cursor-pointer"
            >
              🎫 Reportar Fallo Técnico
            </button>

            <button
              type="button"
              onClick={() => {
                onCloseDrawer();
                props.onOpenTutorialSandbox();
              }}
              className="px-3 py-1.5 bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#FCD34D] text-[#92400E] text-[11px] font-bold cursor-pointer"
            >
              🎮 Simulador (/aprende) ↗
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
