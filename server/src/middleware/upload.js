import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import { POSTERS_DIR, VIDEOS_DIR, ensureUploadDirectories } from '../config/paths.js';

ensureUploadDirectories();

const ALLOWED_IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);
const ALLOWED_VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.mkv', '.m4v']);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    ensureUploadDirectories();
    if (file.fieldname === 'poster') {
      cb(null, POSTERS_DIR);
    } else {
      cb(null, VIDEOS_DIR);
    }
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ext || (file.fieldname === 'poster' ? '.jpg' : '.mp4');
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    cb(null, `${file.fieldname}-${uniqueSuffix}${safeExt}`);
  },
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();

  if (file.fieldname === 'poster') {
    if (file.mimetype.startsWith('image/') || ALLOWED_IMAGE_EXT.has(ext)) {
      return cb(null, true);
    }
    return cb(new Error('Poster must be a valid image file (JPG, PNG, WebP, AVIF).'));
  }

  if (['video480p', 'video720p', 'video1080p'].includes(file.fieldname)) {
    if (file.mimetype.startsWith('video/') || ALLOWED_VIDEO_EXT.has(ext)) {
      return cb(null, true);
    }
    return cb(new Error(`${file.fieldname} must be a valid video file (MP4, WebM, MOV, MKV).`));
  }

  return cb(new Error(`Unexpected upload field: ${file.fieldname}`));
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024, // 2GB per file
  },
});

export const uploadMovieFiles = upload.fields([
  { name: 'poster', maxCount: 1 },
  { name: 'video480p', maxCount: 1 },
  { name: 'video720p', maxCount: 1 },
  { name: 'video1080p', maxCount: 1 },
]);
