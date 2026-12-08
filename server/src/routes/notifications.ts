import { Router } from 'express';
import { addDays, db, formatLocalDate, syncSchedulesForDate } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'));

router.get('/', (_req, res) => {
  const today = new Date();
  const todayStr = formatLocalDate(today);
  syncSchedulesForDate(todayStr);

  const persisted = db
    .prepare(`SELECT * FROM notifications ORDER BY is_read ASC, id DESC LIMIT 100`)
    .all();

  const overdueDoses = db
    .prepare(
      `SELECT ms.id, ms.medicine_name, ms.dosage, ms.scheduled_time, r.full_name AS resident_name, r.room_number
       FROM medication_schedules ms
       JOIN residents r ON r.id = ms.resident_id
       WHERE ms.scheduled_date = ? AND ms.status = 'Overdue'
       ORDER BY ms.scheduled_time ASC`
    )
    .all(todayStr);

  const upcomingDoses = db
    .prepare(
      `SELECT ms.id, ms.medicine_name, ms.dosage, ms.scheduled_time, r.full_name AS resident_name, r.room_number
       FROM medication_schedules ms
       JOIN residents r ON r.id = ms.resident_id
       WHERE ms.scheduled_date = ? AND ms.status = 'Pending'
       ORDER BY ms.scheduled_time ASC`
    )
    .all(todayStr);

  const expirySetting = db.prepare(`SELECT value FROM settings WHERE key = 'expiry_alert_days'`).get() as { value: string } | undefined;
  const expiryDays = expirySetting ? Number(expirySetting.value) || 45 : 45;
  const expiryCutoff = formatLocalDate(addDays(today, expiryDays));

  const stockAlerts = db
    .prepare(
      `SELECT id, med_code, name, strength, quantity, reorder_level, unit, expiry_date
       FROM inventory
       WHERE quantity <= reorder_level OR expiry_date <= ?
       ORDER BY expiry_date ASC, quantity ASC`
    )
    .all(expiryCutoff);

  res.json({
    notifications: persisted,
    liveAlerts: {
      overdueDoses,
      upcomingDoses,
      stockAlerts,
    },
  });
});

router.patch('/:id/read', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT id, title FROM notifications WHERE id = ?`).get(id) as
    | { id: number; title: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ?`).run(id);
  logAudit(req.user!, 'NOTIFICATION_READ', 'notification', String(id), `Marked notification read: ${existing.title}`);
  res.json({ message: 'Notification marked as read.' });
});

router.post('/mark-all-read', requireRole('Administrator', 'Manager', 'Nurse'), (req: AuthedRequest, res) => {
  const result = db.prepare(`UPDATE notifications SET is_read = 1 WHERE is_read = 0`).run();
  logAudit(
    req.user!,
    'NOTIFICATIONS_MARKED_READ',
    'notification',
    'all',
    `Marked ${result.changes} unread notification(s) as read.`
  );
  res.json({ message: 'All notifications marked as read.' });
});

export default router;
