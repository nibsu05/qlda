// Transcript Routes — Phiên âm cuộc họp
const express = require('express');
const router = express.Router();
const transcriptController = require('./transcript.controller');
const { authenticate, authorize } = require('../../middleware/auth');

router.use(authenticate);

// Lấy transcript đầy đủ của recording
router.get('/recordings/:recordingId', transcriptController.getTranscript);

// Map speaker labels → tên thật
router.patch(
  '/recordings/:recordingId/speakers',
  authorize('ADMIN', 'SECRETARIAT'),
  transcriptController.mapSpeakers
);

module.exports = router;
