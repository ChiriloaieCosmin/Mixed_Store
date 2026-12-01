require('dotenv').config();
const assert = require('node:assert/strict');
const app = require('../src/app');
const db = require('../src/db/pool');

async function req(baseUrl, method, path, { token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data, contentType: ct };
}

async function main() {
  const server = app.listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await req(base, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.database, 'connected');

    const adminLogin = await req(base, 'POST', '/api/auth/login', {
      body: { username: 'admin', password: 'admin123' }
    });
    assert.equal(adminLogin.status, 200);

    const vanzLogin = await req(base, 'POST', '/api/auth/login', {
      body: { username: 'vanzator', password: 'vanzator123' }
    });
    assert.equal(vanzLogin.status, 200);

    const gestLogin = await req(base, 'POST', '/api/auth/login', {
      body: { username: 'gestionar', password: 'gestionar123' }
    });
    assert.equal(gestLogin.status, 200);

    // RBAC checks
    const vanzUsers = await req(base, 'GET', '/api/users', { token: vanzLogin.data.token });
    assert.equal(vanzUsers.status, 403);

    const gestSale = await req(base, 'POST', '/api/sales', {
      token: gestLogin.data.token,
      body: { payment_method: 'cash', items: [{ product_id: 1, quantity: 1 }] }
    });
    assert.equal(gestSale.status, 403);

    // Dashboard & SQL views/functions
    const dash = await req(base, 'GET', '/api/reports/dashboard?days=30', {
      token: adminLogin.data.token
    });
    assert.equal(dash.status, 200);
    assert.ok(dash.data.kpis.active_products >= 15);
    assert.ok(dash.data.topSelling.length > 0);
    assert.ok(dash.data.lowStock.length > 0);

    // Exports (PDF, CSV, XLSX)
    for (const fmt of ['pdf', 'csv', 'xlsx']) {
      const exp = await req(base, 'GET', `/api/reports/export?type=products&format=${fmt}&days=30`, {
        token: adminLogin.data.token
      });
      assert.equal(exp.status, 200);
      assert.ok(exp.data.byteLength > 100, `Export ${fmt} empty`);
    }

    // Create sale + cancel sale transaction check
    const sale = await req(base, 'POST', '/api/sales', {
      token: vanzLogin.data.token,
      body: { payment_method: 'cash', items: [{ product_id: 1, quantity: 1 }] }
    });
    assert.equal(sale.status, 201);

    const cancel = await req(base, 'POST', `/api/sales/${sale.data.id}/cancel`, {
      token: adminLogin.data.token
    });
    assert.equal(cancel.status, 200);

    console.log('LIVE SMOKE TEST PASS: Health, 3 roles, RBAC, Dashboard, PDF/CSV/XLSX exports, Sale+Cancel OK!');
  } finally {
    await new Promise((r) => server.close(r));
    await db.closePool();
  }
}

main().catch((err) => {
  console.error('LIVE SMOKE TEST FAILED:', err);
  process.exitCode = 1;
});
