import { getStoredToken } from '../../../utils/api';
import type {
  CreativeFormatKey,
  MacroObjective,
  MarketingAssetRow,
  MarketingLeadRow,
  MarketingOverviewData,
  MetaConnectionStatus,
  Receptacle0Diagnosis,
} from '../types/marketing.types';

function authHeaders() {
  const token = getStoredToken() || '';
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function reqJson<T = any>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...authHeaders(),
      ...(init?.headers || {}),
    },
  });
  const json = await res.json();
  if (!res.ok || json.success === false) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  return json as T;
}

export const marketingApi = {
  getOverview(clientId: string) {
    return reqJson<{ success: boolean } & MarketingOverviewData>(
      `/api/clients/${clientId}/marketing-v2/overview`
    );
  },

  diagnoseBrain(
    clientId: string,
    payload: { skuIds?: string[]; budgetCop?: number; logisticsCostCop?: number }
  ) {
    return reqJson<{ success: boolean; diagnosis: Receptacle0Diagnosis }>(
      `/api/clients/${clientId}/marketing-v2/brain/diagnose`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  runBrainCascade(
    clientId: string,
    payload: {
      sessionId?: string;
      macroObjective: MacroObjective;
      skuIds?: string[];
      budgetCop: number;
      logisticsCostCop?: number;
      proposedCopy?: string;
      aiMode?: 'api' | 'mcp';
    }
  ) {
    return reqJson<any>(`/api/clients/${clientId}/marketing-v2/brain/cascade`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMetaStatus(clientId: string) {
    return reqJson<{ success: boolean } & MetaConnectionStatus>(
      `/api/clients/${clientId}/marketing-v2/meta/status`
    );
  },

  getMetaOAuthUrl(clientId: string) {
    return reqJson<{ success: boolean; url: string; scopes: string[] }>(
      `/api/clients/${clientId}/marketing-v2/meta/oauth-url`
    );
  },

  saveMetaConfig(
    clientId: string,
    payload: {
      metaPageId?: string;
      metaPageName?: string;
      metaIgUserId?: string;
      metaIgUsername?: string;
      metaPixelId?: string;
      metaAdAccountId?: string;
      metaBusinessId?: string;
    }
  ) {
    return reqJson<{ success: boolean } & MetaConnectionStatus>(
      `/api/clients/${clientId}/marketing-v2/meta/config`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  runMetaSmokeTest(clientId: string) {
    return reqJson<{
      success: boolean;
      testedAt: string;
      note: string;
      results: Array<{ permission: string; ok: boolean; status: number; error: string | null }>;
    }>(`/api/clients/${clientId}/marketing-v2/meta/smoke-test`, { method: 'POST' });
  },

  uploadMediaBase64(
    clientId: string,
    payload: { fileName: string; base64Data: string; mimeType?: string }
  ) {
    return reqJson<{ success: boolean; url: string; sizeBytes: number }>(
      `/api/clients/${clientId}/marketing-v2/media/upload`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  generateAngleScene(
    clientId: string,
    payload: { productIds: string[]; angle: string; format: string }
  ) {
    return reqJson<{
      success: boolean;
      generated: {
        hook: string;
        primaryText: string;
        headline?: string;
        imagePrompt: string;
        referenceImageUrl: string | null;
        modelUsed: string;
      };
    }>(`/api/clients/${clientId}/marketing-v2/studio/generate-angle`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listAssets(clientId: string) {
    return reqJson<{ success: boolean; assets: MarketingAssetRow[] }>(
      `/api/clients/${clientId}/marketing-v2/assets`
    );
  },

  saveOrPublishAsset(
    clientId: string,
    payload: {
      title: string;
      format: CreativeFormatKey;
      angle: string;
      productIds: string[];
      hookText: string;
      primaryText: string;
      headline?: string;
      mediaUrls?: string[];
      remotionSpec?: any;
      channel?: 'instagram' | 'facebook' | 'instagram_fb' | 'whatsapp_status';
      scheduledFor?: string;
      publishNow?: boolean;
      targetPhone?: string;
    }
  ) {
    return reqJson<{
      success: boolean;
      asset: MarketingAssetRow;
      warnings: string[];
      policy: any;
    }>(`/api/clients/${clientId}/marketing-v2/assets`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listWabaTemplates(clientId: string) {
    return reqJson<{ success: boolean; templates: any[]; error?: string }>(
      `/api/clients/${clientId}/marketing-v2/whatsapp/templates`
    );
  },

  createWabaTemplate(
    clientId: string,
    payload: {
      name: string;
      category?: 'MARKETING' | 'UTILITY';
      bodyText: string;
      footerText?: string;
    }
  ) {
    return reqJson<{ success: boolean; template: any }>(
      `/api/clients/${clientId}/marketing-v2/whatsapp/templates`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  sendWabaBroadcast(
    clientId: string,
    payload: {
      name: string;
      targetSegment: 'all_optin' | 'pending_quotes' | 'leads_no_invoice' | 'vip_customers';
      templateName: string;
    }
  ) {
    return reqJson<{
      success: boolean;
      campaignId: string;
      totalTargets: number;
      sent: number;
      failed: number;
    }>(`/api/clients/${clientId}/marketing-v2/whatsapp/broadcast`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listAdSpy(clientId: string) {
    return reqJson<{ success: boolean; items: any[] }>(
      `/api/clients/${clientId}/marketing-v2/ad-spy`
    );
  },

  analyzeAdSpy(
    clientId: string,
    payload: { network: string; queryTerm?: string; adCopy: string; adUrl?: string }
  ) {
    return reqJson<{ success: boolean; savedItem: any; analysis: any }>(
      `/api/clients/${clientId}/marketing-v2/ad-spy/analyze`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  listLeads(clientId: string) {
    return reqJson<{ success: boolean; leads: MarketingLeadRow[] }>(
      `/api/clients/${clientId}/marketing-v2/leads`
    );
  },

  createLead(
    clientId: string,
    payload: {
      customerName: string;
      customerPhone?: string;
      sourceChannel?: string;
      ctwaClid?: string;
      revenueCop?: number;
    }
  ) {
    return reqJson<{ success: boolean; lead: MarketingLeadRow }>(
      `/api/clients/${clientId}/marketing-v2/leads`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  sendLeadCapi(
    clientId: string,
    leadId: string,
    payload: { eventName: 'Purchase' | 'LeadQualified' | 'AppointmentBooked'; revenueCop?: number }
  ) {
    return reqJson<{
      success: boolean;
      lead: MarketingLeadRow;
      capiStatus: string;
      capiResponse: any;
    }>(`/api/clients/${clientId}/marketing-v2/leads/${leadId}/capi`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
