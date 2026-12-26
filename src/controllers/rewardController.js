const pool = require('../config/db');

// GET /api/rewards?search=...
const getRewards = async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    const query = search
      ? 'SELECT * FROM reward_items WHERE nama_reward ILIKE $1 ORDER BY id ASC'
      : 'SELECT * FROM reward_items ORDER BY id ASC';
    const params = search ? [`%${search}%`] : [];
    const result = await pool.query(query, params);
    return res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error('getRewards error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memuat katalog reward.' });
  }
};

// POST /api/rewards (Admin)
const createReward = async (req, res) => {
  try {
    const { nama_reward, poin_dibutuhkan, stok, deskripsi } = req.body;
    const poin = Number(poin_dibutuhkan);
    const stokNum = Number(stok);

    if (
      !nama_reward ||
      !nama_reward.trim() ||
      !Number.isInteger(poin) ||
      poin <= 0 ||
      !Number.isInteger(stokNum) ||
      stokNum < 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Periksa kembali nama hadiah, poin_dibutuhkan (> 0), dan stok (>= 0).',
      });
    }

    const result = await pool.query(
      `INSERT INTO reward_items (nama_reward, poin_dibutuhkan, stok, deskripsi)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [nama_reward.trim(), poin, stokNum, deskripsi ? deskripsi.trim() : null]
    );
    return res.status(201).json({ success: true, message: 'Reward berhasil ditambahkan.', data: result.rows[0] });
  } catch (err) {
    console.error('createReward error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menambahkan reward.' });
  }
};

// PUT /api/rewards/:id (Admin)
const updateReward = async (req, res) => {
  try {
    const { id } = req.params;
    const { nama_reward, poin_dibutuhkan, stok, deskripsi } = req.body;
    const poin = Number(poin_dibutuhkan);
    const stokNum = Number(stok);

    if (
      !nama_reward ||
      !nama_reward.trim() ||
      !Number.isInteger(poin) ||
      poin <= 0 ||
      !Number.isInteger(stokNum) ||
      stokNum < 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Periksa kembali nama hadiah, poin_dibutuhkan (> 0), dan stok (>= 0).',
      });
    }

    const result = await pool.query(
      `UPDATE reward_items
       SET nama_reward = $1, poin_dibutuhkan = $2, stok = $3, deskripsi = $4
       WHERE id = $5 RETURNING *`,
      [nama_reward.trim(), poin, stokNum, deskripsi ? deskripsi.trim() : null, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Reward tidak ditemukan.' });
    }
    return res.json({ success: true, message: 'Reward berhasil diperbarui.', data: result.rows[0] });
  } catch (err) {
    console.error('updateReward error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui reward.' });
  }
};

// DELETE /api/rewards/:id (Admin)
const deleteReward = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM reward_items WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Reward tidak ditemukan.' });
    }
    return res.json({ success: true, message: 'Reward berhasil dihapus.' });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(409).json({
        success: false,
        message: 'Reward tidak dapat dihapus karena masih dipakai pada riwayat penukaran.',
      });
    }
    console.error('deleteReward error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menghapus reward.' });
  }
};

module.exports = { getRewards, createReward, updateReward, deleteReward };