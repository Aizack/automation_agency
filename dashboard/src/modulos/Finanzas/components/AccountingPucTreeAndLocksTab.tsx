import React, { useEffect, useMemo, useState } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import { getClientTimeZone } from '../../../utils/dateTime';

interface AccountingPucTreeAndLocksTabProps {
  clientId: string;
  month?: number;
  year?: number;
}

const getLocalDateStr = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: getClientTimeZone() }).format(new Date());

const ACCOUNT_USE_OPTIONS = [
  { value: 'ninguno', label: 'Ninguno / General' },
  { value: 'bancos_efectivo', label: 'Efectivo / Caja / Pasarela' },
  { value: 'bancos', label: 'Bancos' },
  { value: 'bancos_credito', label: 'Obligaciones Financieras' },
  { value: 'cxc', label: 'Cuentas por Cobrar (CxC)' },
  { value: 'cxp', label: 'Cuentas por Pagar (CxP)' },
  { value: 'inventario', label: 'Inventario / Costo' },
  { value: 'propiedad_planta_equipo', label: 'Propiedad, Planta y Equipo' },
  { value: 'impuestos', label: 'Impuestos y Retenciones' },
  { value: 'nomina', label: 'Nómina y Aportes' },
  { value: 'ingresos', label: 'Ingresos Operacionales' },
  { value: 'gastos_operativos', label: 'Gastos Operativos' },
];

const TAX_CATEGORY_OPTIONS = [
  { value: 'no_aplica', label: 'No aplica' },
  { value: 'iva_descontable', label: 'IVA Descontable' },
  { value: 'iva_generado', label: 'IVA Generado' },
  { value: 'inc', label: 'Impoconsumo (INC)' },
  { value: 'retefuente', label: 'Retención en la Fuente' },
  { value: 'reteica', label: 'ReteICA' },
  { value: 'reteiva', label: 'ReteIVA' },
  { value: 'exento', label: 'Exento' },
  { value: 'no_deducible', label: 'No Deducible' },
];

const ACCOUNT_USE_BADGE: Record<string, string> = {
  bancos_efectivo: 'Efectivo',
  bancos: 'Bancos',
  bancos_credito: 'Crédito',
  cxc: 'CxC',
  cxp: 'CxP',
  inventario: 'Inventario',
  propiedad_planta_equipo: 'PPE/Activo',
  impuestos: 'Impuestos',
  nomina: 'Nómina',
  ingresos: 'Ingresos',
  gastos_operativos: 'Gastos',
  ninguno: '—',
};

interface VoucherLine {
  puc_code: string;
  debit: string;
  credit: string;
  third_party_doc_number: string;
  third_party_name: string;
  line_notes: string;
}

export const AccountingPucTreeAndLocksTab: React.FC<AccountingPucTreeAndLocksTabProps> = ({ clientId, month, year }) => {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [locks, setLocks] = useState<any[]>([]);
  const [classFilter, setClassFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [isChildSharedNit, setIsChildSharedNit] = useState(false);
  const [periodMode, setPeriodMode] = useState<'month' | 'all'>('month');
  const [expandedCodes, setExpandedCodes] = useState<Set<string>>(() => new Set());
  const [showInactive, setShowInactive] = useState(true);
  const [lockPreview, setLockPreview] = useState<any | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Nueva cuenta PUC
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newNature, setNewNature] = useState<'debito' | 'credito'>('debito');
  const [newParentCode, setNewParentCode] = useState('');
  const [newAccountUse, setNewAccountUse] = useState('ninguno');
  const [newDeductiblePct, setNewDeductiblePct] = useState('100');
  const [newRequiresThirdParty, setNewRequiresThirdParty] = useState(true);
  const [newExogenaFormat, setNewExogenaFormat] = useState('');
  const [newExogenaConcept, setNewExogenaConcept] = useState('');
  const [showAdvancedCreate, setShowAdvancedCreate] = useState(false);

  // Modal Editar Cuenta PUC
  const [editingAccount, setEditingAccount] = useState<any | null>(null);
  const [editName, setEditName] = useState('');
  const [editUse, setEditUse] = useState('ninguno');
  const [editNiifRef, setEditNiifRef] = useState('');
  const [editTaxCat, setEditTaxCat] = useState('no_aplica');
  const [editDedPct, setEditDedPct] = useState('100');
  const [editRequiresThird, setEditRequiresThird] = useState(true);
  const [editExogFormat, setEditExogFormat] = useState('');
  const [editExogConcept, setEditExogConcept] = useState('');
  const [editAllowsEntries, setEditAllowsEntries] = useState(true);
  const [editIsReconcilable, setEditIsReconcilable] = useState(false);
  const [editRequiresCostCenter, setEditRequiresCostCenter] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Comprobante contable manual
  const [showVoucherModal, setShowVoucherModal] = useState(false);
  const [vDate, setVDate] = useState(() => getLocalDateStr());
  const [vDesc, setVDesc] = useState('');
  const [vLines, setVLines] = useState<VoucherLine[]>([
    { puc_code: '519595', debit: '', credit: '', third_party_doc_number: '', third_party_name: '', line_notes: '' },
    { puc_code: '110505', debit: '', credit: '', third_party_doc_number: '', third_party_name: '', line_notes: '' },
  ]);

  // Cierre período (hora local tenant Colombia, sin UTC)
  const selectedPeriodYm =
    year && month ? `${year}-${String(month).padStart(2, '0')}` : getLocalDateStr().slice(0, 7);
  const [lockPeriod, setLockPeriod] = useState(() => selectedPeriodYm);

  useEffect(() => {
    if (year && month) {
      setLockPeriod(`${year}-${String(month).padStart(2, '0')}`);
    }
  }, [year, month]);

  const formatCOP = (val: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(val || 0);

  const loadLockPreview = async (periodToLoad: string) => {
    try {
      setLoadingPreview(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/period-locks/preview?period=${encodeURIComponent(periodToLoad)}`);
      const json = await res.json();
      if (json.success) setLockPreview(json);
    } catch {
      setLockPreview(null);
    } finally {
      setLoadingPreview(false);
    }
  };

  const loadAll = async () => {
    try {
      setLoading(true);
      const periodQuery = periodMode === 'month' ? `&period=${encodeURIComponent(selectedPeriodYm)}` : '';
      const [accRes, lockRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/accounting/accounts?include_inactive=true${periodQuery}`),
        fetch(`/api/clients/${clientId}/accounting/period-locks`),
      ]);
      const accJson = await accRes.json();
      const lockJson = await lockRes.json();
      if (accJson.success) {
        setAccounts(accJson.accounts || []);
        setIsChildSharedNit(Boolean(accJson.isChildSharedNit));
      }
      if (lockJson.success) setLocks(lockJson.locks || []);
    } finally {
      setLoading(false);
    }
  };

  const handleSyncBackfill = async () => {
    try {
      setSyncing(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/backfill`, { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        const posted = Number(json.posted || 0);
        const skipped = Number(json.skippedLocked || 0);
        const errs: string[] = Array.isArray(json.errors) ? json.errors : [];
        const errBlock = errs.length > 0 ? `\n\n⚠️ Errores detectados (${errs.length}):\n• ${errs.join('\n• ')}` : '';
        alert(
          `Sincronización NIIF completada: ${posted} asiento(s) contabilizado(s)${skipped > 0 ? `, ${skipped} omitido(s) por período cerrado` : ''}.${errBlock}`
        );
        await Promise.all([loadAll(), loadLockPreview(lockPeriod)]);
      } else {
        alert(json.error || 'No se pudo sincronizar movimientos NIIF.');
      }
    } catch {
      alert('Error de conexión sincronizando movimientos NIIF.');
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [clientId, periodMode, selectedPeriodYm]);

  useEffect(() => {
    loadLockPreview(lockPeriod);
  }, [clientId, lockPeriod]);

  const visibleBaseAccounts = useMemo(
    () => (showInactive ? accounts : accounts.filter((a) => a.is_active !== false)),
    [accounts, showInactive]
  );

  // Mapa padre -> hijos + rollup bottom-up por naturaleza
  const treeData = useMemo(() => {
    const byCode = new Map<string, any>();
    visibleBaseAccounts.forEach((acc) => byCode.set(String(acc.puc_code), acc));

    const childrenByParent = new Map<string, any[]>();
    const roots: any[] = [];

    const sortFn = (a: any, b: any) => {
      const clsDiff = Number(a.account_class || 0) - Number(b.account_class || 0);
      if (clsDiff !== 0) return clsDiff;
      return String(a.puc_code).localeCompare(String(b.puc_code));
    };

    const sortedAll = [...visibleBaseAccounts].sort(sortFn);

    const resolveParent = (acc: any): string | null => {
      const explicit = acc.parent_code ? String(acc.parent_code).trim() : '';
      if (explicit && explicit !== acc.puc_code && byCode.has(explicit)) return explicit;
      const code = String(acc.puc_code || '');
      for (let len = code.length - 1; len >= 1; len--) {
        const candidate = code.slice(0, len);
        if (byCode.has(candidate)) return candidate;
      }
      return null;
    };

    const resolvedParentMap = new Map<string, string | null>();
    sortedAll.forEach((acc) => {
      const parent = resolveParent(acc);
      resolvedParentMap.set(String(acc.puc_code), parent);
      if (!parent) {
        roots.push(acc);
      } else {
        const arr = childrenByParent.get(parent) || [];
        arr.push(acc);
        childrenByParent.set(parent, arr);
      }
    });

    roots.sort(sortFn);
    childrenByParent.forEach((arr) => arr.sort(sortFn));

    // Rollup neto (debit - credit) bottom-up + firma según nature de cada nodo
    const rawDiffMap = new Map<string, number>();
    const computeRawRollup = (code: string, visited: Set<string>): number => {
      if (rawDiffMap.has(code)) return rawDiffMap.get(code)!;
      if (visited.has(code)) return 0;
      visited.add(code);
      const node = byCode.get(code);
      let sum = Number(node?.movement_balance || 0);
      const kids = childrenByParent.get(code) || [];
      for (const kid of kids) {
        sum += computeRawRollup(String(kid.puc_code), visited);
      }
      rawDiffMap.set(code, sum);
      return sum;
    };

    sortedAll.forEach((acc) => computeRawRollup(String(acc.puc_code), new Set()));

    const getSignedRollupBalance = (acc: any): number => {
      const raw = rawDiffMap.get(String(acc.puc_code)) || 0;
      const signed = acc.nature === 'credito' ? -raw : raw;
      return Math.round(signed * 100) / 100;
    };

    // Todos los nodos que tienen hijos (para Expandir Todo)
    const allParentCodes: string[] = [];
    childrenByParent.forEach((kids, parentCode) => {
      if (kids.length > 0) allParentCodes.push(parentCode);
    });

    return { byCode, childrenByParent, roots, resolvedParentMap, getSignedRollupBalance, allParentCodes };
  }, [visibleBaseAccounts]);

  // Filtro por búsqueda + auto-expansión de coincidencias
  const searchState = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return { active: false, visibleSet: null as Set<string> | null, autoExpand: new Set<string>() };

    const matching = new Set<string>();
    const autoExpand = new Set<string>();

    visibleBaseAccounts.forEach((acc) => {
      const code = String(acc.puc_code || '');
      const name = String(acc.name || '').toLowerCase();
      const niif = String(acc.niif_reference || '').toLowerCase();
      if (code.toLowerCase().includes(q) || name.includes(q) || niif.includes(q)) {
        matching.add(code);
      }
    });

    const visibleSet = new Set<string>();
    const addAncestors = (code: string) => {
      let cur: string | null | undefined = code;
      const guard = new Set<string>();
      while (cur && !guard.has(cur)) {
        guard.add(cur);
        visibleSet.add(cur);
        const parent = treeData.resolvedParentMap.get(cur);
        if (parent) autoExpand.add(parent);
        cur = parent;
      }
    };
    const addDescendants = (code: string) => {
      const kids = treeData.childrenByParent.get(code) || [];
      if (kids.length > 0) autoExpand.add(code);
      for (const k of kids) {
        const kCode = String(k.puc_code);
        visibleSet.add(kCode);
        addDescendants(kCode);
      }
    };

    matching.forEach((code) => {
      addAncestors(code);
      addDescendants(code);
    });

    return { active: true, visibleSet, autoExpand };
  }, [search, visibleBaseAccounts, treeData]);

  // Lista plana ordenada de filas actualmente visibles en el árbol
  const visibleRows = useMemo(() => {
    const rows: Array<{ acc: any; depth: number; hasChildren: boolean; isExpanded: boolean }> = [];
    const activeExpanded = searchState.active ? searchState.autoExpand : expandedCodes;

    const visit = (nodes: any[], depth: number) => {
      for (const acc of nodes) {
        const code = String(acc.puc_code);
        if (classFilter !== 'all' && String(acc.account_class) !== classFilter) continue;
        if (searchState.active && searchState.visibleSet && !searchState.visibleSet.has(code)) continue;

        const allKids = treeData.childrenByParent.get(code) || [];
        const visibleKids = searchState.active && searchState.visibleSet
          ? allKids.filter((k) => searchState.visibleSet!.has(String(k.puc_code)))
          : allKids;

        const hasChildren = visibleKids.length > 0;
        const isExpanded = hasChildren && activeExpanded.has(code);
        rows.push({ acc, depth, hasChildren, isExpanded });
        if (isExpanded) {
          visit(visibleKids, depth + 1);
        }
      }
    };

    visit(treeData.roots, 0);
    return rows;
  }, [treeData, expandedCodes, searchState, classFilter]);

  const toggleExpand = (code: string) => {
    setExpandedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const allExpanded =
    treeData.allParentCodes.length > 0 && treeData.allParentCodes.every((c) => expandedCodes.has(c));

  const handleExpandCollapseAll = () => {
    if (allExpanded) {
      setExpandedCodes(new Set());
    } else {
      setExpandedCodes(new Set(treeData.allParentCodes));
    }
  };

  const handleSelectClassFilter = (id: string) => {
    setClassFilter(id);
    if (id !== 'all') {
      // Al entrar a una clase específica (ej: 1 Activo), mostrar su primer nivel abierto para explorar rápido
      setExpandedCodes((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
    }
  };

  const inferredParentPreview = useMemo(() => {
    const clean = newCode.trim();
    if (newParentCode.trim()) return newParentCode.trim();
    if (clean.length <= 1) return null;
    for (let len = clean.length - 1; len >= 1; len--) {
      const cand = clean.slice(0, len);
      if (treeData.byCode.has(cand)) return cand;
    }
    return null;
  }, [newCode, newParentCode, treeData.byCode]);

  const imputableAccounts = useMemo(
    () => accounts.filter((a) => a.allows_entries && a.is_active !== false),
    [accounts]
  );

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/clients/${clientId}/accounting/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        puc_code: newCode.trim(),
        name: newName.trim(),
        nature: newNature,
        parent_code: newParentCode.trim() || undefined,
        account_use: newAccountUse,
        deductible_pct: newDeductiblePct === '' ? undefined : Number(newDeductiblePct),
        requires_third_party: newRequiresThirdParty,
        dian_exogena_format: newExogenaFormat.trim() || undefined,
        dian_exogena_concept: newExogenaConcept.trim() || undefined,
        allows_entries: true,
      }),
    });
    const json = await res.json();
    if (json.success) {
      const createdCode = newCode.trim();
      setNewCode('');
      setNewName('');
      setNewParentCode('');
      setNewExogenaFormat('');
      setNewExogenaConcept('');
      await loadAll();
      // Auto-expandir rama padre para ver la cuenta recién creada
      if (inferredParentPreview) {
        setExpandedCodes((prev) => {
          const next = new Set(prev);
          for (let len = 1; len < createdCode.length; len++) {
            next.add(createdCode.slice(0, len));
          }
          next.add(inferredParentPreview);
          return next;
        });
      }
    } else {
      alert(json.error || 'No se pudo crear la subcuenta NIIF.');
    }
  };

  const openEditModal = (acc: any) => {
    setEditingAccount(acc);
    setEditName(acc.name || '');
    setEditUse(acc.account_use || 'ninguno');
    setEditNiifRef(acc.niif_reference || '');
    setEditTaxCat(acc.tax_category || 'no_aplica');
    setEditDedPct(String(acc.deductible_pct ?? 100));
    setEditRequiresThird(acc.requires_third_party !== false);
    setEditExogFormat(acc.dian_exogena_format || '');
    setEditExogConcept(acc.dian_exogena_concept || '');
    setEditAllowsEntries(Boolean(acc.allows_entries));
    setEditIsReconcilable(Boolean(acc.is_reconcilable));
    setEditRequiresCostCenter(Boolean(acc.requires_cost_center));
    setEditIsActive(acc.is_active !== false);
  };

  const handleSaveEditAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    try {
      setSavingEdit(true);
      const res = await fetch(`/api/clients/${clientId}/accounting/accounts/${editingAccount.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          account_use: editUse,
          niif_reference: editNiifRef.trim(),
          tax_category: editTaxCat,
          deductible_pct: editDedPct === '' ? 100 : Number(editDedPct),
          requires_third_party: editRequiresThird,
          dian_exogena_format: editExogFormat.trim(),
          dian_exogena_concept: editExogConcept.trim(),
          allows_entries: editAllowsEntries,
          is_reconcilable: editIsReconcilable,
          requires_cost_center: editRequiresCostCenter,
          is_active: editIsActive,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setEditingAccount(null);
        loadAll();
      } else {
        alert(json.error || 'No se pudo actualizar la cuenta NIIF.');
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (acc: any) => {
    const nextState = acc.is_active === false;
    if (!nextState && !confirm(`¿Inactivar la cuenta ${acc.puc_code} - ${acc.name}?`)) return;
    const res = await fetch(`/api/clients/${clientId}/accounting/accounts/${acc.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: nextState }),
    });
    const json = await res.json();
    if (json.success) loadAll();
    else alert(json.error || 'No se pudo cambiar el estado de la cuenta.');
  };

  const handleToggleLock = async (ym: string, action: 'lock' | 'reopen') => {
    const res = await fetch(`/api/clients/${clientId}/accounting/period-locks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ period_month_year: ym, action }),
    });
    const json = await res.json();
    if (json.success) loadAll();
    else alert(json.error || 'No se pudo actualizar cierre.');
  };

  const sumDeb = vLines.reduce((s, l) => s + (parseFloat(l.debit) || 0), 0);
  const sumCred = vLines.reduce((s, l) => s + (parseFloat(l.credit) || 0), 0);

  const handleSubmitVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/clients/${clientId}/accounting/entries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entry_date: vDate,
        description: vDesc,
        lines: vLines.map((l) => ({
          puc_code: l.puc_code.trim(),
          debit: parseFloat(l.debit) || 0,
          credit: parseFloat(l.credit) || 0,
          third_party_doc_number: l.third_party_doc_number.trim() || undefined,
          third_party_name: l.third_party_name.trim() || undefined,
          line_notes: l.line_notes.trim() || undefined,
        })),
      }),
    });
    const json = await res.json();
    if (json.success) {
      alert(`Comprobante ${json.entry?.entry_number || ''} contabilizado.`);
      setShowVoucherModal(false);
      setVDesc('');
      loadAll();
    } else {
      alert(json.error || 'Error guardando comprobante manual.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Cierres Mensuales + Botón Comprobante Manual */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
          <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2">
            <h3 className="font-serif font-bold text-base">Cierre de Períodos Contables</h3>
            <div className="flex gap-1.5">
              <input type="month" value={lockPeriod} onChange={(e) => setLockPeriod(e.target.value)} className="border border-[#E2DFD7] px-2 py-1 text-xs font-mono" />
              <button
                type="button"
                onClick={() => handleToggleLock(lockPeriod, 'lock')}
                className="px-3 py-1 bg-[#D9381E] text-white text-xs font-mono font-bold uppercase cursor-pointer"
              >
                Cerrar Mes
              </button>
            </div>
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs font-mono">
            {locks.length === 0 ? (
              <p className="text-[#76746E] italic">Todos los períodos están abiertos actualmente.</p>
            ) : (
              locks.map((l) => (
                <div key={l.id} className="flex justify-between items-center bg-[#FAF8F5] px-3 py-2 border border-[#E2DFD7]">
                  <div>
                    <strong>{l.period_month_year}</strong> • {l.is_locked ? '🔒 Cerrado' : '🔓 Abierto'} ({l.locked_by})
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleLock(l.period_month_year, l.is_locked ? 'reopen' : 'lock')}
                    className="text-[11px] underline cursor-pointer bg-transparent border-0"
                  >
                    {l.is_locked ? 'Reabrir' : 'Cerrar'}
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Previsualización y Conciliación Real del Período a Cerrar */}
          <div className="border-t border-[#E2DFD7] pt-3 space-y-2 text-[11px] font-mono">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase text-[#161616]">Conciliación previa ({lockPeriod})</span>
              {lockPreview && (lockPreview.totalPendingCount > 0 || lockPreview.draftPayrollCount > 0) && (
                <button
                  type="button"
                  onClick={handleSyncBackfill}
                  disabled={syncing}
                  className="px-2.5 py-1 bg-[#161616] text-white text-[10px] font-bold uppercase cursor-pointer border-0 disabled:opacity-50"
                >
                  {syncing ? 'Sincronizando...' : '⟳ Sincronizar pendientes del mes'}
                </button>
              )}
            </div>
            {loadingPreview ? (
              <p className="text-[#76746E]">Calculando resumen del período...</p>
            ) : lockPreview ? (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-2">
                    <div className="text-[9px] text-[#76746E] uppercase">Ingresos (Cl. 4)</div>
                    <div className="font-bold text-emerald-700">{formatCOP(lockPreview.totals?.income || 0)}</div>
                  </div>
                  <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-2">
                    <div className="text-[9px] text-[#76746E] uppercase">Costos/Gastos (5-7)</div>
                    <div className="font-bold text-[#D9381E]">{formatCOP(lockPreview.totals?.costsAndExpenses || 0)}</div>
                  </div>
                  <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-2">
                    <div className="text-[9px] text-[#76746E] uppercase">Resultado Mes</div>
                    <div className={`font-bold ${(lockPreview.totals?.netResult || 0) >= 0 ? 'text-emerald-700' : 'text-[#D9381E]'}`}>
                      {formatCOP(lockPreview.totals?.netResult || 0)}
                    </div>
                  </div>
                </div>
                {(lockPreview.totalPendingCount > 0 || lockPreview.draftPayrollCount > 0) && (
                  <div className="p-2 bg-amber-50 border border-amber-300 text-amber-900">
                    ⚠️ Atención antes de cerrar:
                    {lockPreview.totalPendingCount > 0 && ` ${lockPreview.totalPendingCount} movimiento(s) sin asiento contable.`}
                    {lockPreview.draftPayrollCount > 0 && ` ${lockPreview.draftPayrollCount} nómina(s) electrónica(s) en borrador (draft).`}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div className="p-1.5 bg-[#FAF8F5] border border-[#EFECE6]">
                    FV: <strong>{lockPreview.modules?.invoices?.postedCount || 0}</strong> ok / <strong className={lockPreview.modules?.invoices?.pendingCount ? 'text-[#D9381E]' : ''}>{lockPreview.modules?.invoices?.pendingCount || 0}</strong> pend.
                  </div>
                  <div className="p-1.5 bg-[#FAF8F5] border border-[#EFECE6]">
                    Gastos: <strong>{lockPreview.modules?.expenses?.postedCount || 0}</strong> ok / <strong className={lockPreview.modules?.expenses?.pendingCount ? 'text-[#D9381E]' : ''}>{lockPreview.modules?.expenses?.pendingCount || 0}</strong> pend.
                  </div>
                  <div className="p-1.5 bg-[#FAF8F5] border border-[#EFECE6]">
                    Traslados: <strong>{lockPreview.modules?.treasuryTransfers?.postedCount || 0}</strong> ok / <strong className={lockPreview.modules?.treasuryTransfers?.pendingCount ? 'text-[#D9381E]' : ''}>{lockPreview.modules?.treasuryTransfers?.pendingCount || 0}</strong> pend.
                  </div>
                  <div className="p-1.5 bg-[#FAF8F5] border border-[#EFECE6]">
                    Nómina: <strong>{lockPreview.modules?.payroll?.postedCount || 0}</strong> ok / <strong>{lockPreview.modules?.payroll?.draftCount || 0}</strong> draft
                  </div>
                  <div className="p-1.5 bg-[#FAF8F5] border border-[#EFECE6]">
                    Doc. Soporte: <strong>{lockPreview.modules?.supportDocuments?.postedCount || 0}</strong> ok / <strong className={lockPreview.modules?.supportDocuments?.pendingCount ? 'text-[#D9381E]' : ''}>{lockPreview.modules?.supportDocuments?.pendingCount || 0}</strong> pend.
                  </div>
                  <div className="p-1.5 bg-[#FAF8F5] border border-[#EFECE6]">
                    OC/Lab: <strong>{(lockPreview.modules?.purchaseOrders?.postedCount || 0) + (lockPreview.modules?.labJobs?.postedCount || 0)}</strong> ok / <strong>{(lockPreview.modules?.purchaseOrders?.pendingCount || 0) + (lockPreview.modules?.labJobs?.pendingCount || 0)}</strong> pend.
                  </div>
                </div>
                {lockPreview.modules?.expenses?.breakdown && (
                  <div className="text-[10px] text-[#6B6862] bg-[#FAF8F5] border border-[#EFECE6] p-2">
                    <strong>Desglose Gastos del mes:</strong> Arriendos (5120): {formatCOP(lockPreview.modules.expenses.breakdown.arriendos_5120)} · Servicios (5135): {formatCOP(lockPreview.modules.expenses.breakdown.servicios_5135)} · Honorarios (5110): {formatCOP(lockPreview.modules.expenses.breakdown.honorarios_5110)} · Nómina Gastos (5105): {formatCOP(lockPreview.modules.expenses.breakdown.nomina_5105)} · Otros: {formatCOP(lockPreview.modules.expenses.breakdown.otros)}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>

        <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
          <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2">
            <h3 className="font-serif font-bold text-base">Crear Auxiliar NIIF &amp; Comprobante Manual</h3>
            <button
              type="button"
              onClick={() => setShowVoucherModal(true)}
              className="px-3 py-1.5 bg-[#161616] text-white text-xs font-mono font-bold uppercase cursor-pointer"
            >
              + Comprobante Manual
            </button>
          </div>
          <form onSubmit={handleCreateAccount} className="space-y-2 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                placeholder="Cód. NIIF (ej 51950501)"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                className="border border-[#E2DFD7] p-2 font-mono"
                required
              />
              <input
                type="text"
                placeholder="Nombre subcuenta"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="sm:col-span-2 border border-[#E2DFD7] p-2"
                required
              />
              <div className="flex gap-1">
                <select value={newNature} onChange={(e) => setNewNature(e.target.value as any)} className="border border-[#E2DFD7] p-2 font-mono flex-1">
                  <option value="debito">DB</option>
                  <option value="credito">CR</option>
                </select>
                <button type="submit" className="px-3 bg-[#D9381E] text-white font-mono font-bold cursor-pointer">+</button>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[#76746E]">
              <span>
                Padre: <strong className="text-[#161616]">{inferredParentPreview || 'Raíz / Automático'}</strong>
              </span>
              <button
                type="button"
                onClick={() => setShowAdvancedCreate((p) => !p)}
                className="underline cursor-pointer bg-transparent border-0 text-[#161616]"
              >
                {showAdvancedCreate ? 'Ocultar parámetros fiscales' : 'Parámetros fiscales / Padre'}
              </button>
            </div>
            {showAdvancedCreate && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 bg-[#FAF8F5] p-2.5 border border-[#E2DFD7]">
                <input
                  type="text"
                  placeholder="Padre (opcional)"
                  value={newParentCode}
                  onChange={(e) => setNewParentCode(e.target.value)}
                  className="bg-white border border-[#E2DFD7] p-1.5 font-mono text-[11px]"
                />
                <select
                  value={newAccountUse}
                  onChange={(e) => setNewAccountUse(e.target.value)}
                  className="bg-white border border-[#E2DFD7] p-1.5 font-mono text-[11px]"
                >
                  {ACCOUNT_USE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  min={0}
                  max={100}
                  placeholder="% Ded."
                  value={newDeductiblePct}
                  onChange={(e) => setNewDeductiblePct(e.target.value)}
                  className="bg-white border border-[#E2DFD7] p-1.5 font-mono text-[11px]"
                />
                <input
                  type="text"
                  placeholder="F. Exógena (ej 1001)"
                  value={newExogenaFormat}
                  onChange={(e) => setNewExogenaFormat(e.target.value)}
                  className="bg-white border border-[#E2DFD7] p-1.5 font-mono text-[11px]"
                />
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Conc."
                    value={newExogenaConcept}
                    onChange={(e) => setNewExogenaConcept(e.target.value)}
                    className="bg-white border border-[#E2DFD7] p-1.5 font-mono text-[11px] w-16"
                  />
                  <label className="flex items-center gap-1 text-[10px] font-mono cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newRequiresThirdParty}
                      onChange={(e) => setNewRequiresThirdParty(e.target.checked)}
                    />
                    3ro
                  </label>
                </div>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Árbol Jerárquico PUC / NIIF */}
      <div className="bg-white border border-[#E2DFD7] p-5 space-y-3">
        <div className="flex flex-wrap gap-2 justify-between items-center border-b border-[#E2DFD7] pb-3">
          <div className="flex flex-wrap gap-1.5 items-center">
            {[
              { id: 'all', label: `Todas (${visibleBaseAccounts.length})` },
              { id: '1', label: '1 Activo' },
              { id: '2', label: '2 Pasivo' },
              { id: '3', label: '3 Patrimonio' },
              { id: '4', label: '4 Ingresos' },
              { id: '5', label: '5 Gastos' },
              { id: '6', label: '6 Costos' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectClassFilter(t.id)}
                className={`px-2.5 py-1 text-xs font-mono font-bold cursor-pointer border ${
                  classFilter === t.id ? 'bg-[#161616] text-white border-[#161616]' : 'bg-[#FAF8F5] text-[#6B6862] border-[#E2DFD7]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex border border-[#E2DFD7] bg-[#FAF8F5] text-[11px] font-mono">
              <button
                type="button"
                onClick={() => setPeriodMode('month')}
                className={`px-2.5 py-1.5 font-bold cursor-pointer border-0 ${periodMode === 'month' ? 'bg-[#161616] text-white' : 'bg-transparent text-[#6B6862]'}`}
              >
                Mes ({selectedPeriodYm})
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode('all')}
                className={`px-2.5 py-1.5 font-bold cursor-pointer border-0 ${periodMode === 'all' ? 'bg-[#161616] text-white' : 'bg-transparent text-[#6B6862]'}`}
              >
                Acumulado Histórico
              </button>
            </div>
            <button
              type="button"
              onClick={handleSyncBackfill}
              disabled={syncing}
              className="px-2.5 py-1.5 text-[11px] font-mono font-bold bg-emerald-700 hover:bg-emerald-800 text-white border-0 cursor-pointer disabled:opacity-50"
            >
              {syncing ? 'Sincronizando...' : '⟳ Sincronizar Movimientos NIIF'}
            </button>
            <button
              type="button"
              onClick={handleExpandCollapseAll}
              disabled={searchState.active}
              className="px-2.5 py-1.5 text-[11px] font-mono font-bold bg-[#FAF8F5] border border-[#E2DFD7] hover:border-[#161616] cursor-pointer disabled:opacity-50"
            >
              {allExpanded ? 'Colapsar todo' : 'Expandir todo'}
            </button>
            <label className="flex items-center gap-1 text-[11px] font-mono text-[#6B6862] cursor-pointer">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Inactivas
            </label>
            <input
              type="text"
              placeholder="Buscar código, nombre o NIIF..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="border border-[#E2DFD7] px-3 py-1.5 text-xs font-mono w-60"
            />
          </div>
        </div>

        {isChildSharedNit && (
          <div className="p-2.5 bg-blue-50 border border-blue-200 text-blue-900 text-[11px] font-mono">
            ℹ️ <strong>Multi-sede con NIT compartido (Cuenta NIIF 5105):</strong> La nómina electrónica consolidada del NIT se causa automáticamente en la sede matriz.
          </div>
        )}

        {loading ? (
          <p className="text-xs font-mono text-[#76746E] py-8 text-center">Cargando catálogo NIIF Colombia...</p>
        ) : visibleRows.length === 0 ? (
          <p className="text-xs font-mono text-[#76746E] py-8 text-center">No hay cuentas NIIF que coincidan con el filtro.</p>
        ) : (
          <div className="max-h-[520px] overflow-y-auto overflow-x-auto">
            <table className="w-full text-left text-xs font-mono border-collapse">
              <thead>
                <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[10px] uppercase text-[#76746E] sticky top-0 z-10">
                  <th className="p-2">Código NIIF</th>
                  <th className="p-2">Cuenta / NIIF</th>
                  <th className="p-2">Nat.</th>
                  <th className="p-2">Uso de cuenta</th>
                  <th className="p-2 text-center">3ro</th>
                  <th className="p-2">Exógena</th>
                  <th className="p-2 text-right">Ded.%</th>
                  <th className="p-2 text-right">Saldo Mov.</th>
                  <th className="p-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {visibleRows.map(({ acc, depth, hasChildren, isExpanded }) => {
                  const code = String(acc.puc_code);
                  const pad = depth * 18;
                  const rollupBalance = treeData.getSignedRollupBalance(acc);
                  const isParent = !acc.allows_entries || hasChildren;
                  const inactive = acc.is_active === false;
                  const useLabel = ACCOUNT_USE_BADGE[acc.account_use || 'ninguno'] || acc.account_use || '—';

                  return (
                    <tr
                      key={acc.id || code}
                      className={`${
                        isParent ? 'bg-[#FAF8F5]/80 font-bold' : 'hover:bg-[#FAF8F5]'
                      } ${inactive ? 'opacity-55' : ''}`}
                    >
                      <td className="p-2 whitespace-nowrap" style={{ paddingLeft: `${8 + pad}px` }}>
                        <div className="inline-flex items-center gap-1.5">
                          {hasChildren ? (
                            <button
                              type="button"
                              onClick={() => toggleExpand(code)}
                              aria-label={isExpanded ? `Colapsar ${code}` : `Expandir ${code}`}
                              className="w-4 h-4 flex items-center justify-center bg-white border border-[#E2DFD7] text-[9px] text-[#161616] cursor-pointer hover:border-[#161616]"
                            >
                              {isExpanded ? '▼' : '▶'}
                            </button>
                          ) : (
                            <span className="w-4 inline-block text-center text-[#B5B2AA]">•</span>
                          )}
                          <span>{code}</span>
                        </div>
                      </td>
                      <td className="p-2 font-sans">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{acc.name}</span>
                          {inactive && (
                            <span className="px-1.5 py-0.5 text-[9px] font-mono uppercase bg-[#EAE6DC] text-[#6B6862]">
                              Inactiva
                            </span>
                          )}
                        </div>
                        {acc.niif_reference && <span className="text-[10px] font-normal text-[#76746E] block">{acc.niif_reference}</span>}
                      </td>
                      <td className="p-2 uppercase text-[10px]">{acc.nature === 'credito' ? 'CR' : 'DB'}</td>
                      <td className="p-2 text-[10px] text-[#4A4843]">{useLabel}</td>
                      <td className="p-2 text-center text-[11px]">{acc.requires_third_party ? '✓' : '—'}</td>
                      <td className="p-2 text-[10px] text-[#76746E]">
                        {acc.dian_exogena_format ? `F.${acc.dian_exogena_format}${acc.dian_exogena_concept ? ` (${acc.dian_exogena_concept})` : ''}` : '—'}
                      </td>
                      <td className="p-2 text-right text-[10px] text-[#4A4843]">
                        {Number(acc.account_class) >= 5 ? `${Number(acc.deductible_pct ?? 100)}%` : '—'}
                      </td>
                      <td className={`p-2 text-right whitespace-nowrap ${rollupBalance < 0 ? 'text-[#D9381E]' : ''}`}>
                        {rollupBalance !== 0 || acc.allows_entries ? formatCOP(rollupBalance) : '—'}
                      </td>
                      <td className="p-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(acc)}
                            className="text-[10px] underline text-[#161616] bg-transparent border-0 cursor-pointer"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(acc)}
                            className={`text-[10px] underline bg-transparent border-0 cursor-pointer ${
                              inactive ? 'text-[#137333]' : 'text-[#D9381E]'
                            }`}
                          >
                            {inactive ? 'Activar' : 'Inactivar'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Editar Cuenta PUC */}
      {editingAccount && (
        <div className="fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center p-4">
          <form onSubmit={handleSaveEditAccount} className="bg-[#FAF8F3] border border-[#161616] p-6 w-full max-w-lg space-y-3 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2">
              <h4 className="font-serif font-bold text-base">
                Editar Cuenta NIIF <span className="font-mono text-[#D9381E]">{editingAccount.puc_code}</span>
              </h4>
              <button type="button" onClick={() => setEditingAccount(null)} className="cursor-pointer bg-transparent border-0">✕</button>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Nombre de Cuenta</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full bg-white border border-[#E2DFD7] p-2"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Uso de Cuenta</label>
                <select value={editUse} onChange={(e) => setEditUse(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono">
                  {ACCOUNT_USE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Categoría Fiscal</label>
                <select value={editTaxCat} onChange={(e) => setEditTaxCat(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono">
                  {TAX_CATEGORY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Referencia NIIF</label>
              <input
                type="text"
                value={editNiifRef}
                onChange={(e) => setEditNiifRef(e.target.value)}
                placeholder="Ej. NIIF para PYMES Secc. 11"
                className="w-full bg-white border border-[#E2DFD7] p-2"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">% Deducible</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  max={100}
                  value={editDedPct}
                  onChange={(e) => setEditDedPct(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Formato Exógena</label>
                <input
                  type="text"
                  value={editExogFormat}
                  onChange={(e) => setEditExogFormat(e.target.value)}
                  placeholder="Ej. 1001"
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Concepto Exógena</label>
                <input
                  type="text"
                  value={editExogConcept}
                  onChange={(e) => setEditExogConcept(e.target.value)}
                  placeholder="Ej. 5004"
                  className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-4 bg-white p-3 border border-[#E2DFD7] font-mono">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={editRequiresThird} onChange={(e) => setEditRequiresThird(e.target.checked)} />
                Requiere Tercero (3ro)
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={editAllowsEntries} onChange={(e) => setEditAllowsEntries(e.target.checked)} />
                Permite Asientos (Imputable)
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={editIsReconcilable} onChange={(e) => setEditIsReconcilable(e.target.checked)} />
                Conciliable (Banco/Pasarela)
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={editRequiresCostCenter} onChange={(e) => setEditRequiresCostCenter(e.target.checked)} />
                Centro de Costo
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={editIsActive} onChange={(e) => setEditIsActive(e.target.checked)} />
                Activa
              </label>
            </div>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setEditingAccount(null)} className="flex-1 py-2 bg-white border border-[#E2DFD7] font-mono uppercase cursor-pointer">
                Cancelar
              </button>
              <button type="submit" disabled={savingEdit} className="flex-1 py-2 bg-[#161616] text-white font-mono font-bold uppercase cursor-pointer disabled:opacity-50">
                {savingEdit ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Comprobante Contable Manual */}
      {showVoucherModal && (
        <div className="fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center p-4">
          <form onSubmit={handleSubmitVoucher} className="bg-[#FAF8F3] border border-[#161616] p-6 w-full max-w-4xl space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-2">
              <h4 className="font-serif font-bold text-base">Comprobante Contable Manual</h4>
              <button type="button" onClick={() => setShowVoucherModal(false)} className="cursor-pointer bg-transparent border-0">✕</button>
            </div>
            <datalist id="puc-imputable-list">
              {imputableAccounts.map((a) => (
                <option key={a.puc_code} value={a.puc_code}>
                  {a.puc_code} - {a.name}
                </option>
              ))}
            </datalist>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Fecha Contable</label>
                <input type="date" value={vDate} onChange={(e) => setVDate(e.target.value)} className="w-full bg-white border border-[#E2DFD7] p-2 font-mono" required />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-mono uppercase text-[#76746E] mb-1">Descripción del Asiento</label>
                <input type="text" value={vDesc} onChange={(e) => setVDesc(e.target.value)} placeholder="Ej: Depreciación mensual, ajuste inventario, provisión" className="w-full bg-white border border-[#E2DFD7] p-2" required />
              </div>
            </div>
            <div className="space-y-2">
              <div className="hidden sm:grid grid-cols-12 gap-2 text-[10px] font-mono uppercase text-[#76746E] px-1">
                <span className="col-span-2">Cuenta NIIF</span>
                <span className="col-span-2">NIT / CC Tercero</span>
                <span className="col-span-2">Nombre Tercero</span>
                <span className="col-span-2">Detalle Línea</span>
                <span className="col-span-2">Débito</span>
                <span className="col-span-2">Crédito</span>
              </div>
              {vLines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    list="puc-imputable-list"
                    placeholder="Buscar NIIF..."
                    value={line.puc_code}
                    onChange={(e) => {
                      const c = [...vLines];
                      c[idx] = { ...c[idx], puc_code: e.target.value };
                      setVLines(c);
                    }}
                    className="col-span-12 sm:col-span-2 bg-white border border-[#E2DFD7] p-2 font-mono"
                    required
                  />
                  <input
                    type="text"
                    placeholder="NIT/CC"
                    value={line.third_party_doc_number}
                    onChange={(e) => {
                      const c = [...vLines];
                      c[idx] = { ...c[idx], third_party_doc_number: e.target.value };
                      setVLines(c);
                    }}
                    className="col-span-6 sm:col-span-2 bg-white border border-[#E2DFD7] p-2 font-mono"
                  />
                  <input
                    type="text"
                    placeholder="Razón social / Nombre"
                    value={line.third_party_name}
                    onChange={(e) => {
                      const c = [...vLines];
                      c[idx] = { ...c[idx], third_party_name: e.target.value };
                      setVLines(c);
                    }}
                    className="col-span-6 sm:col-span-2 bg-white border border-[#E2DFD7] p-2"
                  />
                  <input
                    type="text"
                    placeholder="Nota"
                    value={line.line_notes}
                    onChange={(e) => {
                      const c = [...vLines];
                      c[idx] = { ...c[idx], line_notes: e.target.value };
                      setVLines(c);
                    }}
                    className="col-span-12 sm:col-span-2 bg-white border border-[#E2DFD7] p-2"
                  />
                  <input
                    type="number"
                    min={0}
                    step="any"
                    placeholder="Débito"
                    value={line.debit}
                    onChange={(e) => {
                      const c = [...vLines];
                      c[idx] = { ...c[idx], debit: e.target.value };
                      setVLines(c);
                    }}
                    className="col-span-5 sm:col-span-2 bg-white border border-[#E2DFD7] p-2 font-mono"
                  />
                  <div className="col-span-7 sm:col-span-2 flex gap-1 items-center">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      placeholder="Crédito"
                      value={line.credit}
                      onChange={(e) => {
                        const c = [...vLines];
                        c[idx] = { ...c[idx], credit: e.target.value };
                        setVLines(c);
                      }}
                      className="w-full bg-white border border-[#E2DFD7] p-2 font-mono"
                    />
                    {vLines.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setVLines(vLines.filter((_, i) => i !== idx))}
                        className="text-red-600 font-bold px-1 bg-transparent border-0 cursor-pointer"
                        title="Quitar línea"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setVLines([
                    ...vLines,
                    { puc_code: '', debit: '', credit: '', third_party_doc_number: '', third_party_name: '', line_notes: '' },
                  ])
                }
                className="text-[11px] font-mono underline cursor-pointer bg-transparent border-0"
              >
                + Agregar Línea Contable
              </button>
            </div>
            <div className="flex justify-between items-center bg-white p-3 border border-[#E2DFD7] font-mono">
              <span>Débito: <strong>{formatCOP(sumDeb)}</strong></span>
              <span>Crédito: <strong>{formatCOP(sumCred)}</strong></span>
              <span className={Math.abs(sumDeb - sumCred) < 0.01 && sumDeb > 0 ? 'text-[#137333] font-bold' : 'text-[#D9381E] font-bold'}>
                Dif: {formatCOP(sumDeb - sumCred)}
              </span>
            </div>
            <button type="submit" disabled={Math.abs(sumDeb - sumCred) >= 0.01 || sumDeb <= 0} className="w-full py-2.5 bg-[#161616] text-white font-mono font-bold uppercase cursor-pointer disabled:opacity-50">
              Contabilizar Comprobante
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
