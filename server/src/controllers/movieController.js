import mongoose from 'mongoose';
import Movie from '../models/Movie.js';
import User from '../models/User.js';
import { resolveUploadFilePath, streamVideoWithRange } from '../utils/fileHelpers.js';
import { isMovieTranscoding } from '../utils/mediaProcessor.js';
import {
  detectStoredAssetProvider,
  readFieldProvidersMap,
  resolveAssetPlaybackUrl,
  hydrateSerializedMovieUrls,
} from '../utils/storageRouter.js';

const VALID_QUALITIES = ['480p', '720p', '1080p'];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAvailableQualities(videoQualities = {}) {
  return VALID_QUALITIES.filter((q) => Boolean(videoQualities?.[q]));
}

function getEpisodeQualities(videoQualities = {}, fallbackVideoUrl = null) {
  const quals = getAvailableQualities(videoQualities);
  if (quals.length > 0) return quals;
  return fallbackVideoUrl ? ['720p'] : [];
}

async function serializeCatalogMovie(movie) {
  const contentType =
    movie.type === 'series' || movie.categoryType === 'series' ? 'series' : 'movie';

  const base = {
    _id: movie._id,
    title: movie.title,
    description: movie.description,
    genres: movie.genres,
    releaseYear: movie.releaseYear,
    duration: movie.duration,
    posterPath: movie.posterPath,
    availableQualities: getAvailableQualities(movie.videoQualities),
    featured: Boolean(movie.featured),
    type: contentType,
    categoryType: contentType,
    languages:
      Array.isArray(movie.languages) && movie.languages.length > 0
        ? movie.languages
        : ['Hindi', 'English', 'Tamil', 'Telugu'],
    maturityRating: movie.maturityRating || 'U/A 16+',
    views: movie.views || 0,
    createdAt: movie.createdAt,
  };

  if (contentType === 'series') {
    base.backdropUrl = movie.backdropUrl || null;
    base.seasons = Array.isArray(movie.seasons) ? movie.seasons : [];
  }

  return hydrateSerializedMovieUrls(base, movie);
}

export async function getMovies(req, res) {
  try {
    const { search = '', genre = '', language = '', type = '', featured } = req.query;
    const andClauses = [];

    const trimmedSearch = String(search).trim();
    if (trimmedSearch) {
      const regex = new RegExp(escapeRegex(trimmedSearch), 'i');
      andClauses.push({
        $or: [
          { title: regex },
          { description: regex },
          { genres: regex },
          { languages: regex },
        ],
      });
    }

    const trimmedGenre = String(genre).trim();
    if (trimmedGenre && trimmedGenre.toLowerCase() !== 'all') {
      andClauses.push({ genres: new RegExp(`^${escapeRegex(trimmedGenre)}$`, 'i') });
    }

    const trimmedLanguage = String(language).trim();
    if (trimmedLanguage && trimmedLanguage.toLowerCase() !== 'all') {
      andClauses.push({ languages: new RegExp(`^${escapeRegex(trimmedLanguage)}$`, 'i') });
    }

    if (type === 'series') {
      andClauses.push({ $or: [{ type: 'series' }, { categoryType: 'series' }] });
    } else if (type === 'movie') {
      andClauses.push({ $nor: [{ type: 'series' }, { categoryType: 'series' }] });
    }

    if (featured === 'true') {
      andClauses.push({ featured: true });
    }

    const filter = andClauses.length > 0 ? { $and: andClauses } : {};

    const [movies, allGenres, allLanguages, explicitFeatured, latestFallback] = await Promise.all([
      Movie.find(filter).sort({ createdAt: -1 }).lean(),
      Movie.distinct('genres'),
      Movie.distinct('languages'),
      Movie.findOne({ featured: true }).sort({ updatedAt: -1, createdAt: -1 }).lean(),
      Movie.findOne().sort({ createdAt: -1 }).lean(),
    ]);

    const featuredDoc = explicitFeatured || latestFallback;
    const sortedGenres = [...new Set(allGenres.filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );
    const sortedLanguages = [
      ...new Set(
        (allLanguages.length > 0 ? allLanguages : ['Hindi', 'English', 'Tamil', 'Telugu']).filter(Boolean)
      ),
    ].sort((a, b) => a.localeCompare(b));

    const [serializedMovies, serializedFeatured] = await Promise.all([
      Promise.all(movies.map(serializeCatalogMovie)),
      featuredDoc ? serializeCatalogMovie(featuredDoc) : Promise.resolve(null),
    ]);

    return res.status(200).json({
      movies: serializedMovies,
      genres: sortedGenres,
      languages: sortedLanguages,
      featuredMovie: serializedFeatured,
    });
  } catch (err) {
    console.error('Error fetching movies:', err);
    return res.status(500).json({ message: 'Failed to load movie catalog.' });
  }
}

export async function getMovieById(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid movie ID.' });
    }

    const movie = await Movie.findById(id).lean();
    if (!movie) {
      return res.status(404).json({ message: 'Movie not found.' });
    }

    let related = await Movie.find({
      _id: { $ne: movie._id },
      genres: { $in: movie.genres },
    })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean();

    if (related.length === 0) {
      related = await Movie.find({ _id: { $ne: movie._id } })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean();
    }

    const availableQualities = getAvailableQualities(movie.videoQualities);

    const baseCatalog = await serializeCatalogMovie(movie);
    const [hydratedMovie, hydratedRelated] = await Promise.all([
      hydrateSerializedMovieUrls(
        {
          ...baseCatalog,
          videoQualities: movie.videoQualities,
          availableQualities,
          transcoding: isMovieTranscoding(movie._id),
        },
        movie
      ),
      Promise.all(related.map(serializeCatalogMovie)),
    ]);

    return res.status(200).json({
      movie: hydratedMovie,
      relatedMovies: hydratedRelated,
    });
  } catch (err) {
    console.error('Error fetching movie details:', err);
    return res.status(500).json({ message: 'Failed to load movie.' });
  }
}

export async function streamMovieQuality(req, res) {
  try {
    const { id, quality } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid movie ID.' });
    }

    if (!VALID_QUALITIES.includes(quality)) {
      return res.status(400).json({ message: 'Invalid quality. Supported: 480p, 720p, 1080p.' });
    }

    const movie = await Movie.findById(id).lean();
    if (!movie) {
      return res.status(404).json({ message: 'Movie not found.' });
    }

    const docProvider = movie.storageProvider || 'r2';
    const docFieldProviders = readFieldProvidersMap(movie);
    let storedPath = null;
    let providerHint = docProvider;

    const seasonParam = Number(req.query?.season);
    const episodeParam = Number(req.query?.episode);

    if (
      Number.isInteger(seasonParam) &&
      seasonParam >= 1 &&
      Number.isInteger(episodeParam) &&
      episodeParam >= 1
    ) {
      const targetSeason = (movie.seasons || []).find(
        (s) => Number(s.seasonNumber) === seasonParam
      );
      const targetEpisode = (targetSeason?.episodes || []).find(
        (ep) => Number(ep.episodeNumber) === episodeParam
      );

      if (!targetEpisode) {
        return res
          .status(404)
          .json({ message: `Season ${seasonParam} Episode ${episodeParam} was not found.` });
      }

      const candidates = [
        { key: `videoQualities.${quality}`, val: targetEpisode.videoQualities?.[quality] },
        { key: 'videoUrl', val: targetEpisode.videoUrl },
        { key: 'videoQualities.1080p', val: targetEpisode.videoQualities?.['1080p'] },
        { key: 'videoQualities.720p', val: targetEpisode.videoQualities?.['720p'] },
        { key: 'videoQualities.480p', val: targetEpisode.videoQualities?.['480p'] },
      ];
      const picked = candidates.find((c) => Boolean(c.val));
      const epFp = readFieldProvidersMap(targetEpisode);
      storedPath = picked?.val || null;
      providerHint =
        (picked && epFp[picked.key]) ||
        targetEpisode.storageProvider ||
        docProvider;
    } else {
      storedPath = movie.videoQualities?.[quality];
      providerHint = docFieldProviders[`videoQualities.${quality}`] || docProvider;
    }

    if (!storedPath) {
      return res.status(404).json({ message: `${quality} stream is not available for this title.` });
    }

    const actualProvider = detectStoredAssetProvider(storedPath, providerHint);
    if (actualProvider === 'r2' || actualProvider === 'b2') {
      const playbackUrl = await resolveAssetPlaybackUrl(storedPath, providerHint);
      return res.redirect(302, playbackUrl);
    }

    const absPath = resolveUploadFilePath(storedPath);
    if (!absPath) {
      return res.status(404).json({ message: 'Invalid video file path.' });
    }

    return await streamVideoWithRange(req, res, absPath);
  } catch (err) {
    console.error('Error streaming video:', err);
    if (!res.headersSent) {
      return res.status(500).json({ message: 'Failed to stream video.' });
    }
  }
}

export async function recordMovieView(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid movie ID.' });
    }

    const movie = await Movie.findByIdAndUpdate(
      id,
      { $inc: { views: 1 } },
      { new: true }
    ).lean();

    if (!movie) {
      return res.status(404).json({ message: 'Movie not found.' });
    }

    return res.status(200).json({ views: movie.views });
  } catch (err) {
    console.error('Error recording view:', err);
    return res.status(500).json({ message: 'Failed to record view.' });
  }
}

export async function toggleMyList(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid movie ID.' });
    }

    const movieExists = await Movie.exists({ _id: id });
    if (!movieExists) {
      return res.status(404).json({ message: 'Movie not found.' });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const idx = (user.myList || []).findIndex((m) => m.toString() === id);
    let inMyList;
    if (idx >= 0) {
      user.myList.splice(idx, 1);
      inMyList = false;
    } else {
      user.myList.unshift(id);
      inMyList = true;
    }

    await user.save();

    return res.status(200).json({
      inMyList,
      myList: user.myList.map((m) => m.toString()),
    });
  } catch (err) {
    console.error('Toggle My List error:', err);
    return res.status(500).json({ message: 'Failed to update My List.' });
  }
}

export async function toggleLikeMovie(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid movie ID.' });
    }

    const movieExists = await Movie.exists({ _id: id });
    if (!movieExists) {
      return res.status(404).json({ message: 'Movie not found.' });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const idx = (user.likedMovies || []).findIndex((m) => m.toString() === id);
    let liked;
    if (idx >= 0) {
      user.likedMovies.splice(idx, 1);
      liked = false;
    } else {
      user.likedMovies.unshift(id);
      liked = true;
    }

    await user.save();

    return res.status(200).json({
      liked,
      likedMovies: user.likedMovies.map((m) => m.toString()),
    });
  } catch (err) {
    console.error('Toggle Like error:', err);
    return res.status(500).json({ message: 'Failed to update liked status.' });
  }
}

export async function saveWatchProgress(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid movie ID.' });
    }

    const currentTime = Math.max(0, Number(req.body?.currentTime) || 0);
    const duration = Math.max(0, Number(req.body?.duration) || 0);

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const existingIdx = (user.watchProgress || []).findIndex(
      (entry) => entry.movie?.toString() === id
    );

    if (existingIdx >= 0) {
      user.watchProgress[existingIdx].currentTime = currentTime;
      user.watchProgress[existingIdx].duration = duration;
      user.watchProgress[existingIdx].updatedAt = new Date();
    } else {
      user.watchProgress.unshift({
        movie: id,
        currentTime,
        duration,
        updatedAt: new Date(),
      });
    }

    // Keep most recent 20 watch entries sorted newest first
    user.watchProgress.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    if (user.watchProgress.length > 20) {
      user.watchProgress = user.watchProgress.slice(0, 20);
    }

    await user.save();

    return res.status(200).json({
      watchProgress: user.watchProgress.map((item) => ({
        movieId: item.movie?.toString(),
        currentTime: item.currentTime,
        duration: item.duration,
        updatedAt: item.updatedAt,
      })),
    });
  } catch (err) {
    console.error('Save watch progress error:', err);
    return res.status(500).json({ message: 'Failed to save watch progress.' });
  }
}
