import React, { useState, useEffect, useRef } from 'react';
import type { Invoice, Product, InvoiceItemInput, FacturacionModuleProps } from './types/invoice.types';
import { 
    formatPrice, 
    calculateInvoiceTotals, 
    getNextInvoiceNumber, 
    getDefaultFirstDueDate, 
    calculateCreditDueDate 
} from './functions/invoiceCalculators';
import {
    fetchInvoices,
    fetchAuxiliaryBillingData,
    fetchPlanStatus,
    generateElectronicInvoiceApi,
    assignSellerToInvoiceApi,
    annulInvoiceApi,
    fetchInvoiceDetailApi,
    saveReceiptUrlApi,
    triggerCollectionApi,
    fetchEmailPreviewApi,
    sendInvoiceEmailApi,
    fetchEmailLogsApi,
    quickCreateCustomerApi,
    scanSkuApi
} from './functions/invoiceApi';
import {
    loadCatalogSnapshot,
    refreshServerClockAnchor,
    saveCatalogSnapshot,
    submitInvoiceWithOfflineFallback
} from './functions/offlinePosDb';
import { OfflineSyncBanner } from './components/OfflineSyncBanner';

// Modales satélites del módulo Facturación
import { AnnulInvoiceModal } from './modals/AnnulInvoiceModal';
import { UpgradePlanModal } from './modals/UpgradePlanModal';
import { PaymentReceiptLightbox } from './modals/PaymentReceiptLightbox';
import { QuickCustomerModal } from './modals/QuickCustomerModal';
import { EmailPreviewModal } from './modals/EmailPreviewModal';
import { GmailNotConnectedModal } from './modals/GmailNotConnectedModal';
import { GlobalEmailHistoryModal } from './modals/GlobalEmailHistoryModal';
import { InvoiceDetailModal } from './modals/InvoiceDetailModal';
import { CreateInvoiceModal } from './modals/CreateInvoiceModal';
import { HighDiscountConfirmModal, type HighDiscountConfirmItem } from './modals/HighDiscountConfirmModal';

// Modales externos compartidos
import { AuditLogModal } from '../../components/AuditLogModal';
import { HistoricalInvoicesModal } from '../../components/HistoricalInvoicesModal';
import { SaaSErpInvoicePrintModal } from '../Impresion/modals/InvoicePrintModal';
import { ProcessInstallmentPaymentModal } from '../../components/ProcessInstallmentPaymentModal';
import { formatLocalDate, formatLocalTime } from '../../utils/dateTime';
import { isBillingReadOnlyRole } from '../../utils/roleAccess';

export const LinkFacturacion: React.FC<FacturacionModuleProps> = ({ clientId: rawClientId, readOnly: propReadOnly, modalOnlyMode }) => {
    const clientId = (rawClientId && rawClientId !== 'undefined')
        ? rawClientId
        : (localStorage.getItem('current_client_id') || localStorage.getItem('emp_client_id') || 'client_test_optica');
    const isBillingReadOnly = isBillingReadOnlyRole(propReadOnly);

    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [products, setProducts] = useState<Product[]>([]);
    const [crmCustomers, setCrmCustomers] = useState<any[]>([]);
    const [clientProfile, setClientProfile] = useState<any | null>(null);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
    const [planStatus, setPlanStatus] = useState<any>(null);

    // Helpers de fecha local Colombia (America/Bogota)
    const getBogotaTodayStr = () =>
        new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
    const getBogotaMonthBounds = () => {
        const today = getBogotaTodayStr();
        const [y, m] = today.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        return {
            from: `${y}-${String(m).padStart(2, '0')}-01`,
            to: `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
        };
    };
    const toBogotaYmd = (raw?: string | null) => {
        if (!raw) return '';
        const d = new Date(raw);
        if (isNaN(d.getTime())) return '';
        return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(d);
    };

    // Filtros avanzados (por defecto Mes Actual en America/Bogota para evitar mezclar histórico)
    const initialMonthBounds = getBogotaMonthBounds();
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
    const [datePreset, setDatePreset] = useState<'month' | 'today' | 'all' | 'custom'>('month');
    const [dateFrom, setDateFrom] = useState(initialMonthBounds.from);
    const [dateTo, setDateTo] = useState(initialMonthBounds.to);
    const [minAmount, setMinAmount] = useState('');
    const [maxAmount, setMaxAmount] = useState('');
    const [sellerEmployeeId, setSellerEmployeeId] = useState<string>(
        () => localStorage.getItem('employee_id') || localStorage.getItem('emp_id') || ''
    );

    // Modal de Auditoría
    const [auditModalOpen, setAuditModalOpen] = useState(false);
    const [auditModalTitle, setAuditModalTitle] = useState('');
    const [auditModalSubtitle, setAuditModalSubtitle] = useState('');
    const [auditEntityId, setAuditEntityId] = useState<string | undefined>(undefined);
    const [auditEntityType, setAuditEntityType] = useState<string | undefined>(undefined);

    const openAuditModalForInvoice = (inv: Invoice) => {
        setAuditModalTitle(`Historial de Factura #${inv.invoice_number}`);
        setAuditModalSubtitle(`Cliente: ${inv.customer_name} | ID: ${inv.id}`);
        setAuditEntityType('invoice');
        setAuditEntityId(inv.id);
        setAuditModalOpen(true);
    };

    // Filtros
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending' | 'overdue'>('all');
    const [sellerFilter, setSellerFilter] = useState('all');
    const [sortBy, setSortBy] = useState<'number_desc' | 'number_asc' | 'date_desc' | 'date_asc'>('number_desc');

    // Detalle de Factura
    const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
    const [invoiceDetail, setInvoiceDetail] = useState<any | null>(null);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [receiptInputUrl, setReceiptInputUrl] = useState('');
    const [isUpdatingReceipt, setIsUpdatingReceipt] = useState(false);

    // Lightbox comprobante
    const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

    // Correo Electrónico
    const [emailPreviewModalOpen, setEmailPreviewModalOpen] = useState(false);
    const [emailPreviewData, setEmailPreviewData] = useState<any | null>(null);
    const [emailPreviewLoading, setEmailPreviewLoading] = useState(false);
    const [emailRecipientInput, setEmailRecipientInput] = useState('');
    const [emailSubjectInput, setEmailSubjectInput] = useState('');
    const [emailSending, setEmailSending] = useState(false);
    const [gmailNotConnectedModalOpen, setGmailNotConnectedModalOpen] = useState(false);
    const [isConnectingGmail, setIsConnectingGmail] = useState(false);
    const [globalEmailHistoryModalOpen, setGlobalEmailHistoryModalOpen] = useState(false);
    const [emailLogsList, setEmailLogsList] = useState<any[]>([]);
    const [loadingEmailLogs, setLoadingEmailLogs] = useState(false);

    // Anulación
    const [annulModalOpen, setAnnulModalOpen] = useState(false);
    const [invoiceToAnnul, setInvoiceToAnnul] = useState<Invoice | null>(null);
    const [annulReason, setAnnulReason] = useState('');
    const [annulLoading, setAnnulLoading] = useState(false);
    const [annulError, setAnnulError] = useState<string | null>(null);

    const openAnnulModal = (inv: Invoice) => {
        setInvoiceToAnnul(inv);
        setAnnulReason('');
        setAnnulError(null);
        setAnnulModalOpen(true);
    };

    const handleAnnulInvoice = async () => {
        if (!invoiceToAnnul || !annulReason.trim()) {
            setAnnulError('Por favor ingresa el motivo de la anulación.');
            return;
        }

        try {
            setAnnulLoading(true);
            setAnnulError(null);
            const empId = localStorage.getItem('emp_id') || localStorage.getItem('user_id') || 'ADMIN';
            const json = await annulInvoiceApi(clientId, invoiceToAnnul.id, annulReason, empId);

            if (json.success) {
                setAnnulModalOpen(false);
                setInvoiceToAnnul(null);
                setAnnulReason('');
                loadBillingData();
                if (selectedInvoice && selectedInvoice.id === invoiceToAnnul.id) {
                    setSelectedInvoice(null);
                    setInvoiceDetail(null);
                }
                alert('¡Factura anulada exitosamente! Los productos fueron devueltos al inventario.');
            } else {
                setAnnulError(json.error || 'Error al anular la factura.');
            }
        } catch {
            setAnnulError('Error de conexión al intentar anular la factura.');
        } finally {
            setAnnulLoading(false);
        }
    };

    // Feature gating plan
    const [showUpgradeModal, setShowUpgradeModal] = useState(false);
    const [generatingElectronicId, setGeneratingElectronicId] = useState<string | null>(null);
    const [isHistoricalModalOpen, setIsHistoricalModalOpen] = useState(false);

    // Form fields nueva factura
    const [formStep, setFormStep] = useState<number>(1);
    const [isSubmittingInvoice, setIsSubmittingInvoice] = useState<boolean>(false);
    const [invoiceSubmitError, setInvoiceSubmitError] = useState<string | null>(null);
    const [highDiscountItemsPending, setHighDiscountItemsPending] = useState<HighDiscountConfirmItem[]>([]);
    const [invoiceNumber, setInvoiceNumber] = useState('');
    const [issueDate, setIssueDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
    const [customerName, setCustomerName] = useState('');
    const [customerPhone, setCustomerPhone] = useState('');
    const [customerDocumentType, setCustomerDocumentType] = useState('CC');
    const [customerDocumentNumber, setCustomerDocumentNumber] = useState('');
    const [customerEmail, setCustomerEmail] = useState('');
    const [customerAddress, setCustomerAddress] = useState('');

    // Quick customer
    const [isQuickCustomerOpen, setIsQuickCustomerOpen] = useState(false);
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

    // Condiciones de pago
    const [paymentMethod, setPaymentMethod] = useState<'efectivo' | 'transferencia' | 'tarjeta_credito' | 'tarjeta_debito' | 'credito' | 'sistecredito' | 'addi'>('efectivo');
    const [transferBank, setTransferBank] = useState('');
    const [transferBankSelect, setTransferBankSelect] = useState('');
    const [customTransferBank, setCustomTransferBank] = useState('');
    const [transferDestinationAccount, setTransferDestinationAccount] = useState('');
    const [bankAccounts, setBankAccounts] = useState<any[]>([]);
    const [notes, setNotes] = useState('');

    const [installmentsCount, setInstallmentsCount] = useState<number | string>(1);
    const [installmentFrequency, setInstallmentFrequency] = useState<'semanal' | 'quincenal' | 'mensual'>('mensual');
    const [firstDueDate, setFirstDueDate] = useState<string>(() => {
        const d = new Date();
        d.setMonth(d.getMonth() + 1);
        return d.toISOString().split('T')[0];
    });
    const [abono, setAbono] = useState('0');
    const [abonoPaymentMethod, setAbonoPaymentMethod] = useState<'efectivo' | 'transferencia' | 'tarjeta_credito' | 'tarjeta_debito' | 'sistecredito' | 'addi'>('efectivo');
    const [abonoBankAccountId, setAbonoBankAccountId] = useState('');
    const [dueDate, setDueDate] = useState('');

    // Logística
    const [deliveryMethod, setDeliveryMethod] = useState<'local' | 'domicilio'>('local');
    const [deliveryFee, setDeliveryFee] = useState('0');
    const [deliveryDate, setDeliveryDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
    const [deliveryDateTouched, setDeliveryDateTouched] = useState<boolean>(false);

    // Por defecto la fecha de entrega sigue la fecha de cobro, pero si el usuario la cambia queda independiente
    useEffect(() => {
        if (!deliveryDateTouched) {
            const defaultBillingDate = paymentMethod === 'credito' ? (firstDueDate || issueDate) : issueDate;
            if (defaultBillingDate) setDeliveryDate(defaultBillingDate);
        }
    }, [issueDate, firstDueDate, paymentMethod, deliveryDateTouched]);

    // Items
    const [selectedItems, setSelectedItems] = useState<InvoiceItemInput[]>([{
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
        lensTreatment: ''
    }]);

    const [barcodeScanInput, setBarcodeScanInput] = useState('');
    const [activeDropdownField, setActiveDropdownField] = useState<'name' | 'document' | 'phone' | null>(null);
    const [employees, setEmployees] = useState<any[]>([]);

    // Restaurante
    const [tables, setTables] = useState<any[]>([]);
    const [selectedTableId, setSelectedTableId] = useState<string>('');
    const [selectedWaiterId, setSelectedWaiterId] = useState<string>('');
    const [taxMode, setTaxMode] = useState<'impoconsumo_8' | 'iva_19' | 'exento'>('impoconsumo_8');
    const [includeTip, setIncludeTip] = useState(true);
    const [tipPercentage, setTipPercentage] = useState<number>(10);

    const loadBillingData = async () => {
        try {
            setLoading(true);
            setFetchError(null);
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 6000);

            const invPromise = fetchInvoices(clientId, controller.signal).catch(() => ({ success: false }));
            const auxPromise = fetchAuxiliaryBillingData(clientId, controller.signal);

            const invData = await invPromise;
            clearTimeout(timeoutId);

            if (invData && invData.success) {
                const fetched = invData.invoices || [];
                setInvoices(fetched);
                setInvoiceNumber(getNextInvoiceNumber(fetched));
            }

            setLoading(false);

            const results = await auxPromise;
            const prodData = results[0].status === 'fulfilled' ? results[0].value : { success: false };
            const crmData = results[1].status === 'fulfilled' ? results[1].value : { success: false };
            const clientData = results[2].status === 'fulfilled' ? results[2].value : { success: false };
            const bankData = results[3].status === 'fulfilled' ? results[3].value : { success: false };
            const empData = results[4].status === 'fulfilled' ? results[4].value : { success: false };
            const tblData = results[5].status === 'fulfilled' ? results[5].value : { success: false };

            const fetchedProducts = prodData?.success ? (prodData.products || []) : null;
            const fetchedCustomers = crmData?.success ? (crmData.customers || []) : null;
            const fetchedProfile = clientData?.success ? (clientData.data || null) : null;
            const fetchedBanks = bankData?.success ? (bankData.accounts || []) : null;
            const fetchedEmps = empData?.success ? (empData.employees || []) : null;

            if (fetchedProducts) setProducts(fetchedProducts);
            if (fetchedCustomers) setCrmCustomers(fetchedCustomers);
            if (fetchedProfile) setClientProfile(fetchedProfile);
            if (fetchedBanks) setBankAccounts(fetchedBanks);
            if (fetchedEmps) setEmployees(fetchedEmps);
            if (tblData?.success) setTables(tblData.tables || []);

            if (fetchedProducts || fetchedCustomers) {
                const nextNum = invData && invData.success
                    ? getNextInvoiceNumber(invData.invoices || [])
                    : 'F-1001';
                void saveCatalogSnapshot({
                    clientId,
                    updatedAt: new Date().toISOString(),
                    products: fetchedProducts || [],
                    customers: fetchedCustomers || [],
                    bankAccounts: fetchedBanks || [],
                    employees: fetchedEmps || [],
                    storeProfile: fetchedProfile,
                    nextInvoiceNumber: nextNum,
                });
                void refreshServerClockAnchor(clientId);
            } else {
                const snap = await loadCatalogSnapshot(clientId);
                if (snap) {
                    setProducts((prev) => (prev.length > 0 ? prev : (snap.products || [])));
                    setCrmCustomers((prev) => (prev.length > 0 ? prev : (snap.customers || [])));
                    if (snap.storeProfile) setClientProfile((prev: any) => prev || snap.storeProfile);
                    setBankAccounts((prev) => (prev.length > 0 ? prev : (snap.bankAccounts || [])));
                    setEmployees((prev) => (prev.length > 0 ? prev : (snap.employees || [])));
                    if (snap.nextInvoiceNumber) {
                        setInvoiceNumber((prev) => (!prev || prev === 'F-1001' ? snap.nextInvoiceNumber : prev));
                    }
                    setFetchError(null);
                }
            }
        } catch (err: any) {
            console.error('Error cargando datos de facturación:', err);
            setFetchError(`Error al cargar datos de facturación: ${err?.message || 'Error de red'}`);
        } finally {
            setLoading(false);
        }
    };

    const loadPlanStatus = async () => {
        try {
            const data = await fetchPlanStatus(clientId);
            if (data && data.success) {
                setPlanStatus(data);
            }
        } catch (err) {
            console.error('Error cargando plan status:', err);
        }
    };

    useEffect(() => {
        loadBillingData();
        loadPlanStatus();
        const today = new Date().toISOString().split('T')[0];
        setDueDate(today);
    }, [clientId]);

    useEffect(() => {
        if (paymentMethod === 'credito') {
            setDueDate(calculateCreditDueDate(firstDueDate, installmentsCount, installmentFrequency));
        } else {
            setDueDate(new Date().toISOString().split('T')[0]);
        }
    }, [paymentMethod, installmentsCount, installmentFrequency, firstDueDate]);

    // Totales calculados
    const totals = calculateInvoiceTotals({
        selectedItems,
        category: clientProfile?.category,
        taxRegime: clientProfile?.tax_regime,
        taxMode,
        includeTip,
        tipPercentage,
        deliveryMethod,
        deliveryFee
    });

    const handleAssignSeller = async (invoiceId: string, sellerId: string) => {
        try {
            const json = await assignSellerToInvoiceApi(clientId, invoiceId, sellerId);
            if (json.success) {
                setSelectedInvoice(prev => prev ? { ...prev, seller_employee_id: json.seller_employee_id, seller_name: json.seller_name } : null);
                setInvoices(prev => prev.map(inv => inv.id === invoiceId ? { ...inv, seller_employee_id: json.seller_employee_id, seller_name: json.seller_name } : inv));
                alert('✅ Vendedor reasignado exitosamente a la factura.');
            } else {
                alert(`Error: ${json.error}`);
            }
        } catch {
            alert('Error al reasignar el vendedor.');
        }
    };

    const handleGenerateElectronic = async (invoiceId: string) => {
        try {
            setGeneratingElectronicId(invoiceId);
            const data = await generateElectronicInvoiceApi(clientId, invoiceId);
            if (!data.success) {
                if (data.planUpgradeRequired) setShowUpgradeModal(true);
                else alert(`Error: ${data.error}`);
                return;
            }

            const resolvedStatus = data.electronicStatus || 'accepted';
            setInvoices(prev => prev.map(inv => inv.id === invoiceId ? { ...inv, cufe: data.cufe, qr_code_url: data.qrCodeUrl, electronic_status: resolvedStatus, external_pdf_url: data.externalPdfUrl || inv.external_pdf_url, external_xml_url: data.externalXmlUrl || inv.external_xml_url } : inv));
            if (selectedInvoice && selectedInvoice.id === invoiceId) {
                setSelectedInvoice(prev => prev ? { ...prev, cufe: data.cufe, qr_code_url: data.qrCodeUrl, electronic_status: resolvedStatus, external_pdf_url: data.externalPdfUrl || prev.external_pdf_url, external_xml_url: data.externalXmlUrl || prev.external_xml_url } : null);
            }
            loadPlanStatus();

            let channelsMsg = '';
            if (data.whatsappSent && data.emailSent) channelsMsg = '\n\n📲 Documento enviado a WhatsApp y Correo.';
            else if (data.whatsappSent) channelsMsg = '\n\n📲 Documento enviado a WhatsApp.';
            else if (data.emailSent) channelsMsg = '\n\n✉️ Notificación enviada al Correo.';

            if (resolvedStatus === 'sandbox') {
                alert('📝 Factura guardada como Borrador / Sandbox sin timbrado DIAN.');
            } else if (resolvedStatus === 'pending_dian') {
                alert('⏳ Factura enviada al proveedor y en proceso de validación DIAN. Refresca en unos segundos.');
            } else {
                alert(`⚡ ¡Factura Electrónica DIAN emitida exitosamente con CUFE y QR!${channelsMsg}`);
            }
        } catch (err: any) {
            alert(`Error procesando factura electrónica: ${err.message}`);
        } finally {
            setGeneratingElectronicId(null);
        }
    };

    const handlePrintPOS = (invoiceId: string) => {
        window.open(`/api/clients/${clientId}/invoices/${invoiceId}/pos-print`, '_blank', 'width=400,height=600');
    };

    const handleSendWhatsApp = (inv: Invoice) => {
        if (!inv.customer_phone) {
            alert('El cliente no posee un número de WhatsApp registrado.');
            return;
        }
        const cleanPhone = inv.customer_phone.replace(/[^0-9]/g, '');
        const message = `Hola ${inv.customer_name || 'Cliente'}! 📄 Te compartimos el resumen de tu Factura #${inv.invoice_number} por un valor total de ${formatPrice(parseFloat(inv.total_amount))}.\n\nPortal: ${window.location.origin}\n\n¡Gracias por tu compra!`;
        window.open(`https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(message)}`, '_blank');
    };

    const handleOpenEmailPreview = async (inv: Invoice) => {
        try {
            setEmailPreviewLoading(true);
            const json = await fetchEmailPreviewApi(clientId, inv.id, inv.customer_email || '');
            if (!json.success) {
                alert(json.error || 'Error cargando vista previa.');
                return;
            }
            if (!json.preview.isGmailConnected) {
                setGmailNotConnectedModalOpen(true);
                return;
            }
            setEmailPreviewData(json.preview);
            setEmailRecipientInput(json.preview.recipientEmail || inv.customer_email || '');
            setEmailSubjectInput(json.preview.subject || `Factura #${inv.invoice_number}`);
            setEmailPreviewModalOpen(true);
        } catch {
            alert('Error al consultar vista previa del correo.');
        } finally {
            setEmailPreviewLoading(false);
        }
    };

    const handleConfirmSendEmail = async () => {
        if (!emailPreviewData || !emailRecipientInput.trim()) return;
        try {
            setEmailSending(true);
            const json = await sendInvoiceEmailApi(clientId, emailPreviewData.invoiceId, emailRecipientInput, emailSubjectInput);
            if (json.success) {
                setEmailPreviewModalOpen(false);
                setInvoices(prev => prev.map(inv => {
                    if (inv.id === emailPreviewData.invoiceId) {
                        return {
                            ...inv,
                            last_email_sent_at: new Date().toISOString(),
                            last_email_recipient: emailRecipientInput.trim(),
                            last_email_message_id: json.messageId,
                            email_sent_count: (inv.email_sent_count || 0) + 1
                        };
                    }
                    return inv;
                }));
                alert(`¡Factura #${emailPreviewData.invoiceNumber} enviada con éxito!`);
            } else {
                if (json.code === 'GMAIL_NOT_CONNECTED') {
                    setEmailPreviewModalOpen(false);
                    setGmailNotConnectedModalOpen(true);
                } else {
                    alert(json.error || 'No se pudo enviar la factura por correo.');
                }
            }
        } catch {
            alert('Error de conexión al enviar el correo.');
        } finally {
            setEmailSending(false);
        }
    };

    const handleOpenEmailHistory = async () => {
        setGlobalEmailHistoryModalOpen(true);
        setLoadingEmailLogs(true);
        try {
            const json = await fetchEmailLogsApi(clientId);
            setEmailLogsList(json.success ? (json.logs || []) : []);
        } catch {
            setEmailLogsList([]);
        } finally {
            setLoadingEmailLogs(false);
        }
    };

    const handleOpenInvoiceDetail = async (inv: Invoice) => {
        setSelectedInvoice(inv);
        setInvoiceDetail(null);
        setReceiptInputUrl(inv.payment_receipt_url || '');
        setLoadingDetail(true);
        try {
            const json = await fetchInvoiceDetailApi(clientId, inv.id);
            if (json.success && json.data) setInvoiceDetail(json.data);
        } finally {
            setLoadingDetail(false);
        }
    };

    const handleSaveReceiptUrl = async () => {
        if (!selectedInvoice) return;
        setIsUpdatingReceipt(true);
        try {
            const json = await saveReceiptUrlApi(clientId, selectedInvoice.id, receiptInputUrl);
            if (json.success) {
                setSelectedInvoice(prev => prev ? { ...prev, payment_receipt_url: receiptInputUrl } : null);
                setInvoices(prev => prev.map(i => i.id === selectedInvoice.id ? { ...i, payment_receipt_url: receiptInputUrl } : i));
                alert('✅ Comprobante de pago actualizado con éxito.');
            } else {
                alert(`Error: ${json.error}`);
            }
        } finally {
            setIsUpdatingReceipt(false);
        }
    };


    const handleTriggerCollection = async (invoiceId: string) => {
        try {
            setActionLoadingId(invoiceId);
            const data = await triggerCollectionApi(clientId, invoiceId);
            if (data.success) {
                alert('🚀 Cobro enviado exitosamente por WhatsApp.');
                loadBillingData();
            } else {
                alert(`Error: ${data.error}`);
            }
        } finally {
            setActionLoadingId(null);
        }
    };

    const handleAddItem = () => {
        setSelectedItems([...selectedItems, {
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
            lensTreatment: ''
        }]);
    };

    const handleAddLensServiceItem = () => {
        setSelectedItems(prev => [
            ...prev,
            {
                productId: '',
                categoryId: '',
                productSearch: 'Servicio de Lentes',
                productName: 'Servicio de Lentes',
                quantity: 1,
                price: 0,
                discountPercentage: 0,
                productType: 'lens',
                lensDesign: '',
                lensMaterial: '',
                lensTreatment: ''
            }
        ]);
    };

    const handleRemoveItem = (index: number) => {
        const copy = [...selectedItems];
        copy.splice(index, 1);
        setSelectedItems(copy);
    };

    const handleItemChange = (index: number, field: keyof InvoiceItemInput, value: any) => {
        setSelectedItems(prev => {
            const copy = [...prev];
            const item = { ...copy[index] };
            if (field === 'productId') {
                item.productId = value;
                const p = products.find(prod => prod.id === value);
                if (p) {
                    item.productName = p.name;
                    item.productSearch = p.name;
                    item.categoryId = p.category_id || item.categoryId;
                    item.price = parseFloat(p.price);
                    item.discountPercentage = p.promo_discount ? parseFloat(p.promo_discount) : 0;
                    item.taxType = p.tax_type || undefined;
                    item.taxRate = p.tax_rate !== undefined && p.tax_rate !== null ? Number(p.tax_rate) : undefined;
                    item.taxIncluded = p.tax_included !== undefined && p.tax_included !== null ? Boolean(p.tax_included) : true;
                }
            } else if (field === 'quantity') {
                item.quantity = Math.max(1, parseInt(value, 10) || 1);
            } else if (field === 'price') {
                item.price = Math.max(0, parseFloat(value) || 0);
            } else if (field === 'discountPercentage') {
                item.discountPercentage = Math.max(0, Math.min(100, parseFloat(value) || 0));
            } else if (field === 'productSearch') {
                item.productSearch = value;
            } else {
                (item as any)[field] = value;
            }
            copy[index] = item;
            return copy;
        });
    };

    const handleSelectProduct = (index: number, sug: any) => {
        setSelectedItems(prev => {
            const copy = [...prev];
            const item = { ...copy[index] };
            item.productId = sug.productId;
            item.productName = sug.displayName;
            item.productSearch = sug.displayName;
            item.price = Number(sug.price) || 0;
            item.discountPercentage = Number(sug.discountPercentage) || 0;
            const matchedProd = products.find(p => p.id === sug.productId);
            if (matchedProd) {
                item.taxType = matchedProd.tax_type || undefined;
                item.taxRate = matchedProd.tax_rate !== undefined && matchedProd.tax_rate !== null ? Number(matchedProd.tax_rate) : undefined;
                item.taxIncluded = matchedProd.tax_included !== undefined && matchedProd.tax_included !== null ? Boolean(matchedProd.tax_included) : true;
            }
            if (sug.categoryId) item.categoryId = sug.categoryId;
            if (sug.variantId) item.variantId = sug.variantId;
            if (sug.variantName) item.variantName = sug.variantName;
            copy[index] = item;
            return copy;
        });
    };

    const handleBarcodeScan = async (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            const code = barcodeScanInput.trim();
            if (!code) return;
            try {
                const data = await scanSkuApi(clientId, code);
                if (data.success && data.product) {
                    const prod = data.product;
                    const displayName = prod.variant_name ? `${prod.name} (${prod.variant_name})` : prod.name;
                    const newItem: InvoiceItemInput = {
                        productId: prod.id,
                        variantId: prod.variant_id || undefined,
                        variantName: prod.variant_name || undefined,
                        categoryId: prod.category_id || '',
                        productSearch: displayName,
                        productName: displayName,
                        quantity: 1,
                        price: parseFloat(prod.price) || 0,
                        discountPercentage: prod.promo_discount ? parseFloat(prod.promo_discount) : 0,
                        productType: 'inventory',
                        lensDesign: '',
                        lensMaterial: '',
                        lensTreatment: '',
                        taxType: prod.tax_type || undefined,
                        taxRate: prod.tax_rate !== undefined && prod.tax_rate !== null ? Number(prod.tax_rate) : undefined,
                        taxIncluded: prod.tax_included !== undefined && prod.tax_included !== null ? Boolean(prod.tax_included) : true,
                    };
                    setSelectedItems(prev => (prev.length === 1 && !prev[0].productId && !prev[0].productName) ? [newItem] : [...prev, newItem]);
                    setBarcodeScanInput('');
                } else {
                    alert(`Código SKU "${code}" no encontrado en inventario.`);
                }
            } catch (err: any) {
                alert(`Error escaneando producto: ${err.message}`);
            }
        }
    };

    const executeInvoiceSubmission = async () => {
        if (isSubmittingInvoice) return;

        const cleanFee = deliveryMethod === 'domicilio' ? (parseFloat(deliveryFee) || 0) : 0;
        const itemsPayload: any[] = selectedItems.map(item => ({
            productId: item.productId || null,
            variantId: item.variantId || null,
            variantName: item.variantName || null,
            productType: item.productType,
            productName: item.productName || (products.find(p => p.id === item.productId)?.name) || 'Producto',
            quantity: item.quantity,
            price: item.price * (1 - (item.discountPercentage || 0) / 100),
            lensDesign: item.productType === 'lens' ? item.lensDesign : null,
            lensMaterial: item.productType === 'lens' ? item.lensMaterial : null,
            lensTreatment: item.productType === 'lens' ? item.lensTreatment : null
        }));

        if (deliveryMethod === 'domicilio' && cleanFee > 0) {
            itemsPayload.push({
                productId: null,
                variantId: null,
                variantName: null,
                productType: 'service',
                productName: 'Servicio de Domicilio / Envío',
                quantity: 1,
                price: cleanFee,
                lensDesign: null,
                lensMaterial: null,
                lensTreatment: null
            });
        }

        const chosenSeller = employees.find((e) => e.id === sellerEmployeeId);
        const body = {
            invoiceNumber,
            issueDate,
            customerName,
            customerPhone,
            customerDocumentType,
            customerDocumentNumber,
            customerEmail,
            customerAddress,
            totalAmount: totals.totalAmount,
            dueDate: paymentMethod === 'credito' ? firstDueDate : (dueDate || new Date().toISOString().split('T')[0]),
            firstDueDate: paymentMethod === 'credito' ? firstDueDate : null,
            paymentMethod,
            transferBank: paymentMethod === 'transferencia' ? transferBank : null,
            transferDestinationAccount: paymentMethod === 'transferencia' ? transferDestinationAccount : null,
            installmentsCount: paymentMethod === 'credito' ? (parseInt(String(installmentsCount), 10) || 1) : 1,
            installmentFrequency: paymentMethod === 'credito' ? installmentFrequency : null,
            abono: paymentMethod === 'credito' ? parseFloat(abono) || 0 : 0,
            abonoPaymentMethod: (paymentMethod === 'credito' && (parseFloat(abono) || 0) > 0) ? abonoPaymentMethod : null,
            abonoBankAccountId:
                paymentMethod === 'credito' && (parseFloat(abono) || 0) > 0 && abonoPaymentMethod === 'transferencia' && abonoBankAccountId
                    ? abonoBankAccountId
                    : null,
            deliveryMethod,
            deliveryFee: cleanFee,
            deliveryAddress: customerAddress,
            deliveryDate: deliveryMethod === 'domicilio' ? (deliveryDate || issueDate || null) : null,
            sellerEmployeeId: sellerEmployeeId || undefined,
            sellerName: chosenSeller
                ? `${chosenSeller.name || ''} ${chosenSeller.last_name || ''}`.trim()
                : undefined,
            items: itemsPayload
        };

        try {
            setIsSubmittingInvoice(true);
            setInvoiceSubmitError(null);
            const data = await submitInvoiceWithOfflineFallback(clientId, body);
            if (data.success) {
                if (data.offlineQueued && data.invoice) {
                    setInvoices((prev) => [data.invoice, ...prev]);
                    alert(`Factura #${data.invoice.invoice_number} guardada en modo Offline (IndexedDB). Se sincronizará automáticamente al volver internet.`);
                } else {
                    loadBillingData();
                }
                setHighDiscountItemsPending([]);
                setIsFormOpen(false);
                setFormStep(1);
                if (modalOnlyMode) {
                    modalOnlyMode.onCreated?.();
                    modalOnlyMode.onClose();
                }
            } else {
                setInvoiceSubmitError(data.error || 'No se pudo emitir la factura.');
            }
        } catch (err: any) {
            setInvoiceSubmitError(err?.message ? `Error al registrar la factura: ${err.message}` : 'Error de conexión al registrar la factura.');
        } finally {
            setIsSubmittingInvoice(false);
        }
    };

    const handleCreateInvoiceSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmittingInvoice) return;
        setInvoiceSubmitError(null);

        if (selectedItems.length === 0 || selectedItems.some(i => i.productType === 'inventory' && !i.productId)) {
            setInvoiceSubmitError('Por favor selecciona un producto válido en todas las líneas del Paso 2.');
            return;
        }

        const highDiscounts: HighDiscountConfirmItem[] = selectedItems
            .filter(item => (item.discountPercentage || 0) > 50)
            .map(item => {
                const name = item.productType === 'lens'
                    ? (item.productName || 'Servicio de Lentes')
                    : (item.productName || products.find(p => p.id === item.productId)?.name || 'Producto');
                const qty = item.quantity || 1;
                const price = item.price || 0;
                const pct = item.discountPercentage || 0;
                return {
                    name,
                    discountPercentage: pct,
                    quantity: qty,
                    originalPrice: price,
                    finalLineTotal: qty * price * (1 - pct / 100),
                };
            });

        if (highDiscounts.length > 0) {
            setHighDiscountItemsPending(highDiscounts);
            return;
        }

        await executeInvoiceSubmission();
    };

    const openQuickCustomerModal = (prefillValue?: string) => {
        setActiveDropdownField(null);
        setQuickCustType('persona');
        setQuickCustError(null);
        const trimmed = (prefillValue || customerName || customerDocumentNumber || customerPhone || '').trim();
        if (/^\d{5,12}$/.test(trimmed)) setQuickCustDocNum(trimmed);
        else if (/^\+?\d{7,15}$/.test(trimmed)) setQuickCustPhone(trimmed);
        else setQuickCustName(trimmed || customerName || '');
        setIsQuickCustomerOpen(true);
    };

    const handleSaveQuickCustomer = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!quickCustName.trim()) {
            setQuickCustError('El nombre es requerido.');
            return;
        }
        try {
            setQuickCustSaving(true);
            const json = await quickCreateCustomerApi(clientId, {
                name: quickCustName.trim(),
                last_name: quickCustType === 'empresa' ? '' : quickCustLastName.trim(),
                document_type: quickCustType === 'empresa' ? 'NIT' : quickCustDocType,
                document_number: quickCustDocNum.trim() || '222222222222',
                phone: quickCustPhone.trim() || '3000000000',
                email: quickCustEmail.trim() || null,
                address: quickCustAddress.trim() || null,
                customer_type: quickCustType
            });
            if (json.success && json.customer) {
                const newCust = json.customer;
                setCrmCustomers(prev => [newCust, ...prev]);
                setCustomerName(newCust.last_name ? `${newCust.name} ${newCust.last_name}` : newCust.name);
                setCustomerPhone(newCust.phone || '');
                setCustomerDocumentType(newCust.document_type || 'CC');
                setCustomerDocumentNumber(newCust.document_number || '');
                setCustomerEmail(newCust.email || '');
                setCustomerAddress(newCust.address || '');
                setIsQuickCustomerOpen(false);
            } else {
                setQuickCustError(json.error || 'Error al guardar el cliente.');
            }
        } finally {
            setQuickCustSaving(false);
        }
    };

    const renderSuggestions = (queryStr: string, currentFieldVal: string, onSelectNew: () => void) => {
        const query = queryStr.toLowerCase().trim();
        const filtered = !query ? crmCustomers : crmCustomers.filter(c => {
            const full = `${c.name} ${c.last_name || ''}`.toLowerCase();
            return full.includes(query) || (c.document_number && c.document_number.includes(query)) || (c.phone && c.phone.includes(query));
        });

        return (
            <div className="absolute left-0 right-0 top-[70px] bg-white border border-[#161616] shadow-2xl z-50 max-h-60 overflow-y-auto divide-y divide-[#E2DFD7] rounded-none">
                {filtered.length === 0 ? (
                    <div className="p-3 text-xs text-[#6B6862] italic text-center bg-white">No hay coincidencias.</div>
                ) : (
                    filtered.map(c => (
                        <button
                            key={c.id}
                            type="button"
                            data-tour="dropdown-pos-customer-option"
                            onClick={() => {
                                setCustomerName(c.last_name ? `${c.name} ${c.last_name}` : c.name);
                                setCustomerPhone(c.phone || '');
                                setCustomerDocumentType(c.document_type || 'CC');
                                setCustomerDocumentNumber(c.document_number || '');
                                setCustomerEmail(c.email || '');
                                setCustomerAddress(c.address || '');
                                setActiveDropdownField(null);
                            }}
                            className="w-full text-left p-3 hover:bg-[#FAF8F5] text-xs text-[#161616] font-medium flex justify-between items-center transition-colors cursor-pointer border-0 bg-transparent"
                        >
                            <div className="truncate pr-2">
                                <p className="font-bold text-[#161616] truncate">{c.name} {c.last_name || ''}</p>
                                <p className="text-[10px] text-[#6B6862] truncate">{c.email || 'Sin correo'} • {c.phone}</p>
                            </div>
                            <span className="text-[10px] bg-[#F6F4EE] text-[#161616] border border-[#E2DFD7] px-2 py-0.5 font-bold font-mono uppercase shrink-0">
                                {c.document_type || 'CC'}: {c.document_number}
                            </span>
                        </button>
                    ))
                )}
                {currentFieldVal.trim() !== '' && (
                    <button
                        type="button"
                        onClick={onSelectNew}
                        className="w-full text-left p-3 hover:bg-[#FAF8F5] text-xs text-[#D9381E] font-bold flex items-center gap-1.5 transition-colors cursor-pointer border-0 bg-transparent border-t border-[#E2DFD7]"
                    >
                        <span className="material-symbols-outlined text-[16px]">person_add</span>
                        Registrar como nuevo: "{currentFieldVal}"
                    </button>
                )}
            </div>
        );
    };

    const applyDatePreset = (preset: 'month' | 'today' | 'all') => {
        setDatePreset(preset);
        if (preset === 'month') {
            const bounds = getBogotaMonthBounds();
            setDateFrom(bounds.from);
            setDateTo(bounds.to);
        } else if (preset === 'today') {
            const today = getBogotaTodayStr();
            setDateFrom(today);
            setDateTo(today);
        } else {
            setDateFrom('');
            setDateTo('');
        }
    };

    const resetFilters = () => {
        const bounds = getBogotaMonthBounds();
        setSearchTerm('');
        setStatusFilter('all');
        setSellerFilter('all');
        setDatePreset('month');
        setDateFrom(bounds.from);
        setDateTo(bounds.to);
        setMinAmount('');
        setMaxAmount('');
    };

    const resetForm = () => {
        setCustomerName('');
        setCustomerPhone('');
        setCustomerDocumentType('CC');
        setCustomerDocumentNumber('');
        setCustomerEmail('');
        setCustomerAddress('');
        setSelectedItems([{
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
            lensTreatment: ''
        }]);
        setPaymentMethod('efectivo');
        setTransferBankSelect('');
        setTransferBank('');
        setCustomTransferBank('');
        setTransferDestinationAccount('');
        setAbono('0');
        setAbonoPaymentMethod('efectivo');
        setAbonoBankAccountId('');
        setInstallmentsCount(1);
        setInstallmentFrequency('mensual');
        setFirstDueDate(getDefaultFirstDueDate('mensual'));
        setDueDate(getDefaultFirstDueDate('mensual'));
        setDeliveryMethod('local');
        setDeliveryFee('0');
        setDeliveryDate(new Date().toISOString().split('T')[0]);
        setDeliveryDateTouched(false);
        setNotes('');
        setInvoiceSubmitError(null);
        setHighDiscountItemsPending([]);
        setFormStep(1);
    };

    // Escucha apertura/prellenado desde el Copiloto Superior ("Nueva Factura" / buscar producto o cliente)
    const pendingCopilotProductIdRef = useRef<string | null>(null);
    const applyCopilotInvoicePrefillRef = useRef<(prefill?: any) => void>(() => undefined);
    applyCopilotInvoicePrefillRef.current = (prefill: any = {}) => {
        resetForm();
        if (prefill?.customerName) setCustomerName(String(prefill.customerName));
        if (prefill?.customerDocumentNumber) setCustomerDocumentNumber(String(prefill.customerDocumentNumber));
        if (prefill?.customerPhone) setCustomerPhone(String(prefill.customerPhone));
        if (prefill?.customerEmail) setCustomerEmail(String(prefill.customerEmail));
        if (prefill?.customerAddress) setCustomerAddress(String(prefill.customerAddress));

        if (prefill?.productId) {
            const matched = products.find((p) => String(p.id) === String(prefill.productId));
            if (matched) {
                handleItemChange(0, 'productId', String(matched.id));
            } else {
                pendingCopilotProductIdRef.current = String(prefill.productId);
                if (prefill?.productName) {
                    handleItemChange(0, 'productSearch', String(prefill.productName));
                }
            }
        }
        setIsFormOpen(true);
    };

    useEffect(() => {
        try {
            const rawPrefill = sessionStorage.getItem('frant_copilot_invoice_prefill');
            if (rawPrefill !== null) {
                sessionStorage.removeItem('frant_copilot_invoice_prefill');
                const parsed = rawPrefill ? JSON.parse(rawPrefill) : {};
                applyCopilotInvoicePrefillRef.current(parsed);
            }
        } catch {
            // Ignorar si almacenamiento restringido
        }
        const onOpenFromCopilot = (e: Event) => {
            try {
                sessionStorage.removeItem('frant_copilot_invoice_prefill');
            } catch {
                // Ignorar
            }
            applyCopilotInvoicePrefillRef.current((e as CustomEvent)?.detail || {});
        };
        window.addEventListener('frant:open-create-invoice-modal', onOpenFromCopilot);
        return () => window.removeEventListener('frant:open-create-invoice-modal', onOpenFromCopilot);
    }, []);

    useEffect(() => {
        const pendingId = pendingCopilotProductIdRef.current;
        if (!pendingId || products.length === 0) return;
        const matched = products.find((p) => String(p.id) === pendingId);
        if (matched) {
            pendingCopilotProductIdRef.current = null;
            setSelectedItems((prev) => {
                const copy = [...prev];
                const cur = copy[0] || {
                    productId: '',
                    categoryId: '',
                    productSearch: '',
                    quantity: 1,
                    price: 0,
                    discountPercentage: 0,
                    productType: 'inventory' as const,
                };
                copy[0] = {
                    ...cur,
                    productId: matched.id,
                    productName: matched.name,
                    productSearch: matched.name,
                    categoryId: matched.category_id || cur.categoryId,
                    price: parseFloat(String(matched.price || 0)) || 0,
                    discountPercentage: matched.promo_discount ? parseFloat(String(matched.promo_discount)) : 0,
                    taxType: matched.tax_type || undefined,
                    taxRate: matched.tax_rate !== undefined && matched.tax_rate !== null ? Number(matched.tax_rate) : undefined,
                    taxIncluded: matched.tax_included !== undefined && matched.tax_included !== null ? Boolean(matched.tax_included) : true,
                };
                return copy;
            });
        }
    }, [products]);

    // Modales de Impresión de Factura y Cobro de Cuotas (Nivel 3 Modulado)
    const [invoiceToPrint, setInvoiceToPrint] = useState<any | null>(null);
    const [isInvoicePrintModalOpen, setIsInvoicePrintModalOpen] = useState<boolean>(false);

    const handlePrintInvoice = (invoice: Invoice) => {
        setInvoiceToPrint(invoice);
        setIsInvoicePrintModalOpen(true);
    };

    const [payModalInvoice, setPayModalInvoice] = useState<any | null>(null);
    const [isPayModalOpen, setIsPayModalOpen] = useState<boolean>(false);

    const handleOpenPayModal = (invoice: Invoice) => {
        setPayModalInvoice(invoice);
        setIsPayModalOpen(true);
    };

    // Filtrado de la tabla principal Wabi-Sabi
    const filteredInvoices = invoices.filter(inv => {
        const term = searchTerm.toLowerCase().trim();
        if (term) {
            const matchName = inv.customer_name?.toLowerCase().includes(term);
            const matchPhone = inv.customer_phone?.includes(term);
            const matchDoc = inv.customer_document_number?.includes(term);
            const matchInv = inv.invoice_number?.toLowerCase().includes(term);
            if (!matchName && !matchPhone && !matchDoc && !matchInv) return false;
        }
        if (statusFilter !== 'all') {
            const s = (inv.status || '').toLowerCase();
            if (statusFilter === 'paid' && !(s === 'paid' || s === 'pagada' || s === 'activa')) return false;
            if (statusFilter === 'pending' && !(s === 'pending' || s === 'pendiente' || s === 'draft')) return false;
            if (statusFilter === 'overdue' && !(s === 'overdue' || s === 'mora' || s === 'vencida')) return false;
        }
        if (sellerFilter !== 'all') {
            const selectedEmp = employees.find((e) => e.id === sellerFilter);
            const selectedEmpFullName = selectedEmp
                ? `${selectedEmp.name || ''} ${selectedEmp.last_name || ''}`.trim().toLowerCase().replace(/\s+/g, ' ')
                : '';
            const invSellerName = (inv.seller_name || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const matchesById = inv.seller_employee_id === sellerFilter;
            const matchesByName = !inv.seller_employee_id && Boolean(selectedEmpFullName) && invSellerName === selectedEmpFullName;
            if (!matchesById && !matchesByName) return false;
        }

        // Filtro por rango de fechas en zona horaria Colombia (America/Bogota)
        const invLocalYmd = toBogotaYmd(inv.created_at || inv.due_date);
        if (dateFrom && invLocalYmd && invLocalYmd < dateFrom) return false;
        if (dateTo && invLocalYmd && invLocalYmd > dateTo) return false;

        // Filtro por montos
        const total = parseFloat(inv.total_amount) || 0;
        if (minAmount && total < parseFloat(minAmount)) return false;
        if (maxAmount && total > parseFloat(maxAmount)) return false;

        return true;
    }).sort((a, b) => {
        if (sortBy === 'number_desc') {
            const numA = parseInt(a.invoice_number?.replace(/\D/g, '') || '0', 10);
            const numB = parseInt(b.invoice_number?.replace(/\D/g, '') || '0', 10);
            return numB - numA;
        }
        if (sortBy === 'number_asc') {
            const numA = parseInt(a.invoice_number?.replace(/\D/g, '') || '0', 10);
            const numB = parseInt(b.invoice_number?.replace(/\D/g, '') || '0', 10);
            return numA - numB;
        }
        if (sortBy === 'date_asc') {
            return new Date(a.created_at || a.due_date).getTime() - new Date(b.created_at || b.due_date).getTime();
        }
        return new Date(b.created_at || b.due_date).getTime() - new Date(a.created_at || a.due_date).getTime();
    });

    const initializedModalKeyRef = useRef<string | null>(null);

    // Efecto para modo popup externo (Cockpit): inicializar una sola vez por apertura sin reiniciar pasos
    useEffect(() => {
        if (!modalOnlyMode) {
            initializedModalKeyRef.current = null;
            return;
        }
        const c = modalOnlyMode.initialCustomer;
        const initKey = c ? `cust:${c.document_number || ''}:${c.name || ''}:${c.phone || ''}` : 'open';
        if (initializedModalKeyRef.current === initKey) {
            return;
        }
        initializedModalKeyRef.current = initKey;
        setIsFormOpen(true);
        setFormStep(1);
        if (c) {
            const fullName = `${c.name || ''} ${c.last_name || ''}`.trim();
            setCustomerName(fullName);
            setCustomerDocumentType(c.document_type || 'CC');
            setCustomerDocumentNumber(c.document_number || '');
            setCustomerPhone(c.phone || '');
            setCustomerEmail(c.email || '');
            setCustomerAddress(c.address || '');
        }
    }, [modalOnlyMode]);

    return (
        <div className={modalOnlyMode ? '' : 'space-y-6 text-[#161616] font-sans'}>
            {!modalOnlyMode && (
                <>
            <OfflineSyncBanner clientId={clientId} onSynced={loadBillingData} />
            {fetchError && (
                <div className="p-3 bg-[#FFF5F5] border-l-4 border-[#D9381E] text-xs text-[#D9381E] font-mono">
                    {fetchError}
                </div>
            )}

            {/* Header Editorial Wabi-Sabi */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2DFD7] pb-5 mb-8">
                <div>
                    <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-widest font-sans block mb-1">VENTAS & FACTURACIÓN</span>
                    <h2 className="font-serif text-4xl sm:text-5xl font-normal text-[#161616] tracking-tight leading-none">Facturación POS & Electrónica DIAN</h2>
                    <p className="text-xs text-[#6B6862] mt-2 font-sans">Emisión y control de facturas POS y Electrónicas DIAN con CUFE, QR fiscal y tiquetes térmicos 80mm.</p>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                        type="button"
                        onClick={() => setShowUpgradeModal(true)}
                        className="bg-white hover:bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] text-[11px] font-bold py-2.5 px-3 flex items-center gap-1.5 transition cursor-pointer uppercase tracking-wider shrink-0"
                    >
                        <span className="material-symbols-outlined text-[16px] text-[#D9381E]">workspace_premium</span>
                        Planes & Upgrade
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsHistoricalModalOpen(true)}
                        className="bg-[#C8A968] hover:bg-[#B39353] text-[#161616] text-[12px] font-bold py-2.5 px-4 flex items-center gap-1.5 transition-all cursor-pointer border-0 uppercase tracking-widest shadow-sm shrink-0"
                    >
                        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0012 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75z" />
                        </svg>
                        <span>FACTURAS HISTÓRICAS</span>
                    </button>
                    <button
                        type="button"
                        onClick={handleOpenEmailHistory}
                        className="bg-white hover:bg-[#FAF8F5] text-[#161616] text-[12px] font-bold py-2.5 px-3.5 flex items-center gap-1.5 transition-all cursor-pointer border border-[#E2DFD7] uppercase tracking-wider shadow-sm shrink-0"
                        title="Ver historial de todas las facturas enviadas por correo electrónico"
                    >
                        <span className="material-symbols-outlined text-[16px] text-blue-600">history_edu</span>
                        HISTORIAL DE CORREOS
                    </button>
                    {!isBillingReadOnly && (
                        <button
                            type="button"
                            data-tour="btn-new-invoice"
                            onClick={() => { resetForm(); setIsFormOpen(true); }}
                            className="bg-[#161616] hover:bg-[#D9381E] text-white text-[12px] font-bold py-2.5 px-5 flex items-center gap-2 transition-all cursor-pointer border-0 uppercase tracking-widest shadow-sm shrink-0"
                        >
                            + CREAR FACTURA
                        </button>
                    )}
                </div>
            </div>

            {/* Selector Rápido de Período en Facturación */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5 bg-[#FAF8F5] border border-[#E2DFD7] px-4 py-2.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#6B6862] mr-1">
                        Período KPI:
                    </span>
                    {([
                        { id: 'month', label: 'Mes Actual' },
                        { id: 'today', label: 'Hoy' },
                        { id: 'all', label: 'Todo el Historial' },
                    ] as Array<{ id: 'month' | 'today' | 'all'; label: string }>).map((opt) => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => applyDatePreset(opt.id)}
                            className={`px-3 py-1 text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition rounded-none ${
                                datePreset === opt.id
                                    ? 'bg-[#161616] text-white border-[#161616]'
                                    : 'bg-white text-[#161616] border-[#E2DFD7] hover:border-[#161616]'
                            }`}
                        >
                            {opt.label}
                        </button>
                    ))}
                </div>
                <div className="text-[11px] font-mono text-[#6B6862]">
                    {dateFrom || dateTo
                        ? `Rango activo: ${dateFrom || 'Inicio'} → ${dateTo || 'Hoy'}`
                        : 'Mostrando todo el historial de facturas'}
                </div>
            </div>

            {/* METRICAS Y PROGRESO DE FACTURACIÓN WABI-SABI */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-10">
                {/* Tarjeta Ventas Totales (calculada sobre filteredInvoices para cuadrar con el período y vendedor) */}
                {(() => {
                    const activeInvoices = filteredInvoices.filter(inv => inv.status !== ('annulled' as any) && inv.status !== ('anulada' as any) && (inv.status as any) !== 'cancelled');
                    const totalFacturado = activeInvoices.reduce((sum, inv) => sum + (parseFloat(inv.total_amount) || 0), 0);
                    const totalRecaudado = activeInvoices.reduce((sum, inv) => {
                        const rawTotal = parseFloat(inv.total_amount) || 0;
                        const rawPaid = parseFloat(String(inv.total_paid ?? '0'));
                        const installmentsCnt = Number(inv.total_installments_count || 0);
                        // Si está pagada de contado (sin cuotas) y total_paid vino en 0, su recaudo es el total_amount
                        const paid = (inv.status === 'paid' && installmentsCnt === 0 && rawPaid <= 0)
                            ? rawTotal
                            : (isNaN(rawPaid) ? 0 : rawPaid);
                        return sum + paid;
                    }, 0);
                    const totalCartera = activeInvoices.reduce((sum, inv) => {
                        const balance = parseFloat(String(inv.balance_due ?? 0));
                        return sum + (isNaN(balance) ? 0 : balance);
                    }, 0);
                    const periodBadge =
                        datePreset === 'today'
                            ? 'Hoy'
                            : datePreset === 'month'
                            ? 'Mes Actual'
                            : datePreset === 'all'
                            ? 'Todo el Historial'
                            : 'Rango Filtrado';
                    const selectedSellerObj = sellerFilter !== 'all' ? employees.find(e => e.id === sellerFilter) : null;

                    return (
                        <div className="bg-white border border-[#E2DFD7] p-6 flex flex-col justify-between transition-all hover:border-[#161616]">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] uppercase tracking-widest text-[#6B6862] font-semibold flex items-center gap-1.5">
                                    <span className="material-symbols-outlined text-[16px] text-[#D9381E]">payments</span>
                                    TOTAL FACTURADO ({activeInvoices.length})
                                </span>
                                <span className="text-[10px] px-2.5 py-0.5 bg-[#FAF8F5] border border-[#E2DFD7] font-mono font-bold text-[#161616] uppercase tracking-wider">
                                    {selectedSellerObj ? `${periodBadge} · ${selectedSellerObj.name}` : periodBadge}
                                </span>
                            </div>
                            <div className="mt-4">
                                <h2 className="font-serif text-4xl sm:text-5xl text-[#161616] font-normal leading-none font-mono">
                                    ${totalFacturado.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                                </h2>
                                <p className="text-[#6B6862] text-xs mt-2 font-sans">
                                    Ventas facturadas vigentes del filtro actual (excluye anuladas)
                                </p>

                                {/* Desglose de Recaudo vs Cartera de estas mismas facturas */}
                                <div className="mt-4 pt-3 border-t border-[#E2DFD7] grid grid-cols-2 gap-3">
                                    <div className="bg-[#FAF8F5] p-2.5 border border-[#E2DFD7]">
                                        <span className="text-[10px] uppercase tracking-wider text-[#137333] font-bold block font-mono">
                                            💵 Pagado (de estas facturas)
                                        </span>
                                        <span className="text-sm font-bold font-mono text-[#161616] mt-0.5 block">
                                            ${totalRecaudado.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                                        </span>
                                    </div>
                                    <div className="bg-[#FAF8F5] p-2.5 border border-[#E2DFD7]">
                                        <span className="text-[10px] uppercase tracking-wider text-[#D9381E] font-bold block font-mono">
                                            📋 Cartera por Cobrar
                                        </span>
                                        <span className="text-sm font-bold font-mono text-[#161616] mt-0.5 block">
                                            ${totalCartera.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                })()}

                {/* Tarjeta Plan & DIAN Quota */}
                {planStatus && (
                    <div className="bg-white border border-[#E2DFD7] border-l-4 border-l-[#D9381E] p-6 flex flex-col justify-between transition-all hover:border-[#161616]">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] uppercase tracking-widest text-[#6B6862] font-semibold flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[16px] text-[#D9381E]">verified</span>
                                PLAN ACTUAL & DIAN
                            </span>
                            <span className="text-xs font-bold uppercase text-[#D9381E] tracking-wider flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0"></span>
                                <span>
                                  {planStatus.isBillingExempt
                                    ? 'Full Cortesía ∞'
                                    : planStatus.viewerSuperadminBypass
                                    ? `SuperAdmin Full (${planStatus.actualPlanName || 'Sin Restricción'})`
                                    : planStatus.planTier === 'escala' || planStatus.planTier === 'enterprise'
                                    ? 'Plan Escala'
                                    : planStatus.planTier === 'crecimiento' || planStatus.planTier === 'pro'
                                    ? 'Plan Crecimiento'
                                    : planStatus.planTier === 'trial'
                                    ? 'Trial 14 Días'
                                    : 'Plan Esencial'}
                                </span>
                            </span>
                        </div>
                        <div className="mt-4 flex items-end justify-between gap-4">
                            <div>
                                <h2 className="font-serif text-4xl sm:text-5xl text-[#161616] font-normal leading-none font-mono flex items-baseline gap-2">
                                    {planStatus.used || 0}{' '}
                                    <span className="font-sans text-sm text-[#6B6862] font-normal">
                                      / {planStatus.isUnlimited ? '∞' : (planStatus.limit || 0)}
                                    </span>
                                </h2>
                                <p className="text-[#6B6862] text-xs mt-3 font-sans">Documentos DIAN emitidos (Bolsa Anual por NIT)</p>
                            </div>
                            {!planStatus.isBillingExempt &&
                              !planStatus.viewerSuperadminBypass &&
                              (planStatus.planTier === 'esencial' || planStatus.planTier === 'basic' || planStatus.planTier === 'trial' || !planStatus.allowed) && (
                                <button
                                    type="button"
                                    onClick={() => setShowUpgradeModal(true)}
                                    className="bg-[#D9381E] hover:bg-[#b82e18] text-white font-bold text-[11px] px-3.5 py-2 transition uppercase tracking-wider cursor-pointer border-0 shrink-0"
                                >
                                    Ampliar Cupo / Plan
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Barra de Filtros Wabi-Sabi */}
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 border-b border-[#E2DFD7] pb-4 mb-6">
                <div className="relative flex-1 flex items-center min-w-[280px]">
                    <span className="material-symbols-outlined text-[18px] text-[#6B6862] mr-2 shrink-0">search</span>
                    <input
                        type="text"
                        placeholder="Buscar por cliente, N° factura, teléfono o cédula..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full bg-transparent border-none py-1.5 text-xs text-[#161616] placeholder-[#6B6862] outline-none font-sans"
                    />
                </div>
                <div className="flex items-center gap-3 flex-wrap text-xs text-[#161616]">
                    <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-[#6B6862] uppercase tracking-wider font-bold">ESTADO:</span>
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value as any)}
                            className="bg-white border border-[#E2DFD7] py-1.5 px-2.5 text-xs text-[#161616] outline-none cursor-pointer rounded-none font-sans"
                        >
                            <option value="all">Todas las Facturas</option>
                            <option value="paid">Pagadas</option>
                            <option value="pending">Pendientes</option>
                            <option value="overdue">En Mora</option>
                        </select>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-[#6B6862] uppercase tracking-wider font-bold">ORDENAR:</span>
                        <select
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value as any)}
                            className="bg-white border border-[#E2DFD7] py-1.5 px-2.5 text-xs text-[#161616] font-semibold outline-none cursor-pointer rounded-none font-sans"
                        >
                            <option value="number_desc">Consecutivo (Mayor → Menor)</option>
                            <option value="number_asc">Consecutivo (Menor → Mayor)</option>
                            <option value="date_desc">Emisión (Más recientes)</option>
                            <option value="date_asc">Emisión (Más antiguas)</option>
                        </select>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-[#6B6862] uppercase tracking-wider font-bold">VENDEDOR:</span>
                        <select
                            value={sellerFilter}
                            onChange={(e) => setSellerFilter(e.target.value)}
                            className="bg-white border border-[#E2DFD7] py-1.5 px-2.5 text-xs text-[#161616] outline-none cursor-pointer rounded-none font-sans"
                        >
                            <option value="all">Todos los Vendedores</option>
                            {employees.map(emp => (
                                <option key={emp.id} value={emp.id}>
                                    {emp.name} {emp.last_name || ''} ({emp.role || 'Vendedor'})
                                </option>
                            ))}
                        </select>
                    </div>

                    <button
                        onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                        className={`px-3 py-1.5 rounded-none border text-xs font-semibold uppercase tracking-wider flex items-center gap-1 transition cursor-pointer ${
                            showAdvancedFilters || dateFrom || dateTo || minAmount || maxAmount
                                ? 'bg-[#161616] text-white border-[#161616]'
                                : 'bg-white border-[#E2DFD7] text-[#161616] hover:border-[#161616]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[16px]">tune</span>
                        Filtros
                    </button>

                    {(searchTerm || statusFilter !== 'all' || sellerFilter !== 'all' || dateFrom || dateTo || minAmount || maxAmount) && (
                        <button
                            onClick={resetFilters}
                            className="px-3 py-1.5 rounded-none bg-[#D9381E] text-white text-xs font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-1 border-0"
                            title="Limpiar todos los filtros"
                        >
                            <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
                            Limpiar
                        </button>
                    )}
                </div>
            </div>

            {/* Filtros Avanzados desplegables */}
            {showAdvancedFilters && (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 bg-[#FAF8F5] border border-[#E2DFD7] mb-6 text-xs">
                    <div className="flex flex-col gap-1">
                        <label className="text-[10px] text-[#6B6862] font-bold uppercase tracking-wider">Fecha Desde</label>
                        <input
                            type="date"
                            value={dateFrom}
                            onChange={(e) => {
                                setDateFrom(e.target.value);
                                setDatePreset('custom');
                            }}
                            className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] outline-none focus:border-[#161616] rounded-none"
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <label className="text-[10px] text-[#6B6862] font-bold uppercase tracking-wider">Fecha Hasta</label>
                        <input
                            type="date"
                            value={dateTo}
                            onChange={(e) => {
                                setDateTo(e.target.value);
                                setDatePreset('custom');
                            }}
                            className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] outline-none focus:border-[#161616] rounded-none"
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <label className="text-[10px] text-[#6B6862] font-bold uppercase tracking-wider">Monto Mínimo ($)</label>
                        <input
                            type="number"
                            step="any"
                            placeholder="Ej: 50000"
                            value={minAmount}
                            onChange={(e) => setMinAmount(e.target.value)}
                            className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] outline-none focus:border-[#161616] font-mono rounded-none"
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <label className="text-[10px] text-[#6B6862] font-bold uppercase tracking-wider">Monto Máximo ($)</label>
                        <input
                            type="number"
                            step="any"
                            placeholder="Ej: 500000"
                            value={maxAmount}
                            onChange={(e) => setMaxAmount(e.target.value)}
                            className="bg-white border border-[#E2DFD7] p-2 text-xs text-[#161616] outline-none focus:border-[#161616] font-mono rounded-none"
                        />
                    </div>
                </div>
            )}

            {/* TABLA DE FACTURAS WABI-SABI (PRODUCCIÓN VPS) */}
            {loading ? (
                <div className="flex justify-center py-12">
                    <div className="w-8 h-8 border-2 border-[#D9381E] border-t-transparent rounded-full animate-spin"></div>
                </div>
            ) : fetchError ? (
                <div className="bg-white border border-[#E2DFD7] p-8 text-center space-y-3">
                    <span className="material-symbols-outlined text-4xl text-[#D9381E]">wifi_off</span>
                    <p className="text-sm font-semibold text-[#D9381E]">{fetchError}</p>
                    <button
                        onClick={() => loadBillingData()}
                        className="bg-[#161616] hover:bg-[#D9381E] text-white text-xs font-semibold py-2 px-4 rounded-none transition cursor-pointer uppercase tracking-wider border-0"
                    >
                        Reintentar
                    </button>
                </div>
            ) : filteredInvoices.length === 0 ? (
                <div className="bg-white border border-[#E2DFD7] p-12 text-center space-y-2">
                    <span className="material-symbols-outlined text-3xl text-[#6B6862]">receipt_long</span>
                    <p className="text-sm text-[#6B6862]">
                        {invoices.length === 0 ? 'Aún no hay facturas registradas. ¡Crea tu primera factura!' : 'No se encontraron facturas con los filtros seleccionados.'}
                    </p>
                    {(searchTerm || statusFilter !== 'all' || dateFrom || dateTo) && (
                        <button onClick={resetFilters} className="text-xs text-[#D9381E] hover:underline cursor-pointer border-0 bg-transparent font-bold">
                            Limpiar filtros
                        </button>
                    )}
                </div>
            ) : (
                <div className="bg-white border border-[#E2DFD7] overflow-x-auto table-responsive-wrapper">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-[#FAF8F5] border-b border-[#E2DFD7] text-[11px] text-[#6B6862] uppercase tracking-wider font-semibold">
                                <th className="p-4">Factura / Cliente</th>
                                <th className="p-4">Emisión</th>
                                <th className="p-4">WhatsApp</th>
                                <th className="p-4">Monto Total</th>
                                <th className="p-4">Despacho</th>
                                <th className="p-4">Vence</th>
                                <th className="p-4">Estado / Soporte</th>
                                <th className="p-4 text-right">Acciones</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2DFD7] text-xs">
                            {filteredInvoices.map((inv) => (
                                <tr 
                                    key={inv.id} 
                                    onClick={() => handleOpenInvoiceDetail(inv)}
                                    className="hover:bg-[#FAF8F5] transition-colors cursor-pointer group"
                                >
                                    <td className="p-4">
                                        <div className="flex items-center gap-3">
                                            <span className="font-semibold text-[#161616] text-xs font-mono bg-[#F6F4EE] py-1 px-2.5 border border-[#E2DFD7] group-hover:border-[#161616] transition shrink-0">
                                                {inv.invoice_number}
                                            </span>
                                            <div>
                                                <p className="font-bold text-[#161616] text-sm group-hover:text-[#D9381E] transition">{inv.customer_name}</p>
                                                <p className="text-xs text-[#3F3D38] flex items-center gap-1.5 mt-0.5 font-semibold font-sans">
                                                    <svg className="w-4 h-4 text-[#10B981] shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" />
                                                    </svg>
                                                    <span>
                                                        {inv.payment_method === 'efectivo' || inv.payment_method === 'contado' ? 'Efectivo' :
                                                         inv.payment_method === 'transferencia' ? `Transf. (${inv.transfer_bank || 'Banco'})` :
                                                         inv.payment_method === 'tarjeta_credito' || inv.payment_method === 'tarjeta' ? 'Tarjeta Crédito' :
                                                         inv.payment_method === 'tarjeta_debito' ? 'Tarjeta Débito' :
                                                         inv.payment_method === 'sistecredito' ? 'Sistecrédito' :
                                                         inv.payment_method === 'addi' ? 'Addi' :
                                                         `Crédito (${inv.installments_count || 1} cuotas)`}
                                                    </span>
                                                </p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="p-4 text-xs font-sans font-medium text-[#161616]">
                                        <div>
                                            <p className="font-bold text-[#161616] text-xs">
                                                {inv.created_at ? formatLocalDate(inv.created_at) : 'N/A'}
                                            </p>
                                            <p className="text-xs text-[#3F3D38] font-sans font-medium mt-0.5">
                                                {inv.created_at ? formatLocalTime(inv.created_at) : ''}
                                            </p>
                                        </div>
                                    </td>
                                    <td className="p-4 font-mono text-xs font-medium text-[#3F3D38]">+{inv.customer_phone}</td>
                                    <td className="p-4 font-bold text-[#161616] text-sm font-mono tabular-nums">
                                        <div>{formatPrice(parseFloat(inv.total_amount) + parseFloat(inv.delivery_fee || '0'))}</div>
                                        {['credito', 'crédito', 'cuotas'].includes((inv.payment_method || '').toLowerCase()) && (
                                            <div className="flex flex-col text-[11px] font-sans font-normal mt-1 leading-tight">
                                                <span className="text-[#137333] font-semibold">
                                                    Abono: {formatPrice(inv.total_paid || 0)}
                                                </span>
                                                {parseFloat(String(inv.balance_due !== undefined ? inv.balance_due : (parseFloat(String(inv.total_amount)) - Number(inv.total_paid || 0)))) > 0 ? (
                                                    <span className="text-[#C5221F] font-bold">
                                                        Saldo: {formatPrice(inv.balance_due !== undefined ? inv.balance_due : (parseFloat(String(inv.total_amount)) - Number(inv.total_paid || 0)))}
                                                    </span>
                                                ) : (
                                                    <span className="text-[#137333] font-bold">✓ Saldado</span>
                                                )}
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-4 text-xs text-[#3F3D38] font-semibold font-sans">
                                        <div className="inline-flex items-center gap-1.5 uppercase text-xs tracking-wide bg-[#FAF8F5] px-2.5 py-1 border border-[#E2DFD7] text-[#161616]">
                                            <span className="material-symbols-outlined text-[15px]">
                                                {inv.delivery_method === 'domicilio' ? 'local_shipping' : 'storefront'}
                                            </span>
                                            {inv.delivery_method === 'domicilio' ? `Envío (${inv.delivery_status})` : 'Local'}
                                        </div>
                                    </td>
                                    <td className="p-4 text-xs font-medium text-[#3F3D38]">
                                        <div className="font-sans">
                                            <p className="font-semibold text-[#161616] text-xs">{inv.due_date ? formatLocalDate(inv.due_date) : 'N/A'}</p>
                                            {['credito', 'crédito', 'cuotas'].includes((inv.payment_method || '').toLowerCase()) && (
                                                <span className={`text-[11px] px-2 py-0.5 font-bold uppercase tracking-wider block w-max mt-1 border font-sans ${
                                                    inv.status === 'paid' 
                                                        ? 'bg-[#E6F4EA] text-[#14532D] border-[#86EFAC]' 
                                                        : 'bg-[#FEF7E0] text-[#7A5A00] border-[#FEEFC3]'
                                                }`}>
                                                    {inv.status === 'paid' ? 'Crédito Saldado' : 'Vence Cuota'}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="p-4 space-y-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className={`px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider font-sans ${
                                                inv.status === 'paid' ? 'bg-[#E6F4EA] text-[#14532D] border border-[#86EFAC]' :
                                                inv.status === 'overdue' ? 'bg-[#FCE8E6] text-[#C5221F] border border-[#F5C6CB]' :
                                                'bg-[#FEF7E0] text-[#7A5A00] border border-[#FEEFC3]'
                                            }`}>
                                                {inv.status === ('annulled' as any) || inv.status === ('anulada' as any) ? 'ANULADA' : inv.status === 'paid' ? 'Pagado' : inv.status === 'overdue' ? 'Mora' : 'Pendiente'}
                                            </span>
                                            {inv.payment_receipt_url && (
                                                <span 
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setLightboxUrl(inv.payment_receipt_url!);
                                                    }}
                                                    className="bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] hover:border-[#161616] px-2 py-0.5 text-[11px] font-bold flex items-center gap-1 cursor-pointer uppercase tracking-wider font-sans"
                                                    title="Ver foto del comprobante de transferencia"
                                                >
                                                    <span className="material-symbols-outlined text-[13px] text-[#D9381E]">receipt_long</span>
                                                    Soporte
                                                </span>
                                            )}

                                            {/* Indicativo Visual de Envío por Correo */}
                                            {inv.email_sent_count && inv.email_sent_count > 0 ? (
                                                <span 
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleOpenEmailPreview(inv);
                                                    }}
                                                    className="bg-emerald-50 text-emerald-900 border border-emerald-300 hover:border-emerald-600 px-2 py-0.5 text-[11px] font-bold flex items-center gap-1 cursor-pointer font-sans shadow-xs transition-colors"
                                                    title={`✓ Correo Enviado con Éxito\nDestinatario: ${inv.last_email_recipient || 'Cliente'}\nFecha: ${inv.last_email_sent_at ? formatLocalDate(inv.last_email_sent_at) + ' ' + formatLocalTime(inv.last_email_sent_at) : 'Enviado'}${inv.last_email_message_id ? '\nID Google Gmail: ' + inv.last_email_message_id : ''}\n(Haz clic para ver o reenviar)`}
                                                >
                                                    <span className="material-symbols-outlined text-[13px] text-emerald-600 font-bold">mark_email_read</span>
                                                    <span>Enviado</span>
                                                    {inv.email_sent_count > 1 && (
                                                        <span className="bg-emerald-200 text-emerald-950 text-[9px] px-1 rounded-full font-mono font-bold">
                                                            x{inv.email_sent_count}
                                                        </span>
                                                    )}
                                                </span>
                                            ) : inv.customer_email ? (
                                                <span 
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleOpenEmailPreview(inv);
                                                    }}
                                                    className="bg-[#FAF8F5] text-[#76746E] hover:text-[#161616] border border-[#E2DFD7] hover:border-[#161616] px-2 py-0.5 text-[10px] font-mono flex items-center gap-1 cursor-pointer transition-colors"
                                                    title={`Sin enviar por correo aún (Destinatario registrado: ${inv.customer_email}). Haz clic para enviar.`}
                                                >
                                                    <span className="material-symbols-outlined text-[12px]">mail</span>
                                                    <span>Sin Enviar</span>
                                                </span>
                                            ) : null}
                                        </div>
                                        {inv.status === 'paid' && inv.paid_at && (
                                            <div className="text-xs text-[#14532D] font-sans font-semibold flex items-center gap-1 mt-1" title={new Date(inv.paid_at).toLocaleString('es-CO')}>
                                                <span className="material-symbols-outlined text-[14px]">event_available</span>
                                                Pagado: {formatLocalDate(inv.paid_at)}
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-4 text-right" onClick={(e) => e.stopPropagation()}>
                                        <div className="flex justify-end gap-1.5">
                                            <button 
                                                onClick={() => handleOpenInvoiceDetail(inv)}
                                                className="p-1.5 bg-white hover:bg-[#FAF8F5] text-[#161616] rounded-none transition cursor-pointer flex items-center justify-center border border-[#E2DFD7]"
                                                title="Ver Detalle Completo de Factura"
                                            >
                                                <span className="material-symbols-outlined text-[16px]">visibility</span>
                                            </button>
                                            {!isBillingReadOnly && inv.status !== 'paid' && (
                                                <>
                                                    <button 
                                                        onClick={() => handleOpenPayModal(inv)}
                                                        disabled={actionLoadingId === inv.id}
                                                        className="p-1.5 bg-[#E6F4EA] hover:bg-[#c9ebd0] text-[#1E4620] border border-[#A8DADC] rounded-none transition cursor-pointer flex items-center justify-center disabled:opacity-40 font-bold"
                                                        title="Registrar Abono o Pago (Cuotas / Efectivo / Cartera)"
                                                    >
                                                        <span className="material-symbols-outlined text-[16px]">check</span>
                                                    </button>
                                                    <button 
                                                        onClick={() => handleTriggerCollection(inv.id)}
                                                        disabled={actionLoadingId === inv.id}
                                                        className="p-1.5 bg-white hover:bg-[#FAF8F5] text-[#D9381E] border border-[#E2DFD7] rounded-none transition cursor-pointer flex items-center justify-center disabled:opacity-40"
                                                        title="Enviar Cobro por WhatsApp"
                                                    >
                                                        <span className="material-symbols-outlined text-[16px]">send</span>
                                                    </button>
                                                </>
                                            )}
                                            <button 
                                                onClick={() => handleOpenEmailPreview(inv)}
                                                className={`p-1.5 border rounded-none transition cursor-pointer flex items-center justify-center ${
                                                    inv.email_sent_count && inv.email_sent_count > 0 
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 hover:border-emerald-500' 
                                                        : 'bg-white hover:bg-[#FAF8F5] text-[#161616] border-[#E2DFD7]'
                                                }`}
                                                title={inv.email_sent_count && inv.email_sent_count > 0 
                                                    ? `Factura ya enviada a ${inv.last_email_recipient || 'cliente'} (Haz clic para ver o reenviar)` 
                                                    : "Enviar Factura por Correo Electrónico"}
                                            >
                                                <span className="material-symbols-outlined text-[16px]">
                                                    {inv.email_sent_count && inv.email_sent_count > 0 ? 'mark_email_read' : 'mail'}
                                                </span>
                                            </button>
                                            <button 
                                                onClick={() => handlePrintInvoice(inv)}
                                                className="p-1.5 bg-white hover:bg-[#FAF8F5] text-[#161616] border border-[#E2DFD7] rounded-none transition cursor-pointer flex items-center justify-center"
                                                title="Vista Previa e Imprimir Factura (Media Carta / POS 80mm)"
                                            >
                                                <span className="material-symbols-outlined text-[16px]">print</span>
                                            </button>
                                            <button 
                                                onClick={() => openAuditModalForInvoice(inv)}
                                                className="p-1.5 bg-white hover:bg-[#FAF8F5] text-amber-600 border border-[#E2DFD7] rounded-none transition cursor-pointer flex items-center justify-center"
                                                title="Ver Historial de Cambios / Auditoría"
                                            >
                                                <span className="material-symbols-outlined text-[16px]">history</span>
                                            </button>
                                            {!isBillingReadOnly && inv.status !== ('annulled' as any) && inv.status !== ('anulada' as any) && (
                                                <button 
                                                    onClick={() => openAnnulModal(inv)}
                                                    className="p-1.5 bg-white hover:bg-red-50 text-[#D9381E] border border-[#E2DFD7] hover:border-[#D9381E] rounded-none transition cursor-pointer flex items-center justify-center font-bold"
                                                    title="Anular Factura (Restablece inventario y registra auditoría)"
                                                >
                                                    <span className="material-symbols-outlined text-[16px]">block</span>
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
                </>
            )}

            {/* Modales montados mediante linkFacturacion */}
            <CreateInvoiceModal
                isOpen={isFormOpen}
                onClose={() => {
                    setIsFormOpen(false);
                    modalOnlyMode?.onClose();
                }}
                onSubmit={handleCreateInvoiceSubmit}
                onRefresh={() => fetchInvoices(clientId)}
                formStep={formStep}
                setFormStep={setFormStep}
                invoiceNumber={invoiceNumber}
                setInvoiceNumber={setInvoiceNumber}
                issueDate={issueDate}
                setIssueDate={setIssueDate}
                customerName={customerName}
                setCustomerName={setCustomerName}
                customerPhone={customerPhone}
                setCustomerPhone={setCustomerPhone}
                customerDocumentType={customerDocumentType}
                setCustomerDocumentType={setCustomerDocumentType}
                customerDocumentNumber={customerDocumentNumber}
                setCustomerDocumentNumber={setCustomerDocumentNumber}
                customerEmail={customerEmail}
                setCustomerEmail={setCustomerEmail}
                customerAddress={customerAddress}
                setCustomerAddress={setCustomerAddress}
                activeDropdownField={activeDropdownField}
                setActiveDropdownField={setActiveDropdownField}
                renderSuggestions={renderSuggestions}
                openQuickCustomerModal={openQuickCustomerModal}
                clientProfile={clientProfile}
                tables={tables}
                selectedTableId={selectedTableId}
                setSelectedTableId={setSelectedTableId}
                selectedWaiterId={selectedWaiterId}
                setSelectedWaiterId={setSelectedWaiterId}
                taxMode={taxMode}
                setTaxMode={setTaxMode}
                includeTip={includeTip}
                setIncludeTip={setIncludeTip}
                tipPercentage={tipPercentage}
                setTipPercentage={setTipPercentage}
                products={products}
                selectedItems={selectedItems}
                barcodeScanInput={barcodeScanInput}
                setBarcodeScanInput={setBarcodeScanInput}
                handleBarcodeScan={handleBarcodeScan}
                handleItemChange={handleItemChange}
                handleSelectProduct={handleSelectProduct}
                handleRemoveItem={handleRemoveItem}
                handleAddItem={handleAddItem}
                handleAddLensServiceItem={handleAddLensServiceItem}
                paymentMethod={paymentMethod}
                setPaymentMethod={setPaymentMethod}
                transferBankSelect={transferBankSelect}
                setTransferBankSelect={setTransferBankSelect}
                setTransferBank={setTransferBank}
                customTransferBank={customTransferBank}
                setCustomTransferBank={setCustomTransferBank}
                transferDestinationAccount={transferDestinationAccount}
                setTransferDestinationAccount={setTransferDestinationAccount}
                bankAccounts={bankAccounts}
                abono={abono}
                setAbono={setAbono}
                abonoPaymentMethod={abonoPaymentMethod}
                setAbonoPaymentMethod={setAbonoPaymentMethod}
                abonoBankAccountId={abonoBankAccountId}
                setAbonoBankAccountId={setAbonoBankAccountId}
                installmentsCount={installmentsCount}
                setInstallmentsCount={setInstallmentsCount}
                installmentFrequency={installmentFrequency}
                setInstallmentFrequency={setInstallmentFrequency}
                firstDueDate={firstDueDate}
                setFirstDueDate={setFirstDueDate}
                dueDate={dueDate}
                setDueDate={setDueDate}
                getDefaultFirstDueDate={getDefaultFirstDueDate}
                deliveryMethod={deliveryMethod}
                setDeliveryMethod={setDeliveryMethod}
                deliveryFee={deliveryFee}
                setDeliveryFee={setDeliveryFee}
                deliveryDate={deliveryDate}
                setDeliveryDate={(d) => {
                    setDeliveryDateTouched(true);
                    setDeliveryDate(d);
                }}
                notes={notes}
                setNotes={setNotes}
                subtotalItems={totals.subtotalItems}
                taxAmount={totals.taxAmount}
                tipAmount={totals.tipAmount}
                totalAmount={totals.totalAmount}
                employees={employees}
                sellerEmployeeId={sellerEmployeeId}
                setSellerEmployeeId={setSellerEmployeeId}
                isSubmitting={isSubmittingInvoice}
                submitError={invoiceSubmitError}
            />

            <HighDiscountConfirmModal
                items={highDiscountItemsPending}
                isSubmitting={isSubmittingInvoice}
                onCancel={() => setHighDiscountItemsPending([])}
                onConfirm={async () => {
                    setHighDiscountItemsPending([]);
                    await executeInvoiceSubmission();
                }}
            />

            <InvoiceDetailModal
                isOpen={!!selectedInvoice}
                selectedInvoice={selectedInvoice}
                invoiceDetail={invoiceDetail}
                loadingDetail={loadingDetail}
                receiptInputUrl={receiptInputUrl}
                setReceiptInputUrl={setReceiptInputUrl}
                isUpdatingReceipt={isUpdatingReceipt}
                employees={employees}
                generatingElectronicId={generatingElectronicId}
                emailPreviewLoading={emailPreviewLoading}
                onClose={() => setSelectedInvoice(null)}
                onAssignSeller={handleAssignSeller}
                onSaveReceiptUrl={handleSaveReceiptUrl}
                onOpenLightbox={(url) => setLightboxUrl(url)}
                onSendWhatsApp={handleSendWhatsApp}
                onOpenEmailPreview={handleOpenEmailPreview}
                onPrintInvoice={(inv) => handlePrintInvoice(inv)}
                onPrintPOS={handlePrintPOS}
                onOpenAnnulModal={openAnnulModal}
                onGenerateElectronicInvoice={handleGenerateElectronic}
                readOnly={isBillingReadOnly}
            />

            {/* Modal de Vista Previa e Impresión de Facturas (Media Carta y POS 80mm) */}
            {isInvoicePrintModalOpen && invoiceToPrint && (
                <SaaSErpInvoicePrintModal
                    isOpen={isInvoicePrintModalOpen}
                    onClose={() => {
                        setIsInvoicePrintModalOpen(false);
                        setInvoiceToPrint(null);
                    }}
                    invoice={invoiceToPrint}
                    store={{
                        name: clientProfile?.name || 'Díaz Lab',
                        nit: clientProfile?.nit,
                        address: clientProfile?.address,
                        phoneNumber: clientProfile?.phoneNumber,
                        invoiceFooter: clientProfile?.invoiceFooter,
                        category: clientProfile?.category
                    }}
                    clientId={clientId}
                />
            )}

            {/* Modal de Cobro / Abonos de Cuotas Compartido con Cartera */}
            {isPayModalOpen && payModalInvoice && (
                <ProcessInstallmentPaymentModal
                    isOpen={isPayModalOpen}
                    onClose={() => {
                        setIsPayModalOpen(false);
                        setPayModalInvoice(null);
                    }}
                    clientId={clientId}
                    invoice={payModalInvoice}
                    onSuccess={() => {
                        loadBillingData();
                    }}
                />
            )}

            <AnnulInvoiceModal
                isOpen={annulModalOpen}
                invoice={invoiceToAnnul}
                annulReason={annulReason}
                setAnnulReason={setAnnulReason}
                annulError={annulError}
                annulLoading={annulLoading}
                onClose={() => setAnnulModalOpen(false)}
                onConfirm={handleAnnulInvoice}
            />

            <QuickCustomerModal
                isOpen={isQuickCustomerOpen}
                onClose={() => setIsQuickCustomerOpen(false)}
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
                onSubmit={handleSaveQuickCustomer}
            />

            <EmailPreviewModal
                isOpen={emailPreviewModalOpen}
                previewData={emailPreviewData}
                emailRecipient={emailRecipientInput}
                setEmailRecipient={setEmailRecipientInput}
                emailSubject={emailSubjectInput}
                setEmailSubject={setEmailSubjectInput}
                isSending={emailSending}
                onClose={() => setEmailPreviewModalOpen(false)}
                onConfirmSend={handleConfirmSendEmail}
            />

            <GmailNotConnectedModal
                isOpen={gmailNotConnectedModalOpen}
                isConnecting={isConnectingGmail}
                onClose={() => setGmailNotConnectedModalOpen(false)}
                onConnectRedirect={async () => {
                    try {
                        setIsConnectingGmail(true);
                        const token = localStorage.getItem('auth_token') || localStorage.getItem('token') || '';
                        const res = await fetch(`/api/clients/${clientId}/auth/gmail/url`, {
                            headers: { 'Authorization': `Bearer ${token}` }
                        });
                        const data = await res.json();
                        if (data.url) window.location.href = data.url;
                        else alert(data.error || 'No se pudo generar la URL de vinculación.');
                    } finally {
                        setIsConnectingGmail(false);
                    }
                }}
            />

            <GlobalEmailHistoryModal
                isOpen={globalEmailHistoryModalOpen}
                loading={loadingEmailLogs}
                emailLogs={emailLogsList}
                onClose={() => setGlobalEmailHistoryModalOpen(false)}
                onSelectInvoice={(invoiceId) => {
                    setGlobalEmailHistoryModalOpen(false);
                    const inv = invoices.find(i => i.id === invoiceId);
                    if (inv) handleOpenInvoiceDetail(inv);
                }}
            />

            <UpgradePlanModal
                isOpen={showUpgradeModal}
                onClose={() => setShowUpgradeModal(false)}
            />

            <PaymentReceiptLightbox
                imageUrl={lightboxUrl}
                onClose={() => setLightboxUrl(null)}
            />

            <AuditLogModal
                isOpen={auditModalOpen}
                onClose={() => setAuditModalOpen(false)}
                clientId={clientId}
                title={auditModalTitle}
                subtitle={auditModalSubtitle}
                entityType={auditEntityType}
                entityId={auditEntityId}
                module="Facturación"
            />

            <HistoricalInvoicesModal
                isOpen={isHistoricalModalOpen}
                onClose={() => setIsHistoricalModalOpen(false)}
                clientId={clientId}
                onSuccess={() => loadBillingData()}
                currentNextInvoiceNumber={invoiceNumber}
            />
        </div>
    );
};
