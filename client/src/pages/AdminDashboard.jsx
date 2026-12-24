import { useState, useEffect, useCallback } from 'react';
import { Film, Users, Eye, Shield } from 'lucide-react';
import api from '../api/client';
import Navbar from '../components/Navbar';
import MovieUploadForm from '../components/admin/MovieUploadForm';
import MovieTable from '../components/admin/MovieTable';
import EditMovieModal from '../components/admin/EditMovieModal';

export default function AdminDashboard() {
  const [stats, setStats] = useState({
    totalMovies: 0,
    totalUsers: 0,
    totalViews: 0,
  });
  const [movies, setMovies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingMovie, setEditingMovie] = useState(null);
  const [error, setError] = useState('');

  const fetchDashboardData = useCallback(async () => {
    try {
      const [statsRes, moviesRes] = await Promise.all([
        api.get('/admin/stats'),
        api.get('/admin/movies'),
      ]);
      setStats(statsRes.data);
      setMovies(moviesRes.data.movies || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load admin dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // Poll automatically while any movie is generating 720p/480p in the background
  useEffect(() => {
    const hasActiveTranscode = movies.some((m) => m.transcoding);
    if (!hasActiveTranscode) return;
    const timer = setInterval(() => {
      fetchDashboardData();
    }, 4000);
    return () => clearInterval(timer);
  }, [movies, fetchDashboardData]);

  const handleDeleteMovie = async (id) => {
    try {
      await api.delete(`/admin/movies/${id}`);
      await fetchDashboardData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete movie.');
    }
  };

  return (
    <div className="min-h-screen bg-[#141414] text-white">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-8 pt-24 pb-16 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#E50914] mb-1">
              <Shield className="w-3.5 h-3.5" />
              Administrator Control Center
            </span>
            <h1 className="text-3xl font-extrabold tracking-tight text-white">
              Admin Dashboard
            </h1>
          </div>
        </div>

        {error && (
          <div className="bg-[#E50914]/15 border border-[#E50914]/50 text-red-200 px-4 py-3 rounded-lg text-sm">
            {error}
          </div>
        )}

        {/* Stats Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div className="bg-[#1b1b1b] border border-white/10 rounded-xl p-5 flex items-center justify-between shadow-lg">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Total Movies Uploaded
              </p>
              <p className="text-3xl font-extrabold text-white mt-1.5">
                {stats.totalMovies}
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-[#E50914]/15 border border-[#E50914]/30 flex items-center justify-center text-[#E50914]">
              <Film className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-[#1b1b1b] border border-white/10 rounded-xl p-5 flex items-center justify-between shadow-lg">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Total Registered Users
              </p>
              <p className="text-3xl font-extrabold text-white mt-1.5">
                {stats.totalUsers}
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white">
              <Users className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-[#1b1b1b] border border-white/10 rounded-xl p-5 flex items-center justify-between shadow-lg">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Total Movie Views
              </p>
              <p className="text-3xl font-extrabold text-white mt-1.5">
                {stats.totalViews}
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Eye className="w-6 h-6" />
            </div>
          </div>
        </section>

        {/* Movie / TV Series Upload Form */}
        <MovieUploadForm
          onMovieUploaded={fetchDashboardData}
          existingSeries={movies.filter(
            (item) => (item.type || item.categoryType) === 'series'
          )}
        />

        {/* Movie Management Table */}
        <MovieTable
          movies={movies}
          loading={loading}
          onEdit={(movie) => setEditingMovie(movie)}
          onDelete={handleDeleteMovie}
        />
      </main>

      {editingMovie && (
        <EditMovieModal
          movie={editingMovie}
          onClose={() => setEditingMovie(null)}
          onSaved={fetchDashboardData}
        />
      )}
    </div>
  );
}
