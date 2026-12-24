import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api, { TOKEN_STORAGE_KEY } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [loading, setLoading] = useState(true);
  const [authModal, setAuthModal] = useState({
    open: false,
    mode: 'login',
    reason: '',
    onSuccess: null,
  });

  const openAuthModal = useCallback((options = {}) => {
    const normalized =
      typeof options === 'string' ? { mode: options } : options || {};
    setAuthModal({
      open: true,
      mode: normalized.mode === 'signup' ? 'signup' : 'login',
      reason: normalized.reason || '',
      onSuccess: typeof normalized.onSuccess === 'function' ? normalized.onSuccess : null,
    });
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModal((prev) => ({
      ...prev,
      open: false,
      reason: '',
      onSuccess: null,
    }));
  }, []);

  const persistSession = useCallback((nextToken, nextUser) => {
    if (nextToken) {
      localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
      setToken(nextToken);
    }
    setUser(nextUser);
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      const savedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!savedToken) {
        if (active) setLoading(false);
        return;
      }

      try {
        const { data } = await api.get('/auth/me');
        if (active && data?.user) {
          setUser(data.user);
        }
      } catch {
        if (active) {
          clearSession();
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    verifySession();
    return () => {
      active = false;
    };
  }, [clearSession]);

  const registerUser = async ({ name, email, password }) => {
    const { data } = await api.post('/auth/register', { name, email, password });
    persistSession(data.token, data.user);
    return data.user;
  };

  const loginUser = async ({ email, password }) => {
    const { data } = await api.post('/auth/login', { email, password });
    persistSession(data.token, data.user);
    return data.user;
  };

  const loginAdmin = async ({ email, password }) => {
    const { data } = await api.post('/auth/admin/login', { email, password });
    persistSession(data.token, data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Clear local session regardless of network outcome
    } finally {
      clearSession();
    }
  };

  const toggleMyList = useCallback(async (movieId) => {
    if (!localStorage.getItem(TOKEN_STORAGE_KEY)) return null;
    const { data } = await api.post(`/movies/${movieId}/mylist`);
    setUser((prev) => (prev ? { ...prev, myList: data.myList || [] } : prev));
    return data;
  }, []);

  const toggleLikeMovie = useCallback(async (movieId) => {
    if (!localStorage.getItem(TOKEN_STORAGE_KEY)) return null;
    const { data } = await api.post(`/movies/${movieId}/like`);
    setUser((prev) => (prev ? { ...prev, likedMovies: data.likedMovies || [] } : prev));
    return data;
  }, []);

  const saveWatchProgress = useCallback(async (movieId, currentTime, duration) => {
    if (!localStorage.getItem(TOKEN_STORAGE_KEY)) return null;
    try {
      const { data } = await api.post(`/movies/${movieId}/progress`, {
        currentTime,
        duration,
      });
      setUser((prev) =>
        prev ? { ...prev, watchProgress: data.watchProgress || [] } : prev
      );
      return data;
    } catch {
      return null;
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(user && token),
        isAdmin: Boolean(user && user.role === 'admin'),
        myList: user?.myList || [],
        likedMovies: user?.likedMovies || [],
        watchProgress: user?.watchProgress || [],
        authModal,
        openAuthModal,
        closeAuthModal,
        registerUser,
        loginUser,
        loginAdmin,
        logout,
        toggleMyList,
        toggleLikeMovie,
        saveWatchProgress,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
