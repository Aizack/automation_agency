import React, { useCallback, useEffect, useState } from 'react';
import { FrantBotMascot } from '../../ModoRecorrido/components/FrantBotMascot';
import { fetchChangeRequestsApi, reviewChangeRequestApi } from '../functions/soporteIAApi';
import { ChangeRequestCard } from './ChangeRequestCard';
import { CopilotMenuTab } from './CopilotMenuTab';
import { CopilotAiChatTab } from './CopilotAiChatTab';
import { CopilotTicketsTab } from './CopilotTicketsTab';
import { ProductionGuideBubble } from './ProductionGuideBubble';
import type {
  AiChangeRequest,
  CopilotDrawerTab,
  LocalGuideMatch,
  TopBarCopilotProps,
} from '../types/soporteIA.types';

/**
 * Copiloto Unificado en la barra superior de producción:
 * Menú Determinista ($0) -> Buscador de tienda ($0) -> Preguntar a la IA (cuota) -> Tickets AutoFix.
 */
export const TopBarCopilot: React.FC<TopBarCopilotProps> = (props) => {
  const {
    clientId,
    activeTab,
    pendingApprovalsCount,
    isAdminReviewer,
    externalOpenRequest,
    onNavigateErp,
    onOpenTutorialSandbox,
    onRefreshPendingCount,
  } = props;

  const [isOpen, setIsOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<CopilotDrawerTab>('menu');
  const [requests, setRequests] = useState<AiChangeRequest[]>([]);
  const [localPendingCount, setLocalPendingCount] = useState(pendingApprovalsCount);
  const [chatPrefill, setChatPrefill] = useState<{ text: string; autoSend?: boolean; nonce: number } | null>(null);
  const [contextInvoice, setContextInvoice] = useState<string | null>(null);
  const [ticketPrefill, setTicketPrefill] = useState<{
    title: string;
    description: string;
    nonce: number;
  } | null>(null);
  const [activeGuide, setActiveGuide] = useState<LocalGuideMatch | null>(null);

  useEffect(() => {
    setLocalPendingCount(pendingApprovalsCount);
  }, [pendingApprovalsCount]);

  const loadRequests = useCallback(async () => {
    if (!clientId) return;
    const data = await fetchChangeRequestsApi(clientId, 'all');
    setRequests(data.requests);
    setLocalPendingCount(data.pendingCount);
  }, [clientId]);

  useEffect(() => {
    if (isOpen) {
      loadRequests().catch(() => undefined);
    }
  }, [isOpen, loadRequests]);

  useEffect(() => {
    if (!externalOpenRequest) return;
    setDrawerTab(externalOpenRequest.tab || 'chat');
    if (externalOpenRequest.invoiceNumber) {
      setContextInvoice(externalOpenRequest.invoiceNumber);
      setChatPrefill({
        text: `Necesito revisar o corregir la factura #${externalOpenRequest.invoiceNumber}: `,
        nonce: Date.now(),
      });
    }
    setIsOpen(true);
  }, [externalOpenRequest]);

  const handleReviewRequest = async (
    requestId: string,
    decision: 'approve' | 'reject',
    reviewNotes?: string
  ) => {
    const res = await reviewChangeRequestApi(clientId, requestId, decision, reviewNotes);
    if (!res.success) {
      alert(res.error || 'No se pudo aplicar la revisión.');
      return;
    }
    await loadRequests();
    onRefreshPendingCount();
  };

  const handleSwitchTab = (
    tab: CopilotDrawerTab,
    prefillQuestion?: string,
    autoSend = false
  ) => {
    if (prefillQuestion) {
      if (tab === 'tickets') {
        setTicketPrefill({
          title: prefillQuestion.slice(0, 80),
          description: prefillQuestion,
          nonce: Date.now(),
        });
      } else {
        setChatPrefill({
          text: prefillQuestion,
          autoSend,
          nonce: Date.now(),
        });
      }
    }
    setDrawerTab(tab);
  };

  const badgeCount = isAdminReviewer ? localPendingCount : 0;

  return (
    <div className="relative">
      {/* Botón Único en la Barra Superior */}
      <button
        type="button"
        data-tour="top-bar-copilot"
        onClick={() => setIsOpen((v) => !v)}
        className={`relative flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold cursor-pointer transition shadow-2xs ${
          isOpen
            ? 'bg-[#121417] text-white border-[#121417]'
            : 'bg-[#FAF8F3] hover:bg-[#EFECE4] text-[#161616] border-[#D4CFC5]'
        }`}
        title="Asistente FrantBot · Guías ($0), Buscador rápido, IA y Tickets"
      >
        <FrantBotMascot size={22} mood={activeGuide ? 'happy' : 'idle'} animateFloat={false} />
        <span className="hidden lg:inline">Asistente IA</span>
        {badgeCount > 0 && (
          <span className="px-1.5 py-0.2 rounded-full bg-[#D9381E] text-white font-mono text-[9.5px] font-extrabold leading-tight">
            {badgeCount}
          </span>
        )}
      </button>

      {/* Cajón Desplegable Compacto del Copiloto */}
      {isOpen && (
        <div className="fixed right-3 top-14 z-[9990] w-[420px] max-w-[calc(100vw-24px)] bg-[#F6F4EE] border-2 border-[#161616] shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh-76px)] text-left animate-fade-in">
          {/* Cabecera Oscura */}
          <div className="bg-[#121417] text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <FrantBotMascot size={32} mood="idle" animateFloat={false} />
              <div className="min-w-0">
                <span className="font-mono text-[9px] font-extrabold uppercase tracking-widest text-[#FF8C73] block">
                  COPILOTO FRANT ERP · PRODUCCIÓN
                </span>
                <h4 className="font-serif text-sm font-bold text-white m-0 truncate">
                  Asistente, Guías & Soporte
                </h4>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-7 h-7 rounded bg-white/10 hover:bg-[#D9381E] text-white border-0 cursor-pointer text-xs font-bold"
            >
              ✕
            </button>
          </div>

          {/* Pestañas del Copiloto */}
          <div className="px-2.5 pt-2 bg-[#FAF8F3] border-b border-[#E2DFD7] flex items-center gap-1 overflow-x-auto shrink-0">
            <button
              type="button"
              onClick={() => setDrawerTab('menu')}
              className={`px-2.5 py-2 text-[11px] font-mono font-bold border-b-2 bg-transparent border-t-0 border-x-0 cursor-pointer whitespace-nowrap ${
                drawerTab === 'menu'
                  ? 'border-[#D9381E] text-[#D9381E]'
                  : 'border-transparent text-[#6B6862] hover:text-[#161616]'
              }`}
            >
              Menú ($0)
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('chat')}
              className={`px-2.5 py-2 text-[11px] font-mono font-bold border-b-2 bg-transparent border-t-0 border-x-0 cursor-pointer whitespace-nowrap ${
                drawerTab === 'chat'
                  ? 'border-[#D9381E] text-[#D9381E]'
                  : 'border-transparent text-[#6B6862] hover:text-[#161616]'
              }`}
            >
              Preguntar IA
            </button>
            {isAdminReviewer && (
              <button
                type="button"
                onClick={() => setDrawerTab('approvals')}
                className={`px-2.5 py-2 text-[11px] font-mono font-bold border-b-2 bg-transparent border-t-0 border-x-0 cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                  drawerTab === 'approvals'
                    ? 'border-[#D9381E] text-[#D9381E]'
                    : 'border-transparent text-[#6B6862] hover:text-[#161616]'
                }`}
              >
                <span>Aprobaciones</span>
                {localPendingCount > 0 && (
                  <span className="px-1.5 py-0.2 bg-[#D9381E] text-white text-[9px]">
                    {localPendingCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setDrawerTab('tickets')}
              className={`px-2.5 py-2 text-[11px] font-mono font-bold border-b-2 bg-transparent border-t-0 border-x-0 cursor-pointer whitespace-nowrap ${
                drawerTab === 'tickets'
                  ? 'border-[#D9381E] text-[#D9381E]'
                  : 'border-transparent text-[#6B6862] hover:text-[#161616]'
              }`}
            >
              Tickets
            </button>
          </div>

          {/* Contenido Dinámico */}
          <div className="p-3.5 overflow-y-auto flex-1 custom-scrollbar">
            {drawerTab === 'menu' && (
              <CopilotMenuTab
                props={props}
                onStartProductionGuide={(guide) => {
                  setIsOpen(false);
                  setActiveGuide(guide);
                }}
                onSwitchTab={handleSwitchTab}
                onCloseDrawer={() => setIsOpen(false)}
              />
            )}

            {drawerTab === 'chat' && (
              <CopilotAiChatTab
                clientId={clientId}
                storeCategory={props.storeCategory}
                permissions={{
                  cash: props.canCashShift,
                  billing: props.canBilling,
                  expenses: props.canExpenses,
                  inventory: props.canInventory,
                  customers: props.canCustomers,
                  accounting: props.canAccounting,
                  settings: props.canSettings,
                }}
                isAdminReviewer={isAdminReviewer}
                requests={requests}
                contextInvoice={contextInvoice}
                prefillMessage={chatPrefill}
                onClearPrefill={() => setChatPrefill(null)}
                onNavigateErp={(opts) => {
                  setIsOpen(false);
                  onNavigateErp(opts);
                }}
                onStartProductionGuide={(guide) => {
                  setIsOpen(false);
                  setActiveGuide(guide);
                }}
                onOpenTutorialSandbox={(topicId) => {
                  setIsOpen(false);
                  onOpenTutorialSandbox(topicId);
                }}
                onReviewRequest={handleReviewRequest}
                onRefreshRequests={async () => {
                  await loadRequests();
                  onRefreshPendingCount();
                }}
                onEscalateToTicket={(title, description) => {
                  setTicketPrefill({ title, description, nonce: Date.now() });
                  setDrawerTab('tickets');
                }}
              />
            )}

            {drawerTab === 'approvals' && isAdminReviewer && (
              <div className="space-y-2.5 max-h-[390px] overflow-y-auto pr-0.5 custom-scrollbar">
                {requests.filter((r) => r.status === 'pending').length === 0 ? (
                  <p className="text-xs font-mono text-[#6B6862] py-8 text-center">
                    No hay solicitudes pendientes de aprobación en esta sede.
                  </p>
                ) : (
                  requests
                    .filter((r) => r.status === 'pending')
                    .map((req) => (
                      <ChangeRequestCard
                        key={req.id}
                        request={req}
                        isAdminReviewer={isAdminReviewer}
                        onReview={handleReviewRequest}
                      />
                    ))
                )}
              </div>
            )}

            {drawerTab === 'tickets' && (
              <CopilotTicketsTab
                clientId={clientId}
                activeTab={activeTab}
                prefillDraft={ticketPrefill}
                onClearPrefill={() => setTicketPrefill(null)}
              />
            )}
          </div>
        </div>
      )}

      {/* Guía Flotante en Vivo sobre Producción ($0 tokens) */}
      {activeGuide && (
        <ProductionGuideBubble
          guide={activeGuide}
          onNavigateErp={onNavigateErp}
          onOpenTutorialSandbox={onOpenTutorialSandbox}
          onClose={() => setActiveGuide(null)}
        />
      )}
    </div>
  );
};
