const express = require('express');
const db = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const { paymentMethod, status, customerId, limit = 100 } = req.query;
    const conditions = [];
    const params = [];

    if (paymentMethod && ['cash', 'card', 'credit'].includes(paymentMethod)) {
      params.push(paymentMethod);
      conditions.push(`s.payment_method = $${params.length}`);
    }
    if (status && ['completed', 'cancelled'].includes(status)) {
      params.push(status);
      conditions.push(`s.status = $${params.length}`);
    }
    if (customerId) {
      params.push(Number(customerId));
      conditions.push(`s.customer_id = $${params.length}`);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    params.push(safeLimit);

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await db.query(
      `SELECT s.id, s.customer_id, c.name AS customer_name,
              s.user_id, u.full_name AS seller_name,
              s.sold_at, s.payment_method, s.status, s.total::float8,
              (SELECT COUNT(*)::int FROM sale_items si WHERE si.sale_id = s.id) AS items_count
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
       JOIN users u ON u.id = s.user_id
       ${whereClause}
       ORDER BY s.sold_at DESC, s.id DESC
       LIMIT $${params.length}`,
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
      return res.status(400).json({ error: 'ID vanzare invalid.' });
    }

    const [saleRes, itemsRes] = await Promise.all([
      db.query(
        `SELECT s.id, s.customer_id, c.name AS customer_name,
                s.user_id, u.full_name AS seller_name,
                s.sold_at, s.payment_method, s.status, s.total::float8
         FROM sales s
         LEFT JOIN customers c ON c.id = s.customer_id
         JOIN users u ON u.id = s.user_id
         WHERE s.id = $1`,
        [id]
      ),
      db.query(
        `SELECT si.id, si.product_id, p.name AS product_name, p.unit,
                si.quantity::float8, si.unit_price::float8, si.vat_rate::float8,
                ROUND(si.quantity * si.unit_price, 2)::float8 AS line_total
         FROM sale_items si
         JOIN products p ON p.id = si.product_id
         WHERE si.sale_id = $1
         ORDER BY si.id ASC`,
        [id]
      )
    ]);

    if (saleRes.rows.length === 0) {
      return res.status(404).json({ error: 'Vanzarea nu a fost gasita.' });
    }

    return res.json({
      sale: saleRes.rows[0],
      items: itemsRes.rows
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireRole('admin', 'vanzator'), async (req, res, next) => {
  try {
    const paymentMethod = String(req.body?.payment_method || '');
    const customerId = req.body?.customer_id ? Number(req.body.customer_id) : null;
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    if (!['cash', 'card', 'credit'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Metoda de plata trebuie sa fie cash, card sau credit.' });
    }
    if (paymentMethod === 'credit' && (!customerId || !Number.isInteger(customerId))) {
      return res.status(400).json({ error: 'Vanzarea pe credit ("pe caiet") necesita selectarea unui client.' });
    }
    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'Bonul trebuie sa contina cel putin un produs.' });
    }

    // Agregam produsele duplicate din cos in ordine determinista pentru a evita deadlock
    const qtyByProduct = new Map();
    for (const item of rawItems) {
      const pid = Number(item.product_id);
      const qty = Number(item.quantity);
      if (!Number.isInteger(pid) || pid <= 0 || Number.isNaN(qty) || qty <= 0) {
        return res.status(400).json({ error: 'Fiecare produs trebuie sa aiba ID valid si cantitate > 0.' });
      }
      qtyByProduct.set(pid, (qtyByProduct.get(pid) || 0) + qty);
    }

    const sortedProductIds = Array.from(qtyByProduct.keys()).sort((a, b) => a - b);

    const createdSale = await db.withTransaction(async (client) => {
      const prodRes = await client.query(
        `SELECT id, name, sale_price::float8, vat_rate::float8, stock::float8, is_active
         FROM products
         WHERE id = ANY($1::int[])
         ORDER BY id ASC
         FOR UPDATE`,
        [sortedProductIds]
      );

      if (prodRes.rows.length !== sortedProductIds.length) {
        const err = new Error('Unul sau mai multe produse nu exista.');
        err.status = 404;
        throw err;
      }

      const productMap = new Map(prodRes.rows.map((p) => [p.id, p]));
      let total = 0;

      for (const pid of sortedProductIds) {
        const product = productMap.get(pid);
        const reqQty = qtyByProduct.get(pid);
        if (!product.is_active) {
          const err = new Error(`Produsul "${product.name}" este dezactivat.`);
          err.status = 400;
          throw err;
        }
        if (product.stock < reqQty) {
          const err = new Error(
            `Stoc insuficient pentru "${product.name}" (disponibil: ${product.stock}, cerut: ${reqQty}).`
          );
          err.status = 400;
          throw err;
        }
        total += reqQty * product.sale_price;
      }

      total = Math.round(total * 100) / 100;

      if (paymentMethod === 'credit') {
        const custLock = await client.query(
          'SELECT id, name, credit_limit::float8 FROM customers WHERE id = $1 FOR UPDATE',
          [customerId]
        );
        if (custLock.rows.length === 0) {
          const err = new Error('Clientul selectat nu exista.');
          err.status = 404;
          throw err;
        }
        const creditRes = await client.query(
          'SELECT available_credit::float8, credit_total::float8 FROM v_customer_credit WHERE customer_id = $1',
          [customerId]
        );
        const available = creditRes.rows[0]?.available_credit ?? 0;
        if (total > available + 0.01) {
          const err = new Error(
            `Limita de credit depasita pentru ${custLock.rows[0].name}. Credit disponibil: ${available.toFixed(2)} lei, total bon: ${total.toFixed(2)} lei.`
          );
          err.status = 400;
          throw err;
        }
      }

      const saleRes = await client.query(
        `INSERT INTO sales (customer_id, user_id, payment_method, status, total)
         VALUES ($1, $2, $3, 'completed', $4)
         RETURNING id, customer_id, user_id, sold_at, payment_method, status, total::float8`,
        [customerId, req.user.id, paymentMethod, total]
      );
      const sale = saleRes.rows[0];

      for (const pid of sortedProductIds) {
        const product = productMap.get(pid);
        const reqQty = qtyByProduct.get(pid);
        await client.query(
          `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, vat_rate)
           VALUES ($1, $2, $3, $4, $5)`,
          [sale.id, pid, reqQty, product.sale_price, product.vat_rate]
        );
        await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [reqQty, pid]);
      }

      return sale;
    });

    return res.status(201).json(createdSale);
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/cancel', requireRole('admin'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID vanzare invalid.' });
    }

    const cancelled = await db.withTransaction(async (client) => {
      const saleRes = await client.query(
        'SELECT id, status FROM sales WHERE id = $1 FOR UPDATE',
        [id]
      );
      if (saleRes.rows.length === 0) {
        const err = new Error('Vanzarea nu a fost gasita.');
        err.status = 404;
        throw err;
      }
      if (saleRes.rows[0].status === 'cancelled') {
        const err = new Error('Vanzarea este deja anulata.');
        err.status = 400;
        throw err;
      }

      const itemsRes = await client.query(
        'SELECT product_id, quantity FROM sale_items WHERE sale_id = $1 ORDER BY product_id ASC',
        [id]
      );
      for (const item of itemsRes.rows) {
        await client.query('UPDATE products SET stock = stock + $1 WHERE id = $2', [
          item.quantity,
          item.product_id
        ]);
      }

      const upd = await client.query(
        `UPDATE sales SET status = 'cancelled' WHERE id = $1
         RETURNING id, status, total::float8`,
        [id]
      );
      return upd.rows[0];
    });

    return res.json({ message: 'Vanzare anulata si stoc restaurat.', sale: cancelled });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
