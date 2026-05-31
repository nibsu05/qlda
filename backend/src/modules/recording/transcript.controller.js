// Transcript Controller — Quản lý phiên âm
// Xem transcript, map speaker labels → tên thật

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * GET /api/transcripts/recordings/:recordingId
 * Lấy toàn bộ transcript segments của recording
 */
async function getTranscript(req, res, next) {
  try {
    const { recordingId } = req.params;

    const recording = await prisma.recording.findUnique({
      where: { id: recordingId },
      select: {
        id: true,
        status: true,
        meetingId: true,
        durationSeconds: true,
        storageKey: true,
        fileDeletedAt: true
      }
    });

    if (!recording) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy bản ghi âm',
        code: 'RECORDING_NOT_FOUND'
      });
    }

    const segments = await prisma.transcriptSegment.findMany({
      where: { recordingId },
      orderBy: { startSeconds: 'asc' }
    });

    // Lấy danh sách speaker labels duy nhất
    const speakers = [...new Set(segments.map(s => s.speakerLabel))].map(label => ({
      label,
      name: segments.find(s => s.speakerLabel === label)?.speakerName || null
    }));

    const apiBase = process.env.API_PUBLIC_URL
      ? String(process.env.API_PUBLIC_URL).replace(/\/$/, '')
      : 'http://localhost:3001';
    const audioUrl = recording.storageKey && !recording.fileDeletedAt
      ? `${apiBase}/uploads/${recording.storageKey}`
      : null;

    res.json({
      success: true,
      data: {
        recording: { ...recording, audioUrl },
        segments,
        speakers,
        totalSegments: segments.length
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/transcripts/recordings/:recordingId/speakers
 * Map speaker labels → tên thật
 * Body: { mappings: [{ label: "SPEAKER_00", name: "Nguyễn Văn A" }] }
 */
async function mapSpeakers(req, res, next) {
  try {
    const { recordingId } = req.params;
    const { mappings } = req.body;

    if (!mappings || !Array.isArray(mappings)) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng cung cấp danh sách ánh xạ người nói',
        code: 'INVALID_MAPPINGS'
      });
    }

    // Cập nhật từng mapping
    for (const { label, name } of mappings) {
      await prisma.transcriptSegment.updateMany({
        where: { recordingId, speakerLabel: label },
        data: { speakerName: name }
      });
    }

    // Ghi audit log
    await prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'map_speakers',
        targetType: 'Recording',
        targetId: recordingId,
        metadata: { mappings }
      }
    });

    res.json({
      success: true,
      data: { message: 'Đã cập nhật tên người nói thành công' }
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { getTranscript, mapSpeakers };
