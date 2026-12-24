import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Calendar, Clock, Eye, Keyboard, AlertCircle, Plus, Check, ThumbsUp } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import CustomVideoPlayer from '../components/CustomVideoPlayer';
import MovieCard from '../components/MovieCard';
import MovieDetailModal from '../components/MovieDetailModal';
import Footer from '../components/Footer';

export default function Watch() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    isAuthenticated,
    myList,
    likedMovies,
    watchProgress,
    toggleMyList,
    toggleLikeMovie,
    saveWatchProgress,
    openAuthModal,
  } = useAuth();

  const [movie, setMovie] = useState(null);
  const [relatedMovies, setRelatedMovies] = useState([]);
  const [detailMovie, setDetailMovie] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const initialTime = useMemo(() => {
    const found = watchProgress.find((item) => item.movieId === id);
    return found?.currentTime || 0;
  }, [watchProgress, id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    async function loadMovie() {
      try {
        const { data } = await api.get(`/movies/${id}`);
        if (!active) return;
        setMovie(data.movie);
        setRelatedMovies(data.relatedMovies || []);

        // Record view in background
        api.post(`/movies/${id}/view`).catch(() => {});
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Unable to load this movie.');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadMovie();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    return () => {
      active = false;
    };
  }, [id]);

  // Poll quietly while lower qualities (720p/480p) are still transcoding in the background
  useEffect(() => {
    if (!movie?._id) return;
    const missingLower =
      movie.transcoding ||
      (movie.videoQualities?.['1080p'] &&
        (!movie.videoQualities?.['720p'] || !movie.videoQualities?.['480p'])) ||
      (movie.videoQualities?.['720p'] && !movie.videoQualities?.['480p']);

    if (!missingLower) return;

    const interval = setInterval(async () => {
      try {
        const { data } = await api.get(`/movies/${id}`);
        if (data?.movie) {
          setMovie(data.movie);
        }
      } catch {
        // Ignore transient poll error
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [id, movie?._id, movie?.transcoding, movie?.videoQualities]);

  return (
    <div className="min-h-screen bg-[#141414] text-white flex flex-col">
      <Navbar />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 pt-20 pb-16 space-y-8">
        {loading ? (
          <div className="aspect-video w-full rounded-xl bg-white/5 animate-pulse flex items-center justify-center">
            <div className="w-12 h-12 rounded-full border-4 border-white/15 border-t-[#E50914] animate-spin" />
          </div>
        ) : error || !movie ? (
          <div className="bg-[#1b1b1b] border border-[#E50914]/40 rounded-xl p-10 text-center space-y-4">
            <AlertCircle className="w-10 h-10 text-[#E50914] mx-auto" />
            <h1 className="text-2xl font-bold text-white">Movie Unavailable</h1>
            <p className="text-sm text-neutral-400">{error || 'Movie could not be found.'}</p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="bg-[#E50914] hover:bg-[#f40612] text-white font-semibold px-6 py-2.5 rounded-md transition"
            >
              Back to Browse
            </button>
          </div>
        ) : (
          <>
            <CustomVideoPlayer
              movie={movie}
              initialTime={initialTime}
              onProgressUpdate={(curr, dur) => saveWatchProgress(movie._id, curr, dur)}
              onBack={() => navigate('/')}
            />

            {/* Movie Details & Shortcut Legend */}
            <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-[#1b1b1b] border border-white/10 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
                    {movie.title}
                  </h1>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!isAuthenticated) {
                          openAuthModal({
                            mode: 'login',
                            reason: 'Sign in to add titles to your Watchlist.',
                            onSuccess: () => toggleMyList(movie._id),
                          });
                          return;
                        }
                        toggleMyList(movie._id);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                        myList.includes(movie._id)
                          ? 'bg-white text-black border-white'
                          : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                      }`}
                    >
                      {myList.includes(movie._id) ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>In My List</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>My List</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isAuthenticated) {
                          openAuthModal({
                            mode: 'login',
                            reason: 'Sign in to like movies and personalize your feed.',
                            onSuccess: () => toggleLikeMovie(movie._id),
                          });
                          return;
                        }
                        toggleLikeMovie(movie._id);
                      }}
                      aria-label={likedMovies.includes(movie._id) ? 'Unlike movie' : 'Like movie'}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                        likedMovies.includes(movie._id)
                          ? 'bg-[#E50914] text-white border-[#E50914]'
                          : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>{likedMovies.includes(movie._id) ? 'Liked' : 'Like'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-sm text-neutral-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#E50914]" />
                    {movie.releaseYear}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#E50914]" />
                    {movie.duration}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-[#E50914]" />
                    {movie.views || 0} views
                  </span>
                  <div className="flex items-center gap-1.5">
                    {movie.availableQualities?.map((q) => (
                      <span
                        key={q}
                        className="text-xs font-bold border border-white/25 px-2 py-0.5 rounded text-white"
                      >
                        {q}
                      </span>
                    ))}
                  </div>
                </div>

                <p className="text-neutral-300 text-sm sm:text-base leading-relaxed">
                  {movie.description}
                </p>

                <div className="flex flex-wrap gap-2 pt-1">
                  {movie.genres?.map((genre) => (
                    <span
                      key={genre}
                      className="text-xs font-medium bg-white/10 text-neutral-200 px-3 py-1 rounded-full"
                    >
                      {genre}
                    </span>
                  ))}
                </div>
              </div>

              {/* Player Keyboard Shortcuts Reference */}
              <div className="bg-[#1b1b1b] border border-white/10 rounded-xl p-6 space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-[#E50914]" />
                  Player Shortcuts
                </h2>
                <ul className="space-y-2.5 text-xs sm:text-sm text-neutral-300">
                  <li className="flex items-center justify-between">
                    <span>Play / Pause</span>
                    <kbd className="bg-black border border-white/20 px-2 py-0.5 rounded text-xs font-mono text-white">
                      Space
                    </kbd>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Skip Backward 10s</span>
                    <kbd className="bg-black border border-white/20 px-2 py-0.5 rounded text-xs font-mono text-white">
                      ← Left
                    </kbd>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Skip Forward 10s</span>
                    <kbd className="bg-black border border-white/20 px-2 py-0.5 rounded text-xs font-mono text-white">
                      Right →
                    </kbd>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Toggle Fullscreen</span>
                    <kbd className="bg-black border border-white/20 px-2 py-0.5 rounded text-xs font-mono text-white">
                      F
                    </kbd>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Mute / Unmute</span>
                    <kbd className="bg-black border border-white/20 px-2 py-0.5 rounded text-xs font-mono text-white">
                      M
                    </kbd>
                  </li>
                </ul>
              </div>
            </section>

            {/* Related Movies */}
            {relatedMovies.length > 0 && (
              <section className="space-y-4 pt-2">
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <span className="w-1 h-5 bg-[#E50914] rounded-full inline-block" />
                  More Like This
                </h2>
                <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {relatedMovies.map((item) => (
                    <MovieCard
                      key={item._id}
                      movie={item}
                      fluid
                      onMoreInfo={(m) => setDetailMovie(m)}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <Footer />

      {detailMovie && (
        <MovieDetailModal
          movie={detailMovie}
          onClose={() => setDetailMovie(null)}
        />
      )}
    </div>
  );
}
