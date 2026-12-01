const jwt = require('jsonwebtoken');
const db = require('../db/pool');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-bd2';
const COOKIE_NAME = 'bd2_token';

function signUserToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      role: user.role,
      full_name: user.full_name
    },
    JWT_SECRET,
    { expiresIn: '12h' }
  );
}

function extractToken(req) {
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }
  return null;
}

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Autentificare necesara.' });
    }

    const payload = jwt.verify(token, JWT_SECRET);
    const { rows } = await db.query(
      'SELECT id, username, full_name, role, is_active FROM users WHERE id = $1',
      [payload.sub]
    );

    if (rows.length === 0 || !rows[0].is_active) {
      return res.status(401).json({ error: 'Cont inexistent sau dezactivat.' });
    }

    req.user = rows[0];
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Sesiune invalida sau expirata.' });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Autentificare necesara.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Acces interzis. Roluri permise: ${allowedRoles.join(', ')}.`
      });
    }
    return next();
  };
}

module.exports = {
  COOKIE_NAME,
  signUserToken,
  requireAuth,
  requireRole
};
