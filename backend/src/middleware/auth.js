// Middleware xác thực JWT và phân quyền RBAC
// Kiểm tra access token + role trước khi xử lý request

const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * Middleware xác thực: kiểm tra access token trong header
 * Authorization: Bearer <token>
 */
function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'Chưa đăng nhập. Vui lòng cung cấp token xác thực.',
        code: 'UNAUTHORIZED'
      });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);

    // Gắn thông tin user vào request
    req.user = {
      id: decoded.userId,
      email: decoded.email,
      role: decoded.role,
      name: decoded.name
    };

    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        code: 'TOKEN_EXPIRED'
      });
    }
    return res.status(401).json({
      success: false,
      error: 'Token không hợp lệ',
      code: 'INVALID_TOKEN'
    });
  }
}

/**
 * Middleware phân quyền: kiểm tra role có nằm trong danh sách cho phép
 * Sử dụng: authorize('ADMIN', 'SECRETARIAT')
 */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Chưa xác thực',
        code: 'UNAUTHORIZED'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `Bạn không có quyền thực hiện chức năng này. Yêu cầu vai trò: ${allowedRoles.join(', ')}`,
        code: 'FORBIDDEN'
      });
    }

    next();
  };
}

module.exports = { authenticate, authorize };
