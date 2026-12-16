import express from 'express';
import {
  createComplaint,
  getComplaints,
  getComplaintById,
  updateComplaintStatus,
  assignWorker,
  acceptAssignment,
  updateDeadline,
  submitResolution,
  verifyResolution,
} from '../controllers/complaintController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';
import { uploadImages } from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.use(protect);

router.post('/', authorize('citizen'), uploadImages.array('images', 4), createComplaint);
router.get('/', getComplaints);
router.get('/:id', getComplaintById);
router.put('/:id/status', authorize('admin'), updateComplaintStatus);
router.put('/:id/assign', authorize('admin'), assignWorker);
router.put('/:id/accept', authorize('worker'), acceptAssignment);
router.put('/:id/deadline', authorize('worker', 'admin'), updateDeadline);
router.post('/:id/resolution', authorize('worker'), uploadImages.array('images', 4), submitResolution);
router.put('/:id/verify', authorize('admin'), verifyResolution);

export default router;
