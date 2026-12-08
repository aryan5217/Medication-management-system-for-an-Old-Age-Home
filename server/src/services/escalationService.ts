import { addDays, db, formatLocalDate, syncSchedulesForDate } from '../db.js';
import { AuthUser, logAudit } from '../middleware/auth.js';
import {
  buildPrivacySafeExternalMessage,
  recordAndSendDelivery,
} from './notificationProvider.js';

function getSettingNumber(key: string, fallback: number, min = 1, max = 240): number {
  const row = db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined;
  const parsed = row ? Number(row.value) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

function addMinutesIso(base: Date, minutes: number): string {
  return new Date(base.getTime() + minutes * 60_000).toISOString();
}

function resolveAssignees(residentId: number): {
  caregiverId: number | null;
  nurseId: number | null;
  doctorId: number | null;
} {
  const caregiver = db
    .prepare(`SELECT id FROM staff WHERE role = 'Caregiver' AND active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as { id: number } | undefined;

  const nurse = db
    .prepare(`SELECT id FROM staff WHERE role = 'Nurse' AND active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as { id: number } | undefined;

  const resident = db
    .prepare(`SELECT primary_physician_id, primary_physician FROM residents WHERE id = ?`)
    .get(residentId) as { primary_physician_id: number | null; primary_physician: string } | undefined;

  let doctorId: number | null = resident?.primary_physician_id ?? null;
  if (!doctorId && resident?.primary_physician) {
    const matchedDoc = db
      .prepare(`SELECT id FROM staff WHERE role = 'Doctor' AND active = 1 AND lower(name) = lower(?) LIMIT 1`)
      .get(resident.primary_physician.trim()) as { id: number } | undefined;
    doctorId = matchedDoc?.id ?? null;
  }
  if (!doctorId) {
    const fallbackDoc = db
      .prepare(`SELECT id FROM staff WHERE role = 'Doctor' AND active = 1 ORDER BY id ASC LIMIT 1`)
      .get() as { id: number } | undefined;
    doctorId = fallbackDoc?.id ?? null;
  }

  return {
    caregiverId: caregiver?.id ?? null,
    nurseId: nurse?.id ?? null,
    doctorId,
  };
}

export async function createOrTriggerStage1ForSchedule(
  scheduleId: number,
  now: Date = new Date(),
  actor?: AuthUser
): Promise<{ created: boolean; escalationId?: number; reason?: string }> {
  const sched = db
    .prepare(
      `SELECT ms.*, r.full_name AS resident_name, r.resident_code, r.room_number, r.status AS resident_status,
              p.status AS rx_status
       FROM medication_schedules ms
       JOIN residents r ON r.id = ms.resident_id
       JOIN prescriptions p ON p.id = ms.prescription_id
       WHERE ms.id = ?`
    )
    .get(scheduleId) as
    | {
        id: number;
        prescription_id: number;
        resident_id: number;
        medicine_name: string;
        dosage: string;
        scheduled_date: string;
        scheduled_time: string;
        status: string;
        resident_name: string;
        resident_code: string;
        room_number: string;
        resident_status: string;
        rx_status: string;
      }
    | undefined;

  if (!sched) return { created: false, reason: 'Schedule not found.' };
  if (sched.resident_status !== 'Active' || sched.rx_status !== 'Active') {
    return { created: false, reason: 'Inactive resident or discontinued prescription.' };
  }
  if (!['Overdue', 'Missed'].includes(sched.status)) {
    return { created: false, reason: `Schedule status is ${sched.status}, not overdue/missed.` };
  }

  const marExists = db
    .prepare(`SELECT id FROM administration_records WHERE schedule_id = ?`)
    .get(sched.id);
  if (marExists) {
    return { created: false, reason: 'Dose already has a MAR record.' };
  }

  const existingEsc = db
    .prepare(`SELECT id FROM missed_dose_escalations WHERE schedule_id = ?`)
    .get(sched.id) as { id: number } | undefined;
  if (existingEsc) {
    return { created: false, escalationId: existingEsc.id, reason: 'Escalation already exists.' };
  }

  const stage2DelayMins = getSettingNumber('escalation_stage2_interval_minutes', 15, 1, 180);
  const assignees = resolveAssignees(sched.resident_id);
  const nowIso = now.toISOString();
  const stage2DueIso = addMinutesIso(now, stage2DelayMins);

  let escId = 0;
  let notifId = 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    // Re-check inside lock to prevent duplicates
    const doubleCheck = db
      .prepare(`SELECT id FROM missed_dose_escalations WHERE schedule_id = ?`)
      .get(sched.id);
    if (doubleCheck) {
      db.exec('ROLLBACK');
      return { created: false, reason: 'Duplicate prevented.' };
    }

    const escRes = db
      .prepare(
        `INSERT INTO missed_dose_escalations (
           schedule_id, resident_id, prescription_id, medicine_name, dosage, scheduled_for,
           current_stage, status, assigned_caregiver_id, assigned_nurse_id, assigned_doctor_id,
           stage1_triggered_at, stage2_due_at
         ) VALUES (?, ?, ?, ?, ?, ?, 1, 'Active', ?, ?, ?, ?, ?)`
      )
      .run(
        sched.id,
        sched.resident_id,
        sched.prescription_id,
        sched.medicine_name,
        sched.dosage,
        `${sched.scheduled_date} ${sched.scheduled_time}`,
        assignees.caregiverId,
        assignees.nurseId,
        assignees.doctorId,
        nowIso,
        stage2DueIso
      );
    escId = Number(escRes.lastInsertRowid);

    const notifRes = db
      .prepare(
        `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
         VALUES ('escalation_stage_1', 'warning', ?, ?, 'escalation', ?, 0)`
      )
      .run(
        `Stage 1 Escalation (Caregiver): ${sched.resident_name}`,
        `${sched.medicine_name} (${sched.dosage}) scheduled at ${sched.scheduled_time} (Rm ${sched.room_number}) is overdue/missed. Stage 2 Head Nurse alert in ${stage2DelayMins}m if unresolved.`,
        escId
      );
    notifId = Number(notifRes.lastInsertRowid);

    logAudit(
      actor || { name: 'Escalation Scheduler', role: 'System' },
      'ESCALATION_STAGE_1_TRIGGERED',
      'escalation',
      String(escId),
      `Stage 1 caregiver escalation triggered for ${sched.resident_name} (${sched.resident_code}), ${sched.medicine_name} at ${sched.scheduled_date} ${sched.scheduled_time}.`
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (assignees.caregiverId) {
    await recordAndSendDelivery({
      eventKey: `esc:${escId}:stage1`,
      notificationId: notifId,
      recipientUserId: assignees.caregiverId,
      residentId: sched.resident_id,
      eventType: 'escalation_stage_1',
      channel: 'in_app',
      recipientContact: 'caregiver',
      messagePreview: `Stage 1 Escalation: ${sched.resident_name} (${sched.room_number}) missed ${sched.medicine_name} at ${sched.scheduled_time}.`,
      medicationName: sched.medicine_name,
      doseInfo: `${sched.dosage} @ ${sched.scheduled_time}`,
    });
  }

  return { created: true, escalationId: escId };
}

export function resolveEscalationsForSchedule(
  scheduleId: number,
  actor: { id?: number; name: string; role: string },
  note: string,
  now: Date = new Date()
) {
  const active = db
    .prepare(`SELECT id FROM missed_dose_escalations WHERE schedule_id = ? AND status = 'Active'`)
    .get(scheduleId) as { id: number } | undefined;

  if (!active) return;

  db.prepare(
    `UPDATE missed_dose_escalations
     SET status = 'Resolved',
         resolved_at = ?,
         resolved_by = ?,
         resolution_note = ?,
         updated_at = datetime('now')
     WHERE id = ? AND status = 'Active'`
  ).run(now.toISOString(), actor.id ?? null, note, active.id);

  logAudit(
    actor,
    'ESCALATION_RESOLVED',
    'escalation',
    String(active.id),
    `Escalation #${active.id} resolved (${note}).`
  );
}

export function cancelEscalationsForSchedule(scheduleId: number, actor: { id?: number; name: string; role: string }, reason: string) {
  const active = db
    .prepare(`SELECT id FROM missed_dose_escalations WHERE schedule_id = ? AND status = 'Active'`)
    .get(scheduleId) as { id: number } | undefined;
  if (!active) return;

  db.prepare(
    `UPDATE missed_dose_escalations
     SET status = 'Cancelled',
         resolved_at = datetime('now'),
         resolved_by = ?,
         resolution_note = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(actor.id ?? null, reason, active.id);

  logAudit(actor, 'ESCALATION_CANCELLED', 'escalation', String(active.id), reason);
}

export async function evaluateMissedDoseEscalations(now: Date = new Date()) {
  const todayStr = formatLocalDate(now);
  const yesterdayStr = formatLocalDate(addDays(now, -1));
  syncSchedulesForDate(todayStr);

  // Catch any overnight yesterday Scheduled/Pending doses whose window elapsed across midnight
  db.prepare(
    `UPDATE medication_schedules
     SET status = 'Overdue'
     WHERE scheduled_date = ?
       AND status IN ('Scheduled', 'Pending')`
  ).run(yesterdayStr);

  // 1. Clean up / auto-resolve any active escalation whose underlying dose is now resolved or cancelled
  const activeEscalations = db
    .prepare(
      `SELECT e.*, ms.status AS sched_status, p.status AS rx_status, r.status AS resident_status,
              r.full_name AS resident_name, r.resident_code, r.room_number,
              (SELECT id FROM administration_records ar WHERE ar.schedule_id = e.schedule_id LIMIT 1) AS mar_id
       FROM missed_dose_escalations e
       JOIN medication_schedules ms ON ms.id = e.schedule_id
       JOIN prescriptions p ON p.id = e.prescription_id
       JOIN residents r ON r.id = e.resident_id
       WHERE e.status = 'Active'`
    )
    .all() as Array<{
    id: number;
    schedule_id: number;
    resident_id: number;
    prescription_id: number;
    medicine_name: string;
    dosage: string;
    scheduled_for: string;
    current_stage: number;
    assigned_caregiver_id: number | null;
    assigned_nurse_id: number | null;
    assigned_doctor_id: number | null;
    stage2_due_at: string;
    stage3_due_at: string | null;
    sched_status: string;
    rx_status: string;
    resident_status: string;
    resident_name: string;
    resident_code: string;
    room_number: string;
    mar_id: number | null;
  }>;

  const nowIso = now.toISOString();
  const stage3IntervalMins = getSettingNumber('escalation_stage3_interval_minutes', 15, 1, 180);

  for (const esc of activeEscalations) {
    if (esc.mar_id || ['Administered', 'Refused', 'Withheld'].includes(esc.sched_status)) {
      resolveEscalationsForSchedule(
        esc.schedule_id,
        { name: 'Escalation Scheduler', role: 'System' },
        `Auto-resolved after schedule status became ${esc.sched_status}`,
        now
      );
      continue;
    }

    if (esc.sched_status === 'Cancelled' || esc.rx_status !== 'Active' || esc.resident_status !== 'Active') {
      cancelEscalationsForSchedule(
        esc.schedule_id,
        { name: 'Escalation Scheduler', role: 'System' },
        `Cancelled because schedule=${esc.sched_status}, rx=${esc.rx_status}, resident=${esc.resident_status}`
      );
      continue;
    }

    // 2. Stage 1 -> Stage 2 (Head Nurse)
    if (esc.current_stage === 1 && esc.stage2_due_at <= nowIso) {
      const stage3DueIso = addMinutesIso(now, stage3IntervalMins);
      let promoted = false;
      let notifId = 0;

      db.exec('BEGIN IMMEDIATE');
      try {
        const res = db
          .prepare(
            `UPDATE missed_dose_escalations
             SET current_stage = 2,
                 stage2_triggered_at = ?,
                 stage3_due_at = ?,
                 updated_at = datetime('now')
             WHERE id = ? AND status = 'Active' AND current_stage = 1`
          )
          .run(nowIso, stage3DueIso, esc.id);

        if (res.changes > 0) {
          promoted = true;
          const notifRes = db
            .prepare(
              `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
               VALUES ('escalation_stage_2', 'critical', ?, ?, 'escalation', ?, 0)`
            )
            .run(
              `Stage 2 Escalation (Head Nurse): ${esc.resident_name}`,
              `${esc.medicine_name} (${esc.dosage}) scheduled for ${esc.scheduled_for} (Rm ${esc.room_number}) remains unresolved. Assigned Head Nurse review required.`,
              esc.id
            );
          notifId = Number(notifRes.lastInsertRowid);

          logAudit(
            { name: 'Escalation Scheduler', role: 'System' },
            'ESCALATION_STAGE_2_TRIGGERED',
            'escalation',
            String(esc.id),
            `Stage 2 Head Nurse escalation triggered for ${esc.resident_name} (${esc.medicine_name}, scheduled ${esc.scheduled_for}).`
          );
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      if (promoted && esc.assigned_nurse_id) {
        await recordAndSendDelivery({
          eventKey: `esc:${esc.id}:stage2`,
          notificationId: notifId,
          recipientUserId: esc.assigned_nurse_id,
          residentId: esc.resident_id,
          eventType: 'escalation_stage_2',
          channel: 'in_app',
          recipientContact: 'nurse',
          messagePreview: `Stage 2 Head Nurse Alert: ${esc.resident_name} (${esc.room_number}) missed ${esc.medicine_name} at ${esc.scheduled_for}.`,
          medicationName: esc.medicine_name,
          doseInfo: `${esc.dosage} @ ${esc.scheduled_for}`,
        });
      }
      continue;
    }

    // 3. Stage 2 -> Stage 3 (Doctor + Consented Family)
    if (esc.current_stage === 2 && esc.stage3_due_at && esc.stage3_due_at <= nowIso) {
      let promoted = false;
      let notifId = 0;

      db.exec('BEGIN IMMEDIATE');
      try {
        const res = db
          .prepare(
            `UPDATE missed_dose_escalations
             SET current_stage = 3,
                 stage3_triggered_at = ?,
                 updated_at = datetime('now')
             WHERE id = ? AND status = 'Active' AND current_stage = 2`
          )
          .run(nowIso, esc.id);

        if (res.changes > 0) {
          promoted = true;
          const notifRes = db
            .prepare(
              `INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
               VALUES ('escalation_stage_3', 'critical', ?, ?, 'escalation', ?, 0)`
            )
            .run(
              `Stage 3 Escalation (Doctor & Family): ${esc.resident_name}`,
              `${esc.medicine_name} (${esc.dosage}) scheduled for ${esc.scheduled_for} remains unresolved. Attending physician and consented family alerts dispatched.`,
              esc.id
            );
          notifId = Number(notifRes.lastInsertRowid);

          logAudit(
            { name: 'Escalation Scheduler', role: 'System' },
            'ESCALATION_STAGE_3_TRIGGERED',
            'escalation',
            String(esc.id),
            `Stage 3 Doctor & Family escalation triggered for ${esc.resident_name} (${esc.medicine_name}, scheduled ${esc.scheduled_for}).`
          );
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      if (promoted) {
        if (esc.assigned_doctor_id) {
          await recordAndSendDelivery({
            eventKey: `esc:${esc.id}:stage3:doctor`,
            notificationId: notifId,
            recipientUserId: esc.assigned_doctor_id,
            residentId: esc.resident_id,
            eventType: 'escalation_stage_3',
            channel: 'in_app',
            recipientContact: 'doctor',
            messagePreview: `Stage 3 Physician Alert: ${esc.resident_name} (${esc.resident_code}) missed ${esc.medicine_name} at ${esc.scheduled_for}.`,
            medicationName: esc.medicine_name,
            doseInfo: `${esc.dosage} @ ${esc.scheduled_for}`,
          });
        }

        // Notify explicitly linked & consented family members without exposing sensitive medical details externally
        const familyLinks = db
          .prepare(
            `SELECT fl.*, s.email AS family_email
             FROM family_resident_links fl
             JOIN staff s ON s.id = fl.family_user_id
             WHERE fl.resident_id = ?
               AND fl.active = 1
               AND fl.notify_missed = 1
               AND s.role = 'Family'
               AND s.active = 1`
          )
          .all(esc.resident_id) as Array<{
          family_user_id: number;
          consent_given: number;
          notify_in_app: number;
          notify_whatsapp: number;
          notify_sms: number;
          whatsapp_phone: string;
          sms_phone: string;
          family_email: string;
        }>;

        const safeFamilyMsg = buildPrivacySafeExternalMessage('escalation_stage_3');
        for (const fl of familyLinks) {
          if (fl.notify_in_app === 1) {
            await recordAndSendDelivery({
              eventKey: `esc:${esc.id}:stage3:family`,
              notificationId: notifId,
              recipientUserId: fl.family_user_id,
              residentId: esc.resident_id,
              eventType: 'escalation_stage_3',
              channel: 'in_app',
              recipientContact: fl.family_email,
              messagePreview: safeFamilyMsg,
              medicationName: esc.medicine_name,
              doseInfo: `${esc.dosage} @ ${esc.scheduled_for}`,
            });
          }
          if (fl.consent_given !== 1) continue;
          if (fl.notify_whatsapp === 1) {
            await recordAndSendDelivery({
              eventKey: `esc:${esc.id}:stage3:family`,
              notificationId: notifId,
              recipientUserId: fl.family_user_id,
              residentId: esc.resident_id,
              eventType: 'escalation_stage_3',
              channel: 'whatsapp',
              recipientContact: fl.whatsapp_phone || '',
              messagePreview: safeFamilyMsg,
              medicationName: esc.medicine_name,
              doseInfo: `${esc.dosage} @ ${esc.scheduled_for}`,
            });
          }
          if (fl.notify_sms === 1) {
            await recordAndSendDelivery({
              eventKey: `esc:${esc.id}:stage3:family`,
              notificationId: notifId,
              recipientUserId: fl.family_user_id,
              residentId: esc.resident_id,
              eventType: 'escalation_stage_3',
              channel: 'sms',
              recipientContact: fl.sms_phone || '',
              messagePreview: safeFamilyMsg,
              medicationName: esc.medicine_name,
              doseInfo: `${esc.dosage} @ ${esc.scheduled_for}`,
            });
          }
        }
      }
    }
  }

  // 4. Detect newly overdue today schedules for Active residents & Active Rx and trigger Stage 1
  const autoEnabledRow = db
    .prepare(`SELECT value FROM settings WHERE key = 'escalation_auto_enabled'`)
    .get() as { value: string } | undefined;

  if (!autoEnabledRow || autoEnabledRow.value !== 'false') {
    const overdueToday = db
      .prepare(
        `SELECT ms.id
         FROM medication_schedules ms
         JOIN residents r ON r.id = ms.resident_id
         JOIN prescriptions p ON p.id = ms.prescription_id
         LEFT JOIN administration_records ar ON ar.schedule_id = ms.id
         LEFT JOIN missed_dose_escalations e ON e.schedule_id = ms.id
         WHERE ms.scheduled_date IN (?, ?)
           AND ms.status IN ('Overdue', 'Missed')
           AND r.status = 'Active'
           AND p.status = 'Active'
           AND ar.id IS NULL
           AND e.id IS NULL`
      )
      .all(yesterdayStr, todayStr) as Array<{ id: number }>;

    for (const row of overdueToday) {
      await createOrTriggerStage1ForSchedule(row.id, now);
    }
  }
}

let schedulerTimer: NodeJS.Timeout | null = null;
let isEvaluating = false;

async function runSafeEvaluation() {
  if (isEvaluating) return;
  isEvaluating = true;
  try {
    await evaluateMissedDoseEscalations();
  } finally {
    isEvaluating = false;
  }
}

export function startEscalationScheduler() {
  if (schedulerTimer) return;
  void runSafeEvaluation().catch((err) => {
    console.error('[escalation] initial catch-up failed:', err);
  });
  schedulerTimer = setInterval(() => {
    void runSafeEvaluation().catch((err) => {
      console.error('[escalation] periodic evaluation failed:', err);
    });
  }, 15_000);
  schedulerTimer.unref();
}

export function stopEscalationScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
