require('dotenv').config();

const BASE_URL = process.env.LOADTEST_URL || `http://localhost:${process.env.PORT || 3000}`;
const CONCURRENCY = Number(process.argv[2] || 25);
const TOTAL_REQUESTS = Number(process.argv[3] || 250);
const USERNAME = process.env.LOADTEST_USER || 'admin';
const PASSWORD = process.env.LOADTEST_PASS || 'admin123';

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function login() {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD })
  });
  if (!res.ok) {
    throw new Error(`Login esuat pentru load test (${res.status}). Verifica serverul si utilizatorul.`);
  }
  const data = await res.json();
  return data.token;
}

async function main() {
  console.log(`Pornire Load Test pe ${BASE_URL} (concurenta=${CONCURRENCY}, total=${TOTAL_REQUESTS})...`);
  const token = await login();
  const endpoints = [
    '/api/products?activeOnly=true',
    '/api/reports/dashboard?days=30',
    '/api/sales?limit=50',
    '/api/customers'
  ];

  let nextIdx = 0;
  let errors = 0;
  const latencies = [];
  const startAll = performance.now();

  async function worker() {
    while (true) {
      const i = nextIdx++;
      if (i >= TOTAL_REQUESTS) break;
      const endpoint = endpoints[i % endpoints.length];
      const t0 = performance.now();
      try {
        const res = await fetch(`${BASE_URL}${endpoint}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        await res.arrayBuffer();
        if (!res.ok) errors++;
      } catch {
        errors++;
      }
      latencies.push(performance.now() - t0);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const totalMs = performance.now() - startAll;
  latencies.sort((a, b) => a - b);

  const rps = (TOTAL_REQUESTS / (totalMs / 1000)).toFixed(2);
  console.log('\n=== REZULTATE LOAD TEST ===');
  console.log(`Cereri totale : ${TOTAL_REQUESTS}`);
  console.log(`Concurenta    : ${CONCURRENCY}`);
  console.log(`Erori HTTP    : ${errors}`);
  console.log(`Durata totala : ${totalMs.toFixed(1)} ms`);
  console.log(`Throughput    : ${rps} req/sec`);
  console.log(`Latenta min   : ${latencies[0]?.toFixed(1)} ms`);
  console.log(`Latenta p50   : ${percentile(latencies, 50).toFixed(1)} ms`);
  console.log(`Latenta p95   : ${percentile(latencies, 95).toFixed(1)} ms`);
  console.log(`Latenta max   : ${latencies[latencies.length - 1]?.toFixed(1)} ms`);
}

main().catch((err) => {
  console.error('Load test esuat:', err.message);
  process.exitCode = 1;
});
