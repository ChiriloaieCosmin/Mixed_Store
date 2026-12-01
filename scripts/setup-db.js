require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('../src/db/pool');

async function main() {
  const root = path.join(__dirname, '..');
  const schemaSql = fs.readFileSync(path.join(root, 'schema.sql'), 'utf8');
  const fixturesSql = fs.readFileSync(path.join(root, 'fixtures.sql'), 'utf8');

  console.log('Rulare schema.sql...');
  await db.query(schemaSql);
  console.log('schema.sql aplicat cu succes (8 tabele, 3 view-uri, 4 functii).');

  console.log('Rulare fixtures.sql...');
  await db.query(fixturesSql);
  console.log('fixtures.sql aplicat cu succes (date demo + 300 vanzari).');
}

main()
  .catch((err) => {
    console.error('Eroare la setup BD:', err.message);
    process.exitCode = 1;
  })
  .finally(() => db.closePool());
