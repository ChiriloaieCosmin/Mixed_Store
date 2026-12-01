require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('../src/db/pool');

const INDEX_NAMES = [
  'idx_sales_sold_at',
  'idx_sales_customer_credit',
  'idx_sales_user_id',
  'idx_sale_items_sale_id',
  'idx_sale_items_product_id',
  'idx_products_category_id',
  'idx_products_active_low_stock',
  'idx_credit_payments_customer_id',
  'idx_stock_receipts_product_id',
  'idx_stock_receipts_received_at'
];

const QUERIES = [
  {
    name: 'Q1: Vanzari ultimele 7 zile',
    sql: `SELECT id, sold_at, payment_method, total
          FROM sales
          WHERE sold_at >= now() - interval '7 days'
          ORDER BY sold_at DESC
          LIMIT 50`
  },
  {
    name: 'Q2: Detalii bonuri + linii (JOIN)',
    sql: `SELECT s.id, s.sold_at, si.product_id, si.quantity, si.unit_price
          FROM sales s
          JOIN sale_items si ON si.sale_id = s.id
          WHERE s.sold_at >= now() - interval '3 days'`
  },
  {
    name: 'Q3: Datorii clienti pe caiet (v_customer_credit)',
    sql: `SELECT * FROM v_customer_credit ORDER BY credit_total DESC`
  },
  {
    name: 'Q4: Top produse (product_sales_stats 30 zile)',
    sql: `SELECT * FROM product_sales_stats(now() - interval '30 days', now())
          ORDER BY revenue DESC LIMIT 10`
  }
];

async function explainQuery(sql) {
  const { rows } = await db.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`);
  const plan = rows[0]['QUERY PLAN'][0];
  return {
    execTimeMs: Number(plan['Execution Time'].toFixed(3)),
    planTimeMs: Number(plan['Planning Time'].toFixed(3)),
    rootNode: plan.Plan['Node Type']
  };
}

async function runSuite(label) {
  console.log(`\n=== ${label} ===`);
  const results = {};
  for (const q of QUERIES) {
    // rulam de 2 ori si pastram a doua rulare (warm cache)
    await explainQuery(q.sql);
    const res = await explainQuery(q.sql);
    results[q.name] = res;
    console.log(`${q.name} -> Execution: ${res.execTimeMs} ms | Node: ${res.rootNode}`);
  }
  return results;
}

async function main() {
  for (const idx of INDEX_NAMES) {
    await db.query(`DROP INDEX IF EXISTS ${idx}`);
  }
  await db.query('ANALYZE');
  const before = await runSuite('INAINTE DE INDECSI');

  const indexesSql = fs.readFileSync(
    path.join(__dirname, '..', 'sql', 'indexes.sql'),
    'utf8'
  );
  await db.query(indexesSql);
  const after = await runSuite('DUPA APLICAREA INDECSILOR (sql/indexes.sql)');

  console.log('\n=== COMPARATIE REZULTATE ===');
  for (const q of QUERIES) {
    const b = before[q.name].execTimeMs;
    const a = after[q.name].execTimeMs;
    const speedup = a > 0 ? (b / a).toFixed(2) : 'N/A';
    console.log(`${q.name}: ${b} ms -> ${a} ms (accelerare ${speedup}x)`);
  }
}

main()
  .catch((err) => {
    console.error('Eroare benchmark:', err.message);
    process.exitCode = 1;
  })
  .finally(() => db.closePool());
