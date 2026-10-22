import type { EmployeeDocument } from './document';

export type ContractType = 'pkwt' | 'pkwtt' | 'magang' | 'probation' | 'part_time' | 'honor';

export type ContractStatus = 'draft' | 'active' | 'expiring_soon' | 'expired' | 'renewed' | 'terminated';

export type ContractExpiryUrgency = 'safe' | 'warning_3mo' | 'warning_2mo' | 'urgent_1mo' | 'expired';

export interface EmploymentContract {
  id: string;
  employee_id: string;
  institution_id: string;
  contract_no: string;
  contract_type: ContractType;
  start_date: string;
  end_date?: string | null;
  effective_date: string;
  status: ContractStatus;
  file_id?: string | null;
  approver_id?: string | null;
  approved_at?: string | null;
  salary_rate?: number | null;
  notes?: string | null;
  reminder_sent_3mo: boolean;
  reminder_sent_2mo: boolean;
  reminder_sent_1mo: boolean;
  created_by?: string | null;
  created_at: string;
  updated_at: string;

  // Joined / computed fields
  employee?: {
    id: string;
    full_name: string;
    employee_code: string;
  };
  document?: EmployeeDocument;
  approver?: {
    id: string;
    full_name: string;
  };
  expiry_urgency?: ContractExpiryUrgency;
  days_remaining?: number | null;
}

export interface ContractFormPayload {
  employee_id: string;
  institution_id: string;
  contract_no: string;
  contract_type: ContractType;
  start_date: string;
  end_date?: string | null;
  effective_date: string;
  salary_rate?: number;
  notes?: string;
  file_id?: string;
  status?: ContractStatus;
}
