import { useState, useRef } from 'react';
import {
  Tv,
  Plus,
  Trash2,
  ImagePlus,
  Film,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Loader2,
  AlertTriangle,
  Star,
} from 'lucide-react';
import api from '../../api/client';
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
  'Drama',
  'Thriller',
  'Crime',
  'Action',
  'Romance',
  'Comedy',
  'Sci-Fi',
  'Horror',
  'Adventure',
  'Animation',
  'Documentary',
];

function createEmptyUploadSlot() {
  return {
    file: null,
    status: 'idle', // 'idle' | 'size_warning' | 'optimizing' | 'uploading' | 'done' | 'error'
    stage: '',
    percent: 0,
    publicUrl: '',
    converted: false,
    error: '',
    fromWasmError: false,
  };
}

function createEmptyEpisode(episodeNumber = 1) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    episodeNumber,
    title: '',
    description: '',
    duration: '',
    thumbnailUpload: createEmptyUploadSlot(),
    videoUpload: createEmptyUploadSlot(),
  };
}

function createEmptySeason(seasonNumber = 1) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    seasonNumber,
    title: `Season ${seasonNumber}`,
    episodes: [createEmptyEpisode(1)],
  };
}

export default function SeriesUploadForm({ onSeriesUploaded, existingSeries = [] }) {
  const [seriesAction, setSeriesAction] = useState('create'); // 'create' | 'append'
  const [targetSeriesId, setTargetSeriesId] = useState(existingSeries[0]?._id || '');

  // New Series metadata
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [releaseYear, setReleaseYear] = useState(new Date().getFullYear());
  const [maturityRating, setMaturityRating] = useState('U/A 16+');
  const [selectedGenres, setSelectedGenres] = useState(['Drama']);
  const [customGenre, setCustomGenre] = useState('');
  const [selectedLanguages, setSelectedLanguages] = useState(['Hindi', 'English']);
  const [customLanguage, setCustomLanguage] = useState('');
  const [featured, setFeatured] = useState(false);

  const [posterUpload, setPosterUpload] = useState(createEmptyUploadSlot);
  const [backdropUpload, setBackdropUpload] = useState(createEmptyUploadSlot);

  const [seasons, setSeasons] = useState([createEmptySeason(1)]);

  // Append season state
  const [appendSeasonNumber, setAppendSeasonNumber] = useState(2);
  const [appendSeasonTitle, setAppendSeasonTitle] = useState('Season 2');
  const [appendEpisodes, setAppendEpisodes] = useState([createEmptyEpisode(1)]);

  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const posterInputRef = useRef(null);
  const backdropInputRef = useRef(null);

  const uploadImageSlot = async (file, setSlot) => {
    if (!file) {
      setSlot(createEmptyUploadSlot());
      return;
    }
    setError('');
    setSlot({
      ...createEmptyUploadSlot(),
      file,
      status: 'uploading',
    });

    try {
      const { publicUrl } = await uploadFileToR2(file, {
        folder: 'posters',
        onProgress: ({ percent }) =>
          setSlot((prev) => ({ ...prev, percent })),
      });
      setSlot((prev) => ({
        ...prev,
        status: 'done',
        percent: 100,
        publicUrl,
        error: '',
      }));
    } catch (err) {
      setSlot((prev) => ({
        ...prev,
        status: 'error',
        error: err.response?.data?.message || err.message || 'Image upload to R2 failed.',
      }));
    }
  };

  const updateEpisodeInList = (isAppend, seasonIdx, epIdx, updater) => {
    const setList = isAppend ? null : setSeasons;
    if (isAppend) {
      setAppendEpisodes((prev) =>
        prev.map((ep, idx) => (idx === epIdx ? updater(ep) : ep))
      );
      return;
    }
    setList((prev) =>
      prev.map((season, sIdx) =>
        sIdx === seasonIdx
          ? {
              ...season,
              episodes: season.episodes.map((ep, idx) =>
                idx === epIdx ? updater(ep) : ep
              ),
            }
          : season
      )
    );
  };

  const handleEpisodeThumbnailUpload = async (isAppend, seasonIdx, epIdx, file) => {
    if (!file) {
      updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
        ...ep,
        thumbnailUpload: createEmptyUploadSlot(),
      }));
      return;
    }

    updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
      ...ep,
      thumbnailUpload: { ...createEmptyUploadSlot(), file, status: 'uploading' },
    }));

    try {
      const { publicUrl } = await uploadFileToR2(file, {
        folder: 'posters',
        onProgress: ({ percent }) =>
          updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
            ...ep,
            thumbnailUpload: { ...ep.thumbnailUpload, percent },
          })),
      });
      updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
        ...ep,
        thumbnailUpload: {
          ...ep.thumbnailUpload,
          status: 'done',
          percent: 100,
          publicUrl,
          error: '',
        },
      }));
    } catch (err) {
      updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
        ...ep,
        thumbnailUpload: {
          ...ep.thumbnailUpload,
          status: 'error',
          error: err.response?.data?.message || err.message || 'Thumbnail upload failed.',
        },
      }));
    }
  };

  const handleEpisodeVideoUpload = async (
    isAppend,
    seasonIdx,
    epIdx,
    file,
    { skipWasm = false, allowIncompatibleVideo = false } = {}
  ) => {
    if (!file) {
      updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
        ...ep,
        videoUpload: createEmptyUploadSlot(),
      }));
      return;
    }

    setError('');
    if (!skipWasm && isFileTooLargeForWasm(file)) {
      updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
        ...ep,
        videoUpload: { ...createEmptyUploadSlot(), file, status: 'size_warning' },
      }));
      return;
    }

    let fileToUpload = file;
    let converted = false;

    if (!skipWasm) {
      updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
        ...ep,
        videoUpload: {
          ...createEmptyUploadSlot(),
          file,
          status: 'optimizing',
          stage: 'loading',
        },
      }));

      try {
        const result = await prepareVideoForBrowserUpload(file, {
          allowIncompatibleVideo,
          onStatus: ({ stage, percent }) => {
            updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
              ...ep,
              videoUpload: {
                ...ep.videoUpload,
                status: 'optimizing',
                stage,
                percent: percent ?? ep.videoUpload.percent,
              },
            }));
          },
        });
        fileToUpload = result.file;
        converted = result.converted;
      } catch (err) {
        if (err?.code === 'INCOMPATIBLE_VIDEO_CODEC') {
          updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
            ...ep,
            videoUpload: {
              ...ep.videoUpload,
              status: 'codec_warning',
              fromWasmError: false,
              error: err.message,
            },
          }));
          return;
        }
        updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
          ...ep,
          videoUpload: {
            ...ep.videoUpload,
            status: 'error',
            fromWasmError: true,
            error:
              err.message ||
              'Browser audio conversion failed. You can retry or Upload As-Is.',
          },
        }));
        return;
      }
    }

    updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
      ...ep,
      videoUpload: {
        ...createEmptyUploadSlot(),
        file: fileToUpload,
        status: 'uploading',
        stage: 'uploading',
        converted,
      },
    }));

    try {
      const { publicUrl } = await uploadFileToR2(fileToUpload, {
        folder: 'videos',
        onProgress: ({ percent }) => {
          updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
            ...ep,
            videoUpload: {
              ...ep.videoUpload,
              percent,
            },
          }));
        },
      });
      updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
        ...ep,
        videoUpload: {
          ...ep.videoUpload,
          status: 'done',
          percent: 100,
          publicUrl,
          error: '',
        },
      }));
    } catch (err) {
      updateEpisodeInList(isAppend, seasonIdx, epIdx, (ep) => ({
        ...ep,
        videoUpload: {
          ...ep.videoUpload,
          status: 'error',
          fromWasmError: false,
          error: err.response?.data?.message || err.message || 'Episode video R2 upload failed.',
        },
      }));
    }
  };

  const toggleChip = (value, list, setList) => {
    setList((prev) => {
      if (prev.includes(value)) {
        return prev.length > 1 ? prev.filter((item) => item !== value) : prev;
      }
      return [...prev, value];
    });
  };

  const isEpisodeSlotBusy = (episodes) =>
    episodes.some((ep) =>
      ['optimizing', 'uploading'].includes(ep.videoUpload.status) ||
      ep.thumbnailUpload.status === 'uploading'
    );

  const isBusy =
    posterUpload.status === 'uploading' ||
    backdropUpload.status === 'uploading' ||
    (seriesAction === 'create'
      ? seasons.some((s) => isEpisodeSlotBusy(s.episodes))
      : isEpisodeSlotBusy(appendEpisodes));

  const mapEpisodePayload = (ep) => ({
    episodeNumber: Number(ep.episodeNumber) || 1,
    title: ep.title.trim(),
    description: ep.description.trim(),
    duration: ep.duration.trim(),
    thumbnailUrl: ep.thumbnailUpload.publicUrl || null,
    videoUrl: ep.videoUpload.publicUrl,
    videoQualities: {
      '1080p': ep.videoUpload.publicUrl,
      '720p': null,
      '480p': null,
    },
  });

  const handlePublishSeries = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (isBusy) {
      setError('Please wait for active Cloudflare R2 uploads to finish.');
      return;
    }

    if (seriesAction === 'append') {
      if (!targetSeriesId) {
        setError('Please select an existing TV Series.');
        return;
      }
      const validEps = appendEpisodes.filter((ep) => ep.title.trim() && ep.videoUpload.publicUrl);
      if (validEps.length === 0) {
        setError('Add at least one episode with a title and uploaded video.');
        return;
      }

      setPublishing(true);
      try {
        const { data } = await api.post(`/admin/series/${targetSeriesId}/seasons`, {
          seasonNumber: Number(appendSeasonNumber) || 1,
          title: appendSeasonTitle.trim() || `Season ${appendSeasonNumber}`,
          episodes: validEps.map(mapEpisodePayload),
        });
        setSuccess(data.message || 'Season / episodes added successfully.');
        setAppendEpisodes([createEmptyEpisode(1)]);
        onSeriesUploaded?.(data.series || data.movie);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to add season/episodes.');
      } finally {
        setPublishing(false);
      }
      return;
    }

    if (!title.trim() || !description.trim()) {
      setError('Series title and synopsis are required.');
      return;
    }
    if (selectedGenres.length === 0) {
      setError('Please select at least one genre.');
      return;
    }
    if (!posterUpload.publicUrl) {
      setError('Please upload a Series Poster image to Cloudflare R2.');
      return;
    }

    const preparedSeasons = seasons
      .map((s) => ({
        seasonNumber: Number(s.seasonNumber) || 1,
        title: s.title.trim() || `Season ${s.seasonNumber}`,
        episodes: s.episodes
          .filter((ep) => ep.title.trim() && ep.videoUpload.publicUrl)
          .map(mapEpisodePayload),
      }))
      .filter((s) => s.episodes.length > 0);

    if (preparedSeasons.length === 0) {
      setError('Please add at least one season with an episode that has a title and uploaded video.');
      return;
    }

    setPublishing(true);
    try {
      const { data } = await api.post('/admin/series', {
        title: title.trim(),
        description: description.trim(),
        genres: selectedGenres,
        languages: selectedLanguages,
        releaseYear: Number(releaseYear),
        maturityRating,
        featured,
        posterUrl: posterUpload.publicUrl,
        backdropUrl: backdropUpload.publicUrl || null,
        seasons: preparedSeasons,
      });

      setSuccess(`TV Series "${data.movie.title}" published successfully!`);
      setTitle('');
      setDescription('');
      setFeatured(false);
      setPosterUpload(createEmptyUploadSlot());
      setBackdropUpload(createEmptyUploadSlot());
      setSeasons([createEmptySeason(1)]);
      if (posterInputRef.current) posterInputRef.current.value = '';
      if (backdropInputRef.current) backdropInputRef.current.value = '';
      onSeriesUploaded?.(data.movie);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to publish TV series.');
    } finally {
      setPublishing(false);
    }
  };

  const renderEpisodeListEditor = (episodesList, isAppend, seasonIdx = 0) => {
    const addEpisode = () => {
      const nextNum = episodesList.length + 1;
      if (isAppend) {
        setAppendEpisodes((prev) => [...prev, createEmptyEpisode(nextNum)]);
      } else {
        setSeasons((prev) =>
          prev.map((s, idx) =>
            idx === seasonIdx
              ? { ...s, episodes: [...s.episodes, createEmptyEpisode(nextNum)] }
              : s
          )
        );
      }
    };

    const removeEpisode = (epIdx) => {
      if (episodesList.length <= 1) return;
      if (isAppend) {
        setAppendEpisodes((prev) => prev.filter((_, idx) => idx !== epIdx));
      } else {
        setSeasons((prev) =>
          prev.map((s, idx) =>
            idx === seasonIdx
              ? { ...s, episodes: s.episodes.filter((_, idx2) => idx2 !== epIdx) }
              : s
          )
        );
      }
    };

    return (
      <div className="space-y-3">
        {episodesList.map((ep, epIdx) => (
          <div
            key={ep.id}
            className="bg-[#111111] border border-white/10 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">
                Episode {ep.episodeNumber}
              </span>
              {episodesList.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeEpisode(epIdx)}
                  className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-400 mb-1">
                  Ep #
                </label>
                <input
                  type="number"
                  min={1}
                  value={ep.episodeNumber}
                  onChange={(e) =>
                    updateEpisodeInList(isAppend, seasonIdx, epIdx, (item) => ({
                      ...item,
                      episodeNumber: Number(e.target.value) || 1,
                    }))
                  }
                  className="w-full bg-[#181818] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-neutral-400 mb-1">
                  Episode Title *
                </label>
                <input
                  type="text"
                  value={ep.title}
                  onChange={(e) =>
                    updateEpisodeInList(isAppend, seasonIdx, epIdx, (item) => ({
                      ...item,
                      title: e.target.value,
                    }))
                  }
                  placeholder="e.g., Pilot: The Beginning"
                  required
                  className="w-full bg-[#181818] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-400 mb-1">
                  Duration
                </label>
                <input
                  type="text"
                  value={ep.duration}
                  onChange={(e) =>
                    updateEpisodeInList(isAppend, seasonIdx, epIdx, (item) => ({
                      ...item,
                      duration: e.target.value,
                    }))
                  }
                  placeholder="e.g., 42m"
                  className="w-full bg-[#181818] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-sm text-white outline-none"
                />
              </div>
            </div>

            <div>
              <input
                type="text"
                value={ep.description}
                onChange={(e) =>
                  updateEpisodeInList(isAppend, seasonIdx, epIdx, (item) => ({
                    ...item,
                    description: e.target.value,
                  }))
                }
                placeholder="Short episode synopsis (optional)"
                className="w-full bg-[#181818] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-2 text-xs text-white outline-none"
              />
            </div>

            {/* Episode Thumbnail & Episode Video Uploads (reusing R2 presigned URLs) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {/* Thumbnail */}
              <div className="bg-[#181818] border border-white/10 rounded-lg p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-200 inline-flex items-center gap-1.5">
                    <ImagePlus className="w-3.5 h-3.5 text-[#E50914]" />
                    Episode Thumbnail (Optional)
                  </span>
                  {ep.thumbnailUpload.file && (
                    <button
                      type="button"
                      onClick={() => handleEpisodeThumbnailUpload(isAppend, seasonIdx, epIdx, null)}
                      className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <label className="block cursor-pointer">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      handleEpisodeThumbnailUpload(
                        isAppend,
                        seasonIdx,
                        epIdx,
                        e.target.files?.[0] || null
                      )
                    }
                    className="hidden"
                  />
                  {ep.thumbnailUpload.file ? (
                    <div className="flex items-center justify-between gap-2 text-neutral-300">
                      <span className="truncate">{ep.thumbnailUpload.file.name}</span>
                      {ep.thumbnailUpload.status === 'done' && (
                        <span className="text-emerald-400 font-semibold shrink-0">R2 ✓</span>
                      )}
                      {ep.thumbnailUpload.status === 'uploading' && (
                        <span className="text-[#E50914] font-semibold shrink-0">
                          {ep.thumbnailUpload.percent}%
                        </span>
                      )}
                      {ep.thumbnailUpload.status === 'error' && (
                        <span className="text-red-400 font-semibold shrink-0">Error</span>
                      )}
                    </div>
                  ) : (
                    <span className="inline-block w-full text-center py-2 rounded border border-dashed border-white/20 hover:border-[#E50914] text-neutral-400 hover:text-white transition">
                      + Upload Thumbnail
                    </span>
                  )}
                </label>
              </div>

              {/* Episode Video */}
              <div className="bg-[#181818] border border-white/10 rounded-lg p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-200 inline-flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-[#E50914]" />
                    Episode Video (R2) *
                  </span>
                  {ep.videoUpload.file && (
                    <button
                      type="button"
                      onClick={() => handleEpisodeVideoUpload(isAppend, seasonIdx, epIdx, null)}
                      className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {ep.videoUpload.file ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-neutral-300">
                      <span className="truncate">{ep.videoUpload.file.name}</span>
                      {ep.videoUpload.status === 'optimizing' && (
                        <span className="text-amber-300 font-semibold shrink-0 inline-flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          {ep.videoUpload.percent}%
                        </span>
                      )}
                      {ep.videoUpload.status === 'uploading' && (
                        <span className="text-[#E50914] font-semibold shrink-0 inline-flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          {ep.videoUpload.percent}%
                        </span>
                      )}
                      {ep.videoUpload.status === 'done' && (
                        <span className="text-emerald-400 font-semibold shrink-0">
                          {ep.videoUpload.converted ? 'AAC Fixed & R2 ✓' : 'R2 Ready ✓'}
                        </span>
                      )}
                      {(ep.videoUpload.status === 'size_warning' ||
                        ep.videoUpload.status === 'codec_warning') && (
                        <span className="text-amber-300 font-semibold shrink-0 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          {ep.videoUpload.status === 'codec_warning' ? 'HEVC / 10-bit' : '>1.5GB'}
                        </span>
                      )}
                      {ep.videoUpload.status === 'error' && (
                        <span className="text-red-400 font-semibold shrink-0">Failed</span>
                      )}
                    </div>

                    {(ep.videoUpload.status === 'optimizing' ||
                      ep.videoUpload.status === 'uploading') && (
                      <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            ep.videoUpload.status === 'optimizing' ? 'bg-amber-400' : 'bg-[#E50914]'
                          }`}
                          style={{ width: `${ep.videoUpload.percent || 10}%` }}
                        />
                      </div>
                    )}

                    {ep.videoUpload.status === 'codec_warning' && (
                      <div className="bg-amber-500/15 border border-amber-500/40 rounded-lg p-2 space-y-1.5 text-[11px] text-amber-100">
                        <p>{ep.videoUpload.error}</p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleEpisodeVideoUpload(isAppend, seasonIdx, epIdx, null)}
                            className="bg-white/15 hover:bg-white/25 text-white font-semibold px-2.5 py-1 rounded cursor-pointer"
                          >
                            Cancel &amp; Fix Locally
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleEpisodeVideoUpload(
                                isAppend,
                                seasonIdx,
                                epIdx,
                                ep.videoUpload.file,
                                { allowIncompatibleVideo: true }
                              )
                            }
                            className="bg-[#E50914] text-white font-semibold px-2.5 py-1 rounded cursor-pointer"
                          >
                            Upload Anyway
                          </button>
                        </div>
                      </div>
                    )}

                    {ep.videoUpload.status === 'size_warning' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleEpisodeVideoUpload(
                              isAppend,
                              seasonIdx,
                              epIdx,
                              ep.videoUpload.file,
                              { skipWasm: true }
                            )
                          }
                          className="bg-[#E50914] text-white font-semibold px-2.5 py-1 rounded cursor-pointer"
                        >
                          Upload As-Is
                        </button>
                      </div>
                    )}

                    {ep.videoUpload.status === 'error' && (
                      <div className="text-[11px] text-red-300 space-y-1">
                        <p>{ep.videoUpload.error}</p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleEpisodeVideoUpload(
                                isAppend,
                                seasonIdx,
                                epIdx,
                                ep.videoUpload.file
                              )
                            }
                            className="underline text-white font-semibold cursor-pointer"
                          >
                            Retry
                          </button>
                          {ep.videoUpload.fromWasmError && (
                            <button
                              type="button"
                              onClick={() =>
                                handleEpisodeVideoUpload(
                                  isAppend,
                                  seasonIdx,
                                  epIdx,
                                  ep.videoUpload.file,
                                  { skipWasm: true }
                                )
                              }
                              className="underline text-amber-300 font-semibold cursor-pointer"
                            >
                              Upload As-Is
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <label className="block cursor-pointer">
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,video/x-matroska,.mp4,.webm,.mov,.mkv"
                      onChange={(e) =>
                        handleEpisodeVideoUpload(
                          isAppend,
                          seasonIdx,
                          epIdx,
                          e.target.files?.[0] || null
                        )
                      }
                      className="hidden"
                    />
                    <span className="inline-block w-full text-center py-2 rounded border border-dashed border-white/20 hover:border-[#E50914] text-neutral-400 hover:text-white transition">
                      + Upload Episode Video
                    </span>
                  </label>
                )}
              </div>
            </div>
          </div>
        ))}

        <button
          type="button"
          onClick={addEpisode}
          className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white px-3.5 py-2 rounded-lg transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Episode
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {existingSeries.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-4">
          <button
            type="button"
            onClick={() => {
              setError('');
              setSuccess('');
              setSeriesAction('create');
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              seriesAction === 'create'
                ? 'bg-[#E50914] text-white'
                : 'bg-white/10 text-neutral-300 hover:text-white'
            }`}
          >
            Create New TV Series
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setSuccess('');
              if (!targetSeriesId && existingSeries[0]) {
                setTargetSeriesId(existingSeries[0]._id);
              }
              setSeriesAction('append');
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              seriesAction === 'append'
                ? 'bg-[#E50914] text-white'
                : 'bg-white/10 text-neutral-300 hover:text-white'
            }`}
          >
            Add Season / Episodes to Existing
          </button>
        </div>
      )}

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

      <form onSubmit={handlePublishSeries} className="space-y-6">
        {seriesAction === 'append' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                  Select TV Series *
                </label>
                <select
                  value={targetSeriesId}
                  onChange={(e) => setTargetSeriesId(e.target.value)}
                  className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
                >
                  {existingSeries.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.title} ({s.seasons?.length || 0} Seasons)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                  Season Number *
                </label>
                <input
                  type="number"
                  min={1}
                  value={appendSeasonNumber}
                  onChange={(e) => setAppendSeasonNumber(Number(e.target.value) || 1)}
                  className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                  Season Title
                </label>
                <input
                  type="text"
                  value={appendSeasonTitle}
                  onChange={(e) => setAppendSeasonTitle(e.target.value)}
                  placeholder="e.g., Season 2"
                  className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>
            </div>

            {renderEpisodeListEditor(appendEpisodes, true)}
          </div>
        ) : (
          <>
            {/* Series Info + Poster + Backdrop */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                      Series Title *
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., Mirzapur"
                      required
                      className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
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
                      className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                    Series Synopsis / Description *
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe the TV series storyline..."
                    required
                    className="w-full bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none resize-y"
                  />
                </div>

                {/* Genres */}
                <div className="space-y-3 bg-[#141414] border border-white/10 rounded-xl p-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-2">
                      Genres *
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[...new Set([...PRESET_GENRES, ...selectedGenres])].map((genre) => {
                        const active = selectedGenres.includes(genre);
                        return (
                          <button
                            key={genre}
                            type="button"
                            onClick={() => toggleChip(genre, selectedGenres, setSelectedGenres)}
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
                    <div className="flex gap-2 mt-2 max-w-xs">
                      <input
                        type="text"
                        value={customGenre}
                        onChange={(e) => setCustomGenre(e.target.value)}
                        placeholder="Custom genre..."
                        className="flex-1 bg-[#181818] border border-white/15 rounded px-2.5 py-1 text-xs text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const t = customGenre.trim();
                          if (t && !selectedGenres.includes(t)) {
                            setSelectedGenres((p) => [...p, t]);
                            setCustomGenre('');
                          }
                        }}
                        className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-xs text-white cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-2">
                      Audio Languages
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[...new Set([...PRESET_LANGUAGES, ...selectedLanguages])].map((lang) => {
                        const active = selectedLanguages.includes(lang);
                        return (
                          <button
                            key={lang}
                            type="button"
                            onClick={() => toggleChip(lang, selectedLanguages, setSelectedLanguages)}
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
                    <div className="flex gap-2 mt-2 max-w-xs">
                      <input
                        type="text"
                        value={customLanguage}
                        onChange={(e) => setCustomLanguage(e.target.value)}
                        placeholder="Custom language..."
                        className="flex-1 bg-[#181818] border border-white/15 rounded px-2.5 py-1 text-xs text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const t = customLanguage.trim();
                          if (t && !selectedLanguages.includes(t)) {
                            setSelectedLanguages((p) => [...p, t]);
                            setCustomLanguage('');
                          }
                        }}
                        className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-xs text-white cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                      Maturity Rating
                    </label>
                    <select
                      value={maturityRating}
                      onChange={(e) => setMaturityRating(e.target.value)}
                      className="bg-[#121212] border border-white/15 focus:border-[#E50914] rounded-lg px-3.5 py-2 text-sm text-white outline-none"
                    >
                      <option value="U">U (Universal)</option>
                      <option value="U/A 13+">U/A 13+</option>
                      <option value="U/A 16+">U/A 16+</option>
                      <option value="A 18+">A 18+</option>
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer select-none pt-4">
                    <input
                      type="checkbox"
                      checked={featured}
                      onChange={(e) => setFeatured(e.target.checked)}
                      className="w-4 h-4 accent-[#E50914] rounded cursor-pointer"
                    />
                    <span className="text-sm text-neutral-200 inline-flex items-center gap-1.5">
                      <Star className="w-4 h-4 text-amber-400" />
                      Feature on Home Hero Banner
                    </span>
                  </label>
                </div>
              </div>

              {/* Poster & Backdrop Uploads (Direct R2) */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                    Series Poster (R2) *
                  </label>
                  <button
                    type="button"
                    onClick={() => posterInputRef.current?.click()}
                    className="w-full py-4 px-4 rounded-xl border-2 border-dashed border-white/20 hover:border-[#E50914] bg-[#121212] text-center space-y-1 cursor-pointer transition"
                  >
                    <ImagePlus className="w-6 h-6 text-[#E50914] mx-auto" />
                    <p className="text-xs font-semibold text-white">
                      {posterUpload.file ? posterUpload.file.name : 'Choose Series Poster'}
                    </p>
                    <p className="text-[11px] text-neutral-400">
                      {posterUpload.status === 'uploading'
                        ? `Uploading to R2... ${posterUpload.percent}%`
                        : posterUpload.status === 'done'
                        ? 'Uploaded to R2 ✓'
                        : posterUpload.status === 'error'
                        ? posterUpload.error
                        : 'Click to upload poster'}
                    </p>
                  </button>
                  <input
                    ref={posterInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => uploadImageSlot(e.target.files?.[0] || null, setPosterUpload)}
                    className="hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-300 mb-1.5">
                    Series Backdrop (R2, Optional)
                  </label>
                  <button
                    type="button"
                    onClick={() => backdropInputRef.current?.click()}
                    className="w-full py-4 px-4 rounded-xl border-2 border-dashed border-white/20 hover:border-[#E50914] bg-[#121212] text-center space-y-1 cursor-pointer transition"
                  >
                    <ImagePlus className="w-6 h-6 text-neutral-400 mx-auto" />
                    <p className="text-xs font-semibold text-white">
                      {backdropUpload.file ? backdropUpload.file.name : 'Choose Wide Backdrop'}
                    </p>
                    <p className="text-[11px] text-neutral-400">
                      {backdropUpload.status === 'uploading'
                        ? `Uploading to R2... ${backdropUpload.percent}%`
                        : backdropUpload.status === 'done'
                        ? 'Uploaded to R2 ✓'
                        : backdropUpload.status === 'error'
                        ? backdropUpload.error
                        : 'Optional 16:9 hero/modal image'}
                    </p>
                  </button>
                  <input
                    ref={backdropInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => uploadImageSlot(e.target.files?.[0] || null, setBackdropUpload)}
                    className="hidden"
                  />
                </div>
              </div>
            </div>

            {/* Dynamic Seasons & Episodes Builder */}
            <div className="space-y-4 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
                    <Tv className="w-4 h-4 text-[#E50914]" />
                    Seasons &amp; Episodes
                  </h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Add seasons and upload each episode video directly to Cloudflare R2.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSeasons((prev) => [...prev, createEmptySeason(prev.length + 1)])}
                  className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-[#E50914] text-white text-xs font-semibold px-3.5 py-2 rounded-lg transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Season
                </button>
              </div>

              {seasons.map((season, sIdx) => (
                <div
                  key={season.id}
                  className="bg-[#161616] border border-white/15 rounded-xl p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs font-bold uppercase tracking-wider bg-[#E50914]/20 border border-[#E50914]/40 text-red-200 px-2.5 py-1 rounded">
                        Season {season.seasonNumber}
                      </span>
                      <input
                        type="text"
                        value={season.title}
                        onChange={(e) =>
                          setSeasons((prev) =>
                            prev.map((item, idx) =>
                              idx === sIdx ? { ...item, title: e.target.value } : item
                            )
                          )
                        }
                        placeholder={`Season ${season.seasonNumber}`}
                        className="bg-[#111111] border border-white/15 focus:border-[#E50914] rounded-lg px-3 py-1.5 text-sm text-white outline-none"
                      />
                    </div>

                    {seasons.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSeasons((prev) => prev.filter((_, idx) => idx !== sIdx))
                        }
                        className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove Season
                      </button>
                    )}
                  </div>

                  {renderEpisodeListEditor(season.episodes, false, sIdx)}
                </div>
              ))}
            </div>
          </>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={publishing || isBusy}
            className="inline-flex items-center gap-2 bg-[#E50914] hover:bg-[#f40612] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold px-6 py-3 rounded-lg transition shadow-lg shadow-[#E50914]/25 cursor-pointer"
          >
            <UploadCloud className="w-5 h-5" />
            {isBusy
              ? 'Uploading Media to R2...'
              : publishing
              ? 'Saving TV Series...'
              : seriesAction === 'append'
              ? 'Save Season / Episodes'
              : 'Publish TV Series'}
          </button>
        </div>
      </form>
    </div>
  );
}
