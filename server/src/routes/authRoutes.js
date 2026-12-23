import express from 'express';
import {
  registerUser,
  loginUser,
  loginAdmin,
  logoutUser,
  getMe,
} from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/admin/login', loginAdmin);
router.post('/logout', logoutUser);
router.get('/me', protect, getMe);

export default router;
