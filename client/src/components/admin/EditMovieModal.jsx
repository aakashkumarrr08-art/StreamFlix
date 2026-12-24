import { useState } from 'react';
import {
  X,
  Save,
  Plus,
  AlertCircle,
  Star,
  Film,
  ImagePlus,
  Loader2,
  AlertTriangle,
  Tv,
  UploadCloud,
  CheckCircle2,
} from 'lucide-react';
import api, { resolveMediaUrl } from '../../api/client';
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

const EMPTY_SLOT = {
  file: null,
  status: 'idle',
  stage: '',
  percent: 0,
  publicUrl: '',
  converted: false,
  error: '',
  fromWasmError: false,
};

export default function EditMovieModal({ movie, onClose, onSaved }) {
  const [title, setTitle] = useState(movie.title || '');
  const [description, setDescription] = useState(movie.description || '');
  const [genresText, setGenresText] = useState((movie.genres || []).join(', '));
  const [releaseYear, setReleaseYear] = useState(movie.releaseYear || new Date().getFullYear());
  const [duration, setDuration] = useState(movie.duration || '');
  const [categoryType, setCategoryType] = useState(movie.type || movie.categoryType || 'movie');
  const [maturityRating, setMaturityRating] = useState(movie.maturityRating || 'U/A 16+');
  const [languagesText, setLanguagesText] = useState(
    (movie.languages || ['Hindi', 'English', 'Tamil', 'Telugu']).join(', ')
  );
  const [featured, setFeatured] = useState(Boolean(movie.featured));

  const [seasonsState, setSeasonsState] = useState(() =>
    Array.isArray(movie.seasons) ? movie.seasons : []
  );
  const [episodeTitles, setEpisodeTitles] = useState(() => {
    const initial = {};
    (Array.isArray(movie.seasons) ? movie.seasons : []).forEach((s) => {
      (s.episodes || []).forEach((ep) => {
        initial[`${s.seasonNumber}-${ep.episodeNumber}`] = ep.title || '';
      });
    });
    return initial;
  });
  const [episodeTitleStatus, setEpisodeTitleStatus] = useState({});
  const [episodeThumbUploads, setEpisodeThumbUploads] = useState({});
  const [episodeUploads, setEpisodeUploads] = useState({});
  const [addEpisodeForms, setAddEpisodeForms] = useState({});

  const [posterUpload, setPosterUpload] = useState({ ...EMPTY_SLOT });
  const [videoUploads, setVideoUploads] = useState({
    '480p': { ...EMPTY_SLOT },
    '720p': { ...EMPTY_SLOT },
    '1080p': { ...EMPTY_SLOT },
  });
  const [removeQualities, setRemoveQualities] = useState([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isSeriesDoc =
    categoryType === 'series' || (movie.type || movie.categoryType) === 'series';

  const toggleRemoveQuality = (q) => {
    setRemoveQualities((prev) =>
      prev.includes(q) ? prev.filter((item) => item !== q) : [...prev, q]
    );
  };

  const handlePosterUpload = async (file) => {
    if (!file) return;
    setError('');
    setPosterUpload({ file, status: 'uploading', percent: 0, publicUrl: '', error: '' });
    try {
      const { publicUrl } = await uploadFileToR2(file, {
        folder: 'posters',
        onProgress: ({ percent }) =>
          setPosterUpload((prev) => ({ ...prev, percent })),
      });
      setPosterUpload({ file, status: 'done', percent: 100, publicUrl, error: '' });
    } catch (err) {
      setPosterUpload({
        file,
        status: 'error',
        percent: 0,
        publicUrl: '',
        error: err.response?.data?.message || err.message || 'Poster upload to R2 failed.',
      });
    }
  };

  const handleVideoUpload = async (
    quality,
    file,
    { skipWasm = false, allowIncompatibleVideo = false } = {}
  ) => {
    if (!file) {
      setVideoUploads((prev) => ({ ...prev, [quality]: { ...EMPTY_SLOT } }));
      return;
    }
    setError('');

    if (!skipWasm && isFileTooLargeForWasm(file)) {
      setVideoUploads((prev) => ({
        ...prev,
        [quality]: { ...EMPTY_SLOT, file, status: 'size_warning' },
      }));
      return;
    }

    let fileToUpload = file;
    let converted = false;

    if (!skipWasm) {
      setVideoUploads((prev) => ({
        ...prev,
        [quality]: { ...EMPTY_SLOT, file, status: 'optimizing', stage: 'loading', percent: 0 },
      }));

      try {
        const res = await prepareVideoForBrowserUpload(file, {
          allowIncompatibleVideo,
          onStatus: ({ stage, percent }) => {
            setVideoUploads((prev) => ({
              ...prev,
              [quality]: {
                ...prev[quality],
                status: 'optimizing',
                stage,
                percent: percent ?? prev[quality].percent,
              },
            }));
          },
        });
        fileToUpload = res.file;
        converted = res.converted;
      } catch (err) {
        if (err?.code === 'INCOMPATIBLE_VIDEO_CODEC') {
          setVideoUploads((prev) => ({
            ...prev,
            [quality]: {
              ...EMPTY_SLOT,
              file,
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
            ...EMPTY_SLOT,
            file,
            status: 'error',
            fromWasmError: true,
            error: err.message || 'In-browser audio optimization failed.',
          },
        }));
        return;
      }
    }

    setVideoUploads((prev) => ({
      ...prev,
      [quality]: {
        ...EMPTY_SLOT,
        file: fileToUpload,
        status: 'uploading',
        stage: 'uploading',
        percent: 0,
        converted,
      },
    }));

    try {
      const { publicUrl } = await uploadFileToR2(fileToUpload, {
        folder: 'videos',
        onProgress: ({ percent }) =>
          setVideoUploads((prev) => ({
            ...prev,
            [quality]: { ...prev[quality], percent },
          })),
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
      setVideoUploads((prev) => ({
        ...prev,
        [quality]: {
          ...prev[quality],
          status: 'error',
          percent: 0,
          publicUrl: '',
          fromWasmError: false,
          error:
            err.response?.data?.message ||
            err.message ||
            `${quality} upload to R2 failed.`,
        },
      }));
    }
  };

  const runVideoWasmToR2Upload = async (
    file,
    { skipWasm = false, allowIncompatibleVideo = false, setSlot, fallbackErrorMessage }
  ) => {
    if (!file) {
      setSlot({ ...EMPTY_SLOT });
      return null;
    }

    setError('');
    if (!skipWasm && isFileTooLargeForWasm(file)) {
      setSlot({ ...EMPTY_SLOT, file, status: 'size_warning' });
      return null;
    }

    let fileToUpload = file;
    let converted = false;

    if (!skipWasm) {
      setSlot({ ...EMPTY_SLOT, file, status: 'optimizing', stage: 'loading', percent: 0 });
      try {
        const res = await prepareVideoForBrowserUpload(file, {
          allowIncompatibleVideo,
          onStatus: ({ stage, percent }) =>
            setSlot((prev) => ({
              ...prev,
              status: 'optimizing',
              stage,
              percent: percent ?? prev?.percent ?? 0,
            })),
        });
        fileToUpload = res.file;
        converted = res.converted;
      } catch (err) {
        if (err?.code === 'INCOMPATIBLE_VIDEO_CODEC') {
          setSlot({
            ...EMPTY_SLOT,
            file,
            status: 'codec_warning',
            fromWasmError: false,
            error: err.message,
          });
          return null;
        }
        setSlot({
          ...EMPTY_SLOT,
          file,
          status: 'error',
          fromWasmError: true,
          error: err.message || 'In-browser audio optimization failed.',
        });
        return null;
      }
    }

    setSlot({
      ...EMPTY_SLOT,
      file: fileToUpload,
      status: 'uploading',
      stage: 'uploading',
      percent: 0,
      converted,
    });

    try {
      const { publicUrl } = await uploadFileToR2(fileToUpload, {
        folder: 'videos',
        onProgress: ({ percent }) =>
          setSlot((prev) => ({ ...prev, percent })),
      });
      return { publicUrl, converted, file: fileToUpload };
    } catch (err) {
      setSlot({
        ...EMPTY_SLOT,
        file,
        status: 'error',
        percent: 0,
        publicUrl: '',
        fromWasmError: false,
        error: err.response?.data?.message || err.message || fallbackErrorMessage,
      });
      return null;
    }
  };

  const handleEpisodeVideoReplace = async (
    seasonNumber,
    episodeNumber,
    file,
    { skipWasm = false, allowIncompatibleVideo = false } = {}
  ) => {
    const epKey = `${seasonNumber}-${episodeNumber}`;
    const setSlot = (updater) =>
      setEpisodeUploads((prev) => {
        const current = prev[epKey] || EMPTY_SLOT;
        return {
          ...prev,
          [epKey]: typeof updater === 'function' ? updater(current) : updater,
        };
      });

    const uploaded = await runVideoWasmToR2Upload(file, {
      skipWasm,
      allowIncompatibleVideo,
      setSlot,
      fallbackErrorMessage: `S${seasonNumber} E${episodeNumber} video replacement failed.`,
    });
    if (!uploaded) return;

    setSlot((prev) => ({
      ...prev,
      status: 'saving',
      percent: 100,
      publicUrl: uploaded.publicUrl,
      error: '',
    }));

    try {
      const { data } = await api.patch(
        `/admin/series/${movie._id}/seasons/${seasonNumber}/episodes/${episodeNumber}`,
        { videoUrl: uploaded.publicUrl }
      );

      if (Array.isArray(data?.series?.seasons)) {
        setSeasonsState(data.series.seasons);
      }

      setSlot((prev) => ({
        ...prev,
        status: 'done',
        percent: 100,
        publicUrl: uploaded.publicUrl,
        error: '',
      }));

      onSaved?.(data.movie || data.series);
    } catch (err) {
      setSlot({
        ...EMPTY_SLOT,
        file,
        status: 'error',
        percent: 0,
        publicUrl: '',
        fromWasmError: false,
        error:
          err.response?.data?.message ||
          err.message ||
          `S${seasonNumber} E${episodeNumber} video replacement failed.`,
      });
    }
  };

  const handleEpisodeTitleSave = async (seasonNumber, episodeNumber, currentTitle) => {
    const epKey = `${seasonNumber}-${episodeNumber}`;
    const trimmed = (episodeTitles[epKey] ?? currentTitle ?? '').trim();

    if (!trimmed) {
      setEpisodeTitleStatus((prev) => ({
        ...prev,
        [epKey]: { status: 'error', error: 'Episode title cannot be empty.' },
      }));
      return;
    }

    setError('');
    setEpisodeTitleStatus((prev) => ({
      ...prev,
      [epKey]: { status: 'saving', error: '' },
    }));

    try {
      const { data } = await api.patch(
        `/admin/series/${movie._id}/seasons/${seasonNumber}/episodes/${episodeNumber}`,
        { title: trimmed }
      );

      if (Array.isArray(data?.series?.seasons)) {
        setSeasonsState(data.series.seasons);
      }

      setEpisodeTitles((prev) => ({ ...prev, [epKey]: trimmed }));
      setEpisodeTitleStatus((prev) => ({
        ...prev,
        [epKey]: { status: 'done', error: '' },
      }));
      onSaved?.(data.movie || data.series);
    } catch (err) {
      setEpisodeTitleStatus((prev) => ({
        ...prev,
        [epKey]: {
          status: 'error',
          error:
            err.response?.data?.message ||
            err.message ||
            `Failed to update S${seasonNumber} E${episodeNumber} title.`,
        },
      }));
    }
  };

  const handleEpisodeThumbnailUpload = async (seasonNumber, episodeNumber, file) => {
    const epKey = `${seasonNumber}-${episodeNumber}`;
    if (!file) {
      setEpisodeThumbUploads((prev) => ({ ...prev, [epKey]: { ...EMPTY_SLOT } }));
      return;
    }

    setError('');
    setEpisodeThumbUploads((prev) => ({
      ...prev,
      [epKey]: {
        ...EMPTY_SLOT,
        file,
        status: 'uploading',
        percent: 0,
      },
    }));

    try {
      const { publicUrl } = await uploadFileToR2(file, {
        folder: 'posters',
        onProgress: ({ percent }) =>
          setEpisodeThumbUploads((prev) => ({
            ...prev,
            [epKey]: { ...prev[epKey], percent },
          })),
      });

      setEpisodeThumbUploads((prev) => ({
        ...prev,
        [epKey]: {
          ...prev[epKey],
          status: 'saving',
          percent: 100,
          publicUrl,
          error: '',
        },
      }));

      const { data } = await api.patch(
        `/admin/series/${movie._id}/seasons/${seasonNumber}/episodes/${episodeNumber}`,
        { thumbnailUrl: publicUrl }
      );

      if (Array.isArray(data?.series?.seasons)) {
        setSeasonsState(data.series.seasons);
      }

      setEpisodeThumbUploads((prev) => ({
        ...prev,
        [epKey]: {
          ...prev[epKey],
          status: 'done',
          percent: 100,
          publicUrl,
          error: '',
        },
      }));
      onSaved?.(data.movie || data.series);
    } catch (err) {
      setEpisodeThumbUploads((prev) => ({
        ...prev,
        [epKey]: {
          ...EMPTY_SLOT,
          file,
          status: 'error',
          percent: 0,
          error:
            err.response?.data?.message ||
            err.message ||
            `S${seasonNumber} E${episodeNumber} thumbnail upload failed.`,
        },
      }));
    }
  };

  const getNextEpisodeNumber = (season) => {
    const eps = season?.episodes || [];
    const maxEp = eps.reduce((max, ep) => Math.max(max, Number(ep.episodeNumber) || 0), 0);
    return maxEp + 1;
  };

  const openAddEpisodeForm = (seasonNumber, nextEpNumber) => {
    setAddEpisodeForms((prev) => ({
      ...prev,
      [seasonNumber]: {
        episodeNumber: String(nextEpNumber),
        title: '',
        duration: '',
        thumbUpload: { ...EMPTY_SLOT },
        videoUpload: { ...EMPTY_SLOT },
        submitting: false,
        error: '',
      },
    }));
  };

  const closeAddEpisodeForm = (seasonNumber) => {
    setAddEpisodeForms((prev) => {
      const next = { ...prev };
      delete next[seasonNumber];
      return next;
    });
  };

  const updateAddEpisodeDraft = (seasonNumber, updater) => {
    setAddEpisodeForms((prev) => {
      const current = prev[seasonNumber];
      if (!current) return prev;
      return {
        ...prev,
        [seasonNumber]:
          typeof updater === 'function' ? updater(current) : { ...current, ...updater },
      };
    });
  };

  const handleNewEpisodeThumbUpload = async (seasonNumber, file) => {
    if (!file) {
      updateAddEpisodeDraft(seasonNumber, { thumbUpload: { ...EMPTY_SLOT } });
      return;
    }

    updateAddEpisodeDraft(seasonNumber, {
      error: '',
      thumbUpload: { ...EMPTY_SLOT, file, status: 'uploading', percent: 0 },
    });

    try {
      const { publicUrl } = await uploadFileToR2(file, {
        folder: 'posters',
        onProgress: ({ percent }) =>
          updateAddEpisodeDraft(seasonNumber, (cur) => ({
            ...cur,
            thumbUpload: { ...cur.thumbUpload, percent },
          })),
      });

      updateAddEpisodeDraft(seasonNumber, (cur) => ({
        ...cur,
        thumbUpload: {
          ...cur.thumbUpload,
          status: 'done',
          percent: 100,
          publicUrl,
          error: '',
        },
      }));
    } catch (err) {
      updateAddEpisodeDraft(seasonNumber, (cur) => ({
        ...cur,
        thumbUpload: {
          ...EMPTY_SLOT,
          file,
          status: 'error',
          percent: 0,
          error: err.response?.data?.message || err.message || 'Thumbnail upload to R2 failed.',
        },
      }));
    }
  };

  const handleNewEpisodeVideoUpload = async (
    seasonNumber,
    file,
    { skipWasm = false, allowIncompatibleVideo = false } = {}
  ) => {
    const setSlot = (updater) =>
      updateAddEpisodeDraft(seasonNumber, (cur) => ({
        ...cur,
        error: '',
        videoUpload:
          typeof updater === 'function' ? updater(cur.videoUpload) : updater,
      }));

    const uploaded = await runVideoWasmToR2Upload(file, {
      skipWasm,
      allowIncompatibleVideo,
      setSlot,
      fallbackErrorMessage: 'Episode video upload to R2 failed.',
    });
    if (!uploaded) return;

    setSlot((prev) => ({
      ...prev,
      status: 'done',
      percent: 100,
      publicUrl: uploaded.publicUrl,
      error: '',
    }));
  };

  const handleAddEpisodeSubmit = async (seasonNumber) => {
    const draft = addEpisodeForms[seasonNumber];
    if (!draft || draft.submitting) return;

    const epNum = Number(draft.episodeNumber);
    if (!Number.isInteger(epNum) || epNum < 1) {
      updateAddEpisodeDraft(seasonNumber, {
        error: 'Episode number must be a positive whole number.',
      });
      return;
    }

    const cleanTitle = draft.title.trim();
    if (!cleanTitle) {
      updateAddEpisodeDraft(seasonNumber, { error: 'Episode title is required.' });
      return;
    }

    if (
      draft.thumbUpload.status === 'uploading' ||
      ['optimizing', 'uploading'].includes(draft.videoUpload.status)
    ) {
      updateAddEpisodeDraft(seasonNumber, {
        error: 'Please wait for the active Cloudflare R2 upload to finish.',
      });
      return;
    }

    if (!draft.videoUpload.publicUrl) {
      updateAddEpisodeDraft(seasonNumber, {
        error: 'Please upload an episode video to Cloudflare R2 before adding.',
      });
      return;
    }

    setError('');
    updateAddEpisodeDraft(seasonNumber, { submitting: true, error: '' });

    try {
      const payload = {
        episodeNumber: epNum,
        title: cleanTitle,
        duration: draft.duration.trim(),
        videoUrl: draft.videoUpload.publicUrl,
      };
      if (draft.thumbUpload.publicUrl) {
        payload.thumbnailUrl = draft.thumbUpload.publicUrl;
      }

      const { data } = await api.post(
        `/admin/series/${movie._id}/seasons/${seasonNumber}/episodes`,
        payload
      );

      if (Array.isArray(data?.series?.seasons)) {
        setSeasonsState(data.series.seasons);
      }
      if (data?.series?.duration) {
        setDuration(data.series.duration);
      }

      const savedEp = data?.episode;
      if (savedEp?.episodeNumber) {
        setEpisodeTitles((prev) => ({
          ...prev,
          [`${seasonNumber}-${savedEp.episodeNumber}`]: savedEp.title || cleanTitle,
        }));
      }

      closeAddEpisodeForm(seasonNumber);
      onSaved?.(data.movie || data.series);
    } catch (err) {
      updateAddEpisodeDraft(seasonNumber, {
        submitting: false,
        error:
          err.response?.data?.message ||
          err.message ||
          `Failed to add episode to Season ${seasonNumber}.`,
      });
    }
  };

  const renderVideoUploadFeedback = (
    slot,
    { onCancel, onRetry, onSkipWasm, onUploadAnyway, doneText }
  ) => (
    <>
      {(slot.status === 'optimizing' ||
        slot.status === 'uploading' ||
        slot.status === 'saving') && (
        <div className="space-y-1">
          <div
            className={`flex items-center justify-between text-[11px] ${
              slot.status === 'optimizing'
                ? 'text-amber-300'
                : slot.status === 'saving'
                ? 'text-emerald-300'
                : 'text-[#E50914]'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              {slot.status === 'optimizing'
                ? slot.stage === 'loading'
                  ? 'Loading FFmpeg...'
                  : slot.stage === 'probing'
                  ? 'Checking video & audio...'
                  : 'Optimizing audio...'
                : slot.status === 'saving'
                ? 'Saving episode to MongoDB...'
                : 'Uploading to Cloudflare R2...'}
            </span>
            <span>{slot.percent}%</span>
          </div>
          <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${
                slot.status === 'optimizing'
                  ? 'bg-amber-400'
                  : slot.status === 'saving'
                  ? 'bg-emerald-400'
                  : 'bg-[#E50914]'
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
        </div>
      )}

      {slot.status === 'codec_warning' && (
        <div className="bg-amber-500/15 border border-amber-500/40 rounded p-2 space-y-1.5 text-[11px] text-amber-100">
          <p>{slot.error}</p>
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={onCancel}
              className="bg-white/15 hover:bg-white/25 text-white px-2.5 py-1 rounded font-semibold cursor-pointer"
            >
              Cancel &amp; Fix Locally
            </button>
            <button
              type="button"
              onClick={onUploadAnyway}
              className="bg-[#E50914] text-white px-2.5 py-1 rounded font-semibold cursor-pointer"
            >
              Upload Anyway
            </button>
          </div>
        </div>
      )}

      {slot.status === 'size_warning' && (
        <div className="bg-amber-500/15 border border-amber-500/40 rounded p-2 space-y-1.5 text-[11px] text-amber-100">
          <p className="inline-flex items-center gap-1 font-semibold">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            File exceeds ~1.5 GB. Skip browser FFmpeg check?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onSkipWasm}
              className="bg-[#E50914] text-white px-2.5 py-1 rounded font-semibold cursor-pointer"
            >
              Upload As-Is
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="bg-white/15 text-white px-2.5 py-1 rounded cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {slot.status === 'done' && (
        <p className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {doneText}
        </p>
      )}

      {slot.status === 'error' && (
        <div className="text-[11px] text-red-300 space-y-1 break-words">
          <p>{slot.error}</p>
          <div className="flex gap-2">
            {slot.file && (
              <button
                type="button"
                onClick={onRetry}
                className="underline text-white font-semibold cursor-pointer"
              >
                Retry
              </button>
            )}
            {slot.fromWasmError && slot.file && (
              <button
                type="button"
                onClick={onSkipWasm}
                className="underline text-amber-300 font-semibold cursor-pointer"
              >
                Upload As-Is
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  const renderAddEpisodeForm = (seasonNumber) => {
    const draft = addEpisodeForms[seasonNumber];
    if (!draft) return null;

    const busy =
      draft.submitting ||
      draft.thumbUpload.status === 'uploading' ||
      ['optimizing', 'uploading'].includes(draft.videoUpload.status);

    return (
      <div className="bg-[#181818] border border-[#E50914]/40 rounded-lg p-3 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-[#E50914]" />
            New Episode — Season {seasonNumber}
          </span>
          <button
            type="button"
            onClick={() => closeAddEpisodeForm(seasonNumber)}
            disabled={draft.submitting}
            className="text-neutral-400 hover:text-white p-0.5 rounded transition cursor-pointer disabled:opacity-50"
            aria-label="Cancel add episode"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <div>
            <label className="block text-[10px] text-neutral-400 mb-1">Episode # *</label>
            <input
              type="number"
              min="1"
              value={draft.episodeNumber}
              onChange={(e) =>
                updateAddEpisodeDraft(seasonNumber, { episodeNumber: e.target.value, error: '' })
              }
              className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10px] text-neutral-400 mb-1">Episode Title *</label>
            <input
              type="text"
              value={draft.title}
              onChange={(e) =>
                updateAddEpisodeDraft(seasonNumber, { title: e.target.value, error: '' })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddEpisodeSubmit(seasonNumber);
                }
              }}
              placeholder={`Episode ${draft.episodeNumber || ''} title`}
              className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[10px] text-neutral-400 mb-1">Duration</label>
            <input
              type="text"
              value={draft.duration}
              onChange={(e) =>
                updateAddEpisodeDraft(seasonNumber, { duration: e.target.value })
              }
              placeholder="e.g. 84m"
              className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="bg-[#121212] border border-white/10 rounded-md p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-neutral-300">
                Thumbnail (Optional)
              </span>
              <label className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold cursor-pointer">
                <ImagePlus className="w-3 h-3" />
                <span>{draft.thumbUpload.publicUrl ? 'Change' : 'Upload'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const chosen = e.target.files?.[0] || null;
                    e.target.value = '';
                    if (chosen) handleNewEpisodeThumbUpload(seasonNumber, chosen);
                  }}
                  className="hidden"
                />
              </label>
            </div>

            {draft.thumbUpload.publicUrl && (
              <div className="w-24 aspect-video rounded overflow-hidden border border-white/10 bg-black">
                <img
                  src={resolveMediaUrl(draft.thumbUpload.publicUrl)}
                  alt="New episode thumbnail preview"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            {draft.thumbUpload.status === 'uploading' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-sky-300">
                  <span className="inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Uploading thumbnail...
                  </span>
                  <span>{draft.thumbUpload.percent}%</span>
                </div>
                <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all"
                    style={{ width: `${draft.thumbUpload.percent}%` }}
                  />
                </div>
              </div>
            )}

            {draft.thumbUpload.status === 'done' && (
              <p className="text-[11px] text-emerald-400 font-semibold">
                Thumbnail uploaded to R2 ✓
              </p>
            )}

            {draft.thumbUpload.status === 'error' && (
              <p className="text-[11px] text-red-300">{draft.thumbUpload.error}</p>
            )}
          </div>

          <div className="bg-[#121212] border border-white/10 rounded-md p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-neutral-300">
                Video File * (R2)
              </span>
              <label className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-[#E50914] text-white text-[11px] font-semibold cursor-pointer transition">
                <UploadCloud className="w-3 h-3" />
                <span>{draft.videoUpload.publicUrl ? 'Change Video' : 'Select Video'}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/x-matroska,.mp4,.webm,.mov,.mkv"
                  onChange={(e) => {
                    const chosen = e.target.files?.[0] || null;
                    e.target.value = '';
                    if (chosen) handleNewEpisodeVideoUpload(seasonNumber, chosen);
                  }}
                  className="hidden"
                />
              </label>
            </div>

            {renderVideoUploadFeedback(draft.videoUpload, {
              onCancel: () => handleNewEpisodeVideoUpload(seasonNumber, null),
              onRetry: () =>
                handleNewEpisodeVideoUpload(seasonNumber, draft.videoUpload.file),
              onSkipWasm: () =>
                handleNewEpisodeVideoUpload(seasonNumber, draft.videoUpload.file, {
                  skipWasm: true,
                }),
              onUploadAnyway: () =>
                handleNewEpisodeVideoUpload(seasonNumber, draft.videoUpload.file, {
                  allowIncompatibleVideo: true,
                }),
              doneText: draft.videoUpload.converted
                ? 'AAC Fixed & Uploaded to R2 ✓'
                : 'Video Ready on R2 ✓',
            })}
          </div>
        </div>

        {draft.error && (
          <div className="bg-red-500/15 border border-red-500/40 text-red-200 px-2.5 py-1.5 rounded text-[11px] flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-400" />
            <span>{draft.error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => closeAddEpisodeForm(seasonNumber)}
            disabled={draft.submitting}
            className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAddEpisodeSubmit(seasonNumber)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#E50914] hover:bg-[#f40612] disabled:opacity-60 text-[11px] font-bold text-white transition cursor-pointer disabled:cursor-not-allowed"
          >
            {draft.submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>{draft.submitting ? 'Adding Episode...' : 'Add Episode'}</span>
          </button>
        </div>
      </div>
    );
  };

  const isUploading =
    posterUpload.status === 'uploading' ||
    Object.values(videoUploads).some((v) => ['optimizing', 'uploading'].includes(v.status)) ||
    Object.values(episodeUploads).some((v) =>
      ['optimizing', 'uploading', 'saving'].includes(v?.status)
    ) ||
    Object.values(episodeThumbUploads).some((v) =>
      ['uploading', 'saving'].includes(v?.status)
    ) ||
    Object.values(episodeTitleStatus).some((v) => v?.status === 'saving') ||
    Object.values(addEpisodeForms).some(
      (f) =>
        f &&
        (f.submitting ||
          f.thumbUpload?.status === 'uploading' ||
          ['optimizing', 'uploading'].includes(f.videoUpload?.status))
    );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const genres = genresText
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);

    if (!title.trim() || !description.trim() || !duration.trim() || genres.length === 0) {
      setError('Title, description, duration, and at least one genre are required.');
      return;
    }

    if (isUploading) {
      setError('Please wait for active Cloudflare R2 uploads to finish.');
      return;
    }

    const payload = {
      title: title.trim(),
      description: description.trim(),
      genres,
      releaseYear: Number(releaseYear),
      duration: duration.trim(),
      categoryType,
      maturityRating: maturityRating.trim() || 'U/A 16+',
      languages: languagesText,
      featured,
    };

    if (posterUpload.publicUrl) {
      payload.posterUrl = posterUpload.publicUrl;
    }

    if (!isSeriesDoc) {
      payload.removeQualities = removeQualities;
      const videoQualities = {};
      for (const q of ['480p', '720p', '1080p']) {
        if (videoUploads[q].publicUrl) {
          videoQualities[q] = videoUploads[q].publicUrl;
        }
      }
      if (Object.keys(videoQualities).length > 0) {
        payload.videoQualities = videoQualities;
      }
    }

    setSaving(true);
    try {
      const endpoint = isSeriesDoc ? `/admin/series/${movie._id}` : `/admin/movies/${movie._id}`;
      const { data } = await api.put(endpoint, payload);
      onSaved?.(data.movie);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update movie.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#181818] border border-white/15 rounded-xl p-6 shadow-2xl my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-5">
          <h3 className="text-xl font-bold text-white">
            {isSeriesDoc ? 'Edit TV Series Details' : 'Edit Movie Details'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-[#E50914] text-white flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2 bg-[#E50914]/15 border border-[#E50914]/50 text-red-200 px-3.5 py-2.5 rounded-lg text-sm mb-4">
            <AlertCircle className="w-4 h-4 text-[#E50914] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1">
                Release Year
              </label>
              <input
                type="number"
                min={1888}
                max={2100}
                value={releaseYear}
                onChange={(e) => setReleaseYear(e.target.value)}
                required
                className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1">
                Duration
              </label>
              <input
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                required
                className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1">
                Genres (comma-separated)
              </label>
              <input
                type="text"
                value={genresText}
                onChange={(e) => setGenresText(e.target.value)}
                placeholder="Romance, Action, Thriller"
                required
                className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none mb-2"
              />
              <div className="flex flex-wrap gap-1.5">
                {PRESET_GENRES.map((g) => {
                  const list = genresText.split(',').map((x) => x.trim()).filter(Boolean);
                  const active = list.some((x) => x.toLowerCase() === g.toLowerCase());
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? list.filter((x) => x.toLowerCase() !== g.toLowerCase())
                          : [...list, g];
                        setGenresText(next.join(', '));
                      }}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[#E50914] text-white'
                          : 'bg-white/5 border border-white/10 text-neutral-300 hover:border-white/30'
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1">
                Category Type
              </label>
              <select
                value={categoryType}
                onChange={(e) => setCategoryType(e.target.value)}
                className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none"
              >
                <option value="movie">Movie</option>
                <option value="series">TV Series</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1">
                Maturity Rating
              </label>
              <select
                value={maturityRating}
                onChange={(e) => setMaturityRating(e.target.value)}
                className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none"
              >
                <option value="U">U (Universal)</option>
                <option value="U/A 13+">U/A 13+</option>
                <option value="U/A 16+">U/A 16+</option>
                <option value="A 18+">A 18+</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1">
                Languages (comma-separated)
              </label>
              <input
                type="text"
                value={languagesText}
                onChange={(e) => setLanguagesText(e.target.value)}
                placeholder="Hindi, English, Tamil, Telugu"
                className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none mb-2"
              />
              <div className="flex flex-wrap gap-1.5">
                {PRESET_LANGUAGES.map((l) => {
                  const list = languagesText.split(',').map((x) => x.trim()).filter(Boolean);
                  const active = list.some((x) => x.toLowerCase() === l.toLowerCase());
                  return (
                    <button
                      key={l}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? list.filter((x) => x.toLowerCase() !== l.toLowerCase())
                          : [...list, l];
                        setLanguagesText(next.join(', '));
                      }}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-white text-black font-semibold'
                          : 'bg-white/5 border border-white/10 text-neutral-300 hover:border-white/30'
                      }`}
                    >
                      {l}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1">
                Description
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-neutral-200">
            <input
              type="checkbox"
              checked={featured}
              onChange={(e) => setFeatured(e.target.checked)}
              className="w-4 h-4 accent-[#E50914]"
            />
            <Star className="w-4 h-4 text-amber-400" />
            Featured on Home Hero Banner
          </label>

          {/* Optional Poster Replacement via R2 */}
          <div className="border-t border-white/10 pt-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-2">
              Replace Poster (Direct to R2)
            </label>
            <div className="flex items-center gap-4">
              <img
                src={resolveMediaUrl(movie.posterPath)}
                alt={movie.title}
                className="w-14 h-20 object-cover rounded border border-white/15"
              />
              <div className="space-y-1.5 flex-1">
                <label className="inline-flex items-center gap-2 bg-[#121212] hover:bg-white/10 border border-white/15 px-3.5 py-2 rounded-lg text-xs text-neutral-200 cursor-pointer transition">
                  <ImagePlus className="w-4 h-4 text-[#E50914]" />
                  {posterUpload.file ? posterUpload.file.name : 'Choose new poster image'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handlePosterUpload(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                {posterUpload.status === 'uploading' && (
                  <p className="text-[11px] text-[#E50914]">
                    Uploading poster to R2 ({posterUpload.percent}%)...
                  </p>
                )}
                {posterUpload.status === 'done' && (
                  <p className="text-[11px] text-emerald-400">Poster uploaded to R2 ✓</p>
                )}
                {posterUpload.status === 'error' && (
                  <p className="text-[11px] text-red-300">{posterUpload.error}</p>
                )}
              </div>
            </div>
          </div>

          {/* Movie-Only Resolution Manager OR TV Series Manage Episodes Section */}
          {isSeriesDoc ? (
            <div className="border-t border-white/10 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-neutral-300 flex items-center gap-1.5">
                  <Tv className="w-4 h-4 text-[#E50914]" />
                  Manage Episodes (Direct to R2)
                </label>
                <span className="text-[11px] text-neutral-400">
                  Edit, upload, or add episodes directly to Cloudflare R2
                </span>
              </div>

              {seasonsState.length === 0 ? (
                <div className="bg-[#121212] border border-white/10 rounded-lg p-3 space-y-2.5">
                  <p className="text-xs text-neutral-400">
                    No seasons found on this TV Series yet.
                  </p>
                  {addEpisodeForms[1] ? (
                    renderAddEpisodeForm(1)
                  ) : (
                    <button
                      type="button"
                      onClick={() => openAddEpisodeForm(1, 1)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-dashed border-white/25 hover:border-[#E50914] bg-[#181818] text-xs font-semibold text-white transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#E50914]" />
                      <span>Add Episode (Season 1)</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
                  {seasonsState.map((season) => (
                    <div
                      key={season.seasonNumber}
                      className="bg-[#121212] border border-white/10 rounded-lg p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <span className="text-xs font-bold text-white">
                          {season.title || `Season ${season.seasonNumber}`}
                        </span>
                        <span className="text-[11px] text-neutral-400">
                          {(season.episodes || []).length} Episode
                          {(season.episodes || []).length === 1 ? '' : 's'}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {(season.episodes || []).map((ep) => {
                          const epKey = `${season.seasonNumber}-${ep.episodeNumber}`;
                          const epSlot = episodeUploads[epKey] || EMPTY_SLOT;
                          const epThumbSlot = episodeThumbUploads[epKey] || EMPTY_SLOT;
                          const epTitleSlot = episodeTitleStatus[epKey] || { status: 'idle', error: '' };
                          const titleDraft = episodeTitles[epKey] ?? ep.title ?? '';
                          const isTitleDirty =
                            titleDraft.trim().length > 0 &&
                            titleDraft.trim() !== (ep.title || '').trim();
                          const previewThumbSrc = resolveMediaUrl(
                            ep.thumbnailUrl || movie.backdropUrl || movie.posterPath
                          );
                          const hasVideo = Boolean(
                            ep.videoQualities?.['1080p'] || ep.videoUrl
                          );

                          return (
                            <div
                              key={epKey}
                              className="bg-[#181818] border border-white/10 rounded-lg p-3 space-y-2.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 flex items-center gap-2 flex-wrap">
                                  <span className="shrink-0 text-[10px] font-extrabold uppercase bg-[#E50914] text-white px-2 py-0.5 rounded">
                                    S{season.seasonNumber} E{ep.episodeNumber}
                                  </span>
                                  {ep.duration && (
                                    <span className="shrink-0 text-[11px] text-neutral-400">
                                      • {ep.duration}
                                    </span>
                                  )}
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                      hasVideo
                                        ? 'bg-emerald-500/15 text-emerald-300'
                                        : 'bg-white/10 text-neutral-400'
                                    }`}
                                  >
                                    {hasVideo ? '1080p Ready' : 'No Video'}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold transition cursor-pointer">
                                    <ImagePlus className="w-3.5 h-3.5" />
                                    <span>Change Thumbnail</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      onChange={(e) => {
                                        const chosen = e.target.files?.[0] || null;
                                        e.target.value = '';
                                        if (chosen) {
                                          handleEpisodeThumbnailUpload(
                                            season.seasonNumber,
                                            ep.episodeNumber,
                                            chosen
                                          );
                                        }
                                      }}
                                      className="hidden"
                                    />
                                  </label>

                                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/10 hover:bg-[#E50914] text-white text-[11px] font-semibold transition cursor-pointer">
                                    <UploadCloud className="w-3.5 h-3.5" />
                                    <span>Replace Video</span>
                                    <input
                                      type="file"
                                      accept="video/mp4,video/webm,video/quicktime,video/x-matroska,.mp4,.webm,.mov,.mkv"
                                      onChange={(e) => {
                                        const chosen = e.target.files?.[0] || null;
                                        e.target.value = '';
                                        if (chosen) {
                                          handleEpisodeVideoReplace(
                                            season.seasonNumber,
                                            ep.episodeNumber,
                                            chosen
                                          );
                                        }
                                      }}
                                      className="hidden"
                                    />
                                  </label>
                                </div>
                              </div>

                              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                                <div className="w-24 aspect-video rounded-md overflow-hidden bg-black border border-white/10 shrink-0 flex items-center justify-center">
                                  {previewThumbSrc ? (
                                    <img
                                      src={previewThumbSrc}
                                      alt={`S${season.seasonNumber} E${ep.episodeNumber} thumbnail`}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <ImagePlus className="w-4 h-4 text-neutral-600" />
                                  )}
                                </div>

                                <div className="flex-1 min-w-0 space-y-1">
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={titleDraft}
                                      onChange={(e) => {
                                        const nextVal = e.target.value;
                                        setEpisodeTitles((prev) => ({
                                          ...prev,
                                          [epKey]: nextVal,
                                        }));
                                        if (epTitleSlot.status !== 'idle') {
                                          setEpisodeTitleStatus((prev) => ({
                                            ...prev,
                                            [epKey]: { status: 'idle', error: '' },
                                          }));
                                        }
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          if (isTitleDirty && epTitleSlot.status !== 'saving') {
                                            handleEpisodeTitleSave(
                                              season.seasonNumber,
                                              ep.episodeNumber,
                                              ep.title
                                            );
                                          }
                                        }
                                      }}
                                      placeholder={`Episode ${ep.episodeNumber} title`}
                                      aria-label={`Season ${season.seasonNumber} Episode ${ep.episodeNumber} title`}
                                      className="flex-1 min-w-0 bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      disabled={!isTitleDirty || epTitleSlot.status === 'saving'}
                                      onClick={() =>
                                        handleEpisodeTitleSave(
                                          season.seasonNumber,
                                          ep.episodeNumber,
                                          ep.title
                                        )
                                      }
                                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white/15 hover:bg-[#E50914] disabled:opacity-40 disabled:hover:bg-white/15 text-white text-[11px] font-semibold transition cursor-pointer disabled:cursor-not-allowed"
                                    >
                                      {epTitleSlot.status === 'saving' ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Save className="w-3 h-3" />
                                      )}
                                      <span>Save</span>
                                    </button>
                                  </div>

                                  {epTitleSlot.status === 'done' && (
                                    <p className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
                                      <CheckCircle2 className="w-3 h-3" />
                                      Episode title saved ✓
                                    </p>
                                  )}
                                  {epTitleSlot.status === 'error' && (
                                    <p className="text-[11px] text-red-300">{epTitleSlot.error}</p>
                                  )}
                                </div>
                              </div>

                              {(epThumbSlot.status === 'uploading' ||
                                epThumbSlot.status === 'saving') && (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px] text-sky-300">
                                    <span className="inline-flex items-center gap-1">
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                      {epThumbSlot.status === 'saving'
                                        ? 'Saving thumbnail to MongoDB...'
                                        : 'Uploading thumbnail to Cloudflare R2...'}
                                    </span>
                                    <span>{epThumbSlot.percent}%</span>
                                  </div>
                                  <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-sky-400 transition-all"
                                      style={{ width: `${epThumbSlot.percent}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                              {epThumbSlot.status === 'done' && (
                                <p className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Episode Thumbnail Updated &amp; Saved ✓
                                </p>
                              )}

                              {epThumbSlot.status === 'error' && (
                                <div className="text-[11px] text-red-300 space-y-1 break-words">
                                  <p>{epThumbSlot.error}</p>
                                  {epThumbSlot.file && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleEpisodeThumbnailUpload(
                                          season.seasonNumber,
                                          ep.episodeNumber,
                                          epThumbSlot.file
                                        )
                                      }
                                      className="underline text-white font-semibold cursor-pointer"
                                    >
                                      Retry Thumbnail
                                    </button>
                                  )}
                                </div>
                              )}

                              {renderVideoUploadFeedback(epSlot, {
                                onCancel: () =>
                                  handleEpisodeVideoReplace(
                                    season.seasonNumber,
                                    ep.episodeNumber,
                                    null
                                  ),
                                onRetry: () =>
                                  handleEpisodeVideoReplace(
                                    season.seasonNumber,
                                    ep.episodeNumber,
                                    epSlot.file
                                  ),
                                onSkipWasm: () =>
                                  handleEpisodeVideoReplace(
                                    season.seasonNumber,
                                    ep.episodeNumber,
                                    epSlot.file,
                                    { skipWasm: true }
                                  ),
                                onUploadAnyway: () =>
                                  handleEpisodeVideoReplace(
                                    season.seasonNumber,
                                    ep.episodeNumber,
                                    epSlot.file,
                                    { allowIncompatibleVideo: true }
                                  ),
                                doneText: epSlot.converted
                                  ? 'AAC Fixed, Uploaded to R2 & Saved ✓'
                                  : 'Episode Video Replaced & Saved ✓',
                              })}
                            </div>
                          );
                        })}
                      </div>

                      {addEpisodeForms[season.seasonNumber] ? (
                        renderAddEpisodeForm(season.seasonNumber)
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            openAddEpisodeForm(
                              season.seasonNumber,
                              getNextEpisodeNumber(season)
                            )
                          }
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-dashed border-white/20 hover:border-[#E50914] bg-[#181818] hover:bg-[#1f1f1f] text-xs font-semibold text-neutral-200 hover:text-white transition cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 text-[#E50914]" />
                          <span>Add Episode</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="border-t border-white/10 pt-4 space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300">
                Manage Video Resolutions (Direct to R2)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {['480p', '720p', '1080p'].map((q) => {
                const exists = Boolean(movie.videoQualities?.[q]);
                const markedRemove = removeQualities.includes(q);
                const slot = videoUploads[q];
                return (
                  <div
                    key={q}
                    className="bg-[#121212] border border-white/15 rounded-lg p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white flex items-center gap-1">
                        <Film className="w-3.5 h-3.5 text-[#E50914]" />
                        {q}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          exists ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-neutral-400'
                        }`}
                      >
                        {exists ? 'Uploaded' : 'Empty'}
                      </span>
                    </div>

                    <label className="block w-full text-center py-1.5 px-2 rounded border border-dashed border-white/20 hover:border-[#E50914] text-neutral-300 cursor-pointer truncate">
                      {slot.file ? slot.file.name : exists ? 'Replace via R2' : '+ Upload via R2'}
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/x-matroska,.mp4,.webm,.mov,.mkv"
                        onChange={(e) => handleVideoUpload(q, e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>

                    {(slot.status === 'optimizing' || slot.status === 'uploading') && (
                      <div className="space-y-1">
                        <div
                          className={`flex items-center justify-between text-[10px] ${
                            slot.status === 'optimizing' ? 'text-amber-300' : 'text-[#E50914]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            {slot.status === 'optimizing'
                              ? slot.stage === 'loading'
                                ? 'Loading FFmpeg...'
                                : slot.stage === 'probing'
                                ? 'Checking video & audio...'
                                : 'Optimizing audio...'
                              : 'Uploading to R2...'}
                          </span>
                          <span>{slot.percent}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all ${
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
                      </div>
                    )}

                    {slot.status === 'codec_warning' && (
                      <div className="bg-amber-500/15 border border-amber-500/40 rounded p-2 space-y-1.5 text-[10px] text-amber-100">
                        <p>{slot.error}</p>
                        <div className="flex gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleVideoUpload(q, null)}
                            className="bg-white/15 text-white px-2 py-0.5 rounded font-semibold cursor-pointer"
                          >
                            Cancel &amp; Fix Locally
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleVideoUpload(q, slot.file, { allowIncompatibleVideo: true })
                            }
                            className="bg-[#E50914] text-white px-2 py-0.5 rounded font-semibold cursor-pointer"
                          >
                            Upload Anyway
                          </button>
                        </div>
                      </div>
                    )}

                    {slot.status === 'size_warning' && (
                      <div className="bg-amber-500/15 border border-amber-500/40 rounded p-2 space-y-1.5 text-[10px] text-amber-100">
                        <p className="inline-flex items-center gap-1 font-semibold">
                          <AlertTriangle className="w-3 h-3 text-amber-300 shrink-0" />
                          &gt;1.5 GB may exceed browser RAM.
                        </p>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleVideoUpload(q, slot.file, { skipWasm: true })}
                            className="bg-[#E50914] text-white px-2 py-0.5 rounded font-semibold cursor-pointer"
                          >
                            Upload As-Is
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVideoUpload(q, null)}
                            className="bg-white/15 text-white px-2 py-0.5 rounded cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {slot.status === 'done' && (
                      <p className="text-[10px] text-emerald-400 font-semibold">
                        {slot.converted ? 'AAC Fixed & R2 Ready ✓' : 'R2 Ready ✓'}
                      </p>
                    )}

                    {slot.status === 'error' && (
                      <div className="text-[10px] text-red-300 space-y-1 break-words">
                        <p>{slot.error}</p>
                        {slot.fromWasmError && (
                          <button
                            type="button"
                            onClick={() => handleVideoUpload(q, slot.file, { skipWasm: true })}
                            className="underline text-amber-300 font-semibold cursor-pointer"
                          >
                            Upload As-Is
                          </button>
                        )}
                      </div>
                    )}

                    {exists && !slot.file && (
                      <button
                        type="button"
                        onClick={() => toggleRemoveQuality(q)}
                        className={`w-full py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                          markedRemove
                            ? 'bg-[#E50914] text-white'
                            : 'bg-white/5 hover:bg-white/15 text-neutral-400'
                        }`}
                      >
                        {markedRemove ? 'Marked for removal' : 'Remove stream'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          )}

          <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-medium text-white transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || isUploading}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#E50914] hover:bg-[#f40612] disabled:opacity-60 text-sm font-bold text-white transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {isUploading ? 'Uploading to R2...' : saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
