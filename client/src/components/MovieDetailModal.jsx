import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Play, Plus, Check, ThumbsUp, Calendar, Clock, Globe, Tv } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../api/client';

export function getMatchPercentage(movie) {
  if (!movie?._id) return 92;
  let hash = 0;
  for (let i = 0; i < movie._id.length; i++) {
    hash = (hash * 31 + movie._id.charCodeAt(i)) % 100;
  }
  return 78 + (hash % 21); // 78% - 98% match
}

export default function MovieDetailModal({ movie, onClose }) {
  const navigate = useNavigate();
  const { isAuthenticated, myList, likedMovies, toggleMyList, toggleLikeMovie, openAuthModal } =
    useAuth();

  const isSeries = Boolean(
    movie &&
      (movie.type === 'series' || movie.categoryType === 'series') &&
      Array.isArray(movie.seasons) &&
      movie.seasons.length > 0
  );

  const [selectedSeasonNum, setSelectedSeasonNum] = useState(
    movie?.seasons?.[0]?.seasonNumber || 1
  );

  useEffect(() => {
    setSelectedSeasonNum(movie?.seasons?.[0]?.seasonNumber || 1);
  }, [movie?._id]);

  if (!movie) return null;

  const seasons = isSeries ? movie.seasons : [];
  const activeSeason = isSeries
    ? seasons.find((s) => Number(s.seasonNumber) === Number(selectedSeasonNum)) || seasons[0]
    : null;
  const activeEpisodes = activeSeason?.episodes || [];
  const firstEpisodeNumber = activeEpisodes[0]?.episodeNumber || 1;

  const inMyList = myList.includes(movie._id);
  const isLiked = likedMovies.includes(movie._id);
  const matchPercent = getMatchPercentage(movie);
  const languagesText =
    movie.languages?.length > 0 ? movie.languages.join(', ') : 'Hindi, English, Tamil, Telugu';

  const handleToggleMyList = async () => {
    await toggleMyList(movie._id);
  };

  const handleToggleLike = async () => {
    if (!isAuthenticated) {
      openAuthModal({
        mode: 'login',
        reason: 'Sign in to like movies and personalize your feed.',
        onSuccess: () => toggleLikeMovie(movie._id),
      });
      return;
    }
    await toggleLikeMovie(movie._id);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl bg-[#181818] border border-white/15 rounded-2xl overflow-hidden shadow-2xl my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close movie details"
          className="absolute top-4 right-4 z-20 w-9 h-9 rounded-full bg-black/75 hover:bg-[#E50914] text-white flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Backdrop Image */}
        <div className="relative h-64 sm:h-80">
          <img
            src={resolveMediaUrl((isSeries && movie.backdropUrl) || movie.posterPath)}
            alt={movie.title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#181818] via-[#181818]/35 to-transparent" />

          <div className="absolute bottom-5 left-6 right-6 space-y-3">
            <h2 className="text-2xl sm:text-4xl font-black text-white drop-shadow-lg">
              {movie.title}
            </h2>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (isSeries && activeSeason) {
                    navigate(
                      `/watch/${movie._id}?season=${activeSeason.seasonNumber}&episode=${firstEpisodeNumber}`
                    );
                  } else {
                    navigate(`/watch/${movie._id}`);
                  }
                }}
                className="inline-flex items-center gap-2 bg-white hover:bg-neutral-200 text-black font-bold px-6 py-2 rounded-md transition cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current text-black" />
                {isSeries ? `Play S${activeSeason?.seasonNumber || 1} E${firstEpisodeNumber}` : 'Play'}
              </button>

              <button
                type="button"
                onClick={handleToggleMyList}
                aria-label={inMyList ? 'Remove from My List' : 'Add to My List'}
                title={inMyList ? 'Remove from My List' : 'Add to My List'}
                className={`inline-flex items-center gap-2 font-semibold px-4 sm:px-5 py-2 rounded-md border transition cursor-pointer ${
                  inMyList
                    ? 'bg-neutral-800/90 hover:bg-neutral-700 text-white border-white/50'
                    : 'bg-white/15 hover:bg-white/25 text-white border-white/30'
                }`}
              >
                {inMyList ? (
                  <>
                    <Check className="w-4 h-4 text-[#E50914]" />
                    <span>In My List</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>My List</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleToggleLike}
                title={isLiked ? 'Liked' : 'Like'}
                className={`w-10 h-10 rounded-full border-2 flex items-center justify-center transition cursor-pointer ${
                  isLiked
                    ? 'bg-[#E50914] text-white border-[#E50914]'
                    : 'bg-black/50 border-white/50 hover:border-white text-white'
                }`}
              >
                <ThumbsUp className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Metadata & Synopsis */}
        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-bold text-emerald-400">{matchPercent}% match</span>
            <span className="text-neutral-300 inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-neutral-400" />
              {movie.releaseYear}
            </span>
            <span className="border border-white/40 text-neutral-200 text-xs font-semibold px-2 py-0.5 rounded-sm">
              {movie.maturityRating || 'U/A 16+'}
            </span>
            <span className="text-neutral-300 inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-neutral-400" />
              {movie.duration}
            </span>
            <span className="border border-white/40 text-neutral-200 text-[11px] font-bold px-1.5 py-0.5 rounded-sm">
              {isSeries
                ? `${seasons.length} Season${seasons.length > 1 ? 's' : ''}`
                : movie.availableQualities?.includes('1080p')
                ? '1080p HD'
                : 'HD'}
            </span>
          </div>

          <p className="text-neutral-200 text-sm sm:text-base leading-relaxed">
            {movie.description}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10 text-xs sm:text-sm">
            <div>
              <span className="text-neutral-400">Genres: </span>
              <span className="text-neutral-100 font-medium">
                {movie.genres?.join(' • ')}
              </span>
            </div>
            <div className="flex items-start gap-1.5">
              <Globe className="w-4 h-4 text-[#E50914] shrink-0 mt-0.5" />
              <div>
                <span className="text-neutral-400">Languages: </span>
                <span className="text-neutral-100 font-medium">{languagesText}</span>
              </div>
            </div>
          </div>

          {/* Series Seasons & Clickable Episode List */}
          {isSeries && activeSeason && (
            <div className="pt-4 border-t border-white/10 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <Tv className="w-4 h-4 text-[#E50914]" />
                  Episodes
                </h3>

                <select
                  value={activeSeason.seasonNumber}
                  onChange={(e) => setSelectedSeasonNum(Number(e.target.value))}
                  aria-label="Select season"
                  className="bg-[#121212] border border-white/20 focus:border-[#E50914] rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold text-white outline-none cursor-pointer"
                >
                  {seasons.map((season) => (
                    <option key={season.seasonNumber} value={season.seasonNumber}>
                      {season.title || `Season ${season.seasonNumber}`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {activeEpisodes.map((ep) => (
                  <button
                    key={ep.episodeNumber}
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate(
                        `/watch/${movie._id}?season=${activeSeason.seasonNumber}&episode=${ep.episodeNumber}`
                      );
                    }}
                    className="w-full text-left group flex items-center gap-3 sm:gap-4 p-2.5 sm:p-3 rounded-xl bg-[#121212] hover:bg-white/[0.06] border border-white/10 hover:border-white/25 transition cursor-pointer"
                  >
                    <span className="w-6 text-center text-sm font-bold text-neutral-400 group-hover:text-white shrink-0">
                      {ep.episodeNumber}
                    </span>

                    <div className="relative w-24 sm:w-32 aspect-video rounded-md overflow-hidden bg-black shrink-0 border border-white/10">
                      <img
                        src={resolveMediaUrl(ep.thumbnailUrl || movie.backdropUrl || movie.posterPath)}
                        alt={ep.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                      <div className="absolute inset-0 bg-black/35 group-hover:bg-black/20 flex items-center justify-center transition">
                        <div className="w-8 h-8 rounded-full bg-black/75 border border-white/40 flex items-center justify-center text-white group-hover:bg-[#E50914] group-hover:border-[#E50914] transition">
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </div>
                      </div>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs sm:text-sm font-bold text-white truncate">
                          {ep.title}
                        </p>
                        {ep.duration && (
                          <span className="text-[11px] text-neutral-400 font-medium shrink-0">
                            {ep.duration}
                          </span>
                        )}
                      </div>
                      {ep.description && (
                        <p className="text-xs text-neutral-400 line-clamp-2 leading-relaxed">
                          {ep.description}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
