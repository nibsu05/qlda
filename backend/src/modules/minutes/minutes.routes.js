// Minutes Routes — Biên bản cuộc họp & Ký duyệt
const express = require('express');
const router = express.Router();
const minutesController = require('./minutes.controller');
const { authenticate, authorize } = require('../../middleware/auth');

router.use(authenticate);

// Lấy biên bản của cuộc họp
router.get('/meetings/:meetingId', minutesController.getMinutes);

// Lưu bản thảo biên bản
router.put('/meetings/:meetingId', authorize('ADMIN', 'SECRETARIAT'), minutesController.saveDraft);

// Gửi duyệt
router.post('/meetings/:meetingId/submit', authorize('ADMIN', 'SECRETARIAT'), minutesController.submitForApproval);

// Lãnh đạo duyệt (tạm cho phép cả SECRETARIAT/ADMIN để test)
router.post('/:minutesId/approve', authorize('LEADER', 'ADMIN', 'SECRETARIAT'), minutesController.approve);

// Lãnh đạo từ chối
router.post('/:minutesId/reject', authorize('LEADER', 'ADMIN', 'SECRETARIAT'), minutesController.reject);

// Export PDF
router.get('/:minutesId/export', minutesController.exportPDF);

module.exports = router;
