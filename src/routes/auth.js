const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/pool');
const { COOKIE_NAME, signUserToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/login', async (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'Username si parola sunt obligatorii.' });
    }

    const { rows } = await db.query(
      'SELECT id, username, password_hash, full_name, role, is_active FROM users WHERE username = $1',
      [String(username).trim()]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Utilizator sau parola incorecta.' });
    }

    const user = rows[0];
    if (!user.is_active) {
      return res.status(403).json({ error: 'Acest cont este dezactivat.' });
    }

    const valid = await bcrypt.compare(String(password), user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Utilizator sau parola incorecta.' });
    }

    const token = signUserToken(user);
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 12 * 60 * 60 * 1000
    });

    return res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        role: user.role
      }
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME);
  return res.json({ message: 'Deconectare reusita.' });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

module.exports = router;
