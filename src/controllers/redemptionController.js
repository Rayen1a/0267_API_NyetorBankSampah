const pool = require('../config/db');
const { sendTelegramMessage } = require('../services/telegramService');

// POST /api/redemptions (Nasabah)
const createRedemption = async (req, res) => {
  try {
    const rewardId = Number(req.body.reward_item_id);
    if (!Number.isInteger(rewardId) || rewardId <= 0) {
      return res.status(400).json({ success: false, message: 'Item reward wajib dipilih.' });
    }

    const [userRes, itemRes] = await Promise.all([
      pool.query('SELECT total_poin FROM users WHERE id = $1', [req.user.id]),
      pool.query('SELECT * FROM reward_items WHERE id = $1', [rewardId]),
    ]);

    if (itemRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Item reward tidak ditemukan.' });
    }

    const userPoin = userRes.rows[0].total_poin;
    const item = itemRes.rows[0];

    if (item.stok <= 0) {
      return res.status(400).json({ success: false, message: 'Stok hadiah sedang habis.' });
    }
    if (userPoin < item.poin_dibutuhkan) {
      return res.status(400).json({ success: false, message: 'Saldo poin Anda tidak mencukupi.' });
    }

    const result = await pool.query(
      `INSERT INTO reward_redemptions (user_id, reward_item_id, poin_ditukar, status)
       VALUES ($1, $2, $3, 'Menunggu') RETURNING *`,
      [req.user.id, item.id, item.poin_dibutuhkan]
    );
    return res.status(201).json({
      success: true,
      message: 'Pengajuan penukaran reward berhasil dikirim.',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('createRedemption error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengajukan penukaran reward.' });
  }
};

// GET /api/redemptions (Admin: semua; Nasabah: milik sendiri)
const getRedemptions = async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const statusFilter = req.query.status;
    const conditions = [];
    const params = [];

    if (!isAdmin) {
      params.push(req.user.id);
      conditions.push(`r.user_id = $${params.length}`);
    }
    if (statusFilter) {
      params.push(statusFilter);
      conditions.push(`r.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT r.*, u.nama AS nama_nasabah, u.blok_rumah, u.telegram_chat_id, i.nama_reward, i.stok
       FROM reward_redemptions r
       JOIN users u ON u.id = r.user_id
       JOIN reward_items i ON i.id = r.reward_item_id
       ${whereClause}
       ORDER BY r.created_at DESC`,
      params
    );
    return res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error('getRedemptions error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memuat riwayat penukaran.' });
  }
};

// PATCH /api/redemptions/:id/cancel (Nasabah)
const cancelRedemption = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `UPDATE reward_redemptions
       SET status = 'Dibatalkan'
       WHERE id = $1 AND user_id = $2 AND status = 'Menunggu'
       RETURNING *`,
      [id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Pengajuan penukaran tidak ditemukan atau tidak dapat dibatalkan.',
      });
    }
    return res.json({ success: true, message: 'Pengajuan penukaran dibatalkan.', data: result.rows[0] });
  } catch (err) {
    console.error('cancelRedemption error:', err);
    return res.status(500).json({ success: false, message: 'Gagal membatalkan penukaran.' });
  }
};

// PATCH /api/redemptions/:id/approve (Admin — atomik BEGIN...COMMIT + Telegram)
const approveRedemption = async (req, res) => {
  const { id } = req.params;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const redRes = await client.query(
      'SELECT * FROM reward_redemptions WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (redRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Data penukaran tidak ditemukan.' });
    }

    const redemption = redRes.rows[0];
    if (redemption.status !== 'Menunggu') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Penukaran sudah berstatus '${redemption.status}'.`,
      });
    }

    const userRes = await client.query(
      'SELECT id, nama, total_poin, telegram_chat_id FROM users WHERE id = $1 FOR UPDATE',
      [redemption.user_id]
    );
    const itemRes = await client.query(
      'SELECT id, nama_reward, stok FROM reward_items WHERE id = $1 FOR UPDATE',
      [redemption.reward_item_id]
    );

    const user = userRes.rows[0];
    const item = itemRes.rows[0];

    if (user.total_poin < redemption.poin_ditukar) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Saldo poin nasabah tidak mencukupi.' });
    }
    if (item.stok <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Stok hadiah habis.' });
    }

    await client.query(
      'UPDATE users SET total_poin = total_poin - $1 WHERE id = $2',
      [redemption.poin_ditukar, user.id]
    );
    await client.query(
      'UPDATE reward_items SET stok = stok - 1 WHERE id = $1',
      [item.id]
    );
    const updatedRed = await client.query(
      `UPDATE reward_redemptions SET status = 'Sudah menukarkan poin' WHERE id = $1 RETURNING *`,
      [id]
    );

    await client.query('COMMIT');

    const pesan = `Pengajuan Reward nyetorbanksampah Karang Taruna Perumahan Mutiara Jaya Regency untuk item ${item.nama_reward} sebesar ${redemption.poin_ditukar} poin telah DISETUJUI. Silakan ambil hadiah di Pos Karang Taruna.`;
    const telegramResult = await sendTelegramMessage(user.telegram_chat_id, pesan);

    return res.json({
      success: true,
      message: 'Penukaran reward disetujui.',
      data: updatedRed.rows[0],
      telegram: telegramResult,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('approveRedemption error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menyetujui penukaran reward.' });
  } finally {
    client.release();
  }
};

// PATCH /api/redemptions/:id/reject (Admin + alasan + Telegram)
const rejectRedemption = async (req, res) => {
  try {
    const { id } = req.params;
    const { alasan_penolakan } = req.body;

    if (!alasan_penolakan || alasan_penolakan.trim().length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Alasan penolakan wajib diisi (minimal 5 karakter).',
      });
    }

    const updated = await pool.query(
      `UPDATE reward_redemptions r
       SET status = 'Ditolak', alasan_penolakan = $1
       FROM users u, reward_items i
       WHERE r.id = $2
         AND r.status = 'Menunggu'
         AND u.id = r.user_id
         AND i.id = r.reward_item_id
       RETURNING r.*, u.telegram_chat_id, i.nama_reward`,
      [alasan_penolakan.trim(), id]
    );

    if (updated.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Data penukaran tidak ditemukan atau sudah diproses.',
      });
    }

    const row = updated.rows[0];
    const pesan = `Pengajuan Reward nyetorbanksampah Karang Taruna Perumahan Mutiara Jaya Regency untuk item ${row.nama_reward} DITOLAK. Alasan: ${row.alasan_penolakan}. Poin Anda tetap utuh.`;
    const telegramResult = await sendTelegramMessage(row.telegram_chat_id, pesan);

    return res.json({
      success: true,
      message: 'Penukaran reward ditolak.',
      data: row,
      telegram: telegramResult,
    });
  } catch (err) {
    console.error('rejectRedemption error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menolak penukaran reward.' });
  }
};

module.exports = {
  createRedemption,
  getRedemptions,
  cancelRedemption,
  approveRedemption,
  rejectRedemption,
};