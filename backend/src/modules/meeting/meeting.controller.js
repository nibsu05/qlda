// Meeting Controller — Quản lý cuộc họp
// Tạo, sửa, xóa, chuyển trạng thái cuộc họp

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * GET /api/meetings
 * Lấy danh sách cuộc họp (lọc theo role)
 */
async function getMeetings(req, res, next) {
  try {
    const { page = 1, limit = 20, status, search } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const user = req.user;

    // Điều kiện lọc
    const where = {};
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { location: { contains: search, mode: 'insensitive' } }
      ];
    }

    // Lọc theo role: DELEGATE/LEADER/GUEST chỉ thấy cuộc họp mình tham gia
    if (['DELEGATE', 'LEADER', 'GUEST'].includes(user.role)) {
      where.OR = [
        { createdById: user.id },
        { attendees: { some: { userId: user.id } } }
      ];
    }

    const [meetings, total] = await Promise.all([
      prisma.meeting.findMany({
        where,
        include: {
          createdBy: { select: { id: true, name: true, email: true } },
          attendees: {
            include: { user: { select: { id: true, name: true, email: true, role: true } } }
          },
          agendaItems: { orderBy: { order: 'asc' } },
          _count: { select: { recordings: true } }
        },
        skip,
        take: parseInt(limit),
        orderBy: { scheduledAt: 'desc' }
      }),
      prisma.meeting.count({ where })
    ]);

    res.json({
      success: true,
      data: {
        meetings,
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
 * POST /api/meetings
 * Tạo cuộc họp mới
 */
async function createMeeting(req, res, next) {
  try {
    const { title, type, scheduledAt, endAt, location, roomNumber, description, attendees, agendaItems } = req.body;

    if (!title || !scheduledAt) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng nhập tiêu đề và thời gian bắt đầu',
        code: 'MISSING_FIELDS'
      });
    }

    const meeting = await prisma.meeting.create({
      data: {
        title,
        type,
        scheduledAt: new Date(scheduledAt),
        endAt: endAt ? new Date(endAt) : null,
        location,
        roomNumber,
        description,
        createdById: req.user.id,
        // Tạo attendees nếu có
        attendees: attendees ? {
          create: attendees.map(a => ({
            userId: a.userId || null,
            externalName: a.externalName || null,
            role: a.role || 'MEMBER',
            isRequired: a.isRequired !== false
          }))
        } : undefined,
        // Tạo agenda items nếu có
        agendaItems: agendaItems ? {
          create: agendaItems.map((item, index) => ({
            order: index + 1,
            title: item.title,
            duration: item.duration,
            presenterId: item.presenterId
          }))
        } : undefined
      },
      include: {
        createdBy: { select: { id: true, name: true } },
        attendees: { include: { user: { select: { id: true, name: true } } } },
        agendaItems: { orderBy: { order: 'asc' } }
      }
    });

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'create',
        targetType: 'Meeting',
        targetId: meeting.id,
        metadata: { title }
      }
    });

    res.status(201).json({ success: true, data: meeting });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/meetings/:id
 * Lấy chi tiết cuộc họp
 */
async function getMeetingById(req, res, next) {
  try {
    const meeting = await prisma.meeting.findUnique({
      where: { id: req.params.id },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        attendees: {
          include: { user: { select: { id: true, name: true, email: true, role: true, department: true } } }
        },
        agendaItems: {
          orderBy: { order: 'asc' },
          include: { presenter: { select: { id: true, name: true } } }
        },
        recordings: {
          select: { id: true, status: true, durationSeconds: true, createdAt: true }
        },
        minutes: {
          select: { id: true, status: true, version: true, updatedAt: true }
        }
      }
    });

    if (!meeting) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy cuộc họp',
        code: 'MEETING_NOT_FOUND'
      });
    }

    res.json({ success: true, data: meeting });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/meetings/:id
 * Cập nhật cuộc họp
 */
async function updateMeeting(req, res, next) {
  try {
    const { id } = req.params;
    const { title, type, scheduledAt, endAt, location, roomNumber, description, attendees } = req.body;

    const updateData = {};
    if (title) updateData.title = title;
    if (type) updateData.type = type;
    if (scheduledAt) updateData.scheduledAt = new Date(scheduledAt);
    if (endAt) updateData.endAt = new Date(endAt);
    if (location !== undefined) updateData.location = location;
    if (roomNumber !== undefined) updateData.roomNumber = roomNumber;
    if (description !== undefined) updateData.description = description;

    // Cập nhật danh sách thành viên nếu có truyền lên
    if (attendees && Array.isArray(attendees)) {
      updateData.attendees = {
        deleteMany: {}, // Xóa toàn bộ thành viên cũ
        create: attendees.map(a => ({
          userId: a.userId || null,
          externalName: a.externalName || null,
          role: a.role || 'MEMBER',
          isRequired: a.isRequired !== false
        }))
      };
    }

    const meeting = await prisma.meeting.update({
      where: { id },
      data: updateData,
      include: {
        createdBy: { select: { id: true, name: true } },
        attendees: { include: { user: { select: { id: true, name: true } } } }
      }
    });

    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'update',
        targetType: 'Meeting',
        targetId: id,
        metadata: { updatedFields: Object.keys(updateData) }
      }
    });

    res.json({ success: true, data: meeting });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/meetings/:id
 * Xóa hoàn toàn cuộc họp
 */
async function deleteMeeting(req, res, next) {
  try {
    const { id } = req.params;

    await prisma.meeting.delete({
      where: { id }
    });

    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'delete',
        targetType: 'Meeting',
        targetId: id
      }
    });

    res.json({ success: true, data: { message: 'Cuộc họp đã được xóa' } });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/meetings/:id/start
 * Bắt đầu cuộc họp → IN_PROGRESS
 */
async function startMeeting(req, res, next) {
  try {
    const meeting = await prisma.meeting.update({
      where: { id: req.params.id },
      data: { status: 'IN_PROGRESS' }
    });

    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'start',
        targetType: 'Meeting',
        targetId: meeting.id
      }
    });

    res.json({ success: true, data: meeting });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/meetings/:id/end
 * Kết thúc cuộc họp → COMPLETED
 */
async function endMeeting(req, res, next) {
  try {
    const meeting = await prisma.meeting.update({
      where: { id: req.params.id },
      data: {
        status: 'COMPLETED',
        endAt: new Date()
      }
    });

    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'end',
        targetType: 'Meeting',
        targetId: meeting.id
      }
    });

    res.json({ success: true, data: meeting });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getMeetings, createMeeting, getMeetingById,
  updateMeeting, deleteMeeting, startMeeting, endMeeting
};
