import express from 'express';
import {
  getMovies,
  getMovieById,
  streamMovieQuality,
  recordMovieView,
  toggleMyList,
  toggleLikeMovie,
  saveWatchProgress,
} from '../controllers/movieController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Catalog browsing is open; watching/streaming and personal library actions require authentication
router.get('/', getMovies);
router.get('/:id', protect, getMovieById);
router.get('/:id/stream/:quality', protect, streamMovieQuality);
router.post('/:id/view', protect, recordMovieView);
router.post('/:id/mylist', protect, toggleMyList);
router.post('/:id/like', protect, toggleLikeMovie);
router.post('/:id/progress', protect, saveWatchProgress);

export default router;
