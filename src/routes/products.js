const express = require('express');
const db = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const VALID_UNITS = new Set(['buc', 'kg', 'l', 'm']);

router.get('/', async (req, res, next) => {
  try {
    const { search, categoryId, lowStock, activeOnly } = req.query;
    const conditions = [];
    const params = [];

    if (activeOnly === 'true') {
      conditions.push('p.is_active = TRUE');
    }
    if (categoryId) {
      params.push(Number(categoryId));
      conditions.push(`p.category_id = $${params.length}`);
    }
    if (lowStock === 'true') {
      conditions.push('p.is_active = TRUE AND p.stock < p.min_stock');
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      conditions.push(
        `(p.name ILIKE $${params.length} OR COALESCE(p.barcode, '') ILIKE $${params.length})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await db.query(
      `SELECT p.id, p.barcode, p.name, p.category_id, c.name AS category_name,
              p.unit, p.sale_price::float8, p.purchase_price::float8, p.vat_rate::float8,
              p.stock::float8, p.min_stock::float8, p.is_active, p.created_at
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ${whereClause}
       ORDER BY p.is_active DESC, p.name ASC`,
      params
    );

    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID produs invalid.' });
    }
    const { rows } = await db.query(
      `SELECT p.*, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = $1`,
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Produsul nu a fost gasit.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

function parseProductPayload(body) {
  const name = String(body?.name || '').trim();
  const barcode = body?.barcode ? String(body.barcode).trim() : null;
  const categoryId = Number(body?.category_id);
  const unit = String(body?.unit || 'buc').trim();
  const salePrice = Number(body?.sale_price);
  const purchasePrice = Number(body?.purchase_price ?? 0);
  const vatRate = Number(body?.vat_rate ?? 11);
  const stock = Number(body?.stock ?? 0);
  const minStock = Number(body?.min_stock ?? 0);
  const isActive = body?.is_active !== undefined ? Boolean(body.is_active) : true;

  if (!name || !Number.isInteger(categoryId) || categoryId <= 0) {
    return { error: 'Numele produsului si categoria sunt obligatorii.' };
  }
  if (!VALID_UNITS.has(unit)) {
    return { error: 'Unitatea de masura trebuie sa fie buc, kg, l sau m.' };
  }
  if (
    Number.isNaN(salePrice) || salePrice < 0 ||
    Number.isNaN(purchasePrice) || purchasePrice < 0 ||
    Number.isNaN(vatRate) || vatRate < 0 ||
    Number.isNaN(stock) || stock < 0 ||
    Number.isNaN(minStock) || minStock < 0
  ) {
    return { error: 'Preturile, TVA-ul si stocurile trebuie sa fie numere >= 0.' };
  }

  return {
    data: {
      barcode,
      name,
      categoryId,
      unit,
      salePrice,
      purchasePrice,
      vatRate,
      stock,
      minStock,
      isActive
    }
  };
}

router.post('/', requireRole('admin', 'gestionar'), async (req, res, next) => {
  try {
    const parsed = parseProductPayload(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }
    const d = parsed.data;
    const { rows } = await db.query(
      `INSERT INTO products
       (barcode, name, category_id, unit, sale_price, purchase_price, vat_rate, stock, min_stock, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [d.barcode, d.name, d.categoryId, d.unit, d.salePrice, d.purchasePrice, d.vatRate, d.stock, d.minStock, d.isActive]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', requireRole('admin', 'gestionar'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID produs invalid.' });
    }
    const parsed = parseProductPayload(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }
    const d = parsed.data;
    const { rows } = await db.query(
      `UPDATE products
       SET barcode = $1, name = $2, category_id = $3, unit = $4,
           sale_price = $5, purchase_price = $6, vat_rate = $7,
           stock = $8, min_stock = $9, is_active = $10
       WHERE id = $11
       RETURNING *`,
      [d.barcode, d.name, d.categoryId, d.unit, d.salePrice, d.purchasePrice, d.vatRate, d.stock, d.minStock, d.isActive, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Produsul nu a fost gasit.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireRole('admin', 'gestionar'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID produs invalid.' });
    }

    const refCheck = await db.query(
      `SELECT
         EXISTS(SELECT 1 FROM sale_items WHERE product_id = $1) AS has_sales,
         EXISTS(SELECT 1 FROM stock_receipts WHERE product_id = $1) AS has_receipts`,
      [id]
    );

    if (refCheck.rows[0].has_sales || refCheck.rows[0].has_receipts) {
      const { rows } = await db.query(
        'UPDATE products SET is_active = FALSE WHERE id = $1 RETURNING id, name, is_active',
        [id]
      );
      if (rows.length === 0) {
        return res.status(404).json({ error: 'Produsul nu a fost gasit.' });
      }
      return res.json({
        message: 'Produsul are istoric de vanzari/receptii si a fost dezactivat (arhivat).',
        archived: true,
        product: rows[0]
      });
    }

    const { rowCount } = await db.query('DELETE FROM products WHERE id = $1', [id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Produsul nu a fost gasit.' });
    }
    return res.json({ message: 'Produs sters definitiv.', archived: false });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
