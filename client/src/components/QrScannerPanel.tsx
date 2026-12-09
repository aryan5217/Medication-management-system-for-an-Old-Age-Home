import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, QrCode, Upload, X } from 'lucide-react';
import { Button } from './ui/Button';

interface QrScannerPanelProps {
  onTokenDetected: (token: string) => void;
  loading?: boolean;
}

export const QrScannerPanel: React.FC<QrScannerPanelProps> = ({
  onTokenDetected,
  loading = false,
}) => {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualToken, setManualToken] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!cameraOpen) return undefined;
    let rafId = 0;
    let active = true;

    const scanFrame = () => {
      if (!active || !videoRef.current || !canvasRef.current) return;
      const video = videoRef.current;
      if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
        const canvas = canvasRef.current;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(imageData.data, imageData.width, imageData.height);
          if (decoded?.data) {
            stopCamera();
            onTokenDetected(decoded.data.trim());
            return;
          }
        }
      }
      rafId = window.requestAnimationFrame(scanFrame);
    };

    rafId = window.requestAnimationFrame(scanFrame);
    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
    };
  }, [cameraOpen, onTokenDetected]);

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available in this browser. Upload a wristband QR image or paste/scan the wristband code below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setCameraError('Could not open camera (permission denied or no camera detected). Upload a QR image or enter the wristband token below.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCameraError('');
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setCameraError('Could not read uploaded QR image.');
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height);
        if (decoded?.data) {
          onTokenDetected(decoded.data.trim());
        } else {
          setCameraError('No readable MedAlert QR wristband code found in that image.');
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Button
          type="button"
          variant="primary"
          size="md"
          onClick={cameraOpen ? stopCamera : startCamera}
          disabled={loading}
          className="min-h-[52px] justify-center"
        >
          {cameraOpen ? <X className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
          <span>{cameraOpen ? 'Stop camera scan' : 'Scan with camera'}</span>
        </Button>

        <label className="inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-input border border-rule bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-paper-2 transition-colors duration-micro">
          <Upload className="h-5 w-5 text-accent" />
          <span>Upload QR photo</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="sr-only"
            onChange={handleFileUpload}
            disabled={loading}
          />
        </label>
      </div>

      {cameraOpen && (
        <div className="rounded-card border-2 border-accent bg-black/90 p-2 relative overflow-hidden">
          <video ref={videoRef} className="w-full max-h-60 rounded-input object-cover" muted playsInline />
          <canvas ref={canvasRef} className="hidden" />
          <p className="text-center text-xs text-white/90 py-1.5">
            Hold the resident wristband QR code steady inside the frame
          </p>
        </div>
      )}

      {cameraError && (
        <div className="rounded-input border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-xs text-warning-ink">
          {cameraError}
        </div>
      )}

      <div className="rounded-card border border-rule bg-paper-2 p-3.5 space-y-2">
        <label htmlFor="manual-qr-input" className="block text-xs font-medium text-ink">
          Hardware QR scanner or manual wristband token
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id="manual-qr-input"
            type="text"
            value={manualToken}
            onChange={(e) => setManualToken(e.target.value)}
            placeholder="MAQR...."
            className="flex-1 rounded-input border border-rule bg-surface px-3 py-2.5 font-mono text-sm text-ink focus:border-accent"
          />
          <Button
            type="button"
            variant="secondary"
            size="md"
            loading={loading}
            disabled={!manualToken.trim()}
            onClick={() => onTokenDetected(manualToken.trim())}
            className="min-h-[46px]"
          >
            <QrCode className="h-4 w-4" />
            <span>Verify Wristband</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
