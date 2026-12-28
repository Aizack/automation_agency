import { pool } from '../database/postgres';
import { seedAccountingAccountsForClient } from '../data/pucColombiaSeed';
import { getTenantLocalDateStr, getTenantLocalYearMonth } from '../utils/dateTime';

export interface JournalLineInput {
  puc_code: string;
  debit: number;
  credit: number;
  cost_center_id?: string | null;
  third_party_name?: string | null;
  third_party_doc_type?: string | null;
  third_party_doc_number?: string | null;
  third_party_dv?: string | null;
  base_amount?: number;
  tax_amount?: number;
  line_notes?: string | null;
}

export async function isPeriodLocked(clientId: string, periodMonthYear: string): Promise<boolean> {
  if (!clientId || !periodMonthYear) return false;
  const res = await pool.query(
    `SELECT is_locked FROM accounting_period_locks WHERE client_id = $1 AND period_month_year = $2 LIMIT 1`,
    [clientId, periodMonthYear]
  );
  return Boolean(res.rows[0]?.is_locked);
}

/**
 * Asegura la subcuenta auxiliar bajo 1110 (corriente) o 1120 (ahorros/nequi/daviplata) para una cuenta bancaria.
 */
export async function ensureBankSubaccountForBank(params: {
  clientId: string;
  bankAccountId: string;
  bankName: string;
  accountType: string;
  accountNumber: string;
}): Promise<string> {
  const { clientId, bankAccountId, bankName, accountType, accountNumber } = params;

  const accCountRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM accounting_accounts WHERE client_id = $1`,
    [clientId]
  );
  if (Number(accCountRes.rows[0]?.cnt || 0) === 0) {
    await seedAccountingAccountsForClient(clientId);
  }

  // Verificar si ya existe auxiliar vinculada a esta cuenta
  const existingRes = await pool.query(
    `SELECT puc_code FROM accounting_accounts
     WHERE client_id = $1 AND linked_entity_type = 'business_bank_account' AND linked_entity_id = $2
     LIMIT 1`,
    [clientId, bankAccountId]
  );
  if (existingRes.rows.length > 0) {
    const existingCode = String(existingRes.rows[0].puc_code);
    await pool.query(
      `UPDATE accounting_accounts SET name = $1, is_active = TRUE WHERE client_id = $2 AND puc_code = $3`,
      [`${bankName} (${accountType} *${accountNumber.slice(-4)})`, clientId, existingCode]
    );
    return existingCode;
  }

  const isCorriente = String(accountType || '').toLowerCase().includes('corriente');
  const parentCode = isCorriente ? '111005' : '112005';

  // Generar subcuenta auxiliar de nivel 5 (ej. 11100501 / 11200501)
  const siblingsRes = await pool.query(
    `SELECT puc_code FROM accounting_accounts WHERE client_id = $1 AND parent_code = $2 ORDER BY puc_code ASC`,
    [clientId, parentCode]
  );
  let seq = 1;
  const used = new Set(siblingsRes.rows.map((r: any) => String(r.puc_code)));
  while (used.has(`${parentCode}${String(seq).padStart(2, '0')}`)) {
    seq += 1;
  }
  const newPucCode = `${parentCode}${String(seq).padStart(2, '0')}`;
  const label = `${bankName} (${accountType} *${accountNumber.slice(-4)})`;

  await pool.query(
    `INSERT INTO accounting_accounts (
       client_id, puc_code, name, account_class, level, allows_entries, nature,
       financial_statement, parent_code, account_use, niif_reference,
       requires_third_party, requires_cost_center, is_reconcilable, tax_category,
       category_key, linked_entity_type, linked_entity_id, is_system, is_active
     ) VALUES (
       $1, $2, $3, 1, 5, TRUE, 'debito',
       'balance_general', $4, 'bancos', 'NIIF PYMES Sec. 7 Efectivo en bancos',
       FALSE, FALSE, TRUE, 'no_aplica',
       'bancos', 'business_bank_account', $5, TRUE, TRUE
     )
     ON CONFLICT (client_id, puc_code) DO UPDATE SET
       name = EXCLUDED.name,
       linked_entity_type = 'business_bank_account',
       linked_entity_id = $5,
       is_active = TRUE`,
    [clientId, newPucCode, label, parentCode, bankAccountId]
  );

  await pool.query(
    `UPDATE business_bank_accounts SET puc_code = $1 WHERE id = $2 AND client_id = $3`,
    [newPucCode, bankAccountId, clientId]
  );

  return newPucCode;
}

export async function createJournalEntry(params: {
  clientId: string;
  costCenterId?: string | null;
  entryDate: string;
  sourceType: string;
  sourceId?: string | null;
  referenceDocType?: string | null;
  referenceDocId?: string | null;
  description: string;
  createdBy?: string | null;
  lines: JournalLineInput[];
  skipIfExists?: boolean;
}) {
  const { clientId, entryDate, sourceType, sourceId, description, createdBy, lines } = params;
  if (!lines || lines.length < 2) {
    throw new Error('Todo asiento contable debe tener al menos 2 líneas (partida doble).');
  }

  const totalDebit = Math.round(lines.reduce((acc, l) => acc + Number(l.debit || 0), 0) * 100) / 100;
  const totalCredit = Math.round(lines.reduce((acc, l) => acc + Number(l.credit || 0), 0) * 100) / 100;

  if (Math.abs(totalDebit - totalCredit) >= 0.01 || totalDebit <= 0) {
    throw new Error(`Asiento descuadrado: Débito ($${totalDebit}) != Crédito ($${totalCredit}).`);
  }

  const periodMonthYear = String(entryDate || getTenantLocalDateStr()).slice(0, 7);

  if (await isPeriodLocked(clientId, periodMonthYear)) {
    throw new Error(`El período contable ${periodMonthYear} está cerrado y no admite nuevos asientos.`);
  }

  // Asegurar catálogo PUC para el tenant antes de buscar metadatos de cuentas
  const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM accounting_accounts WHERE client_id = $1`, [clientId]);
  if (Number(cntRes.rows[0]?.cnt || 0) === 0) {
    await seedAccountingAccountsForClient(clientId);
  }

  const db = await pool.connect();
  try {
    await db.query('BEGIN');

    if (sourceId) {
      const existRes = await db.query(
        `SELECT id FROM accounting_entries
         WHERE client_id = $1 AND source_type = $2 AND source_id = $3 AND status = 'posted'
         LIMIT 1`,
        [clientId, sourceType, sourceId]
      );
      if (existRes.rows.length > 0) {
        if (params.skipIfExists !== false) {
          await db.query('COMMIT');
          return existRes.rows[0];
        }
      }
    }

    // Bloqueo transaccional por empresa para evitar colisión de consecutivos bajo concurrencia
    await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`cmp:${clientId}`]);

    const seqRes = await db.query(
      `SELECT GREATEST(
         COUNT(*)::int,
         COALESCE(MAX(NULLIF(regexp_replace(SPLIT_PART(entry_number, '-', 3), '[^0-9]', '', 'g'), '')::int), 0)
       ) AS max_seq
       FROM accounting_entries
       WHERE client_id = $1`,
      [clientId]
    );
    const nextSeq = Number(seqRes.rows[0]?.max_seq || 0) + 1;
    const entryNumber = `CMP-${periodMonthYear.replace('-', '')}-${String(nextSeq).padStart(5, '0')}`;

    const hdrRes = await db.query(
      `INSERT INTO accounting_entries (
         client_id, cost_center_id, entry_number, entry_date, period_month_year,
         source_type, source_id, reference_doc_type, reference_doc_id,
         description, total_debit, total_credit, status, created_by
       ) VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, $12, 'posted', $13)
       RETURNING *`,
      [
        clientId,
        params.costCenterId || clientId,
        entryNumber,
        entryDate,
        periodMonthYear,
        sourceType,
        sourceId || null,
        params.referenceDocType || null,
        params.referenceDocId || null,
        description,
        totalDebit,
        totalCredit,
        createdBy || 'Sistema ERP',
      ]
    );
    const entry = hdrRes.rows[0];

    for (const line of lines) {
      const accRes = await db.query(
        `SELECT name, allows_entries, dian_exogena_format, dian_exogena_concept, deductible_pct
         FROM accounting_accounts
         WHERE client_id = $1 AND puc_code = $2
         LIMIT 1`,
        [clientId, line.puc_code]
      );
      const acc = accRes.rows[0];
      if (!acc) {
        throw new Error(`La cuenta PUC '${line.puc_code}' no existe en el catálogo de esta empresa.`);
      }
      if (!acc.allows_entries) {
        throw new Error(`La cuenta PUC '${line.puc_code} - ${acc.name}' es agrupadora y no admite imputaciones directas.`);
      }

      await db.query(
        `INSERT INTO accounting_entry_lines (
           entry_id, client_id, cost_center_id, puc_code, account_name,
           dian_exogena_format, dian_concept_code, deductible_pct,
           third_party_name, third_party_doc_type, third_party_doc_number, third_party_dv,
           base_amount, tax_amount, debit, credit, line_notes
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
        [
          entry.id,
          clientId,
          line.cost_center_id || params.costCenterId || clientId,
          line.puc_code,
          acc.name,
          acc.dian_exogena_format || null,
          acc.dian_exogena_concept || null,
          Number(acc.deductible_pct ?? 100),
          line.third_party_name || null,
          line.third_party_doc_type || null,
          line.third_party_doc_number || null,
          line.third_party_dv || null,
          Number(line.base_amount || 0),
          Number(line.tax_amount || 0),
          Math.round(Number(line.debit || 0) * 100) / 100,
          Math.round(Number(line.credit || 0) * 100) / 100,
          line.line_notes || null,
        ]
      );
    }

    await db.query('COMMIT');
    return entry;
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
}

export async function reverseEntryForSource(params: {
  clientId: string;
  sourceType: string;
  sourceId: string;
  reason: string;
  createdBy?: string | null;
}) {
  const { clientId, sourceType, sourceId, reason, createdBy } = params;
  const origRes = await pool.query(
    `SELECT * FROM accounting_entries
     WHERE client_id = $1 AND source_type = $2 AND source_id = $3 AND status = 'posted'
     ORDER BY created_at DESC LIMIT 1`,
    [clientId, sourceType, sourceId]
  );
  if (origRes.rows.length === 0) return null;
  const orig = origRes.rows[0];

  const today = getTenantLocalDateStr();
  const currentPeriod = getTenantLocalYearMonth();
  if (await isPeriodLocked(clientId, currentPeriod)) {
    throw new Error(`El período ${currentPeriod} está cerrado; no se puede revertir el asiento.`);
  }

  const linesRes = await pool.query(
    `SELECT * FROM accounting_entry_lines WHERE entry_id = $1`,
    [orig.id]
  );
  if (linesRes.rows.length === 0) return null;

  const reversedLines: JournalLineInput[] = linesRes.rows.map((l: any) => ({
    puc_code: l.puc_code,
    debit: Number(l.credit || 0),
    credit: Number(l.debit || 0),
    cost_center_id: l.cost_center_id,
    third_party_name: l.third_party_name,
    third_party_doc_type: l.third_party_doc_type,
    third_party_doc_number: l.third_party_doc_number,
    third_party_dv: l.third_party_dv,
    base_amount: Number(l.base_amount || 0),
    tax_amount: Number(l.tax_amount || 0),
    line_notes: `Reversión (${reason}): ${l.line_notes || ''}`.trim(),
  }));

  const revEntry = await createJournalEntry({
    clientId,
    costCenterId: orig.cost_center_id,
    entryDate: today,
    sourceType: `${sourceType}_reversal`,
    sourceId: null,
    referenceDocType: orig.reference_doc_type || null,
    referenceDocId: orig.reference_doc_id || null,
    description: `Reversión de ${orig.entry_number} (${reason})`,
    createdBy: createdBy || 'Sistema ERP',
    lines: reversedLines,
    skipIfExists: false,
  });

  await pool.query(
    `UPDATE accounting_entries SET status = 'reversed', reversed_by_entry_id = $1 WHERE id = $2`,
    [revEntry.id, orig.id]
  );

  return revEntry;
}

export async function recordBankOpeningBalanceEntry(params: {
  clientId: string;
  bankAccountId: string;
  bankPucCode: string;
  bankName: string;
  initialBalance: number;
  entryDate?: string | null;
  createdBy?: string | null;
}) {
  if (params.initialBalance <= 0) return null;
  const existing = await pool.query(
    `SELECT id FROM accounting_entries
     WHERE client_id = $1 AND source_type = 'opening_balance' AND source_id = $2 AND status = 'posted'
     LIMIT 1`,
    [params.clientId, params.bankAccountId]
  );
  if (existing.rows.length > 0) return existing.rows[0];

  const effDate =
    params.entryDate && /^\d{4}-\d{2}-\d{2}/.test(params.entryDate)
      ? params.entryDate.slice(0, 10)
      : getTenantLocalDateStr('America/Bogota');
  return createJournalEntry({
    clientId: params.clientId,
    entryDate: effDate,
    sourceType: 'opening_balance',
    sourceId: params.bankAccountId,
    description: `Saldo inicial apertura cuenta bancaria ${params.bankName}`,
    createdBy: params.createdBy || 'Sistema ERP',
    lines: [
      { puc_code: params.bankPucCode, debit: params.initialBalance, credit: 0, line_notes: `Apertura ${params.bankName}` },
      { puc_code: '310505', debit: 0, credit: params.initialBalance, line_notes: `Contrapartida saldo inicial ${params.bankName}` },
    ],
  });
}
