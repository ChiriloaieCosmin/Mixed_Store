const express = require('express');
const db = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (_req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT customer_id AS id, name, phone, address,
              credit_limit::float8, total_credit::float8,
              total_paid::float8, credit_total::float8,
              available_credit::float8
       FROM v_customer_credit
       ORDER BY credit_total DESC, name ASC`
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
      return res.status(400).json({ error: 'ID client invalid.' });
    }

    const [custRes, salesRes, paymentsRes] = await Promise.all([
      db.query(
        `SELECT customer_id AS id, name, phone, address,
                credit_limit::float8, total_credit::float8,
                total_paid::float8, credit_total::float8,
                available_credit::float8
         FROM v_customer_credit WHERE customer_id = $1`,
        [id]
      ),
      db.query(
        `SELECT id, sold_at, payment_method, status, total::float8
         FROM sales
         WHERE customer_id = $1
         ORDER BY sold_at DESC
         LIMIT 50`,
        [id]
      ),
      db.query(
        `SELECT cp.id, cp.amount::float8, cp.payment_method, cp.paid_at, cp.notes,
                u.full_name AS user_name
         FROM credit_payments cp
         JOIN users u ON u.id = cp.user_id
         WHERE cp.customer_id = $1
         ORDER BY cp.paid_at DESC
         LIMIT 50`,
        [id]
      )
    ]);

    if (custRes.rows.length === 0) {
      return res.status(404).json({ error: 'Clientul nu a fost gasit.' });
    }

    return res.json({
      customer: custRes.rows[0],
      sales: salesRes.rows,
      payments: paymentsRes.rows
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireRole('admin', 'vanzator'), async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const phone = req.body?.phone ? String(req.body.phone).trim() : null;
    const address = req.body?.address ? String(req.body.address).trim() : null;
    const creditLimit = Number(req.body?.credit_limit ?? 0);

    if (!name || Number.isNaN(creditLimit) || creditLimit < 0) {
      return res.status(400).json({ error: 'Numele si limita de credit (>= 0) sunt obligatorii.' });
    }

    const { rows } = await db.query(
      `INSERT INTO customers (name, phone, address, credit_limit)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, phone, address, credit_limit::float8`,
      [name, phone, address, creditLimit]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', requireRole('admin', 'vanzator'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const phone = req.body?.phone ? String(req.body.phone).trim() : null;
    const address = req.body?.address ? String(req.body.address).trim() : null;
    const creditLimit = Number(req.body?.credit_limit ?? 0);

    if (!Number.isInteger(id) || id <= 0 || !name || Number.isNaN(creditLimit) || creditLimit < 0) {
      return res.status(400).json({ error: 'Date client invalide.' });
    }

    const { rows } = await db.query(
      `UPDATE customers
       SET name = $1, phone = $2, address = $3, credit_limit = $4
       WHERE id = $5
       RETURNING id, name, phone, address, credit_limit::float8`,
      [name, phone, address, creditLimit, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Clientul nu a fost gasit.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID invalid.' });
    }
    const { rowCount } = await db.query('DELETE FROM customers WHERE id = $1', [id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Clientul nu a fost gasit.' });
    }
    return res.json({ message: 'Client sters.' });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/payments', requireRole('admin', 'vanzator'), async (req, res, next) => {
  try {
    const customerId = Number(req.params.id);
    const amount = Number(req.body?.amount);
    const paymentMethod = String(req.body?.payment_method || 'cash');
    const notes = req.body?.notes ? String(req.body.notes).trim() : null;

    if (!Number.isInteger(customerId) || customerId <= 0) {
      return res.status(400).json({ error: 'ID client invalid.' });
    }
    if (Number.isNaN(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Suma incasata trebuie sa fie mai mare ca 0.' });
    }
    if (!['cash', 'card'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Metoda de plata invalida (cash sau card).' });
    }

    const payment = await db.withTransaction(async (client) => {
      const lockCust = await client.query('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [
        customerId
      ]);
      if (lockCust.rows.length === 0) {
        const err = new Error('Clientul nu a fost gasit.');
        err.status = 404;
        throw err;
      }

      const debtRes = await client.query(
        'SELECT credit_total::float8 FROM v_customer_credit WHERE customer_id = $1',
        [customerId]
      );
      const currentDebt = debtRes.rows[0]?.credit_total || 0;
      if (currentDebt <= 0) {
        const err = new Error('Clientul nu are datorii curente pe caiet.');
        err.status = 400;
        throw err;
      }
      if (amount > currentDebt + 0.01) {
        const err = new Error(
          `Suma (${amount.toFixed(2)} lei) depaseste datoria curenta (${currentDebt.toFixed(2)} lei).`
        );
        err.status = 400;
        throw err;
      }

      const ins = await client.query(
        `INSERT INTO credit_payments (customer_id, user_id, amount, payment_method, notes)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, customer_id, user_id, amount::float8, payment_method, paid_at, notes`,
        [customerId, req.user.id, amount, paymentMethod, notes]
      );
      return ins.rows[0];
    });

    return res.status(201).json(payment);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
