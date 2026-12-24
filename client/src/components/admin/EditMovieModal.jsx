import { useState } from 'react';
import { X, Save, AlertCircle, Star, Film, ImagePlus, Loader2, AlertTriangle } from 'lucide-react';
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
  const [categoryType, setCategoryType] = useState(movie.categoryType || 'movie');
  const [maturityRating, setMaturityRating] = useState(movie.maturityRating || 'U/A 16+');
  const [languagesText, setLanguagesText] = useState(
    (movie.languages || ['Hindi', 'English', 'Tamil', 'Telugu']).join(', ')
  );
  const [featured, setFeatured] = useState(Boolean(movie.featured));

  const [posterUpload, setPosterUpload] = useState({ ...EMPTY_SLOT });
  const [videoUploads, setVideoUploads] = useState({
    '480p': { ...EMPTY_SLOT },
    '720p': { ...EMPTY_SLOT },
    '1080p': { ...EMPTY_SLOT },
  });
  const [removeQualities, setRemoveQualities] = useState([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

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

  const isUploading =
    posterUpload.status === 'uploading' ||
    Object.values(videoUploads).some((v) => ['optimizing', 'uploading'].includes(v.status));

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
      removeQualities,
    };

    if (posterUpload.publicUrl) {
      payload.posterUrl = posterUpload.publicUrl;
    }

    const videoQualities = {};
    for (const q of ['480p', '720p', '1080p']) {
      if (videoUploads[q].publicUrl) {
        videoQualities[q] = videoUploads[q].publicUrl;
      }
    }
    if (Object.keys(videoQualities).length > 0) {
      payload.videoQualities = videoQualities;
    }

    const isSeriesDoc = (movie.type || movie.categoryType) === 'series';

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
          <h3 className="text-xl font-bold text-white">Edit Movie Details</h3>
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

          {/* Optional Quality Additions/Replacements via R2 */}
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
