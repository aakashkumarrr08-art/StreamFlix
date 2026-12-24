import { execFile } from 'child_process';
import { promisify } from 'util';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import Movie from '../models/Movie.js';
import { VIDEOS_DIR, ensureUploadDirectories } from '../config/paths.js';
import { resolveUploadFilePath, deleteFileSafe } from './fileHelpers.js';
import { isRemoteUrl, hasRealR2Credentials } from './r2Storage.js';
import { hasRealB2Credentials } from './b2Storage.js';
import {
  detectStoredAssetProvider,
  readFieldProvidersMap,
  downloadRemoteObjectToFile,
  uploadDiskFileToActiveStorage,
} from './storageRouter.js';

const execFileAsync = promisify(execFile);

const BROWSER_SAFE_AUDIO_CODECS = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac']);

const QUALITY_PROFILES = {
  '720p': {
    height: 720,
    crf: '23',
    audioBitrate: '128k',
  },
  '480p': {
    height: 480,
    crf: '24',
    audioBitrate: '96k',
  },
};

const activeTranscodeJobs = new Map();

export function isMovieTranscoding(movieId) {
  return activeTranscodeJobs.has(String(movieId));
}

export async function probeMediaStreams(filePath) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=index,codec_type,codec_name,channels,width,height',
    '-of',
    'json',
    filePath,
  ]);
  const parsed = JSON.parse(stdout || '{}');
  return Array.isArray(parsed.streams) ? parsed.streams : [];
}

/**
 * Ensures an uploaded video has a browser-compatible container and audio codec
 * (remuxing MKV -> MP4 and transcoding EAC3/AC3/DTS audio to stereo AAC while copying video).
 * Returns the final stored path (e.g. /uploads/videos/video1080p-xxx.mp4).
 */
export async function ensureBrowserCompatibleVideo(absFilePath, storedPath) {
  try {
    const streams = await probeMediaStreams(absFilePath);
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');

    if (!videoStream) {
      return storedPath;
    }

    const ext = path.extname(absFilePath).toLowerCase();
    const audioCodec = (audioStream?.codec_name || '').toLowerCase();
    const needsAudioTranscode =
      Boolean(audioStream) && !BROWSER_SAFE_AUDIO_CODECS.has(audioCodec);
    const isMkv = ext === '.mkv';

    if (!needsAudioTranscode && !isMkv) {
      return storedPath;
    }

    const parsed = path.parse(absFilePath);
    const outputAbsPath = path.join(parsed.dir, `${parsed.name}.mp4`);
    const tempAbsPath =
      outputAbsPath === absFilePath
        ? path.join(parsed.dir, `${parsed.name}-aac-tmp.mp4`)
        : outputAbsPath;

    const ffmpegArgs = ['-y', '-nostats', '-loglevel', 'error', '-i', absFilePath, '-map', '0:v:0'];

    if (audioStream) {
      ffmpegArgs.push('-map', '0:a:0');
    }

    ffmpegArgs.push('-c:v', 'copy');

    if (audioStream) {
      if (needsAudioTranscode) {
        ffmpegArgs.push('-c:a', 'aac', '-ac', '2', '-b:a', '192k');
      } else {
        ffmpegArgs.push('-c:a', 'copy');
      }
    }

    ffmpegArgs.push('-sn', '-dn', '-movflags', '+faststart', tempAbsPath);

    await execFileAsync('ffmpeg', ffmpegArgs, {
      maxBuffer: 10 * 1024 * 1024,
    });

    if (tempAbsPath !== outputAbsPath) {
      await fs.promises.rename(tempAbsPath, outputAbsPath);
    } else {
      await fs.promises.unlink(absFilePath).catch(() => {});
    }

    const newFilename = path.basename(outputAbsPath);
    return `/uploads/videos/${newFilename}`;
  } catch (err) {
    // Graceful fallback if ffmpeg/ffprobe is unavailable or file cannot be remuxed
    console.warn(`Audio/container check skipped for ${storedPath}:`, err.message);
    return storedPath;
  }
}

function buildLocalOutputVideoTarget(quality) {
  ensureUploadDirectories();
  const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const filename = `video${quality}-${uniqueSuffix}.mp4`;
  return {
    absPath: path.join(VIDEOS_DIR, filename),
    storedPath: `/uploads/videos/${filename}`,
  };
}

function buildRemoteBaseFilename(movieTitle, quality) {
  const slug = String(movieTitle || 'movie')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'movie'}-${quality}.mp4`;
}

export function buildVariantFfmpegArgs({ inputPath, outputPath, quality, hasAudio = true }) {
  const profile = QUALITY_PROFILES[quality];
  if (!profile) {
    throw new Error(`Unsupported target quality: ${quality}`);
  }

  const args = ['-y', '-nostats', '-loglevel', 'error', '-i', inputPath, '-map', '0:v:0'];

  if (hasAudio) {
    args.push('-map', '0:a:0');
  }

  args.push(
    '-vf',
    `scale=-2:${profile.height}`,
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    profile.crf,
    '-pix_fmt',
    'yuv420p',
    '-disposition:v:0',
    'default'
  );

  if (hasAudio) {
    args.push(
      '-c:a',
      'aac',
      '-profile:a',
      'aac_low',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-b:a',
      profile.audioBitrate,
      '-af',
      'aresample=async=1',
      '-disposition:a:0',
      'default'
    );
  }

  args.push(
    '-map_chapters',
    '-1',
    '-map_metadata',
    '-1',
    '-sn',
    '-dn',
    '-movflags',
    '+faststart',
    outputPath
  );

  return args;
}

function getSourceExtension(sourceStoredPath) {
  try {
    const clean = isRemoteUrl(sourceStoredPath)
      ? new URL(sourceStoredPath).pathname
      : sourceStoredPath;
    const ext = path.extname(clean).toLowerCase();
    return ext && /^\.[a-z0-9]{2,6}$/.test(ext) ? ext : '.mp4';
  } catch {
    return '.mp4';
  }
}

/**
 * Generates missing lower-resolution Chrome-compatible H.264 + AAC-LC 48kHz stereo MP4
 * variants (720p and/or 480p) from the highest available uploaded quality (1080p or 720p).
 * Supports both Cloudflare R2 remote URLs (downloading to temp, transcoding, uploading back
 * to R2, then deleting temp files) and local `/uploads/videos` files.
 */
export async function generateLowerQualityVariants(movieId) {
  const key = String(movieId);
  if (activeTranscodeJobs.has(key)) {
    return activeTranscodeJobs.get(key);
  }

  const jobPromise = (async () => {
    const localCleanupPaths = [];
    let tempWorkDir = null;

    try {
      const movie = await Movie.findById(key).lean();
      if (!movie) return null;

      const qualities = movie.videoQualities || {};
      let sourceQuality = null;
      let sourceStoredPath = null;
      let missingTargets = [];

      if (qualities['1080p']) {
        sourceQuality = '1080p';
        sourceStoredPath = qualities['1080p'];
        missingTargets = ['720p', '480p'].filter((q) => !qualities[q]);
      } else if (qualities['720p']) {
        sourceQuality = '720p';
        sourceStoredPath = qualities['720p'];
        missingTargets = qualities['480p'] ? [] : ['480p'];
      }

      if (!sourceStoredPath || missingTargets.length === 0) {
        return movie.videoQualities;
      }

      const fieldProviders = readFieldProvidersMap(movie);
      const sourceProvider = detectStoredAssetProvider(
        sourceStoredPath,
        fieldProviders[`videoQualities.${sourceQuality}`] || movie.storageProvider || 'r2'
      );
      const isRemoteSource = sourceProvider === 'r2' || sourceProvider === 'b2';
      let sourceAbsPath = null;

      if (isRemoteSource) {
        const hasCreds =
          sourceProvider === 'b2' ? hasRealB2Credentials() : hasRealR2Credentials();
        if (!hasCreds) {
          console.warn(
            `Transcode skipped for "${movie.title}" (${key}): remote ${sourceProvider.toUpperCase()} source requires valid credentials.`
          );
          return movie.videoQualities;
        }

        tempWorkDir = path.join(
          os.tmpdir(),
          'streamflix-transcode',
          `${key}-${crypto.randomBytes(4).toString('hex')}`
        );
        const sourceExt = getSourceExtension(sourceStoredPath);
        sourceAbsPath = path.join(tempWorkDir, `source-input${sourceExt}`);

        console.log(
          `Downloading source video from ${sourceProvider.toUpperCase()} for "${movie.title}" (${key}) to temp workspace...`
        );
        await downloadRemoteObjectToFile(sourceStoredPath, sourceAbsPath, {
          storageProvider: movie.storageProvider || 'r2',
          fieldProvider: fieldProviders[`videoQualities.${sourceQuality}`] || null,
        });
      } else {
        sourceAbsPath = resolveUploadFilePath(sourceStoredPath);
        if (!sourceAbsPath || !fs.existsSync(sourceAbsPath)) {
          console.warn(`Transcode skipped: local source video missing for movie ${key}`);
          return movie.videoQualities;
        }
      }

      const streams = await probeMediaStreams(sourceAbsPath);
      const videoStream = streams.find((s) => s.codec_type === 'video');
      const hasAudio = streams.some((s) => s.codec_type === 'audio');

      if (!videoStream) {
        console.warn(`Transcode skipped: no video stream found for movie ${key}`);
        return movie.videoQualities;
      }

      console.log(
        `Starting background FFmpeg transcoding (${missingTargets.join(', ')}) for "${movie.title}" (${key})...`
      );

      for (const quality of missingTargets) {
        // Re-check movie before expending CPU on next variant
        const latestBeforeTranscode = await Movie.findById(key).lean();
        if (!latestBeforeTranscode) {
          console.log(`Movie ${key} deleted; aborting remaining transcode jobs.`);
          return null;
        }
        if (latestBeforeTranscode.videoQualities?.[quality]) {
          continue;
        }

        const localTarget = isRemoteSource
          ? {
              absPath: path.join(tempWorkDir, `transcoded-${quality}.mp4`),
              storedPath: null,
            }
          : buildLocalOutputVideoTarget(quality);

        if (!isRemoteSource) {
          localCleanupPaths.push(localTarget.storedPath);
        }

        const ffmpegArgs = buildVariantFfmpegArgs({
          inputPath: sourceAbsPath,
          outputPath: localTarget.absPath,
          quality,
          hasAudio,
        });

        await execFileAsync('ffmpeg', ffmpegArgs, {
          maxBuffer: 10 * 1024 * 1024,
        });

        const currentMovie = await Movie.findById(key).lean();
        if (!currentMovie) {
          await fs.promises.unlink(localTarget.absPath).catch(() => {});
          return null;
        }

        if (currentMovie.videoQualities?.[quality]) {
          await fs.promises.unlink(localTarget.absPath).catch(() => {});
          continue;
        }

        let finalUrlOrPath = localTarget.storedPath;
        const updateFields = {};

        if (isRemoteSource) {
          const uploaded = await uploadDiskFileToActiveStorage({
            absPath: localTarget.absPath,
            filename: buildRemoteBaseFilename(movie.title, quality),
            folder: 'videos',
            contentType: 'video/mp4',
          });
          finalUrlOrPath = uploaded.storedValue;
          if (uploaded.storageProvider !== (currentMovie.storageProvider || 'r2')) {
            updateFields[`fieldProviders.videoQualities.${quality}`] =
              uploaded.storageProvider;
          }
          // Free disk space as soon as upload succeeds
          await fs.promises.unlink(localTarget.absPath).catch(() => {});
          console.log(
            `Completed & saved ${quality} stream for "${movie.title}" (${key}) to ${uploaded.storageProvider.toUpperCase()}.`
          );
        } else {
          // Persisted to DB below, remove from rollback list once saved
          const idx = localCleanupPaths.indexOf(localTarget.storedPath);
          if (idx !== -1) localCleanupPaths.splice(idx, 1);
          console.log(
            `Completed & saved ${quality} stream for "${movie.title}" (${key}).`
          );
        }

        updateFields[`videoQualities.${quality}`] = finalUrlOrPath;
        await Movie.updateOne({ _id: key }, { $set: updateFields });
      }

      const updated = await Movie.findById(key).lean();
      return updated?.videoQualities || movie.videoQualities;
    } catch (err) {
      console.error(`Transcoding failed for movie ${key}:`, err.message);
      await Promise.all(localCleanupPaths.map((p) => deleteFileSafe(p)));
      return null;
    } finally {
      if (tempWorkDir) {
        await fs.promises.rm(tempWorkDir, { recursive: true, force: true }).catch((rmErr) => {
          console.warn(`Failed to clean temp dir ${tempWorkDir}:`, rmErr.message);
        });
      }
      activeTranscodeJobs.delete(key);
    }
  })();

  activeTranscodeJobs.set(key, jobPromise);
  return jobPromise;
}

export function queueLowerQualityTranscoding(movieId) {
  generateLowerQualityVariants(movieId).catch((err) => {
    console.error(`Background transcoding error for ${movieId}:`, err.message);
  });
}
