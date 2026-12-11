import React, { useState } from 'react';
import { X, ZoomIn } from 'lucide-react';
import { cropSquareImage } from '../../lib/imageUtils';

interface AvatarCropModalProps {
  imageSrc: string;
  onCancel: () => void;
  onSave: (blob: Blob) => Promise<void>;
}

export function AvatarCropModal({ imageSrc, onCancel, onSave }: AvatarCropModalProps) {
  const [zoom, setZoom] = useState(1.1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [saving, setSaving] = useState(false);

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const blob = await cropSquareImage(imageSrc, zoom, offsetX, offsetY, 400);
      await onSave(blob);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Crop profile picture"
      className="fixed inset-0 z-[110] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white">
            Crop Profile Photo
          </h2>
          <button type="button" onClick={onCancel} aria-label="Close cropper" className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex justify-center">
          <div className="relative w-56 h-56 rounded-full overflow-hidden border-2 border-[#E85D04] bg-[#0D1117]">
            <img
              src={imageSrc}
              alt="Avatar crop preview"
              style={{
                transform: `translate(${offsetX * 0.56}px, ${offsetY * 0.56}px) scale(${zoom})`,
              }}
              className="w-full h-full object-cover select-none pointer-events-none"
            />
          </div>
        </div>

        <div className="space-y-3 text-xs">
          <label className="block text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 mb-1">
              <ZoomIn className="w-3.5 h-3.5" /> Zoom ({zoom.toFixed(1)}x)
            </span>
            <input
              type="range"
              min={1}
              max={2.4}
              step={0.05}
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
                min={-120}
                max={120}
                value={offsetX}
                onChange={(e) => setOffsetX(Number(e.target.value))}
                className="w-full accent-[#E85D04]"
              />
            </label>
            <label className="block text-slate-600 dark:text-slate-400">
              Vertical
              <input
                type="range"
                min={-120}
                max={120}
                value={offsetY}
                onChange={(e) => setOffsetY(Number(e.target.value))}
                className="w-full accent-[#E85D04]"
              />
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleConfirm()}
            className="rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d15203] disabled:opacity-50"
          >
            {saving ? 'Uploading...' : 'Save Photo'}
          </button>
        </div>
      </div>
    </div>
  );
}
