import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const { loginAdmin, isAdmin } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (isAdmin) {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [isAdmin, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      await loginAdmin({ email, password });
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Admin authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0c0c0c] relative flex flex-col justify-between">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(229,9,20,0.18),_transparent_60%)] pointer-events-none" />

      <header className="relative z-10 px-6 sm:px-10 py-6 flex items-center justify-between">
        <Link to="/" className="font-display text-4xl tracking-wider text-[#E50914]">
          STREAMFLIX
        </Link>
        <Link to="/" className="text-xs font-medium text-neutral-400 hover:text-white transition">
          ← Back to User Portal
        </Link>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 pb-12">
        <div className="w-full max-w-md bg-[#161616] border border-[#E50914]/35 rounded-xl p-8 sm:p-10 shadow-2xl">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-11 h-11 rounded-lg bg-[#E50914]/15 border border-[#E50914]/40 flex items-center justify-center text-[#E50914]">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#E50914]">
                Protected Console
              </span>
              <h1 className="text-2xl font-bold text-white">Admin Sign In</h1>
            </div>
          </div>

          <p className="text-xs text-neutral-400 mb-6">
            Authorized personnel only. Regular viewer accounts cannot access the administration console.
          </p>

          {error && (
            <div className="flex items-start gap-2.5 bg-[#E50914]/15 border border-[#E50914]/50 text-red-200 px-3.5 py-2.5 rounded-lg text-sm mb-5">
              <AlertCircle className="w-4 h-4 text-[#E50914] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                Administrator Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                required
                autoComplete="email"
                className="w-full bg-[#0f0f0f] border border-white/15 focus:border-[#E50914] rounded-lg px-4 py-3 text-sm text-white outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                Administrator Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  required
                  autoComplete="current-password"
                  className="w-full bg-[#0f0f0f] border border-white/15 focus:border-[#E50914] rounded-lg pl-4 pr-11 py-3 text-sm text-white outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 bg-[#E50914] hover:bg-[#f40612] disabled:opacity-60 text-white font-bold py-3 rounded-lg transition shadow-lg shadow-[#E50914]/25 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              {submitting ? 'Authenticating...' : 'Access Admin Dashboard'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
