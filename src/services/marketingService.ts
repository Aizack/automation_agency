import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { pool } from '../database/postgres';
import { uploadTenantFile } from './storageService';
import { MetaWhatsAppService } from './metaWhatsAppService';
import {
  decryptToken,
  encryptToken,
  signOAuthState,
  verifyOAuthState,
} from './cryptoService';
import {
  GEMINI_LITE_MODELS,
  buildGeminiConfig,
} from '../config/geminiModels';
import {
  META_API_REAL_LIMITS,
  META_SOCIAL_PERMISSION_BUNDLE,
  evaluateMetaPolicyCompliance,
} from '../config/marketingMetaRules';

const GRAPH_VERSION = 'v20.0';

function sha256Lower(value: string): string {
  return crypto
    .createHash('sha256')
    .update(String(value || '').trim().toLowerCase())
    .digest('hex');
}

function getGenAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

export class MarketingService {
  /**
   * 1. Meta OAuth Social + Marketing Bundle
   */
  static getMetaSocialAuthUrl(clientId: string, redirectUri: string) {
    const appId = process.env.META_APP_ID || '';
    if (!appId) {
      throw new Error('META_APP_ID no está configurado en el servidor.');
    }
    const state = signOAuthState({ type: 'meta_social', clientId });
    const scopes = META_SOCIAL_PERMISSION_BUNDLE.join(',');
    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      state,
      scope: scopes,
      response_type: 'code',
      auth_type: 'rerequest',
    });
    return {
      url: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params.toString()}`,
      scopes: [...META_SOCIAL_PERMISSION_BUNDLE],
      state,
    };
  }

  static verifySocialOAuthState(stateToken: string) {
    return verifyOAuthState(stateToken);
  }

  static async exchangeMetaSocialCode(
    clientId: string,
    code: string,
    redirectUri: string
  ) {
    const appId = process.env.META_APP_ID || '';
    const appSecret = process.env.META_APP_SECRET || '';
    if (!appId || !appSecret) {
      throw new Error('META_APP_ID o META_APP_SECRET faltantes en .env.');
    }

    // 1. Intercambiar code por short-lived token
    const tokenParams = new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: redirectUri,
      code,
    });
    const tokenRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token?${tokenParams.toString()}`
    );
    const tokenJson: any = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error?.message || 'Error intercambiando OAuth code en Meta');
    }

    // 2. Elevar a long-lived user token (~60 días)
    let userToken = String(tokenJson.access_token);
    try {
      const longParams = new URLSearchParams({
        grant_type: 'fb_exchange_token',
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: userToken,
      });
      const longRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token?${longParams.toString()}`
      );
      const longJson: any = await longRes.json();
      if (longRes.ok && longJson.access_token) {
        userToken = String(longJson.access_token);
      }
    } catch {
      // Conservar short-lived si falla upgrade
    }

    // 3. Descubrir Páginas, Instagram vinculado, Cuentas Publicitarias y Business Portfolios
    const [pagesRes, adAccRes, bizRes, permRes] = await Promise.all([
      fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(userToken)}`
      ),
      fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/adaccounts?fields=id,name,account_status&access_token=${encodeURIComponent(userToken)}`
      ),
      fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/businesses?fields=id,name&access_token=${encodeURIComponent(userToken)}`
      ),
      fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/permissions?access_token=${encodeURIComponent(userToken)}`
      ),
    ]);

    const pagesData: any = await pagesRes.json().catch(() => ({}));
    const adAccData: any = await adAccRes.json().catch(() => ({}));
    const bizData: any = await bizRes.json().catch(() => ({}));
    const permData: any = await permRes.json().catch(() => ({}));

    const pages = Array.isArray(pagesData.data) ? pagesData.data : [];
    const adAccounts = Array.isArray(adAccData.data) ? adAccData.data : [];
    const businesses = Array.isArray(bizData.data) ? bizData.data : [];
    const grantedScopes = Array.isArray(permData.data)
      ? permData.data.filter((p: any) => p.status === 'granted').map((p: any) => p.permission)
      : [];

    const firstPage = pages.find((p: any) => p.instagram_business_account?.id) || pages[0] || null;
    const firstAdAcc = adAccounts[0] || null;
    const firstBiz = businesses[0] || null;

    await pool.query(
      `UPDATE clients
       SET meta_social_user_token_enc = $2,
           meta_page_id = COALESCE($3, meta_page_id),
           meta_page_name = COALESCE($4, meta_page_name),
           meta_page_token_enc = COALESCE($5, meta_page_token_enc),
           meta_ig_user_id = COALESCE($6, meta_ig_user_id),
           meta_ig_username = COALESCE($7, meta_ig_username),
           meta_ad_account_id = COALESCE($8, meta_ad_account_id),
           meta_business_id = COALESCE($9, meta_business_id),
           meta_social_scopes = $10,
           meta_social_connected_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [
        clientId,
        encryptToken(userToken),
        firstPage?.id || null,
        firstPage?.name || null,
        firstPage?.access_token ? encryptToken(firstPage.access_token) : null,
        firstPage?.instagram_business_account?.id || null,
        firstPage?.instagram_business_account?.username || null,
        firstAdAcc?.id || null,
        firstBiz?.id || null,
        grantedScopes.join(','),
      ]
    );

    return {
      pages: pages.map((p: any) => ({
        id: p.id,
        name: p.name,
        igUserId: p.instagram_business_account?.id || null,
        igUsername: p.instagram_business_account?.username || null,
      })),
      adAccounts: adAccounts.map((a: any) => ({ id: a.id, name: a.name })),
      businesses: businesses.map((b: any) => ({ id: b.id, name: b.name })),
      grantedScopes,
    };
  }

  static async saveMetaAssetConfig(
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
    await pool.query(
      `UPDATE clients
       SET meta_page_id = COALESCE($2, meta_page_id),
           meta_page_name = COALESCE($3, meta_page_name),
           meta_ig_user_id = COALESCE($4, meta_ig_user_id),
           meta_ig_username = COALESCE($5, meta_ig_username),
           meta_pixel_id = COALESCE($6, meta_pixel_id),
           meta_ad_account_id = COALESCE($7, meta_ad_account_id),
           meta_business_id = COALESCE($8, meta_business_id),
           updated_at = NOW()
       WHERE id = $1`,
      [
        clientId,
        payload.metaPageId || null,
        payload.metaPageName || null,
        payload.metaIgUserId || null,
        payload.metaIgUsername || null,
        payload.metaPixelId || null,
        payload.metaAdAccountId || null,
        payload.metaBusinessId || null,
      ]
    );
    return this.getMetaConnectionStatus(clientId);
  }

  static async getMetaConnectionStatus(clientId: string) {
    const res = await pool.query(
      `SELECT meta_phone_number_id, meta_waba_id, meta_wa_token,
              meta_pixel_id, meta_ad_account_id, meta_business_id,
              meta_page_id, meta_page_name, meta_ig_user_id, meta_ig_username,
              meta_social_scopes, meta_social_connected_at,
              (meta_social_user_token_enc IS NOT NULL) AS has_social_token
       FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const row = res.rows[0] || {};
    const wabaId = row.meta_waba_id || process.env.META_WABA_ID || null;
    const phoneNumberId = row.meta_phone_number_id || process.env.META_PHONE_NUMBER_ID || null;
    const hasWaToken = Boolean(row.meta_wa_token || process.env.META_WA_TOKEN);

    return {
      whatsapp: {
        connected: Boolean(hasWaToken && phoneNumberId),
        wabaId,
        phoneNumberId,
      },
      social: {
        connected: Boolean(row.has_social_token && row.meta_page_id),
        pageId: row.meta_page_id || null,
        pageName: row.meta_page_name || null,
        igUserId: row.meta_ig_user_id || null,
        igUsername: row.meta_ig_username || null,
        adAccountId: row.meta_ad_account_id || null,
        businessId: row.meta_business_id || null,
        pixelId: row.meta_pixel_id || null,
        grantedScopes: row.meta_social_scopes
          ? String(row.meta_social_scopes).split(',').filter(Boolean)
          : [],
        connectedAt: row.meta_social_connected_at || null,
      },
      requiredBundle: [...META_SOCIAL_PERMISSION_BUNDLE],
      limits: META_API_REAL_LIMITS,
    };
  }

  /**
   * Ejecuta llamadas de prueba GET reales a Graph API con token conectado
   * para encender métricas de App Review (Listas para usar: 0 -> 1).
   */
  static async runMetaPermissionSmokeTests(clientId: string) {
    const res = await pool.query(
      `SELECT meta_social_user_token_enc, meta_page_id, meta_page_token_enc,
              meta_ig_user_id, meta_ad_account_id
       FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const row = res.rows[0];
    const userToken = row?.meta_social_user_token_enc
      ? decryptToken(row.meta_social_user_token_enc)
      : '';
    const pageToken = row?.meta_page_token_enc
      ? decryptToken(row.meta_page_token_enc)
      : userToken;

    if (!userToken) {
      throw new Error('Primero conecta tu cuenta de Facebook Login para ejecutar pruebas reales.');
    }

    const checks: Array<{ permission: string; endpoint: string; token: string }> = [
      { permission: 'pages_show_list', endpoint: `/${GRAPH_VERSION}/me/accounts?limit=1`, token: userToken },
      { permission: 'business_management', endpoint: `/${GRAPH_VERSION}/me/businesses?limit=1`, token: userToken },
      { permission: 'ads_read', endpoint: `/${GRAPH_VERSION}/me/adaccounts?limit=1`, token: userToken },
    ];

    if (row.meta_page_id) {
      checks.push(
        { permission: 'pages_read_engagement', endpoint: `/${GRAPH_VERSION}/${row.meta_page_id}/posts?limit=1`, token: pageToken },
        { permission: 'read_insights', endpoint: `/${GRAPH_VERSION}/${row.meta_page_id}/insights?metric=page_impressions_unique&period=day`, token: pageToken },
        { permission: 'leads_retrieval', endpoint: `/${GRAPH_VERSION}/${row.meta_page_id}/leadgen_forms?limit=1`, token: pageToken }
      );
    }

    if (row.meta_ig_user_id) {
      checks.push(
        { permission: 'instagram_basic', endpoint: `/${GRAPH_VERSION}/${row.meta_ig_user_id}?fields=id,username`, token: userToken },
        { permission: 'instagram_manage_insights', endpoint: `/${GRAPH_VERSION}/${row.meta_ig_user_id}/insights?metric=reach&period=day`, token: userToken }
      );
    }

    const results = await Promise.all(
      checks.map(async (chk) => {
        try {
          const r = await fetch(`https://graph.facebook.com${chk.endpoint}`, {
            headers: { Authorization: `Bearer ${chk.token}` },
          });
          const data: any = await r.json().catch(() => ({}));
          return {
            permission: chk.permission,
            ok: r.ok,
            status: r.status,
            error: r.ok ? null : data?.error?.message || 'Error Graph API',
          };
        } catch (err: any) {
          return {
            permission: chk.permission,
            ok: false,
            status: 500,
            error: err?.message || 'Network error',
          };
        }
      })
    );

    return {
      testedAt: new Date().toISOString(),
      results,
      note: 'Para pages_manage_posts e instagram_content_publish, realiza además 1 publicación real de prueba desde el Estudio para que Meta registre la llamada (puede tardar hasta 24h en reflejarse).',
    };
  }

  /**
   * 2. Subir medios generados (PNG/MP4 base64) a Cloudflare R2 con URL pública HTTPS
   */
  static async uploadMarketingMediaBase64(
    clientId: string,
    fileName: string,
    base64Data: string,
    mimeType: string = 'image/png'
  ) {
    const cleaned = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleaned, 'base64');
    const url = await uploadTenantFile(clientId, 'media', fileName, buffer, mimeType);
    return { url, sizeBytes: buffer.length };
  }

  /**
   * 3. Guardar y/o publicar pieza creativa (Post FB/IG, Carrusel, Reel, Story, Estado WA Asistido)
   */
  static async saveOrPublishCreativeAsset(
    clientId: string,
    payload: {
      sessionId?: string;
      title: string;
      format: 'post' | 'carousel' | 'reel' | 'story' | 'wa_status';
      angle: string;
      productIds: string[];
      slidesJson?: any[];
      hookText?: string;
      primaryText?: string;
      headline?: string;
      descriptionText?: string;
      mediaUrls?: string[];
      remotionSpec?: any;
      channel?: 'instagram' | 'facebook' | 'instagram_fb' | 'whatsapp_status';
      scheduledFor?: string;
      publishNow?: boolean;
      targetPhone?: string;
    }
  ) {
    const policy = evaluateMetaPolicyCompliance(
      `${payload.hookText || ''} ${payload.primaryText || ''} ${payload.headline || ''}`
    );

    let status = payload.scheduledFor ? 'scheduled' : 'kit_ready';
    let metaPostId: string | null = null;
    let metaIgMediaId: string | null = null;
    const warnings: string[] = [];

    if (policy.status === 'blocked' && payload.publishNow) {
      return {
        success: false,
        error: 'Bloqueado por Policy Guardrail de Meta Ads. Corrige el copy antes de publicar.',
        policy,
      };
    }

    const mediaUrls = Array.isArray(payload.mediaUrls) ? payload.mediaUrls : [];

    // Caso A: Estado de WhatsApp (sin API pública en Meta -> Envío asistido 9:16 al dueño)
    if (payload.format === 'wa_status' && payload.publishNow) {
      const waCfg = await this.getClientWaConfig(clientId);
      const clientRow = await pool.query(
        `SELECT owner_phone, phone FROM clients WHERE id = $1 LIMIT 1`,
        [clientId]
      );
      const toPhone =
        payload.targetPhone ||
        clientRow.rows[0]?.owner_phone ||
        clientRow.rows[0]?.phone;

      if (!waCfg.token || !waCfg.phoneNumberId || !toPhone) {
        warnings.push(
          'Falta owner_phone o credenciales Cloud API para enviar a WhatsApp personal; guardado como Kit 9:16.'
        );
      } else if (mediaUrls[0]) {
        const res = await MetaWhatsAppService.sendMetaImageMessage(
          waCfg.phoneNumberId,
          toPhone,
          mediaUrls[0],
          `${payload.hookText || ''}\n${payload.primaryText || ''}`.trim(),
          waCfg.token
        );
        if (res.success) {
          status = 'sent_to_owner_wa';
        } else {
          warnings.push(`WhatsApp envió alerta: ${res.error}`);
        }
      } else {
        const res = await MetaWhatsAppService.sendMetaTextMessage(
          waCfg.phoneNumberId,
          toPhone,
          `[Estado WA Listo]\n${payload.hookText || ''}\n\n${payload.primaryText || ''}`.trim(),
          waCfg.token
        );
        if (res.success) status = 'sent_to_owner_wa';
      }
    }

    // Caso B: Publicación real en Facebook Page / Instagram Graph API cuando publishNow = true
    if (
      payload.publishNow &&
      ['post', 'carousel', 'reel', 'story'].includes(payload.format)
    ) {
      const conn = await pool.query(
        `SELECT meta_page_id, meta_page_token_enc, meta_ig_user_id, meta_social_user_token_enc
         FROM clients WHERE id = $1 LIMIT 1`,
        [clientId]
      );
      const c = conn.rows[0];
      const pageToken = c?.meta_page_token_enc ? decryptToken(c.meta_page_token_enc) : '';
      const userToken = c?.meta_social_user_token_enc ? decryptToken(c.meta_social_user_token_enc) : '';

      if (!c?.meta_page_id || !pageToken) {
        warnings.push(
          'Cuenta de Facebook/Instagram no conectada aún en el ERP; pieza guardada como Kit Exportable.'
        );
      } else {
        const caption = `${payload.hookText ? payload.hookText + '\n\n' : ''}${payload.primaryText || ''}`.trim();

        // Facebook Page publishing
        if (payload.channel !== 'instagram' && payload.format === 'post') {
          try {
            const endpoint = mediaUrls[0]
              ? `https://graph.facebook.com/${GRAPH_VERSION}/${c.meta_page_id}/photos`
              : `https://graph.facebook.com/${GRAPH_VERSION}/${c.meta_page_id}/feed`;
            const body: any = mediaUrls[0]
              ? { url: mediaUrls[0], message: caption }
              : { message: caption };
            const fbRes = await fetch(endpoint, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${pageToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(body),
            });
            const fbJson: any = await fbRes.json();
            if (fbRes.ok && (fbJson.id || fbJson.post_id)) {
              metaPostId = String(fbJson.post_id || fbJson.id);
              status = 'published';
            } else {
              warnings.push(`Facebook API: ${fbJson.error?.message || 'Error publicando en Page'}`);
            }
          } catch (err: any) {
            warnings.push(`Facebook API error: ${err?.message}`);
          }
        }

        // Instagram Professional publishing (Post o Carousel o Reel o Story)
        if (
          c.meta_ig_user_id &&
          userToken &&
          payload.channel !== 'facebook' &&
          mediaUrls.length > 0
        ) {
          try {
            if (payload.format === 'carousel' && mediaUrls.length >= 2) {
              const childrenIds: string[] = [];
              for (const mUrl of mediaUrls.slice(0, 10)) {
                const cRes = await fetch(
                  `https://graph.facebook.com/${GRAPH_VERSION}/${c.meta_ig_user_id}/media`,
                  {
                    method: 'POST',
                    headers: {
                      Authorization: `Bearer ${userToken}`,
                      'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                      image_url: mUrl,
                      is_carousel_item: true,
                    }),
                  }
                );
                const cJson: any = await cRes.json();
                if (cRes.ok && cJson.id) childrenIds.push(cJson.id);
              }
              if (childrenIds.length >= 2) {
                const parentRes = await fetch(
                  `https://graph.facebook.com/${GRAPH_VERSION}/${c.meta_ig_user_id}/media`,
                  {
                    method: 'POST',
                    headers: {
                      Authorization: `Bearer ${userToken}`,
                      'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                      media_type: 'CAROUSEL',
                      children: childrenIds,
                      caption,
                    }),
                  }
                );
                const parentJson: any = await parentRes.json();
                if (parentRes.ok && parentJson.id) {
                  const pubRes = await fetch(
                    `https://graph.facebook.com/${GRAPH_VERSION}/${c.meta_ig_user_id}/media_publish`,
                    {
                      method: 'POST',
                      headers: {
                        Authorization: `Bearer ${userToken}`,
                        'Content-Type': 'application/json',
                      },
                      body: JSON.stringify({ creation_id: parentJson.id }),
                    }
                  );
                  const pubJson: any = await pubRes.json();
                  if (pubRes.ok && pubJson.id) {
                    metaIgMediaId = String(pubJson.id);
                    status = 'published';
                  } else {
                    warnings.push(`Instagram Publish Carousel: ${pubJson.error?.message || 'Error'}`);
                  }
                }
              }
            } else {
              const containerBody: any = { caption };
              if (payload.format === 'reel') {
                containerBody.media_type = 'REELS';
                containerBody.video_url = mediaUrls[0];
              } else if (payload.format === 'story') {
                containerBody.media_type = 'STORIES';
                if (/\.mp4/i.test(mediaUrls[0])) containerBody.video_url = mediaUrls[0];
                else containerBody.image_url = mediaUrls[0];
              } else {
                containerBody.image_url = mediaUrls[0];
              }

              const createRes = await fetch(
                `https://graph.facebook.com/${GRAPH_VERSION}/${c.meta_ig_user_id}/media`,
                {
                  method: 'POST',
                  headers: {
                    Authorization: `Bearer ${userToken}`,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify(containerBody),
                }
              );
              const createJson: any = await createRes.json();
              if (createRes.ok && createJson.id) {
                const pubRes = await fetch(
                  `https://graph.facebook.com/${GRAPH_VERSION}/${c.meta_ig_user_id}/media_publish`,
                  {
                    method: 'POST',
                    headers: {
                      Authorization: `Bearer ${userToken}`,
                      'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({ creation_id: createJson.id }),
                  }
                );
                const pubJson: any = await pubRes.json();
                if (pubRes.ok && pubJson.id) {
                  metaIgMediaId = String(pubJson.id);
                  status = 'published';
                } else {
                  warnings.push(`Instagram Publish: ${pubJson.error?.message || 'En procesamiento o error'}`);
                }
              } else {
                warnings.push(`Instagram Container: ${createJson.error?.message || 'Error'}`);
              }
            }
          } catch (err: any) {
            warnings.push(`Instagram API error: ${err?.message}`);
          }
        }
      }
    }

    const ins = await pool.query(
      `INSERT INTO marketing_creative_assets
       (client_id, session_id, title, format, angle, product_ids, slides_json,
        hook_text, primary_text, headline, description_text, media_urls, remotion_spec,
        channel, scheduled_for, meta_post_id, meta_ig_media_id, policy_status, policy_notes, status)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14, $15, $16, $17, $18, $19::jsonb, $20)
       RETURNING *`,
      [
        clientId,
        payload.sessionId || null,
        payload.title,
        payload.format,
        payload.angle,
        JSON.stringify(payload.productIds || []),
        JSON.stringify(payload.slidesJson || []),
        payload.hookText || null,
        payload.primaryText || null,
        payload.headline || null,
        payload.descriptionText || null,
        JSON.stringify(mediaUrls),
        JSON.stringify(payload.remotionSpec || {}),
        payload.channel || 'instagram_fb',
        payload.scheduledFor ? new Date(payload.scheduledFor) : null,
        metaPostId,
        metaIgMediaId,
        policy.status,
        JSON.stringify(policy.issues),
        status,
      ]
    );

    return {
      success: true,
      asset: ins.rows[0],
      policy,
      warnings,
    };
  }

  /**
   * 4. Generador de Prompt + Copy + Escena IA desde Foto Real del Producto
   */
  static async generateAngleSceneForProduct(
    clientId: string,
    input: {
      productIds: string[];
      angle: string;
      format: string;
    }
  ) {
    const res = await pool.query(
      `SELECT id, name, description, price, image_url, brand, color, material
       FROM products
       WHERE client_id = $1 AND id::text = ANY($2::text[])`,
      [clientId, input.productIds]
    );
    const products = res.rows;
    const primary = products[0] || {
      name: 'Producto destacado',
      price: 0,
      image_url: null,
    };

    const promptGuide = `Editorial commercial product photo keeping the exact real product (${primary.name}) unchanged in geometry and logo, placed in a lifestyle scene tailored to angle "${input.angle}", clean soft natural studio lighting, aspect ratio ${input.format === 'post' ? '4:5' : '9:16'}.`;

    const ai = getGenAiClient();
    if (!ai) {
      return {
        hook: `${primary.name} · ${input.angle.toUpperCase()}`.slice(0, 40),
        primaryText: `${primary.name}: enfoque ${input.angle} pensado para tu rutina diaria sin promesas exageradas.`,
        imagePrompt: promptGuide,
        referenceImageUrl: primary.image_url || null,
        modelUsed: 'template_fallback',
      };
    }

    const prompt = `Eres copywriter senior de Meta Ads (reglas 2026: cero atributos personales, cero promesas médicas/curas).
Productos: ${products.map((p: any) => p.name).join(', ')}
Ángulo: ${input.angle}
Formato: ${input.format}
Devuelve JSON estricto:
{
  "hook": "máximo 40 caracteres",
  "primaryText": "máximo 125 caracteres",
  "headline": "máximo 40 caracteres",
  "imagePrompt": "prompt corto en inglés para mantener foto real del producto en escena de este ángulo"
}`;

    for (const model of GEMINI_LITE_MODELS) {
      try {
        const gRes = await ai.models.generateContent({
          model,
          contents: prompt,
          config: buildGeminiConfig(model, {
            temperature: 0.5,
            responseMimeType: 'application/json',
          }),
        });
        const parsed = JSON.parse(gRes.text || '{}');
        return {
          ...parsed,
          referenceImageUrl: primary.image_url || null,
          modelUsed: model,
        };
      } catch {
        // siguiente modelo
      }
    }

    return {
      hook: `${primary.name}`.slice(0, 40),
      primaryText: `Descubre ${primary.name} con asesoría real y disponibilidad verificada.`,
      imagePrompt: promptGuide,
      referenceImageUrl: primary.image_url || null,
      modelUsed: 'template_fallback',
    };
  }

  /**
   * 5. Meta WhatsApp Cloud API Marketing (Plantillas, Carruseles & Broadcasts sin Puppeteer)
   */
  private static async getClientWaConfig(clientId: string) {
    const res = await pool.query(
      `SELECT meta_phone_number_id, meta_waba_id, meta_wa_token
       FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const row = res.rows[0] || {};
    return {
      phoneNumberId: row.meta_phone_number_id || process.env.META_PHONE_NUMBER_ID || '',
      wabaId: row.meta_waba_id || process.env.META_WABA_ID || '',
      token: row.meta_wa_token || process.env.META_WA_TOKEN || '',
    };
  }

  static async listWabaTemplates(clientId: string) {
    const cfg = await this.getClientWaConfig(clientId);
    if (!cfg.wabaId || !cfg.token) {
      return { success: false, templates: [], error: 'META_WABA_ID o META_WA_TOKEN no configurados.' };
    }
    const r = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${cfg.wabaId}/message_templates?limit=30`,
      { headers: { Authorization: `Bearer ${cfg.token}` } }
    );
    const data: any = await r.json();
    if (!r.ok) {
      return { success: false, templates: [], error: data?.error?.message || 'Error consultando WABA' };
    }
    return { success: true, templates: Array.isArray(data.data) ? data.data : [] };
  }

  static async createWabaTemplate(
    clientId: string,
    payload: {
      name: string;
      category?: 'MARKETING' | 'UTILITY';
      language?: string;
      bodyText: string;
      footerText?: string;
      buttons?: Array<{ type: 'QUICK_REPLY' | 'URL'; text: string; url?: string }>;
    }
  ) {
    const cfg = await this.getClientWaConfig(clientId);
    if (!cfg.wabaId || !cfg.token) {
      throw new Error('META_WABA_ID o META_WA_TOKEN no configurados.');
    }
    const cleanName = payload.name
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .slice(0, 50);

    const components: any[] = [
      {
        type: 'BODY',
        text: payload.bodyText,
        example: payload.bodyText.includes('{{1}}')
          ? { body_text: [['Carlos']] }
          : undefined,
      },
      {
        type: 'FOOTER',
        text: payload.footerText || 'Responde SALIR para darte de baja.',
      },
    ];
    if (Array.isArray(payload.buttons) && payload.buttons.length > 0) {
      components.push({
        type: 'BUTTONS',
        buttons: payload.buttons.slice(0, 2).map((b) =>
          b.type === 'URL'
            ? { type: 'URL', text: b.text, url: b.url }
            : { type: 'QUICK_REPLY', text: b.text }
        ),
      });
    }

    const r = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${cfg.wabaId}/message_templates`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: cleanName,
          category: payload.category || 'MARKETING',
          language: payload.language || 'es',
          components,
        }),
      }
    );
    const data: any = await r.json();
    if (!r.ok) {
      throw new Error(data?.error?.message || 'Meta rechazó la creación de la plantilla.');
    }
    return data;
  }

  static async sendWabaBroadcast(
    clientId: string,
    payload: {
      name: string;
      targetSegment: 'all_optin' | 'pending_quotes' | 'leads_no_invoice' | 'vip_customers';
      templateName: string;
      languageCode?: string;
      fallbackText?: string;
    }
  ) {
    const cfg = await this.getClientWaConfig(clientId);
    if (!cfg.phoneNumberId || !cfg.token) {
      throw new Error('Meta Cloud API (phoneNumberId / token) no configurada.');
    }

    let sql = `SELECT name, phone FROM crm_customers WHERE client_id = $1 AND COALESCE(marketing_unsubscribed, FALSE) = FALSE`;
    if (payload.targetSegment === 'leads_no_invoice') {
      sql = `SELECT name, phone FROM crm_customers
             WHERE client_id = $1 AND COALESCE(marketing_unsubscribed, FALSE) = FALSE
               AND id NOT IN (SELECT crm_customer_id FROM invoices WHERE crm_customer_id IS NOT NULL AND client_id = $1)`;
    } else if (payload.targetSegment === 'vip_customers') {
      sql = `SELECT name, phone FROM crm_customers
             WHERE client_id = $1 AND COALESCE(marketing_unsubscribed, FALSE) = FALSE
               AND id IN (SELECT crm_customer_id FROM invoices WHERE crm_customer_id IS NOT NULL AND client_id = $1)`;
    } else if (payload.targetSegment === 'pending_quotes') {
      sql = `SELECT DISTINCT customer_name AS name, customer_phone AS phone
             FROM invoices
             WHERE client_id = $1 AND status = 'pending' AND customer_phone IS NOT NULL
               AND customer_phone NOT IN (
                 SELECT phone FROM crm_customers WHERE client_id = $1 AND COALESCE(marketing_unsubscribed, FALSE) = TRUE
               )`;
    }

    const targetsRes = await pool.query(sql, [clientId]);
    const targets = targetsRes.rows.filter((r: any) => Boolean(r.phone));

    const campIns = await pool.query(
      `INSERT INTO marketing_campaigns (client_id, name, base_message, target_segment, status)
       VALUES ($1, $2, $3, $4, 'sending') RETURNING *`,
      [clientId, payload.name, payload.templateName, payload.targetSegment]
    );
    const campaign = campIns.rows[0];

    let sent = 0;
    let failed = 0;

    for (const target of targets.slice(0, 100)) {
      const firstName = String(target.name || 'Cliente').split(' ')[0];
      const sendRes = await MetaWhatsAppService.sendMetaTemplateMessage(
        cfg.phoneNumberId,
        target.phone,
        payload.templateName,
        payload.languageCode || 'es',
        [
          {
            type: 'body',
            parameters: [{ type: 'text', text: firstName }],
          },
        ],
        cfg.token
      );

      if (sendRes.success) {
        sent++;
        await pool.query(
          `INSERT INTO marketing_logs (campaign_id, customer_phone, status) VALUES ($1, $2, 'sent')`,
          [campaign.id, target.phone]
        );
      } else {
        failed++;
        await pool.query(
          `INSERT INTO marketing_logs (campaign_id, customer_phone, status) VALUES ($1, $2, 'failed')`,
          [campaign.id, target.phone]
        );
      }
    }

    await pool.query(`UPDATE marketing_campaigns SET status = 'completed' WHERE id = $1`, [
      campaign.id,
    ]);

    return {
      campaignId: campaign.id,
      totalTargets: targets.length,
      sent,
      failed,
    };
  }

  /**
   * 6. Meta Conversions API (CAPI) con action_source: "business_messaging" y ctwa_clid
   */
  static async sendCapiEventForLead(
    clientId: string,
    leadId: string,
    payload: {
      eventName: 'Purchase' | 'LeadQualified' | 'AppointmentBooked';
      revenueCop?: number;
    }
  ) {
    const [leadRes, clientRes] = await Promise.all([
      pool.query(`SELECT * FROM marketing_leads WHERE id = $1 AND client_id = $2 LIMIT 1`, [
        leadId,
        clientId,
      ]),
      pool.query(
        `SELECT meta_pixel_id, meta_page_id, meta_wa_token, meta_social_user_token_enc
         FROM clients WHERE id = $1 LIMIT 1`,
        [clientId]
      ),
    ]);
    const lead = leadRes.rows[0];
    if (!lead) throw new Error('Lead de marketing no encontrado.');

    const clientRow = clientRes.rows[0] || {};
    const pixelId = clientRow.meta_pixel_id || '';
    const token =
      (clientRow.meta_social_user_token_enc
        ? decryptToken(clientRow.meta_social_user_token_enc)
        : '') ||
      clientRow.meta_wa_token ||
      process.env.META_WA_TOKEN ||
      '';
    const revenue = Number(payload.revenueCop ?? lead.revenue_cop ?? 0);

    const userData: any = {};
    if (lead.ctwa_clid) userData.ctwa_clid = lead.ctwa_clid; // Sin hashear (regla oficial Meta)
    if (lead.customer_phone) {
      userData.ph = [sha256Lower(String(lead.customer_phone).replace(/\D/g, ''))];
    }

    const eventPayload = {
      data: [
        {
          event_name: payload.eventName,
          event_time: Math.floor(Date.now() / 1000),
          action_source: lead.ctwa_clid ? 'business_messaging' : 'website',
          ...(lead.ctwa_clid
            ? {
                messaging_channel: 'whatsapp',
                user_data: userData,
              }
            : { user_data: userData }),
          custom_data: {
            currency: 'COP',
            value: revenue,
          },
        },
      ],
    };

    let capiStatus = 'pending_pixel';
    let capiResponse: any = { message: 'Pixel/Dataset ID pendiente de configurar en ERP.' };

    if (pixelId && token) {
      const r = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${pixelId}/events?access_token=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(eventPayload),
        }
      );
      capiResponse = await r.json().catch(() => ({}));
      capiStatus = r.ok ? 'sent' : 'error';
    }

    const nextStage = payload.eventName === 'Purchase' ? 'cerrado' : lead.stage;
    const upd = await pool.query(
      `UPDATE marketing_leads
       SET stage = $3,
           revenue_cop = $4,
           capi_status = $5,
           capi_event_name = $6,
           capi_last_response = $7::jsonb,
           capi_sent_at = NOW(),
           updated_at = NOW()
       WHERE id = $1 AND client_id = $2
       RETURNING *`,
      [
        leadId,
        clientId,
        nextStage,
        revenue,
        capiStatus,
        payload.eventName,
        JSON.stringify(capiResponse),
      ]
    );

    return {
      lead: upd.rows[0],
      capiStatus,
      capiResponse,
    };
  }

  /**
   * 7. Analizador IA de Anuncios Competidores ($0 búsqueda multi-red + Gemini Policy)
   */
  static async analyzeCompetitorAd(
    clientId: string,
    payload: {
      network: string;
      queryTerm?: string;
      adCopy: string;
      adUrl?: string;
      advertiserName?: string;
    }
  ) {
    const policy = evaluateMetaPolicyCompliance(payload.adCopy);
    let breakdown = {
      hook: 'Problema cotidiano o beneficio directo',
      angle: 'oferta',
      policyRisk: policy.status,
      policyReasons: policy.issues.map((i) => i.suggestion),
      safeAdaptation:
        'Comodidad y asesoría verificada pensada para tu uso diario. Escríbenos por WhatsApp y revisa disponibilidad real.',
    };

    const ai = getGenAiClient();
    if (ai) {
      const prompt = `Analiza este anuncio competidor bajo normas Meta Ads 2026 (sin promesas médicas ni atributos personales):
COPY: "${payload.adCopy.slice(0, 600)}"
Devuelve SOLO JSON:
{
  "hook": "qué gancho usa en 1 frase",
  "angle": "salud|moda|nutricion|gustos|oferta",
  "policyRisk": "approved|warning|blocked",
  "policyReasons": ["razón corta"],
  "safeAdaptation": "variante segura <=125 chars lista para Meta Ads o Reels"
}`;
      for (const model of GEMINI_LITE_MODELS) {
        try {
          const res = await ai.models.generateContent({
            model,
            contents: prompt,
            config: buildGeminiConfig(model, {
              temperature: 0.3,
              responseMimeType: 'application/json',
            }),
          });
          breakdown = { ...breakdown, ...JSON.parse(res.text || '{}') };
          break;
        } catch {
          // siguiente modelo
        }
      }
    }

    const ins = await pool.query(
      `INSERT INTO marketing_ad_spy_items
       (client_id, network, query_term, ad_copy, ad_url, advertiser_name, ai_breakdown, safe_adaptation)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)
       RETURNING *`,
      [
        clientId,
        payload.network || 'meta_co',
        payload.queryTerm || null,
        payload.adCopy,
        payload.adUrl || null,
        payload.advertiserName || null,
        JSON.stringify(breakdown),
        JSON.stringify({ safeAdaptation: breakdown.safeAdaptation }),
      ]
    );

    return {
      savedItem: ins.rows[0],
      policyCheck: policy,
      analysis: breakdown,
    };
  }

  /**
   * Dispara evento Purchase automático a Meta CAPI si el cliente tiene atribución CTWA (`ctwa_clid`) y no fue reportado aún.
   */
  static async fireAutomaticPurchaseCapiIfAttributed(params: {
    clientId: string;
    customerPhone?: string | null;
    customerName?: string | null;
    revenueCop: number;
  }): Promise<void> {
    const digits = String(params.customerPhone || '').replace(/\D/g, '');
    if (!digits || params.revenueCop <= 0) return;
    const last10 = digits.length > 10 ? digits.slice(-10) : digits;

    const leadRes = await pool.query(
      `SELECT id, capi_event_name
       FROM marketing_leads
       WHERE client_id = $1
         AND (
           REGEXP_REPLACE(COALESCE(customer_phone, ''), '\\D', '', 'g') = $2
           OR RIGHT(REGEXP_REPLACE(COALESCE(customer_phone, ''), '\\D', '', 'g'), 10) = $3
         )
       ORDER BY created_at DESC
       LIMIT 1`,
      [params.clientId, digits, last10]
    );

    let leadId = leadRes.rows[0]?.id as string | undefined;
    if (leadRes.rows[0]?.capi_event_name === 'Purchase') {
      return;
    }

    if (!leadId) {
      const custRes = await pool.query(
        `SELECT name, phone, last_ctwa_clid
         FROM crm_customers
         WHERE client_id = $1
           AND last_ctwa_clid IS NOT NULL
           AND (
             REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g') = $2
             OR RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 10) = $3
           )
         LIMIT 1`,
        [params.clientId, digits, last10]
      );
      const cust = custRes.rows[0];
      if (!cust?.last_ctwa_clid) return;

      const createdLead = await pool.query(
        `INSERT INTO marketing_leads
         (client_id, customer_name, customer_phone, source_channel, ctwa_clid, score, stage)
         VALUES ($1, $2, $3, 'whatsapp_ctwa', $4, 100, 'cerrado')
         RETURNING id`,
        [
          params.clientId,
          params.customerName || cust.name || 'Cliente WhatsApp',
          cust.phone || digits,
          String(cust.last_ctwa_clid),
        ]
      );
      leadId = createdLead.rows[0]?.id;
    }

    if (leadId) {
      await this.sendCapiEventForLead(params.clientId, leadId, {
        eventName: 'Purchase',
        revenueCop: params.revenueCop,
      });
    }
  }
}
