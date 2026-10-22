import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { authService } from '../modules/auth/authService';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import type { Profile, RoleAssignment } from '../types/auth';

const IKHWAN_ID = DEFAULT_INSTITUTIONS[0].id;
const AKHWAT_ID = DEFAULT_INSTITUTIONS[1].id;

describe('useAuthStore (Tahap 2: Session & Auth Flow)', () => {
  const mockProfilePegawai: Profile = {
    id: 'usr-1',
    auth_user_id: 'auth-1',
    institution_id: IKHWAN_ID,
    full_name: 'Ustadz Zaid',
    email: 'zaid@tibyan.sch.id',
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'light',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const mockPegawaiRole: RoleAssignment = {
    id: 'ra-1',
    profile_id: 'usr-1',
    role_id: 'r-1',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    institution_id: IKHWAN_ID,
    scope_type: 'institution',
    created_at: new Date().toISOString(),
  };

  const mockAdminHrRole: RoleAssignment = {
    id: 'ra-hr',
    profile_id: 'usr-hr',
    role_id: 'r-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    institution_id: IKHWAN_ID,
    scope_type: 'institution',
    created_at: new Date().toISOString(),
  };

  const mockSuperAdminRole: RoleAssignment = {
    id: 'ra-2',
    profile_id: 'usr-super',
    role_id: 'r-super',
    role_code: 'super_admin',
    role_name: 'Super Admin',
    institution_id: null,
    scope_type: 'global',
    created_at: new Date().toISOString(),
  };

  beforeEach(() => {
    vi.spyOn(authService, 'logAudit').mockResolvedValue(undefined);
    vi.spyOn(authService, 'signOut').mockResolvedValue(undefined);
    if (typeof window !== 'undefined') {
      sessionStorage.clear();
    }
    useUIStore.setState({ activeViewMode: 'admin' });
    useAuthStore.setState({
      profile: null,
      roles: [],
      institutions: DEFAULT_INSTITUTIONS,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  });

  it('mengatur sesi mock pegawai dan otomatis menyinkronkan shellKind serta primaryDashboard ke employee', () => {
    useAuthStore
      .getState()
      .setMockSession(mockProfilePegawai, [mockPegawaiRole], DEFAULT_INSTITUTIONS[0]);

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.profile?.full_name).toBe('Ustadz Zaid');
    expect(state.roles.length).toBe(1);
    expect(state.activeInstitution?.id).toBe(IKHWAN_ID);
    expect(state.primaryDashboard).toBe('employee');
    expect(state.shellKind).toBe('employee');

    // UI Store presentation mode must sync to 'employee'
    expect(useUIStore.getState().activeViewMode).toBe('employee');
  });

  it('mengatur sesi mock admin hr dan otomatis menyinkronkan shellKind ke admin dan dashboard ke hr', () => {
    const hrProfile = { ...mockProfilePegawai, id: 'usr-hr' };
    useAuthStore
      .getState()
      .setMockSession(hrProfile, [mockAdminHrRole], DEFAULT_INSTITUTIONS[0]);

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.primaryDashboard).toBe('hr');
    expect(state.shellKind).toBe('admin');
    expect(useUIStore.getState().activeViewMode).toBe('admin');
  });

  it('menolak akun mock jika profil tidak aktif (inactive/suspended)', () => {
    const inactiveProfile: Profile = {
      ...mockProfilePegawai,
      status: 'suspended',
    };

    useAuthStore
      .getState()
      .setMockSession(inactiveProfile, [mockPegawaiRole], DEFAULT_INSTITUTIONS[0]);

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.profile).toBeNull();
    expect(state.error).toContain('tidak aktif');
  });

  it('melakukan logout, membersihkan sessionStorage, dan mereset view mode ke employee', async () => {
    useAuthStore
      .getState()
      .setMockSession(mockProfilePegawai, [mockPegawaiRole], DEFAULT_INSTITUTIONS[0]);

    await useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.profile).toBeNull();
    expect(state.roles).toEqual([]);
    expect(state.primaryDashboard).toBe('employee');
    expect(state.shellKind).toBe('employee');
    expect(useUIStore.getState().activeViewMode).toBe('employee');
    expect(sessionStorage.getItem('tibyan_demo_session')).toBeNull();
  });

  describe('Tenant Switching Security', () => {
    it('Super Admin bebas berpindah cabang antara Ikhwan dan Akhwat', () => {
      const superProfile: Profile = {
        ...mockProfilePegawai,
        id: 'usr-super',
      };

      useAuthStore
        .getState()
        .setMockSession(superProfile, [mockSuperAdminRole], DEFAULT_INSTITUTIONS[0]);

      // Pindah ke Akhwat
      const success = useAuthStore.getState().switchInstitution(AKHWAT_ID);
      expect(success).toBe(true);
      expect(useAuthStore.getState().activeInstitution?.id).toBe(AKHWAT_ID);
      expect(useAuthStore.getState().error).toBeNull();

      // Pindah kembali ke Ikhwan
      const successBack = useAuthStore.getState().switchInstitution(IKHWAN_ID);
      expect(successBack).toBe(true);
      expect(useAuthStore.getState().activeInstitution?.id).toBe(IKHWAN_ID);
    });

    it('Pegawai Ikhwan DITOLAK saat mencoba berpindah ke cabang Akhwat', () => {
      useAuthStore
        .getState()
        .setMockSession(mockProfilePegawai, [mockPegawaiRole], DEFAULT_INSTITUTIONS[0]);

      // Coba pindah ke Akhwat
      const success = useAuthStore.getState().switchInstitution(AKHWAT_ID);
      expect(success).toBe(false);
      expect(useAuthStore.getState().activeInstitution?.id).toBe(IKHWAN_ID);
      expect(useAuthStore.getState().error).toContain('Akses ditolak');
    });
  });

  describe('10 Demo Role Fixtures (DEMO_USERS)', () => {
    it('memastikan semua 10 role memiliki demo fixture yang lengkap dan valid', () => {
      const requiredRoleCodes = [
        'super_admin',
        'pembina_yayasan',
        'admin_hr',
        'admin_payroll',
        'pimpinan_pesantren',
        'kepala_cabang',
        'kepala_divisi',
        'kepala_unit',
        'recruiter',
        'pegawai',
      ];

      for (const roleCode of requiredRoleCodes) {
        const fixture = DEMO_USERS.find((u) => u.roleCode === roleCode);
        expect(fixture, `Fixture untuk role ${roleCode} harus ada`).toBeDefined();
        expect(fixture!.profile.status).toBe('active');
        expect(fixture!.profile.email).toContain('@tibyan.sch.id');
        expect(fixture!.roles.length).toBeGreaterThanOrEqual(1);
        expect(fixture!.roles[0].role_code).toBe(roleCode);
        expect(fixture!.targetInstitution.id).toBeDefined();
      }
    });
  });
});
