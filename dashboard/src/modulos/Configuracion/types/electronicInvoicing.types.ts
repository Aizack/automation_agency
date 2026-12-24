export type ElectronicProvider = 'factus' | 'alegra' | 'siigo' | 'manual';

export interface AlegraCompanySummary {
  name?: string;
  identification?: string;
  regime?: string;
}

export interface AlegraNumberTemplateItem {
  id: string | number;
  name?: string;
  prefix?: string;
  isElectronic?: boolean;
  nextInvoiceNumber?: string | number;
}

export interface AlegraBankAccountItem {
  id: string | number;
  name?: string;
  type?: string;
}

export interface AlegraTaxItem {
  id: string | number;
  name?: string;
  percentage?: string | number;
}

export interface AlegraCatalogsState {
  company: AlegraCompanySummary | null;
  numberTemplates: AlegraNumberTemplateItem[];
  bankAccounts: AlegraBankAccountItem[];
  taxes: AlegraTaxItem[];
}

export interface ElectronicInvoicingSettings {
  autoSendOnSale?: boolean;
  stampActive?: boolean;
  numberTemplateId?: string;
  defaultBankAccountId?: string;
  documentTypeId?: number;
}

export interface ElectronicInvoicingCredentials {
  email?: string;
  token?: string;
  username?: string;
  access_key?: string;
  partner_id?: string;
}

export interface ElectronicInvoicingConfigResponse {
  success: boolean;
  feProvider?: ElectronicProvider;
  fiscalMode?: string;
  feCredentials?: ElectronicInvoicingCredentials;
  feSettings?: ElectronicInvoicingSettings;
  error?: string;
}

export interface ElectronicInvoicingTestResponse {
  success: boolean;
  message?: string;
  company?: AlegraCompanySummary | null;
  numberTemplates?: AlegraNumberTemplateItem[];
  bankAccounts?: AlegraBankAccountItem[];
  taxes?: AlegraTaxItem[];
}

export interface AlegraResourcesResponse {
  success: boolean;
  company?: AlegraCompanySummary | null;
  numberTemplates?: AlegraNumberTemplateItem[];
  bankAccounts?: AlegraBankAccountItem[];
  taxes?: AlegraTaxItem[];
  error?: string;
}
