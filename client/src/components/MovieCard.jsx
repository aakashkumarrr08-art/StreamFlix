import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Play, Plus, Check, ThumbsUp, ChevronDown } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../api/client';
import { getMatchPercentage } from './MovieDetailModal';

function Top10RankNumber({ rank }) {
  const isTwoDigits = rank >= 10;
  return (
    <svg
      viewBox={isTwoDigits ? '0 0 155 150' : '0 0 105 150'}
      className="h-32 sm:h-40 md:h-44 w-auto shrink-0 select-none pointer-events-none z-0"
      aria-hidden="true"
    >
      <text
        x={isTwoDigits ? '50%' : '54%'}
        y="84%"
        textAnchor="middle"
        fill="#141414"
        stroke="#595959"
        strokeWidth="4.5"
        strokeLinejoin="round"
        style={{
          fontFamily: '"Bebas Neue", Impact, "Arial Black", sans-serif',
          fontSize: '142px',
          fontWeight: 900,
          letterSpacing: isTwoDigits ? '-8px' : '0px',
        }}
      >
        {rank}
      </text>
    </svg>
  );
}

export default function MovieCard({
  movie,
  fluid = false,
  badgeText,
  badgeTone = 'red', // 'red' | 'white'
  progressPercent = null,
  rank = null, // 1..10 for Top 10 row
  onMoreInfo,
}) {
  const navigate = useNavigate();
  const { isAuthenticated, myList, likedMovies, toggleMyList, toggleLikeMovie, openAuthModal } =
    useAuth();

  const cardRef = useRef(null);
  const hoverTimerRef = useRef(null);
  const closeTimerRef = useRef(null);

  const [previewPos, setPreviewPos] = useState(null);

  const inMyList = myList.includes(movie._id);
  const isLiked = likedMovies.includes(movie._id);
  const matchPercent = getMatchPercentage(movie);

  const resolvedBadge =
    badgeText || (movie.categoryType === 'series' ? 'New Episode' : 'Recently added');

  const clearTimers = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  // Dismiss hover popup if user scrolls the page
  useEffect(() => {
    if (!previewPos) return;
    const closeOnScroll = () => setPreviewPos(null);
    window.addEventListener('scroll', closeOnScroll, { passive: true });
    return () => window.removeEventListener('scroll', closeOnScroll);
  }, [previewPos]);

  const openPreviewAfterDelay = () => {
    // Only trigger hover popout on pointer-fine desktop devices
    if (typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches) {
      return;
    }
    clearTimers();
    hoverTimerRef.current = setTimeout(() => {
      const el = cardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const previewWidth = window.innerWidth >= 640 ? 330 : 280;
      const halfW = previewWidth / 2;
      const centerX = rect.left + rect.width / 2;
      const clampedX = Math.max(
        halfW + 16,
        Math.min(window.innerWidth - halfW - 16, centerX)
      );
      const centerY = rect.top + rect.height / 2;
      const clampedY = Math.max(175, Math.min(window.innerHeight - 175, centerY));

      setPreviewPos({
        left: clampedX,
        top: clampedY,
        width: previewWidth,
      });
    }, 300);
  };

  const scheduleClosePreview = () => {
    clearTimers();
    closeTimerRef.current = setTimeout(() => {
      setPreviewPos(null);
    }, 110);
  };

  const handleWatch = (e) => {
    e?.stopPropagation();
    setPreviewPos(null);
    navigate(`/watch/${movie._id}`);
  };

  const handleMyList = async (e) => {
    e.stopPropagation();
    if (!isAuthenticated) {
      setPreviewPos(null);
      openAuthModal({
        mode: 'login',
        reason: 'Sign in to add titles to your Watchlist.',
        onSuccess: () => toggleMyList(movie._id),
      });
      return;
    }
    await toggleMyList(movie._id);
  };

  const handleLike = async (e) => {
    e.stopPropagation();
    if (!isAuthenticated) {
      setPreviewPos(null);
      openAuthModal({
        mode: 'login',
        reason: 'Sign in to like movies and personalize your feed.',
        onSuccess: () => toggleLikeMovie(movie._id),
      });
      return;
    }
    await toggleLikeMovie(movie._id);
  };

  const handleMoreInfo = (e) => {
    e.stopPropagation();
    setPreviewPos(null);
    onMoreInfo?.(movie);
  };

  const isTop10 = rank !== null;

  return (
    <>
      <div
        ref={cardRef}
        onMouseEnter={openPreviewAfterDelay}
        onMouseLeave={scheduleClosePreview}
        onClick={handleWatch}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleWatch();
          }
        }}
        className={`group relative cursor-pointer select-none ${
          isTop10
            ? 'shrink-0 flex items-end'
            : fluid
            ? 'w-full'
            : 'shrink-0 w-[216px] sm:w-64 md:w-72'
        }`}
      >
        {isTop10 && <Top10RankNumber rank={rank} />}

        <div
          className={`relative overflow-hidden rounded-md bg-[#1c1c1c] border border-white/10 transition-colors duration-200 sm:shadow-lg ${
            isTop10
              ? 'w-24 sm:w-32 md:w-36 aspect-[2/3] -ml-3 sm:-ml-5 z-10'
              : 'w-full aspect-video'
          }`}
        >
          <img
            src={resolveMediaUrl(movie.posterPath)}
            alt={movie.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover sm:transition-transform sm:duration-500 sm:group-hover:scale-105"
          />

          {/* Subtle Bottom Readability Gradient */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-transparent" />

          {/* Mini StreamFlix Brand Mark */}
          <span className="absolute top-1.5 sm:top-2 left-2 sm:left-2.5 font-display text-base sm:text-lg leading-none text-[#E50914] font-black drop-shadow">
            S
          </span>

          {/* Quality Pill Top-Right */}
          {movie.availableQualities?.includes('1080p') && (
            <span className="absolute top-1.5 sm:top-2 right-2 text-[9px] font-bold uppercase tracking-wider bg-black/75 border border-white/25 text-neutral-100 px-1.5 py-0.5 rounded">
              HD
            </span>
          )}

          {/* Card Title & Pill Badge at Bottom */}
          <div
            className={`absolute inset-x-0 px-2 sm:px-2.5 flex flex-col gap-1 min-w-0 ${
              progressPercent !== null ? 'bottom-2.5' : 'bottom-1.5 sm:bottom-2'
            }`}
          >
            <h3 className="text-xs sm:text-sm font-bold text-white truncate drop-shadow">
              {movie.title}
            </h3>

            {!isTop10 && (
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-block whitespace-nowrap text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-sm shadow ${
                    badgeTone === 'white'
                      ? 'bg-white text-[#141414]'
                      : 'bg-[#E50914] text-white'
                  }`}
                >
                  {resolvedBadge}
                </span>
              </div>
            )}
          </div>

          {/* Red Progress Bar for Continue Watching */}
          {progressPercent !== null && (
            <div className="absolute bottom-0 inset-x-0 h-1 bg-white/30">
              <div
                className="h-full bg-[#E50914]"
                style={{ width: `${Math.max(5, Math.min(100, progressPercent))}%` }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Expanded Floating Hover Preview Card (Portal to avoid row overflow clipping) */}
      {previewPos &&
        createPortal(
          <div
            onMouseEnter={clearTimers}
            onMouseLeave={scheduleClosePreview}
            style={{
              position: 'fixed',
              left: `${previewPos.left}px`,
              top: `${previewPos.top}px`,
              width: `${previewPos.width}px`,
            }}
            className="z-50 animate-hover-pop rounded-xl overflow-hidden bg-[#181818] border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.95)]"
          >
            {/* Preview Thumbnail */}
            <div
              onClick={handleWatch}
              className="relative aspect-video w-full cursor-pointer overflow-hidden bg-black"
            >
              <img
                src={resolveMediaUrl(movie.posterPath)}
                alt={movie.title}
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#181818] via-black/25 to-transparent" />

              <span className="absolute top-2.5 left-3 font-display text-xl text-[#E50914] font-black drop-shadow">
                S
              </span>

              <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                <div>
                  <span className="inline-block text-[10px] font-bold bg-[#E50914] text-white px-2 py-0.5 rounded-sm mb-1">
                    {resolvedBadge}
                  </span>
                  <h4 className="text-sm font-extrabold text-white line-clamp-1 drop-shadow">
                    {movie.title}
                  </h4>
                </div>
              </div>
            </div>

            {/* Preview Controls & Metadata */}
            <div className="p-4 space-y-3">
              {/* Action Buttons Row */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleWatch}
                    aria-label={`Play ${movie.title}`}
                    title="Play"
                    className="w-9 h-9 rounded-full bg-white hover:bg-neutral-200 text-black flex items-center justify-center transition shadow cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current text-black ml-0.5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleMyList}
                    aria-label={inMyList ? 'Remove from My List' : 'Add to My List'}
                    title={inMyList ? 'Remove from My List' : 'Add to My List'}
                    className={`w-9 h-9 rounded-full border-2 flex items-center justify-center transition cursor-pointer ${
                      inMyList
                        ? 'bg-white text-black border-white'
                        : 'border-neutral-400 hover:border-white text-white bg-black/40'
                    }`}
                  >
                    {inMyList ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={handleLike}
                    aria-label={isLiked ? 'Unlike movie' : 'Like movie'}
                    title={isLiked ? 'Liked' : 'I like this'}
                    className={`w-9 h-9 rounded-full border-2 flex items-center justify-center transition cursor-pointer ${
                      isLiked
                        ? 'bg-[#E50914] text-white border-[#E50914]'
                        : 'border-neutral-400 hover:border-white text-white bg-black/40'
                    }`}
                  >
                    <ThumbsUp className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleMoreInfo}
                  aria-label="More info"
                  title="More Info"
                  className="w-9 h-9 rounded-full border-2 border-neutral-400 hover:border-white text-white bg-black/40 flex items-center justify-center transition cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              {/* Match %, Rating, Duration, HD */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-emerald-400">{matchPercent}% match</span>
                <span className="border border-white/40 text-neutral-200 text-[10px] font-semibold px-1.5 py-0.5 rounded-sm">
                  {movie.maturityRating || 'U/A 16+'}
                </span>
                <span className="text-neutral-300 font-medium">{movie.duration}</span>
                <span className="border border-white/40 text-neutral-200 text-[10px] font-bold px-1.5 py-0.5 rounded-sm">
                  HD
                </span>
              </div>

              {/* Genres Separated by Dots */}
              <p className="text-xs text-neutral-300 truncate">
                {movie.genres?.join(' • ')}
              </p>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
