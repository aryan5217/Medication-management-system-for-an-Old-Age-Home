export type StaffRole =
  | 'Administrator'
  | 'Nurse'
  | 'Caregiver'
  | 'Manager'
  | 'Doctor'
  | 'Family'
  | 'Resident';

export type FoodTimingCode =
  | 'before_food'
  | 'after_food'
  | 'with_food'
  | 'empty_stomach'
  | 'no_restriction'
  | 'unspecified';

export interface StaffUser {
  id: number;
  staff_code: string;
  name: string;
  email: string;
  role: StaffRole;
  shift: string;
  license_no?: string;
  phone?: string;
  photo_url?: string;
  video_meeting_url?: string;
  active?: number;
  created_at?: string;
  residentId?: number;
  subType?: 'staff' | 'resident';
}

export interface Resident {
  id: number;
  resident_code: string;
  full_name: string;
  date_of_birth: string;
  gender: string;
  room_number: string;
  wing: string;
  allergies: string;
  conditions: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  primary_physician: string;
  primary_physician_id?: number | null;
  care_notes: string;
  photo_url?: string;
  status: 'Active' | 'Hospitalized' | 'Discharged';
  admitted_at: string;
  active_rx_count?: number;
}

export interface InventoryItem {
  id: number;
  med_code: string;
  name: string;
  generic_name: string;
  category: string;
  strength: string;
  dosage_form: string;
  unit: string;
  batch_number: string;
  manufacturer: string;
  quantity: number;
  reorder_level: number;
  expiry_date: string;
  storage_location: string;
  updated_at: string;
}

export interface Prescription {
  id: number;
  rx_code: string;
  resident_id: number;
  inventory_id: number | null;
  medicine_name: string;
  dosage: string;
  route: string;
  frequency: string;
  schedule_times: string;
  prescribing_doctor: string;
  instructions: string;
  indication?: string;
  food_timing?: FoodTimingCode;
  food_timing_minutes?: number | null;
  food_timing_label?: string;
  food_timing_reminder?: string;
  needs_food_review?: boolean;
  start_date: string;
  end_date: string;
  status: 'Active' | 'Paused' | 'Completed' | 'Discontinued';
  resident_name?: string;
  resident_code?: string;
  room_number?: string;
  resident_allergies?: string;
  inventory_name?: string;
  inventory_quantity?: number;
  inventory_unit?: string;
}

export type ScheduleStatus =
  | 'Scheduled'
  | 'Pending'
  | 'Overdue'
  | 'Missed'
  | 'Administered'
  | 'Refused'
  | 'Withheld'
  | 'Cancelled';

export interface ScheduleDose {
  id: number;
  prescription_id: number;
  resident_id: number;
  inventory_id: number | null;
  medicine_name: string;
  dosage: string;
  scheduled_date: string;
  scheduled_time: string;
  status: ScheduleStatus;
  resident_name: string;
  resident_code: string;
  room_number: string;
  wing: string;
  allergies: string;
  resident_photo_url?: string;
  instructions: string;
  route: string;
  prescribing_doctor?: string;
  food_timing?: FoodTimingCode;
  food_timing_minutes?: number | null;
  food_timing_label?: string;
  food_timing_reminder?: string;
  needs_food_review?: boolean;
  nearest_meal_name?: string | null;
  nearest_meal_time?: string | null;
  stock_quantity?: number | null;
  stock_unit?: string | null;
  recorded_outcome?: 'Administered' | 'Refused' | 'Withheld' | null;
  administered_at?: string | null;
  administered_by_name?: string | null;
  clinical_notes?: string | null;
}

export interface AdministrationRecord {
  id: number;
  schedule_id: number | null;
  prescription_id: number;
  resident_id: number;
  inventory_id: number | null;
  medicine_name: string;
  dosage: string;
  scheduled_for: string;
  outcome: 'Administered' | 'Refused' | 'Withheld';
  administered_at: string;
  administered_by: number | null;
  administered_by_name: string;
  witness_name: string;
  clinical_notes: string;
  resident_name?: string;
  resident_code?: string;
  room_number?: string;
  wing?: string;
  resident_photo_url?: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  entity_type: string;
  entity_id: number | null;
  is_read: number;
  created_at: string;
}

export interface AuditLog {
  id: number;
  staff_id: number | null;
  staff_name: string;
  staff_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  created_at: string;
}

export interface MealSchedule {
  id: number;
  meal_key: 'breakfast' | 'lunch' | 'dinner';
  meal_name: string;
  meal_time: string;
  updated_at: string;
}

export interface FamilyResidentLink {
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
  active: number;
  resident_code?: string;
  resident_name?: string;
  room_number?: string;
  wing?: string;
  resident_status?: string;
  primary_physician?: string;
  resident_photo_url?: string;
  family_name?: string;
  family_email?: string;
  family_code?: string;
}

export interface NotificationDelivery {
  id: number;
  event_key: string;
  recipient_user_id: number | null;
  resident_id: number;
  event_type: string;
  channel: 'in_app' | 'whatsapp' | 'sms';
  recipient_contact: string;
  message_preview: string;
  provider_name: string;
  mode: 'simulated' | 'live';
  status: 'sent' | 'simulated' | 'failed' | 'skipped_no_consent' | 'skipped_disabled';
  attempt_count: number;
  provider_message_id: string;
  error_message: string;
  medication_name: string;
  dose_info: string;
  created_at: string;
  updated_at: string;
  resident_name?: string;
  resident_code?: string;
  recipient_name?: string;
  recipient_role?: string;
}

export interface MissedDoseEscalation {
  id: number;
  schedule_id: number;
  resident_id: number;
  prescription_id: number;
  medicine_name: string;
  dosage: string;
  scheduled_for: string;
  current_stage: 1 | 2 | 3;
  status: 'Active' | 'Resolved' | 'Cancelled';
  assigned_caregiver_id: number | null;
  assigned_nurse_id: number | null;
  assigned_doctor_id: number | null;
  stage1_triggered_at: string;
  stage2_due_at: string;
  stage2_triggered_at: string | null;
  stage3_due_at: string | null;
  stage3_triggered_at: string | null;
  resolved_at: string | null;
  resolved_by: number | null;
  resolved_by_name?: string | null;
  resolution_note: string;
  resident_name?: string;
  resident_code?: string;
  room_number?: string;
  wing?: string;
  caregiver_name?: string | null;
  nurse_name?: string | null;
  doctor_name?: string | null;
}

export interface DoctorWeeklyReport {
  resident: {
    id: number;
    resident_code: string;
    full_name: string;
    wing: string;
    room_number: string;
    allergies: string;
    conditions: string;
    primary_physician: string;
    status: string;
  };
  period: {
    startDate: string;
    endDate: string;
    dayCount: number;
    previousStartDate: string;
    previousEndDate: string;
  };
  summary: {
    totalEligibleScheduledDoses: number;
    administeredDoses: number;
    missedDoses: number;
    pendingDoses: number;
    cancelledDoses: number;
    withheldDoses: number;
    refusedDoses: number;
    adherencePercentage: number | null;
    previousWeekAdherencePercentage: number | null;
    adherenceDelta: number | null;
    formula: string;
    eligibilityNote: string;
  };
  dailySeries: Array<{
    date: string;
    label: string;
    administered: number;
    missed: number;
    pending: number;
    withheld: number;
    refused: number;
    cancelled: number;
    eligible: number;
    adherencePct: number | null;
  }>;
  medicationBreakdown: Array<{
    prescription_id: number;
    rx_code: string;
    medicine_name: string;
    dosage: string;
    food_timing: string;
    food_timing_label: string;
    administered: number;
    missed: number;
    pending: number;
    withheld: number;
    refused: number;
    cancelled: number;
    eligible: number;
    adherencePct: number | null;
    recurringMissed: boolean;
  }>;
  missedHistory: Array<{
    schedule_id: number;
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
    status: string;
    food_timing_label: string;
    notes: string;
  }>;
  administeredHistory: Array<{
    schedule_id: number;
    mar_id: number | null;
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
    administered_at: string;
    administered_by_name: string;
    witness_name: string;
    clinical_notes: string;
  }>;
  exceptionHistory?: Array<{
    schedule_id: number;
    mar_id: number | null;
    outcome: 'Refused' | 'Withheld';
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
    administered_at: string;
    administered_by_name: string;
    witness_name: string;
    clinical_notes: string;
  }>;
}

export interface ResidentVitalReading {
  id: number;
  resident_id: number;
  systolic_bp: number | null;
  diastolic_bp: number | null;
  pulse_bpm: number | null;
  temperature_c: number | null;
  blood_glucose_mg_dl: number | null;
  oxygen_sat_pct: number | null;
  weight_kg: number | null;
  recorded_at: string;
  recorded_by_name: string;
  notes: string;
}

export interface ResidentNote {
  id: number;
  resident_id: number;
  author_type: 'Resident' | 'Staff';
  category: string;
  title: string;
  content: string;
  is_private: number;
  status: 'Open' | 'Acknowledged' | 'Resolved';
  staff_response: string;
  responded_by_name: string;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResidentNeedItem {
  id: number;
  resident_id: number;
  title: string;
  category: string;
  urgency: 'Normal' | 'Soon' | 'Urgent';
  status: 'Open' | 'In Progress' | 'Completed' | 'Cancelled';
  details: string;
  staff_note: string;
  resolved_by_name: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResidentContactTarget {
  role: string;
  name: string;
  phone: string;
  videoUrl: string;
  available: boolean;
}

export interface ResidentSosDelivery {
  role: string;
  recipientName: string;
  channel: string;
  status: string;
  mode: 'simulated' | 'live';
  error?: string;
}

export interface ResidentSosResponse {
  sosId: number;
  deduplicated: boolean;
  status: string;
  triggerPhrase: string;
  createdAt: string;
  notificationMode: 'simulated' | 'live';
  deliveries: ResidentSosDelivery[];
  careTeam: {
    nurse: { id: number; name: string; phone: string } | null;
    doctor: { id: number; name: string; phone: string } | null;
  };
  facilityEmergencyPhone: string;
}

export interface ResidentSosEventRecord {
  id: number;
  resident_id: number;
  resident_name?: string;
  resident_code?: string;
  room_number?: string;
  wing?: string;
  source: 'text' | 'voice' | 'button';
  trigger_phrase: string;
  raw_message: string;
  severity: 'critical' | 'high';
  status: 'Active' | 'Acknowledged' | 'Resolved';
  nurse_name?: string;
  doctor_name?: string;
  acknowledged_by_name?: string;
  resolved_by_name?: string;
  resolution_note?: string;
  created_at: string;
}

export interface ResidentPortalOverview {
  date: string;
  resident: Resident;
  summary: {
    totalToday: number;
    takenCount: number;
    pendingCount: number;
    missedCount: number;
    exceptionCount: number;
  };
  todayMedicines: Array<{
    id: number;
    prescription_id: number;
    medicine_name: string;
    dosage: string;
    scheduled_date: string;
    scheduled_time: string;
    status: ScheduleStatus;
    instructions: string;
    indication: string;
    route: string;
    frequency: string;
    food_timing?: FoodTimingCode;
    food_timing_label?: string;
    food_timing_reminder?: string;
    needs_food_review?: boolean;
    recorded_outcome: string | null;
    administered_at: string | null;
    administered_by_name: string | null;
    clinical_notes: string | null;
  }>;
  activePrescriptions: Prescription[];
  vitals: ResidentVitalReading[];
  latestVital: ResidentVitalReading | null;
  notes: ResidentNote[];
  needs: ResidentNeedItem[];
  activeSos: ResidentSosEventRecord[];
  contacts: {
    doctor: ResidentContactTarget;
    nurse: ResidentContactTarget;
    caregiver: ResidentContactTarget;
    family: ResidentContactTarget;
  };
}
