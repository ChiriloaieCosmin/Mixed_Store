require('dotenv').config();
const db = require('../src/db/pool');

// Populeaza 20.000 de vanzari si 40.000 de linii pentru testare realista de performanta (Etapa 4)
async function main() {
  const count = Number(process.argv[2] || 20000);
  console.log(`Generare ${count} vanzari sintetice pentru benchmark...`);

  await db.withTransaction(async (client) => {
    const inserted = await client.query(
      `WITH gen AS (
         SELECT g, random() AS r, random() * 365 AS d
         FROM generate_series(1, $1) g
       )
       INSERT INTO sales (customer_id, user_id, sold_at, payment_method, status, total)
       SELECT CASE WHEN r < 0.15 THEN 1 + (g % 4) END,
              2,
              now() - d * interval '1 day',
              CASE WHEN r < 0.15 THEN 'credit' WHEN r < 0.45 THEN 'card' ELSE 'cash' END,
              'completed',
              0
       FROM gen
       RETURNING id`,
      [count]
    );

    const minId = inserted.rows[0].id;
    const maxId = inserted.rows[inserted.rows.length - 1].id;

    await client.query(
      `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, vat_rate)
       SELECT s.id,
              1 + ((s.id + k) % 13),
              1 + ((s.id + k) % 3),
              5.50,
              11
       FROM sales s
       CROSS JOIN (VALUES (1), (2)) AS t(k)
       WHERE s.id BETWEEN $1 AND $2`,
      [minId, maxId]
    );

    await client.query(
      `UPDATE sales s
       SET total = sub.t
       FROM (
         SELECT sale_id, COALESCE(SUM(quantity * unit_price), 0) AS t
         FROM sale_items
         WHERE sale_id BETWEEN $1 AND $2
         GROUP BY sale_id
       ) sub
       WHERE s.id = sub.sale_id`,
      [minId, maxId]
    );
  });

  await db.query('ANALYZE');
  console.log(`Finalizat! S-au adaugat ${count} vanzari si ${count * 2} linii de vanzare.`);
}

main()
  .catch((err) => {
    console.error('Eroare seed-scale:', err.message);
    process.exitCode = 1;
  })
  .finally(() => db.closePool());
