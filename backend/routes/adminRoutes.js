import express from 'express';
import {
  getAdminDashboard,
  getAdminComplaints,
  getAdminWorkers,
  createWorkerAccount,
  toggleWorkerStatus,
  getOverdueComplaints,
  triggerOverdueCheck,
  getAdminAnalytics,
  getActivityLog,
} from '../controllers/adminController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect, authorize('admin'));

router.get('/dashboard', getAdminDashboard);
router.get('/complaints', getAdminComplaints);
router.get('/workers', getAdminWorkers);
router.post('/workers', createWorkerAccount);
router.put('/workers/:id/toggle', toggleWorkerStatus);
router.get('/overdue', getOverdueComplaints);
router.post('/overdue/check', triggerOverdueCheck);
router.get('/analytics', getAdminAnalytics);
router.get('/activity', getActivityLog);

export default router;
