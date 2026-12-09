import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { AuthedRequest, logAudit, requireRole } from '../middleware/auth.js';
import { hashQrToken } from './residentAuth.js';

const router = Router();

function generateRandomNumericPin(length = 4): string {
  const min = Math.pow(10, length - 1);
  const max = Math.pow(10, length);
  return String(crypto.randomInt(min, max));
}

function getResidentOr404(residentId: number) {
  return db
    .prepare(`SELECT id, resident_code, full_name, room_number, wing, status FROM residents WHERE id = ?`)
    .get(residentId) as
    | {
        id: number;
        resident_code: string;
        full_name: string;
        room_number: string;
        wing: string;
        status: string;
      }
    | undefined;
}

// Get portal credentials status & wristband metadata (never returns hashes or raw tokens)
router.get('/:id/portal', requireRole('Administrator', 'Manager', 'Nurse'), (req, res) => {
  const residentId = Number(req.params.id);
  const resident = getResidentOr404(residentId);
  if (!resident) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  const account = db
    .prepare(
      `SELECT id, resident_id, active, failed_attempts, locked_until, last_login_at, created_at, updated_at
       FROM resident_portal_accounts WHERE resident_id = ?`
    )
    .get(residentId) as
    | {
        id: number;
        resident_id: number;
        active: number;
        failed_attempts: number;
        locked_until: string | null;
        last_login_at: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  const qrCredentials = db
    .prepare(
      `SELECT id, token_preview, label, active, revoked_at, created_at
       FROM resident_qr_credentials
       WHERE resident_id = ?
       ORDER BY active DESC, id DESC
       LIMIT 10`
    )
    .all(residentId);

  res.json({
    resident,
    hasAccount: Boolean(account),
    account: account ?? null,
    qrCredentials,
  });
});

// Create Resident Portal account with nurse-chosen or system-generated secure PIN
router.post('/:id/portal', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const residentId = Number(req.params.id);
  const resident = getResidentOr404(residentId);
  if (!resident) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  const existing = db
    .prepare(`SELECT id FROM resident_portal_accounts WHERE resident_id = ?`)
    .get(residentId);
  if (existing) {
    res.status(409).json({ error: 'This resident already has a portal account. Use Reset PIN or Status toggle instead.' });
    return;
  }

  const { pin } = req.body as { pin?: string };
  let plainPin = typeof pin === 'string' && pin.trim() ? pin.trim() : generateRandomNumericPin(4);
  if (!/^\d{4,8}$/.test(plainPin)) {
    res.status(400).json({ error: 'PIN must be 4 to 8 numeric digits.' });
    return;
  }

  const pinHash = bcrypt.hashSync(plainPin, 10);
  db.prepare(
    `INSERT INTO resident_portal_accounts (resident_id, pin_hash, active, created_by, updated_by)
     VALUES (?, ?, 1, ?, ?)`
  ).run(residentId, pinHash, req.user!.id, req.user!.id);

  logAudit(
    req.user!,
    'RESIDENT_PORTAL_CREATED',
    'resident_portal',
    resident.resident_code,
    `Created portal access account for ${resident.full_name} (${resident.resident_code}).`
  );

  const account = db
    .prepare(`SELECT id, resident_id, active, failed_attempts, locked_until, last_login_at, created_at FROM resident_portal_accounts WHERE resident_id = ?`)
    .get(residentId);

  res.status(201).json({
    account,
    generatedPin: plainPin,
    message: 'Resident portal account created. Share the PIN privately with the resident; it will not be shown again.',
  });
});

// Reset Resident PIN and clear any active brute-force lockout
router.post('/:id/portal/reset-pin', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const residentId = Number(req.params.id);
  const resident = getResidentOr404(residentId);
  if (!resident) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  const account = db
    .prepare(`SELECT id FROM resident_portal_accounts WHERE resident_id = ?`)
    .get(residentId);
  if (!account) {
    res.status(404).json({ error: 'Resident does not have a portal account yet.' });
    return;
  }

  const { pin } = req.body as { pin?: string };
  const nextPin = typeof pin === 'string' && pin.trim() ? pin.trim() : generateRandomNumericPin(4);
  if (!/^\d{4,8}$/.test(nextPin)) {
    res.status(400).json({ error: 'PIN must be 4 to 8 numeric digits.' });
    return;
  }

  const pinHash = bcrypt.hashSync(nextPin, 10);
  db.prepare(
    `UPDATE resident_portal_accounts
     SET pin_hash = ?, failed_attempts = 0, locked_until = NULL, updated_by = ?, updated_at = datetime('now')
     WHERE resident_id = ?`
  ).run(pinHash, req.user!.id, residentId);

  logAudit(
    req.user!,
    'RESIDENT_PIN_RESET',
    'resident_portal',
    resident.resident_code,
    `Reset portal PIN and cleared lockouts for ${resident.full_name} (${resident.resident_code}).`
  );

  res.json({
    generatedPin: nextPin,
    message: 'Resident PIN reset and any temporary lockout cleared.',
  });
});

// Activate or deactivate Resident Portal access
router.patch('/:id/portal/status', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const residentId = Number(req.params.id);
  const resident = getResidentOr404(residentId);
  if (!resident) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  const { active } = req.body as { active?: boolean };
  if (typeof active !== 'boolean') {
    res.status(400).json({ error: 'Provide active: true or false.' });
    return;
  }

  const upd = db
    .prepare(
      `UPDATE resident_portal_accounts
       SET active = ?, updated_by = ?, updated_at = datetime('now')
       WHERE resident_id = ?`
    )
    .run(active ? 1 : 0, req.user!.id, residentId);

  if (upd.changes === 0) {
    res.status(404).json({ error: 'Resident portal account not found.' });
    return;
  }

  logAudit(
    req.user!,
    active ? 'RESIDENT_PORTAL_ACTIVATED' : 'RESIDENT_PORTAL_DEACTIVATED',
    'resident_portal',
    resident.resident_code,
    `${active ? 'Activated' : 'Deactivated'} portal access for ${resident.full_name}.`
  );

  res.json({ active });
});

// Issue or regenerate an unpredictable, revocable QR wristband token (revokes previous active wristbands atomically)
router.post('/:id/portal/qr', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const residentId = Number(req.params.id);
  const resident = getResidentOr404(residentId);
  if (!resident) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  const account = db.prepare(`SELECT id FROM resident_portal_accounts WHERE resident_id = ?`).get(residentId);
  if (!account) {
    res.status(400).json({ error: 'Create the resident portal PIN account before issuing a QR wristband.' });
    return;
  }

  const { label = 'Primary Wristband' } = req.body as { label?: string };
  const rawToken = `MAQR.${crypto.randomBytes(24).toString('base64url')}`;
  const tokenHash = hashQrToken(rawToken);
  const preview = `MAQR...${rawToken.slice(-6)}`;

  let qrId = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE resident_qr_credentials
       SET active = 0, revoked_by = ?, revoked_at = datetime('now')
       WHERE resident_id = ? AND active = 1`
    ).run(req.user!.id, residentId);

    const ins = db
      .prepare(
        `INSERT INTO resident_qr_credentials (resident_id, token_hash, token_preview, label, active, created_by)
         VALUES (?, ?, ?, ?, 1, ?)`
      )
      .run(residentId, tokenHash, preview, String(label || 'Primary Wristband').trim().slice(0, 80), req.user!.id);
    qrId = Number(ins.lastInsertRowid);

    logAudit(
      req.user!,
      'RESIDENT_QR_ISSUED',
      'resident_qr',
      resident.resident_code,
      `Issued new unpredictable QR wristband (${preview}) for ${resident.full_name}; previous wristbands revoked.`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const qrCredential = db
    .prepare(`SELECT id, token_preview, label, active, revoked_at, created_at FROM resident_qr_credentials WHERE id = ?`)
    .get(qrId);

  res.status(201).json({
    qrCredential,
    qrPayload: rawToken,
    message: 'QR wristband credential issued. Print or save it now; raw credentials are not stored on the server.',
  });
});

// Revoke active QR wristbands immediately
router.delete('/:id/portal/qr', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const residentId = Number(req.params.id);
  const resident = getResidentOr404(residentId);
  if (!resident) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  const upd = db
    .prepare(
      `UPDATE resident_qr_credentials
       SET active = 0, revoked_by = ?, revoked_at = datetime('now')
       WHERE resident_id = ? AND active = 1`
    )
    .run(req.user!.id, residentId);

  logAudit(
    req.user!,
    'RESIDENT_QR_REVOKED',
    'resident_qr',
    resident.resident_code,
    `Revoked ${upd.changes} active QR wristband credential(s) for ${resident.full_name}.`
  );

  res.json({ revokedCount: upd.changes });
});

// Clinical Vitals: view and record real readings (never fabricated)
router.get('/:id/vitals', requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'), (req, res) => {
  const residentId = Number(req.params.id);
  const vitals = db
    .prepare(
      `SELECT * FROM resident_vitals
       WHERE resident_id = ?
       ORDER BY recorded_at DESC, id DESC
       LIMIT 30`
    )
    .all(residentId);
  res.json({ vitals });
});

router.post('/:id/vitals', requireRole('Administrator', 'Manager', 'Nurse', 'Doctor'), (req: AuthedRequest, res) => {
  const residentId = Number(req.params.id);
  const resident = getResidentOr404(residentId);
  if (!resident) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  const {
    systolic_bp = null,
    diastolic_bp = null,
    pulse_bpm = null,
    temperature_c = null,
    blood_glucose_mg_dl = null,
    oxygen_sat_pct = null,
    weight_kg = null,
    recorded_at,
    notes = '',
  } = req.body as Record<string, unknown>;

  const numOrNull = (val: unknown, min: number, max: number) => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    if (!Number.isFinite(n) || n < min || n > max) return NaN;
    return Math.round(n * 10) / 10;
  };

  const sbp = numOrNull(systolic_bp, 40, 300);
  const dbp = numOrNull(diastolic_bp, 20, 200);
  const pulse = numOrNull(pulse_bpm, 20, 250);
  const temp = numOrNull(temperature_c, 30, 45);
  const glucose = numOrNull(blood_glucose_mg_dl, 20, 800);
  const spo2 = numOrNull(oxygen_sat_pct, 50, 100);
  const weight = numOrNull(weight_kg, 20, 300);

  if ([sbp, dbp, pulse, temp, glucose, spo2, weight].some((v) => Number.isNaN(v))) {
    res.status(400).json({ error: 'One or more vital readings are outside valid clinical bounds.' });
    return;
  }
  if (sbp === null && dbp === null && pulse === null && temp === null && glucose === null && spo2 === null && weight === null) {
    res.status(400).json({ error: 'Enter at least one recorded vital sign.' });
    return;
  }

  const ts =
    typeof recorded_at === 'string' && !Number.isNaN(Date.parse(recorded_at))
      ? new Date(Date.parse(recorded_at)).toISOString()
      : new Date().toISOString();

  const ins = db
    .prepare(
      `INSERT INTO resident_vitals (
         resident_id, systolic_bp, diastolic_bp, pulse_bpm, temperature_c,
         blood_glucose_mg_dl, oxygen_sat_pct, weight_kg, recorded_at, recorded_by, recorded_by_name, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      residentId,
      sbp !== null ? Math.round(sbp) : null,
      dbp !== null ? Math.round(dbp) : null,
      pulse !== null ? Math.round(pulse) : null,
      temp,
      glucose,
      spo2 !== null ? Math.round(spo2) : null,
      weight,
      ts,
      req.user!.id,
      req.user!.name,
      typeof notes === 'string' ? notes.trim().slice(0, 400) : ''
    );

  logAudit(req.user!, 'VITALS_RECORDED', 'resident_vitals', resident.resident_code, `Recorded vital signs for ${resident.full_name}.`);
  const created = db.prepare(`SELECT * FROM resident_vitals WHERE id = ?`).get(ins.lastInsertRowid);
  res.status(201).json({ vital: created });
});

// Care team visibility & response to non-private resident notes, needs, and SOS alerts
router.get('/:id/notes-and-needs', requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'), (req, res) => {
  const residentId = Number(req.params.id);
  const notes = db
    .prepare(
      `SELECT * FROM resident_notes
       WHERE resident_id = ? AND is_private = 0
       ORDER BY created_at DESC, id DESC`
    )
    .all(residentId);
  const needs = db
    .prepare(
      `SELECT * FROM resident_needs
       WHERE resident_id = ?
       ORDER BY CASE status WHEN 'Open' THEN 1 WHEN 'In Progress' THEN 2 ELSE 3 END, id DESC`
    )
    .all(residentId);
  const sosEvents = db
    .prepare(
      `SELECT * FROM resident_sos_events
       WHERE resident_id = ?
       ORDER BY id DESC
       LIMIT 20`
    )
    .all(residentId);

  res.json({ notes, needs, sosEvents });
});

router.patch('/notes/:noteId/respond', requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver'), (req: AuthedRequest, res) => {
  const noteId = Number(req.params.noteId);
  const { staff_response = '', status = 'Acknowledged' } = req.body as {
    staff_response?: string;
    status?: 'Open' | 'Acknowledged' | 'Resolved';
  };

  if (!['Open', 'Acknowledged', 'Resolved'].includes(status)) {
    res.status(400).json({ error: 'Invalid note status.' });
    return;
  }

  const note = db.prepare(`SELECT id, resident_id, is_private FROM resident_notes WHERE id = ?`).get(noteId) as
    | { id: number; resident_id: number; is_private: number }
    | undefined;
  if (!note || note.is_private === 1) {
    res.status(404).json({ error: 'Shared resident note not found.' });
    return;
  }

  db.prepare(
    `UPDATE resident_notes
     SET staff_response = ?, status = ?, responded_by = ?, responded_by_name = ?,
         responded_at = datetime('now'), updated_at = datetime('now')
     WHERE id = ?`
  ).run(String(staff_response).trim().slice(0, 600), status, req.user!.id, req.user!.name, noteId);

  logAudit(req.user!, 'RESIDENT_NOTE_RESPONDED', 'resident_note', String(noteId), `Updated shared resident note #${noteId} (${status}).`);
  const updated = db.prepare(`SELECT * FROM resident_notes WHERE id = ?`).get(noteId);
  res.json({ note: updated });
});

router.patch('/needs/:needId', requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver'), (req: AuthedRequest, res) => {
  const needId = Number(req.params.needId);
  const { status = 'In Progress', staff_note = '' } = req.body as {
    status?: 'Open' | 'In Progress' | 'Completed' | 'Cancelled';
    staff_note?: string;
  };
  if (!['Open', 'In Progress', 'Completed', 'Cancelled'].includes(status)) {
    res.status(400).json({ error: 'Invalid need status.' });
    return;
  }

  const upd = db
    .prepare(
      `UPDATE resident_needs
       SET status = ?, staff_note = ?, resolved_by = ?, resolved_by_name = ?,
           resolved_at = CASE WHEN ? IN ('Completed', 'Cancelled') THEN datetime('now') ELSE NULL END,
           updated_at = datetime('now')
       WHERE id = ?`
    )
    .run(status, String(staff_note).trim().slice(0, 400), req.user!.id, req.user!.name, status, needId);

  if (upd.changes === 0) {
    res.status(404).json({ error: 'Resident need item not found.' });
    return;
  }

  logAudit(req.user!, 'RESIDENT_NEED_UPDATED', 'resident_need', String(needId), `Updated resident need #${needId} to ${status}.`);
  const updated = db.prepare(`SELECT * FROM resident_needs WHERE id = ?`).get(needId);
  res.json({ need: updated });
});

export default router;
