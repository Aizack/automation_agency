import type { Pool, PoolClient } from 'pg';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(val: unknown): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

export interface IncomingVariantInput {
  id?: string | null;
  variant_name?: string | null;
  color_hex?: string | null;
  sku?: string | null;
  stock?: number | string | null;
  min_stock?: number | string | null;
  image_url?: string | null;
  formula?: string | null;
}

interface ExistingVariantRow {
  id: string;
  variant_name: string | null;
  sku: string | null;
}

/**
 * Sincroniza variantes de producto en PUT /products preservando los UUID existentes
 * para no romper facturas o cotizaciones abiertas en paralelo (FK invoice_items_variant_id_fkey).
 */
export async function syncProductVariantsPreservingIds(params: {
  db: Pool | PoolClient;
  productId: string;
  clientId: string;
  hasVariants: boolean;
  variants: IncomingVariantInput[];
  currentProductSku: string | null;
  isValidNumericSku: (sku?: string | null) => boolean;
}): Promise<void> {
  const { db, productId, clientId, hasVariants, variants, currentProductSku, isValidNumericSku } = params;

  if (!hasVariants) {
    await db.query(`DELETE FROM product_variants WHERE product_id = $1 AND client_id = $2`, [productId, clientId]);
    return;
  }

  const existingRes = await db.query(
    `SELECT id, variant_name, sku
     FROM product_variants
     WHERE product_id = $1 AND client_id = $2
     ORDER BY created_at ASC`,
    [productId, clientId]
  );

  const existingRows = existingRes.rows as ExistingVariantRow[];
  const usedExistingIds = new Set<string>();
  const retainedIds: string[] = [];
  let firstVariantSku: string | null = null;

  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const cleanName = String(v.variant_name || 'Variante').trim() || 'Variante';
    const cleanFormula = v.formula ? String(v.formula).trim() : null;
    const cleanStock = parseInt(String(v.stock ?? '0'), 10) || 0;
    const cleanMinStock = parseInt(String(v.min_stock ?? '1'), 10) || 1;
    const requestedId = isUuid(v.id) ? v.id.trim() : null;

    let matchedRow: ExistingVariantRow | undefined;
    if (requestedId) {
      matchedRow = existingRows.find((r) => r.id === requestedId && !usedExistingIds.has(r.id));
    }
    if (!matchedRow && isValidNumericSku(v.sku)) {
      const reqSku = String(v.sku).trim();
      matchedRow = existingRows.find((r) => !usedExistingIds.has(r.id) && String(r.sku || '').trim() === reqSku);
    }
    if (!matchedRow) {
      const normName = cleanName.toLowerCase();
      matchedRow = existingRows.find(
        (r) => !usedExistingIds.has(r.id) && String(r.variant_name || '').trim().toLowerCase() === normName
      );
    }

    let vSku = isValidNumericSku(v.sku)
      ? String(v.sku).trim()
      : matchedRow && isValidNumericSku(matchedRow.sku)
        ? String(matchedRow.sku).trim()
        : '';

    if (!vSku) {
      const seqRes = await db.query(`SELECT nextval('product_sku_seq')::TEXT AS next_sku`);
      vSku = String(seqRes.rows[0].next_sku);
    }
    if (i === 0) firstVariantSku = vSku;

    if (matchedRow) {
      usedExistingIds.add(matchedRow.id);
      retainedIds.push(matchedRow.id);
      await db.query(
        `UPDATE product_variants
         SET variant_name = $1, color_hex = $2, sku = $3, stock = $4, min_stock = $5, image_url = $6, formula = $7
         WHERE id = $8 AND client_id = $9`,
        [cleanName, v.color_hex || null, vSku, cleanStock, cleanMinStock, v.image_url || null, cleanFormula, matchedRow.id, clientId]
      );
    } else {
      const inserted = await db.query(
        `INSERT INTO product_variants (product_id, client_id, variant_name, color_hex, sku, stock, min_stock, image_url, formula)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [productId, clientId, cleanName, v.color_hex || null, vSku, cleanStock, cleanMinStock, v.image_url || null, cleanFormula]
      );
      if (inserted.rows[0]?.id) {
        retainedIds.push(String(inserted.rows[0].id));
      }
    }
  }

  if (retainedIds.length > 0) {
    await db.query(
      `DELETE FROM product_variants
       WHERE product_id = $1 AND client_id = $2 AND NOT (id = ANY($3::uuid[]))`,
      [productId, clientId, retainedIds]
    );
  } else {
    await db.query(`DELETE FROM product_variants WHERE product_id = $1 AND client_id = $2`, [productId, clientId]);
  }

  if (firstVariantSku && (!currentProductSku || currentProductSku === '')) {
    await db.query(`UPDATE products SET sku = $1 WHERE id = $2`, [firstVariantSku, productId]);
  }
}

/**
 * Resuelve un variant_id válido antes de insertar en invoice_items.
 * Si la variante fue regenerada/editada en paralelo por otro usuario, intenta re-encontrarla por nombre
 * o retorna null manteniendo variant_name para evitar error 500 por invoice_items_variant_id_fkey.
 */
export async function resolveSafeInvoiceVariantId(
  db: Pool | PoolClient,
  clientId: string,
  productId: string | null,
  rawVariantId: unknown,
  variantName?: string | null
): Promise<string | null> {
  const cleanVariantId = isUuid(rawVariantId) ? rawVariantId.trim() : null;
  if (cleanVariantId) {
    const check = await db.query(
      `SELECT id FROM product_variants WHERE id = $1 AND client_id = $2 LIMIT 1`,
      [cleanVariantId, clientId]
    );
    if (check.rows.length > 0) {
      return String(check.rows[0].id);
    }
  }

  if (isUuid(productId) && variantName && String(variantName).trim()) {
    const cleanVarName = String(variantName).trim();
    const byName = await db.query(
      `SELECT id FROM product_variants
       WHERE product_id = $1 AND client_id = $2 AND LOWER(TRIM(variant_name)) = LOWER(TRIM($3))
       LIMIT 1`,
      [productId, clientId, cleanVarName]
    );
    if (byName.rows.length > 0) {
      return String(byName.rows[0].id);
    }
  }

  return null;
}
