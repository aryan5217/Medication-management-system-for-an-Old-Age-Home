import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole, StaffRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', requireRole('Administrator', 'Manager'), (_req, res) => {
  const staff = db
    .prepare(
      `SELECT id, staff_code, name, email, role, shift, license_no, phone, photo_url, video_meeting_url, active, created_at
       FROM staff
       ORDER BY role ASC, name ASC`
    )
    .all();
  res.json({ staff });
});

router.post('/', requireRole('Administrator', 'Manager'), (req: AuthedRequest, res) => {
  const { name, email, password, role, shift, license_no = '', phone = '', photo_url = '' } = req.body as {
    name?: string;
    email?: string;
    password?: string;
    role?: StaffRole;
    shift?: string;
    license_no?: string;
    phone?: string;
    photo_url?: string;
  };

  if (!name?.trim() || !email?.trim() || !password || password.length < 8 || !role || !['Administrator', 'Nurse', 'Caregiver', 'Manager', 'Doctor', 'Family'].includes(role)) {
    res.status(400).json({ error: 'Name, valid email, role, and a password of at least 8 characters are required.' });
    return;
  }

  const existing = db.prepare(`SELECT id FROM staff WHERE lower(email) = ?`).get(email.trim().toLowerCase());
  if (existing) {
    res.status(409).json({ error: 'A staff account with that email already exists.' });
    return;
  }

  const lastRow = db.prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM staff`).get() as { maxId: number };
  const staffCode = `STF-${String(lastRow.maxId + 1).padStart(3, '0')}`;
  const hash = bcrypt.hashSync(password, 10);

  const result = db
    .prepare(
      `INSERT INTO staff (staff_code, name, email, password_hash, role, shift, license_no, phone, photo_url, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      staffCode,
      name.trim(),
      email.trim().toLowerCase(),
      hash,
      role,
      shift?.trim() || 'Morning (07:00 - 15:00)',
      license_no.trim(),
      phone.trim(),
      photo_url.trim()
    );

  logAudit(req.user!, 'STAFF_CREATED', 'staff', staffCode, `Created staff account for ${name.trim()} (${role}).`);
  const created = db
    .prepare(`SELECT id, staff_code, name, email, role, shift, license_no, phone, photo_url, active, created_at FROM staff WHERE id = ?`)
    .get(result.lastInsertRowid);
  res.status(201).json({ member: created });
});

router.patch('/:id', requireRole('Administrator', 'Manager'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const target = db.prepare(`SELECT * FROM staff WHERE id = ?`).get(id) as
    | { id: number; staff_code: string; name: string; role: StaffRole; shift: string; active: number }
    | undefined;

  if (!target) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }

  const { name, role, shift, license_no, phone, photo_url, video_meeting_url, active } = req.body as {
    name?: string;
    role?: StaffRole;
    shift?: string;
    license_no?: string;
    phone?: string;
    photo_url?: string;
    video_meeting_url?: string;
    active?: boolean;
  };

  if (id === req.user!.id && active === false) {
    res.status(400).json({ error: 'You cannot deactivate your own active session account.' });
    return;
  }

  let cleanMeetingUrl: string | null = null;
  if (typeof video_meeting_url === 'string') {
    const trimmed = video_meeting_url.trim();
    if (trimmed === '') {
      cleanMeetingUrl = '';
    } else if (/^https:\/\//i.test(trimmed)) {
      cleanMeetingUrl = trimmed.slice(0, 300);
    } else {
      res.status(400).json({ error: 'Video meeting URL must start with https://' });
      return;
    }
  }

  db.prepare(
    `UPDATE staff
     SET name = COALESCE(NULLIF(?, ''), name),
         role = COALESCE(?, role),
         shift = COALESCE(?, shift),
         license_no = COALESCE(?, license_no),
         phone = COALESCE(?, phone),
         photo_url = COALESCE(?, photo_url),
         video_meeting_url = COALESCE(?, video_meeting_url),
         active = COALESCE(?, active)
     WHERE id = ?`
  ).run(
    typeof name === 'string' ? name.trim() : '',
    role || null,
    shift || null,
    typeof license_no === 'string' ? license_no : null,
    typeof phone === 'string' ? phone : null,
    typeof photo_url === 'string' ? photo_url : null,
    cleanMeetingUrl,
    typeof active === 'boolean' ? (active ? 1 : 0) : null,
    id
  );

  logAudit(req.user!, 'STAFF_UPDATED', 'staff', target.staff_code, `Updated staff settings for ${target.name}.`);
  const updated = db
    .prepare(`SELECT id, staff_code, name, email, role, shift, license_no, phone, photo_url, video_meeting_url, active, created_at FROM staff WHERE id = ?`)
    .get(id);
  res.json({ member: updated });
});

export default router;
