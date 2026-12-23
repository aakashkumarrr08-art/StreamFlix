import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Search,
  LayoutGrid,
  Bell,
  ChevronDown,
  LogOut,
  Shield,
  Bookmark,
  LogIn,
  UserPlus,
  X,
  Play,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../api/client';

const NAV_TABS = [
  { id: 'home', label: 'Home' },
  { id: 'series', label: 'TV Series' },
  { id: 'movies', label: 'Movies' },
  { id: 'mylist', label: 'My List' },
];

export default function Navbar({
  activeTab = 'home',
  onTabChange,
  searchQuery = '',
  onSearchChange,
  genres = [],
  selectedGenre = 'All',
  onSelectGenre,
  languages = [],
  selectedLanguage = 'All',
  onSelectLanguage,
  recentMovies = [],
  showSearch = false,
}) {
  const { user, isAuthenticated, isAdmin, myList, logout } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(Boolean(searchQuery));
  const [openMenu, setOpenMenu] = useState(null); // 'categories' | 'notifications' | 'profile' | null

  const navRightRef = useRef(null);
  const searchInputRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onClickOutside = (e) => {
      if (navRightRef.current && !navRightRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const handleTabClick = (tabId) => {
    if (onTabChange && location.pathname === '/') {
      onTabChange(tabId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      navigate(`/?tab=${tabId}`);
    }
  };

  const handleLogout = async () => {
    setOpenMenu(null);
    await logout();
    navigate('/');
  };

  const notificationCount = Math.min(9, recentMovies.length);

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 transition-all duration-300 ${
        scrolled
          ? 'bg-[#141414] border-b border-white/10 shadow-2xl'
          : 'bg-gradient-to-b from-black/90 via-black/50 to-transparent'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 sm:h-[70px] flex items-center justify-between gap-3">
        {/* Left: Brand Logo */}
        <Link to="/" onClick={() => onTabChange?.('home')} className="flex items-center gap-2 shrink-0 group">
          <span className="font-display text-3xl sm:text-4xl tracking-wider text-[#E50914] group-hover:text-[#f40612] transition select-none">
            STREAMFLIX
          </span>
        </Link>

        {/* Center: Rounded Translucent Pill Navigation */}
        <nav
          aria-label="Primary categories"
          className="hidden md:flex items-center gap-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 p-1 shadow-lg"
        >
          {NAV_TABS.map((tab) => {
            const isActive = location.pathname === '/' && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabClick(tab.id)}
                className={`px-4 py-1.5 rounded-full text-xs lg:text-sm font-medium transition-all cursor-pointer ${
                  isActive
                    ? 'bg-white text-[#141414] font-semibold shadow-sm'
                    : 'text-neutral-200 hover:text-white hover:bg-white/10'
                }`}
              >
                {tab.label}
                {tab.id === 'mylist' && isAuthenticated && myList.length > 0 && (
                  <span
                    className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full ${
                      isActive ? 'bg-[#E50914] text-white' : 'bg-white/20 text-white'
                    }`}
                  >
                    {myList.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Search, Categories Grid, Notifications Bell, Profile Dropdown */}
        <div ref={navRightRef} className="flex items-center gap-1.5 sm:gap-2.5 relative">
          {/* Expandable Search */}
          {showSearch && (
            <div className="relative flex items-center">
              {searchOpen ? (
                <div className="flex items-center bg-black/85 border border-white/30 focus-within:border-white rounded-full px-3 py-1.5 transition-all w-44 sm:w-64 shadow-lg">
                  <Search className="w-4 h-4 text-neutral-300 shrink-0 mr-2" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchChange?.(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        if (!searchQuery) setSearchOpen(false);
                      }
                    }}
                    placeholder="Titles, genres, audio..."
                    aria-label="Search movies"
                    autoFocus
                    className="bg-transparent text-xs sm:text-sm text-white placeholder-neutral-400 outline-none w-full"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (searchQuery) {
                        onSearchChange?.('');
                        searchInputRef.current?.focus();
                      } else {
                        setSearchOpen(false);
                      }
                    }}
                    aria-label="Clear or close search"
                    className="text-neutral-400 hover:text-white ml-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Search"
                  className="p-2 rounded-full text-neutral-200 hover:text-white hover:bg-white/15 transition cursor-pointer"
                >
                  <Search className="w-5 h-5" />
                </button>
              )}
            </div>
          )}

          {/* Grid / Categories Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((prev) => (prev === 'categories' ? null : 'categories'))}
              aria-label="Browse categories"
              title="Categories & Languages"
              className={`p-2 rounded-full transition cursor-pointer ${
                openMenu === 'categories' || selectedGenre !== 'All' || selectedLanguage !== 'All'
                  ? 'bg-white/20 text-white'
                  : 'text-neutral-200 hover:text-white hover:bg-white/15'
              }`}
            >
              <LayoutGrid className="w-5 h-5" />
            </button>

            {openMenu === 'categories' && (
              <div className="absolute right-0 mt-2.5 w-72 sm:w-80 bg-[#181818]/95 backdrop-blur-xl border border-white/15 rounded-xl p-4 shadow-2xl z-50 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                      Genres
                    </span>
                    {(selectedGenre !== 'All' || selectedLanguage !== 'All') && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectGenre?.('All');
                          onSelectLanguage?.('All');
                          setOpenMenu(null);
                        }}
                        className="text-[11px] text-[#E50914] hover:underline font-semibold cursor-pointer"
                      >
                        Reset all
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (location.pathname !== '/') navigate('/');
                        onSelectGenre?.('All');
                        setOpenMenu(null);
                      }}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                        selectedGenre === 'All'
                          ? 'bg-[#E50914] text-white'
                          : 'bg-white/10 hover:bg-white/20 text-neutral-200'
                      }`}
                    >
                      All
                    </button>
                    {genres.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => {
                          if (location.pathname !== '/') navigate('/');
                          onSelectGenre?.(g);
                          setOpenMenu(null);
                        }}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                          selectedGenre === g
                            ? 'bg-[#E50914] text-white'
                            : 'bg-white/10 hover:bg-white/20 text-neutral-200'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                {languages.length > 0 && (
                  <div className="border-t border-white/10 pt-3">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
                      Audio Languages
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectLanguage?.('All');
                          setOpenMenu(null);
                        }}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                          selectedLanguage === 'All'
                            ? 'bg-white text-black font-semibold'
                            : 'bg-white/10 hover:bg-white/20 text-neutral-200'
                        }`}
                      >
                        All
                      </button>
                      {languages.map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => {
                            if (location.pathname !== '/') navigate('/');
                            onSelectLanguage?.(lang);
                            setOpenMenu(null);
                          }}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                            selectedLanguage === lang
                              ? 'bg-white text-black font-semibold'
                              : 'bg-white/10 hover:bg-white/20 text-neutral-200'
                          }`}
                        >
                          {lang}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Notification Bell with Badge */}
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((prev) => (prev === 'notifications' ? null : 'notifications'))
              }
              aria-label="Notifications"
              className={`relative p-2 rounded-full transition cursor-pointer ${
                openMenu === 'notifications'
                  ? 'bg-white/20 text-white'
                  : 'text-neutral-200 hover:text-white hover:bg-white/15'
              }`}
            >
              <Bell className="w-5 h-5" />
              {notificationCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#E50914] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#141414]">
                  {notificationCount}
                </span>
              )}
            </button>

            {openMenu === 'notifications' && (
              <div className="absolute right-0 mt-2.5 w-80 bg-[#181818]/95 backdrop-blur-xl border border-white/15 rounded-xl overflow-hidden shadow-2xl z-50">
                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-300">
                    New Arrivals
                  </span>
                  <span className="text-[11px] text-[#E50914] font-semibold">
                    {notificationCount} updates
                  </span>
                </div>
                {recentMovies.length === 0 ? (
                  <p className="p-4 text-xs text-neutral-400 text-center">
                    No new movie alerts right now.
                  </p>
                ) : (
                  <div className="divide-y divide-white/10 max-h-72 overflow-y-auto">
                    {recentMovies.slice(0, 4).map((m) => (
                      <button
                        key={m._id}
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          navigate(`/watch/${m._id}`);
                        }}
                        className="w-full p-3 flex items-center gap-3 hover:bg-white/5 transition text-left cursor-pointer"
                      >
                        <img
                          src={resolveMediaUrl(m.posterPath)}
                          alt={m.title}
                          className="w-16 h-10 object-cover rounded shrink-0 bg-neutral-900"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white truncate">{m.title}</p>
                          <p className="text-[11px] text-neutral-400 mt-0.5">
                            Recently added • {m.releaseYear}
                          </p>
                        </div>
                        <Play className="w-4 h-4 text-[#E50914] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* User Profile Avatar Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((prev) => (prev === 'profile' ? null : 'profile'))}
              aria-label="Account menu"
              className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full hover:bg-white/10 transition cursor-pointer"
            >
              <div className="w-8 h-8 rounded-md bg-gradient-to-br from-[#E50914] to-[#8a050b] border border-white/20 flex items-center justify-center text-xs font-extrabold uppercase text-white shadow">
                {isAuthenticated ? user?.name?.[0] || 'U' : 'G'}
              </div>
              <ChevronDown
                className={`w-4 h-4 text-neutral-300 transition-transform duration-200 ${
                  openMenu === 'profile' ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openMenu === 'profile' && (
              <div className="absolute right-0 mt-2.5 w-60 bg-[#181818]/95 backdrop-blur-xl border border-white/15 rounded-xl overflow-hidden shadow-2xl z-50">
                {isAuthenticated ? (
                  <>
                    <div className="px-4 py-3 border-b border-white/10 bg-white/[0.03]">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-white truncate">{user?.name}</p>
                        {isAdmin && (
                          <span className="text-[10px] font-bold uppercase bg-[#E50914] text-white px-1.5 py-0.5 rounded">
                            Admin
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-neutral-400 truncate mt-0.5">{user?.email}</p>
                    </div>

                    <div className="py-1.5 text-sm">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          handleTabClick('mylist');
                        }}
                        className="w-full px-4 py-2 text-left text-neutral-200 hover:bg-white/10 flex items-center justify-between cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Bookmark className="w-4 h-4 text-neutral-400" />
                          My List
                        </span>
                        <span className="text-xs text-neutral-400">{myList.length}</span>
                      </button>

                      {isAdmin && (
                        <Link
                          to="/admin/dashboard"
                          onClick={() => setOpenMenu(null)}
                          className="w-full px-4 py-2 text-neutral-200 hover:bg-white/10 flex items-center gap-2.5"
                        >
                          <Shield className="w-4 h-4 text-[#E50914]" />
                          Admin Dashboard
                        </Link>
                      )}
                    </div>

                    <div className="border-t border-white/10 py-1.5">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full px-4 py-2 text-left text-sm text-red-300 hover:bg-[#E50914]/15 flex items-center gap-2.5 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        Sign Out of StreamFlix
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="py-2 text-sm">
                    <div className="px-4 py-2 border-b border-white/10 mb-1">
                      <p className="text-xs font-semibold text-neutral-400">Browsing as Guest</p>
                    </div>
                    <Link
                      to="/login"
                      onClick={() => setOpenMenu(null)}
                      className="px-4 py-2 text-neutral-200 hover:bg-white/10 flex items-center gap-2.5"
                    >
                      <LogIn className="w-4 h-4 text-[#E50914]" />
                      Sign In
                    </Link>
                    <Link
                      to="/signup"
                      onClick={() => setOpenMenu(null)}
                      className="px-4 py-2 text-neutral-200 hover:bg-white/10 flex items-center gap-2.5"
                    >
                      <UserPlus className="w-4 h-4 text-neutral-300" />
                      Create Account
                    </Link>
                    <div className="border-t border-white/10 mt-1 pt-1">
                      <Link
                        to="/admin/login"
                        onClick={() => setOpenMenu(null)}
                        className="px-4 py-2 text-xs text-neutral-400 hover:text-white hover:bg-white/10 flex items-center gap-2.5"
                      >
                        <Shield className="w-3.5 h-3.5 text-[#E50914]" />
                        Admin Portal
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Mobile Pill Nav */}
      {location.pathname === '/' && (
        <div className="md:hidden px-4 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabClick(tab.id)}
                className={`shrink-0 px-3.5 py-1 rounded-full text-xs font-medium border transition ${
                  isActive
                    ? 'bg-white text-black border-white font-semibold'
                    : 'bg-black/40 text-neutral-200 border-white/20'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
