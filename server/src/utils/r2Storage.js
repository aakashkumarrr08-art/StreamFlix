import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const ALLOWED_FOLDERS = new Set(['videos', 'posters']);

export function isRemoteUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

function getR2Config() {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (process.env.R2_BUCKET_NAME || '').trim();
  const publicUrl = (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');

  return { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl };
}

function createR2Client(config) {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    // Avoid adding unsigned/unsupported CRC32 checksum params on browser PUT requests
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

function sanitizeFilename(filename) {
  const base = path.basename(String(filename || 'file')).trim();
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || `upload-${Date.now()}`;
}

export function hasRealR2Credentials() {
  const cfg = getR2Config();
  return Boolean(
    cfg.accountId &&
      cfg.accessKeyId &&
      cfg.accessKeyId !== 'YOUR_ACCESS_KEY_ID' &&
      cfg.secretAccessKey &&
      cfg.secretAccessKey !== 'YOUR_SECRET_ACCESS_KEY' &&
      cfg.bucketName &&
      cfg.publicUrl
  );
}

function assertR2Config(config) {
  if (!config.accountId || !config.accessKeyId || !config.secretAccessKey || !config.bucketName) {
    const err = new Error(
      'Cloudflare R2 environment variables (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) are required.'
    );
    err.statusCode = 500;
    throw err;
  }
}

function buildR2PublicUrl(config, key) {
  const basePublicUrl =
    config.publicUrl || `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucketName}`;
  return `${basePublicUrl}/${key}`;
}

export function extractR2KeyFromUrl(storedUrl) {
  if (!isRemoteUrl(storedUrl)) return null;
  const config = getR2Config();
  const cleanUrl = storedUrl.trim();

  if (config.publicUrl) {
    const prefix = `${config.publicUrl}/`;
    if (cleanUrl.startsWith(prefix)) {
      return decodeURIComponent(cleanUrl.slice(prefix.length).split('?')[0]) || null;
    }
  }

  const s3Prefix = `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucketName}/`;
  if (config.accountId && config.bucketName && cleanUrl.startsWith(s3Prefix)) {
    return decodeURIComponent(cleanUrl.slice(s3Prefix.length).split('?')[0]) || null;
  }

  return null;
}

export async function createPresignedUploadUrl({ filename, contentType, folder = 'videos' }) {
  const config = getR2Config();
  assertR2Config(config);

  const targetFolder = ALLOWED_FOLDERS.has(folder) ? folder : 'videos';
  const safeName = sanitizeFilename(filename);
  const key = `${targetFolder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeName}`;

  const client = createR2Client(config);
  const command = new PutObjectCommand({
    Bucket: config.bucketName,
    Key: key,
    ContentType: contentType || 'application/octet-stream',
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 3600 });
  const publicUrl = buildR2PublicUrl(config, key);

  return {
    uploadUrl,
    publicUrl,
    key,
  };
}

/**
 * Downloads an R2 (or remote HTTP/HTTPS) object to a local file path using streaming I/O.
 * Prefers authenticated S3 GetObject when R2 credentials are available, with HTTP fetch fallback.
 */
export async function downloadR2ObjectToFile(storedUrl, destAbsPath) {
  await fs.promises.mkdir(path.dirname(destAbsPath), { recursive: true });

  const config = getR2Config();
  const key = extractR2KeyFromUrl(storedUrl);

  try {
    if (key && hasRealR2Credentials()) {
      try {
        const client = createR2Client(config);
        const response = await client.send(
          new GetObjectCommand({
            Bucket: config.bucketName,
            Key: key,
          })
        );
        if (response?.Body) {
          await pipeline(response.Body, fs.createWriteStream(destAbsPath));
          return destAbsPath;
        }
      } catch (s3Err) {
        console.warn(`R2 GetObject fallback to public URL for ${key}:`, s3Err.message);
      }
    }

    const response = await fetch(storedUrl);
    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status} while downloading ${storedUrl}`);
    }
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(destAbsPath));
    return destAbsPath;
  } catch (err) {
    await fs.promises.unlink(destAbsPath).catch(() => {});
    throw err;
  }
}

/**
 * Streams a local file from disk directly to Cloudflare R2 using multipart upload.
 */
export async function uploadFileToR2FromDisk({
  absPath,
  filename,
  folder = 'videos',
  contentType = 'video/mp4',
  key: explicitKey,
}) {
  const config = getR2Config();
  assertR2Config(config);

  const targetFolder = ALLOWED_FOLDERS.has(folder) ? folder : 'videos';
  const safeName = sanitizeFilename(filename || path.basename(absPath));
  const key =
    explicitKey ||
    `${targetFolder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeName}`;

  const client = createR2Client(config);
  const upload = new Upload({
    client,
    params: {
      Bucket: config.bucketName,
      Key: key,
      Body: fs.createReadStream(absPath),
      ContentType: contentType,
    },
    queueSize: 4,
    partSize: 10 * 1024 * 1024,
    leavePartsOnError: false,
  });

  await upload.done();
  return {
    key,
    publicUrl: buildR2PublicUrl(config, key),
  };
}

export async function deleteR2ObjectByUrl(storedUrl) {
  try {
    if (!isRemoteUrl(storedUrl) || !hasRealR2Credentials()) return;
    const config = getR2Config();
    const key = extractR2KeyFromUrl(storedUrl);
    if (!key) return;

    const client = createR2Client(config);
    await client.send(
      new DeleteObjectCommand({
        Bucket: config.bucketName,
        Key: key,
      })
    );
  } catch (err) {
    console.warn(`Failed to delete R2 object ${storedUrl}:`, err.message);
  }
}
