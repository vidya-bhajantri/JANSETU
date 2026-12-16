import express from 'express';
import {
  submitWorkerExplanation,
  getPenalties,
  getPenaltyById,
  reviewPenalty,
} from '../controllers/penaltyController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';
import { uploadImages } from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.use(protect);

router.post('/', authorize('worker'), uploadImages.array('evidence', 4), submitWorkerExplanation);
router.get('/', authorize('admin', 'worker'), getPenalties);
router.get('/:id', authorize('admin', 'worker'), getPenaltyById);
router.put('/:id/review', authorize('admin'), reviewPenalty);

export default router;
