// Minutes Controller — Biên bản & Ký duyệt
// Workflow: Draft → Submit → Approve/Reject → PDF Export

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const PDFDocument = require('pdfkit');

function decodeBase64Image(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  try {
    return Buffer.from(base64, 'base64');
  } catch (_) {
    return null;
  }
}

/**
 * GET /api/minutes/meetings/:meetingId
 * Lấy biên bản của cuộc họp
 */
async function getMinutes(req, res, next) {
  try {
    const { meetingId } = req.params;

    const minutes = await prisma.minutesDraft.findUnique({
      where: { meetingId },
      include: {
        approvals: {
          include: {
            approver: { select: { id: true, name: true, email: true, role: true } }
          },
          orderBy: { order: 'asc' }
        },
        meeting: {
          select: {
            id: true,
            title: true,
            scheduledAt: true,
            location: true,
            attendees: {
              include: { user: { select: { id: true, name: true, role: true } } }
            }
          }
        }
      }
    });

    if (!minutes) {
      return res.status(404).json({
        success: false,
        error: 'Chưa có biên bản cho cuộc họp này',
        code: 'MINUTES_NOT_FOUND'
      });
    }

    res.json({ success: true, data: minutes });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/minutes/meetings/:meetingId
 * Lưu bản thảo biên bản (auto-save)
 */
async function saveDraft(req, res, next) {
  try {
    const { meetingId } = req.params;
    const { contentJson, aiSummary, aiDecisions, aiActionItems } = req.body;

    const minutes = await prisma.minutesDraft.upsert({
      where: { meetingId },
      update: {
        contentJson,
        aiSummary,
        aiDecisions,
        aiActionItems,
        version: { increment: 1 }
      },
      create: {
        meetingId,
        contentJson,
        aiSummary,
        aiDecisions,
        aiActionItems,
        status: 'DRAFT'
      }
    });

    res.json({ success: true, data: minutes });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/minutes/meetings/:meetingId/submit
 * Thư ký gửi biên bản để lãnh đạo duyệt
 */
async function submitForApproval(req, res, next) {
  try {
    const { meetingId } = req.params;
    const { approverIds } = req.body; // Danh sách ID lãnh đạo cần ký

    const minutes = await prisma.minutesDraft.findUnique({
      where: { meetingId }
    });

    if (!minutes) {
      return res.status(404).json({
        success: false,
        error: 'Chưa có biên bản',
        code: 'MINUTES_NOT_FOUND'
      });
    }

    // Cập nhật trạng thái
    await prisma.minutesDraft.update({
      where: { id: minutes.id },
      data: { status: 'PENDING_APPROVAL' }
    });

    // Tạo approval records cho từng lãnh đạo
    if (approverIds && approverIds.length > 0) {
      await prisma.minutesApproval.createMany({
        data: approverIds.map((approverId, index) => ({
          minutesId: minutes.id,
          approverId,
          order: index + 1,
          status: 'PENDING'
        }))
      });
    }

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'submit_approval',
        targetType: 'Minutes',
        targetId: minutes.id,
        metadata: { meetingId, approverIds }
      }
    });

    // TODO: Gửi thông báo cho lãnh đạo

    res.json({
      success: true,
      data: { message: 'Biên bản đã được gửi để phê duyệt' }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/minutes/:minutesId/approve
 * Lãnh đạo phê duyệt biên bản
 */
async function approve(req, res, next) {
  try {
    const { minutesId } = req.params;
    const { signatureData, comment } = req.body;

    // Tìm approval record của lãnh đạo hiện tại
    const approval = await prisma.minutesApproval.findFirst({
      where: {
        minutesId,
        approverId: req.user.id,
        status: 'PENDING'
      }
    });

    if (!approval) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy yêu cầu phê duyệt hoặc bạn đã duyệt rồi',
        code: 'APPROVAL_NOT_FOUND'
      });
    }

    // Cập nhật approval
    await prisma.minutesApproval.update({
      where: { id: approval.id },
      data: {
        status: 'APPROVED',
        signatureData,
        comment,
        approvedAt: new Date()
      }
    });

    // Kiểm tra tất cả đã duyệt chưa
    const pendingApprovals = await prisma.minutesApproval.count({
      where: { minutesId, status: 'PENDING' }
    });

    // Nếu tất cả đã duyệt → cập nhật biên bản thành APPROVED
    if (pendingApprovals === 0) {
      await prisma.minutesDraft.update({
        where: { id: minutesId },
        data: { status: 'APPROVED' }
      });
    }

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'approve',
        targetType: 'Minutes',
        targetId: minutesId
      }
    });

    res.json({
      success: true,
      data: {
        message: 'Đã phê duyệt biên bản thành công',
        allApproved: pendingApprovals === 0
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/minutes/:minutesId/reject
 * Lãnh đạo từ chối biên bản
 */
async function reject(req, res, next) {
  try {
    const { minutesId } = req.params;
    const { comment } = req.body;

    const approval = await prisma.minutesApproval.findFirst({
      where: {
        minutesId,
        approverId: req.user.id,
        status: 'PENDING'
      }
    });

    if (!approval) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy yêu cầu phê duyệt',
        code: 'APPROVAL_NOT_FOUND'
      });
    }

    // Từ chối
    await prisma.minutesApproval.update({
      where: { id: approval.id },
      data: { status: 'REJECTED', comment, approvedAt: new Date() }
    });

    // Đưa biên bản về trạng thái REJECTED
    await prisma.minutesDraft.update({
      where: { id: minutesId },
      data: { status: 'REJECTED' }
    });

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'reject',
        targetType: 'Minutes',
        targetId: minutesId,
        metadata: { comment }
      }
    });

    res.json({
      success: true,
      data: { message: 'Đã từ chối biên bản. Thư ký sẽ nhận thông báo để chỉnh sửa.' }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/minutes/:minutesId/export
 * Export biên bản ra PDF
 */
async function exportPDF(req, res, next) {
  try {
    const { minutesId } = req.params;

    const minutes = await prisma.minutesDraft.findUnique({
      where: { id: minutesId },
      include: {
        meeting: {
          include: {
            attendees: { include: { user: { select: { name: true, role: true } } } }
          }
        },
        approvals: {
          include: { approver: { select: { name: true } } }
        }
      }
    });

    if (!minutes) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy biên bản',
        code: 'MINUTES_NOT_FOUND'
      });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="bien-ban-${minutesId}.pdf"`);

    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    doc.pipe(res);

    const meeting = minutes.meeting;
    doc.fontSize(16).text('BIÊN BẢN CUỘC HỌP', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(11).text(`Cuộc họp: ${meeting?.title || '—'}`);
    doc.text(`Thời gian: ${meeting?.scheduledAt ? new Date(meeting.scheduledAt).toLocaleString('vi-VN') : '—'}`);
    doc.text(`Địa điểm: ${meeting?.location || '—'}`);
    doc.moveDown();

    if (minutes.aiSummary) {
      doc.fontSize(12).text('Tóm tắt điều hành', { underline: true });
      doc.moveDown(0.25);
      doc.fontSize(11).text(String(minutes.aiSummary));
      doc.moveDown();
    }

    const decisions = Array.isArray(minutes.aiDecisions) ? minutes.aiDecisions : [];
    if (decisions.length) {
      doc.fontSize(12).text('Quyết định', { underline: true });
      doc.moveDown(0.25);
      doc.fontSize(11);
      decisions.forEach((d, idx) => doc.text(`${idx + 1}. ${String(d)}`));
      doc.moveDown();
    }

    const actionItems = Array.isArray(minutes.aiActionItems) ? minutes.aiActionItems : [];
    if (actionItems.length) {
      doc.fontSize(12).text('Nhiệm vụ (Action items)', { underline: true });
      doc.moveDown(0.25);
      doc.fontSize(11);
      actionItems.forEach((a, idx) => {
        const task = a?.task || a?.content || '';
        const assignee = a?.assignee || a?.owner || '';
        const deadline = a?.deadline || '';
        doc.text(`${idx + 1}. ${task} — Phụ trách: ${assignee}${deadline ? ` — Hạn: ${deadline}` : ''}`);
      });
      doc.moveDown();
    }

    doc.fontSize(12).text('Phê duyệt', { underline: true });
    doc.moveDown(0.25);

    const approvals = minutes.approvals || [];
    if (!approvals.length) {
      doc.fontSize(11).text('Chưa có phê duyệt.');
    } else {
      for (const appr of approvals) {
        const approverName = appr?.approver?.name || '—';
        const status = appr?.status || 'PENDING';
        doc.fontSize(11).text(`- ${approverName}: ${status}${appr?.approvedAt ? ` (${new Date(appr.approvedAt).toLocaleString('vi-VN')})` : ''}`);
        if (appr?.signatureData) {
          const img = decodeBase64Image(appr.signatureData);
          if (img) {
            doc.moveDown(0.25);
            try {
              doc.image(img, { fit: [180, 80] });
            } catch (_) {
              // ignore lỗi decode/format
            }
            doc.moveDown(0.25);
          }
        }
      }
    }

    doc.end();
  } catch (error) {
    next(error);
  }
}

module.exports = { getMinutes, saveDraft, submitForApproval, approve, reject, exportPDF };
