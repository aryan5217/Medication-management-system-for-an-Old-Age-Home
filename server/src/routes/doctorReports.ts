import { Router } from 'express';
import { addDays, db, formatLocalDate, formatLocalTime, syncSchedulesForDate } from '../db.js';
import { AuthedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { describeFoodTiming, getMealSchedules } from '../services/foodTiming.js';

const router = Router();
router.use(requireAuth);

function doctorCanAccessResident(
  user: { id: number; name: string; role: string },
  resident: { primary_physician_id: number | null; primary_physician: string }
): boolean {
  if (user.role !== 'Doctor') return true;
  if (resident.primary_physician_id && resident.primary_physician_id === user.id) return true;
  return resident.primary_physician.trim().toLowerCase() === user.name.trim().toLowerCase();
}

function parseIsoDate(raw: unknown): Date | null {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return null;
  const [y, m, d] = raw.trim().split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

interface ScheduleJoinRow {
  id: number;
  prescription_id: number;
  resident_id: number;
  medicine_name: string;
  dosage: string;
  scheduled_date: string;
  scheduled_time: string;
  status: string;
  rx_code: string;
  rx_status: string;
  food_timing: string;
  food_timing_minutes: number | null;
  mar_id: number | null;
  mar_outcome: string | null;
  administered_at: string | null;
  administered_by_name: string | null;
  witness_name: string | null;
  clinical_notes: string | null;
}

function summarizeWindow(
  residentId: number,
  startStr: string,
  endStr: string,
  todayStr: string,
  nowTime: string
) {
  const meals = getMealSchedules();

  const rows = db
    .prepare(
      `SELECT
         ms.id,
         ms.prescription_id,
         ms.resident_id,
         ms.medicine_name,
         ms.dosage,
         ms.scheduled_date,
         ms.scheduled_time,
         ms.status,
         p.rx_code,
         p.status AS rx_status,
         p.food_timing,
         p.food_timing_minutes,
         ar.id AS mar_id,
         ar.outcome AS mar_outcome,
         ar.administered_at,
         ar.administered_by_name,
         ar.witness_name,
         ar.clinical_notes
       FROM medication_schedules ms
       JOIN prescriptions p ON p.id = ms.prescription_id
       LEFT JOIN administration_records ar ON ar.schedule_id = ms.id
       WHERE ms.resident_id = ?
         AND ms.scheduled_date >= ?
         AND ms.scheduled_date <= ?
       ORDER BY ms.scheduled_date ASC, ms.scheduled_time ASC, ms.id ASC`
    )
    .all(residentId, startStr, endStr) as unknown as ScheduleJoinRow[];

  // Ensure schedule_id deduplication even if custom/legacy data existed
  const seenScheduleIds = new Set<number>();

  let administered = 0;
  let missed = 0;
  let pending = 0;
  let cancelled = 0;
  let withheld = 0;
  let refused = 0;

  const dayMap = new Map<
    string,
    {
      date: string;
      label: string;
      administered: number;
      missed: number;
      pending: number;
      withheld: number;
      refused: number;
      cancelled: number;
    }
  >();

  // Pre-populate all days in [startStr .. endStr]
  const startDt = parseIsoDate(startStr)!;
  const endDt = parseIsoDate(endStr)!;
  for (let d = new Date(startDt); d <= endDt; d = addDays(d, 1)) {
    const key = formatLocalDate(d);
    dayMap.set(key, {
      date: key,
      label: key.slice(5),
      administered: 0,
      missed: 0,
      pending: 0,
      withheld: 0,
      refused: 0,
      cancelled: 0,
    });
  }

  const medMap = new Map<
    string,
    {
      prescription_id: number;
      rx_code: string;
      medicine_name: string;
      dosage: string;
      food_timing: string;
      food_timing_label: string;
      administered: number;
      missed: number;
      pending: number;
      withheld: number;
      refused: number;
      cancelled: number;
    }
  >();

  const missedHistory: Array<{
    schedule_id: number;
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
    status: string;
    food_timing_label: string;
    notes: string;
  }> = [];

  const administeredHistory: Array<{
    schedule_id: number;
    mar_id: number | null;
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
    administered_at: string;
    administered_by_name: string;
    witness_name: string;
    clinical_notes: string;
  }> = [];

  const exceptionHistory: Array<{
    schedule_id: number;
    mar_id: number | null;
    outcome: string;
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
    administered_at: string;
    administered_by_name: string;
    witness_name: string;
    clinical_notes: string;
  }> = [];

  for (const row of rows) {
    if (seenScheduleIds.has(row.id)) continue;
    seenScheduleIds.add(row.id);

    const effectiveOutcome = row.mar_outcome || row.status;
    const isFutureSlot =
      row.scheduled_date > todayStr ||
      (row.scheduled_date === todayStr && row.scheduled_time > nowTime);

    const dayEntry = dayMap.get(row.scheduled_date);
    const ft = describeFoodTiming(row.food_timing, row.food_timing_minutes, row.scheduled_time, meals);
    const medKey = `${row.prescription_id}`;
    if (!medMap.has(medKey)) {
      medMap.set(medKey, {
        prescription_id: row.prescription_id,
        rx_code: row.rx_code,
        medicine_name: row.medicine_name,
        dosage: row.dosage,
        food_timing: ft.food_timing,
        food_timing_label: ft.food_timing_label,
        administered: 0,
        missed: 0,
        pending: 0,
        withheld: 0,
        refused: 0,
        cancelled: 0,
      });
    }
    const medEntry = medMap.get(medKey)!;

    const isDiscontinuedUnrecorded =
      !row.mar_outcome &&
      row.rx_status === 'Discontinued' &&
      ['Scheduled', 'Pending'].includes(row.status);

    if (effectiveOutcome === 'Administered') {
      administered += 1;
      if (dayEntry) dayEntry.administered += 1;
      medEntry.administered += 1;
      administeredHistory.push({
        schedule_id: row.id,
        mar_id: row.mar_id,
        medicine_name: row.medicine_name,
        dosage: row.dosage,
        scheduled_date: row.scheduled_date,
        scheduled_time: row.scheduled_time,
        administered_at: row.administered_at || `${row.scheduled_date}T${row.scheduled_time}:00`,
        administered_by_name: row.administered_by_name || 'Staff',
        witness_name: row.witness_name || '',
        clinical_notes: row.clinical_notes || '',
      });
    } else if (effectiveOutcome === 'Cancelled' || isDiscontinuedUnrecorded) {
      cancelled += 1;
      if (dayEntry) dayEntry.cancelled += 1;
      medEntry.cancelled += 1;
    } else if (effectiveOutcome === 'Withheld') {
      withheld += 1;
      if (dayEntry) dayEntry.withheld += 1;
      medEntry.withheld += 1;
      exceptionHistory.push({
        schedule_id: row.id,
        mar_id: row.mar_id,
        outcome: 'Withheld',
        medicine_name: row.medicine_name,
        dosage: row.dosage,
        scheduled_date: row.scheduled_date,
        scheduled_time: row.scheduled_time,
        administered_at: row.administered_at || `${row.scheduled_date}T${row.scheduled_time}:00`,
        administered_by_name: row.administered_by_name || 'Staff',
        witness_name: row.witness_name || '',
        clinical_notes: row.clinical_notes || 'Held per clinical assessment',
      });
    } else if (effectiveOutcome === 'Refused') {
      refused += 1;
      if (dayEntry) dayEntry.refused += 1;
      medEntry.refused += 1;
      exceptionHistory.push({
        schedule_id: row.id,
        mar_id: row.mar_id,
        outcome: 'Refused',
        medicine_name: row.medicine_name,
        dosage: row.dosage,
        scheduled_date: row.scheduled_date,
        scheduled_time: row.scheduled_time,
        administered_at: row.administered_at || `${row.scheduled_date}T${row.scheduled_time}:00`,
        administered_by_name: row.administered_by_name || 'Staff',
        witness_name: row.witness_name || '',
        clinical_notes: row.clinical_notes || 'Resident refused dose',
      });
    } else if (isFutureSlot || effectiveOutcome === 'Scheduled' || effectiveOutcome === 'Pending') {
      // Never count future or still-open within-window slots as missed
      pending += 1;
      if (dayEntry) dayEntry.pending += 1;
      medEntry.pending += 1;
    } else if (effectiveOutcome === 'Overdue' || effectiveOutcome === 'Missed') {
      missed += 1;
      if (dayEntry) dayEntry.missed += 1;
      medEntry.missed += 1;
      missedHistory.push({
        schedule_id: row.id,
        medicine_name: row.medicine_name,
        dosage: row.dosage,
        scheduled_date: row.scheduled_date,
        scheduled_time: row.scheduled_time,
        status: effectiveOutcome,
        food_timing_label: ft.food_timing_label,
        notes: row.clinical_notes || 'Not recorded within administration window',
      });
    }
  }

  // Total Eligible Scheduled Doses excludes future/pending, cancelled/discontinued, and clinically held/withheld slots
  const totalEligible = administered + missed + refused;
  const adherencePercentage =
    totalEligible > 0 ? Math.round((administered / totalEligible) * 1000) / 10 : null;

  const dailySeries = Array.from(dayMap.values()).map((d) => {
    const eligible = d.administered + d.missed + d.refused;
    const adherencePct = eligible > 0 ? Math.round((d.administered / eligible) * 1000) / 10 : null;
    return {
      ...d,
      eligible,
      adherencePct,
    };
  });

  const medicationBreakdown = Array.from(medMap.values()).map((m) => {
    const eligible = m.administered + m.missed + m.refused;
    const adherencePct = eligible > 0 ? Math.round((m.administered / eligible) * 1000) / 10 : null;
    return {
      ...m,
      eligible,
      adherencePct,
      recurringMissed: m.missed >= 2,
    };
  });

  return {
    totalEligible,
    administered,
    missed,
    pending,
    cancelled,
    withheld,
    refused,
    adherencePercentage,
    dailySeries,
    medicationBreakdown,
    missedHistory: missedHistory.reverse(),
    administeredHistory: administeredHistory.reverse(),
    exceptionHistory: exceptionHistory.reverse(),
  };
}

router.get('/residents', requireRole('Doctor', 'Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, resident_code, full_name, wing, room_number, status, primary_physician, primary_physician_id
       FROM residents
       ORDER BY full_name ASC`
    )
    .all() as Array<{
    id: number;
    resident_code: string;
    full_name: string;
    wing: string;
    room_number: string;
    status: string;
    primary_physician: string;
    primary_physician_id: number | null;
  }>;

  const permitted = rows.filter((r) => doctorCanAccessResident(req.user!, r));
  res.json({ residents: permitted });
});

router.get('/weekly', requireRole('Doctor', 'Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const residentId = Number(req.query.residentId);
  if (!residentId || !Number.isFinite(residentId)) {
    res.status(400).json({ error: 'A valid residentId query parameter is required.' });
    return;
  }

  const resident = db
    .prepare(`SELECT * FROM residents WHERE id = ?`)
    .get(residentId) as
    | {
        id: number;
        resident_code: string;
        full_name: string;
        wing: string;
        room_number: string;
        allergies: string;
        conditions: string;
        primary_physician: string;
        primary_physician_id: number | null;
        status: string;
      }
    | undefined;

  if (!resident) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  if (!doctorCanAccessResident(req.user!, resident)) {
    res.status(403).json({
      error: 'Access denied: doctors can only access weekly adherence reports for their assigned residents.',
    });
    return;
  }

  const now = new Date();
  const todayStr = formatLocalDate(now);
  const nowTime = formatLocalTime(now);
  syncSchedulesForDate(todayStr);

  const endParsed = parseIsoDate(req.query.endDate) || now;
  const startParsed = parseIsoDate(req.query.startDate) || addDays(endParsed, -6);
  if (startParsed > endParsed) {
    res.status(400).json({ error: 'startDate must be on or before endDate.' });
    return;
  }

  const dayCount = Math.min(31, Math.max(1, Math.round((endParsed.getTime() - startParsed.getTime()) / 86400000) + 1));
  const startStr = formatLocalDate(startParsed);
  const endStr = formatLocalDate(endParsed);

  const prevEnd = addDays(startParsed, -1);
  const prevStart = addDays(prevEnd, -(dayCount - 1));
  const prevStartStr = formatLocalDate(prevStart);
  const prevEndStr = formatLocalDate(prevEnd);

  const current = summarizeWindow(residentId, startStr, endStr, todayStr, nowTime);
  const previous = summarizeWindow(residentId, prevStartStr, prevEndStr, todayStr, nowTime);

  const adherenceDelta =
    previous.adherencePercentage !== null && current.adherencePercentage !== null
      ? Math.round((current.adherencePercentage - previous.adherencePercentage) * 10) / 10
      : null;

  res.json({
    resident: {
      id: resident.id,
      resident_code: resident.resident_code,
      full_name: resident.full_name,
      wing: resident.wing,
      room_number: resident.room_number,
      allergies: resident.allergies,
      conditions: resident.conditions,
      primary_physician: resident.primary_physician,
      status: resident.status,
    },
    period: {
      startDate: startStr,
      endDate: endStr,
      dayCount,
      previousStartDate: prevStartStr,
      previousEndDate: prevEndStr,
    },
    summary: {
      totalEligibleScheduledDoses: current.totalEligible,
      administeredDoses: current.administered,
      missedDoses: current.missed,
      pendingDoses: current.pending,
      cancelledDoses: current.cancelled,
      withheldDoses: current.withheld,
      refusedDoses: current.refused,
      adherencePercentage: current.adherencePercentage,
      previousWeekAdherencePercentage: previous.adherencePercentage,
      adherenceDelta,
      formula: 'Adherence % = (Administered Doses / Total Eligible Scheduled Doses) × 100',
      eligibilityNote:
        'Total Eligible Scheduled Doses = Administered + Missed/Overdue + Refused. Future/pending, cancelled/discontinued, and clinically held/withheld slots are excluded from missed counts and adherence denominator.',
    },
    dailySeries: current.dailySeries,
    medicationBreakdown: current.medicationBreakdown,
    missedHistory: current.missedHistory,
    administeredHistory: current.administeredHistory,
    exceptionHistory: current.exceptionHistory,
  });
});

export default router;
