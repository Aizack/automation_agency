import type { Invoice, InvoiceItemInput } from '../types/invoice.types';

/**
 * Formatea un número o string a formato de moneda colombiana (COP).
 */
export const formatPrice = (val: string | number): string => {
    const num = typeof val === 'string' ? parseFloat(val) : val;
    if (isNaN(num)) return '$0';
    return new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        minimumFractionDigits: 0
    }).format(num);
};

/**
 * Calcula el subtotal de una línea de ítem descontando el porcentaje de descuento si aplica.
 */
export const getItemSubtotal = (item: InvoiceItemInput): number => {
    const base = item.price * item.quantity;
    const disc = base * ((item.discountPercentage || 0) / 100);
    return base - disc;
};

export interface InvoiceTotalsCalculationParams {
    selectedItems: InvoiceItemInput[];
    category?: string;
    taxMode?: 'impoconsumo_8' | 'iva_19' | 'exento';
    includeTip?: boolean;
    tipPercentage?: number;
    deliveryMethod: 'local' | 'domicilio';
    deliveryFee: string | number;
}

export interface InvoiceTotalsResult {
    subtotalItems: number;
    taxRate: number;
    taxAmount: number;
    tipAmount: number;
    cleanFee: number;
    totalAmount: number;
}

/**
 * Calcula todos los totales de la factura respetando vertical de restaurante (impuestos y propinas) y envíos.
 */
export const calculateInvoiceTotals = (params: InvoiceTotalsCalculationParams): InvoiceTotalsResult => {
    const subtotalItems = params.selectedItems.reduce((acc, curr) => acc + getItemSubtotal(curr), 0);
    
    const taxRate = params.category === 'restaurante'
        ? (params.taxMode === 'impoconsumo_8' ? 0.08 : (params.taxMode === 'iva_19' ? 0.19 : 0))
        : 0;
        
    const taxAmount = subtotalItems * taxRate;
    
    const tipAmount = (params.category === 'restaurante' && params.includeTip)
        ? subtotalItems * ((params.tipPercentage ?? 10) / 100)
        : 0;
        
    const cleanFee = params.deliveryMethod === 'domicilio' 
        ? (typeof params.deliveryFee === 'string' ? (parseFloat(params.deliveryFee) || 0) : params.deliveryFee) 
        : 0;
        
    const totalAmount = subtotalItems + taxAmount + tipAmount + cleanFee;

    return {
        subtotalItems,
        taxRate,
        taxAmount,
        tipAmount,
        cleanFee,
        totalAmount
    };
};

/**
 * Genera el siguiente número consecutivo de factura (ej. F-1001, F-1002).
 */
export const getNextInvoiceNumber = (invList: Invoice[]): string => {
    if (!invList || invList.length === 0) return 'F-1001';

    let maxNum = 0;
    let prefix = 'F-';

    for (const inv of invList) {
        if (!inv.invoice_number) continue;
        const match = inv.invoice_number.match(/(\d+)/);
        if (match) {
            const num = parseInt(match[1], 10);
            if (!isNaN(num) && num > maxNum) {
                maxNum = num;
                const prefixMatch = inv.invoice_number.match(/^([^\d]+)/);
                if (prefixMatch) prefix = prefixMatch[1];
            }
        }
    }

    const nextNum = maxNum > 0 ? maxNum + 1 : 1001;
    return `${prefix}${nextNum}`;
};

/**
 * Obtiene la fecha inicial por defecto según la frecuencia de cuotas.
 */
export const getDefaultFirstDueDate = (freq: 'semanal' | 'quincenal' | 'mensual'): string => {
    const d = new Date();
    if (freq === 'semanal') {
        d.setDate(d.getDate() + 7);
    } else if (freq === 'quincenal') {
        d.setDate(d.getDate() + 15);
    } else {
        d.setMonth(d.getMonth() + 1);
    }
    return d.toISOString().split('T')[0];
};

/**
 * Calcula la fecha final de vencimiento para ventas a crédito con cuotas.
 */
export const calculateCreditDueDate = (
    firstDueDate: string,
    installmentsCount: number | string,
    installmentFrequency: 'semanal' | 'quincenal' | 'mensual'
): string => {
    const count = typeof installmentsCount === 'string' ? (parseInt(installmentsCount, 10) || 1) : installmentsCount;
    const baseDate = firstDueDate ? new Date(firstDueDate + 'T12:00:00') : new Date();
    const date = new Date(baseDate);
    const remainingSteps = Math.max(0, count - 1);
    if (installmentFrequency === 'semanal') {
        date.setDate(date.getDate() + remainingSteps * 7);
    } else if (installmentFrequency === 'quincenal') {
        date.setDate(date.getDate() + remainingSteps * 15);
    } else {
        date.setMonth(date.getMonth() + remainingSteps);
    }
    return date.toISOString().split('T')[0];
};
