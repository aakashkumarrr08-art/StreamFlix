import {
  isRemoteUrl,
  hasRealR2Credentials,
  extractR2KeyFromUrl,
  getR2BucketUsageBytes,
  getR2FailoverThresholdBytes,
  createPresignedUploadUrl,
  downloadR2ObjectToFile,
  uploadFileToR2FromDisk,
  deleteR2ObjectByUrl,
} from './r2Storage.js';
import {
  B2_PRESIGNED_GET_TTL_SECONDS,
  hasRealB2Credentials,
  extractB2KeyFromUrl,
  createB2PresignedGetUrl,
  createB2PresignedUploadUrl,
  downloadB2ObjectToFile,
  uploadFileToB2FromDisk,
  deleteB2Object,
} from './b2Storage.js';

export async function chooseUploadProvider() {
  const usageBytes = await getR2BucketUsageBytes();
  const thresholdBytes = getR2FailoverThresholdBytes();

  if (usageBytes >= thresholdBytes && hasRealB2Credentials()) {
    return 'b2';
  }
  return 'r2';
}

export async function createRoutedPresignedUploadUrl({
  filename,
  contentType,
  folder = 'videos',
}) {
  const provider = await chooseUploadProvider();
  if (provider === 'b2') {
    return createB2PresignedUploadUrl({ filename, contentType, folder });
  }

  const r2Result = await createPresignedUploadUrl({ filename, contentType, folder });
  return {
    ...r2Result,
    storageProvider: 'r2',
  };
}

export async function uploadDiskFileToActiveStorage({
  absPath,
  filename,
  folder = 'videos',
  contentType = 'video/mp4',
}) {
  const provider = await chooseUploadProvider();
  if (provider === 'b2') {
    const res = await uploadFileToB2FromDisk({
      absPath,
      filename,
      folder,
      contentType,
    });
    return {
      key: res.key,
      publicUrl: res.publicUrl,
      storedValue: res.key,
      storageProvider: 'b2',
    };
  }

  const res = await uploadFileToR2FromDisk({
    absPath,
    filename,
    folder,
    contentType,
  });
  return {
    key: res.key,
    publicUrl: res.publicUrl,
    storedValue: res.publicUrl,
    storageProvider: 'r2',
  };
}

export function detectStoredAssetProvider(storedValue, fallbackProvider = 'r2') {
  if (!storedValue || typeof storedValue !== 'string') return null;
  const clean = storedValue.trim();
  if (!clean) return null;

  if (clean.startsWith('/uploads/')) return 'local';
  if (extractR2KeyFromUrl(clean)) return 'r2';
  if (extractB2KeyFromUrl(clean)) return 'b2';
  if (isRemoteUrl(clean)) return 'r2';

  return fallbackProvider === 'b2' ? 'b2' : 'r2';
}

export function canonicalizeAssetIdentifier(storedValue, fallbackProvider = 'r2') {
  if (!storedValue || typeof storedValue !== 'string') {
    return { value: null, provider: null };
  }
  const clean = storedValue.trim();
  if (!clean) {
    return { value: null, provider: null };
  }

  if (clean.startsWith('/uploads/')) {
    return { value: clean, provider: 'local' };
  }

  const b2Key = extractB2KeyFromUrl(clean);
  if (b2Key) {
    return { value: b2Key, provider: 'b2' };
  }

  if (extractR2KeyFromUrl(clean) || isRemoteUrl(clean)) {
    return { value: clean, provider: 'r2' };
  }

  return {
    value: clean,
    provider: fallbackProvider === 'b2' ? 'b2' : 'r2',
  };
}

export async function downloadRemoteObjectToFile(
  storedValue,
  destAbsPath,
  { storageProvider = 'r2', fieldProvider = null } = {}
) {
  const actualProvider = detectStoredAssetProvider(
    storedValue,
    fieldProvider || storageProvider
  );
  if (actualProvider === 'b2') {
    return downloadB2ObjectToFile(storedValue, destAbsPath);
  }
  return downloadR2ObjectToFile(storedValue, destAbsPath);
}

export async function deleteRemoteAsset(
  storedValue,
  { storageProvider = 'r2', fieldProvider = null } = {}
) {
  const actualProvider = detectStoredAssetProvider(
    storedValue,
    fieldProvider || storageProvider
  );
  if (actualProvider === 'b2') {
    await deleteB2Object(storedValue);
    return;
  }
  if (actualProvider === 'r2') {
    await deleteR2ObjectByUrl(storedValue);
  }
}

export async function resolveAssetPlaybackUrl(
  storedValue,
  fallbackProvider = 'r2',
  fieldProvider = null
) {
  if (!storedValue || typeof storedValue !== 'string') return storedValue;
  const effectiveProvider = detectStoredAssetProvider(
    storedValue,
    fieldProvider || fallbackProvider
  );
  if (effectiveProvider === 'b2' && hasRealB2Credentials()) {
    return createB2PresignedGetUrl(storedValue, B2_PRESIGNED_GET_TTL_SECONDS);
  }
  return storedValue;
}

export function readFieldProvidersMap(doc) {
  const raw = doc?.fieldProviders;
  if (!raw) return {};
  if (typeof raw.entries === 'function') {
    return Object.fromEntries(raw.entries());
  }
  if (typeof raw === 'object') {
    return { ...raw };
  }
  return {};
}

function hasAnyB2Reference(rawDoc, docProvider, fieldProviders) {
  if (docProvider === 'b2') return true;
  if (Object.values(fieldProviders).some((p) => p === 'b2')) return true;

  const topCandidates = [
    rawDoc?.posterPath,
    rawDoc?.backdropUrl,
    rawDoc?.videoQualities?.['480p'],
    rawDoc?.videoQualities?.['720p'],
    rawDoc?.videoQualities?.['1080p'],
  ];
  if (topCandidates.some((v) => Boolean(extractB2KeyFromUrl(v)))) {
    return true;
  }

  for (const season of rawDoc?.seasons || []) {
    for (const ep of season?.episodes || []) {
      if (ep?.storageProvider === 'b2') return true;
      const epFp = readFieldProvidersMap(ep);
      if (Object.values(epFp).some((p) => p === 'b2')) return true;
      if (
        extractB2KeyFromUrl(ep?.thumbnailUrl) ||
        extractB2KeyFromUrl(ep?.videoUrl) ||
        extractB2KeyFromUrl(ep?.videoQualities?.['480p']) ||
        extractB2KeyFromUrl(ep?.videoQualities?.['720p']) ||
        extractB2KeyFromUrl(ep?.videoQualities?.['1080p'])
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Resolves any Backblaze B2 object keys/URLs in a serialized movie/series payload
 * to short-lived (6-hour) S3 Presigned GET URLs, while leaving existing R2 public
 * URLs and local /uploads paths completely untouched.
 */
export async function hydrateSerializedMovieUrls(serialized, rawDoc) {
  if (!serialized || !rawDoc) return serialized;

  const docProvider = rawDoc.storageProvider || 'r2';
  const fieldProviders = readFieldProvidersMap(rawDoc);

  // Zero-overhead fast path for existing/default R2 records
  if (!hasAnyB2Reference(rawDoc, docProvider, fieldProviders)) {
    return serialized;
  }

  const hydrated = { ...serialized };

  const [nextPoster, nextBackdrop] = await Promise.all([
    resolveAssetPlaybackUrl(hydrated.posterPath, docProvider, fieldProviders.posterPath),
    hydrated.backdropUrl !== undefined
      ? resolveAssetPlaybackUrl(hydrated.backdropUrl, docProvider, fieldProviders.backdropUrl)
      : Promise.resolve(undefined),
  ]);

  hydrated.posterPath = nextPoster;
  if (nextBackdrop !== undefined) {
    hydrated.backdropUrl = nextBackdrop;
  }

  if (hydrated.videoQualities && typeof hydrated.videoQualities === 'object') {
    const [q480, q720, q1080] = await Promise.all([
      resolveAssetPlaybackUrl(
        hydrated.videoQualities['480p'],
        docProvider,
        fieldProviders['videoQualities.480p']
      ),
      resolveAssetPlaybackUrl(
        hydrated.videoQualities['720p'],
        docProvider,
        fieldProviders['videoQualities.720p']
      ),
      resolveAssetPlaybackUrl(
        hydrated.videoQualities['1080p'],
        docProvider,
        fieldProviders['videoQualities.1080p']
      ),
    ]);
    hydrated.videoQualities = {
      '480p': q480,
      '720p': q720,
      '1080p': q1080,
    };
  }

  if (Array.isArray(hydrated.seasons)) {
    hydrated.seasons = await Promise.all(
      hydrated.seasons.map(async (season) => {
        const plainSeason =
          typeof season?.toObject === 'function' ? season.toObject() : { ...season };
        plainSeason.episodes = await Promise.all(
          (plainSeason.episodes || []).map(async (ep) => {
            const plainEp = typeof ep?.toObject === 'function' ? ep.toObject() : { ...ep };
            const epProvider = plainEp.storageProvider || docProvider;
            const epFp = readFieldProvidersMap(plainEp);

            const [thumb, vidUrl, q480, q720, q1080] = await Promise.all([
              resolveAssetPlaybackUrl(plainEp.thumbnailUrl, epProvider, epFp.thumbnailUrl),
              resolveAssetPlaybackUrl(plainEp.videoUrl, epProvider, epFp.videoUrl),
              resolveAssetPlaybackUrl(
                plainEp.videoQualities?.['480p'],
                epProvider,
                epFp['videoQualities.480p']
              ),
              resolveAssetPlaybackUrl(
                plainEp.videoQualities?.['720p'],
                epProvider,
                epFp['videoQualities.720p']
              ),
              resolveAssetPlaybackUrl(
                plainEp.videoQualities?.['1080p'],
                epProvider,
                epFp['videoQualities.1080p']
              ),
            ]);

            plainEp.thumbnailUrl = thumb;
            plainEp.videoUrl = vidUrl;
            plainEp.videoQualities = {
              '480p': q480,
              '720p': q720,
              '1080p': q1080,
            };
            return plainEp;
          })
        );
        return plainSeason;
      })
    );
  }

  return hydrated;
}

/**
 * Given a flat map of fieldPath -> { value, provider } for a movie/episode,
 * computes overall storageProvider ('r2' | 'b2') and minimal fieldProviders map
 * (only stored when a document mixes providers).
 */
export function resolveEntityProviderMetadata(entries) {
  const providers = entries
    .map((e) => e.provider)
    .filter((p) => p === 'r2' || p === 'b2');

  const hasB2 = providers.includes('b2');
  const hasR2 = providers.includes('r2');

  const storageProvider = hasB2 && !hasR2 ? 'b2' : 'r2';
  const fieldProviders = {};

  for (const { field, provider } of entries) {
    if ((provider === 'r2' || provider === 'b2' || provider === 'local') && provider !== storageProvider) {
      fieldProviders[field] = provider;
    }
  }

  return {
    storageProvider,
    fieldProviders: Object.keys(fieldProviders).length > 0 ? fieldProviders : undefined,
  };
}
