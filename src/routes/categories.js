const express = require('express');
const db = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (_req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT c.id, c.name, COUNT(p.id)::int AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id AND p.is_active = TRUE
       GROUP BY c.id, c.name
       ORDER BY c.name ASC`
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireRole('admin', 'gestionar'), async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      return res.status(400).json({ error: 'Numele categoriei este obligatoriu.' });
    }
    const { rows } = await db.query(
      'INSERT INTO categories (name) VALUES ($1) RETURNING id, name',
      [name]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', requireRole('admin', 'gestionar'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    if (!Number.isInteger(id) || id <= 0 || !name) {
      return res.status(400).json({ error: 'ID sau nume invalid.' });
    }
    const { rows } = await db.query(
      'UPDATE categories SET name = $1 WHERE id = $2 RETURNING id, name',
      [name, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Categoria nu a fost gasita.' });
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
      return res.status(400).json({ error: 'ID invalid.' });
    }
    const { rowCount } = await db.query('DELETE FROM categories WHERE id = $1', [id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Categoria nu a fost gasita.' });
    }
    return res.json({ message: 'Categorie stearsa.' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
