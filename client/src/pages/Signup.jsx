import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Signup() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const { registerUser } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await registerUser({ name, email, password });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#141414] relative flex flex-col justify-between">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(229,9,20,0.22),_transparent_55%)] pointer-events-none" />

      <header className="relative z-10 px-6 sm:px-10 py-6 flex items-center justify-between">
        <Link to="/" className="font-display text-4xl tracking-wider text-[#E50914]">
          STREAMFLIX
        </Link>
        <Link
          to="/login"
          className="text-sm font-semibold text-neutral-300 hover:text-white transition"
        >
          Sign In
        </Link>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 pb-12">
        <div className="w-full max-w-md bg-black/80 backdrop-blur-md border border-white/10 rounded-xl p-8 sm:p-10 shadow-2xl">
          <h1 className="text-3xl font-bold text-white mb-2">Create Account</h1>
          <p className="text-sm text-neutral-400 mb-6">
            Join StreamFlix to watch movies with custom quality & 7x speed controls.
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
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
                required
                minLength={2}
                className="w-full bg-[#262626] border border-white/10 focus:border-[#E50914] rounded-lg px-4 py-3 text-sm text-white outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
                className="w-full bg-[#262626] border border-white/10 focus:border-[#E50914] rounded-lg px-4 py-3 text-sm text-white outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className="w-full bg-[#262626] border border-white/10 focus:border-[#E50914] rounded-lg pl-4 pr-11 py-3 text-sm text-white outline-none transition"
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

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                Confirm Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                required
                autoComplete="new-password"
                className="w-full bg-[#262626] border border-white/10 focus:border-[#E50914] rounded-lg px-4 py-3 text-sm text-white outline-none transition"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 bg-[#E50914] hover:bg-[#f40612] disabled:opacity-60 text-white font-bold py-3 rounded-lg transition shadow-lg shadow-[#E50914]/25 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {submitting ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-white/10 text-sm text-neutral-400 text-center">
            Already have an account?{' '}
            <Link to="/login" className="text-white hover:text-[#E50914] font-semibold transition">
              Sign in
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
