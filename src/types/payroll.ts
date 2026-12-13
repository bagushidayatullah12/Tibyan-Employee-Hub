export type PayrollPeriodStatus = 'open' | 'processing' | 'published' | 'locked' | 'closed';

export type PayrollImportStatus = 'staged' | 'validated' | 'published' | 'failed' | 'cancelled';

export type PaycheckStatus = 'draft' | 'published' | 'locked' | 'cancelled' | 'reissued';

export type PaycheckItemCategory =
  | 'basic_salary'
  | 'allowance_structural'
  | 'allowance_attendance'
  | 'allowance_family'
  | 'honor_teaching'
  | 'bonus_performance'
  | 'deduction_tax'
  | 'deduction_bpjs'
  | 'deduction_absence'
  | 'deduction_loan'
  | 'deduction_social'
  | 'deduction_other';

export interface PayrollPeriod {
  id: string;
  institution_id: string;
  hijri_month: number;
  hijri_month_name: string;
  hijri_year: number;
  period_code: string;
  gregorian_start: string;
  gregorian_end: string;
  status: PayrollPeriodStatus;
  published_at?: string | null;
  locked_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface PaycheckItemRow {
  code: string;
  label: string;
  amount: number;
  category: PaycheckItemCategory;
}

export interface PayrollRow {
  id?: string;
  import_id?: string;
  row_number: number;
  source_code?: string | null;
  source_name: string;
  matched_employee_id?: string | null;
  match_status: 'matched' | 'manual_resolution_needed' | 'unmatched';
  earnings_json: PaycheckItemRow[];
  deductions_json: PaycheckItemRow[];
  gross: number;
  deductions: number;
  net: number;
  has_errors: boolean;
  errors_json: string[];
  warnings_json: string[];

  // Optional staging/UI metadata (not persisted as standalone DB columns)
  arabic_name?: string;
  transliterated_name?: string;
  department_name?: string;
  suggested_employee_ids?: string[];
  match_confidence?: number;
  match_method?:
    | 'code'
    | 'alias'
    | 'exact_name'
    | 'normalized_name'
    | 'latin_fuzzy'
    | 'arabic_transliteration'
    | 'manual'
    | 'none';

  // Joined
  matched_employee?: {
    id: string;
    full_name: string;
    employee_code: string;
    employment_status?: string;
  };
}

export interface PayrollImport {
  id: string;
  period_id: string;
  institution_id: string;
  file_path?: string | null;
  file_name: string;
  file_hash?: string | null;
  total_rows: number;
  valid_count: number;
  error_count: number;
  total_gross: number;
  total_net: number;
  status: PayrollImportStatus;
  summary_stats?: Record<string, unknown>;
  created_by?: string | null;
  created_at: string;
  updated_at?: string;

  // Joined
  period?: PayrollPeriod;
  rows?: PayrollRow[];
}

export interface PaycheckItem {
  id: string;
  paycheck_id: string;
  category: PaycheckItemCategory;
  direction: 'earning' | 'deduction';
  code: string;
  label: string;
  amount: number;
  order_index: number;
  created_at?: string;
}

export interface Paycheck {
  id: string;
  employee_id: string;
  institution_id: string;
  period_id: string;
  import_id?: string | null;
  paycheck_no: string;
  gross: number;
  deductions: number;
  net: number;
  status: PaycheckStatus;
  reissue_of_id?: string | null;
  cancel_reason?: string | null;
  cancelled_by?: string | null;
  cancelled_at?: string | null;
  published_by?: string | null;
  published_at: string;
  locked_at?: string | null;
  verification_hash?: string | null;
  created_at: string;
  updated_at?: string;

  // Joined
  employee?: {
    id: string;
    full_name: string;
    employee_code: string;
    bank_name?: string | null;
    bank_account_no?: string | null;
    ptkp_status?: string | null;
    nik?: string;
  };
  period?: PayrollPeriod;
  institution?: {
    id: string;
    name: string;
    slug: string;
  };
  items?: PaycheckItem[];
}
