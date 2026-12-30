import { Express, Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { google } from 'googleapis';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import { GoogleGenAI } from '@google/genai';

import {
  JWT_SECRET,
  COUNTRY_PREFIX_MAP,
  upload,
  mediaDir,
  uploadsDir,
  registerActiveSession,
  getLocalDateParts,
  parseHmToMinutes,
} from './shared';
import { encryptToken, decryptToken, signOAuthState, verifyOAuthState } from '../services/cryptoService';
import { GEMINI_LITE_PRIMARY, GEMINI_LITE_MODELS, buildGeminiConfig } from '../config/geminiModels';
import {
  runFactusDianTestSet,
  emitFactusInvoice,
} from '../services/factusService';
import { getEffectiveTenantPlan } from '../services/subscriptionService';
import { isSuperAdminUser } from '../config/rolePermissions';
import { recordInvoiceAccountingEntry } from '../services/accountingAutomationService';
import { validateOfflineInvoiceSync } from '../services/offlinePosSecurityService';
import {
  payFullInvoiceWithAccounting,
  paySingleInstallmentWithAccounting,
  applyCreditNoteWithAccounting,
  ServiceHttpError,
} from '../services/invoiceLifecycleService';
import { notifyCustomerDeliveryStatusChange } from '../services/deliveryPushService';
import { verifyTemporaryDownloadToken } from '../services/signedDownloadService';
import { resolveSafeInvoiceVariantId } from '../services/productVariantSyncService';
import { isFinanceWriteRole } from '../config/rolePermissions';
import {
  generate6DigitOtp,
  generateBackupCodes,
  storeOtp,
  verifyOtp,
  generateBase32Secret,
  verifyTotp,
  getTotpUri,
  createTrustedDevice,
  isTrustedDevice,
} from '../services/mfaService';
import { sendEmailOtp, getStoreEmailConfig } from '../services/emailService';
import {
  buildInvoiceEmailContent,
  loadInvoiceEmailContext,
  dispatchAndLogInvoiceEmail,
} from '../services/invoiceEmailDispatchService';
import {
  createClient,
  getClientById,
  updateClient,
  deleteClient,
  listClients,
  updateClientStatus,
} from '../database/clientsCrud';
import { pool } from '../database/postgres';
import {
  getWhatsAppState,
  whatsappState,
  initializeWhatsAppClient,
  connectWhatsApp,
  logoutWhatsApp,
  client,
  sendWhatsAppTextMessage,
  sendWhatsAppOtpMessage,
  activeWaSessions,
} from '../services/whatsapp';
import {
  fetchDocumentsFromDrive,
  createClientFolder,
  uploadFileToFolder,
  listFilesFromFolder,
} from '../services/drive';
import { saveLocalFile, listLocalFiles } from '../services/localKnowledge';
import { logger } from '../services/logger';
import { registerSseClient } from '../services/sse';
import {
  authenticateToken,
  requireRole,
  authorizeClientAccess,
  AuthenticatedRequest,
  employeePresenceMap,
  recordEmployeePresence,
} from '../middlewares/authMiddleware';
import { logReqAudit, logAudit } from '../services/auditService';
import {
  processElectronicInvoice,
  checkElectronicInvoicePermission,
  getElectronicInvoicingConfigForClient,
  saveElectronicInvoicingConfigForClient,
  getAlegraResourcesForClient,
  testElectronicInvoicingConnection,
  triggerAutoElectronicInvoiceIfEnabled,
} from '../services/electronicInvoiceService';
import { FaqMiningService } from '../services/faqMiningService';
import { getInvoicePrintData, generatePOSThermalTicketHTML } from '../services/pdfGeneratorService';
import { AIAgent } from '../agents/base';
import { getClientConfigById } from '../core/config';
import { asyncHandler } from '../middlewares/errorHandler';
import { StructuredLogger } from '../utils/structuredLogger';
import { verifyPassword, hashPassword, isHashedPassword } from '../utils/passwordUtils';
import { runAutoFixAgent } from '../agents/autoFixAgent';
import { getPublicCatalog, createCatalogOrder } from '../services/catalogService';
import { SupportAiService } from '../services/supportAiService';
import { getPrivacyPolicyHTML } from '../services/privacyPolicy';
import { getTermsOfServiceHTML } from '../services/termsOfService';
import { MetaWhatsAppService } from '../services/metaWhatsAppService';
import { MarketingService } from '../services/marketingService';
import { authRateLimiter, seedRateLimiter } from '../middlewares/rateLimiter';
import { getTenantLocalDateStr, isWithinLey2300ContactWindow } from '../utils/dateTime';

export function registerBillingAndCarteraRoutes(app: Express) {
// --- SAAS ERP: COTIZACIONES Y PROSPECTOS COMERCIALES ---
app.get('/api/clients/:clientId/quotes', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(
      `SELECT * FROM quotes WHERE client_id = $1 ORDER BY created_at DESC`,
      [clientId]
    );
    res.json({ success: true, quotes: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/quotes', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { 
      customer_name, customer_phone, customer_email, customer_document,
      items, subtotal, discount_amount, tax_amount, total_amount,
      valid_until, notes, seller_name
    } = req.body;

    if (!customer_name || !items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Nombre de cliente e ítems son obligatorios.' });
    }

    const countRes = await pool.query(
      `SELECT COUNT(*)::int as count FROM quotes WHERE client_id = $1`,
      [clientId]
    );
    const nextNum = (countRes.rows[0].count || 0) + 1;
    const quoteNumber = `COT-${nextNum.toString().padStart(4, '0')}`;

    const insertRes = await pool.query(
      `INSERT INTO quotes (
        client_id, quote_number, customer_name, customer_phone, customer_email, customer_document,
        items, subtotal, discount_amount, tax_amount, total_amount, status, valid_until, notes, seller_name
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending', $12, $13, $14)
       RETURNING *`,
      [
        clientId, quoteNumber, customer_name, customer_phone || null, customer_email || null, customer_document || null,
        JSON.stringify(items), subtotal || 0, discount_amount || 0, tax_amount || 0, total_amount || 0,
        valid_until || null, notes || null, seller_name || 'Vendedor'
      ]
    );

    if (customer_phone && customer_phone.trim()) {
      const cleanPhone = customer_phone.replace(/[^0-9]/g, '');
      if (cleanPhone.length >= 7) {
        await pool.query(
          `INSERT INTO agent_contacts (client_id, phone, name, email, document_number, lead_status, notes, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'prospecto_cotizacion', $6, NOW())
           ON CONFLICT (client_id, phone) 
           DO UPDATE SET name = EXCLUDED.name, email = COALESCE(EXCLUDED.email, agent_contacts.email), updated_at = NOW()`,
          [clientId, cleanPhone, customer_name, customer_email || null, customer_document || null, `Cotización emitida: ${quoteNumber} por $${total_amount}`]
        ).catch(e => console.error("Error upserting CRM contact from quote:", e));
      }
    }

    res.json({ success: true, quote: insertRes.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/clients/:clientId/quotes/:quoteId/convert-to-invoice', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  const dbClient = await pool.connect();
  try {
    await dbClient.query('BEGIN');
    const { clientId, quoteId } = req.params;
    const { payment_method } = req.body;

    const qRes = await dbClient.query(
      `SELECT * FROM quotes WHERE id = $1 AND client_id = $2 FOR UPDATE`,
      [quoteId, clientId]
    );
    if (qRes.rows.length === 0) {
      await dbClient.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Cotización no encontrada.' });
    }

    const quote = qRes.rows[0];
    if (quote.status === 'converted') {
      await dbClient.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'Esta cotización ya fue convertida a factura anteriormente.' });
    }

    const invCountRes = await dbClient.query(
      `SELECT COUNT(*)::int as count FROM invoices WHERE client_id = $1`,
      [clientId]
    );
    const nextInvNum = (invCountRes.rows[0].count || 0) + 1;
    const invoiceNumber = `FAC-${nextInvNum.toString().padStart(4, '0')}`;

    const invRes = await dbClient.query(
      `INSERT INTO invoices (
        client_id, invoice_number, customer_name, customer_phone, customer_document_type,
        customer_document_number, customer_email, total_amount, status, due_date,
        payment_method, seller_name
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'paid', NOW(), $9, $10)
       RETURNING *`,
      [
        clientId, invoiceNumber, quote.customer_name, quote.customer_phone || '0000000', 'CC',
        quote.customer_document || '222222222222', quote.customer_email || 'consumidorfinal@cliente.com',
        quote.total_amount, payment_method || 'efectivo', quote.seller_name || 'Vendedor'
      ]
    );
    const invoice = invRes.rows[0];

    const items = typeof quote.items === 'string' ? JSON.parse(quote.items) : (quote.items || []);
    const isQuoteItemUuid = (val: unknown): val is string =>
      typeof val === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    let resolvedCustomerId: string | null = null;
    if (quote.customer_document) {
      const custRes = await dbClient.query(
        `SELECT id FROM crm_customers WHERE client_id = $1 AND document_number = $2 LIMIT 1`,
        [clientId, String(quote.customer_document).trim()]
      );
      resolvedCustomerId = custRes.rows[0]?.id || null;
    }
    if (!resolvedCustomerId && quote.customer_name) {
      const custRes = await dbClient.query(
        `SELECT id FROM crm_customers
         WHERE client_id = $1 AND (LOWER(CONCAT(name, ' ', last_name)) LIKE LOWER(CONCAT('%', $2, '%')) OR LOWER(name) LIKE LOWER(CONCAT('%', $2, '%')))
         ORDER BY created_at DESC LIMIT 1`,
        [clientId, String(quote.customer_name).trim()]
      );
      resolvedCustomerId = custRes.rows[0]?.id || null;
    }

    let resolvedFormulaId: string | null = null;
    if (resolvedCustomerId) {
      const formulaRes = await dbClient.query(
        `SELECT id FROM formulas WHERE client_id = $1 AND customer_id = $2 ORDER BY created_at DESC LIMIT 1`,
        [clientId, resolvedCustomerId]
      );
      resolvedFormulaId = formulaRes.rows[0]?.id || null;
    }

    for (const item of items) {
      const rawProdId = item.product_id || item.productId || null;
      const validProdId = isQuoteItemUuid(rawProdId) ? rawProdId : null;
      const rawVariantId = item.variant_id || item.variantId || null;
      const variantName = item.variant_name || item.variantName || null;
      const validVariantId = await resolveSafeInvoiceVariantId(
        dbClient,
        String(clientId),
        validProdId,
        rawVariantId,
        variantName
      );

      const lensDesign = item.lens_design || item.lensDesign || null;
      const lensMaterial = item.lens_material || item.lensMaterial || null;
      const lensTreatment = item.lens_treatment || item.lensTreatment || null;
      const itemType = item.product_type || item.productType || 'inventory';
      const itemName = item.name || item.productName || (itemType === 'lens' ? 'Servicio de Lentes' : 'Producto Cotizado');
      const isLensSale =
        itemType === 'lens' ||
        Boolean(lensDesign || lensMaterial || lensTreatment) ||
        String(itemName).toLowerCase().includes('lente');

      const qty = Math.max(1, Number(item.quantity || 1));
      const unitPrice = Number(item.unit_price ?? item.price ?? 0);
      const itemSubtotal = Number(item.subtotal ?? unitPrice * qty);

      if (validProdId && !isLensSale) {
        await dbClient.query(
          `UPDATE products SET stock = GREATEST(0, stock - $1) WHERE id = $2 AND client_id = $3`,
          [qty, validProdId, clientId]
        );
      }

      await dbClient.query(
        `INSERT INTO invoice_items (
          invoice_id, product_id, variant_id, variant_name, quantity, price,
          product_name, item_name, product_type, lens_design, lens_material, lens_treatment,
          subtotal, puc_income_code, puc_cost_code
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          invoice.id,
          isLensSale && validProdId === null ? null : validProdId,
          validVariantId,
          variantName,
          qty,
          unitPrice,
          itemName,
          itemName,
          isLensSale ? 'lens' : 'inventory',
          lensDesign,
          lensMaterial,
          lensTreatment,
          itemSubtotal,
          isLensSale ? '413502' : '413503',
          isLensSale ? '613502' : '613501',
        ]
      );

      if (isLensSale) {
        await dbClient.query(
          `INSERT INTO lab_jobs (
            client_id, customer_id, formula_id, invoice_id,
            product_name, lens_design, lens_material, lens_treatment,
            job_value, status
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')`,
          [
            clientId,
            resolvedCustomerId,
            resolvedFormulaId,
            invoice.id,
            itemName,
            lensDesign,
            lensMaterial,
            lensTreatment,
            itemSubtotal,
          ]
        );
      }
    }

    await dbClient.query(
      `UPDATE quotes SET status = 'converted', converted_invoice_id = $1 WHERE id = $2 AND client_id = $3`,
      [invoice.id, quoteId, clientId]
    );

    if (quote.customer_phone) {
      const cleanPhone = quote.customer_phone.replace(/[^0-9]/g, '');
      if (cleanPhone.length >= 7) {
        await dbClient.query(
          `UPDATE agent_contacts SET lead_status = 'cliente_activo', updated_at = NOW() WHERE client_id = $1 AND phone = $2`,
          [clientId, cleanPhone]
        ).catch(() => {});
      }
    }

    await dbClient.query('COMMIT');
    res.json({ success: true, invoice, invoice_number: invoice.invoice_number, quote_number: quote.quote_number });
  } catch (err: any) {
    console.error('[POST /invoices Error]:', err);
    await dbClient.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    dbClient.release();
  }
});

app.delete('/api/clients/:clientId/quotes/:quoteId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, quoteId } = req.params;
    await pool.query(`DELETE FROM quotes WHERE id = $1 AND client_id = $2`, [quoteId, clientId]);
    res.json({ success: true, message: 'Cotización eliminada.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: FACTURACIÓN Y CARTERA ---
app.get('/api/clients/:clientId/invoices', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const result = await pool.query(
      `SELECT i.id, i.invoice_number, i.customer_name, i.customer_phone, i.customer_document_type, i.customer_document_number, i.customer_email, i.customer_address, i.total_amount, i.status, 
              COALESCE(
                (SELECT MIN(ii.due_date) FROM invoice_installments ii WHERE ii.invoice_id = i.id AND ii.status = 'pending' AND ii.installment_number > 0),
                (SELECT MAX(ii.due_date) FROM invoice_installments ii WHERE ii.invoice_id = i.id AND ii.installment_number > 0),
                i.due_date
              ) as due_date,
              COALESCE(
                (SELECT MAX(ii.paid_at) FROM invoice_installments ii WHERE ii.invoice_id = i.id AND ii.status IN ('paid', 'partially_paid')),
                (CASE WHEN i.status = 'paid' THEN COALESCE(i.updated_at, i.created_at) ELSE NULL END)
              ) as paid_at,
              i.reminder_sent, i.overdue_sent, i.payment_method, i.transfer_bank, i.transfer_destination_account, i.payment_receipt_url, i.installments_count, i.installment_frequency, i.delivery_method, i.delivery_fee, i.delivery_address, i.delivery_date, i.delivery_status, i.cufe, i.qr_code_url, i.electronic_status, i.seller_employee_id, i.created_by_user_id, i.created_by_user_name, i.created_at, COALESCE(i.seller_name, NULLIF(TRIM(CONCAT(e.name, ' ', e.last_name)), ''), 'Sin asignar') as seller_name 
,
              (SELECT el.created_at FROM invoice_email_logs el WHERE el.invoice_id = i.id AND el.status = 'sent' ORDER BY el.created_at DESC LIMIT 1) as last_email_sent_at,
              (SELECT el.recipient_email FROM invoice_email_logs el WHERE el.invoice_id = i.id AND el.status = 'sent' ORDER BY el.created_at DESC LIMIT 1) as last_email_recipient,
              (SELECT el.message_id FROM invoice_email_logs el WHERE el.invoice_id = i.id AND el.status = 'sent' ORDER BY el.created_at DESC LIMIT 1) as last_email_message_id,
              (SELECT COUNT(*)::int FROM invoice_email_logs el WHERE el.invoice_id = i.id AND el.status = 'sent') as email_sent_count,
              (CASE
          WHEN i.status IN ('annulled', 'anulada', 'cancelled') THEN 0
          WHEN i.status = 'paid' AND NOT EXISTS (
            SELECT 1 FROM invoice_installments ii0
            WHERE ii0.invoice_id = i.id AND ii0.status NOT IN ('cancelled', 'annulled', 'anulada')
          ) THEN GREATEST(0, COALESCE(i.total_amount, 0) - COALESCE(i.credit_note_total, 0))
          ELSE (SELECT COALESCE(SUM(ii.paid_amount), 0)::numeric FROM invoice_installments ii WHERE ii.invoice_id = i.id AND ii.status NOT IN ('cancelled', 'annulled', 'anulada'))
        END) as total_paid,
              (CASE WHEN i.status IN ('annulled', 'anulada', 'cancelled') THEN 0 ELSE (SELECT COALESCE(SUM(ii.amount - ii.paid_amount), 0)::numeric FROM invoice_installments ii WHERE ii.invoice_id = i.id AND ii.status NOT IN ('paid', 'cancelled')) END) as balance_due,
              (CASE WHEN i.status IN ('annulled', 'anulada', 'cancelled') THEN 0 ELSE (SELECT COUNT(*)::int FROM invoice_installments ii WHERE ii.invoice_id = i.id AND ii.installment_number > 0 AND ii.status NOT IN ('cancelled', 'annulled', 'anulada')) END) as total_installments_count,
              (CASE WHEN i.status IN ('annulled', 'anulada', 'cancelled') THEN 0 ELSE (SELECT COUNT(*)::int FROM invoice_installments ii WHERE ii.invoice_id = i.id AND ii.status = 'pending' AND ii.installment_number > 0) END) as pending_installments_count
       FROM invoices i 
       LEFT JOIN employees e ON i.seller_employee_id = e.id
       WHERE i.client_id = $1 
       ORDER BY i.created_at DESC`,
      [clientId]
    );
    res.json({ success: true, invoices: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

  // Ancla oficial de reloj VPS para calibración anti-cheat de PWA Offline-First
  app.get('/api/clients/:clientId/offline-time-anchor', authenticateToken as any, authorizeClientAccess as any, async (_req: Request, res: Response) => {
    res.json({ success: true, serverNowMs: Date.now(), serverIso: new Date().toISOString() });
  });

  app.post('/api/clients/:clientId/invoices', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
    const dbClient = await pool.connect();
    try {
      await dbClient.query('BEGIN');
      const { clientId } = req.params;
      const reqUser = (req as any).user;
      const createdByUserId = reqUser?.id || null;
      const createdByUserName = reqUser?.name || reqUser?.contact_name || (reqUser?.username && reqUser.username !== 'admin' ? reqUser.username : null) || 'Isac';

      const { 
        invoiceNumber, 
        issueDate,
        created_at: customCreatedAt,
        isHistorical,
        is_historical,
        skipStockDeduction,
        customerId,
        customer_id,
        customerName, 
        customerPhone, 
        customerDocumentType, 
        customerDocumentNumber, 
        customerEmail, 
        customerAddress, 
        totalAmount, 
        dueDate,
        paymentMethod,
        installmentsCount,
        installmentFrequency,
        abono, // Abono inicial
        firstDueDate,
        first_due_date,
        deliveryMethod, // 'local' o 'domicilio'
        deliveryFee,
        deliveryAddress,
        deliveryDate,
        transferBank,
        transferDestinationAccount,
        sellerEmployeeId,
        seller_employee_id,
        sellerName,
        documentType,
        document_type,
        discountAmount,
        discount_amount,
        offlineClientRef,
        offlineAntiCheatMeta,
        items 
      } = req.body;

      // Bloqueo B1: Los Documentos Soporte jamás deben registrarse como Facturas de Venta en `invoices`
      if (
        String(documentType || document_type || '').toUpperCase() === 'DS' ||
        String(invoiceNumber || '').trim().toUpperCase().startsWith('DS-')
      ) {
        await dbClient.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          error: 'Los Documentos Soporte (DS) se registran en el módulo /support-documents, nunca en /invoices.',
        });
      }

      const clientTaxRes = await dbClient.query(
        `SELECT COALESCE(tax_regime, 'no_responsable_iva') AS tax_regime,
                COALESCE(default_tax_rate, 0) AS default_tax_rate,
                COALESCE(prices_include_tax, TRUE) AS prices_include_tax
         FROM clients WHERE id = $1 LIMIT 1`,
        [clientId]
      );
      const storeTaxCfg = clientTaxRes.rows[0] || {
        tax_regime: 'no_responsable_iva',
        default_tax_rate: 0,
        prices_include_tax: true,
      };
      const isStoreTaxFree = String(storeTaxCfg.tax_regime || '').includes('no_responsable');
      const isHistoricalInvoice = Boolean(isHistorical || is_historical || skipStockDeduction);
      const rawCustomerId = customerId || customer_id || null;

      const isUUID = (val: any) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

      const rawSellerEmpId = sellerEmployeeId || seller_employee_id || null;
      let finalSellerEmpId = isUUID(rawSellerEmpId) ? rawSellerEmpId : null;
      let finalSellerName = sellerName ? String(sellerName).trim() : null;

      // Si no enviaron seller_employee_id explícito pero el usuario autenticado es un empleado, asignarlo automáticamente
      if (!finalSellerEmpId && reqUser?.role === 'employee' && isUUID(reqUser?.id)) {
        finalSellerEmpId = reqUser.id;
      }

      if (finalSellerEmpId && !finalSellerName) {
        const empCheck = await dbClient.query(`SELECT name, last_name FROM employees WHERE id = $1 LIMIT 1`, [finalSellerEmpId]);
        if (empCheck.rows.length > 0) {
          finalSellerName = `${empCheck.rows[0].name || ''} ${empCheck.rows[0].last_name || ''}`.trim();
        }
      } else if (rawSellerEmpId && !isUUID(rawSellerEmpId) && !finalSellerName && rawSellerEmpId !== 'admin') {
        finalSellerName = String(rawSellerEmpId).trim();
      }

      if (!finalSellerName) {
        finalSellerName = createdByUserName;
      }

      // Si aún falta seller_employee_id pero tenemos seller_name, intentar vincular al empleado real por nombre normalizado
      if (!finalSellerEmpId && finalSellerName) {
        const empByName = await dbClient.query(
          `SELECT id, name, last_name
           FROM employees
           WHERE client_id = $1
             AND (
               LOWER(REGEXP_REPLACE(TRIM(CONCAT(COALESCE(name, ''), ' ', COALESCE(last_name, ''))), '\\s+', ' ', 'g')) =
                 LOWER(REGEXP_REPLACE(TRIM($2), '\\s+', ' ', 'g'))
               OR LOWER(TRIM(COALESCE(name, ''))) = LOWER(TRIM($2))
             )
           ORDER BY is_active DESC, created_at ASC
           LIMIT 1`,
          [clientId, finalSellerName]
        );
        if (empByName.rows.length > 0) {
          finalSellerEmpId = empByName.rows[0].id;
        }
      }

    const cleanCustomerName = (customerName && String(customerName).trim()) ? String(customerName).trim() : 'Consumidor Final';
    const cleanCustomerPhone = (customerPhone && String(customerPhone).trim()) ? String(customerPhone).trim() : '3000000000';
    const cleanCustomerDocType = customerDocumentType || 'CC';
    const cleanCustomerDocNum = (customerDocumentNumber && String(customerDocumentNumber).trim()) ? String(customerDocumentNumber).trim() : '222222222222';
    const cleanCustomerEmail = (customerEmail && String(customerEmail).trim()) ? String(customerEmail).trim() : 'consumidorfinal@cliente.com';
    const bogotaTodayFallback = getTenantLocalDateStr('America/Bogota');
    const rawDueDate = dueDate || issueDate || bogotaTodayFallback;
    const cleanDueDate = (typeof rawDueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDueDate.trim()))
      ? `${rawDueDate.trim()} 12:00:00`
      : rawDueDate;

    if (!invoiceNumber || totalAmount === undefined) {
      await dbClient.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'Campos obligatorios incompletos. Se requiere número de factura y monto total.' });
    }

    const offlineSyncValidation = await validateOfflineInvoiceSync(
      dbClient,
      String(clientId),
      Number(totalAmount || 0),
      offlineClientRef
        ? { ...(offlineAntiCheatMeta || {}), offlineClientRef: String(offlineClientRef) }
        : null
    );

    if (offlineSyncValidation.duplicateInvoice) {
      await dbClient.query('COMMIT');
      return res.json({
        success: true,
        duplicateOfflineSync: true,
        invoice: offlineSyncValidation.duplicateInvoice,
      });
    }

    // Log para depuración de despachos
    console.log(`[Invoice Create] deliveryMethod recibido: "${deliveryMethod}" (type: ${typeof deliveryMethod})`);

    const initialAbono = parseFloat(abono) || 0;
    const cleanTotal = parseFloat(totalAmount) || 0;
    const cleanDeliveryFee = parseFloat(deliveryFee) || 0;
    const cleanInstallmentsCount = installmentsCount !== undefined ? parseInt(installmentsCount) : 1;
    const finalDeliveryMethod = deliveryMethod === 'domicilio' ? 'domicilio' : 'local';

    // Calcular estado inicial de la factura
    let initialStatus = 'pending';
    if (paymentMethod === 'contado' || paymentMethod === 'efectivo' || paymentMethod === 'transferencia' || paymentMethod === 'tarjeta' || paymentMethod === 'tarjeta_credito' || paymentMethod === 'tarjeta_debito' || paymentMethod === 'sistecredito' || paymentMethod === 'addi') {
      initialStatus = 'paid';
    } else if (paymentMethod === 'cuotas' || paymentMethod === 'credito') {
      if (initialAbono >= cleanTotal) {
        initialStatus = 'paid';
      }
    }

    // 0. Registrar/Asegurar cliente en el CRM si no existe por documento
    let resolvedCustomerId = isUUID(rawCustomerId) ? rawCustomerId : null;
    if (cleanCustomerDocNum) {
      const crmCheck = await dbClient.query(`
        SELECT id FROM crm_customers WHERE client_id = $1 AND document_number = $2
      `, [clientId, cleanCustomerDocNum]);

      if (crmCheck.rows.length === 0) {
        const nameParts = cleanCustomerName.trim().split(' ');
        const firstName = nameParts[0];
        const lastName = nameParts.slice(1).join(' ') || '';

        const newCustRes = await dbClient.query(`
          INSERT INTO crm_customers (client_id, name, last_name, document_type, document_number, phone, email, address)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          RETURNING id
        `, [
          clientId,
          firstName,
          lastName,
          cleanCustomerDocType,
          cleanCustomerDocNum,
          cleanCustomerPhone,
          cleanCustomerEmail,
          customerAddress || null
        ]);
        resolvedCustomerId = newCustRes.rows[0]?.id || null;
        console.log(`[CRM Auto-Enroll] ✅ Cliente ${cleanCustomerName} registrado en CRM automáticamente (ID: ${resolvedCustomerId}).`);
      } else {
        resolvedCustomerId = crmCheck.rows[0].id;
      }
    }

    if (!resolvedCustomerId && cleanCustomerName) {
      const nameCheck = await dbClient.query(`
        SELECT id FROM crm_customers 
        WHERE client_id = $1 AND (LOWER(CONCAT(name, ' ', last_name)) LIKE LOWER(CONCAT('%', $2, '%')) OR LOWER(name) LIKE LOWER(CONCAT('%', $2, '%')))
        ORDER BY created_at DESC LIMIT 1
      `, [clientId, cleanCustomerName.trim()]);
      resolvedCustomerId = nameCheck.rows[0]?.id || null;
    }

    const validCustomerId = isUUID(resolvedCustomerId) ? resolvedCustomerId : null;
    const validCreatedByUserId = isUUID(createdByUserId) ? createdByUserId : null;

    const now = new Date();
    // Obtener la fecha de hoy en Colombia (América/Bogotá, UTC-5) y en UTC
    const bogotaTodayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(now);
    const utcTodayStr = now.toISOString().split('T')[0];

    const rawIssueDate = issueDate || customCreatedAt;
    let validCreatedAt: Date;

    if (!rawIssueDate) {
      validCreatedAt = now;
    } else if (typeof rawIssueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawIssueDate.trim())) {
      const cleanDate = rawIssueDate.trim();
      // Si la fecha coincide con el día de hoy, usar el timestamp exacto actual para mantener orden y arqueo de caja
      if (cleanDate === bogotaTodayStr || cleanDate === utcTodayStr) {
        validCreatedAt = now;
      } else {
        // Si es una fecha histórica (pasada o futura), fijar mediodía hora Colombia para evitar retroceso de día
        validCreatedAt = new Date(`${cleanDate}T12:00:00-05:00`);
      }
    } else {
      validCreatedAt = new Date(rawIssueDate);
      if (isNaN(validCreatedAt.getTime())) {
        validCreatedAt = now;
      }
    }

    // Protección Anti-Cheat PWA Offline: si se detectó manipulación de fecha/hora en el dispositivo, usar hora oficial del servidor
    if (offlineSyncValidation.forcedServerTimestamp) {
      validCreatedAt = now;
    }

    if (validCustomerId) {
      await dbClient.query(`
        UPDATE crm_customers 
        SET last_interaction_at = GREATEST(COALESCE(last_interaction_at, '1970-01-01'::timestamp), $1::timestamp)
        WHERE client_id = $2 AND id = $3
      `, [validCreatedAt, clientId, validCustomerId]);
    }

    const resolvedDeliveryDate = (finalDeliveryMethod === 'domicilio')
      ? ((deliveryDate && String(deliveryDate).trim()) ? new Date(deliveryDate) : (cleanDueDate ? new Date(cleanDueDate) : validCreatedAt))
      : null;

    // 1. Insertar Factura
    const invoiceResult = await dbClient.query(`
      INSERT INTO invoices (
        client_id, customer_id, crm_customer_id, invoice_number, customer_name, customer_phone, 
        customer_document_type, customer_document_number, customer_email, 
        customer_address, total_amount, status, due_date, 
        payment_method, installments_count, installment_frequency,
        delivery_method, delivery_fee, delivery_address, delivery_date, delivery_status,
        transfer_bank, transfer_destination_account,
        seller_employee_id, employee_id, seller_name, created_by_user_id, created_by_user_name,
        offline_client_ref, offline_anti_cheat_meta,
        created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31)
      RETURNING id, invoice_number, customer_id, crm_customer_id, customer_name, customer_phone, customer_document_type, customer_document_number, customer_email, customer_address, total_amount, status, due_date, payment_method, installments_count, installment_frequency, delivery_method, delivery_fee, delivery_address, delivery_date, delivery_status, transfer_bank, transfer_destination_account, seller_employee_id, seller_name, created_by_user_id, created_by_user_name, created_at
    `, [
      clientId, 
      validCustomerId,
      validCustomerId,
      invoiceNumber, 
      cleanCustomerName, 
      cleanCustomerPhone, 
      cleanCustomerDocType, 
      cleanCustomerDocNum, 
      cleanCustomerEmail, 
      customerAddress || null, 
      cleanTotal, 
      initialStatus, 
      cleanDueDate,
      paymentMethod || 'efectivo',
      cleanInstallmentsCount,
      installmentFrequency || null,
      finalDeliveryMethod,
      cleanDeliveryFee,
      deliveryAddress || customerAddress || null,
      resolvedDeliveryDate,
      finalDeliveryMethod === 'domicilio' ? 'pending' : 'entregado',
      transferBank || null,
      transferDestinationAccount || null,
      finalSellerEmpId,
      finalSellerEmpId,
      finalSellerName,
      validCreatedByUserId,
      createdByUserName,
      offlineClientRef ? String(offlineClientRef).trim() : null,
      offlineSyncValidation.sanitizedMeta ? JSON.stringify(offlineSyncValidation.sanitizedMeta) : null,
      validCreatedAt
    ]);

    const invoice = invoiceResult.rows[0];
    console.log(`[Invoice Create] Factura creada con delivery_method: "${invoice.delivery_method}" | delivery_status: "${invoice.delivery_status}"`);

    if (finalDeliveryMethod === 'domicilio') {
      const existingDelivery = await dbClient.query(
        `SELECT id FROM deliveries WHERE client_id = $1 AND invoice_id = $2`,
        [clientId, invoice.id]
      );

      const deliveryAddressForRow = deliveryAddress || customerAddress || null;

      if (existingDelivery.rows.length > 0) {
        await dbClient.query(
          `UPDATE deliveries
           SET recipient_name = $3,
               recipient_phone = $4,
               address = $5,
               status = $6,
               notes = COALESCE(notes, 'Sin notas')
           WHERE client_id = $1 AND invoice_id = $2`,
          [
            clientId,
            invoice.id,
            customerName,
            customerPhone,
            deliveryAddressForRow,
            invoice.delivery_status || 'pending'
          ]
        );
      } else {
        await dbClient.query(
          `INSERT INTO deliveries (client_id, invoice_id, recipient_name, recipient_phone, address, status, notes)
           VALUES ($1, $2, $3, $4, $5, $6, 'Sin notas')`,
          [
            clientId,
            invoice.id,
            customerName,
            customerPhone,
            deliveryAddressForRow,
            invoice.delivery_status || 'pending'
          ]
        );
      }
    }

    // 2. Si el pago es financiado (por cuotas o crédito), generar el plan de cuotas dinámico
    if (paymentMethod === 'cuotas' || paymentMethod === 'credito') {
      // Registrar abono inicial si aplica (Cuota #0, ya pagada)
      if (initialAbono > 0) {
        const rawAbonoMethod = String(
          req.body.abonoPaymentMethod || req.body.abono_payment_method || 'efectivo'
        ).toLowerCase().trim();
        const abonoMethod = ['credito', 'crédito', 'cuotas', 'por_cuotas', ''].includes(rawAbonoMethod)
          ? 'efectivo'
          : rawAbonoMethod;
        const rawAbonoBankId =
          req.body.abonoBankAccountId || req.body.abono_bank_account_id || req.body.bankAccountId || req.body.bank_account_id || null;
        const abonoBankId = isUUID(rawAbonoBankId) ? rawAbonoBankId : null;
        await dbClient.query(`
          INSERT INTO invoice_installments (invoice_id, installment_number, due_date, amount, status, paid_amount, paid_at, payment_method, bank_account_id)
          VALUES ($1, 0, NOW(), $2, 'paid', $2, NOW(), $3, $4)
        `, [invoice.id, initialAbono, abonoMethod, abonoBankId]);
      }

      // Dividir saldo restante en cuotas
      const remainingAmount = cleanTotal - initialAbono;
      if (remainingAmount > 0 && cleanInstallmentsCount > 0) {
        const baseAmount = Math.round((remainingAmount / cleanInstallmentsCount) * 100) / 100;
        
        // Base start date: usar firstDueDate si fue provista por el usuario
        const initialDateRaw = firstDueDate || first_due_date || dueDate;
        const baseStartDate = initialDateRaw ? new Date(initialDateRaw + 'T12:00:00') : new Date();

        for (let i = 1; i <= cleanInstallmentsCount; i++) {
          const installmentDate = new Date(baseStartDate);
          if (i > 1) {
            const step = i - 1;
            if (installmentFrequency === 'semanal') {
              installmentDate.setDate(installmentDate.getDate() + step * 7);
            } else if (installmentFrequency === 'quincenal') {
              installmentDate.setDate(installmentDate.getDate() + step * 15);
            } else { // mensual
              installmentDate.setMonth(installmentDate.getMonth() + step);
            }
          }

          // Ajustar decimales de redondeo en la última cuota
          const installmentAmount = (i === cleanInstallmentsCount) 
            ? Math.round((remainingAmount - (baseAmount * (cleanInstallmentsCount - 1))) * 100) / 100 
            : baseAmount;

          await dbClient.query(`
            INSERT INTO invoice_installments (invoice_id, installment_number, due_date, amount, status, paid_amount)
            VALUES ($1, $2, $3, $4, 'pending', 0.00)
          `, [invoice.id, i, installmentDate, installmentAmount]);
        }

        // Sincronizar el due_date de la factura con la primera cuota de crédito
        await dbClient.query(`
          UPDATE invoices 
          SET due_date = $1 
          WHERE id = $2
        `, [baseStartDate, invoice.id]);
      }
    }

    // 3. Insertar Items
    if (items && Array.isArray(items)) {
      const normalizedCustomerDoc = String(customerDocumentNumber || '').trim();
      const normalizedPhone = String(customerPhone || '').replace(/\D/g, '');
      const normalizedEmail = String(customerEmail || '').trim().toLowerCase();

      let customerId = null;
      const customerRecordRes = await dbClient.query(`
        SELECT id
        FROM crm_customers
        WHERE client_id = $1
          AND (
            document_number = $2 OR
            REPLACE(phone, ' ', '') = $3 OR
            LOWER(COALESCE(email, '')) = LOWER($4)
          )
        ORDER BY created_at DESC
        LIMIT 1
      `, [clientId, normalizedCustomerDoc, normalizedPhone, normalizedEmail]);

      if (customerRecordRes.rows[0]) {
        customerId = customerRecordRes.rows[0].id;
      } else {
        const nameParts = String(customerName || 'Cliente').trim().split(/\s+/);
        const firstName = nameParts[0] || 'Cliente';
        const lastName = nameParts.slice(1).join(' ') || '';

        const createdCustomer = await dbClient.query(`
          INSERT INTO crm_customers (client_id, name, last_name, document_type, document_number, phone, email, address)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (client_id, document_number)
          DO UPDATE SET phone = EXCLUDED.phone, email = EXCLUDED.email, address = EXCLUDED.address
          RETURNING id
        `, [
          clientId,
          firstName,
          lastName,
          customerDocumentType || 'CC',
          normalizedCustomerDoc,
          customerPhone,
          normalizedEmail || null,
          customerAddress || null
        ]);

        customerId = createdCustomer.rows[0]?.id || null;
        console.log(`[Invoice Lab Order] CRM creado desde factura: ${customerName} / ${normalizedCustomerDoc} / customerId=${customerId || 'null'}`);
      }

      console.log(`[Invoice Lab Order] Cliente factura: ${customerName} | documento=${normalizedCustomerDoc} | phone=${normalizedPhone} | customerId=${customerId || 'null'}`);

      const productIds = items
        .filter((item) => item?.productId && item.productType !== 'lens')
        .map((item) => item.productId)
        .filter((id) => isUUID(id));

      const productInfoMap = new Map<string, any>();
      if (productIds.length > 0) {
        const productCategoriesRes = await dbClient.query(`
          SELECT p.id, LOWER(COALESCE(pc.name, '')) AS category_name,
                 COALESCE(p.cost_price, 0) AS cost_price,
                 COALESCE(p.tax_type, 'exento') AS tax_type,
                 COALESCE(p.tax_rate, 0) AS tax_rate,
                 COALESCE(p.tax_included, TRUE) AS tax_included,
                 COALESCE(p.income_puc_code, pc.income_puc_code, '413503') AS income_puc_code,
                 COALESCE(p.cogs_puc_code, pc.cogs_puc_code, '613501') AS cogs_puc_code
          FROM products p
          LEFT JOIN product_categories pc ON pc.id = p.category_id
          WHERE p.client_id = $1 AND p.id = ANY($2)
        `, [clientId, productIds]);

        for (const row of productCategoriesRes.rows) {
          productInfoMap.set(row.id, row);
        }
      }

      let totalInvSubtotal = 0;
      let totalInvTax = 0;
      let totalInvCost = 0;
      const taxSummaryByRate = new Map<string, { taxType: string; rate: number; base: number; tax: number }>();

      for (const item of items) {
        const rawProdId = item.productId || null;
        const validProdId = isUUID(rawProdId) ? rawProdId : null;
        const prodMeta = validProdId ? productInfoMap.get(validProdId) : null;
        const productCategoryName = String(prodMeta?.category_name || '');
        const isLensCategory = productCategoryName.includes('lente') || productCategoryName.includes('cristal');
        const isLegacyLensItem = item.productType === 'lens';
        const hasLensSpecs = Boolean(item.lensDesign || item.lensMaterial || item.lensTreatment);
        const nameHasLens = Boolean(item.productName && item.productName.toLowerCase().includes('lente'));
        const isLensSale = isLegacyLensItem || isLensCategory || hasLensSpecs || nameHasLens;

        const rawVariantId = item.variantId || item.variant_id || null;
        const variantName = item.variantName || item.variant_name || null;
        const validVariantId = !isLensSale
          ? await resolveSafeInvoiceVariantId(
              dbClient,
              String(clientId),
              validProdId,
              rawVariantId,
              variantName
            )
          : null;

        const qty = Math.max(1, Number(item.quantity || 1));
        const unitPrice = Number(item.price || 0);
        const lineGross = Math.round(unitPrice * qty * 100) / 100;
        const frozenCostPrice = Number(item.costPrice ?? item.cost_price ?? prodMeta?.cost_price ?? 0);

        const resolvedRate = isStoreTaxFree
          ? 0
          : Math.max(0, Number(item.taxRate ?? item.tax_rate ?? prodMeta?.tax_rate ?? storeTaxCfg.default_tax_rate ?? 0));
        const resolvedTaxType = resolvedRate <= 0
          ? 'exento'
          : String(item.taxType ?? item.tax_type ?? prodMeta?.tax_type ?? (resolvedRate === 8 ? 'impoconsumo' : 'iva'));
        const taxIncluded = item.taxIncluded !== undefined
          ? Boolean(item.taxIncluded)
          : item.tax_included !== undefined
          ? Boolean(item.tax_included)
          : prodMeta?.tax_included !== undefined
          ? Boolean(prodMeta.tax_included)
          : Boolean(storeTaxCfg.prices_include_tax);

        let itemBase = lineGross;
        let itemTax = 0;
        if (resolvedRate > 0) {
          if (taxIncluded) {
            itemBase = Math.round((lineGross / (1 + resolvedRate / 100)) * 100) / 100;
            itemTax = Math.round((lineGross - itemBase) * 100) / 100;
          } else {
            itemBase = lineGross;
            itemTax = Math.round(lineGross * (resolvedRate / 100) * 100) / 100;
          }
        }

        totalInvSubtotal += itemBase;
        totalInvTax += itemTax;
        totalInvCost += frozenCostPrice * qty;

        const rateKey = `${resolvedTaxType}:${resolvedRate}`;
        const prevBucket = taxSummaryByRate.get(rateKey) || { taxType: resolvedTaxType, rate: resolvedRate, base: 0, tax: 0 };
        prevBucket.base = Math.round((prevBucket.base + itemBase) * 100) / 100;
        prevBucket.tax = Math.round((prevBucket.tax + itemTax) * 100) / 100;
        taxSummaryByRate.set(rateKey, prevBucket);

        const pucIncome = isLensSale ? '413502' : prodMeta?.income_puc_code || '413503';
        const pucCost = isLensSale ? '613502' : prodMeta?.cogs_puc_code || '613501';

        await dbClient.query(`
          INSERT INTO invoice_items (
            invoice_id, product_id, variant_id, variant_name, quantity, price, 
            product_name, item_name, product_type, lens_design, lens_material, lens_treatment,
            cost_price, subtotal, tax_type, tax_rate, tax_amount, puc_income_code, puc_cost_code
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
        `, [
          invoice.id, 
          isLensSale && validProdId === null ? null : validProdId, 
          validVariantId,
          variantName,
          qty, 
          unitPrice,
          item.productName || null,
          item.productName || null,
          item.productType || 'inventory',
          item.lensDesign || null,
          item.lensMaterial || null,
          item.lensTreatment || null,
          frozenCostPrice,
          itemBase,
          resolvedTaxType,
          resolvedRate,
          itemTax,
          pucIncome,
          pucCost
        ]);

        if (isLensSale) {
          let foundCustId = validCustomerId;
          if (!foundCustId && customerDocumentNumber) {
            const custCheck = await dbClient.query(`
              SELECT id FROM crm_customers WHERE client_id = $1 AND document_number = $2 LIMIT 1
            `, [clientId, customerDocumentNumber]);
            foundCustId = custCheck.rows[0]?.id || null;
          }
          if (!foundCustId && customerName) {
            const custCheck = await dbClient.query(`
              SELECT id FROM crm_customers 
              WHERE client_id = $1 AND (LOWER(CONCAT(name, ' ', last_name)) LIKE LOWER(CONCAT('%', $2, '%')) OR LOWER(name) LIKE LOWER(CONCAT('%', $2, '%')))
              ORDER BY created_at DESC LIMIT 1
            `, [clientId, customerName.trim()]);
            foundCustId = custCheck.rows[0]?.id || null;
          }

          let formulaId = null;
          if (foundCustId) {
            const formulaRes = await dbClient.query(`
              SELECT id FROM formulas 
              WHERE client_id = $1 AND customer_id = $2 
              ORDER BY created_at DESC LIMIT 1
            `, [clientId, foundCustId]);
            formulaId = formulaRes.rows[0]?.id || null;
          }

          const jobValue = Number(item.price || 0) * Number(item.quantity || 1);

          await dbClient.query(`
            INSERT INTO lab_jobs (
              client_id, customer_id, formula_id, invoice_id,
              product_name, lens_design, lens_material, lens_treatment,
              job_value, status
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')
          `, [
            clientId,
            foundCustId || null,
            formulaId,
            invoice.id,
            item.productName || 'Lente Formulada',
            item.lensDesign || null,
            item.lensMaterial || null,
            item.lensTreatment || null,
            jobValue
          ]);

          console.log(`[Invoice Lab Order] ✅ Orden de laboratorio creada para ${customerName} (CustID: ${foundCustId}, FormulaID: ${formulaId}) / factura ${invoice.invoice_number} / producto "${item.productName || 'Lente Formulada'}"`);
        }

        // Descontar stock de variante específica si aplica (omitir si es factura histórica)
        if (!isHistoricalInvoice && validVariantId) {
          await dbClient.query(`
            UPDATE product_variants 
            SET stock = GREATEST(0, stock - $1) 
            WHERE id = $2 AND client_id = $3
          `, [item.quantity || 1, validVariantId, clientId]);
        }

        // Solo descontar stock si es un producto físico del inventario (omitir si es factura histórica)
        if (!isHistoricalInvoice && !isLensSale && validProdId) {
          const prodUpdateRes = await dbClient.query(`
            UPDATE products 
            SET stock = GREATEST(0, stock - $1) 
            WHERE id = $2 AND client_id = $3
            RETURNING name, stock, min_stock
          `, [item.quantity || 1, validProdId, clientId]);

          if (prodUpdateRes.rows.length > 0) {
            const { name: prodName, stock: newStock, min_stock: minStock } = prodUpdateRes.rows[0];
            if (newStock <= minStock) {
              await logger.raiseAlert(
                `stock_low_${item.productId}`, 
                'orange', 
                `El producto "${prodName}" tiene stock crítico de ${newStock} unidades (Mínimo: ${minStock}).`,
                `ID: ${item.productId} | Stock actual: ${newStock} | Mínimo: ${minStock}`,
                clientId as string
              );
            }
          }

          // Descuento automático de Insumos / Materias Primas en Bodega Gastronómica (Escandallo BOM)
          try {
            const recipeRes = await dbClient.query(`
              SELECT raw_product_id, quantity_required
              FROM product_recipes
              WHERE client_id = $1 AND product_id = $2
            `, [clientId, item.productId]);

            for (const recipeRow of recipeRes.rows) {
              if (recipeRow.raw_product_id) {
                const qtyToDeduct = (parseFloat(recipeRow.quantity_required) || 0) * (item.quantity || 1);
                
                // Descontar gramos/ml directamente de la bodega de insumos (raw_materials)
                await dbClient.query(`
                  UPDATE raw_materials
                  SET stock_in_consumption_units = GREATEST(0, stock_in_consumption_units - $1),
                      updated_at = NOW()
                  WHERE id = $2 AND client_id = $3
                `, [qtyToDeduct, recipeRow.raw_product_id, clientId]);

                // Descontar en productos simples si aplica
                await dbClient.query(`
                  UPDATE products
                  SET stock = GREATEST(0, stock - $1)
                  WHERE id = $2 AND client_id = $3
                `, [qtyToDeduct, recipeRow.raw_product_id, clientId]);
              }
            }
          } catch (bomErr: any) {
            console.error(`[Invoice BOM Deduction Error] Error al descontar insumos de receta para producto ${item.productId}:`, bomErr.message);
          }
        }
      }
      await dbClient.query(
        `UPDATE invoices
         SET document_type = 'FV',
             subtotal = $1,
             discount_amount = $2,
             tax_amount = $3,
             tax_breakdown = $4::jsonb,
             total_cost_amount = $5
         WHERE id = $6 AND client_id = $7`,
        [
          Math.round(totalInvSubtotal * 100) / 100,
          Math.max(0, Number(discountAmount ?? discount_amount ?? 0)),
          Math.round(totalInvTax * 100) / 100,
          JSON.stringify(Array.from(taxSummaryByRate.values())),
          Math.round(totalInvCost * 100) / 100,
          invoice.id,
          clientId,
        ]
      );
    }

    await dbClient.query('COMMIT');

    // Notificación proactiva por WhatsApp si el pago es por transferencia bancaria
    if (paymentMethod === 'transferencia' && customerPhone) {
      const bankMsg = transferBank ? `\n🏦 **Banco Origen:** ${transferBank}` : '';
      const accountMsg = transferDestinationAccount ? `\n💳 **Cuenta Destino:** ${transferDestinationAccount}` : '';
      const formattedTotal = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(cleanTotal);

      const textMessage = 
        `📄 **¡Hola ${customerName}!**\n\n` +
        `Se ha emitido tu **Factura #${invoice.invoice_number}** por valor de **${formattedTotal}**.\n` +
        `${bankMsg}${accountMsg}\n\n` +
        `📸 **Por favor realiza tu transferencia y responde a este chat ENVIANDO LA FOTO O CAPTURA DEL COMPROBANTE DE PAGO** para verificar tu compra automáticamente.`;

      MetaWhatsAppService.dispatchTenantMessage(String(clientId), customerPhone, { text: textMessage }).catch((err: any) => {
        console.error('[WhatsApp Payment Proactive] Error enviando mensaje inicial de cobro:', err?.message || err);
      });
    }

    await logReqAudit(
      req,
      clientId as string,
      'CREAR_FACTURA',
      'Facturación',
      `Factura #${invoice.invoice_number} creada exitosamente para ${customerName} por valor de $${cleanTotal} COP.`,
      { invoiceId: invoice.id, invoiceNumber: invoice.invoice_number, totalAmount: cleanTotal, customerName, paymentMethod }
    );

    if (offlineSyncValidation.forcedServerTimestamp) {
      await logReqAudit(
        req,
        clientId as string,
        'OFFLINE_CLOCK_TAMPER_GUARD',
        'Seguridad',
        `Sincronización offline de factura #${invoice.invoice_number} ajustada a hora oficial del servidor (desfase detectado: ${offlineSyncValidation.driftSeconds}s).`,
        { invoiceId: invoice.id, driftSeconds: offlineSyncValidation.driftSeconds }
      );
    }

    recordInvoiceAccountingEntry(invoice.id, String(clientId), (req as any).user?.name || (req as any).user?.username || null).catch((accErr: any) => {
      console.warn('[Accounting Hook FV]:', accErr?.message || accErr);
    });

    if (initialStatus === 'paid' && customerPhone) {
      MarketingService.fireAutomaticPurchaseCapiIfAttributed({
        clientId: String(clientId),
        customerPhone,
        customerName,
        revenueCop: cleanTotal,
      }).catch((capiErr: unknown) => {
        console.warn('[Meta CAPI Auto Purchase]:', capiErr instanceof Error ? capiErr.message : String(capiErr));
      });
    }

    let autoElectronicTriggered = false;
    try {
      autoElectronicTriggered = await triggerAutoElectronicInvoiceIfEnabled({
        clientId: String(clientId),
        invoiceId: String(invoice.id),
        invoiceCreatedAt: invoice.created_at || Date.now(),
        totalAmount: cleanTotal,
        userId: (req as any).user?.id ? String((req as any).user.id) : undefined,
        userName: (req as any).user?.name || (req as any).user?.username || undefined,
      });
    } catch (autoCheckErr: any) {
      console.warn('[Auto FE Config Check]:', autoCheckErr?.message || autoCheckErr);
    }

    res.json({ success: true, invoice, autoElectronicTriggered });
  } catch (err: any) {
    console.error('[POST /invoices Error]:', err);
    await dbClient.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    dbClient.release();
  }
});

// Forzar envío de recordatorio manual por WhatsApp vía Meta Cloud API + Ley 2300
app.post('/api/clients/:clientId/invoices/:invoiceId/trigger-collection', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;

    const result = await pool.query(`
      SELECT i.id, i.invoice_number, i.customer_name, i.customer_phone, i.total_amount, i.due_date,
             c.name as business_name, COALESCE(c.timezone, 'America/Bogota') as timezone
      FROM invoices i
      JOIN clients c ON i.client_id = c.id
      WHERE i.client_id = $1 AND i.id = $2
      LIMIT 1
    `, [clientId, invoiceId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Factura no encontrada.' });
    }

    const row = result.rows[0];
    if (!isWithinLey2300ContactWindow(String(row.timezone || 'America/Bogota'))) {
      return res.status(400).json({
        success: false,
        error: 'Fuera de horario permitido por la Ley 2300 (L-V 7:00-19:00, Sáb 8:00-15:00).',
      });
    }

    const cleanPhone = String(row.customer_phone || '').replace(/\D/g, '');
    if (!cleanPhone) {
      return res.status(400).json({ success: false, error: 'El cliente no tiene número de teléfono válido.' });
    }

    const formattedDueDate = new Date(row.due_date).toLocaleDateString('es-CO', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
    const formattedAmount = new Intl.NumberFormat('es-CO', {
      style: 'currency', currency: 'COP', minimumFractionDigits: 0
    }).format(parseFloat(row.total_amount));

    const message = `Hola ${row.customer_name}, te saludamos de ${row.business_name}. Te recordamos que tu cuenta ${row.invoice_number} por valor de ${formattedAmount} tiene fecha de vencimiento el ${formattedDueDate}. Por favor ponte al día con tu pago. ¡Que tengas un excelente día!`;

    const dispatch = await MetaWhatsAppService.dispatchTenantMessage(String(clientId), cleanPhone, {
      text: message,
      templateName: 'frant_cartera_reminder',
      templateParams: [String(row.customer_name || 'Cliente'), String(row.invoice_number), formattedAmount, formattedDueDate],
    });
    if (!dispatch.success) {
      return res.status(503).json({
        success: false,
        error: dispatch.error || 'No se pudo enviar por Meta Cloud API.',
      });
    }

    await pool.query(`UPDATE invoices SET reminder_sent = TRUE WHERE id = $1`, [invoiceId]);

    res.json({ success: true, message: 'Recordatorio enviado exitosamente por Meta Cloud API.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Registrar pago total de factura desde Dashboard
app.put('/api/clients/:clientId/invoices/:invoiceId/pay', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = String(req.params.clientId);
    const invoiceId = String(req.params.invoiceId);
    const { paid_by_name, payment_method, paymentMethod, bank_account_id, bankAccountId, amount } = req.body || {};
    const user = (req as any).user;

    let userName = paid_by_name || user?.name || user?.username;
    const isUuid = (str: unknown): str is string =>
      typeof str === 'string' && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(str);

    if (!userName || userName === 'Usuario Cajero' || String(userName).startsWith('branch_')) {
      if (isUuid(user?.employeeId)) {
        const empRes = await pool.query(`SELECT name, last_name FROM employees WHERE id = $1`, [user.employeeId]);
        if (empRes.rows.length > 0) userName = `${empRes.rows[0].name} ${empRes.rows[0].last_name || ''}`.trim();
      } else if (isUuid(user?.userId)) {
        const userRes = await pool.query(`SELECT full_name, username FROM users WHERE id = $1`, [user.userId]);
        if (userRes.rows.length > 0) userName = userRes.rows[0].full_name || userRes.rows[0].username;
      }
    }
    if (!userName || String(userName).startsWith('branch_')) userName = user?.username || 'Usuario Cajero';

    const rawUserId = user?.employeeId || user?.userId || user?.id;
    const result = await payFullInvoiceWithAccounting({
      clientId,
      invoiceId,
      paymentMethod: payment_method || paymentMethod || null,
      bankAccountId: bank_account_id || bankAccountId || null,
      amount: amount ?? null,
      paidByUserId: isUuid(rawUserId) ? rawUserId : null,
      paidByUserName: String(userName),
    });

    const inv = result.invoice;
    await logReqAudit(
      req,
      clientId,
      'PAGO_FACTURA_APROBADO',
      'Facturación',
      `Pago de la Factura #${inv.invoice_number} por $${parseFloat(inv.total_amount).toLocaleString('es-CO')} aprobado por ${userName}.`,
      {
        invoice_id: inv.id,
        invoice_number: inv.invoice_number,
        total_amount: inv.total_amount,
        collected_amount: result.collectedAmount,
        accounting_entry_id: result.accountingEntryId,
      }
    );

    if (inv.customer_phone) {
      const confirmText =
        `✅ **¡Pago Verificado con Éxito!**\n\n` +
        `Hola **${inv.customer_name}**, hemos verificado la recepción de tu pago para la **Factura #${inv.invoice_number}** por un monto de **$${parseFloat(inv.total_amount).toLocaleString('es-CO')}**.\n\n` +
        `¡Muchas gracias por tu compra! Estamos a tu entero servicio.`;
      MetaWhatsAppService.dispatchTenantMessage(clientId, inv.customer_phone, { text: confirmText }).catch((err: unknown) => {
        console.error('[WhatsApp Payment Approved] Error enviando confirmación:', err instanceof Error ? err.message : String(err));
      });
    }

    res.json({ success: true, message: 'Factura pagada exitosamente.', accountingEntryId: result.accountingEntryId });
  } catch (err: unknown) {
    if (err instanceof ServiceHttpError) {
      return res.status(err.statusCode).json({ success: false, error: err.message });
    }
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// Obtener historial de facturas emitidas por un empleado específico (con filtro mensual America/Bogota y cruce de meta)
app.get('/api/clients/:clientId/employees/:employeeId/invoices', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, employeeId } = req.params;
    const rawMonthYear = typeof req.query.month_year === 'string' ? req.query.month_year.trim() : '';
    const isAllMonths = rawMonthYear.toLowerCase() === 'all';
    const monthYear = /^\d{4}-\d{2}$/.test(rawMonthYear) ? rawMonthYear : '';
    const isUuid = (str: any) => typeof str === 'string' && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(str);

    // Seguridad: un empleado solo puede consultar sus propias ventas
    const authUser = (req as any).user;
    if (authUser?.role === 'employee' && String(authUser.id) !== String(employeeId)) {
      return res.status(403).json({ success: false, error: 'Solo puedes consultar tus propias ventas.' });
    }

    if (!isUuid(employeeId)) {
      return res.json({
        success: true,
        month_year: monthYear || 'all',
        available_months: [],
        invoices: [],
        summary: {
          total_count: 0,
          total_sales_amount: 0,
          total_billed: 0,
          total_collected: 0,
          total_pending: 0,
          target_amount: 0,
          achievement_pct: 0,
          commissions_earned: 0,
        }
      });
    }

    const empRes = await pool.query(
      `SELECT id, name, last_name FROM employees WHERE id = $1 AND client_id = $2 LIMIT 1`,
      [employeeId, clientId]
    );
    const empRow = empRes.rows[0];
    const empFullName = empRow ? `${empRow.name || ''} ${empRow.last_name || ''}`.trim() : '';

    const localCreatedExpr = `((i.created_at AT TIME ZONE COALESCE(NULLIF(current_setting('TIMEZONE', true), ''), 'UTC')) AT TIME ZONE COALESCE(c.timezone, 'America/Bogota'))`;
    const sellerMatchSql = empFullName
      ? `(i.seller_employee_id = $2 OR i.employee_id = $2 OR i.created_by_user_id = $2 OR (i.seller_employee_id IS NULL AND LOWER(REGEXP_REPLACE(TRIM(COALESCE(i.seller_name, '')), '\\s+', ' ', 'g')) = LOWER(REGEXP_REPLACE(TRIM($3), '\\s+', ' ', 'g'))))`
      : `(i.seller_employee_id = $2 OR i.employee_id = $2 OR i.created_by_user_id = $2)`;

    const baseParams: any[] = empFullName ? [clientId, employeeId, empFullName] : [clientId, employeeId];
    let monthFilterSql = '';
    if (monthYear && !isAllMonths) {
      baseParams.push(monthYear);
      monthFilterSql = ` AND TO_CHAR(${localCreatedExpr}, 'YYYY-MM') = $${baseParams.length}`;
    }

    const result = await pool.query(
      `SELECT i.id, i.invoice_number, i.customer_name, i.customer_phone, i.total_amount, i.status, i.payment_method, i.created_at,
              COALESCE(i.seller_name, 'Sin asignar') as seller_name,
              (CASE
                WHEN i.status IN ('annulled', 'anulada', 'cancelled') THEN 0
                WHEN i.status = 'paid' AND NOT EXISTS (
                  SELECT 1 FROM invoice_installments ii0
                  WHERE ii0.invoice_id = i.id AND ii0.status NOT IN ('cancelled', 'annulled', 'anulada')
                ) THEN GREATEST(0, COALESCE(i.total_amount, 0) - COALESCE(i.credit_note_total, 0))
                ELSE COALESCE((
                  SELECT SUM(ii.paid_amount)::numeric
                  FROM invoice_installments ii
                  WHERE ii.invoice_id = i.id AND ii.status NOT IN ('cancelled', 'annulled', 'anulada')
                ), 0)
              END) as total_paid,
              (CASE
                WHEN i.status IN ('annulled', 'anulada', 'cancelled') THEN 0
                WHEN i.status = 'paid' THEN 0
                ELSE COALESCE((
                  SELECT SUM(GREATEST(0, ii.amount - ii.paid_amount))::numeric
                  FROM invoice_installments ii
                  WHERE ii.invoice_id = i.id AND ii.status NOT IN ('paid', 'cancelled', 'annulled', 'anulada')
                ), GREATEST(0, COALESCE(i.total_amount, 0) - COALESCE(i.credit_note_total, 0)))
              END) as balance_due
       FROM invoices i
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.client_id = $1
         AND ${sellerMatchSql}
         AND (i.status IS NULL OR i.status NOT IN ('cancelled', 'annulled', 'anulada'))
         AND COALESCE(i.document_type, 'FV') = 'FV'
         AND i.invoice_number NOT LIKE 'DS-%'
         ${monthFilterSql}
       ORDER BY i.created_at DESC`,
      baseParams
    );

    const totalBilled = Math.round(
      result.rows.reduce((sum, inv) => sum + parseFloat(inv.total_amount || '0'), 0) * 100
    ) / 100;
    const totalCollected = Math.round(
      result.rows.reduce((sum, inv) => sum + parseFloat(inv.total_paid || '0'), 0) * 100
    ) / 100;
    const totalPending = Math.round(
      result.rows.reduce((sum, inv) => sum + parseFloat(inv.balance_due || '0'), 0) * 100
    ) / 100;
    const count = result.rows.length;

    const currentBogotaMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' })
      .format(new Date())
      .slice(0, 7);
    const effectiveMonthForTarget = monthYear || currentBogotaMonth;

    // Meses disponibles con ventas del empleado + mes actual
    const availParams: any[] = empFullName
      ? [clientId, employeeId, empFullName, currentBogotaMonth]
      : [clientId, employeeId, currentBogotaMonth];
    const currentIdx = availParams.length;
    const monthsRes = await pool.query(
      `SELECT DISTINCT month_year FROM (
         SELECT TO_CHAR(${localCreatedExpr}, 'YYYY-MM') AS month_year
         FROM invoices i
         LEFT JOIN clients c ON c.id = i.client_id
         WHERE i.client_id = $1
           AND ${sellerMatchSql}
           AND (i.status IS NULL OR i.status NOT IN ('cancelled', 'annulled', 'anulada'))
           AND i.created_at IS NOT NULL
         UNION
         SELECT $${currentIdx}::text AS month_year
       ) m
       WHERE month_year IS NOT NULL
       ORDER BY month_year DESC`,
      availParams
    );

    let targetAmount = 0;
    let commissionsEarned = 0;
    if (!isAllMonths) {
      const [targetRes, commRes] = await Promise.all([
        pool.query(
          `SELECT target_amount FROM employee_targets WHERE client_id = $1 AND employee_id = $2 AND month_year = $3 LIMIT 1`,
          [clientId, employeeId, effectiveMonthForTarget]
        ).catch(() => ({ rows: [] as any[] })),
        pool.query(
          `SELECT COALESCE(SUM(commission_amount), 0) AS total_comm FROM employee_commissions WHERE client_id = $1 AND employee_id = $2 AND month_year = $3`,
          [clientId, employeeId, effectiveMonthForTarget]
        ).catch(() => ({ rows: [] as any[] })),
      ]);
      targetAmount = targetRes.rows[0] ? parseFloat(targetRes.rows[0].target_amount || '0') : 0;
      commissionsEarned = parseFloat(commRes.rows[0]?.total_comm || '0');
    }
    const achievementPct = targetAmount > 0 ? Math.min(999, Math.round((totalBilled / targetAmount) * 100)) : 0;

    res.json({
      success: true,
      month_year: monthYear || (isAllMonths ? 'all' : 'all'),
      available_months: monthsRes.rows.map((r: any) => r.month_year),
      invoices: result.rows,
      summary: {
        total_count: count,
        total_sales_amount: totalBilled,
        total_billed: totalBilled,
        total_collected: totalCollected,
        total_pending: totalPending,
        target_amount: targetAmount,
        achievement_pct: achievementPct,
        commissions_earned: commissionsEarned,
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint de Estado del Plan y Cupos de Facturación Electrónica (Feature Gating)
app.get('/api/clients/:clientId/plan-status', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const authReq = req as AuthenticatedRequest;
    const clientId = String(req.params.clientId);
    const viewerOpts = { isSuperAdminViewer: isSuperAdminUser(authReq.user) };
    const [permCheck, effectivePlan] = await Promise.all([
      checkElectronicInvoicePermission(clientId, viewerOpts),
      getEffectiveTenantPlan(clientId, viewerOpts),
    ]);

    res.json({
      success: true,
      planTier: effectivePlan.planTier,
      planName: effectivePlan.planName,
      actualPlanTier: effectivePlan.actualPlanTier,
      actualPlanName: effectivePlan.actualPlanName,
      subscriptionStatus: effectivePlan.status,
      actualStatus: effectivePlan.actualStatus,
      isBillingExempt: effectivePlan.isBillingExempt,
      billingExemptReason: effectivePlan.billingExemptReason,
      viewerSuperadminBypass: effectivePlan.viewerSuperadminBypass,
      isUnlimited: effectivePlan.isUnlimited,
      fiscalMode: effectivePlan.fiscalMode,
      limit: effectivePlan.dianAnnualDocsLimit,
      used: effectivePlan.dianAnnualDocsUsed,
      payrollDocsLimit: effectivePlan.payrollDocsLimit,
      payrollDocsUsed: effectivePlan.payrollDocsUsed,
      allowed: permCheck.allowed,
      sandboxOnly: Boolean(permCheck.sandboxOnly),
      planUpgradeRequired: Boolean(permCheck.planUpgradeRequired),
      reason: permCheck.reason,
      limits: effectivePlan.limits,
      features: effectivePlan.features,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Obtener configuración del proveedor de facturación electrónica (Factus, Alegra, Siigo)
app.get('/api/clients/:clientId/electronic-invoicing/config', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const result = await getElectronicInvoicingConfigForClient(String(req.params.clientId));
    if (!result.success) return res.status(result.statusCode || 400).json(result);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Guardar configuración del proveedor de facturación electrónica (con cifrado AES-256)
app.post('/api/clients/:clientId/electronic-invoicing/config', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const clientId = String(req.params.clientId);
    const result = await saveElectronicInvoicingConfigForClient(clientId, req.body);
    if (!result.success) return res.status(result.statusCode || 400).json(result);

    await logReqAudit(
      req,
      clientId,
      'CONFIGURAR_PROVEEDOR_FACTURACION',
      'Facturación',
      `Configuración de proveedor de facturación electrónica actualizada a '${String(result.feProvider).toUpperCase()}'.`,
      { provider: result.feProvider, fiscalMode: result.fiscalMode, autoSendOnSale: Boolean(result.feSettings?.autoSendOnSale) }
    );

    res.json({
      success: true,
      message: `Proveedor de facturación electrónica configurado como '${String(result.feProvider).toUpperCase()}'.`,
      fiscalMode: result.fiscalMode,
      feSettings: result.feSettings,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Obtener catálogos de solo lectura desde Alegra (plantillas de numeración, cuentas bancarias, impuestos, empresa)
app.get('/api/clients/:clientId/electronic-invoicing/alegra-resources', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const result = await getAlegraResourcesForClient(String(req.params.clientId));
    if (!result.success) return res.status(result.statusCode).json(result);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Probar conexión con el proveedor de facturación electrónica seleccionado
// Endpoint OCR IA: Procesar imágenes de facturas por lote usando Gemini Vision
app.post('/api/clients/:clientId/invoices/ocr-scan-batch', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { images } = req.body; // Array de strings base64

    if (!images || !Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ success: false, error: 'No se enviaron imágenes para procesar.' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ success: false, error: 'Clave API de Gemini no configurada en el servidor.' });
    }

    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });

    const parsedInvoices: any[] = [];

    for (let index = 0; index < images.length; index++) {
      const rawImage = images[index];
      if (!rawImage || typeof rawImage !== 'string') continue;

      try {
        let mimeType = 'image/jpeg';
        let base64Data = rawImage;

        if (rawImage.startsWith('data:')) {
          const parts = rawImage.split(';base64,');
          mimeType = parts[0].replace('data:', '') || 'image/jpeg';
          base64Data = parts[1] || '';
        }

        const prompt = `Eres un experto contador y optómetra procesando facturas físicas u órdenes de laboratorio de una óptica/tienda.
Analiza la imagen adjunta de una factura física y extrae los datos en un objeto JSON estructurado estrictamente con las siguientes propiedades:
{
  "invoice_number": "FV-1501",
  "issue_date": "YYYY-MM-DD",
  "customer_name": "Nombre completo del cliente",
  "customer_document_type": "CC",
  "customer_document_number": "12345678",
  "customer_phone": "3000000000",
  "customer_email": "",
  "customer_address": "",
  "items": [
    {
      "productName": "Nombre del producto/servicio/montura/lente",
      "quantity": 1,
      "price": 150000,
      "total": 150000
    }
  ],
  "total_amount": 150000,
  "prescription": {
    "has_prescription": true,
    "od_sphere": "-1.50",
    "od_cylinder": "-0.50",
    "od_axis": "90",
    "os_sphere": "-1.75",
    "os_cylinder": "-0.75",
    "os_axis": "85",
    "add": "+1.50",
    "dp": "62",
    "notes": "Lentes multifocales"
  },
  "confidence_score": 0.95
}
Si algún dato no es legible o no está presente en la factura, usa valores vacíos "" o 0. Si no hay prescripción óptica, has_prescription debe ser false. Devuelve estrictamente el objeto JSON.`;

        const imagePart = {
          inlineData: {
            data: base64Data,
            mimeType: mimeType
          }
        };

        const result: any = await ai.models.generateContent({
          model: GEMINI_LITE_PRIMARY,
          contents: [
            {
              parts: [
                { text: prompt },
                imagePart
              ]
            }
          ]
        });
        const textResult = (result.text || "").trim();
        const jsonParsed = JSON.parse(textResult);

        parsedInvoices.push({
          id: `scan-${Date.now()}-${index}`,
          invoice_number: jsonParsed.invoice_number || `FV-${1000 + index}`,
          issue_date: jsonParsed.issue_date || new Date().toISOString().split('T')[0],
          customer_name: jsonParsed.customer_name || 'Cliente General',
          customer_document_type: jsonParsed.customer_document_type || 'CC',
          customer_document_number: jsonParsed.customer_document_number || '',
          customer_phone: jsonParsed.customer_phone || '',
          customer_email: jsonParsed.customer_email || '',
          customer_address: jsonParsed.customer_address || '',
          items: Array.isArray(jsonParsed.items) && jsonParsed.items.length > 0 ? jsonParsed.items : [{ productName: 'Producto General', quantity: 1, price: jsonParsed.total_amount || 0, total: jsonParsed.total_amount || 0 }],
          total_amount: jsonParsed.total_amount || 0,
          prescription: jsonParsed.prescription || { has_prescription: false },
          confidence_score: jsonParsed.confidence_score || 0.9,
          status: 'verified',
          image_preview: rawImage
        });
      } catch (ocrErr: any) {
        console.error(`[OCR Batch Scan] Error en imagen #${index}:`, ocrErr);
        parsedInvoices.push({
          id: `scan-${Date.now()}-${index}`,
          invoice_number: `FV-${1000 + index}`,
          issue_date: new Date().toISOString().split('T')[0],
          customer_name: 'Cliente General',
          customer_document_type: 'CC',
          customer_document_number: '',
          customer_phone: '',
          customer_email: '',
          customer_address: '',
          items: [{ productName: 'Venta Factura Antigua', quantity: 1, price: 0, total: 0 }],
          total_amount: 0,
          prescription: { has_prescription: false },
          confidence_score: 0.5,
          status: 'needs_review',
          image_preview: rawImage,
          ocr_error: ocrErr.message
        });
      }
    }

    res.json({ success: true, invoices: parsedInvoices });
  } catch (err: any) {
    console.error("[OCR Scan Batch] Main Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint Confirmar Lote de Facturas Históricas y Fórmulas
app.post('/api/clients/:clientId/invoices/batch-confirm', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  const dbClient = await pool.connect();
  try {
    await dbClient.query('BEGIN');
    const { clientId } = req.params;
    const reqUser = (req as any).user;
    const createdByUserId = reqUser?.id || null;
    const createdByUserName = reqUser?.name || reqUser?.username || 'Sistema OCR IA';

    const { invoices } = req.body;
    if (!invoices || !Array.isArray(invoices) || invoices.length === 0) {
      await dbClient.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'No hay facturas para confirmar.' });
    }

    const createdInvoices: any[] = [];

    for (const inv of invoices) {
      const invNum = inv.invoice_number || `FV-${Date.now().toString().slice(-4)}`;
      const issueDate = inv.issue_date ? new Date(inv.issue_date) : new Date();
      const custName = String(inv.customer_name || 'Cliente General').trim();
      const custDoc = String(inv.customer_document_number || '').trim();
      const custPhone = String(inv.customer_phone || '').trim();
      const custEmail = String(inv.customer_email || '').trim();
      const custAddress = String(inv.customer_address || '').trim();
      const totalAmt = parseFloat(inv.total_amount) || 0;

      // 1. Resolver / Crear Cliente en CRM
      let resolvedCustId: string | null = null;
      if (custDoc) {
        const crmCheck = await dbClient.query(
          `SELECT id FROM crm_customers WHERE client_id = $1 AND document_number = $2 LIMIT 1`,
          [clientId, custDoc]
        );
        if (crmCheck.rows.length > 0) {
          resolvedCustId = crmCheck.rows[0].id;
        }
      }

      if (!resolvedCustId && custName && custName !== 'Cliente General') {
        const nameParts = custName.split(/\s+/);
        const firstName = nameParts[0] || 'Cliente';
        const lastName = nameParts.slice(1).join(' ') || '';

        const newCust = await dbClient.query(`
          INSERT INTO crm_customers (client_id, name, last_name, document_type, document_number, phone, email, address)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          RETURNING id
        `, [
          clientId,
          firstName,
          lastName,
          inv.customer_document_type || 'CC',
          custDoc || null,
          custPhone || null,
          custEmail || null,
          custAddress || null
        ]);
        resolvedCustId = newCust.rows[0]?.id || null;
      }

      if (resolvedCustId) {
        await dbClient.query(`
          UPDATE crm_customers 
          SET last_interaction_at = GREATEST(COALESCE(last_interaction_at, '1970-01-01'::timestamp), $1::timestamp)
          WHERE client_id = $2 AND id = $3
        `, [issueDate, clientId, resolvedCustId]);
      }

      // 2. Si incluye Prescripción / Fórmula Óptica, guardarla en CRM y formulas
      if (inv.prescription && inv.prescription.has_prescription && resolvedCustId) {
        const rx = inv.prescription;
        const rxSummary = `OD: ${rx.od_sphere || '0.00'} ${rx.od_cylinder || ''}x${rx.od_axis || ''} | OI: ${rx.os_sphere || '0.00'} ${rx.os_cylinder || ''}x${rx.os_axis || ''} | ADD: ${rx.add || ''} | DP: ${rx.dp || ''}`;

        // Guardar en crm_customers
        await dbClient.query(
          `UPDATE crm_customers SET lens_prescription = $1 WHERE client_id = $2 AND id = $3`,
          [rxSummary, clientId, resolvedCustId]
        );

        // Guardar en tabla formulas
        try {
          await dbClient.query(`
            INSERT INTO formulas (
              client_id, customer_id, 
              od_sphere, od_cylinder, od_axis, od_addition, 
              oi_sphere, oi_cylinder, oi_axis, oi_addition, 
              dp_distance, notes
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
          `, [
            clientId,
            resolvedCustId,
            rx.od_sphere || null,
            rx.od_cylinder || null,
            rx.od_axis || null,
            rx.add || null,
            rx.os_sphere || null,
            rx.os_cylinder || null,
            rx.os_axis || null,
            rx.add || null,
            rx.dp || null,
            rx.notes || 'Importado por Escáner IA de Factura Antigua'
          ]);
        } catch (fErr) {
          console.warn('[Batch Confirm] Advertencia al insertar en tabla formulas:', fErr);
        }
      }

      // 3. Crear Factura (Marcada con is_historical para NO descontar inventario)
      const invRes = await dbClient.query(`
        INSERT INTO invoices (
          client_id, customer_id, crm_customer_id, invoice_number, customer_name, customer_phone,
          customer_document_type, customer_document_number, customer_email, customer_address,
          total_amount, status, due_date, payment_method, seller_name, created_by_user_name, created_at
        )
        VALUES ($1, $2, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'paid', $11, 'efectivo', $12, $12, $11)
        RETURNING id, invoice_number
      `, [
        clientId,
        resolvedCustId,
        invNum,
        custName,
        custPhone,
        inv.customer_document_type || 'CC',
        custDoc,
        custEmail,
        custAddress,
        totalAmt,
        issueDate,
        createdByUserName
      ]);

      const newInv = invRes.rows[0];

      // 4. Insertar ítems
      const rawItems = Array.isArray(inv.items) && inv.items.length > 0 ? inv.items : [{ productName: 'Venta Factura Antigua', quantity: 1, price: totalAmt, total: totalAmt }];
      for (const item of rawItems) {
        await dbClient.query(`
          INSERT INTO invoice_items (invoice_id, product_name, quantity, price, product_type)
          VALUES ($1, $2, $3, $4, 'inventory')
        `, [
          newInv.id,
          item.productName || item.name || 'Venta Factura Antigua',
          item.quantity || 1,
          item.price || item.total || 0
        ]);
      }

      createdInvoices.push({ id: newInv.id, invoice_number: newInv.invoice_number, customer: custName });
    }

    await dbClient.query('COMMIT');

    // Contabilizar facturas históricas cuyo período no esté bloqueado (recordInvoiceAccountingEntry omite períodos cerrados)
    for (const cInv of createdInvoices) {
      await recordInvoiceAccountingEntry(String(cInv.id), String(clientId), createdByUserName).catch((accErr: unknown) => {
        console.warn(`[Batch Confirm Accounting ${cInv.invoice_number}]:`, accErr instanceof Error ? accErr.message : String(accErr));
      });
    }

    console.log(`[Batch Confirm] ✅ ${createdInvoices.length} facturas históricas registradas exitosamente.`);
    res.json({ success: true, count: createdInvoices.length, invoices: createdInvoices });
  } catch (err: any) {
    await dbClient.query('ROLLBACK');
    console.error("[Batch Confirm] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  } finally {
    dbClient.release();
  }
});

app.post('/api/clients/:clientId/electronic-invoicing/test-connection', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { provider, credentials } = req.body;
    const result = await testElectronicInvoicingConnection(String(req.params.clientId), String(provider || 'factus'), credentials);
    if (!result.success && (result as any).statusCode) {
      return res.status((result as any).statusCode).json(result);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Generar Factura Electrónica DIAN (CUFE + QR) y despachar a cliente
app.post('/api/clients/:clientId/invoices/:invoiceId/electronic', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    const user = (req as any).user;
    const userName = user?.name || user?.username || user?.email || 'Operador ERP';

    const result = await processElectronicInvoice(
      clientId as string,
      invoiceId as string,
      user?.id,
      userName
    );

    if (!result.success) {
      return res.status(result.planUpgradeRequired ? 403 : 400).json({
        success: false,
        error: result.error,
        planUpgradeRequired: result.planUpgradeRequired
      });
    }

    // Consultar datos del cliente para despachar notificación instantánea por WhatsApp / Email
    const invRes = await pool.query(
      `SELECT i.*, c.name as business_name FROM invoices i JOIN clients c ON i.client_id = c.id WHERE i.client_id = $1 AND i.id = $2`,
      [clientId, invoiceId]
    );

    let whatsappSent = false;
    let emailSent = false;

    if (invRes.rows.length > 0) {
      const inv = invRes.rows[0];
      const host = req.get('host') || 'localhost:3000';
      const protocol = req.protocol || 'http';
      const pdfUrl = `${protocol}://${host}/api/clients/${clientId}/invoices/${invoiceId}/pos-print`;

      // 1. Despacho por WhatsApp únicamente cuando la DIAN aprobó el CUFE real ('accepted')
      if (inv.customer_phone && result.electronicStatus === 'accepted' && result.cufe) {
        const formattedAmount = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(parseFloat(inv.total_amount || 0));
        
        const messageText = 
          `⚡ **FACTURA ELECTRÓNICA DIAN EMITIDA**\n\n` +
          `Hola **${inv.customer_name}**, tu establecimiento **${inv.business_name}** ha generado exitosamente tu Factura Electrónica **#${inv.invoice_number}**.\n\n` +
          `💰 **Monto Total:** ${formattedAmount}\n` +
          `🔑 **CUFE DIAN:** \`${result.cufe}\` \n` +
          `🔍 **Verificación Fiscal DIAN:** ${result.qrCodeUrl}\n\n` +
          `📄 **Descargar Representación Gráfica PDF / Tiquete:**\n${pdfUrl}\n` +
          (result.externalXmlUrl ? `📑 **Descargar Archivo XML DIAN:**\n${result.externalXmlUrl}\n` : '') +
          `\n¡Gracias por tu compra!`;

        MetaWhatsAppService.dispatchTenantMessage(String(clientId), inv.customer_phone, { text: messageText })
          .then((r) => console.log(`[Electronic Invoice Dispatch] WhatsApp enviado (ok=${r.success}${r.error ? ', err=' + r.error : ''}) a ${inv.customer_phone}`))
          .catch((err) => console.error(`[Electronic Invoice Dispatch] Error al enviar WhatsApp:`, err));

        whatsappSent = true;
      }

      // 2. Notificación Real por Correo Electrónico (incluye enlaces PDF y XML DIAN)
      if (inv.customer_email && (result.electronicStatus === 'accepted' || result.electronicStatus === 'sandbox')) {
        try {
          const emailRes = await dispatchAndLogInvoiceEmail({
            clientId: String(clientId),
            invoiceId: String(invoiceId),
            invoice: {
              ...inv,
              cufe: result.cufe || inv.cufe,
              external_pdf_url: result.externalPdfUrl || inv.external_pdf_url,
              external_xml_url: result.externalXmlUrl || inv.external_xml_url,
            },
            recipientEmail: String(inv.customer_email).trim(),
          });
          emailSent = emailRes.success;
        } catch (emailErr) {
          console.error('[Electronic Invoice Dispatch] Error enviando correo real DIAN:', emailErr);
          emailSent = false;
        }
      }
    }

    await logReqAudit(
      req,
      clientId as string,
      'EMITIR_FACTURA_ELECTRONICA',
      'Facturación',
      `Factura Electrónica procesada (${result.electronicStatus || 'accepted'}). CUFE: ${result.cufe || 'N/A'}`,
      { invoiceId, cufe: result.cufe, qrCodeUrl: result.qrCodeUrl, electronicStatus: result.electronicStatus, providerUsed: result.providerUsed, whatsappSent, emailSent }
    );

    res.json({
      success: true,
      message: result.electronicStatus === 'accepted'
        ? 'Factura Electrónica generada con éxito y despachada a canales del cliente.'
        : 'Factura enviada al proveedor correctamente.',
      cufe: result.cufe,
      qrCodeUrl: result.qrCodeUrl,
      electronicStatus: result.electronicStatus,
      externalInvoiceId: result.externalInvoiceId,
      externalPdfUrl: result.externalPdfUrl,
      externalXmlUrl: result.externalXmlUrl,
      providerUsed: result.providerUsed,
      whatsappSent,
      emailSent
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Imprimir Representación Gráfica Tiquete POS 80mm
app.get('/api/clients/:clientId/invoices/:invoiceId/pos-print', async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    const printData = await getInvoicePrintData(clientId as string, invoiceId as string);

    if (!printData) {
      return res.status(404).send('<h2>Factura no encontrada.</h2>');
    }

    const html = generatePOSThermalTicketHTML(printData);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err: any) {
    res.status(500).send(`<h2>Error generando tiquete POS: ${err.message}</h2>`);
  }
});

// Endpoint de Trazabilidad: Obtener Bitácora de Auditoría del Sistema
app.get('/api/clients/:clientId/audit-logs', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { module, userId, entity_type, entity_id, action, search, limit = '50', offset = '0' } = req.query;

    let clientOwnerName = 'Administrador de Sede';
    try {
      const cliMetaRes = await pool.query(`SELECT name, contact_name FROM clients WHERE id = $1`, [clientId]);
      if (cliMetaRes.rows.length > 0) {
        clientOwnerName = cliMetaRes.rows[0].contact_name || cliMetaRes.rows[0].name || 'Administrador de Sede';
      }
      await pool.query(
        `UPDATE system_audit_logs SET user_name = $1 WHERE client_id = $2 AND (user_name = 'Administrador ERP' OR user_name IS NULL)`,
        [clientOwnerName, clientId]
      );
    } catch (e) {}

    let query = `
      SELECT id, client_id, user_id, user_name, user_email, user_role, action, module, entity_type, entity_id, description, details, ip_address, user_agent, created_at
      FROM system_audit_logs
      WHERE client_id = $1
    `;
    const params: any[] = [clientId];
    let paramIndex = 2;

    if (module && typeof module === 'string' && module.trim().length > 0) {
      query += ` AND module = $${paramIndex}`;
      params.push(module);
      paramIndex++;
    }

    if (entity_type && typeof entity_type === 'string' && entity_type.trim().length > 0) {
      query += ` AND entity_type = $${paramIndex}`;
      params.push(entity_type);
      paramIndex++;
    }

    if (entity_id && typeof entity_id === 'string' && entity_id.trim().length > 0) {
      query += ` AND (entity_id = $${paramIndex} OR details->>'productId' = $${paramIndex} OR details->>'entityId' = $${paramIndex} OR details->>'invoiceId' = $${paramIndex})`;
      params.push(entity_id);
      paramIndex++;
    }

    if (action && typeof action === 'string' && action.trim().length > 0) {
      query += ` AND action = $${paramIndex}`;
      params.push(action);
      paramIndex++;
    }

    if (userId && typeof userId === 'string' && userId.trim().length > 0) {
      query += ` AND user_id = $${paramIndex}`;
      params.push(userId);
      paramIndex++;
    }

    if (search && typeof search === 'string' && search.trim().length > 0) {
      query += ` AND (user_name ILIKE $${paramIndex} OR description ILIKE $${paramIndex} OR action ILIKE $${paramIndex})`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(parseInt(limit as string, 10) || 50, parseInt(offset as string, 10) || 0);

    const result = await pool.query(query, params);

    // Si se consulta un historial de factura específica y no hay registros aún en system_audit_logs, generamos la bitácora automáticamente desde la factura
    if (result.rows.length === 0 && entity_type === 'invoice' && entity_id && typeof entity_id === 'string') {
      try {
        const invCheck = await pool.query(
          `SELECT i.*, c.name as cust_name, c.last_name as cust_last_name 
           FROM invoices i 
           LEFT JOIN crm_customers c ON (i.crm_customer_id = c.id OR i.customer_id = c.id)
           WHERE i.client_id = $1 AND (i.id::text = $2 OR i.invoice_number = $2)`,
          [clientId, entity_id]
        );

        if (invCheck.rows.length > 0) {
          const inv = invCheck.rows[0];
          const cName = `${inv.cust_name || inv.customer_name || 'Cliente'} ${inv.cust_last_name || inv.customer_last_name || ''}`.trim();
          const createdUser = inv.created_by_user_name || inv.seller_name || clientOwnerName;
          const totVal = parseFloat(inv.total_amount || inv.total || 0);

          // 1. Log de emisión de factura
          await pool.query(`
            INSERT INTO system_audit_logs (client_id, user_id, user_name, user_role, action, module, entity_type, entity_id, description, details, created_at)
            VALUES ($1, $2, $3, 'admin', 'EMISION_FACTURA', 'Facturación', 'invoice', $4, $5, $6, $7)
          `, [
            clientId,
            inv.created_by_user_id || null,
            createdUser,
            inv.id,
            `Emisión inicial de Factura #${inv.invoice_number} por valor de $${totVal.toLocaleString('es-CO')} COP para el cliente ${cName}.`,
            JSON.stringify({ invoice_number: inv.invoice_number, total: totVal, customer_name: cName, payment_method: inv.payment_method }),
            inv.created_at || inv.issue_date || new Date()
          ]);

          // 2. Log de pagos si los hay
          const pRes = await pool.query(
            `SELECT * FROM invoice_payments WHERE client_id = $1 AND invoice_id = $2 ORDER BY created_at ASC`,
            [clientId, inv.id]
          );
          for (const p of pRes.rows) {
            await pool.query(`
              INSERT INTO system_audit_logs (client_id, user_id, user_name, user_role, action, module, entity_type, entity_id, description, details, created_at)
              VALUES ($1, $2, $3, 'admin', 'PAGO_REGISTRADO', 'Facturación', 'invoice', $4, $5, $6, $7)
            `, [
              clientId,
              p.created_by || null,
              p.created_by_name || 'Cajero',
              inv.id,
              `Abono/Pago registrado de $${Number(p.amount || 0).toLocaleString('es-CO')} COP mediante ${p.payment_method || 'efectivo'}.`,
              JSON.stringify({ amount: p.amount, payment_method: p.payment_method }),
              p.created_at || p.payment_date || new Date()
            ]);
          }

          // 3. Log de lab job si lo hay
          const ljRes = await pool.query(
            `SELECT lj.*, s.name as supplier_name FROM lab_jobs lj LEFT JOIN suppliers s ON lj.supplier_id = s.id WHERE lj.client_id = $1 AND lj.invoice_id = $2`,
            [clientId, inv.id]
          );
          for (const lj of ljRes.rows) {
            await pool.query(`
              INSERT INTO system_audit_logs (client_id, user_id, user_name, user_role, action, module, entity_type, entity_id, description, details, created_at)
              VALUES ($1, NULL, 'Taller Óptico', 'admin', 'TRABAJO_LABORATORIO', 'Taller', 'invoice', $2, $3, $4, $5)
            `, [
              clientId,
              inv.id,
              `Trabajo de laboratorio en estado '${lj.status.toUpperCase()}'${lj.supplier_name ? ` asignado a ${lj.supplier_name}` : ''}.`,
              JSON.stringify({ status: lj.status, supplier: lj.supplier_name, job_value: lj.job_value }),
              lj.updated_at || lj.created_at || new Date()
            ]);
          }

          // Reconsultar los logs recién sembrados
          const reFetch = await pool.query(query, params);
          return res.json({
            success: true,
            logs: reFetch.rows,
            total: reFetch.rows.length
          });
        }
      } catch (genErr) {
        console.error('[Audit API ⚠️] Error al sintetizar historial para factura:', genErr);
      }
    }

    // Si se consulta un historial de producto específico y no hay registros aún en system_audit_logs, generamos la bitácora automáticamente
    if (result.rows.length === 0 && entity_type === 'product' && entity_id && typeof entity_id === 'string') {
      try {
        const prodCheck = await pool.query(
          `SELECT p.*, pc.name as category_name
           FROM products p
           LEFT JOIN product_categories pc ON p.category_id = pc.id
           WHERE p.client_id = $1 AND (p.id::text = $2 OR p.sku = $2)`,
          [clientId, entity_id]
        );

        if (prodCheck.rows.length > 0) {
          const prod = prodCheck.rows[0];
          const prodPrice = parseFloat(prod.price || 0);

          // 1. Log de creación inicial
          await pool.query(`
            INSERT INTO system_audit_logs (client_id, user_id, user_name, user_role, action, module, entity_type, entity_id, description, details, created_at)
            VALUES ($1, NULL, $2, 'admin', 'CREACION_PRODUCTO', 'Inventario', 'product', $3, $4, $5, $6)
          `, [
            clientId,
            clientOwnerName,
            prod.id,
            `Registro inicial de producto '${prod.name}' (SKU: ${prod.sku || 'Sin SKU'}) con stock de ${prod.stock} Uds a $${prodPrice.toLocaleString('es-CO')} COP.`,
            JSON.stringify({ name: prod.name, sku: prod.sku, price: prodPrice, stock: prod.stock, brand: prod.brand, material: prod.material, style: prod.style, category: prod.category_name }),
            prod.created_at || new Date()
          ]);

          // 2. Buscar ventas/salidas de este producto en facturas
          const salesRes = await pool.query(`
            SELECT ii.quantity, ii.price as sale_price, i.invoice_number, i.created_at as sale_date, i.created_by_user_name, i.seller_name, i.customer_name
            FROM invoice_items ii
            JOIN invoices i ON ii.invoice_id = i.id
            WHERE i.client_id = $1 AND (ii.product_id = $2 OR ii.product_id::text = $2)
            ORDER BY i.created_at DESC
          `, [clientId, prod.id]);

          for (const s of salesRes.rows) {
            const seller = s.created_by_user_name || s.seller_name || 'Vendedor';
            await pool.query(`
              INSERT INTO system_audit_logs (client_id, user_id, user_name, user_role, action, module, entity_type, entity_id, description, details, created_at)
              VALUES ($1, NULL, $2, 'vendedor', 'VENTA_PRODUCTO', 'Inventario', 'product', $3, $4, $5, $6)
            `, [
              clientId,
              seller,
              prod.id,
              `Venta/Salida de ${s.quantity} Uds en Factura #${s.invoice_number} a $${Number(s.sale_price).toLocaleString('es-CO')} COP para el cliente ${s.customer_name || 'Cliente'}.`,
              JSON.stringify({ invoice_number: s.invoice_number, quantity: s.quantity, sale_price: s.sale_price }),
              s.sale_date || new Date()
            ]);
          }

          const reFetch = await pool.query(query, params);
          return res.json({
            success: true,
            logs: reFetch.rows,
            total: reFetch.rows.length
          });
        }
      } catch (genErr) {
        console.error('[Audit API ⚠️] Error al sintetizar historial para producto:', genErr);
      }
    }

    // Contar total de registros para paginación
    const countRes = await pool.query(`SELECT COUNT(*) FROM system_audit_logs WHERE client_id = $1`, [clientId]);
    let totalCount = parseInt(countRes.rows[0].count, 10);

    // Si no existen eventos aún para este negocio, sembrar registros iniciales de auditoría del sistema
    if (totalCount === 0) {
      await pool.query(`
        INSERT INTO system_audit_logs (client_id, user_name, user_role, action, module, description, created_at)
        VALUES
          ($1, 'Sistema ERP', 'admin', 'Inicialización de Bitácora', 'Seguridad', 'Bitácora unificada de trazabilidad y auditoría activada con éxito.', NOW() - INTERVAL '1 hour'),
          ($1, 'Agente IA Asistente', 'IA Agent', 'Verificación de Estado', 'IA & WhatsApp', 'Sincronización periódica del motor de inteligencia artificial completada.', NOW() - INTERVAL '30 minutes'),
          ($1, 'Administración', 'admin', 'Acceso al ERP', 'Seguridad', 'Inicio de sesión verificado en el Panel Administrativo SaaS.', NOW() - INTERVAL '5 minutes')
      `, [clientId]);

      const freshResult = await pool.query(query, params);
      const freshCount = await pool.query(`SELECT COUNT(*) FROM system_audit_logs WHERE client_id = $1`, [clientId]);

      return res.json({
        success: true,
        logs: freshResult.rows,
        total: parseInt(freshCount.rows[0].count, 10)
      });
    }

    res.json({
      success: true,
      logs: result.rows,
      total: totalCount
    });
  } catch (error: any) {
    console.error("[Audit API ❌] Error en GET audit-logs:", error);
    res.status(500).json({ success: false, error: 'Error al consultar bitácora de auditoría.' });
  }
});

// Endpoint de Logout explícito con trazabilidad
app.post('/api/logout', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (user && user.clientId) {
      await logReqAudit(
        req,
        user.clientId,
        'LOGOUT',
        'Seguridad',
        `Cierre de sesión de '${user.username || user.name || 'Usuario'}'`,
        { sessionId: user.sessionId },
        'auth_session',
        user.sessionId || user.id
      );

      // Eliminar sesión activa de la BD
      await pool.query(
        `DELETE FROM active_user_sessions WHERE client_id = $1 AND (user_id = $2 OR session_id = $3)`,
        [user.clientId, user.id, user.sessionId]
      ).catch(e => console.error("Error limpiando active_user_session:", e));
    }
    res.json({ success: true, message: 'Sesión cerrada exitosamente.' });
  } catch (error: any) {
    console.error("Error en logout:", error);
    res.status(500).json({ success: false, error: 'Error al cerrar sesión.' });
  }
});

// Obtener detalles completos de una factura (con items y cuotas)
app.get('/api/clients/:clientId/invoices/:invoiceId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    
    // Consultar factura
    const invRes = await pool.query(
      `SELECT i.id, i.invoice_number, i.customer_name, i.customer_phone, i.customer_document_type, i.customer_document_number, i.customer_email, i.customer_address, i.total_amount, i.status, 
              COALESCE(
                (SELECT MIN(ii.due_date) FROM invoice_installments ii WHERE ii.invoice_id = i.id AND ii.status = 'pending' AND ii.installment_number > 0),
                (SELECT MAX(ii.due_date) FROM invoice_installments ii WHERE ii.invoice_id = i.id AND ii.installment_number > 0),
                i.due_date
              ) as due_date,
              COALESCE(
                (SELECT MAX(ii.paid_at) FROM invoice_installments ii WHERE ii.invoice_id = i.id AND ii.status IN ('paid', 'partially_paid')),
                (CASE WHEN i.status = 'paid' THEN COALESCE(i.updated_at, i.created_at) ELSE NULL END)
              ) as paid_at,
              i.payment_method, i.transfer_bank, i.transfer_destination_account, i.payment_receipt_url, i.installments_count, i.installment_frequency, i.delivery_method, i.delivery_fee, i.delivery_address, i.delivery_date, i.delivery_status, i.cufe, i.qr_code_url, i.electronic_status, i.seller_employee_id, i.created_at, COALESCE(NULLIF(TRIM(CONCAT(e.name, ' ', e.last_name)), ''), 'Sin asignar') as seller_name
       FROM invoices i
       LEFT JOIN employees e ON i.seller_employee_id = e.id
       WHERE i.client_id = $1 AND i.id = $2`,
      [clientId, invoiceId]
    );

    if (invRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Factura no encontrada.' });
    }
    const invoice = invRes.rows[0];

    // Consultar items
    const itemsRes = await pool.query(
      `SELECT ii.id, ii.product_id, ii.quantity, ii.price, ii.product_name, ii.product_type, ii.lens_design, ii.lens_material, ii.lens_treatment, p.name as inventory_name
       FROM invoice_items ii
       LEFT JOIN products p ON ii.product_id = p.id
       WHERE ii.invoice_id = $1`,
      [invoiceId]
    );

    // Consultar cuotas si aplica
    const instRes = await pool.query(
      `SELECT id, installment_number, due_date, amount, status, paid_amount, paid_at, payment_method
       FROM invoice_installments
       WHERE invoice_id = $1
       ORDER BY installment_number ASC`,
      [invoiceId]
    );

    res.json({
      success: true,
      data: {
        ...invoice,
        items: itemsRes.rows,
        installments: instRes.rows
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint para obtener la VISTA PREVIA (Preview) de la factura por correo antes de enviarla
app.get('/api/clients/:clientId/invoices/:invoiceId/email-preview', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    const toParam = (req.query.to as string) || '';

    const invRes = await pool.query(
      `SELECT * FROM invoices WHERE client_id = $1 AND id = $2`,
      [clientId, invoiceId]
    );
    if (invRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Factura no encontrada.' });
    }
    const invoice = invRes.rows[0];

    const recipientEmail = (toParam || invoice.customer_email || '').trim();
    const { items, installments, store } = await loadInvoiceEmailContext(String(clientId), String(invoiceId));
    const hasGmail = Boolean(store.has_gmail);

    const emailContent = buildInvoiceEmailContent(invoice, items, store, recipientEmail, installments);

    res.json({
      success: true,
      preview: {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoice_number,
        customerName: invoice.customer_name,
        recipientEmail,
        storeName: emailContent.storeName,
        isGmailConnected: hasGmail,
        senderEmail: store.gmail_account_email || store.email || '',
        subject: emailContent.subject,
        html: emailContent.html,
        total: emailContent.formattedTotal,
        date: emailContent.formattedDate
      }
    });
  } catch (err: any) {
    console.error('[Invoice Email Preview Error]:', err);
    res.status(500).json({ success: false, error: err.message || 'Error generando vista previa del correo.' });
  }
});

// Endpoint para enviar la factura por correo electrónico (vía Gmail OAuth de la tienda)
app.post('/api/clients/:clientId/invoices/:invoiceId/send-email', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    const { to, customSubject } = req.body;

    const invRes = await pool.query(
      `SELECT * FROM invoices WHERE client_id = $1 AND id = $2`,
      [clientId, invoiceId]
    );
    if (invRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Factura no encontrada.' });
    }
    const invoice = invRes.rows[0];

    const recipientEmail = (to || invoice.customer_email || '').trim();
    if (!recipientEmail) {
      return res.status(400).json({ success: false, error: 'La factura no posee un correo electrónico de cliente y no se suministró uno válido.' });
    }

    const { store } = await loadInvoiceEmailContext(String(clientId), String(invoiceId));
    if (!store.has_gmail) {
      return res.status(400).json({
        success: false,
        code: 'GMAIL_NOT_CONNECTED',
        error: 'Hola en estos momentos tu cuenta de gmail no está vinculada, para completar el proceso y envíar el email a tu cliente por favor vincula tu cuenta con el botón a continuación',
        isGmailConnected: false
      });
    }

    const result = await dispatchAndLogInvoiceEmail({
      clientId: String(clientId),
      invoiceId: String(invoiceId),
      invoice,
      recipientEmail,
      customSubject,
    });

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error || 'Error despachando el correo.' });
    }

    res.json({
      success: true,
      message: `Factura enviada con éxito a ${recipientEmail}`,
      channel: result.channel,
      sender: result.sender,
      messageId: result.messageId
    });
  } catch (err: any) {
    console.error('[Invoice Send Email Error]:', err);
    res.status(500).json({ success: false, error: err.message || 'Error enviando correo de la factura.' });
  }
});

// Endpoint para consultar el historial de envíos de correo de una factura en específico
app.get('/api/clients/:clientId/invoices/:invoiceId/email-logs', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    const logsRes = await pool.query(
      `SELECT id, client_id, invoice_id, recipient_email, sender_email, channel, subject, status, message_id, error_message, created_at
       FROM invoice_email_logs
       WHERE client_id = $1 AND invoice_id = $2
       ORDER BY created_at DESC`,
      [clientId, invoiceId]
    );
    res.json({ success: true, logs: logsRes.rows });
  } catch (err: any) {
    console.error('[Invoice Email Logs Error]:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint para consultar el HISTORIAL GENERAL de correos de facturas de la tienda
app.get('/api/clients/:clientId/invoices-email-logs', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const logsRes = await pool.query(
      `SELECT l.id, l.client_id, l.invoice_id, l.recipient_email, l.sender_email, l.channel, l.subject, l.status, l.created_at,
              i.invoice_number, i.customer_name, i.total_amount, i.status as invoice_status, i.payment_method
       FROM invoice_email_logs l
       LEFT JOIN invoices i ON i.id = l.invoice_id
       WHERE l.client_id = $1
       ORDER BY l.created_at DESC
       LIMIT 100`,
      [clientId]
    );
    res.json({ success: true, logs: logsRes.rows });
  } catch (err: any) {
    console.error('[Invoices General Email Logs Error]:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint para actualizar el comprobante de pago (payment_receipt_url)
app.put('/api/clients/:clientId/invoices/:invoiceId/receipt', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    const { payment_receipt_url } = req.body;

    await pool.query(
      `UPDATE invoices 
       SET payment_receipt_url = $1 
       WHERE client_id = $2 AND id = $3`,
      [payment_receipt_url, clientId, invoiceId]
    );

    res.json({ success: true, message: 'Comprobante de pago actualizado con éxito.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint para reasignar o cambiar el vendedor asignado a una factura existente (desde el modal "ojito")
app.put('/api/clients/:clientId/invoices/:invoiceId/seller', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    const { seller_employee_id } = req.body;

    const invRes = await pool.query(
      `SELECT id, invoice_number, total_amount, seller_employee_id, created_at FROM invoices WHERE client_id = $1 AND id = $2`,
      [clientId, invoiceId]
    );

    if (invRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Factura no encontrada.' });
    }

    const inv = invRes.rows[0];
    const oldSellerId = inv.seller_employee_id;
    const newSellerId = seller_employee_id || null;

    await pool.query(
      `UPDATE invoices SET seller_employee_id = $1, updated_at = NOW() WHERE client_id = $2 AND id = $3`,
      [newSellerId, clientId, invoiceId]
    );

    // Si cambió el vendedor, recalcular automáticamente las metas mensuales de ventas
    if (oldSellerId !== newSellerId) {
      const monthYear = new Date(inv.created_at).toISOString().substring(0, 7);
      const invoiceAmount = parseFloat(inv.total_amount || '0');

      if (oldSellerId) {
        await pool.query(
          `UPDATE sales_goals 
           SET current_amount = GREATEST(0, current_amount - $1) 
           WHERE client_id = $2 AND employee_id = $3 AND month_year = $4`,
          [invoiceAmount, clientId, oldSellerId, monthYear]
        );
      }

      if (newSellerId) {
        await pool.query(
          `UPDATE sales_goals 
           SET current_amount = current_amount + $1 
           WHERE client_id = $2 AND employee_id = $3 AND month_year = $4`,
          [invoiceAmount, clientId, newSellerId, monthYear]
        );
      }
    }

    let sellerName = 'Sin asignar';
    if (newSellerId) {
      const empRes = await pool.query(`SELECT name, last_name FROM employees WHERE id = $1`, [newSellerId]);
      if (empRes.rows[0]) {
        sellerName = `${empRes.rows[0].name} ${empRes.rows[0].last_name || ''}`.trim();
      }
    }

    res.json({
      success: true,
      message: 'Vendedor reasignado exitosamente.',
      seller_employee_id: newSellerId,
      seller_name: sellerName
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/clients/:clientId/deliveries', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;

    const result = await pool.query(
      `SELECT
         i.id,
         i.invoice_number,
         i.customer_name,
         i.customer_phone,
         i.customer_address,
         COALESCE(i.delivery_address, i.customer_address) AS delivery_address,
         i.total_amount,
         i.delivery_method,
         i.delivery_fee,
         i.delivery_date,
         COALESCE(d.status, i.delivery_status) AS delivery_status,
         COALESCE(i.reschedule_notes, d.notes) AS reschedule_notes,
         i.created_at,
         d.id AS delivery_row_id,
         d.invoice_id,
         d.delivery_guy_id,
         COALESCE(NULLIF(TRIM(CONCAT(e.name, ' ', e.last_name)), ''), 'Sin asignar') AS delivery_guy_name,
         d.route_order
       FROM invoices i
       LEFT JOIN deliveries d ON d.client_id = i.client_id AND d.invoice_id = i.id
       LEFT JOIN employees e ON e.id = d.delivery_guy_id
       WHERE i.client_id = $1 AND i.delivery_method = 'domicilio'
       ORDER BY
         d.route_order ASC NULLS LAST,
         i.delivery_date ASC NULLS LAST,
         i.created_at DESC`,
      [clientId]
    );

    res.json({
      success: true,
      deliveries: result.rows.map((row: any) => ({
        id: row.id,
        delivery_row_id: row.delivery_row_id,
        invoice_id: row.invoice_id || row.id,
        invoice_number: row.invoice_number,
        customer_name: row.customer_name,
        customer_phone: row.customer_phone,
        customer_address: row.customer_address,
        delivery_address: row.delivery_address || row.customer_address,
        total_amount: row.total_amount,
        delivery_method: row.delivery_method,
        delivery_fee: row.delivery_fee ?? '0',
        delivery_date: row.delivery_date,
        delivery_status: row.delivery_status,
        reschedule_notes: row.reschedule_notes || null,
        delivery_guy_id: row.delivery_guy_id || null,
        delivery_guy_name: row.delivery_guy_name || 'Sin asignar',
        created_at: row.created_at,
        route_order: row.route_order ?? 0
      }))
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint: Panel Gerencial Multi-Sede de Asistencia y Turnos en Vivo (Todas las Sedes del Grupo)
app.get('/api/clients/:clientId/multi-branch-attendance', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;

    // 1. Resolver todas las sedes de la empresa (matriz + sucursales)
    const clientRow = await pool.query(
      `SELECT id, COALESCE(parent_client_id, id) AS root_id FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const rootId = clientRow.rows[0]?.root_id || clientId;
    const branchesRes = await pool.query(
      `SELECT id, name, branch_name, is_main_branch
       FROM clients
       WHERE id = $1 OR parent_client_id = $1
       ORDER BY COALESCE(is_main_branch, FALSE) DESC, created_at ASC`,
      [rootId]
    );
    const branches = branchesRes.rows;
    const branchIds = branches.map((b: any) => b.id);
    if (branchIds.length === 0) branchIds.push(clientId);

    // 2. Traer todos los empleados ACTIVOS de todas las sedes + su último turno de hoy o turno abierto
    const empRes = await pool.query(
      `SELECT
         e.id,
         e.client_id AS branch_id,
         COALESCE(c.branch_name, c.name) AS branch_name,
         e.name,
         e.last_name,
         e.role,
         e.phone,
         e.work_schedule,
         COALESCE(c.timezone, 'America/Bogota') AS branch_timezone,
         s.id AS shift_id,
         s.clock_in,
         s.lunch_start,
         s.lunch_end,
         s.clock_out,
         COALESCE(s.is_overtime, FALSE) AS is_overtime,
         s.overtime_reason,
         COALESCE(s.overtime_status, 'approved') AS overtime_status,
         COALESCE(s.auto_closed, FALSE) AS auto_closed,
         CASE
           WHEN s.id IS NOT NULL AND s.clock_out IS NULL
             THEN GREATEST(0, EXTRACT(EPOCH FROM (NOW() - s.clock_in)))::INT
           WHEN s.id IS NOT NULL AND s.clock_out IS NOT NULL
             THEN GREATEST(0, EXTRACT(EPOCH FROM (s.clock_out - s.clock_in)))::INT
           ELSE 0
         END AS elapsed_seconds
       FROM employees e
       LEFT JOIN clients c ON c.id = e.client_id
       LEFT JOIN LATERAL (
         SELECT sl.id, sl.clock_in, sl.lunch_start, sl.lunch_end, sl.clock_out,
                sl.is_overtime, sl.overtime_reason, sl.overtime_status, sl.auto_closed
         FROM shift_logs sl
         WHERE sl.employee_id = e.id
           AND sl.clock_in >= CURRENT_DATE
         ORDER BY sl.clock_in DESC
         LIMIT 1
       ) s ON TRUE
       WHERE e.client_id = ANY($1::text[])
         AND COALESCE(e.is_active, TRUE) = TRUE
         AND LOWER(COALESCE(e.employment_status, 'active')) NOT IN ('inactive', 'inactivo', 'retirado', 'despedido', 'terminated', 'suspended', 'suspendido', 'unlinked', 'desvinculado')
         AND LOWER(COALESCE(e.activity_status, 'active')) NOT IN ('inactive', 'inactivo', 'retirado', 'despedido', 'terminated', 'unlinked', 'desvinculado')
       ORDER BY COALESCE(c.is_main_branch, FALSE) DESC, c.branch_name ASC, e.name ASC`,
      [branchIds]
    );

    const employees = empRes.rows.map((r: any) => {
      const tz = r.branch_timezone || 'America/Bogota';
      const todayLocal = getLocalDateParts(new Date(), tz);
      const schedule = r.work_schedule && typeof r.work_schedule === 'object' ? r.work_schedule : null;
      const todayCfg = schedule?.days?.[todayLocal.dayKey] || null;
      const isDayOff = Boolean(todayCfg?.off);
      const scheduledStart: string | null = !isDayOff && todayCfg?.start ? String(todayCfg.start) : null;
      const scheduledEnd: string | null = !isDayOff && todayCfg?.end ? String(todayCfg.end) : null;

      let shift_status: 'working' | 'lunch' | 'overtime' | 'finished' | 'day_off' | 'no_started' = isDayOff ? 'day_off' : 'no_started';
      if (r.shift_id) {
        if (!r.clock_out) {
          if (r.is_overtime) {
            shift_status = 'overtime';
          } else {
            shift_status = r.lunch_start && !r.lunch_end ? 'lunch' : 'working';
          }
        } else {
          shift_status = 'finished';
        }
      }

      // Detectar retardo (> 10 min después de hora programada de entrada)
      let isLate = false;
      if (r.clock_in && scheduledStart && !r.is_overtime) {
        const schedStartMin = parseHmToMinutes(scheduledStart);
        const inLocal = getLocalDateParts(new Date(r.clock_in), tz);
        if (schedStartMin != null && inLocal.minutesOfDay > schedStartMin + 10) {
          isLate = true;
        }
      }

      const presence = employeePresenceMap.get(String(r.id));
      const nowMs = Date.now();
      const todayPrefix = new Date().toISOString().slice(0, 10);
      const seenToday = presence && presence.lastSeenAt.slice(0, 10) === todayPrefix;
      const isOnline = Boolean(
        presence && nowMs - new Date(presence.lastSeenAt).getTime() <= 10 * 60 * 1000
      );

      return {
        id: r.id,
        branch_id: r.branch_id,
        branch_name: r.branch_name || 'Sede Principal',
        name: r.name,
        last_name: r.last_name || '',
        role: r.role || 'Colaborador',
        phone: r.phone || '',
        shift_id: r.shift_id || null,
        shift_status,
        clock_in: r.clock_in || null,
        lunch_start: r.lunch_start || null,
        clock_out: r.clock_out || null,
        elapsed_seconds: Number(r.elapsed_seconds || 0),
        is_day_off: isDayOff,
        scheduled_start: scheduledStart,
        scheduled_end: scheduledEnd,
        is_late: isLate,
        auto_closed: Boolean(r.auto_closed),
        is_overtime: Boolean(r.is_overtime),
        overtime_reason: r.overtime_reason || null,
        overtime_status: r.overtime_status || 'approved',
        is_online: isOnline,
        login_at: seenToday ? presence!.loginAt : null,
        last_seen_at: seenToday ? presence!.lastSeenAt : null,
        device: seenToday ? presence!.device : null,
      };
    });

    res.json({
      success: true,
      branches: branches.map((b: any) => ({
        id: b.id,
        label: b.branch_name || b.name || 'Sede Principal',
        is_main_branch: Boolean(b.is_main_branch),
      })),
      employees,
    });
  } catch (err: any) {
    console.error('[Multi-Branch Attendance] Error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint: Obtener Domiciliarios Activos de TODAS las sedes de la empresa (Flota Multi-Sede)
app.get('/api/clients/:clientId/delivery-couriers', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;

    // 1. Resolver el grupo completo de sedes (matriz + sucursales hermanas)
    const clientRow = await pool.query(
      `SELECT id, COALESCE(parent_client_id, id) AS root_id FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const rootId = clientRow.rows[0]?.root_id || clientId;
    const branchesRes = await pool.query(
      `SELECT id FROM clients WHERE id = $1 OR parent_client_id = $1`,
      [rootId]
    );
    const branchIds = branchesRes.rows.map((r: any) => r.id);
    if (branchIds.length === 0) branchIds.push(clientId);

    // 2. Traer SOLO empleados ACTIVOS con rol de domiciliario/repartidor en cualquier sede del grupo
    const result = await pool.query(
      `SELECT e.id, e.name, e.last_name, e.phone, e.role, e.client_id,
              COALESCE(c.branch_name, c.name) AS branch_name
       FROM employees e
       LEFT JOIN clients c ON c.id = e.client_id
       WHERE e.client_id = ANY($1::text[])
         AND COALESCE(e.is_active, TRUE) = TRUE
         AND LOWER(COALESCE(e.employment_status, 'active')) NOT IN ('inactive', 'inactivo', 'retirado', 'despedido', 'terminated', 'suspended', 'suspendido', 'unlinked', 'desvinculado')
         AND LOWER(COALESCE(e.activity_status, 'active')) NOT IN ('inactive', 'inactivo', 'retirado', 'despedido', 'terminated', 'unlinked', 'desvinculado')
         AND (
           LOWER(COALESCE(e.role, '')) LIKE '%domicil%'
           OR LOWER(COALESCE(e.role, '')) LIKE '%repart%'
           OR LOWER(COALESCE(e.role, '')) LIKE '%mensaj%'
           OR LOWER(COALESCE(e.role, '')) LIKE '%delivery%'
           OR LOWER(COALESCE(e.role, '')) LIKE '%driver%'
           OR LOWER(COALESCE(e.role, '')) LIKE '%motoriz%'
           OR LOWER(COALESCE(e.role, '')) LIKE '%conduct%'
         )
       ORDER BY e.name ASC, e.last_name ASC`,
      [branchIds]
    );

    res.json({ success: true, couriers: result.rows });
  } catch (err: any) {
    console.error('[Delivery Couriers Multi-Branch] Error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint: Obtener Entregas del Día para un Domiciliario Específico (Mis Entregas Multi-Sede)
app.get('/api/clients/:clientId/employees/:employeeId/deliveries', async (req: Request, res: Response) => {
  try {
    const { clientId, employeeId } = req.params;
    const isUuid = (str: any) => typeof str === 'string' && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(str);

    if (!isUuid(employeeId)) {
      return res.json({ success: true, deliveries: [] });
    }

    // Resolver todas las sedes de la empresa para que el repartidor vea sus domicilios asignados en cualquier sede
    const clientRow = await pool.query(
      `SELECT id, COALESCE(parent_client_id, id) AS root_id FROM clients WHERE id = $1 LIMIT 1`,
      [clientId]
    );
    const rootId = clientRow.rows[0]?.root_id || clientId;
    const branchesRes = await pool.query(
      `SELECT id FROM clients WHERE id = $1 OR parent_client_id = $1`,
      [rootId]
    );
    const branchIds = branchesRes.rows.map((r: any) => r.id);
    if (branchIds.length === 0) branchIds.push(clientId);

    const result = await pool.query(
      `SELECT
         i.id as invoice_id,
         i.client_id as branch_client_id,
         COALESCE(c.branch_name, c.name) as branch_name,
         i.invoice_number,
         i.customer_name,
         i.customer_phone,
         COALESCE(i.delivery_address, i.customer_address) AS delivery_address,
         i.total_amount,
         i.delivery_fee,
         i.payment_method,
         i.status as payment_status,
         COALESCE(d.status, i.delivery_status, 'pending') AS delivery_status,
         COALESCE(d.route_order, 999) AS route_order,
         d.notes,
         i.created_at
       FROM invoices i
       LEFT JOIN deliveries d ON d.client_id = i.client_id AND d.invoice_id = i.id
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.client_id = ANY($1::text[])
         AND i.delivery_method = 'domicilio'
         AND (d.delivery_guy_id = $2 OR (i.client_id = $3 AND d.delivery_guy_id IS NULL))
       ORDER BY
         COALESCE(d.route_order, 999) ASC,
         i.created_at DESC`,
      [branchIds, employeeId, clientId]
    );

    res.json({
      success: true,
      deliveries: result.rows.map((row: any) => ({
        invoice_id: row.invoice_id,
        invoice_number: row.invoice_number,
        customer_name: row.customer_name,
        customer_phone: row.customer_phone,
        delivery_address: row.delivery_address || 'Dirección de Entrega no especificada',
        total_amount: parseFloat(row.total_amount || 0),
        delivery_fee: parseFloat(row.delivery_fee || 0),
        payment_method: row.payment_method || 'efectivo',
        payment_status: row.payment_status || 'pending',
        delivery_status: row.delivery_status || 'pending',
        route_order: row.route_order,
        notes: row.notes || 'Entregar en portería / llamar al cliente al llegar'
      }))
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Actualizar estado de entrega desde la ruta del domiciliario (Speedie Gonzalez / Repartidor)
app.put('/api/clients/:clientId/deliveries/:invoiceId/status', async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    const { delivery_status, notes, delivery_date } = req.body;

    if (!delivery_status) {
      return res.status(400).json({ success: false, error: 'El estado de entrega es requerido.' });
    }

    // Actualizar factura
    await pool.query(
      `UPDATE invoices 
       SET delivery_status = $1, 
           delivery_date = COALESCE($2, delivery_date),
           updated_at = NOW() 
       WHERE client_id = $3 AND id = $4`,
      [delivery_status, delivery_date || null, clientId, invoiceId]
    );

    // Actualizar o crear registro en la tabla deliveries
    const delUpdate = await pool.query(
      `UPDATE deliveries 
       SET status = $1, notes = COALESCE($2, notes) 
       WHERE client_id = $3 AND invoice_id = $4`,
      [delivery_status, notes || null, clientId, invoiceId]
    );

    if (delUpdate.rowCount === 0) {
      const invRow = await pool.query(
        `SELECT customer_name, customer_phone, delivery_address, customer_address FROM invoices WHERE id = $1`,
        [invoiceId]
      );
      if (invRow.rows.length > 0) {
        const inv = invRow.rows[0];
        await pool.query(
          `INSERT INTO deliveries (client_id, invoice_id, recipient_name, recipient_phone, address, status, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [clientId, invoiceId, inv.customer_name, inv.customer_phone, inv.delivery_address || inv.customer_address || 'Sin Dirección', delivery_status, notes || null]
        );
      }
    }

    notifyCustomerDeliveryStatusChange({
      clientId: String(clientId),
      invoiceId: String(invoiceId),
      newStatus: String(delivery_status),
      notes: notes || null,
    }).catch(() => {});

    res.json({ success: true, message: `Estado de entrega actualizado correctamente a '${delivery_status}'.` });
  } catch (err: any) {
    console.error("Error updating delivery status:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Registrar Cobro en Efectivo o Transferencia recibido por el Domiciliario
app.post('/api/clients/:clientId/deliveries/:invoiceId/collect-payment', async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    const { payment_method, received_amount, notes, employee_name } = req.body;

    const method = payment_method || 'efectivo';
    const collectorName = employee_name || 'Repartidor / Domiciliario';

    // 1. Marcar factura como PAGADA y entregada
    const invRes = await pool.query(
      `UPDATE invoices 
       SET status = 'paid', 
           payment_method = $1, 
           delivery_status = 'delivered',
           paid_by_user_name = $2,
           updated_at = NOW()
       WHERE client_id = $3 AND id = $4
       RETURNING id, invoice_number, customer_name, customer_phone, total_amount`,
      [method, collectorName, clientId, invoiceId]
    );

    if (invRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Factura no encontrada.' });
    }

    const inv = invRes.rows[0];

    // 2. Actualizar estado de entrega a 'delivered'
    const delUpdate = await pool.query(
      `UPDATE deliveries 
       SET status = 'delivered', notes = COALESCE($1, notes) 
       WHERE client_id = $2 AND invoice_id = $3`,
      [notes || `Cobro contra-entrega recibido por ${collectorName} (${method.toUpperCase()})`, clientId, invoiceId]
    );

    if (delUpdate.rowCount === 0) {
      await pool.query(
        `INSERT INTO deliveries (client_id, invoice_id, recipient_name, recipient_phone, address, status, notes)
         VALUES ($1, $2, $3, $4, $5, 'delivered', $6)`,
        [clientId, invoiceId, inv.customer_name, inv.customer_phone || '', 'Entregado', notes || `Cobro en ${method.toUpperCase()} recibido por ${collectorName}`]
      );
    }

    // 3. Marcar cuotas asociadas como pagadas si existen
    await pool.query(
      `UPDATE invoice_installments SET status = 'paid', paid_amount = amount, paid_at = NOW() WHERE invoice_id = $1`,
      [invoiceId]
    );

    res.json({ 
      success: true, 
      message: `✅ Cobro de $${parseFloat(inv.total_amount).toLocaleString('es-CO')} registrado exitosamente (${method.toUpperCase()}). Factura #${inv.invoice_number} marcada como Pagada y Entregada.`
    });
  } catch (err: any) {
    console.error("Error collecting delivery payment:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint de Prueba: Generar 6 Facturas de Domicilio de Prueba para Speedie Gonzalez
app.post('/api/clients/:clientId/deliveries/seed-test', async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;

    // 1. Buscar o crear a Speedie Gonzalez
    let empRes = await pool.query(
      `SELECT id, name FROM employees WHERE client_id = $1 AND (LOWER(name) LIKE '%speedie%' OR LOWER(name) LIKE '%gonzalez%' OR role = 'delivery') LIMIT 1`,
      [clientId]
    );

    let speedieId: string;
    if (empRes.rows.length === 0) {
      const newEmp = await pool.query(
        `INSERT INTO employees (client_id, name, last_name, phone, role, employee_code, is_active, pin)
         VALUES ($1, 'Speedie', 'Gonzalez', '3001234567', 'delivery', 'EMP-007', TRUE, '9999')
         RETURNING id`,
        [clientId]
      );
      speedieId = newEmp.rows[0].id;
    } else {
      speedieId = empRes.rows[0].id;
    }

    // 2. Definir 6 entregas reales organizadas por ruta de cercanía en Barranquilla
    const testDeliveries = [
      {
        customer_name: 'Carlos Mendoza (Óptica Norte)',
        phone: '3015550101',
        address: 'Calle 84 #52-10, Apt 402, Alto Prado',
        amount: 185000,
        payment_method: 'efectivo',
        payment_status: 'pending',
        route_order: 1,
        notes: 'Parada 1: Cobrar $185.000 en efectivo contra-entrega.'
      },
      {
        customer_name: 'Dra. María Fernanda López',
        phone: '3025550202',
        address: 'Carrera 53 #79-120, Consultorio 301, El Golf',
        amount: 320000,
        payment_method: 'transferencia',
        payment_status: 'paid',
        route_order: 2,
        notes: 'Parada 2: Factura ya pagada por Nequi. Entregar en recepción.'
      },
      {
        customer_name: 'Andrés Felipe Gómez',
        phone: '3005550303',
        address: 'Calle 72 #44-05, Local 12, Centro Comercial Mall',
        amount: 140000,
        payment_method: 'efectivo',
        payment_status: 'pending',
        route_order: 3,
        notes: 'Parada 3: Lentes monofocales antirreflejo. Cobrar $140.000.'
      },
      {
        customer_name: 'Valeria Restrepo',
        phone: '3155550404',
        address: 'Carrera 43 #65-18, Barrio Recreo',
        amount: 210000,
        payment_method: 'efectivo',
        payment_status: 'pending',
        route_order: 4,
        notes: 'Parada 4: Recibir $210.000. Llamar 5 minutos antes de llegar.'
      },
      {
        customer_name: 'Roberto Silva',
        phone: '3185550505',
        address: 'Calle 98 #56-22, Conjunto Alameda Plaza, Torre 2 Apto 801',
        amount: 450000,
        payment_method: 'tarjeta_debito',
        payment_status: 'paid',
        route_order: 5,
        notes: 'Parada 5: Lentes Progresivos Digitales. Pagado en tienda.'
      },
      {
        customer_name: 'Lucía Fernández',
        phone: '3205550606',
        address: 'Carrera 51B #93-15, Oficina 504, Riomar',
        amount: 295000,
        payment_method: 'efectivo',
        payment_status: 'pending',
        route_order: 6,
        notes: 'Parada 6: Cobrar $295.000 en efectivo en portería.'
      }
    ];

    const todayStr = new Date().toISOString().split('T')[0];
    const createdInvoices = [];

    for (const item of testDeliveries) {
      const invNum = `DOM-${Math.floor(1000 + Math.random() * 9000)}`;
      const invRes = await pool.query(
        `INSERT INTO invoices (
           client_id, invoice_number, customer_name, customer_email, customer_phone, customer_document_type, customer_document_number,
           customer_address, delivery_address, total_amount, status, due_date, payment_method,
           delivery_method, delivery_fee, delivery_status, delivery_date
         )
         VALUES ($1, $2, $3, $4, $5, 'CC', '1122334455', $6, $7, $8, $9, $10, $11, 'domicilio', 8000, 'pending', $10)
         RETURNING id`,
        [
          clientId,
          invNum,
          item.customer_name,
          'cliente@opticanorte.com',
          item.phone,
          item.address,
          item.address,
          item.amount,
          item.payment_status,
          todayStr,
          item.payment_method
        ]
      );

      const invoiceId = invRes.rows[0].id;

      // Insertar entrega asignada a Speedie
      await pool.query(
        `INSERT INTO deliveries (client_id, invoice_id, delivery_guy_id, recipient_name, recipient_phone, address, status, route_order, notes)
         VALUES ($1, $2, $3, $4, $5, $6, 'pendiente', $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [clientId, invoiceId, speedieId, item.customer_name, item.phone, item.address, item.route_order, item.notes]
      );

      createdInvoices.push({ invoiceId, invoiceNumber: invNum, customer: item.customer_name });
    }

    res.json({
      success: true,
      message: '🎉 6 entregas a domicilio de prueba creadas exitosamente para Speedie Gonzalez organizadas por ruta.',
      speedieId,
      createdInvoices
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Actualizar información de logística de entrega (domicilios)
app.patch('/api/clients/:clientId/invoices/:invoiceId/delivery', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, invoiceId } = req.params;
    const { deliveryMethod, deliveryFee, deliveryAddress, deliveryDate, deliveryStatus, deliveryGuyId, notes, rescheduleNotes } = req.body;
    const finalRescheduleNotes = rescheduleNotes || notes || null;

    const result = await pool.query(
      `UPDATE invoices
       SET delivery_method = COALESCE($1, delivery_method),
           delivery_fee = COALESCE($2, delivery_fee),
           delivery_address = COALESCE($3, delivery_address),
           delivery_date = COALESCE($4, delivery_date),
           delivery_status = COALESCE($5, delivery_status),
           reschedule_notes = COALESCE($6, reschedule_notes),
           updated_at = NOW()
       WHERE client_id = $7 AND id = $8
       RETURNING id, delivery_method, delivery_fee, delivery_address, delivery_date, delivery_status, reschedule_notes`,
      [
        deliveryMethod || null,
        deliveryFee !== undefined ? parseFloat(deliveryFee) : null,
        deliveryAddress || null,
        deliveryDate || null,
        deliveryStatus || null,
        finalRescheduleNotes,
        clientId,
        invoiceId
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Factura no encontrada.' });
    }

    const invoiceData = await pool.query(
      `SELECT i.id, i.invoice_number, i.customer_name, i.customer_phone, i.customer_address, i.delivery_address, i.delivery_status, i.delivery_method
       FROM invoices i
       WHERE i.client_id = $1 AND i.id = $2`,
      [clientId, invoiceId]
    );

    const invoice = invoiceData.rows[0];
    if (invoice && invoice.delivery_method === 'domicilio') {
      const existingDelivery = await pool.query(
        `SELECT id FROM deliveries WHERE client_id = $1 AND invoice_id = $2`,
        [clientId, invoiceId]
      );

      const destinationAddress = invoice.delivery_address || invoice.customer_address || '';
      if (existingDelivery.rows.length > 0) {
        await pool.query(
          `UPDATE deliveries
           SET recipient_name = $3,
               recipient_phone = $4,
               address = $5,
               status = $6,
               delivery_guy_id = COALESCE($7, delivery_guy_id),
               notes = COALESCE($8, notes)
           WHERE client_id = $1 AND invoice_id = $2`,
          [
            clientId,
            invoiceId,
            invoice.customer_name,
            invoice.customer_phone,
            destinationAddress,
            invoice.delivery_status || 'pending',
            deliveryGuyId !== undefined ? deliveryGuyId : null,
            finalRescheduleNotes
          ]
        );
      } else {
        await pool.query(
          `INSERT INTO deliveries (client_id, invoice_id, recipient_name, recipient_phone, address, status, delivery_guy_id, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            clientId,
            invoiceId,
            invoice.customer_name,
            invoice.customer_phone,
            destinationAddress,
            invoice.delivery_status || 'pending',
            deliveryGuyId || null,
            finalRescheduleNotes || 'Sin notas'
          ]
        );
      }
    }

    if (deliveryStatus) {
      notifyCustomerDeliveryStatusChange({
        clientId: String(clientId),
        invoiceId: String(invoiceId),
        newStatus: String(deliveryStatus),
        notes: finalRescheduleNotes,
      }).catch(() => {});
    }

    res.json({ success: true, message: 'Información de despacho actualizada con éxito.', data: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Descarga/vista segura con token HMAC temporal (TTL 15 min) para entregas por WhatsApp
app.get('/api/public/temp-invoice-pdf/:token', async (req: Request, res: Response) => {
  try {
    const payload = verifyTemporaryDownloadToken(String(req.params.token || ''));
    if (!payload || payload.resourceType !== 'invoice_pdf') {
      return res.status(401).send('Enlace expirado o inválido. Solicita nuevamente tu factura por WhatsApp.');
    }

    const invRes = await pool.query(
      `SELECT external_pdf_url FROM invoices WHERE client_id = $1 AND id = $2 LIMIT 1`,
      [payload.clientId, payload.resourceId]
    );
    if (invRes.rows.length === 0) {
      return res.status(404).send('Factura no encontrada.');
    }

    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const extPdf = String(invRes.rows[0]?.external_pdf_url || '').trim();
    if (extPdf && /^https?:\/\//i.test(extPdf)) {
      return res.redirect(302, extPdf);
    }

    const printData = await getInvoicePrintData(payload.clientId, payload.resourceId);
    if (!printData) {
      return res.status(404).send('No se pudo generar la representación gráfica de la factura.');
    }
    const html = generatePOSThermalTicketHTML(printData);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(html);
  } catch (err: any) {
    return res.status(500).send(`Error sirviendo documento temporal: ${err?.message || 'Error interno'}`);
  }
});

// Obtener cuotas de una factura
app.get('/api/clients/:clientId/invoices/:invoiceId/installments', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { invoiceId } = req.params;
    const result = await pool.query(
      `SELECT id, installment_number, due_date, amount, status, paid_amount, paid_at, payment_method 
       FROM invoice_installments 
       WHERE invoice_id = $1 
       ORDER BY installment_number ASC`,
      [invoiceId]
    );
    res.json({ success: true, data: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Registrar abono o acción negociable sobre una cuota específica
app.put('/api/clients/:clientId/invoices/:invoiceId/installments/:installmentId/pay', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { amount, actionType, paymentMethod, payment_method, bankAccountId, bank_account_id } = req.body || {};
    await paySingleInstallmentWithAccounting({
      clientId: String(req.params.clientId),
      invoiceId: String(req.params.invoiceId),
      installmentId: String(req.params.installmentId),
      amount: Number(amount || 0),
      actionType: actionType || 'pay',
      paymentMethod: paymentMethod || payment_method || null,
      bankAccountId: bankAccountId || bank_account_id || null,
      createdBy: (req as any).user?.name || (req as any).user?.username || null,
    });
    res.json({ success: true, message: 'Transacción sobre cuota registrada con éxito.' });
  } catch (err: unknown) {
    if (err instanceof ServiceHttpError) {
      return res.status(err.statusCode).json({ success: false, error: err.message });
    }
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// Nota Crédito / Devolución parcial o total sobre Factura con asiento Evento #3
app.post(
  '/api/clients/:clientId/invoices/:invoiceId/credit-note',
  authenticateToken as any,
  authorizeClientAccess as any,
  async (req: Request, res: Response) => {
    try {
      const clientId = String(req.params.clientId);
      const invoiceId = String(req.params.invoiceId);
      if (!isFinanceWriteRole((req as any).user)) {
        return res.status(403).json({ success: false, error: 'Solo Administrador o Contabilidad pueden emitir Notas Crédito contables.' });
      }
      const { amount, taxAmount, refundMethod, bankAccountId, reason, restockItems } = req.body || {};
      const userName = (req as any).user?.full_name || (req as any).user?.name || (req as any).user?.username || 'Admin';

      const result = await applyCreditNoteWithAccounting({
        clientId,
        invoiceId,
        amount: Number(amount || 0),
        taxAmount: Number(taxAmount || 0),
        refundMethod: refundMethod || 'credito',
        bankAccountId: bankAccountId || null,
        reason: String(reason || ''),
        restockItems: Array.isArray(restockItems) ? restockItems : undefined,
        userName: String(userName),
      });

      await logReqAudit(
        req,
        clientId,
        'NOTA_CREDITO_FACTURA',
        'Contabilidad',
        `Nota Crédito sobre factura ${result.invoiceNumber} por $${Number(amount || 0).toLocaleString('es-CO')} COP. Motivo: ${reason}`,
        { invoiceId, amount: Number(amount || 0), taxAmount: Number(taxAmount || 0), entryId: result.accountingEntryId },
        'invoice',
        invoiceId
      );

      res.json({ success: true, creditNoteId: result.creditNoteId, accountingEntryId: result.accountingEntryId });
    } catch (err: unknown) {
      if (err instanceof ServiceHttpError) {
        return res.status(err.statusCode).json({ success: false, error: err.message });
      }
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);



}
