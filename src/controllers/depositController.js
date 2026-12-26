const pool = require('../config/db');

// POST /api/deposits (Nasabah)
const createDeposit = async (req, res) => {
  try {
    const { category_id, estimasi_berat_kg, catatan } = req.body;
    const catId = Number(category_id);
    const estBerat = Number(estimasi_berat_kg);

    if (!Number.isInteger(catId) || catId <= 0) {
      return res.status(400).json({ success: false, message: 'Silakan pilih kategori sampah terlebih dahulu.' });
    }
    if (Number.isNaN(estBerat) || estBerat <= 0) {
      return res.status(400).json({ success: false, message: 'Estimasi berat harus berupa angka lebih dari 0 kg.' });
    }

    const catCheck = await pool.query('SELECT id FROM trash_categories WHERE id = $1', [catId]);
    if (catCheck.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Kategori sampah tidak ditemukan.' });
    }

    const result = await pool.query(
      `INSERT INTO deposits (user_id, category_id, estimasi_berat_kg, catatan, status)
       VALUES ($1, $2, $3, $4, 'Menunggu') RETURNING *`,
      [req.user.id, catId, estBerat, catatan ? catatan.trim() : null]
    );
    return res.status(201).json({ success: true, message: 'Pengajuan setoran berhasil dikirim.', data: result.rows[0] });
  } catch (err) {
    console.error('createDeposit error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengajukan setoran sampah.' });
  }
};

// GET /api/deposits (Admin: semua; Nasabah: milik sendiri)
const getDeposits = async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const statusFilter = req.query.status;
    const conditions = [];
    const params = [];

    if (!isAdmin) {
      params.push(req.user.id);
      conditions.push(`d.user_id = $${params.length}`);
    }
    if (statusFilter) {
      params.push(statusFilter);
      conditions.push(`d.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT d.*, u.nama AS nama_nasabah, u.blok_rumah, c.nama_kategori, c.poin_per_kg
       FROM deposits d
       JOIN users u ON u.id = d.user_id
       JOIN trash_categories c ON c.id = d.category_id
       ${whereClause}
       ORDER BY d.created_at DESC`,
      params
    );

    const data = result.rows.map((row) => ({
      ...row,
      estimasi_berat_kg: parseFloat(row.estimasi_berat_kg),
      berat_aktual_kg: row.berat_aktual_kg !== null ? parseFloat(row.berat_aktual_kg) : null,
    }));
    return res.json({ success: true, data });
  } catch (err) {
    console.error('getDeposits error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memuat riwayat setoran.' });
  }
};

// PATCH /api/deposits/:id/cancel (Nasabah, hanya jika status Menunggu)
const cancelDeposit = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `UPDATE deposits
       SET status = 'Dibatalkan'
       WHERE id = $1 AND user_id = $2 AND status = 'Menunggu'
       RETURNING *`,
      [id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Setoran tidak ditemukan atau tidak dapat dibatalkan.',
      });
    }
    return res.json({ success: true, message: 'Pengajuan setoran dibatalkan.', data: result.rows[0] });
  } catch (err) {
    console.error('cancelDeposit error:', err);
    return res.status(500).json({ success: false, message: 'Gagal membatalkan setoran.' });
  }
};

// PATCH /api/deposits/:id/approve (Admin — atomik BEGIN...COMMIT)
const approveDeposit = async (req, res) => {
  const { id } = req.params;
  const beratAktual = Number(req.body.berat_aktual_kg);

  if (Number.isNaN(beratAktual) || beratAktual <= 0) {
    return res.status(400).json({
      success: false,
      message: 'Berat aktual penimbangan harus lebih dari 0 kg.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const depRes = await client.query(
      `SELECT d.*, c.poin_per_kg
       FROM deposits d
       JOIN trash_categories c ON c.id = d.category_id
       WHERE d.id = $1 FOR UPDATE OF d`,
      [id]
    );
    if (depRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Data setoran tidak ditemukan.' });
    }

    const deposit = depRes.rows[0];
    if (deposit.status !== 'Menunggu') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Setoran sudah berstatus '${deposit.status}' dan tidak dapat diverifikasi ulang.`,
      });
    }

    const poinDidapat = Math.round(beratAktual * deposit.poin_per_kg);

    const updatedDep = await client.query(
      `UPDATE deposits
       SET berat_aktual_kg = $1, poin_didapat = $2, status = 'Selesai'
       WHERE id = $3 RETURNING *`,
      [beratAktual, poinDidapat, id]
    );

    const updatedUser = await client.query(
      `UPDATE users
       SET total_poin = total_poin + $1,
           total_berat_kg = total_berat_kg + $2
       WHERE id = $3
       RETURNING id, nama, total_poin, total_berat_kg`,
      [poinDidapat, beratAktual, deposit.user_id]
    );

    await client.query('COMMIT');
    return res.json({
      success: true,
      message: 'Setoran berhasil diverifikasi dan poin telah ditambahkan.',
      data: {
        deposit: updatedDep.rows[0],
        user: updatedUser.rows[0],
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('approveDeposit error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memverifikasi setoran.' });
  } finally {
    client.release();
  }
};

module.exports = { createDeposit, getDeposits, cancelDeposit, approveDeposit };