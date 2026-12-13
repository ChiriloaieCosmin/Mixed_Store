require('dotenv').config();
const app = require('./app');
const { bootstrapDatabase } = require('./db/bootstrap');

const PORT = Number(process.env.PORT || 3000);

async function start() {
  // Cerinta 3 (Fixtures): datele de test se introduc automat la pornirea serviciului
  try {
    await bootstrapDatabase();
  } catch (err) {
    console.error('[fixtures] Eroare la incarcarea automata a datelor:', err.message);
  }

  app.listen(PORT, () => {
    console.log(`Server Magazin Mixt Rural pornit pe http://localhost:${PORT}`);
  });
}

start();
