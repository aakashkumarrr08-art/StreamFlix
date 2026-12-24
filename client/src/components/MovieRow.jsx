import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import MovieCard from './MovieCard';

export default function MovieRow({
  title,
  movies,
  variant = 'standard', // 'standard' | 'continue' | 'top10'
  badgeText,
  badgeTone = 'red',
  progressMap = {},
  onMoreInfo,
}) {
  const rowRef = useRef(null);

  if (!movies || movies.length === 0) return null;

  const scrollRow = (direction) => {
    if (!rowRef.current) return;
    const distance = rowRef.current.clientWidth * 0.8;
    rowRef.current.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <section className="relative group/row py-1.5 sm:py-2">
      <div className="flex items-center justify-between mb-2 sm:mb-2.5 px-3 sm:px-8 max-w-[1440px] mx-auto">
        <h2 className="text-sm sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
          {title}
        </h2>
      </div>

      <div className="relative max-w-[1440px] mx-auto">
        <button
          type="button"
          onClick={() => scrollRow('left')}
          aria-label={`Scroll ${title} left`}
          className="hidden md:flex items-center justify-center absolute left-0 top-0 bottom-0 z-20 w-12 bg-gradient-to-r from-[#141414]/90 to-transparent text-white opacity-0 group-hover/row:opacity-100 transition cursor-pointer"
        >
          <ChevronLeft className="w-7 h-7" />
        </button>

        <div
          ref={rowRef}
          className={`flex overflow-x-auto no-scrollbar touch-pan-x px-3 sm:px-8 py-1.5 sm:py-2 scroll-smooth ${
            variant === 'top10' ? 'gap-4 sm:gap-8' : 'gap-2.5 sm:gap-3.5'
          }`}
        >
          {movies.map((movie, index) => {
            const progress =
              variant === 'continue' && typeof progressMap[movie._id] === 'number'
                ? progressMap[movie._id]
                : null;

            return (
              <MovieCard
                key={`${title}-${movie._id}`}
                movie={movie}
                rank={variant === 'top10' ? index + 1 : null}
                badgeText={badgeText}
                badgeTone={badgeTone}
                progressPercent={progress}
                onMoreInfo={onMoreInfo}
              />
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => scrollRow('right')}
          aria-label={`Scroll ${title} right`}
          className="hidden md:flex items-center justify-center absolute right-0 top-0 bottom-0 z-20 w-12 bg-gradient-to-l from-[#141414]/90 to-transparent text-white opacity-0 group-hover/row:opacity-100 transition cursor-pointer"
        >
          <ChevronRight className="w-7 h-7" />
        </button>
      </div>
    </section>
  );
}
