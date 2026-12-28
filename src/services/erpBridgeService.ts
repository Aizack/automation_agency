import { pool } from '../database/postgres';
import { getEffectiveTenantPlan } from './subscriptionService';
import { getTenantLocalDateStr, getTenantLocalYearMonth } from '../utils/dateTime';

function last10Digits(raw?: string | null): string {
  return String(raw || '').replace(/\D/g, '').slice(-10);
}

export class ERPBridgeService {
  /**
   * Consulta el inventario del ERP para un cliente específico.
   */
  static async consultarInventario(clientId: string, params: { sku?: string; busqueda?: string }) {
    try {
      let query = `SELECT sku, name, description, price, stock, category
                   FROM products
                   WHERE client_id = $1`;
      const queryParams: any[] = [clientId];

      if (params.sku) {
        query += ` AND LOWER(sku) = LOWER($2)`;
        queryParams.push(params.sku);
      } else if (params.busqueda) {
        query += ` AND (LOWER(name) LIKE LOWER($2) OR LOWER(description) LIKE LOWER($2) OR LOWER(sku) LIKE LOWER($2))`;
        queryParams.push(`%${params.busqueda}%`);
      }

      query += ` ORDER BY stock DESC, name ASC LIMIT 12`;
      const res = await pool.query(query, queryParams);

      if (res.rows.length === 0) {
        return { success: true, count: 0, items: [], message: 'No se encontraron productos coincidentes en el inventario.' };
      }

      return {
        success: true,
        count: res.rows.length,
        items: res.rows.map((row) => ({
          sku: row.sku,
          nombre: row.name,
          descripcion: row.description,
          precio: Number(row.price),
          stock: Number(row.stock || 0),
          categoria: row.category,
        })),
      };
    } catch (error: any) {
      console.error('[ERPBridge] Error al consultar inventario:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Consulta estado de cuenta / cartera real usando `customer_document_number`
   * e `invoice_installments`, restringido por `senderPhone` cuando quien consulta NO es admin verificado.
   */
  static async consultarEstadoCuenta(
    clientId: string,
    params: { clienteName?: string; documentNumber?: string; senderPhone?: string; isVerifiedAdmin?: boolean }
  ) {
    try {
      const isAdmin = Boolean(params.isVerifiedAdmin);
      const phone10 = last10Digits(params.senderPhone);

      if (!isAdmin && !phone10) {
        return {
          success: false,
          error: 'Por privacidad, consulta tu estado de cuenta desde tu número de WhatsApp registrado.',
        };
      }

      let query = `
        SELECT i.id,
               i.invoice_number,
               i.customer_name,
               i.customer_document_number,
               i.customer_phone,
               i.total_amount,
               GREATEST(
                 0,
                 i.total_amount - COALESCE(
                   (SELECT SUM(ii.paid_amount) FROM invoice_installments ii WHERE ii.invoice_id = i.id),
                   CASE WHEN i.status = 'paid' THEN i.total_amount ELSE 0 END
                 )
               )::numeric AS balance_due,
               i.due_date,
               i.status
        FROM invoices i
        WHERE i.client_id = $1
          AND COALESCE(i.document_type, 'FV') != 'DS'
          AND i.invoice_number NOT LIKE 'DS-%'
          AND i.status NOT IN ('cancelled', 'annulled', 'anulada')`;

      const queryParams: any[] = [clientId];

      if (!isAdmin) {
        queryParams.push(phone10);
        query += ` AND RIGHT(REGEXP_REPLACE(COALESCE(i.customer_phone, ''), '\D', '', 'g'), 10) = $${queryParams.length}`;
      }

      if (params.documentNumber) {
        queryParams.push(params.documentNumber.trim());
        query += ` AND i.customer_document_number = $${queryParams.length}`;
      } else if (params.clienteName && isAdmin) {
        queryParams.push(`%${params.clienteName.trim()}%`);
        query += ` AND LOWER(i.customer_name) LIKE LOWER($${queryParams.length})`;
      }

      query += ` ORDER BY i.created_at DESC LIMIT 10`;
      const res = await pool.query(query, queryParams);

      if (res.rows.length === 0) {
        return { success: true, count: 0, invoices: [], message: 'No se encontraron facturas ni registros de cartera asociados.' };
      }

      return {
        success: true,
        count: res.rows.length,
        invoices: res.rows.map((row) => ({
          id: row.id,
          numeroFactura: row.invoice_number,
          cliente: row.customer_name,
          montoTotal: Number(row.total_amount),
          saldoPendiente: Number(row.balance_due),
          fechaVencimiento: row.due_date,
          estado: row.status,
        })),
      };
    } catch (error: any) {
      console.error('[ERPBridge] Error al consultar estado de cuenta:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Blinda el reporte de pagos:
   * - Clientes finales NUNCA alteran el estado financiero ni saldo: solo se registra la notificación para validación humana o pasarela Bold.
   * - Administradores verificados operan sobre cuotas reales / aprobación auditada, sin tocar columnas inexistentes.
   */
  static async reportarPago(
    clientId: string,
    params: { invoiceNumber: string; montoPagado: number; senderPhone?: string; isVerifiedAdmin?: boolean }
  ) {
    try {
      const invRes = await pool.query(
        `SELECT i.id, i.invoice_number, i.customer_name, i.customer_phone, i.total_amount, i.status,
                GREATEST(0, i.total_amount - COALESCE((SELECT SUM(ii.paid_amount) FROM invoice_installments ii WHERE ii.invoice_id = i.id), 0))::numeric AS pending_balance
         FROM invoices i
         WHERE i.client_id = $1 AND LOWER(i.invoice_number) = LOWER($2)
         LIMIT 1`,
        [clientId, params.invoiceNumber]
      );

      if (invRes.rows.length === 0) {
        return { success: false, error: `La factura '${params.invoiceNumber}' no fue encontrada.` };
      }

      const inv = invRes.rows[0];
      const monto = Number(params.montoPagado || 0);
      if (!Number.isFinite(monto) || monto <= 0) {
        return { success: false, error: 'El monto reportado debe ser mayor a cero.' };
      }

      // Seguridad P0: un cliente final por WhatsApp jamás marca una factura como 'paid' sin comprobante/webhook validado
      if (!params.isVerifiedAdmin) {
        return {
          success: true,
          pendingVerification: true,
          invoiceNumber: inv.invoice_number,
          montoReportado: monto,
          message:
            `📸 Recibimos tu aviso de pago por $${monto.toLocaleString('es-CO')} COP para la factura *${inv.invoice_number}*. Por seguridad, envíanos la **foto o captura del comprobante** por este chat para que nuestro equipo lo valide automáticamente.`,
        };
      }

      return {
        success: true,
        pendingVerification: false,
        requiresConfirmation: true,
        invoiceId: inv.id,
        invoiceNumber: inv.invoice_number,
        cliente: inv.customer_name,
        saldoActual: Number(inv.pending_balance || inv.total_amount),
        montoSugerido: monto,
        message:
          `Factura *${inv.invoice_number}* (${inv.customer_name}) localizada. Saldo pendiente actual: $${Number(inv.pending_balance || inv.total_amount).toLocaleString('es-CO')} COP. Para aplicar el abono contable o aprobar con trazabilidad, confirma desde el módulo de Cartera o envía link de pago Bold.`,
      };
    } catch (error: any) {
      console.error('[ERPBridge] Error al reportar pago:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Asigna una tarea real en `employee_tasks` (SOLO administradores verificados).
   */
  static async asignarTarea(
    clientId: string,
    params: {
      titulo: string;
      descripcion?: string;
      nombreEmpleado?: string;
      rolEmpleado?: string;
      diasPlazo?: number;
      isVerifiedAdmin?: boolean;
    }
  ) {
    if (!params.isVerifiedAdmin) {
      return { success: false, error: 'Acción restringida exclusivamente a administradores verificados.' };
    }

    try {
      const empSearch = params.nombreEmpleado
        ? await pool.query(
            `SELECT id, name FROM employees WHERE client_id = $1 AND is_active = TRUE AND LOWER(CONCAT(name, ' ', COALESCE(last_name, ''))) LIKE LOWER($2) LIMIT 1`,
            [clientId, `%${params.nombreEmpleado.trim()}%`]
          )
        : params.rolEmpleado
          ? await pool.query(
              `SELECT id, name FROM employees WHERE client_id = $1 AND is_active = TRUE AND LOWER(role) LIKE LOWER($2) LIMIT 1`,
              [clientId, `%${params.rolEmpleado.trim()}%`]
            )
          : await pool.query(
              `SELECT id, name FROM employees WHERE client_id = $1 AND is_active = TRUE ORDER BY created_at ASC LIMIT 1`,
              [clientId]
            );

      if (empSearch.rows.length === 0) {
        return { success: false, error: 'No se encontró un empleado activo para asignar la tarea.' };
      }

      const emp = empSearch.rows[0];
      const plazo = Math.max(1, Number(params.diasPlazo || 1));
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + plazo);

      const res = await pool.query(
        `INSERT INTO employee_tasks (client_id, employee_id, title, description, due_date, status, created_by_name, task_type, created_at)
         VALUES ($1, $2, $3, $4, $5, 'pendiente', 'Administrador WhatsApp', 'tarea', NOW())
         RETURNING id`,
        [clientId, emp.id, params.titulo, params.descripcion || '', dueDate]
      );

      return {
        success: true,
        taskId: res.rows[0].id,
        titulo: params.titulo,
        asignadoA: emp.name,
        fechaEntrega: getTenantLocalDateStr('America/Bogota', dueDate),
      };
    } catch (error: any) {
      console.error('[ERPBridge] Error al asignar tarea:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Consulta estado de domicilio real usando `deliveries`, `invoices` y `employees`,
   * validando propiedad por `senderPhone` si no es administrador verificado.
   */
  static async consultarDomicilio(
    clientId: string,
    params: { invoiceNumber?: string; orderId?: string; senderPhone?: string; isVerifiedAdmin?: boolean }
  ) {
    try {
      const isAdmin = Boolean(params.isVerifiedAdmin);
      const phone10 = last10Digits(params.senderPhone);

      if (!isAdmin && !phone10) {
        return { success: false, error: 'Se requiere teléfono verificado del cliente para consultar el envío.' };
      }

      let query = `
        SELECT d.id,
               i.invoice_number,
               d.status,
               CONCAT(e.name, ' ', COALESCE(e.last_name, '')) AS driver_name,
               e.phone AS driver_phone,
               d.address,
               d.created_at
        FROM deliveries d
        LEFT JOIN invoices i ON d.invoice_id = i.id
        LEFT JOIN employees e ON d.delivery_guy_id = e.id
        WHERE d.client_id = $1`;
      const queryParams: any[] = [clientId];

      if (!isAdmin) {
        queryParams.push(phone10);
        query += ` AND (
          RIGHT(REGEXP_REPLACE(COALESCE(d.recipient_phone, ''), '\D', '', 'g'), 10) = $${queryParams.length}
          OR RIGHT(REGEXP_REPLACE(COALESCE(i.customer_phone, ''), '\D', '', 'g'), 10) = $${queryParams.length}
        )`;
      }

      if (params.invoiceNumber) {
        queryParams.push(params.invoiceNumber.trim());
        query += ` AND LOWER(COALESCE(i.invoice_number, '')) = LOWER($${queryParams.length})`;
      } else if (params.orderId && /^[0-9a-f-]{36}$/i.test(params.orderId)) {
        queryParams.push(params.orderId);
        query += ` AND d.id = $${queryParams.length}`;
      }

      query += ` ORDER BY d.created_at DESC LIMIT 1`;
      const res = await pool.query(query, queryParams);

      if (res.rows.length === 0) {
        return { success: true, count: 0, message: 'No se encontró un registro de envío asociado a tu cuenta.' };
      }

      const delivery = res.rows[0];
      return {
        success: true,
        deliveryId: delivery.id,
        factura: delivery.invoice_number || 'Sin factura',
        estadoEnvio: delivery.status,
        repartidor: String(delivery.driver_name || '').trim() || 'Sin asignar',
        telefonoRepartidor: delivery.driver_phone || 'N/A',
        direccion: delivery.address,
        ultimaActualizacion: delivery.created_at,
      };
    } catch (error: any) {
      console.error('[ERPBridge] Error al consultar domicilio:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Modo Dueño por WhatsApp (Esencial: ventas/caja/stock/citas del día; Crecimiento/Escala: + multisede/cartera vencida).
   */
  static async consultarResumenNegocio(
    clientId: string,
    params: { tipo?: 'ventas_hoy' | 'caja' | 'citas_hoy' | 'cartera_vencida' | 'multisede' | 'general'; isVerifiedAdmin?: boolean }
  ) {
    if (!params.isVerifiedAdmin) {
      return { success: false, error: 'Solo los dueños o administradores verificados pueden consultar métricas internas.' };
    }

    try {
      const clientInfo = await pool.query(
        `SELECT id, name, plan_tier, timezone, parent_client_id FROM clients WHERE id = $1 LIMIT 1`,
        [clientId]
      );
      const row = clientInfo.rows[0];
      if (!row) return { success: false, error: 'Negocio no encontrado.' };

      const tz = row.timezone || 'America/Bogota';
      const todayStr = getTenantLocalDateStr(tz);
      const plan = await getEffectiveTenantPlan(clientId);

      const [salesRes, shiftRes, apptsRes, lowStockRes, readyLabRes, pendingDelivRes] = await Promise.all([
        pool.query(
          `SELECT COUNT(*)::int AS count,
                  COALESCE(SUM(total_amount), 0)::numeric AS total,
                  COUNT(*) FILTER (
                    WHERE COALESCE(electronic_status, 'draft') IN ('accepted', 'transmitted', 'validated')
                       OR NULLIF(COALESCE(cufe, ''), '') IS NOT NULL
                  )::int AS dian_transmitidas,
                  COUNT(*) FILTER (
                    WHERE COALESCE(electronic_status, 'draft') IN ('pending_dian', 'rejected', 'error')
                  )::int AS dian_pendientes
           FROM invoices
           WHERE client_id = $1
             AND COALESCE(document_type, 'FV') = 'FV'
             AND invoice_number NOT LIKE 'DS-%'
             AND status NOT IN ('cancelled', 'annulled', 'anulada')
             AND TO_CHAR((created_at AT TIME ZONE 'UTC') AT TIME ZONE $2, 'YYYY-MM-DD') = $3`,
          [clientId, tz, todayStr]
        ),
        pool.query(
          `SELECT status, initial_cash, total_cash_sales, cash_expenses, COALESCE(cash_transfers, 0) AS cash_transfers, expected_cash, actual_cash, COALESCE(cash_difference, 0) AS cash_difference, start_time
           FROM cash_shifts
           WHERE client_id = $1
           ORDER BY start_time DESC LIMIT 1`,
          [clientId]
        ),
        pool.query(
          `SELECT customer_name, TO_CHAR(appointment_date, 'HH24:MI') AS hora, status
           FROM appointments
           WHERE client_id = $1 AND TO_CHAR(appointment_date, 'YYYY-MM-DD') = $2
             AND status IN ('scheduled', 'confirmed')
           ORDER BY appointment_date ASC LIMIT 10`,
          [clientId, todayStr]
        ),
        pool.query(
          `SELECT name, stock, min_stock FROM products WHERE client_id = $1 AND stock <= COALESCE(min_stock, 5) ORDER BY stock ASC LIMIT 8`,
          [clientId]
        ),
        pool.query(
          `SELECT COUNT(*)::int AS count FROM lab_jobs WHERE client_id = $1 AND status IN ('received', 'ready')`,
          [clientId]
        ).catch(() => ({ rows: [{ count: 0 }] })),
        pool.query(
          `SELECT COUNT(*)::int AS count FROM deliveries WHERE client_id = $1 AND status IN ('pending', 'ready', 'in_transit', 'dispatched')`,
          [clientId]
        ).catch(() => ({ rows: [{ count: 0 }] })),
      ]);

      const result: Record<string, any> = {
        success: true,
        fecha: todayStr,
        negocio: row.name,
        plan: plan.planTier,
        ventasHoy: {
          cantidad: Number(salesRes.rows[0]?.count || 0),
          totalCop: Number(salesRes.rows[0]?.total || 0),
          dianTransmitidasHoy: Number(salesRes.rows[0]?.dian_transmitidas || 0),
          pendientesDianHoy: Number(salesRes.rows[0]?.dian_pendientes || 0),
        },
        cajaActual: shiftRes.rows[0] || null,
        citasHoy: apptsRes.rows,
        stockBajo: lowStockRes.rows,
        pendientesEntrega: {
          trabajosListosEntrega: Number(readyLabRes.rows[0]?.count || 0),
          domiciliosEnCurso: Number(pendingDelivRes.rows[0]?.count || 0),
        },
      };

      if (plan.features.owner_wa_advanced) {
        const overdueRes = await pool.query(
          `SELECT COUNT(DISTINCT i.id)::int AS facturas, COALESCE(SUM(ii.amount - ii.paid_amount), 0)::numeric AS saldo_vencido
           FROM invoice_installments ii
           JOIN invoices i ON ii.invoice_id = i.id
           WHERE i.client_id = $1 AND ii.status != 'paid' AND ii.due_date < NOW()`,
          [clientId]
        );
        result.carteraVencida = overdueRes.rows[0];

        if (plan.features.multi_sede_same_nit) {
          const rootId = row.parent_client_id || row.id;
          const branchSales = await pool.query(
            `SELECT c.id, COALESCE(c.branch_name, c.name) AS sede,
                    COUNT(i.id)::int AS facturas, COALESCE(SUM(i.total_amount), 0)::numeric AS total_hoy
             FROM clients c
             LEFT JOIN invoices i ON i.client_id = c.id
               AND COALESCE(i.document_type, 'FV') = 'FV'
               AND i.invoice_number NOT LIKE 'DS-%'
               AND i.status NOT IN ('cancelled', 'annulled', 'anulada')
               AND TO_CHAR((i.created_at AT TIME ZONE 'UTC') AT TIME ZONE $2, 'YYYY-MM-DD') = $3
             WHERE c.id = $1 OR c.parent_client_id = $1
             GROUP BY c.id, c.branch_name, c.name`,
            [rootId, tz, todayStr]
          );
          result.ventasMultiSedeHoy = branchSales.rows;
        }
      }

      if (clientId === 'admin') {
        const [tenantsRes, alertsRes, ticketsRes] = await Promise.all([
          pool.query(
            `SELECT COUNT(*)::int AS total,
                    COUNT(*) FILTER (WHERE status = 'active' AND id <> 'admin')::int AS activas
             FROM clients WHERE id <> 'admin'`
          ).catch(() => ({ rows: [{ total: 0, activas: 0 }] })),
          pool.query(
            `SELECT COUNT(*)::int AS open_alerts FROM system_alerts WHERE is_resolved = FALSE`
          ).catch(() => ({ rows: [{ open_alerts: 0 }] })),
          pool.query(
            `SELECT COUNT(*)::int AS open_tickets FROM support_tickets WHERE status IN ('open', 'in_progress', 'escalated_human')`
          ).catch(() => ({ rows: [{ open_tickets: 0 }] })),
        ]);
        result.plataformaSaaS = {
          tiendasTotales: Number(tenantsRes.rows[0]?.total || 0),
          tiendasActivas: Number(tenantsRes.rows[0]?.activas || 0),
          alertasSistemaAbiertas: Number(alertsRes.rows[0]?.open_alerts || 0),
          ticketsSoporteAbiertos: Number(ticketsRes.rows[0]?.open_tickets || 0),
        };
      }

      return result;
    } catch (error: any) {
      console.error('[ERPBridge] Error en resumen dueño:', error);
      return { success: false, error: error.message };
    }
  }
}
