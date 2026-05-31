// BullMQ queue + worker cho pipeline AI
// Worker chạy trong cùng process backend (MVP) để dùng được Socket.IO instance

const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');

const connection = new IORedis(process.env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
  lazyConnect: true
});

let warnedRedis = false;
connection.on('error', (err) => {
  // Tránh crash do unhandled 'error' event khi Redis chưa sẵn sàng.
  if (!warnedRedis) {
    warnedRedis = true;
    console.warn('[BullMQ] Redis chưa sẵn sàng:', err?.message || err);
  }
});

const recordingQueue = new Queue('recording-pipeline', { connection });

function emitProgress(io, recordingId, payload) {
  if (!io) return;
  io.to(`recording:${recordingId}`).emit('pipeline:progress', { recordingId, ...payload });
}

function emitComplete(io, recordingId, payload) {
  if (!io) return;
  io.to(`recording:${recordingId}`).emit('pipeline:complete', { recordingId, ...payload });
}

function emitError(io, recordingId, payload) {
  if (!io) return;
  io.to(`recording:${recordingId}`).emit('pipeline:error', { recordingId, ...payload });
}

async function callJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`AI service lỗi ${res.status} tại ${url}: ${text}`);
    err.statusCode = 502;
    throw err;
  }
  return await res.json();
}

function initRecordingWorker({ io, prisma }) {
  // Tránh khởi tạo nhiều worker nếu hot-reload
  if (global.__MEETINGOS_RECORDING_WORKER__) return global.__MEETINGOS_RECORDING_WORKER__;

  // Nếu Redis chưa chạy, không khởi tạo worker để tránh spam lỗi.
  // Khi Redis chạy lại, restart backend (hoặc nâng cấp sau: healthcheck + retry init).
  if (connection.status === 'end' || connection.status === 'wait') {
    // best-effort: thử connect 1 lần
    connection.connect().catch(() => {
      console.warn('[BullMQ] Bỏ qua init worker vì Redis chưa sẵn sàng.');
    });
    if (connection.status !== 'ready') return null;
  }

  const worker = new Worker(
    'recording-pipeline',
    async (job) => {
      const { recordingId, storageKey } = job.data;
      const zeroRetentionEnabled = String(process.env.ZERO_RETENTION_ENABLED || 'true') === 'true';
      const zeroRetentionTtlSec = parseInt(process.env.ZERO_RETENTION_TTL || '0', 10) || 0;

      // Cập nhật trạng thái DB
      await prisma.recording.update({
        where: { id: recordingId },
        data: { status: 'PROCESSING', failedStep: null }
      });

      const steps = [
        { key: 'vad', label: 'Phát hiện giọng nói (VAD)' },
        { key: 'diarization', label: 'Nhận diện người nói' },
        { key: 'stt', label: 'Chuyển giọng nói thành văn bản' },
        { key: 'postprocess', label: 'Tóm tắt & trích xuất' }
      ];

      try {
        // Step 1: VAD
        emitProgress(io, recordingId, {
          step: 'vad',
          stepLabel: steps[0].label,
          stepIndex: 0,
          totalSteps: steps.length,
          percent: 0,
          status: 'processing'
        });
        const vad = await callJson(`${process.env.WHISPER_API_URL || 'http://localhost:8000'}/vad`, {
          storageKey
        });
        emitProgress(io, recordingId, {
          step: 'vad',
          stepLabel: steps[0].label,
          stepIndex: 0,
          totalSteps: steps.length,
          percent: 25,
          status: 'completed'
        });

        // Step 2: Diarization
        emitProgress(io, recordingId, {
          step: 'diarization',
          stepLabel: steps[1].label,
          stepIndex: 1,
          totalSteps: steps.length,
          percent: 25,
          status: 'processing'
        });
        const diar = await callJson(`${process.env.PYANNOTE_API_URL || 'http://localhost:8001'}/diarize`, {
          storageKey,
          vadSegments: vad.segments || []
        });
        emitProgress(io, recordingId, {
          step: 'diarization',
          stepLabel: steps[1].label,
          stepIndex: 1,
          totalSteps: steps.length,
          percent: 50,
          status: 'completed'
        });

        // Step 3: STT
        emitProgress(io, recordingId, {
          step: 'stt',
          stepLabel: steps[2].label,
          stepIndex: 2,
          totalSteps: steps.length,
          percent: 50,
          status: 'processing'
        });
        const stt = await callJson(`${process.env.WHISPER_API_URL || 'http://localhost:8000'}/stt`, {
          storageKey,
          diarization: diar.segments || []
        });
        emitProgress(io, recordingId, {
          step: 'stt',
          stepLabel: steps[2].label,
          stepIndex: 2,
          totalSteps: steps.length,
          percent: 75,
          status: 'completed'
        });

        // Lưu transcript segments
        if (Array.isArray(stt.segments) && stt.segments.length > 0) {
          await prisma.transcriptSegment.deleteMany({ where: { recordingId } });
          await prisma.transcriptSegment.createMany({
            data: stt.segments.map((seg) => ({
              recordingId,
              speakerLabel: seg.speakerLabel || 'SPEAKER_00',
              speakerName: seg.speakerName || null,
              startSeconds: seg.startSeconds,
              endSeconds: seg.endSeconds,
              text: seg.text,
              confidence: seg.confidence ?? null
            }))
          });
        }

        // Step 4: Post-process (LLM)
        emitProgress(io, recordingId, {
          step: 'postprocess',
          stepLabel: steps[3].label,
          stepIndex: 3,
          totalSteps: steps.length,
          percent: 75,
          status: 'processing'
        });
        const post = await callJson(`${process.env.WHISPER_API_URL || 'http://localhost:8000'}/postprocess`, {
          transcript: stt.segments || []
        });
        emitProgress(io, recordingId, {
          step: 'postprocess',
          stepLabel: steps[3].label,
          stepIndex: 3,
          totalSteps: steps.length,
          percent: 100,
          status: 'completed'
        });

        const recording = await prisma.recording.findUnique({
          where: { id: recordingId },
          select: { meetingId: true }
        });

        if (recording?.meetingId) {
          await prisma.minutesDraft.upsert({
            where: { meetingId: recording.meetingId },
            update: {
              aiSummary: post.summary || null,
              aiDecisions: post.decisions || null,
              aiActionItems: post.actionItems || null
            },
            create: {
              meetingId: recording.meetingId,
              aiSummary: post.summary || null,
              aiDecisions: post.decisions || null,
              aiActionItems: post.actionItems || null,
              status: 'DRAFT'
            }
          });
        }

        // Hoàn tất recording
        await prisma.recording.update({
          where: { id: recordingId },
          data: {
            status: 'COMPLETED',
            durationSeconds: stt.durationSeconds ?? null,
            wer: stt.wer ?? null
          }
        });

        // Zero-retention: xóa file audio (nếu bật)
        if (zeroRetentionEnabled) {
          const doDelete = async () => {
            const fs = require('fs/promises');
            const uploadDir = process.env.UPLOAD_DIR || './uploads';
            const fullPath = require('path').join(uploadDir, storageKey);
            try {
              await fs.unlink(fullPath);
              await prisma.recording.update({
                where: { id: recordingId },
                data: { fileDeletedAt: new Date() }
              });
              await prisma.auditLog.create({
                data: {
                  userId: null,
                  action: 'zero_retention_delete',
                  targetType: 'Recording',
                  targetId: recordingId,
                  metadata: { storageKey, deletedAt: new Date().toISOString() }
                }
              });
            } catch (e) {
              // Không fail job chỉ vì xóa file lỗi
              await prisma.auditLog.create({
                data: {
                  userId: null,
                  action: 'zero_retention_delete_failed',
                  targetType: 'Recording',
                  targetId: recordingId,
                  metadata: { storageKey, error: String(e?.message || e) }
                }
              });
            }
          };

          if (zeroRetentionTtlSec <= 0) {
            await doDelete();
          } else {
            setTimeout(() => void doDelete(), zeroRetentionTtlSec * 1000);
          }
        }

        emitComplete(io, recordingId, { message: 'Biên bản sẵn sàng để review' });
        return { ok: true };
      } catch (err) {
        const failedStep = err.failedStep || job.data?.currentStep || null;
        await prisma.recording.update({
          where: { id: recordingId },
          data: {
            status: 'FAILED',
            failedStep: failedStep || 'stt'
          }
        });
        emitError(io, recordingId, { message: err.message || 'Pipeline lỗi', step: failedStep });
        throw err;
      }
    },
    {
      connection,
      concurrency: 1
    }
  );

  worker.on('failed', async (job, err) => {
    if (!job) return;
    try {
      await prisma.recording.update({
        where: { id: job.data.recordingId },
        data: { retryCount: { increment: 1 } }
      });
    } catch (_) {
      // ignore
    }
  });

  global.__MEETINGOS_RECORDING_WORKER__ = worker;
  return worker;
}

module.exports = { recordingQueue, initRecordingWorker };

