import { Router } from 'express';
import { checkRateLimitPersistent, db } from '../db.js';

const router = Router();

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
