import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { LeaveRequest, LeaveBalance } from '../types/leave';
import type { Employee } from '../types/employee';
import type { UserAccount } from '../types/userManagement';
import * as supabaseModule from '../lib/supabase';
import {
  supabase,
  CANONICAL_SUPABASE_PROJECT_URL,
  saveActiveSupabaseConfig,
  clearActiveSupabaseConfig,
} from '../lib/supabase';
import {
  userManagementService,
  deduplicateAccounts,
} from '../services/userManagementService';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import {
  resolveApprovalChain,
  validateSequentialStepTransition,
} from '../utils/leaveWorkflowEngine';
import {
  leaveService,
  FALLBACK_LEAVE_TYPES,
  enrichLeaveRequest,
  mergeLeaveRequests,
} from '../modules/leave/leaveService';
import { saveStoredEmployees, getStoredEmployees } from '../modules/employees/initialEmployees';
import { organizationService } from '../modules/organization/organizationService';
import { useAuthStore } from '../stores/useAuthStore';
import { ApprovalActionModal } from '../components/leave/ApprovalActionModal';
import { LeaveRequestModal } from '../components/leave/LeaveRequestModal';
import { EmployeeFormModal } from '../components/employees/EmployeeFormModal';
import { StepperTimeline } from '../components/ux/StepperTimeline';
import { AdminLeaveApprovalsPage } from '../pages/admin/AdminLeaveApprovalsPage';

const BRANCH_ID = '11111111-1111-1111-1111-111111111111';

function seedSyntheticEmployees(employees: Employee[]) {
  saveStoredEmployees(employees);
}

function makeSyntheticEmployee(
  id: string,
  code: string,
  fullName: string,
  positionName: string
): Employee {
  return {
    id,
    institution_id: BRANCH_ID,
    employee_code: code,
    full_name: fullName,
    gender: 'L',
    email: `${code.toLowerCase()}@attibyan.invalid`,
    employment_status: 'permanent',
    joined_date: '2024-01-01',
    active: true,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
    primary_assignment: {
      id: `asg-${id}`,
      employee_id: id,
      institution_id: BRANCH_ID,
      unit_id: 'unit-synth-1',
      position_id: `pos-${id}`,
      is_primary: true,
      effective_from: '2024-01-01',
      created_at: '2024-01-01T00:00:00.000Z',
      unit: {
        id: 'unit-synth-1',
        division_id: 'div-synth-1',
        code: 'U-TEST',
        name: 'Unit Pendidikan Uji',
      },
      division: {
        id: 'div-synth-1',
        code: 'DIV-TEST',
        name: 'Divisi Uji Internal',
      },
      position: {
        id: `pos-${id}`,
        code: `POS-${code}`,
        name: positionName,
      },
    },
  };
}

function resetAuthStore(
  employeeId: string,
  profileId: string,
  roleCode: 'pegawai' | 'kepala_unit' | 'kepala_divisi' | 'pimpinan_pesantren' | 'admin_hr'
) {
  useAuthStore.setState({
    isAuthenticated: true,
    profile: {
      id: profileId,
      auth_user_id: profileId,
      employee_id: employeeId,
      institution_id: BRANCH_ID,
      email: `${roleCode}.test@attibyan.invalid`,
      full_name: `Pengguna Uji ${roleCode}`,
      status: 'active',
      preferred_language: 'id',
      preferred_theme: 'light',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    roles: [
      {
        id: `ra-${roleCode}`,
        profile_id: profileId,
        role_id: `r-${roleCode}`,
        role_code: roleCode,
        role_name: roleCode,
        scope_type: 'institution',
        scope_id: BRANCH_ID,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    assignedRoles: [
      {
        id: `ra-${roleCode}`,
        profile_id: profileId,
        role_id: `r-${roleCode}`,
        role_code: roleCode,
        role_name: roleCode,
        scope_type: 'institution',
        scope_id: BRANCH_ID,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
  });
}

describe('Ponpes At Tibyan Strict Hierarchical Leave Workflow Regression', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('1. All 4 Hierarchical Leave Chains via leaveService.createLeaveRequest', () => {
    it('Rule 1: Staff generates Kepala Unit -> Kepala Divisi -> Pimpinan Pesantren -> Admin HR', async () => {
      const empStaff = makeSyntheticEmployee('emp-synth-staff', 'SYN-001', 'Staf Pengajar Uji', 'Guru Mata Pelajaran');
      seedSyntheticEmployees([empStaff]);

      const req = await leaveService.createLeaveRequest({
        employee_id: empStaff.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-12-01',
        end_date: '2026-12-02',
        reason: 'Keperluan keluarga',
      });

      expect(req.approval_instance?.total_steps).toBe(4);
      expect(req.approval_instance?.steps?.map((s) => s.approver_role)).toEqual([
        'kepala_unit',
        'kepala_divisi',
        'pimpinan_pesantren',
        'admin_hr',
      ]);
    });

    it('Rule 2: Kepala Unit generates Kepala Divisi -> Pimpinan Pesantren -> Admin HR', async () => {
      const empKaunit = makeSyntheticEmployee('emp-synth-kaunit', 'SYN-002', 'Kepala Unit Uji', 'Kepala Unit Asrama');
      seedSyntheticEmployees([empKaunit]);

      const req = await leaveService.createLeaveRequest({
        employee_id: empKaunit.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-12-01',
        end_date: '2026-12-02',
        reason: 'Keperluan keluarga',
      });

      expect(req.approval_instance?.total_steps).toBe(3);
      expect(req.approval_instance?.steps?.map((s) => s.approver_role)).toEqual([
        'kepala_divisi',
        'pimpinan_pesantren',
        'admin_hr',
      ]);
    });

    it('Rule 3: Kepala Divisi generates Pimpinan Pesantren -> Admin HR', async () => {
      const empKadiv = makeSyntheticEmployee('emp-synth-kadiv', 'SYN-003', 'Kepala Divisi Uji', 'Kepala Divisi Pendidikan');
      seedSyntheticEmployees([empKadiv]);

      const req = await leaveService.createLeaveRequest({
        employee_id: empKadiv.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-12-01',
        end_date: '2026-12-02',
        reason: 'Acara keluarga',
      });

      expect(req.approval_instance?.total_steps).toBe(2);
      expect(req.approval_instance?.steps?.map((s) => s.approver_role)).toEqual([
        'pimpinan_pesantren',
        'admin_hr',
      ]);
    });

    it('Rule 4a & 4b: Admin HR who is also Kepala Unit gets 3 steps (via Kepala Divisi), while non-Kaunit Admin HR gets 2 steps', async () => {
      const hrKaunit = makeSyntheticEmployee(
        'emp-synth-hr-ku',
        'SYN-004',
        'Admin HR Kaunit Uji',
        'Kepala Unit Kepegawaian & Admin HR'
      );
      const hrOnly = makeSyntheticEmployee(
        'emp-synth-hr-only',
        'SYN-005',
        'Admin HR Staf Uji',
        'Admin HR Yayasan'
      );
      seedSyntheticEmployees([hrKaunit, hrOnly]);

      const reqHrKaunit = await leaveService.createLeaveRequest({
        employee_id: hrKaunit.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-12-01',
        end_date: '2026-12-02',
        reason: 'Cuti tahunan',
      });
      expect(reqHrKaunit.approval_instance?.steps?.map((s) => s.approver_role)).toEqual([
        'kepala_divisi',
        'pimpinan_pesantren',
        'admin_hr',
      ]);

      const reqHrOnly = await leaveService.createLeaveRequest({
        employee_id: hrOnly.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-12-05',
        end_date: '2026-12-06',
        reason: 'Cuti tahunan',
      });
      expect(reqHrOnly.approval_instance?.steps?.map((s) => s.approver_role)).toEqual([
        'pimpinan_pesantren',
        'admin_hr',
      ]);
    });
  });

  describe('2. Strict Non-Skippable Enforcement & Final Admin HR Quota Deduction', () => {
    it('blocks skipping steps and deducts annual quota ONLY when Admin HR approves the final step', async () => {
      const empStaff = makeSyntheticEmployee('emp-synth-quota', 'SYN-010', 'Ustadz Penguji Kuota', 'Guru Tahfidz');
      seedSyntheticEmployees([empStaff]);

      const req = await leaveService.createLeaveRequest({
        employee_id: empStaff.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-12-10',
        end_date: '2026-12-12', // 3 days
        reason: 'Kunjungan keluarga',
      });

      // Immediately after submission: pending = 3, used = 0, remaining = 9
      let balances = await leaveService.getLeaveBalances(empStaff.id, 2026);
      let annual = balances.find((b) => b.leave_type_id === 'lt-1');
      expect(annual?.used).toBe(0);
      expect(annual?.pending).toBe(3);
      expect(annual?.remaining).toBe(9);

      // Direct validation check: jumping to step 2 while step 1 is pending is forbidden
      const jumpCheck = validateSequentialStepTransition(
        req.approval_instance?.steps || [],
        2,
        ['kepala_divisi']
      );
      expect(jumpCheck.valid).toBe(false);
      expect(jumpCheck.error).toContain('tidak boleh dilompati');

      // Higher roles MUST NOT skip Step 1 (Kepala Unit)
      await expect(
        leaveService.processApprovalStep({
          request_id: req.id,
          action: 'approve',
          actor_profile_id: 'prof-kadiv',
          actor_roles: ['kepala_divisi'],
        })
      ).rejects.toThrow(/Belum giliran Anda/);

      await expect(
        leaveService.processApprovalStep({
          request_id: req.id,
          action: 'approve',
          actor_profile_id: 'prof-pimpinan',
          actor_roles: ['pimpinan_pesantren'],
        })
      ).rejects.toThrow(/Belum giliran Anda/);

      await expect(
        leaveService.processApprovalStep({
          request_id: req.id,
          action: 'approve',
          actor_profile_id: 'prof-hr',
          actor_roles: ['admin_hr'],
        })
      ).rejects.toThrow(/Belum giliran Anda/);

      // Step 1 approved by Kepala Unit -> status becomes in_review, used MUST remain 0!
      const afterStep1 = await leaveService.processApprovalStep({
        request_id: req.id,
        action: 'approve',
        actor_profile_id: 'prof-kaunit',
        actor_roles: ['kepala_unit'],
      });
      expect(afterStep1.status).toBe('in_review');
      expect(afterStep1.approval_instance?.current_step).toBe(2);

      balances = await leaveService.getLeaveBalances(empStaff.id, 2026);
      annual = balances.find((b) => b.leave_type_id === 'lt-1');
      expect(annual?.used).toBe(0);

      // Step 2 MUST NOT be skipped by Admin HR or Pimpinan Pesantren
      await expect(
        leaveService.processApprovalStep({
          request_id: req.id,
          action: 'approve',
          actor_profile_id: 'prof-hr',
          actor_roles: ['admin_hr'],
        })
      ).rejects.toThrow(/Belum giliran Anda/);

      // Step 2 approved by Kepala Divisi -> still in_review, used MUST remain 0!
      const afterStep2 = await leaveService.processApprovalStep({
        request_id: req.id,
        action: 'approve',
        actor_profile_id: 'prof-kadiv',
        actor_roles: ['kepala_divisi'],
      });
      expect(afterStep2.status).toBe('in_review');
      expect(afterStep2.approval_instance?.current_step).toBe(3);

      balances = await leaveService.getLeaveBalances(empStaff.id, 2026);
      annual = balances.find((b) => b.leave_type_id === 'lt-1');
      expect(annual?.used).toBe(0);

      // Step 3 approved by Pimpinan Pesantren -> still in_review, waiting Admin HR finalization, used MUST remain 0!
      const afterStep3 = await leaveService.processApprovalStep({
        request_id: req.id,
        action: 'approve',
        actor_profile_id: 'prof-pimpinan',
        actor_roles: ['pimpinan_pesantren'],
      });
      expect(afterStep3.status).toBe('in_review');
      expect(afterStep3.approval_instance?.current_step).toBe(4);

      balances = await leaveService.getLeaveBalances(empStaff.id, 2026);
      annual = balances.find((b) => b.leave_type_id === 'lt-1');
      expect(annual?.used).toBe(0);

      // Step 4 approved by Admin HR -> ONLY NOW status is 'approved' and quota is deducted!
      const afterStep4 = await leaveService.processApprovalStep({
        request_id: req.id,
        action: 'approve',
        actor_profile_id: 'prof-hr',
        actor_roles: ['admin_hr'],
      });
      expect(afterStep4.status).toBe('approved');
      expect(afterStep4.approval_instance?.status).toBe('approved');

      balances = await leaveService.getLeaveBalances(empStaff.id, 2026);
      annual = balances.find((b) => b.leave_type_id === 'lt-1');
      expect(annual?.used).toBe(3);
      expect(annual?.pending).toBe(0);
      expect(annual?.remaining).toBe(9);
    });

    it('enforces Rule 4 self-approval guard: Admin HR cannot self-approve superior tiers, only final admin_hr recording step', async () => {
      const hrKaunit = makeSyntheticEmployee(
        'emp-synth-hr-self',
        'SYN-011',
        'Admin HR Dual Role',
        'Kepala Unit HR'
      );
      seedSyntheticEmployees([hrKaunit]);
      resetAuthStore(hrKaunit.id, 'prof-hr-self', 'admin_hr');

      const req = await leaveService.createLeaveRequest({
        employee_id: hrKaunit.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-12-15',
        end_date: '2026-12-16', // 2 days
        reason: 'Cuti pribadi',
      });

      // Step 1 (kepala_divisi) must not be processed by Admin HR applicant
      await expect(
        leaveService.processApprovalStep({
          request_id: req.id,
          action: 'approve',
          actor_profile_id: 'prof-hr-self',
          actor_roles: ['admin_hr'],
        })
      ).rejects.toThrow(/Belum giliran Anda|Tidak diperbolehkan/);

      // Complete Step 1 (Kepala Divisi) & Step 2 (Pimpinan Pesantren)
      await leaveService.processApprovalStep({
        request_id: req.id,
        action: 'approve',
        actor_profile_id: 'prof-kadiv-2',
        actor_roles: ['kepala_divisi'],
      });
      await leaveService.processApprovalStep({
        request_id: req.id,
        action: 'approve',
        actor_profile_id: 'prof-pimpinan-2',
        actor_roles: ['pimpinan_pesantren'],
      });

      // Quota is still 0 before final Admin HR recording
      let balances = await leaveService.getLeaveBalances(hrKaunit.id, 2026);
      expect(balances.find((b) => b.leave_type_id === 'lt-1')?.used).toBe(0);

      // Final Step 3 (admin_hr) succeeds and deducts 2 days
      const finalized = await leaveService.processApprovalStep({
        request_id: req.id,
        action: 'approve',
        actor_profile_id: 'prof-hr-self',
        actor_roles: ['admin_hr'],
      });
      expect(finalized.status).toBe('approved');

      balances = await leaveService.getLeaveBalances(hrKaunit.id, 2026);
      expect(balances.find((b) => b.leave_type_id === 'lt-1')?.used).toBe(2);
    });
  });

  describe('3. UI Guardrails (ApprovalActionModal & AdminLeaveApprovalsPage)', () => {
    const baseRequest: LeaveRequest = {
      id: 'leave-ui-test-1',
      employee_id: 'emp-synth-staff',
      institution_id: BRANCH_ID,
      leave_type_id: 'lt-1',
      start_date: '2026-12-20',
      end_date: '2026-12-21',
      duration_days: 2,
      reason: 'Acara keluarga',
      is_retroactive: false,
      status: 'submitted',
      created_at: '2026-11-17T00:00:00.000Z',
      updated_at: '2026-11-17T00:00:00.000Z',
      leave_type: {
        id: 'lt-1',
        code: 'cuti_tahunan',
        name: 'Cuti Tahunan',
        default_quota: 12,
        requires_attachment: false,
        min_notice_days: 3,
        allows_retroactive: false,
        max_retroactive_days: 0,
        is_paid: true,
        active: true,
      },
      employee: makeSyntheticEmployee('emp-synth-staff', 'SYN-099', 'Staf Uji UI', 'Guru Kelas'),
      approval_instance: {
        id: 'appr-ui-1',
        entity_type: 'leave_request',
        entity_id: 'leave-ui-test-1',
        current_step: 1,
        total_steps: 4,
        status: 'pending',
        steps: resolveApprovalChain({
          durationDays: 2,
          leaveTypeCode: 'cuti_tahunan',
        }).map((s) => ({
          id: `step-${s.step_number}`,
          instance_id: 'appr-ui-1',
          step_number: s.step_number,
          step_label: s.step_label,
          approver_role: s.approver_role,
          status: 'pending',
        })),
      },
    };

    it('locks approve/reject controls in ApprovalActionModal when signed-in higher tier tries to open Step 1 request', () => {
      resetAuthStore('emp-other-kadiv', 'prof-kadiv-ui', 'kepala_divisi');
      render(
        <ApprovalActionModal
          isOpen
          onClose={() => {}}
          onSuccess={() => {}}
          request={baseRequest}
        />
      );

      expect(screen.getByTestId('sequential-lock-banner')).toBeInTheDocument();
      const approveBtn = screen.getByRole('button', { name: /Setujui Permohonan/i });
      const rejectBtn = screen.getByRole('button', { name: /Tolak Permohonan/i });
      expect(approveBtn).toBeDisabled();
      expect(rejectBtn).toBeDisabled();
    });

    it('unlocks approve control in ApprovalActionModal when signed-in role matches active step', () => {
      resetAuthStore('emp-other-kaunit', 'prof-kaunit-ui', 'kepala_unit');
      render(
        <ApprovalActionModal
          isOpen
          onClose={() => {}}
          onSuccess={() => {}}
          request={baseRequest}
        />
      );

      expect(screen.queryByTestId('sequential-lock-banner')).toBeNull();
      expect(screen.getByRole('button', { name: /Setujui Permohonan/i })).toBeEnabled();
    });

    it('locks Admin HR "Proses" action in AdminLeaveApprovalsPage on Step 1 requests and unlocks when request reaches final Admin HR step', async () => {
      const step4ReadyReq: LeaveRequest = {
        ...baseRequest,
        id: 'leave-ui-test-step4',
        status: 'in_review',
        approval_instance: {
          ...baseRequest.approval_instance!,
          id: 'appr-ui-step4',
          entity_id: 'leave-ui-test-step4',
          current_step: 4,
          steps: (baseRequest.approval_instance!.steps || []).map((s) =>
            s.step_number < 4 ? { ...s, status: 'approved' } : s
          ),
        },
      };

      localStorage.setItem(
        'tibyan_leave_requests',
        JSON.stringify([baseRequest, step4ReadyReq])
      );
      resetAuthStore('emp-hr-ui', 'prof-hr-ui', 'admin_hr');

      render(
        <MemoryRouter>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      const lockedBtn = await screen.findByTestId(`btn-locked-step-${baseRequest.id}`);
      expect(lockedBtn).toBeDisabled();
      expect(lockedBtn).toHaveTextContent(/Menunggu Tahap 1/i);

      const activeBtn = screen.getByRole('button', { name: /^Proses$/i });
      expect(activeBtn).toBeEnabled();
    });
  });

  describe('4. Migration 049 Security & Trigger Contract', () => {
    it('contains strict sequential trigger, cross-branch admin_hr & 048_kadiv preservation, pimpinan_pesantren RLS, and zero USING (true)', () => {
      const sqlPath = path.resolve(
        process.cwd(),
        'supabase/migrations/049_hierarchical_leave_workflow_and_quota_deduction.sql'
      );
      const sql = fs.readFileSync(sqlPath, 'utf8');

      expect(sql).toContain('SEQUENTIAL_APPROVAL_REQUIRED');
      expect(sql).toContain('FORBIDDEN_SELF_APPROVAL');
      expect(sql).toContain("public.has_role('pimpinan_pesantren'");
      expect(sql).toContain("public.has_role('admin_hr')");
      expect(sql).toContain('public.can_finalize_own_hr_leave');
      expect(sql).toContain('public.current_user_division_refs()');
      expect(sql).toContain('SET search_path = public');
      expect(sql).toContain('REVOKE ALL ON FUNCTION');
      expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(sql).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    });
  });

  describe('5. LeaveRequestModal Bottom Flow Preview & StepperTimeline Contrast Visibility', () => {
    const sampleBalances: LeaveBalance[] = [
      {
        id: 'bal-synth-1',
        employee_id: 'emp-synth-staff',
        leave_type_id: 'lt-1',
        year: 2026,
        entitlement: 12,
        used: 0,
        pending: 0,
        remaining: 12,
        leave_type: FALLBACK_LEAVE_TYPES[0],
      },
    ];

    it('renders all 3 StepperTimeline step pills with defined high-contrast --nx-on-ink / --nx-ink classes without undefined --nx-text-inverse', () => {
      render(
        <StepperTimeline
          currentStepIndex={1}
          steps={[
            { id: 'type-date', label: 'Jenis & Tanggal' },
            { id: 'reason-doc', label: 'Alasan & Bukti' },
            { id: 'review', label: 'Siap Kirim' },
          ]}
        />
      );

      const completedBtn = screen.getByRole('button', { name: /Jenis & Tanggal/i });
      const currentBtn = screen.getByRole('button', { name: /Alasan & Bukti/i });
      const upcomingBtn = screen.getByRole('button', { name: /Siap Kirim/i });

      expect(completedBtn).toHaveAttribute('data-step-state', 'completed');
      expect(completedBtn.className).toContain('bg-[var(--nx-field)]');
      expect(completedBtn.className).toContain('text-[var(--nx-ink)]');

      expect(currentBtn).toHaveAttribute('data-step-state', 'current');
      expect(currentBtn.className).toContain('bg-[var(--nx-ink)]');
      expect(currentBtn.className).toContain('text-[var(--nx-on-ink)]');
      expect(currentBtn.className).not.toContain('--nx-text-inverse');

      expect(upcomingBtn).toHaveAttribute('data-step-state', 'upcoming');
      expect(upcomingBtn.className).toContain('border-[var(--nx-hairline-strong)]');
      expect(upcomingBtn.className).not.toContain('opacity-60');

      const cssPath = path.resolve(process.cwd(), 'src/index.css');
      const css = fs.readFileSync(cssPath, 'utf8');
      expect(css).toContain('--nx-text-inverse:');
      expect(css).toContain('--nx-surface-inverse:');
    });

    it('keeps LeaveRequestModal footer clean on entry and presents full hierarchical approval chain in separate Modal 2 upon submit', async () => {
      const staff = makeSyntheticEmployee('emp-synth-modal-staff', 'SYN-201', 'Pegawai Modal Uji', 'Guru Tahfidz');
      seedSyntheticEmployees([staff]);
      resetAuthStore(staff.id, 'prof-modal-staff', 'pegawai');

      const onClose = vi.fn();
      const onSuccess = vi.fn();

      render(
        <LeaveRequestModal
          isOpen
          onClose={onClose}
          onSuccess={onSuccess}
          leaveTypes={FALLBACK_LEAVE_TYPES}
          balances={sampleBalances}
          employeeId={staff.id}
        />
      );

      // Modal 1 stays uncluttered without Prakiraan Alur Persetujuan in form footer
      expect(screen.queryByTestId('leave-approval-preview')).toBeNull();
      expect(screen.getByRole('button', { name: /Kirim Permohonan/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Batal/i })).toBeInTheDocument();

      // Fill required reason & click Kirim Permohonan -> Modal 1 closes, Modal 2 opens cleanly
      fireEvent.change(screen.getByPlaceholderText(/Jelaskan alasan permohonan cuti Anda/i), {
        target: { value: 'Mengikuti kegiatan resmi keluarga' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Kirim Permohonan/i }));

      const submittedModal = await screen.findByTestId('leave-submitted-flow-modal');
      expect(submittedModal).toBeInTheDocument();
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(screen.queryByLabelText(/Alasan \/ Keterangan/i)).toBeNull();

      const preview = screen.getByTestId('leave-approval-preview');
      expect(preview).toHaveTextContent(/4 Tahap Wajib Berurutan/i);
      expect(preview).toHaveTextContent(/Persetujuan Kepala Unit/i);
      expect(preview).toHaveTextContent(/Persetujuan Kepala Divisi/i);
      expect(preview).toHaveTextContent(/Persetujuan Pimpinan Pesantren/i);
      expect(preview).toHaveTextContent(/Verifikasi & Pencatatan Kuota Admin HR/i);
    });
  });

  describe('6. Dual-Role Pegawai + Kepala Unit / Kepala Divisi Auto-Skip & Auto-Approve', () => {
    const sampleBalances: LeaveBalance[] = [
      {
        id: 'bal-dual-1',
        employee_id: 'emp-dual-unit',
        leave_type_id: 'lt-1',
        year: 2026,
        entitlement: 12,
        used: 0,
        pending: 0,
        remaining: 12,
        leave_type: FALLBACK_LEAVE_TYPES[0],
      },
    ];

    it('skips Kepala Unit when multi-role account (super_admin + kepala_unit + pegawai) submits while switched into Pegawai lens with UUID mismatch', async () => {
      const empDualUnit = makeSyntheticEmployee(
        'emp-dual-unit',
        'SYN-301',
        'Pengajar Merangkap Kaunit',
        'Guru Mapel' // Non-managerial position label; role comes strictly from assignedRoles
      );
      seedSyntheticEmployees([empDualUnit]);

      // Simulate active lens switched to 'pegawai' + live Supabase profile UUID mismatch matched via email
      useAuthStore.setState({
        isAuthenticated: true,
        profile: {
          id: 'prof-dual-unit',
          auth_user_id: 'prof-dual-unit',
          employee_id: '99999999-9999-4999-8999-999999999301', // Different DB UUID than emp-dual-unit
          institution_id: BRANCH_ID,
          email: empDualUnit.email,
          full_name: empDualUnit.full_name,
          status: 'active',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
        roles: [
          {
            id: 'ra-active-peg',
            profile_id: 'prof-dual-unit',
            role_id: 'r-peg',
            role_code: 'pegawai',
            role_name: 'Pegawai',
            scope_type: 'institution',
            scope_id: BRANCH_ID,
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
        assignedRoles: [
          {
            id: 'ra-1',
            profile_id: 'prof-dual-unit',
            role_id: 'r-sa',
            role_code: 'super_admin',
            role_name: 'Super Admin',
            scope_type: 'global',
            created_at: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'ra-2',
            profile_id: 'prof-dual-unit',
            role_id: 'r-ku',
            role_code: 'kepala_unit',
            role_name: 'Kepala Unit',
            scope_type: 'institution',
            scope_id: BRANCH_ID,
            created_at: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'ra-3',
            profile_id: 'prof-dual-unit',
            role_id: 'r-peg',
            role_code: 'pegawai',
            role_name: 'Pegawai',
            scope_type: 'institution',
            scope_id: BRANCH_ID,
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
      });

      render(
        <LeaveRequestModal
          isOpen
          onClose={() => {}}
          onSuccess={() => {}}
          leaveTypes={FALLBACK_LEAVE_TYPES}
          balances={sampleBalances}
          employeeId={empDualUnit.id}
        />
      );

      fireEvent.change(screen.getByPlaceholderText(/Jelaskan alasan permohonan cuti Anda/i), {
        target: { value: 'Uji auto-bypass Kepala Unit pasca kirim' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Kirim Permohonan/i }));

      const preview = await screen.findByTestId('leave-approval-preview');
      expect(preview).toHaveTextContent(/3 Tahap Wajib Berurutan/i);
      expect(preview).not.toHaveTextContent(/1.*Persetujuan Kepala Unit/i);
      expect(screen.getByTestId('leave-auto-bypass-note')).toHaveTextContent(/Kepala Unit/i);

      const created = await leaveService.createLeaveRequest({
        employee_id: empDualUnit.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-12-03',
        end_date: '2026-12-04',
        reason: 'Cuti akun merangkap Kepala Unit',
      });

      expect(created.approval_instance?.steps?.map((s) => s.approver_role)).toEqual([
        'kepala_divisi',
        'pimpinan_pesantren',
        'admin_hr',
      ]);
    });

    it('skips both Kepala Unit and Kepala Divisi when account holds Pegawai + Kepala Divisi (or Kaunit + Kadiv)', async () => {
      const empDualKadiv = makeSyntheticEmployee(
        'emp-dual-kadiv',
        'SYN-302',
        'Pengajar Merangkap Kadiv',
        'Guru Mapel'
      );
      seedSyntheticEmployees([empDualKadiv]);

      useAuthStore.setState({
        isAuthenticated: true,
        profile: {
          id: 'prof-dual-kadiv',
          auth_user_id: 'prof-dual-kadiv',
          employee_id: empDualKadiv.id,
          institution_id: BRANCH_ID,
          email: empDualKadiv.email,
          full_name: empDualKadiv.full_name,
          status: 'active',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
        roles: [
          {
            id: 'ra-kd-peg',
            profile_id: 'prof-dual-kadiv',
            role_id: 'r-peg',
            role_code: 'pegawai',
            role_name: 'Pegawai',
            scope_type: 'institution',
            scope_id: BRANCH_ID,
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
        assignedRoles: [
          {
            id: 'ra-kd-1',
            profile_id: 'prof-dual-kadiv',
            role_id: 'r-ku',
            role_code: 'kepala_unit',
            role_name: 'Kepala Unit',
            scope_type: 'institution',
            scope_id: BRANCH_ID,
            created_at: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'ra-kd-2',
            profile_id: 'prof-dual-kadiv',
            role_id: 'r-kd',
            role_code: 'kepala_divisi',
            role_name: 'Kepala Divisi',
            scope_type: 'institution',
            scope_id: BRANCH_ID,
            created_at: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'ra-kd-3',
            profile_id: 'prof-dual-kadiv',
            role_id: 'r-peg',
            role_code: 'pegawai',
            role_name: 'Pegawai',
            scope_type: 'institution',
            scope_id: BRANCH_ID,
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
      });

      render(
        <LeaveRequestModal
          isOpen
          onClose={() => {}}
          onSuccess={() => {}}
          leaveTypes={FALLBACK_LEAVE_TYPES}
          balances={sampleBalances}
          employeeId={empDualKadiv.id}
        />
      );

      fireEvent.change(screen.getByPlaceholderText(/Jelaskan alasan permohonan cuti Anda/i), {
        target: { value: 'Uji auto-bypass Kepala Divisi pasca kirim' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Kirim Permohonan/i }));

      expect(await screen.findByTestId('leave-auto-bypass-note')).toHaveTextContent(
        /Kepala Unit & Kepala Divisi/i
      );

      const created = await leaveService.createLeaveRequest({
        employee_id: empDualKadiv.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-12-07',
        end_date: '2026-12-08',
        reason: 'Cuti akun merangkap Kepala Divisi',
      });

      expect(created.approval_instance?.steps?.map((s) => s.approver_role)).toEqual([
        'pimpinan_pesantren',
        'admin_hr',
      ]);
    });

    it('auto-approves redundant pending Kepala Unit / Kepala Divisi steps on already-stored requests so dual-role accounts never deadlock', async () => {
      const empStuckUnit = makeSyntheticEmployee(
        'emp-stuck-kaunit',
        'SYN-303',
        'Pegawai Terjebak Kaunit',
        'Kepala Unit Asrama'
      );
      seedSyntheticEmployees([empStuckUnit]);
      resetAuthStore(empStuckUnit.id, 'prof-stuck-ku', 'kepala_unit');

      const stuckLegacyRequest: LeaveRequest = {
        id: 'leave-stuck-legacy-1',
        employee_id: empStuckUnit.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-sakit-pendek',
        start_date: '2026-11-18',
        end_date: '2026-11-18',
        duration_days: 1,
        reason: 'Sakit 1 hari',
        is_retroactive: false,
        status: 'submitted',
        created_at: '2026-11-17T04:00:00.000Z',
        updated_at: '2026-11-17T04:00:00.000Z',
        employee: empStuckUnit,
        leave_type: FALLBACK_LEAVE_TYPES[1],
        approval_instance: {
          id: 'appr-stuck-1',
          entity_type: 'leave_request',
          entity_id: 'leave-stuck-legacy-1',
          current_step: 1,
          total_steps: 4,
          status: 'pending',
          steps: [
            {
              id: 's-1',
              instance_id: 'appr-stuck-1',
              step_number: 1,
              step_label: 'Persetujuan Awal Kepala Unit',
              approver_role: 'kepala_unit',
              status: 'pending',
            },
            {
              id: 's-2',
              instance_id: 'appr-stuck-1',
              step_number: 2,
              step_label: 'Persetujuan Kepala Divisi',
              approver_role: 'kepala_divisi',
              status: 'pending',
            },
            {
              id: 's-3',
              instance_id: 'appr-stuck-1',
              step_number: 3,
              step_label: 'Persetujuan Pimpinan Pesantren',
              approver_role: 'pimpinan_pesantren',
              status: 'pending',
            },
            {
              id: 's-4',
              instance_id: 'appr-stuck-1',
              step_number: 4,
              step_label: 'Verifikasi & Pencatatan Kuota Admin HR',
              approver_role: 'admin_hr',
              status: 'pending',
            },
          ],
        },
      };

      localStorage.setItem('tibyan_leave_requests', JSON.stringify([stuckLegacyRequest]));

      const loaded = await leaveService.getLeaveRequests({ employeeId: empStuckUnit.id });
      expect(loaded).toHaveLength(1);
      const req = loaded[0];

      // Step 1 (kepala_unit) must be auto-approved & current_step advanced to Step 2 (kepala_divisi)
      expect(req.status).toBe('in_review');
      expect(req.approval_instance?.current_step).toBe(2);
      expect(req.approval_instance?.steps?.[0].status).toBe('approved');
      expect(req.approval_instance?.steps?.[0].notes).toMatch(/Disetujui otomatis/i);
      expect(req.approval_instance?.steps?.[1].status).toBe('pending');

      // Quota MUST still remain 0 because final Admin HR step has not approved yet
      const balances = await leaveService.getLeaveBalances(empStuckUnit.id, 2026);
      expect(balances.find((b) => b.leave_type_id === 'lt-1')?.used).toBe(0);
    });

    it('migration 050 contains secure SECURITY DEFINER reconcile_self_held_leave_steps and backfill without USING (true)', () => {
      const sqlPath = path.resolve(
        process.cwd(),
        'supabase/migrations/050_auto_skip_dual_role_self_leave_steps.sql'
      );
      const sql = fs.readFileSync(sqlPath, 'utf8');

      expect(sql).toContain('reconcile_self_held_leave_steps');
      expect(sql).toContain('trg_enforce_leave_integrity');
      expect(sql).toContain('SEQUENTIAL_APPROVAL_REQUIRED');
      expect(sql).toContain('FORBIDDEN_SELF_APPROVAL');
      expect(sql).toContain('SET search_path = public');
      expect(sql).toContain('REVOKE ALL ON FUNCTION public.reconcile_self_held_leave_steps');
      expect(sql).not.toContain('e.user_id');
      expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(sql).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    });
  });

  describe('7. Kepala Divisi Queue Visibility, Non-Destructive RLS Sync & LeaveType UUID Resolution', () => {
    function createSupabaseChain(resolved: { data: unknown; error: unknown }) {
      const chain: Record<string, ReturnType<typeof vi.fn>> = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        upsert: vi.fn().mockReturnThis(),
        insert: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue(resolved),
        single: vi.fn().mockResolvedValue(resolved),
        then: vi.fn((fn: (val: unknown) => unknown) => Promise.resolve(resolved).then(fn)),
      };
      return chain;
    }

    it('keeps Kepala Divisi Step-1 leave queue visible and processable even when Postgres RLS returns 0 rows', async () => {
      const empApplicant = makeSyntheticEmployee(
        'emp-synth-kadiv-queue-app',
        'SYN-401',
        'Pemohon Kaunit Sintetis',
        'Kepala Unit Kepegawaian'
      );
      const empKadiv = makeSyntheticEmployee(
        'emp-synth-kadiv-approver',
        'SYN-402',
        'Kepala Divisi Sintetis',
        'Kepala Divisi Tata Usaha'
      );
      seedSyntheticEmployees([empApplicant, empKadiv]);

      const uuidLeaveId = '77777777-4001-4000-8000-000000000001';
      const uuidInstId = '77777777-4002-4000-8000-000000000002';
      const uuidStep1Id = '77777777-4003-4000-8000-000000000003';
      const uuidStep2Id = '77777777-4004-4000-8000-000000000004';
      const uuidStep3Id = '77777777-4005-4000-8000-000000000005';

      const pendingKadivReq: LeaveRequest = {
        id: uuidLeaveId,
        employee_id: empApplicant.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-sakit-pendek',
        start_date: '2026-11-17',
        end_date: '2026-11-17',
        duration_days: 1,
        reason: '[Cuti Sakit Jangka Pendek] Demam mendadak',
        status: 'submitted',
        attachment_id: null,
        attachment_url: null,
        is_retroactive: false,
        created_at: '2026-11-17T05:00:00.000Z',
        updated_at: '2026-11-17T05:00:00.000Z',
        employee: empApplicant,
        leave_type: FALLBACK_LEAVE_TYPES[1],
        approval_instance: {
          id: uuidInstId,
          entity_type: 'leave_request',
          entity_id: uuidLeaveId,
          current_step: 1,
          total_steps: 3,
          status: 'pending',
          steps: [
            {
              id: uuidStep1Id,
              instance_id: uuidInstId,
              step_number: 1,
              step_label: 'Persetujuan Kepala Divisi',
              approver_role: 'kepala_divisi',
              status: 'pending',
            },
            {
              id: uuidStep2Id,
              instance_id: uuidInstId,
              step_number: 2,
              step_label: 'Persetujuan Pimpinan Pesantren',
              approver_role: 'pimpinan_pesantren',
              status: 'pending',
            },
            {
              id: uuidStep3Id,
              instance_id: uuidInstId,
              step_number: 3,
              step_label: 'Verifikasi & Pencatatan Kuota Admin HR',
              approver_role: 'admin_hr',
              status: 'pending',
            },
          ],
        },
      };

      localStorage.setItem(
        'tibyan_cloud_config_shared_leave_requests_v1',
        JSON.stringify([pendingKadivReq])
      );
      localStorage.setItem('tibyan_leave_requests', JSON.stringify([pendingKadivReq]));

      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
      vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
        if (table === 'app_master_configs') {
          return createSupabaseChain({
            data: { key: 'shared_leave_requests_v1', value: [pendingKadivReq] },
            error: null,
          }) as never;
        }
        // Simulate pre-051 strict RLS returning empty 0 rows on Postgres tables for Kepala Divisi
        return createSupabaseChain({ data: [], error: null }) as never;
      });
      vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true }, error: null } as never);

      // 1. Direct unfiltered service call (used by AdminLeaveApprovalsPage) must preserve cached/cloud row
      const fetched = await leaveService.getLeaveRequests({});
      expect(fetched).toHaveLength(1);
      expect(fetched[0].id).toBe(uuidLeaveId);
      expect(fetched[0].approval_instance?.current_step).toBe(1);

      // 2. Signed in as Kepala Divisi -> AdminLeaveApprovalsPage renders and retains item after async loadData()
      resetAuthStore(empKadiv.id, '77777777-5000-4000-8000-000000000099', 'kepala_divisi');
      render(
        <MemoryRouter>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      expect(await screen.findByText('Pemohon Kaunit Sintetis')).toBeInTheDocument();
      const prosesBtn = await screen.findByRole('button', { name: /^Proses$/i });
      expect(prosesBtn).toBeEnabled();

      // Wait briefly to confirm post-mount async refresh does NOT clear the row
      await waitFor(() => {
        expect(screen.getByText('Pemohon Kaunit Sintetis')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^Proses$/i })).toBeEnabled();
      });

      // 3. Approve Step 1 as Kepala Divisi (despite 0-row Postgres RLS) -> advances to Step 2
      const updated = await leaveService.processApprovalStep({
        request_id: uuidLeaveId,
        action: 'approve',
        actor_profile_id: '77777777-5000-4000-8000-000000000099',
        actor_roles: ['kepala_divisi'],
        notes: 'Disetujui Kepala Divisi',
      });

      expect(updated.status).toBe('in_review');
      expect(updated.approval_instance?.current_step).toBe(2);
      expect(updated.approval_instance?.steps?.find((s) => s.step_number === 1)?.status).toBe(
        'approved'
      );
    });

    it('preserves Cuti Sakit Jangka Pendek across Supabase UUID leave_type_id creation, enrichment, and merging', async () => {
      const empStaff = makeSyntheticEmployee(
        'emp-synth-uuid-type',
        'SYN-403',
        'Pegawai Uji UUID Jenis Cuti',
        'Guru Tahfidz'
      );
      seedSyntheticEmployees([empStaff]);

      const shortSickUuid = '66666666-0000-4000-8000-000000000021';
      const dbShortSickType = {
        id: shortSickUuid,
        code: 'cuti_sakit_jangka_pendek',
        name: 'Cuti Sakit Jangka Pendek',
        description: 'Izin sakit 1-2 hari tanpa kewajiban lampiran surat dokter',
        default_quota: 14,
        requires_attachment: false,
        min_notice_days: 0,
        allows_retroactive: true,
        max_retroactive_days: 3,
        is_paid: true,
        active: true,
      };

      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
      vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
        if (table === 'leave_types') {
          return createSupabaseChain({ data: dbShortSickType, error: null }) as never;
        }
        return createSupabaseChain({ data: null, error: null }) as never;
      });
      vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true }, error: null } as never);

      const nowLocal = new Date();
      const todayIso = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;

      const created = await leaveService.createLeaveRequest({
        employee_id: empStaff.id,
        institution_id: BRANCH_ID,
        leave_type_id: shortSickUuid,
        start_date: todayIso,
        end_date: todayIso,
        reason: 'Kurang sehat sehari',
      });

      expect(created.leave_type?.code).toBe('cuti_sakit_jangka_pendek');
      expect(created.leave_type?.name).toBe('Cuti Sakit Jangka Pendek');
      expect(created.reason).toContain('[Cuti Sakit Jangka Pendek]');

      // Enriching raw row by UUID alone still resolves to Cuti Sakit Jangka Pendek (never Cuti Tahunan)
      const reEnriched = enrichLeaveRequest({
        id: '99999999-0001-4000-8000-000000000022',
        employee_id: empStaff.id,
        institution_id: BRANCH_ID,
        leave_type_id: shortSickUuid,
        start_date: todayIso,
        end_date: todayIso,
        duration_days: 1,
        reason: 'Sakit demam',
        status: 'submitted',
      });
      expect(reEnriched.leave_type?.code).toBe('cuti_sakit_jangka_pendek');
      expect(reEnriched.leave_type?.name).toBe('Cuti Sakit Jangka Pendek');

      // Merging never downgrades a specific sickness subtype back to Cuti Tahunan or regresses step progress
      const staleGenericCopy: LeaveRequest = {
        ...created,
        leave_type: FALLBACK_LEAVE_TYPES[0],
        updated_at: '2026-11-18T06:00:00.000Z',
      };
      const progressedCopy: LeaveRequest = {
        ...created,
        status: 'in_review',
        updated_at: '2026-11-18T05:00:00.000Z',
        approval_instance: {
          ...created.approval_instance!,
          current_step: 2,
          steps: (created.approval_instance?.steps || []).map((s) =>
            s.step_number === 1 ? { ...s, status: 'approved' } : s
          ),
        },
      };
      const merged = mergeLeaveRequests([staleGenericCopy], [progressedCopy]);
      expect(merged).toHaveLength(1);
      expect(merged[0].leave_type?.code).toBe('cuti_sakit_jangka_pendek');
      expect(merged[0].approval_instance?.current_step).toBe(2);
    });

    it('migration 051 fixes RLS leave visibility for Kepala Divisi & Kepala Unit without USING (true)', () => {
      const sqlPath = path.resolve(
        process.cwd(),
        'supabase/migrations/051_kadiv_kaunit_leave_approval_visibility_and_rls_fix.sql'
      );
      const sql = fs.readFileSync(sqlPath, 'utf8');

      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.can_access_leave_request');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.can_access_employee');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.can_access_approval_instance');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.can_update_approval_instance');
      expect(sql).toContain('CREATE POLICY "leave_requests_select_hardened"');
      expect(sql).toContain('CREATE POLICY "leave_requests_update_hardened"');
      expect(sql).toContain("public.has_role('kepala_divisi'");
      expect(sql).toContain("public.has_role('kepala_unit'");
      expect(sql).toContain('SET search_path = public');
      expect(sql).toContain('REVOKE ALL ON FUNCTION public.can_access_leave_request');
      expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(sql).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    });
  });

  describe('8. Strict Organizational Unit & Division Leave Routing + Auto Sync to Data Pegawai', () => {
    it('auto-populates Data Pegawai & EmployeeFormModal directly from Struktur Organisasi Yayasan (Kepala Divisi, Kepala Unit, Staf)', () => {
      const kadivEmp: Employee = {
        ...makeSyntheticEmployee('emp-org-kd1', 'SYN-501', 'Kepala Divisi Satu Sintetis', 'Pegawai'),
        primary_assignment: undefined,
        personnel_status: undefined,
      };
      const kaunitEmp: Employee = {
        ...makeSyntheticEmployee('emp-org-ku1', 'SYN-502', 'Kepala Unit Satu Sintetis', 'Pegawai'),
        primary_assignment: undefined,
        personnel_status: undefined,
      };
      const staffEmp: Employee = {
        ...makeSyntheticEmployee('emp-org-st1', 'SYN-503', 'Staf Unit Satu Sintetis', 'Pegawai'),
        primary_assignment: undefined,
        personnel_status: undefined,
      };
      seedSyntheticEmployees([kadivEmp, kaunitEmp, staffEmp]);

      // Configure Struktur Organisasi Yayasan: Divisi 1 with Kepala Divisi + Unit with Kepala Unit + Staff memberIds
      organizationService.saveDivisions(
        [
          {
            id: 'div-org-1',
            name: 'Divisi Tata Usaha Uji',
            description: 'Divisi administrasi sintetis',
            headName: kadivEmp.full_name,
            units: [
              {
                id: 'unit-org-1',
                name: 'Unit Kepegawaian Sintetis',
                code: 'TU_HR',
                headName: kaunitEmp.full_name,
                employeeCount: 1,
                description: 'Unit administrasi kepegawaian',
                memberIds: [staffEmp.id],
              },
            ],
          },
        ],
        'ikhwan'
      );

      const synced = getStoredEmployees();
      const syncedKadiv = synced.find((e) => e.id === kadivEmp.id)!;
      const syncedKaunit = synced.find((e) => e.id === kaunitEmp.id)!;
      const syncedStaff = synced.find((e) => e.id === staffEmp.id)!;

      expect(syncedKadiv.primary_assignment?.division?.name).toBe('Divisi Tata Usaha Uji');
      expect(syncedKadiv.primary_assignment?.position?.name).toBe('Kepala Bagian / Kepala Divisi');
      expect(syncedKadiv.personnel_status).toBe('Tenaga Struktural');

      expect(syncedKaunit.primary_assignment?.division?.name).toBe('Divisi Tata Usaha Uji');
      expect(syncedKaunit.primary_assignment?.unit?.name).toBe('Unit Kepegawaian Sintetis');
      expect(syncedKaunit.primary_assignment?.position?.name).toBe('Kepala Unit / Koordinator');
      expect(syncedKaunit.personnel_status).toBe('Tenaga Struktural');

      expect(syncedStaff.primary_assignment?.division?.name).toBe('Divisi Tata Usaha Uji');
      expect(syncedStaff.primary_assignment?.unit?.name).toBe('Unit Kepegawaian Sintetis');
      expect(syncedStaff.primary_assignment?.position?.name).toBe('Staf Administrasi & Tata Usaha');

      // Verify Edit Data Pegawai modal opens auto-filled even for a raw unpopulated employee copy
      const rawKadivCopy: Employee = {
        ...kadivEmp,
        primary_assignment: undefined,
        personnel_status: undefined,
      };
      render(
        <EmployeeFormModal
          isOpen
          onClose={() => {}}
          onSuccess={() => {}}
          initialEmployee={rawKadivCopy}
          initialTab="kepegawaian"
        />
      );

      expect(screen.getAllByText('Divisi Tata Usaha Uji').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Kepala Bagian / Kepala Divisi').length).toBeGreaterThan(0);
      expect(screen.getAllByText('-- Belum Dikonfigurasi --').length).toBeGreaterThan(0); // Unit Kerja intentionally unconfigured for Division Head without a unit
    });

    it('isolates Staff leave queue strictly to their own Unit & Division Heads (blocks unrelated Kepala Unit and Kepala Divisi)', async () => {
      const kadiv1 = makeSyntheticEmployee('emp-scope-kd1', 'SYN-601', 'Kadiv Kesekretariatan Uji', 'Pegawai');
      const kadiv2 = makeSyntheticEmployee('emp-scope-kd2', 'SYN-602', 'Kadiv Kurikulum Uji', 'Pegawai');
      const kaunitA1 = makeSyntheticEmployee('emp-scope-kuA1', 'SYN-603', 'Kaunit HR Uji', 'Pegawai');
      const kaunitA2 = makeSyntheticEmployee('emp-scope-kuA2', 'SYN-604', 'Kaunit IT Uji', 'Pegawai');
      const kaunitB1 = makeSyntheticEmployee('emp-scope-kuB1', 'SYN-605', 'Kaunit Tahfidz Uji', 'Pegawai');
      const staffA1 = makeSyntheticEmployee('emp-scope-stA1', 'SYN-606', 'Staf Unit HR Uji', 'Pegawai');

      seedSyntheticEmployees([kadiv1, kadiv2, kaunitA1, kaunitA2, kaunitB1, staffA1]);

      organizationService.saveDivisions(
        [
          {
            id: 'div-scope-1',
            name: '1. Divisi Administrasi Uji',
            description: 'Divisi 1',
            headName: kadiv1.full_name,
            units: [
              {
                id: 'unit-scope-a1',
                name: 'Unit Kepegawaian Uji',
                code: 'TU_HR',
                headName: kaunitA1.full_name,
                employeeCount: 1,
                memberIds: [staffA1.id],
              },
              {
                id: 'unit-scope-a2',
                name: 'Unit Operator IT Uji',
                code: 'ADM_IT',
                headName: kaunitA2.full_name,
                employeeCount: 0,
                memberIds: [],
              },
            ],
          },
          {
            id: 'div-scope-2',
            name: '2. Divisi Akademik Uji',
            description: 'Divisi 2',
            headName: kadiv2.full_name,
            units: [
              {
                id: 'unit-scope-b1',
                name: 'Unit Tahfidz Uji',
                code: 'AKAD_TAHFIDZ',
                headName: kaunitB1.full_name,
                employeeCount: 0,
                memberIds: [],
              },
            ],
          },
        ],
        'ikhwan'
      );

      // Staff of Unit Kepegawaian Uji (Divisi 1) submits leave
      const req = await leaveService.createLeaveRequest({
        employee_id: staffA1.id,
        institution_id: BRANCH_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-12-03',
        end_date: '2026-12-04',
        reason: 'Acara keluarga unit HR',
      });

      const step1Meta = req.approval_instance?.steps?.find((s) => s.step_number === 1);
      const step2Meta = req.approval_instance?.steps?.find((s) => s.step_number === 2);
      expect(step1Meta?.target_unit_name).toBe('Unit Kepegawaian Uji');
      expect(step1Meta?.approver_name).toBe(kaunitA1.full_name);
      expect(step2Meta?.target_division_name).toBe('1. Divisi Administrasi Uji');
      expect(step2Meta?.approver_name).toBe(kadiv1.full_name);

      // 1. Visibility check per role lens: ONLY Unit A1 head (among Kepala Unit) sees this request
      expect(
        leaveService.isRequestVisibleInApproverQueue(req, {
          employeeId: kaunitA1.id,
          fullName: kaunitA1.full_name,
          activeRoles: ['kepala_unit'],
        })
      ).toBe(true);
      expect(
        leaveService.isRequestVisibleInApproverQueue(req, {
          employeeId: kaunitA2.id,
          fullName: kaunitA2.full_name,
          activeRoles: ['kepala_unit'],
        })
      ).toBe(false);
      expect(
        leaveService.isRequestVisibleInApproverQueue(req, {
          employeeId: kaunitB1.id,
          fullName: kaunitB1.full_name,
          activeRoles: ['kepala_unit'],
        })
      ).toBe(false);

      // 2. Same Division (Kadiv 1) sees it; Different Division (Kadiv 2) MUST NOT see it
      expect(
        leaveService.isRequestVisibleInApproverQueue(req, {
          employeeId: kadiv1.id,
          fullName: kadiv1.full_name,
          activeRoles: ['kepala_divisi'],
        })
      ).toBe(true);
      expect(
        leaveService.isRequestVisibleInApproverQueue(req, {
          employeeId: kadiv2.id,
          fullName: kadiv2.full_name,
          activeRoles: ['kepala_divisi'],
        })
      ).toBe(false);

      // 3. Unrelated Kepala Unit A2 renders AdminLeaveApprovalsPage -> queue is empty!
      resetAuthStore(kaunitA2.id, 'prof-scope-kuA2', 'kepala_unit');
      const { unmount } = render(
        <MemoryRouter>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );
      await waitFor(() => {
        expect(screen.queryByText(staffA1.full_name)).toBeNull();
      });
      expect(screen.getByText(/Semua Permohonan Telah Diproses/i)).toBeInTheDocument();
      unmount();

      // 4. Attempting direct Step 1 approval by unrelated Kepala Unit A2 throws authorization error
      await expect(
        leaveService.processApprovalStep({
          request_id: req.id,
          action: 'approve',
          actor_profile_id: 'prof-scope-kuA2',
          actor_roles: ['kepala_unit'],
        })
      ).rejects.toThrow(/Unit Kepegawaian Uji|hanya dapat diproses/i);

      // 5. Designated Kepala Unit A1 approves Step 1 -> advances to Step 2 (Kepala Divisi 1)
      resetAuthStore(kaunitA1.id, 'prof-scope-kuA1', 'kepala_unit');
      const afterStep1 = await leaveService.processApprovalStep({
        request_id: req.id,
        action: 'approve',
        actor_profile_id: 'prof-scope-kuA1',
        actor_roles: ['kepala_unit'],
      });
      expect(afterStep1.status).toBe('in_review');
      expect(afterStep1.approval_instance?.current_step).toBe(2);

      // 6. Unrelated Kepala Divisi 2 CANNOT approve Step 2; only Kadiv 1 can
      resetAuthStore(kadiv2.id, 'prof-scope-kd2', 'kepala_divisi');
      await expect(
        leaveService.processApprovalStep({
          request_id: req.id,
          action: 'approve',
          actor_profile_id: 'prof-scope-kd2',
          actor_roles: ['kepala_divisi'],
        })
      ).rejects.toThrow(/1\. Divisi Administrasi Uji|hanya dapat diproses/i);

      resetAuthStore(kadiv1.id, 'prof-scope-kd1', 'kepala_divisi');
      const afterStep2 = await leaveService.processApprovalStep({
        request_id: req.id,
        action: 'approve',
        actor_profile_id: 'prof-scope-kd1',
        actor_roles: ['kepala_divisi'],
      });
      expect(afterStep2.status).toBe('in_review');
      expect(afterStep2.approval_instance?.current_step).toBe(3);
    });

    it('migration 053 adds org->employee sync trigger and strict unit/division leave routing without USING (true)', () => {
      const sqlPath = path.resolve(
        process.cwd(),
        'supabase/migrations/053_strict_org_unit_division_leave_routing_and_employee_sync.sql'
      );
      const sql = fs.readFileSync(sqlPath, 'utf8');

      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.sync_org_structure_to_employees');
      expect(sql).toContain('CREATE TRIGGER trg_app_master_configs_sync_org_employees');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.current_user_unit_refs');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.is_employee_in_caller_org_scope');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.can_access_leave_request');
      expect(sql).toContain('SET search_path = public');
      expect(sql).toContain('REVOKE ALL ON FUNCTION public.can_access_leave_request');
      expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
      expect(sql).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    });
  });

  describe('9. Android ANR Prevention & Reactive Modal Placement Fill', () => {
    it('keeps native Android UI & WebView JS bridge threads non-blocking without synchronized disk I/O or Looper.getMainLooper polling', () => {
      const readJava = (name: string) =>
        fs.readFileSync(
          path.resolve(process.cwd(), `android/app/src/main/java/id/sch/attibyan/employeehub/${name}`),
          'utf8'
        );

      const helper = readJava('TibyanNotificationHelper.java');
      const bridge = readJava('TibyanJsBridge.java');
      const pushService = readJava('TibyanPushService.java');
      const mainActivity = readJava('MainActivity.java');
      const jobService = readJava('TibyanKeepAliveJobService.java');
      const bootReceiver = readJava('TibyanBootReceiver.java');

      // 1. TibyanNotificationHelper must use async background disk I/O and lock-free RAM cache (no synchronized + getFD().sync() / .commit())
      expect(helper).toContain('DISK_IO_EXECUTOR');
      expect(helper).toContain('CACHED_SEEN_IDS');
      expect(helper).not.toContain('fos.getFD().sync()');
      expect(helper).not.toContain('.commit()');

      // 2. TibyanJsBridge @JavascriptInterface methods offload work to BRIDGE_EXECUTOR
      expect(bridge).toContain('BRIDGE_EXECUTOR');
      expect(bridge).toContain('BRIDGE_EXECUTOR.execute(');

      // 3. TibyanPushService & MainActivity never run polling tickers or alarm/job IPC synchronously on Android Main UI Thread
      expect(pushService).not.toContain('Looper.getMainLooper()');
      expect(pushService).not.toContain('STATIC_TICKER');
      expect(pushService).toContain('runInBackground');
      expect(pushService).toContain('ENSURE_FAST_THROTTLE_MS');
      expect(mainActivity).toContain('TibyanPushService.runInBackground');
      expect(mainActivity).toContain('hasDispatchedInsetsOnce');
      expect(jobService).toContain('IS_JOB_POLLING');
      expect(bootReceiver).toContain('goAsync()');
    });

    it('reactively populates still-empty placement dropdowns in open EmployeeFormModal when org config arrives', async () => {
      const kaunitEmp: Employee = {
        ...makeSyntheticEmployee(
          'emp-anr-unit-head',
          'TYB-UJI-ANR-01',
          'Fulan Anr Uji, S.Pd.',
          'Pegawai'
        ),
        primary_assignment: undefined,
        personnel_status: undefined,
      };
      seedSyntheticEmployees([kaunitEmp]);
      resetAuthStore(kaunitEmp.id, 'prof-anr-head', 'pegawai');

      render(
        <EmployeeFormModal
          isOpen
          onClose={() => {}}
          onSuccess={() => {}}
          initialEmployee={kaunitEmp}
          mode="self"
          initialTab="kepegawaian"
        />
      );

      // Initially unconfigured before org config arrives
      expect(screen.getAllByText('-- Belum Dikonfigurasi --').length).toBeGreaterThan(0);

      // Simulate cloud org divisions arriving while modal is open
      await act(async () => {
        organizationService.saveDivisions(
          [
            {
              id: 'div-anr-uji',
              name: '1. Divisi Reaktif Uji',
              description: 'Pengujian sinkronisasi reaktif',
              headName: 'Kadiv Lain, M.Pd.',
              units: [
                {
                  id: 'u-anr-1',
                  name: 'Unit IT Reaktif',
                  code: 'IT_REAKTIF',
                  headName: kaunitEmp.full_name,
                  employeeCount: 1,
                },
              ],
            },
          ],
          'ikhwan'
        );
      });

      await waitFor(() => {
        expect(screen.getAllByText('1. Divisi Reaktif Uji').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Unit IT Reaktif').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Kepala Unit / Koordinator').length).toBeGreaterThan(0);
      });
    });
  });

  describe('10. Multi-Unit Head, Unconfigured Branch Isolation & Stale Placement Self-Healing', () => {
    it('self-heals stale KA_DIV / wrong division on unit heads and unit staff while preferring populated primary unit', () => {
      // Simulate stale cached placements from older default org templates
      const multiUnitHeadEmp: Employee = {
        ...makeSyntheticEmployee(
          'bbbbbbbb-0031-0000-0000-00000000001f',
          'SYN-UJI-031',
          'Fulan Multi Unit Uji, S.Sos.',
          'Kepala Bagian / Kepala Divisi'
        ),
        personnel_status: 'Tenaga Struktural',
        secondary_positions: ['Kepala Unit / Koordinator'],
        primary_assignment: {
          id: 'asg-multi-unit-head',
          employee_id: 'bbbbbbbb-0031-0000-0000-00000000001f',
          institution_id: BRANCH_ID,
          unit_id: 'u-konseling-uji',
          position_id: 'pos-8',
          is_primary: true,
          effective_from: '2024-07-10',
          created_at: '2024-07-10T00:00:00.000Z',
          division: { id: 'div-4', name: '4. Divisi Humas & Dakwah' },
          unit: { id: 'u-konseling-uji', name: 'BIMBINGAN KONSULING', code: 'PD_BK' },
          position: { id: 'pos-8', name: 'Kepala Bagian / Kepala Divisi', code: 'KA_DIV' },
        },
      };

      const staffMemberWithStaleKadiv: Employee = {
        ...makeSyntheticEmployee(
          'bbbbbbbb-0036-0000-0000-000000000024',
          'SYN-UJI-036',
          'Fulan Anggota Unit Uji, S.Pd.',
          'Kepala Bagian / Kepala Divisi'
        ),
        personnel_status: 'Tenaga Struktural',
        primary_assignment: {
          id: 'asg-stale-staff',
          employee_id: 'bbbbbbbb-0036-0000-0000-000000000024',
          institution_id: BRANCH_ID,
          unit_id: 'u-pengasuhan-uji',
          position_id: 'pos-8',
          is_primary: true,
          effective_from: '2024-07-10',
          created_at: '2024-07-10T00:00:00.000Z',
          division: { id: 'div-3', name: '3. Divisi Pendidikan & Kepengasuhan' },
          unit: { id: 'u-pengasuhan-uji', name: 'PENGASUHAN', code: 'PD_PS' },
          position: { id: 'pos-8', name: 'Kepala Bagian / Kepala Divisi', code: 'KA_DIV' },
        },
      };

      const kadivEmp: Employee = {
        ...makeSyntheticEmployee(
          'bbbbbbbb-0102-0000-0000-000000000066',
          'SYN-UJI-102',
          'Fulan Kadiv Sebenarnya Uji, M.Pd.',
          'Pegawai'
        ),
        primary_assignment: undefined,
      };

      seedSyntheticEmployees([multiUnitHeadEmp, staffMemberWithStaleKadiv, kadivEmp]);

      // Configure ONLY ikhwan branch (leave akhwat unconfigured so default INITIAL_DEFAULT_DIVISIONS never interfere)
      organizationService.saveDivisions(
        [
          {
            id: 'div-3',
            name: '3. Divisi Pendidikan & Kepengasuhan',
            description: 'Pembinaan santri & asrama',
            headName: kadivEmp.full_name,
            units: [
              {
                id: 'u-konseling-uji',
                name: 'BIMBINGAN KONSULING',
                code: 'PD_BK',
                headName: multiUnitHeadEmp.full_name,
                employeeCount: 0,
                memberIds: [],
              },
              {
                id: 'u-pengasuhan-uji',
                name: 'PENGASUHAN',
                code: 'PD_PS',
                headName: multiUnitHeadEmp.full_name,
                employeeCount: 1,
                memberIds: ['emp-036'],
              },
            ],
          },
          {
            id: 'div-4',
            name: '4. Divisi Humas & Dakwah',
            description: 'Humas dan dakwah',
            headName: 'Fulan Kadiv Humas Uji, M.Pd.',
            units: [],
          },
        ],
        'ikhwan'
      );

      const synced = getStoredEmployees();
      const healedHead = synced.find((e) => e.id === multiUnitHeadEmp.id)!;
      const healedStaff = synced.find((e) => e.id === staffMemberWithStaleKadiv.id)!;

      // Multi-unit head heals from stale KA_DIV (div-4) -> KA_UNIT on div-3, picking populated primary unit PENGASUHAN
      expect(healedHead.primary_assignment?.division?.name).toBe('3. Divisi Pendidikan & Kepengasuhan');
      expect(healedHead.primary_assignment?.unit?.name).toBe('PENGASUHAN');
      expect(healedHead.primary_assignment?.position?.name).toBe('Kepala Unit / Koordinator');
      expect(healedHead.primary_assignment?.position?.code).toBe('KA_UNIT');
      expect(healedHead.personnel_status).toBe('Tenaga Struktural');
      expect(healedHead.secondary_positions).toContain('Kepala Unit BIMBINGAN KONSULING');
      expect(healedHead.secondary_positions).not.toContain('Kepala Unit / Koordinator');

      // Staff member heals from stale KA_DIV -> Staf Pelaksana (STAF) & Pegawai on PENGASUHAN
      expect(healedStaff.primary_assignment?.division?.name).toBe('3. Divisi Pendidikan & Kepengasuhan');
      expect(healedStaff.primary_assignment?.unit?.name).toBe('PENGASUHAN');
      expect(healedStaff.primary_assignment?.position?.name).toBe('Staf Pelaksana');
      expect(healedStaff.primary_assignment?.position?.code).toBe('STAF');
      expect(healedStaff.personnel_status).toBe('Pegawai');

      // Opening Edit Data Pegawai modal renders both Staf Pelaksana and Pegawai / Staf accurately
      render(
        <EmployeeFormModal
          isOpen
          onClose={() => {}}
          onSuccess={() => {}}
          initialEmployee={healedStaff}
          initialTab="kepegawaian"
        />
      );
      expect(screen.getAllByText('3. Divisi Pendidikan & Kepengasuhan').length).toBeGreaterThan(0);
      expect(screen.getAllByText('PENGASUHAN').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Staf Pelaksana').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Pegawai / Staf').length).toBeGreaterThan(0);
    });
  });

  describe('11. Sibling Profile Role Magnet Elimination & Unit Head Org Placement Sync', () => {
    afterEach(() => {
      clearActiveSupabaseConfig();
    });

    it('synchronizes ALL sibling profiles on setRolesRemote and never resurrects removed kepala_divisi from legacy aliases or DEMO_USERS', async () => {
      saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJpajFiYWV3bWhsYm56Z255dW9lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MDAwMDAwMDAsImV4cCI6MTk5OTk5OTk5OX0.c2lnbmF0dXJl');
      userManagementService.resetRemoteProfilesSyncGuards();

      // Verify DEMO_USERS demo-kepala-divisi no longer aliases the KURIKULUM unit head
      const demoKadiv = DEMO_USERS.find((d) => d.id === 'demo-kepala-divisi');
      expect(demoKadiv).toBeDefined();
      expect(demoKadiv?.profile.email).not.toBe('hasbi.ashsidiqqi@tibyan.sch.id');

      const unitHeadEmp = makeSyntheticEmployee(
        'bbbbbbbb-0220-0000-0000-0000000000dc',
        'SYN-IKH-220',
        'Fulan Unit Kurikulum Uji, S.Pd.',
        'Kepala Unit / Koordinator'
      );
      unitHeadEmp.email = 'fulan.kurikulum.220@attibyan.sch.id';
      seedSyntheticEmployees([unitHeadEmp]);

      const primaryProfId = 'c11cabce-0000-4000-8000-000000000001';
      const legacyTibyanProfId1 = 'bd6a2b42-0000-4000-8000-000000000002';
      const legacyTibyanProfId2 = '1fe12052-0000-4000-8000-000000000003';

      const initialAccount: UserAccount = {
        id: `usr-${primaryProfId}`,
        profile_id: primaryProfId,
        employee_id: unitHeadEmp.id,
        employee_code: unitHeadEmp.employee_code,
        full_name: unitHeadEmp.full_name,
        email: unitHeadEmp.email,
        email_aliases: ['fulan.kurikulum@tibyan.sch.id', 'fulan.kurikulum.220@tibyan.sch.id'],
        institution_id: BRANCH_ID,
        branch_name: 'Ponpes At Tibyan Ikhwan',
        role_code: 'kepala_divisi',
        role_codes: ['kepala_divisi', 'kepala_unit', 'pegawai'],
        role_name: 'Kepala Divisi, Kepala Unit, Pegawai / Guru',
        status: 'active',
        is_placeholder_email: false,
        synced_with_supabase: true,
        created_at: '2026-10-01T00:00:00.000Z',
        updated_at: '2026-10-01T00:00:00.000Z',
      };
      userManagementService.saveUserAccounts([initialAccount]);

      const remoteRowsState = [
        {
          id: primaryProfId,
          auth_user_id: 'a0000000-0000-0000-0000-000000000001',
          employee_id: null as string | null,
          institution_id: BRANCH_ID,
          full_name: unitHeadEmp.full_name,
          email: unitHeadEmp.email,
          phone: null,
          avatar_url: null,
          status: 'active' as const,
          created_at: '2026-10-01T00:00:00.000Z',
          updated_at: '2026-11-18T08:00:00.000Z',
          institutions: { name: 'Ponpes At Tibyan Ikhwan' },
          role_assignments: [
            { role_id: 'r-kd', roles: { code: 'kepala_divisi', name: 'Kepala Divisi' } },
            { role_id: 'r-ku', roles: { code: 'kepala_unit', name: 'Kepala Unit' } },
            { role_id: 'r-peg', roles: { code: 'pegawai', name: 'Pegawai / Guru' } },
          ],
        },
        {
          id: legacyTibyanProfId1,
          auth_user_id: null,
          employee_id: null as string | null,
          institution_id: BRANCH_ID,
          full_name: unitHeadEmp.full_name,
          email: 'fulan.kurikulum@tibyan.sch.id',
          phone: null,
          avatar_url: null,
          status: 'active' as const,
          created_at: '2026-09-01T00:00:00.000Z',
          updated_at: '2026-09-01T00:00:00.000Z',
          institutions: { name: 'Ponpes At Tibyan Ikhwan' },
          role_assignments: [
            { role_id: 'r-kd', roles: { code: 'kepala_divisi', name: 'Kepala Divisi' } },
          ],
        },
        {
          id: legacyTibyanProfId2,
          auth_user_id: null,
          employee_id: null as string | null,
          institution_id: BRANCH_ID,
          full_name: unitHeadEmp.full_name,
          email: 'fulan.kurikulum.220@tibyan.sch.id',
          phone: null,
          avatar_url: null,
          status: 'active' as const,
          created_at: '2026-09-01T00:00:00.000Z',
          updated_at: '2026-09-01T00:00:00.000Z',
          institutions: { name: 'Ponpes At Tibyan Ikhwan' },
          role_assignments: [
            { role_id: 'r-peg', roles: { code: 'pegawai', name: 'Pegawai / Guru' } },
          ],
        },
      ];

      vi.spyOn(supabaseModule, 'hasAuthenticatedSupabaseSession').mockResolvedValue(true);

      const makeProfilesChain = (subset: typeof remoteRowsState) => {
        const result = { data: subset, error: null, status: 200 };
        const chain = {
          eq: (_col: string, val: string) =>
            Promise.resolve({ data: subset.filter((r) => r.employee_id === val), error: null }),
          ilike: (_col: string, val: string) =>
            Promise.resolve({
              data: subset.filter((r) => r.full_name.toLowerCase() === val.trim().toLowerCase()),
              error: null,
            }),
          in: (_col: string, vals: string[]) => {
            const set = new Set(vals.map((v) => v.toLowerCase()));
            return Promise.resolve({
              data: subset.filter((r) => set.has(r.email.toLowerCase())),
              error: null,
            });
          },
          order: () => chain,
          range: () => Promise.resolve(result),
          then: (
            onFulfilled: (value: typeof result) => unknown,
            onRejected?: (reason: unknown) => unknown
          ) => Promise.resolve(result).then(onFulfilled, onRejected),
        };
        return chain;
      };

      vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table === 'profiles') {
          return {
            select: () => makeProfilesChain(remoteRowsState),
          } as never;
        }
        return {
          select: () => Promise.resolve({ data: [], error: null }),
        } as never;
      }) as never);

      const updatedProfileIds: string[] = [];
      let simulateUnupdatedLegacySibling = false;
      vi.spyOn(supabase, 'rpc').mockImplementation((async (fn: string, args: unknown) => {
        if (fn === 'set_profile_roles') {
          const payload = args as { p_profile_id: string; p_role_codes: string[] };
          updatedProfileIds.push(payload.p_profile_id);
          const row = remoteRowsState.find((r) => r.id === payload.p_profile_id);
          if (row && (!simulateUnupdatedLegacySibling || payload.p_profile_id === primaryProfId)) {
            row.role_assignments = payload.p_role_codes.map((c) => ({
              role_id: `r-${c}`,
              roles: { code: c, name: c },
            }));
          }
          return {
            data: {
              success: true,
              profile_id: payload.p_profile_id,
              assigned_roles: payload.p_role_codes,
            },
            error: null,
          } as never;
        }
        return { data: null, error: null } as never;
      }) as never);

      // 1. Remove kepala_divisi via setRolesRemote
      await userManagementService.setRolesRemote(
        {
          profileId: primaryProfId,
          email: unitHeadEmp.email,
          accountId: initialAccount.id,
        },
        ['kepala_unit', 'pegawai'],
        BRANCH_ID,
        'Hapus peran Kepala Divisi yang tidak sesuai'
      );

      // All 3 sibling profile rows must be synchronized via set_profile_roles
      expect(updatedProfileIds).toEqual(
        expect.arrayContaining([primaryProfId, legacyTibyanProfId1, legacyTibyanProfId2])
      );

      // 2. Subsequent Realtime / force remote fetch must NOT resurrect kepala_divisi
      const syncedAccounts = await userManagementService.fetchRemoteSupabaseProfiles({ force: true });
      const fetchedTarget = syncedAccounts.find((a) => a.email === unitHeadEmp.email);
      expect(fetchedTarget).toBeDefined();
      expect(fetchedTarget?.role_codes).toEqual(['kepala_unit', 'pegawai']);
      expect(fetchedTarget?.role_codes).not.toContain('kepala_divisi');

      // 3. Even if a legacy unlinked @tibyan.sch.id row STILL carried kepala_divisi in Postgres,
      //    fetchRemoteSupabaseProfiles must NOT union stale @tibyan.sch.id roles onto @attibyan.sch.id
      simulateUnupdatedLegacySibling = true;
      remoteRowsState[1].role_assignments = [
        { role_id: 'r-kd', roles: { code: 'kepala_divisi', name: 'Kepala Divisi' } },
      ];
      userManagementService.resetRemoteProfilesSyncGuards();
      const postFetchAccounts = await userManagementService.fetchRemoteSupabaseProfiles({ force: true });
      const postTarget = postFetchAccounts.find((a) => a.email === unitHeadEmp.email);
      expect(postTarget?.role_codes).toEqual(['kepala_unit', 'pegawai']);
      expect(postTarget?.role_codes).not.toContain('kepala_divisi');

      // 4. deduplicateAccounts & getAllCanonicalAccounts must also never resurrect kepala_divisi
      const staleUnsyncedLegacyAccount: UserAccount = {
        ...initialAccount,
        id: 'usr-stale-tibyan-stub',
        profile_id: legacyTibyanProfId1,
        email: 'fulan.kurikulum@tibyan.sch.id',
        role_code: 'kepala_divisi',
        role_codes: ['kepala_divisi'],
        role_name: 'Kepala Divisi',
        synced_with_supabase: false,
        is_placeholder_email: true,
      };
      const deduped = deduplicateAccounts([postTarget!, staleUnsyncedLegacyAccount], [unitHeadEmp]);
      expect(deduped).toHaveLength(1);
      expect(deduped[0].role_codes).toEqual(['kepala_unit', 'pegawai']);

      const allCanonical = userManagementService.getAllCanonicalAccounts();
      const canonicalTarget = allCanonical.find((a) => a.email === unitHeadEmp.email);
      expect(canonicalTarget?.role_codes).toEqual(['kepala_unit', 'pegawai']);
    });

    it('synchronizes Unit Head KURIKULUM under Divisi Akademik and removes unit head ID from subordinate memberIds', () => {
      const kadivAkademikEmp: Employee = {
        ...makeSyntheticEmployee(
          'bbbbbbbb-0216-0000-0000-0000000000d8',
          'SYN-IKH-216',
          'Fulan Kadiv Akademik Uji, S.Pd.',
          'Guru'
        ),
      };
      const kurikulumUnitHeadEmp: Employee = {
        ...makeSyntheticEmployee(
          'bbbbbbbb-0220-0000-0000-0000000000dc',
          'SYN-IKH-220',
          'Fulan Kepala Unit Kurikulum Uji, S.Pd.',
          'Kepala Bagian / Kepala Divisi'
        ),
        personnel_status: 'Pegawai',
        primary_assignment: {
          id: 'asg-kurikulum-stale',
          employee_id: 'bbbbbbbb-0220-0000-0000-0000000000dc',
          institution_id: BRANCH_ID,
          unit_id: 'old-unit',
          position_id: 'pos-8',
          is_primary: true,
          effective_from: '2022-07-10',
          created_at: '2022-07-10T00:00:00.000Z',
          division: { id: 'div-1', name: '1. Divisi Administrasi & Tata Usaha' },
          unit: { id: 'old-unit', name: 'TATA USAHA', code: 'TU' },
          position: { id: 'pos-8', name: 'Kepala Bagian / Kepala Divisi', code: 'KA_DIV' },
        },
      };

      seedSyntheticEmployees([kadivAkademikEmp, kurikulumUnitHeadEmp]);

      organizationService.saveDivisions(
        [
          {
            id: 'div-2',
            name: '2. Divisi Akademik',
            description: 'Akademik & Kurikulum',
            headName: kadivAkademikEmp.full_name,
            units: [
              {
                id: 'u-kurikulum-uji',
                name: 'KURIKULUM',
                code: 'AKM_KR',
                headName: kurikulumUnitHeadEmp.full_name,
                // Simulate previous bug where unit head's own UUID was duplicated into memberIds
                memberIds: [kurikulumUnitHeadEmp.id],
                employeeCount: 1,
              },
            ],
          },
        ],
        'ikhwan'
      );

      const syncedEmps = getStoredEmployees();
      const syncedHead = syncedEmps.find((e) => e.id === kurikulumUnitHeadEmp.id)!;
      expect(syncedHead.primary_assignment?.division?.name).toBe('2. Divisi Akademik');
      expect(syncedHead.primary_assignment?.unit?.name).toBe('KURIKULUM');
      expect(syncedHead.primary_assignment?.position?.name).toBe('Kepala Unit / Koordinator');
      expect(syncedHead.primary_assignment?.position?.code).toBe('KA_UNIT');
      expect(syncedHead.primary_assignment?.manager_id).toBe(kadivAkademikEmp.id);
      expect(syncedHead.personnel_status).toBe('Tenaga Struktural');

      // Re-saving employee assignment to organization must remove unit head ID from subordinate memberIds
      organizationService.syncEmployeeAssignmentToOrganization(syncedHead, 'ikhwan');
      const divAfter = organizationService.getDivisions('ikhwan').find((d) => d.id === 'div-2')!;
      const unitAfter = divAfter.units.find((u) => u.id === 'u-kurikulum-uji')!;
      expect(unitAfter.headName).toBe(kurikulumUnitHeadEmp.full_name);
      expect(unitAfter.memberIds).not.toContain(kurikulumUnitHeadEmp.id);
    });
  });
});
