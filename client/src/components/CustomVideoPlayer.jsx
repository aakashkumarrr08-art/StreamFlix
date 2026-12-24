import { useState, useRef, useEffect, useCallback } from 'react';
import { resolveMediaUrl } from '../api/client';
import {
  Play,
  Pause,
  Volume2,
  Volume1,
  VolumeX,
  Maximize,
  Minimize,
  Settings,
  Gauge,
  RotateCcw,
  RotateCw,
  ArrowLeft,
  Check,
  VolumeOff,
} from 'lucide-react';

const PLAYBACK_SPEEDS = [1, 1.5, 2, 3, 4, 5, 6, 7];

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
  return `${mins}:${pad(secs)}`;
}

function resolveQualityMap(movie, episode) {
  if (!episode) {
    return movie?.videoQualities || {};
  }
  const epQualities = episode.videoQualities || {};
  if (['1080p', '720p', '480p'].some((q) => Boolean(epQualities[q]))) {
    return epQualities;
  }
  return episode.videoUrl ? { '1080p': episode.videoUrl } : {};
}

export default function CustomVideoPlayer({
  movie,
  seasonNumber = null,
  episode = null,
  onBack,
  initialTime = 0,
  onProgressUpdate,
}) {
  const effectiveQualities = resolveQualityMap(movie, episode);
  const availableQualities = ['1080p', '720p', '480p'].filter((q) =>
    Boolean(effectiveQualities?.[q])
  );
  const defaultQuality = availableQualities[0] || '720p';

  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const seekBarRef = useRef(null);
  const hideControlsTimerRef = useRef(null);
  const hudTimerRef = useRef(null);

  // Remember user's intended volume & mute state across >4x auto-muting
  const userMutedRef = useRef(false);
  const userVolumeRef = useRef(1);
  // Track pending quality switch so timestamp, play state, and speed are preserved
  const pendingSwitchRef = useRef(null);

  const [currentQuality, setCurrentQuality] = useState(defaultQuality);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);

  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [autoMutedForSpeed, setAutoMutedForSpeed] = useState(false);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [activeMenu, setActiveMenu] = useState(null); // 'speed' | 'quality' | null
  const [isBuffering, setIsBuffering] = useState(false);
  const [isSwitchingQuality, setIsSwitchingQuality] = useState(false);
  const [hasStartedPlayback, setHasStartedPlayback] = useState(false);
  const [videoError, setVideoError] = useState('');

  // Seek bar hover & drag preview state
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverPreview, setHoverPreview] = useState({
    visible: false,
    time: 0,
    percent: 0,
  });

  // Center visual HUD feedback (Play/Pause, -10s, +10s, Speed, Quality)
  const [hudBadge, setHudBadge] = useState(null);

  const triggerHud = useCallback((label, type = 'info') => {
    setHudBadge({ label, type, id: Date.now() });
    if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    hudTimerRef.current = setTimeout(() => {
      setHudBadge(null);
    }, 900);
  }, []);

  const resetHideTimer = useCallback(() => {
    setShowControls(true);
    if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);

    if (isPlaying && !activeMenu && !isScrubbing) {
      hideControlsTimerRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000);
    }
  }, [isPlaying, activeMenu, isScrubbing]);

  useEffect(() => {
    resetHideTimer();
    return () => {
      if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
    };
  }, [resetHideTimer]);

  // Reset default quality when movie or series episode changes
  useEffect(() => {
    const qualitiesMap = resolveQualityMap(movie, episode);
    const qualities = ['1080p', '720p', '480p'].filter((q) =>
      Boolean(qualitiesMap?.[q])
    );
    pendingSwitchRef.current = null;
    setIsPlaying(false);
    setIsBuffering(false);
    setHasStartedPlayback(false);
    setCurrentQuality(qualities[0] || '720p');
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setPlaybackSpeed(1);
    setAutoMutedForSpeed(false);
    setVideoError('');
    setIsSwitchingQuality(false);
    appliedInitialTimeRef.current = false;
    lastSavedProgressRef.current = 0;
  }, [movie?._id, seasonNumber, episode?.episodeNumber]);

  // Sync fullscreen state with standard, WebKit, and iOS <video> events
  useEffect(() => {
    const video = videoRef.current;
    const onFullscreenChange = () => {
      const fsElement =
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        video?.webkitDisplayingFullscreen;
      setIsFullscreen(Boolean(fsElement));
    };
    const onBeginNativeFs = () => setIsFullscreen(true);
    const onEndNativeFs = () => setIsFullscreen(false);

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    video?.addEventListener('webkitbeginfullscreen', onBeginNativeFs);
    video?.addEventListener('webkitendfullscreen', onEndNativeFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      video?.removeEventListener('webkitbeginfullscreen', onBeginNativeFs);
      video?.removeEventListener('webkitendfullscreen', onEndNativeFs);
    };
  }, [movie?._id]);

  // Apply playback rate and >4x graceful audio muting
  const applyPlaybackSpeed = useCallback(
    (nextSpeed, showFeedback = true) => {
      const video = videoRef.current;
      setPlaybackSpeed(nextSpeed);

      if (video) {
        try {
          video.defaultPlaybackRate = nextSpeed;
          video.playbackRate = nextSpeed;
          if ('preservesPitch' in video) {
            video.preservesPitch = nextSpeed <= 4;
          }
        } catch (err) {
          console.warn('Unable to apply playbackRate:', err);
        }

        if (nextSpeed > 4) {
          video.muted = true;
          setIsMuted(true);
          setAutoMutedForSpeed(true);
          if (showFeedback) {
            triggerHud(`${nextSpeed}x Speed (Audio muted >4x)`, 'speed');
          }
        } else {
          const restoreMuted = userMutedRef.current || userVolumeRef.current === 0;
          video.muted = restoreMuted;
          video.volume = userVolumeRef.current;
          setIsMuted(restoreMuted);
          setVolume(userVolumeRef.current);
          setAutoMutedForSpeed(false);
          if (showFeedback) {
            triggerHud(`${nextSpeed}x Speed`, 'speed');
          }
        }
      }
    },
    [triggerHud]
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    if (activeMenu) {
      setActiveMenu(null);
    }

    if (video.paused || video.ended) {
      const playPromise = video.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            setHasStartedPlayback(true);
            triggerHud('Play', 'play');
          })
          .catch(() => {
            setIsPlaying(false);
            setIsBuffering(false);
          });
      } else {
        setHasStartedPlayback(true);
        triggerHud('Play', 'play');
      }
    } else {
      video.pause();
      triggerHud('Pause', 'pause');
    }
    resetHideTimer();
  }, [activeMenu, resetHideTimer, triggerHud]);

  const skipBy = useCallback(
    (deltaSeconds) => {
      const video = videoRef.current;
      if (!video) return;
      const maxTime = Number.isFinite(video.duration) ? video.duration : currentTime + deltaSeconds;
      const nextTime = Math.max(0, Math.min(maxTime, video.currentTime + deltaSeconds));
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
      triggerHud(deltaSeconds > 0 ? `+${deltaSeconds}s` : `${deltaSeconds}s`, 'skip');
      resetHideTimer();
    },
    [currentTime, resetHideTimer, triggerHud]
  );

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    const video = videoRef.current;
    if (!container && !video) return;

    try {
      const fsElement = document.fullscreenElement || document.webkitFullscreenElement;
      const inNativeVideoFs = Boolean(video?.webkitDisplayingFullscreen);

      if (!fsElement && !inNativeVideoFs) {
        if (container?.requestFullscreen) {
          await container.requestFullscreen();
        } else if (container?.webkitRequestFullscreen) {
          container.webkitRequestFullscreen();
        } else if (video?.webkitEnterFullscreen) {
          // iOS Safari fallback: native <video> fullscreen
          video.webkitEnterFullscreen();
        }
      } else {
        if (fsElement && document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (fsElement && document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        } else if (inNativeVideoFs && video?.webkitExitFullscreen) {
          video.webkitExitFullscreen();
        }
      }
    } catch (err) {
      if (video?.webkitEnterFullscreen) {
        try {
          video.webkitEnterFullscreen();
        } catch {
          console.warn('Fullscreen toggle fallback failed:', err);
        }
      } else {
        console.warn('Fullscreen toggle failed:', err);
      }
    }
    resetHideTimer();
  }, [resetHideTimer]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    if (playbackSpeed > 4) {
      triggerHud('Audio muted above 4x speed', 'mute');
      return;
    }

    const nextMuted = !isMuted;
    if (!nextMuted && userVolumeRef.current === 0) {
      userVolumeRef.current = 0.6;
      setVolume(0.6);
      video.volume = 0.6;
    }
    userMutedRef.current = nextMuted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
    triggerHud(nextMuted ? 'Muted' : 'Unmuted', 'mute');
    resetHideTimer();
  }, [isMuted, playbackSpeed, resetHideTimer, triggerHud]);

  const handleVolumeChange = (nextVal) => {
    const video = videoRef.current;
    const clamped = Math.max(0, Math.min(1, Number(nextVal)));
    userVolumeRef.current = clamped;
    setVolume(clamped);

    if (playbackSpeed > 4) {
      // Remember volume for when user returns to <= 4x
      userMutedRef.current = clamped === 0;
      return;
    }

    const mutedNow = clamped === 0;
    userMutedRef.current = mutedNow;
    setIsMuted(mutedNow);
    if (video) {
      video.volume = clamped;
      video.muted = mutedNow;
    }
    resetHideTimer();
  };

  // Switch resolution without losing current playback timestamp, play state, or speed
  const handleQualityChange = (nextQuality) => {
    setActiveMenu(null);
    if (nextQuality === currentQuality) return;

    const video = videoRef.current;
    if (video) {
      pendingSwitchRef.current = {
        targetTime: video.currentTime || 0,
        wasPlaying: !video.paused && !video.ended,
        speed: playbackSpeed,
      };
    }

    setIsSwitchingQuality(true);
    setVideoError('');
    setCurrentQuality(nextQuality);
    triggerHud(`Switching to ${nextQuality}`, 'quality');
  };

  // Global keyboard shortcuts: Space, ArrowLeft, ArrowRight, F, M, Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (document.activeElement && document.activeElement !== document.body) {
          document.activeElement.blur?.();
        }
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        skipBy(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        skipBy(10);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      } else if (e.key === 'Escape' && activeMenu) {
        setActiveMenu(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay, skipBy, toggleFullscreen, toggleMute, activeMenu]);

  // Seek bar calculations
  const computeSeekPosition = useCallback(
    (clientX) => {
      const bar = seekBarRef.current;
      if (!bar || !duration) return { ratio: 0, time: 0 };
      const rect = bar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return { ratio, time: ratio * duration };
    },
    [duration]
  );

  const handleSeekPointerDown = (e) => {
    e.stopPropagation();
    if (!duration) return;
    setIsScrubbing(true);
    const { ratio, time } = computeSeekPosition(e.clientX);
    setHoverPreview({ visible: true, time, percent: ratio * 100 });
    setCurrentTime(time);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
    }
  };

  const lastDragSeekRef = useRef(0);

  const clearHoverPreview = useCallback(() => {
    setHoverPreview((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  }, []);

  const endSeekInteraction = useCallback(() => {
    setIsScrubbing(false);
    clearHoverPreview();
  }, [clearHoverPreview]);

  useEffect(() => {
    if (!isScrubbing) return;

    const onPointerMove = (e) => {
      const { ratio, time } = computeSeekPosition(e.clientX);
      setHoverPreview({ visible: true, time, percent: ratio * 100 });
      setCurrentTime(time);

      const now = Date.now();
      if (videoRef.current && now - lastDragSeekRef.current >= 90) {
        lastDragSeekRef.current = now;
        videoRef.current.currentTime = time;
      }
    };

    const onPointerUp = (e) => {
      if (typeof e.clientX === 'number') {
        const { time } = computeSeekPosition(e.clientX);
        if (videoRef.current) {
          videoRef.current.currentTime = time;
        }
        setCurrentTime(time);
      }
      endSeekInteraction();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', endSeekInteraction);
    window.addEventListener('touchend', endSeekInteraction, { passive: true });
    window.addEventListener('touchcancel', endSeekInteraction, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', endSeekInteraction);
      window.removeEventListener('touchend', endSeekInteraction);
      window.removeEventListener('touchcancel', endSeekInteraction);
    };
  }, [isScrubbing, computeSeekPosition, endSeekInteraction]);

  const handleSeekMouseMove = (e) => {
    if (!duration || e.nativeEvent?.sourceCapabilities?.firesTouchEvents) return;
    const { ratio, time } = computeSeekPosition(e.clientX);
    setHoverPreview({ visible: true, time, percent: ratio * 100 });
  };

  const clearPosterIfPlaying = useCallback((videoEl) => {
    const el = videoEl || videoRef.current;
    if (!el) return;
    if (!el.paused || el.currentTime > 0) {
      el.removeAttribute('poster');
      setHasStartedPlayback((prev) => (prev ? prev : true));
    }
  }, []);

  // Video element lifecycle handlers
  const lastSavedProgressRef = useRef(0);
  const appliedInitialTimeRef = useRef(false);

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;

    setDuration(video.duration || 0);
    setVideoError('');

    // Re-apply active playback speed and audio state cleanly
    applyPlaybackSpeed(pendingSwitchRef.current?.speed ?? playbackSpeed, false);

    if (!pendingSwitchRef.current && !appliedInitialTimeRef.current && initialTime > 1 && video.duration) {
      appliedInitialTimeRef.current = true;
      const resumeAt = Math.min(initialTime, Math.max(0, video.duration - 2));
      if (resumeAt > 0.5) {
        video.currentTime = resumeAt;
        setCurrentTime(resumeAt);
      }
    }

    if (pendingSwitchRef.current) {
      const { targetTime, wasPlaying } = pendingSwitchRef.current;
      const safeTarget = Math.min(targetTime, video.duration || targetTime);

      const resumeAfterSeek = () => {
        pendingSwitchRef.current = null;
        setIsSwitchingQuality(false);
        if (wasPlaying) {
          video.play().catch(() => {
            setIsPlaying(false);
            setIsBuffering(false);
          });
        }
      };

      if (safeTarget > 0.05) {
        let settled = false;
        const onSeeked = () => {
          if (settled) return;
          settled = true;
          video.removeEventListener('seeked', onSeeked);
          resumeAfterSeek();
        };
        video.addEventListener('seeked', onSeeked);
        video.currentTime = safeTarget;
        setCurrentTime(safeTarget);
        setTimeout(onSeeked, 1200);
      } else {
        resumeAfterSeek();
      }
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    clearPosterIfPlaying(video);
    if (isScrubbing) return;
    const nowTime = video.currentTime || 0;
    const totalDur = video.duration || 0;
    setCurrentTime(nowTime);
    if (video.buffered?.length > 0) {
      try {
        setBufferedEnd(video.buffered.end(video.buffered.length - 1));
      } catch {
        // Ignore buffered range query edge case
      }
    }

    const nowMs = Date.now();
    if (onProgressUpdate && totalDur > 0 && nowMs - lastSavedProgressRef.current >= 5000) {
      lastSavedProgressRef.current = nowMs;
      onProgressUpdate(nowTime, totalDur);
    }
  };

  const handleRateChange = () => {
    const video = videoRef.current;
    if (!video) return;
    // Keep speed consistent if browser resets rate on source change
    if (Math.abs(video.playbackRate - playbackSpeed) > 0.01 && !pendingSwitchRef.current) {
      try {
        video.playbackRate = playbackSpeed;
      } catch {
        // Ignore
      }
    }
  };

  const episodeQuery =
    seasonNumber && episode?.episodeNumber
      ? `?season=${encodeURIComponent(seasonNumber)}&episode=${encodeURIComponent(
          episode.episodeNumber
        )}`
      : '';

  const streamUrl =
    movie?._id && currentQuality
      ? resolveMediaUrl(`/api/movies/${movie._id}/stream/${currentQuality}${episodeQuery}`)
      : '';

  const posterUrl = resolveMediaUrl(
    episode?.thumbnailUrl || movie?.backdropUrl || movie?.posterPath
  );

  // Explicitly reset and reload <video> only when source URL changes (e.g. episode switch)
  const prevLoadedSrcRef = useRef(streamUrl);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;
    if (prevLoadedSrcRef.current !== streamUrl) {
      prevLoadedSrcRef.current = streamUrl;
      if (!pendingSwitchRef.current) {
        setIsPlaying(false);
        setIsBuffering(false);
        setHasStartedPlayback(false);
        setCurrentTime(0);
        setDuration(0);
      }
      video.load();
    }
  }, [streamUrl]);

  const playedPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPercent = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  const renderSpeedControl = (direction = 'up') => (
    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setActiveMenu((prev) => (prev === 'speed' ? null : 'speed'))}
        aria-label="Playback speed"
        className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer shrink-0 ${
          activeMenu === 'speed' || playbackSpeed !== 1
            ? 'bg-[#E50914] text-white'
            : 'bg-white/10 hover:bg-white/20 text-white'
        }`}
      >
        <Gauge className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        <span>{playbackSpeed}x</span>
      </button>

      {activeMenu === 'speed' && (
        <div
          className={`absolute right-0 w-44 sm:w-48 bg-[#181818]/95 backdrop-blur-md border border-white/15 rounded-xl py-1.5 sm:py-2 shadow-2xl z-40 ${
            direction === 'down' ? 'top-full mt-1.5' : 'bottom-full mb-2'
          }`}
        >
          <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400 border-b border-white/10">
            Playback Speed
          </div>
          <div className={`${direction === 'down' ? 'max-h-24' : 'max-h-64'} overflow-y-auto py-1`}>
            {PLAYBACK_SPEEDS.map((speed) => {
              const active = playbackSpeed === speed;
              return (
                <button
                  key={speed}
                  type="button"
                  onClick={() => {
                    applyPlaybackSpeed(speed);
                    setActiveMenu(null);
                  }}
                  className={`w-full px-3.5 py-1.5 sm:py-2 text-left text-xs sm:text-sm flex items-center justify-between transition cursor-pointer ${
                    active
                      ? 'bg-[#E50914]/20 text-white font-bold'
                      : 'text-neutral-200 hover:bg-white/10'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span>{speed}x</span>
                    {speed > 4 && (
                      <span className="text-[10px] font-medium text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded">
                        Muted
                      </span>
                    )}
                  </span>
                  {active && <Check className="w-4 h-4 text-[#E50914]" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      ref={containerRef}
      onMouseMove={resetHideTimer}
      onMouseLeave={() => {
        if (isPlaying && !activeMenu && !isScrubbing) setShowControls(false);
      }}
      onTouchStart={resetHideTimer}
      className={`relative w-full bg-black select-none overflow-hidden group/player ${
        isFullscreen ? 'h-screen w-screen' : 'aspect-video max-h-[82vh] rounded-xl border border-white/10 shadow-2xl'
      } ${!showControls && isPlaying ? 'cursor-none' : ''}`}
    >
      {/* Underlying HTML5 Video Element */}
      <video
        ref={videoRef}
        src={streamUrl}
        poster={!hasStartedPlayback && posterUrl ? posterUrl : undefined}
        playsInline
        webkit-playsinline="true"
        preload="metadata"
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onPlay={(e) => {
          setIsPlaying(true);
          setIsBuffering(false);
          clearPosterIfPlaying(e.currentTarget);
        }}
        onPlaying={(e) => {
          setIsPlaying(true);
          setIsBuffering(false);
          e.currentTarget.removeAttribute('poster');
          setHasStartedPlayback(true);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setShowControls(true);
        }}
        onWaiting={() => setIsBuffering(true)}
        onCanPlay={() => {
          setIsBuffering(false);
        }}
        onRateChange={handleRateChange}
        onError={() => {
          setIsBuffering(false);
          setIsSwitchingQuality(false);
          setVideoError(`Unable to play ${currentQuality} stream. Try another quality or check connection.`);
        }}
        className="w-full h-full object-contain bg-black cursor-pointer"
      />

      {/* Top Gradient & Title Header */}
      <div
        className={`absolute top-0 inset-x-0 z-30 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-3 sm:px-6 pt-3 sm:pt-4 pb-8 sm:pb-10 transition-opacity duration-300 flex items-center justify-between gap-2 sm:gap-4 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to browse"
              className="p-1.5 sm:p-2 rounded-full bg-black/50 hover:bg-[#E50914] text-white transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-sm sm:text-xl font-bold text-white truncate">
              {episode && seasonNumber
                ? `${movie?.title} • S${seasonNumber} E${episode.episodeNumber}: ${episode.title}`
                : movie?.title}
            </h2>
            <p className="text-[11px] sm:text-xs text-neutral-300 flex items-center gap-1.5 sm:gap-2">
              <span>{currentQuality}</span>
              <span>•</span>
              <span>{playbackSpeed}x</span>
              {autoMutedForSpeed && (
                <>
                  <span>•</span>
                  <span className="text-amber-300 font-medium truncate">Muted &gt;4x</span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Mobile Speed Trigger moved to Top Header to keep Bottom Bar uncrowded */}
        <div className="sm:hidden shrink-0">{renderSpeedControl('down')}</div>
      </div>

      {/* Loading / Buffering / Quality Switching Spinner */}
      {(isBuffering || isSwitchingQuality) && !videoError && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none bg-black/25">
          <div className="w-12 h-12 rounded-full border-4 border-white/20 border-t-[#E50914] animate-spin" />
          {isSwitchingQuality && (
            <span className="mt-3 text-xs font-semibold bg-black/80 text-white px-3 py-1 rounded-full border border-white/15">
              Switching to {currentQuality}...
            </span>
          )}
        </div>
      )}

      {/* Video Error Overlay */}
      {videoError && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/85 p-6 text-center">
          <p className="text-red-300 font-semibold mb-3">{videoError}</p>
          <div className="flex flex-wrap gap-2 justify-center">
            {availableQualities.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleQualityChange(q)}
                className="px-4 py-1.5 rounded bg-[#E50914] hover:bg-[#f40612] text-white text-xs font-bold cursor-pointer"
              >
                Try {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Center Play Overlay when Paused (and no popup open) */}
      {!isPlaying && !isBuffering && !isSwitchingQuality && !videoError && !hudBadge && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play video"
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#E50914]/90 hover:bg-[#E50914] text-white flex items-center justify-center shadow-2xl transition transform hover:scale-110 cursor-pointer"
        >
          <Play className="w-8 h-8 sm:w-9 sm:h-9 fill-current ml-1" />
        </button>
      )}

      {/* Transient HUD Action Badge (Space / Arrows / Speed / Quality) */}
      {hudBadge && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none bg-black/80 backdrop-blur-md border border-white/15 px-5 py-2.5 rounded-full text-sm font-bold text-white shadow-xl">
          {hudBadge.label}
        </div>
      )}

      {/* Bottom Netflix-Style Control Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute bottom-0 inset-x-0 z-30 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-2 sm:px-6 pt-10 sm:pt-12 pb-2 sm:pb-4 transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Custom Seek Bar with Hover Timestamp Preview */}
        <div
          ref={seekBarRef}
          onPointerDown={handleSeekPointerDown}
          onPointerUp={endSeekInteraction}
          onPointerCancel={endSeekInteraction}
          onTouchEnd={endSeekInteraction}
          onTouchCancel={endSeekInteraction}
          onMouseMove={handleSeekMouseMove}
          onMouseLeave={() => {
            if (!isScrubbing) clearHoverPreview();
          }}
          role="slider"
          aria-label="Seek video timeline"
          aria-valuemin={0}
          aria-valuemax={Math.floor(duration)}
          aria-valuenow={Math.floor(currentTime)}
          className="relative h-6 flex items-center cursor-pointer group/seek mb-1"
        >
          {/* Timestamp Preview Tooltip */}
          {hoverPreview.visible && duration > 0 && (
            <div
              className="absolute -top-9 -translate-x-1/2 pointer-events-none bg-[#181818] border border-white/25 text-white text-xs font-bold px-2.5 py-1 rounded shadow-xl whitespace-nowrap"
              style={{
                left: `${Math.max(4, Math.min(96, hoverPreview.percent))}%`,
              }}
            >
              {formatTime(hoverPreview.time)}
            </div>
          )}

          {/* Track Background */}
          <div className="relative w-full h-1.5 group-hover/seek:h-2.5 transition-all rounded-full bg-white/25 overflow-hidden">
            {/* Buffered Track */}
            <div
              className="absolute inset-y-0 left-0 bg-white/35 rounded-full"
              style={{ width: `${bufferedPercent}%` }}
            />
            {/* Played Track */}
            <div
              className="absolute inset-y-0 left-0 bg-[#E50914] rounded-full"
              style={{ width: `${playedPercent}%` }}
            />
          </div>

          {/* Hover Seek Tick */}
          {hoverPreview.visible && duration > 0 && (
            <div
              className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3.5 bg-white/80 pointer-events-none"
              style={{ left: `${hoverPreview.percent}%` }}
            />
          )}

          {/* Scrubber Thumb */}
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#E50914] ring-2 ring-white shadow-md scale-0 group-hover/seek:scale-100 transition-transform pointer-events-none"
            style={{ left: `${playedPercent}%` }}
          />
        </div>

        {/* Bottom Controls Row */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-4 min-w-0">
          {/* Left Controls: Play/Pause, -10s/+10s (sm+), Volume/Mute, Time */}
          <div className="flex items-center gap-0.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="p-1.5 sm:p-2 rounded-lg text-white hover:text-[#E50914] hover:bg-white/10 transition cursor-pointer shrink-0"
            >
              {isPlaying ? <Pause className="w-4 h-4 sm:w-5 sm:h-5 fill-current" /> : <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />}
            </button>

            <button
              type="button"
              onClick={() => skipBy(-10)}
              aria-label="Rewind 10 seconds"
              title="Rewind 10s (Left Arrow)"
              className="hidden sm:inline-flex items-center gap-0.5 p-2 rounded-lg text-neutral-200 hover:text-white hover:bg-white/10 transition cursor-pointer text-xs font-bold shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="text-[10px]">10</span>
            </button>

            <button
              type="button"
              onClick={() => skipBy(10)}
              aria-label="Forward 10 seconds"
              title="Forward 10s (Right Arrow)"
              className="hidden sm:inline-flex items-center gap-0.5 p-2 rounded-lg text-neutral-200 hover:text-white hover:bg-white/10 transition cursor-pointer text-xs font-bold shrink-0"
            >
              <RotateCw className="w-4 h-4" />
              <span className="text-[10px]">10</span>
            </button>

            {/* Volume / Mute + Desktop Slider */}
            <div className="flex items-center sm:gap-1.5 group/vol shrink-0">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                title={
                  autoMutedForSpeed
                    ? 'Audio auto-muted above 4x speed'
                    : isMuted
                    ? 'Unmute (M)'
                    : 'Mute (M)'
                }
                className={`p-1.5 sm:p-2 rounded-lg transition cursor-pointer ${
                  autoMutedForSpeed
                    ? 'text-amber-400 hover:bg-white/10'
                    : 'text-white hover:text-[#E50914] hover:bg-white/10'
                }`}
              >
                {autoMutedForSpeed ? (
                  <VolumeOff className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : volume < 0.5 ? (
                  <Volume1 className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : (
                  <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(e.target.value)}
                aria-label="Volume"
                className="hidden sm:block w-16 md:w-20 opacity-100 transition-all accent-[#E50914] cursor-pointer h-1"
              />
            </div>

            {/* Time Display */}
            <div className="text-[11px] sm:text-sm font-medium text-neutral-200 tabular-nums whitespace-nowrap ml-0.5 sm:ml-1 truncate">
              <span>{formatTime(currentTime)}</span>
              <span className="text-neutral-500 mx-0.5 sm:mx-1">/</span>
              <span className="text-neutral-400">{formatTime(duration)}</span>
            </div>
          </div>

          {/* Right Controls: Speed Menu (sm+), Quality Settings, Fullscreen */}
          <div className="flex items-center gap-1 sm:gap-2.5 relative shrink-0">
            {autoMutedForSpeed && (
              <span className="hidden lg:inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded">
                Audio muted &gt;4x
              </span>
            )}

            {/* Desktop Playback Speed Menu */}
            <div className="hidden sm:block">{renderSpeedControl('up')}</div>

            {/* Quality Selector Menu (Settings Icon) */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setActiveMenu((prev) => (prev === 'quality' ? null : 'quality'))}
                aria-label="Video quality settings"
                className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-sm font-bold transition cursor-pointer shrink-0 ${
                  activeMenu === 'quality'
                    ? 'bg-[#E50914] text-white'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>{currentQuality}</span>
              </button>

              {activeMenu === 'quality' && (
                <div className="absolute bottom-full right-0 mb-2 w-48 sm:w-52 bg-[#181818]/95 backdrop-blur-md border border-white/15 rounded-xl py-2 shadow-2xl z-40">
                  <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400 border-b border-white/10">
                    Stream Quality
                  </div>
                  <div className="py-1">
                    {(['1080p', '720p', '480p']).map((quality) => {
                      const isAvailable = Boolean(effectiveQualities?.[quality]);
                      const active = currentQuality === quality && isAvailable;
                      const isLowerPending =
                        !episode &&
                        !isAvailable &&
                        (Boolean(movie?.transcoding) ||
                          (quality === '720p' && Boolean(effectiveQualities?.['1080p'])) ||
                          (quality === '480p' &&
                            Boolean(effectiveQualities?.['1080p'] || effectiveQualities?.['720p'])));

                      return (
                        <button
                          key={quality}
                          type="button"
                          disabled={!isAvailable}
                          onClick={() => isAvailable && handleQualityChange(quality)}
                          className={`w-full px-3.5 py-2 text-left text-xs sm:text-sm flex items-center justify-between transition ${
                            !isAvailable
                              ? 'text-neutral-500 cursor-not-allowed'
                              : active
                              ? 'bg-[#E50914]/20 text-white font-bold cursor-pointer'
                              : 'text-neutral-200 hover:bg-white/10 cursor-pointer'
                          }`}
                        >
                          <span>{quality}</span>
                          {isAvailable ? (
                            active && <Check className="w-4 h-4 text-[#E50914]" />
                          ) : (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/5 text-amber-300/90">
                              {isLowerPending ? 'Processing...' : 'Unavailable'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title="Fullscreen (F)"
              className="p-1.5 sm:p-2 rounded-lg text-white hover:text-[#E50914] hover:bg-white/10 transition cursor-pointer shrink-0"
            >
              {isFullscreen ? (
                <Minimize className="w-4 h-4 sm:w-5 sm:h-5" />
              ) : (
                <Maximize className="w-4 h-4 sm:w-5 sm:h-5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
