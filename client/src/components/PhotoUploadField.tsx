import React, { useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { Avatar } from './Avatar';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';

interface PhotoUploadFieldProps {
  name: string;
  photoUrl: string;
  onChange: (nextUrl: string) => void;
  prefix: 'resident' | 'staff';
  label?: string;
}

function resizeImageToDataUrl(file: File, maxDim = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const PhotoUploadField: React.FC<PhotoUploadFieldProps> = ({
  name,
  photoUrl,
  onChange,
  prefix,
  label = 'Identification Photo',
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 512);
      const { data } = await api.post<{ url: string }>('/uploads/photo', { dataUrl, prefix });
      onChange(data.url);
      showToast('success', 'Photo uploaded');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } }; message?: string })?.response?.data?.error ||
        (err as { message?: string })?.message ||
        'Could not upload photo.';
      showToast('error', msg);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="flex items-center gap-4 rounded-card border border-rule bg-paper-2 p-3.5">
      <Avatar name={name || (prefix === 'resident' ? 'Resident' : 'Staff')} photoUrl={photoUrl} size="lg" />
      <div className="flex-1 min-w-0 space-y-1.5">
        <p className="text-xs font-medium text-ink">{label}</p>
        <p className="text-xs text-muted">
          Upload a clear portrait (JPG, PNG, or WebP) for visual identity verification.
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-input border border-rule bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent transition-colors duration-micro disabled:opacity-55"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Camera className="h-3.5 w-3.5 text-accent" />
            )}
            <span>{uploading ? 'Uploading...' : photoUrl ? 'Change Photo' : 'Upload Photo'}</span>
          </button>
          {photoUrl && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="inline-flex items-center gap-1 rounded-input px-2.5 py-1.5 text-xs text-error-ink hover:bg-error-soft transition-colors duration-micro"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
