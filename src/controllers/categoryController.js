const pool = require('../config/db');

// GET /api/categories?search=...
const getCategories = async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    const query = search
      ? 'SELECT * FROM trash_categories WHERE nama_kategori ILIKE $1 ORDER BY id ASC'
      : 'SELECT * FROM trash_categories ORDER BY id ASC';
    const params = search ? [`%${search}%`] : [];
    const result = await pool.query(query, params);
    return res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error('getCategories error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memuat kategori sampah.' });
  }
};

// POST /api/categories (Admin)
const createCategory = async (req, res) => {
  try {
    const { nama_kategori, poin_per_kg, deskripsi } = req.body;
    const poin = Number(poin_per_kg);

    if (!nama_kategori || !nama_kategori.trim() || !Number.isInteger(poin) || poin <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Nama kategori wajib diisi dan poin_per_kg harus bilangan bulat > 0.',
      });
    }

    const result = await pool.query(
      `INSERT INTO trash_categories (nama_kategori, poin_per_kg, deskripsi)
       VALUES ($1, $2, $3) RETURNING *`,
      [nama_kategori.trim(), poin, deskripsi ? deskripsi.trim() : null]
    );
    return res.status(201).json({ success: true, message: 'Kategori berhasil ditambahkan.', data: result.rows[0] });
  } catch (err) {
    console.error('createCategory error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menambahkan kategori.' });
  }
};

// PUT /api/categories/:id (Admin)
const updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { nama_kategori, poin_per_kg, deskripsi } = req.body;
    const poin = Number(poin_per_kg);

    if (!nama_kategori || !nama_kategori.trim() || !Number.isInteger(poin) || poin <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Nama kategori wajib diisi dan poin_per_kg harus bilangan bulat > 0.',
      });
    }

    const result = await pool.query(
      `UPDATE trash_categories
       SET nama_kategori = $1, poin_per_kg = $2, deskripsi = $3
       WHERE id = $4 RETURNING *`,
      [nama_kategori.trim(), poin, deskripsi ? deskripsi.trim() : null, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Kategori tidak ditemukan.' });
    }
    return res.json({ success: true, message: 'Kategori berhasil diperbarui.', data: result.rows[0] });
  } catch (err) {
    console.error('updateCategory error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui kategori.' });
  }
};

// DELETE /api/categories/:id (Admin)
const deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM trash_categories WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Kategori tidak ditemukan.' });
    }
    return res.json({ success: true, message: 'Kategori berhasil dihapus.' });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(409).json({
        success: false,
        message: 'Kategori tidak dapat dihapus karena masih dipakai pada transaksi setoran.',
      });
    }
    console.error('deleteCategory error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menghapus kategori.' });
  }
};

module.exports = { getCategories, createCategory, updateCategory, deleteCategory };