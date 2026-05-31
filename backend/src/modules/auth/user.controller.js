// User Controller — CRUD người dùng
// Chỉ Admin mới được truy cập

const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * GET /api/users
 * Lấy danh sách tất cả users
 */
async function getUsers(req, res, next) {
  try {
    const { page = 1, limit = 20, search, role, isActive } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    // Điều kiện lọc
    const where = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { department: { contains: search, mode: 'insensitive' } }
      ];
    }
    if (role) where.role = role;
    if (isActive !== undefined) where.isActive = isActive === 'true';

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          department: true,
          phone: true,
          isActive: true,
          avatarUrl: true,
          createdAt: true
        },
        skip,
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' }
      }),
      prisma.user.count({ where })
    ]);

    res.json({
      success: true,
      data: {
        users,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          totalPages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/users
 * Tạo tài khoản mới
 */
async function createUser(req, res, next) {
  try {
    const { email, name, password, role, department, phone } = req.body;

    // Validate input
    if (!email || !name || !password) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng điền đầy đủ: email, tên, mật khẩu',
        code: 'MISSING_FIELDS'
      });
    }

    // Kiểm tra email đã tồn tại
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({
        success: false,
        error: 'Email đã được sử dụng',
        code: 'EMAIL_EXISTS'
      });
    }

    // Hash mật khẩu
    const rounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    const passwordHash = await bcrypt.hash(password, rounds);

    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        role: role || 'DELEGATE',
        department,
        phone
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        department: true,
        phone: true,
        isActive: true,
        createdAt: true
      }
    });

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'create',
        targetType: 'User',
        targetId: user.id,
        metadata: { email, name, role: role || 'DELEGATE' }
      }
    });

    res.status(201).json({ success: true, data: user });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/users/:id
 * Cập nhật thông tin user
 */
async function updateUser(req, res, next) {
  try {
    const { id } = req.params;
    const { name, email, phone, department, role, password } = req.body;

    const updateData = {};
    if (name) updateData.name = name;
    if (email) updateData.email = email;
    if (phone) updateData.phone = phone;
    if (department) updateData.department = department;
    if (role) updateData.role = role;
    if (password) {
      const rounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
      updateData.passwordHash = await bcrypt.hash(password, rounds);
    }

    const user = await prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        department: true,
        phone: true,
        isActive: true
      }
    });

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'update',
        targetType: 'User',
        targetId: id,
        metadata: { updatedFields: Object.keys(updateData) }
      }
    });

    res.json({ success: true, data: user });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/users/:id
 * Vô hiệu hóa tài khoản (soft delete)
 */
async function deactivateUser(req, res, next) {
  try {
    const { id } = req.params;

    // Không cho phép tự vô hiệu hóa chính mình
    if (id === req.user.id) {
      return res.status(400).json({
        success: false,
        error: 'Không thể vô hiệu hóa tài khoản của chính bạn',
        code: 'SELF_DEACTIVATION'
      });
    }

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy người dùng',
        code: 'USER_NOT_FOUND'
      });
    }

    // Toggle active status
    const updated = await prisma.user.update({
      where: { id },
      data: { isActive: !user.isActive },
      select: { id: true, name: true, isActive: true }
    });

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: updated.isActive ? 'activate' : 'deactivate',
        targetType: 'User',
        targetId: id
      }
    });

    res.json({
      success: true,
      data: {
        ...updated,
        message: updated.isActive ? 'Tài khoản đã được kích hoạt' : 'Tài khoản đã bị vô hiệu hóa'
      }
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { getUsers, createUser, updateUser, deactivateUser };
