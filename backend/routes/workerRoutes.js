import express from 'express';
import {
  getWorkerDashboard,
  getWorkerAssignments,
  updateAssignmentProgress,
} from '../controllers/workerController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';
import { uploadImages } from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.use(protect, authorize('worker'));

router.get('/dashboard', getWorkerDashboard);
router.get('/assignments', getWorkerAssignments);
router.put('/assignments/:id/progress', uploadImages.array('images', 4), updateAssignmentProgress);

export default router;
