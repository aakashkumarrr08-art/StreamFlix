import { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';

// 1.5 GB threshold to prevent WebAssembly memory exhaustion in browser tabs
export const MAX_BROWSER_FFMPEG_BYTES = Math.floor(1.5 * 1024 * 1024 * 1024);

export function isFileTooLargeForWasm(file) {
  return Boolean(file && file.size > MAX_BROWSER_FFMPEG_BYTES);
}

let sharedFFmpeg = null;
let loadPromise = null;
let taskQueue = Promise.resolve();

function enqueueFFmpegTask(task) {
  const run = taskQueue.then(task, task);
  taskQueue = run.catch(() => {});
  return run;
}

async function getFFmpegInstance() {
  if (sharedFFmpeg?.loaded) return sharedFFmpeg;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const ffmpeg = new FFmpeg();
    const localBase = '/ffmpeg';
    const cdnBase = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.13.0/dist/esm';

    try {
      await ffmpeg.load({
        coreURL: await toBlobURL(`${localBase}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${localBase}/ffmpeg-core.wasm`, 'application/wasm'),
      });
    } catch {
      await ffmpeg.load({
        coreURL: await toBlobURL(`${cdnBase}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${cdnBase}/ffmpeg-core.wasm`, 'application/wasm'),
      });
    }

    sharedFFmpeg = ffmpeg;
    return ffmpeg;
  })();

  try {
    return await loadPromise;
  } catch (err) {
    loadPromise = null;
    throw err;
  }
}

async function safeCleanupPath(ffmpeg, path, isMount = false) {
  try {
    if (isMount) {
      await ffmpeg.unmount(path);
    } else {
      await ffmpeg.deleteFile(path);
    }
  } catch {
    // Ignore cleanup errors for missing entries
  }
}

/**
 * Inspects a selected video file in-browser via single-threaded ffmpeg.wasm:
 * - Checks video stream codec & pixel format (detecting HEVC / H.265 / 10-bit yuv420p10le
 *   which play with a black video screen on mobile Android browsers).
 * - If MP4 container with stereo/mono AAC audio (or no audio), skips conversion.
 * - Otherwise (MKV, EAC3, AC3, DTS, multi-channel), copies video stream (-c:v copy)
 *   and transcodes audio to stereo AAC 192k (-c:a aac -ac 2 -b:a 192k) into an MP4 File.
 */
export function prepareVideoForBrowserUpload(
  file,
  { onStatus, allowIncompatibleVideo = false } = {}
) {
  return enqueueFFmpegTask(async () => {
    onStatus?.({ stage: 'loading', percent: 0 });
    const ffmpeg = await getFFmpegInstance();

    const mountDir = '/in';
    const probeOut = '/probe.json';
    const outputFile = '/output.mp4';
    let mounted = false;
    let writtenTempPath = '';
    let inputPath = '';

    const onProgress = ({ progress }) => {
      const clamped = Math.max(0, Math.min(99, Math.round((progress || 0) * 100)));
      onStatus?.({ stage: 'converting', percent: clamped });
    };

    try {
      onStatus?.({ stage: 'probing', percent: 0 });

      try {
        await ffmpeg.createDir(mountDir);
      } catch {
        // Directory may already exist
      }

      try {
        mounted = await ffmpeg.mount(FFFSType.WORKERFS, { files: [file] }, mountDir);
      } catch {
        mounted = false;
      }

      if (mounted) {
        inputPath = `${mountDir}/${file.name}`;
      } else {
        writtenTempPath = `/raw_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        await ffmpeg.writeFile(writtenTempPath, new Uint8Array(await file.arrayBuffer()));
        inputPath = writtenTempPath;
      }

      let probeData = null;
      try {
        const probeCode = await ffmpeg.ffprobe([
          '-v',
          'error',
          '-show_entries',
          'stream=index,codec_type,codec_name,profile,pix_fmt,channels',
          '-show_entries',
          'format=format_name',
          '-of',
          'json',
          inputPath,
          '-o',
          probeOut,
        ]);

        if (probeCode === 0) {
          const probeRaw = await ffmpeg.readFile(probeOut);
          probeData = JSON.parse(new TextDecoder().decode(probeRaw));
        }
      } catch {
        probeData = null;
      } finally {
        await safeCleanupPath(ffmpeg, probeOut);
      }

      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const formatName = (probeData?.format?.format_name || '').toLowerCase();
      const streams = Array.isArray(probeData?.streams) ? probeData.streams : [];
      const videoStream = streams.find((s) => s.codec_type === 'video');
      const audioStream = streams.find((s) => s.codec_type === 'audio');

      const videoCodec = (videoStream?.codec_name || '').toLowerCase();
      const videoPixFmt = (videoStream?.pix_fmt || '').toLowerCase();
      const videoProfile = (videoStream?.profile || '').toLowerCase();
      const isHevc = videoCodec === 'hevc' || videoCodec === 'h265';
      const isTenBit =
        videoPixFmt.includes('10le') ||
        videoPixFmt.includes('10be') ||
        videoProfile.includes('main 10') ||
        videoProfile.includes('high 10');
      const isNonH264 = Boolean(videoCodec) && videoCodec !== 'h264' && ext !== 'webm';

      if (!allowIncompatibleVideo && videoStream && (isHevc || isTenBit || isNonH264)) {
        const codecLabel = `${videoCodec.toUpperCase() || 'UNKNOWN'}${
          videoPixFmt ? ` (${videoPixFmt})` : ''
        }`;
        const warnErr = new Error(
          `Incompatible video codec detected: ${codecLabel}. Mobile browsers (Brave/Chrome Android) show a black screen for HEVC / 10-bit streams. Run ~/Desktop/fix_movie.command first to convert to 8-bit H.264.`
        );
        warnErr.code = 'INCOMPATIBLE_VIDEO_CODEC';
        warnErr.videoCodec = videoCodec;
        warnErr.videoPixFmt = videoPixFmt;
        throw warnErr;
      }

      const audioCodec = (audioStream?.codec_name || '').toLowerCase();
      const audioChannels = Number(audioStream?.channels) || 2;
      const isMp4Container =
        (ext === 'mp4' || ext === 'm4v') &&
        (formatName ? formatName.includes('mp4') || formatName.includes('mov') : true);
      const isAudioCompatible =
        !audioStream || (audioCodec === 'aac' && audioChannels <= 2);

      // Skip transcoding if probe succeeded and video is already MP4 + AAC (<= 2ch)
      if (probeData && isMp4Container && isAudioCompatible) {
        onStatus?.({
          stage: 'skipped',
          percent: 100,
          originalCodec: audioCodec || 'none',
          videoCodec,
          videoPixFmt,
        });
        return {
          file,
          converted: false,
          originalCodec: audioCodec || 'none',
          videoCodec,
          videoPixFmt,
        };
      }

      // If ffprobe couldn't inspect and file is already .mp4, let user upload cleanly rather than corrupting
      if (!probeData && ext === 'mp4') {
        onStatus?.({
          stage: 'skipped',
          percent: 100,
          originalCodec: 'unknown',
        });
        return {
          file,
          converted: false,
          originalCodec: 'unknown',
        };
      }

      onStatus?.({
        stage: 'converting',
        percent: 0,
        originalCodec: audioCodec || ext || 'unknown',
      });

      ffmpeg.on('progress', onProgress);

      const execArgs = ['-i', inputPath];
      if (videoStream) {
        execArgs.push('-map', '0:v:0');
      }
      if (audioStream) {
        execArgs.push('-map', '0:a:0');
      }

      execArgs.push('-c:v', 'copy');
      if (audioStream || !probeData) {
        execArgs.push('-c:a', 'aac', '-ac', '2', '-b:a', '192k');
      }
      execArgs.push('-sn', '-dn', '-movflags', '+faststart', outputFile);

      const exitCode = await ffmpeg.exec(execArgs);
      if (exitCode !== 0) {
        throw new Error(`ffmpeg.wasm conversion failed (exit code ${exitCode}).`);
      }

      const outBytes = await ffmpeg.readFile(outputFile);
      const baseName = file.name.replace(/\.[^/.]+$/, '');
      const fixedFile = new File([outBytes], `${baseName}.mp4`, {
        type: 'video/mp4',
      });

      onStatus?.({
        stage: 'converted',
        percent: 100,
        originalCodec: audioCodec || ext || 'unknown',
      });

      return {
        file: fixedFile,
        converted: true,
        originalCodec: audioCodec || ext || 'unknown',
      };
    } finally {
      ffmpeg.off('progress', onProgress);
      await safeCleanupPath(ffmpeg, outputFile);
      if (writtenTempPath) {
        await safeCleanupPath(ffmpeg, writtenTempPath);
      }
      if (mounted) {
        await safeCleanupPath(ffmpeg, mountDir, true);
      }
    }
  });
}
