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
        } catch (err) {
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

export const printDirectLabelsViaAgent = async (
    items: PrintItem[],
    targetPrinter?: string
): Promise<{ success: boolean; message: string }> => {
    const printer = targetPrinter || getSavedThermalPrinter() || '4BARCODE 3B-365B';

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1500);

        const res = await fetch(`${AGENT_URL}/print/labels`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                printer,
                items
            }),
            signal: controller.signal
        });
        clearTimeout(timeoutId);

        const json = await res.json();
        if (res.ok && json.success) {
            return { success: true, message: json.message || 'Etiquetas impresas con éxito.' };
        }
        triggerProtocolPrint('print', { items, printer, density: 8, speed: 3 }, printer);
        return { success: true, message: `Orden enviada a Windows (${printer}).` };
    } catch (err: any) {
        // Si HTTP está bloqueado por HTTPS Mixed Content o VPN, disparar directo por protocolo de Windows:
        triggerProtocolPrint('print', { items, printer, density: 8, speed: 3 }, printer);
        return { success: true, message: `Orden enviada a Windows (${printer}).` };
    }
};

export const triggerProtocolPrint = (action: 'test' | 'print', payload?: any, targetPrinter?: string): void => {
    const printer = targetPrinter || getSavedThermalPrinter() || '4BARCODE 3B-365B';
    let url = `frantprint://${action}?printer=${encodeURIComponent(printer)}`;
    if (payload) {
        try {
            const jsonStr = JSON.stringify(payload);
            const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
            url += `&data=${encodeURIComponent(b64)}`;
        } catch (e) {
            console.error('Error serializing print payload for protocol:', e);
        }
    }

    try {
        const a = document.createElement('a');
        a.href = url;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => a.remove(), 500);
    } catch {
        try {
            window.location.href = url;
        } catch (err) {
            console.error('Error triggering protocol:', err);
        }
    }
};

export const printTestLabelViaAgent = async (
    targetPrinter?: string
): Promise<{ success: boolean; message: string }> => {
    const printer = targetPrinter || getSavedThermalPrinter() || undefined;

    try {
        const res = await fetch(`${AGENT_URL}/test-label`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ printer })
        });
        const json = await res.json();
        return {
            success: Boolean(json.success),
            message: json.message || json.error || ''
        };
    } catch {
        // Si el HTTP falla por VPN o Mixed Content, disparar por protocolo nativo de Windows:
        triggerProtocolPrint('test', null, printer);
        return {
            success: true,
            message: 'Orden enviada a Windows vía protocolo FrantPrint.'
        };
    }
};
