"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getGuideForActiveTab = getGuideForActiveTab;
exports.findLocalGuideMatches = findLocalGuideMatches;
const recorridoCatalog_1 = require("../../ModoRecorrido/data/recorridoCatalog");
function foldText(text) {
    return String(text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}
const TAB_TO_GUIDE_TOPIC_ID = {
    configuracion: 'primeros_pasos',
    dian_habilitacion: 'config_avanzada',
    nueva_sede: 'config_avanzada',
    facturacion: 'facturacion_pos',
    facturacion2: 'facturacion_pos',
    cotizaciones: 'facturacion_pos',
    arqueo_caja: 'arqueo_caja',
    registro_gastos: 'gastos_cuds',
    documentos_soporte: 'gastos_cuds',
    inventario: 'inventario_logistica',
    inventario_insumos: 'inventario_logistica',
    lab_jobs: 'inventario_logistica',
    domicilios: 'inventario_logistica',
    restaurante_mesas: 'inventario_logistica',
    restaurante_kds: 'inventario_logistica',
    restaurante_menu: 'inventario_logistica',
    clientes: 'crm_equipo',
    formulas: 'crm_equipo',
    agenda: 'crm_equipo',
    empleados: 'crm_equipo',
    usuarios: 'crm_equipo',
    trazabilidad: 'crm_equipo',
    marketing: 'crm_equipo',
    campanias: 'crm_equipo',
    metas_ventas: 'crm_equipo',
    cartera: 'finanzas_contabilidad',
    contabilidad: 'finanzas_contabilidad',
    planeacion_empresarial: 'finanzas_contabilidad',
    resumen: 'whatsapp_ia',
    soporte_ia: 'whatsapp_ia',
    cockpit: 'mostrador_360',
};
const INTENT_RULES = [
    {
        keywords: ['factura', 'vender', 'cobrar', 'lentes', 'nuevo cliente', 'cuotas', 'pos'],
        topicId: 'facturacion_pos',
        stepActionId: 'pos_new_btn',
        permKey: 'billing',
    },
    {
        keywords: ['cotizacion', 'cotizar', 'presupuesto'],
        topicId: 'facturacion_pos',
        stepActionId: 'pos_quote',
        permKey: 'billing',
    },
    {
        keywords: ['consignar', 'consignacion', 'banco', 'caja', 'arqueo', 'turno', 'base', 'cerrar caja'],
        topicId: 'arqueo_caja',
        permKey: 'cash',
    },
    {
        keywords: ['gasto', 'arriendo', 'egreso', 'documento soporte', 'cuds', 'cuenta de cobro'],
        topicId: 'gastos_cuds',
        permKey: 'expenses',
    },
    {
        keywords: ['inventario', 'producto', 'stock', 'proveedor', 'orden de compra', 'laboratorio', 'domicilio', 'mesa', 'cocina', 'kds', 'menu'],
        topicId: 'inventario_logistica',
        permKey: 'inventory',
    },
    {
        keywords: ['cartera', 'abono', 'deuda', 'contabilidad', 'puc', 'exogena', 'cierre', 'conciliacion', 'pasarela', 'prestamo', 'planeacion', 'cfo'],
        topicId: 'finanzas_contabilidad',
        permKey: 'accounting',
    },
    {
        keywords: ['regimen', 'iva', 'impoconsumo', 'categoria', 'empresa', 'cuenta bancaria', 'logo', 'tirilla'],
        topicId: 'primeros_pasos',
        permKey: 'settings',
    },
    {
        keywords: ['dian', 'factus', 'alegra', 'siigo', 'mfa', 'correo', 'gmail', 'impresora', 'plan', 'sede'],
        topicId: 'config_avanzada',
        permKey: 'settings',
    },
    {
        keywords: ['cliente', 'crm', 'cita', 'formula', 'empleado', 'nomina', 'usuario', 'rol', 'permiso'],
        topicId: 'crm_equipo',
        permKey: 'customers',
    },
    {
        keywords: ['mostrador 360', 'centro operativo', 'todo en uno', 'rapido'],
        topicId: 'mostrador_360',
    },
];
function topicToMatch(topic, stepIdx = 0) {
    return {
        topicId: topic.id,
        title: topic.title,
        shortTitle: topic.shortTitle,
        summary: topic.summary,
        startStepIdx: Math.max(0, Math.min(topic.missionSteps.length - 1, stepIdx)),
        steps: topic.missionSteps.map((s) => ({
            id: s.id,
            title: s.title,
            instruction: s.instruction,
            whatToDo: s.whatToDo,
            selector: s.selector,
            requiredTab: s.requiredTab,
            subMenu: s.subMenu,
            storeSubTab: s.storeSubTab,
        })),
        defaultTab: topic.defaultTab,
        defaultSubMenu: topic.defaultSubMenu,
    };
}
function getGuideForActiveTab(activeTab, storeCategory) {
    const vertical = (0, recorridoCatalog_1.getDefaultVertical)(storeCategory);
    const targetId = TAB_TO_GUIDE_TOPIC_ID[activeTab] || 'primeros_pasos';
    const topic = recorridoCatalog_1.GUIDE_TOPICS.find((t) => t.id === targetId) || recorridoCatalog_1.GUIDE_TOPICS[0];
    // Si estamos en restaurante e inventario_logistica, ajustamos pasos iniciales a menú/insumos/kds
    if (topic.id === 'inventario_logistica' && vertical === 'restaurante') {
        const restSteps = topic.missionSteps.map((s) => s.actionId === 'inv_nav'
            ? {
                ...s,
                title: 'Paso 1: Menú, Insumos y Mesas',
                instruction: 'Abre "Inventario de Insumos" o "Comandero & Mesas" dentro de "Gastronomía & Mesas" en el menú izquierdo.',
                selector: '[data-tour="nav-inventario-insumos"]',
                requiredTab: 'inventario_insumos',
                subMenu: 'gastronomia',
            }
            : s);
        return topicToMatch({ ...topic, missionSteps: restSteps }, 0);
    }
    return topicToMatch(topic, 0);
}
/**
 * Busca respuestas y guías interactivas locales a $0 tokens IA antes de acudir a Gemini.
 */
function findLocalGuideMatches(rawQuery, perms) {
    const q = foldText(rawQuery);
    if (q.length < 2)
        return [];
    const matchedIds = new Map();
    for (const rule of INTENT_RULES) {
        if (rule.permKey && perms[rule.permKey] === false)
            continue;
        let hits = 0;
        for (const kw of rule.keywords) {
            if (q.includes(foldText(kw)))
                hits += 2;
        }
        if (hits > 0) {
            const prev = matchedIds.get(rule.topicId);
            if (!prev || hits > prev.score) {
                matchedIds.set(rule.topicId, { score: hits, stepActionId: rule.stepActionId });
            }
        }
    }
    const tokens = q.split(/\s+/).filter((t) => t.length >= 3);
    for (const topic of recorridoCatalog_1.GUIDE_TOPICS) {
        const blob = foldText(`${topic.title} ${topic.shortTitle} ${topic.summary} ${topic.missionSteps.map((s) => `${s.title} ${s.whatToDo}`).join(' ')}`);
        const tokenHits = tokens.filter((t) => blob.includes(t)).length;
        if (tokenHits > 0) {
            const cur = matchedIds.get(topic.id);
            const nextScore = (cur?.score || 0) + tokenHits;
            matchedIds.set(topic.id, { score: nextScore, stepActionId: cur?.stepActionId });
        }
    }
    const ordered = Array.from(matchedIds.entries())
        .sort((a, b) => b[1].score - a[1].score)
        .slice(0, 3);
    const out = [];
    for (const [topicId, meta] of ordered) {
        const topic = recorridoCatalog_1.GUIDE_TOPICS.find((t) => t.id === topicId);
        if (!topic)
            continue;
        let startIdx = 0;
        if (meta.stepActionId) {
            const found = topic.missionSteps.findIndex((s) => s.actionId === meta.stepActionId);
            if (found >= 0)
                startIdx = found;
        }
        out.push(topicToMatch(topic, startIdx));
    }
    return out;
}
