import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'));

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const configuredUploadDir = process.env.UPLOAD_DIR?.trim();
export const uploadsDir = configuredUploadDir
  ? path.resolve(configuredUploadDir)
  : path.resolve(__dirname, '..', '..', 'uploads');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const mimeToExt: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

router.post('/photo', (req, res) => {
  const { dataUrl, prefix = 'profile' } = req.body as { dataUrl?: string; prefix?: string };

  if (!dataUrl || typeof dataUrl !== 'string') {
    res.status(400).json({ error: 'Image data is required.' });
    return;
  }

  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Unsupported image format. Please upload a PNG, JPG, or WebP photo.' });
    return;
  }

  const mime = match[1];
  const base64 = match[2];
  const buffer = Buffer.from(base64, 'base64');

  if (buffer.length > 4 * 1024 * 1024) {
    res.status(400).json({ error: 'Image size must be under 4 MB.' });
    return;
  }

  const safePrefix = prefix === 'resident' || prefix === 'staff' ? prefix : 'profile';
  const ext = mimeToExt[mime] || 'jpg';
  const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(uploadsDir, filename), buffer);

  res.status(201).json({ url: `/uploads/${filename}` });
});

export default router;
