import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BottomSheet } from '@astryxdesign/core';
import {
  fetchAuxiliaryBillingData,
  fetchInvoiceDetailApi,
  fetchInvoices,
  generateElectronicInvoiceApi,
  quickCreateCustomerApi,
  scanSkuApi,
} from '../../../modulos/Facturacion/functions/invoiceApi';
import {
  loadCatalogSnapshot,
  refreshServerClockAnchor,
  saveCatalogSnapshot,
  submitInvoiceWithOfflineFallback,
} from '../../../modulos/Facturacion/functions/offlinePosDb';
import { OfflineSyncBanner } from '../../../modulos/Facturacion/components/OfflineSyncBanner';
import {
  calculateCreditDueDate,
  calculateInvoiceTotals,
  formatPrice,
  getDefaultFirstDueDate,
  getItemSubtotal,
  getNextInvoiceNumber,
} from '../../../modulos/Facturacion/functions/invoiceCalculators';
import {
  DEFAULT_LENS_SERVICE_NAME,
  OpticaItemFields,
  type OpticaLensField,
} from '../../../modulos/Facturacion/verticals/optica/OpticaBillingFields';
import { QuickCustomerModal } from '../../../modulos/Facturacion/modals/QuickCustomerModal';
import type {
  BankAccountOption,
  Invoice,
  InvoiceItemInput,
  Product,
} from '../../../modulos/Facturacion/types/invoice.types';
import { isBillingReadOnlyRole } from '../../../utils/roleAccess';
import { getPaymentMethodMeta } from '../../../utils/paymentMethodBadge';
import { formatLocalDate, getClientTimeZone } from '../../../utils/dateTime';
import { generateInvoiceHtml, type InvoicePrintFormat } from '../../../utils/invoicePrintGenerator';

interface MobileBillingViewProps {
  clientId: string;
  clientData?: any;
  activeUserName?: string;
}

type MobileBillingStep = 1 | 2 | 3 | 4;

const EMPTY_INVENTORY_ITEM = (): InvoiceItemInput => ({
  productId: '',
  categoryId: '',
  productSearch: '',
  quantity: 1,
  price: 0,
  discountPercentage: 0,
  productType: 'inventory',
  productName: '',
  lensDesign: '',
  lensMaterial: '',
  lensTreatment: '',
});

const PAYMENT_OPTIONS: Array<{
  key: 'efectivo' | 'transferencia' | 'tarjeta_debito' | 'tarjeta_credito' | 'credito' | 'sistecredito' | 'addi';
  label: string;
  icon: string;
}> = [
  { key: 'efectivo', label: 'Efectivo', icon: 'payments' },
  { key: 'transferencia', label: 'Transferencia', icon: 'account_balance' },
  { key: 'tarjeta_debito', label: 'T. Débito', icon: 'credit_card' },
  { key: 'tarjeta_credito', label: 'T. Crédito', icon: 'credit_score' },
  { key: 'credito', label: 'Crédito / Cuotas', icon: 'calendar_month' },
  { key: 'sistecredito', label: 'Sistecrédito', icon: 'verified' },
  { key: 'addi', label: 'Addi', icon: 'bolt' },
];

export const MobileBillingView: React.FC<MobileBillingViewProps> = ({
  clientId,
  clientData,
  activeUserName,
}) => {
  const readOnly = isBillingReadOnlyRole();
  const isOptica = !clientData?.category || clientData?.category === 'optica';
  const clientTz = getClientTimeZone(clientData?.country, clientData?.timezone);

  const [viewMode, setViewMode] = useState<'new' | 'history'>('new');
  const [step, setStep] = useState<MobileBillingStep>(1);

  // Datos maestros
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccountOption[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [storeProfile, setStoreProfile] = useState<any>(clientData || null);
  const [loadingInit, setLoadingInit] = useState(true);

  // Paso 1: Comprobante y Cliente
  const [invoiceNumber, setInvoiceNumber] = useState('F-1001');
  const [issueDate, setIssueDate] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
  );
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerDocType, setCustomerDocType] = useState('CC');
  const [customerDocNum, setCustomerDocNum] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerQuery, setCustomerQuery] = useState('');

  // Quick Customer Modal compartido
  const [isQuickCustOpen, setIsQuickCustOpen] = useState(false);
  const [quickCustType, setQuickCustType] = useState<'persona' | 'empresa'>('persona');
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustLastName, setQuickCustLastName] = useState('');
  const [quickCustDocType, setQuickCustDocType] = useState('CC');
  const [quickCustDocNum, setQuickCustDocNum] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');
  const [quickCustEmail, setQuickCustEmail] = useState('');
  const [quickCustAddress, setQuickCustAddress] = useState('');
  const [quickCustSaving, setQuickCustSaving] = useState(false);
  const [quickCustError, setQuickCustError] = useState<string | null>(null);

  // Paso 2: Ítems & Escáner
  const [barcodeInput, setBarcodeInput] = useState('');
  const [selectedItems, setSelectedItems] = useState<InvoiceItemInput[]>([]);
  const [itemSearchIdx, setItemSearchIdx] = useState<number | null>(null);

  // Paso 3: Pago & Entrega
  const [paymentMethod, setPaymentMethod] = useState<
    'efectivo' | 'transferencia' | 'tarjeta_debito' | 'tarjeta_credito' | 'credito' | 'sistecredito' | 'addi'
  >('efectivo');
  const [selectedBankId, setSelectedBankId] = useState('');
  const [customBankName, setCustomBankName] = useState('');
  const [abono, setAbono] = useState('0');
  const [abonoPaymentMethod, setAbonoPaymentMethod] = useState<
    'efectivo' | 'transferencia' | 'tarjeta_debito' | 'tarjeta_credito' | 'sistecredito' | 'addi'
  >('efectivo');
  const [abonoBankAccountId, setAbonoBankAccountId] = useState('');
  const [installmentsCount, setInstallmentsCount] = useState<number>(3);
  const [installmentFrequency, setInstallmentFrequency] = useState<'semanal' | 'quincenal' | 'mensual'>('mensual');
  const [firstDueDate, setFirstDueDate] = useState(() => getDefaultFirstDueDate('mensual'));
  const [deliveryMethod, setDeliveryMethod] = useState<'local' | 'domicilio'>('local');
  const [deliveryFee, setDeliveryFee] = useState('0');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [sellerEmployeeId, setSellerEmployeeId] = useState(
    () => localStorage.getItem('employee_id') || localStorage.getItem('emp_id') || ''
  );
  const [notes, setNotes] = useState('');

  // Envío / Éxito / Historial
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [createdSuccessInvoice, setCreatedSuccessInvoice] = useState<any | null>(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const [selectedHistoryInv, setSelectedHistoryInv] = useState<Invoice | null>(null);
  const [historyDetail, setHistoryDetail] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [sendingDianId, setSendingDianId] = useState<string | null>(null);
  const [dianFeedback, setDianFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAllData = useCallback(async (signal?: AbortSignal) => {
    try {
      setLoadingInit(true);
      const [invData, auxResults] = await Promise.all([
        fetchInvoices(clientId, signal).catch(() => ({ success: false })),
        fetchAuxiliaryBillingData(clientId, signal),
      ]);

      const [prodRes, crmRes, clientRes, bankRes, empRes] = auxResults;
      const fetchedProducts = prodRes.status === 'fulfilled' && prodRes.value?.success ? prodRes.value.products || [] : null;
      const fetchedCustomers = crmRes.status === 'fulfilled' && crmRes.value?.success ? crmRes.value.customers || [] : null;
      const fetchedProfile =
        clientRes.status === 'fulfilled' && clientRes.value?.success
          ? clientRes.value.data || clientRes.value.client || null
          : null;
      const fetchedBanks = bankRes.status === 'fulfilled' && bankRes.value?.success ? bankRes.value.accounts || [] : null;
      const fetchedEmps = empRes.status === 'fulfilled' && empRes.value?.success ? empRes.value.employees || [] : null;

      if (invData?.success && Array.isArray(invData.invoices)) {
        setInvoices(invData.invoices);
        setInvoiceNumber((prev) => (prev === 'F-1001' ? getNextInvoiceNumber(invData.invoices) : prev));
      }
      if (fetchedProducts) setProducts(fetchedProducts);
      if (fetchedCustomers) setCustomers(fetchedCustomers);
      if (fetchedProfile) setStoreProfile((prev: any) => fetchedProfile || prev);
      if (fetchedBanks) {
        setBankAccounts(fetchedBanks);
        if (fetchedBanks.length > 0) {
          setSelectedBankId((prev) => prev || fetchedBanks[0].id);
        }
      }
      if (fetchedEmps) setEmployees(fetchedEmps);

      // Persistir snapshot en IndexedDB cuando hay red para operar sin conexión
      if (fetchedProducts || fetchedCustomers) {
        const nextNum = invData?.success && Array.isArray(invData.invoices)
          ? getNextInvoiceNumber(invData.invoices)
          : 'F-1001';
        void saveCatalogSnapshot({
          clientId,
          updatedAt: new Date().toISOString(),
          products: fetchedProducts || [],
          customers: fetchedCustomers || [],
          bankAccounts: fetchedBanks || [],
          employees: fetchedEmps || [],
          storeProfile: fetchedProfile || clientData || null,
          nextInvoiceNumber: nextNum,
        });
        void refreshServerClockAnchor(clientId);
      } else {
        // Sin señal: cargar catálogo y clientes desde IndexedDB
        const snap = await loadCatalogSnapshot(clientId);
        if (snap) {
          setProducts((prev) => (prev.length > 0 ? prev : snap.products || []));
          setCustomers((prev) => (prev.length > 0 ? prev : snap.customers || []));
          setBankAccounts((prev) => (prev.length > 0 ? prev : snap.bankAccounts || []));
          setEmployees((prev) => (prev.length > 0 ? prev : snap.employees || []));
          if (snap.storeProfile) setStoreProfile((prev: any) => prev || snap.storeProfile);
          if (snap.nextInvoiceNumber) setInvoiceNumber((prev) => (prev === 'F-1001' ? snap.nextInvoiceNumber : prev));
        }
      }
    } finally {
      setLoadingInit(false);
    }
  }, [clientId, clientData]);

  useEffect(() => {
    const controller = new AbortController();
    loadAllData(controller.signal);
    return () => controller.abort();
  }, [loadAllData]);

  const totals = useMemo(
    () =>
      calculateInvoiceTotals({
        selectedItems,
        category: storeProfile?.category || clientData?.category,
        taxRegime: storeProfile?.tax_regime || clientData?.tax_regime,
        deliveryMethod,
        deliveryFee,
      }),
    [selectedItems, storeProfile, clientData, deliveryMethod, deliveryFee]
  );

  const matchingCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter((c) => {
        const text = `${c.name || ''} ${c.last_name || ''} ${c.document_number || ''} ${c.phone || ''}`.toLowerCase();
        return text.includes(q);
      })
      .slice(0, 8);
  }, [customers, customerQuery]);

  const buildProductSuggestions = useCallback(
    (queryStr: string) => {
      const terms = queryStr.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if (terms.length === 0) return [];
      const suggestions: any[] = [];
      for (const p of products) {
        if (Array.isArray(p.variants) && p.variants.length > 0) {
          for (const v of p.variants) {
            const varName = v.variant_name || v.name || v.color || v.options || '';
            const searchable = `${p.name || ''} ${varName} ${v.sku || p.sku || ''} ${p.brand || ''} ${p.model || ''}`.toLowerCase();
            if (terms.every((t) => searchable.includes(t))) {
              suggestions.push({
                productId: p.id,
                variantId: v.id || v.variant_id,
                variantName: varName,
                displayName: varName ? `${p.name} - ${varName}` : p.name,
                stock: v.stock !== undefined && v.stock !== null ? Number(v.stock) : p.stock,
                price: v.price ? Number(v.price) : Number(p.price),
                discountPercentage: p.promo_discount ? Number(p.promo_discount) : 0,
                categoryId: p.category_id || '',
                taxType: p.tax_type || undefined,
                taxRate: p.tax_rate !== undefined && p.tax_rate !== null ? Number(p.tax_rate) : undefined,
                taxIncluded: p.tax_included !== undefined && p.tax_included !== null ? Boolean(p.tax_included) : undefined,
              });
            }
          }
        } else {
          const searchable = `${p.name || ''} ${p.sku || ''} ${p.brand || ''} ${p.model || ''} ${p.color || ''}`.toLowerCase();
          if (terms.every((t) => searchable.includes(t))) {
            suggestions.push({
              productId: p.id,
              displayName: p.color ? `${p.name} (${p.color})` : p.name,
              stock: p.stock,
              price: Number(p.price),
              discountPercentage: p.promo_discount ? Number(p.promo_discount) : 0,
              categoryId: p.category_id || '',
              taxType: p.tax_type || undefined,
              taxRate: p.tax_rate !== undefined && p.tax_rate !== null ? Number(p.tax_rate) : undefined,
              taxIncluded: p.tax_included !== undefined && p.tax_included !== null ? Boolean(p.tax_included) : undefined,
            });
          }
        }
        if (suggestions.length >= 12) break;
      }
      return suggestions.slice(0, 12);
    },
    [products]
  );

  const handleSelectCustomer = (c: any) => {
    setCustomerId(c.id || null);
    setCustomerName(`${c.name || ''} ${c.last_name || ''}`.trim());
    setCustomerDocType(c.document_type || 'CC');
    setCustomerDocNum(c.document_number || '');
    setCustomerPhone(c.phone || '');
    setCustomerEmail(c.email || '');
    setCustomerAddress(c.address || '');
    setCustomerQuery('');
    setFormError('');
  };

  const handleUseConsumidorFinal = () => {
    setCustomerId(null);
    setCustomerName('Consumidor Final');
    setCustomerDocType('CC');
    setCustomerDocNum('222222222222');
    setCustomerPhone('3000000000');
    setCustomerEmail('');
    setCustomerAddress('');
    setCustomerQuery('');
  };

  const handleQuickCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickCustError(null);
    if (!quickCustName.trim()) {
      setQuickCustError('Ingresa al menos el nombre del cliente.');
      return;
    }
    try {
      setQuickCustSaving(true);
      const data = await quickCreateCustomerApi(clientId, {
        customer_type: quickCustType,
        name: quickCustName.trim(),
        last_name: quickCustLastName.trim(),
        document_type: quickCustDocType,
        document_number: quickCustDocNum.trim() || undefined,
        phone: quickCustPhone.trim() || '3000000000',
        email: quickCustEmail.trim() || undefined,
        address: quickCustAddress.trim() || undefined,
      });
      if (!data?.success) {
        setQuickCustError(data?.error || 'No se pudo guardar el cliente.');
        return;
      }
      if (data.customer) {
        setCustomers((prev) => [data.customer, ...prev]);
        handleSelectCustomer(data.customer);
      }
      setIsQuickCustOpen(false);
    } catch (err: any) {
      setQuickCustError(err?.message || 'Error guardando cliente.');
    } finally {
      setQuickCustSaving(false);
    }
  };

  const handleBarcodeLookup = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = barcodeInput.trim();
    if (!code) return;
    try {
      const codeLower = code.toLowerCase();
      let p: any = null;
      let v: any = null;
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        const res = await scanSkuApi(clientId, code).catch(() => null);
        if (res?.success && res.product) {
          p = res.product;
          v = res.variant;
        }
      }
      if (!p) {
        for (const prod of products) {
          if (String(prod.sku || '').toLowerCase() === codeLower) {
            p = prod;
            break;
          }
          if (Array.isArray(prod.variants)) {
            const matchedVar = prod.variants.find((vr: any) => String(vr.sku || '').toLowerCase() === codeLower);
            if (matchedVar) {
              p = prod;
              v = matchedVar;
              break;
            }
          }
        }
      }
      if (p) {
        setSelectedItems((prev) => [
          ...prev,
          {
            productId: p.id,
            variantId: v?.id,
            variantName: v?.variant_name || v?.color || '',
            categoryId: p.category_id || '',
            productSearch: v ? `${p.name} - ${v.variant_name || v.color}` : p.name,
            quantity: 1,
            price: v?.price ? Number(v.price) : Number(p.price || 0),
            discountPercentage: p.promo_discount ? Number(p.promo_discount) : 0,
            productType: 'inventory',
            productName: v ? `${p.name} - ${v.variant_name || v.color}` : p.name,
            lensDesign: '',
            lensMaterial: '',
            lensTreatment: '',
            taxType: p.tax_type || undefined,
            taxRate: p.tax_rate !== undefined && p.tax_rate !== null ? Number(p.tax_rate) : undefined,
            taxIncluded: p.tax_included !== undefined && p.tax_included !== null ? Boolean(p.tax_included) : undefined,
          },
        ]);
        setBarcodeInput('');
        setFormError('');
      } else {
        setFormError(`No se encontró código/SKU "${code}" en esta sede.`);
      }
    } catch {
      setFormError('Error escaneando código.');
    }
  };

  const handleAddLensItem = () => {
    setSelectedItems((prev) => [
      ...prev,
      {
        ...EMPTY_INVENTORY_ITEM(),
        productType: 'lens',
        productName: DEFAULT_LENS_SERVICE_NAME,
      },
    ]);
  };

  const handleUpdateItemField = (index: number, field: keyof InvoiceItemInput | OpticaLensField, value: any) => {
    setSelectedItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  };

  const handlePickSuggestion = (index: number, sug: any) => {
    setSelectedItems((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              productId: sug.productId,
              variantId: sug.variantId,
              variantName: sug.variantName || '',
              categoryId: sug.categoryId || '',
              productSearch: sug.displayName,
              productName: sug.displayName,
              price: sug.price,
              discountPercentage: sug.discountPercentage || 0,
              taxType: sug.taxType,
              taxRate: sug.taxRate,
              taxIncluded: sug.taxIncluded,
            }
          : item
      )
    );
    setItemSearchIdx(null);
  };

  const handleGoNextStep = () => {
    setFormError('');
    if (step === 1) {
      if (!customerName.trim()) {
        setFormError('Selecciona un cliente, usa Consumidor Final o crea uno rápido.');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      const validItems = selectedItems.filter(
        (it) => it.productType === 'lens' || (it.productId && it.quantity > 0)
      );
      if (validItems.length === 0) {
        setFormError('Agrega al menos un producto o servicio de lentes.');
        return;
      }
      setStep(3);
      return;
    }
    if (step === 3) {
      if (deliveryMethod === 'domicilio' && !customerAddress.trim()) {
        setFormError('Ingresa la dirección de entrega para modalidad Domicilio.');
        return;
      }
      setStep(4);
    }
  };

  const handleSubmitInvoice = async () => {
    if (readOnly || submitting) return;
    setFormError('');

    const validItems = selectedItems.filter(
      (it) => it.productType === 'lens' || (it.productId && it.quantity > 0)
    );
    if (validItems.length === 0) {
      setFormError('Agrega al menos un artículo o lente válido.');
      return;
    }

    const chosenBank = bankAccounts.find((b) => b.id === selectedBankId);
    const chosenEmp = employees.find((e) => e.id === sellerEmployeeId);
    const computedDue =
      paymentMethod === 'credito'
        ? calculateCreditDueDate(firstDueDate, installmentsCount, installmentFrequency)
        : issueDate;

    try {
      setSubmitting(true);
      const payload = {
        invoiceNumber: invoiceNumber.trim() || getNextInvoiceNumber(invoices),
        issueDate,
        customerId: customerId || undefined,
        customerName: customerName.trim() || 'Consumidor Final',
        customerPhone: customerPhone.trim() || '3000000000',
        customerDocumentType: customerDocType || 'CC',
        customerDocumentNumber: customerDocNum.trim() || '222222222222',
        customerEmail: customerEmail.trim() || undefined,
        customerAddress: customerAddress.trim() || undefined,
        totalAmount: totals.totalAmount,
        dueDate: computedDue,
        paymentMethod,
        transferBank:
          paymentMethod === 'transferencia'
            ? chosenBank?.bank_name || customBankName.trim() || 'Transferencia'
            : undefined,
        transferDestinationAccount:
          paymentMethod === 'transferencia' && chosenBank ? chosenBank.account_number : undefined,
        bankAccountId: paymentMethod === 'transferencia' && selectedBankId ? selectedBankId : undefined,
        installmentsCount: paymentMethod === 'credito' ? installmentsCount : 1,
        installmentFrequency: paymentMethod === 'credito' ? installmentFrequency : undefined,
        abono: paymentMethod === 'credito' ? parseFloat(abono || '0') || 0 : 0,
        abonoPaymentMethod: paymentMethod === 'credito' ? abonoPaymentMethod : undefined,
        abonoBankAccountId:
          paymentMethod === 'credito' && abonoPaymentMethod === 'transferencia' && abonoBankAccountId
            ? abonoBankAccountId
            : undefined,
        firstDueDate: paymentMethod === 'credito' ? firstDueDate : undefined,
        deliveryMethod,
        deliveryFee: deliveryMethod === 'domicilio' ? parseFloat(deliveryFee || '0') || 0 : 0,
        deliveryAddress: deliveryMethod === 'domicilio' ? customerAddress.trim() || undefined : undefined,
        deliveryDate: deliveryMethod === 'domicilio' ? deliveryDate || issueDate : undefined,
        sellerEmployeeId: sellerEmployeeId || undefined,
        sellerName: chosenEmp
          ? `${chosenEmp.name || ''} ${chosenEmp.last_name || ''}`.trim()
          : activeUserName || undefined,
        notes: notes.trim() || undefined,
        items: validItems.map((it) => ({
          productId: it.productId || null,
          variantId: it.variantId || null,
          variantName: it.variantName || null,
          quantity: Number(it.quantity) || 1,
          price: Number(it.price) || 0,
          discountPercentage: Number(it.discountPercentage) || 0,
          productType: it.productType,
          productName: it.productName || DEFAULT_LENS_SERVICE_NAME,
          lensDesign: it.lensDesign || null,
          lensMaterial: it.lensMaterial || null,
          lensTreatment: it.lensTreatment || null,
          taxType: it.taxType,
          taxRate: it.taxRate,
          taxIncluded: it.taxIncluded,
        })),
      };

      const res = await submitInvoiceWithOfflineFallback(clientId, payload);
      if (!res?.success) {
        setFormError(res?.error || 'No se pudo emitir la factura.');
        return;
      }

      setCreatedSuccessInvoice({
        ...(res.invoice || { invoice_number: payload.invoiceNumber, total_amount: totals.totalAmount }),
        isOfflineQueued: Boolean(res.offlineQueued),
      });
      setSelectedItems([]);
      setCustomerId(null);
      setCustomerName('');
      setCustomerDocNum('');
      setCustomerPhone('');
      setAbono('0');
      setNotes('');
      setStep(1);
      setInvoiceNumber(getNextInvoiceNumber([...(res.invoice ? [res.invoice] : []), ...invoices]));
      loadAllData();
    } catch (err: any) {
      setFormError(err?.message || 'Error de conexión al emitir factura.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenHistoryInvoice = async (inv: Invoice) => {
    setSelectedHistoryInv(inv);
    setLoadingDetail(true);
    setHistoryDetail(null);
    try {
      const res = await fetchInvoiceDetailApi(clientId, inv.id);
      if (res?.success) setHistoryDetail(res);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handlePrintFromMobile = (inv: Invoice, detail: any, format: InvoicePrintFormat) => {
    const html = generateInvoiceHtml({
      format,
      store: {
        name: storeProfile?.name || clientData?.name,
        nit: storeProfile?.nit,
        address: storeProfile?.address,
        phoneNumber: storeProfile?.phone_number,
        logo_url: storeProfile?.logo_url,
        invoiceFooter: storeProfile?.invoice_footer,
        category: storeProfile?.category,
      },
      invoice: {
        invoice_number: inv.invoice_number,
        created_at: inv.created_at,
        customer_name: inv.customer_name,
        customer_document_number: inv.customer_document_number,
        customer_phone: inv.customer_phone,
        customer_email: inv.customer_email,
        customer_address: inv.customer_address || undefined,
        payment_method: inv.payment_method || undefined,
        status: inv.status,
        total_amount: inv.total_amount,
        subtotal_amount: detail?.invoice?.subtotal_amount,
        delivery_fee: inv.delivery_fee,
        tax_amount: detail?.invoice?.tax_amount,
        tip_amount: detail?.invoice?.tip_amount,
        notes: detail?.invoice?.notes || undefined,
        items: detail?.items || [],
        installments: detail?.installments || [],
      },
    });
    const w = window.open('', '_blank', 'width=850,height=900');
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
      setTimeout(() => w.print(), 350);
    }
  };

  const handleSendWhatsapp = (inv: Invoice) => {
    const digits = String(inv.customer_phone || '').replace(/\D/g, '');
    if (!digits) return;
    const msg = encodeURIComponent(
      `Hola ${inv.customer_name || ''}, aquí tienes tu comprobante #${inv.invoice_number} por valor de ${formatPrice(inv.total_amount)} en ${storeProfile?.name || clientData?.name || 'nuestra tienda'}.`
    );
    window.open(`https://wa.me/${digits.length === 10 ? `57${digits}` : digits}?text=${msg}`, '_blank', 'noopener');
  };

  const filteredInvoices = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return invoices
      .filter((inv) => {
        if (!q) return true;
        return `${inv.invoice_number || ''} ${inv.customer_name || ''} ${inv.customer_phone || ''}`.toLowerCase().includes(q);
      })
      .slice(0, 40);
  }, [invoices, historyQuery]);

  return (
    <div className="space-y-3.5 select-text">
      <OfflineSyncBanner clientId={clientId} onSynced={() => void loadAllData()} />

      {/* Selector superior exclusivo móvil: Nueva Venta vs Facturas */}
      <div className="grid grid-cols-2 gap-1.5 bg-[#E7E5DE] p-1 rounded-2xl">
        <button
          type="button"
          onClick={() => setViewMode('new')}
          className={`py-2.5 rounded-xl text-xs font-extrabold border-0 cursor-pointer transition flex items-center justify-center gap-1.5 ${
            viewMode === 'new' ? 'bg-[#121417] text-white shadow-xs' : 'bg-transparent text-[#4B5563]'
          }`}
        >
          <span className="material-symbols-outlined text-[16px]">receipt_long</span>
          <span>Nueva Venta</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode('history')}
          className={`py-2.5 rounded-xl text-xs font-extrabold border-0 cursor-pointer transition flex items-center justify-center gap-1.5 ${
            viewMode === 'history' ? 'bg-[#121417] text-white shadow-xs' : 'bg-transparent text-[#4B5563]'
          }`}
        >
          <span className="material-symbols-outlined text-[16px]">history</span>
          <span>Facturas ({invoices.length})</span>
        </button>
      </div>

      {readOnly && (
        <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-2xl px-3.5 py-2.5 text-xs text-[#92400E] font-semibold">
          Tu perfil está en modo solo lectura para facturación.
        </div>
      )}

      {viewMode === 'new' ? (
        <div className="space-y-3.5">
          {createdSuccessInvoice && (
            <div className="bg-[#ECFDF5] border-[1.5px] border-[#10B981] rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <strong className="text-sm font-extrabold text-[#065F46]">
                  {createdSuccessInvoice.isOfflineQueued
                    ? `Factura #${createdSuccessInvoice.invoice_number} guardada en cola Offline`
                    : `Factura #${createdSuccessInvoice.invoice_number} emitida`}
                </strong>
                <button
                  type="button"
                  onClick={() => setCreatedSuccessInvoice(null)}
                  className="text-xs font-bold text-[#065F46] bg-transparent border-0 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <p className="text-xs text-[#047857]">
                Total registrado: <strong>{formatPrice(createdSuccessInvoice.total_amount)}</strong>
                {createdSuccessInvoice.isOfflineQueued
                  ? ' · Se enviará al servidor automáticamente cuando regrese el internet.'
                  : ''}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreatedSuccessInvoice(null);
                    setViewMode('history');
                  }}
                  className="flex-1 py-2 rounded-xl bg-[#059669] text-white font-bold text-xs border-0 cursor-pointer"
                >
                  Ver / Imprimir Factura
                </button>
              </div>
            </div>
          )}

          {/* Stepper 4 pasos reales en grid-cols-4 (100% visible en 390px, cero cortes) */}
          <div className="grid grid-cols-4 gap-1">
            {[
              { n: 1 as MobileBillingStep, label: '1.Cliente' },
              { n: 2 as MobileBillingStep, label: `2.Ítems(${selectedItems.length})` },
              { n: 3 as MobileBillingStep, label: '3.Pago' },
              { n: 4 as MobileBillingStep, label: '4.Emitir' },
            ].map((s) => (
              <button
                key={s.n}
                type="button"
                onClick={() => {
                  setFormError('');
                  setStep(s.n);
                }}
                className={`py-2 px-1 rounded-xl text-[11px] font-extrabold border text-center cursor-pointer truncate transition ${
                  step === s.n
                    ? 'bg-[#D9381E] text-white border-[#D9381E] shadow-xs'
                    : step > s.n
                    ? 'bg-[#EAE6DF] text-[#121417] border-[#E2DFD7]'
                    : 'bg-white text-[#5F5C55] border-[#E2DFD7]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {formError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] rounded-2xl px-3.5 py-2.5 text-xs font-semibold">
              {formError}
            </div>
          )}

          {/* PASO 1: CLIENTE */}
          {step === 1 && (
            <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-4 space-y-3.5 shadow-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10.5px] font-bold uppercase text-[#6B7280] block mb-1">Nº Factura</label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3 py-2.5 text-base font-mono font-bold text-[#121417] outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-bold uppercase text-[#6B7280] block mb-1">Fecha</label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3 py-2.5 text-base font-mono text-[#121417] outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10.5px] font-bold uppercase text-[#6B7280]">
                    Buscar Cliente / Paciente
                  </label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={handleUseConsumidorFinal}
                      className="px-2 py-1 rounded-lg bg-[#F3F4F6] text-[#121417] text-[10.5px] font-bold border-0 cursor-pointer"
                    >
                      Consumidor Final
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickCustError(null);
                        setQuickCustName(customerQuery.trim());
                        setIsQuickCustOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#121417] text-white text-[10.5px] font-bold border-0 cursor-pointer"
                    >
                      + Nuevo
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={customerQuery}
                  onChange={(e) => setCustomerQuery(e.target.value)}
                  placeholder="Nombre, cédula o celular..."
                  className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-base text-[#121417] outline-none focus:border-[#121417]"
                />

                {matchingCustomers.length > 0 && (
                  <div className="border border-[#E3E1DA] rounded-xl divide-y divide-[#F3F4F6] max-h-48 overflow-y-auto">
                    {matchingCustomers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectCustomer(c)}
                        className="w-full text-left px-3 py-2.5 bg-white hover:bg-[#FAF9F6] border-0 cursor-pointer flex justify-between items-center gap-2"
                      >
                        <div className="min-w-0">
                          <strong className="text-xs font-extrabold text-[#121417] block truncate">
                            {c.name} {c.last_name || ''}
                          </strong>
                          <span className="text-[11px] text-[#6B7280] block truncate">
                            {c.document_number || 'Sin doc'} · {c.phone || 'Sin tel'}
                          </span>
                        </div>
                        <span className="material-symbols-outlined text-[18px] text-[#D9381E]">add_circle</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Datos editables del cliente seleccionado */}
              <div className="bg-[#FAF9F6] border border-[#E3E1DA] rounded-xl p-3 space-y-2.5">
                <span className="text-[10px] font-extrabold uppercase text-[#6B7280] block">
                  Datos para esta Factura
                </span>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nombre completo *"
                  className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3 py-2 text-base font-semibold text-[#121417] outline-none"
                />
                <div className="grid grid-cols-[90px_1fr] gap-2">
                  <select
                    value={customerDocType}
                    onChange={(e) => setCustomerDocType(e.target.value)}
                    className="bg-white border border-[#D4CFC5] rounded-xl px-2 py-2 text-base text-[#121417] outline-none"
                  >
                    <option value="CC">CC</option>
                    <option value="NIT">NIT</option>
                    <option value="CE">CE</option>
                    <option value="TI">TI</option>
                  </select>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={customerDocNum}
                    onChange={(e) => setCustomerDocNum(e.target.value)}
                    placeholder="Documento / NIT"
                    className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3 py-2 text-base font-mono text-[#121417] outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Celular / WhatsApp"
                    className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3 py-2 text-base text-[#121417] outline-none"
                  />
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="Correo (opcional)"
                    className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3 py-2 text-base text-[#121417] outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* PASO 2: PRODUCTOS & LENTES */}
          {step === 2 && (
            <div className="space-y-3">
              <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-3.5 space-y-2.5 shadow-xs">
                <input
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  onKeyDown={handleBarcodeLookup}
                  placeholder="Escanear código de barras o SKU + Enter..."
                  className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-base font-mono text-[#121417] outline-none focus:border-[#121417]"
                />
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedItems((prev) => [...prev, EMPTY_INVENTORY_ITEM()]);
                      setItemSearchIdx(selectedItems.length);
                    }}
                    className="w-full py-2.5 rounded-xl bg-[#FAF9F6] border-[1.5px] border-[#121417] text-[#121417] font-extrabold text-xs uppercase cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[18px]">add_shopping_cart</span>
                    <span>+ Agregar Producto del Inventario</span>
                  </button>
                  {isOptica && (
                    <button
                      type="button"
                      onClick={handleAddLensItem}
                      className="w-full py-2.5 rounded-xl bg-[#121417] text-white font-extrabold text-xs uppercase border-0 cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[18px]">visibility</span>
                      <span>+ Agregar Servicio de Lentes (Laboratorio)</span>
                    </button>
                  )}
                </div>
              </div>

              {selectedItems.map((item, idx) => {
                const suggestions =
                  itemSearchIdx === idx && item.productType === 'inventory' && !item.productId
                    ? buildProductSuggestions(item.productSearch)
                    : [];
                return (
                  <div
                    key={idx}
                    className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-3.5 space-y-2.5 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#F3F4F6] text-[#374151]">
                        {item.productType === 'lens' ? 'Servicio Lentes' : `Ítem #${idx + 1}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-xs font-bold text-[#D9381E] bg-transparent border-0 cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>

                    {item.productType === 'lens' ? (
                      <>
                        <input
                          type="text"
                          value={item.productName || DEFAULT_LENS_SERVICE_NAME}
                          onChange={(e) => handleUpdateItemField(idx, 'productName', e.target.value)}
                          className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3 py-2 text-base font-bold text-[#121417] outline-none"
                        />
                        <OpticaItemFields
                          item={item}
                          index={idx}
                          handleItemChange={(i, f, val) => handleUpdateItemField(i, f, val)}
                        />
                      </>
                    ) : (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={item.productSearch}
                          onFocus={() => setItemSearchIdx(idx)}
                          onChange={(e) => {
                            setItemSearchIdx(idx);
                            handleUpdateItemField(idx, 'productSearch', e.target.value);
                            if (item.productId) handleUpdateItemField(idx, 'productId', '');
                          }}
                          placeholder="Buscar montura, producto, marca o SKU..."
                          className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3 py-2.5 text-base font-semibold text-[#121417] outline-none"
                        />
                        {suggestions.length > 0 && (
                          <div className="border border-[#E3E1DA] rounded-xl divide-y divide-[#F3F4F6] max-h-44 overflow-y-auto">
                            {suggestions.map((sug, sIdx) => (
                              <button
                                key={`${sug.productId}-${sug.variantId || sIdx}`}
                                type="button"
                                onClick={() => handlePickSuggestion(idx, sug)}
                                className="w-full text-left px-3 py-2 bg-white hover:bg-[#FAF9F6] border-0 cursor-pointer flex justify-between items-center gap-2"
                              >
                                <span className="text-xs font-bold text-[#121417] truncate">{sug.displayName}</span>
                                <span className="text-[11px] font-mono font-bold text-[#15803D] shrink-0">
                                  {formatPrice(sug.price)} · Stk {sug.stock ?? 0}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#6B7280] block mb-1">Cant.</label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          value={item.quantity}
                          onChange={(e) => handleUpdateItemField(idx, 'quantity', Math.max(1, parseInt(e.target.value || '1', 10)))}
                          className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-2.5 py-2 text-base font-mono font-bold text-center outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#6B7280] block mb-1">Precio ($)</label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          value={item.price}
                          onChange={(e) => handleUpdateItemField(idx, 'price', parseFloat(e.target.value || '0') || 0)}
                          className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-2.5 py-2 text-base font-mono font-bold text-right outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#6B7280] block mb-1">% Desc.</label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          max="100"
                          value={item.discountPercentage}
                          onChange={(e) =>
                            handleUpdateItemField(idx, 'discountPercentage', Math.min(100, Math.max(0, parseFloat(e.target.value || '0') || 0)))
                          }
                          className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-2.5 py-2 text-base font-mono font-bold text-center outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex justify-between text-xs pt-1 border-t border-[#F3F4F6]">
                      <span className="text-[#6B7280]">Subtotal línea:</span>
                      <strong className="font-mono text-[#121417]">{formatPrice(getItemSubtotal(item))}</strong>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* PASO 3: PAGO & ENTREGA */}
          {step === 3 && (
            <div className="space-y-3">
              <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-4 space-y-3 shadow-xs">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B7280] block">
                  Medio de Pago
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_OPTIONS.map((pm) => (
                    <button
                      key={pm.key}
                      type="button"
                      onClick={() => setPaymentMethod(pm.key)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center gap-2 cursor-pointer transition ${
                        paymentMethod === pm.key
                          ? 'bg-[#121417] text-white border-[#121417]'
                          : 'bg-[#FAF9F6] text-[#121417] border-[#D4CFC5]'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[17px]">{pm.icon}</span>
                      <span className="truncate">{pm.label}</span>
                    </button>
                  ))}
                </div>

                {paymentMethod === 'transferencia' && (
                  <div className="bg-[#FAF9F6] rounded-xl p-3 space-y-2 border border-[#E3E1DA]">
                    <label className="text-[10.5px] font-bold uppercase text-[#6B7280] block">
                      Cuenta Bancaria Destino
                    </label>
                    <select
                      value={selectedBankId}
                      onChange={(e) => setSelectedBankId(e.target.value)}
                      className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3 py-2.5 text-base text-[#121417] outline-none"
                    >
                      <option value="">-- Banco manual / Nequi / Daviplata --</option>
                      {bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bank_name} ({b.account_number})
                        </option>
                      ))}
                    </select>
                    {!selectedBankId && (
                      <input
                        type="text"
                        value={customBankName}
                        onChange={(e) => setCustomBankName(e.target.value)}
                        placeholder="Ej: Nequi / Bancolombia"
                        className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3 py-2 text-base text-[#121417] outline-none"
                      />
                    )}
                  </div>
                )}

                {paymentMethod === 'credito' && (
                  <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-3 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#9A3412] block mb-1">Abono Inicial ($)</label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          value={abono}
                          onChange={(e) => setAbono(e.target.value)}
                          className="w-full bg-white border border-[#FDBA74] rounded-xl px-2.5 py-2 text-base font-mono font-bold outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#9A3412] block mb-1">Medio Abono</label>
                        <select
                          value={abonoPaymentMethod}
                          onChange={(e) => setAbonoPaymentMethod(e.target.value as any)}
                          className="w-full bg-white border border-[#FDBA74] rounded-xl px-2.5 py-2 text-base outline-none"
                        >
                          <option value="efectivo">Efectivo</option>
                          <option value="transferencia">Transferencia</option>
                          <option value="tarjeta_debito">T. Débito</option>
                          <option value="tarjeta_credito">T. Crédito</option>
                        </select>
                      </div>
                    </div>

                    {Number(abono || 0) > 0 && abonoPaymentMethod === 'transferencia' && bankAccounts.length > 0 && (
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#9A3412] block mb-1">Cuenta Bancaria del Abono</label>
                        <select
                          value={abonoBankAccountId}
                          onChange={(e) => setAbonoBankAccountId(e.target.value)}
                          className="w-full bg-white border border-[#FDBA74] rounded-xl px-2.5 py-2 text-base outline-none"
                        >
                          <option value="">-- Seleccionar banco --</option>
                          {bankAccounts.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.bank_name} ({b.account_number})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#9A3412] block mb-1">Cuotas</label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          max="48"
                          value={installmentsCount}
                          onChange={(e) => setInstallmentsCount(Math.max(1, parseInt(e.target.value || '1', 10)))}
                          className="w-full bg-white border border-[#FDBA74] rounded-xl px-2 py-2 text-base font-mono text-center outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#9A3412] block mb-1">Frecuencia</label>
                        <select
                          value={installmentFrequency}
                          onChange={(e) => setInstallmentFrequency(e.target.value as any)}
                          className="w-full bg-white border border-[#FDBA74] rounded-xl px-2 py-2 text-base outline-none"
                        >
                          <option value="semanal">Semanal</option>
                          <option value="quincenal">Quincenal</option>
                          <option value="mensual">Mensual</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#9A3412] block mb-1">1ra Cuota</label>
                        <input
                          type="date"
                          value={firstDueDate}
                          onChange={(e) => setFirstDueDate(e.target.value)}
                          className="w-full bg-white border border-[#FDBA74] rounded-xl px-2 py-2 text-xs font-mono outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-4 space-y-2.5 shadow-xs">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDeliveryMethod('local')}
                    className={`py-2.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                      deliveryMethod === 'local'
                        ? 'bg-[#121417] text-white border-[#121417]'
                        : 'bg-[#FAF9F6] text-[#121417] border-[#D4CFC5]'
                    }`}
                  >
                    Entrega en Local
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryMethod('domicilio')}
                    className={`py-2.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                      deliveryMethod === 'domicilio'
                        ? 'bg-[#121417] text-white border-[#121417]'
                        : 'bg-[#FAF9F6] text-[#121417] border-[#D4CFC5]'
                    }`}
                  >
                    Domicilio
                  </button>
                </div>

                {deliveryMethod === 'domicilio' && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      placeholder="Dirección exacta de entrega *"
                      className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3 py-2 text-base text-[#121417] outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        value={deliveryFee}
                        onChange={(e) => setDeliveryFee(e.target.value)}
                        placeholder="Valor domicilio"
                        className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3 py-2 text-base font-mono outline-none"
                      />
                      <input
                        type="date"
                        value={deliveryDate}
                        onChange={(e) => setDeliveryDate(e.target.value)}
                        className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3 py-2 text-xs font-mono outline-none"
                      />
                    </div>
                  </div>
                )}

                {employees.length > 0 && (
                  <select
                    value={sellerEmployeeId}
                    onChange={(e) => setSellerEmployeeId(e.target.value)}
                    className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3 py-2.5 text-base text-[#121417] outline-none"
                  >
                    <option value="">-- Asesor / Vendedor (Opcional) --</option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name} {e.last_name || ''}
                      </option>
                    ))}
                  </select>
                )}

                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Observaciones internas / garantía..."
                  className="w-full bg-[#FAF9F6] border border-[#D4CFC5] rounded-xl px-3 py-2.5 text-base text-[#121417] outline-none"
                />
              </div>
            </div>
          )}

          {/* PASO 4: CONFIRMACIÓN & RESUMEN FINAL */}
          {step === 4 && (
            <div className="bg-white border-[1.5px] border-[#E3E1DA] rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
                <strong className="text-sm font-extrabold text-[#121417]">
                  4. Confirmación &amp; Resumen Final
                </strong>
                <span className="material-symbols-outlined text-[#D9381E] text-[22px]">fact_check</span>
              </div>

              <div className="bg-[#FAF8F3] border border-[#E2DFD7] rounded-xl p-3 text-xs space-y-1">
                <span className="font-mono text-[10px] font-bold uppercase text-[#5F5C55] block">
                  Cliente · #{invoiceNumber}
                </span>
                <strong className="text-[#121417] block">{customerName || 'Consumidor Final'}</strong>
                <span className="font-mono text-[11px] text-[#5F5C55] block">
                  {customerDocType}: {customerDocNum || '222222222222'}
                  {customerPhone ? ` · ${customerPhone}` : ''}
                </span>
              </div>

              <div className="bg-[#FAF8F3] border border-[#E2DFD7] rounded-xl p-3 text-xs space-y-2">
                <span className="font-mono text-[10px] font-bold uppercase text-[#5F5C55] block">
                  Ítems ({selectedItems.length})
                </span>
                {selectedItems.length === 0 ? (
                  <span className="text-[#D9381E] font-bold">Sin ítems agregados. Regresa al Paso 2.</span>
                ) : (
                  selectedItems.map((it, idx) => (
                    <div key={idx} className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <strong className="block truncate text-[#121417]">
                          {it.quantity}x {it.productName || it.productSearch || DEFAULT_LENS_SERVICE_NAME}
                        </strong>
                        {it.productType === 'lens' && (
                          <span className="text-[10.5px] text-[#5F5C55] block">
                            {[it.lensDesign, it.lensMaterial, it.lensTreatment].filter(Boolean).join(' · ') || 'Servicio de lentes'}
                          </span>
                        )}
                      </div>
                      <strong className="font-mono text-[#121417] shrink-0">
                        {formatPrice(getItemSubtotal(it))}
                      </strong>
                    </div>
                  ))
                )}
              </div>

              <div className="bg-[#FAF8F3] border border-[#E2DFD7] rounded-xl p-3 text-xs space-y-1">
                <span className="font-mono text-[10px] font-bold uppercase text-[#5F5C55] block">
                  Pago y Logística
                </span>
                <div>
                  <strong>Medio de pago:</strong>{' '}
                  <span className="uppercase">{paymentMethod.replace('_', ' ')}</span>
                  {paymentMethod === 'credito' && Number(abono) > 0
                    ? ` (Abono ${formatPrice(Number(abono))}, ${installmentsCount} cuotas ${installmentFrequency})`
                    : ''}
                </div>
                <div>
                  <strong>Entrega:</strong>{' '}
                  {deliveryMethod === 'domicilio'
                    ? `Domicilio (+${formatPrice(totals.cleanFee)}) · ${customerAddress || 'Sin dirección'}`
                    : 'Retiro en Local'}
                </div>
                {notes.trim() && (
                  <div className="text-[#5F5C55] italic">Obs: {notes.trim()}</div>
                )}
              </div>

              <div className="pt-2 border-t border-[#E2DFD7] space-y-1 text-xs">
                <div className="flex justify-between text-[#5F5C55]">
                  <span>Subtotal ítems</span>
                  <span className="font-mono">{formatPrice(totals.subtotalItems)}</span>
                </div>
                {totals.taxAmount > 0 && (
                  <div className="flex justify-between text-[#5F5C55]">
                    <span>Impuestos</span>
                    <span className="font-mono">{formatPrice(totals.taxAmount)}</span>
                  </div>
                )}
                {totals.cleanFee > 0 && (
                  <div className="flex justify-between text-[#5F5C55]">
                    <span>Envío domicilio</span>
                    <span className="font-mono">{formatPrice(totals.cleanFee)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1.5 text-sm">
                  <span className="font-bold text-[#121417]">Total a emitir</span>
                  <strong className="font-mono text-xl font-extrabold text-[#D9381E]">
                    {formatPrice(totals.totalAmount)}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {/* Barra fija encima del dock (Paso X de 4, Total, ←, Paso siguiente / Emitir ✓) */}
          <div className="fixed bottom-[calc(4.6rem+env(safe-area-inset-bottom))] left-3 right-3 z-30 mobile-pos-sticky-bar text-white rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-mono text-[#D6D2C9] block truncate">
                Paso {step} de 4 · {selectedItems.length} ítem(s)
              </span>
              <strong className="font-mono text-lg font-extrabold text-white block leading-tight tabular-nums">
                {formatPrice(totals.totalAmount)}
              </strong>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setFormError('');
                    setStep((prev) => (prev > 1 ? ((prev - 1) as MobileBillingStep) : 1));
                  }}
                  className="mobile-header-glass-btn px-3 py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer"
                  aria-label="Paso anterior"
                >
                  ←
                </button>
              )}
              {step < 4 ? (
                <button
                  type="button"
                  onClick={handleGoNextStep}
                  className="px-4 py-2.5 rounded-xl bg-[#D9381E] hover:bg-[#B82E17] text-white text-xs font-extrabold border-0 cursor-pointer transition"
                >
                  Paso {step + 1} →
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting || readOnly}
                  onClick={handleSubmitInvoice}
                  className="px-4 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#116932] text-white text-xs font-extrabold border-0 cursor-pointer transition disabled:opacity-50"
                >
                  {submitting ? 'Emitiendo...' : 'Emitir ✓'}
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* HISTORIAL EN TARJETAS MÓVILES */
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Buscar factura, cliente o teléfono..."
              className="flex-1 bg-white border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-base text-[#121417] outline-none"
            />
            <button
              type="button"
              onClick={() => loadAllData()}
              disabled={loadingInit}
              className="px-3 rounded-xl bg-white border border-[#D4CFC5] text-[#121417] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">refresh</span>
            </button>
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="bg-white border border-[#E3E1DA] rounded-2xl p-6 text-center text-xs text-[#6B7280]">
              No se encontraron facturas.
            </div>
          ) : (
            filteredInvoices.map((inv) => {
              const pmMeta = getPaymentMethodMeta(inv.payment_method);
              return (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => handleOpenHistoryInvoice(inv)}
                  className="w-full text-left bg-white border-[1.5px] border-[#E3E1DA] hover:border-[#121417] rounded-2xl p-3.5 space-y-1.5 cursor-pointer transition shadow-2xs block"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-extrabold text-sm text-[#121417]">
                      #{inv.invoice_number}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        inv.status === 'paid'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : inv.status === 'overdue'
                            ? 'bg-[#FEE2E2] text-[#B91C1C]'
                            : 'bg-[#FEF3C7] text-[#B45309]'
                      }`}
                    >
                      {inv.status === 'paid' ? 'PAGADA' : inv.status === 'overdue' ? 'VENCIDA' : 'PENDIENTE'}
                    </span>
                  </div>
                  <strong className="text-xs font-extrabold text-[#121417] block truncate">
                    {inv.customer_name || 'Consumidor Final'}
                  </strong>
                  <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                    <span>{formatLocalDate(inv.created_at, clientTz)} · {pmMeta?.label || inv.payment_method || 'Contado'}</span>
                    <strong className="font-mono text-sm text-[#121417]">{formatPrice(inv.total_amount)}</strong>
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}

      <QuickCustomerModal
        isOpen={isQuickCustOpen}
        onClose={() => setIsQuickCustOpen(false)}
        quickCustType={quickCustType}
        setQuickCustType={setQuickCustType}
        quickCustName={quickCustName}
        setQuickCustName={setQuickCustName}
        quickCustLastName={quickCustLastName}
        setQuickCustLastName={setQuickCustLastName}
        quickCustDocType={quickCustDocType}
        setQuickCustDocType={setQuickCustDocType}
        quickCustDocNum={quickCustDocNum}
        setQuickCustDocNum={setQuickCustDocNum}
        quickCustPhone={quickCustPhone}
        setQuickCustPhone={setQuickCustPhone}
        quickCustEmail={quickCustEmail}
        setQuickCustEmail={setQuickCustEmail}
        quickCustAddress={quickCustAddress}
        setQuickCustAddress={setQuickCustAddress}
        quickCustSaving={quickCustSaving}
        quickCustError={quickCustError}
        onSubmit={handleQuickCustomerSubmit}
      />

      <BottomSheet
        label={selectedHistoryInv ? `Factura #${selectedHistoryInv.invoice_number}` : 'Detalle'}
        isOpen={Boolean(selectedHistoryInv)}
        onOpenChange={(open) => {
          if (!open) setSelectedHistoryInv(null);
        }}
        height="78vh"
      >
        {selectedHistoryInv && (
          <div className="p-4 bg-[#F2F1ED] text-[#121417] space-y-3 h-full overflow-y-auto select-text">
            <div className="bg-white rounded-2xl border border-[#E3E1DA] p-3.5 space-y-1">
              <strong className="text-sm font-extrabold block">{selectedHistoryInv.customer_name}</strong>
              <span className="text-xs text-[#6B7280] block">
                {selectedHistoryInv.customer_document_type} {selectedHistoryInv.customer_document_number} · {selectedHistoryInv.customer_phone}
              </span>
              <div className="pt-1 flex justify-between items-center">
                <span className="text-xs text-[#6B7280]">Total factura</span>
                <strong className="font-mono text-lg">{formatPrice(selectedHistoryInv.total_amount)}</strong>
              </div>
            </div>

            {loadingDetail ? (
              <div className="bg-white rounded-2xl p-4 text-center text-xs text-[#6B7280]">
                Cargando ítems...
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-[#E3E1DA] p-3.5 space-y-2">
                <span className="text-[10.5px] font-bold uppercase text-[#6B7280] block">
                  Productos y Servicios
                </span>
                {(historyDetail?.items || []).map((it: any, idx: number) => (
                  <div key={idx} className="flex justify-between items-start text-xs border-b border-[#F3F4F6] pb-1.5 last:border-0 last:pb-0">
                    <div className="min-w-0 pr-2">
                      <strong className="block">{it.quantity}x {it.product_name || it.item_name}</strong>
                      {(it.lens_design || it.lens_material || it.lens_treatment) && (
                        <span className="text-[10.5px] text-[#6B7280] block">
                          {[it.lens_design, it.lens_material, it.lens_treatment].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>
                    <strong className="font-mono shrink-0">{formatPrice(Number(it.price || 0) * Number(it.quantity || 1))}</strong>
                  </div>
                ))}
              </div>
            )}

            {dianFeedback && (
              <div
                className={`p-2.5 rounded-xl text-xs font-bold border ${
                  dianFeedback.type === 'success'
                    ? 'bg-[#ECFDF3] border-[#A6F4C5] text-[#067647]'
                    : 'bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]'
                }`}
              >
                {dianFeedback.text}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handlePrintFromMobile(selectedHistoryInv, historyDetail, 'pos_80')}
                className="py-3 rounded-xl bg-[#121417] text-white font-bold text-xs border-0 cursor-pointer"
              >
                Imprimir POS 80mm
              </button>
              <button
                type="button"
                onClick={() => handlePrintFromMobile(selectedHistoryInv, historyDetail, 'media_carta')}
                className="py-3 rounded-xl bg-white border border-[#D4CFC5] text-[#121417] font-bold text-xs cursor-pointer"
              >
                Imprimir Media Carta
              </button>
              <button
                type="button"
                onClick={() => handleSendWhatsapp(selectedHistoryInv)}
                className="py-3 rounded-xl bg-[#15803D] text-white font-bold text-xs border-0 cursor-pointer"
              >
                Enviar WhatsApp
              </button>
              {!selectedHistoryInv.cufe && !readOnly && (
                <button
                  type="button"
                  disabled={sendingDianId === selectedHistoryInv.id}
                  onClick={async () => {
                    setSendingDianId(selectedHistoryInv.id);
                    setDianFeedback(null);
                    try {
                      const res = await generateElectronicInvoiceApi(clientId, selectedHistoryInv.id);
                      if (!res?.success) {
                        setDianFeedback({ type: 'error', text: res?.error || 'Error emitiendo DIAN.' });
                      } else {
                        setDianFeedback({ type: 'success', text: 'Factura enviada correctamente a DIAN.' });
                        loadAllData();
                      }
                    } finally {
                      setSendingDianId(null);
                    }
                  }}
                  className="py-3 rounded-xl bg-[#D9381E] text-white font-bold text-xs border-0 cursor-pointer disabled:opacity-50"
                >
                  {sendingDianId === selectedHistoryInv.id ? 'Enviando...' : 'Emitir DIAN'}
                </button>
              )}
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
