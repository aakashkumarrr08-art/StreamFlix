import { useNavigate } from 'react-router-dom';
import { X, Play, Plus, Check, ThumbsUp, Calendar, Clock, Globe } from 'lucide-react';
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

  if (!movie) return null;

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
            src={resolveMediaUrl(movie.posterPath)}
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
                  navigate(`/watch/${movie._id}`);
                }}
                className="inline-flex items-center gap-2 bg-white hover:bg-neutral-200 text-black font-bold px-6 py-2 rounded-md transition cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current text-black" />
                Play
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
              {movie.availableQualities?.includes('1080p') ? '1080p HD' : 'HD'}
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
        </div>
      </div>
    </div>
  );
}
