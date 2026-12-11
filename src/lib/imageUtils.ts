import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import { auth, storage, storageBucketName, isFirebaseConfigured } from './firebase';
import { emitSessionExpired } from './sessionCleanup';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_FILE_BYTES = 12 * 1024 * 1024; // 12 MB raw before client resize/compress
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB hard ceiling matching storage.rules
const TARGET_MAX_UPLOAD_BYTES = 300 * 1024; // 300 KB compressed target

export function validateImageFile(file: File): string | null {
  const mime = (file.type || '').toLowerCase();
  const extOk = /\.(jpe?g|png|webp)$/i.test(file.name);
  if (!ALLOWED_IMAGE_TYPES.has(mime) && !extOk) {
    return 'That file is the wrong type. Choose a JPG, PNG, or WebP image.';
  }
  if (file.size === 0) {
    return 'That image file appears to be empty.';
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    return 'That file is too large (over 12 MB). Pick a smaller photo.';
  }
  return null;
}

export function isCloudinaryConfigured(): boolean {
  const cloud = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
  const preset = (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();
  return Boolean(cloud && preset);
}

interface StorageErrorShape {
  code?: string;
  message?: string;
  serverResponse?: string;
}

/**
 * Maps every Firebase Storage error code to a clear, user-friendly explanation
 * while logging the real code and server response to console.error for debugging.
 */
export function mapStorageError(err: unknown): {
  code: string;
  rawMessage: string;
  friendlyMessage: string;
  shouldFallbackToCloudinary: boolean;
} {
  const e = (err || {}) as StorageErrorShape;
  const code = String(e.code || (err instanceof Error && err.message.startsWith('storage/') ? err.message : '') || 'storage/unknown');
  const rawMessage = e.message || (err instanceof Error ? err.message : 'Unknown storage error');
  const serverResponse = e.serverResponse || '';

  console.error('[Firebase Storage Upload Error]', {
    code,
    message: rawMessage,
    serverResponse: serverResponse || undefined,
    bucket: storageBucketName || '(unset)',
    rawError: err,
  });

  switch (code) {
    case 'storage/unauthenticated':
      return {
        code,
        rawMessage,
        friendlyMessage: 'Your login session is not ready. Please log in again and retry.',
        shouldFallbackToCloudinary: false,
      };
    case 'storage/unauthorized':
      return {
        code,
        rawMessage,
        friendlyMessage: "You don't have permission to upload. Please log in again (or confirm Firebase Storage rules are published).",
        shouldFallbackToCloudinary: true,
      };
    case 'storage/bucket-not-found':
    case 'storage/project-not-found':
    case 'storage/not-configured':
      return {
        code,
        rawMessage,
        friendlyMessage: "Storage isn't set up for this app yet. Check VITE_FIREBASE_STORAGE_BUCKET in your environment.",
        shouldFallbackToCloudinary: true,
      };
    case 'storage/quota-exceeded':
      return {
        code,
        rawMessage,
        friendlyMessage: 'Storage quota has been reached for this app. Try again later.',
        shouldFallbackToCloudinary: true,
      };
    case 'storage/retry-limit-exceeded':
    case 'storage/timeout':
      return {
        code,
        rawMessage,
        friendlyMessage: 'Upload took too long. Check your network (or Storage bucket CORS setup) and try again.',
        shouldFallbackToCloudinary: true,
      };
    case 'storage/canceled':
      return {
        code,
        rawMessage,
        friendlyMessage: 'Upload was canceled. Please try again.',
        shouldFallbackToCloudinary: false,
      };
    case 'storage/invalid-argument':
    case 'storage/invalid-format':
    case 'storage/invalid-checksum':
    case 'storage/server-file-wrong-size':
    case 'storage/file-too-large':
      return {
        code,
        rawMessage,
        friendlyMessage: 'That file is too large or the wrong type. Choose a JPG, PNG, or WebP image under 2 MB.',
        shouldFallbackToCloudinary: false,
      };
    case 'storage/object-not-found':
      return {
        code,
        rawMessage,
        friendlyMessage: 'The uploaded image could not be found in Storage. Please try uploading again.',
        shouldFallbackToCloudinary: true,
      };
    case 'storage/unknown':
    default: {
      const lower = `${rawMessage} ${serverResponse}`.toLowerCase();
      if (lower.includes('cors') || lower.includes('preflight') || lower.includes('network')) {
        return {
          code,
          rawMessage,
          friendlyMessage: 'Upload was blocked by network or Storage CORS settings. Apply cors.json to your bucket or check your connection.',
          shouldFallbackToCloudinary: true,
        };
      }
      if (lower.includes('404') || lower.includes('not found') || lower.includes('bucket')) {
        return {
          code,
          rawMessage,
          friendlyMessage: "Storage isn't set up for this app yet. Verify Firebase Storage is enabled and VITE_FIREBASE_STORAGE_BUCKET is correct.",
          shouldFallbackToCloudinary: true,
        };
      }
      if (lower.includes('403') || lower.includes('permission') || lower.includes('unauthorized')) {
        return {
          code,
          rawMessage,
          friendlyMessage: "You don't have permission to upload. Please log in again and make sure Storage rules are published.",
          shouldFallbackToCloudinary: true,
        };
      }
      return {
        code,
        rawMessage,
        friendlyMessage: `Upload failed (${code}). Check your internet connection and Firebase Storage bucket settings.`,
        shouldFallbackToCloudinary: true,
      };
    }
  }
}

function makeStorageError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

/**
 * Ensures Firebase Auth has finished initializing, auth.currentUser exists,
 * and a valid ID token is available before sending any authenticated upload.
 */
async function ensureAuthReadyForUpload(): Promise<string> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  const user = auth.currentUser;
  if (!user) {
    throw makeStorageError(
      'storage/unauthenticated',
      'No signed-in Firebase user is available for upload.'
    );
  }
  try {
    const token = await user.getIdToken();
    if (!token) {
      throw makeStorageError('storage/unauthenticated', 'Missing Firebase ID token.');
    }
    return user.uid;
  } catch (err: unknown) {
    const authCode = (err as { code?: string })?.code || '';
    console.error('[imageUtils] Failed to fetch Firebase ID token before upload:', authCode, err);
    if (
      authCode === 'auth/user-token-expired' ||
      authCode === 'auth/invalid-user-token' ||
      authCode === 'auth/user-disabled' ||
      authCode === 'auth/id-token-revoked'
    ) {
      emitSessionExpired('Your session expired. Please sign in again.');
    }
    throw makeStorageError(
      'storage/unauthenticated',
      'Your authentication token is invalid or expired.'
    );
  }
}

export async function compressImageFile(
  file: File,
  maxWidth = 1200,
  quality = 0.8
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, maxWidth / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Image compression failed'));
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read image file'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Image export failed'));
      },
      'image/jpeg',
      quality
    );
  });
}

export interface CropOptions {
  outputWidth: number;
  outputHeight: number;
  zoom: number;
  /** Normalized pan offset in output pixels (-1 to +1 fraction of frame) */
  offsetXFraction: number;
  offsetYFraction: number;
  initialQuality?: number;
  maxBytes?: number;
}

export async function cropAndCompressImage(
  imageSrc: string,
  opts: CropOptions
): Promise<Blob> {
  const {
    outputWidth,
    outputHeight,
    zoom,
    offsetXFraction,
    offsetYFraction,
    initialQuality = 0.8,
    maxBytes = TARGET_MAX_UPLOAD_BYTES,
  } = opts;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unable to load image for cropping.'));
    el.src = imageSrc;
  });

  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported in this browser.');

  ctx.fillStyle = '#0D1117';
  ctx.fillRect(0, 0, outputWidth, outputHeight);

  const baseScale = Math.max(outputWidth / img.width, outputHeight / img.height);
  const drawW = img.width * baseScale * zoom;
  const drawH = img.height * baseScale * zoom;
  const dx = (outputWidth - drawW) / 2 + offsetXFraction * outputWidth;
  const dy = (outputHeight - drawH) / 2 + offsetYFraction * outputHeight;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, dx, dy, drawW, drawH);

  // Start around 80% quality and step down until strictly under 300 KB
  let quality = initialQuality;
  let blob = await canvasToBlob(canvas, quality);
  while (blob.size > maxBytes && quality > 0.45) {
    quality = Math.max(0.42, Number((quality - 0.08).toFixed(2)));
    blob = await canvasToBlob(canvas, quality);
  }
  return blob;
}

export async function cropSquareImage(
  imageSrc: string,
  zoom: number,
  offsetX: number,
  offsetY: number,
  outputSize = 512
): Promise<Blob> {
  return cropAndCompressImage(imageSrc, {
    outputWidth: outputSize,
    outputHeight: outputSize,
    zoom,
    offsetXFraction: offsetX / 400,
    offsetYFraction: offsetY / 400,
  });
}

async function uploadToFirebaseStorage(
  path: string,
  blob: Blob,
  onProgress?: (pct: number) => void,
  timeoutMs = 28000
): Promise<string> {
  if (!isFirebaseConfigured || !storageBucketName) {
    throw makeStorageError(
      'storage/not-configured',
      'VITE_FIREBASE_STORAGE_BUCKET is missing from environment variables.'
    );
  }

  if (blob.size > MAX_UPLOAD_BYTES) {
    throw makeStorageError(
      'storage/file-too-large',
      `File size ${blob.size} exceeds 2 MB limit.`
    );
  }

  const contentType = blob.type || 'image/jpeg';
  if (!ALLOWED_IMAGE_TYPES.has(contentType.toLowerCase())) {
    throw makeStorageError(
      'storage/invalid-format',
      `Unsupported image MIME type: ${contentType}`
    );
  }

  // Wait for auth.currentUser and verify ID token before attempting Storage upload
  await ensureAuthReadyForUpload();

  const storageRef = ref(storage, path);

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(stallTimer);
      window.clearTimeout(overallTimer);
      reject(err);
    };
    const finishResolve = (url: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(stallTimer);
      window.clearTimeout(overallTimer);
      resolve(url);
    };

    const task = uploadBytesResumable(storageRef, blob, {
      contentType,
      cacheControl: 'public, max-age=3600',
    });

    // Guard 1: Initial stall timeout (catches CORS / unconfigured bucket fast)
    let transferredBytes = 0;
    const stallTimer = window.setTimeout(() => {
      if (transferredBytes === 0) {
        try {
          task.cancel();
        } catch {
          // ignore
        }
        finishReject(
          makeStorageError(
            'storage/timeout',
            'Upload stalled at 0 bytes for 12s (likely CORS, disabled bucket, or offline).'
          )
        );
      }
    }, 12000);

    // Guard 2: Overall upload timeout
    const overallTimer = window.setTimeout(() => {
      try {
        task.cancel();
      } catch {
        // ignore
      }
      finishReject(
        makeStorageError(
          'storage/retry-limit-exceeded',
          `Upload did not complete within ${Math.round(timeoutMs / 1000)} seconds.`
        )
      );
    }, timeoutMs);

    task.on(
      'state_changed',
      (snapshot) => {
        transferredBytes = snapshot.bytesTransferred;
        if (snapshot.totalBytes > 0) {
          const pct = Math.min(
            95,
            Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 95)
          );
          onProgress?.(pct);
        }
      },
      (err) => {
        finishReject(err);
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          onProgress?.(100);
          finishResolve(url);
        } catch (err) {
          finishReject(err);
        }
      }
    );
  });
}

async function uploadToCloudinary(
  blob: Blob,
  folder: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  const cloudName = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
  const uploadPreset = (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();
  if (!cloudName || !uploadPreset) {
    throw new Error('Cloudinary fallback is not configured.');
  }

  return new Promise<string>((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', blob, 'upload.jpg');
    formData.append('upload_preset', uploadPreset);
    formData.append('folder', folder);

    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`
    );
    xhr.timeout = 25000;

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(95, Math.round((ev.loaded / ev.total) * 95));
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
          onProgress?.(100);
          resolve(String(data.secure_url));
        } else {
          console.error('[Cloudinary Upload Error]', xhr.status, data);
          reject(
            new Error(
              data?.error?.message
                ? `Backup image host rejected upload: ${data.error.message}`
                : `Backup image upload failed (HTTP ${xhr.status}).`
            )
          );
        }
      } catch (err) {
        console.error('[Cloudinary Parse Error]', err);
        reject(new Error('Invalid response from backup image upload service.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading to backup image host.'));
    xhr.ontimeout = () => reject(new Error('Upload took too long, check your network and try again.'));
    xhr.send(formData);
  });
}

export interface UploadResult {
  url: string;
  provider: 'firebase' | 'cloudinary';
}

export async function uploadImageWithProgress(
  path: string,
  blob: Blob,
  onProgress?: (pct: number) => void
): Promise<UploadResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('You appear to be offline. Check your network and try again.');
  }

  onProgress?.(5);
  try {
    const url = await uploadToFirebaseStorage(path, blob, onProgress);
    return { url, provider: 'firebase' };
  } catch (storageErr) {
    const mapped = mapStorageError(storageErr);

    // Automatic fallback to unsigned Cloudinary preset on bucket/config/CORS/timeout failures
    if (mapped.shouldFallbackToCloudinary && isCloudinaryConfigured()) {
      console.warn(
        `[imageUtils] Firebase Storage failed (${mapped.code}); falling back to Cloudinary unsigned preset.`
      );
      try {
        onProgress?.(15);
        const folder = path.includes('cover')
          ? 'nigine/covers'
          : path.includes('avatar')
            ? 'nigine/avatars'
            : 'nigine/uploads';
        const secureUrl = await uploadToCloudinary(blob, folder, onProgress);
        return { url: secureUrl, provider: 'cloudinary' };
      } catch (cloudErr) {
        console.error('[imageUtils] Cloudinary fallback also failed:', cloudErr);
        throw new Error(
          `${mapped.friendlyMessage} (Cloudinary fallback also failed: ${
            cloudErr instanceof Error ? cloudErr.message : 'unknown error'
          })`
        );
      }
    }

    throw new Error(mapped.friendlyMessage);
  }
}

export async function uploadImageToStorage(
  path: string,
  blob: Blob,
  onProgress?: (pct: number) => void
): Promise<string> {
  const result = await uploadImageWithProgress(path, blob, onProgress);
  return result.url;
}

export interface StorageDiagnosticResult {
  ok: boolean;
  bucket: string;
  latencyMs: number;
  uploadSucceeded: boolean;
  deleteSucceeded: boolean;
  errorCode?: string;
  errorMessage?: string;
  friendlyMessage?: string;
}

/**
 * Admin diagnostic probe: uploads a tiny valid 1x1 JPEG to users/{uid}/_status_probe.jpg
 * and immediately deletes it to verify bucket config, auth token, CORS, and Storage rules end-to-end.
 */
export async function runStorageDiagnosticsUploadTest(): Promise<StorageDiagnosticResult> {
  const t0 = performance.now();
  const bucket = storageBucketName || '';
  if (!bucket) {
    return {
      ok: false,
      bucket: '(not set)',
      latencyMs: 0,
      uploadSucceeded: false,
      deleteSucceeded: false,
      errorCode: 'storage/not-configured',
      errorMessage: 'VITE_FIREBASE_STORAGE_BUCKET is empty.',
      friendlyMessage: "Storage isn't set up for this app yet.",
    };
  }

  let probeRef: ReturnType<typeof ref> | null = null;
  let uploadSucceeded = false;

  try {
    const uid = await ensureAuthReadyForUpload();

    // Generate a genuine tiny 4x4 JPEG blob via canvas (passes image/jpeg + < 2 MB rules)
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#E85D04';
      ctx.fillRect(0, 0, 4, 4);
    }
    const probeBlob = await canvasToBlob(canvas, 0.8);

    const probePath = `users/${uid}/_status_probe.jpg`;
    probeRef = ref(storage, probePath);

    await uploadToFirebaseStorage(probePath, probeBlob, undefined, 15000);
    uploadSucceeded = true;

    await deleteObject(probeRef);

    return {
      ok: true,
      bucket,
      latencyMs: Math.round(performance.now() - t0),
      uploadSucceeded: true,
      deleteSucceeded: true,
    };
  } catch (err) {
    // Best-effort cleanup if upload succeeded but delete failed
    if (uploadSucceeded && probeRef) {
      deleteObject(probeRef).catch(() => {});
    }
    const mapped = mapStorageError(err);
    return {
      ok: false,
      bucket,
      latencyMs: Math.round(performance.now() - t0),
      uploadSucceeded,
      deleteSucceeded: false,
      errorCode: mapped.code,
      errorMessage: mapped.rawMessage,
      friendlyMessage: mapped.friendlyMessage,
    };
  }
}
