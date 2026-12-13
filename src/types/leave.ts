export type LeaveTypeCode =
  | 'cuti_tahunan'
  | 'izin_sakit'
  | 'cuti_sakit_jangka_pendek'
  | 'cuti_sakit_berkepanjangan'
  | 'izin_keperluan_mendesak'
  | 'cuti_melahirkan'
  | 'cuti_ibadah_umrah_haji'
  | 'cuti_khusus_asrama'
  | 'cuti_menikah'
  | 'cuti_menikahkan_anak'
  | 'cuti_haji'
  | 'cuti_umrah'
  | 'cuti_istri_melahirkan'
  | 'cuti_saudara_meninggal'
  | 'cuti_khitanan_anak';

export type LeaveRequestStatus =
  | 'submitted'
  | 'in_review'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'returned';

export type ApprovalStepStatus = 'pending' | 'approved' | 'rejected' | 'skipped';

export interface LeaveType {
  id: string;
  code: LeaveTypeCode | string;
  name: string;
  description?: string | null;
  default_quota: number;
  requires_attachment: boolean;
  min_notice_days: number;
  allows_retroactive: boolean;
  max_retroactive_days: number;
  is_paid: boolean;
  active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface LeaveBalance {
  id: string;
  employee_id: string;
  leave_type_id: string;
  year: number;
  entitlement: number;
  used: number;
  pending: number;
  remaining: number;
  created_at?: string;
  updated_at?: string;

  // Joined
  leave_type?: LeaveType;
}

export interface ApprovalInstanceStep {
  id: string;
  instance_id: string;
  step_number: number;
  step_label: string;
  approver_role: string;
  target_unit_id?: string;
  target_unit_name?: string;
  target_division_id?: string;
  target_division_name?: string;
  approver_name?: string;
  approver_employee_id?: string;
  assigned_profile_id?: string | null;
  effective_approver_id?: string | null;
  status: ApprovalStepStatus;
  action_date?: string | null;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;

  // Joined
  assigned_profile?: {
    id: string;
    full_name: string;
  };
  effective_approver?: {
    id: string;
    full_name: string;
  };
}

export interface ApprovalInstance {
  id: string;
  entity_type: string;
  entity_id: string;
  current_step: number;
  total_steps: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  created_at?: string;
  updated_at?: string;

  // Joined
  steps?: ApprovalInstanceStep[];
}

export interface LeaveRequest {
  id: string;
  employee_id: string;
  institution_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  duration_days: number;
  reason: string;
  status: LeaveRequestStatus;
  attachment_id?: string | null;
  attachment_url?: string | null;
  is_retroactive: boolean;
  cancelled_at?: string | null;
  cancelled_reason?: string | null;
  returned_at?: string | null;
  returned_reason?: string | null;
  returned_days?: number | null;
  returned_by?: string | null;
  returned_by_name?: string | null;
  created_at: string;
  updated_at: string;

  // Joined
  employee?: {
    id: string;
    full_name: string;
    employee_code: string;
    unit_name?: string;
    division_name?: string;
  };
  leave_type?: LeaveType;
  approval_instance?: ApprovalInstance;
}

export interface ApproverDelegation {
  id: string;
  delegator_id: string;
  delegate_id: string;
  institution_id: string;
  start_date: string;
  end_date: string;
  reason: string;
  active: boolean;
  created_at?: string;
  updated_at?: string;

  // Joined
  delegator?: {
    id: string;
    full_name: string;
  };
  delegate?: {
    id: string;
    full_name: string;
  };
}

export interface InAppNotification {
  id: string;
  recipient_id: string;
  institution_id: string;
  type: string;
  title: string;
  body: string;
  entity_ref: Record<string, unknown>;
  read_at?: string | null;
  created_at: string;
}

export interface CreateLeaveRequestPayload {
  employee_id: string;
  institution_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  reason: string;
  attachment_id?: string;
  attachment_url?: string;
}

export interface ApprovalActionPayload {
  request_id: string;
  action: 'approve' | 'reject';
  actor_profile_id: string;
  notes?: string;
  actor_role?: string;
  actor_roles?: string[];
}

export interface UnitLeaveQuota {
  id: string;
  divisionId: string;
  divisionName: string;
  unitId: string;
  unitName: string;
  unitCode: string;
  annualLeaveQuota: number; // Hak cuti tahunan (mencakup cuti sakit & cuti mendadak)
  description?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AnnualLeavePeriodConfig {
  startDay: number;   // 1 - 31
  startMonth: number; // 1 - 12
  endDay: number;     // 1 - 31
  endMonth: number;   // 1 - 12
  updatedAt?: string;
  updatedBy?: string;
}

export interface LeaveQuotaReturnItem {
  request_id: string;
  returned_days: number;
  mode: 'full' | 'half';
  reason?: string;
  request_snapshot?: LeaveRequest;
}

export interface EmployeeLeaveOverride {
  id: string;
  employee_id: string;
  employee_name?: string;
  employee_code?: string;
  institution_id?: string | null;
  unit_name?: string | null;
  division_name?: string | null;
  year: number;
  annual_leave_quota: number; // Jatah cuti tahunan hasil override (hari)
  used_leave_adjustment?: number; // Penyesuaian cuti terpakai (opsional)
  standard_unit_quota?: number; // Kuota standar unit sebelum override (hari)
  returned_request_ids?: string[]; // Daftar ID pengajuan cuti yang jatahnya telah dikembalikan HR
  reason: string; // Alasan override (wajib)
  created_at?: string;
  updated_at?: string;
  updated_by?: string; // Nama Admin HR / Super Admin
  updated_by_profile_id?: string;
}

export interface SetEmployeeLeaveOverridePayload {
  employee_id: string;
  employee_name?: string;
  employee_code?: string;
  institution_id?: string | null;
  unit_name?: string | null;
  division_name?: string | null;
  year?: number;
  annual_leave_quota: number;
  used_leave_adjustment?: number;
  returned_request_ids?: string[];
  returned_requests?: LeaveQuotaReturnItem[];
  reason: string;
  updated_by?: string;
  updated_by_profile_id?: string;
}
