const express = require('express');
const router = express.Router();
const {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} = require('../controllers/categoryController');
const { verifyToken, verifyRole } = require('../middlewares/authMiddleware');

router.get('/', verifyToken, getCategories);
router.post('/', verifyToken, verifyRole('admin'), createCategory);
router.put('/:id', verifyToken, verifyRole('admin'), updateCategory);
router.delete('/:id', verifyToken, verifyRole('admin'), deleteCategory);

module.exports = router;