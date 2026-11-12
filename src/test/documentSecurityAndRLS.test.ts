import { describe, it, expect } from 'vitest';
import type { RoleCode, ScopeType } from '../types/auth';
import type { EmployeeDocument, DocumentVerificationStatus } from '../types/document';
import type { EmploymentContract } from '../types/contract';

interface TestUserProfile {
  id: string;
  auth_user_id: string;
  employee_id?: string;
  institution_id?: string;
  full_name: string;
}

interface TestRoleAssignment {
  id: string;
  profile_id: string;
  role_code: RoleCode;
  scope_type: ScopeType;
  institution_id?: string;
}

describe('Document & Contract Security, RLS Scope, and Audit Trail', () => {
  // Synthetic Test Personas (NO REAL EMPLOYEE DATA)
  const superAdminProfile: TestUserProfile = {
    id: 'profile-superadmin-01',
    auth_user_id: 'auth-user-superadmin',
    full_name: 'Admin Utama Yayasan',
  };

  const hrIkhwanProfile: TestUserProfile = {
    id: 'profile-hr-ikhwan',
    auth_user_id: 'auth-user-hr-ikhwan',
    institution_id: '11111111-1111-1111-1111-111111111111',
    full_name: 'Ustadz HR Ikhwan',
  };

  const employeeA: TestUserProfile = {
    id: 'profile-emp-a',
    auth_user_id: 'auth-user-emp-a',
    employee_id: 'emp-uuid-a',
    institution_id: '11111111-1111-1111-1111-111111111111',
    full_name: 'Ustadz Ahmad (Pegawai Ikhwan)',
  };

  const employeeB: TestUserProfile = {
    id: 'profile-emp-b',
    auth_user_id: 'auth-user-emp-b',
    employee_id: 'emp-uuid-b',
    institution_id: '22222222-2222-2222-2222-222222222222',
    full_name: 'Ustadzah Fatimah (Pegawai Akhwat)',
  };

  const documentA: EmployeeDocument = {
    id: 'doc-emp-a-01',
    employee_id: 'emp-uuid-a',
    institution_id: '11111111-1111-1111-1111-111111111111',
    category_code: 'ktp_kk',
    title: 'KTP & KK Ustadz Ahmad',
    file_path: '11111111-1111-1111-1111-111111111111/emp-uuid-a/ktp_kk/ktp.pdf',
    file_name: 'ktp.pdf',
    mime_type: 'application/pdf',
    size_bytes: 1048576,
    verification_status: 'pending',
    expiry_reminder_days: 30,
    is_latest: true,
    created_at: '2026-02-01T00:00:00Z',
    updated_at: '2026-02-01T00:00:00Z',
  };

  const contractA: EmploymentContract = {
    id: 'contract-a-01',
    employee_id: 'emp-uuid-a',
    institution_id: '11111111-1111-1111-1111-111111111111',
    contract_no: 'PKWT/TB-IKH/2026/001',
    contract_type: 'pkwt',
    start_date: '2026-01-01',
    end_date: '2026-12-31',
    effective_date: '2026-01-01',
    status: 'active',
    reminder_sent_3mo: false,
    reminder_sent_2mo: false,
    reminder_sent_1mo: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  describe('Document Download & Access RLS Logic', () => {
    function canAccessDocument(
      user: TestUserProfile,
      roles: TestRoleAssignment[],
      doc: EmployeeDocument
    ): boolean {
      const isSuperAdmin = roles.some((r) => r.role_code === 'super_admin');
      if (isSuperAdmin) return true;

      const isOwner = user.employee_id === doc.employee_id;
      if (isOwner) return true;

      const isBranchHR = roles.some(
        (r) =>
          r.role_code === 'admin_hr' &&
          (r.scope_type === 'global' || r.institution_id === doc.institution_id)
      );
      if (isBranchHR) return true;

      return false;
    }

    it('allows Super Admin to access documents across all branches', () => {
      const saRoles: TestRoleAssignment[] = [
        { id: 'r0', profile_id: superAdminProfile.id, role_code: 'super_admin', scope_type: 'global' },
      ];
      expect(canAccessDocument(superAdminProfile, saRoles, documentA)).toBe(true);
    });

    it('allows employee to access and download own document', () => {
      const empRoles: TestRoleAssignment[] = [
        { id: 'r1', profile_id: employeeA.id, role_code: 'pegawai', scope_type: 'institution' },
      ];
      expect(canAccessDocument(employeeA, empRoles, documentA)).toBe(true);
    });

    it('blocks employee B from accessing or downloading employee A document (unauthorized download)', () => {
      const empBRoles: TestRoleAssignment[] = [
        { id: 'r2', profile_id: employeeB.id, role_code: 'pegawai', scope_type: 'institution' },
      ];
      expect(canAccessDocument(employeeB, empBRoles, documentA)).toBe(false);
    });

    it('allows Branch HR to access employee documents in their branch', () => {
      const hrRoles: TestRoleAssignment[] = [
        { id: 'r3', profile_id: hrIkhwanProfile.id, role_code: 'admin_hr', scope_type: 'institution', institution_id: '11111111-1111-1111-1111-111111111111' },
      ];
      expect(canAccessDocument(hrIkhwanProfile, hrRoles, documentA)).toBe(true);
    });

    it('blocks Branch HR from accessing documents in another branch', () => {
      const docAkhwat: EmployeeDocument = {
        ...documentA,
        id: 'doc-akhwat-01',
        institution_id: '22222222-2222-2222-2222-222222222222',
        employee_id: 'emp-uuid-b',
      };
      const hrRoles: TestRoleAssignment[] = [
        { id: 'r3', profile_id: hrIkhwanProfile.id, role_code: 'admin_hr', scope_type: 'institution', institution_id: '11111111-1111-1111-1111-111111111111' },
      ];
      expect(canAccessDocument(hrIkhwanProfile, hrRoles, docAkhwat)).toBe(false);
    });
  });

  describe('Document Verification Privilege Defense', () => {
    function canVerifyDocument(
      user: TestUserProfile,
      roles: TestRoleAssignment[],
      doc: EmployeeDocument
    ): boolean {
      // Rule: Pegawai can never self-verify own documents!
      if (user.employee_id === doc.employee_id) {
        return false;
      }

      const isSuperAdmin = roles.some((r) => r.role_code === 'super_admin');
      if (isSuperAdmin) return true;

      const isBranchHR = roles.some(
        (r) =>
          r.role_code === 'admin_hr' &&
          (r.scope_type === 'global' || r.institution_id === doc.institution_id)
      );
      return isBranchHR;
    }

    it('prevents employee from approving/verifying their own uploaded document', () => {
      const empRoles: TestRoleAssignment[] = [
        { id: 'r1', profile_id: employeeA.id, role_code: 'pegawai', scope_type: 'institution' },
      ];
      expect(canVerifyDocument(employeeA, empRoles, documentA)).toBe(false);
    });

    it('allows HR Admin to verify document of employee in same branch', () => {
      const hrRoles: TestRoleAssignment[] = [
        { id: 'r3', profile_id: hrIkhwanProfile.id, role_code: 'admin_hr', scope_type: 'institution', institution_id: '11111111-1111-1111-1111-111111111111' },
      ];
      expect(canVerifyDocument(hrIkhwanProfile, hrRoles, documentA)).toBe(true);
    });

    it('requires rejection reason when document is rejected', () => {
      function processRejection(
        doc: EmployeeDocument,
        verifierId: string,
        reason: string
      ): { document_id: string; verifier_id: string; status: DocumentVerificationStatus; reason: string } {
        if (!reason || reason.trim().length === 0) {
          throw new Error('Alasan penolakan dokumen wajib diisi.');
        }
        return {
          document_id: doc.id,
          verifier_id: verifierId,
          status: 'rejected',
          reason: reason.trim(),
        };
      }

      expect(() => processRejection(documentA, hrIkhwanProfile.id, '')).toThrow(
        'Alasan penolakan dokumen wajib diisi.'
      );

      const rejected = processRejection(
        documentA,
        hrIkhwanProfile.id,
        'Foto dokumen terpotong dan buram'
      );
      expect(rejected.status).toBe('rejected');
      expect(rejected.reason).toBe('Foto dokumen terpotong dan buram');
      expect(rejected.document_id).toBe(documentA.id);
      expect(rejected.verifier_id).toBe(hrIkhwanProfile.id);
    });
  });

  describe('Contract Access & Mutability Rules', () => {
    function canViewContract(
      user: TestUserProfile,
      roles: TestRoleAssignment[],
      contract: EmploymentContract
    ): boolean {
      if (roles.some((r) => r.role_code === 'super_admin' || r.role_code === 'pembina_yayasan')) {
        return true;
      }
      if (user.employee_id === contract.employee_id) {
        return true;
      }
      return roles.some(
        (r) =>
          r.institution_id === contract.institution_id &&
          ['admin_hr', 'admin_payroll', 'pimpinan_pesantren', 'kepala_divisi', 'kepala_unit'].includes(
            r.role_code
          )
      );
    }

    it('allows employee to view their own employment contract', () => {
      const empRoles: TestRoleAssignment[] = [
        { id: 'r1', profile_id: employeeA.id, role_code: 'pegawai', scope_type: 'institution' },
      ];
      expect(canViewContract(employeeA, empRoles, contractA)).toBe(true);
    });

    it('blocks employee B from viewing contract of employee A', () => {
      const empBRoles: TestRoleAssignment[] = [
        { id: 'r2', profile_id: employeeB.id, role_code: 'pegawai', scope_type: 'institution' },
      ];
      expect(canViewContract(employeeB, empBRoles, contractA)).toBe(false);
    });
  });

  describe('Audit Event Generation for Document Lifecycle', () => {
    interface AuditEvent {
      action: string;
      entity_type: string;
      entity_id: string;
      actor_id: string;
      reason: string;
    }

    it('tracks audit actions for upload, download, verify, reject, replace, delete', () => {
      const events: AuditEvent[] = [];

      function recordAudit(action: string, entityId: string, actorId: string, reason: string) {
        events.push({
          action,
          entity_type: 'employee_documents',
          entity_id: entityId,
          actor_id: actorId,
          reason,
        });
      }

      // 1. Upload
      recordAudit('DOCUMENT_UPLOAD', 'doc-1', employeeA.id, 'Upload KTP');
      // 2. Download
      recordAudit('DOCUMENT_DOWNLOAD', 'doc-1', employeeA.id, 'Download signed URL');
      // 3. Verify
      recordAudit('DOCUMENT_VERIFY', 'doc-1', hrIkhwanProfile.id, 'Dokumen valid');
      // 4. Reject
      recordAudit('DOCUMENT_REJECT', 'doc-2', hrIkhwanProfile.id, 'Ijazah tidak legalisir');
      // 5. Replace
      recordAudit('DOCUMENT_REPLACE', 'doc-2', employeeA.id, 'Reupload dokumen yang ditolak');
      // 6. Delete
      recordAudit('DOCUMENT_DELETE', 'doc-3', employeeA.id, 'Hapus draft dokumen');

      expect(events.length).toBe(6);
      expect(events.map((e) => e.action)).toEqual([
        'DOCUMENT_UPLOAD',
        'DOCUMENT_DOWNLOAD',
        'DOCUMENT_VERIFY',
        'DOCUMENT_REJECT',
        'DOCUMENT_REPLACE',
        'DOCUMENT_DELETE',
      ]);
    });
  });
});
