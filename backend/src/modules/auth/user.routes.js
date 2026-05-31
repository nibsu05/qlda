// User Routes — Quản lý người dùng (Admin only)
// CRUD user, phân quyền

const express = require('express');
const router = express.Router();
const userController = require('./user.controller');
const { authenticate, authorize } = require('../../middleware/auth');

// Tất cả routes yêu cầu đăng nhập
router.use(authenticate);

// Lấy danh sách users (Admin, Thư ký)
router.get('/', authorize('ADMIN', 'SECRETARIAT'), userController.getUsers);

// Tạo user mới (Admin)
router.post('/', authorize('ADMIN'), userController.createUser);

// Cập nhật user (Admin)
router.patch('/:id', authorize('ADMIN'), userController.updateUser);

// Vô hiệu hóa/kích hoạt user (Admin) — soft delete
router.delete('/:id', authorize('ADMIN'), userController.deactivateUser);

module.exports = router;
