import { supabase } from '../../lib/supabase';
import type {
  LeaveType,
  LeaveBalance,
  LeaveRequest,
  LeaveRequestStatus,
  ApprovalInstance,
  ApproverDelegation,
  InAppNotification,
  CreateLeaveRequestPayload,
  ApprovalActionPayload,
} from '../../types/leave';
import {
  calculateLeaveDuration,
  checkLeaveOverlap,
  validateRetroactiveLeave,
  validateLeaveBalance,
  resolveApprovalChain,
} from '../../utils/leaveWorkflowEngine';

interface RawLeaveRow {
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
  employees?: {
    id: string;
    full_name: string;
    employee_code: string;
  } | null;
  leave_types?: LeaveType | null;
  approval_instances?: ApprovalInstance[] | null;
}

export const leaveService = {
  /**
   * Get all active leave types
   */
  async getLeaveTypes(): Promise<LeaveType[]> {
    const { data, error } = await supabase
      .from('leave_types')
      .select('*')
      .eq('active', true)
      .order('name');

    if (error) throw error;
    return (data as LeaveType[]) || [];
  },

  /**
   * Get leave balances for an employee in a given year
   */
  async getLeaveBalances(
    employeeId: string,
    year = new Date().getFullYear()
  ): Promise<LeaveBalance[]> {
    const { data, error } = await supabase
      .from('leave_balances')
      .select(`
        *,
        leave_types (*)
      `)
      .eq('employee_id', employeeId)
      .eq('year', year);

    if (error) throw error;

    const rows = (data as unknown as Array<LeaveBalance & { leave_types?: LeaveType }>) || [];
    return rows.map((r) => ({
      ...r,
      leave_type: r.leave_types,
      remaining: r.entitlement - r.used,
    }));
  },

  /**
   * Get leave requests with joined employee, leave type, and approval instance
   */
  async getLeaveRequests(filter: {
    employeeId?: string;
    institutionId?: string;
    status?: LeaveRequestStatus;
  } = {}): Promise<LeaveRequest[]> {
    let query = supabase
      .from('leave_requests')
      .select(`
        *,
        employees (
          id,
          full_name,
          employee_code
        ),
        leave_types (*),
        approval_instances (
          id,
          current_step,
          total_steps,
          status,
          approval_instance_steps (
            id,
            step_number,
            step_label,
            approver_role,
            assigned_profile_id,
            effective_approver_id,
            status,
            action_date,
            notes,
            assigned_profile:assigned_profile_id (id, full_name),
            effective_approver:effective_approver_id (id, full_name)
          )
        )
      `)
      .order('created_at', { ascending: false });

    if (filter.employeeId) {
      query = query.eq('employee_id', filter.employeeId);
    }
    if (filter.institutionId) {
      query = query.eq('institution_id', filter.institutionId);
    }
    if (filter.status) {
      query = query.eq('status', filter.status);
    }

    const { data, error } = await query;
    if (error) throw error;

    const rows = (data as unknown as RawLeaveRow[]) || [];
    return rows.map((row) => ({
      ...row,
      employee: row.employees || undefined,
      leave_type: row.leave_types || undefined,
      approval_instance: row.approval_instances?.[0] || undefined,
    }));
  },

  /**
   * Get single leave request with full steps
   */
  async getLeaveRequestById(id: string): Promise<LeaveRequest> {
    const { data, error } = await supabase
      .from('leave_requests')
      .select(`
        *,
        employees (
          id,
          full_name,
          employee_code
        ),
        leave_types (*),
        approval_instances (
          id,
          current_step,
          total_steps,
          status,
          approval_instance_steps (
            id,
            step_number,
            step_label,
            approver_role,
            assigned_profile_id,
            effective_approver_id,
            status,
            action_date,
            notes,
            assigned_profile:assigned_profile_id (id, full_name),
            effective_approver:effective_approver_id (id, full_name)
          )
        )
      `)
      .eq('id', id)
      .single();

    if (error) throw error;
    const row = data as unknown as RawLeaveRow;
    return {
      ...row,
      employee: row.employees || undefined,
      leave_type: row.leave_types || undefined,
      approval_instance: row.approval_instances?.[0] || undefined,
    };
  },

  /**
   * Submit a new leave request with validation and dynamic approval chain
   */
  async createLeaveRequest(
    payload: CreateLeaveRequestPayload,
    actorProfileId?: string
  ): Promise<LeaveRequest> {
    // 1. Calculate duration
    const duration = calculateLeaveDuration(payload.start_date, payload.end_date);
    if (duration <= 0) {
      throw new Error('Tanggal berakhir cuti tidak boleh lebih awal dari tanggal mulai.');
    }

    // 2. Fetch leave type configuration
    const { data: typeData, error: typeErr } = await supabase
      .from('leave_types')
      .select('*')
      .eq('id', payload.leave_type_id)
      .single();

    if (typeErr || !typeData) {
      throw new Error('Tipe cuti tidak valid.');
    }
    const leaveType = typeData as LeaveType;

    // 3. Validate retroactive request
    const retroVal = validateRetroactiveLeave(
      payload.start_date,
      leaveType.allows_retroactive,
      leaveType.max_retroactive_days
    );
    if (!retroVal.valid) {
      throw new Error(retroVal.error || 'Pengajuan tanggal lampau tidak valid.');
    }

    // 4. Validate attachment requirement
    if (leaveType.requires_attachment && !payload.attachment_id && !payload.attachment_url) {
      throw new Error(`Jenis cuti ${leaveType.name} mewajibkan lampiran bukti dokumen (surat dokter / keterangan).`);
    }

    // 5. Check overlapping leave requests
    const { data: existingLeaves } = await supabase
      .from('leave_requests')
      .select('id, start_date, end_date, status')
      .eq('employee_id', payload.employee_id);

    if (existingLeaves && existingLeaves.length > 0) {
      const hasOverlap = checkLeaveOverlap(
        payload.start_date,
        payload.end_date,
        existingLeaves
      );
      if (hasOverlap) {
        throw new Error('Anda telah memiliki pengajuan cuti lain pada rentang tanggal yang beririsan.');
      }
    }

    // 6. Check leave balance (for annual/quota types)
    const currentYear = new Date(payload.start_date).getFullYear();
    const { data: balanceData } = await supabase
      .from('leave_balances')
      .select('*')
      .eq('employee_id', payload.employee_id)
      .eq('leave_type_id', payload.leave_type_id)
      .eq('year', currentYear)
      .maybeSingle();

    if (balanceData) {
      const balanceCheck = validateLeaveBalance(
        {
          entitlement: balanceData.entitlement,
          used: balanceData.used,
          pending: balanceData.pending,
        },
        duration
      );
      if (!balanceCheck.valid) {
        throw new Error(balanceCheck.error || 'Saldo cuti tidak mencukupi.');
      }
    }

    // 7. Insert leave request record
    const { data: insertedRequest, error: reqErr } = await supabase
      .from('leave_requests')
      .insert([
        {
          employee_id: payload.employee_id,
          institution_id: payload.institution_id,
          leave_type_id: payload.leave_type_id,
          start_date: payload.start_date,
          end_date: payload.end_date,
          duration_days: duration,
          reason: payload.reason.trim(),
          attachment_id: payload.attachment_id || null,
          attachment_url: payload.attachment_url || null,
          is_retroactive: retroVal.isRetroactive,
          status: 'submitted',
        },
      ])
      .select()
      .single();

    if (reqErr) throw reqErr;
    const leaveRequest = insertedRequest as LeaveRequest;

    // 8. Resolve approval chain
    const stepsDef = resolveApprovalChain({
      durationDays: duration,
      leaveTypeCode: leaveType.code,
      requiresAttachment: leaveType.requires_attachment,
      hasAttachment: !!payload.attachment_id || !!payload.attachment_url,
    });

    // 9. Create approval instance & steps
    const { data: instanceData, error: instErr } = await supabase
      .from('approval_instances')
      .insert([
        {
          entity_type: 'leave_request',
          entity_id: leaveRequest.id,
          current_step: 1,
          total_steps: stepsDef.length,
          status: 'pending',
        },
      ])
      .select()
      .single();

    if (instErr) throw instErr;

    const stepsToInsert = stepsDef.map((s) => ({
      instance_id: instanceData.id,
      step_number: s.step_number,
      step_label: s.step_label,
      approver_role: s.approver_role,
      status: 'pending',
    }));

    await supabase.from('approval_instance_steps').insert(stepsToInsert);

    // 10. Increment pending quota in leave balance
    if (balanceData) {
      await supabase
        .from('leave_balances')
        .update({
          pending: balanceData.pending + duration,
          updated_at: new Date().toISOString(),
        })
        .eq('id', balanceData.id);
    }

    // 11. Create in-app notification for approver
    if (actorProfileId) {
      await supabase.from('notifications').insert([
        {
          recipient_id: actorProfileId, // self-confirmation
          institution_id: payload.institution_id,
          type: 'leave.submitted',
          title: 'Pengajuan Cuti Terkirim',
          body: `Pengajuan ${leaveType.name} selama ${duration} hari berhasil dikirim ke antrean persetujuan.`,
          entity_ref: { request_id: leaveRequest.id },
        },
      ]);
    }

    return leaveRequest;
  },

  /**
   * Process approval step (Approve or Reject with mandatory reason)
   */
  async processApprovalStep(payload: ApprovalActionPayload): Promise<LeaveRequest> {
    const request = await this.getLeaveRequestById(payload.request_id);
    if (!request.approval_instance) {
      throw new Error('Alur persetujuan tidak ditemukan untuk pengajuan ini.');
    }

    const instance = request.approval_instance;
    const currentStepNum = instance.current_step;
    const currentStep = instance.steps?.find((s) => s.step_number === currentStepNum);

    if (!currentStep || currentStep.status !== 'pending') {
      throw new Error('Tahap persetujuan saat ini tidak aktif atau sudah diproses.');
    }

    // 1. REJECT FLOW
    if (payload.action === 'reject') {
      if (!payload.notes || payload.notes.trim() === '') {
        throw new Error('Alasan penolakan pengajuan cuti wajib diisi.');
      }

      // Update step status
      await supabase
        .from('approval_instance_steps')
        .update({
          status: 'rejected',
          action_date: new Date().toISOString(),
          notes: payload.notes.trim(),
          effective_approver_id: payload.actor_profile_id,
        })
        .eq('id', currentStep.id);

      // Update instance status
      await supabase
        .from('approval_instances')
        .update({
          status: 'rejected',
          updated_at: new Date().toISOString(),
        })
        .eq('id', instance.id);

      // Update request status
      const { data: updatedReq, error: reqErr } = await supabase
        .from('leave_requests')
        .update({
          status: 'rejected',
          updated_at: new Date().toISOString(),
        })
        .eq('id', request.id)
        .select()
        .single();

      if (reqErr) throw reqErr;

      // Release pending balance
      const currentYear = new Date(request.start_date).getFullYear();
      const { data: bal } = await supabase
        .from('leave_balances')
        .select('*')
        .eq('employee_id', request.employee_id)
        .eq('leave_type_id', request.leave_type_id)
        .eq('year', currentYear)
        .maybeSingle();

      if (bal) {
        await supabase
          .from('leave_balances')
          .update({
            pending: Math.max(0, bal.pending - request.duration_days),
            updated_at: new Date().toISOString(),
          })
          .eq('id', bal.id);
      }

      return updatedReq as LeaveRequest;
    }

    // 2. APPROVE FLOW
    // Mark current step as approved
    await supabase
      .from('approval_instance_steps')
      .update({
        status: 'approved',
        action_date: new Date().toISOString(),
        notes: payload.notes?.trim() || null,
        effective_approver_id: payload.actor_profile_id,
      })
      .eq('id', currentStep.id);

    const isFinalStep = currentStepNum >= instance.total_steps;

    if (isFinalStep) {
      // Final approval
      await supabase
        .from('approval_instances')
        .update({
          status: 'approved',
          updated_at: new Date().toISOString(),
        })
        .eq('id', instance.id);

      const { data: updatedReq, error: reqErr } = await supabase
        .from('leave_requests')
        .update({
          status: 'approved',
          updated_at: new Date().toISOString(),
        })
        .eq('id', request.id)
        .select()
        .single();

      if (reqErr) throw reqErr;

      // Transfer from pending to used
      const currentYear = new Date(request.start_date).getFullYear();
      const { data: bal } = await supabase
        .from('leave_balances')
        .select('*')
        .eq('employee_id', request.employee_id)
        .eq('leave_type_id', request.leave_type_id)
        .eq('year', currentYear)
        .maybeSingle();

      if (bal) {
        await supabase
          .from('leave_balances')
          .update({
            pending: Math.max(0, bal.pending - request.duration_days),
            used: bal.used + request.duration_days,
            updated_at: new Date().toISOString(),
          })
          .eq('id', bal.id);
      }

      return updatedReq as LeaveRequest;
    } else {
      // Advance to next step
      await supabase
        .from('approval_instances')
        .update({
          current_step: currentStepNum + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', instance.id);

      const { data: updatedReq } = await supabase
        .from('leave_requests')
        .update({
          status: 'in_review',
          updated_at: new Date().toISOString(),
        })
        .eq('id', request.id)
        .select()
        .single();

      return updatedReq as LeaveRequest;
    }
  },

  /**
   * Cancel leave request before it is finalized
   */
  async cancelLeaveRequest(
    requestId: string,
    reason?: string
  ): Promise<LeaveRequest> {
    const request = await this.getLeaveRequestById(requestId);
    if (!['submitted', 'in_review'].includes(request.status)) {
      throw new Error('Hanya pengajuan cuti yang masih dalam proses yang dapat dibatalkan.');
    }

    const { data, error } = await supabase
      .from('leave_requests')
      .update({
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancelled_reason: reason?.trim() || 'Dibatalkan oleh pemohon',
        updated_at: new Date().toISOString(),
      })
      .eq('id', requestId)
      .select()
      .single();

    if (error) throw error;

    // Release pending balance
    const currentYear = new Date(request.start_date).getFullYear();
    const { data: bal } = await supabase
      .from('leave_balances')
      .select('*')
      .eq('employee_id', request.employee_id)
      .eq('leave_type_id', request.leave_type_id)
      .eq('year', currentYear)
      .maybeSingle();

    if (bal) {
      await supabase
        .from('leave_balances')
        .update({
          pending: Math.max(0, bal.pending - request.duration_days),
          updated_at: new Date().toISOString(),
        })
        .eq('id', bal.id);
    }

    return data as LeaveRequest;
  },

  /**
   * Get approver delegations
   */
  async getDelegations(filter: {
    institutionId?: string;
    profileId?: string;
  } = {}): Promise<ApproverDelegation[]> {
    let query = supabase
      .from('approver_delegations')
      .select(`
        *,
        delegator:delegator_id (id, full_name),
        delegate:delegate_id (id, full_name)
      `)
      .order('created_at', { ascending: false });

    if (filter.institutionId) {
      query = query.eq('institution_id', filter.institutionId);
    }
    if (filter.profileId) {
      query = query.or(`delegator_id.eq.${filter.profileId},delegate_id.eq.${filter.profileId}`);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data as ApproverDelegation[]) || [];
  },

  /**
   * Create an approver delegation
   */
  async createDelegation(payload: {
    delegator_id: string;
    delegate_id: string;
    institution_id: string;
    start_date: string;
    end_date: string;
    reason: string;
  }): Promise<ApproverDelegation> {
    if (payload.start_date > payload.end_date) {
      throw new Error('Tanggal berakhir delegasi tidak boleh lebih awal dari tanggal mulai.');
    }
    if (payload.delegator_id === payload.delegate_id) {
      throw new Error('Penerima delegasi harus orang yang berbeda.');
    }

    const { data, error } = await supabase
      .from('approver_delegations')
      .insert([payload])
      .select()
      .single();

    if (error) throw error;
    return data as ApproverDelegation;
  },

  /**
   * Get in-app notifications
   */
  async getNotifications(profileId: string): Promise<InAppNotification[]> {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', profileId)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) throw error;
    return (data as InAppNotification[]) || [];
  },

  /**
   * Mark notification as read
   */
  async markNotificationRead(id: string): Promise<void> {
    await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id);
  },
};
