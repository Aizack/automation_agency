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
} from './shared';
import { encryptToken, decryptToken, signOAuthState, verifyOAuthState } from '../services/cryptoService';
import { GEMINI_LITE_PRIMARY, GEMINI_LITE_MODELS, buildGeminiConfig } from '../config/geminiModels';
import { runFactusDianTestSet, emitFactusInvoice } from '../services/factusService';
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
import { sendEmailOtp, getStoreEmailConfig, sendEmailForClient } from '../services/emailService';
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
import { processElectronicInvoice, checkElectronicInvoicePermission } from '../services/electronicInvoiceService';
import { FaqMiningService } from '../services/faqMiningService';
import { testAlegraConnection } from '../services/alegraService';
import { testSiigoConnection } from '../services/siigoService';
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
import { authRateLimiter, seedRateLimiter } from '../middlewares/rateLimiter';

export function registerClinicalAndAppointmentsRoutes(app: Express) {
// --- SAAS OPTICA: FÓRMULAS Y RECETAS OFTÁLMICAS ---
// Obtener historial de fórmulas del cliente
app.get('/api/clients/:clientId/formulas', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { customerId } = req.query;

    let query = `
      SELECT f.id, f.customer_id, c.name as customer_name, c.last_name as customer_last_name, 
             c.document_number as customer_document_number, c.phone as customer_phone, 
             f.od_sphere, f.od_cylinder, f.od_axis, f.od_addition, 
             f.oi_sphere, f.oi_cylinder, f.oi_axis, f.oi_addition, 
             f.dp_distance, f.height, f.notes, f.created_at 
      FROM formulas f 
      JOIN crm_customers c ON f.customer_id = c.id 
      WHERE f.client_id = $1
    `;
    const params: any[] = [clientId];

    if (customerId) {
      query += ` AND f.customer_id = $2`;
      params.push(customerId);
    }

    query += ` ORDER BY f.created_at DESC`;

    const result = await pool.query(query, params);
    res.json({ success: true, formulas: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Guardar nueva fórmula oftálmica
app.post('/api/clients/:clientId/formulas', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { 
      customerId, 
      odSphere, odCylinder, odAxis, odAddition, 
      oiSphere, oiCylinder, oiAxis, oiAddition, 
      dpDistance, height, notes 
    } = req.body;

    if (!customerId) {
      return res.status(400).json({ success: false, error: 'Falta seleccionar el cliente.' });
    }

    const result = await pool.query(`
      INSERT INTO formulas (
        client_id, customer_id, 
        od_sphere, od_cylinder, od_axis, od_addition, 
        oi_sphere, oi_cylinder, oi_axis, oi_addition, 
        dp_distance, height, notes
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING id, created_at
    `, [
      clientId, 
      customerId, 
      odSphere || null, 
      odCylinder || null, 
      odAxis || null, 
      odAddition || null, 
      oiSphere || null, 
      oiCylinder || null, 
      oiAxis || null, 
      oiAddition || null, 
      dpDistance || null, 
      height || null, 
      notes || null
    ]);

    res.status(201).json({ success: true, message: 'Fórmula guardada exitosamente.', data: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Eliminar una fórmula
app.delete('/api/clients/:clientId/formulas/:formulaId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, formulaId } = req.params;
    const result = await pool.query(
      `DELETE FROM formulas WHERE client_id = $1 AND id = $2 RETURNING id`,
      [clientId, formulaId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Fórmula no encontrada.' });
    }

    res.json({ success: true, message: 'Fórmula eliminada exitosamente.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Utilidades locales para fechas/hora sin UTC
const timeToMinutes = (time: string): number => {
  if (!time) return 0;
  const [hours, minutes] = time.split(':').map(Number);
  return (hours || 0) * 60 + (minutes || 0);
};

const minutesToTime = (totalMinutes: number): string => {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

// Obtener citas / agenda de un cliente (soporta opcionalmente filtro ?date=YYYY-MM-DD)
app.get('/api/clients/:clientId/appointments', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { date } = req.query; // Formato YYYY-MM-DD

    let query = `
      SELECT a.id, a.customer_name, a.customer_phone, a.customer_document_number, a.crm_customer_id, 
             to_char(a.appointment_date, 'YYYY-MM-DD"T"HH24:MI:SS') as appointment_date, 
             a.status, a.visit_reason, a.visit_reason_details, a.created_at,
             c.name as crm_first_name, c.last_name as crm_last_name
      FROM appointments a
      LEFT JOIN crm_customers c ON a.crm_customer_id = c.id
      WHERE a.client_id = $1
    `;
    const params: any[] = [clientId];

    const dateStr = typeof date === 'string' ? date : undefined;
    if (dateStr) {
      query += ` AND DATE(a.appointment_date) = $2`;
      params.push(dateStr);
    }

    query += ` ORDER BY a.appointment_date ASC`;

    const result = await pool.query(query, params);
    res.json({ success: true, appointments: result.rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Obtener disponibilidad de horarios para una fecha dada (sin UTC, todo en tiempo local)
app.get('/api/clients/:clientId/appointments/availability', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { date } = req.query;

    if (!date || typeof date !== 'string') {
      return res.status(400).json({ success: false, error: 'El parámetro date es requerido (YYYY-MM-DD).' });
    }

    const settingsRes = await pool.query(
      `SELECT slot_duration_minutes, opening_time, closing_time, working_days
       FROM appointment_settings
       WHERE client_id = $1`,
      [clientId]
    );

    const settings = settingsRes.rows[0] || {
      slot_duration_minutes: 30,
      opening_time: '08:00:00',
      closing_time: '19:00:00'
    };

    const slotDuration = Number(settings.slot_duration_minutes || 30);
    const openingTime = settings.opening_time || '08:00:00';
    const closingTime = settings.closing_time || '19:00:00';

    // Agenda 100% abierta por defecto. El negocio tiene el control total de sus citas.
    // Solo se bloquea si el propio negocio registró un bloqueo manual explícito en appointment_schedule_blocks:
    const fullDayBlock = await pool.query(
      `SELECT reason FROM appointment_schedule_blocks
       WHERE client_id = $1 AND is_active = TRUE AND block_type = 'day' AND target_date = $2`,
      [clientId, date]
    );

    if (fullDayBlock.rows.length > 0) {
      return res.json({
        success: true,
        date,
        slotDurationMinutes: slotDuration,
        availableSlots: [],
        unavailableSlots: [],
        blocked: true,
        reason: fullDayBlock.rows[0].reason || 'Día bloqueado'
      });
    }

    const openingMinutes = timeToMinutes(openingTime);
    const closingMinutes = timeToMinutes(closingTime);
    const generatedSlots: string[] = [];

    for (let current = openingMinutes; current < closingMinutes; current += slotDuration) {
      const end = current + slotDuration;
      if (end > closingMinutes) break;
      generatedSlots.push(minutesToTime(current));
    }

    const occupiedRes = await pool.query(
      `SELECT to_char(appointment_date, 'HH24:MI') as slot_time
       FROM appointments
       WHERE client_id = $1
         AND DATE(appointment_date) = $2
         AND status IN ('scheduled', 'confirmed', 'completed')`,
      [clientId, date]
    );

    const occupiedSlots = new Set<string>(occupiedRes.rows.map(r => r.slot_time));

    const selectedDate = new Date(`${date}T00:00:00`);
    const dayOfWeek = selectedDate.getDay();
    const normalizedDay = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

    const blockRes = await pool.query(
      `SELECT start_time, end_time
       FROM appointment_schedule_blocks
       WHERE client_id = $1
         AND is_active = TRUE
         AND block_type = 'slot'
         AND (
           (target_date = $2)
           OR
           (target_date IS NULL AND day_of_week = $3)
         )`,
      [clientId, date, normalizedDay]
    );

    const blockedRanges: Array<{ start: number; end: number }> = [];
    for (const row of blockRes.rows) {
      blockedRanges.push({
        start: timeToMinutes(row.start_time),
        end: timeToMinutes(row.end_time)
      });
    }

    const availableSlots: string[] = [];
    const unavailableSlots: string[] = [];

    for (const slot of generatedSlots) {
      const startMinutes = timeToMinutes(slot);
      const endMinutes = startMinutes + slotDuration;
      const occupied = occupiedSlots.has(slot);
      const blocked = blockedRanges.some(range => startMinutes < range.end && endMinutes > range.start);

      if (occupied || blocked) {
        unavailableSlots.push(slot);
      } else {
        availableSlots.push(slot);
      }
    }

    res.json({
      success: true,
      date,
      slotDurationMinutes: slotDuration,
      availableSlots,
      unavailableSlots,
      blocked: false,
      reason: null
    });
  } catch (err: any) {
    console.error("[Appointments Availability] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Bloquear una franja o un día completo de la agenda
app.post('/api/clients/:clientId/appointments/blocks', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { blockType, targetDate, dayOfWeek, startTime, endTime, reason, isActive } = req.body;

    if (!blockType || !['day', 'slot'].includes(blockType)) {
      return res.status(400).json({ success: false, error: 'blockType debe ser "day" o "slot".' });
    }

    if (blockType === 'day' && !targetDate) {
      return res.status(400).json({ success: false, error: 'targetDate es requerido para un bloqueo de día completo.' });
    }

    if (blockType === 'slot' && (!targetDate && dayOfWeek === undefined)) {
      return res.status(400).json({ success: false, error: 'Debes enviar targetDate o dayOfWeek para bloquear una franja.' });
    }

    if (blockType === 'slot' && (!startTime || !endTime)) {
      return res.status(400).json({ success: false, error: 'startTime y endTime son requeridos para bloquear una franja.' });
    }

    const result = await pool.query(
      `INSERT INTO appointment_schedule_blocks (
        client_id, block_type, target_date, day_of_week, start_time, end_time, reason, is_active, created_by
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, TRUE), COALESCE($9, 'admin'))
      RETURNING *`,
      [
        clientId,
        blockType,
        targetDate || null,
        dayOfWeek !== undefined ? Number(dayOfWeek) : null,
        startTime || null,
        endTime || null,
        reason || 'Bloqueado por administración',
        isActive !== undefined ? Boolean(isActive) : true,
        (req as any).user?.username || 'admin'
      ]
    );

    res.status(201).json({ success: true, block: result.rows[0] });
  } catch (err: any) {
    console.error("[Appointment Blocks API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/clients/:clientId/appointments/blocks', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { date, activeOnly } = req.query;

    let query = `
      SELECT *
      FROM appointment_schedule_blocks
      WHERE client_id = $1
    `;
    const params: any[] = [clientId];

    if (date) {
      query += ` AND (target_date = $2 OR target_date IS NULL)`;
      params.push(date);
    }

    if (activeOnly !== undefined) {
      query += ` AND is_active = $${params.length + 1}`;
      params.push(activeOnly === 'true');
    }

    query += ` ORDER BY created_at DESC`;

    const result = await pool.query(query, params);
    res.json({ success: true, blocks: result.rows });
  } catch (err: any) {
    console.error("[Appointment Blocks List API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/clients/:clientId/appointments/blocks/:blockId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, blockId } = req.params;

    const result = await pool.query(
      `DELETE FROM appointment_schedule_blocks
       WHERE id = $1 AND client_id = $2
       RETURNING *`,
      [blockId, clientId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Bloqueo no encontrado.' });
    }

    res.json({ success: true, message: 'Bloqueo eliminado correctamente.' });
  } catch (err: any) {
    console.error("[Appointment Block Delete API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/clients/:clientId/appointments/:appointmentId/status', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, appointmentId } = req.params;
    const { status } = req.body;

    if (!status || !['scheduled', 'completed', 'cancelled', 'no_show'].includes(status)) {
      return res.status(400).json({
        success: false,
        error: 'status inválido. Debe ser scheduled, completed, cancelled o no_show.'
      });
    }

    const result = await pool.query(
      `UPDATE appointments
       SET status = $1
       WHERE id = $2 AND client_id = $3
       RETURNING id, status, customer_name, customer_phone, appointment_date`,
      [status, appointmentId, clientId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Cita no encontrada.' });
    }

    res.json({
      success: true,
      message: 'Estado actualizado correctamente.',
      appointment: result.rows[0]
    });
  } catch (err: any) {
    console.error("[Appointment Status Update API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- SAAS ERP: MANEJO MANUAL DE CITAS ---
// Crear cita manualmente
app.post('/api/clients/:clientId/appointments', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId } = req.params;
    const { 
      customer_document_number, 
      customer_name, 
      customer_phone, 
      appointment_date, 
      visit_reason, 
      visit_reason_details,
      crm_customer_id
    } = req.body;

    if (!appointment_date || !customer_document_number) {
      return res.status(400).json({ success: false, error: 'Fecha de cita y número de documento (cédula) son requeridos.' });
    }

    let finalName = customer_name;
    let finalPhone = customer_phone;
    let crmCustomerId = crm_customer_id || null;

    if (!crmCustomerId) {
      // 1. Buscar si el cliente ya existe en el CRM
      const customerRes = await pool.query(
        `SELECT id, name, last_name, phone FROM crm_customers WHERE client_id = $1 AND document_number = $2 LIMIT 1`,
        [clientId, customer_document_number]
      );

      if (customerRes.rows.length > 0) {
        const customer = customerRes.rows[0];
        finalName = customer.last_name ? `${customer.name} ${customer.last_name}` : customer.name;
        finalPhone = customer.phone;
        crmCustomerId = customer.id;
      } else {
        // Si no existe, y nos pasaron nombre y celular, crearlo automáticamente
        if (customer_name && customer_phone) {
          const cleanPhone = customer_phone.replace(/\D/g, '');
          // Intentar separar el nombre ingresado en nombre y apellido de forma simple
          const nameParts = customer_name.trim().split(' ');
          const name = nameParts[0] || '';
          const lastName = nameParts.slice(1).join(' ') || '';

          const newCustomerRes = await pool.query(
            `INSERT INTO crm_customers (client_id, name, last_name, document_number, phone)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, name, last_name, phone`,
            [clientId, name, lastName, customer_document_number, cleanPhone]
          );
          const newCust = newCustomerRes.rows[0];
          finalName = newCust.last_name ? `${newCust.name} ${newCust.last_name}` : newCust.name;
          finalPhone = newCust.phone;
          crmCustomerId = newCust.id;
        } else {
          return res.status(404).json({ 
            success: false, 
            error: 'Cliente no registrado. Por favor, proporciona el Nombre y Teléfono para darlo de alta en el sistema.' 
          });
        }
      }
    } else {
      // Obtener datos del CRM por ID
      const customerRes = await pool.query(
        `SELECT name, last_name, phone FROM crm_customers WHERE id = $1 LIMIT 1`,
        [crmCustomerId]
      );
      if (customerRes.rows.length > 0) {
        const customer = customerRes.rows[0];
        finalName = customer.last_name ? `${customer.name} ${customer.last_name}` : customer.name;
        finalPhone = customer.phone;
      }
    }

    // 1.5. Verificar conflicto de horario
    const conflictCheck = await pool.query(
      `SELECT id FROM appointments 
       WHERE client_id = $1 
         AND appointment_date = $2 
         AND status IN ('scheduled', 'confirmed') 
       LIMIT 1`,
      [clientId, appointment_date]
    );
    if (conflictCheck.rows.length > 0) {
      return res.status(400).json({ 
        success: false, 
        error: 'El horario seleccionado ya se encuentra reservado por otra cita.' 
      });
    }

    // 2. Insertar la cita
    const result = await pool.query(
      `INSERT INTO appointments (
        client_id, customer_name, customer_phone, appointment_date, status, 
        customer_document_number, crm_customer_id, visit_reason, visit_reason_details
      )
      VALUES ($1, $2, $3, $4, 'scheduled', $5, $6, $7, $8)
      RETURNING id, customer_name, customer_phone, to_char(appointment_date, 'YYYY-MM-DD"T"HH24:MI:SS') as appointment_date, status, customer_document_number, crm_customer_id, visit_reason, visit_reason_details`,
      [
        clientId, 
        finalName, 
        finalPhone, 
        appointment_date, 
        customer_document_number, 
        crmCustomerId, 
        visit_reason || 'examen_vista', 
        visit_reason_details || null
      ]
    );

    res.json({ success: true, appointment: result.rows[0] });
  } catch (err: any) {
    console.error("[Appointments API] Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Modificar cita
app.put('/api/clients/:clientId/appointments/:appointmentId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, appointmentId } = req.params;
    const { customer_name, customer_phone, appointment_date, status, visit_reason, visit_reason_details } = req.body;

    if (appointment_date && (status === 'scheduled' || status === 'confirmed' || !status)) {
      const conflictCheck = await pool.query(
        `SELECT id FROM appointments 
         WHERE client_id = $1 
           AND appointment_date = $2 
           AND id != $3 
           AND status IN ('scheduled', 'confirmed') 
         LIMIT 1`,
        [clientId, appointment_date, appointmentId]
      );
      if (conflictCheck.rows.length > 0) {
        return res.status(400).json({ 
          success: false, 
          error: 'El horario seleccionado ya se encuentra reservado por otra cita.' 
        });
      }
    }

    const result = await pool.query(
      `UPDATE appointments 
       SET customer_name = COALESCE($1, customer_name), 
           customer_phone = COALESCE($2, customer_phone), 
           appointment_date = COALESCE($3, appointment_date),
           status = COALESCE($4, status),
           visit_reason = COALESCE($5, visit_reason),
           visit_reason_details = COALESCE($6, visit_reason_details)
       WHERE id = $7 AND client_id = $8
       RETURNING id, customer_name, customer_phone, to_char(appointment_date, 'YYYY-MM-DD"T"HH24:MI:SS') as appointment_date, status, customer_document_number, crm_customer_id, visit_reason, visit_reason_details`,
      [customer_name, customer_phone, appointment_date, status, visit_reason, visit_reason_details, appointmentId, clientId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Cita no encontrada.' });
    }

    res.json({ success: true, appointment: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Eliminar/Cancelar cita
app.delete('/api/clients/:clientId/appointments/:appointmentId', authenticateToken as any, authorizeClientAccess as any, async (req: Request, res: Response) => {
  try {
    const { clientId, appointmentId } = req.params;
    const result = await pool.query(
      `DELETE FROM appointments WHERE id = $1 AND client_id = $2 RETURNING *`,
      [appointmentId, clientId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Cita no encontrada.' });
    }

    res.json({ success: true, message: 'Cita eliminada correctamente.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});



}
