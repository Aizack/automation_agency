/**
 * invoicePrintGenerator.ts
 * Generador universal de documentos de impresión para Facturas Frant ERP.
 * Soporta dos formatos oficiales:
 *  1. 'media_carta': Formato Media Carta (140mm x 216mm / Half Letter) para impresoras convencionales
 *                    (láser / inyección de tinta). Diseño elegante, serif + sans-serif, idéntico al correo.
 *  2. 'pos_80': Formato Ticket Térmico POS 80mm para impresoras de rollo continuo.
 */

export interface InvoicePrintItem {
    quantity: number;
    product_name?: string;
    inventory_name?: string;
    product_type?: string;
    lens_design?: string;
    lens_material?: string;
    lens_treatment?: string;
    color?: string;
    variant_name?: string;
    price: number | string;
    discount?: number | string;
}

export interface InvoicePrintInstallment {
    installment_number: number;
    due_date: string;
    amount: number | string;
    paid_amount?: number | string;
    status: 'paid' | 'pending' | 'overdue' | string;
}

export interface InvoicePrintStore {
    name?: string;
    nit?: string;
    address?: string;
    phoneNumber?: string;
    phone_number?: string;
    logo_url?: string;
    invoiceFooter?: string;
    invoice_footer?: string;
    category?: string;
}

export interface InvoicePrintData {
    invoice_number: string | number;
    created_at?: string;
    customer_name?: string;
    customer_document_number?: string;
    customer_document?: string;
    customer_phone?: string;
    customer_email?: string;
    customer_address?: string;
    payment_method?: string;
    status?: string;
    total_amount: number | string;
    subtotal_amount?: number | string;
    delivery_fee?: number | string;
    tax_amount?: number | string;
    tip_amount?: number | string;
    notes?: string;
    items: InvoicePrintItem[];
    installments?: InvoicePrintInstallment[];
}

export type InvoicePrintFormat = 'media_carta' | 'pos_80';

export interface GenerateInvoiceHtmlOptions {
    invoice: InvoicePrintData;
    store: InvoicePrintStore;
    format: InvoicePrintFormat;
    copies?: number; // default 1
    copyLabel?: string; // e.g. "ORIGINAL" o "COPIA CLIENTE"
}

const formatCop = (value: number | string): string => {
    const num = Math.round(typeof value === 'number' ? value : parseFloat(value || '0'));
    return '$' + num.toLocaleString('es-CO');
};

const formatDateLong = (dateStr?: string): string => {
    if (!dateStr) return new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
    try {
        return new Date(dateStr).toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
    } catch {
        return dateStr;
    }
};

const formatDateShort = (dateStr?: string): string => {
    if (!dateStr) return new Date().toLocaleDateString('es-CO');
    try {
        return new Date(dateStr).toLocaleDateString('es-CO');
    } catch {
        return dateStr;
    }
};

/**
 * Genera el documento HTML completo listo para impresión o visualización en iframe.
 */
export function generateInvoiceHtml(options: GenerateInvoiceHtmlOptions): string {
    const { invoice, store, format, copies = 1 } = options;

    if (format === 'media_carta') {
        return buildMediaCartaHtml(invoice, store, copies);
    } else {
        return buildPos80Html(invoice, store, copies);
    }
}

/**
 * Plantilla Media Carta (Half Letter / 140x216mm / 5.5x8.5in)
 * Diseño refinado Wabi-Sabi, alta legibilidad, idéntico a la versión email pero optimizado para papel blanco.
 */
function buildMediaCartaHtml(invoice: InvoicePrintData, store: InvoicePrintStore, copies: number): string {
    const storeName = store.name || 'Díaz Lab';
    const storeNit = store.nit || '';
    const storeAddress = store.address || '';
    const storePhone = store.phoneNumber || store.phone_number || '';
    const storeFooter = store.invoiceFooter || store.invoice_footer || 'Garantía legal según normatividad vigente.';

    const totalAmount = parseFloat(String(invoice.total_amount || 0));
    const deliveryFee = parseFloat(String(invoice.delivery_fee || 0));
    const subtotalCalc = Math.max(0, totalAmount - deliveryFee);
    const taxAmount = parseFloat(String(invoice.tax_amount || 0));
    const tipAmount = parseFloat(String(invoice.tip_amount || 0));

    const isPaid = invoice.status === 'paid' || invoice.status === 'pagada';
    const isFinanced = ['credito', 'crédito', 'cuotas'].includes(String(invoice.payment_method || '').toLowerCase()) ||
        (invoice.installments && invoice.installments.length > 0);

    let totalPaid = 0;
    if (invoice.installments && invoice.installments.length > 0) {
        totalPaid = invoice.installments.reduce((acc, inst) => acc + parseFloat(String(inst.paid_amount || (inst.status === 'paid' ? inst.amount : 0))), 0);
    } else if (isPaid) {
        totalPaid = totalAmount;
    }
    const balanceDue = Math.max(0, totalAmount - totalPaid);

    const docNumber = invoice.customer_document_number || invoice.customer_document || '';

    // Renderizar una página por cada copia
    const pagesHtml = Array.from({ length: copies }).map((_, copyIndex) => {
        const copyBadge = copies > 1 
            ? (copyIndex === 0 ? 'ORIGINAL' : `COPIA ${copyIndex}`)
            : 'ORIGINAL';

        const itemsRows = (invoice.items || []).map((item) => {
            let desc = item.product_name || item.inventory_name || 'Producto';
            if (item.product_type === 'lens') {
                const specs = [item.lens_design, item.lens_material, item.lens_treatment].filter(Boolean).join(' • ');
                if (specs) desc += `<br><span style="font-size: 10px; color: #555;">${specs}</span>`;
            } else if (item.color || item.variant_name) {
                const variantDesc = [item.color, item.variant_name].filter(Boolean).join(' - ');
                if (variantDesc) desc += `<br><span style="font-size: 10px; color: #555;">${variantDesc}</span>`;
            }
            const unitPrice = parseFloat(String(item.price || 0));
            const lineTotal = unitPrice * (item.quantity || 1);

            return `
                <tr>
                    <td style="padding: 7px 6px; font-size: 11px; text-align: center; border-bottom: 1px solid #E2DFD7; font-family: monospace;">${item.quantity}</td>
                    <td style="padding: 7px 6px; font-size: 11px; border-bottom: 1px solid #E2DFD7; color: #161616;">${desc}</td>
                    <td style="padding: 7px 6px; font-size: 11px; text-align: right; border-bottom: 1px solid #E2DFD7; font-family: monospace;">${formatCop(unitPrice)}</td>
                    <td style="padding: 7px 6px; font-size: 11px; text-align: right; border-bottom: 1px solid #E2DFD7; font-family: monospace; font-weight: bold;">${formatCop(lineTotal)}</td>
                </tr>
            `;
        }).join('');

        return `
        <div class="page-container ${copyIndex > 0 ? 'page-break' : ''}">
            <!-- Header -->
            <table style="width: 100%; border-bottom: 2px solid #161616; padding-bottom: 10px; margin-bottom: 12px;">
                <tr>
                    <td style="vertical-align: top; width: 62%;">
                        <div style="font-family: 'Playfair Display', Georgia, serif; font-size: 18px; font-weight: 700; color: #161616; line-height: 1.1;">
                            ${storeName}
                        </div>
                        ${storeNit ? `<div style="font-size: 10px; color: #555; margin-top: 3px;">NIT / C.C.: <strong>${storeNit}</strong></div>` : ''}
                        ${storeAddress ? `<div style="font-size: 10px; color: #555; margin-top: 1px;">${storeAddress}</div>` : ''}
                        ${storePhone ? `<div style="font-size: 10px; color: #555; margin-top: 1px;">Tel: ${storePhone}</div>` : ''}
                    </td>
                    <td style="text-align: right; vertical-align: top; width: 38%;">
                        <div style="display: inline-block; border: 1.5px solid #161616; background: #FAF8F5; padding: 4px 10px; text-align: right;">
                            <div style="font-size: 9px; font-weight: bold; text-transform: uppercase; color: #D9381E; letter-spacing: 0.08em;">
                                FACTURA DE VENTA
                            </div>
                            <div style="font-size: 16px; font-weight: bold; color: #161616; font-family: monospace;">
                                #${invoice.invoice_number}
                            </div>
                        </div>
                        <div style="font-size: 9.5px; color: #555; margin-top: 4px;">
                            Fecha: <strong>${formatDateLong(invoice.created_at)}</strong>
                        </div>
                        <div style="font-size: 8.5px; font-weight: bold; color: #777; margin-top: 1px; letter-spacing: 0.05em;">
                            [${copyBadge}]
                        </div>
                    </td>
                </tr>
            </table>

            <!-- Cliente & Datos de Venta -->
            <table style="width: 100%; background: #FAF8F5; border: 1px solid #E2DFD7; padding: 8px 10px; margin-bottom: 12px; border-collapse: separate; border-spacing: 0;">
                <tr>
                    <td style="width: 60%; vertical-align: top;">
                        <div style="font-size: 9px; font-weight: bold; text-transform: uppercase; color: #6B6862; letter-spacing: 0.05em; margin-bottom: 2px;">
                            FACTURADO A:
                        </div>
                        <div style="font-size: 13px; font-weight: bold; color: #161616;">
                            ${invoice.customer_name || 'Consumidor Final'}
                        </div>
                        ${docNumber ? `<div style="font-size: 10px; color: #555; margin-top: 1px;">C.C. / NIT: <strong>${docNumber}</strong></div>` : ''}
                        ${invoice.customer_phone ? `<div style="font-size: 10px; color: #555; margin-top: 1px;">Tel: ${invoice.customer_phone}</div>` : ''}
                        ${invoice.customer_address ? `<div style="font-size: 10px; color: #555; margin-top: 1px;">Dir: ${invoice.customer_address}</div>` : ''}
                        ${invoice.customer_email ? `<div style="font-size: 10px; color: #555; margin-top: 1px;">Email: ${invoice.customer_email}</div>` : ''}
                    </td>
                    <td style="width: 40%; text-align: right; vertical-align: top;">
                        <div style="font-size: 9px; font-weight: bold; text-transform: uppercase; color: #6B6862; letter-spacing: 0.05em; margin-bottom: 3px;">
                            ESTADO DE PAGO:
                        </div>
                        <span style="display: inline-block; background: ${isPaid ? '#E6F4EA' : '#FEF7E0'}; color: ${isPaid ? '#1E4620' : '#7A5A00'}; border: 1px solid ${isPaid ? '#A8DADC' : '#FEEFC3'}; font-size: 10px; font-weight: bold; padding: 2px 7px; text-transform: uppercase; font-family: monospace;">
                            ${isPaid ? 'PAGADO' : 'PENDIENTE'}
                        </span>
                        ${invoice.payment_method ? `
                            <div style="font-size: 10px; color: #555; margin-top: 4px; text-transform: uppercase;">
                                Método: <strong>${invoice.payment_method}</strong>
                            </div>
                        ` : ''}
                    </td>
                </tr>
            </table>

            <!-- Resumen Financiero de Cuotas / Financiación (Si aplica) -->
            ${isFinanced ? `
            <div style="background: #FFFFFF; border: 1.5px solid #161616; padding: 8px 12px; margin-bottom: 12px;">
                <div style="font-size: 9.5px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.06em; color: #D9381E; border-bottom: 1px solid #E2DFD7; padding-bottom: 3px; margin-bottom: 6px;">
                    Plan de Cuotas & Control de Abonos
                </div>
                <table style="width: 100%; border-collapse: collapse; font-size: 10.5px;">
                    <tr>
                        <td style="padding: 2px 0; color: #555;">Valor Total Factura:</td>
                        <td style="padding: 2px 0; text-align: right; font-family: monospace; font-weight: bold; color: #161616;">${formatCop(totalAmount)}</td>
                    </tr>
                    <tr>
                        <td style="padding: 2px 0; color: #1E4620;">Abonado / Pagado a la Fecha:</td>
                        <td style="padding: 2px 0; text-align: right; font-family: monospace; font-weight: bold; color: #1E4620;">+ ${formatCop(totalPaid)}</td>
                    </tr>
                    <tr style="border-top: 1px dashed #E2DFD7;">
                        <td style="padding: 4px 0 2px; font-weight: bold; color: ${balanceDue > 0 ? '#C5221F' : '#1E4620'};">Saldo Restante por Pagar:</td>
                        <td style="padding: 4px 0 2px; text-align: right; font-family: monospace; font-weight: bold; font-size: 12px; color: ${balanceDue > 0 ? '#C5221F' : '#1E4620'};">${formatCop(balanceDue)}</td>
                    </tr>
                </table>
            </div>
            ` : ''}

            <!-- Tabla de Ítems / Productos -->
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 12px;">
                <thead>
                    <tr style="border-bottom: 2px solid #161616; background: #FAF8F5;">
                        <th style="padding: 6px 4px; font-size: 9.5px; font-weight: bold; text-transform: uppercase; color: #161616; width: 38px; text-align: center; letter-spacing: 0.05em;">Cant</th>
                        <th style="padding: 6px 6px; font-size: 9.5px; font-weight: bold; text-transform: uppercase; color: #161616; text-align: left; letter-spacing: 0.05em;">Descripción / Concepto</th>
                        <th style="padding: 6px 6px; font-size: 9.5px; font-weight: bold; text-transform: uppercase; color: #161616; text-align: right; width: 75px; letter-spacing: 0.05em;">Unitario</th>
                        <th style="padding: 6px 6px; font-size: 9.5px; font-weight: bold; text-transform: uppercase; color: #161616; text-align: right; width: 85px; letter-spacing: 0.05em;">Subtotal</th>
                    </tr>
                </thead>
                <tbody>
                    ${itemsRows}
                </tbody>
            </table>

            <!-- Totales & Pie -->
            <table style="width: 100%; margin-bottom: 14px;">
                <tr>
                    <td style="width: 55%; vertical-align: top; padding-right: 15px;">
                        <div style="font-size: 9px; color: #555; line-height: 1.4; border-left: 2px solid #E2DFD7; padding-left: 8px;">
                            ${storeFooter}
                        </div>
                        <div style="font-size: 9.5px; font-weight: bold; color: #161616; margin-top: 8px;">
                            ¡Gracias por su compra y confianza!
                        </div>
                    </td>
                    <td style="width: 45%; vertical-align: top;">
                        <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
                            <tr>
                                <td style="padding: 2px 0; color: #555;">Subtotal:</td>
                                <td style="padding: 2px 0; text-align: right; font-family: monospace;">${formatCop(subtotalCalc)}</td>
                            </tr>
                            ${deliveryFee > 0 ? `
                                <tr>
                                    <td style="padding: 2px 0; color: #555;">Envío / Domicilio:</td>
                                    <td style="padding: 2px 0; text-align: right; font-family: monospace;">${formatCop(deliveryFee)}</td>
                                </tr>
                            ` : ''}
                            ${taxAmount > 0 ? `
                                <tr>
                                    <td style="padding: 2px 0; color: #555;">Impuestos:</td>
                                    <td style="padding: 2px 0; text-align: right; font-family: monospace;">${formatCop(taxAmount)}</td>
                                </tr>
                            ` : ''}
                            ${tipAmount > 0 ? `
                                <tr>
                                    <td style="padding: 2px 0; color: #555;">Propina sugerida:</td>
                                    <td style="padding: 2px 0; text-align: right; font-family: monospace;">${formatCop(tipAmount)}</td>
                                </tr>
                            ` : ''}
                            <tr style="border-top: 2px solid #161616;">
                                <td style="padding: 6px 0 2px; font-size: 13px; font-weight: bold; color: #161616;">TOTAL:</td>
                                <td style="padding: 6px 0 2px; font-size: 15px; font-weight: bold; color: #D9381E; text-align: right; font-family: monospace;">${formatCop(totalAmount)}</td>
                            </tr>
                        </table>
                    </td>
                </tr>
            </table>

            <!-- Firma / Constancia de Entrega -->
            <div style="margin-top: 14px; padding-top: 10px; border-top: 1px dashed #E2DFD7; font-size: 9px; color: #777; display: flex; justify-content: space-between;">
                <div>Recibido Conforme: ____________________________________</div>
                <div>C.C. / NIT: ____________________</div>
            </div>
        </div>
        `;
    }).join('');

    return `
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <title>Factura #${invoice.invoice_number} - Media Carta</title>
        <style>
            @page {
                size: 5.5in 8.5in; /* Media Carta / Statement / Half Letter */
                margin: 6mm 8mm;
            }
            * {
                box-sizing: border-box;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
            }
            body {
                margin: 0;
                padding: 0;
                background-color: #FAF8F5;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                color: #161616;
                font-size: 11px;
                line-height: 1.35;
            }
            .page-container {
                max-width: 5.5in;
                margin: 0 auto;
                background: #FFFFFF;
                padding: 12px 14px;
                box-sizing: border-box;
            }
            @media screen {
                body {
                    padding: 16px;
                }
                .page-container {
                    border: 1px solid #E2DFD7;
                    box-shadow: 0 4px 18px rgba(0,0,0,0.06);
                    margin-bottom: 16px;
                }
            }
            @media print {
                body {
                    background: #FFFFFF !important;
                    padding: 0 !important;
                }
                .page-container {
                    border: none !important;
                    box-shadow: none !important;
                    padding: 0 !important;
                    width: 100% !important;
                    max-width: none !important;
                }
                .page-break {
                    page-break-before: always;
                    break-before: page;
                }
            }
        </style>
    </head>
    <body>
        ${pagesHtml}
    </body>
    </html>
    `;
}

/**
 * Plantilla Ticket Térmico POS (80mm)
 * Compacta, estilo caja registradora, monoespaciada para cabezales de 80mm o 58mm.
 */
function buildPos80Html(invoice: InvoicePrintData, store: InvoicePrintStore, copies: number): string {
    const storeName = store.name || 'Díaz Lab';
    const storeNit = store.nit ? `NIT: ${store.nit}` : '';
    const storeAddress = store.address || '';
    const storePhone = store.phoneNumber || store.phone_number ? `Tel: ${store.phoneNumber || store.phone_number}` : '';
    const storeFooter = store.invoiceFooter || store.invoice_footer || 'Garantía legal según normatividad vigente.';

    const totalAmount = parseFloat(String(invoice.total_amount || 0));
    const deliveryFee = parseFloat(String(invoice.delivery_fee || 0));
    const subtotalCalc = Math.max(0, totalAmount - deliveryFee);

    const docNumber = invoice.customer_document_number || invoice.customer_document || '';

    const pagesHtml = Array.from({ length: copies }).map((_, copyIndex) => {
        const copyBadge = copies > 1 ? (copyIndex === 0 ? 'ORIGINAL' : `COPIA ${copyIndex}`) : '';

        const itemsRows = (invoice.items || []).map((it) => {
            const desc = it.product_type === 'lens'
                ? `Lente (${it.lens_design || 'N/A'}, ${it.lens_material || ''})`
                : (it.inventory_name || it.product_name || 'Producto');
            const unitPrice = parseFloat(String(it.price || 0));
            const lineTotal = unitPrice * (it.quantity || 1);
            return `
                <tr>
                    <td style="padding: 3px 0; width: 12%;">${it.quantity}</td>
                    <td style="padding: 3px 0; width: 63%; word-break: break-word;">${desc}</td>
                    <td style="padding: 3px 0; width: 25%; text-align: right;">${formatCop(lineTotal)}</td>
                </tr>
            `;
        }).join('');

        const installmentsHtml = (invoice.installments && invoice.installments.length > 0)
            ? `
                <div style="margin-top: 8px; border-top: 1px dashed #000; padding-top: 5px;">
                    <div style="font-weight: bold; text-align: center; font-size: 9.5px; margin-bottom: 4px;">PLAN DE CUOTAS</div>
                    <table style="width: 100%; font-size: 8.5px;">
                        ${invoice.installments.map((inst) => {
                            const isPaidInst = inst.status === 'paid';
                            return `
                                <tr>
                                    <td>Cuota #${inst.installment_number} (${formatDateShort(inst.due_date)})</td>
                                    <td style="text-align: right;">${formatCop(inst.amount)}</td>
                                    <td style="text-align: right; font-weight: bold; color: ${isPaidInst ? '#1E4620' : '#C5221F'};">
                                        ${isPaidInst ? 'PAGADO' : 'PENDIENTE'}
                                    </td>
                                </tr>
                            `;
                        }).join('')}
                    </table>
                </div>
            ` : '';

        return `
        <div class="pos-container ${copyIndex > 0 ? 'page-break' : ''}">
            <div class="text-center font-bold" style="font-size: 13px; text-transform: uppercase;">${storeName}</div>
            ${storeNit ? `<div class="text-center">${storeNit}</div>` : ''}
            ${storeAddress ? `<div class="text-center">${storeAddress}</div>` : ''}
            ${storePhone ? `<div class="text-center">${storePhone}</div>` : ''}
            
            <div class="border-b margin-t"></div>
            <div style="display: flex; justify-content: space-between;">
                <div><strong>FACTURA:</strong> #${invoice.invoice_number}</div>
                ${copyBadge ? `<div><strong>[${copyBadge}]</strong></div>` : ''}
            </div>
            <div><strong>FECHA:</strong> ${formatDateShort(invoice.created_at)}</div>
            <div><strong>CLIENTE:</strong> ${invoice.customer_name || 'Consumidor Final'}</div>
            ${docNumber ? `<div><strong>C.C./NIT:</strong> ${docNumber}</div>` : ''}
            ${invoice.customer_phone ? `<div><strong>TEL:</strong> ${invoice.customer_phone}</div>` : ''}
            
            <div class="border-b margin-t"></div>
            <table>
                <thead>
                    <tr style="border-bottom: 1px dashed #000; font-weight: bold;">
                        <th style="text-align: left;">Cant</th>
                        <th style="text-align: left;">Detalle</th>
                        <th style="text-align: right;">Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${itemsRows}
                </tbody>
            </table>
            
            <div class="border-b margin-t"></div>
            <div class="text-right">SUBTOTAL: ${formatCop(subtotalCalc)}</div>
            ${deliveryFee > 0 ? `<div class="text-right">ENVÍO: ${formatCop(deliveryFee)}</div>` : ''}
            <div class="text-right font-bold" style="font-size: 12px; margin-top: 2px;">TOTAL: ${formatCop(totalAmount)}</div>
            
            ${installmentsHtml}

            <div class="border-b margin-t"></div>
            <div class="text-center" style="font-size: 8px; white-space: pre-wrap; margin-top: 6px;">
                ${storeFooter}
            </div>
            <div class="text-center margin-t font-bold" style="font-size: 9.5px;">¡Gracias por su confianza!</div>
        </div>
        `;
    }).join('');

    return `
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <title>Factura #${invoice.invoice_number} - POS 80mm</title>
        <style>
            @page {
                size: 80mm auto;
                margin: 0;
            }
            * {
                box-sizing: border-box;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
            }
            body {
                font-family: 'Courier New', Courier, monospace;
                font-size: 9.5px;
                color: #000;
                background: #FAF8F5;
                margin: 0;
                padding: 10px;
            }
            .pos-container {
                width: 72mm;
                margin: 0 auto;
                background: #FFFFFF;
                padding: 4mm 3mm;
                box-sizing: border-box;
            }
            .text-center { text-align: center; }
            .text-right { text-align: right; }
            .font-bold { font-weight: bold; }
            .border-b { border-bottom: 1px dashed #000; padding-bottom: 4px; margin-bottom: 5px; }
            .margin-t { margin-top: 6px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { font-size: 9px; vertical-align: top; }
            @media screen {
                .pos-container {
                    border: 1px dashed #999;
                    box-shadow: 0 4px 14px rgba(0,0,0,0.08);
                    margin-bottom: 12px;
                }
            }
            @media print {
                body {
                    background: #FFFFFF !important;
                    padding: 0 !important;
                }
                .pos-container {
                    border: none !important;
                    box-shadow: none !important;
                    padding: 0 2mm !important;
                    width: 72mm !important;
                }
                .page-break {
                    page-break-before: always;
                    break-before: page;
                }
            }
        </style>
    </head>
    <body>
        ${pagesHtml}
    </body>
    </html>
    `;
}
