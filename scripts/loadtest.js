// =====================================================================
// Etapa 4 - Load test pe API-ul REST (HTTP, cereri concurente autentificate)
// Rulare (cu serverul pornit):  npm run loadtest [concurenta] [total_cereri]
// Exemplu: npm run loadtest -- 25 500
// Rezultatele se afiseaza in consola si se salveaza in logs/loadtest_<data>.txt
// =====================================================================
require('dotenv').config();
const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.LOADTEST_URL || `http://localhost:${process.env.PORT || 3000}`;
const CONCURRENCY = Number(process.argv[2] || 25);
const TOTAL_REQUESTS = Number(process.argv[3] || 250);
const USERNAME = process.env.LOADTEST_USER || 'admin';
const PASSWORD = process.env.LOADTEST_PASS || 'admin123';

const ENDPOINTS = [
  { method: 'GET', url: '/api/products?activeOnly=true', label: 'GET  /api/products' },
  { method: 'GET', url: '/api/reports/dashboard?days=30', label: 'GET  /api/reports/dashboard' },
  { method: 'GET', url: '/api/sales?limit=50', label: 'GET  /api/sales' },
  { method: 'GET', url: '/api/customers', label: 'GET  /api/customers' },
  { method: 'GET', url: '/api/categories', label: 'GET  /api/categories' }
];

const out = [];
function log(line = '') {
  console.log(line);
  out.push(line);
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function stats(latencies) {
  const s = [...latencies].sort((a, b) => a - b);
  const avg = s.reduce((a, b) => a + b, 0) / (s.length || 1);
  return {
    n: s.length,
    min: s[0] || 0,
    avg,
    p50: percentile(s, 50),
    p95: percentile(s, 95),
    p99: percentile(s, 99),
    max: s[s.length - 1] || 0
  };
}

const pad = (v, n) => String(v).padStart(n);
const ms = (v) => `${v.toFixed(1)} ms`;

async function login() {
  const t0 = performance.now();
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD })
  });
  if (!res.ok) {
    throw new Error(`Login esuat pentru load test (${res.status}). Verifica serverul si utilizatorul.`);
  }
  const data = await res.json();
  log(`[auth] POST /api/auth/login -> ${res.status} OK (${ms(performance.now() - t0)}), JWT primit, rol: ${data.user?.role || USERNAME}`);
  return data.token;
}

async function main() {
  const startedAt = new Date();
  log('==================================================================');
  log('  LOAD TEST API - Sistem Gestiune Magazin Mixt Rural (BD2)');
  log('==================================================================');
  log(`Data          : ${startedAt.toLocaleString('ro-RO')}`);
  log(`Tinta         : ${BASE_URL}`);
  log(`Concurenta    : ${CONCURRENCY} clienti simultani`);
  log(`Total cereri  : ${TOTAL_REQUESTS}`);
  log(`Endpoint-uri  : ${ENDPOINTS.length} (distribuite round-robin)`);
  log('');

  const token = await login();
  log('');
  log('[run] Pornire workeri...');

  let nextIdx = 0;
  let done = 0;
  const all = [];
  const perEndpoint = new Map(ENDPOINTS.map((e) => [e.label, { lat: [], errors: 0 }]));
  const statusCodes = {};
  const startAll = performance.now();

  async function worker() {
    while (true) {
      const i = nextIdx++;
      if (i >= TOTAL_REQUESTS) break;
      const ep = ENDPOINTS[i % ENDPOINTS.length];
      const bucket = perEndpoint.get(ep.label);
      const t0 = performance.now();
      try {
        const res = await fetch(`${BASE_URL}${ep.url}`, {
          method: ep.method,
          headers: { Authorization: `Bearer ${token}` }
        });
        await res.arrayBuffer();
        statusCodes[res.status] = (statusCodes[res.status] || 0) + 1;
        if (!res.ok) bucket.errors++;
      } catch {
        statusCodes.ERR = (statusCodes.ERR || 0) + 1;
        bucket.errors++;
      }
      const dt = performance.now() - t0;
      all.push(dt);
      bucket.lat.push(dt);
      done++;
      if (done % Math.max(1, Math.floor(TOTAL_REQUESTS / 5)) === 0) {
        log(`[run] ${pad(done, 5)}/${TOTAL_REQUESTS} cereri finalizate (${((done / TOTAL_REQUESTS) * 100).toFixed(0)}%)`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const totalMs = performance.now() - startAll;
  const g = stats(all);
  const errors = [...perEndpoint.values()].reduce((a, b) => a + b.errors, 0);

  log('');
  log('=== REZULTATE GLOBALE ===');
  log(`Cereri totale : ${TOTAL_REQUESTS}`);
  log(`Erori HTTP    : ${errors} (${((errors / TOTAL_REQUESTS) * 100).toFixed(2)}%)`);
  log(`Coduri HTTP   : ${Object.entries(statusCodes).map(([k, v]) => `${k} x${v}`).join(', ')}`);
  log(`Durata totala : ${ms(totalMs)}`);
  log(`Throughput    : ${(TOTAL_REQUESTS / (totalMs / 1000)).toFixed(2)} req/sec`);
  log(`Latenta       : min ${ms(g.min)} | medie ${ms(g.avg)} | p50 ${ms(g.p50)} | p95 ${ms(g.p95)} | p99 ${ms(g.p99)} | max ${ms(g.max)}`);

  log('');
  log('=== REZULTATE PE ENDPOINT ===');
  log(`${'Endpoint'.padEnd(30)}${pad('Cereri', 8)}${pad('Erori', 7)}${pad('p50', 11)}${pad('p95', 11)}${pad('max', 11)}`);
  log('-'.repeat(78));
  for (const [label, b] of perEndpoint) {
    const s = stats(b.lat);
    log(`${label.padEnd(30)}${pad(s.n, 8)}${pad(b.errors, 7)}${pad(ms(s.p50), 11)}${pad(ms(s.p95), 11)}${pad(ms(s.max), 11)}`);
  }

  log('');
  log('=== DISTRIBUTIE LATENTE ===');
  const buckets = [50, 100, 200, 400, 800, Infinity];
  let prev = 0;
  for (const limit of buckets) {
    const count = all.filter((v) => v >= prev && v < limit).length;
    const label = limit === Infinity ? `>= ${prev} ms` : `${prev}-${limit} ms`;
    const bar = '#'.repeat(Math.round((count / all.length) * 40));
    log(`${label.padEnd(12)} ${pad(count, 5)}  ${bar}`);
    prev = limit;
  }

  log('');
  log(errors === 0 ? 'VERDICT: API-ul a raspuns la toate cererile fara erori sub sarcina.' : `VERDICT: ${errors} cereri esuate - verifica logurile serverului.`);

  const dir = path.join(__dirname, '..', 'logs');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = startedAt.toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const file = path.join(dir, `loadtest_${stamp}.txt`);
  fs.writeFileSync(file, out.join('\n') + '\n', 'utf8');
  console.log(`\nLog salvat in: ${path.relative(process.cwd(), file)}`);
}

main().catch((err) => {
  console.error('Load test esuat:', err.message);
  process.exitCode = 1;
});
