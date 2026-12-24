import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Info, Film, Shield, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../api/client';

const AUTO_SLIDE_INTERVAL_MS = 6000;

export default function HeroBanner({ movie, movies = [], onMoreInfo }) {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();

  const slides = useMemo(() => {
    const combined = [];
    const seen = new Set();

    const addIfValid = (item) => {
      if (!item?._id || seen.has(item._id)) return;
      seen.add(item._id);
      combined.push(item);
    };

    if (movie) addIfValid(movie);
    for (const item of movies) {
      if (item?.featured) addIfValid(item);
    }
    for (const item of movies) {
      addIfValid(item);
    }

    return combined.slice(0, 5);
  }, [movie, movies]);

  const slidesKey = useMemo(() => slides.map((s) => s._id).join(','), [slides]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartRef = useRef(null);

  useEffect(() => {
    setActiveIndex(0);
  }, [slidesKey]);

  const totalSlides = slides.length;

  const goToNext = useCallback(() => {
    if (totalSlides <= 1) return;
    setActiveIndex((prev) => (prev + 1) % totalSlides);
  }, [totalSlides]);

  const goToPrev = useCallback(() => {
    if (totalSlides <= 1) return;
    setActiveIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  }, [totalSlides]);

  useEffect(() => {
    if (totalSlides <= 1 || isPaused) return;
    const timer = setInterval(goToNext, AUTO_SLIDE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [totalSlides, isPaused, goToNext]);

  const handleTouchStart = (e) => {
    if (totalSlides <= 1 || e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current || totalSlides <= 1 || e.changedTouches.length === 0) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    // Only advance slide on clear horizontal swipes so vertical page scroll stays untouched
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) {
        goToNext();
      } else {
        goToPrev();
      }
    }
  };

  if (totalSlides === 0) {
    return (
      <section className="relative pt-32 pb-20 px-4 sm:px-8 bg-gradient-to-b from-[#2c0507] via-[#141414] to-[#141414]">
        <div className="max-w-[1440px] mx-auto py-12 sm:py-20">
          <div className="flex items-center gap-2 mb-4">
            <span className="font-display text-2xl text-[#E50914] tracking-wider">S</span>
            <span className="text-xs font-bold uppercase tracking-[0.28em] text-neutral-300">
              STREAMFLIX ORIGINAL
            </span>
          </div>
          <h1 className="text-4xl sm:text-6xl font-black tracking-tight text-white max-w-2xl leading-[1.05] mb-4">
            Unlimited Cinema, Crafted for Pure Dark Streaming.
          </h1>
          <p className="text-neutral-300 text-base sm:text-lg max-w-xl mb-8">
            No movies are uploaded yet. Sign in to the Admin Console to publish films with
            480p, 720p, and 1080p streams.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/admin/login')}
              className="inline-flex items-center gap-2 bg-white hover:bg-neutral-200 text-black font-bold px-6 py-3 rounded-md transition cursor-pointer"
            >
              <Shield className="w-4 h-4" />
              Open Admin Console
            </button>
            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => navigate('/signup')}
                className="inline-flex items-center gap-2 bg-white/15 hover:bg-white/25 sm:backdrop-blur-md text-white font-semibold px-6 py-3 rounded-md transition cursor-pointer"
              >
                <Film className="w-4 h-4" />
                Create Account
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  const safeIndex = activeIndex < totalSlides ? activeIndex : 0;
  const activeMovie = slides[safeIndex];
  const languagesText =
    activeMovie.languages && activeMovie.languages.length > 0
      ? activeMovie.languages.join(', ')
      : 'Hindi, English, Tamil, Telugu';
  const maturityBadge = activeMovie.maturityRating || 'U/A 16+';

  return (
    <section
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-roledescription={totalSlides > 1 ? 'carousel' : undefined}
      aria-label="Featured Movies"
      className="relative group/hero min-h-[70vh] sm:min-h-[82vh] md:min-h-[88vh] flex items-end pt-32 sm:pt-36 md:pt-28 pb-16 sm:pb-24 md:pb-32 overflow-hidden"
    >
      {/* Crossfading Full-Bleed Backdrops */}
      <div className="absolute inset-0 bg-[#141414]">
        {slides.map((item, idx) => {
          const isCurrent = idx === safeIndex;
          return (
            <img
              key={item._id}
              src={resolveMediaUrl(item.posterPath)}
              alt={isCurrent ? item.title : ''}
              aria-hidden={!isCurrent}
              decoding="async"
              loading={idx === 0 ? 'eager' : 'lazy'}
              className={`absolute inset-0 w-full h-full object-cover object-top sm:object-center transition-opacity duration-700 ease-out pointer-events-none ${
                isCurrent ? 'opacity-85 z-[1]' : 'opacity-0 z-0'
              }`}
            />
          );
        })}

        {/* Smooth Netflix-style multi-stop fade into #141414 */}
        <div className="absolute inset-0 z-[2] bg-gradient-to-r from-[#141414] via-[#141414]/65 to-transparent pointer-events-none" />
        <div className="absolute inset-0 z-[2] bg-gradient-to-t from-[#141414] via-[#141414]/45 to-black/60 pointer-events-none" />
        <div className="absolute bottom-0 inset-x-0 z-[2] h-32 bg-gradient-to-t from-[#141414] to-transparent pointer-events-none" />
      </div>

      {/* Left/Right Desktop Carousel Arrows */}
      {totalSlides > 1 && (
        <>
          <button
            type="button"
            onClick={goToPrev}
            aria-label="Previous featured movie"
            className="hidden md:flex items-center justify-center absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/45 hover:bg-black/80 border border-white/15 text-white/80 hover:text-white opacity-0 group-hover/hero:opacity-100 focus:opacity-100 transition cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <button
            type="button"
            onClick={goToNext}
            aria-label="Next featured movie"
            className="hidden md:flex items-center justify-center absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/45 hover:bg-black/80 border border-white/15 text-white/80 hover:text-white opacity-0 group-hover/hero:opacity-100 focus:opacity-100 transition cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      {/* Left Content Overlay */}
      <div className="relative z-10 max-w-[1440px] mx-auto w-full px-3 sm:px-8 md:px-14">
        <div className="max-w-2xl space-y-3 sm:space-y-3.5">
          {/* StreamFlix Film/Series Emblem */}
          <div className="flex items-center gap-2">
            <span className="font-display text-2xl sm:text-3xl leading-none text-[#E50914] font-black">
              S
            </span>
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.28em] text-neutral-200">
              {activeMovie.categoryType === 'series' ? 'SERIES' : 'FILM'}
            </span>
          </div>

          {/* Large Stylized Movie Title */}
          <h1 className="text-3xl sm:text-5xl lg:text-7xl font-black tracking-tight text-white drop-shadow-2xl leading-[1.05] sm:leading-[1.02] uppercase line-clamp-2">
            {activeMovie.title}
          </h1>

          {/* Language Availability Line */}
          <p className="text-xs sm:text-sm font-semibold text-neutral-200 tracking-wide flex items-center gap-2">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#E50914] shrink-0" />
            <span className="truncate">Watch in {languagesText}</span>
          </p>

          {/* Short 2-line Synopsis */}
          <p className="text-neutral-200/95 text-sm sm:text-base leading-relaxed line-clamp-2 max-w-xl drop-shadow">
            {activeMovie.description}
          </p>

          {/* Crisp White Play Button + Translucent Dark More Info Button */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate(`/watch/${activeMovie._id}`)}
              className="inline-flex items-center gap-2.5 bg-white hover:bg-neutral-200 text-black font-bold px-6 sm:px-8 py-2.5 sm:py-3 rounded-md transition sm:hover:scale-[1.02] shadow-xl cursor-pointer"
            >
              <Play className="w-5 h-5 fill-current text-black" />
              <span>Play</span>
            </button>

            <button
              type="button"
              onClick={() => onMoreInfo?.(activeMovie)}
              className="inline-flex items-center gap-2 bg-neutral-700/75 sm:bg-neutral-500/45 hover:bg-neutral-500/65 sm:backdrop-blur-md text-white font-semibold px-6 py-2.5 sm:py-3 rounded-md transition cursor-pointer"
            >
              <Info className="w-5 h-5" />
              <span>More Info</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom-Center Pagination Dots / Pills */}
      {totalSlides > 1 && (
        <div
          role="tablist"
          aria-label="Featured movie slides"
          className="absolute bottom-4 sm:bottom-14 md:bottom-20 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 sm:gap-2 px-2 py-1 rounded-full bg-black/35"
        >
          {slides.map((item, idx) => {
            const isCurrent = idx === safeIndex;
            return (
              <button
                key={item._id}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                aria-label={`Show ${item.title}`}
                onClick={() => setActiveIndex(idx)}
                className="p-0.5 cursor-pointer flex items-center justify-center"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-300 ${
                    isCurrent
                      ? 'w-6 sm:w-7 bg-[#E50914]'
                      : 'w-2 bg-white/45 hover:bg-white/80'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}

      {/* Right Edge Vertical Maturity Rating Badge */}
      <div
        aria-label={`Maturity rating ${maturityBadge}`}
        className="hidden sm:flex items-center absolute right-0 bottom-28 md:bottom-32 z-20 border-l-[3px] border-white/85 bg-black/55 sm:backdrop-blur-md pl-4 pr-7 py-1.5 text-sm font-semibold tracking-wider text-white shadow-lg"
      >
        {maturityBadge}
      </div>
    </section>
  );
}
