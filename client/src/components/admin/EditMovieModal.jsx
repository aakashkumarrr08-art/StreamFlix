import { useState } from 'react';
import { X, Save, AlertCircle, Star, Film, ImagePlus } from 'lucide-react';
import api, { resolveMediaUrl } from '../../api/client';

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

  const [posterFile, setPosterFile] = useState(null);
  const [videoFiles, setVideoFiles] = useState({
    '480p': null,
    '720p': null,
    '1080p': null,
  });
  const [removeQualities, setRemoveQualities] = useState([]);

  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  const toggleRemoveQuality = (q) => {
    setRemoveQualities((prev) =>
      prev.includes(q) ? prev.filter((item) => item !== q) : [...prev, q]
    );
  };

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

    const formData = new FormData();
    formData.append('title', title.trim());
    formData.append('description', description.trim());
    formData.append('genres', JSON.stringify(genres));
    formData.append('releaseYear', String(releaseYear));
    formData.append('duration', duration.trim());
    formData.append('categoryType', categoryType);
    formData.append('maturityRating', maturityRating.trim() || 'U/A 16+');
    formData.append('languages', languagesText);
    formData.append('featured', String(featured));

    if (removeQualities.length > 0) {
      formData.append('removeQualities', JSON.stringify(removeQualities));
    }
    if (posterFile) formData.append('poster', posterFile);
    if (videoFiles['480p']) formData.append('video480p', videoFiles['480p']);
    if (videoFiles['720p']) formData.append('video720p', videoFiles['720p']);
    if (videoFiles['1080p']) formData.append('video1080p', videoFiles['1080p']);

    setSaving(true);
    setProgress(0);

    try {
      const { data } = await api.put(`/admin/movies/${movie._id}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) {
            setProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
          }
        },
      });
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

          {/* Optional Poster Replacement */}
          <div className="border-t border-white/10 pt-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-2">
              Replace Poster (Optional)
            </label>
            <div className="flex items-center gap-4">
              <img
                src={resolveMediaUrl(movie.posterPath)}
                alt={movie.title}
                className="w-14 h-20 object-cover rounded border border-white/15"
              />
              <label className="inline-flex items-center gap-2 bg-[#121212] hover:bg-white/10 border border-white/15 px-3.5 py-2 rounded-lg text-xs text-neutral-200 cursor-pointer transition">
                <ImagePlus className="w-4 h-4 text-[#E50914]" />
                {posterFile ? posterFile.name : 'Choose new poster image'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setPosterFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Optional Quality Additions/Replacements */}
          <div className="border-t border-white/10 pt-4 space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300">
              Manage Video Resolutions
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['480p', '720p', '1080p']).map((q) => {
                const exists = Boolean(movie.videoQualities?.[q]);
                const markedRemove = removeQualities.includes(q);
                const replacement = videoFiles[q];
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
                      {replacement ? replacement.name : exists ? 'Replace file' : '+ Add file'}
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/x-matroska,.mp4,.webm,.mov,.mkv"
                        onChange={(e) =>
                          setVideoFiles((prev) => ({
                            ...prev,
                            [q]: e.target.files?.[0] || null,
                          }))
                        }
                        className="hidden"
                      />
                    </label>

                    {exists && !replacement && (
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

          {saving && progress > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-neutral-300">
                <span>
                  {progress < 100 ? 'Uploading updates...' : 'Processing video & saving updates...'}
                </span>
                <span>{progress}%</span>
              </div>
              <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E50914] transition-all"
                  style={{ width: `${progress}%` }}
                />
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
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#E50914] hover:bg-[#f40612] disabled:opacity-60 text-sm font-bold text-white transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
