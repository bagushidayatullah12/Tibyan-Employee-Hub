import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { authService } from '../modules/auth/authService';
import type { Profile, RoleAssignment } from '../types/auth';

const IKHWAN_ID = DEFAULT_INSTITUTIONS[0].id;
const AKHWAT_ID = DEFAULT_INSTITUTIONS[1].id;

describe('useAuthStore', () => {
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
    useAuthStore.setState({
      profile: null,
      roles: [],
      institutions: DEFAULT_INSTITUTIONS,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  });

  it('mengatur sesi mock dengan benar', () => {
    useAuthStore
      .getState()
      .setMockSession(mockProfilePegawai, [mockPegawaiRole], DEFAULT_INSTITUTIONS[0]);

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.profile?.full_name).toBe('Ustadz Zaid');
    expect(state.roles.length).toBe(1);
    expect(state.activeInstitution?.id).toBe(IKHWAN_ID);
  });

  it('melakukan logout dan membersihkan session', async () => {
    useAuthStore
      .getState()
      .setMockSession(mockProfilePegawai, [mockPegawaiRole], DEFAULT_INSTITUTIONS[0]);

    await useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.profile).toBeNull();
    expect(state.roles).toEqual([]);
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
});
