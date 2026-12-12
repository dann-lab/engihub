import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import { Camera, CheckCircle2, Square, Upload } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export function QRScanner() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const [scanning, setScanning] = useState(false);
  const [scannedText, setScannedText] = useState('');
  const [cameraError, setCameraError] = useState('');
  const navigate = useNavigate();
  const { toast } = useToast();

  const stopCamera = () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const handleDecoded = (raw: string) => {
    setScannedText(raw);
    stopCamera();
    toast('QR code detected!', 'success');

    try {
      const url = new URL(raw);
      if (
        url.pathname.startsWith('/u/') ||
        url.pathname.startsWith('/signup') ||
        url.pathname.startsWith('/login') ||
        url.pathname.startsWith('/auth') ||
        url.pathname.startsWith('/events')
      ) {
        navigate(`${url.pathname}${url.search}`);
      }
    } catch {
      // Non-URL event check-in token
    }
  };

  const startCamera = async () => {
    setCameraError('');
    setScannedText('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setScanning(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const tick = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || !streamRef.current) return;
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height);
            if (code?.data) {
              handleDecoded(code.data);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setCameraError('Camera access was blocked or unavailable. You can still scan a QR image from your gallery below.');
      setScanning(false);
    }
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(data.data, data.width, data.height);
      if (code?.data) {
        handleDecoded(code.data);
      } else {
        toast('No readable QR code found in that image.', 'error');
      }
    };
    img.src = url;
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0D1117] aspect-[4/3] flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`w-full h-full object-cover ${scanning ? 'block' : 'hidden'}`}
        />
        <canvas ref={canvasRef} className="hidden" />

        {!scanning && (
          <div className="text-center p-6 space-y-3">
            <Camera className="w-10 h-10 text-[#E85D04] mx-auto" />
            <p className="text-sm font-medium text-white">
              Scan a NIGINE student profile, invite card, or event check-in badge
            </p>
            <button
              type="button"
              onClick={() => void startCamera()}
              className="rounded-lg bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#d15203]"
            >
              Start Camera Scanner
            </button>
          </div>
        )}

        {scanning && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-52 h-52 border-2 border-[#E85D04] rounded-xl shadow-[0_0_0_9999px_rgba(13,17,23,0.45)]" />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {scanning && (
          <button
            type="button"
            onClick={stopCamera}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
          >
            <Square className="w-3.5 h-3.5" /> Stop Camera
          </button>
        )}

        <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer hover:border-[#E85D04]">
          <Upload className="w-3.5 h-3.5" />
          Scan QR from Photo
          <input type="file" accept="image/*" onChange={handleUploadImage} className="hidden" />
        </label>
      </div>

      {cameraError && (
        <p className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-xs text-amber-600 dark:text-amber-400">
          {cameraError}
        </p>
      )}

      {scannedText && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4" /> Decoded QR Payload
          </div>
          <p className="font-mono break-all text-slate-800 dark:text-slate-200">{scannedText}</p>
        </div>
      )}
    </div>
  );
}
