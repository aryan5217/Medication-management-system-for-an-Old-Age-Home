import { Router } from 'express';
import { db } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';
import { getMealSchedules } from '../services/foodTiming.js';

const router = Router();
router.use(requireAuth);

function isValidTimeHHMM(val: unknown): val is string {
  if (typeof val !== 'string' || !/^\d{2}:\d{2}$/.test(val.trim())) return false;
  const [hh, mm] = val.trim().split(':').map(Number);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

router.get('/', requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'), (_req, res) => {
  res.json({ meals: getMealSchedules() });
});

router.put('/', requireRole('Administrator', 'Manager'), (req: AuthedRequest, res) => {
  const { meals } = req.body as {
    meals?: Array<{ meal_key: string; meal_name?: string; meal_time: string }>;
  };

  if (!Array.isArray(meals) || meals.length === 0) {
    res.status(400).json({ error: 'Provide a valid meals array.' });
    return;
  }

  const validKeys = new Set(['breakfast', 'lunch', 'dinner']);
  for (const m of meals) {
    if (!validKeys.has(m.meal_key) || !isValidTimeHHMM(m.meal_time)) {
      res.status(400).json({ error: `Invalid meal schedule for "${m.meal_key}". Expected valid HH:MM time.` });
      return;
    }
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const update = db.prepare(
      `UPDATE meal_schedules
       SET meal_name = COALESCE(NULLIF(?, ''), meal_name),
           meal_time = ?,
           updated_by = ?,
           updated_at = datetime('now')
       WHERE meal_key = ?`
    );

    for (const m of meals) {
      update.run(
        typeof m.meal_name === 'string' ? m.meal_name.trim() : '',
        m.meal_time.trim(),
        req.user!.id,
        m.meal_key
      );
    }

    // Deliberately does NOT alter prescriptions.schedule_times or medication_schedules.scheduled_time
    logAudit(
      req.user!,
      'MEAL_SCHEDULES_UPDATED',
      'meal_schedules',
      'facility',
      `Updated configurable meal times: ${meals.map((m) => `${m.meal_key}=${m.meal_time}`).join(', ')}.`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ meals: getMealSchedules(), message: 'Meal schedule updated successfully.' });
});

export default router;
