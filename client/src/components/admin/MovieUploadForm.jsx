import { useState, useEffect, useRef } from 'react';
import {
  UploadCloud,
  ImagePlus,
  Film,
  Plus,
  X,
  CheckCircle2,
  AlertCircle,
  Star,
  Globe,
  Tags,
  ArrowLeft,
  ChevronRight,
  Check,
  RefreshCw,
} from 'lucide-react';
import api from '../../api/client';

const PRESET_LANGUAGES = [
  'Hindi',
  'English',
  'Tamil',
  'Telugu',
  'Punjabi',
  'Malayalam',
  'Kannada',
  'Bengali',
];

const PRESET_GENRES = [
  'Romance',
  'Action',
  'Thriller',
  'Drama',
  'Comedy',
  'Horror',
  'Sci-Fi',
  'Crime',
  'Adventure',
  'Animation',
  'Documentary',
];

function formatBytes(bytes) {
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export default function MovieUploadForm({ onMovieUploaded }) {
  // 3-step guided state: 1 = Select Language, 2 = Select Genre, 3 = Movie Details & Upload
  const [step, setStep] = useState(1);
  const [selectedLanguage, setSelectedLanguage] = useState('');
  const [extraLanguages, setExtraLanguages] = useState([]);
  const [customLanguage, setCustomLanguage] = useState('');

  const [selectedGenres, setSelectedGenres] = useState([]);
  const [customGenre, setCustomGenre] = useState('');

  // Step 3 form metadata & files
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [releaseYear, setReleaseYear] = useState(new Date().getFullYear());
  const [duration, setDuration] = useState('');
  const [categoryType, setCategoryType] = useState('movie');
  const [maturityRating, setMaturityRating] = useState('U/A 16+');
  const [featured, setFeatured] = useState(false);

  const [posterFile, setPosterFile] = useState(null);
  const [posterPreview, setPosterPreview] = useState('');
  const [videoFiles, setVideoFiles] = useState({
    '480p': null,
    '720p': null,
    '1080p': null,
  });

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, loaded: 0, total: 0 });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const posterInputRef = useRef(null);
  const video480Ref = useRef(null);
  const video720Ref = useRef(null);
  const video1080Ref = useRef(null);

  useEffect(() => {
    if (!posterFile) {
      setPosterPreview('');
      return;
    }
    const url = URL.createObjectURL(posterFile);
    setPosterPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [posterFile]);

  const handleSelectLanguage = (lang) => {
    setError('');
    setSuccess('');
    setSelectedLanguage(lang);
    setExtraLanguages([lang]);
    setStep(2);
  };

  const handleAddCustomLanguage = () => {
    const trimmed = customLanguage.trim();
    if (!trimmed) return;
    setCustomLanguage('');
    handleSelectLanguage(trimmed);
  };

  const handleSelectPrimaryGenre = (genre) => {
    setError('');
    setSelectedGenres([genre]);
    setStep(3);
  };

  const handleAddCustomGenreStep2 = () => {
    const trimmed = customGenre.trim();
    if (!trimmed) return;
    setCustomGenre('');
    handleSelectPrimaryGenre(trimmed);
  };

  const toggleSecondaryGenre = (genre) => {
    setSelectedGenres((prev) => {
      if (prev.includes(genre)) {
        // Keep at least one genre selected
        return prev.length > 1 ? prev.filter((g) => g !== genre) : prev;
      }
      return [...prev, genre];
    });
  };

  const toggleAdditionalLanguage = (lang) => {
    setExtraLanguages((prev) => {
      if (prev.includes(lang)) {
        return prev.length > 1 ? prev.filter((l) => l !== lang) : prev;
      }
      return [...prev, lang];
    });
  };

  const handleVideoChange = (quality, file) => {
    setVideoFiles((prev) => ({ ...prev, [quality]: file || null }));
  };

  const resetForm = () => {
    setStep(1);
    setSelectedLanguage('');
    setExtraLanguages([]);
    setCustomLanguage('');
    setSelectedGenres([]);
    setCustomGenre('');
    setTitle('');
    setDescription('');
    setReleaseYear(new Date().getFullYear());
    setDuration('');
    setCategoryType('movie');
    setMaturityRating('U/A 16+');
    setFeatured(false);
    setPosterFile(null);
    setVideoFiles({ '480p': null, '720p': null, '1080p': null });
    if (posterInputRef.current) posterInputRef.current.value = '';
    if (video480Ref.current) video480Ref.current.value = '';
    if (video720Ref.current) video720Ref.current.value = '';
    if (video1080Ref.current) video1080Ref.current.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!selectedLanguage) {
      setError('Please select a language first.');
      setStep(1);
      return;
    }
    if (selectedGenres.length === 0) {
      setError('Please select at least one genre.');
      setStep(2);
      return;
    }
    if (!title.trim() || !description.trim() || !duration.trim()) {
      setError('Title, description, and duration are required.');
      return;
    }
    if (!posterFile) {
      setError('Please select a poster/thumbnail image.');
      return;
    }
    if (!videoFiles['480p'] && !videoFiles['720p'] && !videoFiles['1080p']) {
      setError('Please upload at least one video quality file (480p, 720p, or 1080p).');
      return;
    }

    const finalLanguages = [
      selectedLanguage,
      ...extraLanguages.filter((l) => l !== selectedLanguage),
    ];

    const formData = new FormData();
    formData.append('title', title.trim());
    formData.append('description', description.trim());
    formData.append('genres', JSON.stringify(selectedGenres));
    formData.append('languages', JSON.stringify(finalLanguages));
    formData.append('releaseYear', String(releaseYear));
    formData.append('duration', duration.trim());
    formData.append('categoryType', categoryType);
    formData.append('maturityRating', maturityRating.trim() || 'U/A 16+');
    formData.append('featured', String(featured));
    formData.append('poster', posterFile);

    if (videoFiles['480p']) formData.append('video480p', videoFiles['480p']);
    if (videoFiles['720p']) formData.append('video720p', videoFiles['720p']);
    if (videoFiles['1080p']) formData.append('video1080p', videoFiles['1080p']);

    setUploading(true);
    setProgress({ percent: 0, loaded: 0, total: 0 });

    try {
      const { data } = await api.post('/admin/movies', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          const total = evt.total || 0;
          const loaded = evt.loaded || 0;
          const percent = total > 0 ? Math.min(100, Math.round((loaded * 100) / total)) : 0;
          setProgress({ percent, loaded, total });
        },
      });

      setSuccess(
        `"${data.movie.title}" published to ${selectedLanguage} → ${selectedGenres[0]}!`
      );
      resetForm();
      onMovieUploaded?.(data.movie);
    } catch (err) {
      setError(
        err.response?.data?.message || 'Upload failed. Please check your files and try again.'
      );
    } finally {
      setUploading(false);
    }
  };

  const qualityRefs = {
    '480p': video480Ref,
    '720p': video720Ref,
    '1080p': video1080Ref,
  };

  const primaryGenre = selectedGenres[0] || '';

  return (
    <div className="bg-[#1b1b1b] border border-white/10 rounded-xl p-6 shadow-xl space-y-6">
      {/* Header + 3-Step Indicator */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-[#E50914]" />
            Upload New Movie
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            Follow the 3-step guided flow to categorize and publish your movie to MongoDB.
          </p>
        </div>

        {/* Stepper Pills */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {[
            { num: 1, label: 'Language' },
            { num: 2, label: 'Genre' },
            { num: 3, label: 'Details & Upload' },
          ].map((item, idx) => {
            const isCompleted = step > item.num;
            const isActive = step === item.num;
            return (
              <div key={item.num} className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={item.num > step}
                  onClick={() => {
                    if (item.num < step) setStep(item.num);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-semibold transition ${
                    isActive
                      ? 'bg-[#E50914] text-white shadow'
                      : isCompleted
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 cursor-pointer hover:bg-emerald-500/30'
                      : 'bg-white/5 text-neutral-500 border border-white/10 cursor-not-allowed'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-black/30 flex items-center justify-center text-[10px]">
                    {isCompleted ? <Check className="w-3 h-3" /> : item.num}
                  </span>
                  {item.label}
                </button>
                {idx < 2 && <ChevronRight className="w-3.5 h-3.5 text-neutral-600" />}
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 bg-[#E50914]/15 border border-[#E50914]/50 text-red-200 px-4 py-3 rounded-lg text-sm">
          <AlertCircle className="w-4 h-4 text-[#E50914] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-start gap-2.5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 px-4 py-3 rounded-lg text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {/* STEP 1: Select Language */}
      {step === 1 && (
        <div className="space-y-5 py-2">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Globe className="w-5 h-5 text-[#E50914]" />
              Step 1 — Select Primary Language
            </h3>
            <p className="text-xs text-neutral-400 mt-1">
              Choose the primary language for this title to continue to genre selection.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[...new Set([...PRESET_LANGUAGES, ...(selectedLanguage ? [selectedLanguage] : [])])].map((lang) => {
              const active = selectedLanguage === lang;
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => handleSelectLanguage(lang)}
                  className={`group p-4 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-[#E50914] border-[#E50914] text-white shadow-lg shadow-[#E50914]/25'
                      : 'bg-[#121212] border-white/15 hover:border-[#E50914]/70 hover:bg-white/[0.04] text-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-base font-bold">{lang}</span>
                    <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:text-white group-hover:translate-x-0.5 transition" />
                  </div>
                  <p className="text-[11px] text-neutral-400 group-hover:text-neutral-200 mt-1">
                    Select {lang}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Custom Language Option */}
          <div className="pt-2 border-t border-white/10">
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2">
              Or Add Custom Language
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5 max-w-md">
              <input
                type="text"
                value={customLanguage}
                onChange={(e) => setCustomLanguage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomLanguage();
                  }
                }}
                placeholder="e.g., Marathi, Korean, Spanish..."
                className="flex-1 bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
              />
              <button
                type="button"
                onClick={handleAddCustomLanguage}
                className="inline-flex items-center justify-center gap-1.5 bg-white/10 hover:bg-[#E50914] text-white text-sm font-semibold px-4 py-2.5 rounded-lg transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Use Language
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Select Genre */}
      {step === 2 && (
        <div className="space-y-5 py-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold bg-white/10 border border-white/15 text-neutral-200 px-3 py-1 rounded-full mb-2">
                <Globe className="w-3.5 h-3.5 text-[#E50914]" />
                Selected: <span className="text-white font-bold">{selectedLanguage}</span>
              </div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Tags className="w-5 h-5 text-[#E50914]" />
                Step 2 — Select Primary Genre
              </h3>
              <p className="text-xs text-neutral-400 mt-1">
                Pick the genre category for this {selectedLanguage} title.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setStep(1)}
              className="self-start inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold px-3.5 py-2 rounded-lg transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Language
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {[...new Set([...PRESET_GENRES, ...(primaryGenre ? [primaryGenre] : [])])].map((genre) => {
              const active = selectedGenres.includes(genre);
              return (
                <button
                  key={genre}
                  type="button"
                  onClick={() => handleSelectPrimaryGenre(genre)}
                  className={`group p-4 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-[#E50914] border-[#E50914] text-white shadow-lg shadow-[#E50914]/25'
                      : 'bg-[#121212] border-white/15 hover:border-[#E50914]/70 hover:bg-white/[0.04] text-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm sm:text-base font-bold">{genre}</span>
                    <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:text-white group-hover:translate-x-0.5 transition" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Custom Genre Option */}
          <div className="pt-2 border-t border-white/10">
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2">
              Or Add Custom Genre
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5 max-w-md">
              <input
                type="text"
                value={customGenre}
                onChange={(e) => setCustomGenre(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomGenreStep2();
                  }
                }}
                placeholder="e.g., Mystery, Fantasy, Musical..."
                className="flex-1 bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
              />
              <button
                type="button"
                onClick={handleAddCustomGenreStep2}
                className="inline-flex items-center justify-center gap-1.5 bg-white/10 hover:bg-[#E50914] text-white text-sm font-semibold px-4 py-2.5 rounded-lg transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Use Genre
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Movie Details & Upload */}
      {step === 3 && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Category Badge Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-[#E50914]/10 border border-[#E50914]/35 rounded-xl px-4 py-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-300">
                Uploading to:
              </span>
              <span className="inline-flex items-center gap-1.5 bg-[#E50914] text-white text-xs sm:text-sm font-bold px-3 py-1 rounded-full shadow">
                {selectedLanguage} → {primaryGenre}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-300 hover:text-white bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg transition cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Genre
              </button>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Change Category
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Metadata Column */}
            <div className="lg:col-span-2 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                    Movie Title *
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Interstellar Horizons"
                    required
                    className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                    Release Year *
                  </label>
                  <input
                    type="number"
                    min={1888}
                    max={2100}
                    value={releaseYear}
                    onChange={(e) => setReleaseYear(e.target.value)}
                    required
                    className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                    Duration *
                  </label>
                  <input
                    type="text"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    placeholder="e.g., 2h 18m"
                    required
                    className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                    Category Type
                  </label>
                  <select
                    value={categoryType}
                    onChange={(e) => setCategoryType(e.target.value)}
                    className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none transition cursor-pointer"
                  >
                    <option value="movie">Movie</option>
                    <option value="series">TV Series</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                    Maturity Rating
                  </label>
                  <select
                    value={maturityRating}
                    onChange={(e) => setMaturityRating(e.target.value)}
                    className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none transition cursor-pointer"
                  >
                    <option value="U">U (Universal)</option>
                    <option value="U/A 13+">U/A 13+</option>
                    <option value="U/A 16+">U/A 16+</option>
                    <option value="A 18+">A 18+</option>
                  </select>
                </div>
              </div>

              {/* Optional Secondary Genres & Audio Languages */}
              <div className="space-y-3 bg-[#141414] border border-white/10 rounded-xl p-3.5">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-2">
                    Genres <span className="font-normal text-neutral-500">(Add extra genres if applicable)</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[...new Set([primaryGenre, ...PRESET_GENRES])].map((genre) => {
                      const active = selectedGenres.includes(genre);
                      return (
                        <button
                          key={genre}
                          type="button"
                          onClick={() => toggleSecondaryGenre(genre)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                            active
                              ? 'bg-[#E50914] text-white'
                              : 'bg-white/5 border border-white/10 text-neutral-300 hover:border-white/30'
                          }`}
                        >
                          {genre}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-2">
                    Audio Languages <span className="font-normal text-neutral-500">(Primary: {selectedLanguage})</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[...new Set([selectedLanguage, ...PRESET_LANGUAGES])].map((lang) => {
                      const active = extraLanguages.includes(lang);
                      return (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => toggleAdditionalLanguage(lang)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                            active
                              ? 'bg-white text-black font-semibold'
                              : 'bg-white/5 border border-white/10 text-neutral-300 hover:border-white/30'
                          }`}
                        >
                          {lang}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                  Synopsis / Description *
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Write a compelling synopsis for viewers..."
                  required
                  className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none transition resize-y"
                />
              </div>

              {/* Featured Hero Flag */}
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="w-4 h-4 accent-[#E50914] rounded cursor-pointer"
                />
                <span className="text-sm text-neutral-200 inline-flex items-center gap-1.5">
                  <Star className="w-4 h-4 text-amber-400" />
                  Feature this movie on the Home Hero Banner
                </span>
              </label>
            </div>

            {/* Poster Upload Column */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                Poster / Thumbnail Image *
              </label>
              <div
                onClick={() => posterInputRef.current?.click()}
                className="relative aspect-[2/3] max-h-80 w-full rounded-xl border-2 border-dashed border-white/20 hover:border-[#E50914] bg-[#121212] flex flex-col items-center justify-center overflow-hidden cursor-pointer transition group"
              >
                {posterPreview ? (
                  <>
                    <img
                      src={posterPreview}
                      alt="Poster preview"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center gap-2 text-white text-xs font-semibold">
                      <ImagePlus className="w-6 h-6 text-[#E50914]" />
                      Click to change poster
                    </div>
                  </>
                ) : (
                  <div className="p-6 text-center space-y-2">
                    <div className="w-12 h-12 rounded-full bg-white/5 mx-auto flex items-center justify-center text-[#E50914]">
                      <ImagePlus className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-medium text-neutral-200">Select Poster Artwork</p>
                    <p className="text-xs text-neutral-500">JPG, PNG, WebP, or AVIF</p>
                  </div>
                )}
              </div>
              <input
                ref={posterInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => setPosterFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              {posterFile && (
                <p className="text-xs text-neutral-400 mt-2 truncate">
                  Selected: <span className="text-neutral-200">{posterFile.name}</span>
                </p>
              )}
            </div>
          </div>

          {/* Multi-Quality Video Upload Slots */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-2">
              Video Quality Streams *{' '}
              <span className="text-neutral-500 font-normal">
                (Upload 480p, 720p, and/or 1080p MP4/WebM)
              </span>
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {['480p', '720p', '1080p'].map((quality) => {
                const file = videoFiles[quality];
                return (
                  <div
                    key={quality}
                    className={`rounded-xl border p-4 transition ${
                      file
                        ? 'bg-[#E50914]/10 border-[#E50914]/50'
                        : 'bg-[#121212] border-white/15 hover:border-white/30'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-white">
                        <Film className="w-4 h-4 text-[#E50914]" />
                        {quality} Quality
                      </span>
                      {file && (
                        <button
                          type="button"
                          onClick={() => {
                            handleVideoChange(quality, null);
                            if (qualityRefs[quality].current) {
                              qualityRefs[quality].current.value = '';
                            }
                          }}
                          className="text-xs text-neutral-400 hover:text-white cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <input
                      ref={qualityRefs[quality]}
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,video/x-matroska,.mp4,.webm,.mov,.mkv"
                      onChange={(e) => handleVideoChange(quality, e.target.files?.[0])}
                      className="hidden"
                    />

                    {file ? (
                      <div className="text-xs space-y-1">
                        <p className="text-neutral-100 font-medium truncate">{file.name}</p>
                        <p className="text-neutral-400">{formatBytes(file.size)}</p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => qualityRefs[quality].current?.click()}
                        className="w-full py-2.5 px-3 rounded-lg border border-dashed border-white/20 hover:border-[#E50914] text-xs text-neutral-300 hover:text-white transition cursor-pointer"
                      >
                        + Choose {quality} Video
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Upload Progress Bar */}
          {uploading && (
            <div className="bg-[#121212] border border-white/15 rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-white">
                  {progress.percent < 100
                    ? 'Uploading movie files to server...'
                    : 'Processing video audio & saving to MongoDB...'}
                </span>
                <span className="text-[#E50914]">{progress.percent}%</span>
              </div>
              <div className="w-full h-2.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E50914] transition-all duration-200 rounded-full"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              {progress.total > 0 && (
                <p className="text-[11px] text-neutral-400">
                  {formatBytes(progress.loaded)} of {formatBytes(progress.total)} uploaded
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={uploading}
              className="inline-flex items-center gap-2 bg-[#E50914] hover:bg-[#f40612] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold px-6 py-3 rounded-lg transition shadow-lg shadow-[#E50914]/25 cursor-pointer"
            >
              <UploadCloud className="w-5 h-5" />
              {uploading ? `Uploading (${progress.percent}%)...` : 'Publish Movie'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
