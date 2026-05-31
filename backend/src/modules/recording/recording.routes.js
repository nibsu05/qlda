// Recording Routes — Ghi âm & AI Pipeline
const express = require('express');
const router = express.Router();
const recordingController = require('./recording.controller');
const { authenticate, authorize } = require('../../middleware/auth');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

// Cấu hình multer cho upload file audio
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, process.env.UPLOAD_DIR || './uploads');
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `recording-${uuidv4()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024 // 2GB
  },
  fileFilter: (req, file, cb) => {
    // Chỉ cho phép file audio
    const allowedMimes = [
      'audio/mpeg', 'audio/wav', 'audio/mp3', 'audio/x-wav',
      'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/m4a',
      'audio/x-m4a', 'video/webm' // WebM từ MediaRecorder
    ];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Định dạng file không được hỗ trợ: ${file.mimetype}. Chỉ chấp nhận MP3, WAV, M4A, WebM.`));
    }
  }
});

router.use(authenticate);

// Upload file âm thanh
router.post(
  '/meetings/:meetingId/upload',
  authorize('ADMIN', 'SECRETARIAT'),
  upload.single('audio'),
  recordingController.uploadRecording
);

// Lấy trạng thái xử lý
router.get('/:id/status', recordingController.getRecordingStatus);

// Lấy danh sách recordings của cuộc họp
router.get('/meetings/:meetingId', recordingController.getRecordingsByMeeting);

// Xóa bản ghi âm
router.delete(
  '/:id',
  authorize('ADMIN', 'SECRETARIAT'),
  recordingController.deleteRecording
);

// Đổi tên bản ghi âm
router.patch(
  '/:id',
  authorize('ADMIN', 'SECRETARIAT'),
  recordingController.renameRecording
);

module.exports = router;
