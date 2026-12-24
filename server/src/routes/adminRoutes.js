import express from 'express';
import {
  getAdminStats,
  getAllMoviesAdmin,
  createMovie,
  updateMovie,
  deleteMovie,
  createSeries,
  updateSeries,
  upsertSeriesSeason,
  addSeriesEpisode,
  updateSeriesEpisode,
} from '../controllers/adminController.js';
import { protect, requireAdmin } from '../middleware/auth.js';
import { uploadMovieFiles } from '../middleware/upload.js';

const router = express.Router();

// All admin routes require valid JWT AND role === 'admin'
router.use(protect, requireAdmin);

router.get('/stats', getAdminStats);
router.get('/movies', getAllMoviesAdmin);
router.post('/movies', uploadMovieFiles, createMovie);
router.put('/movies/:id', uploadMovieFiles, updateMovie);
router.delete('/movies/:id', deleteMovie);

// Dedicated additive endpoints for TV Series (Seasons & Episodes)
router.post('/series', createSeries);
router.put('/series/:id', updateSeries);
router.post('/series/:id/seasons', upsertSeriesSeason);
router.post(
  '/series/:id/seasons/:seasonNumber/episodes',
  addSeriesEpisode
);
router.patch(
  '/series/:id/seasons/:seasonNumber/episodes/:episodeNumber',
  updateSeriesEpisode
);

export default router;
