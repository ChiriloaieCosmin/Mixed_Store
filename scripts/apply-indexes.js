require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('../src/db/pool');

async function main() {
  const indexesSql = fs.readFileSync(
    path.join(__dirname, '..', 'sql', 'indexes.sql'),
    'utf8'
  );
  console.log('Aplicare sql/indexes.sql...');
  await db.query(indexesSql);
  console.log('Indecsi creati si ANALYZE rulat cu succes.');
}

main()
  .catch((err) => {
    console.error('Eroare la aplicarea indecsilor:', err.message);
    process.exitCode = 1;
  })
  .finally(() => db.closePool());
