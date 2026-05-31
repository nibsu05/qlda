// Auth Routes — Xác thực người dùng
// POST /api/auth/login, logout, refresh, forgot-password, reset-password

const express = require('express');
const router = express.Router();
const authController = require('./auth.controller');
const { authenticate } = require('../../middleware/auth');

// Đăng nhập
router.post('/login', authController.login);

// Đăng xuất (cần auth)
router.post('/logout', authenticate, authController.logout);

// Làm mới access token bằng refresh token
router.post('/refresh', authController.refreshToken);

// Quên mật khẩu — gửi email reset
router.post('/forgot-password', authController.forgotPassword);

// Đặt lại mật khẩu
router.post('/reset-password', authController.resetPassword);

// Lấy thông tin user hiện tại
router.get('/me', authenticate, authController.getMe);

module.exports = router;
