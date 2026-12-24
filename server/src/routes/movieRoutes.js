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

// Catalog browsing, movie details, search, and video streaming are public (Guest Mode)
// Watchlist, likes, and user watch progress remain strictly authenticated
router.get('/', getMovies);
router.get('/:id', getMovieById);
router.get('/:id/stream/:quality', streamMovieQuality);
router.post('/:id/view', recordMovieView);
router.post('/:id/mylist', protect, toggleMyList);
router.post('/:id/like', protect, toggleLikeMovie);
router.post('/:id/progress', protect, saveWatchProgress);

export default router;
