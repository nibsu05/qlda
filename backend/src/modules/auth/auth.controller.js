// Auth Controller — Xử lý logic xác thực
// Đăng nhập, đăng xuất, refresh token, quên/reset mật khẩu

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const { v4: uuidv4 } = require('uuid');
const prisma = new PrismaClient();

/**
 * Tạo cặp access token + refresh token
 */
function generateTokens(user) {
  const accessToken = jwt.sign(
    { userId: user.id, email: user.email, role: user.role, name: user.name },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRY || '15m' }
  );

  const refreshToken = jwt.sign(
    { userId: user.id, tokenId: uuidv4() },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRY || '7d' }
  );

  return { accessToken, refreshToken };
}

/**
 * POST /api/auth/login
 * Đăng nhập bằng email + password
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng nhập email và mật khẩu',
        code: 'MISSING_CREDENTIALS'
      });
    }

    // Tìm user theo email
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Email hoặc mật khẩu không đúng',
        code: 'INVALID_CREDENTIALS'
      });
    }

    // Kiểm tra tài khoản có bị vô hiệu hóa
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        error: 'Tài khoản đã bị vô hiệu hóa. Liên hệ quản trị viên.',
        code: 'ACCOUNT_DISABLED'
      });
    }

    // Kiểm tra mật khẩu
    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        error: 'Email hoặc mật khẩu không đúng',
        code: 'INVALID_CREDENTIALS'
      });
    }

    // Tạo token
    const { accessToken, refreshToken } = generateTokens(user);

    // Lưu refresh token vào database
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 ngày

    await prisma.refreshToken.create({
      data: {
        token: refreshToken,
        userId: user.id,
        expiresAt
      }
    });

    // Set refresh token vào httpOnly cookie
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 ngày
    });

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'login',
        targetType: 'User',
        targetId: user.id,
        metadata: { ip: req.ip, userAgent: req.headers['user-agent'] }
      }
    });

    res.json({
      success: true,
      data: {
        accessToken,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          department: user.department,
          avatarUrl: user.avatarUrl
        }
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/logout
 * Đăng xuất — thu hồi refresh token
 */
async function logout(req, res, next) {
  try {
    const refreshToken = req.cookies.refreshToken;

    if (refreshToken) {
      // Thu hồi refresh token
      await prisma.refreshToken.updateMany({
        where: { token: refreshToken },
        data: { revoked: true }
      });
    }

    // Xóa cookie
    res.clearCookie('refreshToken');

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'logout',
        targetType: 'User',
        targetId: req.user.id
      }
    });

    res.json({ success: true, data: { message: 'Đăng xuất thành công' } });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/refresh
 * Làm mới access token bằng refresh token từ cookie
 */
async function refreshToken(req, res, next) {
  try {
    const token = req.cookies.refreshToken;

    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Không tìm thấy refresh token',
        code: 'NO_REFRESH_TOKEN'
      });
    }

    // Verify refresh token
    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);

    // Kiểm tra trong database
    const savedToken = await prisma.refreshToken.findUnique({
      where: { token },
      include: { user: true }
    });

    if (!savedToken || savedToken.revoked || savedToken.expiresAt < new Date()) {
      return res.status(401).json({
        success: false,
        error: 'Refresh token không hợp lệ hoặc đã hết hạn',
        code: 'INVALID_REFRESH_TOKEN'
      });
    }

    // Tạo token mới
    const user = savedToken.user;
    const { accessToken, refreshToken: newRefreshToken } = generateTokens(user);

    // Thu hồi token cũ, tạo token mới
    await prisma.refreshToken.update({
      where: { id: savedToken.id },
      data: { revoked: true }
    });

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await prisma.refreshToken.create({
      data: {
        token: newRefreshToken,
        userId: user.id,
        expiresAt
      }
    });

    // Set cookie mới
    res.cookie('refreshToken', newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    res.json({
      success: true,
      data: { accessToken }
    });
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: 'Refresh token không hợp lệ',
        code: 'INVALID_REFRESH_TOKEN'
      });
    }
    next(error);
  }
}

/**
 * POST /api/auth/forgot-password
 * Gửi email reset mật khẩu (stub — chỉ trả về thông báo)
 */
async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng nhập email',
        code: 'MISSING_EMAIL'
      });
    }

    // Luôn trả về thành công để không lộ email có tồn tại hay không
    res.json({
      success: true,
      data: {
        message: 'Nếu email tồn tại trong hệ thống, bạn sẽ nhận được link đặt lại mật khẩu.'
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/reset-password
 * Đặt lại mật khẩu (stub)
 */
async function resetPassword(req, res, next) {
  try {
    res.json({
      success: true,
      data: { message: 'Chức năng đang được phát triển' }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/me
 * Lấy thông tin user hiện tại
 */
async function getMe(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        department: true,
        phone: true,
        avatarUrl: true,
        isActive: true,
        createdAt: true
      }
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy thông tin người dùng',
        code: 'USER_NOT_FOUND'
      });
    }

    res.json({ success: true, data: user });
  } catch (error) {
    next(error);
  }
}

module.exports = { login, logout, refreshToken, forgotPassword, resetPassword, getMe };
