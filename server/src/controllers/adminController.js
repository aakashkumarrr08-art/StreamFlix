import mongoose from 'mongoose';
import Movie from '../models/Movie.js';
import User from '../models/User.js';
import { cleanupMulterFiles, deleteFileSafe } from '../utils/fileHelpers.js';
import {
  ensureBrowserCompatibleVideo,
  queueLowerQualityTranscoding,
  isMovieTranscoding,
} from '../utils/mediaProcessor.js';
import { isRemoteUrl, hasRealR2Credentials } from '../utils/r2Storage.js';

const QUALITY_FIELD_MAP = {
  '480p': 'video480p',
  '720p': 'video720p',
  '1080p': 'video1080p',
};

function parseGenres(rawGenres, fallbackGenre) {
  const input = rawGenres ?? fallbackGenre;
  if (!input) return [];

  let items = [];
  if (Array.isArray(input)) {
    items = input;
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = trimmed.split(',');
      }
    } else {
      items = trimmed.split(',');
    }
  }

  const normalized = items
    .map((g) => String(g).trim())
    .filter(Boolean);

  return [...new Set(normalized)];
}

function parseBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    return ['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase());
  }
  return Boolean(value);
}

function canTranscodeMissingVariants(videoQualities) {
  const qualities = videoQualities || {};
  let sourcePath = null;
  let needsVariants = false;

  if (qualities['1080p']) {
    sourcePath = qualities['1080p'];
    needsVariants = !qualities['720p'] || !qualities['480p'];
  } else if (qualities['720p']) {
    sourcePath = qualities['720p'];
    needsVariants = !qualities['480p'];
  }

  if (!sourcePath || !needsVariants) return false;
  return isRemoteUrl(sourcePath) ? hasRealR2Credentials() : true;
}

function serializeAdminMovie(movie) {
  const qualities = ['480p', '720p', '1080p'].filter((q) => Boolean(movie.videoQualities?.[q]));
  return {
    _id: movie._id,
    title: movie.title,
    description: movie.description,
    genres: movie.genres,
    releaseYear: movie.releaseYear,
    duration: movie.duration,
    posterPath: movie.posterPath,
    videoQualities: movie.videoQualities,
    availableQualities: qualities,
    transcoding: isMovieTranscoding(movie._id),
    featured: Boolean(movie.featured),
    categoryType: movie.categoryType || 'movie',
    languages: movie.languages || ['Hindi', 'English', 'Tamil', 'Telugu'],
    maturityRating: movie.maturityRating || 'U/A 16+',
    views: movie.views || 0,
    uploadedBy: movie.uploadedBy,
    createdAt: movie.createdAt,
    updatedAt: movie.updatedAt,
  };
}

export async function getAdminStats(req, res) {
  try {
    const [totalMovies, totalUsers, totalAdmins, totalAccounts, viewsAgg] = await Promise.all([
      Movie.countDocuments(),
      User.countDocuments({ role: 'user' }),
      User.countDocuments({ role: 'admin' }),
      User.countDocuments(),
      Movie.aggregate([
        { $group: { _id: null, totalViews: { $sum: '$views' } } },
      ]),
    ]);

    const totalViews = viewsAgg[0]?.totalViews || 0;

    return res.status(200).json({
      totalMovies,
      totalUsers,
      totalAdmins,
      totalAccounts,
      totalViews,
    });
  } catch (err) {
    console.error('Error fetching admin stats:', err);
    return res.status(500).json({ message: 'Failed to load dashboard statistics.' });
  }
}

export async function getAllMoviesAdmin(req, res) {
  try {
    const movies = await Movie.find().sort({ createdAt: -1 }).lean();
    return res.status(200).json({
      movies: movies.map(serializeAdminMovie),
    });
  } catch (err) {
    console.error('Error fetching admin movies:', err);
    return res.status(500).json({ message: 'Failed to load movies.' });
  }
}

function parseVideoQualitiesBody(body) {
  let raw = body?.videoQualities;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = {};
    }
  }
  const obj = raw && typeof raw === 'object' ? raw : {};
  const pickUrl = (q, altField) => {
    const candidate = obj[q] ?? body?.[altField];
    return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : null;
  };
  return {
    '480p': pickUrl('480p', 'videoUrl480p'),
    '720p': pickUrl('720p', 'videoUrl720p'),
    '1080p': pickUrl('1080p', 'videoUrl1080p'),
  };
}

export async function createMovie(req, res) {
  try {
    const {
      title,
      description,
      genres,
      genre,
      releaseYear,
      duration,
      featured,
      categoryType,
      languages,
      maturityRating,
      posterUrl,
      posterPath: bodyPosterPath,
    } = req.body;
    const files = req.files || {};

    const parsedGenres = parseGenres(genres, genre);
    const parsedYear = Number(releaseYear);

    if (!title || !String(title).trim()) {
      await cleanupMulterFiles(files);
      return res.status(400).json({ message: 'Movie title is required.' });
    }
    if (!description || !String(description).trim()) {
      await cleanupMulterFiles(files);
      return res.status(400).json({ message: 'Movie description is required.' });
    }
    if (parsedGenres.length === 0) {
      await cleanupMulterFiles(files);
      return res.status(400).json({ message: 'At least one genre is required.' });
    }
    if (!Number.isInteger(parsedYear) || parsedYear < 1888 || parsedYear > 2100) {
      await cleanupMulterFiles(files);
      return res.status(400).json({ message: 'Release year must be a valid year between 1888 and 2100.' });
    }
    if (!duration || !String(duration).trim()) {
      await cleanupMulterFiles(files);
      return res.status(400).json({ message: 'Movie duration is required.' });
    }

    const posterFile = files.poster?.[0];
    const resolvedPosterPath = posterFile
      ? `/uploads/posters/${posterFile.filename}`
      : typeof (posterUrl || bodyPosterPath) === 'string' && (posterUrl || bodyPosterPath).trim()
      ? (posterUrl || bodyPosterPath).trim()
      : null;

    if (!resolvedPosterPath) {
      await cleanupMulterFiles(files);
      return res.status(400).json({ message: 'Poster/thumbnail image is required.' });
    }

    const bodyQualities = parseVideoQualitiesBody(req.body);
    const videoQualities = {
      '480p': files.video480p?.[0]
        ? `/uploads/videos/${files.video480p[0].filename}`
        : bodyQualities['480p'],
      '720p': files.video720p?.[0]
        ? `/uploads/videos/${files.video720p[0].filename}`
        : bodyQualities['720p'],
      '1080p': files.video1080p?.[0]
        ? `/uploads/videos/${files.video1080p[0].filename}`
        : bodyQualities['1080p'],
    };

    const hasAnyVideo = Object.values(videoQualities).some(Boolean);
    if (!hasAnyVideo) {
      await cleanupMulterFiles(files);
      return res.status(400).json({
        message: 'Please upload at least one video quality file (480p, 720p, or 1080p).',
      });
    }

    // Ensure locally uploaded video files use browser-compatible MP4 container & AAC audio
    for (const [quality, fieldName] of Object.entries(QUALITY_FIELD_MAP)) {
      const uploadedFile = files[fieldName]?.[0];
      if (uploadedFile && videoQualities[quality]) {
        videoQualities[quality] = await ensureBrowserCompatibleVideo(
          uploadedFile.path,
          videoQualities[quality]
        );
      }
    }

    const isFeatured = parseBoolean(featured);
    if (isFeatured) {
      await Movie.updateMany({ featured: true }, { $set: { featured: false } });
    }

    const parsedLanguages = parseGenres(languages);

    const movie = await Movie.create({
      title: String(title).trim(),
      description: String(description).trim(),
      genres: parsedGenres,
      releaseYear: parsedYear,
      duration: String(duration).trim(),
      posterPath: resolvedPosterPath,
      videoQualities,
      featured: isFeatured,
      categoryType: categoryType === 'series' ? 'series' : 'movie',
      languages: parsedLanguages.length > 0 ? parsedLanguages : ['Hindi', 'English', 'Tamil', 'Telugu'],
      maturityRating: maturityRating ? String(maturityRating).trim() : 'U/A 16+',
      uploadedBy: req.user._id,
    });

    const shouldTranscode = canTranscodeMissingVariants(movie.videoQualities);

    if (shouldTranscode) {
      queueLowerQualityTranscoding(movie._id);
    }

    return res.status(201).json({
      message: shouldTranscode
        ? 'Movie uploaded! Generating lower-resolution streams (720p/480p) in the background.'
        : 'Movie uploaded successfully.',
      movie: serializeAdminMovie(movie),
    });
  } catch (err) {
    await cleanupMulterFiles(req.files);
    if (err.name === 'ValidationError') {
      const msg = Object.values(err.errors)[0]?.message || 'Validation error.';
      return res.status(400).json({ message: msg });
    }
    console.error('Create movie error:', err);
    return res.status(500).json({ message: 'Failed to upload movie.' });
  }
}

export async function updateMovie(req, res) {
  const files = req.files || {};

  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      await cleanupMulterFiles(files);
      return res.status(400).json({ message: 'Invalid movie ID.' });
    }

    const movie = await Movie.findById(id);
    if (!movie) {
      await cleanupMulterFiles(files);
      return res.status(404).json({ message: 'Movie not found.' });
    }

    const {
      title,
      description,
      genres,
      genre,
      releaseYear,
      duration,
      featured,
      removeQualities,
      categoryType,
      languages,
      maturityRating,
      posterUrl,
      posterPath: bodyPosterPath,
    } = req.body;

    if (categoryType === 'movie' || categoryType === 'series') {
      movie.categoryType = categoryType;
    }
    if (languages !== undefined) {
      const parsedLangs = parseGenres(languages);
      if (parsedLangs.length > 0) movie.languages = parsedLangs;
    }
    if (maturityRating !== undefined && String(maturityRating).trim()) {
      movie.maturityRating = String(maturityRating).trim();
    }

    if (title !== undefined) {
      if (!String(title).trim()) {
        await cleanupMulterFiles(files);
        return res.status(400).json({ message: 'Movie title cannot be empty.' });
      }
      movie.title = String(title).trim();
    }

    if (description !== undefined) {
      if (!String(description).trim()) {
        await cleanupMulterFiles(files);
        return res.status(400).json({ message: 'Movie description cannot be empty.' });
      }
      movie.description = String(description).trim();
    }

    if (genres !== undefined || genre !== undefined) {
      const parsedGenres = parseGenres(genres, genre);
      if (parsedGenres.length === 0) {
        await cleanupMulterFiles(files);
        return res.status(400).json({ message: 'At least one genre is required.' });
      }
      movie.genres = parsedGenres;
    }

    if (releaseYear !== undefined) {
      const parsedYear = Number(releaseYear);
      if (!Number.isInteger(parsedYear) || parsedYear < 1888 || parsedYear > 2100) {
        await cleanupMulterFiles(files);
        return res.status(400).json({ message: 'Release year must be between 1888 and 2100.' });
      }
      movie.releaseYear = parsedYear;
    }

    if (duration !== undefined) {
      if (!String(duration).trim()) {
        await cleanupMulterFiles(files);
        return res.status(400).json({ message: 'Duration cannot be empty.' });
      }
      movie.duration = String(duration).trim();
    }

    const filesToDeleteAfterSave = [];

    const replacementPosterUrl =
      typeof (posterUrl || bodyPosterPath) === 'string' && (posterUrl || bodyPosterPath).trim()
        ? (posterUrl || bodyPosterPath).trim()
        : null;

    if (files.poster?.[0]) {
      filesToDeleteAfterSave.push(movie.posterPath);
      movie.posterPath = `/uploads/posters/${files.poster[0].filename}`;
    } else if (replacementPosterUrl && replacementPosterUrl !== movie.posterPath) {
      filesToDeleteAfterSave.push(movie.posterPath);
      movie.posterPath = replacementPosterUrl;
    }

    const nextQualities = {
      '480p': movie.videoQualities?.['480p'] || null,
      '720p': movie.videoQualities?.['720p'] || null,
      '1080p': movie.videoQualities?.['1080p'] || null,
    };

    if (removeQualities) {
      const toRemove = parseGenres(removeQualities);
      for (const q of toRemove) {
        if (QUALITY_FIELD_MAP[q] && nextQualities[q]) {
          filesToDeleteAfterSave.push(nextQualities[q]);
          nextQualities[q] = null;
        }
      }
    }

    const bodyQualities = parseVideoQualitiesBody(req.body);

    let updatedHigherQualitySource = false;
    for (const [quality, fieldName] of Object.entries(QUALITY_FIELD_MAP)) {
      const uploadedFile = files[fieldName]?.[0];
      const bodyQualityUrl = bodyQualities[quality];
      if (uploadedFile) {
        if (nextQualities[quality]) {
          filesToDeleteAfterSave.push(nextQualities[quality]);
        }
        nextQualities[quality] = `/uploads/videos/${uploadedFile.filename}`;
        if (quality === '1080p' || quality === '720p') {
          updatedHigherQualitySource = true;
        }
      } else if (bodyQualityUrl && bodyQualityUrl !== nextQualities[quality]) {
        if (nextQualities[quality]) {
          filesToDeleteAfterSave.push(nextQualities[quality]);
        }
        nextQualities[quality] = bodyQualityUrl;
        if (quality === '1080p' || quality === '720p') {
          updatedHigherQualitySource = true;
        }
      }
    }

    if (!Object.values(nextQualities).some(Boolean)) {
      await cleanupMulterFiles(files);
      return res.status(400).json({
        message: 'A movie must keep at least one video quality file (480p, 720p, or 1080p).',
      });
    }

    // Ensure newly uploaded local video files use browser-compatible MP4 container & AAC audio
    for (const [quality, fieldName] of Object.entries(QUALITY_FIELD_MAP)) {
      const uploadedFile = files[fieldName]?.[0];
      if (uploadedFile && nextQualities[quality] && !isRemoteUrl(nextQualities[quality])) {
        nextQualities[quality] = await ensureBrowserCompatibleVideo(
          uploadedFile.path,
          nextQualities[quality]
        );
      }
    }

    movie.videoQualities = nextQualities;

    if (featured !== undefined) {
      const isFeatured = parseBoolean(featured);
      if (isFeatured) {
        await Movie.updateMany(
          { _id: { $ne: movie._id }, featured: true },
          { $set: { featured: false } }
        );
      }
      movie.featured = isFeatured;
    }

    await movie.save();
    await Promise.all(filesToDeleteAfterSave.map((p) => deleteFileSafe(p)));

    const shouldTranscodeAfterUpdate =
      updatedHigherQualitySource && canTranscodeMissingVariants(movie.videoQualities);

    if (shouldTranscodeAfterUpdate) {
      queueLowerQualityTranscoding(movie._id);
    }

    return res.status(200).json({
      message: shouldTranscodeAfterUpdate
        ? 'Movie updated! Generating lower-resolution streams (720p/480p) in the background.'
        : 'Movie updated successfully.',
      movie: serializeAdminMovie(movie),
    });
  } catch (err) {
    await cleanupMulterFiles(files);
    if (err.name === 'ValidationError') {
      const msg = Object.values(err.errors)[0]?.message || 'Validation error.';
      return res.status(400).json({ message: msg });
    }
    console.error('Update movie error:', err);
    return res.status(500).json({ message: 'Failed to update movie.' });
  }
}

export async function deleteMovie(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid movie ID.' });
    }

    const movie = await Movie.findByIdAndDelete(id);
    if (!movie) {
      return res.status(404).json({ message: 'Movie not found.' });
    }

    const filesToDelete = [
      movie.posterPath,
      movie.videoQualities?.['480p'],
      movie.videoQualities?.['720p'],
      movie.videoQualities?.['1080p'],
    ].filter(Boolean);

    await Promise.all(filesToDelete.map((p) => deleteFileSafe(p)));

    return res.status(200).json({ message: 'Movie and associated media files deleted.' });
  } catch (err) {
    console.error('Delete movie error:', err);
    return res.status(500).json({ message: 'Failed to delete movie.' });
  }
}
