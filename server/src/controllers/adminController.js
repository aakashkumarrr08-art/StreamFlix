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
  const contentType =
    movie.type === 'series' || movie.categoryType === 'series' ? 'series' : 'movie';

  const serialized = {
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
    type: contentType,
    categoryType: contentType,
    languages: movie.languages || ['Hindi', 'English', 'Tamil', 'Telugu'],
    maturityRating: movie.maturityRating || 'U/A 16+',
    views: movie.views || 0,
    uploadedBy: movie.uploadedBy,
    createdAt: movie.createdAt,
    updatedAt: movie.updatedAt,
  };

  if (contentType === 'series') {
    serialized.backdropUrl = movie.backdropUrl || null;
    serialized.seasons = Array.isArray(movie.seasons) ? movie.seasons : [];
  }

  return serialized;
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

function normalizeEpisodeInput(rawEp, fallbackNumber) {
  const epNum = Math.max(1, Number(rawEp?.episodeNumber) || fallbackNumber);
  const title = typeof rawEp?.title === 'string' ? rawEp.title.trim() : '';
  const description = typeof rawEp?.description === 'string' ? rawEp.description.trim() : '';
  const duration = typeof rawEp?.duration === 'string' ? rawEp.duration.trim() : '';
  const thumbnailUrl =
    typeof rawEp?.thumbnailUrl === 'string' && rawEp.thumbnailUrl.trim()
      ? rawEp.thumbnailUrl.trim()
      : null;

  const rawQualities = rawEp?.videoQualities && typeof rawEp.videoQualities === 'object'
    ? rawEp.videoQualities
    : {};
  const videoUrl =
    typeof rawEp?.videoUrl === 'string' && rawEp.videoUrl.trim()
      ? rawEp.videoUrl.trim()
      : null;

  const videoQualities = {
    '480p': typeof rawQualities['480p'] === 'string' && rawQualities['480p'].trim()
      ? rawQualities['480p'].trim()
      : null,
    '720p': typeof rawQualities['720p'] === 'string' && rawQualities['720p'].trim()
      ? rawQualities['720p'].trim()
      : null,
    '1080p': typeof rawQualities['1080p'] === 'string' && rawQualities['1080p'].trim()
      ? rawQualities['1080p'].trim()
      : null,
  };

  if (videoUrl && !Object.values(videoQualities).some(Boolean)) {
    videoQualities['1080p'] = videoUrl;
  }

  return {
    episodeNumber: epNum,
    title,
    description,
    duration,
    thumbnailUrl,
    videoUrl: videoUrl || videoQualities['1080p'] || videoQualities['720p'] || videoQualities['480p'],
    videoQualities,
  };
}

function normalizeSeasonsPayload(rawSeasons) {
  let list = rawSeasons;
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];

  const normalized = [];
  for (let i = 0; i < list.length; i += 1) {
    const rawSeason = list[i] || {};
    const seasonNumber = Math.max(1, Number(rawSeason.seasonNumber) || i + 1);
    const title =
      typeof rawSeason.title === 'string' && rawSeason.title.trim()
        ? rawSeason.title.trim()
        : `Season ${seasonNumber}`;

    const rawEpisodes = Array.isArray(rawSeason.episodes) ? rawSeason.episodes : [];
    const episodes = rawEpisodes
      .map((ep, idx) => normalizeEpisodeInput(ep, idx + 1))
      .filter((ep) => ep.title && (ep.videoUrl || Object.values(ep.videoQualities).some(Boolean)))
      .sort((a, b) => a.episodeNumber - b.episodeNumber);

    if (episodes.length > 0) {
      normalized.push({
        seasonNumber,
        title,
        episodes,
      });
    }
  }

  return normalized.sort((a, b) => a.seasonNumber - b.seasonNumber);
}

function formatSeriesSummaryDuration(seasons = []) {
  const seasonCount = seasons.length;
  const episodeCount = seasons.reduce((sum, s) => sum + (s.episodes?.length || 0), 0);
  if (seasonCount === 0) return 'Series';
  return `${seasonCount} Season${seasonCount > 1 ? 's' : ''} • ${episodeCount} Ep${episodeCount === 1 ? '' : 's'}`;
}

export async function createSeries(req, res) {
  try {
    const {
      title,
      description,
      genres,
      genre,
      releaseYear,
      languages,
      maturityRating,
      featured,
      posterUrl,
      posterPath: bodyPosterPath,
      backdropUrl,
      seasons: rawSeasons,
    } = req.body || {};

    const parsedGenres = parseGenres(genres, genre);
    const parsedYear = Number(releaseYear) || new Date().getFullYear();

    if (!title || !String(title).trim()) {
      return res.status(400).json({ message: 'Series title is required.' });
    }
    if (!description || !String(description).trim()) {
      return res.status(400).json({ message: 'Series description is required.' });
    }
    if (parsedGenres.length === 0) {
      return res.status(400).json({ message: 'At least one genre is required.' });
    }
    if (!Number.isInteger(parsedYear) || parsedYear < 1888 || parsedYear > 2100) {
      return res.status(400).json({ message: 'Release year must be between 1888 and 2100.' });
    }

    const resolvedPosterPath =
      typeof (posterUrl || bodyPosterPath) === 'string' && (posterUrl || bodyPosterPath).trim()
        ? (posterUrl || bodyPosterPath).trim()
        : null;

    if (!resolvedPosterPath) {
      return res.status(400).json({ message: 'Series poster image is required.' });
    }

    const normalizedSeasons = normalizeSeasonsPayload(rawSeasons);
    if (normalizedSeasons.length === 0) {
      return res.status(400).json({
        message: 'Please add at least one season with one valid episode (title + uploaded video).',
      });
    }

    const isFeatured = parseBoolean(featured);
    if (isFeatured) {
      await Movie.updateMany({ featured: true }, { $set: { featured: false } });
    }

    const parsedLanguages = parseGenres(languages);
    const series = await Movie.create({
      title: String(title).trim(),
      description: String(description).trim(),
      genres: parsedGenres,
      releaseYear: parsedYear,
      duration: formatSeriesSummaryDuration(normalizedSeasons),
      posterPath: resolvedPosterPath,
      backdropUrl:
        typeof backdropUrl === 'string' && backdropUrl.trim() ? backdropUrl.trim() : null,
      type: 'series',
      categoryType: 'series',
      seasons: normalizedSeasons,
      featured: isFeatured,
      languages: parsedLanguages.length > 0 ? parsedLanguages : ['Hindi', 'English', 'Tamil', 'Telugu'],
      maturityRating: maturityRating ? String(maturityRating).trim() : 'U/A 16+',
      uploadedBy: req.user._id,
    });

    return res.status(201).json({
      message: `TV Series "${series.title}" published successfully.`,
      movie: serializeAdminMovie(series),
      series: serializeAdminMovie(series),
    });
  } catch (err) {
    if (err.name === 'ValidationError') {
      const msg = Object.values(err.errors)[0]?.message || 'Validation error.';
      return res.status(400).json({ message: msg });
    }
    console.error('Create series error:', err);
    return res.status(500).json({ message: 'Failed to create TV series.' });
  }
}

export async function updateSeries(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid series ID.' });
    }

    const series = await Movie.findById(id);
    if (!series) {
      return res.status(404).json({ message: 'TV Series not found.' });
    }

    const {
      title,
      description,
      genres,
      genre,
      releaseYear,
      languages,
      maturityRating,
      featured,
      posterUrl,
      posterPath: bodyPosterPath,
      backdropUrl,
      seasons: rawSeasons,
    } = req.body || {};

    if (title !== undefined) {
      if (!String(title).trim()) {
        return res.status(400).json({ message: 'Series title cannot be empty.' });
      }
      series.title = String(title).trim();
    }
    if (description !== undefined) {
      if (!String(description).trim()) {
        return res.status(400).json({ message: 'Series description cannot be empty.' });
      }
      series.description = String(description).trim();
    }
    if (genres !== undefined || genre !== undefined) {
      const parsedGenres = parseGenres(genres, genre);
      if (parsedGenres.length === 0) {
        return res.status(400).json({ message: 'At least one genre is required.' });
      }
      series.genres = parsedGenres;
    }
    if (releaseYear !== undefined) {
      const parsedYear = Number(releaseYear);
      if (!Number.isInteger(parsedYear) || parsedYear < 1888 || parsedYear > 2100) {
        return res.status(400).json({ message: 'Release year must be between 1888 and 2100.' });
      }
      series.releaseYear = parsedYear;
    }
    if (languages !== undefined) {
      const parsedLangs = parseGenres(languages);
      if (parsedLangs.length > 0) series.languages = parsedLangs;
    }
    if (maturityRating !== undefined && String(maturityRating).trim()) {
      series.maturityRating = String(maturityRating).trim();
    }
    const nextPoster =
      typeof (posterUrl || bodyPosterPath) === 'string' && (posterUrl || bodyPosterPath).trim()
        ? (posterUrl || bodyPosterPath).trim()
        : null;
    if (nextPoster) series.posterPath = nextPoster;
    if (backdropUrl !== undefined) {
      series.backdropUrl =
        typeof backdropUrl === 'string' && backdropUrl.trim() ? backdropUrl.trim() : null;
    }

    if (rawSeasons !== undefined) {
      const normalizedSeasons = normalizeSeasonsPayload(rawSeasons);
      if (normalizedSeasons.length === 0) {
        return res.status(400).json({
          message: 'TV Series must retain at least one season with one episode.',
        });
      }
      series.seasons = normalizedSeasons;
      series.duration = formatSeriesSummaryDuration(normalizedSeasons);
    }

    series.type = 'series';
    series.categoryType = 'series';

    if (featured !== undefined) {
      const isFeatured = parseBoolean(featured);
      if (isFeatured) {
        await Movie.updateMany(
          { _id: { $ne: series._id }, featured: true },
          { $set: { featured: false } }
        );
      }
      series.featured = isFeatured;
    }

    await series.save();
    return res.status(200).json({
      message: 'TV Series updated successfully.',
      movie: serializeAdminMovie(series),
      series: serializeAdminMovie(series),
    });
  } catch (err) {
    console.error('Update series error:', err);
    return res.status(500).json({ message: 'Failed to update TV series.' });
  }
}

export async function upsertSeriesSeason(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid series ID.' });
    }

    const series = await Movie.findById(id);
    if (!series) {
      return res.status(404).json({ message: 'TV Series not found.' });
    }

    const seasonNumber = Math.max(1, Number(req.body?.seasonNumber) || 1);
    const seasonTitle =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : `Season ${seasonNumber}`;

    const rawEpisodes = Array.isArray(req.body?.episodes) ? req.body.episodes : [];
    const incomingEpisodes = rawEpisodes
      .map((ep, idx) => normalizeEpisodeInput(ep, idx + 1))
      .filter((ep) => ep.title && (ep.videoUrl || Object.values(ep.videoQualities).some(Boolean)));

    if (incomingEpisodes.length === 0) {
      return res.status(400).json({
        message: 'Provide at least one episode with a title and video URL.',
      });
    }

    const seasons = Array.isArray(series.seasons) ? [...series.seasons.map((s) => s.toObject())] : [];
    const existingIdx = seasons.findIndex((s) => Number(s.seasonNumber) === seasonNumber);

    if (existingIdx >= 0) {
      const mergedMap = new Map(
        (seasons[existingIdx].episodes || []).map((ep) => [Number(ep.episodeNumber), ep])
      );
      for (const ep of incomingEpisodes) {
        mergedMap.set(Number(ep.episodeNumber), ep);
      }
      seasons[existingIdx] = {
        seasonNumber,
        title: seasonTitle,
        episodes: Array.from(mergedMap.values()).sort(
          (a, b) => a.episodeNumber - b.episodeNumber
        ),
      };
    } else {
      seasons.push({
        seasonNumber,
        title: seasonTitle,
        episodes: incomingEpisodes.sort((a, b) => a.episodeNumber - b.episodeNumber),
      });
    }

    seasons.sort((a, b) => a.seasonNumber - b.seasonNumber);
    series.type = 'series';
    series.categoryType = 'series';
    series.seasons = seasons;
    series.duration = formatSeriesSummaryDuration(seasons);

    await series.save();
    return res.status(200).json({
      message: `Saved ${seasonTitle} for "${series.title}".`,
      movie: serializeAdminMovie(series),
      series: serializeAdminMovie(series),
    });
  } catch (err) {
    console.error('Upsert series season error:', err);
    return res.status(500).json({ message: 'Failed to save season/episodes.' });
  }
}

export async function addSeriesEpisode(req, res) {
  try {
    const { id, seasonNumber } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid series ID.' });
    }

    const sNum = Number(seasonNumber);
    if (!Number.isInteger(sNum) || sNum < 1) {
      return res.status(400).json({ message: 'Valid seasonNumber is required.' });
    }

    const body = req.body || {};
    const cleanTitle = typeof body.title === 'string' ? body.title.trim() : '';
    if (!cleanTitle) {
      return res.status(400).json({ message: 'Episode title is required.' });
    }

    const rawVideoUrl =
      body.videoUrl ||
      body.videoQualities?.['1080p'] ||
      body.videoQualities?.['720p'] ||
      body.videoQualities?.['480p'];
    const cleanVideoUrl =
      typeof rawVideoUrl === 'string' && rawVideoUrl.trim() ? rawVideoUrl.trim() : null;
    if (!cleanVideoUrl) {
      return res.status(400).json({ message: 'Episode videoUrl is required.' });
    }

    const cleanDuration = typeof body.duration === 'string' ? body.duration.trim() : '';
    const cleanDescription =
      typeof body.description === 'string' ? body.description.trim() : '';
    const cleanThumb =
      typeof body.thumbnailUrl === 'string' && body.thumbnailUrl.trim()
        ? body.thumbnailUrl.trim()
        : null;

    const series = await Movie.findById(id);
    if (!series) {
      return res.status(404).json({ message: 'TV Series not found.' });
    }

    const seasons = Array.isArray(series.seasons)
      ? series.seasons.map((s) => (typeof s.toObject === 'function' ? s.toObject() : { ...s }))
      : [];

    let targetSeason = seasons.find((s) => Number(s.seasonNumber) === sNum);
    if (!targetSeason) {
      const seasonTitle =
        typeof body.seasonTitle === 'string' && body.seasonTitle.trim()
          ? body.seasonTitle.trim()
          : `Season ${sNum}`;
      targetSeason = {
        seasonNumber: sNum,
        title: seasonTitle,
        episodes: [],
      };
      seasons.push(targetSeason);
    }

    const existingEpisodes = Array.isArray(targetSeason.episodes)
      ? [...targetSeason.episodes]
      : [];
    const maxEpNum = existingEpisodes.reduce(
      (max, ep) => Math.max(max, Number(ep.episodeNumber) || 0),
      0
    );

    let eNum;
    const rawEpNum = body.episodeNumber;
    if (rawEpNum !== undefined && rawEpNum !== null && String(rawEpNum).trim() !== '') {
      const parsedEpNum = Number(rawEpNum);
      if (!Number.isInteger(parsedEpNum) || parsedEpNum < 1) {
        return res.status(400).json({
          message: 'episodeNumber must be a positive whole number.',
        });
      }
      if (existingEpisodes.some((ep) => Number(ep.episodeNumber) === parsedEpNum)) {
        return res.status(409).json({
          message: `Season ${sNum} Episode ${parsedEpNum} already exists.`,
        });
      }
      eNum = parsedEpNum;
    } else {
      eNum = maxEpNum + 1;
    }

    const newEpisode = {
      episodeNumber: eNum,
      title: cleanTitle,
      description: cleanDescription,
      duration: cleanDuration,
      thumbnailUrl: cleanThumb,
      videoUrl: cleanVideoUrl,
      videoQualities: {
        '1080p': cleanVideoUrl,
        '720p': null,
        '480p': null,
      },
    };

    existingEpisodes.push(newEpisode);
    existingEpisodes.sort((a, b) => Number(a.episodeNumber) - Number(b.episodeNumber));
    targetSeason.episodes = existingEpisodes;
    seasons.sort((a, b) => Number(a.seasonNumber) - Number(b.seasonNumber));

    series.type = 'series';
    series.categoryType = 'series';
    series.seasons = seasons;
    series.duration = formatSeriesSummaryDuration(seasons);
    series.markModified('seasons');
    await series.save();

    return res.status(201).json({
      message: `Added S${sNum} E${eNum} "${cleanTitle}" to "${series.title}".`,
      episode: newEpisode,
      movie: serializeAdminMovie(series),
      series: serializeAdminMovie(series),
    });
  } catch (err) {
    console.error('Add series episode error:', err);
    return res.status(500).json({ message: 'Failed to add episode.' });
  }
}

export async function updateSeriesEpisode(req, res) {
  try {
    const { id, seasonNumber, episodeNumber } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid series ID.' });
    }

    const sNum = Number(seasonNumber);
    const eNum = Number(episodeNumber);
    if (!Number.isInteger(sNum) || sNum < 1 || !Number.isInteger(eNum) || eNum < 1) {
      return res.status(400).json({ message: 'Valid seasonNumber and episodeNumber are required.' });
    }

    const body = req.body || {};
    const hasTitle = Object.prototype.hasOwnProperty.call(body, 'title');
    const hasThumbnailUrl = Object.prototype.hasOwnProperty.call(body, 'thumbnailUrl');
    const hasVideoUrl =
      Object.prototype.hasOwnProperty.call(body, 'videoUrl') ||
      Object.prototype.hasOwnProperty.call(body, 'videoQualities');

    const nextTitle = typeof body.title === 'string' ? body.title.trim() : '';
    if (hasTitle && !nextTitle) {
      return res.status(400).json({ message: 'Episode title cannot be empty.' });
    }

    let nextThumb;
    if (hasThumbnailUrl) {
      if (body.thumbnailUrl === null) {
        nextThumb = '';
      } else if (typeof body.thumbnailUrl === 'string') {
        nextThumb = body.thumbnailUrl.trim();
      } else {
        return res.status(400).json({ message: 'thumbnailUrl must be a valid URL string.' });
      }
    }

    const rawVideoUrl =
      body.videoUrl ||
      body.videoQualities?.['1080p'] ||
      body.videoQualities?.['720p'] ||
      body.videoQualities?.['480p'];
    const nextVideoUrl =
      typeof rawVideoUrl === 'string' && rawVideoUrl.trim() ? rawVideoUrl.trim() : null;

    if (hasVideoUrl && !nextVideoUrl) {
      return res.status(400).json({ message: 'A new episode videoUrl is required.' });
    }

    if (!hasTitle && !hasThumbnailUrl && !nextVideoUrl) {
      return res.status(400).json({
        message: 'Provide at least one field (title, thumbnailUrl, or videoUrl) to update.',
      });
    }

    const series = await Movie.findById(id);
    if (!series) {
      return res.status(404).json({ message: 'TV Series not found.' });
    }

    const targetSeason = (series.seasons || []).find(
      (s) => Number(s.seasonNumber) === sNum
    );
    const targetEpisode = (targetSeason?.episodes || []).find(
      (ep) => Number(ep.episodeNumber) === eNum
    );

    if (!targetEpisode) {
      return res.status(404).json({
        message: `Season ${sNum} Episode ${eNum} not found in "${series.title}".`,
      });
    }

    const candidateOldUrls = [];
    const updatedFields = [];

    if (hasTitle) {
      targetEpisode.title = nextTitle;
      updatedFields.push('title');
    }

    if (hasThumbnailUrl) {
      if (targetEpisode.thumbnailUrl && targetEpisode.thumbnailUrl !== nextThumb) {
        candidateOldUrls.push(targetEpisode.thumbnailUrl);
      }
      targetEpisode.thumbnailUrl = nextThumb;
      updatedFields.push('thumbnail');
    }

    if (nextVideoUrl) {
      candidateOldUrls.push(
        targetEpisode.videoUrl,
        targetEpisode.videoQualities?.['1080p'],
        targetEpisode.videoQualities?.['720p'],
        targetEpisode.videoQualities?.['480p']
      );
      targetEpisode.videoUrl = nextVideoUrl;
      targetEpisode.videoQualities = {
        '1080p': nextVideoUrl,
        '720p': null,
        '480p': null,
      };
      updatedFields.push('video');
    }

    series.markModified('seasons');
    await series.save();

    if (candidateOldUrls.length > 0) {
      const stillReferenced = new Set(
        [
          series.posterPath,
          series.backdropUrl,
          series.videoUrl,
          series.videoQualities?.['1080p'],
          series.videoQualities?.['720p'],
          series.videoQualities?.['480p'],
          ...(series.seasons || []).flatMap((s) =>
            (s.episodes || []).flatMap((ep) => [
              ep.thumbnailUrl,
              ep.videoUrl,
              ep.videoQualities?.['1080p'],
              ep.videoQualities?.['720p'],
              ep.videoQualities?.['480p'],
            ])
          ),
        ].filter(Boolean)
      );

      const obsoleteUrls = [...new Set(candidateOldUrls)].filter(
        (u) => u && !stillReferenced.has(u)
      );
      if (obsoleteUrls.length > 0) {
        await Promise.all(obsoleteUrls.map((u) => deleteFileSafe(u)));
      }
    }

    return res.status(200).json({
      message: `Updated S${sNum} E${eNum} (${updatedFields.join(', ')}) for "${series.title}".`,
      movie: serializeAdminMovie(series),
      series: serializeAdminMovie(series),
    });
  } catch (err) {
    console.error('Update episode error:', err);
    return res.status(500).json({ message: 'Failed to update episode.' });
  }
}

export { updateSeriesEpisode as replaceSeriesEpisodeVideo };
