import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, CheckCircle2, ImagePlus, Upload, X, ZoomIn } from 'lucide-react';
import { cropAndCompressImage, validateImageFile } from '../../lib/imageUtils';

export type CropMode = 'avatar' | 'cover';

interface ImageCropModalProps {
  mode: CropMode;
  initialFileSrc?: string | null;
  onCancel: () => void;
  onSave: (blob: Blob, onProgress: (pct: number) => void) => Promise<void>;
}

export function ImageCropModal({
  mode,
  initialFileSrc = null,
  onCancel,
  onSave,
}: ImageCropModalProps) {
  const isCover = mode === 'cover';
  const outputWidth = isCover ? 1500 : 512;
  const outputHeight = isCover ? 500 : 512;

  const [imageSrc, setImageSrc] = useState<string | null>(initialFileSrc);
  const [zoom, setZoom] = useState(1.05);
  const [offsetX, setOffsetX] = useState(0); // -0.5 to 0.5 fraction
  const [offsetY, setOffsetY] = useState(0); // -0.5 to 0.5 fraction
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [success, setSuccess] = useState(false);
  const [compressedKb, setCompressedKb] = useState<number | null>(null);
  const createdUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const handleFilePick = (file?: File) => {
    if (!file) return;
    setError('');
    setSuccess(false);
    setProgress(0);
    setCompressedKb(null);

    const validationErr = validateImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    const objUrl = URL.createObjectURL(file);
    createdUrlsRef.current.push(objUrl);
    setImageSrc(objUrl);
    setZoom(1.05);
    setOffsetX(0);
    setOffsetY(0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imageSrc || uploading) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: offsetX,
      oy: offsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const dx = (e.clientX - dragStartRef.current.x) / Math.max(1, rect.width);
    const dy = (e.clientY - dragStartRef.current.y) / Math.max(1, rect.height);
    setOffsetX(Math.max(-0.45, Math.min(0.45, dragStartRef.current.ox + dx)));
    setOffsetY(Math.max(-0.45, Math.min(0.45, dragStartRef.current.oy + dy)));
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleConfirm = async () => {
    if (!imageSrc) {
      setError('Choose a photo from your gallery or camera first.');
      return;
    }
    setError('');
    setUploading(true);
    setProgress(5);
    try {
      const blob = await cropAndCompressImage(imageSrc, {
        outputWidth,
        outputHeight,
        zoom,
        offsetXFraction: offsetX,
        offsetYFraction: offsetY,
        initialQuality: 0.82,
        maxBytes: 300 * 1024,
      });
      setCompressedKb(Math.max(1, Math.round(blob.size / 1024)));
      setProgress(15);

      await onSave(blob, (pct) => {
        setProgress(Math.max(15, pct));
      });

      setProgress(100);
      setSuccess(true);
      window.setTimeout(() => {
        onCancel();
      }, 650);
    } catch (err: unknown) {
      console.error(`[ImageCropModal:${mode}] upload failed:`, err);
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      setProgress(0);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isCover ? 'Upload and crop cover picture' : 'Upload and crop profile picture'}
      onClick={() => !uploading && onCancel()}
      className="fixed inset-0 z-[115] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 sm:p-6 space-y-5 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white">
              {isCover ? 'Update Cover Picture' : 'Update Profile Picture'}
            </h2>
            <p className="text-xs text-slate-500">
              {isCover
                ? '3:1 banner · compressed automatically to 1500×500 (under 300 KB)'
                : 'Circle avatar · compressed automatically to 512×512 (under 300 KB)'}
            </p>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={onCancel}
            aria-label="Close cropper"
            className="text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Source Picker: Gallery or Camera */}
        <div className="grid grid-cols-2 gap-2.5">
          <label className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#E85D04] cursor-pointer transition-colors">
            <ImagePlus className="w-4 h-4 text-[#E85D04]" />
            <span>Choose from Gallery</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploading}
              onChange={(e) => {
                handleFilePick(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>
          <label className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#E85D04] cursor-pointer transition-colors">
            <Camera className="w-4 h-4 text-[#E85D04]" />
            <span>Take Photo</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture={isCover ? 'environment' : 'user'}
              disabled={uploading}
              onChange={(e) => {
                handleFilePick(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>
        </div>

        {/* Live Crop Preview */}
        {imageSrc ? (
          <div className="space-y-4">
            <div className="flex justify-center">
              <div
                ref={frameRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`relative overflow-hidden border-2 border-[#E85D04] bg-[#0D1117] touch-none select-none ${
                  dragging ? 'cursor-grabbing' : 'cursor-grab'
                } ${isCover ? 'w-full aspect-[3/1] rounded-xl' : 'w-56 h-56 rounded-full'}`}
              >
                <img
                  src={imageSrc}
                  alt={isCover ? 'Cover crop preview' : 'Avatar crop preview'}
                  draggable={false}
                  style={{
                    transform: `translate(${offsetX * 100}%, ${offsetY * 100}%) scale(${zoom})`,
                  }}
                  className="w-full h-full object-cover pointer-events-none select-none"
                />
              </div>
            </div>
            <p className="text-[11px] text-center text-slate-500">
              Drag the image or use the sliders below to frame your {isCover ? 'cover banner' : 'profile photo'}.
            </p>

            <div className="space-y-3 text-xs">
              <label className="block text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5 mb-1">
                  <ZoomIn className="w-3.5 h-3.5" /> Zoom ({zoom.toFixed(2)}x)
                </span>
                <input
                  type="range"
                  min={1}
                  max={2.6}
                  step={0.05}
                  disabled={uploading}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-full accent-[#E85D04]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-slate-600 dark:text-slate-400">
                  Horizontal
                  <input
                    type="range"
                    min={-0.45}
                    max={0.45}
                    step={0.01}
                    disabled={uploading}
                    value={offsetX}
                    onChange={(e) => setOffsetX(Number(e.target.value))}
                    className="w-full accent-[#E85D04]"
                  />
                </label>
                <label className="block text-slate-600 dark:text-slate-400">
                  Vertical
                  <input
                    type="range"
                    min={-0.45}
                    max={0.45}
                    step={0.01}
                    disabled={uploading}
                    value={offsetY}
                    onChange={(e) => setOffsetY(Number(e.target.value))}
                    className="w-full accent-[#E85D04]"
                  />
                </label>
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D1117] text-center p-8 ${
              isCover ? 'aspect-[3/1]' : 'min-h-[200px]'
            }`}
          >
            <Upload className="w-7 h-7 text-slate-400" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Select a JPG, PNG, or WebP photo above to crop and preview
            </p>
          </div>
        )}

        {/* Progress Bar */}
        {uploading && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-300">
              <span>
                Uploading{compressedKb ? ` (${compressedKb} KB)` : ''}...
              </span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-[#E85D04] transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Success Banner */}
        {success && (
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {isCover ? 'Cover picture saved!' : 'Profile picture saved!'}
              {compressedKb ? ` (${compressedKb} KB)` : ''}
            </span>
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div
            role="alert"
            className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={uploading}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!imageSrc || uploading || success}
            onClick={() => void handleConfirm()}
            className="rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d15203] disabled:opacity-50"
          >
            {uploading ? `Uploading ${progress}%...` : isCover ? 'Save Cover' : 'Save Photo'}
          </button>
        </div>
      </div>
    </div>
  );
}
