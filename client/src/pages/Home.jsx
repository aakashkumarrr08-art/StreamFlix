import { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Film, Bookmark, X, SlidersHorizontal } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import HeroBanner from '../components/HeroBanner';
import MovieRow from '../components/MovieRow';
import MovieCard from '../components/MovieCard';
import MovieDetailModal from '../components/MovieDetailModal';

const VALID_TABS = new Set(['home', 'series', 'movies', 'mylist']);

export default function Home() {
  const { isAuthenticated, myList, watchProgress, openAuthModal } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = VALID_TABS.has(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'home';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [movies, setMovies] = useState([]);
  const [featuredMovie, setFeaturedMovie] = useState(null);
  const [genres, setGenres] = useState([]);
  const [languages, setLanguages] = useState(['Hindi', 'English', 'Tamil', 'Telugu']);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('All');
  const [selectedLanguage, setSelectedLanguage] = useState('All');
  const [detailMovie, setDetailMovie] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Keep tab in sync if navigated via URL query ?tab=...
  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab && VALID_TABS.has(paramTab) && paramTab !== activeTab) {
      setActiveTab(paramTab);
    }
  }, [searchParams, activeTab]);

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    if (nextTab === 'home') {
      searchParams.delete('tab');
      setSearchParams(searchParams, { replace: true });
    } else {
      setSearchParams({ tab: nextTab }, { replace: true });
    }
  };

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const params = {};
        if (searchQuery.trim()) params.search = searchQuery.trim();
        if (selectedGenre !== 'All') params.genre = selectedGenre;
        if (selectedLanguage !== 'All') params.language = selectedLanguage;
        if (activeTab === 'series') params.type = 'series';
        if (activeTab === 'movies') params.type = 'movie';

        const { data } = await api.get('/movies', { params });
        if (!active) return;
        setMovies(data.movies || []);
        setGenres(data.genres || []);
        if (data.languages?.length) setLanguages(data.languages);
        setFeaturedMovie(data.featuredMovie || null);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Unable to load movies.');
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, selectedGenre, selectedLanguage, activeTab]);

  const isFiltering = Boolean(
    searchQuery.trim() ||
      selectedGenre !== 'All' ||
      selectedLanguage !== 'All' ||
      activeTab !== 'home'
  );

  // Build map of saved progress percentages per movie ID (signed-in users only)
  const progressMap = useMemo(() => {
    if (!isAuthenticated || !Array.isArray(watchProgress) || watchProgress.length === 0) {
      return {};
    }
    const map = {};
    for (const item of watchProgress) {
      if (item.movieId && item.duration > 0 && item.currentTime > 0) {
        map[item.movieId] = Math.min(
          100,
          Math.max(1, Math.round((item.currentTime / item.duration) * 100))
        );
      }
    }
    return map;
  }, [isAuthenticated, watchProgress]);

  // Only show Continue Watching for authenticated users with actual saved MongoDB progress
  const continueWatchingMovies = useMemo(() => {
    if (!isAuthenticated || movies.length === 0 || !Array.isArray(watchProgress) || watchProgress.length === 0) {
      return [];
    }
    const byId = new Map(movies.map((m) => [m._id, m]));
    return watchProgress
      .filter((entry) => entry?.movieId && (entry.currentTime || 0) > 0)
      .map((entry) => byId.get(entry.movieId))
      .filter(Boolean)
      .slice(0, 8);
  }, [isAuthenticated, movies, watchProgress]);

  // Curated and genre rows: only shown when catalog has enough titles so small catalogs don't duplicate
  const curatedCatalogRows = useMemo(() => {
    if (movies.length < 4) {
      return {
        exciting: [],
        indian: [],
        top10: [],
        byGenre: {},
      };
    }

    const getSignature = (list) => list.map((m) => m._id).join(',');
    const seenSignatures = new Set([getSignature(movies)]);

    const excitingTags = new Set(['Action', 'Thriller', 'Sci-Fi', 'Adventure', 'Crime']);
    const excitingMatched = movies.filter((m) =>
      m.genres?.some((g) => excitingTags.has(g))
    );
    let exciting = [];
    if (excitingMatched.length >= 2 && !seenSignatures.has(getSignature(excitingMatched))) {
      exciting = excitingMatched;
      seenSignatures.add(getSignature(excitingMatched));
    }

    const indianTags = new Set(['Hindi', 'Tamil', 'Telugu']);
    const indianMatched = movies.filter(
      (m) =>
        m.languages?.some((l) => indianTags.has(l)) ||
        m.genres?.some((g) => ['Drama', 'Crime', 'Thriller'].includes(g))
    );
    let indian = [];
    if (indianMatched.length >= 2 && !seenSignatures.has(getSignature(indianMatched))) {
      indian = indianMatched;
      seenSignatures.add(getSignature(indianMatched));
    }

    const top10 =
      movies.length >= 5
        ? [...movies]
            .sort(
              (a, b) =>
                (b.views || 0) - (a.views || 0) ||
                (b.featured ? 1 : 0) - (a.featured ? 1 : 0)
            )
            .slice(0, 10)
        : [];

    const byGenre = {};
    for (const genre of genres) {
      const list = movies.filter((m) => m.genres?.includes(genre));
      if (list.length >= 2 && !seenSignatures.has(getSignature(list))) {
        seenSignatures.add(getSignature(list));
        byGenre[genre] = list;
      }
    }

    return { exciting, indian, top10, byGenre };
  }, [movies, genres]);

  const myListMovies = useMemo(() => {
    if (!isAuthenticated || myList.length === 0) return [];
    const savedSet = new Set(myList);
    return movies.filter((m) => savedSet.has(m._id));
  }, [isAuthenticated, myList, movies]);

  const displayedGridMovies = activeTab === 'mylist' ? myListMovies : movies;

  const heroMovieForView = useMemo(() => {
    if (activeTab === 'home' && !searchQuery && selectedGenre === 'All' && selectedLanguage === 'All') {
      return featuredMovie;
    }
    if (activeTab === 'mylist') return null;
    return movies[0] || featuredMovie;
  }, [activeTab, searchQuery, selectedGenre, selectedLanguage, featuredMovie, movies]);

  return (
    <div className="min-h-screen bg-[#141414] text-white flex flex-col">
      <Navbar
        showSearch
        activeTab={activeTab}
        onTabChange={handleTabChange}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        genres={genres}
        selectedGenre={selectedGenre}
        onSelectGenre={setSelectedGenre}
        languages={languages}
        selectedLanguage={selectedLanguage}
        onSelectLanguage={setSelectedLanguage}
        recentMovies={movies}
      />

      <main className="flex-1 pb-20">
        {activeTab !== 'mylist' && (
          <HeroBanner
            movie={heroMovieForView}
            onMoreInfo={(movie) => setDetailMovie(movie)}
          />
        )}

        {/* Active Filter / Search Bar (when searching, filtering, or viewing Movies/Series/My List) */}
        {(isFiltering || activeTab === 'mylist') && (
          <section
            className={`max-w-[1440px] mx-auto px-4 sm:px-8 relative z-20 ${
              activeTab === 'mylist' ? 'pt-28 pb-4' : '-mt-8 mb-6'
            }`}
          >
            <div className="bg-[#1b1b1b]/95 backdrop-blur-md border border-white/10 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
              <div className="flex flex-wrap items-center gap-2.5">
                <SlidersHorizontal className="w-4 h-4 text-[#E50914]" />
                <span className="text-sm font-bold text-white">
                  {activeTab === 'mylist'
                    ? 'My Saved List'
                    : activeTab === 'series'
                    ? 'TV Series'
                    : activeTab === 'movies'
                    ? 'Movies'
                    : 'Filtered Results'}
                </span>

                {selectedGenre !== 'All' && (
                  <span className="inline-flex items-center gap-1.5 text-xs bg-[#E50914] text-white px-2.5 py-1 rounded-full font-semibold">
                    {selectedGenre}
                    <button
                      type="button"
                      onClick={() => setSelectedGenre('All')}
                      aria-label="Remove genre filter"
                      className="cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}

                {selectedLanguage !== 'All' && (
                  <span className="inline-flex items-center gap-1.5 text-xs bg-white text-black px-2.5 py-1 rounded-full font-semibold">
                    {selectedLanguage}
                    <button
                      type="button"
                      onClick={() => setSelectedLanguage('All')}
                      aria-label="Remove language filter"
                      className="cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}

                {searchQuery.trim() && (
                  <span className="inline-flex items-center gap-1.5 text-xs bg-white/15 text-white px-2.5 py-1 rounded-full">
                    “{searchQuery.trim()}”
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {genres.length > 0 && activeTab !== 'mylist' && (
                  <select
                    value={selectedGenre}
                    onChange={(e) => setSelectedGenre(e.target.value)}
                    aria-label="Filter by genre"
                    className="bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-1.5 text-xs text-white outline-none cursor-pointer"
                  >
                    <option value="All">All Genres</option>
                    {genres.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                )}

                {(searchQuery || selectedGenre !== 'All' || selectedLanguage !== 'All') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedGenre('All');
                      setSelectedLanguage('All');
                    }}
                    className="text-xs font-semibold text-neutral-300 hover:text-white bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg transition cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {error && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 my-6">
            <div className="bg-[#E50914]/15 border border-[#E50914]/40 text-red-200 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          </div>
        )}

        {loading ? (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 pt-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-video rounded-md bg-white/5 animate-pulse"
              />
            ))}
          </div>
        ) : activeTab === 'mylist' && !isAuthenticated ? (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-16 text-center space-y-4">
            <Bookmark className="w-12 h-12 text-[#E50914] mx-auto" />
            <h2 className="text-2xl font-bold text-white">Sign In to View Your List</h2>
            <p className="text-sm text-neutral-400 max-w-md mx-auto">
              Save your favorite movies and series using the + button so you can jump back in anytime.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  openAuthModal({
                    mode: 'login',
                    reason: 'Sign in to access your saved Watchlist.',
                  })
                }
                className="bg-white hover:bg-neutral-200 text-black font-bold px-6 py-2.5 rounded-md transition cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() =>
                  openAuthModal({
                    mode: 'signup',
                    reason: 'Create a free account to build your Watchlist.',
                  })
                }
                className="bg-[#E50914] hover:bg-[#f40612] text-white font-bold px-6 py-2.5 rounded-md transition cursor-pointer"
              >
                Sign Up
              </button>
            </div>
          </div>
        ) : displayedGridMovies.length === 0 ? (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-16 text-center space-y-3">
            <Film className="w-12 h-12 text-neutral-600 mx-auto" />
            <h2 className="text-xl font-bold text-white">
              {activeTab === 'mylist'
                ? 'Your List Is Empty'
                : isFiltering
                ? 'No Titles Match Your Filter'
                : 'No Movies Uploaded Yet'}
            </h2>
            <p className="text-sm text-neutral-400">
              {activeTab === 'mylist'
                ? 'Hover over any movie card and click the + button to add it to My List.'
                : isFiltering
                ? 'Try clearing your search or switching back to Home.'
                : 'Movies published from the Admin Dashboard will appear here.'}
            </p>
            {(isFiltering || activeTab === 'mylist') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedGenre('All');
                  setSelectedLanguage('All');
                  handleTabChange('home');
                }}
                className="bg-[#E50914] hover:bg-[#f40612] text-white text-sm font-semibold px-5 py-2 rounded-md transition cursor-pointer"
              >
                Browse All Movies
              </button>
            )}
          </div>
        ) : isFiltering ? (
          <section className="max-w-[1440px] mx-auto px-4 sm:px-8 pt-2">
            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {displayedGridMovies.map((movie) => (
                <MovieCard
                  key={movie._id}
                  movie={movie}
                  fluid
                  onMoreInfo={(item) => setDetailMovie(item)}
                />
              ))}
            </div>
          </section>
        ) : (
          <div className="-mt-8 sm:-mt-16 relative z-20 space-y-6 sm:space-y-8">
            <MovieRow
              title="New on StreamFlix"
              movies={movies}
              badgeText="Recently added"
              badgeTone="red"
              onMoreInfo={(item) => setDetailMovie(item)}
            />

            {isAuthenticated && continueWatchingMovies.length > 0 && (
              <MovieRow
                title="Continue Watching for You"
                movies={continueWatchingMovies}
                variant="continue"
                badgeText="Watch Now"
                badgeTone="white"
                progressMap={progressMap}
                onMoreInfo={(item) => setDetailMovie(item)}
              />
            )}

            {curatedCatalogRows.exciting.length > 0 && (
              <MovieRow
                title="Exciting Movies"
                movies={curatedCatalogRows.exciting}
                badgeText="Recently added"
                badgeTone="red"
                onMoreInfo={(item) => setDetailMovie(item)}
              />
            )}

            {curatedCatalogRows.indian.length > 0 && (
              <MovieRow
                title="Award-winning Indian Movies"
                movies={curatedCatalogRows.indian}
                badgeText="Watch Now"
                badgeTone="red"
                onMoreInfo={(item) => setDetailMovie(item)}
              />
            )}

            {curatedCatalogRows.top10.length > 0 && (
              <MovieRow
                title="Top 10 Movies Today"
                movies={curatedCatalogRows.top10}
                variant="top10"
                onMoreInfo={(item) => setDetailMovie(item)}
              />
            )}

            {Object.entries(curatedCatalogRows.byGenre).map(([genre, genreMovies]) => (
              <MovieRow
                key={genre}
                title={`${genre} Movies`}
                movies={genreMovies}
                badgeText="Recently added"
                badgeTone="red"
                onMoreInfo={(item) => setDetailMovie(item)}
              />
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-white/10 bg-black/50 py-8 px-4 sm:px-8">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
          <div className="flex items-center gap-2">
            <span className="font-display text-xl text-[#E50914] tracking-wider">STREAMFLIX</span>
            <span>• MongoDB Movie Streaming Platform</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-neutral-300 transition">
              User Sign In
            </Link>
            <Link to="/signup" className="hover:text-neutral-300 transition">
              Sign Up
            </Link>
            <Link to="/admin/login" className="hover:text-[#E50914] transition">
              Admin Portal
            </Link>
          </div>
        </div>
      </footer>

      {detailMovie && (
        <MovieDetailModal
          movie={detailMovie}
          onClose={() => setDetailMovie(null)}
        />
      )}
    </div>
  );
}
