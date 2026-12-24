import { useNavigate } from 'react-router-dom';
import { Play, Info, Film, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../api/client';

export default function HeroBanner({ movie, onMoreInfo }) {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();

  if (!movie) {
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

  const languagesText =
    movie.languages && movie.languages.length > 0
      ? movie.languages.join(', ')
      : 'Hindi, English, Tamil, Telugu';

  const maturityBadge = movie.maturityRating || 'U/A 16+';

  return (
    <section className="relative min-h-[70vh] sm:min-h-[82vh] md:min-h-[88vh] flex items-end pt-32 sm:pt-36 md:pt-28 pb-14 sm:pb-24 md:pb-28 overflow-hidden">
      {/* Full-Bleed Backdrop */}
      <div className="absolute inset-0">
        <img
          src={resolveMediaUrl(movie.posterPath)}
          alt={movie.title}
          decoding="async"
          className="w-full h-full object-cover object-top sm:object-center opacity-85"
        />
        {/* Smooth Netflix-style multi-stop fade into #141414 */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#141414] via-[#141414]/65 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/45 to-black/60" />
        <div className="absolute bottom-0 inset-x-0 h-32 bg-gradient-to-t from-[#141414] to-transparent" />
      </div>

      {/* Left Content Overlay */}
      <div className="relative z-10 max-w-[1440px] mx-auto w-full px-3 sm:px-8">
        <div className="max-w-2xl space-y-3 sm:space-y-3.5">
          {/* StreamFlix Film/Series Emblem */}
          <div className="flex items-center gap-2">
            <span className="font-display text-2xl sm:text-3xl leading-none text-[#E50914] font-black">
              S
            </span>
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.28em] text-neutral-200">
              {movie.categoryType === 'series' ? 'SERIES' : 'FILM'}
            </span>
          </div>

          {/* Large Stylized Movie Title */}
          <h1 className="text-3xl sm:text-5xl lg:text-7xl font-black tracking-tight text-white drop-shadow-2xl leading-[1.05] sm:leading-[1.02] uppercase">
            {movie.title}
          </h1>

          {/* Language Availability Line */}
          <p className="text-xs sm:text-sm font-semibold text-neutral-200 tracking-wide flex items-center gap-2">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#E50914]" />
            Watch in {languagesText}
          </p>

          {/* Short 2-line Synopsis */}
          <p className="text-neutral-200/95 text-sm sm:text-base leading-relaxed line-clamp-2 max-w-xl drop-shadow">
            {movie.description}
          </p>

          {/* Crisp White Play Button + Translucent Dark More Info Button */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate(`/watch/${movie._id}`)}
              className="inline-flex items-center gap-2.5 bg-white hover:bg-neutral-200 text-black font-bold px-6 sm:px-8 py-2.5 sm:py-3 rounded-md transition transform hover:scale-[1.02] shadow-xl cursor-pointer"
            >
              <Play className="w-5 h-5 fill-current text-black" />
              <span>Play</span>
            </button>

            <button
              type="button"
              onClick={() => onMoreInfo?.(movie)}
              className="inline-flex items-center gap-2 bg-neutral-700/70 sm:bg-neutral-500/45 hover:bg-neutral-500/65 sm:backdrop-blur-md text-white font-semibold px-6 py-2.5 sm:py-3 rounded-md transition cursor-pointer"
            >
              <Info className="w-5 h-5" />
              <span>More Info</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right Edge Vertical Maturity Rating Badge */}
      <div
        aria-label={`Maturity rating ${maturityBadge}`}
        className="hidden sm:flex items-center absolute right-0 bottom-28 z-20 border-l-[3px] border-white/85 bg-black/55 backdrop-blur-md pl-4 pr-7 py-1.5 text-sm font-semibold tracking-wider text-white shadow-lg"
      >
        {maturityBadge}
      </div>
    </section>
  );
}
