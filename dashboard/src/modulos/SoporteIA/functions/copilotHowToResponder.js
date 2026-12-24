"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ALL_ERP_FLOW_PLAYBOOKS = void 0;
exports.searchFlowPlaybooks = searchFlowPlaybooks;
exports.tryResolveZeroTokenHowTo = tryResolveZeroTokenHowTo;
const erpFlowCatalogPart1_1 = require("../data/erpFlowCatalogPart1");
const erpFlowCatalogPart2_1 = require("../data/erpFlowCatalogPart2");
const copilotLocalSearch_1 = require("./copilotLocalSearch");
exports.ALL_ERP_FLOW_PLAYBOOKS = [
    ...erpFlowCatalogPart1_1.ERP_FLOWS_PART_1,
    ...erpFlowCatalogPart2_1.ERP_FLOWS_PART_2,
];
function fold(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}
const PROCEDURAL_PATTERNS = [
    /\bcomo\b/,
    /\bdonde\b/,
    /\bpara que sirve\b/,
    /\bque hace\b/,
    /\bque opciones\b/,
    /\bque es\b/,
    /\bque significa\b/,
    /\bque pasa si\b/,
    /\bque hago\b/,
    /\bcual es la diferencia\b/,
    /\bdiferencia entre\b/,
    /\bpaso a paso\b/,
    /\bexplicame\b/,
    /\bplan\b/,
    /\bcuanto cuesta\b/,
    /\bcuanto vale\b/,
    /\bse puede\b/,
    /\bpuedo\b/,
    /\bguia\b/,
    /\btutorial\b/,
    /\baprender\b/,
    /\bcuando usar\b/,
    /\bpor que\b/,
];
// Preguntas sobre un registro específico o el estado en vivo de ESTA tienda (deben ir a herramientas BD en backend)
const LIVE_DB_OR_MUTATION_SIGNALS = [
    /\bfv[-#\s]*\d+/,
    /\bnc[-#\s]*\d+/,
    /\b\d{4}-\d{2}-\d{2}\b/,
    /\b(la|esta) factura\b/,
    /\b(este|ese|el) cierre de ayer\b/,
    /\bayer\b/,
    /\bdividir factura\b/,
    /\bduplicad/,
    /\bcorregir el valor\b/,
    /\bcorregir el monto\b/,
    /\bcambiar el metodo de pago de\b/,
    /\bbase inicial de\b/,
    /\$\s*\d{4,}/,
    /\bmi plan actual\b/,
    /\bque plan tengo\b/,
    /\bque bancos tengo\b/,
    /\bcuentas tengo\b/,
    /\btengo activo\b/,
    /\btengo envio\b/,
    /\bcuantos turnos me quedan\b/,
    /\bpor que (no veo|no puedo ver|me sale error)\b/,
    /\b(error 500|falla|no carga|se quedo pegado)\b/,
];
function scorePlaybook(queryFolded, pb) {
    let score = 0;
    for (const phrase of pb.intentPhrases) {
        if (queryFolded.includes(fold(phrase))) {
            score += 6;
        }
    }
    const tokens = queryFolded.split(/\s+/).filter((t) => t.length >= 3);
    for (const kw of pb.keywords) {
        const k = fold(kw);
        if (k.includes(' ')) {
            if (queryFolded.includes(k))
                score += 4;
        }
        else if (tokens.some((t) => t === k || t.startsWith(k) || k.startsWith(t))) {
            score += 2;
        }
        else if (queryFolded.includes(k) && k.length >= 5) {
            score += 1;
        }
    }
    return score;
}
/**
 * Busca los flujos/playbooks reales más cercanos para mostrarlos en el buscador $0 del Copiloto.
 */
function searchFlowPlaybooks(rawQuery, limit = 3) {
    const q = fold(rawQuery);
    if (q.length < 2)
        return [];
    return exports.ALL_ERP_FLOW_PLAYBOOKS.map((pb) => ({ pb, score: scorePlaybook(q, pb) }))
        .filter((entry) => entry.score >= 2)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((entry) => entry.pb);
}
/**
 * Responde preguntas procedimentales, de reglas fiscales/contables, flujo operativo o planes
 * comerciales a $0 tokens IA antes de acudir a Gemini.
 */
function tryResolveZeroTokenHowTo(rawQuery, perms, storeCategory) {
    const q = fold(rawQuery);
    if (q.length < 4)
        return null;
    if (LIVE_DB_OR_MUTATION_SIGNALS.some((rx) => rx.test(q))) {
        return null;
    }
    const ranked = exports.ALL_ERP_FLOW_PLAYBOOKS.map((pb) => ({ pb, score: scorePlaybook(q, pb) })).sort((a, b) => b.score - a.score);
    const top = ranked[0];
    if (!top || top.score < 2)
        return null;
    const isProcedural = PROCEDURAL_PATTERNS.some((rx) => rx.test(q));
    const isStrongDirectHit = top.score >= 4 || q.split(/\s+/).length <= 5;
    if (!isProcedural && !isStrongDirectHit)
        return null;
    const pb = top.pb;
    const hasPerm = pb.permKey ? perms[pb.permKey] !== false : true;
    return {
        playbook: pb,
        reply: pb.buildReply(hasPerm),
        actionLinks: pb.buildActions(hasPerm),
        guideMatch: (0, copilotLocalSearch_1.getGuideForActiveTab)(pb.erpTab, storeCategory),
    };
}
