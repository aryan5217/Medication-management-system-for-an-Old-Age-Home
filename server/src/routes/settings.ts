import { Router } from 'express';
import { db } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'));

router.get('/', (_req, res) => {
  const rows = db.prepare(`SELECT key, value, updated_at FROM settings`).all() as Array<{
    key: string;
    value: string;
    updated_at: string;
  }>;
  const settingsMap: Record<string, string> = {};
  for (const row of rows) {
    settingsMap[row.key] = row.value;
  }
  res.json({ settings: settingsMap });
});

router.put('/', requireRole('Administrator', 'Manager'), (req: AuthedRequest, res) => {
  const updates = req.body as Record<string, string>;
  const allowedKeys = [
    'facility_name',
    'overdue_grace_minutes',
    'low_stock_threshold_default',
    'expiry_alert_days',
    'care_contact_email',
    'care_contact_phone',
  ];

  const upsert = db.prepare(
    `INSERT INTO settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  for (const key of allowedKeys) {
    if (typeof updates[key] === 'string' && updates[key].trim() !== '') {
      upsert.run(key, updates[key].trim());
    }
  }

  logAudit(req.user!, 'SETTINGS_UPDATED', 'settings', 'facility', 'Updated facility medication & alert thresholds.');
  res.json({ message: 'Settings saved successfully.' });
});

router.get('/audit-logs', requireRole('Administrator', 'Manager'), (req, res) => {
  const limit = Math.min(200, Math.max(20, Number(req.query.limit) || 100));
  const logs = db
    .prepare(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?`)
    .all(limit);
  res.json({ logs });
});

export default router;
