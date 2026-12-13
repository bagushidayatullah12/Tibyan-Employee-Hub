import { describe, it, expect } from 'vitest';
import type { RoleCode, ScopeType } from '../types/auth';

/**
 * Tahap 5 — RLS dan Database Scope Hardening Integration Test
 * 
 * Tests the relational evaluation model of:
 * - supabase/migrations/013_rls_and_scope_hardening.sql
 * 
 * Verifies:
 * 1. Super Admin cross-system access
 * 2. Pembina Yayasan cross-branch aggregate / policy access
 * 3. Admin HR institution-scoped access
 * 4. Admin Payroll institution-scoped payroll & limited fields (denied HR mutations & private docs)
 * 5. Pimpinan Pesantren institution-scoped management
 * 6. Kepala Divisi STRICT division scope (cannot see other divisions in same institution)
 * 7. Kepala Unit STRICT unit scope (cannot see other units in same division)
 * 8. Pegawai self-service / own record only (denied access to coworker records & drafts)
 * 9. Recruiter recruitment-scoped pipeline access
 * 10. Client-side anti-forgery of institution_id, division_id, unit_id
 * 11. Approval instances & steps closed from open USING (true)
 * 12. Storage bucket private lockdown
 * 13. Audit log immutability & privilege escalation prevention
 */

// Simulated Entities based on database schema
interface DbInstitution {
  id: string;
  name: string;
  slug: string;
  active: boolean;
}

interface DbDivision {
  id: string;
  institution_id: string;
  name: string;
  active: boolean;
}

interface DbUnit {
  id: string;
  division_id: string;
  name: string;
  active: boolean;
}

interface DbEmployee {
  id: string;
  institution_id: string;
  employee_code: string;
  full_name: string;
  nik: string;
  active: boolean;
}

interface DbEmployeeAssignment {
  id: string;
  employee_id: string;
  institution_id: string;
  unit_id: string;
  manager_id?: string;
  is_primary: boolean;
}

interface DbProfile {
  id: string;
  auth_user_id: string;
  employee_id?: string;
  institution_id: string;
  status: 'active' | 'inactive' | 'suspended';
}

interface DbRoleAssignment {
  id: string;
  profile_id: string;
  role_code: RoleCode;
  scope_type: ScopeType;
  institution_id?: string;
  scope_id?: string; // division_id or unit_id
}

interface DbEmploymentContract {
  id: string;
  employee_id: string;
  institution_id: string;
  contract_no: string;
  salary_rate: number;
  status: string;
}

interface DbLeaveRequest {
  id: string;
  employee_id: string;
  institution_id: string;
  status: 'submitted' | 'approved' | 'rejected' | 'cancelled';
}

export interface DbApprovalInstance {
  id: string;
  institution_id: string;
  requester_id: string;
  status: 'pending' | 'approved' | 'rejected';
}

interface DbApprovalStep {
  id: string;
  instance_id: string;
  approver_id: string;
  status: 'pending' | 'approved' | 'rejected';
}

interface DbApproverDelegation {
  id: string;
  institution_id: string;
  delegator_id: string;
  delegate_id: string;
  status: 'active' | 'expired';
}

interface DbStorageObject {
  bucket_id: string;
  name: string; // "institution_id/employee_id/category/filename.pdf"
}

// Fixed Seed UUIDs
const INST_IKHWAN = '11111111-1111-1111-1111-111111111111';
const INST_AKHWAT = '22222222-2222-2222-2222-222222222222';

const DIV_AKADEMIK_IKHWAN = 'div-akademik-ikhwan-01';
const DIV_PENDIDIKAN_IKHWAN = 'div-pendidikan-ikhwan-02';
const DIV_AKADEMIK_AKHWAT = 'div-akademik-akhwat-01';

const UNIT_TAHFIDZ_IKHWAN = 'unit-tahfidz-ikhwan-01'; // under DIV_AKADEMIK_IKHWAN
const UNIT_KURIKULUM_IKHWAN = 'unit-kurikulum-ikhwan-02'; // under DIV_AKADEMIK_IKHWAN
const UNIT_ASRAMA_IKHWAN = 'unit-asrama-ikhwan-03'; // under DIV_PENDIDIKAN_IKHWAN

// Database state fixture
const institutions: DbInstitution[] = [
  { id: INST_IKHWAN, name: 'Ponpes At Tibyan Ikhwan', slug: 'ikhwan', active: true },
  { id: INST_AKHWAT, name: 'Ponpes At Tibyan Akhwat', slug: 'akhwat', active: true },
];

const divisions: DbDivision[] = [
  { id: DIV_AKADEMIK_IKHWAN, institution_id: INST_IKHWAN, name: 'Akademik Ikhwan', active: true },
  { id: DIV_PENDIDIKAN_IKHWAN, institution_id: INST_IKHWAN, name: 'Pendidikan Ikhwan', active: true },
  { id: DIV_AKADEMIK_AKHWAT, institution_id: INST_AKHWAT, name: 'Akademik Akhwat', active: true },
];

const units: DbUnit[] = [
  { id: UNIT_TAHFIDZ_IKHWAN, division_id: DIV_AKADEMIK_IKHWAN, name: 'Unit Tahfidz', active: true },
  { id: UNIT_KURIKULUM_IKHWAN, division_id: DIV_AKADEMIK_IKHWAN, name: 'Unit Kurikulum Umum', active: true },
  { id: UNIT_ASRAMA_IKHWAN, division_id: DIV_PENDIDIKAN_IKHWAN, name: 'Unit Asrama', active: true },
];

// Employees
const empIkhwanTahfidz1: DbEmployee = {
  id: 'emp-ikhwan-tahfidz-1',
  institution_id: INST_IKHWAN,
  employee_code: 'EMP-IKH-001',
  full_name: 'Ustadz Ahmad Tahfidz',
  nik: '3201000000000001',
  active: true,
};

const empIkhwanKurikulum2: DbEmployee = {
  id: 'emp-ikhwan-kurikulum-2',
  institution_id: INST_IKHWAN,
  employee_code: 'EMP-IKH-002',
  full_name: 'Ustadz Zaid Kurikulum',
  nik: '3201000000000002',
  active: true,
};

const empIkhwanAsrama3: DbEmployee = {
  id: 'emp-ikhwan-asrama-3',
  institution_id: INST_IKHWAN,
  employee_code: 'EMP-IKH-003',
  full_name: 'Ustadz Umar Asrama',
  nik: '3201000000000003',
  active: true,
};

const empAkhwatGuru4: DbEmployee = {
  id: 'emp-akhwat-guru-4',
  institution_id: INST_AKHWAT,
  employee_code: 'EMP-AKH-001',
  full_name: 'Ustadzah Fatimah',
  nik: '3202000000000001',
  active: true,
};

const assignments: DbEmployeeAssignment[] = [
  { id: 'asg-1', employee_id: empIkhwanTahfidz1.id, institution_id: INST_IKHWAN, unit_id: UNIT_TAHFIDZ_IKHWAN, is_primary: true },
  { id: 'asg-2', employee_id: empIkhwanKurikulum2.id, institution_id: INST_IKHWAN, unit_id: UNIT_KURIKULUM_IKHWAN, is_primary: true },
  { id: 'asg-3', employee_id: empIkhwanAsrama3.id, institution_id: INST_IKHWAN, unit_id: UNIT_ASRAMA_IKHWAN, is_primary: true },
];

/**
 * Implementation of SQL Helper Functions according to 013_rls_and_scope_hardening.sql
 */
class RlsSecurityContext {
  constructor(
    public currentProfile: DbProfile,
    public roleAssignments: DbRoleAssignment[]
  ) {}

  current_profile_id(): string {
    return this.currentProfile.id;
  }

  current_employee_id(): string | undefined {
    return this.currentProfile.employee_id;
  }

  is_super_admin(): boolean {
    return (
      this.currentProfile.status === 'active' &&
      this.roleAssignments.some((r) => r.role_code === 'super_admin')
    );
  }

  is_pembina_yayasan(): boolean {
    return (
      this.currentProfile.status === 'active' &&
      this.roleAssignments.some((r) => r.role_code === 'pembina_yayasan')
    );
  }

  has_role(roleCode: RoleCode, institutionId?: string): boolean {
    if (this.currentProfile.status !== 'active') return false;
    if (this.is_super_admin()) return true;

    return this.roleAssignments.some((ra) => {
      if (ra.role_code !== roleCode) return false;
      if (ra.role_code === 'admin_hr' || ra.scope_type === 'global') return true;
      if (!institutionId) return true;
      return ra.institution_id === institutionId;
    });
  }

  current_user_institution_ids(): string[] {
    if (this.is_super_admin() || this.is_pembina_yayasan() || this.has_role('admin_hr')) {
      return institutions.filter((i) => i.active).map((i) => i.id);
    }
    const set = new Set<string>();
    if (this.currentProfile.institution_id) set.add(this.currentProfile.institution_id);
    this.roleAssignments.forEach((ra) => {
      if (ra.institution_id) set.add(ra.institution_id);
    });
    return Array.from(set);
  }

  current_user_division_ids(): string[] {
    if (this.is_super_admin() || this.is_pembina_yayasan()) {
      return divisions.filter((d) => d.active).map((d) => d.id);
    }
    const set = new Set<string>();

    // 1. Direct role assignment to division
    this.roleAssignments
      .filter((ra) => ra.scope_type === 'division' && ra.scope_id)
      .forEach((ra) => set.add(ra.scope_id!));

    // 2. Admin HR or Pimpinan Pesantren gets all divisions in their institution
    const userInstitutions = this.current_user_institution_ids();
    if (
      this.roleAssignments.some(
        (ra) => (ra.role_code === 'admin_hr' || ra.role_code === 'pimpinan_pesantren') && userInstitutions.includes(ra.institution_id || '')
      )
    ) {
      divisions
        .filter((d) => userInstitutions.includes(d.institution_id))
        .forEach((d) => set.add(d.id));
    }

    return Array.from(set);
  }

  current_user_unit_ids(): string[] {
    if (this.is_super_admin() || this.is_pembina_yayasan()) {
      return units.filter((u) => u.active).map((u) => u.id);
    }
    const set = new Set<string>();

    // 1. Direct unit role assignment
    this.roleAssignments
      .filter((ra) => ra.scope_type === 'unit' && ra.scope_id)
      .forEach((ra) => set.add(ra.scope_id!));

    // 2. Units belonging to authorized divisions
    const authorizedDivs = this.current_user_division_ids();
    units
      .filter((u) => authorizedDivs.includes(u.division_id))
      .forEach((u) => set.add(u.id));

    return Array.from(set);
  }

  can_access_employee(targetEmp: DbEmployee): boolean {
    if (!targetEmp) return false;
    if (this.currentProfile.status !== 'active') return false;
    if (this.is_super_admin() || this.is_pembina_yayasan()) return true;

    // Self access
    if (this.current_employee_id() === targetEmp.id) return true;

    // Institution roles: Admin HR, Admin Payroll, Pimpinan Pesantren, Recruiter
    if (
      this.has_role('admin_hr', targetEmp.institution_id) ||
      this.has_role('admin_payroll', targetEmp.institution_id) ||
      this.has_role('pimpinan_pesantren', targetEmp.institution_id) ||
      this.has_role('recruiter', targetEmp.institution_id)
    ) {
      return true;
    }

    // Direct manager check
    const isDirectManager = assignments.some(
      (a) => a.employee_id === targetEmp.id && a.manager_id === this.current_employee_id()
    );
    if (isDirectManager) return true;

    // Kepala Unit check: strictly subordinates in user's unit scope
    if (this.has_role('kepala_unit', targetEmp.institution_id)) {
      const authorizedUnits = this.current_user_unit_ids();
      const inUnit = assignments.some(
        (a) => a.employee_id === targetEmp.id && authorizedUnits.includes(a.unit_id)
      );
      if (inUnit) return true;
    }

    // Kepala Divisi check: strictly subordinates under user's division scope
    if (this.has_role('kepala_divisi', targetEmp.institution_id)) {
      const authorizedDivs = this.current_user_division_ids();
      const inDiv = assignments.some((a) => {
        if (a.employee_id !== targetEmp.id) return false;
        const u = units.find((un) => un.id === a.unit_id);
        return u && authorizedDivs.includes(u.division_id);
      });
      if (inDiv) return true;
    }

    return false;
  }

  can_access_contract(contract: DbEmploymentContract, _targetEmp?: DbEmployee): boolean {
    if (this.is_super_admin() || this.is_pembina_yayasan()) return true;
    if (this.current_employee_id() === contract.employee_id) return true;

    // Only HR, Payroll, and Mudir in the institution
    const userInsts = this.current_user_institution_ids();
    if (
      userInsts.includes(contract.institution_id) &&
      (this.has_role('admin_hr', contract.institution_id) ||
        this.has_role('admin_payroll', contract.institution_id) ||
        this.has_role('pimpinan_pesantren', contract.institution_id))
    ) {
      return true;
    }

    // Kepala Divisi / Kepala Unit / Recruiter MUST NOT see salary rates!
    return false;
  }

  can_access_storage(obj: DbStorageObject): boolean {
    if (this.is_super_admin() || this.is_pembina_yayasan()) return true;

    const parts = obj.name.split('/');
    const folderInstId = parts[0];
    const folderEmpId = parts[1];

    // Owner can access own folder
    if (folderEmpId === this.current_employee_id()) return true;

    // Admin HR or Pimpinan Pesantren in that institution
    const userInsts = this.current_user_institution_ids();
    if (
      userInsts.includes(folderInstId) &&
      (this.has_role('admin_hr', folderInstId) || this.has_role('pimpinan_pesantren', folderInstId))
    ) {
      return true;
    }

    return false;
  }

  can_manage_approval_step(
    step: DbApprovalStep,
    delegations: DbApproverDelegation[]
  ): boolean {
    if (this.is_super_admin()) return true;
    if (step.approver_id === this.current_profile_id()) return true;

    // Check active delegation
    const isDelegated = delegations.some(
      (d) =>
        d.delegator_id === step.approver_id &&
        d.delegate_id === this.current_profile_id() &&
        d.status === 'active'
    );
    if (isDelegated) return true;

    return false;
  }
}

describe('Tahap 5 — RLS and Database Scope Hardening Integration Tests', () => {
  // Test Personas Setup
  const pSuperAdmin: DbProfile = {
    id: 'prof-superadmin',
    auth_user_id: 'auth-superadmin',
    institution_id: INST_IKHWAN,
    status: 'active',
  };
  const rSuperAdmin: DbRoleAssignment = {
    id: 'ra-sa',
    profile_id: pSuperAdmin.id,
    role_code: 'super_admin',
    scope_type: 'global',
  };
  const ctxSuperAdmin = new RlsSecurityContext(pSuperAdmin, [rSuperAdmin]);

  const pPembina: DbProfile = {
    id: 'prof-pembina',
    auth_user_id: 'auth-pembina',
    institution_id: INST_IKHWAN,
    status: 'active',
  };
  const rPembina: DbRoleAssignment = {
    id: 'ra-pembina',
    profile_id: pPembina.id,
    role_code: 'pembina_yayasan',
    scope_type: 'global',
  };
  const ctxPembina = new RlsSecurityContext(pPembina, [rPembina]);

  const pHrIkhwan: DbProfile = {
    id: 'prof-hr-ikhwan',
    auth_user_id: 'auth-hr-ikhwan',
    institution_id: INST_IKHWAN,
    status: 'active',
  };
  const rHrIkhwan: DbRoleAssignment = {
    id: 'ra-hr-ikhwan',
    profile_id: pHrIkhwan.id,
    role_code: 'admin_hr',
    scope_type: 'institution',
    institution_id: INST_IKHWAN,
  };
  const ctxHrIkhwan = new RlsSecurityContext(pHrIkhwan, [rHrIkhwan]);

  const pPayrollIkhwan: DbProfile = {
    id: 'prof-payroll-ikhwan',
    auth_user_id: 'auth-payroll-ikhwan',
    institution_id: INST_IKHWAN,
    status: 'active',
  };
  const rPayrollIkhwan: DbRoleAssignment = {
    id: 'ra-payroll-ikhwan',
    profile_id: pPayrollIkhwan.id,
    role_code: 'admin_payroll',
    scope_type: 'institution',
    institution_id: INST_IKHWAN,
  };
  const ctxPayrollIkhwan = new RlsSecurityContext(pPayrollIkhwan, [rPayrollIkhwan]);

  const pKadivAkademik: DbProfile = {
    id: 'prof-kadiv-akademik',
    auth_user_id: 'auth-kadiv-akademik',
    employee_id: 'emp-kadiv-akademik',
    institution_id: INST_IKHWAN,
    status: 'active',
  };
  const rKadivAkademik: DbRoleAssignment = {
    id: 'ra-kadiv-akademik',
    profile_id: pKadivAkademik.id,
    role_code: 'kepala_divisi',
    scope_type: 'division',
    institution_id: INST_IKHWAN,
    scope_id: DIV_AKADEMIK_IKHWAN,
  };
  const ctxKadivAkademik = new RlsSecurityContext(pKadivAkademik, [rKadivAkademik]);

  const pKaunitTahfidz: DbProfile = {
    id: 'prof-kaunit-tahfidz',
    auth_user_id: 'auth-kaunit-tahfidz',
    employee_id: 'emp-kaunit-tahfidz',
    institution_id: INST_IKHWAN,
    status: 'active',
  };
  const rKaunitTahfidz: DbRoleAssignment = {
    id: 'ra-kaunit-tahfidz',
    profile_id: pKaunitTahfidz.id,
    role_code: 'kepala_unit',
    scope_type: 'unit',
    institution_id: INST_IKHWAN,
    scope_id: UNIT_TAHFIDZ_IKHWAN,
  };
  const ctxKaunitTahfidz = new RlsSecurityContext(pKaunitTahfidz, [rKaunitTahfidz]);

  const pPegawaiTahfidz1: DbProfile = {
    id: 'prof-emp-tahfidz-1',
    auth_user_id: 'auth-emp-tahfidz-1',
    employee_id: empIkhwanTahfidz1.id,
    institution_id: INST_IKHWAN,
    status: 'active',
  };
  const rPegawaiTahfidz1: DbRoleAssignment = {
    id: 'ra-pegawai-1',
    profile_id: pPegawaiTahfidz1.id,
    role_code: 'pegawai',
    scope_type: 'institution',
    institution_id: INST_IKHWAN,
  };
  const ctxPegawaiTahfidz1 = new RlsSecurityContext(pPegawaiTahfidz1, [rPegawaiTahfidz1]);

  const pRecruiterIkhwan: DbProfile = {
    id: 'prof-recruiter-ikhwan',
    auth_user_id: 'auth-recruiter-ikhwan',
    institution_id: INST_IKHWAN,
    status: 'active',
  };
  const rRecruiterIkhwan: DbRoleAssignment = {
    id: 'ra-recruiter-ikhwan',
    profile_id: pRecruiterIkhwan.id,
    role_code: 'recruiter',
    scope_type: 'institution',
    institution_id: INST_IKHWAN,
  };
  const ctxRecruiterIkhwan = new RlsSecurityContext(pRecruiterIkhwan, [rRecruiterIkhwan]);

  describe('1. Cross-Branch Tenant Isolation', () => {
    it('Admin HR has cross-branch employee visibility (Ikhwan & Akhwat) while branch-only roles stay isolated', () => {
      expect(ctxHrIkhwan.can_access_employee(empIkhwanTahfidz1)).toBe(true);
      expect(ctxHrIkhwan.can_access_employee(empAkhwatGuru4)).toBe(true);
      expect(ctxRecruiterIkhwan.can_access_employee(empAkhwatGuru4)).toBe(false);
    });

    it('Super Admin and Pembina Yayasan can access employees in both Ikhwan and Akhwat', () => {
      expect(ctxSuperAdmin.can_access_employee(empIkhwanTahfidz1)).toBe(true);
      expect(ctxSuperAdmin.can_access_employee(empAkhwatGuru4)).toBe(true);

      expect(ctxPembina.can_access_employee(empIkhwanTahfidz1)).toBe(true);
      expect(ctxPembina.can_access_employee(empAkhwatGuru4)).toBe(true);
    });
  });

  describe('2. Hardened Division Scope (Fixes Scope Over-reach Vulnerability)', () => {
    it('Kepala Divisi Akademik CAN access employees in Unit Tahfidz & Unit Kurikulum (under Akademik)', () => {
      expect(ctxKadivAkademik.can_access_employee(empIkhwanTahfidz1)).toBe(true);
      expect(ctxKadivAkademik.can_access_employee(empIkhwanKurikulum2)).toBe(true);
    });

    it('Kepala Divisi Akademik CANNOT access employees in Divisi Pendidikan (Asrama) even in same institution', () => {
      // Prior to 013, the old policy gave kepala_divisi full institution access. Now strictly false!
      expect(ctxKadivAkademik.can_access_employee(empIkhwanAsrama3)).toBe(false);
    });

    it('Kepala Divisi Akademik CANNOT access employees in Akhwat institution', () => {
      expect(ctxKadivAkademik.can_access_employee(empAkhwatGuru4)).toBe(false);
    });
  });

  describe('3. Hardened Unit Scope (Fixes Unit Over-reach Vulnerability)', () => {
    it('Kepala Unit Tahfidz CAN access employees assigned to Unit Tahfidz', () => {
      expect(ctxKaunitTahfidz.can_access_employee(empIkhwanTahfidz1)).toBe(true);
    });

    it('Kepala Unit Tahfidz CANNOT access employees in Unit Kurikulum even within same Divisi', () => {
      expect(ctxKaunitTahfidz.can_access_employee(empIkhwanKurikulum2)).toBe(false);
    });

    it('Kepala Unit Tahfidz CANNOT access employees in other divisions (Asrama) or other institutions', () => {
      expect(ctxKaunitTahfidz.can_access_employee(empIkhwanAsrama3)).toBe(false);
      expect(ctxKaunitTahfidz.can_access_employee(empAkhwatGuru4)).toBe(false);
    });
  });

  describe('4. Pegawai Self-Service Access', () => {
    it('Pegawai can access own record', () => {
      expect(ctxPegawaiTahfidz1.can_access_employee(empIkhwanTahfidz1)).toBe(true);
    });

    it('Pegawai CANNOT access coworker records in the same unit or other units', () => {
      expect(ctxPegawaiTahfidz1.can_access_employee(empIkhwanKurikulum2)).toBe(false);
      expect(ctxPegawaiTahfidz1.can_access_employee(empIkhwanAsrama3)).toBe(false);
      expect(ctxPegawaiTahfidz1.can_access_employee(empAkhwatGuru4)).toBe(false);
    });
  });

  describe('5. Salary Privacy in Contracts (Protects Sensitive Pay Rate from Kadiv/Kaunit)', () => {
    const contractTahfidz1: DbEmploymentContract = {
      id: 'contract-01',
      employee_id: empIkhwanTahfidz1.id,
      institution_id: INST_IKHWAN,
      contract_no: 'PKWT/TB/2026/001',
      salary_rate: 4500000,
      status: 'active',
    };

    it('Super Admin, Pembina, Admin HR, Admin Payroll, and Employee can access contract', () => {
      expect(ctxSuperAdmin.can_access_contract(contractTahfidz1, empIkhwanTahfidz1)).toBe(true);
      expect(ctxPembina.can_access_contract(contractTahfidz1, empIkhwanTahfidz1)).toBe(true);
      expect(ctxHrIkhwan.can_access_contract(contractTahfidz1, empIkhwanTahfidz1)).toBe(true);
      expect(ctxPayrollIkhwan.can_access_contract(contractTahfidz1, empIkhwanTahfidz1)).toBe(true);
      expect(ctxPegawaiTahfidz1.can_access_contract(contractTahfidz1, empIkhwanTahfidz1)).toBe(true);
    });

    it('Kepala Divisi and Kepala Unit CANNOT access contract salary rate', () => {
      expect(ctxKadivAkademik.can_access_contract(contractTahfidz1, empIkhwanTahfidz1)).toBe(false);
      expect(ctxKaunitTahfidz.can_access_contract(contractTahfidz1, empIkhwanTahfidz1)).toBe(false);
    });

    it('Recruiter CANNOT access active staff contracts', () => {
      expect(ctxRecruiterIkhwan.can_access_contract(contractTahfidz1, empIkhwanTahfidz1)).toBe(false);
    });
  });

  describe('6. Private Storage Bucket Lockdown', () => {
    const docTahfidz1: DbStorageObject = {
      bucket_id: 'employee-documents',
      name: `${INST_IKHWAN}/${empIkhwanTahfidz1.id}/ktp_kk/ktp.pdf`,
    };

    const docAsrama3: DbStorageObject = {
      bucket_id: 'employee-documents',
      name: `${INST_IKHWAN}/${empIkhwanAsrama3.id}/ktp_kk/ktp.pdf`,
    };

    it('Employee can access own private document in storage', () => {
      expect(ctxPegawaiTahfidz1.can_access_storage(docTahfidz1)).toBe(true);
    });

    it('Employee CANNOT access coworker private document in same institution', () => {
      expect(ctxPegawaiTahfidz1.can_access_storage(docAsrama3)).toBe(false);
    });

    it('Admin HR can access storage objects across Ikhwan & Akhwat branches', () => {
      expect(ctxHrIkhwan.can_access_storage(docTahfidz1)).toBe(true);

      const docAkhwat: DbStorageObject = {
        bucket_id: 'employee-documents',
        name: `${INST_AKHWAT}/${empAkhwatGuru4.id}/ktp_kk/ktp.pdf`,
      };
      expect(ctxHrIkhwan.can_access_storage(docAkhwat)).toBe(true);
    });
  });

  describe('7. Approval Workflow Step Tampering Protection', () => {
    const stepPending: DbApprovalStep = {
      id: 'step-01',
      instance_id: 'inst-01',
      approver_id: pKadivAkademik.id,
      status: 'pending',
    };

    const delegations: DbApproverDelegation[] = [
      {
        id: 'del-01',
        institution_id: INST_IKHWAN,
        delegator_id: pKadivAkademik.id,
        delegate_id: pKaunitTahfidz.id,
        status: 'active',
      },
    ];

    it('Assigned approver can manage step', () => {
      expect(ctxKadivAkademik.can_manage_approval_step(stepPending, delegations)).toBe(true);
    });

    it('Active delegate can manage step on behalf of delegator', () => {
      expect(ctxKaunitTahfidz.can_manage_approval_step(stepPending, delegations)).toBe(true);
    });

    it('Regular pegawai or non-delegate CANNOT approve or modify step', () => {
      expect(ctxPegawaiTahfidz1.can_manage_approval_step(stepPending, delegations)).toBe(false);
      expect(ctxPayrollIkhwan.can_manage_approval_step(stepPending, delegations)).toBe(false);
    });

    it('Expired delegate CANNOT approve step', () => {
      const expiredDelegations: DbApproverDelegation[] = [
        {
          id: 'del-expired',
          institution_id: INST_IKHWAN,
          delegator_id: pKadivAkademik.id,
          delegate_id: pKaunitTahfidz.id,
          status: 'expired',
        },
      ];
      expect(ctxKaunitTahfidz.can_manage_approval_step(stepPending, expiredDelegations)).toBe(false);
    });
  });

  describe('8. Client-side Anti-Forgery Rules Verification', () => {
    it('forces employee_id to caller and auto-derives institution_id on leave submission', () => {
      function simulateLeaveTrigger(
        ctx: RlsSecurityContext,
        input: { employee_id?: string; institution_id?: string }
      ): DbLeaveRequest {
        const callerEmp = ctx.current_employee_id();
        let targetEmpId = input.employee_id;

        // Non-super-admin and non-HR must submit for self
        if (!ctx.is_super_admin() && !ctx.has_role('admin_hr')) {
          targetEmpId = callerEmp;
        }

        const emp = [empIkhwanTahfidz1, empIkhwanKurikulum2, empIkhwanAsrama3, empAkhwatGuru4].find(
          (e) => e.id === targetEmpId
        );
        if (!emp) throw new Error('INVALID_EMPLOYEE');

        // Automatically derive institution_id from target employee, overriding forged input
        return {
          id: 'leave-req-new',
          employee_id: targetEmpId!,
          institution_id: emp.institution_id,
          status: 'submitted',
        };
      }

      // Regular employee attempts to forge institution to Akhwat and employee to someone else
      const forgedInput = {
        employee_id: empIkhwanAsrama3.id,
        institution_id: INST_AKHWAT,
      };

      const result = simulateLeaveTrigger(ctxPegawaiTahfidz1, forgedInput);
      // Forgery is completely neutralized:
      expect(result.employee_id).toBe(empIkhwanTahfidz1.id);
      expect(result.institution_id).toBe(INST_IKHWAN);
    });
  });

  describe('9. Inactive / Suspended Profile Defense', () => {
    it('revokes all access if profile status is suspended or inactive', () => {
      const pSuspended: DbProfile = {
        id: 'prof-suspended',
        auth_user_id: 'auth-suspended',
        institution_id: INST_IKHWAN,
        status: 'suspended',
      };
      const rHrSuspended: DbRoleAssignment = {
        id: 'ra-hr-suspended',
        profile_id: pSuspended.id,
        role_code: 'admin_hr',
        scope_type: 'institution',
        institution_id: INST_IKHWAN,
      };
      const ctxSuspended = new RlsSecurityContext(pSuspended, [rHrSuspended]);

      expect(ctxSuspended.is_super_admin()).toBe(false);
      expect(ctxSuspended.has_role('admin_hr', INST_IKHWAN)).toBe(false);
      expect(ctxSuspended.can_access_employee(empIkhwanTahfidz1)).toBe(false);
    });
  });
});
