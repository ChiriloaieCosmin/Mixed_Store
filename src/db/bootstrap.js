// =====================================================================
// Fixtures automate la pornirea serviciului (cerinta 3 din proiect)
//
// La fiecare `npm start` serverul verifica baza de date:
//   - daca tabelele nu exista sau tabela `users` este goala
//       -> ruleaza automat schema.sql + fixtures.sql
//   - daca datele exista deja -> nu atinge nimic (nu pierzi datele)
//
// Control prin variabila FIXTURES_ON_START din .env:
//   auto   (implicit) - incarca fixtures doar daca BD e goala
//   always            - reseteaza BD si reincarca fixtures la fiecare pornire
//   off               - nu face nimic
// =====================================================================
const fs = require('fs');
const path = require('path');
const db = require('./pool');

const ROOT = path.join(__dirname, '..', '..');

async function databaseIsEmpty() {
  const { rows } = await db.query("SELECT to_regclass('public.users') AS t");
  if (!rows[0].t) return true; // tabelele nu exista inca
  const res = await db.query('SELECT COUNT(*)::int AS n FROM users');
  return res.rows[0].n === 0;
}

async function loadFixtures() {
  const schemaSql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
  const fixturesSql = fs.readFileSync(path.join(ROOT, 'fixtures.sql'), 'utf8');
  await db.query(schemaSql);
  await db.query(fixturesSql);
}

async function bootstrapDatabase() {
  const mode = (process.env.FIXTURES_ON_START || 'auto').toLowerCase();
  if (mode === 'off') {
    console.log('[fixtures] Dezactivate (FIXTURES_ON_START=off).');
    return;
  }

  const shouldLoad = mode === 'always' || (await databaseIsEmpty());
  if (!shouldLoad) {
    console.log('[fixtures] Baza de date contine deja date - nu se reincarca.');
    return;
  }

  const t0 = Date.now();
  console.log(
    mode === 'always'
      ? '[fixtures] FIXTURES_ON_START=always -> resetare si incarcare date demo...'
      : '[fixtures] Baza de date goala -> incarcare automata schema.sql + fixtures.sql...'
  );
  await loadFixtures();
  console.log(`[fixtures] Date demo incarcate in ${Date.now() - t0} ms (3 utilizatori, 15 produse, 300 vanzari).`);
}

module.exports = { bootstrapDatabase };
