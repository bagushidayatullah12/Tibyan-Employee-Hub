export type Gender = 'L' | 'P';

export type MaritalStatus = 'single' | 'married' | 'widowed' | 'divorced';

export type EmploymentStatus =
  | 'permanent'
  | 'contract'
  | 'honorary'
  | 'intern'
  | 'probation'
  | 'resigned'
  | 'terminated';

export type HistoryChangeType =
  | 'new_hire'
  | 'assignment_change'
  | 'position_change'
  | 'status_change'
  | 'salary_change'
  | 'transfer'
  | 'termination';

export interface Division {
  id: string;
  institution_id: string;
  name: string;
  slug: string;
  description?: string | null;
  parent_id?: string | null;
  order_index: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Unit {
  id: string;
  division_id: string;
  name: string;
  slug: string;
  description?: string | null;
  parent_id?: string | null;
  order_index: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Position {
  id: string;
  name: string;
  code: string;
  level: number;
  approval_scope: 'unit' | 'division' | 'institution' | 'global';
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmergencyContact {
  name: string;
  relationship: string;
  phone: string;
}

export interface BankAccount {
  bank_name: string;
  account_number: string;
  account_holder: string;
}

export interface Employee {
  id: string;
  institution_id: string;
  employee_code: string;
  nik: string; // Masked when displayed
  nip?: string | null;
  full_name: string;
  title_prefix?: string | null;
  title_suffix?: string | null;
  gender: Gender;
  birth_place: string;
  birth_date: string; // ISO YYYY-MM-DD
  marital_status: MaritalStatus;
  religion: string;
  blood_type?: 'A' | 'B' | 'AB' | 'O' | null;
  phone: string;
  email: string;
  address: string;
  emergency_contact?: EmergencyContact | null;
  bank_account?: BankAccount | null;
  device_user_id?: string | null; // ID fingerprint P208
  employment_status: EmploymentStatus;
  joined_date: string;
  resign_date?: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;

  // Joined fields for display
  primary_assignment?: EmployeeAssignment | null;
  assignments?: EmployeeAssignment[];
}

export interface EmployeeAssignment {
  id: string;
  employee_id: string;
  institution_id: string;
  unit_id: string;
  position_id: string;
  manager_id?: string | null;
  is_primary: boolean;
  effective_from: string;
  effective_to?: string | null;
  notes?: string | null;
  created_at: string;
  created_by?: string | null;

  // Joined objects
  unit?: { id: string; name: string; [key: string]: unknown } | null;
  division?: { id: string; name: string; [key: string]: unknown } | null;
  position?: { id: string; name: string; code?: string; [key: string]: unknown } | null;
  manager?: {
    id: string;
    full_name: string;
    employee_code: string;
  } | null;
}

export interface EmployeeHistory {
  id: string;
  employee_id: string;
  change_type: HistoryChangeType;
  before_json?: Record<string, unknown> | null;
  after_json: Record<string, unknown>;
  effective_date: string;
  reason: string;
  approved_by?: string | null;
  created_at: string;
  approver?: {
    id: string;
    full_name: string;
  } | null;
}

export interface EmployeeImportRow {
  employee_code: string;
  nik: string;
  nip?: string;
  full_name: string;
  gender: Gender;
  birth_place: string;
  birth_date: string;
  marital_status: MaritalStatus;
  phone: string;
  email: string;
  address: string;
  division_name: string;
  unit_name: string;
  position_name: string;
  joined_date: string;
  device_user_id?: string;
  employment_status?: EmploymentStatus;
}

export interface ImportValidationIssue {
  row: number;
  field?: string;
  type: 'error' | 'warning';
  message: string;
}

export interface ImportDryRunResult {
  totalRows: number;
  validRows: number;
  errorRows: number;
  warningRows: number;
  issues: ImportValidationIssue[];
  parsedData: EmployeeImportRow[];
  canImport: boolean;
}
