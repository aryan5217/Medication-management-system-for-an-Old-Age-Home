import { Router } from 'express';
import { db, formatLocalDate, formatLocalTime, syncSchedulesForDate } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';
import { resolveEscalationsForSchedule } from '../services/escalationService.js';
import { dispatchFamilyResidentNotification } from '../services/notificationProvider.js';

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
  let actualTimestamp = `${formatLocalDate(now)}T${formatLocalTime(now)}:00`;
  if (typeof administered_at === 'string' && administered_at.trim() !== '') {
    const trimmedTs = administered_at.trim();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmedTs)) {
      res.status(400).json({ error: 'Invalid administration timestamp format. Expected YYYY-MM-DDTHH:MM.' });
      return;
    }
    const parsedMs = Date.parse(trimmedTs);
    if (!Number.isFinite(parsedMs)) {
      res.status(400).json({ error: 'Invalid administration calendar date or time.' });
      return;
    }
    // Reject timestamps more than 10 minutes in the future or older than 30 days
    const driftMs = parsedMs - now.getTime();
    if (driftMs > 10 * 60 * 1000) {
      res.status(400).json({ error: 'Administration timestamp cannot be set in the future.' });
      return;
    }
    if (driftMs < -30 * 24 * 60 * 60 * 1000) {
      res.status(400).json({ error: 'Administration timestamp cannot be backdated more than 30 days.' });
      return;
    }
    actualTimestamp = trimmedTs.length === 16 ? `${trimmedTs}:00` : trimmedTs;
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
