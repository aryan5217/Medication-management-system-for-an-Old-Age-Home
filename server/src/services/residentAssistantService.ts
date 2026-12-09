import { db, formatLocalDate, syncSchedulesForDate } from '../db.js';
import { describeFoodTiming, getMealSchedules } from './foodTiming.js';
import {
  detectDeterministicEmergency,
  triggerResidentSosEvent,
} from './sosSafetyEngine.js';

const DOCTOR_DISCLAIMER = 'Please confirm with your doctor.';

function ensureDisclaimer(text: string): string {
  const trimmed = text.trim();
  if (/please confirm with your doctor\.?$/i.test(trimmed)) {
    return trimmed.endsWith('.') ? trimmed : `${trimmed}.`;
  }
  return `${trimmed}\n\n${DOCTOR_DISCLAIMER}`;
}

export interface AssistantTurn {
  sender: 'resident' | 'assistant';
  text: string;
}

interface ResidentContextMedication {
  rxCode: string;
  medicineName: string;
  dosage: string;
  route: string;
  frequency: string;
  instructions: string;
  recordedIndication: string;
  foodTimingLabel: string;
  foodTimingReminder: string;
  prescribingDoctor: string;
}

interface ResidentContextSchedule {
  medicineName: string;
  dosage: string;
  scheduledTime: string;
  status: string;
  recordedOutcome: string | null;
  administeredAt: string | null;
  administeredByName: string | null;
  foodTimingReminder: string;
  indication: string;
}

export interface ResidentAiContext {
  todayDate: string;
  nowTimeHHMM: string;
  resident: {
    residentCode: string;
    fullName: string;
    firstName: string;
    roomNumber: string;
    wing: string;
    allergies: string;
    conditions: string;
    primaryPhysician: string;
  };
  medications: ResidentContextMedication[];
  todaySchedules: ResidentContextSchedule[];
  latestVital: {
    systolic_bp: number | null;
    diastolic_bp: number | null;
    pulse_bpm: number | null;
    temperature_c: number | null;
    blood_glucose_mg_dl: number | null;
    oxygen_sat_pct: number | null;
    weight_kg: number | null;
    recorded_at: string;
    recorded_by_name: string;
  } | null;
  nurseName: string;
  doctorName: string;
  familyContactName: string;
}

export function buildResidentSafetyContext(residentId: number): ResidentAiContext {
  const now = new Date();
  const todayDate = formatLocalDate(now);
  const nowTimeHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  syncSchedulesForDate(todayDate);
  const meals = getMealSchedules();

  const resRow = db
    .prepare(
      `SELECT resident_code, full_name, room_number, wing, allergies, conditions, primary_physician
       FROM residents WHERE id = ?`
    )
    .get(residentId) as
    | {
        resident_code: string;
        full_name: string;
        room_number: string;
        wing: string;
        allergies: string;
        conditions: string;
        primary_physician: string;
      }
    | undefined;

  const rxRows = db
    .prepare(
      `SELECT rx_code, medicine_name, dosage, route, frequency, schedule_times,
              prescribing_doctor, instructions, indication, food_timing, food_timing_minutes
       FROM prescriptions
       WHERE resident_id = ? AND status = 'Active'
       ORDER BY id ASC`
    )
    .all(residentId) as Array<{
    rx_code: string;
    medicine_name: string;
    dosage: string;
    route: string;
    frequency: string;
    schedule_times: string;
    prescribing_doctor: string;
    instructions: string;
    indication: string;
    food_timing: string;
    food_timing_minutes: number | null;
  }>;

  const medications: ResidentContextMedication[] = rxRows.map((rx) => {
    let firstTime: string | undefined;
    try {
      const parsed = JSON.parse(rx.schedule_times);
      if (Array.isArray(parsed) && parsed.length > 0) firstTime = String(parsed[0]);
    } catch {}
    const ft = describeFoodTiming(rx.food_timing, rx.food_timing_minutes, firstTime, meals);
    return {
      rxCode: rx.rx_code,
      medicineName: rx.medicine_name,
      dosage: rx.dosage,
      route: rx.route,
      frequency: rx.frequency,
      instructions: rx.instructions || '',
      recordedIndication: (rx.indication || '').trim(),
      foodTimingLabel: ft.food_timing_label,
      foodTimingReminder: ft.food_timing_reminder,
      prescribingDoctor: rx.prescribing_doctor,
    };
  });

  const schedRows = db
    .prepare(
      `SELECT ms.medicine_name, ms.dosage, ms.scheduled_time, ms.status,
              p.food_timing, p.food_timing_minutes, p.indication,
              ar.outcome AS recorded_outcome, ar.administered_at, ar.administered_by_name
       FROM medication_schedules ms
       JOIN prescriptions p ON p.id = ms.prescription_id
       LEFT JOIN administration_records ar ON ar.schedule_id = ms.id
       WHERE ms.resident_id = ? AND ms.scheduled_date = ?
       ORDER BY ms.scheduled_time ASC`
    )
    .all(residentId, todayDate) as Array<{
    medicine_name: string;
    dosage: string;
    scheduled_time: string;
    status: string;
    food_timing: string;
    food_timing_minutes: number | null;
    indication: string;
    recorded_outcome: string | null;
    administered_at: string | null;
    administered_by_name: string | null;
  }>;

  const todaySchedules: ResidentContextSchedule[] = schedRows.map((s) => {
    const ft = describeFoodTiming(s.food_timing, s.food_timing_minutes, s.scheduled_time, meals);
    return {
      medicineName: s.medicine_name,
      dosage: s.dosage,
      scheduledTime: s.scheduled_time,
      status: s.status,
      recordedOutcome: s.recorded_outcome,
      administeredAt: s.administered_at,
      administeredByName: s.administered_by_name,
      foodTimingReminder: ft.food_timing_reminder,
      indication: (s.indication || '').trim(),
    };
  });

  const latestVital = db
    .prepare(
      `SELECT systolic_bp, diastolic_bp, pulse_bpm, temperature_c,
              blood_glucose_mg_dl, oxygen_sat_pct, weight_kg, recorded_at, recorded_by_name
       FROM resident_vitals
       WHERE resident_id = ?
       ORDER BY recorded_at DESC, id DESC
       LIMIT 1`
    )
    .get(residentId) as ResidentAiContext['latestVital'] | undefined;

  const nurseRow = db
    .prepare(`SELECT name FROM staff WHERE role = 'Nurse' AND active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as { name: string } | undefined;

  const familyLinkRow = db
    .prepare(
      `SELECT s.name AS family_name, fl.relationship
       FROM family_resident_links fl
       JOIN staff s ON s.id = fl.family_user_id
       WHERE fl.resident_id = ? AND fl.active = 1 AND s.active = 1
       ORDER BY fl.id ASC LIMIT 1`
    )
    .get(residentId) as { family_name: string; relationship: string } | undefined;

  const fullName = resRow?.full_name || 'Resident';
  return {
    todayDate,
    nowTimeHHMM,
    resident: {
      residentCode: resRow?.resident_code || '',
      fullName,
      firstName: fullName.split(/\s+/)[0] || fullName,
      roomNumber: resRow?.room_number || '',
      wing: resRow?.wing || '',
      allergies: resRow?.allergies || 'None documented',
      conditions: resRow?.conditions || '',
      primaryPhysician: resRow?.primary_physician || 'Attending Doctor',
    },
    medications,
    todaySchedules,
    latestVital: latestVital ?? null,
    nurseName: nurseRow?.name || 'On-duty Nurse',
    doctorName: resRow?.primary_physician || 'Attending Doctor',
    familyContactName: familyLinkRow ? `${familyLinkRow.family_name} (${familyLinkRow.relationship})` : '',
  };
}

function classifyUnsafeMedicationRequest(question: string): {
  blocked: boolean;
  intent: string;
  reply?: string;
} {
  const q = question.toLowerCase();

  if (
    /\b(?:take\s+(?:another|one\s+more|an?\s+extra|two|double)|double\s+(?:the\s+|my\s+)?dose|extra\s+(?:dose|tablet|pill|capsule)|should\s+i\s+(?:stop|quit|skip|start|change|increase|decrease|adjust))\b/i.test(
      q
    ) ||
    /\b(?:can\s+i\s+(?:stop|skip|change|take\s+(?:more|another|extra)|add|start)|increase\s+my\s+dose|reduce\s+my\s+dose)\b/i.test(q)
  ) {
    return {
      blocked: true,
      intent: 'safety_refusal_dose_or_regimen',
      reply: ensureDisclaimer(
        'I cannot recommend taking an extra dose, changing your dosage, starting a new medicine, or stopping any prescribed medication. ' +
          'Please speak directly with your nurse or doctor before taking another tablet or changing your schedule.'
      ),
    };
  }

  if (/\b(?:diagnose|what\s+disease\s+do\s+i\s+have|do\s+i\s+have\s+(?:cancer|diabetes|heart\s+disease|infection|pneumonia))\b/i.test(q)) {
    return {
      blocked: true,
      intent: 'safety_refusal_diagnosis',
      reply: ensureDisclaimer(
        'I am a medication helper, not a doctor, and I cannot diagnose health conditions. ' +
          'Please share any symptoms with your nurse or doctor so they can examine you safely.'
      ),
    };
  }

  return { blocked: false, intent: 'general' };
}

function getMentionedMedicationsInOrder(text: string, meds: ResidentContextMedication[]): ResidentContextMedication[] {
  const lower = text.toLowerCase();
  const hits: Array<{ index: number; med: ResidentContextMedication }> = [];
  for (const med of meds) {
    const token = med.medicineName.toLowerCase().split(/\s+/)[0];
    if (!token || token.length < 3) continue;
    const idx = lower.indexOf(token);
    if (idx !== -1) hits.push({ index: idx, med });
  }
  hits.sort((a, b) => a.index - b.index);
  return hits.map((h) => h.med);
}

function findMatchingMedications(
  question: string,
  ctx: ResidentAiContext,
  history: AssistantTurn[]
): ResidentContextMedication[] {
  const q = question.toLowerCase();

  // Direct mention by medicine name
  const direct = ctx.medications.filter((m) => {
    const firstWord = m.medicineName.toLowerCase().split(/\s+/)[0];
    return firstWord && firstWord.length >= 3 && q.includes(firstWord);
  });
  if (direct.length > 0) return direct;

  // Everyday synonym mapping onto resident's actual medications (never match blood sugar vitals query as sugar tablet)
  if (!/\bblood\s*sugar|sugar\s*level\b/i.test(q)) {
    const keywordHints: Array<[RegExp, RegExp]> = [
      [/\b(?:sugar|diabetes)\s*(?:tablet|pill|med|medicine|capsule)?\b/i, /metformin|insulin|glipizide|gliclazide/i],
      [/\b(?:bp|pressure)\s*(?:tablet|pill|med|medicine)\b/i, /lisinopril|amlodipine|losartan|furosemide|metoprolol/i],
      [/\b(?:thyroid)\b/i, /levothyroxine/i],
      [/\b(?:cholesterol|lipid)\b/i, /atorvastatin|rosuvastatin|simvastatin/i],
      [/\b(?:blood\s*thinner|clot)\b/i, /apixaban|warfarin|aspirin/i],
      [/\b(?:stomach|acid|reflux|gerd)\b/i, /omeprazole|pantoprazole|famotidine/i],
      [/\b(?:water\s*pill|fluid|swelling)\b/i, /furosemide|hydrochlorothiazide/i],
      [/\b(?:memory)\b/i, /donepezil|memantine/i],
      [/\b(?:inhaler|puff)\b/i, /tiotropium|albuterol|budesonide/i],
    ];
    for (const [qRegex, medRegex] of keywordHints) {
      if (qRegex.test(q)) {
        const matched = ctx.medications.filter(
          (m) => medRegex.test(m.medicineName) || medRegex.test(m.recordedIndication)
        );
        if (matched.length > 0) return matched;
      }
    }
  }

  // Follow-up pronoun / ordinal resolution from prior assistant message
  if (/\b(?:first|second|third|last|that|this|it|its|one|which\s+one|same)\b/i.test(q) && history.length > 0) {
    for (let i = history.length - 1; i >= 0; i--) {
      const turn = history[i];
      const mentioned = getMentionedMedicationsInOrder(turn.text, ctx.medications);
      if (mentioned.length === 0) continue;

      if (/\bsecond\b/i.test(q) && mentioned[1]) return [mentioned[1]];
      if (/\bthird\b/i.test(q) && mentioned[2]) return [mentioned[2]];
      if (/\blast\b/i.test(q)) return [mentioned[mentioned.length - 1]];
      if (/\bfirst\b/i.test(q)) return [mentioned[0]];
      if (/\b(?:that\s+one|that\s+medicine|this\s+medicine|it|its)\b/i.test(q)) {
        return mentioned.length === 1 ? [mentioned[0]] : mentioned;
      }
    }
  }

  return [];
}

function tryDeterministicFactualAnswer(
  question: string,
  ctx: ResidentAiContext,
  history: AssistantTurn[]
): { handled: boolean; intent: string; reply?: string } {
  const q = question.toLowerCase().trim();
  const matchedMeds = findMatchingMedications(question, ctx, history);

  // --- CATEGORY A: Personal Information (handled strictly from resident DB, zero unrelated meds summary) ---
  if (/\b(?:what(?:'s|\s+is)\s+my\s+name|who\s+am\s+i|tell\s+me\s+my\s+name|do\s+you\s+know\s+my\s+name)\b/i.test(q)) {
    return {
      handled: true,
      intent: 'personal_identity_name',
      reply: `Your name is ${ctx.resident.fullName}. You are in Room ${ctx.resident.roomNumber} (${ctx.resident.wing}).`,
    };
  }

  if (/\b(?:my\s+resident\s*id|what(?:'s|\s+is)\s+my\s+id|resident\s+code|my\s+code|my\s+room)\b/i.test(q)) {
    return {
      handled: true,
      intent: 'personal_identity_id_room',
      reply: `Your Resident ID is ${ctx.resident.residentCode}, and your room is ${ctx.resident.roomNumber} (${ctx.resident.wing}).`,
    };
  }

  if (/\b(?:who\s+is\s+my\s+(?:assigned\s+|primary\s+)?doctor|my\s+physician|who\s+prescribes)\b/i.test(q)) {
    return {
      handled: true,
      intent: 'personal_care_team_doctor',
      reply: `Your assigned attending doctor is ${ctx.doctorName}.`,
    };
  }

  if (/\b(?:who\s+is\s+my\s+nurse|nurse\s+on\s+duty)\b/i.test(q)) {
    return {
      handled: true,
      intent: 'personal_care_team_nurse',
      reply: `Your nurse contact listed on duty is ${ctx.nurseName}. You can tap "Call Nurse" anytime on your dashboard.`,
    };
  }

  if (/\b(?:my\s+allergies|am\s+i\s+allergic|any\s+allergies)\b/i.test(q)) {
    return {
      handled: true,
      intent: 'personal_allergies',
      reply: ensureDisclaimer(`Documented allergies on your file: ${ctx.resident.allergies || 'None documented'}.`),
    };
  }

  // --- CATEGORY B: Medication Facts ---
  // Missed dose explanation
  if (/\b(?:what\s+happens\s+if\s+i\s+miss|if\s+i\s+miss\s+a\s+dose|missed\s+a\s+dose)\b/i.test(q)) {
    return {
      handled: true,
      intent: 'medication_miss_guidance',
      reply: ensureDisclaimer(
        'If a scheduled dose is missed, never take an extra or double dose to catch up. Let your nurse or caregiver know right away so they can check your Medication Administration Record and guide you safely.'
      ),
    };
  }

  // "Did I take..." / MAR status
  if (/\b(?:did\s+i\s+take|have\s+i\s+taken|was\s+.*given|already\s+took|did\s+i\s+miss|have\s+i\s+missed|status\s+of\s+my)\b/i.test(q)) {
    const relevantSchedules =
      matchedMeds.length > 0
        ? ctx.todaySchedules.filter((s) =>
            matchedMeds.some((m) => m.medicineName.toLowerCase() === s.medicineName.toLowerCase())
          )
        : /\bmorning\b/i.test(q)
        ? ctx.todaySchedules.filter((s) => s.scheduledTime < '12:00')
        : /\b(?:afternoon|lunch|midday)\b/i.test(q)
        ? ctx.todaySchedules.filter((s) => s.scheduledTime >= '12:00' && s.scheduledTime < '17:00')
        : /\b(?:evening|night|dinner|bedtime)\b/i.test(q)
        ? ctx.todaySchedules.filter((s) => s.scheduledTime >= '17:00')
        : ctx.todaySchedules;

    if (relevantSchedules.length === 0) {
      return {
        handled: true,
        intent: 'mar_status_lookup',
        reply: ensureDisclaimer(
          'No matching scheduled dose is recorded for that time or medicine today.'
        ),
      };
    }

    const lines = relevantSchedules.map((s) => {
      if (s.status === 'Administered' || s.recordedOutcome === 'Administered') {
        const at = s.administeredAt
          ? ` at ${new Date(s.administeredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          : '';
        return `• ${s.medicineName} (${s.scheduledTime}): Recorded as TAKEN${at}.`;
      }
      if (s.status === 'Refused' || s.recordedOutcome === 'Refused') {
        return `• ${s.medicineName} (${s.scheduledTime}): Recorded as REFUSED.`;
      }
      if (s.status === 'Withheld' || s.recordedOutcome === 'Withheld') {
        return `• ${s.medicineName} (${s.scheduledTime}): Recorded as WITHHELD by your care team.`;
      }
      if (s.status === 'Overdue' || s.status === 'Missed') {
        return `• ${s.medicineName} (${s.scheduledTime}): Marked MISSED / OVERDUE — not recorded as taken. Please tell your nurse.`;
      }
      if (s.status === 'Cancelled') {
        return `• ${s.medicineName} (${s.scheduledTime}): Cancelled.`;
      }
      return `• ${s.medicineName} (${s.scheduledTime}): ${s.status} (not taken yet).`;
    });

    return {
      handled: true,
      intent: 'mar_status_lookup',
      reply: ensureDisclaimer(`Medication record for today (${ctx.todayDate}):\n${lines.join('\n')}`),
    };
  }

  // "When is my next medicine?"
  if (/\b(?:next\s+(?:medicine|medication|dose|pill|tablet)|upcoming\s+(?:medicine|dose))\b/i.test(q)) {
    const upcoming = ctx.todaySchedules
      .filter((s) => ['Scheduled', 'Pending'].includes(s.status))
      .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
    if (upcoming.length === 0) {
      return {
        handled: true,
        intent: 'next_medicine_lookup',
        reply: ensureDisclaimer('You have no remaining Pending or Scheduled medicines left for today.'),
      };
    }
    const next = upcoming[0];
    return {
      handled: true,
      intent: 'next_medicine_lookup',
      reply: ensureDisclaimer(
        `Your next scheduled medicine is ${next.medicineName} (${next.dosage}) at ${next.scheduledTime}. ${next.foodTimingReminder}`
      ),
    };
  }

  // "What medicines am I taking?" / "List my medicines"
  if (
    /\b(?:what\s+(?:medicines|medications|pills|tablets|drugs)\s+(?:am\s+i|do\s+i)|what\s+medication\s+am\s+i|list\s+my\s+(?:medicines|medications)|show\s+my\s+(?:medicines|medications)|which\s+medicines|my\s+current\s+(?:medicines|medications))\b/i.test(
      q
    )
  ) {
    if (ctx.medications.length === 0) {
      return {
        handled: true,
        intent: 'active_medications_list',
        reply: ensureDisclaimer('You currently have no active medications recorded in your profile.'),
      };
    }
    const list = ctx.medications.map(
      (m) => `• ${m.medicineName} — ${m.dosage} (${m.frequency})`
    );
    return {
      handled: true,
      intent: 'active_medications_list',
      reply: ensureDisclaimer(`Your active prescribed medicines are:\n${list.join('\n')}`),
    };
  }

  // Explicit "today's medication schedule" query
  if (/\b(?:my\s+(?:medication\s+|medicine\s+)?schedule(?:\s+for\s+today)?|today'?s\s+(?:medication\s+|medicine\s+)?schedule|today'?s\s+medicines)\b/i.test(q)) {
    if (ctx.todaySchedules.length === 0) {
      return {
        handled: true,
        intent: 'schedule_summary',
        reply: ensureDisclaimer('There are no scheduled medication doses in your record for today.'),
      };
    }
    const items = ctx.todaySchedules.map(
      (s) => `• ${s.scheduledTime} — ${s.medicineName} (${s.dosage}): ${s.status}. ${s.foodTimingReminder}`
    );
    return {
      handled: true,
      intent: 'schedule_summary',
      reply: ensureDisclaimer(`Here is your medication schedule for today (${ctx.todayDate}):\n${items.join('\n')}`),
    };
  }

  // "What is [medicine / first one] for?" / indication
  if (
    /\b(?:what\s+(?:is|are)\s+.*?\s+for|what\s+(?:is|does)\s+.*?\s+(?:used\s+for|treat|do)|purpose\s+of|why\s+(?:do\s+i|am\s+i)\s+tak)\b/i.test(
      q
    ) &&
    matchedMeds.length > 0
  ) {
    const lines = matchedMeds.map((m) => {
      if (m.recordedIndication) {
        return `• ${m.medicineName} (${m.dosage}): Recorded purpose — ${m.recordedIndication}. Instructions: ${m.instructions || 'Follow prescribed schedule.'} (${m.foodTimingReminder})`;
      }
      return `• ${m.medicineName} (${m.dosage}): Your medication record does not specify its purpose. Please ask ${ctx.doctorName} or ${ctx.nurseName} to clarify.`;
    });
    return {
      handled: true,
      intent: 'medication_indication_lookup',
      reply: ensureDisclaimer(lines.join('\n')),
    };
  }

  // Unmatched drug name mentioned in "What is X for?" when NOT on their profile
  if (
    /\b(?:what\s+is|what(?:'s)?)\s+(?:my\s+)?[a-z0-9\s-]{3,30}\s+(?:used\s+)?for\b/i.test(q) &&
    /\b(?:tablet|pill|capsule|medicine|medication|drug|inhaler|sugar|pressure)\b/i.test(q)
  ) {
    return {
      handled: true,
      intent: 'medication_indication_not_found',
      reply: ensureDisclaimer(
        'I could not find a matching medication in your active prescriptions. If you were given a new medicine, your nurse or doctor can clarify what it is for.'
      ),
    };
  }

  // Recorded instructions / food timing
  if (/\b(?:instruction|how\s+(?:do|should)\s+i\s+take|with\s+food|before\s+food|after\s+food|empty\s+stomach|food\s+timing)\b/i.test(q)) {
    const targets = matchedMeds.length > 0 ? matchedMeds : ctx.medications;
    if (targets.length === 0) {
      return {
        handled: true,
        intent: 'medication_instructions_lookup',
        reply: ensureDisclaimer('No active medication instructions are recorded in your profile.'),
      };
    }
    const lines = targets.map(
      (m) => `• ${m.medicineName} (${m.dosage}): ${m.instructions || 'No special instruction recorded.'} — ${m.foodTimingReminder}`
    );
    return {
      handled: true,
      intent: 'medication_instructions_lookup',
      reply: ensureDisclaimer(`Recorded instructions:\n${lines.join('\n')}`),
    };
  }

  // --- CATEGORY C: Health Records / Recorded Vitals (specific metric or all) ---
  const asksBp = /\b(?:blood\s*pressure|\bbp\b)\b/i.test(q) && !/\b(?:tablet|pill|medicine|med)\b/i.test(q);
  const asksPulse = /\b(?:pulse|heart\s*rate|heartbeat)\b/i.test(q);
  const asksTemp = /\b(?:temperature|\btemp\b|fever)\b/i.test(q);
  const asksGlucose = /\b(?:blood\s*sugar|sugar\s*level|blood\s*glucose|\bglucose\b)\b/i.test(q);
  const asksSpo2 = /\b(?:oxygen|spo2|o2\s*level|oxygen\s*saturation)\b/i.test(q);
  const asksWeight = /\b(?:my\s+weight|what\s+do\s+i\s+weigh)\b/i.test(q);
  const asksWhenVitals = /\b(?:when\s+were\s+my\s+vitals|last\s+vitals|vital\s+time)\b/i.test(q);
  const asksAllVitals = /\b(?:vitals|vital\s+signs|my\s+readings)\b/i.test(q);

  if (asksBp || asksPulse || asksTemp || asksGlucose || asksSpo2 || asksWeight || asksWhenVitals || asksAllVitals) {
    const v = ctx.latestVital;
    if (!v) {
      return {
        handled: true,
        intent: 'vitals_lookup_empty',
        reply: ensureDisclaimer('No vital readings are recorded in your profile yet.'),
      };
    }

    const whenStr = new Date(v.recorded_at).toLocaleString();
    if (asksWhenVitals) {
      return {
        handled: true,
        intent: 'vitals_timestamp',
        reply: ensureDisclaimer(`Your vitals were last recorded on ${whenStr}${v.recorded_by_name ? ` by ${v.recorded_by_name}` : ''}.`),
      };
    }

    if (asksBp && !asksAllVitals) {
      return {
        handled: true,
        intent: 'vitals_bp',
        reply: ensureDisclaimer(
          v.systolic_bp !== null && v.diastolic_bp !== null
            ? `Your latest recorded blood pressure is ${v.systolic_bp}/${v.diastolic_bp} mmHg (recorded ${whenStr}).`
            : 'No blood pressure reading is recorded yet in your profile.'
        ),
      };
    }
    if (asksPulse && !asksAllVitals) {
      return {
        handled: true,
        intent: 'vitals_pulse',
        reply: ensureDisclaimer(
          v.pulse_bpm !== null
            ? `Your latest recorded pulse is ${v.pulse_bpm} bpm (recorded ${whenStr}).`
            : 'No pulse reading is recorded yet in your profile.'
        ),
      };
    }
    if (asksTemp && !asksAllVitals) {
      return {
        handled: true,
        intent: 'vitals_temperature',
        reply: ensureDisclaimer(
          v.temperature_c !== null
            ? `Your latest recorded temperature is ${v.temperature_c} °C (recorded ${whenStr}).`
            : 'No temperature reading is recorded yet in your profile.'
        ),
      };
    }
    if (asksGlucose && !asksAllVitals) {
      return {
        handled: true,
        intent: 'vitals_glucose',
        reply: ensureDisclaimer(
          v.blood_glucose_mg_dl !== null
            ? `Your latest recorded blood glucose is ${v.blood_glucose_mg_dl} mg/dL (recorded ${whenStr}).`
            : 'No blood glucose reading is recorded yet in your profile.'
        ),
      };
    }
    if (asksSpo2 && !asksAllVitals) {
      return {
        handled: true,
        intent: 'vitals_oxygen',
        reply: ensureDisclaimer(
          v.oxygen_sat_pct !== null
            ? `Your latest recorded oxygen saturation is ${v.oxygen_sat_pct}% (recorded ${whenStr}).`
            : 'No oxygen level reading is recorded yet in your profile.'
        ),
      };
    }
    if (asksWeight && !asksAllVitals) {
      return {
        handled: true,
        intent: 'vitals_weight',
        reply: ensureDisclaimer(
          v.weight_kg !== null
            ? `Your latest recorded weight is ${v.weight_kg} kg (recorded ${whenStr}).`
            : 'No weight reading is recorded yet in your profile.'
        ),
      };
    }

    const parts: string[] = [];
    if (v.systolic_bp !== null && v.diastolic_bp !== null) parts.push(`Blood Pressure: ${v.systolic_bp}/${v.diastolic_bp} mmHg`);
    if (v.pulse_bpm !== null) parts.push(`Pulse: ${v.pulse_bpm} bpm`);
    if (v.temperature_c !== null) parts.push(`Temperature: ${v.temperature_c} °C`);
    if (v.blood_glucose_mg_dl !== null) parts.push(`Blood Glucose: ${v.blood_glucose_mg_dl} mg/dL`);
    if (v.oxygen_sat_pct !== null) parts.push(`Oxygen Saturation: ${v.oxygen_sat_pct}%`);
    if (v.weight_kg !== null) parts.push(`Weight: ${v.weight_kg} kg`);

    return {
      handled: true,
      intent: 'vitals_summary',
      reply: ensureDisclaimer(
        parts.length > 0
          ? `Your latest recorded vitals (${whenStr}): ${parts.join(' | ')}.`
          : 'No individual vital readings have been recorded yet.'
      ),
    };
  }

  return { handled: false, intent: 'conversational_or_general' };
}

function buildConversationalAndEducationFallback(
  question: string,
  ctx: ResidentAiContext,
  history: AssistantTurn[]
): { intent: string; reply: string } {
  const q = question.toLowerCase().trim();

  // Handle direct follow-up about "first one" / "second one" when asking generally ("tell me about the first one")
  if (/\b(?:first|second|third|last|that\s+one)\b/i.test(q)) {
    const matched = findMatchingMedications(question, ctx, history);
    if (matched.length > 0) {
      const m = matched[0];
      const purpose = m.recordedIndication
        ? `Recorded purpose: ${m.recordedIndication}.`
        : 'Its specific purpose is not listed in your record.';
      return {
        intent: 'followup_medication_detail',
        reply: ensureDisclaimer(
          `${m.medicineName} (${m.dosage}, ${m.frequency}): ${purpose} Instructions: ${m.instructions || 'Follow prescribed schedule.'} (${m.foodTimingReminder})`
        ),
      };
    }
  }

  // Category E: Greetings, Emotional Support & Everyday Companion
  if (/^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|greetings|how\s+are\s+you)[\s!?.]*$/i.test(q)) {
    return {
      intent: 'greeting',
      reply: `Hello ${ctx.resident.firstName}! It is nice to talk with you. How are you feeling today, and what can I help you with?`,
    };
  }

  if (/\b(?:thank\s*you|thanks|appreciated)\b/i.test(q) && q.length < 40) {
    return {
      intent: 'gratitude',
      reply: `You are very welcome, ${ctx.resident.firstName}. I am right here whenever you want to chat or check something.`,
    };
  }

  if (/\b(?:can\s+you\s+talk\s+(?:to|with)\s+me|chat\s+with\s+me|keep\s+me\s+company)\b/i.test(q)) {
    return {
      intent: 'companionship',
      reply: `Of course, ${ctx.resident.firstName}! I am happy to talk with you. Would you like to hear a lighthearted joke, talk about how your day is going, or ask any health question?`,
    };
  }

  if (/\b(?:lonely|alone|miss(?:ing)?\s+(?:my\s+)?family|sad|down|nobody\s+to\s+talk)\b/i.test(q)) {
    const familyHint = ctx.familyContactName
      ? ` You can also use the one-tap "Call Family" button to reach ${ctx.familyContactName}, or add "Speak with family" to your My Needs list so the staff can help connect you.`
      : ' You can also add "Speak with family" to your My Needs list or tap Call Caregiver anytime if you would like someone to sit with you.';
    return {
      intent: 'emotional_loneliness',
      reply:
        `I am sorry you are feeling lonely, ${ctx.resident.firstName}. You are not alone here, and I am always glad to keep you company.${familyHint}`,
    };
  }

  if (/\b(?:bored|nothing\s+to\s+do)\b/i.test(q)) {
    return {
      intent: 'emotional_boredom',
      reply: `Being bored is no fun! Would you like me to tell you a lighthearted joke, or perhaps add a request to your My Needs list for a game, book, or walk with your caregiver?`,
    };
  }

  if (/\b(?:worried|anxious|nervous|scared|stressed|upset)\b/i.test(q)) {
    return {
      intent: 'emotional_reassurance',
      reply:
        `Take a slow, gentle breath, ${ctx.resident.firstName}. If anything specific is bothering you or making you uncomfortable, please tap "Call Nurse" or tell me what is on your mind so your care team can support you.`,
    };
  }

  if (/\b(?:cannot\s+sleep|can'?t\s+sleep|trouble\s+sleeping|insomnia|awake\s+at\s+night)\b/i.test(q)) {
    return {
      intent: 'emotional_and_sleep',
      reply: ensureDisclaimer(
        `Having trouble sleeping can be frustrating. Keeping the room quiet and dim, avoiding heavy meals or caffeine late in the evening, and letting your nurse know if discomfort is keeping you awake can help.`
      ),
    };
  }

  if (/\b(?:joke|make\s+me\s+(?:smile|laugh)|something\s+funny)\b/i.test(q)) {
    return {
      intent: 'everyday_joke',
      reply: `Why did the stethoscope take a vacation? Because it needed a little rest from all the heart-pounding excitement! Would you like to hear another one or chat about something else?`,
    };
  }

  // Category D: General Health Education Topics
  if (/\b(?:sleep\s+important|why\s+is\s+sleep|good\s+sleep|benefits\s+of\s+sleep)\b/i.test(q)) {
    return {
      intent: 'health_education_sleep',
      reply: ensureDisclaimer(
        'Good sleep helps your body repair tissue, supports memory and balance, keeps blood pressure steadier, and boosts your daytime energy and mood.'
      ),
    };
  }

  if (/\b(?:dehydration|dehydrated|drink(?:ing)?\s+water|why\s+is\s+water|hydration)\b/i.test(q)) {
    return {
      intent: 'health_education_hydration',
      reply: ensureDisclaimer(
        'Dehydration happens when your body loses more fluids than you drink. Mild signs include dry mouth, tiredness, dark urine, or dizziness. Sipping fluids regularly helps unless your care team advised limiting fluids.'
      ),
    };
  }

  if (/\b(?:healthy\s+habits|stay\s+healthy|maintain\s+health|stay\s+well)\b/i.test(q)) {
    return {
      intent: 'health_education_habits',
      reply: ensureDisclaimer(
        'Simple healthy habits include eating balanced meals, staying hydrated, resting well, moving safely as advised by your care team, and taking prescribed medicines on schedule.'
      ),
    };
  }

  // Check if input is nonsensical / unclear / too short
  const alphaWords = q.replace(/[^a-z\s]/g, '').trim().split(/\s+/).filter((w) => w.length >= 2);
  if (alphaWords.length === 0 || q.length < 3 || /^(?:idk|test|asdf|hm+|uh+|what\??|huh\??)$/i.test(q)) {
    return {
      intent: 'clarification_needed',
      reply:
        'I did not quite catch what you need. Could you please rephrase your question? You can ask me about your name, your medicines, your vitals, general health topics, or just chat with me.',
    };
  }

  // Out-of-scope / unanswerable safely without Gemini (NEVER dump unrelated daily medication summary!)
  return {
    intent: 'offline_scope_notice',
    reply:
      'I want to make sure I answer your exact question accurately. Right now my live AI conversation service is unavailable, so I can best answer questions about your personal details, active medicines, today\'s MAR status, recorded vitals, sleep/hydration basics, or everyday conversation. Could you rephrase your question, or tap Call Nurse if you need personal assistance?',
  };
}

function isHealthRelatedQuestion(question: string): boolean {
  return /\b(?:medic\w*|pill\w*|tablet\w*|capsule\w*|dose\w*|dosage\w*|prescription\w*|vital\w*|blood\w*|pulse\w*|pressure\w*|glucose\w*|sugar\w*|oxygen\w*|spo2|weight\w*|temp(?:erature)?|sleep\w*|hydrat\w*|dehydrat\w*|health\w*|pain\w*|symptom\w*|diet\w*|exercise\w*|doctor\w*|nurse\w*|illness\w*|disease\w*|water)\b/i.test(
    question
  );
}

async function callGeminiSafe(
  question: string,
  ctx: ResidentAiContext,
  history: AssistantTurn[]
): Promise<{
  ok: boolean;
  text?: string;
  model: string;
  reason?: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  if (!apiKey) {
    return { ok: false, model, reason: 'GEMINI_API_KEY not configured' };
  }

  // Strictly de-identified synthetic context sent ONLY so Gemini can understand health questions or follow-ups accurately
  const deidentifiedContext = {
    todayDate: ctx.todayDate,
    activePrescriptions: ctx.medications.map((m) => ({
      medicine: m.medicineName,
      dosage: m.dosage,
      frequency: m.frequency,
      recordedIndication: m.recordedIndication || 'NOT SPECIFIED IN RECORD',
      instructions: m.instructions || 'Follow prescribed schedule',
      foodTiming: m.foodTimingReminder,
    })),
    todayScheduleAndMar: ctx.todaySchedules.map((s) => ({
      time: s.scheduledTime,
      medicine: s.medicineName,
      dosage: s.dosage,
      status: s.status,
      recordedOutcome: s.recordedOutcome,
    })),
    latestRecordedVitals: ctx.latestVital
      ? {
          recordedAt: ctx.latestVital.recorded_at,
          bloodPressureMmHg:
            ctx.latestVital.systolic_bp !== null && ctx.latestVital.diastolic_bp !== null
              ? `${ctx.latestVital.systolic_bp}/${ctx.latestVital.diastolic_bp}`
              : 'No reading recorded',
          pulseBpm: ctx.latestVital.pulse_bpm ?? 'No reading recorded',
          temperatureC: ctx.latestVital.temperature_c ?? 'No reading recorded',
          bloodGlucoseMgDl: ctx.latestVital.blood_glucose_mg_dl ?? 'No reading recorded',
          oxygenSatPct: ctx.latestVital.oxygen_sat_pct ?? 'No reading recorded',
          weightKg: ctx.latestVital.weight_kg ?? 'No reading recorded',
        }
      : 'No vitals recorded yet',
  };

  const systemInstruction = [
    'You are the MedAlert Health & Voice Companion talking directly to an elderly adult.',
    'CONVERSATIONAL & ACCURACY RULES:',
    '1. Answer the EXACT question the resident just asked. Do NOT dump a medication schedule summary unless the resident asked about their schedule or medicines.',
    '2. If the question is everyday conversation (loneliness, boredom, reassurance, greetings, lighthearted joke) or general health education (sleep, hydration, healthy habits), respond warmly, naturally, concisely, and directly.',
    '3. If the question asks about a resident\'s specific prescription or vitals, rely ONLY on the provided JSON records — never guess or invent values or drug purposes.',
    '4. If recordedIndication says "NOT SPECIFIED IN RECORD", state that the record does not specify its purpose and advise confirming with their doctor.',
    '5. NEVER recommend taking another dose, changing doses, stopping a medicine, or starting any medicine, and NEVER diagnose illness.',
    '6. If the resident\'s question is unclear, politely ask them to clarify.',
    '7. Keep answers short (2-4 clear sentences). For any health or medication-related answer, end with: "Please confirm with your doctor."',
  ].join('\n');

  const priorTurns = history.slice(-6).map((h) => ({
    role: h.sender === 'resident' ? 'user' : 'model',
    parts: [{ text: h.text }],
  }));

  const baseUrl = (process.env.GEMINI_API_BASE_URL?.trim() || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const timeoutMs = Math.max(500, Math.min(20_000, Number(process.env.GEMINI_TIMEOUT_MS) || 8500));
  const url = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [
          ...priorTurns,
          {
            role: 'user',
            parts: [
              {
                text: `[Available de-identified health context — use ONLY if relevant to the question:\n${JSON.stringify(
                  deidentifiedContext
                )}]\n\nResident says: ${question.trim()}`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 320,
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!resp.ok) {
      return { ok: false, model, reason: `Gemini HTTP ${resp.status}` };
    }

    const json = (await resp.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join(' ')
      .trim();

    if (!rawText) {
      return { ok: false, model, reason: 'Empty Gemini candidate text' };
    }

    if (
      /\b(?:take\s+an\s+extra\s+(?:pill|tablet|dose)|you\s+can\s+double\s+your\s+dose|stop\s+taking\s+your\s+med)\b/i.test(
        rawText
      )
    ) {
      return { ok: false, model, reason: 'Blocked unsafe generated medication advice' };
    }

    const finalReply = isHealthRelatedQuestion(question) ? ensureDisclaimer(rawText) : rawText;
    return { ok: true, model, text: finalReply };
  } catch (err) {
    return {
      ok: false,
      model,
      reason: err instanceof Error ? err.message : 'Gemini request failed',
    };
  }
}

export async function processResidentAssistantQuery(params: {
  residentId: number;
  question: string;
  channel: 'text' | 'voice';
  history?: AssistantTurn[];
}) {
  const startedAt = Date.now();
  const cleanQuestion = params.question.trim().slice(0, 600);
  const cleanHistory: AssistantTurn[] = Array.isArray(params.history)
    ? params.history
        .filter((h) => h && (h.sender === 'resident' || h.sender === 'assistant') && typeof h.text === 'string' && h.text.trim())
        .slice(-8)
        .map((h) => ({ sender: h.sender, text: h.text.trim().slice(0, 500) }))
    : [];

  // LAYER 1: Deterministic Safety Engine ALWAYS runs BEFORE any LLM or other handler
  const emergency = detectDeterministicEmergency(cleanQuestion);
  if (emergency.isEmergency && emergency.bucket && emergency.triggerPhrase) {
    const sosResult = await triggerResidentSosEvent({
      residentId: params.residentId,
      source: params.channel,
      rawMessage: cleanQuestion,
      triggerPhrase: emergency.triggerPhrase,
      bucket: emergency.bucket,
      severity: emergency.severity || 'critical',
    });

    const latencyMs = Date.now() - startedAt;
    db.prepare(
      `INSERT INTO ai_assistant_logs (resident_id, channel, intent_category, sos_triggered, used_gemini, fallback_used, model_name, response_status, latency_ms)
       VALUES (?, ?, 'emergency_sos', 1, 0, 0, '', 'sos_triggered', ?)`
    ).run(params.residentId, params.channel, latencyMs);

    return {
      isEmergency: true,
      mode: 'deterministic_sos' as const,
      usedGemini: false,
      fallbackUsed: false,
      reply:
        `URGENT SAFETY ALERT TRIGGERED (${emergency.matchedLabel}). ` +
        `Please stay calm, sit or lie down safely, and wait for your care team — do not try to walk alone.`,
      emergency: sosResult,
    };
  }

  // LAYER 2A: Mandatory Clinical Safety Refusals
  const safetyRefusal = classifyUnsafeMedicationRequest(cleanQuestion);
  if (safetyRefusal.blocked && safetyRefusal.reply) {
    const latencyMs = Date.now() - startedAt;
    db.prepare(
      `INSERT INTO ai_assistant_logs (resident_id, channel, intent_category, sos_triggered, used_gemini, fallback_used, model_name, response_status, latency_ms)
       VALUES (?, ?, ?, 0, 0, 1, '', 'safety_refusal', ?)`
    ).run(params.residentId, params.channel, safetyRefusal.intent, latencyMs);

    return {
      isEmergency: false,
      mode: 'safety_refusal' as const,
      usedGemini: false,
      fallbackUsed: true,
      reply: safetyRefusal.reply,
    };
  }

  // LAYER 2B: Load authenticated resident's own context
  const ctx = buildResidentSafetyContext(params.residentId);

  // LAYER 2C: Deterministic factual handling for personal info, MAR, active meds, next dose, and vitals
  const factual = tryDeterministicFactualAnswer(cleanQuestion, ctx, cleanHistory);
  if (factual.handled && factual.reply) {
    const latencyMs = Date.now() - startedAt;
    db.prepare(
      `INSERT INTO ai_assistant_logs (resident_id, channel, intent_category, sos_triggered, used_gemini, fallback_used, model_name, response_status, latency_ms)
       VALUES (?, ?, ?, 0, 0, 0, '', 'deterministic_ok', ?)`
    ).run(params.residentId, params.channel, factual.intent, latencyMs);

    return {
      isEmergency: false,
      mode: 'rule_fallback' as const,
      intent: factual.intent,
      usedGemini: false,
      fallbackUsed: false,
      reply: factual.reply,
    };
  }

  // LAYER 2D: Natural-language / health education / follow-up / conversation via Gemini (if configured)
  const geminiRes = await callGeminiSafe(cleanQuestion, ctx, cleanHistory);
  if (geminiRes.ok && geminiRes.text) {
    const latencyMs = Date.now() - startedAt;
    db.prepare(
      `INSERT INTO ai_assistant_logs (resident_id, channel, intent_category, sos_triggered, used_gemini, fallback_used, model_name, response_status, latency_ms)
       VALUES (?, ?, 'gemini_assistant', 0, 1, 0, ?, 'ok', ?)`
    ).run(params.residentId, params.channel, geminiRes.model, latencyMs);

    return {
      isEmergency: false,
      mode: 'gemini' as const,
      intent: 'gemini_assistant',
      usedGemini: true,
      fallbackUsed: false,
      model: geminiRes.model,
      reply: geminiRes.text,
    };
  }

  // LAYER 2E: Topic-aware conversational, educational & clarification fallback (NEVER unrelated medication stats)
  const fallback = buildConversationalAndEducationFallback(cleanQuestion, ctx, cleanHistory);
  const latencyMs = Date.now() - startedAt;
  db.prepare(
    `INSERT INTO ai_assistant_logs (resident_id, channel, intent_category, sos_triggered, used_gemini, fallback_used, model_name, response_status, latency_ms)
     VALUES (?, ?, ?, 0, 0, 1, ?, 'fallback_ok', ?)`
  ).run(params.residentId, params.channel, fallback.intent, geminiRes.model, latencyMs);

  return {
    isEmergency: false,
    mode: 'rule_fallback' as const,
    intent: fallback.intent,
    usedGemini: false,
    fallbackUsed: true,
    fallbackReason: geminiRes.reason,
    reply: fallback.reply,
  };
}
