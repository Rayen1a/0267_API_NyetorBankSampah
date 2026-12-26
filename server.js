require('dotenv').config();
const app = require('./src/app');
const pool = require('./src/config/db');

const PORT = process.env.PORT || 3000;

pool.query('SELECT NOW()')
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server NyetorBankSampah berjalan di http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Gagal koneksi ke PostgreSQL:', err.message);
    process.exit(1);
  });