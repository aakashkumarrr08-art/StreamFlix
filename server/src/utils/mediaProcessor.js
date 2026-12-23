import { execFile } from 'child_process';
import { promisify } from 'util';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import Movie from '../models/Movie.js';
import { VIDEOS_DIR, ensureUploadDirectories } from '../config/paths.js';
import { resolveUploadFilePath, deleteFileSafe } from './fileHelpers.js';

const execFileAsync = promisify(execFile);

const BROWSER_SAFE_AUDIO_CODECS = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac']);

const QUALITY_PROFILES = {
  '720p': {
    maxWidth: 1280,
    maxHeight: 720,
    videoBitrate: '2200k',
    crf: '23',
    maxrate: '2500k',
    bufsize: '5000k',
    audioBitrate: '128k',
  },
  '480p': {
    maxWidth: 854,
    maxHeight: 480,
    videoBitrate: '1000k',
    crf: '24',
    maxrate: '1200k',
    bufsize: '2400k',
    audioBitrate: '96k',
  },
};

const activeTranscodeJobs = new Map();
let cachedHasVideoToolbox = null;

export function isMovieTranscoding(movieId) {
  return activeTranscodeJobs.has(String(movieId));
}

async function hasVideoToolboxEncoder() {
  if (cachedHasVideoToolbox !== null) return cachedHasVideoToolbox;
  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-hide_banner', '-encoders']);
    cachedHasVideoToolbox = stdout.includes('h264_videotoolbox');
  } catch {
    cachedHasVideoToolbox = false;
  }
  return cachedHasVideoToolbox;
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

function buildOutputVideoTarget(quality) {
  ensureUploadDirectories();
  const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const filename = `video${quality}-${uniqueSuffix}.mp4`;
  return {
    absPath: path.join(VIDEOS_DIR, filename),
    storedPath: `/uploads/videos/${filename}`,
  };
}

function buildVideoCodecArgs(profile, useVideoToolbox) {
  if (useVideoToolbox) {
    return ['-c:v', 'h264_videotoolbox', '-b:v', profile.videoBitrate, '-pix_fmt', 'yuv420p'];
  }
  return [
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    profile.crf,
    '-maxrate',
    profile.maxrate,
    '-bufsize',
    profile.bufsize,
    '-pix_fmt',
    'yuv420p',
  ];
}

function buildAudioArgs(audioStream, audioBitrate) {
  if (!audioStream) return [];
  const codec = (audioStream.codec_name || '').toLowerCase();
  const channels = Number(audioStream.channels) || 2;
  if (codec === 'aac' && channels <= 2) {
    // Source already has browser-safe stereo/mono AAC; copy directly when bitrate matches,
    // or copy cleanly to maximize transcode speed
    return ['-c:a', 'copy'];
  }
  return ['-c:a', 'aac', '-ac', '2', '-b:a', audioBitrate];
}

function buildScaleFilter(profile) {
  return `scale=w=${profile.maxWidth}:h=${profile.maxHeight}:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2`;
}

/**
 * Generates missing lower-resolution H.264 + AAC MP4 variants (720p and/or 480p)
 * from the highest available uploaded quality (1080p or 720p) and saves them in MongoDB.
 */
export async function generateLowerQualityVariants(movieId) {
  const key = String(movieId);
  if (activeTranscodeJobs.has(key)) {
    return activeTranscodeJobs.get(key);
  }

  const jobPromise = (async () => {
    const generatedOutputs = [];

    try {
      const movie = await Movie.findById(key).lean();
      if (!movie) return null;

      const qualities = movie.videoQualities || {};
      let sourceStoredPath = null;
      let missingTargets = [];

      if (qualities['1080p']) {
        sourceStoredPath = qualities['1080p'];
        missingTargets = ['720p', '480p'].filter((q) => !qualities[q]);
      } else if (qualities['720p']) {
        sourceStoredPath = qualities['720p'];
        missingTargets = qualities['480p'] ? [] : ['480p'];
      }

      if (!sourceStoredPath || missingTargets.length === 0) {
        return movie.videoQualities;
      }

      const sourceAbsPath = resolveUploadFilePath(sourceStoredPath);
      if (!sourceAbsPath || !fs.existsSync(sourceAbsPath)) {
        console.warn(`Transcode skipped: source video missing for movie ${key}`);
        return movie.videoQualities;
      }

      const streams = await probeMediaStreams(sourceAbsPath);
      const videoStream = streams.find((s) => s.codec_type === 'video');
      const audioStream = streams.find((s) => s.codec_type === 'audio');

      if (!videoStream) {
        return movie.videoQualities;
      }

      const useVideoToolbox = await hasVideoToolboxEncoder();
      const targets = {};
      for (const q of missingTargets) {
        targets[q] = buildOutputVideoTarget(q);
        generatedOutputs.push(targets[q].storedPath);
      }

      const ffmpegArgs = ['-y', '-nostats', '-loglevel', 'error', '-i', sourceAbsPath];

      if (missingTargets.length === 2) {
        // Single-decode dual output for 720p and 480p simultaneously
        const p720 = QUALITY_PROFILES['720p'];
        const p480 = QUALITY_PROFILES['480p'];
        ffmpegArgs.push(
          '-filter_complex',
          `[0:v:0]split=2[v720][v480];[v720]${buildScaleFilter(p720)}[out720];[v480]${buildScaleFilter(p480)}[out480]`
        );

        for (const [q, label] of [
          ['720p', '[out720]'],
          ['480p', '[out480]'],
        ]) {
          const profile = QUALITY_PROFILES[q];
          ffmpegArgs.push('-map', label);
          if (audioStream) ffmpegArgs.push('-map', '0:a:0');
          ffmpegArgs.push(
            ...buildVideoCodecArgs(profile, useVideoToolbox),
            ...buildAudioArgs(audioStream, profile.audioBitrate),
            '-sn',
            '-dn',
            '-movflags',
            '+faststart',
            targets[q].absPath
          );
        }
      } else {
        const q = missingTargets[0];
        const profile = QUALITY_PROFILES[q];
        ffmpegArgs.push('-map', '0:v:0');
        if (audioStream) ffmpegArgs.push('-map', '0:a:0');
        ffmpegArgs.push(
          '-vf',
          buildScaleFilter(profile),
          ...buildVideoCodecArgs(profile, useVideoToolbox),
          ...buildAudioArgs(audioStream, profile.audioBitrate),
          '-sn',
          '-dn',
          '-movflags',
          '+faststart',
          targets[q].absPath
        );
      }

      console.log(
        `Starting FFmpeg transcoding (${missingTargets.join(', ')}) for "${movie.title}" (${key})...`
      );
      await execFileAsync('ffmpeg', ffmpegArgs, {
        maxBuffer: 10 * 1024 * 1024,
      });

      // Verify movie still exists before writing paths to MongoDB
      const currentMovie = await Movie.findById(key);
      if (!currentMovie) {
        await Promise.all(generatedOutputs.map((p) => deleteFileSafe(p)));
        return null;
      }

      const updateFields = {};
      for (const q of missingTargets) {
        if (!currentMovie.videoQualities?.[q] && fs.existsSync(targets[q].absPath)) {
          updateFields[`videoQualities.${q}`] = targets[q].storedPath;
        } else {
          await deleteFileSafe(targets[q].storedPath);
        }
      }

      if (Object.keys(updateFields).length > 0) {
        await Movie.updateOne({ _id: key }, { $set: updateFields });
        console.log(
          `Completed FFmpeg transcoding (${Object.keys(updateFields).join(', ')}) for "${movie.title}"`
        );
      }

      const updated = await Movie.findById(key).lean();
      return updated?.videoQualities || movie.videoQualities;
    } catch (err) {
      console.error(`Transcoding failed for movie ${key}:`, err.message);
      await Promise.all(generatedOutputs.map((p) => deleteFileSafe(p)));
      return null;
    } finally {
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
