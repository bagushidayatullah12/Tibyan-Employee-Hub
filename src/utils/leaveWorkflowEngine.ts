export interface ApprovalStepDef {
  step_number: number;
  step_label: string;
  approver_role: string;
  target_unit_id?: string;
  target_unit_name?: string;
  target_division_id?: string;
  target_division_name?: string;
  approver_name?: string;
  approver_employee_id?: string;
}

export interface WorkflowRuleInput {
  applicantPositionCode?: string;
  applicantRoleCode?: string;
  applicantRoles?: string[];
  applicantIsUnitHead?: boolean;
  applicantIsDivisionHead?: boolean;
  applicantIsBranchHead?: boolean;
  applicantIsAdminHR?: boolean;
  unitId?: string;
  unitName?: string;
  unitHeadName?: string;
  unitHeadEmployeeId?: string;
  divisionId?: string;
  divisionName?: string;
  divisionHeadName?: string;
  divisionHeadEmployeeId?: string;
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

function resolveApplicantTierFlags(
  input: Pick<
    WorkflowRuleInput,
    | 'applicantRoleCode'
    | 'applicantRoles'
    | 'applicantPositionCode'
    | 'applicantIsUnitHead'
    | 'applicantIsDivisionHead'
    | 'applicantIsBranchHead'
    | 'applicantIsAdminHR'
  >
) {
  const roleSet = new Set<string>(
    [...(input.applicantRoles || []), input.applicantRoleCode || '']
      .map((r) => r.trim().toLowerCase())
      .filter(Boolean)
  );
  const posLower = (input.applicantPositionCode || '').trim().toLowerCase();

  const isAdminHR =
    Boolean(input.applicantIsAdminHR) ||
    roleSet.has('admin_hr') ||
    posLower.includes('admin hr') ||
    posLower.includes('kepegawaian') ||
    posLower.includes('sdm');

  const isDivisionHead =
    Boolean(input.applicantIsDivisionHead) ||
    roleSet.has('kepala_divisi') ||
    posLower.includes('kepala divisi') ||
    posLower.includes('kepala bagian');

  const isUnitHead =
    Boolean(input.applicantIsUnitHead) ||
    roleSet.has('kepala_unit') ||
    posLower.includes('kepala unit');

  const isBranchHead =
    Boolean(input.applicantIsBranchHead) ||
    roleSet.has('pimpinan_pesantren') ||
    roleSet.has('kepala_cabang') ||
    posLower.includes('pimpinan') ||
    posLower.includes('mudir') ||
    posLower.includes('kepala cabang');

  return { isAdminHR, isDivisionHead, isUnitHead, isBranchHead };
}

/**
 * Returns lower managerial approval roles automatically skipped/auto-passed because
 * the applicant account already holds Kepala Unit and/or Kepala Divisi roles.
 */
export function getBypassedSelfRolesForApplicant(
  input: Pick<
    WorkflowRuleInput,
    | 'applicantRoleCode'
    | 'applicantRoles'
    | 'applicantPositionCode'
    | 'applicantIsUnitHead'
    | 'applicantIsDivisionHead'
    | 'applicantIsBranchHead'
    | 'applicantIsAdminHR'
  >
): Array<'kepala_unit' | 'kepala_divisi'> {
  const { isDivisionHead, isUnitHead, isBranchHead } = resolveApplicantTierFlags(input);
  if (isBranchHead) {
    return ['kepala_unit', 'kepala_divisi'];
  }
  if (isDivisionHead) {
    return ['kepala_unit', 'kepala_divisi'];
  }
  if (isUnitHead) {
    return ['kepala_unit'];
  }
  return [];
}

/**
 * Resolves strict tiered approval chain based on applicant hierarchy:
 * 1. Staff -> Kepala Unit -> Kepala Divisi -> Pimpinan Pesantren -> Admin HR
 * 2. Kepala Unit (or Pegawai merangkap Kepala Unit) -> Kepala Divisi -> Pimpinan Pesantren -> Admin HR
 * 3. Kepala Divisi (or Pegawai merangkap Kepala Divisi / Kaunit+Kadiv) -> Pimpinan Pesantren -> Admin HR
 * 4. Admin HR:
 *    - If also Kepala Unit (not Kepala Divisi) -> Kepala Divisi -> Pimpinan Pesantren -> Admin HR
 *    - Otherwise -> Pimpinan Pesantren -> Admin HR
 * (Branch Head / Pimpinan Pesantren -> Pembina Yayasan -> Admin HR)
 */
export function resolveApprovalChain(input: WorkflowRuleInput): ApprovalStepDef[] {
  const { isAdminHR, isDivisionHead, isUnitHead, isBranchHead } = resolveApplicantTierFlags(input);

  const buildUnitStep = (stepNumber: number): ApprovalStepDef => ({
    step_number: stepNumber,
    step_label: 'Persetujuan Kepala Unit',
    approver_role: 'kepala_unit',
    ...(input.unitId ? { target_unit_id: input.unitId } : {}),
    ...(input.unitName ? { target_unit_name: input.unitName } : {}),
    ...(input.divisionId ? { target_division_id: input.divisionId } : {}),
    ...(input.divisionName ? { target_division_name: input.divisionName } : {}),
    ...(input.unitHeadName ? { approver_name: input.unitHeadName } : {}),
    ...(input.unitHeadEmployeeId ? { approver_employee_id: input.unitHeadEmployeeId } : {}),
  });

  const buildDivisionStep = (stepNumber: number): ApprovalStepDef => ({
    step_number: stepNumber,
    step_label: 'Persetujuan Kepala Divisi',
    approver_role: 'kepala_divisi',
    ...(input.divisionId ? { target_division_id: input.divisionId } : {}),
    ...(input.divisionName ? { target_division_name: input.divisionName } : {}),
    ...(input.divisionHeadName ? { approver_name: input.divisionHeadName } : {}),
    ...(input.divisionHeadEmployeeId ? { approver_employee_id: input.divisionHeadEmployeeId } : {}),
  });

  // Aturan 4: Admin HR mengajukan cuti
  if (isAdminHR && !isBranchHead) {
    if (isUnitHead && !isDivisionHead) {
      return [
        buildDivisionStep(1),
        {
          step_number: 2,
          step_label: 'Persetujuan Pimpinan Pesantren',
          approver_role: 'pimpinan_pesantren',
        },
        {
          step_number: 3,
          step_label: 'Verifikasi & Pencatatan Kuota Admin HR',
          approver_role: 'admin_hr',
        },
      ];
    }

    return [
      {
        step_number: 1,
        step_label: 'Persetujuan Pimpinan Pesantren',
        approver_role: 'pimpinan_pesantren',
      },
      {
        step_number: 2,
        step_label: 'Verifikasi & Pencatatan Kuota Admin HR',
        approver_role: 'admin_hr',
      },
    ];
  }

  // Kasus khusus: Pimpinan Pesantren / Mudir Cabang -> Pembina Yayasan -> Admin HR
  if (isBranchHead) {
    return [
      {
        step_number: 1,
        step_label: 'Persetujuan Pembina Yayasan',
        approver_role: 'pembina_yayasan',
      },
      {
        step_number: 2,
        step_label: 'Verifikasi & Pencatatan Kuota Admin HR',
        approver_role: 'admin_hr',
      },
    ];
  }

  // Aturan 3: Kepala Divisi (termasuk Pegawai merangkap Kepala Divisi / Kepala Unit) -> Pimpinan Pesantren -> Admin HR
  if (isDivisionHead) {
    return [
      {
        step_number: 1,
        step_label: 'Persetujuan Pimpinan Pesantren',
        approver_role: 'pimpinan_pesantren',
      },
      {
        step_number: 2,
        step_label: 'Verifikasi & Pencatatan Kuota Admin HR',
        approver_role: 'admin_hr',
      },
    ];
  }

  // Aturan 2: Kepala Unit (termasuk Pegawai merangkap Kepala Unit) -> Kepala Divisi -> Pimpinan Pesantren -> Admin HR
  if (isUnitHead) {
    return [
      buildDivisionStep(1),
      {
        step_number: 2,
        step_label: 'Persetujuan Pimpinan Pesantren',
        approver_role: 'pimpinan_pesantren',
      },
      {
        step_number: 3,
        step_label: 'Verifikasi & Pencatatan Kuota Admin HR',
        approver_role: 'admin_hr',
      },
    ];
  }

  // Aturan 1: Staff / Pegawai -> Kepala Unit -> Kepala Divisi -> Pimpinan Pesantren -> Admin HR
  return [
    buildUnitStep(1),
    buildDivisionStep(2),
    {
      step_number: 3,
      step_label: 'Persetujuan Pimpinan Pesantren',
      approver_role: 'pimpinan_pesantren',
    },
    {
      step_number: 4,
      step_label: 'Verifikasi & Pencatatan Kuota Admin HR',
      approver_role: 'admin_hr',
    },
  ];
}

export interface SequentialStepCheckInput {
  step_number: number;
  step_label?: string | null;
  approver_role: string;
  status?: string | null;
}

export interface SequentialValidationResult {
  valid: boolean;
  error?: string;
  currentStep?: SequentialStepCheckInput;
}

/**
 * Checks whether an actor's roles match the required step approver role
 * (or equivalent pimpinan_pesantren/kepala_cabang, active delegation, or super_admin).
 */
export function doesActorMatchApproverRole(
  requiredRole: string,
  actorRoles: string[],
  options?: { allowSuperAdmin?: boolean; isDelegatedToActor?: boolean }
): boolean {
  if (options?.isDelegatedToActor) return true;
  const normalized = (actorRoles || []).map((r) => r.trim().toLowerCase()).filter(Boolean);
  if (normalized.length === 0) return false;
  if (options?.allowSuperAdmin !== false && normalized.includes('super_admin')) {
    return true;
  }
  const req = (requiredRole || '').trim().toLowerCase();
  if (normalized.includes(req)) return true;
  if (req === 'pimpinan_pesantren' && normalized.includes('kepala_cabang')) return true;
  if (req === 'kepala_cabang' && normalized.includes('pimpinan_pesantren')) return true;
  return false;
}

/**
 * Enforces strict sequential bottom-up approval progression:
 * - Current step must exist and be pending
 * - Every step below currentStepNumber must already be 'approved' (no skipping!)
 * - When actorRoles is provided, actor must hold the active step's required role
 */
export function validateSequentialStepTransition(
  steps: SequentialStepCheckInput[],
  currentStepNumber: number,
  actorRoles?: string[],
  options?: { allowSuperAdmin?: boolean; isDelegatedToActor?: boolean }
): SequentialValidationResult {
  if (!steps || steps.length === 0) {
    return { valid: false, error: 'Alur persetujuan belum memiliki tahapan.' };
  }

  const sorted = [...steps].sort((a, b) => a.step_number - b.step_number);
  const currentStep = sorted.find((s) => s.step_number === currentStepNumber);

  if (!currentStep) {
    return { valid: false, error: 'Tahap persetujuan saat ini tidak ditemukan.' };
  }

  if (currentStep.status && currentStep.status !== 'pending') {
    return {
      valid: false,
      error: 'Tahap persetujuan saat ini tidak aktif atau sudah diproses.',
    };
  }

  const unmetPrevious = sorted.find(
    (s) => s.step_number < currentStepNumber && s.status !== 'approved'
  );
  if (unmetPrevious) {
    const prevLabel = unmetPrevious.step_label || unmetPrevious.approver_role.replace(/_/g, ' ');
    return {
      valid: false,
      error: `Alur persetujuan berjenjang tidak boleh dilompati. Tahap sebelumnya (${prevLabel}) belum memberikan persetujuan.`,
    };
  }

  if (actorRoles && actorRoles.length > 0) {
    const authorized = doesActorMatchApproverRole(currentStep.approver_role, actorRoles, options);
    if (!authorized) {
      const roleLabel = currentStep.approver_role.replace(/_/g, ' ');
      return {
        valid: false,
        error: `Belum giliran Anda untuk menyetujui. Tahap ${currentStep.step_number} (${currentStep.step_label || roleLabel}) harus disetujui oleh ${roleLabel} terlebih dahulu.`,
      };
    }
  }

  return { valid: true, currentStep };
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
