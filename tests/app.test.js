const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/app');
const { signUserToken } = require('../src/middleware/auth');

function requestJson(server, method, path, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload)
              }
            : {})
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = JSON.parse(raw);
          } catch {
            parsed = raw;
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Unauthenticated requests to protected routes return 401', async () => {
  const server = app.listen(0);
  try {
    const res = await requestJson(server, 'GET', '/api/products');
    assert.equal(res.status, 401);
    assert.match(res.body.error, /Autentificare/i);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('Login missing fields returns 400 without hitting DB', async () => {
  const server = app.listen(0);
  try {
    const res = await requestJson(server, 'POST', '/api/auth/login', {
      body: { username: 'admin' }
    });
    assert.equal(res.status, 400);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('JWT signing creates valid bearer token structure', () => {
  const token = signUserToken({
    id: 1,
    username: 'admin',
    role: 'admin',
    full_name: 'Proprietar Magazin'
  });
  const parts = token.split('.');
  assert.equal(parts.length, 3);
});

test('Frontend index.html is served on root path', async () => {
  const server = app.listen(0);
  try {
    const res = await requestJson(server, 'GET', '/');
    assert.equal(res.status, 200);
    assert.match(String(res.body), /Magazin Mixt Rural/);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
