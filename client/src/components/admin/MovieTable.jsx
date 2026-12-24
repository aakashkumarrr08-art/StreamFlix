import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Trash2, Play, Star, Eye, Film, Globe, Tags, X } from 'lucide-react';
import { resolveMediaUrl } from '../../api/client';

const DEFAULT_LANGUAGES = [
  'Hindi',
  'English',
  'Tamil',
  'Telugu',
  'Punjabi',
  'Malayalam',
  'Kannada',
  'Bengali',
];

const DEFAULT_GENRES = [
  'Romance',
  'Action',
  'Thriller',
  'Drama',
  'Comedy',
  'Horror',
  'Sci-Fi',
  'Crime',
  'Adventure',
  'Animation',
  'Documentary',
];

export default function MovieTable({ movies, loading, onEdit, onDelete }) {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [languageFilter, setLanguageFilter] = useState('All');
  const [genreFilter, setGenreFilter] = useState('All');

  const availableLanguages = useMemo(() => {
    const set = new Set(DEFAULT_LANGUAGES);
    for (const m of movies || []) {
      for (const l of m.languages || []) {
        if (l) set.add(l);
      }
    }
    return [...set];
  }, [movies]);

  const availableGenres = useMemo(() => {
    const set = new Set(DEFAULT_GENRES);
    for (const m of movies || []) {
      for (const g of m.genres || []) {
        if (g) set.add(g);
      }
    }
    return [...set];
  }, [movies]);

  const filteredMovies = useMemo(() => {
    return (movies || []).filter((movie) => {
      const matchesLanguage =
        languageFilter === 'All' ||
        (movie.languages || []).some(
          (l) => l.toLowerCase() === languageFilter.toLowerCase()
        );
      const matchesGenre =
        genreFilter === 'All' ||
        (movie.genres || []).some(
          (g) => g.toLowerCase() === genreFilter.toLowerCase()
        );
      return matchesLanguage && matchesGenre;
    });
  }, [movies, languageFilter, genreFilter]);

  const isFiltered = languageFilter !== 'All' || genreFilter !== 'All';

  const handleConfirmDelete = async (id) => {
    setDeletingId(id);
    try {
      await onDelete(id);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-[#1b1b1b] border border-white/10 rounded-xl p-10 text-center text-neutral-400">
        Loading movie library...
      </div>
    );
  }

  if (!movies || movies.length === 0) {
    return (
      <div className="bg-[#1b1b1b] border border-white/10 rounded-xl p-10 text-center space-y-2">
        <Film className="w-10 h-10 text-neutral-500 mx-auto" />
        <h3 className="text-lg font-semibold text-white">No Movies Uploaded Yet</h3>
        <p className="text-sm text-neutral-400">
          Use the 3-step upload flow above to add your first movie to MongoDB.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-[#1b1b1b] border border-white/10 rounded-xl overflow-hidden shadow-xl">
      {/* Header with Language & Genre Filter Dropdowns */}
      <div className="px-6 py-4 border-b border-white/10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white">
            Movie Library ({filteredMovies.length}
            {isFiltered ? ` of ${movies.length}` : ''})
          </h2>
          <span className="text-xs text-neutral-400">
            Synced with MongoDB `Movies` collection
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-[#121212] border border-white/15 rounded-lg px-3 py-1.5">
            <Globe className="w-4 h-4 text-[#E50914] shrink-0" />
            <label htmlFor="admin-lang-filter" className="text-xs text-neutral-400">
              Language:
            </label>
            <select
              id="admin-lang-filter"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="bg-transparent text-xs font-semibold text-white outline-none cursor-pointer"
            >
              <option value="All" className="bg-[#181818]">
                All Languages
              </option>
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang} className="bg-[#181818]">
                  {lang}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 bg-[#121212] border border-white/15 rounded-lg px-3 py-1.5">
            <Tags className="w-4 h-4 text-[#E50914] shrink-0" />
            <label htmlFor="admin-genre-filter" className="text-xs text-neutral-400">
              Genre:
            </label>
            <select
              id="admin-genre-filter"
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              className="bg-transparent text-xs font-semibold text-white outline-none cursor-pointer"
            >
              <option value="All" className="bg-[#181818]">
                All Genres
              </option>
              {availableGenres.map((genre) => (
                <option key={genre} value={genre} className="bg-[#181818]">
                  {genre}
                </option>
              ))}
            </select>
          </div>

          {isFiltered && (
            <button
              type="button"
              onClick={() => {
                setLanguageFilter('All');
                setGenreFilter('All');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-200 hover:text-white bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {filteredMovies.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <Film className="w-9 h-9 text-neutral-500 mx-auto" />
          <p className="text-sm text-neutral-300">
            No movies found for{' '}
            <span className="font-semibold text-white">
              {languageFilter !== 'All' ? languageFilter : 'All Languages'} →{' '}
              {genreFilter !== 'All' ? genreFilter : 'All Genres'}
            </span>
            .
          </p>
          <button
            type="button"
            onClick={() => {
              setLanguageFilter('All');
              setGenreFilter('All');
            }}
            className="text-xs font-semibold bg-[#E50914] hover:bg-[#f40612] text-white px-4 py-2 rounded-lg transition cursor-pointer"
          >
            Show All Movies
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-black/40 border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                <th className="py-3.5 px-5">Movie</th>
                <th className="py-3.5 px-4">Languages</th>
                <th className="py-3.5 px-4">Genres</th>
                <th className="py-3.5 px-4">Year / Duration</th>
                <th className="py-3.5 px-4">Qualities</th>
                <th className="py-3.5 px-4">Views</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 text-sm">
              {filteredMovies.map((movie) => (
                <tr key={movie._id} className="hover:bg-white/[0.03] transition">
                  <td className="py-3.5 px-5">
                    <div className="flex items-center gap-3.5">
                      <img
                        src={resolveMediaUrl(movie.posterPath)}
                        alt={movie.title}
                        className="w-11 h-16 object-cover rounded border border-white/15 shrink-0 bg-neutral-900"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-white truncate max-w-[200px]">
                            {movie.title}
                          </span>
                          {(movie.type || movie.categoryType) === 'series' && (
                            <span className="text-[10px] font-bold uppercase bg-sky-500/20 text-sky-300 border border-sky-500/30 px-1.5 py-0.5 rounded">
                              TV Series
                            </span>
                          )}
                          {movie.featured && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded">
                              <Star className="w-2.5 h-2.5 fill-current" />
                              Featured
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-neutral-400 line-clamp-1 max-w-xs mt-0.5">
                          {movie.description}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap gap-1.5 max-w-[160px]">
                      {(movie.languages || []).map((lang) => (
                        <span
                          key={lang}
                          className="text-[11px] bg-white/15 text-white px-2 py-0.5 rounded-full font-medium"
                        >
                          {lang}
                        </span>
                      ))}
                    </div>
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap gap-1.5 max-w-[170px]">
                      {movie.genres?.map((genre) => (
                        <span
                          key={genre}
                          className="text-[11px] bg-white/10 text-neutral-200 px-2 py-0.5 rounded-full"
                        >
                          {genre}
                        </span>
                      ))}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-neutral-300 whitespace-nowrap">
                    <div className="font-medium text-white">{movie.releaseYear}</div>
                    <div className="text-xs text-neutral-400">{movie.duration}</div>
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap gap-1 items-center">
                      {(movie.type || movie.categoryType) === 'series' ? (
                        <span className="text-[11px] font-bold bg-sky-500/20 border border-sky-500/40 text-sky-200 px-2 py-0.5 rounded">
                          {movie.seasons?.length || 0} Season{(movie.seasons?.length || 0) === 1 ? '' : 's'}
                        </span>
                      ) : (
                        movie.availableQualities?.map((q) => (
                          <span
                            key={q}
                            className="text-[11px] font-bold bg-[#E50914]/20 border border-[#E50914]/40 text-red-200 px-2 py-0.5 rounded"
                          >
                            {q}
                          </span>
                        ))
                      )}
                      {movie.transcoding && (
                        <span className="text-[10px] font-semibold bg-amber-500/20 border border-amber-500/40 text-amber-300 px-2 py-0.5 rounded animate-pulse">
                          Generating lower qualities...
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-neutral-300 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 text-xs">
                      <Eye className="w-3.5 h-3.5 text-neutral-400" />
                      {movie.views || 0}
                    </span>
                  </td>

                  <td className="py-3.5 px-5 text-right whitespace-nowrap">
                    {confirmDeleteId === movie._id ? (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deletingId === movie._id}
                          onClick={() => handleConfirmDelete(movie._id)}
                          className="px-2.5 py-1 rounded bg-[#E50914] hover:bg-[#f40612] text-white text-xs font-bold cursor-pointer"
                        >
                          {deletingId === movie._id ? 'Deleting...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-neutral-200 text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/watch/${movie._id}`}
                          title="Preview Player"
                          className="p-2 rounded-lg bg-white/5 hover:bg-white/15 text-neutral-200 hover:text-white transition"
                        >
                          <Play className="w-4 h-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => onEdit(movie)}
                          title="Edit Movie"
                          className="p-2 rounded-lg bg-white/5 hover:bg-white/15 text-neutral-200 hover:text-white transition cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(movie._id)}
                          title="Delete Movie"
                          className="p-2 rounded-lg bg-white/5 hover:bg-[#E50914]/25 text-neutral-300 hover:text-[#E50914] transition cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
