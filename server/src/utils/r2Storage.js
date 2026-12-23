import crypto from 'crypto';
import path from 'path';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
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

export async function createPresignedUploadUrl({ filename, contentType, folder = 'videos' }) {
  const config = getR2Config();

  if (!config.accountId || !config.accessKeyId || !config.secretAccessKey || !config.bucketName) {
    const err = new Error(
      'Cloudflare R2 environment variables (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) are required.'
    );
    err.statusCode = 500;
    throw err;
  }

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
  const basePublicUrl =
    config.publicUrl || `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucketName}`;
  const publicUrl = `${basePublicUrl}/${key}`;

  return {
    uploadUrl,
    publicUrl,
    key,
  };
}

export async function deleteR2ObjectByUrl(storedUrl) {
  try {
    if (!isRemoteUrl(storedUrl) || !hasRealR2Credentials()) return;
    const config = getR2Config();
    const prefix = `${config.publicUrl}/`;
    if (!storedUrl.startsWith(prefix)) return;

    const key = decodeURIComponent(storedUrl.slice(prefix.length));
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
