export interface ApprovalStepDef {
  step_number: number;
  step_label: string;
  approver_role: string;
}

export interface WorkflowRuleInput {
  applicantPositionCode?: string;
  applicantRoleCode?: string;
  applicantIsUnitHead?: boolean;
  applicantIsDivisionHead?: boolean;
  applicantIsBranchHead?: boolean;
  durationDays: number;
  leaveTypeCode: string;
  requiresAttachment?: boolean;
  hasAttachment?: boolean;
}

/**
 * Calculates number of calendar days inclusive between start and end date
 */
export function calculateLeaveDuration(startDate: string, endDate: string): number {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
    return 0;
  }
  const diffTime = end.getTime() - start.getTime();
  return Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
}

/**
 * Checks if a requested date range overlaps with any active existing leave requests
 */
export function checkLeaveOverlap(
  newStart: string,
  newEnd: string,
  existingLeaves: Array<{ start_date: string; end_date: string; status: string; id?: string }>,
  excludeRequestId?: string
): boolean {
  const nStart = new Date(newStart).getTime();
  const nEnd = new Date(newEnd).getTime();

  return existingLeaves.some((existing) => {
    if (excludeRequestId && existing.id === excludeRequestId) return false;
    // Only check active requests (submitted, in_review, approved)
    if (!['submitted', 'in_review', 'approved'].includes(existing.status)) {
      return false;
    }
    const eStart = new Date(existing.start_date).getTime();
    const eEnd = new Date(existing.end_date).getTime();

    // Overlap condition: start <= other.end AND end >= other.start
    return nStart <= eEnd && nEnd >= eStart;
  });
}

/**
 * Validates retroactive / past-dated leave request rules
 */
export function validateRetroactiveLeave(
  startDate: string,
  allowsRetroactive: boolean,
  maxRetroactiveDays: number,
  referenceDate: Date = new Date()
): { valid: boolean; error?: string; isRetroactive: boolean } {
  // Midnight reference
  const todayStr = referenceDate.toISOString().split('T')[0];
  const refTime = new Date(todayStr).getTime();
  const startTime = new Date(startDate).getTime();

  if (isNaN(startTime)) {
    return { valid: false, error: 'Format tanggal mulai tidak valid.', isRetroactive: false };
  }

  // Future or today
  if (startTime >= refTime) {
    return { valid: true, isRetroactive: false };
  }

  // Past date (retroactive)
  if (!allowsRetroactive) {
    return {
      valid: false,
      error: 'Pengajuan tanggal lampau tidak diperkenankan untuk jenis cuti ini.',
      isRetroactive: true,
    };
  }

  const daysInPast = Math.floor((refTime - startTime) / (1000 * 60 * 60 * 24));
  if (daysInPast > maxRetroactiveDays) {
    return {
      valid: false,
      error: `Pengajuan tanggal lampau melebihi batas maksimal ${maxRetroactiveDays} hari kerja (Anda mengajukan ${daysInPast} hari yang lalu).`,
      isRetroactive: true,
    };
  }

  return { valid: true, isRetroactive: true };
}

/**
 * Validates if leave balance is sufficient for the requested duration
 */
export function validateLeaveBalance(
  balance: { entitlement: number; used: number; pending: number },
  requestedDays: number
): { valid: boolean; error?: string; remainingAvailable: number } {
  const available = balance.entitlement - balance.used - balance.pending;
  if (requestedDays > available) {
    return {
      valid: false,
      error: `Saldo cuti tidak mencukupi. Kuota tersedia: ${available} hari, jumlah diajukan: ${requestedDays} hari.`,
      remainingAvailable: available,
    };
  }
  return { valid: true, remainingAvailable: available };
}

/**
 * Resolves dynamic approval chain based on organizational hierarchy,
 * leave duration, leave type, and special governance conditions (e.g. Pembina Yayasan).
 */
export function resolveApprovalChain(input: WorkflowRuleInput): ApprovalStepDef[] {
  // 1. Special Case: Branch Head / Mudir Cabang -> Directly to Pembina Yayasan
  if (input.applicantIsBranchHead) {
    return [
      {
        step_number: 1,
        step_label: 'Persetujuan Pembina Yayasan',
        approver_role: 'pembina_yayasan',
      },
    ];
  }

  // 2. Special Case: Division Head -> Branch Head -> Admin HR
  if (input.applicantIsDivisionHead) {
    const steps: ApprovalStepDef[] = [
      {
        step_number: 1,
        step_label: 'Persetujuan Pimpinan Pesantren (Mudir)',
        approver_role: 'pimpinan_pesantren',
      },
      {
        step_number: 2,
        step_label: 'Verifikasi & Catatan Admin HR',
        approver_role: 'admin_hr',
      },
    ];
    // If duration > 14 days or Pilgrimage/Long Leave, escalate to Pembina Yayasan
    const isLongOrPilgrimage =
      input.durationDays > 14 ||
      ['cuti_ibadah_umrah_haji', 'cuti_haji', 'cuti_umrah', 'cuti_sakit_berkepanjangan', 'cuti_melahirkan'].includes(
        input.leaveTypeCode
      );
    if (isLongOrPilgrimage) {
      steps.push({
        step_number: 3,
        step_label: 'Konfirmasi Pembina Yayasan',
        approver_role: 'pembina_yayasan',
      });
    }
    return steps;
  }

  // 3. Special Case: Unit Head -> Division Head -> Admin HR
  if (input.applicantIsUnitHead) {
    const steps: ApprovalStepDef[] = [
      {
        step_number: 1,
        step_label: 'Persetujuan Kepala Divisi',
        approver_role: 'kepala_divisi',
      },
      {
        step_number: 2,
        step_label: 'Verifikasi & Catatan Admin HR',
        approver_role: 'admin_hr',
      },
    ];
    const isLongOrPilgrimage =
      input.durationDays > 14 ||
      ['cuti_ibadah_umrah_haji', 'cuti_haji', 'cuti_umrah', 'cuti_sakit_berkepanjangan', 'cuti_melahirkan'].includes(
        input.leaveTypeCode
      );
    if (isLongOrPilgrimage) {
      steps.push({
        step_number: 3,
        step_label: 'Konfirmasi Pembina Yayasan',
        approver_role: 'pembina_yayasan',
      });
    }
    return steps;
  }

  // 4. Standard Employee Flow:
  // Step 1: Kepala Unit (Immediate manager)
  const steps: ApprovalStepDef[] = [
    {
      step_number: 1,
      step_label: 'Persetujuan Awal Kepala Unit',
      approver_role: 'kepala_unit',
    },
  ];

  // If duration > 3 days, require intermediate Division Head approval
  if (input.durationDays > 3) {
    steps.push({
      step_number: steps.length + 1,
      step_label: 'Persetujuan Lanjutan Kepala Divisi (> 3 Hari)',
      approver_role: 'kepala_divisi',
    });
  }

  // Step final standard: Admin HR
  steps.push({
    step_number: steps.length + 1,
    step_label: 'Verifikasi & Validasi Kuota Admin HR',
    approver_role: 'admin_hr',
  });

  // Long leave (> 14 days) or Umrah/Haji/Extended -> Escalation to Pembina Yayasan
  const isLongOrPilgrimage =
    input.durationDays > 14 ||
    ['cuti_ibadah_umrah_haji', 'cuti_haji', 'cuti_umrah', 'cuti_sakit_berkepanjangan', 'cuti_melahirkan'].includes(
      input.leaveTypeCode
    );
  if (isLongOrPilgrimage) {
    steps.push({
      step_number: steps.length + 1,
      step_label: 'Konfirmasi Pembina Yayasan (Cuti Panjang)',
      approver_role: 'pembina_yayasan',
    });
  }

  return steps;
}

/**
 * Resolves whether an assigned approver has an active delegation on the target date
 */
export function resolveEffectiveApprover(
  assignedProfileId: string,
  delegations: Array<{
    delegator_id: string;
    delegate_id: string;
    start_date: string;
    end_date: string;
    active: boolean;
  }>,
  targetDate: string = new Date().toISOString().split('T')[0]
): { effectiveApproverId: string; isDelegated: boolean; originalApproverId: string } {
  const tDate = new Date(targetDate).getTime();

  const activeDelegation = delegations.find((d) => {
    if (!d.active || d.delegator_id !== assignedProfileId) return false;
    const sDate = new Date(d.start_date).getTime();
    const eDate = new Date(d.end_date).getTime();
    return tDate >= sDate && tDate <= eDate;
  });

  if (activeDelegation) {
    return {
      effectiveApproverId: activeDelegation.delegate_id,
      isDelegated: true,
      originalApproverId: assignedProfileId,
    };
  }

  return {
    effectiveApproverId: assignedProfileId,
    isDelegated: false,
    originalApproverId: assignedProfileId,
  };
}
