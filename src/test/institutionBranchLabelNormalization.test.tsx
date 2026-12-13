import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  formatInstitutionDisplayName,
  normalizeInstitutionRecord,
  resolveInstitutionBranchBadge,
} from '@/utils/institutionFormat';
import { ScopeSelector } from '@/components/common/ScopeSelector';
import { AdminTopbar } from '@/components/layout/AdminTopbar';
import { authService } from '@/modules/auth/authService';
import * as supabaseModule from '@/lib/supabase';
import { supabase } from '@/lib/supabase';
import { DEMO_USERS } from '@/modules/auth/demoUsers';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import type { Institution } from '@/types/auth';

function getDemoUser(roleCode: (typeof DEMO_USERS)[number]['roleCode']) {
  const user = DEMO_USERS.find((u) => u.roleCode === roleCode);
  if (!user) throw new Error(`Missing demo fixture: ${roleCode}`);
  return user;
}

const VERBOSE_IKHWAN_INSTITUTION: Institution = {
  ...DEFAULT_INSTITUTIONS[0],
  name: 'Pondok Pesantren At-Tibyan (Ikhwan)',
};

const AKHWAT_INSTITUTION: Institution = {
  ...DEFAULT_INSTITUTIONS[1],
};

function createChainableQuery(result: unknown) {
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    then: (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(onFulfilled, onRejected),
  };
  return builder;
}

describe('Institution Label Normalization ("Pondok Pesantren At-Tibyan (Ikhwan)" -> "Ponpes At Tibyan")', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    useUIStore.setState({ locale: 'id', theme: 'light', isSidebarOpen: true });
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('1. formatInstitutionDisplayName & normalizeInstitutionRecord convert verbose Ikhwan label to "Ponpes At Tibyan"', () => {
    expect(formatInstitutionDisplayName('Pondok Pesantren At-Tibyan (Ikhwan)')).toBe('Ponpes At Tibyan');
    expect(formatInstitutionDisplayName('  pondok pesantren at tibyan ( ikhwan )  ')).toBe(
      'Ponpes At Tibyan'
    );
    expect(formatInstitutionDisplayName('Ponpes At Tibyan Ikhwan')).toBe('Ponpes At Tibyan Ikhwan');
    expect(formatInstitutionDisplayName('Pondok Pesantren At-Tibyan (Akhwat)')).toBe(
      'Pondok Pesantren At-Tibyan (Akhwat)'
    );

    const normalized = normalizeInstitutionRecord(VERBOSE_IKHWAN_INSTITUTION);
    expect(normalized.name).toBe('Ponpes At Tibyan');
    expect(normalized.branch_type).toBe('ikhwan');
    expect(normalized.slug).toBe('ikhwan');
  });

  it('2. ScopeSelector & AdminTopbar render "Ponpes At Tibyan" instead of "Pondok Pesantren At-Tibyan (Ikhwan)" for single-branch and multi-branch roles', () => {
    const adminHr = getDemoUser('admin_hr');
    act(() => {
      useAuthStore.setState({
        profile: adminHr.profile,
        roles: adminHr.roles,
        assignedRoles: adminHr.roles,
        activeRoleCode: adminHr.roleCode,
        activeInstitution: VERBOSE_IKHWAN_INSTITUTION,
        institutions: [VERBOSE_IKHWAN_INSTITUTION, AKHWAT_INSTITUTION],
        shellKind: 'admin',
        isAuthenticated: true,
      });
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AdminTopbar />
      </MemoryRouter>
    );

    const labelEl = screen.getByTestId('scope-branch-label');
    expect(labelEl).toHaveTextContent('Ponpes At Tibyan');
    expect(labelEl.textContent).toBe('Ponpes At Tibyan');
    expect(screen.queryByText(/Pondok Pesantren At-Tibyan \(Ikhwan\)/i)).not.toBeInTheDocument();

    cleanup();

    const superAdmin = getDemoUser('super_admin');
    act(() => {
      useAuthStore.setState({
        profile: superAdmin.profile,
        roles: superAdmin.roles,
        assignedRoles: superAdmin.roles,
        activeRoleCode: superAdmin.roleCode,
        activeInstitution: VERBOSE_IKHWAN_INSTITUTION,
        institutions: [VERBOSE_IKHWAN_INSTITUTION, AKHWAT_INSTITUTION],
        shellKind: 'admin',
        isAuthenticated: true,
      });
    });

    render(<ScopeSelector />);
    const trigger = screen.getByRole('combobox', { name: /Pilih Cabang Institusi/i });
    expect(trigger).toHaveTextContent('Ponpes At Tibyan');
    fireEvent.click(trigger);
    expect(screen.getAllByRole('option', { name: 'Ponpes At Tibyan' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('option', { name: /Pondok Pesantren At-Tibyan \(Ikhwan\)/i })).toBeNull();
  });

  it('3. authService.getInstitutions normalizes live Supabase rows and offline fallback to "Ponpes At Tibyan"', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(false);
    const offlineList = await authService.getInstitutions();
    const offlineIkhwan = offlineList.find((inst) => inst.branch_type === 'ikhwan');
    expect(offlineIkhwan?.name).toBe('Ponpes At Tibyan');

    vi.restoreAllMocks();
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabase, 'from').mockImplementation(() =>
      createChainableQuery({
        data: [VERBOSE_IKHWAN_INSTITUTION, AKHWAT_INSTITUTION],
        error: null,
      }) as never
    );

    const onlineList = await authService.getInstitutions();
    expect(onlineList[0].name).toBe('Ponpes At Tibyan');
  });

  it('4. useAuthStore normalizes verbose institution name across setMockSession & initializeAuth', async () => {
    const adminHr = getDemoUser('admin_hr');
    act(() => {
      useAuthStore.getState().setMockSession(adminHr.profile, adminHr.roles, VERBOSE_IKHWAN_INSTITUTION);
    });

    expect(useAuthStore.getState().activeInstitution?.name).toBe('Ponpes At Tibyan');

    act(() => {
      useAuthStore.setState({
        profile: null,
        roles: [],
        assignedRoles: [],
        activeInstitution: null,
        isAuthenticated: false,
      });
    });
    sessionStorage.clear();

    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(authService, 'getInstitutions').mockResolvedValue([VERBOSE_IKHWAN_INSTITUTION, AKHWAT_INSTITUTION]);
    vi.spyOn(authService, 'getSession').mockResolvedValue({
      user: { id: adminHr.profile.auth_user_id, email: adminHr.profile.email },
    } as never);
    vi.spyOn(authService, 'getProfileByAuthId').mockResolvedValue(adminHr.profile);
    vi.spyOn(authService, 'getRoleAssignments').mockResolvedValue(adminHr.roles);

    await useAuthStore.getState().initializeAuth();
    expect(useAuthStore.getState().institutions[0].name).toBe('Ponpes At Tibyan');
    expect(useAuthStore.getState().activeInstitution?.name).toBe('Ponpes At Tibyan');
  });

  it('5. resolveInstitutionBranchBadge preserves Ikhwan/Akhwat indicator even when institution name is "Ponpes At Tibyan"', () => {
    const normalized = normalizeInstitutionRecord(VERBOSE_IKHWAN_INSTITUTION);
    expect(normalized.name).toBe('Ponpes At Tibyan');
    expect(resolveInstitutionBranchBadge(normalized, false)).toBe('Ikhwan');
    expect(resolveInstitutionBranchBadge(normalized, true)).toBe('بنين');
    expect(resolveInstitutionBranchBadge(AKHWAT_INSTITUTION, false)).toBe('Akhwat');
  });
});
