const express = require('express');
const db = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('admin', 'gestionar'));

router.get('/', async (_req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT sr.id, sr.product_id, p.name AS product_name, p.unit,
              sr.user_id, u.full_name AS user_name,
              sr.supplier_name, sr.invoice_no,
              sr.quantity::float8, sr.purchase_price::float8,
              sr.received_at, sr.notes
       FROM stock_receipts sr
       JOIN products p ON p.id = sr.product_id
       JOIN users u ON u.id = sr.user_id
       ORDER BY sr.received_at DESC, sr.id DESC
       LIMIT 200`
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const productId = Number(req.body?.product_id);
    const supplierName = String(req.body?.supplier_name || '').trim();
    const invoiceNo = req.body?.invoice_no ? String(req.body.invoice_no).trim() : null;
    const quantity = Number(req.body?.quantity);
    const purchasePrice = Number(req.body?.purchase_price);
    const notes = req.body?.notes ? String(req.body.notes).trim() : null;

    if (!Number.isInteger(productId) || productId <= 0 || !supplierName) {
      return res.status(400).json({ error: 'Produsul si furnizorul sunt obligatorii.' });
    }
    if (Number.isNaN(quantity) || quantity <= 0 || Number.isNaN(purchasePrice) || purchasePrice < 0) {
      return res.status(400).json({ error: 'Cantitatea (> 0) si pretul de achizitie (>= 0) trebuie sa fie valide.' });
    }

    const receipt = await db.withTransaction(async (client) => {
      const prodRes = await client.query(
        'SELECT id, name FROM products WHERE id = $1 FOR UPDATE',
        [productId]
      );
      if (prodRes.rows.length === 0) {
        const err = new Error('Produsul nu a fost gasit.');
        err.status = 404;
        throw err;
      }

      const insertRes = await client.query(
        `INSERT INTO stock_receipts
         (product_id, user_id, supplier_name, invoice_no, quantity, purchase_price, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [productId, req.user.id, supplierName, invoiceNo, quantity, purchasePrice, notes]
      );

      await client.query(
        `UPDATE products
         SET stock = stock + $1,
             purchase_price = $2
         WHERE id = $3`,
        [quantity, purchasePrice, productId]
      );

      return insertRes.rows[0];
    });

    return res.status(201).json(receipt);
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID receptie invalid.' });
    }

    await db.withTransaction(async (client) => {
      const recRes = await client.query(
        'SELECT id, product_id, quantity FROM stock_receipts WHERE id = $1 FOR UPDATE',
        [id]
      );
      if (recRes.rows.length === 0) {
        const err = new Error('Receptia nu a fost gasita.');
        err.status = 404;
        throw err;
      }
      const rec = recRes.rows[0];

      const prodRes = await client.query(
        'SELECT stock FROM products WHERE id = $1 FOR UPDATE',
        [rec.product_id]
      );
      if (Number(prodRes.rows[0].stock) < Number(rec.quantity)) {
        const err = new Error('Nu se poate anula receptia deoarece o parte din stoc a fost deja vanduta.');
        err.status = 400;
        throw err;
      }

      await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [
        rec.quantity,
        rec.product_id
      ]);
      await client.query('DELETE FROM stock_receipts WHERE id = $1', [id]);
    });

    return res.json({ message: 'Receptie stearsa si stoc ajustat.' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
