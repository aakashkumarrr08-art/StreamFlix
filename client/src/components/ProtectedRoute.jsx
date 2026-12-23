import { Navigate, useLocation, Link } from 'react-router-dom';
import { ShieldAlert, Home } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function FullScreenLoader() {
  return (
    <div className="min-h-screen bg-[#141414] flex flex-col items-center justify-center gap-4">
      <div className="w-12 h-12 rounded-full border-4 border-white/15 border-t-[#E50914] animate-spin" />
      <p className="text-sm text-neutral-400 tracking-wide">Loading StreamFlix...</p>
    </div>
  );
}

export function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullScreenLoader />;

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

export function AdminRoute({ children }) {
  const { isAuthenticated, isAdmin, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullScreenLoader />;

  if (!isAuthenticated) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#141414] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-[#1b1b1b] border border-[#E50914]/40 rounded-xl p-8 text-center shadow-2xl">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-[#E50914]/15 flex items-center justify-center text-[#E50914]">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">Access Restricted</h1>
          <p className="text-neutral-400 text-sm mb-6">
            Your current account does not have administrator privileges to access{' '}
            <code className="text-neutral-200 bg-black/50 px-1.5 py-0.5 rounded">/admin/dashboard</code>.
          </p>
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 bg-[#E50914] hover:bg-[#f40612] text-white font-semibold px-5 py-2.5 rounded-md transition"
          >
            <Home className="w-4 h-4" />
            Return to Home
          </Link>
        </div>
      </div>
    );
  }

  return children;
}
