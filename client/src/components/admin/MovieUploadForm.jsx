import { useState, useEffect, useRef } from 'react';
import {
  UploadCloud,
  ImagePlus,
  Film,
  Plus,
  CheckCircle2,
  AlertCircle,
  Star,
  Globe,
  Tags,
  ArrowLeft,
  ChevronRight,
  Check,
  RefreshCw,
  Loader2,
  AlertTriangle,
  Copy,
  Tv,
} from 'lucide-react';
import api from '../../api/client';
import SeriesUploadForm from './SeriesUploadForm';
import { uploadFileToR2 } from '../../utils/r2Upload';
import {
  prepareVideoForBrowserUpload,
  isFileTooLargeForWasm,
} from '../../utils/browserMediaFixer';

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

const INITIAL_UPLOAD_SLOT = {
  file: null,
  status: 'idle', // 'idle' | 'size_warning' | 'optimizing' | 'uploading' | 'done' | 'error'
  stage: '',
  percent: 0,
  loaded: 0,
  total: 0,
  publicUrl: '',
  converted: false,
  originalCodec: '',
  error: '',
  fromWasmError: false,
};

function formatBytes(bytes) {
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export default function MovieUploadForm({ onMovieUploaded, existingSeries = [] }) {
  const [contentMode, setContentMode] = useState('movie'); // 'movie' | 'series'

  // 3-step guided state: 1 = Select Language, 2 = Select Genre, 3 = Movie Details & Upload
  const [step, setStep] = useState(1);
  const [selectedLanguage, setSelectedLanguage] = useState('');
  const [extraLanguages, setExtraLanguages] = useState([]);
  const [customLanguage, setCustomLanguage] = useState('');

  const [selectedGenres, setSelectedGenres] = useState([]);
  const [customGenre, setCustomGenre] = useState('');

  // Step 3 form metadata & direct-to-R2 media uploads
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [releaseYear, setReleaseYear] = useState(new Date().getFullYear());
  const [duration, setDuration] = useState('');
  const [categoryType, setCategoryType] = useState('movie');
  const [maturityRating, setMaturityRating] = useState('U/A 16+');
  const [featured, setFeatured] = useState(false);

  const [posterPreview, setPosterPreview] = useState('');
  const [posterUpload, setPosterUpload] = useState({ ...INITIAL_UPLOAD_SLOT });
  const [videoUploads, setVideoUploads] = useState({
    '480p': { ...INITIAL_UPLOAD_SLOT },
    '720p': { ...INITIAL_UPLOAD_SLOT },
    '1080p': { ...INITIAL_UPLOAD_SLOT },
  });

  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [localConvertHintFile, setLocalConvertHintFile] = useState('');
  const [copiedCmd, setCopiedCmd] = useState(false);

  const posterInputRef = useRef(null);
  const video480Ref = useRef(null);
  const video720Ref = useRef(null);
  const video1080Ref = useRef(null);

  useEffect(() => {
    if (!posterUpload.file) {
      setPosterPreview('');
      return;
    }
    const url = URL.createObjectURL(posterUpload.file);
    setPosterPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [posterUpload.file]);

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

  // Direct-to-R2 Poster Upload upon file selection
  const startPosterUploadToR2 = async (file) => {
    if (!file) {
      setPosterUpload({ ...INITIAL_UPLOAD_SLOT });
      return;
    }

    setError('');
    setPosterUpload({
      file,
      status: 'uploading',
      percent: 0,
      loaded: 0,
      total: file.size || 0,
      publicUrl: '',
      error: '',
    });

    try {
      const { publicUrl } = await uploadFileToR2(file, {
        folder: 'posters',
        onProgress: ({ percent, loaded, total }) => {
          setPosterUpload((prev) => ({
            ...prev,
            percent,
            loaded,
            total,
          }));
        },
      });

      setPosterUpload((prev) => ({
        ...prev,
        status: 'done',
        percent: 100,
        publicUrl,
        error: '',
      }));
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        'Direct R2 upload failed for poster. Check R2 credentials & bucket CORS.';
      setPosterUpload((prev) => ({
        ...prev,
        status: 'error',
        error: msg,
      }));
    }
  };

  // Check audio & video codecs via ffmpeg.wasm (<= 1.5 GB) then upload directly to Cloudflare R2
  const startVideoUploadToR2 = async (
    quality,
    file,
    { skipWasm = false, allowIncompatibleVideo = false } = {}
  ) => {
    if (!file) {
      setVideoUploads((prev) => ({
        ...prev,
        [quality]: { ...INITIAL_UPLOAD_SLOT },
      }));
      return;
    }

    setError('');
    setLocalConvertHintFile('');

    if (!skipWasm && isFileTooLargeForWasm(file)) {
      setVideoUploads((prev) => ({
        ...prev,
        [quality]: {
          ...INITIAL_UPLOAD_SLOT,
          file,
          status: 'size_warning',
          total: file.size || 0,
        },
      }));
      return;
    }

    let fileToUpload = file;
    let converted = false;
    let originalCodec = '';

    if (!skipWasm) {
      setVideoUploads((prev) => ({
        ...prev,
        [quality]: {
          ...INITIAL_UPLOAD_SLOT,
          file,
          status: 'optimizing',
          stage: 'loading',
          percent: 0,
          total: file.size || 0,
        },
      }));

      try {
        const result = await prepareVideoForBrowserUpload(file, {
          allowIncompatibleVideo,
          onStatus: ({ stage, percent, originalCodec: codec }) => {
            setVideoUploads((prev) => ({
              ...prev,
              [quality]: {
                ...prev[quality],
                status: 'optimizing',
                stage,
                percent: percent ?? prev[quality].percent,
                originalCodec: codec || prev[quality].originalCodec,
              },
            }));
          },
        });
        fileToUpload = result.file;
        converted = result.converted;
        originalCodec = result.originalCodec;
      } catch (err) {
        if (err?.code === 'INCOMPATIBLE_VIDEO_CODEC') {
          setVideoUploads((prev) => ({
            ...prev,
            [quality]: {
              ...prev[quality],
              status: 'codec_warning',
              fromWasmError: false,
              error: err.message,
            },
          }));
          return;
        }
        setVideoUploads((prev) => ({
          ...prev,
          [quality]: {
            ...prev[quality],
            status: 'error',
            fromWasmError: true,
            error:
              err.message ||
              'In-browser audio optimization failed. You can upload as-is or convert locally.',
          },
        }));
        return;
      }
    }

    setVideoUploads((prev) => ({
      ...prev,
      [quality]: {
        ...INITIAL_UPLOAD_SLOT,
        file: fileToUpload,
        status: 'uploading',
        stage: 'uploading',
        percent: 0,
        loaded: 0,
        total: fileToUpload.size || 0,
        converted,
        originalCodec,
      },
    }));

    try {
      const { publicUrl } = await uploadFileToR2(fileToUpload, {
        folder: 'videos',
        onProgress: ({ percent, loaded, total }) => {
          setVideoUploads((prev) => ({
            ...prev,
            [quality]: {
              ...prev[quality],
              percent,
              loaded,
              total,
            },
          }));
        },
      });

      setVideoUploads((prev) => ({
        ...prev,
        [quality]: {
          ...prev[quality],
          status: 'done',
          percent: 100,
          publicUrl,
          error: '',
        },
      }));
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        `Direct R2 upload failed for ${quality}. Check R2 credentials & bucket CORS.`;
      setVideoUploads((prev) => ({
        ...prev,
        [quality]: {
          ...prev[quality],
          status: 'error',
          fromWasmError: false,
          error: msg,
        },
      }));
    }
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
    setPosterUpload({ ...INITIAL_UPLOAD_SLOT });
    setVideoUploads({
      '480p': { ...INITIAL_UPLOAD_SLOT },
      '720p': { ...INITIAL_UPLOAD_SLOT },
      '1080p': { ...INITIAL_UPLOAD_SLOT },
    });
    if (posterInputRef.current) posterInputRef.current.value = '';
    if (video480Ref.current) video480Ref.current.value = '';
    if (video720Ref.current) video720Ref.current.value = '';
    if (video1080Ref.current) video1080Ref.current.value = '';
  };

  const isAnyUploadInProgress =
    posterUpload.status === 'uploading' ||
    Object.values(videoUploads).some((slot) =>
      ['optimizing', 'uploading'].includes(slot.status)
    );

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
    if (isAnyUploadInProgress) {
      setError('Please wait for all direct Cloudflare R2 uploads to finish.');
      return;
    }
    if (!posterUpload.publicUrl) {
      setError('Please upload a poster/thumbnail image to Cloudflare R2.');
      return;
    }

    const uploadedQualities = {
      '480p': videoUploads['480p'].publicUrl || null,
      '720p': videoUploads['720p'].publicUrl || null,
      '1080p': videoUploads['1080p'].publicUrl || null,
    };

    if (!Object.values(uploadedQualities).some(Boolean)) {
      setError('Please upload at least one video quality file (480p, 720p, or 1080p) to R2.');
      return;
    }

    const finalLanguages = [
      selectedLanguage,
      ...extraLanguages.filter((l) => l !== selectedLanguage),
    ];

    setPublishing(true);
    try {
      const { data } = await api.post('/admin/movies', {
        title: title.trim(),
        description: description.trim(),
        genres: selectedGenres,
        languages: finalLanguages,
        releaseYear: Number(releaseYear),
        duration: duration.trim(),
        categoryType,
        maturityRating: maturityRating.trim() || 'U/A 16+',
        featured,
        posterUrl: posterUpload.publicUrl,
        videoQualities: uploadedQualities,
      });

      setSuccess(
        `"${data.movie.title}" uploaded via Cloudflare R2 and published to ${selectedLanguage} → ${selectedGenres[0]}!`
      );
      resetForm();
      onMovieUploaded?.(data.movie);
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to save movie record. Please try again.'
      );
    } finally {
      setPublishing(false);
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
      {/* Header + Movie | TV Series Toggle + Stepper */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-3">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <UploadCloud className="w-5 h-5 text-[#E50914]" />
              {contentMode === 'series'
                ? 'Upload New TV Series (Direct to Cloudflare R2)'
                : 'Upload New Movie (Direct to Cloudflare R2)'}
            </h2>
            <p className="text-xs text-neutral-400 mt-1">
              {contentMode === 'series'
                ? 'Publish multi-season TV series and upload episode videos directly to Cloudflare R2.'
                : 'Follow the 3-step guided flow. Media files upload directly to Cloudflare R2 via presigned URLs.'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Content type upload mode"
            className="inline-flex items-center gap-1 rounded-lg bg-[#111111] border border-white/10 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={contentMode === 'movie'}
              onClick={() => setContentMode('movie')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                contentMode === 'movie'
                  ? 'bg-[#E50914] text-white shadow'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              Movie
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={contentMode === 'series'}
              onClick={() => setContentMode('series')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                contentMode === 'series'
                  ? 'bg-[#E50914] text-white shadow'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              TV Series
            </button>
          </div>
        </div>

        {/* Stepper Pills (Movies only) */}
        {contentMode === 'movie' && (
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
        )}
      </div>

      {contentMode === 'series' ? (
        <SeriesUploadForm
          onSeriesUploaded={onMovieUploaded}
          existingSeries={existingSeries}
        />
      ) : (
        <>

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
            {[...new Set([...PRESET_LANGUAGES, ...(selectedLanguage ? [selectedLanguage] : [])])].map(
              (lang) => {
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
              }
            )}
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
            {[...new Set([...PRESET_GENRES, ...(primaryGenre ? [primaryGenre] : [])])].map(
              (genre) => {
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
              }
            )}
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

      {/* STEP 3: Movie Details & Direct-to-R2 Uploads */}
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
                    Genres{' '}
                    <span className="font-normal text-neutral-500">
                      (Add extra genres if applicable)
                    </span>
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
                    Audio Languages{' '}
                    <span className="font-normal text-neutral-500">
                      (Primary: {selectedLanguage})
                    </span>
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

            {/* Poster Upload Column (Direct to Cloudflare R2) */}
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
                    <p className="text-xs text-neutral-500">Uploads directly to Cloudflare R2</p>
                  </div>
                )}
              </div>
              <input
                ref={posterInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => startPosterUploadToR2(e.target.files?.[0] || null)}
                className="hidden"
              />

              {posterUpload.file && (
                <div className="mt-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-300 truncate">{posterUpload.file.name}</span>
                    {posterUpload.status === 'done' && (
                      <span className="text-emerald-400 font-semibold shrink-0">R2 Ready ✓</span>
                    )}
                    {posterUpload.status === 'uploading' && (
                      <span className="text-[#E50914] font-semibold shrink-0">
                        {posterUpload.percent}%
                      </span>
                    )}
                  </div>

                  {posterUpload.status === 'uploading' && (
                    <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#E50914] transition-all"
                        style={{ width: `${posterUpload.percent}%` }}
                      />
                    </div>
                  )}

                  {posterUpload.status === 'error' && (
                    <div className="text-red-300 bg-[#E50914]/15 border border-[#E50914]/40 rounded p-2 space-y-1">
                      <p>{posterUpload.error}</p>
                      <button
                        type="button"
                        onClick={() => startPosterUploadToR2(posterUpload.file)}
                        className="underline text-white font-semibold cursor-pointer"
                      >
                        Retry Upload
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Multi-Quality Direct-to-R2 Video Upload Slots */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-2">
              Video Quality Streams (Direct R2 PUT) *{' '}
              <span className="text-neutral-500 font-normal">
                (Selecting a video immediately uploads to Cloudflare R2)
              </span>
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {['480p', '720p', '1080p'].map((quality) => {
                const slot = videoUploads[quality];
                return (
                  <div
                    key={quality}
                    className={`rounded-xl border p-4 transition space-y-2.5 ${
                      slot.status === 'done'
                        ? 'bg-emerald-500/10 border-emerald-500/40'
                        : slot.status === 'error'
                        ? 'bg-[#E50914]/10 border-[#E50914]/60'
                        : slot.file
                        ? 'bg-[#E50914]/10 border-[#E50914]/40'
                        : 'bg-[#121212] border-white/15 hover:border-white/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-white">
                        <Film className="w-4 h-4 text-[#E50914]" />
                        {quality} Quality
                      </span>
                      {slot.file && (
                        <button
                          type="button"
                          onClick={() => {
                            startVideoUploadToR2(quality, null);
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
                      onChange={(e) => startVideoUploadToR2(quality, e.target.files?.[0] || null)}
                      className="hidden"
                    />

                    {slot.file ? (
                      <div className="text-xs space-y-2">
                        <p className="text-neutral-100 font-medium truncate">{slot.file.name}</p>
                        <div className="flex items-center justify-between text-neutral-400">
                          <span>{formatBytes(slot.file.size)}</span>
                          {slot.status === 'optimizing' && (
                            <span className="text-amber-300 font-bold inline-flex items-center gap-1">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              {slot.stage === 'loading'
                                ? 'Loading FFmpeg...'
                                : slot.stage === 'probing'
                                ? 'Checking video & audio...'
                                : `Optimizing audio for browsers... ${slot.percent}%`}
                            </span>
                          )}
                          {slot.status === 'uploading' && (
                            <span className="text-[#E50914] font-bold inline-flex items-center gap-1">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              Uploading to R2... {slot.percent}%
                            </span>
                          )}
                          {slot.status === 'done' && (
                            <span className="text-emerald-400 font-semibold">
                              {slot.converted ? 'AAC Fixed & R2 Ready ✓' : 'Uploaded to R2 ✓'}
                            </span>
                          )}
                          {(slot.status === 'size_warning' || slot.status === 'codec_warning') && (
                            <span className="text-amber-300 font-semibold inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              {slot.status === 'codec_warning' ? 'HEVC / 10-bit' : '> 1.5 GB'}
                            </span>
                          )}
                          {slot.status === 'error' && (
                            <span className="text-red-400 font-semibold">Failed</span>
                          )}
                        </div>

                        {(slot.status === 'optimizing' || slot.status === 'uploading') && (
                          <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-150 rounded-full ${
                                slot.status === 'optimizing' ? 'bg-amber-400' : 'bg-[#E50914]'
                              }`}
                              style={{
                                width: `${
                                  slot.status === 'optimizing' && slot.stage !== 'converting'
                                    ? 15
                                    : slot.percent
                                }%`,
                              }}
                            />
                          </div>
                        )}

                        {slot.status === 'codec_warning' && (
                          <div className="bg-amber-500/15 border border-amber-500/40 rounded-lg p-2.5 space-y-2 text-[11px] text-amber-100">
                            <p>{slot.error}</p>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const fname = slot.file.name;
                                  startVideoUploadToR2(quality, null);
                                  if (qualityRefs[quality].current) {
                                    qualityRefs[quality].current.value = '';
                                  }
                                  setLocalConvertHintFile(fname);
                                }}
                                className="bg-white/15 hover:bg-white/25 text-white font-semibold px-2.5 py-1 rounded cursor-pointer"
                              >
                                Cancel &amp; Fix Locally
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startVideoUploadToR2(quality, slot.file, {
                                    allowIncompatibleVideo: true,
                                  })
                                }
                                className="bg-[#E50914] hover:bg-[#f40612] text-white font-semibold px-2.5 py-1 rounded cursor-pointer"
                              >
                                Upload Anyway
                              </button>
                            </div>
                          </div>
                        )}

                        {slot.status === 'size_warning' && (
                          <div className="bg-amber-500/15 border border-amber-500/40 rounded-lg p-2.5 space-y-2 text-[11px] text-amber-100">
                            <p>
                              File exceeds ~1.5 GB. Browser audio optimization may exceed browser RAM.
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => startVideoUploadToR2(quality, slot.file, { skipWasm: true })}
                                className="bg-[#E50914] hover:bg-[#f40612] text-white font-semibold px-2.5 py-1 rounded cursor-pointer"
                              >
                                Upload As-Is
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const fname = slot.file.name;
                                  startVideoUploadToR2(quality, null);
                                  if (qualityRefs[quality].current) {
                                    qualityRefs[quality].current.value = '';
                                  }
                                  setLocalConvertHintFile(fname);
                                }}
                                className="bg-white/15 hover:bg-white/25 text-white font-semibold px-2.5 py-1 rounded cursor-pointer"
                              >
                                Convert Locally First
                              </button>
                            </div>
                          </div>
                        )}

                        {slot.status === 'error' && (
                          <div className="text-[11px] text-red-200 bg-black/40 rounded p-2 space-y-1.5">
                            <p className="break-words">{slot.error}</p>
                            <div className="flex flex-wrap gap-2.5">
                              <button
                                type="button"
                                onClick={() => startVideoUploadToR2(quality, slot.file)}
                                className="underline font-semibold text-white cursor-pointer"
                              >
                                Retry {quality}
                              </button>
                              {slot.fromWasmError && (
                                <button
                                  type="button"
                                  onClick={() => startVideoUploadToR2(quality, slot.file, { skipWasm: true })}
                                  className="underline font-semibold text-amber-300 cursor-pointer"
                                >
                                  Upload As-Is
                                </button>
                              )}
                            </div>
                          </div>
                        )}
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

            {localConvertHintFile && (
              <div className="mt-3 bg-amber-500/10 border border-amber-500/35 rounded-lg p-3.5 text-xs text-amber-100 space-y-2">
                <p className="font-semibold">
                  Convert <span className="text-white">{localConvertHintFile}</span> locally with{' '}
                  <code className="text-amber-200">~/Desktop/fix_movie.command</code> (or FFmpeg below) to convert HEVC/10-bit video to mobile-safe 8-bit H.264 + AAC:
                </p>
                <div className="flex items-center justify-between gap-2 bg-black/60 border border-white/15 rounded px-3 py-2 font-mono text-[11px] text-neutral-200 overflow-x-auto">
                  <span className="whitespace-nowrap">
                    {`ffmpeg -i "${localConvertHintFile}" -c:v libx264 -preset fast -crf 22 -pix_fmt yuv420p -profile:v high -level 4.1 -c:a aac -b:a 128k -movflags +faststart fixed.mp4`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        `ffmpeg -i "${localConvertHintFile}" -c:v libx264 -preset fast -crf 22 -pix_fmt yuv420p -profile:v high -level 4.1 -c:a aac -b:a 128k -movflags +faststart fixed.mp4`
                      );
                      setCopiedCmd(true);
                      setTimeout(() => setCopiedCmd(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 shrink-0 bg-white/15 hover:bg-white/25 px-2 py-1 rounded text-white font-sans cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedCmd ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={publishing || isAnyUploadInProgress}
              className="inline-flex items-center gap-2 bg-[#E50914] hover:bg-[#f40612] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold px-6 py-3 rounded-lg transition shadow-lg shadow-[#E50914]/25 cursor-pointer"
            >
              <UploadCloud className="w-5 h-5" />
              {isAnyUploadInProgress
                ? 'Optimizing / Uploading to R2...'
                : publishing
                ? 'Saving Movie to MongoDB...'
                : 'Publish Movie'}
            </button>
          </div>
        </form>
      )}
        </>
      )}
    </div>
  );
}
