import { useEffect, useState } from 'react';
import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
} from 'firebase/firestore';
import { auth, db, storage, storageBucketName, isFirebaseConfigured } from './firebase';
import { emitSessionExpired } from './sessionCleanup';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_FILE_BYTES = 12 * 1024 * 1024; // 12 MB raw before client resize/compress
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB hard ceiling matching storage.rules
const TARGET_PROFILE_MAX_BYTES = 104 * 1024; // ~104 KB JPEG binary => strictly < 150 KB data URL
const MAX_DATA_URL_BYTES = 150 * 1024; // Strictly under 150 KB base64 data URL ceiling

export type MediaKind = 'avatar' | 'cover' | 'student_id';

// In-memory + compact local cache for fs-media:// references so avatars & covers render instantly
const mediaMemoryCache = new Map<string, string>();
const mediaSubscribers = new Map<string, Set<(url: string) => void>>();

function stripQuery(src: string): string {
  const idx = src.indexOf('?');
  return idx >= 0 ? src.slice(0, idx) : src;
}

export function parseFsMediaRef(src?: string | null): { uid: string; kind: MediaKind } | null {
  if (!src || !src.startsWith('fs-media://')) return null;
  const clean = stripQuery(src).slice('fs-media://'.length);
  const parts = clean.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const [uid, kind] = parts;
  if (!uid || (kind !== 'avatar' && kind !== 'cover' && kind !== 'student_id')) return null;
  return { uid, kind };
}

function getCacheKey(uid: string, kind: MediaKind): string {
  return `${uid}/${kind}`;
}

function getLocalStorageMediaKey(uid: string, kind: MediaKind): string {
  return `nigine_media_v1_${uid}_${kind}`;
}

export function setResolvedMediaCache(src: string, dataUrl: string): void {
  const parsed = parseFsMediaRef(src);
  if (!parsed) return;
  const baseKey = getCacheKey(parsed.uid, parsed.kind);
  mediaMemoryCache.set(baseKey, dataUrl);
  mediaMemoryCache.set(src, dataUrl);

  try {
    if (typeof window !== 'undefined' && dataUrl.length <= MAX_DATA_URL_BYTES + 2048) {
      window.localStorage.setItem(getLocalStorageMediaKey(parsed.uid, parsed.kind), dataUrl);
    }
  } catch {
    // Ignore localStorage quota exceeded
  }

  const listeners = mediaSubscribers.get(baseKey);
  if (listeners) {
    listeners.forEach((cb) => cb(dataUrl));
  }
}

export function getCachedMediaSync(src?: string | null): string {
  if (!src) return '';
  const parsed = parseFsMediaRef(src);
  if (!parsed) return src;
  const baseKey = getCacheKey(parsed.uid, parsed.kind);
  const mem = mediaMemoryCache.get(src) || mediaMemoryCache.get(baseKey);
  if (mem) return mem;

  try {
    if (typeof window !== 'undefined') {
      const local = window.localStorage.getItem(getLocalStorageMediaKey(parsed.uid, parsed.kind));
      if (local) {
        mediaMemoryCache.set(baseKey, local);
        return local;
      }
    }
  } catch {
    // Ignore localStorage read failures
  }
  return '';
}

export async function resolveMediaUrl(src?: string | null): Promise<string> {
  if (!src) return '';
  const parsed = parseFsMediaRef(src);
  if (!parsed) return src;

  const baseKey = getCacheKey(parsed.uid, parsed.kind);
  const cachedExact = mediaMemoryCache.get(src);
  if (cachedExact) return cachedExact;

  try {
    const snap = await getDoc(doc(db, 'users', parsed.uid, 'media', parsed.kind));
    if (snap.exists()) {
      const dataUrl = String(snap.data()?.dataUrl || '');
      if (dataUrl) {
        setResolvedMediaCache(src, dataUrl);
        return dataUrl;
      }
    }
  } catch {
    // Fall back to cached copy if offline/transiently unavailable
  }

  return mediaMemoryCache.get(baseKey) || getCachedMediaSync(src);
}

export function useResolvedMediaUrl(src?: string | null): string {
  const [resolved, setResolved] = useState<string>(() => getCachedMediaSync(src));

  useEffect(() => {
    if (!src) {
      setResolved('');
      return;
    }

    const parsed = parseFsMediaRef(src);
    if (!parsed) {
      setResolved(src);
      return;
    }

    const baseKey = getCacheKey(parsed.uid, parsed.kind);
    const immediate = getCachedMediaSync(src);
    if (immediate) {
      setResolved(immediate);
    }

    const listener = (url: string) => setResolved(url);
    let set = mediaSubscribers.get(baseKey);
    if (!set) {
      set = new Set();
      mediaSubscribers.set(baseKey, set);
    }
    set.add(listener);

    let cancelled = false;
    void resolveMediaUrl(src).then((url) => {
      if (!cancelled && url) setResolved(url);
    });

    return () => {
      cancelled = true;
      mediaSubscribers.get(baseKey)?.delete(listener);
    };
  }, [src]);

  return resolved;
}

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

export function mapStorageError(err: unknown): {
  code: string;
  rawMessage: string;
  friendlyMessage: string;
  shouldFallbackToCloudinary: boolean;
} {
  const e = (err || {}) as StorageErrorShape;
  const code = String(
    e.code || (err instanceof Error && err.message.startsWith('storage/') ? err.message : '') || 'storage/unknown'
  );
  const rawMessage = e.message || (err instanceof Error ? err.message : 'Unknown storage error');
  const serverResponse = e.serverResponse || '';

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
        friendlyMessage: "You don't have permission to upload. Please log in again.",
        shouldFallbackToCloudinary: true,
      };
    case 'storage/bucket-not-found':
    case 'storage/project-not-found':
    case 'storage/not-configured':
      return {
        code,
        rawMessage,
        friendlyMessage: "Storage isn't set up for this app yet.",
        shouldFallbackToCloudinary: true,
      };
    case 'storage/quota-exceeded':
      return {
        code,
        rawMessage,
        friendlyMessage: 'Storage quota has been reached for this app.',
        shouldFallbackToCloudinary: true,
      };
    case 'storage/retry-limit-exceeded':
    case 'storage/timeout':
      return {
        code,
        rawMessage,
        friendlyMessage: 'Upload took too long, check your network and try again.',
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
        friendlyMessage: 'That file is too large or the wrong type. Choose a JPG, PNG, or WebP image.',
        shouldFallbackToCloudinary: false,
      };
    default:
      return {
        code,
        rawMessage,
        friendlyMessage: 'Image upload failed. Please try again.',
        shouldFallbackToCloudinary: true,
      };
  }
}

function makeStorageError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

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
  quality = 0.72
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

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode compressed image.'));
    reader.readAsDataURL(blob);
  });
}

export async function ensureBlobUnderDataUrlLimit(
  blob: Blob,
  maxWidth = 1200,
  maxHeight = 400
): Promise<{ blob: Blob; dataUrl: string }> {
  const initialDataUrl = await blobToDataUrl(blob);
  if (initialDataUrl.length <= MAX_DATA_URL_BYTES && blob.size <= TARGET_PROFILE_MAX_BYTES) {
    return { blob, dataUrl: initialDataUrl };
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to re-compress image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.7;
    let outBlob = await canvasToBlob(canvas, quality);
    let outUrl = await blobToDataUrl(outBlob);

    while ((outUrl.length > MAX_DATA_URL_BYTES || outBlob.size > TARGET_PROFILE_MAX_BYTES) && quality > 0.3) {
      quality = Math.max(0.28, Number((quality - 0.08).toFixed(2)));
      outBlob = await canvasToBlob(canvas, quality);
      outUrl = await blobToDataUrl(outBlob);
    }

    return { blob: outBlob, dataUrl: outUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface CropOptions {
  outputWidth: number;
  outputHeight: number;
  zoom: number;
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
    initialQuality = 0.7,
    maxBytes = TARGET_PROFILE_MAX_BYTES,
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

  let quality = initialQuality;
  let blob = await canvasToBlob(canvas, quality);
  while (blob.size > maxBytes && quality > 0.32) {
    quality = Math.max(0.3, Number((quality - 0.08).toFixed(2)));
    blob = await canvasToBlob(canvas, quality);
  }
  return blob;
}

export async function cropSquareImage(
  imageSrc: string,
  zoom: number,
  offsetX: number,
  offsetY: number,
  outputSize = 400
): Promise<Blob> {
  return cropAndCompressImage(imageSrc, {
    outputWidth: outputSize,
    outputHeight: outputSize,
    zoom,
    offsetXFraction: offsetX / 400,
    offsetYFraction: offsetY / 400,
    initialQuality: 0.7,
    maxBytes: TARGET_PROFILE_MAX_BYTES,
  });
}

async function uploadToFirebaseStorage(
  path: string,
  blob: Blob,
  onProgress?: (pct: number) => void,
  stallMs = 4500,
  timeoutMs = 15000
): Promise<string> {
  if (!isFirebaseConfigured || !storageBucketName) {
    throw makeStorageError(
      'storage/not-configured',
      'Storage bucket is not configured.'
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

    let transferredBytes = 0;
    const stallTimer = window.setTimeout(() => {
      if (transferredBytes === 0) {
        try {
          task.cancel();
        } catch {
          // ignore
        }
        finishReject(
          makeStorageError('storage/timeout', 'Storage bucket unreachable or CORS not configured.')
        );
      }
    }, stallMs);

    const overallTimer = window.setTimeout(() => {
      try {
        task.cancel();
      } catch {
        // ignore
      }
      finishReject(
        makeStorageError('storage/retry-limit-exceeded', 'Storage upload timed out.')
      );
    }, timeoutMs);

    task.on(
      'state_changed',
      (snapshot) => {
        transferredBytes = snapshot.bytesTransferred;
        if (snapshot.totalBytes > 0) {
          const pct = Math.min(95, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 95));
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
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`);
    xhr.timeout = 20000;

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress?.(Math.min(95, Math.round((ev.loaded / ev.total) * 95)));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
          onProgress?.(100);
          resolve(String(data.secure_url));
        } else {
          reject(new Error(data?.error?.message || `HTTP ${xhr.status}`));
        }
      } catch {
        reject(new Error('Invalid Cloudinary response'));
      }
    };

    xhr.onerror = () => reject(new Error('Cloudinary network error'));
    xhr.ontimeout = () => reject(new Error('Cloudinary timeout'));
    xhr.send(formData);
  });
}

export interface UploadResult {
  url: string;
  previewUrl?: string;
  provider: 'firebase' | 'cloudinary' | 'firestore-media';
}

/**
 * Primary reliable image upload for user avatars, covers, and student verification IDs.
 * Tries Firebase Storage (fast 4.5s stall check) -> Cloudinary (if configured) ->
 * Firestore media doc users/{uid}/media/{kind} (<150 KB compressed JPEG data URL).
 * Never fails with a Storage error when Firestore is available.
 */
export async function uploadProfileOrCoverImage(
  uid: string,
  kind: MediaKind,
  blob: Blob,
  onProgress?: (pct: number) => void
): Promise<UploadResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('You appear to be offline. Check your internet connection and try again.');
  }

  onProgress?.(10);

  const dims =
    kind === 'cover'
      ? { w: 1200, h: 400 }
      : kind === 'avatar'
        ? { w: 400, h: 400 }
        : { w: 960, h: 640 };

  const { blob: compactBlob, dataUrl } = await ensureBlobUnderDataUrlLimit(blob, dims.w, dims.h);
  onProgress?.(25);

  const storagePath =
    kind === 'cover'
      ? `users/${uid}/cover.jpg`
      : kind === 'avatar'
        ? `users/${uid}/avatar.jpg`
        : `verifications/${uid}/student_id_${Date.now()}.jpg`;

  // Optional external object storage when enabled & fast
  if (storageBucketName) {
    try {
      const storageUrl = await uploadToFirebaseStorage(storagePath, compactBlob, onProgress, 4000, 12000);
      return { url: storageUrl, previewUrl: storageUrl, provider: 'firebase' };
    } catch {
      // Silently fall through to Cloudinary or Firestore media persistence
    }
  }

  if (isCloudinaryConfigured()) {
    try {
      onProgress?.(45);
      const folder =
        kind === 'cover' ? 'nigine/covers' : kind === 'avatar' ? 'nigine/avatars' : 'nigine/ids';
      const secureUrl = await uploadToCloudinary(compactBlob, folder, onProgress);
      return { url: secureUrl, previewUrl: secureUrl, provider: 'cloudinary' };
    } catch {
      // Fall through cleanly to Firestore media document
    }
  }

  // Primary built-in persistence: users/{uid}/media/{kind} (< 150 KB JPEG data URL)
  await ensureAuthReadyForUpload();
  onProgress?.(65);

  const refKey = `fs-media://${uid}/${kind}?v=${Date.now()}`;
  try {
    await setDoc(doc(db, 'users', uid, 'media', kind), {
      uid,
      kind,
      dataUrl,
      bytes: compactBlob.size,
      contentType: 'image/jpeg',
      updatedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || 'unknown';
    console.error('[imageUtils] Failed to save profile media in Firestore:', code, err);
    throw new Error('Could not save your image right now. Please sign in again and retry.');
  }

  setResolvedMediaCache(refKey, dataUrl);
  onProgress?.(100);
  return {
    url: refKey,
    previewUrl: dataUrl,
    provider: 'firestore-media',
  };
}

export async function uploadImageWithProgress(
  path: string,
  blob: Blob,
  onProgress?: (pct: number) => void
): Promise<UploadResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('You appear to be offline. Check your network and try again.');
  }

  const uid = auth.currentUser?.uid || '';
  if (uid && path.includes(`users/${uid}/avatar`)) {
    return uploadProfileOrCoverImage(uid, 'avatar', blob, onProgress);
  }
  if (uid && path.includes(`users/${uid}/cover`)) {
    return uploadProfileOrCoverImage(uid, 'cover', blob, onProgress);
  }
  if (uid && path.includes(`verifications/${uid}/`)) {
    return uploadProfileOrCoverImage(uid, 'student_id', blob, onProgress);
  }

  onProgress?.(10);
  const { blob: compactBlob, dataUrl } = await ensureBlobUnderDataUrlLimit(blob, 1200, 800);

  if (storageBucketName) {
    try {
      const url = await uploadToFirebaseStorage(path, compactBlob, onProgress, 4500, 15000);
      return { url, previewUrl: url, provider: 'firebase' };
    } catch {
      // Fall through silently
    }
  }

  if (isCloudinaryConfigured()) {
    try {
      const secureUrl = await uploadToCloudinary(compactBlob, 'nigine/uploads', onProgress);
      return { url: secureUrl, previewUrl: secureUrl, provider: 'cloudinary' };
    } catch {
      // Fall through cleanly
    }
  }

  // Inline compressed data URL (< 150 KB) so post attachments / CMS covers still save cleanly without Storage
  onProgress?.(100);
  return {
    url: dataUrl,
    previewUrl: dataUrl,
    provider: 'firestore-media',
  };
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
      friendlyMessage: "Firebase Storage isn't enabled; Firestore media persistence handles profile & cover photos automatically.",
    };
  }

  let probeRef: ReturnType<typeof ref> | null = null;
  let uploadSucceeded = false;

  try {
    const uid = await ensureAuthReadyForUpload();
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#E85D04';
      ctx.fillRect(0, 0, 4, 4);
    }
    const probeBlob = await canvasToBlob(canvas, 0.72);
    const probePath = `users/${uid}/_status_probe.jpg`;
    probeRef = ref(storage, probePath);

    await uploadToFirebaseStorage(probePath, probeBlob, undefined, 4500, 12000);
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

export interface FirestoreMediaDiagnosticResult {
  ok: boolean;
  latencyMs: number;
  bytes: number;
  message: string;
}

export async function runFirestoreMediaDiagnosticsTest(): Promise<FirestoreMediaDiagnosticResult> {
  const t0 = performance.now();
  try {
    const uid = await ensureAuthReadyForUpload();
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#E85D04';
      ctx.fillRect(0, 0, 8, 8);
    }
    const blob = await canvasToBlob(canvas, 0.7);
    const dataUrl = await blobToDataUrl(blob);
    const probeRef = doc(db, 'users', uid, 'media', 'test_probe');

    await setDoc(probeRef, {
      uid,
      kind: 'test_probe',
      dataUrl,
      bytes: blob.size,
      contentType: 'image/jpeg',
      updatedAt: new Date().toISOString(),
    });
    const readBack = await getDocFromServer(probeRef);
    await deleteDoc(probeRef);

    return {
      ok: readBack.exists() && Boolean(readBack.data()?.dataUrl),
      latencyMs: Math.round(performance.now() - t0),
      bytes: blob.size,
      message: 'Compressed image write, read-back, and cleanup passed via Firestore users/{uid}/media.',
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - t0),
      bytes: 0,
      message: err instanceof Error ? err.message : 'Firestore media probe failed.',
    };
  }
}
