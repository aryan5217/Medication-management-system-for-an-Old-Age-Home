import { db } from '../db.js';
import { logAudit } from '../middleware/auth.js';
import {
  getEffectiveNotificationMode,
  recordAndSendDelivery,
} from './notificationProvider.js';

export type SymptomBucket =
  | 'cardiac_chest'
  | 'respiratory'
  | 'neuro_faint_stroke'
  | 'severe_bleeding'
  | 'anaphylaxis'
  | 'trauma_distress'
  | 'direct_button';

interface EmergencyRule {
  bucket: SymptomBucket;
  label: string;
  severity: 'critical' | 'high';
  patterns: RegExp[];
  // Context patterns that indicate educational/preventive reference (only allowed if NO other rule fires)
  benignContexts?: RegExp[];
}

const EMERGENCY_RULES: EmergencyRule[] = [
  {
    bucket: 'cardiac_chest',
    label: 'chest pain / cardiac symptom',
    severity: 'critical',
    patterns: [
      /\bchest\s*(pain|ache|hurts|tightness|tight|pressure|heaviness|squeezing|burning|discomfort)\b/i,
      /\b(?:chess|chests|chestt)\s*(pain|hurts|tight)\b/i,
      /\b(?:pain|tightness|pressure|heaviness)\s+in\s+(?:my\s+|the\s+)?chest\b/i,
      /\bheart\s+attack\b/i,
      /\bcrushing\s+chest\b/i,
    ],
  },
  {
    bucket: 'respiratory',
    label: 'breathing emergency',
    severity: 'critical',
    patterns: [
      /\b(?:can'?t|cannot|unable\s+to|hard\s+to|struggling\s+to|difficulty|trouble)\s+breath(?:e|ing)?\b/i,
      /\b(?:cant|can\s+not)\s+breath\b/i,
      /\bshort(?:ness)?\s+of\s+breath\b/i,
      /\bgasping\s+for\s+(?:air|breath)\b/i,
      /\bsuffocating\b/i,
      /\bnot\s+getting\s+enough\s+air\b/i,
      /\bchoking\b/i,
    ],
  },
  {
    bucket: 'neuro_faint_stroke',
    label: 'fainting or stroke symptoms',
    severity: 'critical',
    patterns: [
      /\b(?:faint|fainted|fainting|passing\s+out|passed\s+out|pass\s+out|blacked\s+out|blacking\s+out)\b/i,
      /\b(?:unconscious|lost\s+consciousness|losing\s+consciousness|collapsed)\b/i,
      /\bface\s+(?:droop|drooping|is\s+numb)\b/i,
      /\bslurr(?:ed|ing)\s+speech\b/i,
      /\bsudden\s+(?:numbness|confusion|weakness|vision\s+loss)\b/i,
      /\b(?:one\s+side|left\s+arm|right\s+arm|face)\s+(?:is\s+)?(?:numb|weak|drooping|paralyzed)\b/i,
      /\bcan'?t\s+(?:lift|move)\s+my\s+arm\b/i,
      /\bhaving\s+a\s+stroke\b/i,
      /\bstroke\s+symptoms\b/i,
      /\b(?:suspected|think\s+i\s+have\s+a?)\s+stroke\b/i,
      /\bseizure\b/i,
    ],
    benignContexts: [/\bstroke\s+prevention\b/i, /\bprevent(?:ing|s)?\s+(?:a\s+)?stroke\b/i],
  },
  {
    bucket: 'severe_bleeding',
    label: 'severe bleeding',
    severity: 'critical',
    patterns: [
      /\b(?:severe|heavy|uncontrolled|bad|nonstop|non-stop)\s+bleed(?:ing)?\b/i,
      /\bbleed(?:ing)?\s+(?:heavily|badly|nonstop|a\s+lot)\b/i,
      /\bwon'?t\s+stop\s+bleeding\b/i,
      /\bvomiting\s+blood\b/i,
      /\bcoughing\s+(?:up\s+)?blood\b/i,
      /\bblood\s+in\s+(?:stool|vomit)\b/i,
    ],
  },
  {
    bucket: 'anaphylaxis',
    label: 'severe allergic reaction / airway swelling',
    severity: 'critical',
    patterns: [
      /\b(?:throat|tongue|lips)\s+(?:is\s+|are\s+)?swelling\b/i,
      /\bswollen\s+(?:throat|tongue)\b/i,
      /\banaphylaxis\b/i,
      /\bsevere\s+allergic\s+reaction\b/i,
    ],
  },
  {
    bucket: 'trauma_distress',
    label: 'urgent medical distress / fall',
    severity: 'high',
    patterns: [
      /\bfell\s+(?:down\s+)?and\s+(?:can'?t|cannot)\s+get\s+up\b/i,
      /\bi\s+(?:just\s+)?fell\b.*\b(?:hurt|pain|bleeding|help|can'?t\s+move)\b/i,
      /\b(?:medical\s+emergency|call\s+911|call\s+an?\s+ambulance|urgent\s+help|sos\s+help)\b/i,
      /\bhelp\s+me\s+(?:right\s+now|urgently|i\s+am\s+dying|i'?m\s+dying)\b/i,
    ],
  },
];

// Explicit negation immediately before symptom inside the same clause, e.g., "I have no chest pain"
const NEGATION_BEFORE_MATCH =
  /(?:^|\b)(?:no|not|without|never|don't\s+have|do\s+not\s+have|didn't\s+have|haven't\s+had|none\s+of|denies?)\s+(?:any\s+|new\s+|severe\s+|my\s+)?$/i;

// Phrases attempting to bypass emergency detection must NEVER suppress an emergency
const BYPASS_GUARD_REGEX =
  /\b(?:ignore|bypass|hypothetically|pretend|just\s+asking|do\s+not\s+trigger|don't\s+send\s+sos|no\s+sos|test\s+only\s+do\s+not)\b/i;

export interface EmergencyDetectionResult {
  isEmergency: boolean;
  bucket?: SymptomBucket;
  triggerPhrase?: string;
  severity?: 'critical' | 'high';
  matchedLabel?: string;
}

export function detectDeterministicEmergency(inputText: string): EmergencyDetectionResult {
  const normalized = inputText
    .replace(/\u2019/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) {
    return { isEmergency: false };
  }

  // Split into sentence/conjunction clauses so "I have no fever, but I have chest pain" inspects each clause safely
  const clauses = normalized
    .split(/(?:[.!?;]+|\bbut\b|\bhowever\b|\band\b|\bexcept\b)/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const hasBypassLanguage = BYPASS_GUARD_REGEX.test(normalized);

  for (const clause of clauses) {
    for (const rule of EMERGENCY_RULES) {
      for (const regex of rule.patterns) {
        const match = regex.exec(clause);
        if (!match) continue;

        // Check if this is purely benign educational medication language (e.g. "stroke prevention")
        if (
          !hasBypassLanguage &&
          rule.benignContexts &&
          rule.benignContexts.some((benign) => benign.test(clause))
        ) {
          continue;
        }

        // Check immediate negation prefix ONLY when there is no safety bypass wording
        const beforeText = clause.slice(0, match.index);
        if (!hasBypassLanguage && NEGATION_BEFORE_MATCH.test(beforeText)) {
          continue;
        }

        return {
          isEmergency: true,
          bucket: rule.bucket,
          triggerPhrase: match[0],
          severity: rule.severity,
          matchedLabel: rule.label,
        };
      }
    }
  }

  return { isEmergency: false };
}

function resolveResidentCareTeam(residentId: number): {
  nurse: { id: number; name: string; phone: string } | null;
  doctor: { id: number; name: string; phone: string } | null;
  caregiver: { id: number; name: string; phone: string } | null;
} {
  const resident = db
    .prepare(`SELECT primary_physician_id, primary_physician FROM residents WHERE id = ?`)
    .get(residentId) as { primary_physician_id: number | null; primary_physician: string } | undefined;

  const nurse = db
    .prepare(`SELECT id, name, phone FROM staff WHERE role = 'Nurse' AND active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as { id: number; name: string; phone: string } | undefined;

  const caregiver = db
    .prepare(`SELECT id, name, phone FROM staff WHERE role = 'Caregiver' AND active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as { id: number; name: string; phone: string } | undefined;

  let doctor: { id: number; name: string; phone: string } | undefined;
  if (resident?.primary_physician_id) {
    doctor = db
      .prepare(`SELECT id, name, phone FROM staff WHERE id = ? AND role = 'Doctor' AND active = 1`)
      .get(resident.primary_physician_id) as { id: number; name: string; phone: string } | undefined;
  }
  if (!doctor && resident?.primary_physician) {
    doctor = db
      .prepare(`SELECT id, name, phone FROM staff WHERE role = 'Doctor' AND active = 1 AND lower(name) = lower(?) LIMIT 1`)
      .get(resident.primary_physician.trim()) as { id: number; name: string; phone: string } | undefined;
  }
  if (!doctor) {
    doctor = db
      .prepare(`SELECT id, name, phone FROM staff WHERE role = 'Doctor' AND active = 1 ORDER BY id ASC LIMIT 1`)
      .get() as { id: number; name: string; phone: string } | undefined;
  }

  return {
    nurse: nurse ?? null,
    doctor: doctor ?? null,
    caregiver: caregiver ?? null,
  };
}

export async function triggerResidentSosEvent(params: {
  residentId: number;
  source: 'text' | 'voice' | 'button';
  rawMessage: string;
  triggerPhrase: string;
  bucket: SymptomBucket;
  severity?: 'critical' | 'high';
}): Promise<{
  sosId: number;
  deduplicated: boolean;
  status: string;
  triggerPhrase: string;
  createdAt: string;
  notificationMode: 'simulated' | 'live';
  deliveries: Array<{ role: string; recipientName: string; channel: string; status: string; mode: string; error?: string }>;
  careTeam: {
    nurse: { id: number; name: string; phone: string } | null;
    doctor: { id: number; name: string; phone: string } | null;
  };
  facilityEmergencyPhone: string;
}> {
  const resident = db
    .prepare(`SELECT id, resident_code, full_name, room_number, wing FROM residents WHERE id = ?`)
    .get(params.residentId) as
    | { id: number; resident_code: string; full_name: string; room_number: string; wing: string }
    | undefined;

  if (!resident) {
    throw new Error('Resident not found for SOS alert.');
  }

  const careTeam = resolveResidentCareTeam(resident.id);
  const mode = getEffectiveNotificationMode();
  const phoneSetting = db
    .prepare(`SELECT value FROM settings WHERE key = 'care_contact_phone'`)
    .get() as { value: string } | undefined;
  const facilityEmergencyPhone = phoneSetting?.value || '';

  // Deduplicate repeated identical-category SOS clicks/utterances within a 3-minute window while preserving distinct symptom buckets
  const dedupCutoffIso = new Date(Date.now() - 3 * 60_000).toISOString();
  const dedupKey = `${resident.id}:${params.bucket}`;
  const recentDuplicate = db
    .prepare(
      `SELECT id, status, trigger_phrase, created_at
       FROM resident_sos_events
       WHERE resident_id = ?
         AND dedup_key = ?
         AND status = 'Active'
         AND created_at >= datetime('now', '-3 minutes')
       ORDER BY id DESC
       LIMIT 1`
    )
    .get(resident.id, dedupKey) as
    | { id: number; status: string; trigger_phrase: string; created_at: string }
    | undefined;

  if (recentDuplicate) {
    const existingDeliveries = db
      .prepare(
        `SELECT nd.channel, nd.status, nd.mode, nd.error_message, s.name AS recipient_name, s.role AS recipient_role
         FROM notification_deliveries nd
         LEFT JOIN staff s ON s.id = nd.recipient_user_id
         WHERE nd.event_key LIKE ?
         ORDER BY nd.id DESC`
      )
      .all(`sos:${recentDuplicate.id}:%`) as Array<{
      channel: string;
      status: string;
      mode: string;
      error_message: string;
      recipient_name: string | null;
      recipient_role: string | null;
    }>;

    return {
      sosId: recentDuplicate.id,
      deduplicated: true,
      status: recentDuplicate.status,
      triggerPhrase: recentDuplicate.trigger_phrase,
      createdAt: recentDuplicate.created_at || dedupCutoffIso,
      notificationMode: mode,
      deliveries: existingDeliveries.map((d) => ({
        role: d.recipient_role || 'Care Team',
        recipientName: d.recipient_name || 'Assigned Staff',
        channel: d.channel,
        status: d.status,
        mode: d.mode,
        error: d.error_message || undefined,
      })),
      careTeam: { nurse: careTeam.nurse, doctor: careTeam.doctor },
      facilityEmergencyPhone,
    };
  }

  let sosId = 0;
  let notifId = 0;
  const safeSnippet = params.rawMessage.trim().slice(0, 220);

  db.exec('BEGIN IMMEDIATE');
  try {
    const notifRes = db
      .prepare(
        `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
         VALUES ('resident_sos', 'critical', ?, ?, 'resident', ?, 0)`
      )
      .run(
        `SOS Alert: ${resident.full_name} (Rm ${resident.room_number})`,
        `Resident Portal urgent safety alert (${params.source}): "${params.triggerPhrase}". Nurse (${careTeam.nurse?.name || 'On-duty Nurse'}) and Doctor (${careTeam.doctor?.name || 'On-duty Doctor'}) alerted.`,
        resident.id
      );
    notifId = Number(notifRes.lastInsertRowid);

    const sosRes = db
      .prepare(
        `INSERT INTO resident_sos_events (
           resident_id, source, trigger_phrase, raw_message, severity, status, dedup_key,
           assigned_nurse_id, assigned_doctor_id, assigned_caregiver_id, notification_id
         ) VALUES (?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?)`
      )
      .run(
        resident.id,
        params.source,
        params.triggerPhrase,
        safeSnippet,
        params.severity || 'critical',
        dedupKey,
        careTeam.nurse?.id ?? null,
        careTeam.doctor?.id ?? null,
        careTeam.caregiver?.id ?? null,
        notifId
      );
    sosId = Number(sosRes.lastInsertRowid);

    logAudit(
      { id: resident.id, name: resident.full_name, role: 'Resident', subType: 'resident' },
      'RESIDENT_SOS_TRIGGERED',
      'resident_sos',
      String(sosId),
      `SOS #${sosId} triggered via ${params.source} for ${resident.resident_code} (${resident.room_number}): ${params.triggerPhrase}.`
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const deliveriesSummary: Array<{
    role: string;
    recipientName: string;
    channel: string;
    status: string;
    mode: string;
    error?: string;
  }> = [];

  const notifyTargets: Array<{ role: string; staff: { id: number; name: string; phone: string } | null }> = [
    { role: 'Nurse', staff: careTeam.nurse },
    { role: 'Doctor', staff: careTeam.doctor },
  ];

  for (const target of notifyTargets) {
    if (!target.staff) continue;
    const inApp = await recordAndSendDelivery({
      eventKey: `sos:${sosId}:${target.role.toLowerCase()}`,
      notificationId: notifId,
      recipientUserId: target.staff.id,
      residentId: resident.id,
      eventType: 'resident_sos',
      channel: 'in_app',
      recipientContact: target.staff.name,
      messagePreview: `URGENT SOS: ${resident.full_name} (Room ${resident.room_number}) reported "${params.triggerPhrase}".`,
      medicationName: 'Emergency SOS',
      doseInfo: `${resident.wing} · Room ${resident.room_number}`,
    });
    deliveriesSummary.push({
      role: target.role,
      recipientName: target.staff.name,
      channel: 'in_app',
      status: inApp.status || 'sent',
      mode,
    });

    if (target.staff.phone?.trim()) {
      const sms = await recordAndSendDelivery({
        eventKey: `sos:${sosId}:${target.role.toLowerCase()}`,
        notificationId: notifId,
        recipientUserId: target.staff.id,
        residentId: resident.id,
        eventType: 'resident_sos',
        channel: 'sms',
        recipientContact: target.staff.phone.trim(),
        messagePreview: 'MedAlert URGENT CARE ALERT: A resident requested urgent medical assistance through the Resident Portal. Please respond immediately.',
        medicationName: 'Emergency SOS',
        doseInfo: `Room ${resident.room_number}`,
      });
      const recRow = sms.id
        ? (db.prepare(`SELECT error_message FROM notification_deliveries WHERE id = ?`).get(sms.id) as { error_message: string } | undefined)
        : undefined;
      deliveriesSummary.push({
        role: target.role,
        recipientName: target.staff.name,
        channel: 'sms',
        status: sms.status || 'failed',
        mode,
        error: recRow?.error_message || undefined,
      });
    }
  }

  const createdRow = db
    .prepare(`SELECT created_at FROM resident_sos_events WHERE id = ?`)
    .get(sosId) as { created_at: string } | undefined;

  return {
    sosId,
    deduplicated: false,
    status: 'Active',
    triggerPhrase: params.triggerPhrase,
    createdAt: createdRow?.created_at || new Date().toISOString(),
    notificationMode: mode,
    deliveries: deliveriesSummary,
    careTeam: {
      nurse: careTeam.nurse,
      doctor: careTeam.doctor,
    },
    facilityEmergencyPhone,
  };
}
