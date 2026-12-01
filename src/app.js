const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const authRoutes = require('./routes/auth');
const categoriesRoutes = require('./routes/categories');
const productsRoutes = require('./routes/products');
const receiptsRoutes = require('./routes/receipts');
const customersRoutes = require('./routes/customers');
const salesRoutes = require('./routes/sales');
const usersRoutes = require('./routes/users');
const reportsRoutes = require('./routes/reports');
const db = require('./db/pool');

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: false
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    return res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    return res.status(503).json({ status: 'error', database: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/receipts', receiptsRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/reports', reportsRoutes);

const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return next();
  }
  return res.sendFile(path.join(publicDir, 'index.html'));
});

app.use((err, _req, res, _next) => {
  if (err.code === '23505') {
    return res.status(409).json({ error: 'Exista deja o inregistrare cu aceasta valoare unica.' });
  }
  if (err.code === '23503') {
    return res.status(400).json({ error: 'Inregistrarea este referita de alte date si nu poate fi stearsa.' });
  }
  if (err.code === '23514') {
    return res.status(400).json({ error: 'Datele nu respecta constrangerile bazei de date.' });
  }
  const status = err.status || 500;
  if (status >= 500) {
    console.error('[API Error]', err);
  }
  return res.status(status).json({ error: err.message || 'Eroare interna server.' });
});

module.exports = app;
