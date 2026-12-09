import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { checkRateLimitPersistent, db } from '../db.js';
import {
  AuthedRequest,
  logAudit,
  requireAuth,
  requireRole,
  signQrChallengeToken,
  signResidentToken,
  verifyQrChallengeToken,
} from '../middleware/auth.js';

const router = Router();

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export function hashQrToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

// Step 1 of QR wristband login: identifies the resident and issues a short-lived challenge token.
// Never authenticates on QR scan alone; PIN verification is always required in Step 2.
router.post('/qr-identify', (req, res) => {
  if (!checkRateLimitPersistent(`resident-qr:${req.ip || 'local'}`, 25, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many wristband scan attempts. Please wait a few minutes or ask a nurse for help.' });
    return;
  }

  const { qrToken } = req.body as { qrToken?: string };
  if (!qrToken || typeof qrToken !== 'string' || !qrToken.trim().startsWith('MAQR.')) {
    res.status(400).json({ error: 'Invalid or unrecognized wristband QR credential.' });
    return;
  }

  const tokenHash = hashQrToken(qrToken);
  const cred = db
    .prepare(
      `SELECT qr.id AS qr_id, qr.resident_id, qr.label, qr.active AS qr_active,
              r.resident_code, r.full_name, r.room_number, r.wing, r.status AS resident_status,
              rpa.active AS portal_active, rpa.locked_until
       FROM resident_qr_credentials qr
       JOIN residents r ON r.id = qr.resident_id
       JOIN resident_portal_accounts rpa ON rpa.resident_id = r.id
       WHERE qr.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        qr_id: number;
        resident_id: number;
        label: string;
        qr_active: number;
        resident_code: string;
        full_name: string;
        room_number: string;
        wing: string;
        resident_status: string;
        portal_active: number;
        locked_until: string | null;
      }
    | undefined;

  if (!cred || cred.qr_active !== 1) {
    res.status(401).json({ error: 'This wristband QR code is revoked or no longer active. Please ask a nurse for a new wristband.' });
    return;
  }

  if (cred.portal_active !== 1 || cred.resident_status === 'Discharged') {
    res.status(403).json({ error: 'Resident portal access is currently disabled. Please contact your nurse.' });
    return;
  }

  const challengeToken = signQrChallengeToken(cred.resident_id, cred.qr_id);
  const firstName = cred.full_name.split(/\s+/)[0] || cred.full_name;

  res.json({
    qrChallengeToken: challengeToken,
    resident: {
      firstName,
      displayName: cred.full_name,
      residentCode: cred.resident_code,
      roomNumber: cred.room_number,
      wing: cred.wing,
    },
  });
});

// Step 2 (or direct Resident ID + PIN sign-in)
router.post('/login', (req, res) => {
  if (!checkRateLimitPersistent(`resident-login-ip:${req.ip || 'local'}`, 25, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many sign-in attempts from this device. Please wait a few minutes.' });
    return;
  }

  const { residentCode, qrChallengeToken, pin } = req.body as {
    residentCode?: string;
    qrChallengeToken?: string;
    pin?: string;
  };

  const cleanPin = typeof pin === 'string' ? pin.trim() : '';
  if (!/^\d{4,8}$/.test(cleanPin)) {
    res.status(400).json({ error: 'Please enter your 4 to 8 digit numeric PIN.' });
    return;
  }

  let targetResidentId: number | null = null;
  let authMethod: 'qr+pin' | 'code+pin' = 'code+pin';

  if (qrChallengeToken) {
    const verified = verifyQrChallengeToken(qrChallengeToken);
    if (!verified) {
      res.status(401).json({ error: 'Wristband verification expired. Please scan your wristband again or enter your Resident ID.' });
      return;
    }
    const qrStillActive = db
      .prepare(`SELECT id FROM resident_qr_credentials WHERE id = ? AND resident_id = ? AND active = 1`)
      .get(verified.qrId, verified.residentId);
    if (!qrStillActive) {
      res.status(401).json({ error: 'Wristband QR credential has been revoked.' });
      return;
    }
    targetResidentId = verified.residentId;
    authMethod = 'qr+pin';
  }

  const cleanCode = typeof residentCode === 'string' ? residentCode.trim().toUpperCase() : '';
  if (!targetResidentId && !cleanCode) {
    res.status(400).json({ error: 'Please scan your QR wristband or enter your Resident ID along with your PIN.' });
    return;
  }

  if (cleanCode && !checkRateLimitPersistent(`resident-login-code:${cleanCode}`, 15, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many attempts for this Resident ID. Please ask your nurse for assistance.' });
    return;
  }

  const row = db
    .prepare(
      `SELECT r.id AS resident_id, r.resident_code, r.full_name, r.room_number, r.wing, r.photo_url, r.status AS resident_status,
              rpa.id AS account_id, rpa.pin_hash, rpa.active AS portal_active, rpa.failed_attempts, rpa.locked_until
       FROM residents r
       JOIN resident_portal_accounts rpa ON rpa.resident_id = r.id
       WHERE ${targetResidentId ? 'r.id = ?' : 'upper(r.resident_code) = ?'}`
    )
    .get(targetResidentId ?? cleanCode) as
    | {
        resident_id: number;
        resident_code: string;
        full_name: string;
        room_number: string;
        wing: string;
        photo_url: string;
        resident_status: string;
        account_id: number;
        pin_hash: string;
        portal_active: number;
        failed_attempts: number;
        locked_until: string | null;
      }
    | undefined;

  if (!row) {
    res.status(401).json({ error: 'Invalid Resident ID or PIN. Please check with your care team.' });
    return;
  }

  if (row.portal_active !== 1 || row.resident_status === 'Discharged') {
    res.status(403).json({ error: 'Resident portal access is not active for this account. Please ask your nurse.' });
    return;
  }

  if (row.locked_until) {
    const lockUntilMs = Date.parse(row.locked_until);
    if (Number.isFinite(lockUntilMs) && lockUntilMs > Date.now()) {
      const minsLeft = Math.max(1, Math.ceil((lockUntilMs - Date.now()) / 60_000));
      res.status(423).json({
        error: `Too many incorrect PIN entries. Portal temporarily locked for ${minsLeft} minute${minsLeft === 1 ? '' : 's'} — a nurse can reset your PIN anytime.`,
      });
      return;
    }
  }

  if (!bcrypt.compareSync(cleanPin, row.pin_hash)) {
    const nextFailed = (row.failed_attempts || 0) + 1;
    let nextLock: string | null = null;
    if (nextFailed >= MAX_PIN_ATTEMPTS) {
      nextLock = new Date(Date.now() + LOCKOUT_MINUTES * 60_000).toISOString();
      db.prepare(
        `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
         VALUES ('security', 'warning', ?, ?, 'resident', ?, 0)`
      ).run(
        `Resident Portal Locked: ${row.full_name}`,
        `Multiple failed PIN attempts locked ${row.full_name} (${row.resident_code}) for ${LOCKOUT_MINUTES} minutes.`,
        row.resident_id
      );
      logAudit(
        { id: row.resident_id, name: row.full_name, role: 'Resident', subType: 'resident' },
        'RESIDENT_LOGIN_LOCKED',
        'resident_portal',
        row.resident_code,
        `Temporary ${LOCKOUT_MINUTES}-minute PIN lockout triggered after ${nextFailed} incorrect attempts.`
      );
    }

    db.prepare(
      `UPDATE resident_portal_accounts
       SET failed_attempts = ?, locked_until = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextFailed, nextLock, row.account_id);

    if (nextLock) {
      res.status(423).json({
        error: `Too many incorrect PIN entries. Locked for ${LOCKOUT_MINUTES} minutes. Please ask your nurse to reset your PIN.`,
      });
      return;
    }

    const remaining = MAX_PIN_ATTEMPTS - nextFailed;
    res.status(401).json({
      error: `Incorrect PIN (${remaining} attempt${remaining === 1 ? '' : 's'} remaining before temporary lockout).`,
    });
    return;
  }

  db.prepare(
    `UPDATE resident_portal_accounts
     SET failed_attempts = 0, locked_until = NULL, last_login_at = datetime('now'), updated_at = datetime('now')
     WHERE id = ?`
  ).run(row.account_id);

  const token = signResidentToken({
    id: row.resident_id,
    resident_code: row.resident_code,
    full_name: row.full_name,
  });

  logAudit(
    { id: row.resident_id, name: row.full_name, role: 'Resident', subType: 'resident' },
    'RESIDENT_LOGIN',
    'resident_portal',
    row.resident_code,
    `Resident signed in (${authMethod}).`
  );

  res.json({
    token,
    user: {
      id: row.resident_id,
      staff_code: row.resident_code,
      name: row.full_name,
      email: '',
      role: 'Resident',
      shift: `Room ${row.room_number} (${row.wing})`,
      photo_url: row.photo_url || '',
      residentId: row.resident_id,
      subType: 'resident',
    },
  });
});

router.get('/me', requireAuth, requireRole('Resident'), (req: AuthedRequest, res) => {
  const resident = db
    .prepare(
      `SELECT r.id, r.resident_code, r.full_name, r.room_number, r.wing, r.photo_url, r.status,
              rpa.last_login_at
       FROM residents r
       JOIN resident_portal_accounts rpa ON rpa.resident_id = r.id
       WHERE r.id = ?`
    )
    .get(req.user!.residentId!) as
    | {
        id: number;
        resident_code: string;
        full_name: string;
        room_number: string;
        wing: string;
        photo_url: string;
        status: string;
        last_login_at: string | null;
      }
    | undefined;

  if (!resident) {
    res.status(404).json({ error: 'Resident profile not found.' });
    return;
  }

  res.json({
    user: {
      id: resident.id,
      staff_code: resident.resident_code,
      name: resident.full_name,
      email: '',
      role: 'Resident',
      shift: `Room ${resident.room_number} (${resident.wing})`,
      photo_url: resident.photo_url || '',
      residentId: resident.id,
      subType: 'resident',
    },
  });
});

export default router;
