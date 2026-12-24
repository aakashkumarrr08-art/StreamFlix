import fs from 'fs';
import path from 'path';
import { UPLOADS_DIR } from '../config/paths.js';
import { detectStoredAssetProvider, deleteRemoteAsset } from './storageRouter.js';

const MIME_TYPES = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.m4v': 'video/mp4',
};

export function resolveUploadFilePath(storedPath) {
  if (!storedPath || typeof storedPath !== 'string') return null;

  // Stored path is like /uploads/videos/file.mp4 or /uploads/posters/img.jpg
  const normalized = storedPath.replace(/^\/+/, '');
  const relativeFromUploads = normalized.startsWith('uploads/')
    ? normalized.slice('uploads/'.length)
    : normalized;

  const absolutePath = path.resolve(UPLOADS_DIR, relativeFromUploads);
  if (!absolutePath.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return absolutePath;
}

export async function deleteFileSafe(
  storedPath,
  { storageProvider = 'r2', fieldProvider = null } = {}
) {
  try {
    if (!storedPath) return;
    const provider = detectStoredAssetProvider(
      storedPath,
      fieldProvider || storageProvider
    );
    if (provider === 'r2' || provider === 'b2') {
      await deleteRemoteAsset(storedPath, { storageProvider, fieldProvider });
      return;
    }
    const absPath = resolveUploadFilePath(storedPath);
    if (!absPath) return;
    await fs.promises.unlink(absPath);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(`Failed to delete file ${storedPath}:`, err.message);
    }
  }
}

export async function cleanupMulterFiles(files) {
  if (!files || typeof files !== 'object') return;
  const allFiles = Object.values(files).flat();
  await Promise.all(
    allFiles.map(async (file) => {
      try {
        if (file?.path) {
          await fs.promises.unlink(file.path);
        }
      } catch (err) {
        if (err.code !== 'ENOENT') {
          console.error(`Failed to clean up temp file ${file.path}:`, err.message);
        }
      }
    })
  );
}

export async function streamVideoWithRange(req, res, absoluteFilePath) {
  let stat;
  try {
    stat = await fs.promises.stat(absoluteFilePath);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return res.status(404).json({ message: 'Video file not found on disk' });
    }
    throw err;
  }

  if (!stat.isFile()) {
    return res.status(404).json({ message: 'Requested path is not a video file' });
  }

  const fileSize = stat.size;
  const ext = path.extname(absoluteFilePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'video/mp4';
  const rangeHeader = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');

  if (!rangeHeader) {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
    });

    if (req.method === 'HEAD') {
      return res.end();
    }

    const stream = fs.createReadStream(absoluteFilePath);
    res.on('close', () => stream.destroy());
    stream.on('error', (streamErr) => {
      console.error('Stream error:', streamErr.message);
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    return stream.pipe(res);
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) {
    res.setHeader('Content-Range', `bytes */${fileSize}`);
    return res.status(416).json({ message: 'Malformed Range header' });
  }

  const [, startStr, endStr] = match;
  let start;
  let end;
  const DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB smooth streaming chunk

  if (startStr === '' && endStr !== '') {
    const suffixLength = Number(endStr);
    start = Math.max(0, fileSize - suffixLength);
    end = fileSize - 1;
  } else {
    start = startStr === '' ? 0 : Number(startStr);
    if (endStr !== '') {
      end = Math.min(Number(endStr), fileSize - 1);
    } else {
      end = Math.min(start + DEFAULT_CHUNK_SIZE - 1, fileSize - 1);
    }
  }

  if (
    Number.isNaN(start) ||
    Number.isNaN(end) ||
    start < 0 ||
    end >= fileSize ||
    start > end
  ) {
    res.setHeader('Content-Range', `bytes */${fileSize}`);
    return res.status(416).json({ message: 'Requested range not satisfiable' });
  }

  const chunkLength = end - start + 1;

  res.writeHead(206, {
    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
    'Accept-Ranges': 'bytes',
    'Content-Length': chunkLength,
    'Content-Type': contentType,
  });

  if (req.method === 'HEAD') {
    return res.end();
  }

  const stream = fs.createReadStream(absoluteFilePath, { start, end });
  res.on('close', () => stream.destroy());
  stream.on('error', (streamErr) => {
    console.error('Range stream error:', streamErr.message);
    if (!res.headersSent) res.status(500).end();
    else res.end();
  });
  return stream.pipe(res);
}
