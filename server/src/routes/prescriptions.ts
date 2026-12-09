import { Router } from 'express';
import { db, formatLocalDate, syncSchedulesForDate } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';
import { describeFoodTiming, getMealSchedules, normalizeFoodTiming } from '../services/foodTiming.js';
import { dispatchFamilyResidentNotification } from '../services/notificationProvider.js';
import { cancelEscalationsForSchedule } from '../services/escalationService.js';

const router = Router();
router.use(requireAuth, requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'));

router.get('/', (req, res) => {
  const { search = '', status = '', residentId = '' } = req.query as Record<string, string>;
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (search.trim()) {
    const q = `%${search.trim().toLowerCase()}%`;
    clauses.push('(lower(p.medicine_name) LIKE ? OR lower(p.rx_code) LIKE ? OR lower(r.full_name) LIKE ? OR lower(p.prescribing_doctor) LIKE ?)');
    params.push(q, q, q, q);
  }
  if (status && status !== 'All') {
    clauses.push('p.status = ?');
    params.push(status);
  }
  if (residentId) {
    clauses.push('p.resident_id = ?');
    params.push(Number(residentId));
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const meals = getMealSchedules();
  const rows = db
    .prepare(
      `SELECT p.*,
         r.full_name AS resident_name,
         r.resident_code,
         r.room_number,
         r.allergies AS resident_allergies,
         i.name AS inventory_name,
         i.quantity AS inventory_quantity,
         i.unit AS inventory_unit
       FROM prescriptions p
       JOIN residents r ON r.id = p.resident_id
       LEFT JOIN inventory i ON i.id = p.inventory_id
       ${where}
       ORDER BY p.status = 'Active' DESC, p.id DESC`
    )
    .all(...params) as Array<{
    schedule_times: string;
    food_timing: string;
    food_timing_minutes: number | null;
    [k: string]: unknown;
  }>;

  const prescriptions = rows.map((rx) => {
    let firstTime: string | undefined;
    try {
      const parsed = JSON.parse(rx.schedule_times);
      if (Array.isArray(parsed) && parsed.length > 0) firstTime = String(parsed[0]);
    } catch {}
    return {
      ...rx,
      ...describeFoodTiming(rx.food_timing, rx.food_timing_minutes, firstTime, meals),
    };
  });

  res.json({ prescriptions });
});

router.post('/', requireRole('Administrator', 'Manager', 'Nurse', 'Doctor'), async (req: AuthedRequest, res) => {
  const {
    resident_id,
    inventory_id,
    medicine_name,
    dosage,
    route = 'Oral',
    frequency,
    schedule_times,
    prescribing_doctor,
    instructions = '',
    indication = '',
    food_timing = 'unspecified',
    food_timing_minutes = null,
    start_date,
    end_date = '',
    status = 'Active',
  } = req.body as {
    resident_id?: number;
    inventory_id?: number | null;
    medicine_name?: string;
    dosage?: string;
    route?: string;
    frequency?: string;
    schedule_times?: string[];
    prescribing_doctor?: string;
    instructions?: string;
    indication?: string;
    food_timing?: string;
    food_timing_minutes?: number | null;
    start_date?: string;
    end_date?: string;
    status?: string;
  };

  if (!resident_id || !medicine_name?.trim() || !dosage?.trim() || !frequency?.trim() || !prescribing_doctor?.trim() || !start_date || !Array.isArray(schedule_times) || schedule_times.length === 0) {
    res.status(400).json({ error: 'Resident, medicine, dosage, frequency, at least one schedule time, prescribing doctor, and start date are required.' });
    return;
  }

  const validTimes = schedule_times.filter((t) => /^\d{2}:\d{2}$/.test(t));
  if (validTimes.length === 0) {
    res.status(400).json({ error: 'Provide valid HH:MM schedule times.' });
    return;
  }

  const cleanFoodTiming = normalizeFoodTiming(food_timing);
  const cleanFoodMins =
    typeof food_timing_minutes === 'number' && Number.isFinite(food_timing_minutes) && food_timing_minutes > 0
      ? Math.round(food_timing_minutes)
      : null;

  const resident = db.prepare(`SELECT id, full_name FROM residents WHERE id = ?`).get(Number(resident_id)) as { id: number; full_name: string } | undefined;
  if (!resident) {
    res.status(404).json({ error: 'Selected resident does not exist.' });
    return;
  }

  const lastRow = db.prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM prescriptions`).get() as { maxId: number };
  const rxCode = `RX-${3001 + lastRow.maxId}`;

  const result = db
    .prepare(
      `INSERT INTO prescriptions (
         rx_code, resident_id, inventory_id, medicine_name, dosage, route, frequency,
         schedule_times, prescribing_doctor, instructions, indication, food_timing, food_timing_minutes,
         start_date, end_date, status, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      rxCode,
      Number(resident_id),
      inventory_id ? Number(inventory_id) : null,
      medicine_name.trim(),
      dosage.trim(),
      route,
      frequency.trim(),
      JSON.stringify(validTimes),
      prescribing_doctor.trim(),
      instructions.trim(),
      typeof indication === 'string' ? indication.trim() : '',
      cleanFoodTiming,
      cleanFoodMins,
      start_date,
      end_date || '',
      status,
      req.user!.id
    );

  const rxId = Number(result.lastInsertRowid);

  if (status === 'Active') {
    syncSchedulesForDate(formatLocalDate(new Date()));
  }

  db.prepare(
    `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
     VALUES ('prescription', 'info', ?, ?, 'prescription', ?, 0)`
  ).run(
    `New Prescription: ${medicine_name.trim()}`,
    `${resident.full_name} prescribed ${medicine_name.trim()} (${dosage.trim()}) by ${prescribing_doctor.trim()}.`,
    rxId
  );

  await dispatchFamilyResidentNotification({
    eventKey: `rx-created:${rxId}`,
    residentId: Number(resident_id),
    eventType: 'prescription_changed',
    medicationName: medicine_name.trim(),
    doseInfo: `${dosage.trim()} (Created)`,
  });

  logAudit(req.user!, 'PRESCRIPTION_CREATED', 'prescription', rxCode, `Created prescription ${rxCode} (${medicine_name.trim()}, food_timing=${cleanFoodTiming}) for ${resident.full_name}.`);
  const created = db.prepare(`SELECT * FROM prescriptions WHERE id = ?`).get(rxId);
  res.status(201).json({ prescription: created });
});

router.put('/:id', requireRole('Administrator', 'Manager', 'Nurse', 'Doctor'), async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM prescriptions WHERE id = ?`).get(id) as
    | { id: number; rx_code: string; resident_id: number; medicine_name: string; status: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Prescription not found.' });
    return;
  }

  const {
    inventory_id,
    medicine_name,
    dosage,
    route = 'Oral',
    frequency,
    schedule_times,
    prescribing_doctor,
    instructions = '',
    indication,
    food_timing = 'unspecified',
    food_timing_minutes = null,
    start_date,
    end_date = '',
    status = 'Active',
  } = req.body as {
    inventory_id?: number | null;
    medicine_name?: string;
    dosage?: string;
    route?: string;
    frequency?: string;
    schedule_times?: string[];
    prescribing_doctor?: string;
    instructions?: string;
    indication?: string;
    food_timing?: string;
    food_timing_minutes?: number | null;
    start_date?: string;
    end_date?: string;
    status?: string;
  };

  if (!medicine_name?.trim() || !dosage?.trim() || !frequency?.trim() || !prescribing_doctor?.trim() || !start_date || !Array.isArray(schedule_times) || schedule_times.length === 0) {
    res.status(400).json({ error: 'All prescription fields and schedule times are required.' });
    return;
  }

  const validTimes = [...new Set(schedule_times.map((t) => String(t).trim()).filter((t) => /^\d{2}:\d{2}$/.test(t)))];
  if (validTimes.length === 0) {
    res.status(400).json({ error: 'Provide valid HH:MM schedule times.' });
    return;
  }

  const cleanFoodTiming = normalizeFoodTiming(food_timing);
  const cleanFoodMins =
    typeof food_timing_minutes === 'number' && Number.isFinite(food_timing_minutes) && food_timing_minutes > 0
      ? Math.round(food_timing_minutes)
      : null;

  db.prepare(
    `UPDATE prescriptions
     SET inventory_id = ?, medicine_name = ?, dosage = ?, route = ?, frequency = ?,
         schedule_times = ?, prescribing_doctor = ?, instructions = ?,
         indication = COALESCE(?, indication),
         food_timing = ?, food_timing_minutes = ?,
         start_date = ?, end_date = ?, status = ?
     WHERE id = ?`
  ).run(
    inventory_id ? Number(inventory_id) : null,
    medicine_name.trim(),
    dosage.trim(),
    route,
    frequency.trim(),
    JSON.stringify(validTimes),
    prescribing_doctor.trim(),
    instructions.trim(),
    typeof indication === 'string' ? indication.trim() : null,
    cleanFoodTiming,
    cleanFoodMins,
    start_date,
    end_date || '',
    status,
    id
  );

  const todayStr = formatLocalDate(new Date());
  if (status === 'Active') {
    const placeholders = validTimes.map(() => '?').join(', ');
    db.prepare(
      `DELETE FROM medication_schedules
       WHERE prescription_id = ?
         AND scheduled_date >= ?
         AND status IN ('Scheduled', 'Pending', 'Overdue')
         AND scheduled_time NOT IN (${placeholders})`
    ).run(id, todayStr, ...validTimes);

    db.prepare(
      `UPDATE medication_schedules
       SET inventory_id = ?, medicine_name = ?, dosage = ?
       WHERE prescription_id = ?
         AND scheduled_date >= ?
         AND status IN ('Scheduled', 'Pending', 'Overdue')`
    ).run(inventory_id ? Number(inventory_id) : null, medicine_name.trim(), dosage.trim(), id, todayStr);

    syncSchedulesForDate(todayStr);
  } else {
    // Cancel active escalations and remove/cancel open future/today unrecorded slots
    const openSchedIds = db
      .prepare(
        `SELECT id FROM medication_schedules
         WHERE prescription_id = ? AND scheduled_date >= ? AND status IN ('Scheduled', 'Pending', 'Overdue', 'Missed')`
      )
      .all(id, todayStr) as Array<{ id: number }>;
    for (const s of openSchedIds) {
      cancelEscalationsForSchedule(s.id, req.user!, `Prescription ${existing.rx_code} set to ${status}.`);
    }
    db.prepare(
      `UPDATE medication_schedules
       SET status = 'Cancelled'
       WHERE prescription_id = ? AND scheduled_date >= ? AND status IN ('Scheduled', 'Pending', 'Overdue', 'Missed')`
    ).run(id, todayStr);
  }

  await dispatchFamilyResidentNotification({
    eventKey: `rx-updated:${id}:${Date.now()}`,
    residentId: existing.resident_id,
    eventType: 'prescription_changed',
    medicationName: medicine_name.trim(),
    doseInfo: `${dosage.trim()} (Status: ${status})`,
  });

  logAudit(req.user!, 'PRESCRIPTION_UPDATED', 'prescription', existing.rx_code, `Updated prescription ${existing.rx_code} (${medicine_name.trim()}, status=${status}, food_timing=${cleanFoodTiming}).`);
  const updated = db.prepare(`SELECT * FROM prescriptions WHERE id = ?`).get(id);
  res.json({ prescription: updated });
});

export default router;
