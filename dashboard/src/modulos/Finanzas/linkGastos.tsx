import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { authFetch as fetch } from '../../utils/api';
import { exportDataToExcel } from '../../utils/exportUtils';
import { TreasuryTransferModal } from './modals/TreasuryTransferModal';
import { detectExpenseKeywordHint } from './functions/expenseKeywordDetector';
import {
  EXPENSE_CATEGORY_OPTIONS,
  getCategoryLabel,
  WITHHOLDING_PRESETS,
} from '../../data/pucExpenseCategories';
import type { ExpensesModuleProps, FixedExpense } from './types/finanzas.types';

const MONTHS_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export const LinkGastos: React.FC<ExpensesModuleProps> = ({ clientId, modalOnlyMode }) => {
  const nowBogota = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(nowBogota.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(nowBogota.getFullYear());
  const [includeAnnulled, setIncludeAnnulled] = useState(false);

  const [fixedExpenses, setFixedExpenses] = useState<FixedExpense[]>([]);
  const [bankAccounts, setBankAccounts] = useState<Array<{ id: string; bank_name: string; account_number: string; puc_code?: string }>>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [accountingWarning, setAccountingWarning] = useState<string | null>(null);
  const [uploadingReceiptId, setUploadingReceiptId] = useState<string | null>(null);

  // Determinar rol del usuario actual
  const sessionRole = (localStorage.getItem('session_role') || localStorage.getItem('emp_role') || localStorage.getItem('employee_role') || 'client').toLowerCase().trim();
  const isEmployeeSession = localStorage.getItem('is_employee_session') === 'true';
  const isAdminUser = sessionRole === 'admin' || sessionRole === 'superadmin' || sessionRole === 'contabilidad' || sessionRole === 'client' || !isEmployeeSession;

  // Estados del Formulario de Registro de Nuevo Gasto (Default B12: 'ocasional' + categoría obligatoria sin preselección)
  const [expenseConcept, setExpenseConcept] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('');
  const [expenseType, setExpenseType] = useState<'fijo' | 'ocasional'>('ocasional');
  const [expensePaymentMethod, setExpensePaymentMethod] = useState<'transferencia' | 'efectivo' | 'tarjeta' | 'por_pagar'>('transferencia');
  const [expenseDate, setExpenseDate] = useState<string>(() => new Date().toLocaleDateString('en-CA'));
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseNotes, setExpenseNotes] = useState('');
  const [showFiscalDetails, setShowFiscalDetails] = useState(false);
  const [supplierName, setSupplierName] = useState('');
  const [supplierDocument, setSupplierDocument] = useState('');
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState('');
  const [taxRate, setTaxRate] = useState('0');
  const [withholdingRate, setWithholdingRate] = useState('0');
  const [bankAccountId, setBankAccountId] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [pendingReceiptFile, setPendingReceiptFile] = useState<File | null>(null);
  const [savingExpense, setSavingExpense] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Estados de Edición de Gasto
  const [editingExpense, setEditingExpense] = useState<FixedExpense | null>(null);
  const [editConcept, setEditConcept] = useState('');
  const [editCategory, setEditCategory] = useState('arriendo');
  const [editType, setEditType] = useState<'fijo' | 'ocasional'>('ocasional');
  const [editPaymentMethod, setEditPaymentMethod] = useState<'transferencia' | 'efectivo' | 'tarjeta' | 'por_pagar'>('transferencia');
  const [editDate, setEditDate] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editWithholdingRate, setEditWithholdingRate] = useState('0');
  const [editWithholdingAmount, setEditWithholdingAmount] = useState('0');
  const [editSupplierName, setEditSupplierName] = useState('');
  const [editSupplierDocument, setEditSupplierDocument] = useState('');
  const [editInvoiceNumber, setEditInvoiceNumber] = useState('');
  const [editPucCode, setEditPucCode] = useState('');
  const [editBankAccountId, setEditBankAccountId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Filtro del historial
  const [filterType, setFilterType] = useState<'todos' | 'fijo' | 'ocasional'>('todos');
  const [filterCategory, setFilterCategory] = useState<string>('todas');
  const [filterPaymentMethod, setFilterPaymentMethod] = useState<string>('all');
  const [filterBranchId, setFilterBranchId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchExpenses = async () => {
    try {
      setLoading(true);
      const qs = new URLSearchParams({
        month: String(selectedMonth),
        year: String(selectedYear),
        status: includeAnnulled ? 'all' : 'active',
      });
      if (filterPaymentMethod !== 'all') qs.set('paymentMethod', filterPaymentMethod);
      if (filterBranchId !== 'all') qs.set('branchId', filterBranchId);
      const res = await fetch(`/api/clients/${clientId}/fixed-expenses?${qs.toString()}`);
      const json = await res.json();
      if (json.success) {
        setFixedExpenses(json.expenses || []);
      }
    } catch (err) {
      console.error("Error al cargar lista de gastos:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExpenses();
  }, [clientId, selectedMonth, selectedYear, includeAnnulled, filterPaymentMethod, filterBranchId]);

  useEffect(() => {
    fetch(`/api/clients/${clientId}/bank-accounts`)
      .then((r) => r.json())
      .then((d) => { if (d.success) setBankAccounts(d.accounts || []); })
      .catch(() => {});
    fetch(`/api/clients/${clientId}/branches`)
      .then((r) => r.json())
      .then((d) => { if (d.success && Array.isArray(d.branches)) setBranches(d.branches); })
      .catch(() => {});
  }, [clientId]);

  const handleAddFixedExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmt = parseFloat(expenseAmount);
    if (!expenseConcept.trim() || isNaN(parsedAmt) || parsedAmt <= 0) {
      alert('Ingresa un concepto válido y un monto positivo mayor a cero.');
      return;
    }
    if (!expenseCategory) {
      alert('Selecciona explícitamente la categoría contable NIIF del gasto.');
      return;
    }

    const submitKeywordHint = detectExpenseKeywordHint(expenseConcept, expenseNotes, expenseCategory);
    if (submitKeywordHint?.kind === 'transfer_block') {
      const forceExpense = window.confirm(
        '⚠️ Detectamos una consignación o traslado bancario en el concepto o notas.\n\n' +
          'Un movimiento entre cuentas propias NO es un gasto y distorsiona tu balance y utilidad.\n\n' +
          '• Pulsa CANCELAR para abrir "Traslado Bancario" (Recomendado).\n' +
          '• Pulsa ACEPTAR solo si estás 100% seguro de que es un gasto real a un tercero.'
      );
      if (!forceExpense) {
        setIsTransferModalOpen(true);
        return;
      }
    }

    const catMeta = EXPENSE_CATEGORY_OPTIONS.find((c) => c.key === expenseCategory);
    const tRate = parseFloat(taxRate || '0') || 0;
    const taxAmt = tRate > 0 ? Math.round(parsedAmt - parsedAmt / (1 + tRate / 100)) : 0;
    const subAmt = Math.max(0, parsedAmt - taxAmt);
    const wRate = parseFloat(withholdingRate || '0') || 0;
    const wAmt = wRate > 0 ? Math.round(subAmt * (wRate / 100)) : 0;

    try {
      setSavingExpense(true);
      setSuccessMessage(null);

      const res = await fetch(`/api/clients/${clientId}/fixed-expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concept: expenseConcept.trim(),
          category: expenseCategory,
          puc_code: catMeta?.puc_code,
          dian_concept_code: catMeta?.dian_concept,
          expense_type: expenseType,
          expense_date: expenseDate,
          payment_method: expensePaymentMethod,
          amount: parsedAmt,
          subtotal: subAmt,
          tax_rate: tRate,
          tax_amount: taxAmt,
          withholding_rate: wRate,
          withholding_amount: wAmt,
          net_paid: Math.max(0, parsedAmt - wAmt),
          supplier_name: supplierName.trim() || undefined,
          supplier_document: supplierDocument.trim() || undefined,
          invoice_number: supplierInvoiceNumber.trim() || undefined,
          bank_account_id: expensePaymentMethod === 'transferencia' ? (bankAccountId || undefined) : undefined,
          branch_id: selectedBranchId || undefined,
          notes: expenseNotes.trim() || undefined
        })
      });

      const json = await res.json();
      if (json.success) {
        if (pendingReceiptFile && json.expense?.id) {
          const fd = new FormData();
          fd.append('file', pendingReceiptFile);
          await fetch(`/api/clients/${clientId}/fixed-expenses/${json.expense.id}/receipt`, {
            method: 'POST',
            body: fd,
          }).catch(() => {});
        }
        setExpenseConcept('');
        setExpenseAmount('');
        setExpenseNotes('');
        setSupplierName('');
        setSupplierDocument('');
        setSupplierInvoiceNumber('');
        setTaxRate('0');
        setWithholdingRate('0');
        setPendingReceiptFile(null);
        setExpenseDate(new Date().toLocaleDateString('en-CA'));
        setExpenseType('ocasional');
        setExpenseCategory('');
        setExpensePaymentMethod('transferencia');
        setAccountingWarning(json.accounting_warning || null);
        setSuccessMessage('¡Gasto registrado y clasificado bajo NIIF exitosamente!');
        setTimeout(() => setSuccessMessage(null), 4000);
        if (modalOnlyMode) {
          modalOnlyMode.onCreated?.();
          modalOnlyMode.onClose();
        } else {
          fetchExpenses();
        }
      } else {
        alert(json.error || 'Error al guardar gasto.');
      }
    } catch (err) {
      alert('Error de conexión con el servidor.');
    } finally {
      setSavingExpense(false);
    }
  };

  const handleClonePreviousFixed = async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/fixed-expenses/clone-previous-fixed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: selectedMonth, year: selectedYear }),
      });
      const json = await res.json();
      if (json.success) {
        setSuccessMessage(json.message || `Clonados ${json.cloned} gastos fijos.`);
        setTimeout(() => setSuccessMessage(null), 4000);
        fetchExpenses();
      } else {
        alert(json.error || 'No se pudieron clonar los gastos.');
      }
    } catch {
      alert('Error de conexión al clonar gastos fijos.');
    }
  };

  const handleUploadReceiptExisting = async (expenseId: string, file: File) => {
    try {
      setUploadingReceiptId(expenseId);
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/clients/${clientId}/fixed-expenses/${expenseId}/receipt`, {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (json.success) fetchExpenses();
      else alert(json.error || 'No se pudo adjuntar el soporte.');
    } catch {
      alert('Error subiendo comprobante.');
    } finally {
      setUploadingReceiptId(null);
    }
  };

  const handleOpenEditModal = (item: FixedExpense) => {
    setEditingExpense(item);
    setEditConcept(item.concept || '');
    setEditCategory(item.category || 'operativo');
    setEditType(item.expense_type || 'fijo');
    const rawMethod = (item.payment_method || 'transferencia').toLowerCase();
    setEditPaymentMethod(
      rawMethod.includes('efectivo')
        ? 'efectivo'
        : rawMethod.includes('por_pagar') || rawMethod.includes('credit') || rawMethod.includes('crédito')
        ? 'por_pagar'
        : rawMethod.includes('tarjeta')
        ? 'tarjeta'
        : 'transferencia'
    );
    const d = item.effective_date || item.expense_date || item.created_at;
    const cleanDate = d ? String(d).split('T')[0].substring(0, 10) : new Date().toLocaleDateString('en-CA');
    setEditDate(cleanDate);
    setEditAmount(item.amount || '0');
    setEditNotes(item.notes || '');
    setEditWithholdingRate(String(item.withholding_rate ?? 0));
    setEditWithholdingAmount(String(item.withholding_amount ?? 0));
    setEditSupplierName(item.supplier_name || '');
    setEditSupplierDocument(item.supplier_document || '');
    setEditInvoiceNumber(item.invoice_number || '');
    const catDefaultPuc = EXPENSE_CATEGORY_OPTIONS.find((c) => c.key === item.category)?.puc_code || '519595';
    setEditPucCode(item.puc_code || catDefaultPuc);
    setEditBankAccountId(item.bank_account_id || '');
  };

  const handleSaveEditExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExpense || !editConcept) return;

    try {
      setSavingEdit(true);
      const body: any = {
        concept: editConcept,
        category: editCategory,
        expense_type: editType,
        payment_method: editPaymentMethod,
        notes: editNotes,
        supplier_name: editSupplierName.trim() || null,
        supplier_document: editSupplierDocument.trim() || null,
        invoice_number: editInvoiceNumber.trim() || null,
      };

      if (isAdminUser) {
        body.amount = parseFloat(editAmount);
        body.expense_date = editDate;
        body.withholding_rate = parseFloat(editWithholdingRate) || 0;
        body.withholding_amount = parseFloat(editWithholdingAmount) || 0;
        body.puc_code = editPucCode.trim() || undefined;
        body.bank_account_id = editBankAccountId || null;
      }

      const res = await fetch(`/api/clients/${clientId}/fixed-expenses/${editingExpense.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      const json = await res.json();
      if (json.success) {
        setEditingExpense(null);
        setAccountingWarning(json.accounting_warning || null);
        setSuccessMessage('¡Gasto actualizado correctamente!');
        setTimeout(() => setSuccessMessage(null), 4000);
        fetchExpenses();
      } else {
        alert(json.error || 'Error al actualizar el gasto.');
      }
    } catch (err) {
      alert('Error de conexión con el servidor.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteExpense = async (id: string, concept?: string) => {
    const reason = prompt(`Motivo de anulación del gasto "${concept || ''}" (mínimo 5 caracteres):`);
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) alert('Debes ingresar un motivo válido (mínimo 5 caracteres).');
      return;
    }
    try {
      const res = await fetch(`/api/clients/${clientId}/fixed-expenses/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const json = await res.json();
      if (json.success) {
        setSuccessMessage('Gasto anulado y auditado correctamente.');
        setTimeout(() => setSuccessMessage(null), 4000);
        fetchExpenses();
      } else {
        alert(json.error || 'No se pudo anular el gasto.');
      }
    } catch (err) {
      console.error('Error anulando gasto:', err);
    }
  };

  const handleExportExpensesExcel = () => {
    exportDataToExcel<FixedExpense>(
      `gastos_${selectedYear}_${String(selectedMonth).padStart(2, '0')}.xlsx`,
      [
        { header: 'Fecha', accessor: (e) => e.effective_date || e.expense_date || '' },
        { header: 'Tipo', accessor: (e) => (e.expense_type === 'fijo' ? 'Fijo' : 'Ocasional') },
        { header: 'Categoría', accessor: (e) => e.category_label || getCategoryLabel(e.category) },
        { header: 'Cód. NIIF', accessor: (e) => e.puc_code || '' },
        { header: 'Concepto', accessor: (e) => e.concept },
        { header: 'Tercero / Proveedor', accessor: (e) => e.supplier_name || '' },
        { header: 'NIT/CC Tercero', accessor: (e) => e.supplier_document || '' },
        { header: 'Método Pago', accessor: (e) => e.payment_method || '' },
        { header: 'Valor Bruto (COP)', accessor: (e) => Number(e.amount || 0) },
        { header: 'Retefuente (COP)', accessor: (e) => Number(e.withholding_amount || 0) },
        { header: 'Neto Pagado (COP)', accessor: (e) => Number(e.net_paid ?? e.amount ?? 0) },
        { header: 'Estado', accessor: (e) => (e.status === 'annulled' ? 'Anulado' : e.payment_status === 'pagado' ? 'Pagado' : (e.payment_method || '').toLowerCase() === 'por_pagar' ? 'Por Pagar' : 'Activo') },
        { header: 'Responsable', accessor: (e) => e.created_by || '' },
      ],
      filteredExpenses
    );
  };

  const formatCOP = (amount: number) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency', currency: 'COP', minimumFractionDigits: 0
    }).format(amount);
  };

  // Filtrado de gastos para el historial
  const filteredExpenses = fixedExpenses.filter(item => {
    if (filterType !== 'todos' && item.expense_type !== filterType) return false;
    if (filterCategory !== 'todas' && item.category !== filterCategory) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const conceptMatch = item.concept.toLowerCase().includes(q);
      const notesMatch = (item.notes || '').toLowerCase().includes(q);
      const catMatch = item.category.toLowerCase().includes(q);
      if (!conceptMatch && !notesMatch && !catMatch) return false;
    }
    return true;
  });

  const totalFilteredSum = filteredExpenses
    .filter((i) => i.status !== 'annulled')
    .reduce((acc, curr) => acc + parseFloat(curr.amount || '0'), 0);

  return (
    <div className={modalOnlyMode ? '' : 'space-y-6 text-[#161616] font-sans antialiased'}>
      {/* Header Wabi-Sabi */}
      {!modalOnlyMode && (
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E2DFD7] pb-5">
        <div>
          <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-mono block mb-1">
            EGRESOS & COSTOS OPERATIVOS
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-normal text-[#161616] tracking-tight leading-none flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[#D9381E] text-[30px]">receipt_long</span>
            Registro de Gastos
          </h2>
          <p className="text-xs text-[#76746E] mt-2">
            Módulo para la declaración y control de gastos fijos y ocasionales (arriendo, servicios públicos, mantenimiento, insumos).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsTransferModalOpen(true)}
            className="h-9 px-3.5 bg-[#E6F4EA] border border-[#A8DADC] hover:bg-[#d5ebd9] text-xs font-mono font-bold text-[#1E4620] flex items-center gap-1.5 transition cursor-pointer"
            title="Consignar efectivo de caja a una cuenta bancaria sin afectarlo como gasto"
          >
            <span className="material-symbols-outlined text-[16px]">account_balance</span>
            Consignar a Banco
          </button>
          <button
            type="button"
            onClick={handleClonePreviousFixed}
            className="h-9 px-3.5 bg-white border border-[#E2DFD7] hover:bg-[#FAF8F5] text-xs font-mono font-bold text-[#161616] flex items-center gap-1.5 transition cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px] text-[#D9381E]">content_copy</span>
            Clonar Fijos Mes Anterior
          </button>
          <button
            type="button"
            onClick={handleExportExpensesExcel}
            className="h-9 px-3.5 bg-white border border-[#E2DFD7] hover:bg-[#FAF8F5] text-xs font-mono font-bold text-[#161616] flex items-center gap-1.5 transition cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px] text-emerald-700">download</span>
            Exportar .XLSX
          </button>
          <button
            type="button"
            onClick={fetchExpenses}
            className="h-9 px-3.5 bg-white border border-[#E2DFD7] hover:bg-[#FAF8F5] text-xs font-mono font-bold text-[#161616] flex items-center gap-1.5 transition cursor-pointer"
          >
            <span className={`material-symbols-outlined text-[16px] ${loading ? 'animate-spin' : ''}`}>sync</span>
            Refrescar
          </button>
        </div>
      </div>
      )}

      {/* Alerta de éxito al guardar o actualizar */}
      {successMessage && (
        <div className="bg-[#FAF8F5] border-l-4 border-emerald-600 p-3.5 border-y border-r border-[#E2DFD7] text-emerald-800 text-xs font-mono flex items-center justify-between animate-fade-in shadow-xs">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-emerald-600">check_circle</span>
            <span className="font-bold">{successMessage}</span>
          </div>
          <button onClick={() => setSuccessMessage(null)} className="cursor-pointer hover:opacity-75 border-0 bg-transparent text-[#76746E]">
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {/* Layout de 2 columnas: Formulario Inline & Historial de Gastos */}
      <div className={modalOnlyMode ? 'fixed inset-0 bg-black/60 backdrop-blur-xs z-[9999] flex items-center justify-center p-4 animate-fade-in' : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'}>
        
        {/* Columna Izquierda: Formulario de Registro de Nuevo Gasto (Inline o Modal) */}
        <div className={modalOnlyMode ? 'bg-[#F6F4EE] border border-[#161616] p-6 w-full max-w-lg shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto custom-scrollbar' : 'lg:col-span-5 bg-white border border-[#E2DFD7] p-6 shadow-xs space-y-5'}>
          <div className="border-b border-[#E2DFD7] pb-3 flex items-start justify-between gap-3">
            <div>
              <span className="text-[10px] font-mono tracking-widest text-[#D9381E] uppercase block font-bold">NUEVO REGISTRO DE EGRESO</span>
              <h3 className="font-serif text-xl font-bold text-[#161616] flex items-center gap-2 mt-0.5">
                <span className="material-symbols-outlined text-[#D9381E] text-[22px]">add_circle</span>
                Formulario de Registro
              </h3>
            </div>
            {modalOnlyMode && (
              <button
                type="button"
                onClick={modalOnlyMode.onClose}
                className="text-[#76746E] hover:text-[#161616] bg-transparent border-0 cursor-pointer p-1"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            )}
          </div>

          <form data-tour="form-new-expense" onSubmit={handleAddFixedExpense} className="space-y-4 text-xs">
            {/* Selector de Tipo de Gasto */}
            <div className="space-y-1">
              <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E]">Tipo de Gasto *</label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-[#FAF8F5] border border-[#E2DFD7] rounded-none">
                <button
                  type="button"
                  onClick={() => setExpenseType('fijo')}
                  className={`py-2 px-3 text-xs font-mono font-bold rounded-none transition border-0 cursor-pointer uppercase tracking-wider ${
                    expenseType === 'fijo' 
                      ? 'bg-[#161616] text-[#F6F4EE] shadow-xs' 
                      : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                  }`}
                >
                  <span>📌 Fijo Recurrente</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExpenseType('ocasional')}
                  className={`py-2 px-3 text-xs font-mono font-bold rounded-none transition border-0 cursor-pointer uppercase tracking-wider ${
                    expenseType === 'ocasional' 
                      ? 'bg-[#161616] text-[#F6F4EE] shadow-xs' 
                      : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                  }`}
                >
                  <span>⚡ Ocasional</span>
                </button>
              </div>
            </div>

            {/* Concepto del Gasto */}
            <div className="space-y-1">
              <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E]">Concepto del Gasto *</label>
              <input
                type="text"
                required
                placeholder={expenseType === 'fijo' ? "Ej. Arriendo de Local, Servicios Públicos, Internet" : "Ej. Reparación de equipo, Papelería, Mantenimiento"}
                value={expenseConcept}
                onChange={(e) => setExpenseConcept(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-[#E2DFD7] focus:bg-white rounded-none p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616] transition-colors font-sans"
              />
              {(() => {
                const hint = detectExpenseKeywordHint(expenseConcept, expenseNotes, expenseCategory);
                if (!hint) return null;
                if (hint.kind === 'transfer_block') {
                  return (
                    <div className="p-2.5 bg-red-50 border border-red-300 text-red-900 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span>
                        <strong>🚫 {hint.title}:</strong> {hint.message}
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsTransferModalOpen(true)}
                        className="shrink-0 px-2.5 py-1.5 bg-[#161616] text-white text-[10px] font-mono font-bold uppercase cursor-pointer border-0"
                      >
                        Abrir Traslado Bancario →
                      </button>
                    </div>
                  );
                }
                return (
                  <div className="p-2.5 bg-amber-50 border border-amber-300 text-amber-950 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span>
                      <strong>💡 {hint.title}:</strong> {hint.message}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setExpenseCategory(hint.suggestedCategory);
                        const found = EXPENSE_CATEGORY_OPTIONS.find((c) => c.key === hint.suggestedCategory);
                        if (found) setExpenseType(found.default_type);
                      }}
                      className="shrink-0 px-2.5 py-1.5 bg-[#D9381E] hover:bg-[#B82D16] text-white text-[10px] font-mono font-bold uppercase cursor-pointer border-0"
                    >
                      Cambiar a {hint.suggestedLabel}
                    </button>
                  </div>
                );
              })()}
              {accountingWarning && (
                <div className="p-2.5 bg-red-50 border border-red-300 text-red-800 text-[11px] font-mono flex items-center justify-between gap-2">
                  <span>⚠️ {accountingWarning}</span>
                  <button type="button" onClick={() => setAccountingWarning(null)} className="text-red-700 font-bold bg-transparent border-0 cursor-pointer">✕</button>
                </div>
              )}
            </div>

            {/* Método de Pago del Gasto */}
            <div className="space-y-1">
              <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E] flex items-center justify-between">
                <span>Método de Pago *</span>
                <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-none border ${
                  expensePaymentMethod === 'efectivo' 
                    ? 'bg-amber-100 text-amber-900 border-amber-300 animate-pulse' 
                    : expensePaymentMethod === 'por_pagar'
                    ? 'bg-orange-100 text-orange-900 border-orange-300'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}>
                  {expensePaymentMethod === 'efectivo'
                    ? '⚠️ Descuenta de Caja (Arqueo)'
                    : expensePaymentMethod === 'por_pagar'
                    ? '⏳ Causa CxP 2335 (Sin salida de caja)'
                    : '🏦 Pago Digital (No afecta Arqueo)'}
                </span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#FAF8F5] border border-[#E2DFD7]">
                <button
                  type="button"
                  onClick={() => setExpensePaymentMethod('transferencia')}
                  className={`py-1.5 px-2 text-xs font-mono font-bold transition border-0 cursor-pointer ${
                    expensePaymentMethod === 'transferencia'
                      ? 'bg-[#161616] text-[#F6F4EE] shadow-xs'
                      : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                  }`}
                >
                  🏦 Transferencia
                </button>
                <button
                  type="button"
                  onClick={() => setExpensePaymentMethod('efectivo')}
                  className={`py-1.5 px-2 text-xs font-mono font-bold transition border-0 cursor-pointer ${
                    expensePaymentMethod === 'efectivo'
                      ? 'bg-[#D9381E] text-white shadow-xs'
                      : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                  }`}
                >
                  💵 Efectivo
                </button>
                <button
                  type="button"
                  onClick={() => setExpensePaymentMethod('tarjeta')}
                  className={`py-1.5 px-2 text-xs font-mono font-bold transition border-0 cursor-pointer ${
                    expensePaymentMethod === 'tarjeta'
                      ? 'bg-[#161616] text-[#F6F4EE] shadow-xs'
                      : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                  }`}
                >
                  💳 Tarjeta
                </button>
                <button
                  type="button"
                  onClick={() => setExpensePaymentMethod('por_pagar')}
                  className={`py-1.5 px-2 text-xs font-mono font-bold transition border-0 cursor-pointer ${
                    expensePaymentMethod === 'por_pagar'
                      ? 'bg-orange-700 text-white shadow-xs'
                      : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                  }`}
                >
                  📄 Por Pagar
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Categoría PUC obligatoria sin preselección */}
              <div className="space-y-1">
                <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E]">Categoría NIIF *</label>
                <select
                  required
                  value={expenseCategory}
                  onChange={(e) => {
                    const key = e.target.value;
                    setExpenseCategory(key);
                    const found = EXPENSE_CATEGORY_OPTIONS.find((c) => c.key === key);
                    if (found) setExpenseType(found.default_type);
                  }}
                  className="w-full bg-[#FAF8F5] border border-[#E2DFD7] focus:bg-white rounded-none p-2.5 text-xs text-[#161616] outline-none cursor-pointer focus:border-[#161616] font-mono transition-colors"
                >
                  <option value="">-- Seleccionar categoría contable --</option>
                  {EXPENSE_CATEGORY_OPTIONS.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label} ({c.puc_code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Monto ($ COP) */}
              <div className="space-y-1">
                <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E]">Monto ($ COP) *</label>
                <input
                  type="number"
                  required
                  step="any"
                  min="0.01"
                  placeholder="2000000"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  className="w-full bg-[#FAF8F5] border border-[#E2DFD7] focus:bg-white rounded-none p-2.5 text-xs text-[#D9381E] font-mono font-bold outline-none focus:border-[#161616] transition-colors"
                />
              </div>
            </div>

            {expenseCategory === 'honorarios_medicos' && (
              <div className="bg-amber-50 border border-amber-300 p-2.5 text-[11px] text-amber-900">
                <strong>💡 Honorarios / Consultas Médicas (NIIF 511030 / DIAN 5002):</strong> Si contratas profesional independiente No Responsable de IVA, recuerda ingresar su cédula abajo y emitir su Documento Soporte DIAN para que sea 100% deducible.
              </div>
            )}

            {expensePaymentMethod === 'transferencia' && bankAccounts.length > 0 && (
              <div className="space-y-1">
                <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E]">Cuenta Bancaria de Salida</label>
                <select
                  value={bankAccountId}
                  onChange={(e) => setBankAccountId(e.target.value)}
                  className="w-full bg-[#FAF8F5] border border-[#E2DFD7] p-2.5 text-xs font-mono outline-none"
                >
                  <option value="">Cuenta bancaria general (111005)</option>
                  {bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bank_name} ****{b.account_number?.slice(-4)} ({b.puc_code || '1110'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowFiscalDetails((prev) => !prev)}
              className="text-[11px] font-mono font-bold text-[#D9381E] underline cursor-pointer bg-transparent border-0 p-0"
            >
              {showFiscalDetails ? '▾ Ocultar Tercero, IVA, Retefuente y Soporte' : '▸ Agregar Tercero / NIT, Retenciones y Comprobante'}
            </button>

            {showFiscalDetails && (
              <div className="space-y-3 bg-[#FAF8F5] border border-[#E2DFD7] p-3">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Nombre Tercero / Proveedor"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    className="bg-white border border-[#E2DFD7] p-2 text-xs outline-none"
                  />
                  <input
                    type="text"
                    placeholder="NIT o Cédula Tercero"
                    value={supplierDocument}
                    onChange={(e) => setSupplierDocument(e.target.value)}
                    className="bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="N° Factura"
                    value={supplierInvoiceNumber}
                    onChange={(e) => setSupplierInvoiceNumber(e.target.value)}
                    className="bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none"
                  />
                  <select
                    value={taxRate}
                    onChange={(e) => setTaxRate(e.target.value)}
                    className="bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none"
                  >
                    <option value="0">IVA 0%</option>
                    <option value="5">IVA 5%</option>
                    <option value="19">IVA 19%</option>
                  </select>
                  <select
                    value={withholdingRate}
                    onChange={(e) => setWithholdingRate(e.target.value)}
                    className="bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none"
                  >
                    {WITHHOLDING_PRESETS.map((w) => (
                      <option key={w.label} value={w.rate}>{w.label}</option>
                    ))}
                  </select>
                </div>
                {branches.length > 0 && (
                  <select
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                    className="w-full bg-white border border-[#E2DFD7] p-2 text-xs outline-none"
                  >
                    <option value="">Sede Principal (actual)</option>
                    {branches.map((br) => (
                      <option key={br.id} value={br.id}>{br.name}</option>
                    ))}
                  </select>
                )}
                <div>
                  <label className="text-[10px] font-mono uppercase text-[#76746E] block mb-1">Adjuntar Foto/PDF Comprobante</label>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setPendingReceiptFile(e.target.files?.[0] || null)}
                    className="text-[11px] font-mono"
                  />
                </div>
              </div>
            )}

            {/* Fecha del Gasto */}
            <div className="space-y-1">
              <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E] flex items-center justify-between">
                <span>Fecha del Gasto *</span>
                <span className="text-[10px] text-[#D9381E] font-bold flex items-center gap-1 font-mono">
                  <span className="material-symbols-outlined text-[13px]">history</span>
                  Imputación Histórica
                </span>
              </label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-[#E2DFD7] focus:bg-white rounded-none p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616] font-mono transition-colors"
              />
            </div>

            {/* Notas Adicionales */}
            <div className="space-y-1">
              <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E]">Notas / Justificación</label>
              <textarea
                placeholder="Detalles del gasto, número de factura o comprobante..."
                value={expenseNotes}
                onChange={(e) => setExpenseNotes(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-[#E2DFD7] focus:bg-white rounded-none p-2.5 text-xs text-[#161616] outline-none resize-none h-20 focus:border-[#161616] transition-colors font-sans"
              />
            </div>

            {/* Botón Guardar */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={savingExpense}
                className="w-full py-3 bg-[#D9381E] hover:bg-[#b82e18] text-white font-mono font-bold text-xs rounded-none cursor-pointer shadow-xs transition-all flex items-center justify-center gap-2 border-0 uppercase tracking-wider active:scale-[0.99] disabled:opacity-50"
              >
                {savingExpense ? (
                  <><span className="material-symbols-outlined text-[18px] animate-spin">sync</span> Guardando Gasto...</>
                ) : (
                  <><span className="material-symbols-outlined text-[18px]">save</span> Registrar Gasto en Sistema</>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Columna Derecha: Historial de Gastos Registrados */}
        {!modalOnlyMode && (
        <div className="lg:col-span-7 bg-white border border-[#E2DFD7] p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2DFD7] pb-3">
            <div>
              <span className="text-[10px] font-mono tracking-widest text-[#76746E] uppercase block font-bold">BITÁCORA DE GASTOS</span>
              <h3 className="font-serif text-xl font-bold text-[#161616] flex items-center gap-2 mt-0.5">
                <span className="material-symbols-outlined text-[#D9381E] text-[22px]">account_balance_wallet</span>
                Gastos Registrados
              </h3>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-[#76746E] font-mono font-bold uppercase">Total Acumulado</p>
              <p className="text-xl font-bold text-[#D9381E] font-mono">{formatCOP(totalFilteredSum)}</p>
            </div>
          </div>

          {/* Filtros de Mes/Año y Búsqueda e Historial */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 bg-[#FAF8F5] p-3 border border-[#E2DFD7]">
            <div>
              <label className="text-[9px] font-mono font-bold uppercase text-[#76746E] block mb-1">Mes</label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(parseInt(e.target.value, 10))}
                className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none"
              >
                {MONTHS_ES.map((m, i) => (
                  <option key={m} value={i + 1}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[9px] font-mono font-bold uppercase text-[#76746E] block mb-1">Año</label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
                className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none"
              >
                {[selectedYear - 1, selectedYear, selectedYear + 1].map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[9px] font-mono font-bold uppercase text-[#76746E] block mb-1">Buscar</label>
              <input
                type="text"
                placeholder="Concepto..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none focus:border-[#161616]"
              />
            </div>

            <div>
              <label className="text-[9px] font-mono font-bold uppercase text-[#76746E] block mb-1">Tipo</label>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as any)}
                className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none focus:border-[#161616] cursor-pointer"
              >
                <option value="todos">Todos</option>
                <option value="fijo">📌 Fijos</option>
                <option value="ocasional">⚡ Ocasionales</option>
              </select>
            </div>

            <div>
              <label className="text-[9px] font-mono font-bold uppercase text-[#76746E] block mb-1">Categoría</label>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none focus:border-[#161616] cursor-pointer"
              >
                <option value="todas">Todas</option>
                {EXPENSE_CATEGORY_OPTIONS.map((c) => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[9px] font-mono font-bold uppercase text-[#76746E] block mb-1">Método</label>
              <select
                value={filterPaymentMethod}
                onChange={(e) => setFilterPaymentMethod(e.target.value)}
                className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none cursor-pointer"
              >
                <option value="all">Todos</option>
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="tarjeta">Tarjeta</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#76746E]">
            <label className="flex items-center gap-1.5 cursor-pointer font-mono">
              <input type="checkbox" checked={includeAnnulled} onChange={(e) => setIncludeAnnulled(e.target.checked)} />
              Mostrar gastos anulados
            </label>
            {branches.length > 0 && (
              <select value={filterBranchId} onChange={(e) => setFilterBranchId(e.target.value)} className="bg-[#FAF8F5] border border-[#E2DFD7] px-2 py-1 text-[11px] font-mono">
                <option value="all">Todas las Sedes</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            )}
          </div>

          {/* Lista / Grid de Gastos */}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 bg-[#FAF8F5] border border-[#E2DFD7]">
              <div className="w-7 h-7 border-2 border-[#D9381E] border-t-transparent rounded-full animate-spin mb-2"></div>
              <p className="text-xs font-mono uppercase text-[#76746E] tracking-wider">Cargando registros de gastos...</p>
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="py-16 text-center bg-[#FAF8F5] border border-[#E2DFD7] p-6 space-y-2">
              <span className="material-symbols-outlined text-3xl text-[#76746E]">payments</span>
              <p className="text-xs text-[#76746E] italic font-mono">
                No hay registros de gastos que coincidan con los criterios.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto custom-scrollbar pr-1">
              {filteredExpenses.map((item) => {
                const isOccasional = item.expense_type === 'ocasional';
                const dateStr = item.effective_date || item.expense_date || item.created_at;
                const formattedDate = dateStr ? dateStr.substring(0, 10) : '';

                return (
                  <div key={item.id} className="bg-[#FAF8F5] border border-[#E2DFD7] hover:border-[#161616] p-4 rounded-none flex justify-between items-start transition-colors shadow-xs">
                    <div className="space-y-1 flex-1 pr-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-[9px] uppercase font-mono font-bold px-2 py-0.5 rounded-none border ${
                          isOccasional 
                            ? 'bg-white text-[#161616] border-[#E2DFD7]' 
                            : 'bg-[#FEF7E0] text-[#B45309] border-[#FDE68A]'
                        }`}>
                          {isOccasional ? '⚡ Ocasional' : '📌 Fijo'}
                        </span>
                        <span className="text-[9px] uppercase font-mono font-bold text-[#76746E] px-2 py-0.5 bg-white rounded-none border border-[#E2DFD7]">
                          {item.category_label || getCategoryLabel(item.category)}
                        </span>
                        {item.puc_code && (
                          <span className="text-[9px] font-mono font-bold text-[#161616] px-1.5 py-0.5 bg-[#EFECE6] border border-[#D4CFC5]">
                            NIIF {item.puc_code}
                          </span>
                        )}
                        {item.status === 'annulled' && (
                          <span className="text-[9px] uppercase font-mono font-bold text-red-700 px-1.5 py-0.5 bg-red-50 border border-red-200">
                            Anulado
                          </span>
                        )}
                        <span className={`text-[9px] uppercase font-mono font-bold px-2 py-0.5 rounded-none border ${
                          (item.payment_method || '').toLowerCase() === 'efectivo' || (item.payment_method || '').toLowerCase() === 'efectivo_caja'
                            ? 'bg-amber-50 text-amber-900 border-amber-300 font-bold'
                            : ((item.payment_method || '').toLowerCase().includes('por_pagar') || (item.payment_method || '').toLowerCase().includes('credit'))
                            ? item.payment_status === 'pagado'
                              ? 'bg-green-50 text-green-800 border-green-200'
                              : 'bg-orange-50 text-orange-800 border-orange-300'
                            : (item.payment_method || '').toLowerCase().includes('tarjeta')
                            ? 'bg-purple-50 text-purple-800 border-purple-200'
                            : 'bg-sky-50 text-sky-800 border-sky-200'
                        }`}>
                          {(item.payment_method || '').toLowerCase() === 'efectivo' || (item.payment_method || '').toLowerCase() === 'efectivo_caja'
                            ? '💵 Efectivo (Caja)'
                            : ((item.payment_method || '').toLowerCase().includes('por_pagar') || (item.payment_method || '').toLowerCase().includes('credit'))
                            ? item.payment_status === 'pagado'
                              ? '✓ CxP Pagada'
                              : '⏳ Por Pagar (CxP)'
                            : (item.payment_method || '').toLowerCase().includes('tarjeta')
                            ? '💳 Tarjeta'
                            : '🏦 Transferencia'}
                        </span>
                      </div>
                      <h4 className={`font-serif font-bold text-sm ${item.status === 'annulled' ? 'line-through text-[#76746E]' : 'text-[#161616]'}`}>{item.concept}</h4>
                      <p className="text-sm font-mono font-bold text-[#D9381E]">
                        {formatCOP(parseFloat(item.amount))}
                        {Number(item.withholding_amount || 0) > 0 && (
                          <span className="text-[11px] font-normal text-[#76746E] ml-2">
                            (Ret: {formatCOP(Number(item.withholding_amount))} • Neto: {formatCOP(Number(item.net_paid ?? item.amount))})
                          </span>
                        )}
                      </p>
                      <p className="text-[10px] text-[#76746E] font-mono flex items-center gap-2 flex-wrap">
                        <span>📅 {formattedDate}</span>
                        {item.supplier_name && <span>• 👤 {item.supplier_name}</span>}
                        {item.receipt_url && (
                          <a href={item.receipt_url} target="_blank" rel="noreferrer" className="text-blue-700 underline">
                            📎 Ver Soporte
                          </a>
                        )}
                      </p>
                      {item.annulled_reason && (
                        <p className="text-[10px] text-red-700 bg-red-50 px-2 py-1 border border-red-200">
                          Motivo anulación: {item.annulled_reason}
                        </p>
                      )}
                      {item.notes && <p className="text-[11px] text-[#76746E] italic bg-white p-2 border border-[#E2DFD7] mt-1">{item.notes}</p>}
                    </div>

                    <div className="flex items-center gap-1">
                      <label
                        className="text-[#76746E] hover:text-blue-700 p-1.5 rounded-none hover:bg-white border border-transparent hover:border-[#E2DFD7] transition cursor-pointer"
                        title="Adjuntar comprobante (foto/PDF)"
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          {uploadingReceiptId === item.id ? 'sync' : 'attach_file'}
                        </span>
                        <input
                          type="file"
                          className="hidden"
                          accept="image/*,.pdf"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadReceiptExisting(item.id, f);
                          }}
                        />
                      </label>
                      {item.status !== 'annulled' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(item)}
                            className="text-[#76746E] hover:text-[#161616] p-1.5 rounded-none hover:bg-white border border-transparent hover:border-[#E2DFD7] transition cursor-pointer"
                            title="Editar registro de gasto"
                          >
                            <span className="material-symbols-outlined text-[18px]">edit</span>
                          </button>
                          {isAdminUser && (
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(item.id, item.concept)}
                              className="text-[#76746E] hover:text-[#D9381E] p-1.5 rounded-none hover:bg-white border border-transparent hover:border-[#E2DFD7] transition cursor-pointer"
                              title="Anular gasto con motivo"
                            >
                              <span className="material-symbols-outlined text-[18px]">block</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}

      </div>

      {/* Modal de Edición de Gasto */}
      {editingExpense && createPortal(
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-[99999] animate-fade-in" onClick={(e) => e.stopPropagation()}>
          <div className="bg-[#F6F4EE] border border-[#161616] rounded-none p-6 max-w-md w-full space-y-4 shadow-2xl relative z-[100000] text-left" onClick={(e) => e.stopPropagation()}>
            
            {/* Header del Modal */}
            <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3">
              <div>
                <span className="text-[10px] font-mono tracking-widest text-[#D9381E] uppercase block font-bold">EDITAR GASTO OPERATIVO</span>
                <h4 className="font-serif text-lg font-bold text-[#161616] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#D9381E] text-[20px]">edit_note</span>
                  Modificar Registro
                </h4>
              </div>
              <button 
                type="button"
                onClick={() => setEditingExpense(null)} 
                className="text-[#76746E] hover:text-[#161616] cursor-pointer bg-transparent border-0 flex items-center justify-center p-1"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveEditExpense} className="space-y-3.5 text-xs">
              {/* Selector de Tipo de Gasto */}
              <div className="space-y-1">
                <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E]">Tipo de Gasto *</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-white border border-[#E2DFD7] rounded-none">
                  <button
                    type="button"
                    onClick={() => setEditType('fijo')}
                    className={`py-1.5 px-3 text-xs font-mono font-bold rounded-none transition border-0 cursor-pointer uppercase tracking-wider ${
                      editType === 'fijo' 
                        ? 'bg-[#161616] text-[#F6F4EE]' 
                        : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                    }`}
                  >
                    <span>📌 Fijo Recurrente</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditType('ocasional')}
                    className={`py-1.5 px-3 text-xs font-mono font-bold rounded-none transition border-0 cursor-pointer uppercase tracking-wider ${
                      editType === 'ocasional' 
                        ? 'bg-[#161616] text-[#F6F4EE]' 
                        : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                    }`}
                  >
                    <span>⚡ Ocasional</span>
                  </button>
                </div>
              </div>

              {/* Nombre / Concepto del Gasto */}
              <div className="space-y-1">
                <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E]">Concepto / Nombre del Gasto *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Arriendo de Local, Servicios Públicos"
                  value={editConcept}
                  onChange={(e) => setEditConcept(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] outline-none focus:border-[#161616]"
                />
              </div>

              {/* Método de Pago en Edición */}
              <div className="space-y-1">
                <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E] flex items-center justify-between">
                  <span>Método de Pago *</span>
                  <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-none border ${
                    editPaymentMethod === 'efectivo' 
                      ? 'bg-amber-100 text-amber-900 border-amber-300' 
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}>
                    {editPaymentMethod === 'efectivo' ? '💵 Afecta Caja Menor' : '🏦 Pago Digital'}
                  </span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-white border border-[#E2DFD7]">
                  <button
                    type="button"
                    onClick={() => setEditPaymentMethod('transferencia')}
                    className={`py-1.5 px-2 text-xs font-mono font-bold transition border-0 cursor-pointer ${
                      editPaymentMethod === 'transferencia'
                        ? 'bg-[#161616] text-[#F6F4EE]'
                        : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                    }`}
                  >
                    🏦 Transf.
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditPaymentMethod('efectivo')}
                    className={`py-1.5 px-2 text-xs font-mono font-bold transition border-0 cursor-pointer ${
                      editPaymentMethod === 'efectivo'
                        ? 'bg-[#D9381E] text-white'
                        : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                    }`}
                  >
                    💵 Efectivo
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditPaymentMethod('tarjeta')}
                    className={`py-1.5 px-2 text-xs font-mono font-bold transition border-0 cursor-pointer ${
                      editPaymentMethod === 'tarjeta'
                        ? 'bg-[#161616] text-[#F6F4EE]'
                        : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                    }`}
                  >
                    💳 Tarjeta
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditPaymentMethod('por_pagar')}
                    className={`py-1.5 px-2 text-xs font-mono font-bold transition border-0 cursor-pointer ${
                      editPaymentMethod === 'por_pagar'
                        ? 'bg-orange-700 text-white'
                        : 'bg-transparent text-[#76746E] hover:text-[#161616]'
                    }`}
                  >
                    📄 Por Pagar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {/* Categoría */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E]">Categoría *</label>
                  <select
                    value={editCategory}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditCategory(val);
                      const matched = EXPENSE_CATEGORY_OPTIONS.find((c) => c.key === val);
                      if (matched && isAdminUser) setEditPucCode(matched.puc_code);
                    }}
                    className="w-full bg-white border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] outline-none cursor-pointer focus:border-[#161616] font-mono"
                  >
                    {EXPENSE_CATEGORY_OPTIONS.map((c) => (
                      <option key={c.key} value={c.key}>{c.label} ({c.puc_code})</option>
                    ))}
                  </select>
                </div>

                {/* Monto ($ COP) - Restringido solo a Admin */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E] flex items-center justify-between">
                    <span>Monto Bruto ($ COP) *</span>
                    {!isAdminUser && (
                      <span className="text-[9px] text-[#D9381E] font-bold flex items-center gap-0.5" title="Solo administradores pueden editar el monto">
                        <span className="material-symbols-outlined text-[11px]">lock</span>
                        Admin
                      </span>
                    )}
                  </label>
                  <input
                    type="number"
                    required
                    step="any"
                    min="0"
                    disabled={!isAdminUser}
                    placeholder="2000000"
                    value={editAmount}
                    onChange={(e) => {
                      const nextAmt = e.target.value;
                      setEditAmount(nextAmt);
                      const rate = parseFloat(editWithholdingRate) || 0;
                      if (rate > 0) {
                        setEditWithholdingAmount(String(Math.round(((parseFloat(nextAmt) || 0) * rate) / 100)));
                      }
                    }}
                    className={`w-full border rounded-none p-2.5 text-xs font-mono font-bold outline-none ${
                      isAdminUser 
                        ? 'bg-white border-[#E2DFD7] text-[#D9381E] focus:border-[#161616]' 
                        : 'bg-[#EAE6DF] border-[#E2DFD7] text-[#76746E] cursor-not-allowed'
                    }`}
                  />
                </div>
              </div>

              {/* Tercero, Factura y Campos Fiscales PUC / Retefuente / Banco */}
              <div className="bg-[#FAF8F5] border border-[#E2DFD7] p-3 space-y-2.5">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E] block">
                  Tercero, NIIF &amp; Retenciones Fiscales
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-[#76746E] mb-0.5">Tercero / Proveedor</label>
                    <input
                      type="text"
                      value={editSupplierName}
                      onChange={(e) => setEditSupplierName(e.target.value)}
                      placeholder="Nombre o razón social"
                      className="w-full bg-white border border-[#E2DFD7] p-2 text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-[#76746E] mb-0.5">NIT / Cédula</label>
                    <input
                      type="text"
                      value={editSupplierDocument}
                      onChange={(e) => setEditSupplierDocument(e.target.value)}
                      placeholder="Documento tercero"
                      className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-[#76746E] mb-0.5">Nº Factura / Soporte</label>
                    <input
                      type="text"
                      value={editInvoiceNumber}
                      onChange={(e) => setEditInvoiceNumber(e.target.value)}
                      placeholder="Ej: FAC-1042"
                      className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-[#76746E] mb-0.5">Código NIIF</label>
                    <input
                      type="text"
                      disabled={!isAdminUser}
                      value={editPucCode}
                      onChange={(e) => setEditPucCode(e.target.value)}
                      placeholder="Ej: 512010"
                      className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none disabled:bg-[#EAE6DF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-[#76746E] mb-0.5">Tarifa Retefuente (%)</label>
                    <select
                      disabled={!isAdminUser}
                      value={editWithholdingRate}
                      onChange={(e) => {
                        const r = e.target.value;
                        setEditWithholdingRate(r);
                        const numR = parseFloat(r) || 0;
                        setEditWithholdingAmount(String(Math.round(((parseFloat(editAmount) || 0) * numR) / 100)));
                      }}
                      className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none disabled:bg-[#EAE6DF]"
                    >
                      {WITHHOLDING_PRESETS.map((w) => (
                        <option key={w.label} value={w.rate}>{w.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-[#76746E] mb-0.5">Retefuente ($ COP)</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      disabled={!isAdminUser}
                      value={editWithholdingAmount}
                      onChange={(e) => setEditWithholdingAmount(e.target.value)}
                      className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none disabled:bg-[#EAE6DF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-[#76746E] mb-0.5">Cuenta Bancaria</label>
                    <select
                      disabled={!isAdminUser}
                      value={editBankAccountId}
                      onChange={(e) => setEditBankAccountId(e.target.value)}
                      className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono outline-none disabled:bg-[#EAE6DF]"
                    >
                      <option value="">General (111005 / Caja)</option>
                      {bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bank_name} ****{String(b.account_number || '').slice(-4)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Fecha del Gasto - Restringido solo a Admin */}
              <div className="space-y-1">
                <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E] flex items-center justify-between">
                  <span>Fecha del Gasto *</span>
                  {!isAdminUser ? (
                    <span className="text-[9px] text-[#D9381E] font-bold flex items-center gap-0.5" title="Solo administradores pueden editar la fecha">
                      <span className="material-symbols-outlined text-[11px]">lock</span>
                      Solo Admin
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#D9381E] font-bold flex items-center gap-1 font-mono">
                      <span className="material-symbols-outlined text-[13px]">history</span>
                      Imputación Histórica
                    </span>
                  )}
                </label>
                <input
                  type="date"
                  required
                  disabled={!isAdminUser}
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className={`w-full border rounded-none p-2.5 text-xs font-mono outline-none ${
                    isAdminUser 
                      ? 'bg-white border-[#E2DFD7] text-[#161616] focus:border-[#161616]' 
                      : 'bg-[#EAE6DF] border-[#E2DFD7] text-[#76746E] cursor-not-allowed'
                  }`}
                />
              </div>

              {/* Notas Adicionales / Detalles */}
              <div className="space-y-1">
                <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#76746E]">Detalles / Notas Adicionales</label>
                <textarea
                  placeholder="Detalles del gasto, número de factura o justificación..."
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] rounded-none p-2.5 text-xs text-[#161616] outline-none resize-none h-16 focus:border-[#161616]"
                />
              </div>

              {!isAdminUser && (
                <p className="text-[10px] text-[#76746E] font-mono italic bg-[#FAF8F5] p-2 border border-[#E2DFD7]">
                  ℹ️ Puedes editar el tipo (fijo/ocasional), concepto, categoría y detalles. Para modificar la fecha o el valor, contacta a un usuario Administrador.
                </p>
              )}

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2DFD7]">
                <button
                  type="button"
                  onClick={() => setEditingExpense(null)}
                  className="px-4 py-2 border border-[#E2DFD7] bg-white text-[#161616] font-mono font-bold text-xs rounded-none hover:bg-[#FAF8F5] cursor-pointer uppercase tracking-wider"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 bg-[#D9381E] hover:bg-[#b82e18] text-white font-mono font-bold text-xs rounded-none cursor-pointer shadow-xs transition-colors flex items-center gap-1.5 border-0 uppercase tracking-wider"
                >
                  {savingEdit ? (
                    <><span className="material-symbols-outlined text-[16px] animate-spin">sync</span> Guardando...</>
                  ) : (
                    <><span className="material-symbols-outlined text-[16px]">save</span> Guardar Cambios</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <TreasuryTransferModal
        clientId={clientId}
        isOpen={isTransferModalOpen}
        onClose={() => setIsTransferModalOpen(false)}
        onSuccess={fetchExpenses}
      />
    </div>
  );
};

