import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { X, Eye, EyeOff, AlertCircle, LogIn, UserPlus, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function AuthModal() {
  const { authModal, closeAuthModal, loginUser, registerUser } = useAuth();

  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!authModal.open) return;
    setMode(authModal.mode || 'login');
    setError('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  }, [authModal.open, authModal.mode]);

  useEffect(() => {
    if (!authModal.open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeAuthModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModal.open, closeAuthModal]);

  if (!authModal.open) return null;

  const isSignup = mode === 'signup';

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (isSignup) {
      if (name.trim().length < 2) {
        setError('Name must be at least 2 characters.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isSignup) {
        await registerUser({ name: name.trim(), email: email.trim(), password });
      } else {
        await loginUser({ email: email.trim(), password });
      }

      if (typeof authModal.onSuccess === 'function') {
        await authModal.onSuccess();
      }
      closeAuthModal();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          (isSignup
            ? 'Registration failed. Please try again.'
            : 'Sign in failed. Please check your credentials.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={closeAuthModal}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="relative w-full max-w-md bg-[#161616] border border-white/15 rounded-2xl p-6 sm:p-8 shadow-[0_25px_70px_rgba(0,0,0,0.9)] my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Close authentication modal"
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/10 hover:bg-[#E50914] text-white flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Brand + Title */}
        <div className="mb-5">
          <span className="font-display text-2xl tracking-wider text-[#E50914]">
            STREAMFLIX
          </span>
          <h2 id="auth-modal-title" className="text-2xl font-bold text-white mt-1">
            {isSignup ? 'Create Free Account' : 'Sign In to StreamFlix'}
          </h2>
          {authModal.reason ? (
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-neutral-200 bg-white/10 border border-white/10 px-3 py-1.5 rounded-lg">
              <Sparkles className="w-3.5 h-3.5 text-[#E50914] shrink-0" />
              <span>{authModal.reason}</span>
            </p>
          ) : (
            <p className="text-sm text-neutral-400 mt-1">
              {isSignup
                ? 'Save titles to My List, like movies, and sync watch progress.'
                : 'Access your Watchlist, likes, and continue watching across devices.'}
            </p>
          )}
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 bg-black/50 border border-white/10 p-1 rounded-lg mb-5">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2 text-xs sm:text-sm font-semibold rounded-md transition cursor-pointer ${
              !isSignup
                ? 'bg-[#E50914] text-white shadow'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`py-2 text-xs sm:text-sm font-semibold rounded-md transition cursor-pointer ${
              isSignup
                ? 'bg-[#E50914] text-white shadow'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 bg-[#E50914]/15 border border-[#E50914]/50 text-red-200 px-3.5 py-2.5 rounded-lg text-sm mb-4">
            <AlertCircle className="w-4 h-4 text-[#E50914] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignup && (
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
                autoFocus
                className="w-full bg-[#242424] border border-white/10 focus:border-[#E50914] rounded-lg px-4 py-2.5 text-sm text-white outline-none transition"
              />
            </div>
          )}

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
              autoFocus={!isSignup}
              className="w-full bg-[#242424] border border-white/10 focus:border-[#E50914] rounded-lg px-4 py-2.5 text-sm text-white outline-none transition"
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
                placeholder={isSignup ? 'At least 6 characters' : 'Enter your password'}
                required
                minLength={isSignup ? 6 : undefined}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                className="w-full bg-[#242424] border border-white/10 focus:border-[#E50914] rounded-lg pl-4 pr-11 py-2.5 text-sm text-white outline-none transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isSignup && (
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
                className="w-full bg-[#242424] border border-white/10 focus:border-[#E50914] rounded-lg px-4 py-2.5 text-sm text-white outline-none transition"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-2 inline-flex items-center justify-center gap-2 bg-[#E50914] hover:bg-[#f40612] disabled:opacity-60 text-white font-bold py-3 rounded-lg transition shadow-lg shadow-[#E50914]/25 cursor-pointer"
          >
            {isSignup ? <UserPlus className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
            {submitting
              ? isSignup
                ? 'Creating Account...'
                : 'Signing In...'
              : isSignup
              ? 'Create Account'
              : 'Sign In'}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-neutral-400">
          <button
            type="button"
            onClick={closeAuthModal}
            className="hover:text-white transition cursor-pointer"
          >
            Continue as Guest
          </button>
          <Link
            to="/admin/login"
            onClick={closeAuthModal}
            className="hover:text-[#E50914] transition"
          >
            Admin Login →
          </Link>
        </div>
      </div>
    </div>
  );
}
