import { Router } from 'express';
import { db } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';
import {
  createOrTriggerStage1ForSchedule,
  evaluateMissedDoseEscalations,
  resolveEscalationsForSchedule,
} from '../services/escalationService.js';

const router = Router();
router.use(requireAuth);

router.get('/', requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'), async (_req, res) => {
  await evaluateMissedDoseEscalations();

  const escalations = db
    .prepare(
      `SELECT e.*,
              r.full_name AS resident_name,
              r.resident_code,
              r.room_number,
              r.wing,
              cg.name AS caregiver_name,
              nu.name AS nurse_name,
              dr.name AS doctor_name,
              rb.name AS resolved_by_name
       FROM missed_dose_escalations e
       JOIN residents r ON r.id = e.resident_id
       LEFT JOIN staff cg ON cg.id = e.assigned_caregiver_id
       LEFT JOIN staff nu ON nu.id = e.assigned_nurse_id
       LEFT JOIN staff dr ON dr.id = e.assigned_doctor_id
       LEFT JOIN staff rb ON rb.id = e.resolved_by
       ORDER BY
         CASE e.status WHEN 'Active' THEN 1 ELSE 2 END,
         e.current_stage DESC,
         e.id DESC
       LIMIT 150`
    )
    .all();

  const settingsRows = db
    .prepare(
      `SELECT key, value FROM settings
       WHERE key IN ('escalation_stage2_interval_minutes', 'escalation_stage3_interval_minutes', 'escalation_auto_enabled')`
    )
    .all() as Array<{ key: string; value: string }>;

  const config: Record<string, string> = {
    escalation_stage2_interval_minutes: '15',
    escalation_stage3_interval_minutes: '15',
    escalation_auto_enabled: 'true',
  };
  for (const row of settingsRows) config[row.key] = row.value;

  const deliveries = db
    .prepare(
      `SELECT nd.*, s.name AS recipient_name, s.role AS recipient_role
       FROM notification_deliveries nd
       LEFT JOIN staff s ON s.id = nd.recipient_user_id
       WHERE nd.event_type IN ('escalation_stage_1', 'escalation_stage_2', 'escalation_stage_3', 'resident_sos')
       ORDER BY nd.id DESC
       LIMIT 100`
    )
    .all();

  const sosEvents = db
    .prepare(
      `SELECT se.*,
              r.full_name AS resident_name,
              r.resident_code,
              r.room_number,
              r.wing,
              nu.name AS nurse_name,
              dr.name AS doctor_name,
              ack.name AS acknowledged_by_name,
              res.name AS resolved_by_name
       FROM resident_sos_events se
       JOIN residents r ON r.id = se.resident_id
       LEFT JOIN staff nu ON nu.id = se.assigned_nurse_id
       LEFT JOIN staff dr ON dr.id = se.assigned_doctor_id
       LEFT JOIN staff ack ON ack.id = se.acknowledged_by
       LEFT JOIN staff res ON res.id = se.resolved_by
       ORDER BY
         CASE se.status WHEN 'Active' THEN 1 WHEN 'Acknowledged' THEN 2 ELSE 3 END,
         se.id DESC
       LIMIT 100`
    )
    .all();

  res.json({ escalations, config, deliveries, sosEvents });
});

router.put('/config', requireRole('Administrator', 'Manager'), (req: AuthedRequest, res) => {
  const {
    escalation_stage2_interval_minutes,
    escalation_stage3_interval_minutes,
    escalation_auto_enabled,
  } = req.body as {
    escalation_stage2_interval_minutes?: number | string;
    escalation_stage3_interval_minutes?: number | string;
    escalation_auto_enabled?: boolean | string;
  };

  const s2 = Number(escalation_stage2_interval_minutes ?? 15);
  const s3 = Number(escalation_stage3_interval_minutes ?? 15);
  if (!Number.isFinite(s2) || s2 < 1 || s2 > 180 || !Number.isFinite(s3) || s3 < 1 || s3 > 180) {
    res.status(400).json({ error: 'Escalation intervals must be between 1 and 180 minutes.' });
    return;
  }

  const autoVal =
    typeof escalation_auto_enabled === 'boolean'
      ? String(escalation_auto_enabled)
      : escalation_auto_enabled === 'false'
      ? 'false'
      : 'true';

  const upsert = db.prepare(
    `INSERT INTO settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  upsert.run('escalation_stage2_interval_minutes', String(Math.round(s2)));
  upsert.run('escalation_stage3_interval_minutes', String(Math.round(s3)));
  upsert.run('escalation_auto_enabled', autoVal);

  logAudit(
    req.user!,
    'ESCALATION_CONFIG_UPDATED',
    'settings',
    'escalation',
    `Updated escalation config: stage2=${Math.round(s2)}m, stage3=${Math.round(s3)}m, auto=${autoVal}.`
  );
  res.json({
    config: {
      escalation_stage2_interval_minutes: String(Math.round(s2)),
      escalation_stage3_interval_minutes: String(Math.round(s3)),
      escalation_auto_enabled: autoVal,
    },
  });
});

// Explicitly confirm an Overdue dose as Missed and immediately trigger Stage 1 Caregiver escalation
router.post('/confirm-missed/:scheduleId', requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver'), async (req: AuthedRequest, res) => {
  const scheduleId = Number(req.params.scheduleId);
  const sched = db
    .prepare(
      `SELECT ms.id, ms.status, ms.medicine_name, r.full_name AS resident_name, r.status AS resident_status,
              p.status AS rx_status
       FROM medication_schedules ms
       JOIN residents r ON r.id = ms.resident_id
       JOIN prescriptions p ON p.id = ms.prescription_id
       WHERE ms.id = ?`
    )
    .get(scheduleId) as
    | {
        id: number;
        status: string;
        medicine_name: string;
        resident_name: string;
        resident_status: string;
        rx_status: string;
      }
    | undefined;

  if (!sched) {
    res.status(404).json({ error: 'Scheduled dose not found.' });
    return;
  }
  if (['Administered', 'Refused', 'Withheld', 'Cancelled'].includes(sched.status)) {
    res.status(409).json({ error: `Cannot mark schedule as missed because its status is ${sched.status}.` });
    return;
  }
  if (sched.resident_status !== 'Active' || sched.rx_status !== 'Active') {
    res.status(409).json({ error: 'Cannot escalate an inactive resident or discontinued prescription.' });
    return;
  }

  db.prepare(`UPDATE medication_schedules SET status = 'Missed' WHERE id = ? AND status IN ('Scheduled', 'Pending', 'Overdue', 'Missed')`).run(scheduleId);
  logAudit(req.user!, 'DOSE_CONFIRMED_MISSED', 'schedule', String(scheduleId), `Confirmed ${sched.medicine_name} for ${sched.resident_name} as Missed.`);

  const out = await createOrTriggerStage1ForSchedule(scheduleId, new Date(), req.user!);
  res.json({ message: 'Dose confirmed as missed and Stage 1 escalation checked.', ...out });
});

// Manually advance / evaluate pending escalations (also usable by tests with optional simulatedNow ISO string outside production)
router.post('/evaluate', requireRole('Administrator', 'Manager'), async (req: AuthedRequest, res) => {
  const { simulatedNow } = (req.body || {}) as { simulatedNow?: string };
  let evalDate = new Date();
  if (simulatedNow && process.env.NODE_ENV !== 'production') {
    const parsed = new Date(simulatedNow);
    if (!Number.isNaN(parsed.getTime())) {
      evalDate = parsed;
    }
  }
  await evaluateMissedDoseEscalations(evalDate);
  res.json({ evaluatedAt: evalDate.toISOString() });
});

router.post('/:id/resolve', requireRole('Administrator', 'Manager', 'Nurse', 'Doctor'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { resolution_note } = (req.body || {}) as { resolution_note?: string };
  if (!resolution_note?.trim()) {
    res.status(400).json({ error: 'Clinical resolution note is required to close an escalation.' });
    return;
  }

  const esc = db
    .prepare(`SELECT id, schedule_id, status FROM missed_dose_escalations WHERE id = ?`)
    .get(id) as { id: number; schedule_id: number; status: string } | undefined;

  if (!esc) {
    res.status(404).json({ error: 'Escalation not found.' });
    return;
  }
  if (esc.status !== 'Active') {
    res.status(409).json({ error: `Escalation is already ${esc.status}.` });
    return;
  }

  resolveEscalationsForSchedule(esc.schedule_id, req.user!, resolution_note.trim());
  const updated = db.prepare(`SELECT * FROM missed_dose_escalations WHERE id = ?`).get(id);
  res.json({ escalation: updated });
});

router.post('/sos/:id/acknowledge', requireRole('Administrator', 'Manager', 'Nurse', 'Doctor', 'Caregiver'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const sos = db.prepare(`SELECT id, resident_id, status FROM resident_sos_events WHERE id = ?`).get(id) as
    | { id: number; resident_id: number; status: string }
    | undefined;
  if (!sos) {
    res.status(404).json({ error: 'SOS alert not found.' });
    return;
  }
  db.prepare(
    `UPDATE resident_sos_events
     SET status = 'Acknowledged',
         acknowledged_by = ?,
         acknowledged_at = datetime('now'),
         updated_at = datetime('now')
     WHERE id = ? AND status = 'Active'`
  ).run(req.user!.id, id);

  logAudit(req.user!, 'RESIDENT_SOS_ACKNOWLEDGED', 'resident_sos', String(id), `Acknowledged resident SOS alert #${id}.`);
  const updated = db.prepare(`SELECT * FROM resident_sos_events WHERE id = ?`).get(id);
  res.json({ sosEvent: updated });
});

router.post('/sos/:id/resolve', requireRole('Administrator', 'Manager', 'Nurse', 'Doctor'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { resolution_note } = (req.body || {}) as { resolution_note?: string };
  if (!resolution_note?.trim()) {
    res.status(400).json({ error: 'Clinical response note is required to resolve an SOS alert.' });
    return;
  }

  const sos = db.prepare(`SELECT id, status FROM resident_sos_events WHERE id = ?`).get(id) as
    | { id: number; status: string }
    | undefined;
  if (!sos) {
    res.status(404).json({ error: 'SOS alert not found.' });
    return;
  }

  db.prepare(
    `UPDATE resident_sos_events
     SET status = 'Resolved',
         resolved_by = ?,
         resolved_at = datetime('now'),
         resolution_note = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(req.user!.id, resolution_note.trim().slice(0, 600), id);

  logAudit(req.user!, 'RESIDENT_SOS_RESOLVED', 'resident_sos', String(id), `Resolved SOS alert #${id}: ${resolution_note.trim()}`);
  const updated = db.prepare(`SELECT * FROM resident_sos_events WHERE id = ?`).get(id);
  res.json({ sosEvent: updated });
});

export default router;
