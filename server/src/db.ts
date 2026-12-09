import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '..', 'data');
const configuredDbPath = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(dataDir, 'medicare.db');
const dbParentDir = path.dirname(configuredDbPath);
if (!fs.existsSync(dbParentDir)) {
  fs.mkdirSync(dbParentDir, { recursive: true });
}

export const db = new DatabaseSync(configuredDbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export function getDatabasePath(): string {
  return configuredDbPath;
}

export function isExplicitDemoMode(): boolean {
  return process.env.DEMO_MODE?.trim().toLowerCase() === 'true';
}

export function closeDatabase() {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // Ignore checkpoint errors during shutdown if already closed
  }
  try {
    if (db.isOpen) {
      db.close();
    }
  } catch {
    // Ignore double-close during shutdown
  }
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('Administrator', 'Nurse', 'Caregiver', 'Manager', 'Doctor', 'Family')),
      shift TEXT NOT NULL DEFAULT 'Morning (07:00 - 15:00)',
      license_no TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      photo_url TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS residents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resident_code TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      gender TEXT NOT NULL,
      room_number TEXT NOT NULL,
      wing TEXT NOT NULL,
      allergies TEXT DEFAULT 'None documented',
      conditions TEXT DEFAULT '',
      emergency_contact_name TEXT NOT NULL,
      emergency_contact_phone TEXT NOT NULL,
      primary_physician TEXT NOT NULL,
      care_notes TEXT DEFAULT '',
      photo_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Hospitalized', 'Discharged')),
      admitted_at TEXT NOT NULL DEFAULT (date('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      med_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      generic_name TEXT DEFAULT '',
      category TEXT NOT NULL,
      strength TEXT NOT NULL,
      dosage_form TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'tablets',
      batch_number TEXT NOT NULL,
      manufacturer TEXT DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 0,
      reorder_level INTEGER NOT NULL DEFAULT 30,
      expiry_date TEXT NOT NULL,
      storage_location TEXT DEFAULT 'Main Dispensary Cabinet',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS prescriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rx_code TEXT UNIQUE NOT NULL,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      inventory_id INTEGER REFERENCES inventory(id) ON DELETE SET NULL,
      medicine_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      route TEXT NOT NULL DEFAULT 'Oral',
      frequency TEXT NOT NULL,
      schedule_times TEXT NOT NULL,
      prescribing_doctor TEXT NOT NULL,
      instructions TEXT DEFAULT '',
      start_date TEXT NOT NULL,
      end_date TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Paused', 'Completed', 'Discontinued')),
      created_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS medication_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prescription_id INTEGER NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      inventory_id INTEGER REFERENCES inventory(id) ON DELETE SET NULL,
      medicine_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      scheduled_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Scheduled' CHECK(status IN ('Scheduled', 'Pending', 'Overdue', 'Missed', 'Administered', 'Refused', 'Withheld', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(prescription_id, scheduled_date, scheduled_time)
    );

    CREATE TABLE IF NOT EXISTS administration_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      schedule_id INTEGER UNIQUE REFERENCES medication_schedules(id) ON DELETE SET NULL,
      prescription_id INTEGER NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      inventory_id INTEGER REFERENCES inventory(id) ON DELETE SET NULL,
      medicine_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      scheduled_for TEXT NOT NULL,
      outcome TEXT NOT NULL CHECK(outcome IN ('Administered', 'Refused', 'Withheld')),
      administered_at TEXT NOT NULL,
      administered_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      administered_by_name TEXT NOT NULL,
      witness_name TEXT DEFAULT '',
      clinical_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('info', 'warning', 'critical')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      entity_type TEXT DEFAULT '',
      entity_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      staff_name TEXT NOT NULL,
      staff_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT DEFAULT '',
      details TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      organization TEXT DEFAULT '',
      email TEXT NOT NULL,
      phone TEXT DEFAULT '',
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS family_resident_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      family_user_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      relationship TEXT NOT NULL DEFAULT 'Family Member',
      consent_given INTEGER NOT NULL DEFAULT 0,
      consent_recorded_at TEXT DEFAULT '',
      consent_recorded_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      notify_in_app INTEGER NOT NULL DEFAULT 1,
      notify_whatsapp INTEGER NOT NULL DEFAULT 0,
      notify_sms INTEGER NOT NULL DEFAULT 0,
      whatsapp_phone TEXT DEFAULT '',
      sms_phone TEXT DEFAULT '',
      notify_administered INTEGER NOT NULL DEFAULT 1,
      notify_missed INTEGER NOT NULL DEFAULT 1,
      notify_rx_change INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(family_user_id, resident_id)
    );

    CREATE INDEX IF NOT EXISTS idx_family_links_user ON family_resident_links(family_user_id, active);
    CREATE INDEX IF NOT EXISTS idx_family_links_resident ON family_resident_links(resident_id, active);

    CREATE TABLE IF NOT EXISTS notification_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_key TEXT NOT NULL,
      notification_id INTEGER REFERENCES notifications(id) ON DELETE SET NULL,
      recipient_user_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      resident_id INTEGER REFERENCES residents(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL CHECK(event_type IN ('dose_administered', 'dose_missed', 'prescription_changed', 'escalation_stage_1', 'escalation_stage_2', 'escalation_stage_3', 'resident_sos')),
      channel TEXT NOT NULL CHECK(channel IN ('in_app', 'whatsapp', 'sms')),
      recipient_contact TEXT DEFAULT '',
      message_preview TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('simulated', 'live')),
      status TEXT NOT NULL CHECK(status IN ('sent', 'simulated', 'failed', 'skipped_no_consent', 'skipped_disabled')),
      attempt_count INTEGER NOT NULL DEFAULT 1,
      provider_message_id TEXT DEFAULT '',
      error_message TEXT DEFAULT '',
      medication_name TEXT DEFAULT '',
      dose_info TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_key, recipient_user_id, channel)
    );

    CREATE INDEX IF NOT EXISTS idx_deliveries_recipient ON notification_deliveries(recipient_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_deliveries_resident ON notification_deliveries(resident_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS meal_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meal_key TEXT UNIQUE NOT NULL CHECK(meal_key IN ('breakfast', 'lunch', 'dinner')),
      meal_name TEXT NOT NULL,
      meal_time TEXT NOT NULL,
      updated_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS missed_dose_escalations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      schedule_id INTEGER UNIQUE NOT NULL REFERENCES medication_schedules(id) ON DELETE CASCADE,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      prescription_id INTEGER NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
      medicine_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      scheduled_for TEXT NOT NULL,
      current_stage INTEGER NOT NULL DEFAULT 1 CHECK(current_stage IN (1, 2, 3)),
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Resolved', 'Cancelled')),
      assigned_caregiver_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      assigned_nurse_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      assigned_doctor_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      stage1_triggered_at TEXT NOT NULL,
      stage2_due_at TEXT NOT NULL,
      stage2_triggered_at TEXT DEFAULT NULL,
      stage3_due_at TEXT DEFAULT NULL,
      stage3_triggered_at TEXT DEFAULT NULL,
      resolved_at TEXT DEFAULT NULL,
      resolved_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      resolution_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_escalations_status ON missed_dose_escalations(status, current_stage);
    CREATE INDEX IF NOT EXISTS idx_escalations_resident ON missed_dose_escalations(resident_id, status);

    CREATE TABLE IF NOT EXISTS resident_portal_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resident_id INTEGER UNIQUE NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      pin_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT DEFAULT NULL,
      last_login_at TEXT DEFAULT NULL,
      created_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      updated_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS resident_qr_credentials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      token_preview TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT 'Primary Wristband',
      active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      revoked_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      revoked_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_resident_qr_resident ON resident_qr_credentials(resident_id, active);

    CREATE TABLE IF NOT EXISTS resident_vitals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      systolic_bp INTEGER DEFAULT NULL,
      diastolic_bp INTEGER DEFAULT NULL,
      pulse_bpm INTEGER DEFAULT NULL,
      temperature_c REAL DEFAULT NULL,
      blood_glucose_mg_dl REAL DEFAULT NULL,
      oxygen_sat_pct INTEGER DEFAULT NULL,
      weight_kg REAL DEFAULT NULL,
      recorded_at TEXT NOT NULL,
      recorded_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      recorded_by_name TEXT NOT NULL DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_resident_vitals_lookup ON resident_vitals(resident_id, recorded_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS resident_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      author_type TEXT NOT NULL DEFAULT 'Resident' CHECK(author_type IN ('Resident', 'Staff')),
      author_user_id INTEGER DEFAULT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      is_private INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open', 'Acknowledged', 'Resolved')),
      staff_response TEXT DEFAULT '',
      responded_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      responded_by_name TEXT DEFAULT '',
      responded_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_resident_notes_lookup ON resident_notes(resident_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS resident_needs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'assistance',
      urgency TEXT NOT NULL DEFAULT 'Normal' CHECK(urgency IN ('Normal', 'Soon', 'Urgent')),
      status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open', 'In Progress', 'Completed', 'Cancelled')),
      details TEXT DEFAULT '',
      staff_note TEXT DEFAULT '',
      resolved_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      resolved_by_name TEXT DEFAULT '',
      resolved_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_resident_needs_lookup ON resident_needs(resident_id, status, created_at DESC);

    CREATE TABLE IF NOT EXISTS resident_sos_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      source TEXT NOT NULL CHECK(source IN ('text', 'voice', 'button')),
      trigger_phrase TEXT NOT NULL,
      raw_message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'critical' CHECK(severity IN ('critical', 'high')),
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Acknowledged', 'Resolved')),
      dedup_key TEXT DEFAULT NULL,
      assigned_nurse_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      assigned_doctor_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      assigned_caregiver_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      notification_id INTEGER REFERENCES notifications(id) ON DELETE SET NULL,
      acknowledged_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      acknowledged_at TEXT DEFAULT NULL,
      resolved_by INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      resolved_at TEXT DEFAULT NULL,
      resolution_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_resident_sos_active ON resident_sos_events(resident_id, status, created_at DESC);

    CREATE TABLE IF NOT EXISTS ai_assistant_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      channel TEXT NOT NULL CHECK(channel IN ('text', 'voice')),
      intent_category TEXT NOT NULL,
      sos_triggered INTEGER NOT NULL DEFAULT 0,
      used_gemini INTEGER NOT NULL DEFAULT 0,
      fallback_used INTEGER NOT NULL DEFAULT 0,
      model_name TEXT DEFAULT '',
      response_status TEXT NOT NULL DEFAULT 'ok',
      latency_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_ai_logs_resident ON ai_assistant_logs(resident_id, created_at DESC);
  `);

  // Safe schema column additions BEFORE table-rebuild migrations
  const ensureColumn = (table: string, column: string, def: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def};`);
    }
  };
  ensureColumn('staff', 'photo_url', "TEXT DEFAULT ''");
  ensureColumn('staff', 'video_meeting_url', "TEXT DEFAULT ''");
  ensureColumn('residents', 'photo_url', "TEXT DEFAULT ''");
  ensureColumn('residents', 'primary_physician_id', 'INTEGER REFERENCES staff(id) ON DELETE SET NULL');
  ensureColumn('prescriptions', 'food_timing', "TEXT NOT NULL DEFAULT 'unspecified'");
  ensureColumn('prescriptions', 'food_timing_minutes', 'INTEGER DEFAULT NULL');
  ensureColumn('prescriptions', 'indication', "TEXT DEFAULT ''");
  ensureColumn('family_resident_links', 'video_meeting_url', "TEXT DEFAULT ''");

  // Safe non-destructive CHECK constraint migrations for pre-existing SQLite databases
  const staffTableDef = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'staff'`)
    .get() as { sql: string } | undefined;
  if (staffTableDef && (!staffTableDef.sql.includes("'Doctor'") || !staffTableDef.sql.includes("'Family'"))) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE staff_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          staff_code TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('Administrator', 'Nurse', 'Caregiver', 'Manager', 'Doctor', 'Family')),
          shift TEXT NOT NULL DEFAULT 'Morning (07:00 - 15:00)',
          license_no TEXT DEFAULT '',
          phone TEXT DEFAULT '',
          photo_url TEXT DEFAULT '',
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO staff_migrated (id, staff_code, name, email, password_hash, role, shift, license_no, phone, photo_url, active, created_at)
        SELECT id, staff_code, name, email, password_hash, role, shift, COALESCE(license_no, ''), COALESCE(phone, ''), COALESCE(photo_url, ''), active, created_at
        FROM staff;
        DROP TABLE staff;
        ALTER TABLE staff_migrated RENAME TO staff;
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  const schedTableDef = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'medication_schedules'`)
    .get() as { sql: string } | undefined;
  if (schedTableDef && (!schedTableDef.sql.includes("'Missed'") || !schedTableDef.sql.includes("'Cancelled'"))) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE medication_schedules_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          prescription_id INTEGER NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
          resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
          inventory_id INTEGER REFERENCES inventory(id) ON DELETE SET NULL,
          medicine_name TEXT NOT NULL,
          dosage TEXT NOT NULL,
          scheduled_date TEXT NOT NULL,
          scheduled_time TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Scheduled' CHECK(status IN ('Scheduled', 'Pending', 'Overdue', 'Missed', 'Administered', 'Refused', 'Withheld', 'Cancelled')),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(prescription_id, scheduled_date, scheduled_time)
        );
        INSERT INTO medication_schedules_migrated (id, prescription_id, resident_id, inventory_id, medicine_name, dosage, scheduled_date, scheduled_time, status, created_at)
        SELECT id, prescription_id, resident_id, inventory_id, medicine_name, dosage, scheduled_date, scheduled_time, status, created_at
        FROM medication_schedules;
        DROP TABLE medication_schedules;
        ALTER TABLE medication_schedules_migrated RENAME TO medication_schedules;
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  const deliveriesTableDef = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'notification_deliveries'`)
    .get() as { sql: string } | undefined;
  if (deliveriesTableDef && !deliveriesTableDef.sql.includes("'resident_sos'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE notification_deliveries_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          event_key TEXT NOT NULL,
          notification_id INTEGER REFERENCES notifications(id) ON DELETE SET NULL,
          recipient_user_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
          resident_id INTEGER REFERENCES residents(id) ON DELETE CASCADE,
          event_type TEXT NOT NULL CHECK(event_type IN ('dose_administered', 'dose_missed', 'prescription_changed', 'escalation_stage_1', 'escalation_stage_2', 'escalation_stage_3', 'resident_sos')),
          channel TEXT NOT NULL CHECK(channel IN ('in_app', 'whatsapp', 'sms')),
          recipient_contact TEXT DEFAULT '',
          message_preview TEXT NOT NULL,
          provider_name TEXT NOT NULL,
          mode TEXT NOT NULL CHECK(mode IN ('simulated', 'live')),
          status TEXT NOT NULL CHECK(status IN ('sent', 'simulated', 'failed', 'skipped_no_consent', 'skipped_disabled')),
          attempt_count INTEGER NOT NULL DEFAULT 1,
          provider_message_id TEXT DEFAULT '',
          error_message TEXT DEFAULT '',
          medication_name TEXT DEFAULT '',
          dose_info TEXT DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(event_key, recipient_user_id, channel)
        );
        INSERT INTO notification_deliveries_migrated (
          id, event_key, notification_id, recipient_user_id, resident_id, event_type, channel,
          recipient_contact, message_preview, provider_name, mode, status, attempt_count,
          provider_message_id, error_message, medication_name, dose_info, created_at, updated_at
        )
        SELECT id, event_key, notification_id, recipient_user_id, resident_id, event_type, channel,
          recipient_contact, message_preview, provider_name, mode, status, attempt_count,
          provider_message_id, error_message, medication_name, dose_info, created_at, updated_at
        FROM notification_deliveries;
        DROP TABLE notification_deliveries;
        ALTER TABLE notification_deliveries_migrated RENAME TO notification_deliveries;
        CREATE INDEX IF NOT EXISTS idx_deliveries_recipient ON notification_deliveries(recipient_user_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_deliveries_resident ON notification_deliveries(resident_id, created_at DESC);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Seed default configurable meal schedules idempotently
  const insertMeal = db.prepare(
    `INSERT OR IGNORE INTO meal_schedules (meal_key, meal_name, meal_time) VALUES (?, ?, ?)`
  );
  insertMeal.run('breakfast', 'Breakfast', '08:00');
  insertMeal.run('lunch', 'Lunch', '13:00');
  insertMeal.run('dinner', 'Dinner', '19:00');

  seedInitialData();

  // Backfill resident.primary_physician_id from staff Doctors where unassigned
  db.prepare(`
    UPDATE residents
    SET primary_physician_id = (
      SELECT s.id FROM staff s
      WHERE s.role = 'Doctor' AND lower(s.name) = lower(residents.primary_physician)
      LIMIT 1
    )
    WHERE primary_physician_id IS NULL
  `).run();
}

export function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatLocalTime(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function syncSchedulesForDate(targetDate: string) {
  const activeRx = db
    .prepare(
      `SELECT p.*, r.status AS resident_status
       FROM prescriptions p
       JOIN residents r ON r.id = p.resident_id
       WHERE p.status = 'Active'
         AND r.status = 'Active'
         AND p.start_date <= ?
         AND (p.end_date = '' OR p.end_date IS NULL OR p.end_date >= ?)`
    )
    .all(targetDate, targetDate) as Array<{
    id: number;
    resident_id: number;
    inventory_id: number | null;
    medicine_name: string;
    dosage: string;
    schedule_times: string;
  }>;

  const insertSchedule = db.prepare(`
    INSERT OR IGNORE INTO medication_schedules
      (prescription_id, resident_id, inventory_id, medicine_name, dosage, scheduled_date, scheduled_time, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = new Date();
  const todayStr = formatLocalDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const graceSetting = db
    .prepare(`SELECT value FROM settings WHERE key = 'overdue_grace_minutes'`)
    .get() as { value: string } | undefined;
  const graceMinutes = graceSetting ? Number(graceSetting.value) || 30 : 30;

  for (const rx of activeRx) {
    let times: string[] = [];
    try {
      times = JSON.parse(rx.schedule_times);
    } catch {
      times = [];
    }
    for (const t of times) {
      if (!/^\d{2}:\d{2}$/.test(t)) continue;
      let initialStatus: 'Scheduled' | 'Pending' | 'Overdue' = 'Scheduled';
      if (targetDate === todayStr) {
        const [hh, mm] = t.split(':').map(Number);
        const schedMinutes = hh * 60 + mm;
        if (nowMinutes > schedMinutes + graceMinutes) {
          initialStatus = 'Overdue';
        } else if (nowMinutes >= schedMinutes - 60) {
          initialStatus = 'Pending';
        }
      }
      insertSchedule.run(
        rx.id,
        rx.resident_id,
        rx.inventory_id,
        rx.medicine_name,
        rx.dosage,
        targetDate,
        t,
        initialStatus
      );
    }
  }

  // Refresh dynamic status transitions for today's unadministered schedules
  if (targetDate === todayStr) {
    const openRows = db
      .prepare(
        `SELECT id, scheduled_time, status
         FROM medication_schedules
         WHERE scheduled_date = ?
           AND status IN ('Scheduled', 'Pending', 'Overdue')`
      )
      .all(todayStr) as Array<{ id: number; scheduled_time: string; status: string }>;

    const updateStmt = db.prepare(`UPDATE medication_schedules SET status = ? WHERE id = ?`);
    for (const row of openRows) {
      const [hh, mm] = row.scheduled_time.split(':').map(Number);
      const schedMinutes = hh * 60 + mm;
      let nextStatus = 'Scheduled';
      if (nowMinutes > schedMinutes + graceMinutes) {
        nextStatus = 'Overdue';
      } else if (nowMinutes >= schedMinutes - 60) {
        nextStatus = 'Pending';
      }
      if (nextStatus !== row.status) {
        updateStmt.run(nextStatus, row.id);
      }
    }
  }
}

export function checkRateLimitPersistent(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  db.prepare(`DELETE FROM rate_limits WHERE reset_at <= ?`).run(now);
  const existing = db.prepare(`SELECT count, reset_at FROM rate_limits WHERE key = ?`).get(key) as
    | { count: number; reset_at: number }
    | undefined;

  if (!existing || existing.reset_at <= now) {
    db.prepare(
      `INSERT INTO rate_limits (key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`
    ).run(key, now + windowMs);
    return true;
  }

  if (existing.count >= maxRequests) {
    return false;
  }

  db.prepare(`UPDATE rate_limits SET count = count + 1 WHERE key = ?`).run(key);
  return true;
}

const DEMO_STAFF_EMAILS = [
  'admin@medicare.org',
  'nurse@medicare.org',
  'caregiver@medicare.org',
  'manager@medicare.org',
  'doctor@medicare.org',
  'family@medicare.org',
] as const;

const NON_EMPTY_CHECK_TABLES = [
  'staff',
  'residents',
  'inventory',
  'prescriptions',
  'medication_schedules',
  'administration_records',
  'notifications',
  'audit_logs',
  'contact_inquiries',
  'family_resident_links',
  'notification_deliveries',
  'missed_dose_escalations',
] as const;

function getPopulatedEntityTables(): Array<{ table: string; count: number }> {
  const populated: Array<{ table: string; count: number }> = [];
  for (const table of NON_EMPTY_CHECK_TABLES) {
    const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number };
    if (row.count > 0) {
      populated.push({ table, count: row.count });
    }
  }
  return populated;
}

function seedInitialData() {
  const isProd = process.env.NODE_ENV === 'production';
  const explicitDemoMode = isExplicitDemoMode();
  const devDemoSeed = !isProd && process.env.ALLOW_DEMO_SEED === 'true';
  const allowDemoSeed = explicitDemoMode || devDemoSeed;

  // Fail fast when explicit DEMO_MODE=true is enabled without a valid DEMO_SEED_PASSWORD (never log its value)
  if (explicitDemoMode) {
    const configuredDemoPass = process.env.DEMO_SEED_PASSWORD?.trim();
    if (!configuredDemoPass || configuredDemoPass.length < 8) {
      throw new Error(
        'FATAL: DEMO_SEED_PASSWORD (minimum 8 characters) is required when DEMO_MODE=true.'
      );
    }
  }

  const defaultSettings: Array<[string, string]> = [
    ['facility_name', 'Oakridge Senior Living & Care Residence'],
    ['overdue_grace_minutes', '30'],
    ['low_stock_threshold_default', '30'],
    ['expiry_alert_days', '45'],
    ['care_contact_email', 'careteam@oakridge-medicare.org'],
    ['care_contact_phone', '+1 (555) 284-9100'],
    ['escalation_stage2_interval_minutes', '15'],
    ['escalation_stage3_interval_minutes', '15'],
    ['escalation_auto_enabled', 'true'],
    ['notification_mode', 'simulated'],
  ];
  const insertSetting = db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`);
  for (const [k, v] of defaultSettings) {
    insertSetting.run(k, v);
  }

  const populatedTables = getPopulatedEntityTables();
  if (populatedTables.length > 0) {
    const hasStaff = populatedTables.some((t) => t.table === 'staff');
    if (hasStaff) {
      // Ensure today's schedule exists on server startup
      syncSchedulesForDate(formatLocalDate(new Date()));
    }

    if (explicitDemoMode) {
      const demoEmailCountRow = db
        .prepare(
          `SELECT COUNT(*) AS count FROM staff WHERE lower(email) IN (${DEMO_STAFF_EMAILS.map(() => '?').join(', ')})`
        )
        .get(...DEMO_STAFF_EMAILS) as { count: number };

      if (demoEmailCountRow.count === DEMO_STAFF_EMAILS.length) {
        console.info(
          '[demo] DEMO_MODE=true: Existing SQLite database already contains the 6 demo staff accounts; skipping re-seed (idempotent).'
        );
      } else {
        const summary = populatedTables.map((t) => `${t.table}(${t.count})`).join(', ');
        console.warn(
          `[demo] DEMO_MODE=true: Database is NOT fresh/empty (existing records found in: ${summary}). ` +
            'Skipping full demo seeding — existing database files and records are never overwritten or deleted automatically. ' +
            'Safe recovery procedure if you intended a clean demo database: ' +
            '(1) Back up the existing database first if needed (npm run backup:db); ' +
            '(2) Point DB_PATH to a fresh SQLite path or manually remove the disposable test DB file; ' +
            '(3) Restart with DEMO_MODE=true and DEMO_SEED_PASSWORD configured (min 8 chars).'
        );
      }
    }
    return;
  }

  if (!allowDemoSeed) {
    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD;
    const adminName = process.env.ADMIN_NAME?.trim() || 'Facility Administrator';

    if (adminEmail && adminPassword) {
      if (adminPassword.length < 12) {
        throw new Error('FATAL: ADMIN_PASSWORD must be at least 12 characters long when bootstrapping initial administrator.');
      }
      const adminHash = bcrypt.hashSync(adminPassword, 12);
      db.prepare(
        `INSERT INTO staff (staff_code, name, email, password_hash, role, shift, active)
         VALUES ('STF-001', ?, ?, ?, 'Administrator', 'Day Shift (08:00 - 16:00)', 1)`
      ).run(adminName, adminEmail, adminHash);
      db.prepare(
        `INSERT INTO audit_logs (staff_id, staff_name, staff_role, action, entity_type, entity_id, details)
         VALUES (1, ?, 'Administrator', 'ADMIN_BOOTSTRAPPED', 'staff', 'STF-001', 'Initial administrator provisioned from environment configuration.')`
      ).run(adminName);
    }
    return;
  }

  const demoPassword = process.env.DEMO_SEED_PASSWORD?.trim();
  if (!demoPassword || demoPassword.length < 8) {
    throw new Error(
      `FATAL: DEMO_SEED_PASSWORD (minimum 8 characters) is required when ${explicitDemoMode ? 'DEMO_MODE=true' : 'ALLOW_DEMO_SEED=true'}.`
    );
  }
  const passwordHash = bcrypt.hashSync(demoPassword, 10);

  db.exec('BEGIN IMMEDIATE;');
  try {
  const insertStaff = db.prepare(`
    INSERT INTO staff (staff_code, name, email, password_hash, role, shift, license_no, phone, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  insertStaff.run(
    'STF-001',
    'Dr. Eleanor Vance',
    'admin@medicare.org',
    passwordHash,
    'Administrator',
    'Day Shift (08:00 - 16:00)',
    'ADM-88241',
    '+1 (555) 284-9101'
  );
  insertStaff.run(
    'STF-002',
    'Nurse Clara Bennett',
    'nurse@medicare.org',
    passwordHash,
    'Nurse',
    'Morning (07:00 - 15:00)',
    'RN-44910',
    '+1 (555) 284-9102'
  );
  insertStaff.run(
    'STF-003',
    'Marcus Thorne',
    'caregiver@medicare.org',
    passwordHash,
    'Caregiver',
    'Evening (15:00 - 23:00)',
    'CNA-31052',
    '+1 (555) 284-9103'
  );
  insertStaff.run(
    'STF-004',
    'Hannah Sterling',
    'manager@medicare.org',
    passwordHash,
    'Manager',
    'Day Shift (08:00 - 16:00)',
    'MGR-19404',
    '+1 (555) 284-9104'
  );
  insertStaff.run(
    'STF-005',
    'Dr. Julian Mercer',
    'doctor@medicare.org',
    passwordHash,
    'Doctor',
    'Consulting Rounds (08:00 - 17:00)',
    'MD-51209',
    '+1 (555) 284-9105'
  );
  insertStaff.run(
    'STF-006',
    'Claire Pendelton',
    'family@medicare.org',
    passwordHash,
    'Family',
    'Family Portal',
    '',
    '+1 (555) 391-4420'
  );

  const insertResident = db.prepare(`
    INSERT INTO residents (
      resident_code, full_name, date_of_birth, gender, room_number, wing,
      allergies, conditions, emergency_contact_name, emergency_contact_phone,
      primary_physician, care_notes, status, admitted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?)
  `);

  const residentSeeds = [
    ['RES-1001', 'Arthur Pendelton', '1941-04-12', 'Male', '104-A', 'East Wing', 'Penicillin', 'Hypertension, Type 2 Diabetes', 'Claire Pendelton (Daughter)', '+1 (555) 391-4420', 'Dr. Julian Mercer', 'Prefers warm water with morning tablets. Check blood pressure prior to beta-blocker.', '2024-03-14'],
    ['RES-1002', 'Margaret Holloway', '1938-09-23', 'Female', '108-B', 'East Wing', 'Sulfa drugs', 'Atrial Fibrillation, Osteoarthritis', 'David Holloway (Son)', '+1 (555) 482-1904', 'Dr. Priya Nair', 'Requires gentle reminder during afternoon round; monitor INR weekly.', '2023-11-02'],
    ['RES-1003', 'Walter Brooks', '1944-01-19', 'Male', '202-A', 'West Wing', 'None documented', 'COPD, Mild Cognitive Impairment', 'Sandra Brooks (Spouse)', '+1 (555) 619-3302', 'Dr. Julian Mercer', 'Assist with inhaler spacer technique; sits upright for 15 minutes after dose.', '2024-07-09'],
    ['RES-1004', 'Evelyn Vance-Miller', '1939-06-30', 'Female', '205-C', 'West Wing', 'Aspirin, Latex', 'Hypothyroidism, Hyperlipidemia', 'Thomas Miller (Son)', '+1 (555) 704-8821', 'Dr. Samuel Osei', 'Thyroid tablet must be given at least 30 minutes before breakfast.', '2024-01-20'],
    ['RES-1005', 'Harriet Foster', '1936-12-08', 'Female', '301-A', 'Memory Care', 'Codeine', 'Moderate Dementia, Hypertension', 'Emily Foster (Niece)', '+1 (555) 831-0045', 'Dr. Priya Nair', 'Calm verbal reassurance before administration. Avoid crushing enteric-coated tablets.', '2023-08-18'],
    ['RES-1006', 'George Alvarez', '1942-08-05', 'Male', '112-A', 'East Wing', 'Iodine contrast', 'Chronic Kidney Disease (Stage 2), Gout', 'Elena Alvarez (Daughter)', '+1 (555) 923-5519', 'Dr. Samuel Osei', 'Encourage hydration throughout the day.', '2025-01-11'],
    ['RES-1007', 'Dorothy Kim', '1940-03-27', 'Female', '209-B', 'West Wing', 'None documented', 'Osteoporosis, GERD', 'Michael Kim (Son)', '+1 (555) 210-7743', 'Dr. Julian Mercer', 'Administer proton pump inhibitor prior to morning meal.', '2024-09-05'],
    ['RES-1008', 'Bernard Okafor', '1937-11-15', 'Male', '304-B', 'Memory Care', 'Peanuts', 'Heart Failure (Stable), Insomnia', 'Grace Okafor (Daughter)', '+1 (555) 649-1180', 'Dr. Priya Nair', 'Monitor ankle edema and evening restlessness.', '2024-05-28'],
  ];

  for (const r of residentSeeds) {
    insertResident.run(...r);
  }

  // Link demo family member (STF-006 Claire Pendelton) exclusively to Arthur Pendelton (RES-1001)
  const familyUser = db.prepare(`SELECT id FROM staff WHERE staff_code = 'STF-006'`).get() as { id: number } | undefined;
  const arthur = db.prepare(`SELECT id FROM residents WHERE resident_code = 'RES-1001'`).get() as { id: number } | undefined;
  if (familyUser && arthur) {
    db.prepare(`
      INSERT OR IGNORE INTO family_resident_links (
        family_user_id, resident_id, relationship, consent_given, consent_recorded_at, consent_recorded_by,
        notify_in_app, notify_whatsapp, notify_sms, whatsapp_phone, sms_phone,
        notify_administered, notify_missed, notify_rx_change, active
      ) VALUES (?, ?, 'Daughter', 1, datetime('now'), 1, 1, 1, 1, '+1 (555) 391-4420', '+1 (555) 391-4420', 1, 1, 1, 1)
    `).run(familyUser.id, arthur.id);
  }

  const today = new Date();
  const in20Days = formatLocalDate(addDays(today, 20));
  const in120Days = formatLocalDate(addDays(today, 120));
  const in240Days = formatLocalDate(addDays(today, 240));
  const in340Days = formatLocalDate(addDays(today, 340));

  const insertInv = db.prepare(`
    INSERT INTO inventory (
      med_code, name, generic_name, category, strength, dosage_form, unit,
      batch_number, manufacturer, quantity, reorder_level, expiry_date, storage_location
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const invSeeds = [
    ['MED-2001', 'Lisinopril', 'Lisinopril', 'Cardiovascular', '10 mg', 'Tablet', 'tablets', 'BTH-8492A', 'Sandoz Care', 142, 40, in240Days, 'Cabinet A — Shelf 1'],
    ['MED-2002', 'Metformin XR', 'Metformin Hydrochloride', 'Endocrine', '500 mg', 'Extended-Release Tablet', 'tablets', 'BTH-7710M', 'Teva Pharma', 118, 45, in340Days, 'Cabinet A — Shelf 2'],
    ['MED-2003', 'Apixaban', 'Apixaban', 'Anticoagulant', '5 mg', 'Tablet', 'tablets', 'BTH-5531P', 'Bristol Care', 24, 35, in120Days, 'Cabinet B — Controlled'],
    ['MED-2004', 'Levothyroxine', 'Levothyroxine Sodium', 'Thyroid', '50 mcg', 'Tablet', 'tablets', 'BTH-9012L', 'Abbott Health', 96, 30, in240Days, 'Cabinet A — Shelf 3'],
    ['MED-2005', 'Atorvastatin', 'Atorvastatin Calcium', 'Lipid Lowering', '20 mg', 'Tablet', 'tablets', 'BTH-6104C', 'Pfizer Labs', 155, 40, in340Days, 'Cabinet B — Shelf 1'],
    ['MED-2006', 'Tiotropium Inhaler', 'Tiotropium Bromide', 'Respiratory', '18 mcg', 'Dry Powder Capsule', 'capsules', 'BTH-3380R', 'Boehringer', 18, 25, in20Days, 'Cabinet C — Respiratory'],
    ['MED-2007', 'Omeprazole', 'Omeprazole', 'Gastrointestinal', '20 mg', 'Delayed-Release Capsule', 'capsules', 'BTH-4490G', 'Dr. Reddy Labs', 88, 30, in240Days, 'Cabinet B — Shelf 2'],
    ['MED-2008', 'Furosemide', 'Furosemide', 'Diuretic', '40 mg', 'Tablet', 'tablets', 'BTH-2219D', 'Accord Pharma', 74, 30, in120Days, 'Cabinet A — Shelf 1'],
    ['MED-2009', 'Donepezil', 'Donepezil Hydrochloride', 'Cognitive Care', '10 mg', 'Tablet', 'tablets', 'BTH-1140N', 'Eisai Pharma', 62, 25, in240Days, 'Memory Care Cart'],
    ['MED-2010', 'Allopurinol', 'Allopurinol', 'Metabolic', '100 mg', 'Tablet', 'tablets', 'BTH-6682U', 'Mylan Care', 105, 30, in340Days, 'Cabinet B — Shelf 3'],
  ];

  for (const inv of invSeeds) {
    insertInv.run(...inv);
  }

  const thirtyDaysAgo = formatLocalDate(addDays(today, -30));
  const insertRx = db.prepare(`
    INSERT INTO prescriptions (
      rx_code, resident_id, inventory_id, medicine_name, dosage, route, frequency,
      schedule_times, prescribing_doctor, instructions, indication, food_timing, food_timing_minutes,
      start_date, end_date, status, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'Active', 1)
  `);

  // Choose times spanning morning, midday, evening, and night so every viewing hour has Scheduled, Pending, and Overdue items!
  const rxSeeds = [
    ['RX-3001', 1, 1, 'Lisinopril 10 mg', '1 Tablet (10 mg)', 'Oral', 'Once Daily', JSON.stringify(['08:00']), 'Dr. Julian Mercer', 'Check blood pressure before dosing.', '', 'no_restriction', null, thirtyDaysAgo],
    ['RX-3002', 1, 2, 'Metformin XR 500 mg', '1 Tablet (500 mg)', 'Oral', 'Twice Daily', JSON.stringify(['08:30', '20:00']), 'Dr. Julian Mercer', 'Administer immediately after meal.', 'Type 2 diabetes blood sugar management', 'after_food', null, thirtyDaysAgo],
    ['RX-3003', 2, 3, 'Apixaban 5 mg', '1 Tablet (5 mg)', 'Oral', 'Twice Daily', JSON.stringify(['09:00', '21:00']), 'Dr. Priya Nair', 'Monitor for bruising or bleeding.', 'Stroke prevention in atrial fibrillation', 'with_food', null, thirtyDaysAgo],
    ['RX-3004', 3, 6, 'Tiotropium Inhaler 18 mcg', '1 Capsule inhaled', 'Inhalation', 'Once Daily', JSON.stringify(['09:30']), 'Dr. Julian Mercer', 'Use HandiHaler device; rinse mouth after.', 'Daily breathing support for COPD', 'no_restriction', null, thirtyDaysAgo],
    ['RX-3005', 4, 4, 'Levothyroxine 50 mcg', '1 Tablet (50 mcg)', 'Oral', 'Once Daily', JSON.stringify(['07:00']), 'Dr. Samuel Osei', 'Give on empty stomach 30 min prior to breakfast.', 'Thyroid hormone replacement', 'empty_stomach', 30, thirtyDaysAgo],
    ['RX-3006', 4, 5, 'Atorvastatin 20 mg', '1 Tablet (20 mg)', 'Oral', 'Once Daily (Evening)', JSON.stringify(['21:30']), 'Dr. Samuel Osei', 'Administer in the evening.', '', 'with_food', null, thirtyDaysAgo],
    ['RX-3007', 5, 9, 'Donepezil 10 mg', '1 Tablet (10 mg)', 'Oral', 'Once Daily (Night)', JSON.stringify(['22:00']), 'Dr. Priya Nair', 'Administer at bedtime with small sip of water.', 'Memory and cognitive care support', 'after_food', null, thirtyDaysAgo],
    ['RX-3008', 5, 1, 'Lisinopril 10 mg', '1 Tablet (10 mg)', 'Oral', 'Once Daily', JSON.stringify(['14:00']), 'Dr. Priya Nair', 'Verify sitting blood pressure.', '', 'unspecified', null, thirtyDaysAgo],
    ['RX-3009', 6, 10, 'Allopurinol 100 mg', '1 Tablet (100 mg)', 'Oral', 'Twice Daily', JSON.stringify(['10:00', '22:30']), 'Dr. Samuel Osei', 'Give with full glass of water after food.', 'Gout and uric acid control', 'after_food', null, thirtyDaysAgo],
    ['RX-3010', 7, 7, 'Omeprazole 20 mg', '1 Capsule (20 mg)', 'Oral', 'Once Daily', JSON.stringify(['07:30']), 'Dr. Julian Mercer', 'Swallow whole before breakfast.', 'Stomach acid and reflux relief', 'before_food', 30, thirtyDaysAgo],
    ['RX-3011', 8, 8, 'Furosemide 40 mg', '1 Tablet (40 mg)', 'Oral', 'Twice Daily', JSON.stringify(['08:00', '16:00']), 'Dr. Priya Nair', 'Avoid late night dosing to protect sleep.', 'Fluid retention management', 'with_food', null, thirtyDaysAgo],
    ['RX-3012', 8, 5, 'Atorvastatin 20 mg', '1 Tablet (20 mg)', 'Oral', 'Once Daily', JSON.stringify(['23:00']), 'Dr. Priya Nair', 'Evening cardiac maintenance dose.', '', 'unspecified', null, thirtyDaysAgo],
  ];

  for (const rx of rxSeeds) {
    insertRx.run(...rx);
  }

  // Generate 6 past days of schedules + realistic historical administration records (for reports/charts/history)
  const insertAdmin = db.prepare(`
    INSERT INTO administration_records (
      schedule_id, prescription_id, resident_id, inventory_id, medicine_name, dosage,
      scheduled_for, outcome, administered_at, administered_by, administered_by_name, clinical_notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateSchedStatus = db.prepare(`UPDATE medication_schedules SET status = ? WHERE id = ?`);

  for (let offset = -6; offset <= -1; offset++) {
    const pastDate = formatLocalDate(addDays(today, offset));
    syncSchedulesForDate(pastDate);

    const rows = db
      .prepare(`SELECT * FROM medication_schedules WHERE scheduled_date = ? ORDER BY id`)
      .all(pastDate) as Array<{
      id: number;
      prescription_id: number;
      resident_id: number;
      inventory_id: number | null;
      medicine_name: string;
      dosage: string;
      scheduled_date: string;
      scheduled_time: string;
    }>;

    rows.forEach((row, idx) => {
      // Deterministic mix of outcomes across past days
      let outcome: 'Administered' | 'Refused' | 'Withheld' | 'Missed' = 'Administered';
      if ((idx + Math.abs(offset)) % 17 === 0) outcome = 'Refused';
      else if ((idx + Math.abs(offset)) % 23 === 0) outcome = 'Withheld';
      else if ((idx + Math.abs(offset)) % 19 === 0) outcome = 'Missed';

      updateSchedStatus.run(outcome, row.id);

      if (outcome !== 'Missed') {
        const staffIdx = idx % 2 === 0 ? 2 : 3;
        const staffName = staffIdx === 2 ? 'Nurse Clara Bennett' : 'Marcus Thorne';
        const note =
          outcome === 'Administered'
            ? 'Taken smoothly with water. Resident comfortable.'
            : outcome === 'Refused'
            ? 'Resident declined dose; physician notified.'
            : 'Withheld per clinical parameter check.';

        insertAdmin.run(
          row.id,
          row.prescription_id,
          row.resident_id,
          row.inventory_id,
          row.medicine_name,
          row.dosage,
          `${row.scheduled_date} ${row.scheduled_time}`,
          outcome,
          `${row.scheduled_date}T${row.scheduled_time}:00`,
          staffIdx,
          staffName,
          note
        );
      }
    });
  }

  // Generate today's schedule dynamically — leave due/upcoming/overdue open, and optionally mark only very early 07:00 dose as Administered so dashboard immediately shows realistic live activity!
  const todayStr = formatLocalDate(today);
  syncSchedulesForDate(todayStr);

  const earlyTodayRows = db
    .prepare(
      `SELECT * FROM medication_schedules
       WHERE scheduled_date = ? AND scheduled_time <= '07:30'
       ORDER BY scheduled_time ASC`
    )
    .all(todayStr) as Array<{
    id: number;
    prescription_id: number;
    resident_id: number;
    inventory_id: number | null;
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
  }>;

  const nowHour = today.getHours();
  if (nowHour >= 8) {
    for (const row of earlyTodayRows) {
      updateSchedStatus.run('Administered', row.id);
      insertAdmin.run(
        row.id,
        row.prescription_id,
        row.resident_id,
        row.inventory_id,
        row.medicine_name,
        row.dosage,
        `${row.scheduled_date} ${row.scheduled_time}`,
        'Administered',
        `${row.scheduled_date}T${row.scheduled_time}:00`,
        2,
        'Nurse Clara Bennett',
        'Early morning pre-breakfast round completed.'
      );
    }
  }

  // Seed initial actionable notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (type, severity, title, message, entity_type, entity_id, is_read)
    VALUES (?, ?, ?, ?, ?, ?, 0)
  `);
  insertNotif.run(
    'low_stock',
    'warning',
    'Low Stock Alert: Apixaban 5 mg',
    'Remaining quantity (24 tablets) is below the reorder threshold of 35 tablets.',
    'inventory',
    3
  );
  insertNotif.run(
    'expiry',
    'critical',
    'Expiry Approaching: Tiotropium Inhaler 18 mcg',
    'Batch BTH-3380R expires within 20 days. Arrange pharmacy replacement.',
    'inventory',
    6
  );
  insertNotif.run(
    'system',
    'info',
    'Daily Medication Round Synchronized',
    'All active resident prescriptions have been scheduled for today.',
    'schedule',
    null
  );

  // Seed initial audit log
  db.prepare(`
    INSERT INTO audit_logs (staff_id, staff_name, staff_role, action, entity_type, entity_id, details)
    VALUES (1, 'Dr. Eleanor Vance', 'Administrator', 'SYSTEM_INITIALIZED', 'system', 'init', 'Facility baseline records and daily MAR schedule initialized.')
  `).run();

  // Seed synthetic Resident Portal accounts, vitals, notes, and needs (strictly synthetic demo records)
  const rawDemoPin = (process.env.DEMO_RESIDENT_PIN?.trim() || '2468').replace(/\D/g, '').slice(0, 8);
  const effectiveDemoPin = rawDemoPin.length >= 4 ? rawDemoPin : '2468';
  const residentPinHash = bcrypt.hashSync(effectiveDemoPin, 10);

  const evelyn = db.prepare(`SELECT id FROM residents WHERE resident_code = 'RES-1004'`).get() as { id: number } | undefined;
  const margaret = db.prepare(`SELECT id FROM residents WHERE resident_code = 'RES-1002'`).get() as { id: number } | undefined;

  if (arthur) {
    db.prepare(`
      INSERT OR IGNORE INTO resident_portal_accounts (resident_id, pin_hash, active, created_by)
      VALUES (?, ?, 1, 2)
    `).run(arthur.id, residentPinHash);

    const demoQrSeedToken = `MAQR.${crypto.createHmac('sha256', demoPassword).update('demo-wristband-res-1001').digest('base64url').slice(0, 32)}`;
    const demoQrHash = crypto.createHash('sha256').update(demoQrSeedToken).digest('hex');
    db.prepare(`
      INSERT OR IGNORE INTO resident_qr_credentials (resident_id, token_hash, token_preview, label, active, created_by)
      VALUES (?, ?, ?, 'Primary Wristband (Demo)', 1, 2)
    `).run(arthur.id, demoQrHash, `MAQR...${demoQrSeedToken.slice(-6)}`);

    db.prepare(`
      INSERT INTO resident_vitals (
        resident_id, systolic_bp, diastolic_bp, pulse_bpm, temperature_c,
        blood_glucose_mg_dl, oxygen_sat_pct, weight_kg, recorded_at, recorded_by, recorded_by_name, notes
      ) VALUES (?, 126, 76, 72, 36.7, 118, 97, 71.2, ?, 2, 'Nurse Clara Bennett', 'Morning vitals check stable prior to round.')
    `).run(arthur.id, new Date(today.getTime() - 90 * 60_000).toISOString());

    db.prepare(`
      INSERT INTO resident_notes (resident_id, author_type, author_user_id, category, title, content, is_private, status)
      VALUES (?, 'Resident', ?, 'comfort', 'Reading glasses misplaced', 'My reading spectacles were left near the sunroom table after breakfast.', 0, 'Open')
    `).run(arthur.id, arthur.id);

    db.prepare(`
      INSERT INTO resident_notes (resident_id, author_type, author_user_id, category, title, content, is_private, status)
      VALUES (?, 'Resident', ?, 'personal', 'Private journal note', 'Thinking about Claire visiting this Sunday afternoon.', 1, 'Open')
    `).run(arthur.id, arthur.id);

    db.prepare(`
      INSERT INTO resident_needs (resident_id, title, category, urgency, status, details)
      VALUES (?, 'Need spectacles cleaned and brought to Room 104-A', 'item', 'Soon', 'Open', 'Left by the sunlit reading chair.'),
             (?, 'Would like to speak with family this evening', 'family', 'Normal', 'Open', 'Call Claire after dinner round.')
    `).run(arthur.id, arthur.id);
  }

  if (evelyn) {
    db.prepare(`
      INSERT OR IGNORE INTO resident_portal_accounts (resident_id, pin_hash, active, created_by)
      VALUES (?, ?, 1, 2)
    `).run(evelyn.id, residentPinHash);
    // Intentionally leave Evelyn with partial vitals (only BP & Pulse recorded) to verify "No reading recorded" displays accurately
    db.prepare(`
      INSERT INTO resident_vitals (
        resident_id, systolic_bp, diastolic_bp, pulse_bpm, recorded_at, recorded_by, recorded_by_name, notes
      ) VALUES (?, 118, 74, 68, ?, 2, 'Nurse Clara Bennett', 'Morning blood pressure & pulse check.')
    `).run(evelyn.id, new Date(today.getTime() - 120 * 60_000).toISOString());
  }

  if (margaret) {
    db.prepare(`
      INSERT INTO resident_vitals (
        resident_id, systolic_bp, diastolic_bp, pulse_bpm, oxygen_sat_pct, recorded_at, recorded_by, recorded_by_name, notes
      ) VALUES (?, 130, 80, 76, 98, ?, 2, 'Nurse Clara Bennett', 'Afternoon wellness check.')
    `).run(margaret.id, new Date(today.getTime() - 180 * 60_000).toISOString());
  }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  if (explicitDemoMode) {
    console.info(
      '[demo] DEMO_MODE=true: Initialized fresh SQLite database with synthetic demo dataset (6 staff roles, 8 residents, inventory, prescriptions, schedules, and MAR history).'
    );
  }
}
