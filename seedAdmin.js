require('dotenv').config();
const bcrypt = require('bcrypt');
const pool = require('./src/config/db');

const seedAdmin = async () => {
  try {
    const nama = 'Admin Karang Taruna MJR';
    const blok_rumah = 'Pos Karang Taruna';
    const email = 'admin@mjr.id';
    const password = 'admin123'; // Silakan ganti kalau mau
    const telegram_chat_id = '0';

    const existing = await pool.query('SELECT id, role FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      console.log(`Akun admin (${email}) sudah ada dengan role: ${existing.rows[0].role}`);
      process.exit(0);
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await pool.query(
      `INSERT INTO users (nama, blok_rumah, email, password_hash, role, telegram_chat_id, total_poin, total_berat_kg)
       VALUES ($1, $2, $3, $4, 'admin', $5, 0, 0.00)`,
      [nama, blok_rumah, email, passwordHash, telegram_chat_id]
    );

    console.log('Akun Admin berhasil dibuat!');
    console.log(`Email    : ${email}`);
    console.log(`Password : ${password}`);
  } catch (err) {
    console.error('Gagal membuat akun admin:', err.message);
  } finally {
    await pool.end();
  }
};

seedAdmin();