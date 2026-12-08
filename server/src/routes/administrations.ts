import { Router } from 'express';
import { db, formatLocalDate, syncSchedulesForDate } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';
import { resolveEscalationsForSchedule } from '../services/escalationService.js';
import { dispatchFamilyResidentNotification } from '../services/notificationProvider.js';

const TZ_AWARE_ISO_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})$/i;
const TZ_NAIVE_ISO_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/;

function parseTimezoneAwareAdminTimestamp(raw: string):
  | { ok: true; instantMs: number; normalizedIso: string }
  | { ok: false; error: string } {
  const trimmed = raw.trim();

  if (TZ_NAIVE_ISO_REGEX.test(trimmed)) {
    return {
      ok: false,
      error:
        'Administration timestamp must include a timezone offset (for example, UTC "Z" or "+05:30"). Please refresh your browser and try again.',
    };
  }

  const match = TZ_AWARE_ISO_REGEX.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      error:
        'Invalid administration timestamp format. Expected ISO 8601 date/time with timezone (e.g. 2026-12-08T19:26:00Z or 2026-12-09T00:56:00+05:30).',
    };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  const msPart = match[7] ? Number(match[7].padEnd(3, '0')) : 0;
  const tzToken = match[8];

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return { ok: false, error: 'Invalid administration calendar date or time.' };
  }

  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return { ok: false, error: 'Invalid administration calendar date or time.' };
  }

  let offsetMinutes = 0;
  if (tzToken.toUpperCase() !== 'Z') {
    const sign = tzToken[0] === '-' ? -1 : 1;
    const digits = tzToken.slice(1).replace(':', '');
    const offHours = Number(digits.slice(0, 2));
    const offMins = Number(digits.slice(2, 4));
    if (offHours > 14 || offMins > 59 || (offHours === 14 && offMins > 0)) {
      return { ok: false, error: 'Invalid timezone offset in administration timestamp.' };
    }
    offsetMinutes = sign * (offHours * 60 + offMins);
  }

  const wallUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, msPart);
  const instantMs = wallUtcMs - offsetMinutes * 60_000;
  if (!Number.isFinite(instantMs)) {
    return { ok: false, error: 'Invalid administration calendar date or time.' };
  }

  return {
    ok: true,
    instantMs,
    normalizedIso: new Date(instantMs).toISOString(),
  };
}

const router = Router();
router.use(requireAuth, requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'));

router.get('/', (req, res) => {
  const { search = '', outcome = '', residentId = '', fromDate = '', toDate = '' } = req.query as Record<string, string>;
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (search.trim()) {
    const q = `%${search.trim().toLowerCase()}%`;
    clauses.push('(lower(r.full_name) LIKE ? OR lower(ar.medicine_name) LIKE ? OR lower(ar.administered_by_name) LIKE ? OR lower(r.resident_code) LIKE ?)');
    params.push(q, q, q, q);
  }
  if (outcome && outcome !== 'All') {
    clauses.push('ar.outcome = ?');
    params.push(outcome);
  }
  if (residentId) {
    clauses.push('ar.resident_id = ?');
    params.push(Number(residentId));
  }
  if (fromDate) {
    clauses.push('substr(ar.administered_at, 1, 10) >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    clauses.push('substr(ar.administered_at, 1, 10) <= ?');
    params.push(toDate);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const records = db
    .prepare(
      `SELECT
         ar.*,
         r.full_name AS resident_name,
         r.resident_code,
         r.room_number,
         r.wing,
         r.photo_url AS resident_photo_url
       FROM administration_records ar
       JOIN residents r ON r.id = ar.resident_id
       ${where}
       ORDER BY ar.administered_at DESC, ar.id DESC
       LIMIT 250`
    )
    .all(...params);

  res.json({ records });
});

router.post('/', requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver'), async (req: AuthedRequest, res) => {
  const {
    schedule_id,
    outcome,
    administered_at,
    witness_name = '',
    clinical_notes = '',
  } = req.body as {
    schedule_id?: number;
    outcome?: 'Administered' | 'Refused' | 'Withheld';
    administered_at?: string;
    witness_name?: string;
    clinical_notes?: string;
  };

  if (!schedule_id || !outcome || !['Administered', 'Refused', 'Withheld'].includes(outcome)) {
    res.status(400).json({ error: 'Valid schedule ID and administration outcome (Administered, Refused, or Withheld) are required.' });
    return;
  }

  if ((outcome === 'Refused' || outcome === 'Withheld') && !clinical_notes?.trim()) {
    res.status(400).json({ error: `Clinical notes are required when recording a ${outcome.toLowerCase()} dose.` });
    return;
  }

  const sched = db
    .prepare(
      `SELECT ms.*, r.full_name AS resident_name, r.status AS resident_status
       FROM medication_schedules ms
       JOIN residents r ON r.id = ms.resident_id
       WHERE ms.id = ?`
    )
    .get(Number(schedule_id)) as
    | {
        id: number;
        prescription_id: number;
        resident_id: number;
        inventory_id: number | null;
        medicine_name: string;
        dosage: string;
        scheduled_date: string;
        scheduled_time: string;
        status: string;
        resident_name: string;
        resident_status: string;
      }
    | undefined;

  if (!sched) {
    res.status(404).json({ error: 'Scheduled dose not found.' });
    return;
  }

  if (sched.resident_status !== 'Active') {
    logAudit(
      req.user!,
      'DOSE_BLOCKED_INACTIVE_RESIDENT',
      'schedule',
      String(sched.id),
      `Blocked ${outcome} for ${sched.resident_name}: resident status is ${sched.resident_status}.`
    );
    res.status(409).json({
      error: `Cannot record medication administration while resident status is ${sched.resident_status}.`,
    });
    return;
  }

  const existingRecord = db
    .prepare(`SELECT id FROM administration_records WHERE schedule_id = ?`)
    .get(sched.id);

  if (existingRecord) {
    res.status(409).json({ error: 'This scheduled dose has already been recorded in the MAR.' });
    return;
  }

  const now = new Date();
  let actualTimestamp = now.toISOString();
  if (typeof administered_at === 'string' && administered_at.trim() !== '') {
    const parsed = parseTimezoneAwareAdminTimestamp(administered_at);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    // Reject timestamps more than 10 minutes in the future or older than 30 days
    const driftMs = parsed.instantMs - now.getTime();
    if (driftMs > 10 * 60 * 1000) {
      res.status(400).json({ error: 'Administration timestamp cannot be set in the future.' });
      return;
    }
    if (driftMs < -30 * 24 * 60 * 60 * 1000) {
      res.status(400).json({ error: 'Administration timestamp cannot be backdated more than 30 days.' });
      return;
    }
    actualTimestamp = parsed.normalizedIso;
  }

  db.exec('BEGIN IMMEDIATE');
  let newRecordId: number | bigint;
  let insufficientStockError: { medicine: string; unit: string } | null = null;
  try {
    if (outcome === 'Administered' && sched.inventory_id) {
      const invBefore = db
        .prepare(`SELECT id, name, strength, quantity, unit FROM inventory WHERE id = ?`)
        .get(sched.inventory_id) as
        | { id: number; name: string; strength: string; quantity: number; unit: string }
        | undefined;

      if (!invBefore || invBefore.quantity < 1) {
        insufficientStockError = {
          medicine: invBefore ? `${invBefore.name} ${invBefore.strength}` : sched.medicine_name,
          unit: invBefore?.unit || 'units',
        };
        throw new Error('INSUFFICIENT_STOCK');
      }
    }

    const result = db
      .prepare(
        `INSERT INTO administration_records (
           schedule_id, prescription_id, resident_id, inventory_id, medicine_name, dosage,
           scheduled_for, outcome, administered_at, administered_by, administered_by_name, witness_name, clinical_notes
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sched.id,
        sched.prescription_id,
        sched.resident_id,
        sched.inventory_id,
        sched.medicine_name,
        sched.dosage,
        `${sched.scheduled_date} ${sched.scheduled_time}`,
        outcome,
        actualTimestamp,
        req.user!.id,
        req.user!.name,
        witness_name.trim(),
        clinical_notes.trim()
      );
    newRecordId = result.lastInsertRowid;

    db.prepare(`UPDATE medication_schedules SET status = ? WHERE id = ?`).run(outcome, sched.id);

    // Deduct 1 unit from inventory only when actually Administered
    if (outcome === 'Administered' && sched.inventory_id) {
      const stockUpdate = db
        .prepare(
          `UPDATE inventory
           SET quantity = quantity - 1, updated_at = datetime('now')
           WHERE id = ? AND quantity >= 1`
        )
        .run(sched.inventory_id);

      if (stockUpdate.changes === 0) {
        insufficientStockError = { medicine: sched.medicine_name, unit: 'units' };
        throw new Error('INSUFFICIENT_STOCK');
      }

      const inv = db
        .prepare(`SELECT id, name, strength, quantity, reorder_level, unit FROM inventory WHERE id = ?`)
        .get(sched.inventory_id) as
        | { id: number; name: string; strength: string; quantity: number; reorder_level: number; unit: string }
        | undefined;

      if (inv && inv.quantity <= inv.reorder_level) {
        db.prepare(
          `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
           VALUES ('low_stock', 'warning', ?, ?, 'inventory', ?, 0)`
        ).run(
          `Low Stock Alert: ${inv.name} ${inv.strength}`,
          `Remaining stock is ${inv.quantity} ${inv.unit} (reorder threshold: ${inv.reorder_level}).`,
          inv.id
        );
      }
    }

    if (outcome === 'Refused' || outcome === 'Withheld') {
      db.prepare(
        `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
         VALUES ('dose_exception', 'warning', ?, ?, 'resident', ?, 0)`
      ).run(
        `Dose ${outcome}: ${sched.resident_name}`,
        `${sched.medicine_name} (${sched.scheduled_time}) marked ${outcome} by ${req.user!.name}. Note: ${clinical_notes.trim()}`,
        sched.resident_id
      );
    }

    syncSchedulesForDate(formatLocalDate(new Date()));
    // Stop any active missed-dose escalation chain atomically inside the MAR transaction
    resolveEscalationsForSchedule(sched.id, req.user!, `Resolved via MAR outcome: ${outcome}`);
    logAudit(
      req.user!,
      'DOSE_RECORDED',
      'administration',
      String(newRecordId),
      `Recorded ${outcome} for ${sched.resident_name}, ${sched.medicine_name} (${sched.scheduled_date} ${sched.scheduled_time}).`
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    if (insufficientStockError) {
      logAudit(
        req.user!,
        'DOSE_BLOCKED_INSUFFICIENT_STOCK',
        'inventory',
        String(sched.inventory_id ?? sched.id),
        `Blocked administration of ${insufficientStockError.medicine} for ${sched.resident_name}: 0 ${insufficientStockError.unit} available.`
      );
      res.status(409).json({
        error: `Insufficient dispensary stock for ${insufficientStockError.medicine} (0 ${insufficientStockError.unit} remaining). Restock inventory before administering.`,
      });
      return;
    }
    throw err;
  }

  // Dispatch deduplicated family notification when administered
  if (outcome === 'Administered') {
    await dispatchFamilyResidentNotification({
      eventKey: `mar-admin:${sched.id}`,
      residentId: sched.resident_id,
      eventType: 'dose_administered',
      medicationName: sched.medicine_name,
      doseInfo: `${sched.dosage} @ ${sched.scheduled_time}`,
    });
  }

  const created = db.prepare(`SELECT * FROM administration_records WHERE id = ?`).get(newRecordId);
  res.status(201).json({ record: created });
});

export default router;
