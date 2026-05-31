// Meeting Routes — Quản lý lịch họp
const express = require('express');
const router = express.Router();
const meetingController = require('./meeting.controller');
const { authenticate, authorize } = require('../../middleware/auth');

router.use(authenticate);

// CRUD cuộc họp
router.get('/', meetingController.getMeetings);
router.post('/', authorize('ADMIN', 'SECRETARIAT'), meetingController.createMeeting);
router.get('/:id', meetingController.getMeetingById);
router.patch('/:id', authorize('ADMIN', 'SECRETARIAT'), meetingController.updateMeeting);
router.delete('/:id', authorize('ADMIN', 'SECRETARIAT'), meetingController.deleteMeeting);

// Chuyển trạng thái cuộc họp
router.post('/:id/start', authorize('ADMIN', 'SECRETARIAT'), meetingController.startMeeting);
router.post('/:id/end', authorize('ADMIN', 'SECRETARIAT'), meetingController.endMeeting);

module.exports = router;
