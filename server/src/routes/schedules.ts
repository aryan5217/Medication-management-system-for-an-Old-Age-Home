import { Router } from 'express';
import { db, formatLocalDate, syncSchedulesForDate } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';
import { describeFoodTiming, getMealSchedules } from '../services/foodTiming.js';

const router = Router();
router.use(requireAuth, requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'));

router.get('/', (req, res) => {
  const {
    date = formatLocalDate(new Date()),
    status = '',
    residentId = '',
    window = '',
    search = '',
  } = req.query as Record<string, string>;

  syncSchedulesForDate(date);

  const clauses: string[] = ['ms.scheduled_date = ?'];
  const params: Array<string | number> = [date];

  if (status && status !== 'All') {
    clauses.push('ms.status = ?');
    params.push(status);
  }
  if (residentId) {
    clauses.push('ms.resident_id = ?');
    params.push(Number(residentId));
  }
  if (window === 'Morning') {
    clauses.push("ms.scheduled_time >= '05:00' AND ms.scheduled_time < '12:00'");
  } else if (window === 'Afternoon') {
    clauses.push("ms.scheduled_time >= '12:00' AND ms.scheduled_time < '17:00'");
  } else if (window === 'Evening') {
    clauses.push("ms.scheduled_time >= '17:00' AND ms.scheduled_time < '21:00'");
  } else if (window === 'Night') {
    clauses.push("(ms.scheduled_time >= '21:00' OR ms.scheduled_time < '05:00')");
  }
  if (search.trim()) {
    const q = `%${search.trim().toLowerCase()}%`;
    clauses.push('(lower(r.full_name) LIKE ? OR lower(ms.medicine_name) LIKE ? OR lower(r.room_number) LIKE ?)');
    params.push(q, q, q);
  }

  const meals = getMealSchedules();
  const rows = db
    .prepare(
      `SELECT
         ms.*,
         r.full_name AS resident_name,
         r.resident_code,
         r.room_number,
         r.wing,
         r.allergies,
         r.photo_url AS resident_photo_url,
         p.instructions,
         p.route,
         p.prescribing_doctor,
         p.food_timing,
         p.food_timing_minutes,
         i.quantity AS stock_quantity,
         i.unit AS stock_unit,
         ar.outcome AS recorded_outcome,
         ar.administered_at,
         ar.administered_by_name,
         ar.clinical_notes
       FROM medication_schedules ms
       JOIN residents r ON r.id = ms.resident_id
       JOIN prescriptions p ON p.id = ms.prescription_id
       LEFT JOIN inventory i ON i.id = ms.inventory_id
       LEFT JOIN administration_records ar ON ar.schedule_id = ms.id
       WHERE ${clauses.join(' AND ')}
       ORDER BY ms.scheduled_time ASC, r.room_number ASC`
    )
    .all(...params) as Array<{
    scheduled_time: string;
    food_timing: string;
    food_timing_minutes: number | null;
    [k: string]: unknown;
  }>;

  const schedules = rows.map((row) => ({
    ...row,
    ...describeFoodTiming(row.food_timing, row.food_timing_minutes, row.scheduled_time, meals),
  }));

  res.json({ date, schedules });
});

router.post('/sync', (req: AuthedRequest, res) => {
  const { date = formatLocalDate(new Date()) } = req.body as { date?: string };
  syncSchedulesForDate(date);
  logAudit(req.user!, 'SCHEDULE_SYNCED', 'schedule', date, `Synchronized medication schedule for ${date}.`);
  res.json({ message: `Schedule synchronized for ${date}.` });
});

export default router;
