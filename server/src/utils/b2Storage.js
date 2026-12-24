import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { isRemoteUrl, sanitizeFilename } from './r2Storage.js';

const ALLOWED_FOLDERS = new Set(['videos', 'posters']);
export const B2_PRESIGNED_GET_TTL_SECONDS = 6 * 60 * 60; // 21600s (6 hours)

let cachedB2Client = { fingerprint: '', client: null };

export function getB2Config() {
  const bucketName = (process.env.B2_BUCKET_NAME || '').trim();
  const endpoint = (process.env.B2_ENDPOINT || '').trim().replace(/\/+$/, '');
  const region = (process.env.B2_REGION || '').trim();
  const accessKeyId = (process.env.B2_KEY_ID || '').trim();
  const secretAccessKey = (process.env.B2_APPLICATION_KEY || '').trim();

  return { bucketName, endpoint, region, accessKeyId, secretAccessKey };
}

function isPlaceholderValue(value) {
  if (!value) return true;
  return /^<.*>$/.test(value) || /^YOUR_/i.test(value);
}

export function hasRealB2Credentials() {
  const cfg = getB2Config();
  return Boolean(
    cfg.bucketName &&
      cfg.endpoint &&
      cfg.region &&
      !isPlaceholderValue(cfg.accessKeyId) &&
      !isPlaceholderValue(cfg.secretAccessKey)
  );
}

function assertB2Config(config) {
  if (
    !config.bucketName ||
    !config.endpoint ||
    !config.region ||
    isPlaceholderValue(config.accessKeyId) ||
    isPlaceholderValue(config.secretAccessKey)
  ) {
    const err = new Error(
      'Backblaze B2 environment variables (B2_BUCKET_NAME, B2_ENDPOINT, B2_REGION, B2_KEY_ID, B2_APPLICATION_KEY) are not configured.'
    );
    err.statusCode = 500;
    throw err;
  }
}

function createB2Client(config) {
  const fingerprint = `${config.endpoint}|${config.region}|${config.accessKeyId}|${config.secretAccessKey}`;
  if (cachedB2Client.client && cachedB2Client.fingerprint === fingerprint) {
    return cachedB2Client.client;
  }

  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });

  cachedB2Client = { fingerprint, client };
  return client;
}

export function buildB2ObjectUrl(config, key) {
  return `${config.endpoint}/${config.bucketName}/${key}`;
}

export function extractB2KeyFromUrl(storedValue) {
  if (!storedValue || typeof storedValue !== 'string') return null;
  const clean = storedValue.trim();

  if (clean.startsWith('b2://')) {
    return clean.slice('b2://'.length).replace(/^\/+/, '').split('?')[0] || null;
  }

  if (!isRemoteUrl(clean)) return null;

  const config = getB2Config();
  try {
    const parsed = new URL(clean);
    const endpointHost = config.endpoint ? new URL(config.endpoint).hostname : '';
    const cleanPath = parsed.pathname.replace(/^\/+/, '');

    // Path-style URL: https://s3.eu-central-003.backblazeb2.com/<bucket>/<key>
    if (
      config.bucketName &&
      (parsed.hostname === endpointHost || parsed.hostname.endsWith('.backblazeb2.com'))
    ) {
      const bucketPrefix = `${config.bucketName}/`;
      if (cleanPath.startsWith(bucketPrefix)) {
        const key = decodeURIComponent(cleanPath.slice(bucketPrefix.length));
        return key || null;
      }
      // Virtual-host style URL: https://<bucket>.s3.<region>.backblazeb2.com/<key>
      if (parsed.hostname.startsWith(`${config.bucketName}.`)) {
        const key = decodeURIComponent(cleanPath);
        return key || null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function resolveB2Key(keyOrUrl) {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') return null;
  const extracted = extractB2KeyFromUrl(keyOrUrl);
  if (extracted) return extracted;

  const trimmed = keyOrUrl.trim();
  if (!trimmed || trimmed.startsWith('/') || isRemoteUrl(trimmed)) return null;
  return trimmed;
}

export async function createB2PresignedGetUrl(
  keyOrUrl,
  expiresIn = B2_PRESIGNED_GET_TTL_SECONDS
) {
  const config = getB2Config();
  assertB2Config(config);

  const key = resolveB2Key(keyOrUrl);
  if (!key) return keyOrUrl;

  const client = createB2Client(config);
  const command = new GetObjectCommand({
    Bucket: config.bucketName,
    Key: key,
  });

  return getSignedUrl(client, command, { expiresIn });
}

export async function createB2PresignedUploadUrl({
  filename,
  contentType,
  folder = 'videos',
}) {
  const config = getB2Config();
  assertB2Config(config);

  const targetFolder = ALLOWED_FOLDERS.has(folder) ? folder : 'videos';
  const safeName = sanitizeFilename(filename);
  const key = `${targetFolder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeName}`;

  const client = createB2Client(config);
  const putCommand = new PutObjectCommand({
    Bucket: config.bucketName,
    Key: key,
    ContentType: contentType || 'application/octet-stream',
  });

  const [uploadUrl, previewGetUrl] = await Promise.all([
    getSignedUrl(client, putCommand, { expiresIn: 3600 }),
    getSignedUrl(
      client,
      new GetObjectCommand({ Bucket: config.bucketName, Key: key }),
      { expiresIn: B2_PRESIGNED_GET_TTL_SECONDS }
    ),
  ]);

  return {
    uploadUrl,
    // Temporary 6h presigned URL lets upload previews render immediately on private B2;
    // backend save handlers strip query params and record the clean B2 key in MongoDB.
    publicUrl: previewGetUrl,
    key,
    storageProvider: 'b2',
  };
}

export async function downloadB2ObjectToFile(keyOrUrl, destAbsPath) {
  const config = getB2Config();
  assertB2Config(config);

  const key = resolveB2Key(keyOrUrl);
  if (!key) {
    throw new Error(`Invalid Backblaze B2 object reference: ${keyOrUrl}`);
  }

  await fs.promises.mkdir(path.dirname(destAbsPath), { recursive: true });

  try {
    const client = createB2Client(config);
    const response = await client.send(
      new GetObjectCommand({
        Bucket: config.bucketName,
        Key: key,
      })
    );
    if (!response?.Body) {
      throw new Error(`Empty body returned for Backblaze B2 key: ${key}`);
    }
    await pipeline(response.Body, fs.createWriteStream(destAbsPath));
    return destAbsPath;
  } catch (err) {
    await fs.promises.unlink(destAbsPath).catch(() => {});
    throw err;
  }
}

export async function uploadFileToB2FromDisk({
  absPath,
  filename,
  folder = 'videos',
  contentType = 'video/mp4',
  key: explicitKey,
}) {
  const config = getB2Config();
  assertB2Config(config);

  const targetFolder = ALLOWED_FOLDERS.has(folder) ? folder : 'videos';
  const safeName = sanitizeFilename(filename || path.basename(absPath));
  const key =
    explicitKey ||
    `${targetFolder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeName}`;

  const client = createB2Client(config);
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
    publicUrl: buildB2ObjectUrl(config, key),
    storageProvider: 'b2',
  };
}

export async function deleteB2Object(keyOrUrl) {
  try {
    if (!hasRealB2Credentials()) return;
    const config = getB2Config();
    const key = resolveB2Key(keyOrUrl);
    if (!key) return;

    const client = createB2Client(config);
    await client.send(
      new DeleteObjectCommand({
        Bucket: config.bucketName,
        Key: key,
      })
    );
  } catch (err) {
    console.warn(`Failed to delete B2 object ${keyOrUrl}:`, err.message);
  }
}
