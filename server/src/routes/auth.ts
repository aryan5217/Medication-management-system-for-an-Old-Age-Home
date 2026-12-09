import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { checkRateLimitPersistent, db } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, signToken, StaffRole } from '../middleware/auth.js';

const router = Router();

router.post('/login', (req, res) => {
  if (!checkRateLimitPersistent(`login:${req.ip || 'local'}`, 25, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
    return;
  }
  const { identifier, email, password, rememberMe } = req.body as {
    identifier?: string;
    email?: string;
    password?: string;
    rememberMe?: boolean;
  };

  const loginId = (identifier || email || '').trim().toLowerCase();
  if (!loginId || !password) {
    res.status(400).json({ error: 'Please enter both your email/staff ID and password.' });
    return;
  }

  const staff = db
    .prepare(
      `SELECT id, staff_code, name, email, password_hash, role, shift, license_no, phone, photo_url, active
       FROM staff
       WHERE lower(email) = ? OR lower(staff_code) = ?`
    )
    .get(loginId, loginId) as
    | {
        id: number;
        staff_code: string;
        name: string;
        email: string;
        password_hash: string;
        role: StaffRole;
        shift: string;
        license_no: string;
        phone: string;
        photo_url: string;
        active: number;
      }
    | undefined;

  if (!staff || !bcrypt.compareSync(password, staff.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials. Please verify your email and password.' });
    return;
  }

  if (!staff.active) {
    res.status(403).json({ error: 'This staff account is currently inactive. Contact an Administrator.' });
    return;
  }

  const userPayload = {
    id: staff.id,
    staff_code: staff.staff_code,
    name: staff.name,
    email: staff.email,
    role: staff.role,
    shift: staff.shift,
  };

  const token = signToken(userPayload, Boolean(rememberMe));
  logAudit(userPayload, 'STAFF_LOGIN', 'staff', staff.staff_code, `${staff.name} signed in as ${staff.role}.`);

  res.json({
    token,
    user: {
      ...userPayload,
      license_no: staff.license_no,
      phone: staff.phone,
      photo_url: staff.photo_url || '',
    },
  });
});

router.get('/me', requireAuth, (req: AuthedRequest, res) => {
  if (req.user!.role === 'Resident' && req.user!.residentId) {
    const resident = db
      .prepare(
        `SELECT r.id, r.resident_code, r.full_name, r.room_number, r.wing, r.photo_url
         FROM residents r
         JOIN resident_portal_accounts rpa ON rpa.resident_id = r.id
         WHERE r.id = ?`
      )
      .get(req.user!.residentId) as
      | {
          id: number;
          resident_code: string;
          full_name: string;
          room_number: string;
          wing: string;
          photo_url: string;
        }
      | undefined;
    if (!resident) {
      res.status(401).json({ error: 'Resident account not found.' });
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
    return;
  }

  const staff = db
    .prepare(
      `SELECT id, staff_code, name, email, role, shift, photo_url, license_no, phone, active, created_at
       FROM staff WHERE id = ?`
    )
    .get(req.user!.id);

  res.json({ user: staff });
});

router.post('/forgot-password', (req, res) => {
  if (!checkRateLimitPersistent(`forgot:${req.ip || 'local'}`, 5, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many password reset requests. Please wait before trying again.' });
    return;
  }
  const { email } = req.body as { email?: string };
  if (!email || !email.trim()) {
    res.status(400).json({ error: 'Please enter your work email address.' });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  const staff = db
    .prepare(`SELECT id, staff_code, name, role FROM staff WHERE lower(email) = ?`)
    .get(cleanEmail) as { id: number; staff_code: string; name: string; role: string } | undefined;

  if (staff) {
    db.prepare(
      `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
       VALUES ('security', 'warning', ?, ?, 'staff', ?, 0)`
    ).run(
      `Password Reset Requested: ${staff.name}`,
      `Staff member ${staff.name} (${staff.staff_code}) requested a password reset from the login screen.`,
      staff.id
    );
    logAudit(staff, 'PASSWORD_RESET_REQUESTED', 'staff', staff.staff_code, `Password reset request submitted for ${cleanEmail}.`);
  }

  res.json({
    message: 'If an active staff account matches that email, the care home administrator has been notified to issue a reset.',
  });
});

router.post('/change-password', requireAuth, (req: AuthedRequest, res) => {
  if (!checkRateLimitPersistent(`chgpwd:${req.user!.id}:${req.ip || 'local'}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many password update attempts. Please wait a few minutes.' });
    return;
  }
  const { currentPassword, newPassword } = req.body as {
    currentPassword?: string;
    newPassword?: string;
  };

  if (!currentPassword || !newPassword || newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    return;
  }

  const staff = db
    .prepare(`SELECT id, password_hash FROM staff WHERE id = ?`)
    .get(req.user!.id) as { id: number; password_hash: string };

  if (!bcrypt.compareSync(currentPassword, staff.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  const nextHash = bcrypt.hashSync(newPassword, 10);
  db.prepare(`UPDATE staff SET password_hash = ? WHERE id = ?`).run(nextHash, req.user!.id);
  logAudit(req.user!, 'PASSWORD_CHANGED', 'staff', req.user!.staff_code, 'Updated personal account password.');

  res.json({ message: 'Password updated successfully.' });
});

router.patch('/profile', requireAuth, (req: AuthedRequest, res) => {
  const { photo_url } = req.body as { photo_url?: string };
  db.prepare(`UPDATE staff SET photo_url = ? WHERE id = ?`).run(
    typeof photo_url === 'string' ? photo_url.trim() : '',
    req.user!.id
  );
  logAudit(req.user!, 'PROFILE_PHOTO_UPDATED', 'staff', req.user!.staff_code, 'Updated personal profile photo.');
  const updated = db
    .prepare(
      `SELECT id, staff_code, name, email, role, shift, license_no, phone, photo_url, active, created_at
       FROM staff WHERE id = ?`
    )
    .get(req.user!.id);
  res.json({ user: updated });
});

export default router;
