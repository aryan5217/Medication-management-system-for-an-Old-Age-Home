import { Router } from 'express';
import { db, formatLocalDate, syncSchedulesForDate } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';
import { describeFoodTiming, getMealSchedules } from '../services/foodTiming.js';
import { dispatchFamilyResidentNotification, retryDeliveryById } from '../services/notificationProvider.js';

const router = Router();
router.use(requireAuth);

// Family Portal: strictly scoped to explicitly linked residents of the authenticated Family user
router.get('/overview', requireRole('Family'), (req: AuthedRequest, res) => {
  const todayStr = formatLocalDate(new Date());
  syncSchedulesForDate(todayStr);
  const meals = getMealSchedules();

  const links = db
    .prepare(
      `SELECT fl.*,
              r.resident_code,
              r.full_name AS resident_name,
              r.room_number,
              r.wing,
              r.status AS resident_status,
              r.primary_physician,
              r.photo_url AS resident_photo_url
       FROM family_resident_links fl
       JOIN residents r ON r.id = fl.resident_id
       WHERE fl.family_user_id = ? AND fl.active = 1
       ORDER BY r.full_name ASC`
    )
    .all(req.user!.id) as Array<{
    id: number;
    family_user_id: number;
    resident_id: number;
    relationship: string;
    consent_given: number;
    consent_recorded_at: string;
    notify_in_app: number;
    notify_whatsapp: number;
    notify_sms: number;
    whatsapp_phone: string;
    sms_phone: string;
    notify_administered: number;
    notify_missed: number;
    notify_rx_change: number;
    resident_code: string;
    resident_name: string;
    room_number: string;
    wing: string;
    resident_status: string;
    primary_physician: string;
    resident_photo_url: string;
  }>;

  const linkedResidentIds = links.map((l) => l.resident_id);

  if (linkedResidentIds.length === 0) {
    res.json({
      linkedResidents: [],
      todayDoses: [],
      recentAdministered: [],
      missedDoses: [],
      deliveries: [],
      prescriptions: [],
    });
    return;
  }

  const placeholders = linkedResidentIds.map(() => '?').join(', ');

  const todayDosesRaw = db
    .prepare(
      `SELECT ms.id, ms.resident_id, ms.medicine_name, ms.dosage, ms.scheduled_date, ms.scheduled_time, ms.status,
              r.full_name AS resident_name, r.resident_code,
              p.food_timing, p.food_timing_minutes, p.route
       FROM medication_schedules ms
       JOIN residents r ON r.id = ms.resident_id
       JOIN prescriptions p ON p.id = ms.prescription_id
       WHERE ms.resident_id IN (${placeholders})
         AND ms.scheduled_date = ?
       ORDER BY ms.scheduled_time ASC`
    )
    .all(...linkedResidentIds, todayStr) as Array<{
    id: number;
    resident_id: number;
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
    status: string;
    resident_name: string;
    resident_code: string;
    food_timing: string;
    food_timing_minutes: number | null;
    route: string;
  }>;

  const todayDoses = todayDosesRaw.map((row) => ({
    ...row,
    ...describeFoodTiming(row.food_timing, row.food_timing_minutes, row.scheduled_time, meals),
  }));

  const recentAdministered = db
    .prepare(
      `SELECT ar.id, ar.resident_id, ar.medicine_name, ar.dosage, ar.scheduled_for, ar.outcome, ar.administered_at,
              r.full_name AS resident_name, r.resident_code
       FROM administration_records ar
       JOIN residents r ON r.id = ar.resident_id
       WHERE ar.resident_id IN (${placeholders})
         AND ar.outcome = 'Administered'
       ORDER BY ar.administered_at DESC, ar.id DESC
       LIMIT 25`
    )
    .all(...linkedResidentIds);

  const missedDoses = db
    .prepare(
      `SELECT ms.id, ms.resident_id, ms.medicine_name, ms.dosage, ms.scheduled_date, ms.scheduled_time, ms.status,
              r.full_name AS resident_name, r.resident_code
       FROM medication_schedules ms
       JOIN residents r ON r.id = ms.resident_id
       WHERE ms.resident_id IN (${placeholders})
         AND ms.status IN ('Overdue', 'Missed')
       ORDER BY ms.scheduled_date DESC, ms.scheduled_time DESC
       LIMIT 30`
    )
    .all(...linkedResidentIds);

  const prescriptionsRaw = db
    .prepare(
      `SELECT p.id, p.rx_code, p.resident_id, p.medicine_name, p.dosage, p.route, p.frequency,
              p.schedule_times, p.food_timing, p.food_timing_minutes, p.status,
              r.full_name AS resident_name
       FROM prescriptions p
       JOIN residents r ON r.id = p.resident_id
       WHERE p.resident_id IN (${placeholders})
         AND p.status IN ('Active', 'Paused')
       ORDER BY p.status = 'Active' DESC, p.id DESC`
    )
    .all(...linkedResidentIds) as Array<{
    id: number;
    rx_code: string;
    resident_id: number;
    medicine_name: string;
    dosage: string;
    route: string;
    frequency: string;
    schedule_times: string;
    food_timing: string;
    food_timing_minutes: number | null;
    status: string;
    resident_name: string;
  }>;

  const prescriptions = prescriptionsRaw.map((rx) => {
    let firstTime: string | undefined;
    try {
      const arr = JSON.parse(rx.schedule_times);
      if (Array.isArray(arr) && arr.length > 0) firstTime = arr[0];
    } catch {}
    return {
      ...rx,
      ...describeFoodTiming(rx.food_timing, rx.food_timing_minutes, firstTime, meals),
    };
  });

  const deliveries = db
    .prepare(
      `SELECT nd.*, r.full_name AS resident_name, r.resident_code
       FROM notification_deliveries nd
       JOIN residents r ON r.id = nd.resident_id
       WHERE nd.recipient_user_id = ?
         AND nd.resident_id IN (${placeholders})
       ORDER BY nd.created_at DESC, nd.id DESC
       LIMIT 100`
    )
    .all(req.user!.id, ...linkedResidentIds);

  res.json({
    linkedResidents: links,
    todayDoses,
    recentAdministered,
    missedDoses,
    prescriptions,
    deliveries,
  });
});

// Resident-level isolation check: family users cannot fetch unlinked residents
router.get('/residents/:residentId', requireRole('Family'), (req: AuthedRequest, res) => {
  const residentId = Number(req.params.residentId);
  const link = db
    .prepare(
      `SELECT fl.*, r.resident_code, r.full_name, r.room_number, r.wing, r.status, r.primary_physician
       FROM family_resident_links fl
       JOIN residents r ON r.id = fl.resident_id
       WHERE fl.family_user_id = ? AND fl.resident_id = ? AND fl.active = 1`
    )
    .get(req.user!.id, residentId);

  if (!link) {
    res.status(403).json({ error: 'Access denied: this resident is not linked to your family account.' });
    return;
  }
  res.json({ resident: link });
});

// Family member updates own channel preferences & optional opt-out consent
router.patch('/preferences/:linkId', requireRole('Family'), (req: AuthedRequest, res) => {
  const linkId = Number(req.params.linkId);
  const existing = db
    .prepare(`SELECT * FROM family_resident_links WHERE id = ? AND active = 1`)
    .get(linkId) as { id: number; family_user_id: number; resident_id: number; consent_given: number } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Family resident link not found.' });
    return;
  }
  if (existing.family_user_id !== req.user!.id) {
    res.status(403).json({ error: 'You may only update notification preferences for your own linked residents.' });
    return;
  }

  const {
    notify_in_app,
    notify_whatsapp,
    notify_sms,
    whatsapp_phone,
    sms_phone,
    notify_administered,
    notify_missed,
    notify_rx_change,
    consent_given,
  } = req.body as Record<string, unknown>;

  // Family member may revoke consent (opt-out) but cannot grant initial admin-verified consent themselves
  if (consent_given === true && existing.consent_given !== 1) {
    res.status(403).json({
      error: 'External WhatsApp/SMS consent must be verified and authorized by a facility administrator.',
    });
    return;
  }

  const nextConsent =
    consent_given === false ? 0 : existing.consent_given;

  if (nextConsent !== 1 && (notify_whatsapp === true || notify_sms === true)) {
    res.status(403).json({
      error: 'External WhatsApp and SMS channels cannot be enabled without active administrator-verified consent.',
    });
    return;
  }

  const nextWhatsapp = consent_given === false ? 0 : typeof notify_whatsapp === 'boolean' ? (notify_whatsapp ? 1 : 0) : null;
  const nextSms = consent_given === false ? 0 : typeof notify_sms === 'boolean' ? (notify_sms ? 1 : 0) : null;

  db.prepare(
    `UPDATE family_resident_links
     SET consent_given = ?,
         consent_recorded_at = CASE WHEN ? != consent_given THEN datetime('now') ELSE consent_recorded_at END,
         notify_in_app = COALESCE(?, notify_in_app),
         notify_whatsapp = COALESCE(?, notify_whatsapp),
         notify_sms = COALESCE(?, notify_sms),
         whatsapp_phone = COALESCE(?, whatsapp_phone),
         sms_phone = COALESCE(?, sms_phone),
         notify_administered = COALESCE(?, notify_administered),
         notify_missed = COALESCE(?, notify_missed),
         notify_rx_change = COALESCE(?, notify_rx_change),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    nextConsent,
    nextConsent,
    typeof notify_in_app === 'boolean' ? (notify_in_app ? 1 : 0) : null,
    nextWhatsapp,
    nextSms,
    typeof whatsapp_phone === 'string' ? whatsapp_phone.trim() : null,
    typeof sms_phone === 'string' ? sms_phone.trim() : null,
    typeof notify_administered === 'boolean' ? (notify_administered ? 1 : 0) : null,
    typeof notify_missed === 'boolean' ? (notify_missed ? 1 : 0) : null,
    typeof notify_rx_change === 'boolean' ? (notify_rx_change ? 1 : 0) : null,
    linkId
  );

  logAudit(
    req.user!,
    'FAMILY_PREFERENCES_UPDATED',
    'family_link',
    String(linkId),
    `Family member updated notification preferences for link #${linkId}.`
  );

  const updated = db.prepare(`SELECT * FROM family_resident_links WHERE id = ?`).get(linkId);
  res.json({ link: updated });
});

// Admin/Manager endpoints for managing family-resident relationships & delivery logs
router.get('/admin/links', requireRole('Administrator', 'Manager'), (_req, res) => {
  const links = db
    .prepare(
      `SELECT fl.*,
              s.name AS family_name,
              s.email AS family_email,
              s.staff_code AS family_code,
              s.active AS family_account_active,
              r.resident_code,
              r.full_name AS resident_name,
              r.room_number,
              r.wing
       FROM family_resident_links fl
       JOIN staff s ON s.id = fl.family_user_id
       JOIN residents r ON r.id = fl.resident_id
       ORDER BY fl.active DESC, r.full_name ASC`
    )
    .all();

  const familyUsers = db
    .prepare(
      `SELECT id, staff_code, name, email, phone, active
       FROM staff WHERE role = 'Family' ORDER BY name ASC`
    )
    .all();

  res.json({ links, familyUsers });
});

router.post('/admin/links', requireRole('Administrator', 'Manager'), (req: AuthedRequest, res) => {
  const {
    family_user_id,
    resident_id,
    relationship = 'Family Member',
    consent_given = false,
    notify_in_app = true,
    notify_whatsapp = false,
    notify_sms = false,
    whatsapp_phone = '',
    sms_phone = '',
    notify_administered = true,
    notify_missed = true,
    notify_rx_change = true,
  } = req.body as {
    family_user_id?: number;
    resident_id?: number;
    relationship?: string;
    consent_given?: boolean;
    notify_in_app?: boolean;
    notify_whatsapp?: boolean;
    notify_sms?: boolean;
    whatsapp_phone?: string;
    sms_phone?: string;
    notify_administered?: boolean;
    notify_missed?: boolean;
    notify_rx_change?: boolean;
  };

  if (!family_user_id || !resident_id) {
    res.status(400).json({ error: 'Family user and resident are required.' });
    return;
  }

  const famUser = db
    .prepare(`SELECT id, name, role, phone FROM staff WHERE id = ?`)
    .get(Number(family_user_id)) as { id: number; name: string; role: string; phone: string } | undefined;

  if (!famUser || famUser.role !== 'Family') {
    res.status(400).json({ error: 'Selected user account must have the Family role.' });
    return;
  }

  const resident = db
    .prepare(`SELECT id, full_name, resident_code FROM residents WHERE id = ?`)
    .get(Number(resident_id)) as { id: number; full_name: string; resident_code: string } | undefined;

  if (!resident) {
    res.status(404).json({ error: 'Resident not found.' });
    return;
  }

  const cleanWa = (whatsapp_phone || famUser.phone || '').trim();
  const cleanSms = (sms_phone || famUser.phone || '').trim();

  db.prepare(
    `INSERT INTO family_resident_links (
       family_user_id, resident_id, relationship, consent_given, consent_recorded_at, consent_recorded_by,
       notify_in_app, notify_whatsapp, notify_sms, whatsapp_phone, sms_phone,
       notify_administered, notify_missed, notify_rx_change, active, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))
     ON CONFLICT(family_user_id, resident_id) DO UPDATE SET
       relationship = excluded.relationship,
       consent_given = excluded.consent_given,
       consent_recorded_at = CASE WHEN excluded.consent_given = 1 THEN datetime('now') ELSE family_resident_links.consent_recorded_at END,
       consent_recorded_by = CASE WHEN excluded.consent_given = 1 THEN excluded.consent_recorded_by ELSE family_resident_links.consent_recorded_by END,
       notify_in_app = excluded.notify_in_app,
       notify_whatsapp = excluded.notify_whatsapp,
       notify_sms = excluded.notify_sms,
       whatsapp_phone = excluded.whatsapp_phone,
       sms_phone = excluded.sms_phone,
       notify_administered = excluded.notify_administered,
       notify_missed = excluded.notify_missed,
       notify_rx_change = excluded.notify_rx_change,
       active = 1,
       updated_at = datetime('now')`
  ).run(
    famUser.id,
    resident.id,
    relationship.trim() || 'Family Member',
    consent_given ? 1 : 0,
    consent_given ? new Date().toISOString() : '',
    consent_given ? req.user!.id : null,
    notify_in_app ? 1 : 0,
    notify_whatsapp ? 1 : 0,
    notify_sms ? 1 : 0,
    cleanWa,
    cleanSms,
    notify_administered ? 1 : 0,
    notify_missed ? 1 : 0,
    notify_rx_change ? 1 : 0
  );

  logAudit(
    req.user!,
    'FAMILY_LINK_SAVED',
    'family_link',
    `${famUser.id}-${resident.id}`,
    `Linked ${famUser.name} to ${resident.full_name} (${resident.resident_code}), consent=${consent_given ? 'yes' : 'no'}.`
  );

  const saved = db
    .prepare(`SELECT * FROM family_resident_links WHERE family_user_id = ? AND resident_id = ?`)
    .get(famUser.id, resident.id);
  res.status(201).json({ link: saved });
});

router.patch('/admin/links/:id', requireRole('Administrator', 'Manager'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM family_resident_links WHERE id = ?`).get(id) as
    | { id: number; family_user_id: number; resident_id: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Family link not found.' });
    return;
  }

  const {
    relationship,
    consent_given,
    notify_in_app,
    notify_whatsapp,
    notify_sms,
    whatsapp_phone,
    sms_phone,
    notify_administered,
    notify_missed,
    notify_rx_change,
    active,
  } = req.body as Record<string, unknown>;

  db.prepare(
    `UPDATE family_resident_links
     SET relationship = COALESCE(NULLIF(?, ''), relationship),
         consent_given = COALESCE(?, consent_given),
         consent_recorded_at = CASE WHEN ? = 1 THEN datetime('now') ELSE consent_recorded_at END,
         consent_recorded_by = CASE WHEN ? = 1 THEN ? ELSE consent_recorded_by END,
         notify_in_app = COALESCE(?, notify_in_app),
         notify_whatsapp = COALESCE(?, notify_whatsapp),
         notify_sms = COALESCE(?, notify_sms),
         whatsapp_phone = COALESCE(?, whatsapp_phone),
         sms_phone = COALESCE(?, sms_phone),
         notify_administered = COALESCE(?, notify_administered),
         notify_missed = COALESCE(?, notify_missed),
         notify_rx_change = COALESCE(?, notify_rx_change),
         active = COALESCE(?, active),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    typeof relationship === 'string' ? relationship.trim() : '',
    typeof consent_given === 'boolean' ? (consent_given ? 1 : 0) : null,
    typeof consent_given === 'boolean' && consent_given ? 1 : 0,
    typeof consent_given === 'boolean' && consent_given ? 1 : 0,
    req.user!.id,
    typeof notify_in_app === 'boolean' ? (notify_in_app ? 1 : 0) : null,
    typeof notify_whatsapp === 'boolean' ? (notify_whatsapp ? 1 : 0) : null,
    typeof notify_sms === 'boolean' ? (notify_sms ? 1 : 0) : null,
    typeof whatsapp_phone === 'string' ? whatsapp_phone.trim() : null,
    typeof sms_phone === 'string' ? sms_phone.trim() : null,
    typeof notify_administered === 'boolean' ? (notify_administered ? 1 : 0) : null,
    typeof notify_missed === 'boolean' ? (notify_missed ? 1 : 0) : null,
    typeof notify_rx_change === 'boolean' ? (notify_rx_change ? 1 : 0) : null,
    typeof active === 'boolean' ? (active ? 1 : 0) : null,
    id
  );

  logAudit(req.user!, 'FAMILY_LINK_UPDATED', 'family_link', String(id), `Administrator updated family link #${id}.`);
  const updated = db.prepare(`SELECT * FROM family_resident_links WHERE id = ?`).get(id);
  res.json({ link: updated });
});

router.get('/admin/deliveries', requireRole('Administrator', 'Manager', 'Nurse'), (_req, res) => {
  const deliveries = db
    .prepare(
      `SELECT nd.*, s.name AS recipient_name, s.role AS recipient_role, r.full_name AS resident_name, r.resident_code
       FROM notification_deliveries nd
       LEFT JOIN staff s ON s.id = nd.recipient_user_id
       LEFT JOIN residents r ON r.id = nd.resident_id
       ORDER BY nd.id DESC
       LIMIT 200`
    )
    .all();
  res.json({ deliveries });
});

router.post('/admin/deliveries/:id/retry', requireRole('Administrator', 'Manager', 'Nurse'), async (req: AuthedRequest, res) => {
  const out = await retryDeliveryById(Number(req.params.id), req.user!);
  if ('notFound' in out && out.notFound) {
    res.status(404).json({ error: 'Delivery record not found.' });
    return;
  }
  if ('badRequest' in out) {
    res.status(400).json({ error: out.badRequest });
    return;
  }
  if ('conflict' in out) {
    res.status(409).json({ error: out.conflict });
    return;
  }
  res.json({ delivery: out.delivery });
});

// Safe simulated test trigger for admin testing of WhatsApp/SMS preferences without touching MAR data
router.post('/admin/test-dispatch', requireRole('Administrator', 'Manager'), async (req: AuthedRequest, res) => {
  const { resident_id } = req.body as { resident_id?: number };
  if (!resident_id) {
    res.status(400).json({ error: 'Resident ID is required.' });
    return;
  }
  await dispatchFamilyResidentNotification({
    eventKey: `manual-test:${resident_id}:${Date.now()}`,
    residentId: Number(resident_id),
    eventType: 'prescription_changed',
    medicationName: 'Notification Channel Test',
    doseInfo: 'Simulated test verification',
  });
  logAudit(req.user!, 'FAMILY_NOTIFICATION_TESTED', 'resident', String(resident_id), `Triggered simulated family notification test for resident #${resident_id}.`);
  res.json({ message: 'Family notification dispatch executed in configured mode.' });
});

export default router;
