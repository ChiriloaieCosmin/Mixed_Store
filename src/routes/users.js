const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

const VALID_ROLES = new Set(['admin', 'vanzator', 'gestionar']);

router.get('/', async (_req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT id, username, full_name, role, is_active, created_at
       FROM users
       ORDER BY id ASC`
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const fullName = String(req.body?.full_name || '').trim();
    const role = String(req.body?.role || '');

    if (!username || password.length < 4 || !fullName || !VALID_ROLES.has(role)) {
      return res.status(400).json({
        error: 'Username, nume complet, rol valid (admin/vanzator/gestionar) si parola (min 4 caractere) sunt obligatorii.'
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const { rows } = await db.query(
      `INSERT INTO users (username, password_hash, full_name, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, username, full_name, role, is_active, created_at`,
      [username, passwordHash, fullName, role]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const fullName = String(req.body?.full_name || '').trim();
    const role = String(req.body?.role || '');
    const isActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : true;
    const newPassword = req.body?.password ? String(req.body.password) : null;

    if (!Number.isInteger(id) || id <= 0 || !fullName || !VALID_ROLES.has(role)) {
      return res.status(400).json({ error: 'Date utilizator invalide.' });
    }
    if (id === req.user.id && !isActive) {
      return res.status(400).json({ error: 'Nu iti poti dezactiva propriul cont.' });
    }

    let queryText = `UPDATE users SET full_name = $1, role = $2, is_active = $3 WHERE id = $4
                     RETURNING id, username, full_name, role, is_active, created_at`;
    let params = [fullName, role, isActive, id];

    if (newPassword) {
      if (newPassword.length < 4) {
        return res.status(400).json({ error: 'Parola noua trebuie sa aiba minim 4 caractere.' });
      }
      const hash = await bcrypt.hash(newPassword, 10);
      queryText = `UPDATE users SET full_name = $1, role = $2, is_active = $3, password_hash = $4 WHERE id = $5
                   RETURNING id, username, full_name, role, is_active, created_at`;
      params = [fullName, role, isActive, hash, id];
    }

    const { rows } = await db.query(queryText, params);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Utilizatorul nu a fost gasit.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID invalid.' });
    }
    if (id === req.user.id) {
      return res.status(400).json({ error: 'Nu iti poti sterge propriul cont.' });
    }

    const { rowCount } = await db.query('DELETE FROM users WHERE id = $1', [id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Utilizatorul nu a fost gasit.' });
    }
    return res.json({ message: 'Utilizator sters.' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
