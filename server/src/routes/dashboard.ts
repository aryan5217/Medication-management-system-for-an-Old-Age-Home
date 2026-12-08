import { Router } from 'express';
import { addDays, db, formatLocalDate, syncSchedulesForDate } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { describeFoodTiming, getMealSchedules } from '../services/foodTiming.js';
import { evaluateMissedDoseEscalations } from '../services/escalationService.js';

const router = Router();
router.use(requireAuth, requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'));

router.get('/', async (_req, res) => {
  const today = new Date();
  const todayStr = formatLocalDate(today);
  syncSchedulesForDate(todayStr);
  await evaluateMissedDoseEscalations(today);
  const meals = getMealSchedules();

  const residentCountRow = db
    .prepare(`SELECT COUNT(*) AS count FROM residents WHERE status = 'Active'`)
    .get() as { count: number };

  const todayStats = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'Administered' THEN 1 ELSE 0 END) AS administered,
         SUM(CASE WHEN status IN ('Scheduled', 'Pending') THEN 1 ELSE 0 END) AS pending,
         SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS due_now,
         SUM(CASE WHEN status = 'Overdue' THEN 1 ELSE 0 END) AS overdue,
         SUM(CASE WHEN status = 'Refused' THEN 1 ELSE 0 END) AS refused,
         SUM(CASE WHEN status = 'Withheld' THEN 1 ELSE 0 END) AS withheld
       FROM medication_schedules
       WHERE scheduled_date = ?`
    )
    .get(todayStr) as {
    total: number;
    administered: number | null;
    pending: number | null;
    due_now: number | null;
    overdue: number | null;
    refused: number | null;
    withheld: number | null;
  };

  const todayScheduleRaw = db
    .prepare(
      `SELECT
         ms.id,
         ms.prescription_id,
         ms.resident_id,
         ms.inventory_id,
         ms.medicine_name,
         ms.dosage,
         ms.scheduled_date,
         ms.scheduled_time,
         ms.status,
         r.full_name AS resident_name,
         r.resident_code,
         r.room_number,
         r.wing,
         r.allergies,
         r.photo_url AS resident_photo_url,
         p.instructions,
         p.route,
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
       WHERE ms.scheduled_date = ?
       ORDER BY
         CASE ms.status
           WHEN 'Overdue' THEN 1
           WHEN 'Missed' THEN 1
           WHEN 'Pending' THEN 2
           WHEN 'Scheduled' THEN 3
           ELSE 4
         END,
         ms.scheduled_time ASC`
    )
    .all(todayStr) as Array<{
    scheduled_time: string;
    food_timing: string;
    food_timing_minutes: number | null;
    [k: string]: unknown;
  }>;

  const todaySchedule = todayScheduleRaw.map((row) => ({
    ...row,
    ...describeFoodTiming(row.food_timing, row.food_timing_minutes, row.scheduled_time, meals),
  }));

  const upcomingRemindersRaw = db
    .prepare(
      `SELECT
         ms.id,
         ms.medicine_name,
         ms.dosage,
         ms.scheduled_time,
         ms.status,
         r.full_name AS resident_name,
         r.room_number,
         p.food_timing,
         p.food_timing_minutes
       FROM medication_schedules ms
       JOIN residents r ON r.id = ms.resident_id
       JOIN prescriptions p ON p.id = ms.prescription_id
       WHERE ms.scheduled_date = ?
         AND ms.status IN ('Pending', 'Scheduled')
       ORDER BY ms.scheduled_time ASC
       LIMIT 5`
    )
    .all(todayStr) as Array<{
    scheduled_time: string;
    food_timing: string;
    food_timing_minutes: number | null;
    [k: string]: unknown;
  }>;

  const upcomingReminders = upcomingRemindersRaw.map((row) => ({
    ...row,
    ...describeFoodTiming(row.food_timing, row.food_timing_minutes, row.scheduled_time, meals),
  }));

  const overdueAlerts = db
    .prepare(
      `SELECT
         ms.id,
         ms.medicine_name,
         ms.scheduled_time,
         r.full_name AS resident_name,
         r.room_number
       FROM medication_schedules ms
       JOIN residents r ON r.id = ms.resident_id
       WHERE ms.scheduled_date = ? AND ms.status = 'Overdue'
       ORDER BY ms.scheduled_time ASC
       LIMIT 6`
    )
    .all(todayStr);

  const expiryDaysSetting = db
    .prepare(`SELECT value FROM settings WHERE key = 'expiry_alert_days'`)
    .get() as { value: string } | undefined;
  const expiryDays = expiryDaysSetting ? Number(expiryDaysSetting.value) || 45 : 45;
  const expiryCutoff = formatLocalDate(addDays(today, expiryDays));

  const inventoryAlerts = db
    .prepare(
      `SELECT id, med_code, name, strength, quantity, reorder_level, unit, expiry_date
       FROM inventory
       WHERE quantity <= reorder_level OR expiry_date <= ?
       ORDER BY quantity ASC
       LIMIT 6`
    )
    .all(expiryCutoff);

  const recentActivity = db
    .prepare(
      `SELECT
         ar.id,
         ar.medicine_name,
         ar.dosage,
         ar.outcome,
         ar.administered_at,
         ar.administered_by_name,
         r.full_name AS resident_name,
         r.room_number
       FROM administration_records ar
       JOIN residents r ON r.id = ar.resident_id
       ORDER BY ar.id DESC
       LIMIT 6`
    )
    .all();

  const sevenDaysAgo = formatLocalDate(addDays(today, -6));
  const adherenceRows = db
    .prepare(
      `SELECT
         scheduled_date,
         SUM(CASE WHEN status = 'Administered' THEN 1 ELSE 0 END) AS administered,
         SUM(CASE WHEN status = 'Overdue' THEN 1 ELSE 0 END) AS overdue,
         SUM(CASE WHEN status IN ('Refused', 'Withheld') THEN 1 ELSE 0 END) AS exceptions,
         SUM(CASE WHEN status IN ('Scheduled', 'Pending') THEN 1 ELSE 0 END) AS upcoming
       FROM medication_schedules
       WHERE scheduled_date >= ? AND scheduled_date <= ?
       GROUP BY scheduled_date
       ORDER BY scheduled_date ASC`
    )
    .all(sevenDaysAgo, todayStr) as Array<{
    scheduled_date: string;
    administered: number;
    overdue: number;
    exceptions: number;
    upcoming: number;
  }>;

  const adherenceTrend = adherenceRows.map((row) => ({
    date: row.scheduled_date.slice(5),
    fullDate: row.scheduled_date,
    administered: row.administered || 0,
    overdue: row.overdue || 0,
    exceptions: row.exceptions || 0,
    upcoming: row.upcoming || 0,
  }));

  const activeEscalations = db
    .prepare(
      `SELECT e.id, e.schedule_id, e.resident_id, e.medicine_name, e.dosage, e.scheduled_for,
              e.current_stage, e.stage1_triggered_at, e.stage2_due_at, e.stage3_due_at,
              r.full_name AS resident_name, r.room_number,
              cg.name AS caregiver_name, nu.name AS nurse_name, dr.name AS doctor_name
       FROM missed_dose_escalations e
       JOIN residents r ON r.id = e.resident_id
       LEFT JOIN staff cg ON cg.id = e.assigned_caregiver_id
       LEFT JOIN staff nu ON nu.id = e.assigned_nurse_id
       LEFT JOIN staff dr ON dr.id = e.assigned_doctor_id
       WHERE e.status = 'Active'
       ORDER BY e.current_stage DESC, e.id DESC
       LIMIT 10`
    )
    .all();

  res.json({
    date: todayStr,
    summary: {
      totalResidents: residentCountRow.count,
      dosesScheduledToday: todayStats.total || 0,
      dosesAdministered: todayStats.administered || 0,
      pendingDoses: todayStats.pending || 0,
      dueNowDoses: todayStats.due_now || 0,
      overdueDoses: todayStats.overdue || 0,
      refusedDoses: todayStats.refused || 0,
      withheldDoses: todayStats.withheld || 0,
      activeEscalations: activeEscalations.length,
    },
    todaySchedule,
    upcomingReminders,
    overdueAlerts,
    activeEscalations,
    inventoryAlerts,
    recentActivity,
    adherenceTrend,
  });
});

export default router;
