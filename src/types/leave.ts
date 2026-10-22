export type LeaveTypeCode =
  | 'cuti_tahunan'
  | 'izin_sakit'
  | 'izin_keperluan_mendesak'
  | 'cuti_melahirkan'
  | 'cuti_ibadah_umrah_haji'
  | 'cuti_khusus_asrama';

export type LeaveRequestStatus =
  | 'submitted'
  | 'in_review'
  | 'approved'
  | 'rejected'
  | 'cancelled';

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
  created_at: string;
  updated_at: string;

  // Joined
  employee?: {
    id: string;
    full_name: string;
    employee_code: string;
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
}
