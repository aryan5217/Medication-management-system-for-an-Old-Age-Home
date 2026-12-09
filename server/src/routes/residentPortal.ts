import { Router } from 'express';
import { checkRateLimitPersistent, db, formatLocalDate, syncSchedulesForDate } from '../db.js';
import { AuthedRequest, logAudit, requireAuth, requireRole } from '../middleware/auth.js';
import { describeFoodTiming, getMealSchedules } from '../services/foodTiming.js';
import { processResidentAssistantQuery } from '../services/residentAssistantService.js';
import { triggerResidentSosEvent } from '../services/sosSafetyEngine.js';

const router = Router();
router.use(requireAuth, requireRole('Resident'));

function sanitizeMeetingUrl(url?: string | null): string {
  const clean = (url || '').trim();
  return /^https:\/\//i.test(clean) ? clean : '';
}

function buildOneTapContacts(residentId: number) {
  const resident = db
    .prepare(`SELECT primary_physician, primary_physician_id FROM residents WHERE id = ?`)
    .get(residentId) as { primary_physician: string; primary_physician_id: number | null } | undefined;

  let doctor = resident?.primary_physician_id
    ? (db
        .prepare(`SELECT id, name, phone, video_meeting_url FROM staff WHERE id = ? AND role = 'Doctor' AND active = 1`)
        .get(resident.primary_physician_id) as { id: number; name: string; phone: string; video_meeting_url?: string } | undefined)
    : undefined;
  if (!doctor && resident?.primary_physician) {
    doctor = db
      .prepare(`SELECT id, name, phone, video_meeting_url FROM staff WHERE role = 'Doctor' AND active = 1 AND lower(name) = lower(?) LIMIT 1`)
      .get(resident.primary_physician.trim()) as { id: number; name: string; phone: string; video_meeting_url?: string } | undefined;
  }
  if (!doctor) {
    doctor = db
      .prepare(`SELECT id, name, phone, video_meeting_url FROM staff WHERE role = 'Doctor' AND active = 1 ORDER BY id ASC LIMIT 1`)
      .get() as { id: number; name: string; phone: string; video_meeting_url?: string } | undefined;
  }

  const nurse = db
    .prepare(`SELECT id, name, phone, video_meeting_url FROM staff WHERE role = 'Nurse' AND active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as { id: number; name: string; phone: string; video_meeting_url?: string } | undefined;

  const caregiver = db
    .prepare(`SELECT id, name, phone, video_meeting_url FROM staff WHERE role = 'Caregiver' AND active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as { id: number; name: string; phone: string; video_meeting_url?: string } | undefined;

  const familyLink = db
    .prepare(
      `SELECT fl.relationship, fl.whatsapp_phone, fl.sms_phone, fl.video_meeting_url,
              s.name AS family_name, s.phone AS staff_phone, s.video_meeting_url AS staff_video_url
       FROM family_resident_links fl
       JOIN staff s ON s.id = fl.family_user_id
       WHERE fl.resident_id = ? AND fl.active = 1 AND s.active = 1
       ORDER BY fl.id ASC LIMIT 1`
    )
    .get(residentId) as
    | {
        relationship: string;
        whatsapp_phone: string;
        sms_phone: string;
        video_meeting_url: string;
        family_name: string;
        staff_phone: string;
        staff_video_url: string;
      }
    | undefined;

  const fallbackResidentEmergency = db
    .prepare(`SELECT emergency_contact_name, emergency_contact_phone FROM residents WHERE id = ?`)
    .get(residentId) as { emergency_contact_name: string; emergency_contact_phone: string } | undefined;

  const familyPhone =
    familyLink?.sms_phone?.trim() ||
    familyLink?.whatsapp_phone?.trim() ||
    familyLink?.staff_phone?.trim() ||
    fallbackResidentEmergency?.emergency_contact_phone?.trim() ||
    '';

  const familyName =
    familyLink?.family_name
      ? `${familyLink.family_name} (${familyLink.relationship})`
      : fallbackResidentEmergency?.emergency_contact_name || 'Family Contact';

  return {
    doctor: {
      role: 'Doctor',
      name: doctor?.name || resident?.primary_physician || 'Attending Doctor',
      phone: doctor?.phone?.trim() || '',
      videoUrl: sanitizeMeetingUrl(doctor?.video_meeting_url),
      available: Boolean(doctor?.phone?.trim() || sanitizeMeetingUrl(doctor?.video_meeting_url)),
    },
    nurse: {
      role: 'Nurse',
      name: nurse?.name || 'On-duty Nurse',
      phone: nurse?.phone?.trim() || '',
      videoUrl: sanitizeMeetingUrl(nurse?.video_meeting_url),
      available: Boolean(nurse?.phone?.trim() || sanitizeMeetingUrl(nurse?.video_meeting_url)),
    },
    caregiver: {
      role: 'Caregiver',
      name: caregiver?.name || 'Care Assistant',
      phone: caregiver?.phone?.trim() || '',
      videoUrl: sanitizeMeetingUrl(caregiver?.video_meeting_url),
      available: Boolean(caregiver?.phone?.trim() || sanitizeMeetingUrl(caregiver?.video_meeting_url)),
    },
    family: {
      role: 'Family',
      name: familyName,
      phone: familyPhone,
      videoUrl: sanitizeMeetingUrl(familyLink?.video_meeting_url || familyLink?.staff_video_url),
      available: Boolean(
        familyPhone || sanitizeMeetingUrl(familyLink?.video_meeting_url || familyLink?.staff_video_url)
      ),
    },
  };
}

router.get('/overview', (req: AuthedRequest, res) => {
  const residentId = req.user!.residentId!;
  const todayStr = formatLocalDate(new Date());
  syncSchedulesForDate(todayStr);
  const meals = getMealSchedules();

  const resident = db
    .prepare(
      `SELECT id, resident_code, full_name, room_number, wing, allergies, conditions, primary_physician, photo_url, status
       FROM residents WHERE id = ?`
    )
    .get(residentId);

  if (!resident) {
    res.status(404).json({ error: 'Resident profile not found.' });
    return;
  }

  const rawSchedules = db
    .prepare(
      `SELECT ms.id, ms.prescription_id, ms.medicine_name, ms.dosage, ms.scheduled_date, ms.scheduled_time, ms.status,
              p.instructions, p.indication, p.route, p.frequency, p.food_timing, p.food_timing_minutes,
              ar.outcome AS recorded_outcome, ar.administered_at, ar.administered_by_name, ar.clinical_notes
       FROM medication_schedules ms
       JOIN prescriptions p ON p.id = ms.prescription_id
       LEFT JOIN administration_records ar ON ar.schedule_id = ms.id
       WHERE ms.resident_id = ? AND ms.scheduled_date = ?
       ORDER BY ms.scheduled_time ASC`
    )
    .all(residentId, todayStr) as Array<{
    scheduled_time: string;
    food_timing: string;
    food_timing_minutes: number | null;
    status: string;
    recorded_outcome: string | null;
    [k: string]: unknown;
  }>;

  const todayMedicines = rawSchedules.map((s) => ({
    ...s,
    ...describeFoodTiming(s.food_timing, s.food_timing_minutes, s.scheduled_time, meals),
  }));

  const prescriptions = db
    .prepare(
      `SELECT id, rx_code, medicine_name, dosage, route, frequency, schedule_times, prescribing_doctor,
              instructions, indication, food_timing, food_timing_minutes, status
       FROM prescriptions
       WHERE resident_id = ? AND status = 'Active'
       ORDER BY id ASC`
    )
    .all(residentId) as Array<{
    schedule_times: string;
    food_timing: string;
    food_timing_minutes: number | null;
    [k: string]: unknown;
  }>;

  const activePrescriptions = prescriptions.map((rx) => {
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

  const vitals = db
    .prepare(
      `SELECT * FROM resident_vitals
       WHERE resident_id = ?
       ORDER BY recorded_at DESC, id DESC
       LIMIT 10`
    )
    .all(residentId);

  const notes = db
    .prepare(
      `SELECT * FROM resident_notes
       WHERE resident_id = ?
       ORDER BY created_at DESC, id DESC`
    )
    .all(residentId);

  const needs = db
    .prepare(
      `SELECT * FROM resident_needs
       WHERE resident_id = ?
       ORDER BY CASE status WHEN 'Open' THEN 1 WHEN 'In Progress' THEN 2 ELSE 3 END, id DESC`
    )
    .all(residentId);

  const activeSos = db
    .prepare(
      `SELECT * FROM resident_sos_events
       WHERE resident_id = ? AND status IN ('Active', 'Acknowledged')
       ORDER BY id DESC LIMIT 5`
    )
    .all(residentId);

  const takenCount = todayMedicines.filter((m) => m.status === 'Administered' || m.recorded_outcome === 'Administered').length;
  const pendingCount = todayMedicines.filter((m) => m.status === 'Scheduled' || m.status === 'Pending').length;
  const missedCount = todayMedicines.filter((m) => m.status === 'Overdue' || m.status === 'Missed').length;
  const exceptionCount = todayMedicines.filter((m) => m.status === 'Refused' || m.status === 'Withheld').length;

  res.json({
    date: todayStr,
    resident,
    summary: {
      totalToday: todayMedicines.length,
      takenCount,
      pendingCount,
      missedCount,
      exceptionCount,
    },
    todayMedicines,
    activePrescriptions,
    vitals,
    latestVital: vitals[0] ?? null,
    notes,
    needs,
    activeSos,
    contacts: buildOneTapContacts(residentId),
  });
});

// Resident Personal Notes (strictly scoped to req.user!.residentId!)
router.get('/notes', (req: AuthedRequest, res) => {
  const notes = db
    .prepare(`SELECT * FROM resident_notes WHERE resident_id = ? ORDER BY created_at DESC, id DESC`)
    .all(req.user!.residentId!);
  res.json({ notes });
});

router.post('/notes', (req: AuthedRequest, res) => {
  const residentId = req.user!.residentId!;
  const { title, content, category = 'personal', is_private = false } = req.body as {
    title?: string;
    content?: string;
    category?: string;
    is_private?: boolean;
  };

  if (!title?.trim() || !content?.trim()) {
    res.status(400).json({ error: 'Please enter a note title and message.' });
    return;
  }

  const ins = db
    .prepare(
      `INSERT INTO resident_notes (resident_id, author_type, author_user_id, category, title, content, is_private, status)
       VALUES (?, 'Resident', ?, ?, ?, ?, ?, 'Open')`
    )
    .run(
      residentId,
      residentId,
      String(category).trim().slice(0, 40),
      title.trim().slice(0, 120),
      content.trim().slice(0, 1000),
      is_private ? 1 : 0
    );

  logAudit(req.user!, 'RESIDENT_NOTE_CREATED', 'resident_note', String(ins.lastInsertRowid), `Created ${is_private ? 'private' : 'shared'} note.`);
  const created = db.prepare(`SELECT * FROM resident_notes WHERE id = ? AND resident_id = ?`).get(ins.lastInsertRowid, residentId);
  res.status(201).json({ note: created });
});

router.patch('/notes/:noteId', (req: AuthedRequest, res) => {
  const residentId = req.user!.residentId!;
  const noteId = Number(req.params.noteId);
  const existing = db
    .prepare(`SELECT id, resident_id FROM resident_notes WHERE id = ?`)
    .get(noteId) as { id: number; resident_id: number } | undefined;

  if (!existing || existing.resident_id !== residentId) {
    res.status(403).json({ error: 'Access denied: you can only modify your own personal notes.' });
    return;
  }

  const { title, content, category, is_private } = req.body as {
    title?: string;
    content?: string;
    category?: string;
    is_private?: boolean;
  };

  db.prepare(
    `UPDATE resident_notes
     SET title = COALESCE(NULLIF(?, ''), title),
         content = COALESCE(NULLIF(?, ''), content),
         category = COALESCE(NULLIF(?, ''), category),
         is_private = COALESCE(?, is_private),
         updated_at = datetime('now')
     WHERE id = ? AND resident_id = ?`
  ).run(
    typeof title === 'string' ? title.trim().slice(0, 120) : '',
    typeof content === 'string' ? content.trim().slice(0, 1000) : '',
    typeof category === 'string' ? category.trim().slice(0, 40) : '',
    typeof is_private === 'boolean' ? (is_private ? 1 : 0) : null,
    noteId,
    residentId
  );

  const updated = db.prepare(`SELECT * FROM resident_notes WHERE id = ? AND resident_id = ?`).get(noteId, residentId);
  res.json({ note: updated });
});

router.delete('/notes/:noteId', (req: AuthedRequest, res) => {
  const residentId = req.user!.residentId!;
  const noteId = Number(req.params.noteId);
  const existing = db
    .prepare(`SELECT id, resident_id FROM resident_notes WHERE id = ?`)
    .get(noteId) as { id: number; resident_id: number } | undefined;

  if (!existing || existing.resident_id !== residentId) {
    res.status(403).json({ error: 'Access denied: you can only delete your own personal notes.' });
    return;
  }

  db.prepare(`DELETE FROM resident_notes WHERE id = ? AND resident_id = ?`).run(noteId, residentId);
  res.json({ deleted: true });
});

// Resident My Needs List (strictly scoped to req.user!.residentId!)
router.get('/needs', (req: AuthedRequest, res) => {
  const needs = db
    .prepare(`SELECT * FROM resident_needs WHERE resident_id = ? ORDER BY id DESC`)
    .all(req.user!.residentId!);
  res.json({ needs });
});

router.post('/needs', (req: AuthedRequest, res) => {
  const residentId = req.user!.residentId!;
  const { title, category = 'assistance', urgency = 'Normal', details = '' } = req.body as {
    title?: string;
    category?: string;
    urgency?: 'Normal' | 'Soon' | 'Urgent';
    details?: string;
  };

  if (!title?.trim()) {
    res.status(400).json({ error: 'Please describe what you need.' });
    return;
  }
  const cleanUrgency = ['Normal', 'Soon', 'Urgent'].includes(urgency) ? urgency : 'Normal';

  const ins = db
    .prepare(
      `INSERT INTO resident_needs (resident_id, title, category, urgency, status, details)
       VALUES (?, ?, ?, ?, 'Open', ?)`
    )
    .run(residentId, title.trim().slice(0, 140), String(category).trim().slice(0, 40), cleanUrgency, String(details).trim().slice(0, 500));

  db.prepare(
    `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
     VALUES ('resident_need', ?, ?, ?, 'resident', ?, 0)`
  ).run(
    cleanUrgency === 'Urgent' ? 'warning' : 'info',
    `Resident Need Request (${req.user!.name})`,
    `${req.user!.name} (${req.user!.shift}) added request: "${title.trim().slice(0, 140)}"`,
    residentId
  );

  const created = db.prepare(`SELECT * FROM resident_needs WHERE id = ? AND resident_id = ?`).get(ins.lastInsertRowid, residentId);
  res.status(201).json({ need: created });
});

router.patch('/needs/:needId', (req: AuthedRequest, res) => {
  const residentId = req.user!.residentId!;
  const needId = Number(req.params.needId);
  const existing = db
    .prepare(`SELECT id, resident_id FROM resident_needs WHERE id = ?`)
    .get(needId) as { id: number; resident_id: number } | undefined;

  if (!existing || existing.resident_id !== residentId) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const { title, status, details, urgency } = req.body as {
    title?: string;
    status?: 'Open' | 'Cancelled';
    details?: string;
    urgency?: 'Normal' | 'Soon' | 'Urgent';
  };

  const nextStatus = status && ['Open', 'Cancelled'].includes(status) ? status : null;
  const nextUrgency = urgency && ['Normal', 'Soon', 'Urgent'].includes(urgency) ? urgency : null;

  db.prepare(
    `UPDATE resident_needs
     SET title = COALESCE(NULLIF(?, ''), title),
         details = COALESCE(?, details),
         urgency = COALESCE(?, urgency),
         status = COALESCE(?, status),
         updated_at = datetime('now')
     WHERE id = ? AND resident_id = ?`
  ).run(
    typeof title === 'string' ? title.trim().slice(0, 140) : '',
    typeof details === 'string' ? details.trim().slice(0, 500) : null,
    nextUrgency,
    nextStatus,
    needId,
    residentId
  );

  const updated = db.prepare(`SELECT * FROM resident_needs WHERE id = ? AND resident_id = ?`).get(needId, residentId);
  res.json({ need: updated });
});

router.delete('/needs/:needId', (req: AuthedRequest, res) => {
  const residentId = req.user!.residentId!;
  const needId = Number(req.params.needId);
  const existing = db
    .prepare(`SELECT id, resident_id FROM resident_needs WHERE id = ?`)
    .get(needId) as { id: number; resident_id: number } | undefined;

  if (!existing || existing.resident_id !== residentId) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  db.prepare(`DELETE FROM resident_needs WHERE id = ? AND resident_id = ?`).run(needId, residentId);
  res.json({ deleted: true });
});

// Direct SOS Button Endpoint
router.post('/sos', async (req: AuthedRequest, res) => {
  const residentId = req.user!.residentId!;
  const { message = 'Resident pressed the Emergency SOS button.' } = (req.body || {}) as { message?: string };

  const sos = await triggerResidentSosEvent({
    residentId,
    source: 'button',
    rawMessage: String(message).trim() || 'Direct SOS button triggered',
    triggerPhrase: 'Emergency SOS button',
    bucket: 'direct_button',
    severity: 'critical',
  });

  res.status(201).json({
    isEmergency: true,
    emergency: sos,
  });
});

// AI Health Assistant + Deterministic SOS Safety Engine (text & voice transcript)
router.post('/assistant/ask', async (req: AuthedRequest, res) => {
  const residentId = req.user!.residentId!;
  if (!checkRateLimitPersistent(`resident-ai:${residentId}`, 30, 15 * 60 * 1000)) {
    res.status(429).json({
      error: 'Too many assistant questions in a short time. Please rest a moment or call your nurse directly.',
    });
    return;
  }

  const { question, channel = 'text', history } = (req.body || {}) as {
    question?: string;
    channel?: 'text' | 'voice';
    history?: Array<{ sender: 'resident' | 'assistant'; text: string }>;
  };

  if (!question || typeof question !== 'string' || !question.trim()) {
    res.status(400).json({ error: 'Please type or speak a question first.' });
    return;
  }

  const result = await processResidentAssistantQuery({
    residentId,
    question: question.trim(),
    channel: channel === 'voice' ? 'voice' : 'text',
    history,
  });

  res.json(result);
});

export default router;
