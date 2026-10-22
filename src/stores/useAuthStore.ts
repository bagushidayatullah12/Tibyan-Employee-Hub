import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { authService } from '../modules/auth/authService';
import {
  canAccessInstitution,
  getPrimaryDashboard,
  getShellForRoles,
} from '../modules/auth/scopeResolver';
import { useUIStore } from './useUIStore';
import type {
  Profile,
  RoleAssignment,
  Institution,
  DashboardKind,
  ShellKind,
} from '../types/auth';

interface AuthState {
  profile: Profile | null;
  roles: RoleAssignment[];
  institutions: Institution[];
  activeInstitution: Institution | null;
  primaryDashboard: DashboardKind;
  shellKind: ShellKind;
  isAuthenticated: boolean;
  isDemoSession: boolean;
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
    address: 'Jl. Pesantren No. 1, Kampus Ikhwan At Tibyan',
    phone: '+62 812-1111-2222',
    email: 'ikhwan@tibyan.sch.id',
    active: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    name: 'Ponpes At Tibyan Akhwat',
    slug: 'akhwat',
    branch_type: 'akhwat',
    address: 'Jl. Pesantren No. 2, Kampus Akhwat At Tibyan',
    phone: '+62 812-3333-4444',
    email: 'akhwat@tibyan.sch.id',
    active: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
];

const DEMO_STORAGE_KEY = 'tibyan_demo_session';

export const useAuthStore = create<AuthState>((set, get) => ({
  profile: null,
  roles: [],
  institutions: DEFAULT_INSTITUTIONS,
  activeInstitution: DEFAULT_INSTITUTIONS[0],
  primaryDashboard: 'employee',
  shellKind: 'employee',
  isAuthenticated: false,
  isDemoSession: false,
  isLoading: true,
  error: null,

  initializeAuth: async () => {
    set({ isLoading: true, error: null });
    try {
      // 1. Fetch active institutions
      let institutions = DEFAULT_INSTITUTIONS;
      try {
        const fetchedInstitutions = await authService.getInstitutions();
        if (fetchedInstitutions.length > 0) {
          institutions = fetchedInstitutions;
        }
      } catch {
        // Fallback to default institutions if offline/local
      }

      // 2. Check real Supabase Auth session
      let session = null;
      try {
        session = await authService.getSession();
      } catch {
        // Supabase might not be reachable or configured
      }

      // 3. Process Supabase user session
      if (session?.user) {
        const profile = await authService.getProfileByAuthId(session.user.id);
        
        // Inactive / suspended defense
        if (!profile || profile.status !== 'active') {
          try {
            await authService.signOut();
          } catch {
            // ignore
          }
          set({
            profile: null,
            roles: [],
            institutions,
            activeInstitution: institutions[0],
            primaryDashboard: 'employee',
            shellKind: 'employee',
            isAuthenticated: false,
            isLoading: false,
            error: profile
              ? 'Akun Anda sedang dinonaktifkan. Hubungi Admin HR.'
              : 'Profil pegawai tidak ditemukan.',
          });
          return;
        }

        const roles = await authService.getRoleAssignments(profile.id);
        const activeInst =
          institutions.find((i) => i.id === profile.institution_id) || institutions[0];
        
        const primaryDashboard = getPrimaryDashboard(roles, profile);
        const shellKind = getShellForRoles(roles);

        // Sync UI presentation mode with user's verified role
        useUIStore.getState().setActiveViewMode(shellKind === 'employee' ? 'employee' : 'admin');

        set({
          profile,
          roles,
          institutions,
          activeInstitution: activeInst,
          primaryDashboard,
          shellKind,
          isAuthenticated: true,
          isDemoSession: false,
          isLoading: false,
          error: null,
        });

        // Setup Auth State Change Listener
        supabase.auth.onAuthStateChange((_event, newSession) => {
          if (!newSession) {
            if (typeof window !== 'undefined') {
              sessionStorage.removeItem(DEMO_STORAGE_KEY);
            }
            useUIStore.getState().setActiveViewMode('employee');
            set({
              profile: null,
              roles: [],
              primaryDashboard: 'employee',
              shellKind: 'employee',
              isAuthenticated: false,
              isLoading: false,
            });
          }
        });

        return;
      }

      // 4. In development or test: check persistent demo session
      if (typeof window !== 'undefined' && (import.meta.env.DEV || import.meta.env.MODE === 'test')) {
        const stored = sessionStorage.getItem(DEMO_STORAGE_KEY);
        if (stored) {
          try {
            const parsed = JSON.parse(stored) as {
              profile: Profile;
              roles: RoleAssignment[];
              activeInstitution: Institution;
            };

            if (parsed.profile && parsed.profile.status === 'active' && parsed.roles) {
              const primaryDashboard = getPrimaryDashboard(parsed.roles, parsed.profile);
              const shellKind = getShellForRoles(parsed.roles);

              useUIStore.getState().setActiveViewMode(shellKind === 'employee' ? 'employee' : 'admin');

              set({
                profile: parsed.profile,
                roles: parsed.roles,
                institutions,
                activeInstitution: parsed.activeInstitution || institutions[0],
                primaryDashboard,
                shellKind,
                isAuthenticated: true,
                isDemoSession: true,
                isLoading: false,
                error: null,
              });
              return;
            }
          } catch {
            sessionStorage.removeItem(DEMO_STORAGE_KEY);
          }
        }
      }

      // 5. Unauthenticated fallback
      set({
        profile: null,
        roles: [],
        institutions,
        activeInstitution: institutions[0],
        primaryDashboard: 'employee',
        shellKind: 'employee',
        isAuthenticated: false,
        isLoading: false,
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

      // Reject inactive or suspended accounts
      if (profile.status !== 'active') {
        await authService.signOut();
        throw new Error('Akun Anda sedang dinonaktifkan. Hubungi Admin HR.');
      }

      const roles = await authService.getRoleAssignments(profile.id);
      const { institutions } = get();
      const activeInst =
        institutions.find((i) => i.id === profile.institution_id) || institutions[0];

      const primaryDashboard = getPrimaryDashboard(roles, profile);
      const shellKind = getShellForRoles(roles);

      // Clean presentation mode and sync with verified role
      useUIStore.getState().setActiveViewMode(shellKind === 'employee' ? 'employee' : 'admin');

      set({
        profile,
        roles,
        activeInstitution: activeInst,
        primaryDashboard,
        shellKind,
        isAuthenticated: true,
        isDemoSession: false,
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

    // Clean session storage and reset preview mode
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(DEMO_STORAGE_KEY);
    }
    useUIStore.getState().setActiveViewMode('employee');

    set({
      profile: null,
      roles: [],
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isDemoSession: false,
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
    // Defense: Validate profile status
    if (profile.status !== 'active') {
      set({ error: 'Akun fixture demo sedang tidak aktif.' });
      return;
    }

    const primaryDashboard = getPrimaryDashboard(roles, profile);
    const shellKind = getShellForRoles(roles);

    // Sync presentation view mode with user's verified role
    useUIStore.getState().setActiveViewMode(shellKind === 'employee' ? 'employee' : 'admin');

    // Store in sessionStorage for seamless refresh during development
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(
        DEMO_STORAGE_KEY,
        JSON.stringify({ profile, roles, activeInstitution })
      );
    }

    set({
      profile,
      roles,
      activeInstitution,
      primaryDashboard,
      shellKind,
      isAuthenticated: true,
      isDemoSession: true,
      isLoading: false,
      error: null,
    });
  },

  clearError: () => set({ error: null }),
}));
