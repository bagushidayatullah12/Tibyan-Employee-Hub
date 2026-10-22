import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { authService } from '../modules/auth/authService';
import { canAccessInstitution } from '../modules/auth/scopeResolver';
import type { Profile, RoleAssignment, Institution } from '../types/auth';

interface AuthState {
  profile: Profile | null;
  roles: RoleAssignment[];
  institutions: Institution[];
  activeInstitution: Institution | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  // Actions
  initializeAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  switchInstitution: (institutionId: string) => boolean;
  setMockSession: (
    profile: Profile,
    roles: RoleAssignment[],
    activeInstitution: Institution
  ) => void;
  clearError: () => void;
}

// Initial default institutions (Ikhwan & Akhwat)
export const DEFAULT_INSTITUTIONS: Institution[] = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Ponpes At Tibyan Ikhwan',
    slug: 'ikhwan',
    branch_type: 'ikhwan',
    address: 'Jl. Pesantren No. 1, Kampus Ikhwan',
    phone: '+62 812-1111-2222',
    email: 'ikhwan@tibyan.sch.id',
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    name: 'Ponpes At Tibyan Akhwat',
    slug: 'akhwat',
    branch_type: 'akhwat',
    address: 'Jl. Pesantren No. 2, Kampus Akhwat',
    phone: '+62 812-3333-4444',
    email: 'akhwat@tibyan.sch.id',
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

export const useAuthStore = create<AuthState>((set, get) => ({
  profile: null,
  roles: [],
  institutions: DEFAULT_INSTITUTIONS,
  activeInstitution: DEFAULT_INSTITUTIONS[0],
  isAuthenticated: false,
  isLoading: true,
  error: null,

  initializeAuth: async () => {
    set({ isLoading: true, error: null });
    try {
      // 1. Fetch institutions
      let institutions = DEFAULT_INSTITUTIONS;
      try {
        const fetchedInstitutions = await authService.getInstitutions();
        if (fetchedInstitutions.length > 0) {
          institutions = fetchedInstitutions;
        }
      } catch {
        // Fallback to default institutions if offline/local
      }

      // 2. Check Supabase session
      const session = await authService.getSession();
      if (!session?.user) {
        set({
          profile: null,
          roles: [],
          institutions,
          activeInstitution: institutions[0],
          isAuthenticated: false,
          isLoading: false,
        });
        return;
      }

      // 3. Load profile & roles
      const profile = await authService.getProfileByAuthId(session.user.id);
      if (!profile) {
        set({
          profile: null,
          roles: [],
          institutions,
          activeInstitution: institutions[0],
          isAuthenticated: false,
          isLoading: false,
        });
        return;
      }

      const roles = await authService.getRoleAssignments(profile.id);
      const activeInst =
        institutions.find((i) => i.id === profile.institution_id) || institutions[0];

      set({
        profile,
        roles,
        institutions,
        activeInstitution: activeInst,
        isAuthenticated: true,
        isLoading: false,
      });

      // 4. Setup Auth State Listener
      supabase.auth.onAuthStateChange((_event, newSession) => {
        if (!newSession) {
          set({
            profile: null,
            roles: [],
            isAuthenticated: false,
            isLoading: false,
          });
        }
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal memuat sesi autentikasi';
      set({
        isLoading: false,
        error: message,
      });
    }
  },

  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const { user } = await authService.signInWithEmail(email, password);
      if (!user) throw new Error('Pengguna tidak ditemukan.');

      const profile = await authService.getProfileByAuthId(user.id);
      if (!profile) {
        throw new Error('Profil pegawai belum terdaftar di sistem HR.');
      }

      if (profile.status !== 'active') {
        await authService.signOut();
        throw new Error('Akun Anda sedang dinonaktifkan. Hubungi Admin HR.');
      }

      const roles = await authService.getRoleAssignments(profile.id);
      const { institutions } = get();
      const activeInst =
        institutions.find((i) => i.id === profile.institution_id) || institutions[0];

      set({
        profile,
        roles,
        activeInstitution: activeInst,
        isAuthenticated: true,
        isLoading: false,
        error: null,
      });

      // Record audit login
      await authService.logAudit({
        actor_id: profile.id,
        action: 'LOGIN_SUCCESS',
        entity_type: 'profile',
        entity_id: profile.id,
        reason: 'Pengguna berhasil masuk ke sistem',
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal melakukan login. Periksa email dan kata sandi Anda.';
      set({
        isLoading: false,
        error: message,
      });
      throw err;
    }
  },

  logout: async () => {
    const { profile } = get();
    if (profile) {
      await authService.logAudit({
        actor_id: profile.id,
        action: 'LOGOUT',
        entity_type: 'profile',
        entity_id: profile.id,
        reason: 'Pengguna keluar dari aplikasi',
      });
    }

    try {
      await authService.signOut();
    } catch {
      // Ignore network errors during signout
    }

    set({
      profile: null,
      roles: [],
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  },

  switchInstitution: (institutionId) => {
    const { profile, roles, institutions } = get();
    if (!profile) return false;

    // Verify tenant permission with scopeResolver
    const hasAccess = canAccessInstitution(roles, profile.institution_id, institutionId);
    if (!hasAccess) {
      set({ error: 'Akses ditolak: Anda tidak memiliki wewenang pada cabang ini.' });
      return false;
    }

    const target = institutions.find((i) => i.id === institutionId);
    if (target) {
      set({ activeInstitution: target, error: null });
      return true;
    }
    return false;
  },

  setMockSession: (profile, roles, activeInstitution) => {
    set({
      profile,
      roles,
      activeInstitution,
      isAuthenticated: true,
      isLoading: false,
      error: null,
    });
  },

  clearError: () => set({ error: null }),
}));
