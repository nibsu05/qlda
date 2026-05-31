// Middleware xử lý lỗi tập trung
// Tất cả lỗi trả về format chuẩn: { success, error, code }

function errorHandler(err, req, res, next) {
  console.error('[Error]', err.message);
  
  // Lỗi validation từ express-validator
  if (err.type === 'VALIDATION_ERROR') {
    return res.status(400).json({
      success: false,
      error: err.message,
      code: 'VALIDATION_ERROR',
      details: err.details
    });
  }

  // Lỗi Prisma
  if (err.code === 'P2002') {
    return res.status(409).json({
      success: false,
      error: 'Dữ liệu đã tồn tại (trùng lặp)',
      code: 'DUPLICATE_ENTRY'
    });
  }

  if (err.code === 'P2025') {
    return res.status(404).json({
      success: false,
      error: 'Không tìm thấy dữ liệu',
      code: 'NOT_FOUND'
    });
  }

  // Lỗi JWT
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      success: false,
      error: 'Token không hợp lệ',
      code: 'INVALID_TOKEN'
    });
  }

  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      error: 'Token đã hết hạn',
      code: 'TOKEN_EXPIRED'
    });
  }

  // Lỗi upload file
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      success: false,
      error: 'File vượt quá giới hạn cho phép (2GB)',
      code: 'FILE_TOO_LARGE'
    });
  }

  // Lỗi chung
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    success: false,
    error: err.message || 'Lỗi máy chủ nội bộ',
    code: err.code || 'INTERNAL_ERROR'
  });
}

module.exports = { errorHandler };
