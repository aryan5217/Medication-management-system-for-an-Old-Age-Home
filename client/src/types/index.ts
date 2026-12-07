export type StaffRole = 'Administrator' | 'Nurse' | 'Caregiver' | 'Manager';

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
  active?: number;
  created_at?: string;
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

export type ScheduleStatus = 'Scheduled' | 'Pending' | 'Overdue' | 'Administered' | 'Refused' | 'Withheld';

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
