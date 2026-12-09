import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Printer, ShieldAlert } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './ui/Button';

interface QrWristbandModalProps {
  open: boolean;
  onClose: () => void;
  residentName: string;
  residentCode: string;
  roomNumber: string;
  qrPayload: string;
  label?: string;
}

export const QrWristbandModal: React.FC<QrWristbandModalProps> = ({
  open,
  onClose,
  residentName,
  residentCode,
  roomNumber,
  qrPayload,
  label = 'Resident Portal Wristband',
}) => {
  const [qrSvgDataUrl, setQrSvgDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !qrPayload) {
      setQrSvgDataUrl('');
      return;
    }
    QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 2,
      color: { dark: '#143325', light: '#FFFFFF' },
    })
      .then((url) => setQrSvgDataUrl(url))
      .catch(() => setQrSvgDataUrl(''));
  }, [open, qrPayload]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(qrPayload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Printable QR Wristband Credential" maxWidthClass="max-w-lg">
      <div className="space-y-4 text-xs">
        <div className="flex items-start gap-2.5 rounded-input border border-warning/30 bg-warning-soft p-3 text-warning-ink">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            This QR code encodes an unpredictable, revocable token — never the resident database ID or clinical details. Scanning identifies the resident only; their private numeric PIN is always required to unlock the portal. Print or copy now, as the raw credential cannot be displayed again later.
          </p>
        </div>

        <div className="rounded-card border-2 border-dashed border-rule bg-surface p-5 flex flex-col items-center text-center gap-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-muted">{label}</p>
          {qrSvgDataUrl ? (
            <img
              src={qrSvgDataUrl}
              alt={`QR Wristband for ${residentName}`}
              className="h-48 w-48 rounded-input border border-rule bg-white p-2"
            />
          ) : (
            <div className="h-48 w-48 flex items-center justify-center rounded-input border border-rule text-muted">
              Generating QR…
            </div>
          )}
          <div>
            <p className="font-display text-base font-bold text-ink">{residentName}</p>
            <p className="font-mono text-xs text-muted">
              {residentCode} · Room {roomNumber}
            </p>
          </div>
          <div className="w-full rounded-input bg-paper-2 border border-rule px-3 py-2 font-mono text-[11px] break-all text-ink-2">
            {qrPayload}
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-rule">
          <Button variant="secondary" size="sm" onClick={handleCopy}>
            {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Token copied' : 'Copy token'}</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            <span>Print wristband</span>
          </Button>
          <Button variant="primary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
};
