import { Router } from 'express';
import { checkRateLimitPersistent, db, isExplicitDemoMode } from '../db.js';
import { getEffectiveNotificationMode } from '../services/notificationProvider.js';

const router = Router();

const DEMO_ACCOUNTS_DIRECTORY = [
  { role: 'Administrator', email: 'admin@medicare.org', code: 'STF-001' },
  { role: 'Nurse', email: 'nurse@medicare.org', code: 'STF-002' },
  { role: 'Caregiver', email: 'caregiver@medicare.org', code: 'STF-003' },
  { role: 'Manager', email: 'manager@medicare.org', code: 'STF-004' },
  { role: 'Doctor', email: 'doctor@medicare.org', code: 'STF-005' },
  { role: 'Family', email: 'family@medicare.org', code: 'STF-006' },
] as const;

const DEMO_RESIDENTS_DIRECTORY = [
  { code: 'RES-1001', name: 'Arthur Pendelton', room: '104-A' },
  { code: 'RES-1004', name: 'Evelyn Vance-Miller', room: '205-C' },
] as const;

router.get('/config', (_req, res) => {
  if (!isExplicitDemoMode()) {
    res.json({ demoMode: false });
    return;
  }

  res.json({
    demoMode: true,
    notificationMode: getEffectiveNotificationMode(),
    demoAccounts: DEMO_ACCOUNTS_DIRECTORY,
    demoResidents: DEMO_RESIDENTS_DIRECTORY,
  });
});

router.post('/contact', (req, res) => {
  if (!checkRateLimitPersistent(`contact:${req.ip || 'local'}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many inquiries sent from this address. Please try again later.' });
    return;
  }
  const { name, organization = '', email, phone = '', message } = req.body as Record<string, string>;

  if (!name?.trim() || !email?.trim() || !message?.trim()) {
    res.status(400).json({ error: 'Name, email, and inquiry message are required.' });
    return;
  }

  const result = db
    .prepare(
      `INSERT INTO contact_inquiries (name, organization, email, phone, message)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(name.trim(), organization.trim(), email.trim(), phone.trim(), message.trim());

  db.prepare(
    `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
     VALUES ('inquiry', 'info', ?, ?, 'inquiry', ?, 0)`
  ).run(
    `Care Home Inquiry from ${name.trim()}`,
    `${organization ? organization.trim() + ' — ' : ''}${email.trim()}: ${message.trim().slice(0, 140)}`,
    Number(result.lastInsertRowid)
  );

  res.status(201).json({
    message: 'Thank you for reaching out. Your inquiry has been logged for our care onboarding team.',
  });
});

export default router;
