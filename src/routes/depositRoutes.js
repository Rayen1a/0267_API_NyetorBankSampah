const express = require('express');
const router = express.Router();
const {
  createDeposit,
  getDeposits,
  cancelDeposit,
  approveDeposit,
} = require('../controllers/depositController');
const { verifyToken, verifyRole } = require('../middlewares/authMiddleware');

router.post('/', verifyToken, verifyRole('nasabah'), createDeposit);
router.get('/', verifyToken, getDeposits);
router.patch('/:id/cancel', verifyToken, verifyRole('nasabah'), cancelDeposit);
router.patch('/:id/approve', verifyToken, verifyRole('admin'), approveDeposit);

module.exports = router;