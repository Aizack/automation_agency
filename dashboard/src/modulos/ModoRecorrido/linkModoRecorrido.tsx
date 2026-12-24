import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getStoredToken } from '../../utils/api';
import { GUIDE_TOPICS, getDefaultVertical } from './data/recorridoCatalog';
import { TutorialHudOverlay, type TutorialCoachPhase } from './components/TutorialHudOverlay';
import { TutorialSpotlightHalo } from './components/TutorialSpotlightHalo';
import { TutorialAuthModal } from './components/TutorialAuthModal';
import { computePlayerRank } from './utils/guideProgressUtils';
import {
  playChapterVictoryFanfare,
  playStepSuccessChime,
} from './utils/guideSoundEngine';
import {
  TUTORIAL_CLIENT_ID,
  createInitialTutorialSandbox,
  loadLocalTutorialSnapshot,
  loadStoredTutorialAuth,
  saveLocalTutorialSnapshot,
  saveStoredTutorialAuth,
  type TutorialAuthSession,
  type TutorialSandboxState,
} from './utils/tutorialSandboxStore';
import { installTutorialFetchInterceptor } from './utils/tutorialFetchInterceptor';
import type {
  GuideButtonSpot,
  GuideMissionStep,
  GuideProgressState,
  GuideVertical,
  ModoRecorridoProps,
} from './types/recorrido.types';
import './modoRecorrido.css';

const LazyClientDashboard = React.lazy(() =>
  import('../../components/ClientDashboard').then((m) => ({ default: m.ClientDashboard }))
);

function dispatchTutorialNavigation(opts: {
  tab?: string;
  subMenu?: string;
  storeSubTab?: string;
}) {
  if (typeof window === 'undefined') return;
  if (opts.subMenu) {
    window.dispatchEvent(
      new CustomEvent('frant:tutorial-open-submenu', {
        detail: { subMenu: opts.subMenu },
      })
    );
  }
  if (opts.tab || opts.storeSubTab) {
    window.dispatchEvent(
      new CustomEvent('frant:tutorial-navigate-tab', {
        detail: {
          tab: opts.tab,
          subMenu: opts.subMenu,
          storeSubTab: opts.storeSubTab,
        },
      })
    );
  }
}

/**
 * Construye los pasos reales de cada capítulo adaptados dinámicamente al tipo de negocio elegido:
 * - Óptica / Clínica
 * - Restaurante / Gastronomía (incluye RestaurantBillingModal, Menú, Insumos, Mesas, KDS, Reservas)
 * - Comercio / Moda (inventario SKU, sin laboratorio ni optometría)
 */
function buildAdaptiveMissionSteps(
  topicId: string,
  baseSteps: GuideMissionStep[],
  vertical: GuideVertical
): GuideMissionStep[] {
  if (topicId === 'facturacion_pos' && vertical === 'restaurante') {
    return [
      {
        id: 'pos_m1',
        actionId: 'pos_nav',
        title: 'Paso 1: Abre Facturación POS & DIAN',
        instruction:
          'Haz clic en "Facturación POS & DIAN" dentro de "Facturación" en el menú lateral.',
        whatToDo:
          'Aquí ves todas las ventas de salón, domicilios y mostrador rápido con su estado DIAN o interno.',
        whyItMatters:
          'Es el punto central para auditar ventas gastronómicas, imprimir duplicados o emitir notas crédito.',
        hint: 'Menú izquierdo → Facturación → Facturación POS & DIAN.',
        xpStep: 20,
        successFeedback: '¡Entraste a Facturación POS!',
        selector: '[data-tour="nav-facturacion-pos"]',
        requiredTab: 'facturacion',
        subMenu: 'facturacion',
      },
      {
        id: 'pos_m2',
        actionId: 'pos_new_btn',
        title: 'Paso 2: Pulsa + CREAR FACTURA',
        instruction:
          'Toca "+ CREAR FACTURA" arriba a la derecha para abrir el cobro gastronómico.',
        whatToDo:
          'En Restaurante el sistema abre automáticamente el Centro de Cobro Gastronómico con pestañas de Mesas, Domicilios y Mostrador Rápido.',
        whyItMatters:
          'No pierdes tiempo buscando platos uno por uno: jala las comandas ya pedidas en la mesa.',
        hint: 'Botón negro superior derecho en Facturación.',
        xpStep: 25,
        successFeedback: '¡Centro de Cobro Gastronómico abierto!',
        selector: '[data-tour="btn-new-invoice"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m7',
        actionId: 'rest_pos_emit',
        title: 'Paso 3: Revisa mesa/propina/INC y cobra',
        instruction:
          'Selecciona una mesa o plato de mostrador, revisa Impoconsumo (INC 8%) y pulsa el botón rojo "COBRAR".',
        whatToDo:
          'Marca o desmarca propina voluntaria (10%), selecciona Efectivo, Datáfono o Transferencia (calcula vueltas automáticamente) y presiona Cobrar.',
        whyItMatters:
          'Al cobrar una mesa, el sistema la libera automáticamente en salón, da por entregadas las comandas KDS y calcula el Impoconsumo 8% sin IVA equivocado.',
        hint: 'Botón rojo "COBRAR MESA Y LIBERAR / CAJA" abajo a la derecha.',
        xpStep: 45,
        successFeedback: '¡Mesa facturada y liberada en Restaurante Tutorial!',
        selector: '[data-tour="btn-rest-pos-cobrar"]',
        requiredTab: 'facturacion',
      },
      {
        id: 'pos_m8',
        actionId: 'pos_quote',
        title: 'Paso 4: Entra a Cotizaciones en el menú lateral',
        instruction:
          'Ahora haz clic en "Cotizaciones" dentro de "Facturación" en el menú lateral.',
        whatToDo:
          'Abriremos el módulo de presupuestos formales para eventos, reservas grandes o catering empresarial.',
        whyItMatters:
          'Te deja enviar propuestas comerciales sin descontar insumos ni emitir factura todavía.',
        hint: 'Menú izquierdo → Facturación → Cotizaciones.',
        xpStep: 20,
        successFeedback: '¡Entraste a Cotizaciones!',
        selector: '[data-tour="nav-cotizaciones"]',
        requiredTab: 'cotizaciones',
        subMenu: 'facturacion',
      },
      {
        id: 'pos_m9',
        actionId: 'pos_quote_panel',
        title: 'Paso 5: Cómo usar Cotizaciones',
        instruction:
          'Ya estás en Cotizaciones. Explora cómo crear presupuestos de catering o eventos.',
        whatToDo:
          'Agrega platos o paquetes, indica validez en días y envíala por WhatsApp/PDF; cuando aprueben el evento la conviertes en venta real.',
        whyItMatters:
          'Mantiene tus inventarios y contabilidad limpios mientras negocias pedidos grandes.',
        hint: 'Revisa Cotizaciones y pulsa "Ya exploré esta pantalla".',
        xpStep: 20,
        successFeedback: '¡Capítulo 3 completado! Eres "¡Pero qué listo!".',
        selector: '[data-tour="panel-cotizaciones-actions"]',
        requiredTab: 'cotizaciones',
      },
    ];
  }

  if (topicId === 'inventario_logistica') {
    if (vertical === 'restaurante') {
      return [
        {
          id: 'inv_r1',
          actionId: 'rest_menu_nav',
          title: 'Paso 1: Entra a Crear Menú & Recetario',
          instruction:
            'Haz clic en "Crear Menú & Recetario" dentro de "Gastronomía & Mesas" en el menú lateral.',
          whatToDo:
            'Abriremos la carta digital y configuración de recetas por plato (ej. cuántos gramos de proteína o salsa lleva cada bandeja).',
          whyItMatters:
            'Es la base para calcular el costo real por plato vendido y descontar insumos automáticamente.',
          hint: 'Menú izquierdo → Gastronomía & Mesas → Crear Menú & Recetario.',
          xpStep: 15,
          successFeedback: '¡Entraste a Menú & Recetario!',
          selector: '[data-tour="nav-restaurante-menu"]',
          requiredTab: 'restaurante_menu',
          subMenu: 'gastronomia',
        },
        {
          id: 'inv_r1b',
          actionId: 'rest_menu_panel',
          title: 'Paso 2: Qué configuras en Menú & Recetario',
          instruction:
            'Ya estás dentro de Menú & Recetario. Explora tus platos y escandallos.',
          whatToDo:
            'Creas categorías (Entradas, Platos Fuertes, Bebidas), precios de carta, adiciones permitidas e ingredientes de cada receta.',
          whyItMatters:
            'Garantiza márgenes reales y alimenta tanto el comandero de meseros como el menú QR digital.',
          hint: 'Explora esta vista y pulsa "Ya exploré esta pantalla".',
          xpStep: 15,
          successFeedback: '¡Menú & Recetario entendido!',
          selector: '[data-tour="panel-restaurante-menu-actions"]',
          requiredTab: 'restaurante_menu',
        },
        {
          id: 'inv_r2',
          actionId: 'inv_insumos_nav',
          title: 'Paso 3: Entra a Inventario de Insumos',
          instruction:
            'Toca "Inventario de Insumos" debajo de Crear Menú & Recetario.',
          whatToDo:
            'Aquí controlas kilos, litros y unidades de materia prima que entran por compras y salen por cada plato comandado.',
          whyItMatters:
            'Detecta mermas y stock crítico antes de quedarte sin ingredientes en pleno almuerzo.',
          hint: 'Menú izquierdo → Gastronomía & Mesas → Inventario de Insumos.',
          xpStep: 20,
          successFeedback: '¡Bodega de insumos abierta!',
          selector: '[data-tour="nav-inventario-insumos"]',
          requiredTab: 'inventario_insumos',
          subMenu: 'gastronomia',
        },
        {
          id: 'inv_r3',
          actionId: 'rest_mesas_nav',
          title: 'Paso 4: Entra a Comandero & Mesas',
          instruction:
            'Toca "Comandero & Mesas" debajo de Inventario de Insumos.',
          whatToDo:
            'Ves el mapa de mesas (Salón, Terraza, Barra), qué mesas están ocupadas, quién atiende y qué platos están pidiendo los clientes.',
          whyItMatters:
            'Evita confusiones con comandas en papel y permite al mesero operar directo desde su celular sin caminar hasta la caja.',
          hint: 'Menú izquierdo → Gastronomía & Mesas → Comandero & Mesas.',
          xpStep: 20,
          successFeedback: '¡Salón y mesas abiertos!',
          selector: '[data-tour="nav-restaurante-mesas"]',
          requiredTab: 'restaurante_mesas',
          subMenu: 'gastronomia',
        },
        {
          id: 'crm_m1',
          actionId: 'crm_lab_nav',
          title: 'Paso 5: Entra a Pantalla KDS (Cocina/Barra)',
          instruction:
            'Haz clic en "Pantalla KDS (Cocina/Barra)" en "Gastronomía & Mesas".',
          whatToDo:
            'Muestra en pantalla grande los pedidos en cola con temporizador y observaciones ("sin cebolla", adiciones) para que cocina marque cuando estén listos.',
          whyItMatters:
            'Elimina gritos o tiquetes perdidos en cocina y avisa al mesero apenas sale el plato.',
          hint: 'Última opción de Gastronomía & Mesas.',
          xpStep: 20,
          successFeedback: '¡Cocina KDS conectada!',
          selector: '[data-tour="nav-restaurante-kds"]',
          requiredTab: 'restaurante_kds',
          subMenu: 'gastronomia',
        },
        {
          id: 'crm_m2',
          actionId: 'crm_del_nav',
          title: 'Paso 6: Entra a Despachos y Domicilios',
          instruction:
            'Cierra entrando a "Despachos y Domicilios" dentro de "Logística & Stock".',
          whatToDo:
            'Asigna pedidos para llevar al domiciliario con dirección, botón Google Maps y saldo contraentrega.',
          whyItMatters:
            'Controla en vivo qué domiciliario tiene efectivo por entregar en caja.',
          hint: 'Menú izquierdo → Logística & Stock → Despachos y Domicilios.',
          xpStep: 20,
          successFeedback: '¡Capítulo 6 completado! Eres "Señor de la Operación".',
          selector: '[data-tour="nav-domicilios"]',
          requiredTab: 'domicilios',
          subMenu: 'logistica',
        },
      ];
    }
    if (vertical === 'general') {
      return [
        {
          id: 'inv_m1',
          actionId: 'inv_nav',
          title: 'Paso 1: Entra a Inventario de Productos',
          instruction:
            'Haz clic en "Inventario de Productos" dentro de "Logística & Stock".',
          whatToDo:
            'Consulta catálogo por tallas/colores/SKU, existencias mínimas e imprime stickers de código de barras 4BARCODE.',
          whyItMatters:
            'Cada venta y compra se sincroniza al segundo manteniendo el inventario real y evitando ventas sin existencia.',
          hint: 'Menú izquierdo → Logística & Stock → Inventario de Productos.',
          xpStep: 25,
          successFeedback: '¡Catálogo SKU e inventario abierto!',
          selector: '[data-tour="nav-inventario"]',
          requiredTab: 'inventario',
          subMenu: 'logistica',
        },
        {
          id: 'inv_m2',
          actionId: 'inv_po',
          title: 'Paso 2: Entra a Proveedores y Órdenes',
          instruction:
            'Arriba dentro de Inventario, toca la pestaña "Proveedores y Órdenes".',
          whatToDo:
            'Crea proveedores y recibe Órdenes de Compra ingresando factura del proveedor, impuestos y forma de pago (contado o Por Pagar 2205).',
          whyItMatters:
            'Sube inventario con costo promedio real y deja registrada automáticamente la deuda si la compra fue a crédito.',
          hint: 'Botón blanco "Proveedores y Órdenes" junto a "Catálogo".',
          xpStep: 30,
          successFeedback: '¡Proveedores y Órdenes abiertos!',
          selector: '[data-tour="btn-inv-suppliers"]',
          requiredTab: 'inventario',
        },
        {
          id: 'crm_m2',
          actionId: 'crm_del_nav',
          title: 'Paso 3: Entra a Despachos y Domicilios',
          instruction:
            'Toca "Despachos y Domicilios" dentro de "Logística & Stock" en el menú lateral.',
          whatToDo:
            'Abriremos el panel de seguimiento de envíos con tus domiciliarios o transportadoras.',
          whyItMatters:
            'Centraliza guías, direcciones y recaudos contraentrega pendientes.',
          hint: 'Debajo de Inventario de Productos en Logística & Stock.',
          xpStep: 25,
          successFeedback: '¡Entraste a Domicilios!',
          selector: '[data-tour="nav-domicilios"]',
          requiredTab: 'domicilios',
          subMenu: 'logistica',
        },
        {
          id: 'crm_m2b',
          actionId: 'crm_del_panel',
          title: 'Paso 4: Qué controlar en Domicilios',
          instruction:
            'Ya estás viendo Despachos y Domicilios. Revisa el estado de envíos y saldos.',
          whatToDo:
            'Asigna pedidos a tu flota móvil y confirma entregas con evidencia de cobro.',
          whyItMatters:
            'Cierra el ciclo completo entre venta en tienda y dinero ingresado al entregar en casa del cliente.',
          hint: 'Revisa los envíos y pulsa "Ya exploré esta pantalla".',
          xpStep: 30,
          successFeedback: '¡Capítulo 6 completado! Eres "Señor de la Operación".',
          selector: '[data-tour="panel-domicilios-actions"]',
          requiredTab: 'domicilios',
        },
      ];
    }
  }

  if (topicId === 'crm_equipo' && vertical !== 'optica') {
    const filtered = baseSteps.filter((s) => s.actionId !== 'eq_formulas');
    return filtered.map((s) => {
      if (s.actionId === 'eq_agenda') {
        if (vertical === 'restaurante') {
          return {
            ...s,
            title: 'Paso 4: Entra a Reservas de Mesa',
            instruction:
              'Haz clic en "Reservas de Mesa" dentro de "Reservas" en el menú lateral.',
            whatToDo:
              'Gestiona reservaciones de mesas por horario y cantidad de comensales.',
            whyItMatters:
              'Envía confirmaciones automáticas sin consumir tokens de IA.',
            hint: 'Menú izquierdo → Reservas → Reservas de Mesa.',
            xpStep: 20,
          };
        }
        return {
          ...s,
          title: 'Paso 4: Entra a Agenda Citas',
          whatToDo:
            'Agenda citas comerciales o asesorías por fecha, hora y asesor asignado.',
          whyItMatters:
            'Confirma citas automáticamente por WhatsApp oficial evitando olvidos.',
          xpStep: 20,
        };
      }
      if (s.actionId === 'eq_audit') {
        return { ...s, xpStep: 25 };
      }
      return s;
    });
  }

  return baseSteps;
}

function resolveSpotForVertical(
  topicId: string,
  spot: GuideButtonSpot | undefined,
  vertical: GuideVertical
): GuideButtonSpot | null {
  if (!spot) return null;
  if (topicId === 'inventario_logistica' && vertical === 'restaurante' && spot.id === 'inv_nav') {
    return {
      ...spot,
      buttonLabel: 'Menú, Insumos, Mesas y KDS',
      selector: '[data-tour="nav-inventario-insumos"]',
      requiredTab: 'inventario_insumos',
      subMenu: 'gastronomia',
    };
  }
  return spot;
}

export const LinkModoRecorrido: React.FC<ModoRecorridoProps> = ({
  clientId,
  clientData,
  initialTopicId,
  isPublicDemo = true,
  onExitToErp,
  onStartTrial,
  onBackToLanding,
  onProgressSync,
}) => {
  const erpToken = typeof window !== 'undefined' ? getStoredToken() : null;
  const isFromErp = Boolean(!isPublicDemo && clientId && erpToken);

  const [tutorialAuth, setTutorialAuth] = useState<TutorialAuthSession | null>(() =>
    loadStoredTutorialAuth()
  );

  const ownerStorageIdentity = isFromErp
    ? `erp:${clientId}`
    : tutorialAuth?.email
      ? `email:${tutorialAuth.email}`
      : 'guest';

  const hasPresetCategory = Boolean(clientData?.category);

  const initialSnapshot = useMemo(
    () => loadLocalTutorialSnapshot(ownerStorageIdentity),
    [ownerStorageIdentity]
  );

  const [vertical, setVertical] = useState<GuideVertical>(() => {
    if (hasPresetCategory) return getDefaultVertical(clientData?.category);
    return initialSnapshot.sandboxState?.vertical || getDefaultVertical(clientData?.category);
  });

  const [progress, setProgress] = useState<GuideProgressState>(() =>
    initialSnapshot.progress || {
      xp: 0,
      completedTopics: [],
      completedStepIds: [],
      badges: [],
      unlockedTitles: [],
    }
  );

  const [sandboxState, setSandboxState] = useState<TutorialSandboxState>(() =>
    initialSnapshot.sandboxState || createInitialTutorialSandbox(vertical)
  );

  const sandboxRef = useRef<TutorialSandboxState>(sandboxState);
  sandboxRef.current = sandboxState;

  const [interceptorReady, setInterceptorReady] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);

  const [selectedTopicId, setSelectedTopicId] = useState<string>(() =>
    initialTopicId && GUIDE_TOPICS.some((t) => t.id === initialTopicId)
      ? initialTopicId
      : GUIDE_TOPICS[0].id
  );
  const [phase, setPhase] = useState<TutorialCoachPhase>('intro');
  const [spotIdx, setSpotIdx] = useState(0);
  const [stepFeedback, setStepFeedback] = useState<string | null>(null);
  const [xpBurst, setXpBurst] = useState<{ xp: number; key: number } | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [unlockedBanner, setUnlockedBanner] = useState<{ title: string; badge: string } | null>(
    null
  );

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [isAfterChapterOneAuth, setIsAfterChapterOneAuth] = useState(false);
  const [authModalDismissed, setAuthModalDismissed] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const onProgressSyncRef = useRef(onProgressSync);
  onProgressSyncRef.current = onProgressSync;

  const activeTopic = useMemo(
    () => GUIDE_TOPICS.find((t) => t.id === selectedTopicId) || GUIDE_TOPICS[0],
    [selectedTopicId]
  );

  const adaptiveSteps = useMemo(
    () => buildAdaptiveMissionSteps(activeTopic.id, activeTopic.missionSteps, vertical),
    [activeTopic, vertical]
  );

  // Limpiar automáticamente el toast verde tras 3 segundos para que nunca estorbe
  useEffect(() => {
    if (!stepFeedback) return;
    const t = window.setTimeout(() => setStepFeedback(null), 3200);
    return () => window.clearTimeout(t);
  }, [stepFeedback]);

  // Activar clase en <body> para ajustar modales portales debajo de la barra superior 48px
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.classList.add('frant-tutorial-active');
    return () => {
      document.body.classList.remove('frant-tutorial-active');
    };
  }, []);

  // Sincronizar vertical cuando el usuario guarda "Categoría del Negocio *" en Perfil & Razón Social
  useEffect(() => {
    const onVerticalChanged = (e: Event) => {
      const next = (e as CustomEvent)?.detail?.vertical as GuideVertical | undefined;
      if (next) {
        setVertical(next);
      }
    };
    window.addEventListener('frant:tutorial-vertical-changed', onVerticalChanged);
    return () => window.removeEventListener('frant:tutorial-vertical-changed', onVerticalChanged);
  }, []);

  // Instalar interceptor BEFORE mounting LazyClientDashboard
  useEffect(() => {
    const cleanup = installTutorialFetchInterceptor(
      () => sandboxRef.current,
      (updater) => {
        setSandboxState((prev) => {
          const next = updater(prev);
          sandboxRef.current = next;
          return next;
        });
      }
    );
    setInterceptorReady(true);
    return () => {
      cleanup();
      setInterceptorReady(false);
    };
  }, []);

  // Cargar workspace remoto si hay sesión ERP o cuenta Tutorial guardada
  const activeBearerToken = isFromErp ? erpToken : tutorialAuth?.token || null;

  useEffect(() => {
    if (!activeBearerToken) return;
    let cancelled = false;
    window
      .fetch('/api/tutorial/state', {
        headers: { Authorization: `Bearer ${activeBearerToken}` },
      })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data?.success || !data?.workspace) return;
        const ws = data.workspace;
        if (ws.progress && typeof ws.progress === 'object') {
          const remoteProgress: GuideProgressState = {
            xp: Number(ws.progress.xp || 0),
            completedTopics: Array.isArray(ws.progress.completedTopics)
              ? ws.progress.completedTopics
              : [],
            completedStepIds: Array.isArray(ws.progress.completedStepIds)
              ? ws.progress.completedStepIds
              : [],
            badges: Array.isArray(ws.progress.badges) ? ws.progress.badges : [],
            unlockedTitles: Array.isArray(ws.progress.unlockedTitles)
              ? ws.progress.unlockedTitles
              : [],
            lastTopic: ws.progress.lastTopic,
          };
          setProgress(remoteProgress);
          onProgressSyncRef.current?.(remoteProgress);
        }
        if (ws.sandboxState && typeof ws.sandboxState === 'object') {
          setSandboxState(ws.sandboxState);
          if (!hasPresetCategory && ws.sandboxState.vertical) {
            setVertical(ws.sandboxState.vertical);
          }
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeBearerToken, hasPresetCategory]);

  // Persistir localmente + en BD (debounced) cada cambio de progreso o sandbox
  useEffect(() => {
    saveLocalTutorialSnapshot(ownerStorageIdentity, { progress, sandboxState });
    if (!activeBearerToken) return;
    const timer = window.setTimeout(() => {
      window
        .fetch('/api/tutorial/state', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeBearerToken}`,
          },
          body: JSON.stringify({ progress, sandboxState }),
        })
        .catch(() => undefined);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [progress, sandboxState, ownerStorageIdentity, activeBearerToken]);

  const completedStepSet = useMemo(
    () => new Set(progress.completedStepIds || []),
    [progress.completedStepIds]
  );

  const activeStepIdx = useMemo(() => {
    const idx = adaptiveSteps.findIndex((s) => !completedStepSet.has(s.id));
    return idx === -1 ? Math.max(0, adaptiveSteps.length - 1) : idx;
  }, [adaptiveSteps, completedStepSet]);

  const resolvedMissionStep = useMemo(() => {
    if (phase !== 'mission') return null;
    return adaptiveSteps[activeStepIdx] || null;
  }, [phase, adaptiveSteps, activeStepIdx]);

  const resolvedSpot = useMemo(() => {
    if (phase !== 'spots') return null;
    return resolveSpotForVertical(activeTopic.id, activeTopic.spots[spotIdx], vertical);
  }, [phase, activeTopic, spotIdx, vertical]);

  const activeSelector =
    phase === 'mission'
      ? resolvedMissionStep?.selector || null
      : phase === 'spots'
        ? resolvedSpot?.selector || null
        : null;

  const shouldPinSidebar = Boolean(activeSelector && activeSelector.includes('nav-'));

  // REGLA CRÍTICA: Durante 'mission', NUNCA cambiar de ventana/pestaña automáticamente antes de que el usuario haga clic.
  // Solo desplegamos el submenú acordeón lateral cuando el objetivo está dentro del menú (nav-*).
  useEffect(() => {
    if (!interceptorReady) return;
    if (phase === 'spots' && resolvedSpot) {
      dispatchTutorialNavigation({
        tab: resolvedSpot.requiredTab,
        subMenu: resolvedSpot.subMenu,
        storeSubTab: resolvedSpot.storeSubTab,
      });
    } else if (phase === 'mission' && resolvedMissionStep) {
      if (resolvedMissionStep.selector.includes('nav-') && resolvedMissionStep.subMenu) {
        dispatchTutorialNavigation({ subMenu: resolvedMissionStep.subMenu });
      }
    }
  }, [interceptorReady, phase, resolvedSpot, resolvedMissionStep]);

  const lastCompletedAtRef = useRef<number>(0);

  const completeActiveStep = useCallback(
    (step: GuideMissionStep) => {
      const now = Date.now();
      if (now - lastCompletedAtRef.current < 380) return;
      lastCompletedAtRef.current = now;

      playStepSuccessChime();
      setStepFeedback(step.successFeedback);
      setXpBurst({ xp: step.xpStep, key: now });

      setProgress((prev) => {
        const nextSteps = new Set(prev.completedStepIds || []);
        const isFirstCompletion = !nextSteps.has(step.id);
        nextSteps.add(step.id);

        const allDoneInTopic = adaptiveSteps.every((ms) => nextSteps.has(ms.id));
        const nextTopics = new Set(prev.completedTopics);
        const nextBadges = new Set(prev.badges);
        const nextTitles = new Set(prev.unlockedTitles || []);

        let addedXp = isFirstCompletion ? step.xpStep : 0;
        const unlockedNow = allDoneInTopic && !prev.completedTopics.includes(activeTopic.id);

        if (allDoneInTopic) {
          nextTopics.add(activeTopic.id);
          nextBadges.add(activeTopic.badgeTitle);
          nextTitles.add(activeTopic.chapterTitle);
          if (unlockedNow) {
            const stepsTotal = adaptiveSteps.reduce((s, m) => s + m.xpStep, 0);
            addedXp += Math.max(0, activeTopic.xpReward - stepsTotal);
          }
        }

        const updated: GuideProgressState = {
          xp: Math.min(1000, prev.xp + addedXp),
          completedTopics: Array.from(nextTopics),
          completedStepIds: Array.from(nextSteps),
          badges: Array.from(nextBadges),
          unlockedTitles: Array.from(nextTitles),
          lastTopic: activeTopic.id,
        };
        onProgressSyncRef.current?.(updated);

        if (allDoneInTopic) {
          playChapterVictoryFanfare();
          setPhase('completed');
          setShowConfetti(true);
          window.setTimeout(() => setShowConfetti(false), 3200);
          const newRank = computePlayerRank(updated.completedTopics, updated.xp);
          setUnlockedBanner({
            title: `${activeTopic.chapterTitle} · ${newRank.rankName}`,
            badge: activeTopic.badgeTitle,
          });
          window.setTimeout(() => setUnlockedBanner(null), 4600);

          if (!isFromErp && !tutorialAuth && !authModalDismissed && activeTopic.order === 1) {
            window.setTimeout(() => {
              setIsAfterChapterOneAuth(true);
              setAuthModalOpen(true);
            }, 1200);
          }
        }

        return updated;
      });
    },
    [activeTopic, adaptiveSteps, isFromErp, tutorialAuth, authModalDismissed]
  );

  // Detectar clic/selección/escritura REAL solo en botones, selectores o búsquedas específicas (nunca en paneles de exploración libre)
  useEffect(() => {
    if (phase !== 'mission' || !resolvedMissionStep) return;

    const sel = resolvedMissionStep.selector;
    const isFreeExploreStep = sel.includes('panel-') || sel.includes('form-');
    if (isFreeExploreStep) return;

    const isSelectStep = sel.includes('select-');
    const isCustomerPickStep = sel.includes('dropdown-pos-customer-option');
    const isProductPickStep = sel.includes('dropdown-pos-product-option');
    const isSearchTypingStep = sel.includes('cockpit-search-input');

    const handleTargetInteraction = (e: Event) => {
      const targetNode = e.target as Element | null;
      if (!targetNode) return;

      if (isSearchTypingStep) {
        if (e.type !== 'input' && e.type !== 'change') return;
        const matchedSearch = targetNode.closest('[data-tour="cockpit-search-input"]') as HTMLInputElement | null;
        if (matchedSearch && String(matchedSearch.value || '').trim().length >= 2) {
          completeActiveStep(resolvedMissionStep);
        }
        return;
      }

      if (isSelectStep && e.type === 'click') return;

      if (isCustomerPickStep) {
        if (e.type !== 'click') return;
        if (
          targetNode.closest('[data-tour="btn-quick-customer-save"]') ||
          targetNode.closest('[data-tour="dropdown-pos-customer-option"]')
        ) {
          const saveBtn = targetNode.closest('[data-tour="btn-quick-customer-save"]');
          const parentForm = saveBtn?.closest('form');
          if (parentForm && !parentForm.checkValidity()) return;
          completeActiveStep(resolvedMissionStep);
        }
        return;
      }

      if (isProductPickStep) {
        if (e.type !== 'click' && e.type !== 'mousedown') return;
        if (
          targetNode.closest('[data-tour="dropdown-pos-product-option"]') ||
          targetNode.closest('[data-tour="btn-pos-add-item-or-lens"]')
        ) {
          completeActiveStep(resolvedMissionStep);
        }
        return;
      }

      if (e.type !== 'click' && e.type !== 'change') return;

      const candidates = sel
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const matched = candidates.some((cand) => Boolean(targetNode.closest(cand)));
      if (!matched) return;

      const submitBtn = targetNode.closest('button[type="submit"]');
      const parentForm = submitBtn?.closest('form');
      if (parentForm && !parentForm.checkValidity()) return;

      completeActiveStep(resolvedMissionStep);
    };

    document.addEventListener('click', handleTargetInteraction, true);
    document.addEventListener('mousedown', handleTargetInteraction, true);
    document.addEventListener('change', handleTargetInteraction, true);
    document.addEventListener('input', handleTargetInteraction, true);
    return () => {
      document.removeEventListener('click', handleTargetInteraction, true);
      document.removeEventListener('mousedown', handleTargetInteraction, true);
      document.removeEventListener('change', handleTargetInteraction, true);
      document.removeEventListener('input', handleTargetInteraction, true);
    };
  }, [phase, resolvedMissionStep, completeActiveStep]);

  const handleSelectTopic = (topicId: string) => {
    const t = GUIDE_TOPICS.find((item) => item.id === topicId);
    if (!t) return;
    setSelectedTopicId(t.id);
    setSpotIdx(0);
    setStepFeedback(null);
    const alreadyDone = progress.completedTopics.includes(t.id);
    setPhase(alreadyDone ? 'mission' : 'intro');

    // Al saltar manualmente a un capítulo cuyo Paso 1 señala una pestaña o link lateral,
    // abrimos el submenú o dejamos en la pestaña base para que el usuario haga clic por sí mismo.
    const firstStep = buildAdaptiveMissionSteps(t.id, t.missionSteps, vertical)[0];
    if (firstStep?.selector.includes('nav-')) {
      dispatchTutorialNavigation({ subMenu: firstStep.subMenu || t.defaultSubMenu });
    } else if (firstStep?.selector.includes('tab-store-')) {
      dispatchTutorialNavigation({ tab: 'configuracion', subMenu: 'empresa', storeSubTab: 'profile' });
    } else {
      dispatchTutorialNavigation({ tab: t.defaultTab, subMenu: t.defaultSubMenu });
    }
  };

  const handleResetSandbox = () => {
    setSandboxState(createInitialTutorialSandbox(vertical));
    setProgress({
      xp: 0,
      completedTopics: [],
      completedStepIds: [],
      badges: [],
      unlockedTitles: [],
      lastTopic: GUIDE_TOPICS[0].id,
    });
    setSelectedTopicId(GUIDE_TOPICS[0].id);
    setPhase('intro');
    setSpotIdx(0);
    setStepFeedback(null);
    setResetNonce((n) => n + 1);
  };

  const handleAuthSubmit = async (payload: {
    email: string;
    password: string;
    displayName?: string;
  }) => {
    try {
      setAuthLoading(true);
      setAuthError(null);
      const res = await window.fetch('/api/tutorial/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          progress,
          sandboxState,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success || !json?.token) {
        setAuthError(json?.error || 'No se pudo autenticar la cuenta tutorial.');
        return;
      }
      const nextAuth: TutorialAuthSession = {
        token: json.token,
        email: json.email,
        displayName: json.displayName || json.email,
      };
      saveStoredTutorialAuth(nextAuth);
      setTutorialAuth(nextAuth);
      if (json.progress) setProgress(json.progress);
      if (json.sandboxState) setSandboxState(json.sandboxState);
      setAuthModalOpen(false);
    } catch {
      setAuthError('Error de conexión al guardar progreso tutorial.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleExit = () => {
    if (isFromErp && onExitToErp) {
      onExitToErp();
    } else if (onBackToLanding) {
      onBackToLanding();
    } else {
      window.location.href = '/';
    }
  };

  const activeTopicForHud = useMemo(
    () => ({
      ...activeTopic,
      missionSteps: adaptiveSteps,
    }),
    [activeTopic, adaptiveSteps]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F4EE]">
      <TutorialHudOverlay
        topics={GUIDE_TOPICS}
        activeTopic={activeTopicForHud}
        activeSelector={activeSelector}
        progress={progress}
        phase={phase}
        spotIdx={spotIdx}
        activeStepIdx={activeStepIdx}
        resolvedMissionStep={resolvedMissionStep}
        resolvedSpot={resolvedSpot}
        stepFeedback={stepFeedback}
        unlockedBanner={unlockedBanner}
        showConfetti={showConfetti}
        isFromErp={isFromErp}
        isPublicDemo={isPublicDemo}
        authEmail={tutorialAuth?.email || null}
        onSelectTopic={handleSelectTopic}
        onChangePhase={(next) => {
          setStepFeedback(null);
          setPhase(next);
        }}
        onChangeSpotIdx={(idx) => {
          setStepFeedback(null);
          setSpotIdx(idx);
        }}
        onNavigateToTarget={(opts) => dispatchTutorialNavigation(opts)}
        onCompleteStepFallback={() => {
          if (resolvedMissionStep) {
            // Si el usuario usa "Ya lo hice" en un paso de navegación, nos aseguramos de llevarlo a esa pantalla
            if (
              !resolvedMissionStep.selector.includes('panel-') &&
              !resolvedMissionStep.selector.includes('form-') &&
              (resolvedMissionStep.requiredTab || resolvedMissionStep.storeSubTab)
            ) {
              dispatchTutorialNavigation({
                tab: resolvedMissionStep.requiredTab,
                subMenu: resolvedMissionStep.subMenu,
                storeSubTab: resolvedMissionStep.storeSubTab,
              });
            }
            completeActiveStep(resolvedMissionStep);
          }
        }}
        onNextChapter={() => {
          const nextIdx = GUIDE_TOPICS.findIndex((t) => t.id === activeTopic.id) + 1;
          if (nextIdx < GUIDE_TOPICS.length) {
            handleSelectTopic(GUIDE_TOPICS[nextIdx].id);
          } else {
            setPhase('intro');
          }
        }}
        onResetSandbox={handleResetSandbox}
        onOpenAuthModal={() => {
          setIsAfterChapterOneAuth(false);
          setAuthError(null);
          setAuthModalOpen(true);
        }}
        onLogoutTutorialAuth={() => {
          saveStoredTutorialAuth(null);
          setTutorialAuth(null);
        }}
        onExit={handleExit}
        onStartTrial={onStartTrial}
      />

      <TutorialSpotlightHalo
        activeSelector={activeSelector}
        xpBurst={xpBurst}
      />

      <TutorialAuthModal
        isOpen={authModalOpen}
        isAfterChapterOne={isAfterChapterOneAuth}
        loading={authLoading}
        errorMsg={authError}
        onSubmitAuth={handleAuthSubmit}
        onSkipForNow={() => {
          setAuthModalOpen(false);
          setAuthModalDismissed(true);
        }}
      />

      <div className="flex-1 min-h-0">
        {interceptorReady ? (
          <Suspense
            fallback={
              <div className="p-12 text-center font-mono text-xs uppercase text-[#6B6862]">
                Cargando entorno ERP real de la Tienda Tutorial...
              </div>
            }
          >
            <LazyClientDashboard
              key={resetNonce}
              clientId={TUTORIAL_CLIENT_ID}
              category={
                sandboxState.client?.category ||
                (vertical === 'general' ? 'comercio' : vertical)
              }
              isTutorialMode={true}
              tutorialSidebarPinned={shouldPinSidebar}
              tutorialInitialTab={activeTopic.defaultTab}
              onBack={handleExit}
            />
          </Suspense>
        ) : (
          <div className="p-12 text-center font-mono text-xs uppercase text-[#6B6862]">
            Inicializando tienda Tutorial aislada...
          </div>
        )}
      </div>
    </div>
  );
};
