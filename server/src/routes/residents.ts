import { Router } from 'express';
import { db } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', (req, res) => {
  const { search = '', wing = '', status = '' } = req.query as Record<string, string>;
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (search.trim()) {
    const q = `%${search.trim().toLowerCase()}%`;
    clauses.push('(lower(full_name) LIKE ? OR lower(resident_code) LIKE ? OR lower(room_number) LIKE ? OR lower(primary_physician) LIKE ?)');
    params.push(q, q, q, q);
  }
  if (wing && wing !== 'All') {
    clauses.push('wing = ?');
    params.push(wing);
  }
  if (status && status !== 'All') {
    clauses.push('status = ?');
    params.push(status);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const residents = db
    .prepare(
      `SELECT r.*,
         (SELECT COUNT(*) FROM prescriptions p WHERE p.resident_id = r.id AND p.status = 'Active') AS active_rx_count
       FROM residents r
       ${where}
       ORDER BY r.wing ASC, r.room_number ASC`
    )
    .all(...params);

  res.json({ residents });
});

router.get('/:id', (req, res) => {
  const resident = db.prepare(`SELECT * FROM residents WHERE id = ?`).get(Number(req.params.id));
  if (!resident) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  const prescriptions = db
    .prepare(`SELECT * FROM prescriptions WHERE resident_id = ? ORDER BY status = 'Active' DESC, id DESC`)
    .all(Number(req.params.id));

  const recentRecords = db
    .prepare(
      `SELECT * FROM administration_records
       WHERE resident_id = ?
       ORDER BY administered_at DESC, id DESC
       LIMIT 15`
    )
    .all(Number(req.params.id));

  res.json({ resident, prescriptions, recentRecords });
});

router.post('/', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const {
    full_name,
    date_of_birth,
    gender,
    room_number,
    wing,
    allergies = 'None documented',
    conditions = '',
    emergency_contact_name,
    emergency_contact_phone,
    primary_physician,
    care_notes = '',
    photo_url = '',
    status = 'Active',
  } = req.body as Record<string, string>;

  if (!full_name?.trim() || !date_of_birth || !gender || !room_number?.trim() || !wing?.trim() || !emergency_contact_name?.trim() || !emergency_contact_phone?.trim() || !primary_physician?.trim()) {
    res.status(400).json({ error: 'Please complete all required resident registration fields.' });
    return;
  }

  const lastIdRow = db.prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM residents`).get() as { maxId: number };
  const residentCode = `RES-${1001 + lastIdRow.maxId}`;

  const result = db
    .prepare(
      `INSERT INTO residents (
         resident_code, full_name, date_of_birth, gender, room_number, wing,
         allergies, conditions, emergency_contact_name, emergency_contact_phone,
         primary_physician, care_notes, photo_url, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      residentCode,
      full_name.trim(),
      date_of_birth,
      gender,
      room_number.trim(),
      wing.trim(),
      allergies.trim() || 'None documented',
      conditions.trim(),
      emergency_contact_name.trim(),
      emergency_contact_phone.trim(),
      primary_physician.trim(),
      care_notes.trim(),
      (photo_url || '').trim(),
      status
    );

  const created = db.prepare(`SELECT * FROM residents WHERE id = ?`).get(result.lastInsertRowid);
  logAudit(req.user!, 'RESIDENT_CREATED', 'resident', residentCode, `Registered resident ${full_name.trim()} in room ${room_number.trim()} (${wing.trim()}).`);
  res.status(201).json({ resident: created });
});

router.put('/:id', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM residents WHERE id = ?`).get(id) as { resident_code: string; full_name: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  const {
    full_name,
    date_of_birth,
    gender,
    room_number,
    wing,
    allergies = 'None documented',
    conditions = '',
    emergency_contact_name,
    emergency_contact_phone,
    primary_physician,
    care_notes = '',
    photo_url = '',
    status = 'Active',
  } = req.body as Record<string, string>;

  if (!full_name?.trim() || !date_of_birth || !gender || !room_number?.trim() || !wing?.trim() || !emergency_contact_name?.trim() || !emergency_contact_phone?.trim() || !primary_physician?.trim()) {
    res.status(400).json({ error: 'Please complete all required resident fields.' });
    return;
  }

  db.prepare(
    `UPDATE residents
     SET full_name = ?, date_of_birth = ?, gender = ?, room_number = ?, wing = ?,
         allergies = ?, conditions = ?, emergency_contact_name = ?, emergency_contact_phone = ?,
         primary_physician = ?, care_notes = ?, photo_url = ?, status = ?
     WHERE id = ?`
  ).run(
    full_name.trim(),
    date_of_birth,
    gender,
    room_number.trim(),
    wing.trim(),
    allergies.trim() || 'None documented',
    conditions.trim(),
    emergency_contact_name.trim(),
    emergency_contact_phone.trim(),
    primary_physician.trim(),
    care_notes.trim(),
    (photo_url || '').trim(),
    status,
    id
  );

  if (status !== 'Active') {
    db.prepare(
      `DELETE FROM medication_schedules
       WHERE resident_id = ?
         AND status IN ('Scheduled', 'Pending', 'Overdue')`
    ).run(id);
  }

  const updated = db.prepare(`SELECT * FROM residents WHERE id = ?`).get(id);
  logAudit(req.user!, 'RESIDENT_UPDATED', 'resident', existing.resident_code, `Updated resident profile for ${full_name.trim()} (status: ${status}).`);
  res.json({ resident: updated });
});

// Soft archival only: preserves all legal MAR entries, prescriptions, and audit history
router.delete('/:id', requireRole('Administrator', 'Manager'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare(`SELECT id, resident_code, full_name, status FROM residents WHERE id = ?`)
    .get(id) as { id: number; resident_code: string; full_name: string; status: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`UPDATE residents SET status = 'Discharged' WHERE id = ?`).run(id);
    db.prepare(
      `UPDATE prescriptions
       SET status = 'Discontinued'
       WHERE resident_id = ? AND status IN ('Active', 'Paused')`
    ).run(id);
    db.prepare(
      `DELETE FROM medication_schedules
       WHERE resident_id = ? AND status IN ('Scheduled', 'Pending', 'Overdue')`
    ).run(id);

    logAudit(
      req.user!,
      'RESIDENT_ARCHIVED',
      'resident',
      existing.resident_code,
      `Archived resident ${existing.full_name} (Discharged); historical MAR records preserved.`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const archived = db.prepare(`SELECT * FROM residents WHERE id = ?`).get(id);
  res.json({
    message: 'Resident archived as Discharged and historical MAR records preserved.',
    resident: archived,
  });
});

export default router;
