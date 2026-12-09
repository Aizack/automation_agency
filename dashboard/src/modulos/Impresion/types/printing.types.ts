import type { InvoicePrintStore } from '../../../utils/invoicePrintGenerator';

export type LabelProfileId = 'two-column' | 'single-column' | 'pos';

export interface LabelPrintSettings {
  id: LabelProfileId;
  name: string;
  pageWidthMm: number;
  rowHeightMm: number;
  pageOrientation?: 'portrait' | 'landscape';
  columns: number;
  stickerWidthMm: number;
  stickerGapMm: number;
  paddingMm: number;
  paddingLeftMm?: number;
  paddingRightMm?: number;
  offsetYMm?: number;
}

export interface PrintItem {
  name: string;
  sku: string;
  price: number | string;
  quantity: number;
}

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

export type SignAction = 'test' | 'print_labels' | 'print_invoice';

export interface SignPayloadRequest {
  action: SignAction;
  printer?: string;
  items?: PrintItem[];
  invoice?: any;
  store?: any;
  copies?: number;
}

export interface ProductVariantItem {
  id?: string;
  variant_name?: string;
  color?: string;
  sku: string;
  stock: number;
  price?: number | string;
}

export interface FrantBarcodePrintDialogProps {
  isOpen: boolean;
  onClose: () => void;
  product: {
    id?: string;
    name: string;
    sku?: string | null;
    price: number | string;
    stock?: number;
    has_variants?: boolean;
    variants?: ProductVariantItem[];
  };
  variant?: {
    sku?: string | null;
    variant_name?: string;
    color?: string;
    stock?: number;
  } | null;
  initialQuantity?: number;
}

export interface InvoicePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: any;
  store: InvoicePrintStore;
  clientId: string;
}

export interface ImpresionModuleProps {
  clientId?: string;
}
