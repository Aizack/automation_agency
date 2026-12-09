import { authFetch } from './api';
import type { PrintItem } from './barcodePrinter';

export const AGENT_URL = 'http://127.0.0.1:19890';
export const AGENT_DOWNLOAD_URL = '/FrantPrintAgent.exe';

export interface AgentPrinter {
    name: string;
    driver: string;
    port: string;
    status: number;
}

export interface AgentStatusResponse {
    online: boolean;
    service?: string;
    version?: string;
    printers: AgentPrinter[];
}

export const checkPrintAgentStatus = async (): Promise<AgentStatusResponse> => {
    const candidateUrls = ['http://127.0.0.1:19890', 'http://localhost:19890'];
    for (const baseUrl of candidateUrls) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 2500);
            const res = await fetch(`${baseUrl}/status`, {
                method: 'GET',
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            if (res.ok) {
                const data = await res.json();
                return {
                    online: true,
                    service: data.service,
                    version: data.version,
                    printers: data.printers || []
                };
            }
        } catch {
            // Intentar siguiente URL candidata
        }
    }
    return { online: false, printers: [] };
};

export const getSavedThermalPrinter = (): string => {
    const saved = localStorage.getItem('frant_thermal_printer_name') || '';
    if (saved === 'Print Etiquetas y recibos') {
        localStorage.removeItem('frant_thermal_printer_name');
        return '4BARCODE 3B-365B';
    }
    return saved || '4BARCODE 3B-365B';
};

export const setSavedThermalPrinter = (name: string): void => {
    if (name) {
        localStorage.setItem('frant_thermal_printer_name', name);
    }
};

type SignAction = 'test' | 'print_labels' | 'print_invoice';

interface SignPayloadRequest {
    action: SignAction;
    printer?: string;
    items?: PrintItem[];
    invoice?: any;
    store?: any;
    copies?: number;
}

async function signPrintJobOnServer(payload: SignPayloadRequest): Promise<string> {
    const res = await authFetch('/api/print-agent/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success || !json.token) {
        throw new Error(json.error || 'No se pudo obtener firma de impresión del servidor Frant.');
    }
    return String(json.token);
}

export const dispatchSignedProtocolUrl = (action: 'test' | 'print', signedToken: string): void => {
    const url = `frantprint://${action}?token=${encodeURIComponent(signedToken)}`;
    try {
        const a = document.createElement('a');
        a.href = url;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => a.remove(), 500);
    } catch {
        window.location.href = url;
    }
};

async function postSignedJobToLocalAgent(endpoint: string, token: string): Promise<{ ok: boolean; status: number; data: any }> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1800);
    try {
        const res = await fetch(`${AGENT_URL}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token }),
            signal: controller.signal
        });
        const data = await res.json().catch(() => ({}));
        return { ok: res.ok && Boolean(data.success), status: res.status, data };
    } finally {
        clearTimeout(timeoutId);
    }
}

export const printDirectLabelsViaAgent = async (
    items: PrintItem[],
    targetPrinter?: string
): Promise<{ success: boolean; message: string }> => {
    const printer = targetPrinter || getSavedThermalPrinter() || '4BARCODE 3B-365B';
    const token = await signPrintJobOnServer({
        action: 'print_labels',
        printer,
        items
    });

    try {
        const result = await postSignedJobToLocalAgent('/print/labels', token);
        if (result.ok) {
            return { success: true, message: result.data.message || 'Etiquetas impresas con éxito.' };
        }
        if (result.status === 401 || result.status === 403) {
            throw new Error(result.data?.error || 'Agente rechazó firma o origen no autorizado.');
        }
    } catch (err: any) {
        if (err?.message && (err.message.includes('rechazó') || err.message.includes('Firma'))) {
            throw err;
        }
    }

    dispatchSignedProtocolUrl('print', token);
    return { success: true, message: `Orden firmada enviada a Windows (${printer}).` };
};

export const printInvoiceViaAgent = async (
    invoice: any,
    store: any,
    copies: number = 1,
    targetPrinter?: string
): Promise<{ success: boolean; message: string }> => {
    const savedReceiptPrinter = targetPrinter || localStorage.getItem('frant_receipt_printer_name') || '';
    const token = await signPrintJobOnServer({
        action: 'print_invoice',
        printer: savedReceiptPrinter || undefined,
        invoice,
        store,
        copies
    });

    try {
        const result = await postSignedJobToLocalAgent('/print/invoice', token);
        if (result.ok) {
            return { success: true, message: result.data.message || 'Factura enviada al agente POS.' };
        }
        if (result.status === 401 || result.status === 403) {
            throw new Error(result.data?.error || 'Agente rechazó firma de factura.');
        }
    } catch (err: any) {
        if (err?.message && (err.message.includes('rechazó') || err.message.includes('Firma'))) {
            throw err;
        }
    }

    dispatchSignedProtocolUrl('print', token);
    return { success: true, message: 'Factura firmada enviada por protocolo a Windows.' };
};

export const printTestLabelViaAgent = async (
    targetPrinter?: string,
    preferProtocol: boolean = false
): Promise<{ success: boolean; message: string }> => {
    const printer = targetPrinter || getSavedThermalPrinter() || undefined;
    const token = await signPrintJobOnServer({
        action: 'test',
        printer
    });

    if (!preferProtocol) {
        try {
            const result = await postSignedJobToLocalAgent('/test-label', token);
            if (result.ok) {
                return {
                    success: true,
                    message: result.data.message || 'Etiqueta de prueba enviada.'
                };
            }
            if (result.status === 401 || result.status === 403) {
                return {
                    success: false,
                    message: result.data?.error || 'El agente local rechazó la firma.'
                };
            }
        } catch {
            // Fallback al protocolo nativo de Windows
        }
    }

    dispatchSignedProtocolUrl('test', token);
    return {
        success: true,
        message: 'Prueba firmada enviada a Windows vía protocolo FrantPrint.'
    };
};

export const triggerProtocolPrint = async (
    action: 'test' | 'print',
    payload?: any,
    targetPrinter?: string
): Promise<void> => {
    if (action === 'test') {
        await printTestLabelViaAgent(targetPrinter, true);
        return;
    }
    if (payload?.type === 'invoice' || payload?.format === 'pos_80') {
        await printInvoiceViaAgent(payload.invoice, payload.store, payload.copies || 1, targetPrinter);
        return;
    }
    await printDirectLabelsViaAgent(payload?.items || [], targetPrinter);
};
