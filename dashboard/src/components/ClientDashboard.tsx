import React, { useState, useEffect } from 'react';
import { FrantLogo } from './FrantLogo';
import { authFetch as fetch, clearAllSessionData } from '../utils/api';
import { getStoredSessionAccess, hasModulePermission, getDefaultSessionTab } from '../utils/roleAccess';
import { SaaSErpInventory } from './SaaSErpInventory';
import { SaaSErpInvoices } from './SaaSErpInvoices';
import { SaaSErpInvoices2 } from './SaaSErpInvoices2';
import { SaaSErpCartera } from './SaaSErpCartera';
import { SaaSErpDomicilios } from './SaaSErpDomicilios';
import { SaaSErpSuppliers } from './SaaSErpSuppliers';
import { SaaSErpPurchaseOrders } from './SaaSErpPurchaseOrders';
import { SaaSErpFormulas } from './SaaSErpFormulas';
import { SaaSErpLabJobs } from './SaaSErpLabJobs';
import { SaaSErpStoreSettings } from './SaaSErpStoreSettings';
import { SaaSErpAppointments } from './SaaSErpAppointments';
import { SaaSErpEmployees } from './SaaSErpEmployees';
import { SaaSErpCRM } from './SaaSErpCRM';
import { SaaSErpCampaigns } from './SaaSErpCampaigns';
import { SaaSErpMarketing } from './SaaSErpMarketing';
import { SystemAlertsPanel } from './SystemAlertsPanel';
import { SaaSErpUsers } from './SaaSErpUsers';
import { SaaSErpAccounting } from './SaaSErpAccounting';
import { SaaSErpExpenses } from './SaaSErpExpenses';
import { SaaSErpAuditLogs } from './SaaSErpAuditLogs';
import { RestaurantKdsDisplay } from './RestaurantKdsDisplay';
import { RestaurantWaiterPortal } from './RestaurantWaiterPortal';
import { RestaurantMenuBuilder } from './RestaurantMenuBuilder';
import { EnterprisePlanningModule } from './EnterprisePlanningModule';
import { RawMaterialsInventory } from './RawMaterialsInventory';
import { SaaSErpSupportDocuments } from './SaaSErpSupportDocuments';
import { SaaSErpCashShifts } from './SaaSErpCashShifts';
import { SaaSErpSupportTickets } from './SaaSErpSupportTickets';
import { SaaSErpSalesTargets } from './SaaSErpSalesTargets';
import { SaaSErpQuotes } from './SaaSErpQuotes';
import { SaaSErpHabilitacionDian } from './SaaSErpHabilitacionDian';
import { SaaSErpAiAgentModule } from './SaaSErpAiAgentModule';
import { SaaSErpEmployeeProfile } from './SaaSErpEmployeeProfile';
import { NotificationBell } from './NotificationBell';
import { MobileRoleRouter } from '../mobile/router/MobileRoleRouter';
import { ShiftClockLabel } from './ShiftClockLabel';
import {
  shouldRenderMobileWorkspace,
  isPhoneTouchHardware,
  getErpViewModeOverride,
  setErpViewModeOverride,
  VIEW_MODE_EVENT,
} from '../mobile/utils/deviceViewport';
import { OrquestadorCockpit } from '../modulos/orquestadorCockpit';
import {
  OrquestadorSoporteIA,
  TopBarCopilot,
  type CopilotDrawerTab,
} from '../modulos/orquestadorSoporteIA';
import { FrantBotMascot } from '../modulos/ModoRecorrido/components/FrantBotMascot';
import { SaaSErpECommerceWizard } from './SaaSErpECommerceWizard';

interface Client {
  id: string;
  name: string;
  phoneNumber: string;
  systemPrompt: string;
  activeTools: string[];
  status: string;
  agentPhone?: string;
  driveFolderId?: string;
  logo_url?: string;
  category?: string;
  enabledModules?: any;
  branchName?: string;
  branch_name?: string;
  isMainBranch?: boolean;
  is_main_branch?: boolean;
  parentClientId?: string;
  parent_client_id?: string;
  hasCustomTaxId?: boolean;
  legalName?: string;
  customTaxId?: string;
  phone?: string;
  address?: string;
  mfa_enabled?: boolean;
  mfa_methods?: string[];
  country?: string;
  timezone?: string;
}

interface Interaction {
  sender_phone: string;
  message_text: string;
  response_text: string;
  api_cost: string;
  timestamp: string;
}

interface WhatsappStatus {
  status: string; // 'DISCONNECTED', 'QR', 'CONNECTED'
  qr: string;
  phone: string;
}

interface AgentContact {
  id: string;
  name: string;
  phone: string;
  priority: number;
  status: 'online' | 'offline';
}

interface AudioContact {
  tag: string;
  fileName: string;
  size: number;
  url: string;
}

interface ClientDashboardProps {
  clientId: string;
  onBack: () => void;
  category?: string;
  isTutorialMode?: boolean;
  tutorialSidebarPinned?: boolean;
  tutorialInitialTab?: string;
}

const isRestaurantCategory = (cat?: string) => {
  if (!cat) return false;
  const lower = cat.toLowerCase().trim();
  return lower === 'restaurante' || lower.includes('restauran') || lower.includes('gastrono') || lower.includes('bar') || lower.includes('cafeteria');
};

const isOpticaCategory = (cat?: string) => {
  if (!cat) return false;
  const lower = cat.toLowerCase().trim();
  return lower === 'optica' || lower.includes('optic') || lower.includes('salud');
};

export const ClientDashboard: React.FC<ClientDashboardProps> = ({
  clientId: rawClientId,
  onBack,
  category: propCategory,
  isTutorialMode = false,
  tutorialSidebarPinned = false,
  tutorialInitialTab,
}) => {
  const clientId = (rawClientId && rawClientId !== 'undefined')
    ? rawClientId
    : (localStorage.getItem('current_client_id') || localStorage.getItem('emp_client_id') || 'client_test_optica');
  const [clientData, setClientData] = useState<Client | null>(null);
  const effectiveTutorialMode = Boolean(isTutorialMode || clientId === 'tutorial');

  // Permisos de sesión de empleado (colaboradores de tienda) o usuario tenant con rol restringido (ej. contabilidad)
  const rawSessionAccess = getStoredSessionAccess();
  const sessionAccess = effectiveTutorialMode
    ? {
        ...rawSessionAccess,
        isEmployeeSession: false,
        isRestrictedTenantRole: false,
        tenantRole: 'admin',
        employeeAllowedBranches: [] as string[],
      }
    : rawSessionAccess;
  const { isEmployeeSession, employeeAllowedBranches } = sessionAccess;

  const hasPermission = (moduleKey: string) =>
    effectiveTutorialMode ? true : hasModulePermission(sessionAccess, moduleKey);

  // Calcular la pestaña por defecto al iniciar sesión
  const getDefaultTab = () => getDefaultSessionTab(sessionAccess);

  const [activeTab, setActiveTab] = useState<'cockpit' | 'soporte_ia' | 'demo_space' | 'employee_profile' | 'resumen' | 'inventario' | 'facturacion' | 'dian_habilitacion' | 'nueva_sede' | 'cotizaciones' | 'facturacion2' | 'contabilidad' | 'registro_gastos' | 'cartera' | 'documentos_soporte' | 'arqueo_caja' | 'domicilios' | 'formulas' | 'lab_jobs' | 'agenda' | 'empleados' | 'usuarios' | 'clientes' | 'campanias' | 'marketing' | 'metas_ventas' | 'logs' | 'configuracion' | 'trazabilidad' | 'restaurante_mesas' | 'restaurante_kds' | 'restaurante_menu' | 'planeacion_empresarial' | 'inventario_insumos'>(() => {
    if (effectiveTutorialMode) {
      return (tutorialInitialTab as any) || 'configuracion';
    }
    const saved = localStorage.getItem('client_active_tab');
    if (saved && saved !== 'demo_space') return saved as any;
    return getDefaultTab();
  });

  // Estado para menú lateral desplegable en teléfonos
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Submenús desplegables del menú lateral Wabi-Sabi (todos cerrados por defecto para no estorbar el scroll)
  const CLOSED_SUBMENUS: Record<string, boolean> = {
    empresa: false,
    agente_ia: false,
    facturacion: false,
    finanzas: false,
    logistica: false,
    marketing: false,
    citas: false,
    personal: false,
    gastronomia: false,
  };
  const [openSubMenus, setOpenSubMenus] = useState<Record<string, boolean>>(CLOSED_SUBMENUS);

  const toggleSubMenu = (menuId: string) => {
    setOpenSubMenus(prev => ({
      ...CLOSED_SUBMENUS,
      [menuId]: !prev[menuId],
    }));
  };

  useEffect(() => {
    if (['configuracion', 'dian_habilitacion', 'nueva_sede'].includes(activeTab)) {
      setOpenSubMenus({ ...CLOSED_SUBMENUS, empresa: true });
    } else if (activeTab === 'resumen') {
      setOpenSubMenus({ ...CLOSED_SUBMENUS, agente_ia: true });
    } else if (['facturacion', 'facturacion2', 'cotizaciones', 'documentos_soporte', 'arqueo_caja', 'cartera'].includes(activeTab)) {
      setOpenSubMenus({ ...CLOSED_SUBMENUS, facturacion: true });
    } else if (['contabilidad', 'registro_gastos', 'planeacion_empresarial'].includes(activeTab)) {
      setOpenSubMenus({ ...CLOSED_SUBMENUS, finanzas: true });
    } else if (['inventario', 'lab_jobs', 'domicilios'].includes(activeTab)) {
      setOpenSubMenus({ ...CLOSED_SUBMENUS, logistica: true });
    } else if (['clientes', 'campanias', 'marketing', 'metas_ventas'].includes(activeTab)) {
      setOpenSubMenus({ ...CLOSED_SUBMENUS, marketing: true });
    } else if (['agenda', 'formulas'].includes(activeTab)) {
      setOpenSubMenus({ ...CLOSED_SUBMENUS, citas: true });
    } else if (['empleados', 'usuarios', 'trazabilidad', 'logs'].includes(activeTab)) {
      setOpenSubMenus({ ...CLOSED_SUBMENUS, personal: true });
    } else if (['restaurante_menu', 'inventario_insumos', 'restaurante_mesas', 'restaurante_kds'].includes(activeTab)) {
      setOpenSubMenus({ ...CLOSED_SUBMENUS, gastronomia: true });
    } else {
      setOpenSubMenus(CLOSED_SUBMENUS);
    }
  }, [activeTab]);

  const [inventorySubTab, setInventorySubTab] = useState<'catalog' | 'purchase-orders' | 'suppliers'>('catalog');
  const [storeSettingsSubTab, setStoreSettingsSubTab] = useState<'profile' | 'security' | 'email' | 'appearance' | 'printing' | 'subscription'>('profile');

  useEffect(() => {
    const onOpenSub = () => {
      setStoreSettingsSubTab('subscription');
      setActiveTab('configuracion');
    };
    window.addEventListener('frant:open-subscription-tab', onOpenSub);
    return () => window.removeEventListener('frant:open-subscription-tab', onOpenSub);
  }, []);

  useEffect(() => {
    if (effectiveTutorialMode || typeof window === 'undefined') return;
    if (window.sessionStorage.getItem('frant_pending_plan_intent')) {
      setStoreSettingsSubTab('subscription');
      setActiveTab('configuracion');
    }
  }, [effectiveTutorialMode]);

  useEffect(() => {
    if (!effectiveTutorialMode) return;
    const handleOpenSubMenu = (e: Event) => {
      const sub = (e as CustomEvent)?.detail?.subMenu;
      if (sub && typeof sub === 'string') {
        setOpenSubMenus((prev) => ({ ...prev, [sub]: true }));
      }
    };
    const handleNavigateTab = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.subMenu) {
        setOpenSubMenus((prev) => ({ ...prev, [detail.subMenu]: true }));
      }
      if (detail?.tab) {
        setActiveTab(detail.tab);
      }
      if (detail?.storeSubTab) {
        setStoreSettingsSubTab(detail.storeSubTab);
      }
      if (detail?.inventorySubTab) {
        setInventorySubTab(detail.inventorySubTab);
      }
    };
    window.addEventListener('frant:tutorial-open-submenu', handleOpenSubMenu);
    window.addEventListener('frant:tutorial-navigate-tab', handleNavigateTab);
    return () => {
      window.removeEventListener('frant:tutorial-open-submenu', handleOpenSubMenu);
      window.removeEventListener('frant:tutorial-navigate-tab', handleNavigateTab);
    };
  }, [effectiveTutorialMode]);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [loading, setLoading] = useState(true);

  // Sistema de Diseño Wabi-Sabi Paper (Exclusivo Frant ERP)
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  // Detección inteligente Móvil vs PC (cubre también Chrome "Sitio para computadora" ~980px en celulares)
  const [rawIsMobile, setRawIsMobile] = useState<boolean>(() => shouldRenderMobileWorkspace());
  const isMobile = effectiveTutorialMode ? false : rawIsMobile;
  const [showReturnToMobileBtn, setShowReturnToMobileBtn] = useState<boolean>(
    () => typeof window !== 'undefined' && (isPhoneTouchHardware() || getErpViewModeOverride() === 'desktop')
  );

  useEffect(() => {
    const syncViewportMode = () => {
      setRawIsMobile(shouldRenderMobileWorkspace());
      setShowReturnToMobileBtn(isPhoneTouchHardware() || getErpViewModeOverride() === 'desktop');
    };
    window.addEventListener('resize', syncViewportMode);
    window.addEventListener('orientationchange', syncViewportMode);
    window.addEventListener(VIEW_MODE_EVENT, syncViewportMode);
    return () => {
      window.removeEventListener('resize', syncViewportMode);
      window.removeEventListener('orientationchange', syncViewportMode);
      window.removeEventListener(VIEW_MODE_EVENT, syncViewportMode);
    };
  }, []);

  // Estados para Reloj de Turno en la Barra Superior / Sidebar PC
  const [shiftStatus, setShiftStatus] = useState<'no_started' | 'working' | 'lunch' | 'finished'>('no_started');
  const [shiftStartTs, setShiftStartTs] = useState<number | null>(null);

  const fetchGlobalShiftStatus = async () => {
    if (effectiveTutorialMode) return;
    const empId = localStorage.getItem('emp_id') || localStorage.getItem('user_id');
    const empToken = localStorage.getItem('emp_token') || localStorage.getItem('auth_token') || localStorage.getItem('token');
    if (!clientId || !empId) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/employees/${empId}/shifts`, {
        headers: { 'Authorization': `Bearer ${empToken}` }
      });
      const json = await res.json();
      if (json.success && json.shifts && json.shifts.length > 0) {
        const latest = json.shifts[0];
        if (!latest.clock_out) {
          if (typeof latest.elapsed_seconds === 'number' && !isNaN(latest.elapsed_seconds)) {
            setShiftStartTs(Date.now() - (latest.elapsed_seconds * 1000));
          } else {
            const clockInTs = new Date(latest.clock_in).getTime();
            setShiftStartTs(clockInTs);
          }
          if (latest.lunch_start && !latest.lunch_end) {
            setShiftStatus('lunch');
          } else {
            setShiftStatus('working');
          }
        } else {
          const shiftDate = new Date(latest.clock_in).toDateString();
          const todayDate = new Date().toDateString();
          if (shiftDate === todayDate) {
            setShiftStatus('finished');
          } else {
            setShiftStatus('no_started');
          }
        }
      } else {
        setShiftStatus('no_started');
      }
    } catch (err) {
      console.error("Error fetching shift status in header:", err);
    }
  };

  useEffect(() => {
    fetchGlobalShiftStatus();
  }, [clientId]);

  useEffect(() => {
    const rawTheme = localStorage.getItem('frant_erp_theme') || 'wabi-titanium';
    const savedTheme = rawTheme === 'obsidian-precision' ? 'obsidian-pro' : rawTheme === 'swiss-daylight' ? 'swiss-platinum' : rawTheme;
    const savedScale = localStorage.getItem('frant_erp_scale') || 'comfort';
    const rawFont = localStorage.getItem('frant_erp_font_pair') || 'industrial';
    const savedFont = rawFont === 'jakarta' ? 'industrial' : rawFont === 'editorial' ? 'editorial-calibrated' : rawFont;
    localStorage.setItem('frant_erp_theme', savedTheme);
    localStorage.setItem('app_theme', savedTheme);
    localStorage.setItem('theme', savedTheme);
    localStorage.setItem('frant_erp_font_pair', savedFont);
    document.documentElement.setAttribute('data-theme', savedTheme);
    document.documentElement.setAttribute('data-scale', savedScale);
    document.documentElement.setAttribute('data-font-pair', savedFont);
  }, []);

  useEffect(() => {
    if (activeTab && !effectiveTutorialMode && activeTab !== 'demo_space') {
      localStorage.setItem('client_active_tab', activeTab);
    }
  }, [activeTab, effectiveTutorialMode]);

  // Modo Guía / Recorrido en Pestaña Aparte (banner no intrusivo en cuentas nuevas)
  const [showFirstEntryTourBanner, setShowFirstEntryTourBanner] = useState(false);

  const openTutorialTab = (topicId?: string, navKey?: string) => {
    const qs = new URLSearchParams();
    qs.set('fromErp', '1');
    if (clientId && clientId !== 'tutorial') qs.set('erpClientId', clientId);
    const activeCat = clientData?.category || category;
    if (activeCat) qs.set('category', activeCat);
    if (topicId) qs.set('topic', topicId);
    if (navKey) qs.set('nav', navKey);
    window.open(`/aprende?${qs.toString()}`, '_blank', 'noopener');
  };

  const dismissFirstEntryTourBanner = (launchTour: boolean, topicId?: string) => {
    setShowFirstEntryTourBanner(false);
    if (clientId && !effectiveTutorialMode) {
      fetch(`/api/clients/${clientId}/onboarding-guide`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markSeen: true }),
      }).catch(() => undefined);
    }
    if (launchTour) {
      openTutorialTab(topicId);
    }
  };

  useEffect(() => {
    const rawSessionRole = (sessionStorage.getItem('session_role') || localStorage.getItem('session_role') || '').toLowerCase();
    const isSuperAdminRole = rawSessionRole === 'admin' || rawSessionRole === 'superadmin';
    if (!clientId || isSuperAdminRole || effectiveTutorialMode) return;
    let active = true;
    fetch(`/api/clients/${clientId}/onboarding-guide`)
      .then((r) => r.json())
      .then((json) => {
        if (!active || !json?.success) return;
        if (json.shouldAutoOpenOnFirstEntry) {
          setShowFirstEntryTourBanner(true);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [clientId, effectiveTutorialMode]);

  // Soporte Operativo IA In-App + Copiloto Superior: contexto de factura desde InvoiceDetailModal y badge de pendientes
  const [supportAiContextInvoice, setSupportAiContextInvoice] = useState<string | null>(null);
  const [supportPendingCount, setSupportPendingCount] = useState<number>(0);
  const [copilotOpenRequest, setCopilotOpenRequest] = useState<{
    nonce: number;
    tab?: CopilotDrawerTab;
    invoiceNumber?: string | null;
  } | null>(null);

  const refreshSupportPendingCount = () => {
    if (!clientId) return;
    fetch(`/api/clients/${clientId}/support-ai/requests?status=pending`)
      .then((res) => res.json())
      .then((json) => {
        if (json?.success) {
          setSupportPendingCount(Number(json.pendingCount || 0));
        }
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    const handler = (e: Event) => {
      const invNum = (e as CustomEvent)?.detail?.invoiceNumber;
      if (invNum) setSupportAiContextInvoice(String(invNum));
      setCopilotOpenRequest({
        nonce: Date.now(),
        tab: 'chat',
        invoiceNumber: invNum ? String(invNum) : null,
      });
    };
    window.addEventListener('frant:open-support-ai', handler);
    return () => window.removeEventListener('frant:open-support-ai', handler);
  }, []);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    const loadPending = async () => {
      try {
        const res = await fetch(`/api/clients/${clientId}/support-ai/requests?status=pending`);
        const json = await res.json();
        if (active && json.success) {
          setSupportPendingCount(Number(json.pendingCount || 0));
        }
      } catch {
        // Ignorar si red offline
      }
    };
    loadPending();
    const id = setInterval(loadPending, 60000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [clientId, activeTab]);

  // Estado de WhatsApp en tiempo real
  const [whatsappStatus, setWhatsappStatus] = useState<WhatsappStatus>({
    status: 'DISCONNECTED',
    qr: '',
    phone: '',
  });

  // Estados del Formulario de Configuración
  const [systemPrompt, setSystemPrompt] = useState('');
  const [agentPhone, setAgentPhone] = useState('');
  const [driveFolderId, setDriveFolderId] = useState('');
  const [toneOfVoice, setToneOfVoice] = useState('Friendly');
  const [category, setCategory] = useState(propCategory || 'optica');
  const [saveSuccess, setSaveSuccess] = useState(false);
  
  // Estados para edición en caliente del teléfono del Bot
  const [isEditingPhone, setIsEditingPhone] = useState(false);
  const [tempPhone, setTempPhone] = useState('');
  
  // Estados para sincronización de Drive
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);

  // Lista de colaboradores para selección rápida con buscador tipo autocomplete
  const [employeeList, setEmployeeList] = useState<Array<{id: string, name: string, last_name?: string, phone: string}>>([]);
  const [employeeSearchQuery, setEmployeeSearchQuery] = useState('');
  const [isEmployeeSearchOpen, setIsEmployeeSearchOpen] = useState(false);
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);

  const fetchEmployees = async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/employees`);
      const json = await res.json();
      if (json.success) {
        setEmployeeList(json.employees || []);
      }
    } catch (err) {
      console.error("Error cargando lista de colaboradores:", err);
    }
  };

  // Estados para visor y carga de archivos del cliente
  const [uploadedFiles, setUploadedFiles] = useState<Array<{id: string, name: string, mimeType: string}>>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Estados para gestión de asesores humanos (escalamiento)
  const [agents, setAgents] = useState<AgentContact[]>([]);
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentPhone, setNewAgentPhone] = useState('');
  const [newAgentPriority, setNewAgentPriority] = useState<number>(1);
  const [loadingAgents, setLoadingAgents] = useState(false);

  // Estados para gestión de audios pregrabados
  const [audios, setAudios] = useState<AudioContact[]>([]);
  const [newAudioTag, setNewAudioTag] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [loadingAudios, setLoadingAudios] = useState(false);

  // Estados para gestión de logotipos y cache-busting
  const [logoBuster, setLogoBuster] = useState(Date.now());
  const [logos, setLogos] = useState<Array<{ fileName: string, url: string }>>([]);
  const [metrics, setMetrics] = useState({
    totalSales: 0,
    totalProducts: 0,
    totalChats: 0,
    totalCost: 0,
    hoursSaved: 0,
    roi: 0
  });

  // Estados para Módulo Multi-Sede & Selector de Sucursales
  const [branches, setBranches] = useState<any[]>([]);
  const [branchNameInput, setBranchNameInput] = useState('');
  const [branchLegalNameInput, setBranchLegalNameInput] = useState('');
  const [branchPhoneInput, setBranchPhoneInput] = useState('');
  const [branchAddressInput, setBranchAddressInput] = useState('');
  const [branchEmailInput, setBranchEmailInput] = useState('');
  const [branchCategoryInput, setBranchCategoryInput] = useState('optica');
  const [branchPersonTypeInput, setBranchPersonTypeInput] = useState('persona_juridica');
  const [branchInvoiceFooterInput, setBranchInvoiceFooterInput] = useState('');
  const [hasCustomTaxIdInput, setHasCustomTaxIdInput] = useState(false);
  const [customTaxIdInput, setCustomTaxIdInput] = useState('');
  const [savingBranch, setSavingBranch] = useState(false);

  const fetchBranches = async () => {
    try {
      const token = localStorage.getItem('auth_token') || localStorage.getItem('token');
      const res = await fetch(`/api/clients/${clientId}/branches`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success) {
        let allBranches = json.branches || [];
        if (isEmployeeSession && employeeAllowedBranches.length > 0) {
          const allowed = allBranches.filter((b: any) => employeeAllowedBranches.includes(b.id));
          allBranches = allowed.length > 0 ? allowed : allBranches;
        }
        setBranches(allBranches);
      }
    } catch (err) {
      console.error("Error cargando sucursales:", err);
    }
  };

  useEffect(() => {
    fetchBranches();
  }, [clientId]);

  useEffect(() => {
    if (isEmployeeSession && employeeAllowedBranches.length > 0 && branches.length > 0) {
      const isAllowed = branches.some((b: any) => b.id === clientId);
      if (!isAllowed) {
        const fallbackBranchId = branches[0].id;
        localStorage.setItem('current_client_id', fallbackBranchId);
        window.location.reload();
      }
    }
  }, [branches, clientId, isEmployeeSession]);

  // Cargar historial de logotipos
  const fetchLogos = async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/logos`);
      const json = await res.json();
      if (json.success) {
        setLogos(json.data || []);
      }
    } catch (err) {
      console.error("Error cargando logotipos:", err);
    }
  };

  // Subir logotipo nuevo
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('logo', file);

    try {
      const res = await fetch(`/api/clients/${clientId}/logos`, {
        method: 'POST',
        body: formData
      });
      const json = await res.json();
      if (json.success) {
        setLogoBuster(Date.now());
        fetchClientInfo();
        fetchLogos();
      } else {
        alert(json.error || 'Error al subir el logotipo.');
      }
    } catch (err) {
      console.error("Error uploading logo:", err);
    }
  };

  // Seleccionar logotipo del historial
  const handleLogoSelect = async (fileName: string) => {
    if (!fileName) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/logos/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName })
      });
      const json = await res.json();
      if (json.success) {
        setLogoBuster(Date.now());
        fetchClientInfo();
      } else {
        alert(json.error || 'Error al seleccionar logotipo.');
      }
    } catch (err) {
      console.error("Error selecting logo:", err);
    }
  };

  // Eliminar logotipo del historial
  const handleLogoDelete = async (fileName: string) => {
    if (!confirm('¿Estás seguro de que deseas eliminar este logotipo del historial?')) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/logos/${fileName}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (json.success) {
        setLogoBuster(Date.now());
        fetchClientInfo();
        fetchLogos();
      } else {
        alert(json.error || 'Error al eliminar logotipo.');
      }
    } catch (err) {
      console.error("Error deleting logo:", err);
    }
  };

  // Cargar métricas ejecutivas
  const fetchDashboardMetrics = async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/dashboard-metrics`);
      const json = await res.json();
      if (json.success) {
        setMetrics({
          totalSales: json.totalSales,
          totalProducts: json.totalProducts,
          totalChats: json.totalChats,
          totalCost: json.totalCost,
          hoursSaved: json.hoursSaved,
          roi: json.roi
        });
      }
    } catch (err) {
      console.error("Error fetching dashboard metrics:", err);
    }
  };

  const triggerSidebarLogoUpload = () => {
    document.getElementById('sidebar-logo-upload-input')?.click();
  };

  // Cargar audios
  const fetchAudios = async () => {
    try {
      setLoadingAudios(true);
      const res = await fetch(`/api/clients/${clientId}/audios`);
      const json = await res.json();
      if (json.success) {
        setAudios(json.data || []);
      }
    } catch (err) {
      console.error("Error cargando audios:", err);
    } finally {
      setLoadingAudios(false);
    }
  };

  // Subir audio
  const handleUploadAudio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAudioTag || !audioFile) return;

    const formData = new FormData();
    formData.append('etiqueta', newAudioTag.trim().toLowerCase().replace(/[^a-z0-9_]/g, ''));
    formData.append('audio', audioFile);

    setUploadingAudio(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/audios`, {
        method: 'POST',
        body: formData
      });
      const json = await res.json();
      if (json.success) {
        setNewAudioTag('');
        setAudioFile(null);
        const fileInput = document.getElementById('audio-file-input') as HTMLInputElement;
        if (fileInput) fileInput.value = '';
        fetchAudios();
      }
    } catch (err) {
      console.error("Error subiendo audio:", err);
    } finally {
      setUploadingAudio(false);
    }
  };

  // Eliminar audio
  const handleDeleteAudio = async (fileName: string) => {
    if (!confirm("¿Estás seguro de que deseas eliminar este audio?")) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/audios/${fileName}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (json.success) {
        fetchAudios();
      }
    } catch (err) {
      console.error("Error eliminando audio:", err);
    }
  };

  // Cargar asesores del cliente
  const fetchAgents = async () => {
    try {
      setLoadingAgents(true);
      const res = await fetch(`/api/clients/${clientId}/agents`);
      const json = await res.json();
      if (json.success) {
        setAgents(json.data || []);
        setNewAgentPriority(json.data ? json.data.length + 1 : 1);
      }
    } catch (err) {
      console.error("Error cargando asesores:", err);
    } finally {
      setLoadingAgents(false);
    }
  };

  // Agregar asesor
  const handleAddAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgentName || !newAgentPhone) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/agents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newAgentName,
          phone: newAgentPhone.trim(),
          priority: newAgentPriority
        })
      });
      const json = await res.json();
      if (json.success) {
        setNewAgentName('');
        setNewAgentPhone('');
        fetchAgents();
      }
    } catch (err) {
      console.error("Error agregando asesor:", err);
    }
  };

  // Eliminar asesor
  const handleDeleteAgent = async (agentId: string) => {
    if (!confirm("¿Estás seguro de que deseas eliminar este asesor de la lista de escalamiento?")) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/agents/${agentId}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (json.success) {
        fetchAgents();
      }
    } catch (err) {
      console.error("Error eliminando asesor:", err);
    }
  };

  // Cambiar estado de disponibilidad del asesor
  const handleToggleAgentStatus = async (agentId: string, currentStatus: 'online' | 'offline') => {
    const nextStatus = currentStatus === 'online' ? 'offline' : 'online';
    try {
      const res = await fetch(`/api/clients/${clientId}/agents/${agentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      const json = await res.json();
      if (json.success) {
        fetchAgents();
      }
    } catch (err) {
      console.error("Error actualizando estado del asesor:", err);
    }
  };

  // Solicitar arranque de conexión de WhatsApp
  const handleConnectWhatsApp = async () => {
    try {
      await fetch(`/api/whatsapp/connect?clientId=${clientId}`, { method: 'POST' });
    } catch (error) {
      console.error("[ClientDashboard] Error solicitando conexión:", error);
    }
  };

  // Solicitar desvinculación y cierre de sesión de WhatsApp
  const handleDisconnectWhatsApp = async () => {
    if (!confirm("¿Estás seguro de que deseas desvincular este dispositivo de WhatsApp? Se cerrará la sesión actual en el servidor y tendrás que escanear un nuevo código QR para volver a conectar.")) {
      return;
    }

    try {
      await fetch(`/api/whatsapp/logout?clientId=${clientId}`, { method: 'POST' });
    } catch (error) {
      console.error("[ClientDashboard] Error solicitando desvinculación:", error);
    }
  };


  const fetchClientInfo = async () => {
    try {
      const clientRes = await fetch(`/api/clients/${clientId}`);
      const clientJson = await clientRes.json();
      if (clientJson.success) {
        setClientData(clientJson.data);
        setSystemPrompt(clientJson.data.systemPrompt);
        setAgentPhone(clientJson.data.agentPhone || '');
        setDriveFolderId(clientJson.data.driveFolderId || '');
        setCategory(clientJson.data.category || 'optica');
        if (!effectiveTutorialMode && clientJson.data.country) {
          localStorage.setItem('client_country', clientJson.data.country);
        }
        if (!effectiveTutorialMode && clientJson.data.timezone) {
          localStorage.setItem('client_timezone', clientJson.data.timezone);
        }
        
        // Cargar archivos de entrenamiento (Google Drive + Local)
        setLoadingFiles(true);
        const filesRes = await fetch(`/api/clients/${clientId}/files`);
        const filesJson = await filesRes.json();
        if (filesJson.success) {
          setUploadedFiles(filesJson.data || []);
        }
      }
    } catch (error) {
      console.error("[ClientDashboard] Error cargando cliente:", error);
    } finally {
      setLoading(false);
      setLoadingFiles(false);
    }
  };

  // Cargar datos estáticos del Cliente (Solo al iniciar o cambiar de ID)
  useEffect(() => {
    fetchClientInfo();
    fetchAgents();
    fetchEmployees();
    fetchAudios();
    fetchLogos();
    fetchDashboardMetrics();
  }, [clientId]);

  // Carga inicial y suscripción a eventos en tiempo real (SSE) para WhatsApp, Logs y Métricas
  useEffect(() => {
    const fetchWaStatus = async () => {
      try {
        const waRes = await fetch(`/api/whatsapp/status?clientId=${clientId}`);
        const waJson = await waRes.json();
        if (waJson.success) {
          setWhatsappStatus(waJson.data);
        }
      } catch (error) {
        console.error("[ClientDashboard] Error consultando estado WhatsApp:", error);
      }
    };

    const fetchLogsAndMetrics = async () => {
      try {
        const logsRes = await fetch(`/api/clients/${clientId}/logs`);
        const logsJson = await logsRes.json();
        if (logsJson.success) {
          setInteractions(logsJson.data);
        }
        fetchDashboardMetrics();
      } catch (error) {
        console.error("[ClientDashboard] Error consultando logs y métricas:", error);
      }
    };

    // Carga inicial estática al montar
    fetchWaStatus();
    fetchLogsAndMetrics();

    // Escucha de eventos push en tiempo real (EventSource SSE)
    const es = new EventSource(`/api/events/stream?clientId=${clientId}`);

    // Disparador de estado de WhatsApp en tiempo real
    es.addEventListener('whatsapp_status', (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data);
        setWhatsappStatus(data);
      } catch {
        fetchWaStatus();
      }
    });

    // Disparador de logs e interacciones
    es.addEventListener('logs_update', () => {
      fetchLogsAndMetrics();
    });

    // Reenviar eventos de alertas al bus de ventana para evitar conexiones SSE duplicadas
    es.addEventListener('alert_update', () => {
      window.dispatchEvent(new CustomEvent('sse:alert_update'));
    });

    return () => {
      es.close();
    };
  }, [clientId]);

  // Guardar configuración del Bot
  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientData) return;

    try {
      const res = await fetch(`/api/clients/${clientId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_prompt: systemPrompt,
          agent_phone: agentPhone || null,
          drive_folder_id: driveFolderId || null,
          category: category,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
        // Recargar datos
        const clientRes = await fetch(`/api/clients/${clientId}`);
        const clientJson = await clientRes.json();
        if (clientJson.success) {
          setClientData(clientJson.data);
          setSystemPrompt(clientJson.data.systemPrompt);
          setAgentPhone(clientJson.data.agentPhone || '');
          setDriveFolderId(clientJson.data.driveFolderId || '');
          setCategory(clientJson.data.category || 'optica');
        }
      }
    } catch (error) {
      console.error("[ClientDashboard] Error guardando config:", error);
    }
  };

  // Función para guardar el número de teléfono del bot de forma directa
  const handleSavePhoneNumber = async () => {
    if (!tempPhone) return;
    try {
      const res = await fetch(`/api/clients/${clientId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone_number: tempPhone.replace(/\D/g, ''), // Limpiar no numéricos
        }),
      });
      const data = await res.json();
      if (data.success) {
        setIsEditingPhone(false);
        // Recargar datos
        const clientRes = await fetch(`/api/clients/${clientId}`);
        const clientJson = await clientRes.json();
        if (clientJson.success) {
          setClientData(clientJson.data);
        }
      } else {
        alert(`Error: ${data.message || data.error || 'No se pudo guardar el número'}`);
      }
    } catch (error: any) {
      console.error("[ClientDashboard] Error guardando teléfono del bot:", error);
      alert("Error de conexión al guardar el número de teléfono.");
    }
  };

  // Cargar listado de archivos cargados desde el servidor
  const fetchUploadedFiles = async () => {
    try {
      setLoadingFiles(true);
      const res = await fetch(`/api/clients/${clientId}/files`);
      const json = await res.json();
      if (json.success) {
        setUploadedFiles(json.data || []);
      }
    } catch (error) {
      console.error("[ClientDashboard] Error cargando lista de archivos:", error);
    } finally {
      setLoadingFiles(false);
    }
  };

  // Cargar archivo a Google Drive y auto-vectorizar
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const formData = new FormData();
    formData.append('file', file);

    try {
      setUploadingFile(true);
      setSyncResult(null);
      
      const res = await fetch(`/api/clients/${clientId}/upload`, {
        method: 'POST',
        body: formData,
      });

      const json = await res.json();
      if (json.success) {
        setSyncResult(`¡Archivo '${file.name}' cargado a Google Drive y vectorizado en pgvector con éxito!`);
        fetchUploadedFiles(); // Recargar listado en UI
      } else {
        setSyncResult(`Error subiendo archivo: ${json.error || json.message}`);
      }
    } catch (error) {
      console.error("[ClientDashboard] Error cargando archivo:", error);
      setSyncResult("Error de conexión al subir el archivo.");
    } finally {
      setUploadingFile(false);
    }
  };

  // Función para sincronizar la carpeta de Google Drive
  const handleSyncDrive = async () => {
    if (!driveFolderId) {
      alert("Por favor ingresa un ID de carpeta de Google Drive primero.");
      return;
    }

    try {
      setSyncingDrive(true);
      setSyncResult(null);
      const res = await fetch(`/api/clients/${clientId}/sync-drive`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setSyncResult(data.message || "Sincronización completada con éxito.");
      } else {
        setSyncResult(`Error: ${data.message || data.error || 'Fallo desconocido'}`);
      }
    } catch (error: any) {
      console.error("[ClientDashboard] Error en sincronización de Drive:", error);
      setSyncResult(`Error de conexión: ${error.message || 'No se pudo conectar al servidor'}`);
    } finally {
      setSyncingDrive(false);
      setTimeout(() => setSyncResult(null), 6000);
    }
  };

  if (loading && !clientData) {
    return (
      <div className="flex justify-center items-center min-h-screen text-on-surface-variant font-body-lg">
        Cargando Panel del Inquilino...
      </div>
    );
  }

  if (!clientData) {
    return (
      <div className="p-8 text-center text-error min-h-screen">
        <h3 className="font-headline-md">Error: Cliente no encontrado</h3>
        <button onClick={onBack} className="mt-4 px-4 py-2 bg-primary text-on-primary rounded-xl cursor-pointer">Volver</button>
      </div>
    );
  }

  if (clientData.name === 'pending') {
    return (
      <div className="min-h-screen bg-[#070b13] text-white flex items-center justify-center p-4 relative overflow-hidden font-sans">
        <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] bg-[#0a5cff]/10 rounded-full blur-[120px]"></div>
        <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] bg-[#00ff88]/5 rounded-full blur-[120px]"></div>

        <div className="w-full max-w-md bg-[#0e1726]/70 backdrop-blur-xl border border-white/5 p-8 rounded-2xl shadow-2xl relative z-10 space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center w-14 h-14 bg-[#0a5cff]/10 rounded-2xl text-[#0a5cff] mb-2 border border-[#0a5cff]/20">
              <span className="material-symbols-outlined text-3xl animate-pulse">rocket_launch</span>
            </div>
            <h2 className="font-bold text-2xl tracking-tight bg-gradient-to-r from-white via-gray-200 to-[#0a5cff] bg-clip-text text-transparent">
              Onboarding del Negocio
            </h2>
            <p className="text-xs text-gray-400">Configura los detalles iniciales de tu negocio para activar el ERP y el Agente de IA.</p>
          </div>

          <form onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const name = (form.elements.namedItem('bizName') as HTMLInputElement).value;
            const category = (form.elements.namedItem('bizCategory') as HTMLSelectElement).value;

            if (!name || !category) {
              alert('Faltan campos obligatorios.');
              return;
            }

            try {
              setLoading(true);
              const res = await fetch(`/api/clients/${clientId}/register-business`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, category })
              });
              const json = await res.json();
              if (json.success) {
                // Recargar configuración del cliente
                const clientRes = await fetch(`/api/clients/${clientId}`);
                const clientJson = await clientRes.json();
                if (clientJson.success) {
                  setClientData(clientJson.data);
                }
              } else {
                alert(json.error || 'Error al guardar.');
              }
            } catch (err: any) {
              console.error(err);
              alert('Error de conexión.');
            } finally {
              setLoading(false);
            }
          }} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">Nombre del Negocio *</label>
              <input
                name="bizName"
                type="text"
                className="w-full bg-[#1b2535]/50 border border-white/10 rounded-xl px-4 py-3 text-sm focus:border-[#0a5cff]/50 text-white outline-none"
                placeholder="Ej. Mi Empresa Demo S.A.S."
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">Categoría / Tipo *</label>
              <select
                name="bizCategory"
                className="w-full bg-[#1b2535]/50 border border-white/10 rounded-xl px-4 py-3 text-sm focus:border-[#0a5cff]/50 text-white outline-none cursor-pointer"
                required
              >
                <option value="optica">👓 Óptica / Oftalmología</option>
                <option value="clinica">🩺 Clínica / Consultorio Médico</option>
                <option value="restaurante">🍔 Restaurante / Bar / Cafetería</option>
                <option value="general">💼 Comercio General / ERP Genérico</option>
                <option value="automatizacion">🤖 Agencia de Automatizaciones / Servicios</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-[#0a5cff] to-[#0a5cff]/80 text-white py-3 rounded-xl font-bold text-xs uppercase tracking-wider hover:scale-[1.01] hover:brightness-110 transition-all active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2"
            >
              Comenzar a Usar Sistema
            </button>
            
            <button
              type="button"
              onClick={onBack}
              className="w-full bg-transparent text-gray-400 hover:text-white py-2 rounded-xl text-xs"
            >
              Regresar
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Determinar el estatus del canal de WhatsApp (normalizando a últimos 10 dígitos)
  const cleanPhone = (phone: string) => phone.replace(/\D/g, '').slice(-10);
  const isWaConnected = whatsappStatus.status === 'CONNECTED' && 
    cleanPhone(whatsappStatus.phone) === cleanPhone(clientData?.phoneNumber || '');

  const activeUserName = localStorage.getItem('session_name') || localStorage.getItem('emp_name') || localStorage.getItem('user_name') || clientData?.name || 'Usuario Activo';
  const rawRole = (localStorage.getItem('session_role') || localStorage.getItem('emp_role') || localStorage.getItem('employee_role') || 'client').toLowerCase().trim();
  const isSuperAdminUser = rawRole === 'admin' || rawRole === 'superadmin' || localStorage.getItem('session_role') === 'superadmin';
  const empRoleName = localStorage.getItem('employee_role') || '';
  const formattedEmpRole = empRoleName.toLowerCase() === 'admin' ? 'Administrador de Tienda' : (empRoleName || 'Colaborador');
  const activeUserRole = isSuperAdminUser ? 'Super Admin' : isEmployeeSession ? formattedEmpRole : 'Administrador de Tienda';
  const isOperationalStaff = isEmployeeSession && ['mesero', 'waiter', 'cocinero', 'kitchen', 'bartender', 'bar_kds', 'chef', 'capitan_meseros'].includes(rawRole);

  if (isMobile) {
    return (
      <MobileRoleRouter
        clientId={clientId}
        clientData={clientData}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        activeUserName={activeUserName}
        activeUserRole={activeUserRole}
        shiftStatus={shiftStatus}
        shiftTimer="00:00:00"
        shiftStartTs={shiftStartTs}
        onBack={onBack}
        onSwitchToPc={() => setErpViewModeOverride('desktop')}
        hasPermission={hasPermission}
        onLogout={() => {
          clearAllSessionData();
          window.history.replaceState({}, '', '/login');
          window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        }}
        onConnectWhatsApp={handleConnectWhatsApp}
      />
    );
  }

  return (
    <div className={`flex min-h-screen bg-[#F6F4EE] text-[#161616] font-sans ${effectiveTutorialMode ? 'tutorial-erp-shell' : ''}`}>
      {/* Sidebar Expandable Wabi-Sabi (Oculto para personal operativo de cocina y meseros) */}
      {!isOperationalStaff && (
        <aside className={`sidebar-expandable ${effectiveTutorialMode && tutorialSidebarPinned ? 'tutorial-sidebar-pinned' : ''}`} id="sidebarExpandable">
        <div className="sidebar-brand cursor-pointer" onClick={triggerSidebarLogoUpload} title="Haz clic para cambiar el logotipo">
          <input 
            type="file" 
            accept="image/*" 
            onChange={handleLogoUpload} 
            className="hidden" 
            id="sidebar-logo-upload-input" 
          />
          {clientData?.logo_url ? (
            <img 
              src={`${clientData.logo_url}?t=${logoBuster}`} 
              alt="Logo" 
              className="w-[40px] h-[40px] min-w-[40px] rounded-md object-contain bg-white border border-[#E2DFD7] p-0.5" 
            />
          ) : (
            <div className="brand-avatar">
              {clientData?.name ? clientData.name.substring(0, 2).toUpperCase() : 'KOI'}
            </div>
          )}
          <div className="brand-info">
            <div className="brand-name truncate max-w-[200px]" title={clientData?.branchName || (clientData as any)?.branch_name ? `${clientData.name} (${clientData.branchName || (clientData as any).branch_name})` : clientData?.name}>
              {clientData?.branchName || (clientData as any)?.branch_name
                ? `${clientData.name} - ${clientData.branchName || (clientData as any).branch_name}`
                : (clientData?.name || 'Frant ERP')}
            </div>
            <div className="brand-sub font-semibold text-primary flex items-center gap-1.5 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D9381E] shrink-0"></span>
              <span>{(clientData as any)?.is_main_branch || (clientData as any)?.isMainBranch ? 'Empresa Matriz' : 'Sede Sucursal'}</span>
            </div>
          </div>
        </div>

        {/* Navigation Menu List (Orden del Sistema ERP Wabi-Sabi) */}
        <div className="nav-menu-list flex-grow overflow-y-auto custom-scrollbar">
          
          {/* #1 PRINCIPAL: Mostrador 360° (Todo-en-Uno) siempre por encima de todo */}
          <div className="nav-item">
            <button 
              data-tour="nav-cockpit"
              className={`nav-item-btn ${activeTab === 'cockpit' ? 'active' : ''}`}
              onClick={() => setActiveTab('cockpit')}
            >
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
              </svg>
              <span className="nav-text">
                <span className="font-bold text-[#D9381E]">Mostrador 360°</span>
              </span>
            </button>
          </div>

          {/* #1.5 MODO GUÍA & PRÁCTICA (Se abre en pestaña aparte /aprende) */}
          {!effectiveTutorialMode && (
            <div className="nav-item">
              <button
                className="nav-item-btn"
                onClick={() => openTutorialTab()}
                title="Abrir recorrido interactivo en pestaña aparte"
              >
                <span className="nav-icon flex items-center justify-center">
                  <FrantBotMascot size={20} animateFloat={false} />
                </span>
                <span className="nav-text">
                  <span className="font-bold text-[#FDE047]">Modo Guía · FrantBot</span>
                </span>
              </button>
            </div>
          )}

          {/* 0. Mi Perfil & Jornada (Solo para Colaboradores / Empleados) */}
          {isEmployeeSession && (
            <div className="nav-item">
              <button 
                className={`nav-item-btn ${activeTab === 'employee_profile' ? 'active' : ''}`}
                onClick={() => setActiveTab('employee_profile')}
              >
                <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/>
                  <polyline points="12 6 12 12 16 14"/>
                </svg>
                <span className="nav-text">
                  <span className="font-bold text-[#D9381E]">Mi Perfil & Jornada</span>
                </span>
              </button>
            </div>
          )}

          {/* 1. Datos de la Empresa (Pantalla Principal) */}
          {hasPermission('settings') && (
            <div className="nav-item">
              <button 
                data-tour="nav-empresa"
                className={`nav-item-btn ${['configuracion', 'dian_habilitacion', 'nueva_sede'].includes(activeTab) ? 'active' : ''}`} 
                onClick={() => toggleSubMenu('empresa')}
              >
                <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"/>
                </svg>
                <span className="nav-text">
                  <span>Datos de la Empresa</span> 
                  <span className={`caret-arrow ${openSubMenus.empresa ? 'open' : ''}`}>▾</span>
                </span>
              </button>
              <ul className={`sub-menu ${openSubMenus.empresa ? 'open' : ''}`}>
                <li>
                  <button 
                    data-tour="nav-empresa-perfil"
                    onClick={() => { setStoreSettingsSubTab('profile'); setActiveTab('configuracion'); }} 
                    className={activeTab === 'configuracion' && storeSettingsSubTab === 'profile' ? 'active-link' : ''}
                  >
                    Perfil & Razón Social
                  </button>
                </li>
                <li>
                  <button 
                    onClick={() => { setStoreSettingsSubTab('appearance'); setActiveTab('configuracion'); }} 
                    className={`flex items-center gap-2 ${activeTab === 'configuracion' && storeSettingsSubTab === 'appearance' ? 'active-link font-bold text-[#D9381E]' : ''}`}
                  >
                    <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4.098 19.902a3.75 3.75 0 005.304 0l6.401-6.402M6.75 21A3.75 3.75 0 013 17.25V4.125C3 3.504 3.504 3 4.125 3h5.25c.621 0 1.125.504 1.125 1.125v4.072M6.75 21a3.75 3.75 0 003.75-3.75V8.197M6.75 21h13.125c.621 0 1.125-.504 1.125-1.125v-5.25c0-.621-.504-1.125-1.125-1.125h-4.072M10.5 8.197l2.88-2.88c.438-.439 1.15-.439 1.59 0l3.712 3.713c.44.44.44 1.152 0 1.59l-2.879 2.88M6.75 17.25h.008v.008H6.75v-.008z"/></svg>
                    <span>Apariencia & Temas</span>
                  </button>
                </li>
                <li>
                  <button 
                    onClick={() => { setStoreSettingsSubTab('security'); setActiveTab('configuracion'); }} 
                    className={`flex items-center gap-2 ${activeTab === 'configuracion' && storeSettingsSubTab === 'security' ? 'active-link font-bold text-[#D9381E]' : ''}`}
                  >
                    <svg className="w-3.5 h-3.5 shrink-0 opacity-80" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"/></svg>
                    <span>Seguridad & MFA</span>
                  </button>
                </li>
                <li>
                  <button 
                    onClick={() => { setStoreSettingsSubTab('email'); setActiveTab('configuracion'); }} 
                    className={`flex items-center gap-2 ${activeTab === 'configuracion' && storeSettingsSubTab === 'email' ? 'active-link font-bold' : ''}`}
                  >
                    <svg className="w-3.5 h-3.5 shrink-0 opacity-80" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75"/></svg>
                    <span>Correo & Gmail</span>
                  </button>
                </li>
                <li>
                  <button 
                    data-tour="nav-empresa-impresion"
                    onClick={() => { setStoreSettingsSubTab('printing'); setActiveTab('configuracion'); }} 
                    className={`flex items-center gap-2 ${activeTab === 'configuracion' && storeSettingsSubTab === 'printing' ? 'active-link font-bold text-[#D9381E]' : ''}`}
                  >
                    <span className="material-symbols-outlined text-[15px] opacity-80">print</span>
                    <span>Impresión Térmica</span>
                  </button>
                </li>
                <li>
                  <button
                    data-tour="nav-empresa-plan"
                    onClick={() => { setStoreSettingsSubTab('subscription'); setActiveTab('configuracion'); }}
                    className={`flex items-center gap-2 ${activeTab === 'configuracion' && storeSettingsSubTab === 'subscription' ? 'active-link font-bold text-[#D9381E]' : ''}`}
                  >
                    <span className="material-symbols-outlined text-[15px] opacity-80">credit_card</span>
                    <span>Plan & Suscripción</span>
                  </button>
                </li>
                <li>
                  <button 
                    data-tour="nav-empresa-ecommerce"
                    onClick={() => setActiveTab('tienda_web' as any)} 
                    className={activeTab === ('tienda_web' as any) ? 'active-link font-bold' : ''}
                  >
                    E-Commerce
                  </button>
                </li>
                {hasPermission('billing') && (
                  <li>
                    <button 
                      data-tour="nav-empresa-dian"
                      onClick={() => setActiveTab('dian_habilitacion')} 
                      className={activeTab === 'dian_habilitacion' ? 'active-link' : ''}
                    >
                      Habilitación DIAN
                    </button>
                  </li>
                )}
                <li>
                  <button 
                    data-tour="nav-empresa-nueva-sede"
                    onClick={() => setActiveTab('nueva_sede')} 
                    className={activeTab === 'nueva_sede' ? 'active-link font-bold text-[#D9381E]' : 'text-[#D9381E] font-bold'}
                  >
                    + Nueva Sede
                  </button>
                </li>
              </ul>
            </div>
          )}

          {/* 2. Configuración Agente IA */}
          {hasPermission('settings') && (
            <div className="nav-item">
              <button 
                data-tour="nav-agente-ia"
                className={`nav-item-btn ${activeTab === 'resumen' ? 'active' : ''}`}
                onClick={() => setActiveTab('resumen')}
              >
                <svg className="nav-icon" viewBox="0 0 24 24">
                  <rect x="4" y="4" width="16" height="16" rx="2"/>
                  <circle cx="9" cy="10" r="1.5" fill="currentColor"/>
                  <circle cx="15" cy="10" r="1.5" fill="currentColor"/>
                  <path d="M9 15h6"/>
                </svg>
                <span className="nav-text">
                  <span>Configuración Agente IA</span>
                </span>
              </button>
            </div>
          )}

          {/* Gastronomía & Mesas (si es categoría restaurante) */}
          {isRestaurantCategory(clientData?.category || category) && (
            <div className="nav-item">
              <button 
                data-tour="nav-gastronomia"
                className={`nav-item-btn ${['restaurante_menu', 'inventario_insumos', 'restaurante_mesas', 'restaurante_kds'].includes(activeTab) ? 'active' : ''}`} 
                onClick={() => toggleSubMenu('gastronomia')}
              >
                <svg className="nav-icon" viewBox="0 0 24 24">
                  <path d="M18 8h1a4 4 0 0 1 0 8h-1"></path>
                  <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path>
                  <line x1="6" y1="1" x2="6" y2="4"></line>
                  <line x1="10" y1="1" x2="10" y2="4"></line>
                  <line x1="14" y1="1" x2="14" y2="4"></line>
                </svg>
                <span className="nav-text">
                  <span>Gastronomía & Mesas</span> 
                  <span className={`caret-arrow ${openSubMenus.gastronomia ? 'open' : ''}`}>▾</span>
                </span>
              </button>
              <ul className={`sub-menu ${openSubMenus.gastronomia ? 'open' : ''}`}>
                <li>
                  <button 
                    data-tour="nav-restaurante-menu"
                    onClick={() => setActiveTab('restaurante_menu')} 
                    className={activeTab === 'restaurante_menu' ? 'active-link' : ''}
                  >
                    Crear Menú & Recetario
                  </button>
                </li>
                <li>
                  <button 
                    data-tour="nav-inventario-insumos"
                    onClick={() => setActiveTab('inventario_insumos')} 
                    className={activeTab === 'inventario_insumos' ? 'active-link' : ''}
                  >
                    Inventario de Insumos
                  </button>
                </li>
                <li>
                  <button 
                    data-tour="nav-restaurante-mesas"
                    onClick={() => setActiveTab('restaurante_mesas')} 
                    className={activeTab === 'restaurante_mesas' ? 'active-link' : ''}
                  >
                    Comandero & Mesas
                  </button>
                </li>
                <li>
                  <button 
                    data-tour="nav-restaurante-kds"
                    onClick={() => setActiveTab('restaurante_kds')} 
                    className={activeTab === 'restaurante_kds' ? 'active-link' : ''}
                  >
                    Pantalla KDS (Cocina/Barra)
                  </button>
                </li>
              </ul>
            </div>
          )}

          {/* 3. Logística & Stock */}
          {(hasPermission('inventory') || hasPermission('lab') || hasPermission('domicilios')) && (
            <div className="nav-item">
              <button 
                data-tour="nav-logistica"
                className={`nav-item-btn ${['inventario', 'lab_jobs', 'domicilios'].includes(activeTab) ? 'active' : ''}`} 
                onClick={() => toggleSubMenu('logistica')}
              >
                <svg className="nav-icon" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
                <span className="nav-text">
                  <span>Logística & Stock</span> 
                  <span className={`caret-arrow ${openSubMenus.logistica ? 'open' : ''}`}>▾</span>
                </span>
              </button>
              <ul className={`sub-menu ${openSubMenus.logistica ? 'open' : ''}`}>
                {hasPermission('inventory') && clientData?.enabledModules?.inventory !== false && !isRestaurantCategory(clientData?.category || category) && (
                  <li>
                    <button 
                      data-tour="nav-inventario"
                      onClick={() => setActiveTab('inventario')} 
                      className={activeTab === 'inventario' ? 'active-link' : ''}
                    >
                      Inventario de Productos
                    </button>
                  </li>
                )}
                {hasPermission('lab') && isOpticaCategory(clientData?.category || category) && (
                  <li>
                    <button 
                      data-tour="nav-lab"
                      onClick={() => setActiveTab('lab_jobs')} 
                      className={activeTab === 'lab_jobs' ? 'active-link' : ''}
                    >
                      Trabajos de Laboratorio
                    </button>
                  </li>
                )}
                {hasPermission('domicilios') && clientData?.enabledModules?.billing !== false && (
                  <li>
                    <button 
                      data-tour="nav-domicilios"
                      onClick={() => setActiveTab('domicilios')} 
                      className={activeTab === 'domicilios' ? 'active-link' : ''}
                    >
                      Despachos y Domicilios
                    </button>
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* 4. Facturación */}
          {(hasPermission('billing') || hasPermission('billing_reports') || hasPermission('cartera') || hasPermission('cotizaciones') || hasPermission('documentos_soporte') || hasPermission('arqueo_caja')) && (
            <div className="nav-item">
              <button 
                data-tour="nav-facturacion"
                className={`nav-item-btn ${['facturacion', 'facturacion2', 'cotizaciones', 'documentos_soporte', 'arqueo_caja', 'cartera'].includes(activeTab) ? 'active' : ''}`} 
                onClick={() => toggleSubMenu('facturacion')}
              >
                <svg className="nav-icon" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16"/><line x1="4" y1="12" x2="20" y2="12"/></svg>
                <span className="nav-text">
                  <span>Facturación</span> 
                  <span className={`caret-arrow ${openSubMenus.facturacion ? 'open' : ''}`}>▾</span>
                </span>
              </button>
              <ul className={`sub-menu ${openSubMenus.facturacion ? 'open' : ''}`}>
                {(hasPermission('billing') || hasPermission('billing_reports')) && clientData?.enabledModules?.billing !== false && (
                  <li>
                    <button 
                      data-tour="nav-facturacion-pos"
                      onClick={() => setActiveTab('facturacion')} 
                      className={activeTab === 'facturacion' ? 'active-link' : ''}
                    >
                      Facturación POS & DIAN
                    </button>
                  </li>
                )}
                {isSuperAdminUser && (
                  <li>
                    <button 
                      onClick={() => setActiveTab('facturacion2')} 
                      className={activeTab === 'facturacion2' ? 'active-link' : ''}
                    >
                      Facturación v2 (Admin)
                    </button>
                  </li>
                )}
                {hasPermission('cotizaciones') && (
                  <li>
                    <button 
                      data-tour="nav-cotizaciones"
                      onClick={() => setActiveTab('cotizaciones')} 
                      className={activeTab === 'cotizaciones' ? 'active-link' : ''}
                    >
                      Cotizaciones
                    </button>
                  </li>
                )}
                {hasPermission('documentos_soporte') && (
                  <li>
                    <button 
                      data-tour="nav-doc-soporte"
                      onClick={() => setActiveTab('documentos_soporte')} 
                      className={activeTab === 'documentos_soporte' ? 'active-link' : ''}
                    >
                      Documentos Soporte
                    </button>
                  </li>
                )}
                {hasPermission('arqueo_caja') && (
                  <li>
                    <button 
                      data-tour="nav-caja"
                      onClick={() => setActiveTab('arqueo_caja')} 
                      className={activeTab === 'arqueo_caja' ? 'active-link' : ''}
                    >
                      Arqueo de Caja
                    </button>
                  </li>
                )}
                {hasPermission('cartera') && (
                  <li>
                    <button 
                      data-tour="nav-cartera"
                      onClick={() => setActiveTab('cartera')} 
                      className={activeTab === 'cartera' ? 'active-link' : ''}
                    >
                      Cartera de Cobros
                    </button>
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* 5. Finanzas */}
          {(hasPermission('contabilidad') || hasPermission('registro_gastos') || hasPermission('settings')) && (
            <div className="nav-item">
              <button 
                data-tour="nav-finanzas"
                className={`nav-item-btn ${['contabilidad', 'registro_gastos', 'planeacion_empresarial'].includes(activeTab) ? 'active' : ''}`} 
                onClick={() => toggleSubMenu('finanzas')}
              >
                <svg className="nav-icon" viewBox="0 0 24 24">
                  <line x1="12" y1="20" x2="12" y2="10"/>
                  <line x1="18" y1="20" x2="18" y2="4"/>
                  <line x1="6" y1="20" x2="6" y2="14"/>
                </svg>
                <span className="nav-text">
                  <span>Finanzas</span> 
                  <span className={`caret-arrow ${openSubMenus.finanzas ? 'open' : ''}`}>▾</span>
                </span>
              </button>
              <ul className={`sub-menu ${openSubMenus.finanzas ? 'open' : ''}`}>
                {hasPermission('contabilidad') && (
                  <li>
                    <button 
                      data-tour="nav-contabilidad"
                      onClick={() => setActiveTab('contabilidad')} 
                      className={activeTab === 'contabilidad' ? 'active-link' : ''}
                    >
                      Contabilidad
                    </button>
                  </li>
                )}
                {hasPermission('registro_gastos') && (
                  <li>
                    <button 
                      data-tour="nav-gastos"
                      onClick={() => setActiveTab('registro_gastos')} 
                      className={activeTab === 'registro_gastos' ? 'active-link font-bold text-[#D9381E]' : ''}
                    >
                      Registro de Gastos
                    </button>
                  </li>
                )}
                {hasPermission('settings') && (
                  <li>
                    <button 
                      data-tour="nav-planeacion"
                      onClick={() => setActiveTab('planeacion_empresarial')} 
                      className={activeTab === 'planeacion_empresarial' ? 'active-link' : ''}
                    >
                      Planeación Empresarial
                    </button>
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* 6. Clientes & Difusión */}
          {(hasPermission('crm') || hasPermission('campaigns') || hasPermission('marketing') || hasPermission('metas_ventas')) && (
            <div className="nav-item">
              <button 
                className={`nav-item-btn ${['clientes', 'campanias', 'marketing', 'metas_ventas'].includes(activeTab) ? 'active' : ''}`} 
                onClick={() => toggleSubMenu('marketing')}
              >
                <svg className="nav-icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>
                <span className="nav-text">
                  <span>Clientes & Difusión</span> 
                  <span className={`caret-arrow ${openSubMenus.marketing ? 'open' : ''}`}>▾</span>
                </span>
              </button>
              <ul className={`sub-menu ${openSubMenus.marketing ? 'open' : ''}`}>
                {hasPermission('crm') && clientData?.enabledModules?.crm !== false && (
                  <li>
                    <button 
                      data-tour="nav-clientes"
                      onClick={() => setActiveTab('clientes')} 
                      className={activeTab === 'clientes' ? 'active-link' : ''}
                    >
                      Directorio de Clientes
                    </button>
                  </li>
                )}
                {hasPermission('campaigns') && clientData?.enabledModules?.field_visits !== false && isOpticaCategory(clientData?.category || category) && (
                  <li>
                    <button 
                      onClick={() => setActiveTab('campanias')} 
                      className={activeTab === 'campanias' ? 'active-link' : ''}
                    >
                      Campañas de Campo
                    </button>
                  </li>
                )}
                {hasPermission('marketing') && clientData?.enabledModules?.marketing !== false && (
                  <li>
                    <button 
                      data-tour="nav-marketing"
                      onClick={() => setActiveTab('marketing')} 
                      className={activeTab === 'marketing' ? 'active-link' : ''}
                    >
                      Difusión Promocional
                    </button>
                  </li>
                )}
                {hasPermission('metas_ventas') && (
                  <li>
                    <button 
                      onClick={() => setActiveTab('metas_ventas')} 
                      className={activeTab === 'metas_ventas' ? 'active-link' : ''}
                    >
                      Metas & Ventas Personal
                    </button>
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* 7. Citas & Salud Visual */}
          {(hasPermission('appointments') || hasPermission('formulas')) && (
            <div className="nav-item">
              <button 
                className={`nav-item-btn ${['agenda', 'formulas'].includes(activeTab) ? 'active' : ''}`} 
                onClick={() => toggleSubMenu('citas')}
              >
                <svg className="nav-icon" viewBox="0 0 24 24"><path d="M12 4a8 8 0 100 16 8 8 0 000-16zM12 8a4 4 0 100 8 4 4 0 000-8z"/></svg>
                <span className="nav-text">
                  <span>
                    {isRestaurantCategory(clientData?.category || category) ? 'Reservas' :
                     isOpticaCategory(clientData?.category || category) ? 'Citas & Salud Visual' : 'Agenda'}
                  </span> 
                  <span className={`caret-arrow ${openSubMenus.citas ? 'open' : ''}`}>▾</span>
                </span>
              </button>
              <ul className={`sub-menu ${openSubMenus.citas ? 'open' : ''}`}>
                {hasPermission('appointments') && clientData?.enabledModules?.appointments !== false && (
                  <li>
                    <button 
                      data-tour="nav-agenda"
                      onClick={() => setActiveTab('agenda')} 
                      className={activeTab === 'agenda' ? 'active-link' : ''}
                    >
                      {isRestaurantCategory(clientData?.category || category) ? 'Reservas de Mesa' :
                       isOpticaCategory(clientData?.category || category) ? 'Programación de Citas' : 'Agenda Citas'}
                    </button>
                  </li>
                )}
                {hasPermission('formulas') && isOpticaCategory(clientData?.category || category) && (
                  <li>
                    <button 
                      data-tour="nav-formulas"
                      onClick={() => setActiveTab('formulas')} 
                      className={activeTab === 'formulas' ? 'active-link' : ''}
                    >
                      Optometría (Fórmulas)
                    </button>
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* 8. Personal & Seguridad */}
          {(hasPermission('employees') || hasPermission('trazabilidad') || hasPermission('system_status')) && (
            <div className="nav-item">
              <button 
                data-tour="nav-personal"
                className={`nav-item-btn ${['empleados', 'usuarios', 'trazabilidad', 'logs'].includes(activeTab) ? 'active' : ''}`} 
                onClick={() => toggleSubMenu('personal')}
              >
                <svg className="nav-icon" viewBox="0 0 24 24"><path d="M12 2v20M2 12h20"/></svg>
                <span className="nav-text">
                  <span>Personal & Seguridad</span> 
                  <span className={`caret-arrow ${openSubMenus.personal ? 'open' : ''}`}>▾</span>
                </span>
              </button>
              <ul className={`sub-menu ${openSubMenus.personal ? 'open' : ''}`}>
                {hasPermission('employees') && clientData?.enabledModules?.employees !== false && (
                  <li>
                    <button 
                      data-tour="nav-empleados"
                      onClick={() => setActiveTab('empleados')} 
                      className={activeTab === 'empleados' ? 'active-link' : ''}
                    >
                      Administración de Personal
                    </button>
                  </li>
                )}
                {hasPermission('employees') && (
                  <li>
                    <button 
                      data-tour="nav-usuarios"
                      onClick={() => setActiveTab('usuarios')} 
                      className={activeTab === 'usuarios' ? 'active-link' : ''}
                    >
                      Accesos y Permisos
                    </button>
                  </li>
                )}
                {hasPermission('trazabilidad') && (
                  <li>
                    <button 
                      data-tour="nav-trazabilidad"
                      onClick={() => setActiveTab('trazabilidad')} 
                      className={activeTab === 'trazabilidad' ? 'active-link' : ''}
                    >
                      Trazabilidad & Auditoría
                    </button>
                  </li>
                )}
                {hasPermission('system_status') && (
                  <li>
                    <button 
                      onClick={() => setActiveTab('logs')} 
                      className={activeTab === 'logs' ? 'active-link' : ''}
                    >
                      Estado del Sistema
                    </button>
                  </li>
                )}
              </ul>
            </div>
          )}

        </div>
        
        {/* User Session Info & Back / Logout footer */}
        <div className="sidebar-footer">
          <span className="text-[10px] font-mono opacity-50">FRANT ERP v1.0</span>
          {isSuperAdminUser && (
            <button 
              onClick={onBack}
              className="text-[10px] text-[#D9381E] hover:underline font-bold bg-transparent border-0 cursor-pointer flex items-center gap-1"
              title="Volver a la consola admin"
            >
              <span className="material-symbols-outlined text-[12px]">arrow_back</span>
              <span>Admin</span>
            </button>
          )}
        </div>
      </aside>
      )}

      {/* Mobile Drawer Backdrop & Slide Panel (Visible solo en Celulares/Tablets < 1024px) */}
      <div 
        className={`mobile-drawer-backdrop lg:hidden ${isMobileMenuOpen ? 'open' : ''}`}
        onClick={() => setIsMobileMenuOpen(false)}
      >
        <div className="mobile-drawer-panel" onClick={(e) => e.stopPropagation()}>
          <div className="p-4 border-b border-[#E2DFD7] flex justify-between items-center bg-[#FAF8F5]">
            <div className="flex items-center gap-3">
              <FrantLogo variant="floating" size={44} />
              <div>
                <span className="text-xs text-[#D9381E] font-bold uppercase tracking-wider block">
                  {clientData?.branchName || (clientData as any)?.branch_name || clientData?.name || 'Sede Principal'}
                </span>
              </div>
            </div>
            <button 
              type="button" 
              onClick={() => setIsMobileMenuOpen(false)}
              className="bg-transparent border-0 text-[#161616] cursor-pointer p-1"
            >
              <span className="material-symbols-outlined text-xl">close</span>
            </button>
          </div>

          {/* Tarjeta de Sesión de Usuario & Reloj de Turno dentro del Drawer Móvil (Solo Empleados) */}
          {isEmployeeSession && (
            <div className="p-3 bg-[#FAF8F5] border-b border-[#E2DFD7]">
              <div 
                onClick={() => { setActiveTab('employee_profile'); setIsMobileMenuOpen(false); }}
                className="bg-white border border-[#E2DFD7] p-3 cursor-pointer hover:border-[#161616] transition"
              >
                <div className="flex items-center gap-2.5 mb-2">
                  <div className="w-9 h-9 rounded-full bg-[#161616] text-white font-serif font-bold text-sm flex items-center justify-center">
                    {activeUserName.substring(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <h4 className="font-bold text-xs text-[#161616] leading-tight">{activeUserName}</h4>
                    <span className="text-[10px] text-[#6B6862] font-mono uppercase">{activeUserRole}</span>
                  </div>
                </div>
                
                <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-2 flex justify-between items-center text-xs">
                  <span className="text-[10px] font-bold uppercase text-[#6B6862]">Estado Turno:</span>
                  <span className="font-mono font-bold text-[#D9381E] flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">schedule</span>
                    <ShiftClockLabel
                      shiftStatus={shiftStatus}
                      shiftStartTs={shiftStartTs}
                      idleLabel={shiftStatus === 'lunch' ? 'En Almuerzo' : 'Fuera de Turno'}
                    />
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-1">
            {isEmployeeSession && (
              <button 
                type="button"
                onClick={() => { setActiveTab('employee_profile'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left p-3 rounded-none text-xs font-bold uppercase tracking-wider flex items-center gap-3 cursor-pointer ${activeTab === 'employee_profile' ? 'bg-[#161616] text-white' : 'text-[#161616] hover:bg-[#EAE6DF]'}`}
              >
                <span className="material-symbols-outlined text-lg text-[#D9381E]">schedule</span>
                <span>Mi Perfil & Jornada</span>
              </button>
            )}

            {hasPermission('settings') && (
              <button 
                type="button"
                onClick={() => { setActiveTab('configuracion'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left p-3 rounded-none text-xs font-bold uppercase tracking-wider flex items-center gap-3 cursor-pointer ${activeTab === 'configuracion' ? 'bg-[#161616] text-white' : 'text-[#161616] hover:bg-[#EAE6DF]'}`}
              >
                <span className="material-symbols-outlined text-lg">corporate_fare</span>
                <span>Datos de la Empresa</span>
              </button>
            )}

            {(hasPermission('billing') || hasPermission('billing_reports')) && (
              <button 
                type="button"
                onClick={() => { setActiveTab('facturacion'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left p-3 rounded-none text-xs font-bold uppercase tracking-wider flex items-center gap-3 cursor-pointer ${activeTab === 'facturacion' ? 'bg-[#161616] text-white' : 'text-[#161616] hover:bg-[#EAE6DF]'}`}
              >
                <span className="material-symbols-outlined text-lg">receipt_long</span>
                <span>Facturación & POS</span>
              </button>
            )}

            {hasPermission('inventory') && (
              <button 
                type="button"
                onClick={() => { setActiveTab('inventario'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left p-3 rounded-none text-xs font-bold uppercase tracking-wider flex items-center gap-3 cursor-pointer ${activeTab === 'inventario' ? 'bg-[#161616] text-white' : 'text-[#161616] hover:bg-[#EAE6DF]'}`}
              >
                <span className="material-symbols-outlined text-lg">inventory_2</span>
                <span>Catálogo Inventario</span>
              </button>
            )}

            {hasPermission('cartera') && (
              <button 
                type="button"
                onClick={() => { setActiveTab('cartera'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left p-3 rounded-none text-xs font-bold uppercase tracking-wider flex items-center gap-3 cursor-pointer ${activeTab === 'cartera' ? 'bg-[#161616] text-white' : 'text-[#161616] hover:bg-[#EAE6DF]'}`}
              >
                <span className="material-symbols-outlined text-lg">account_balance_wallet</span>
                <span>Cartera & Creditos</span>
              </button>
            )}

            {hasPermission('registro_gastos') && (
              <button 
                type="button"
                onClick={() => { setActiveTab('registro_gastos'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left p-3 rounded-none text-xs font-bold uppercase tracking-wider flex items-center gap-3 cursor-pointer ${activeTab === 'registro_gastos' ? 'bg-[#161616] text-white' : 'text-[#161616] hover:bg-[#EAE6DF]'}`}
              >
                <span className="material-symbols-outlined text-lg text-[#D9381E]">receipt_long</span>
                <span>Registro de Gastos</span>
              </button>
            )}

            {hasPermission('crm') && (
              <button 
                type="button"
                onClick={() => { setActiveTab('clientes'); setIsMobileMenuOpen(false); }}
                className={`w-full text-left p-3 rounded-none text-xs font-bold uppercase tracking-wider flex items-center gap-3 cursor-pointer ${activeTab === 'clientes' ? 'bg-[#161616] text-white' : 'text-[#161616] hover:bg-[#EAE6DF]'}`}
              >
                <span className="material-symbols-outlined text-lg">group</span>
                <span>Clientes CRM</span>
              </button>
            )}

            {!effectiveTutorialMode && (
              <button
                type="button"
                onClick={() => { setIsMobileMenuOpen(false); openTutorialTab(); }}
                className="w-full text-left p-3 rounded-none text-xs font-bold uppercase tracking-wider flex items-center gap-3 cursor-pointer text-[#161616] hover:bg-[#EAE6DF]"
              >
                <FrantBotMascot size={22} animateFloat={false} />
                <span>Modo Guía · FrantBot</span>
              </button>
            )}

            {/* Botón Cerrar Sesión en Menú Móvil */}
            <div className="pt-4 mt-4 border-t border-[#E2DFD7]">
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  clearAllSessionData();
                  onBack();
                }}
                className="w-full text-left p-3 rounded-none text-xs font-bold uppercase tracking-wider flex items-center gap-3 cursor-pointer text-[#D9381E] hover:bg-red-50 transition"
              >
                <span className="material-symbols-outlined text-lg">logout</span>
                <span>Cerrar Sesión</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Area Wabi-Sabi (64px margin-left on Desktop for Admins, 0px for Operational Staff) */}
      <div className={`content-area main-content-wrapper ${isOperationalStaff ? 'ml-0' : effectiveTutorialMode && tutorialSidebarPinned ? 'ml-[64px] tutorial-content-shifted' : 'ml-[64px]'} flex-1 flex flex-col min-h-screen bg-[#F6F4EE] w-full max-w-full overflow-x-hidden min-w-0`}>
        {/* Top Header Zen (Compacto 56px estilo Mockup) */}
        <header className="top-header-zen sticky top-0 z-40 bg-[#F6F4EE] border-b border-[#E2DFD7] px-4 md:px-8 h-14 flex items-center justify-between w-full max-w-full min-w-0">
          <div className="top-header-left-zen flex items-center gap-3 shrink-0">
            {/* Botón Hamburguesa Móvil (Visible solo en md:hidden) */}
            <button 
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden bg-transparent border-0 text-[#161616] cursor-pointer p-1.5 flex items-center justify-center rounded-md hover:bg-[#EAE6DF]"
              title="Abrir Menú"
            >
              <span className="material-symbols-outlined text-2xl">menu</span>
            </button>

            <div className="top-header-brand-zen flex items-center">
              <FrantLogo variant="floating" size={32} />
            </div>
          </div>

          <div className="top-header-right-zen flex items-center gap-3">
            {/* Widget del Reloj de Turno en Vivo para la Versión de Escritorio (PC) (Solo Empleados) */}
            {isEmployeeSession && (
              <div 
                onClick={() => setActiveTab('employee_profile')}
                className="hidden lg:flex items-center gap-1.5 cursor-pointer hover:text-[#D9381E] transition text-xs font-semibold text-[#161616]"
                title="Haz clic para ingresar a tu jornada y gestionar tu turno de trabajo"
              >
                <span className="material-symbols-outlined text-[#D9381E] text-[16px]">schedule</span>
                <ShiftClockLabel
                  shiftStatus={shiftStatus}
                  shiftStartTs={shiftStartTs}
                  idleLabel={shiftStatus === 'lunch' ? 'En Almuerzo' : 'Fuera de Turno'}
                />
              </div>
            )}

            {/* Campanita de Notificaciones del Sistema */}
            <NotificationBell 
              clientId={clientId} 
              onConnectWhatsApp={handleConnectWhatsApp}
              onNavigateTab={(tab) => setActiveTab(tab as any)}
            />

            {/* Store Switcher Dropdown (Módulo Multi-Sede sin emoji genérico, con icono vectorial del Mockup) */}
            {!effectiveTutorialMode && branches.length > 0 && (
              <div className="relative flex items-center bg-white border border-[#E2DFD7] rounded-md px-3 py-1.5 gap-2 shadow-2xs">
                <svg className="w-3.5 h-3.5 text-[#D9381E] shrink-0 pointer-events-none" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5" />
                </svg>
                <select
                  value={clientId}
                  onChange={(e) => {
                    const newClientId = e.target.value;
                    localStorage.setItem('current_client_id', newClientId);
                    localStorage.setItem('current_view', 'client');
                    if (isSuperAdminUser) {
                      localStorage.setItem('view_as_client', 'true');
                    }
                    window.location.reload();
                  }}
                  className="bg-transparent border-0 text-xs font-bold text-[#161616] outline-none cursor-pointer pr-1"
                  title="Cambiar de Sede / Punto de Venta"
                >
                  {branches.map(b => (
                    <option key={b.id} value={b.id} className="bg-white text-[#161616] font-semibold">
                      {b.branch_name || b.name} {b.is_main_branch ? '(Matriz)' : '(Sede)'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Botón Lanzador Módulo Marketing Astryx en Pestaña Aparte */}
            {(isSuperAdminUser || (hasPermission('marketing') && clientData?.enabledModules?.marketing !== false)) && (
              <button
                type="button"
                onClick={() => {
                  const targetUrl = `/marketing?clientId=${encodeURIComponent(clientId)}`;
                  window.open(targetUrl, '_blank', 'noopener');
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0064E0] hover:bg-[#0054BE] text-white shadow-sm transition cursor-pointer text-xs font-bold border-0"
                title="Abrir Studio de Marketing Astryx en pestaña independiente"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                </svg>
                <span>Marketing</span>
              </button>
            )}

            {!effectiveTutorialMode ? (
              <>
                <TopBarCopilot
                  clientId={clientId}
                  activeTab={activeTab}
                  storeCategory={clientData?.category || category}
                  pendingApprovalsCount={supportPendingCount}
                  isAdminReviewer={
                    isSuperAdminUser ||
                    !isEmployeeSession ||
                    ['admin', 'owner', 'tenant_admin', 'administrador'].includes(rawRole) ||
                    rawRole.includes('admin') ||
                    rawRole.includes('gerent') ||
                    rawRole.includes('supervisor')
                  }
                  canBilling={hasPermission('billing')}
                  canInventory={hasPermission('inventory')}
                  canCustomers={hasPermission('crm')}
                  canAccounting={hasPermission('contabilidad')}
                  canCashShift={hasPermission('arqueo_caja')}
                  canSettings={hasPermission('settings')}
                  canExpenses={hasPermission('registro_gastos')}
                  externalOpenRequest={copilotOpenRequest}
                  onNavigateErp={(opts) => {
                    if (opts.subMenu) {
                      setOpenSubMenus((prev) => ({ ...prev, [opts.subMenu!]: true }));
                    }
                    if (opts.tab) {
                      setActiveTab(opts.tab as any);
                    }
                    if (opts.storeSubTab) {
                      setStoreSettingsSubTab(opts.storeSubTab as any);
                    }
                    if (opts.inventorySubTab) {
                      setInventorySubTab(opts.inventorySubTab);
                    }
                  }}
                  onOpenQuickInvoice={(prefill) => {
                    try {
                      sessionStorage.setItem(
                        'frant_copilot_invoice_prefill',
                        JSON.stringify(prefill || {})
                      );
                    } catch {
                      // Ignorar si almacenamiento restringido
                    }
                    setOpenSubMenus((prev) => ({ ...prev, facturacion: true }));
                    setActiveTab('facturacion');
                    window.setTimeout(() => {
                      window.dispatchEvent(
                        new CustomEvent('frant:open-create-invoice-modal', { detail: prefill || {} })
                      );
                    }, 80);
                  }}
                  onOpenTutorialSandbox={(tid) => openTutorialTab(tid)}
                  onRefreshPendingCount={refreshSupportPendingCount}
                />
              </>
            ) : (
              <button
                type="button"
                data-tour="top-bar-copilot"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#D4CFC5] text-[#161616] text-xs font-bold cursor-pointer"
                title="Aquí en producción vive Asistente IA: menú $0, guía paso a paso, IA y tickets"
              >
                <FrantBotMascot size={20} animateFloat={false} />
                <span>Asistente IA</span>
              </button>
            )}

            {showReturnToMobileBtn && !effectiveTutorialMode && (
              <button
                type="button"
                onClick={() => setErpViewModeOverride('mobile')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#D9381E] hover:bg-[#B82E17] text-white shadow-sm transition cursor-pointer text-xs font-bold border-0"
                title="Cambiar a la App Móvil exclusiva para celular"
              >
                <span className="material-symbols-outlined text-[15px]">smartphone</span>
                <span>Vista Móvil</span>
              </button>
            )}

            {/* Botón Volver al Panel Admin / SuperAdmin (si aplica) */}
            {isSuperAdminUser && !effectiveTutorialMode && (
              <button 
                onClick={onBack}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#161616] hover:bg-[#2C2A29] text-white shadow-sm transition cursor-pointer text-xs font-bold border-0"
                title="Regresar a la Consola General de Super Admin"
              >
                <svg className="w-3.5 h-3.5 text-[#F39C12]" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                </svg>
                <span>Panel Super Admin</span>
              </button>
            )}

            <div className="h-5 w-[1px] bg-[#E2DFD7] hidden sm:block"></div>

            {/* User Profile Badge & Dropdown Menu */}
            <div className="relative">
              <button 
                type="button"
                onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                className="flex items-center gap-2.5 bg-transparent border-0 cursor-pointer text-left"
              >
                <div className="w-8 h-8 rounded-full bg-[#161616] text-[#F6F4EE] font-bold text-xs flex items-center justify-center shrink-0">
                  {activeUserName.substring(0, 1).toUpperCase()}
                </div>
                <div className="hidden sm:flex flex-col min-w-0">
                  <span className="text-xs font-bold text-[#161616] truncate leading-tight">{activeUserName}</span>
                  <span className="text-[10px] text-[#6B6862] font-mono truncate uppercase tracking-wider">
                    {activeUserRole} ▾
                  </span>
                </div>
              </button>

              {/* Menú Desplegable de Usuario */}
              {isUserMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-60 bg-white border border-[#E2DFD7] rounded-[4px] shadow-lg p-2 z-50 divide-y divide-[#E2DFD7] animate-fade-in">
                  <div className="p-3 space-y-1">
                    <p className="text-xs font-bold text-[#161616] leading-tight">{activeUserName}</p>
                    <p className="text-[10px] text-[#D9381E] font-mono uppercase font-bold">{activeUserRole}</p>
                    <p className="text-[10px] text-[#6B6862] truncate">{clientData?.name}</p>
                  </div>

                  <div className="py-1 space-y-1">
                    {isSuperAdminUser && (
                      <button
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          onBack();
                        }}
                        className="w-full text-left p-2.5 rounded-[4px] flex items-center gap-2 text-xs font-bold text-[#161616] hover:bg-[#FAF8F3] transition cursor-pointer border-0"
                      >
                        <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                        Volver al Panel General Admin
                      </button>
                    )}
                    <button
                      onClick={() => {
                        clearAllSessionData();
                        onBack();
                      }}
                      className="w-full text-left p-2.5 rounded-[4px] flex items-center gap-2 text-xs font-bold text-[#D9381E] hover:bg-[#FAF8F3] transition cursor-pointer border-0"
                    >
                      <span className="material-symbols-outlined text-[18px]">logout</span>
                      Cerrar Sesión
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Banner de Advertencia de Autenticación en Dos Pasos (MFA / 2FA) */}
        {!effectiveTutorialMode && (!clientData?.mfa_enabled && (!clientData?.mfa_methods || (Array.isArray(clientData.mfa_methods) && clientData.mfa_methods.length === 0))) && (
          <div style={{
            backgroundColor: '#FAF8F3',
            borderBottom: '1px solid #E2DFD7',
            padding: '0.85rem 2rem',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            fontSize: '0.78rem',
            color: '#161616',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                backgroundColor: '#FCE8E6',
                color: '#D9381E',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}>
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>verified_user</span>
              </div>
              <span>
                <strong style={{ color: '#D9381E', fontWeight: 700 }}>Seguridad Recomendada: Tu cuenta no tiene la Autenticación en Dos Pasos (MFA) activada.</strong>{' '}
                <span style={{ color: '#6B6862' }}>Te recomendamos activar al menos un método de verificación (WhatsApp, App Autenticadora o Correo) para blindar tu empresa. (Periodo de gracia: 14 días).</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setStoreSettingsSubTab('security');
                setActiveTab('configuracion');
              }}
              style={{
                backgroundColor: '#D9381E',
                color: '#FFFFFF',
                border: '1px solid #D9381E',
                padding: '0.5rem 1rem',
                fontSize: '0.7rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                cursor: 'pointer',
                borderRadius: '3px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                flexShrink: 0,
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#161616'; e.currentTarget.style.borderColor = '#161616'; }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#D9381E'; e.currentTarget.style.borderColor = '#D9381E'; }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 14 }}>lock</span>
              Configurar Seguridad (MFA)
            </button>
          </div>
        )}

        {/* Banner de Primer Ingreso para Abrir Tutorial Interactivo en Pestaña Aparte */}
        {!effectiveTutorialMode && showFirstEntryTourBanner && (
          <div className="bg-[#121417] text-[#F6F4EE] border-b border-[#2C2A29] px-4 md:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <FrantBotMascot size={32} mood="happy" animateFloat={false} />
              <div className="text-xs min-w-0">
                <strong className="text-[#FDE047] block">
                  ¡Bienvenido a Frant ERP! Soy FrantBot — ¿hacemos el recorrido guiado por tu ERP real?
                </strong>
                <span className="text-[#D4CFC5]">
                  Se abre en una pestaña aparte con tienda Tutorial aislada para practicar sin tocar tus facturas ni tu caja real.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => dismissFirstEntryTourBanner(true)}
                className="px-4 py-2 rounded-lg bg-[#D9381E] hover:bg-[#B82B14] text-white text-xs font-extrabold border-0 cursor-pointer transition"
              >
                Abrir Tutorial (pestaña aparte) →
              </button>
              <button
                type="button"
                onClick={() => dismissFirstEntryTourBanner(false)}
                className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-[#D4CFC5] text-xs font-semibold border-0 cursor-pointer transition"
              >
                Omitir por ahora
              </button>
            </div>
          </div>
        )}

        {/* Content Container */}
        <main className="flex-grow p-8">

        {activeTab === 'resumen' && (
          <div data-tour="panel-agente-ia-actions" className="space-y-6 animate-fade-in">
            {/* Panel Ejecutivo Móvil para Administradores (Coincidencia 1:1 con Mockup) */}
            <div className="md:hidden space-y-4">
              <h2 className="font-serif text-2xl font-bold text-[#161616]">Panel Ejecutivo Admin</h2>
              
              {/* Tarjeta 1: Ventas de Hoy */}
              <div className="bg-white border border-[#E2DFD7] rounded-xl p-4 shadow-sm">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-xs font-bold text-[#6B6862] uppercase tracking-wider">Ventas de Hoy</span>
                  <span className="material-symbols-outlined text-[#D9381E] text-xl">pie_chart</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-extrabold text-[#161616]">$1.450.000</span>
                  <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">+8.2%</span>
                </div>
              </div>

              {/* Tarjetas 2 & 3: Stock y Órdenes Pendientes */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white border border-[#E2DFD7] rounded-xl p-4 shadow-sm">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[10px] font-bold text-[#6B6862] uppercase tracking-wider">Nivel de Stock</span>
                    <span className="material-symbols-outlined text-[#161616] text-lg">inventory_2</span>
                  </div>
                  <span className="font-mono text-lg font-bold text-[#161616] block">1.977 Ítems</span>
                  <span className="text-[10px] font-bold text-emerald-600">Adecuado</span>
                </div>
                <div className="bg-white border border-[#E2DFD7] rounded-xl p-4 shadow-sm">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[10px] font-bold text-[#6B6862] uppercase tracking-wider">Órdenes Pendientes</span>
                    <span className="material-symbols-outlined text-[#161616] text-lg">fact_check</span>
                  </div>
                  <span className="font-mono text-lg font-bold text-[#161616] block">45 Órdenes</span>
                  <span className="text-[10px] font-bold text-amber-600">En Proceso</span>
                </div>
              </div>

              {/* Lista de Compras Recientes */}
              <div className="bg-white border border-[#E2DFD7] rounded-xl p-4 shadow-sm">
                <span className="text-xs font-bold text-[#161616] uppercase tracking-wider block mb-3">Compras & Movimientos Recientes</span>
                <div className="space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-[#FAF8F5]">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[#FAF8F5] border border-[#E2DFD7] flex items-center justify-center">
                        <span className="material-symbols-outlined text-base text-[#161616]">chair</span>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-[#161616]">Sillas de Oficina Ergonómicas</p>
                        <span className="text-[10px] text-emerald-600 font-bold">Recibido</span>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#161616]">$12.500</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[#FAF8F5] border border-[#E2DFD7] flex items-center justify-center">
                        <span className="material-symbols-outlined text-base text-[#161616]">laptop</span>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-[#161616]">Portátiles Dell Vostro 15</p>
                        <span className="text-[10px] text-amber-600 font-bold">Pendiente</span>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#161616]">$34.200</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="hidden md:block">
          <SaaSErpAiAgentModule
            clientId={clientId}
            clientData={clientData}
            systemPrompt={systemPrompt}
            setSystemPrompt={setSystemPrompt}
            toneOfVoice={toneOfVoice}
            setToneOfVoice={setToneOfVoice}
            driveFolderId={driveFolderId}
            syncingDrive={syncingDrive}
            syncResult={syncResult}
            handleSyncDrive={handleSyncDrive}
            uploadedFiles={uploadedFiles}
            loadingFiles={loadingFiles}
            uploadingFile={uploadingFile}
            handleFileUpload={handleFileUpload}
            agents={agents}
            loadingAgents={loadingAgents}
            handleAddAgent={handleAddAgent}
            handleDeleteAgent={handleDeleteAgent}
            handleToggleAgentStatus={handleToggleAgentStatus}
            newAgentName={newAgentName}
            setNewAgentName={setNewAgentName}
            newAgentPhone={newAgentPhone}
            setNewAgentPhone={setNewAgentPhone}
            newAgentPriority={newAgentPriority}
            setNewAgentPriority={setNewAgentPriority}
            employeeSearchQuery={employeeSearchQuery}
            setEmployeeSearchQuery={setEmployeeSearchQuery}
            isEmployeeSearchOpen={isEmployeeSearchOpen}
            setIsEmployeeSearchOpen={setIsEmployeeSearchOpen}
            employeeList={employeeList}
            audios={audios}
            loadingAudios={loadingAudios}
            newAudioTag={newAudioTag}
            setNewAudioTag={setNewAudioTag}
            audioFile={audioFile}
            setAudioFile={setAudioFile}
            uploadingAudio={uploadingAudio}
            handleUploadAudio={handleUploadAudio}
            handleDeleteAudio={handleDeleteAudio}
            whatsappStatus={whatsappStatus}
            handleConnectWhatsApp={handleConnectWhatsApp}
            handleDisconnectWhatsApp={handleDisconnectWhatsApp}
            isWaConnected={isWaConnected}
            isEditingPhone={isEditingPhone}
            setIsEditingPhone={setIsEditingPhone}
            tempPhone={tempPhone}
            setTempPhone={setTempPhone}
            handleSavePhoneNumber={handleSavePhoneNumber}
            logos={logos}
            logoBuster={logoBuster}
            handleLogoUpload={handleLogoUpload}
            handleLogoSelect={handleLogoSelect}
            handleLogoDelete={handleLogoDelete}
            interactions={interactions}
            metrics={metrics}
            saveSuccess={saveSuccess}
            handleSaveConfig={handleSaveConfig}
          />
            </div>
          </div>
        )}

        {activeTab === 'planeacion_empresarial' && (
          <div data-tour="panel-planeacion-actions" className="animate-fade-in">
            <EnterprisePlanningModule clientId={clientId} />
          </div>
        )}

        {activeTab === 'inventario_insumos' && (
          <div data-tour="panel-inventario-insumos-actions" className="animate-fade-in">
            <RawMaterialsInventory clientId={clientId} />
          </div>
        )}

        {activeTab === 'restaurante_menu' && (
          <div data-tour="panel-restaurante-menu-actions" className="animate-fade-in">
            <RestaurantMenuBuilder clientId={clientId} />
          </div>
        )}

        {activeTab === 'restaurante_mesas' && (
          <div data-tour="panel-restaurante-mesas-actions" className="animate-fade-in">
            <RestaurantWaiterPortal clientId={clientId} />
          </div>
        )}

        {activeTab === 'restaurante_kds' && (
          <div data-tour="panel-restaurante-kds-actions" className="animate-fade-in">
            <RestaurantKdsDisplay clientId={clientId} />
          </div>
        )}

        {activeTab === 'inventario' && (
          <div className="animate-fade-in space-y-6">
            {/* Pestañas de Navegación de Inventario - Visible solo para Administradores */}
            {!isEmployeeSession && (
              <div className="compact-subsections-bar md:flex md:bg-transparent md:p-0 md:border-none md:gap-2 pb-2 border-b border-[#E2DFD7]">
                <button 
                  type="button"
                  onClick={() => setInventorySubTab('catalog')}
                  className={`subsection-item px-3 py-2 text-xs font-bold uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-1.5 rounded-none border ${
                    inventorySubTab === 'catalog' 
                      ? 'bg-[#D9381E] text-white border-[#D9381E] shadow-xs' 
                      : 'bg-white text-[#6B6862] border-[#E2DFD7] hover:text-[#161616]'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">inventory_2</span>
                  <span>Catálogo</span>
                </button>
                <button 
                  type="button"
                  data-tour="btn-inv-suppliers"
                  onClick={() => {
                    if (inventorySubTab === 'catalog') {
                      setInventorySubTab('suppliers');
                    }
                  }}
                  className={`subsection-item px-3 py-2 text-xs font-bold uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-1.5 rounded-none border ${
                    inventorySubTab === 'suppliers' || inventorySubTab === 'purchase-orders'
                      ? 'bg-[#D9381E] text-white border-[#D9381E] shadow-xs' 
                      : 'bg-white text-[#6B6862] border-[#E2DFD7] hover:text-[#161616]'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">local_shipping</span>
                  <span>Proveedores y Órdenes</span>
                </button>
              </div>
            )}

            {(inventorySubTab === 'catalog' || isEmployeeSession) && (
              <SaaSErpInventory clientId={clientId} category={category} />
            )}

            {!isEmployeeSession && (inventorySubTab === 'suppliers' || inventorySubTab === 'purchase-orders') && (
              <div className="space-y-4">
                {/* Sub-selector de Navegación Interna para Proveedores y Órdenes */}
                <div className="flex items-center gap-2 bg-[#EAE6DF] p-1 rounded-md w-fit border border-[#E2DFD7]">
                  <button
                    type="button"
                    onClick={() => setInventorySubTab('suppliers')}
                    className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-1.5 rounded-md ${
                      inventorySubTab === 'suppliers'
                        ? 'bg-white text-[#161616] shadow-xs font-extrabold'
                        : 'text-[#6B6862] hover:text-[#161616]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[15px]">contact_page</span>
                    <span>Proveedores</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInventorySubTab('purchase-orders')}
                    className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-1.5 rounded-md ${
                      inventorySubTab === 'purchase-orders'
                        ? 'bg-white text-[#161616] shadow-xs font-extrabold'
                        : 'text-[#6B6862] hover:text-[#161616]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[15px]">receipt_long</span>
                    <span>Órdenes de Compra</span>
                  </button>
                </div>

                {inventorySubTab === 'suppliers' && (
                  <div className="bg-[#F6F4EE] border border-[#E2DFD7] p-6 rounded-none shadow-xs">
                    <SaaSErpSuppliers clientId={clientId} />
                  </div>
                )}

                {inventorySubTab === 'purchase-orders' && (
                  <div className="bg-[#F6F4EE] border border-[#E2DFD7] p-6 rounded-none shadow-xs">
                    <SaaSErpPurchaseOrders clientId={clientId} />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === ('cockpit' as any) && (
          <div data-tour="panel-cockpit-actions" className="animate-fade-in">
            <OrquestadorCockpit
              clientId={clientId}
              clientProfile={clientData}
              onNavigateTab={(t) => setActiveTab(t as any)}
            />
          </div>
        )}

        {activeTab === 'soporte_ia' && (
          <div data-tour="panel-soporte-ia-actions" className="animate-fade-in">
            <OrquestadorSoporteIA
              clientId={clientId}
              initialInvoiceNumber={supportAiContextInvoice}
              onClearInitialInvoice={() => setSupportAiContextInvoice(null)}
            />
          </div>
        )}

        {activeTab === 'facturacion' && (
          <div className="animate-fade-in">
            <SaaSErpInvoices clientId={clientId} />
          </div>
        )}

        {activeTab === 'dian_habilitacion' && (
          <div className="glass-card p-6 rounded-2xl border border-outline/10">
            <SaaSErpHabilitacionDian clientId={clientId} />
          </div>
        )}

        {activeTab === ('tienda_web' as any) && (
          <div data-tour="panel-ecommerce-actions" className="animate-fade-in">
            <SaaSErpECommerceWizard clientId={clientId} />
          </div>
        )}

        {activeTab === 'nueva_sede' && (
          <div data-tour="panel-nueva-sede-actions" className="glass-card p-6 rounded-2xl border border-outline/10 space-y-6">
            <div className="flex items-center justify-between border-b border-outline/10 pb-4">
              <div>
                <h2 className="text-xl font-bold text-on-surface flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-2xl">add_business</span>
                  Agregar Nueva Sede / Sucursal (Add-on)
                </h2>
                <p className="text-xs text-on-surface-variant mt-1">
                  Registra un nuevo punto de venta o sucursal independiente vinculada a tu cuenta multi-tenant.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Formulario de Creación */}
              <div className="lg:col-span-2 bg-surface-container-low border border-outline/15 rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-bold text-on-surface flex items-center gap-2 border-b border-outline/10 pb-3">
                  <span className="material-symbols-outlined text-primary text-base">edit_note</span>
                  Datos de la Nueva Sede
                </h3>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!branchNameInput) return;
                    try {
                      setSavingBranch(true);
                      const token = localStorage.getItem('auth_token') || localStorage.getItem('token');
                      const resolvedCompanyName = branchLegalNameInput || clientData?.name || branchNameInput;
                      const res = await fetch(`/api/clients/${clientId}/branches`, {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify({
                          name: resolvedCompanyName,
                          branch_name: branchNameInput,
                          phone: branchPhoneInput,
                          address: branchAddressInput,
                          email: branchEmailInput,
                          person_type: branchPersonTypeInput,
                          category: branchCategoryInput,
                          invoice_footer: branchInvoiceFooterInput,
                          has_custom_tax_id: hasCustomTaxIdInput,
                          legal_name: resolvedCompanyName,
                          custom_tax_id: hasCustomTaxIdInput ? customTaxIdInput : null
                        })
                      });
                      const json = await res.json();
                      if (json.success) {
                        alert(json.message);
                        setBranchNameInput('');
                        setBranchLegalNameInput('');
                        setBranchPhoneInput('');
                        setBranchAddressInput('');
                        setBranchEmailInput('');
                        setBranchInvoiceFooterInput('');
                        setHasCustomTaxIdInput(false);
                        setCustomTaxIdInput('');
                        fetchBranches();
                      } else {
                        alert(`Error: ${json.error}`);
                      }
                    } catch (err: any) {
                      alert(`Error de conexión: ${err.message}`);
                    } finally {
                      setSavingBranch(false);
                    }
                  }}
                  className="space-y-4 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-on-surface-variant uppercase">Nombre de la Sede / Punto de Venta *</label>
                      <input
                        type="text"
                        required
                        placeholder="Ej. Sucursal Norte / Sede Ciudadela"
                        value={branchNameInput}
                        onChange={(e) => setBranchNameInput(e.target.value)}
                        className="w-full bg-surface-container border border-outline/20 rounded-xl p-3 text-on-surface outline-none focus:border-primary"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-on-surface-variant uppercase">Nombre / Razón Social Legal del Negocio *</label>
                      <input
                        type="text"
                        required
                        placeholder={clientData?.name || "Ej. Óptica Nuevo Horizonte S.A.S."}
                        value={branchLegalNameInput}
                        onChange={(e) => setBranchLegalNameInput(e.target.value)}
                        className="w-full bg-surface-container border border-outline/20 rounded-xl p-3 text-on-surface outline-none focus:border-primary"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-on-surface-variant uppercase">Categoría del Negocio *</label>
                      <select
                        value={branchCategoryInput}
                        onChange={(e) => setBranchCategoryInput(e.target.value)}
                        className="w-full bg-surface-container border border-outline/20 rounded-xl p-3 text-on-surface outline-none focus:border-primary font-semibold"
                      >
                        <option value="optica">👓 Óptica / Centro Clínico</option>
                        <option value="restaurante">🍽️ Restaurante / Gastronomía</option>
                        <option value="retail">🛍️ Comercio / Tienda Retail</option>
                        <option value="servicios">💼 Servicios Prof. / Salud</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-on-surface-variant uppercase">Tipo de Persona (Tributaria DIAN) *</label>
                      <select
                        value={branchPersonTypeInput}
                        onChange={(e) => setBranchPersonTypeInput(e.target.value)}
                        className="w-full bg-surface-container border border-outline/20 rounded-xl p-3 text-on-surface outline-none focus:border-primary font-semibold"
                      >
                        <option value="persona_juridica">🏢 Persona Jurídica (Empresa S.A.S. / S.A.)</option>
                        <option value="persona_natural">👤 Persona Natural (Régimen Simplificado / PN)</option>
                      </select>
                    </div>
                  </div>

                  {/* Switch / Toggle Fiscal (NIT Propio vs Heredado) - Wabi-Sabi Paper Design */}
                  <div className={`p-4 rounded-xl border transition-all ${
                    hasCustomTaxIdInput 
                      ? 'bg-white border-primary/50 shadow-xs' 
                      : 'bg-white border-[#E2DFD7]'
                  }`}>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="material-symbols-outlined text-primary text-base">badge</span>
                          <span className="text-xs font-bold text-[#161616]">
                            ¿Esta sede maneja NIT independiente?
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B6862] mt-0.5">
                          Actívalo si la sucursal factura con su propio NIT ante la DIAN.
                        </p>
                      </div>

                      {/* Wabi-Sabi Rectangular Toggle Control */}
                      <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
                        <input
                          type="checkbox"
                          checked={hasCustomTaxIdInput}
                          onChange={(e) => setHasCustomTaxIdInput(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className={`w-13 h-7 rounded-md border-2 p-0.5 transition-colors flex items-center ${
                          hasCustomTaxIdInput 
                            ? 'bg-primary border-primary' 
                            : 'bg-[#FAF8F3] border-[#161616]'
                        }`}>
                          <div className={`w-5 h-5 rounded-sm transition-transform duration-200 ${
                            hasCustomTaxIdInput 
                              ? 'translate-x-5.5 bg-white shadow-xs' 
                              : 'translate-x-0 bg-[#161616]'
                          }`} />
                        </div>
                      </label>
                    </div>

                    {hasCustomTaxIdInput ? (
                      <div className="pt-3 mt-3 border-t border-[#E2DFD7]">
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-[#6B6862] uppercase">NIT / Identificación Fiscal Propia *</label>
                          <input
                            type="text"
                            required={hasCustomTaxIdInput}
                            placeholder="Ej. 900.123.456-7"
                            value={customTaxIdInput}
                            onChange={(e) => setCustomTaxIdInput(e.target.value)}
                            className="w-full bg-white border border-[#E2DFD7] rounded-md p-2.5 text-[#161616] outline-none focus:border-primary font-mono font-semibold"
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[#D9381E] font-medium italic flex items-center gap-1.5 bg-[#FAF8F3] p-2.5 rounded-md border border-[#E2DFD7] mt-3">
                        <span className="material-symbols-outlined text-base text-[#D9381E]">info</span>
                        Esta sede heredará automáticamente el NIT de la Casa Matriz.
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-on-surface-variant uppercase">Teléfono / WhatsApp</label>
                      <input
                        type="text"
                        placeholder="Ej. 3001234567"
                        value={branchPhoneInput}
                        onChange={(e) => setBranchPhoneInput(e.target.value)}
                        className="w-full bg-surface-container border border-outline/20 rounded-xl p-3 text-on-surface outline-none focus:border-primary"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-on-surface-variant uppercase">Email Comercial</label>
                      <input
                        type="email"
                        placeholder="Ej. contacto@minegocio.com"
                        value={branchEmailInput}
                        onChange={(e) => setBranchEmailInput(e.target.value)}
                        className="w-full bg-surface-container border border-outline/20 rounded-xl p-3 text-on-surface outline-none focus:border-primary"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-on-surface-variant uppercase">Dirección Comercial</label>
                      <input
                        type="text"
                        placeholder="Ej. Carrera 10 # 20-30 Local 1"
                        value={branchAddressInput}
                        onChange={(e) => setBranchAddressInput(e.target.value)}
                        className="w-full bg-surface-container border border-outline/20 rounded-xl p-3 text-on-surface outline-none focus:border-primary"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-on-surface-variant uppercase">Términos de Garantía y Pie de Factura / POS</label>
                    <textarea
                      rows={2}
                      placeholder="Ej. Garantía de 1 año por defectos de fabricación. No se aceptan devoluciones de lentes formulados personalizados una vez cortados."
                      value={branchInvoiceFooterInput}
                      onChange={(e) => setBranchInvoiceFooterInput(e.target.value)}
                      className="w-full bg-surface-container border border-outline/20 rounded-xl p-3 text-on-surface outline-none focus:border-primary resize-none text-xs"
                    />
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingBranch}
                      className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-on-primary font-bold transition cursor-pointer flex items-center gap-2 text-sm shadow-md"
                    >
                      <span className="material-symbols-outlined text-base">store</span>
                      {savingBranch ? 'Guardando...' : 'Crear Sede'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Panel Lateral: Sedes Registradas */}
              <div className="bg-surface-container-low border border-outline/15 rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-bold text-on-surface flex items-center justify-between border-b border-outline/10 pb-3">
                  <span className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-base">domain</span>
                    Sedes Activas
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-bold">
                    {branches.length}
                  </span>
                </h3>

                {branches.length === 0 ? (
                  <p className="text-xs text-on-surface-variant italic py-4 text-center">
                    No hay sedes adicionales registradas.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[400px] overflow-y-auto pr-1">
                    {branches.map((b: any, idx: number) => (
                      <div key={b.id || idx} className="p-3.5 bg-surface-container border border-outline/10 rounded-xl space-y-1.5">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-primary text-sm">
                              {b.is_main_branch ? 'domain' : 'storefront'}
                            </span>
                            {b.branch_name || b.name}
                          </p>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${b.has_custom_tax_id ? 'bg-amber-500/10 text-amber-600 border border-amber-500/20' : 'bg-primary/10 text-primary'}`}>
                            {b.has_custom_tax_id ? 'NIT Propio' : 'NIT Matriz'}
                          </span>
                        </div>

                        {b.has_custom_tax_id && b.custom_tax_id && (
                          <p className="text-[11px] font-semibold text-on-surface flex items-center gap-1">
                            <span className="material-symbols-outlined text-xs text-primary">badge</span>
                            NIT: {b.custom_tax_id} ({b.legal_name || b.name})
                          </p>
                        )}
                        {b.phone && (
                          <p className="text-[11px] text-on-surface-variant flex items-center gap-1">
                            <span className="material-symbols-outlined text-xs">call</span>
                            {b.phone}
                          </p>
                        )}
                        {b.address && (
                          <p className="text-[11px] text-on-surface-variant flex items-center gap-1">
                            <span className="material-symbols-outlined text-xs">location_on</span>
                            {b.address}
                          </p>
                        )}

                        {/* Botón de Navegación / Cambio Directo de Sede */}
                        <div className="pt-2 border-t border-outline/10 flex items-center justify-between">
                          {b.id === clientId ? (
                            <span className="px-2.5 py-1 rounded-md bg-green-500/10 text-green-700 border border-green-500/20 text-[10px] font-bold flex items-center gap-1.5 w-full justify-center">
                              <span className="w-2 h-2 rounded-full bg-green-600 animate-pulse"></span>
                              Sede Actual (Activa)
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                localStorage.setItem('current_client_id', b.id);
                                localStorage.setItem('current_view', 'client');
                                if (isSuperAdminUser) {
                                  localStorage.setItem('view_as_client', 'true');
                                }
                                window.location.reload();
                              }}
                              className="w-full py-1.5 px-3 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition shadow-xs"
                              title={`Cambiar la vista activa a la sede ${b.branch_name || b.name}`}
                            >
                              <span className="material-symbols-outlined text-sm">login</span>
                              Entrar / Cambiar a esta Sede
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'facturacion2' && (
          <div className="glass-card p-6 rounded-2xl border border-outline/10">
            <SaaSErpInvoices2 clientId={clientId} />
          </div>
        )}

        {activeTab === 'cotizaciones' && (
          <div data-tour="panel-cotizaciones-actions" className="animate-fade-in">
            <SaaSErpQuotes clientId={clientId} />
          </div>
        )}

        {activeTab === 'documentos_soporte' && (
          <div className="animate-fade-in">
            <SaaSErpSupportDocuments clientId={clientId} />
          </div>
        )}

        {activeTab === 'arqueo_caja' && (
          <div className="animate-fade-in">
            <SaaSErpCashShifts clientId={clientId} />
          </div>
        )}

        {activeTab === 'contabilidad' && (
          <div data-tour="panel-contabilidad-actions" className="animate-fade-in">
            <SaaSErpAccounting clientId={clientId} onNavigateTab={(tab) => setActiveTab(tab as any)} />
          </div>
        )}

        {activeTab === 'registro_gastos' && (
          <div className="animate-fade-in">
            <SaaSErpExpenses clientId={clientId} />
          </div>
        )}

        {activeTab === 'cartera' && (
          <div data-tour="panel-cartera-actions" className="animate-fade-in">
            <SaaSErpCartera clientId={clientId} />
          </div>
        )}

        {activeTab === 'domicilios' && (
          <div data-tour="panel-domicilios-actions" className="animate-fade-in">
            <SaaSErpDomicilios clientId={clientId} />
          </div>
        )}

        {activeTab === 'formulas' && (
          <div data-tour="panel-formulas-actions" className="animate-fade-in">
            <SaaSErpFormulas clientId={clientId} />
          </div>
        )}

        {activeTab === 'lab_jobs' && (
          <div data-tour="panel-lab-actions" className="animate-fade-in">
            <SaaSErpLabJobs clientId={clientId} />
          </div>
        )}

        {activeTab === 'agenda' && (
          <div data-tour="panel-agenda-actions" className="animate-fade-in">
            <SaaSErpAppointments clientId={clientId} />
          </div>
        )}

        {activeTab === 'empleados' && (
          <div data-tour="panel-empleados-actions" className="animate-fade-in">
            <SaaSErpEmployees clientId={clientId} category={clientData?.category || category} />
          </div>
        )}

        {activeTab === 'usuarios' && (
          <div data-tour="panel-usuarios-actions" className="animate-fade-in">
            <SaaSErpUsers clientId={clientId} />
          </div>
        )}

        {activeTab === 'clientes' && (
          <div data-tour="panel-clientes-actions" className="animate-fade-in">
            <SaaSErpCRM clientId={clientId} />
          </div>
        )}

        {activeTab === 'campanias' && (
          <div className="animate-fade-in">
            <SaaSErpCampaigns clientId={clientId} />
          </div>
        )}

        {activeTab === 'marketing' && (
          <div data-tour="panel-marketing-actions" className="animate-fade-in">
            <SaaSErpMarketing clientId={clientId} />
          </div>
        )}

        {activeTab === 'metas_ventas' && (
          <div className="animate-fade-in">
            <SaaSErpSalesTargets clientId={clientId} />
          </div>
        )}

        {activeTab === 'configuracion' && (
          <div className="animate-fade-in">
            <SaaSErpStoreSettings clientId={clientId} initialSubTab={storeSettingsSubTab} onProfileUpdated={() => {
              // Recargar datos
              fetch(`/api/clients/${clientId}`)
                .then(res => res.json())
                .then(json => {
                  if (json.success && json.data) {
                    setClientData(json.data);
                    const nextCat = json.data.category === 'general' ? 'comercio' : (json.data.category || 'optica');
                    setCategory(nextCat);
                  }
                })
                .catch(err => console.error("Error recargando logo/datos:", err));
            }} />
          </div>
        )}

        {activeTab === 'employee_profile' && (
          <div className="animate-fade-in">
            <SaaSErpEmployeeProfile clientId={clientId} />
          </div>
        )}

        {activeTab === 'trazabilidad' && (
          <div data-tour="panel-trazabilidad-actions" className="animate-fade-in">
            <SaaSErpAuditLogs clientId={clientId} />
          </div>
        )}

        {activeTab === 'logs' && (
          <div className="animate-fade-in">
            <SystemAlertsPanel clientId={clientId} />
          </div>
        )}

        {activeTab === 'demo_space' && (
          <div className="animate-fade-in max-w-2xl mx-auto my-12 bg-white border border-[#E2DFD7] p-8 text-center space-y-4 shadow-sm">
            <div className="flex justify-center">
              <FrantBotMascot size={64} mood="happy" />
            </div>
            <h2 className="font-serif text-2xl font-bold text-[#161616]">
              Modo Guía · Academia Interactiva FrantBot
            </h2>
            <p className="text-sm text-[#6B6862]">
              El recorrido práctico funciona en una pestaña independiente sobre la interfaz real del ERP y una tienda Tutorial aislada, para que practiques sin afectar tus datos reales.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => openTutorialTab()}
                className="px-6 py-3 bg-[#D9381E] hover:bg-[#B82B14] text-white font-bold text-xs uppercase tracking-wider border-0 cursor-pointer"
              >
                Abrir Tutorial en Pestaña Aparte →
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('cockpit')}
                className="px-5 py-3 bg-[#FAF8F3] hover:bg-[#EAE6DF] text-[#161616] font-bold text-xs uppercase tracking-wider border border-[#E2DFD7] cursor-pointer"
              >
                Volver al Mostrador 360°
              </button>
            </div>
          </div>
        )}
        </main>

        {/* Modal / Drawer de Soporte Técnico & Tickets AutoFix IA */}
        {isSupportModalOpen && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fade-in">
            <div className="bg-surface-container-highest border border-outline/30 rounded-3xl p-6 max-w-3xl w-full max-h-[85vh] overflow-y-auto shadow-2xl space-y-4">
              <SaaSErpSupportTickets clientId={clientId} onClose={() => setIsSupportModalOpen(false)} />
            </div>
          </div>
        )}

        {/* Mobile Bottom Navigation Bar (Visible solo en md:hidden) */}
        <nav className="mobile-bottom-nav md:hidden">
          {!isEmployeeSession ? (
            <button 
              type="button" 
              onClick={() => setActiveTab('configuracion')}
              className={`mobile-bottom-nav-item ${activeTab === 'configuracion' ? 'active' : ''}`}
            >
              <span className="material-symbols-outlined">corporate_fare</span>
              <span>Empresa</span>
            </button>
          ) : (
            <button 
              type="button" 
              onClick={() => setActiveTab('employee_profile')}
              className={`mobile-bottom-nav-item ${activeTab === 'employee_profile' ? 'active' : ''}`}
            >
              <span className="material-symbols-outlined">schedule</span>
              <span>Jornada</span>
            </button>
          )}
          
          <button 
            type="button" 
            onClick={() => setActiveTab('facturacion')}
            className={`mobile-bottom-nav-item ${['facturacion', 'facturacion2'].includes(activeTab) ? 'active' : ''}`}
          >
            <span className="material-symbols-outlined">receipt_long</span>
            <span>Facturar</span>
          </button>

          <button 
            type="button" 
            onClick={() => setActiveTab('inventario')}
            className={`mobile-bottom-nav-item ${activeTab === 'inventario' ? 'active' : ''}`}
          >
            <span className="material-symbols-outlined">inventory_2</span>
            <span>Stock</span>
          </button>

          <button 
            type="button" 
            onClick={() => setActiveTab('resumen')}
            className={`mobile-bottom-nav-item ${activeTab === 'resumen' ? 'active' : ''}`}
          >
            <span className="material-symbols-outlined">smart_toy</span>
            <span>Frant IA</span>
          </button>
        </nav>
      </div>
    </div>
  );
};
