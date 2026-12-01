require('dotenv').config();
const app = require('./app');

const PORT = Number(process.env.PORT || 3000);

app.listen(PORT, () => {
  console.log(`Server Magazin Mixt Rural pornit pe http://localhost:${PORT}`);
});
