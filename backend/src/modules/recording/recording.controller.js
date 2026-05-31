// Recording Controller — Upload và xử lý AI pipeline
// Core feature: upload audio → VAD → Diarization → STT → Post-process

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const { recordingQueue } = require('../../queue/recording.queue');

/**
 * POST /api/recordings/meetings/:meetingId/upload
 * Upload file âm thanh và kích hoạt AI pipeline
 */
async function uploadRecording(req, res, next) {
  try {
    const { meetingId } = req.params;

    // Kiểm tra cuộc họp tồn tại
    const meeting = await prisma.meeting.findUnique({ where: { id: meetingId } });
    if (!meeting) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy cuộc họp',
        code: 'MEETING_NOT_FOUND'
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng chọn file âm thanh',
        code: 'NO_FILE'
      });
    }

    // Tạo recording record
    const recording = await prisma.recording.create({
      data: {
        meetingId,
        storageKey: req.file.filename,
        fileSizeMb: parseFloat((req.file.size / (1024 * 1024)).toFixed(2)),
        status: 'PENDING'
      }
    });

    // Đẩy job vào BullMQ để xử lý AI pipeline bất đồng bộ
    try {
      await recordingQueue.add(
        'process-recording',
        { recordingId: recording.id, storageKey: recording.storageKey, meetingId },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 3000 },
          removeOnComplete: 100,
          removeOnFail: 100
        }
      );
    } catch (e) {
      await prisma.recording.update({
        where: { id: recording.id },
        data: { status: 'FAILED', failedStep: 'vad' }
      });
      return res.status(503).json({
        success: false,
        error: 'Hàng đợi xử lý (Redis) chưa sẵn sàng. Vui lòng khởi động Redis và thử lại.',
        code: 'QUEUE_UNAVAILABLE'
      });
    }

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'upload',
        targetType: 'Recording',
        targetId: recording.id,
        metadata: {
          meetingId,
          fileName: req.file.originalname,
          fileSizeMb: recording.fileSizeMb
        }
      }
    });

    res.status(201).json({
      success: true,
      data: {
        recording,
        message: 'File đã được upload thành công. AI đang xử lý...'
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/recordings/:id/status
 * Lấy trạng thái xử lý recording
 */
async function getRecordingStatus(req, res, next) {
  try {
    const recording = await prisma.recording.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        status: true,
        failedStep: true,
        retryCount: true,
        durationSeconds: true,
        wer: true,
        createdAt: true
      }
    });

    if (!recording) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy bản ghi âm',
        code: 'RECORDING_NOT_FOUND'
      });
    }

    res.json({ success: true, data: recording });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/recordings/meetings/:meetingId
 * Lấy danh sách recordings của cuộc họp
 */
async function getRecordingsByMeeting(req, res, next) {
  try {
    const recordings = await prisma.recording.findMany({
      where: { meetingId: req.params.meetingId },
      orderBy: { createdAt: 'desc' }
    });

    res.json({ success: true, data: recordings });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/recordings/:id
 * Xóa bản ghi âm (xóa record trong DB và file vật lý nếu cần)
 */
async function deleteRecording(req, res, next) {
  try {
    const { id } = req.params;

    const recording = await prisma.recording.findUnique({
      where: { id }
    });

    if (!recording) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy bản ghi âm',
        code: 'RECORDING_NOT_FOUND'
      });
    }

    // Xóa trong database (các transcript segment sẽ bị xóa theo do CASCADE)
    await prisma.recording.delete({
      where: { id }
    });

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'delete',
        targetType: 'Recording',
        targetId: id
      }
    });

    res.json({ success: true, data: { message: 'Đã xóa bản ghi âm thành công' } });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/recordings/:id
 * Đổi tên bản ghi âm
 */
async function renameRecording(req, res, next) {
  try {
    const { id } = req.params;
    const { title } = req.body;

    if (!title) {
      return res.status(400).json({ success: false, error: 'Tên bản ghi âm không được để trống' });
    }

    const recording = await prisma.recording.update({
      where: { id },
      data: { title }
    });

    res.json({ success: true, data: recording });
  } catch (error) {
    next(error);
  }
}

module.exports = { uploadRecording, getRecordingStatus, getRecordingsByMeeting, deleteRecording, renameRecording };
