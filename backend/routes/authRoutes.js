import express from 'express';
import {
  getBootstrapStatus,
  bootstrapAdmin,
  registerCitizen,
  login,
  logout,
  getMe,
} from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/bootstrap-status', getBootstrapStatus);
router.post('/bootstrap-admin', bootstrapAdmin);
router.post('/register', registerCitizen);
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', protect, getMe);

export default router;
