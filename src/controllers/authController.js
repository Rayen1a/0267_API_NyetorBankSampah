const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

// POST /api/auth/register
const register = async (req, res) => {
  try {
    const { nama, blok_rumah, email, password, telegram_chat_id } = req.body;

    // Validasi input dasar
    if (!nama || nama.trim().length < 3) {
      return res.status(400).json({
        success: false,
        message: 'Nama lengkap wajib diisi (minimal 3 karakter).',
      });
    }
    if (!blok_rumah || blok_rumah.trim().length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Alamat blok rumah wajib diisi.',
      });
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Format email tidak valid.',
      });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Kata sandi minimal harus terdiri dari 6 karakter.',
      });
    }
    const chatIdRegex = /^-?\d+$/;
    if (!telegram_chat_id || !chatIdRegex.test(String(telegram_chat_id).trim())) {
      return res.status(400).json({
        success: false,
        message: 'Telegram Chat ID wajib diisi dengan angka yang valid.',
      });
    }

    // Cek apakah email sudah terdaftar
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [
      email.toLowerCase().trim(),
    ]);
    if (existing.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Email sudah terdaftar. Silakan gunakan email lain.',
      });
    }

    // Hash password dengan bcrypt (salt rounds 10)
    const passwordHash = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (nama, blok_rumah, email, password_hash, role, telegram_chat_id, total_poin, total_berat_kg)
       VALUES ($1, $2, $3, $4, 'nasabah', $5, 0, 0.00)
       RETURNING id, nama, blok_rumah, email, role, telegram_chat_id, total_poin, total_berat_kg, created_at`,
      [
        nama.trim(),
        blok_rumah.trim(),
        email.toLowerCase().trim(),
        passwordHash,
        String(telegram_chat_id).trim(),
      ]
    );

    return res.status(201).json({
      success: true,
      message: 'Pendaftaran berhasil. Silakan login.',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server saat registrasi.',
    });
  }
};

// POST /api/auth/login
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email dan kata sandi tidak boleh kosong.',
      });
    }

    const result = await pool.query('SELECT * FROM users WHERE email = $1', [
      email.toLowerCase().trim(),
    ]);
    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Email atau kata sandi salah.',
      });
    }

    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Email atau kata sandi salah.',
      });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES || '7d' }
    );

    return res.status(200).json({
      success: true,
      message: 'Login berhasil.',
      token,
      user: {
        id: user.id,
        nama: user.nama,
        blok_rumah: user.blok_rumah,
        email: user.email,
        role: user.role,
        telegram_chat_id: user.telegram_chat_id,
        total_poin: user.total_poin,
        total_berat_kg: parseFloat(user.total_berat_kg),
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server saat login.',
    });
  }
};

// GET /api/auth/profile
const getProfile = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, nama, blok_rumah, email, role, telegram_chat_id, total_poin, total_berat_kg, created_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Pengguna tidak ditemukan.',
      });
    }
    const user = result.rows[0];
    return res.status(200).json({
      success: true,
      data: {
        ...user,
        total_berat_kg: parseFloat(user.total_berat_kg),
      },
    });
  } catch (err) {
    console.error('Profile error:', err);
    return res.status(500).json({
      success: false,
      message: 'Gagal memuat profil pengguna.',
    });
  }
};

module.exports = { register, login, getProfile };