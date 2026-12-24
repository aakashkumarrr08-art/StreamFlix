import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api, { TOKEN_STORAGE_KEY } from '../api/client';

const AuthContext = createContext(null);
const GUEST_MYLIST_STORAGE_KEY = 'streamflix_guest_mylist';

function readGuestMyList() {
  try {
    const raw = localStorage.getItem(GUEST_MYLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [guestMyList, setGuestMyList] = useState(readGuestMyList);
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
    setAuthModal((prev) => ({
      ...prev,
      open: false,
      reason: '',
      onSuccess: null,
    }));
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
    // Immediately clear all user-specific client state (watchProgress, myList, likedMovies) and session token
    clearSession();
    try {
      await api.post('/auth/logout');
    } catch {
      // Session already cleared locally
    }
  };

  const toggleMyList = useCallback(async (movieId) => {
    const targetId = String(movieId || '');
    if (!targetId) return null;

    if (!localStorage.getItem(TOKEN_STORAGE_KEY)) {
      const current = readGuestMyList();
      const exists = current.includes(targetId);
      const nextList = exists
        ? current.filter((id) => id !== targetId)
        : [targetId, ...current];
      try {
        localStorage.setItem(GUEST_MYLIST_STORAGE_KEY, JSON.stringify(nextList));
      } catch {
        // Ignore storage quota errors
      }
      setGuestMyList(nextList);
      return { inMyList: !exists, myList: nextList };
    }

    const { data } = await api.post(`/movies/${targetId}/mylist`);
    setUser((prev) =>
      prev && localStorage.getItem(TOKEN_STORAGE_KEY)
        ? { ...prev, myList: data.myList || [] }
        : null
    );
    return data;
  }, []);

  const toggleLikeMovie = useCallback(async (movieId) => {
    if (!localStorage.getItem(TOKEN_STORAGE_KEY)) return null;
    const { data } = await api.post(`/movies/${movieId}/like`);
    setUser((prev) =>
      prev && localStorage.getItem(TOKEN_STORAGE_KEY)
        ? { ...prev, likedMovies: data.likedMovies || [] }
        : null
    );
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
        prev && localStorage.getItem(TOKEN_STORAGE_KEY)
          ? { ...prev, watchProgress: data.watchProgress || [] }
          : null
      );
      return data;
    } catch {
      return null;
    }
  }, []);

  const isAuthenticated = Boolean(user && token);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated,
        isAdmin: Boolean(isAuthenticated && user.role === 'admin'),
        myList: isAuthenticated ? user?.myList || [] : guestMyList,
        likedMovies: isAuthenticated ? user?.likedMovies || [] : [],
        watchProgress: isAuthenticated ? user?.watchProgress || [] : [],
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
