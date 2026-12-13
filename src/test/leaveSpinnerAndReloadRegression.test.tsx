import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminLeaveApprovalsPage } from '../pages/admin/AdminLeaveApprovalsPage';
import { leaveService } from '../modules/leave/leaveService';
import { employeeService } from '../modules/employees/employeeService';
import { cloudSyncService } from '../services/cloudSyncService';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { LeaveRequest } from '../types/leave';

vi.mock('../lib/supabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/supabase')>();
  return {
    ...actual,
    supabase: {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
      },
      from: vi.fn(),
      channel: vi.fn(),
      removeChannel: vi.fn(),
    },
    isSupabaseConfigured: vi.fn(() => false),
  };
});

const SYNTHETIC_REQUESTS: LeaveRequest[] = [
  {
    id: 'leave-reg-001',
    employee_id: 'emp-reg-001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    leave_type_id: 'lt-1',
    start_date: '2026-11-20',
    end_date: '2026-11-21',
    duration_days: 2,
    reason: 'Keperluan keluarga sintetis 1',
    status: 'approved',
    attachment_id: null,
    attachment_url: null,
    is_retroactive: false,
    created_at: '2026-11-10T08:00:00.000Z',
    updated_at: '2026-11-10T09:00:00.000Z',
    employee: {
      id: 'emp-reg-001',
      full_name: 'Fulan A Pengujian',
      employee_code: 'TYB-TEST-001',
    },
  },
  {
    id: 'leave-reg-002',
    employee_id: 'emp-reg-002',
    institution_id: '11111111-1111-1111-1111-111111111111',
    leave_type_id: 'lt-1',
    start_date: '2026-11-22',
    end_date: '2026-11-23',
    duration_days: 2,
    reason: 'Keperluan keluarga sintetis 2',
    status: 'approved',
    attachment_id: null,
    attachment_url: null,
    is_retroactive: false,
    created_at: '2026-11-11T08:00:00.000Z',
    updated_at: '2026-11-11T09:00:00.000Z',
    employee: {
      id: 'emp-reg-002',
      full_name: 'Fulan B Pengujian',
      employee_code: 'TYB-TEST-002',
    },
  },
];

describe('Leave Menu Continuous Spinner & Reload Regression Guard', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    vi.mocked(isSupabaseConfigured).mockReturnValue(false);

    useUIStore.setState({ locale: 'id', theme: 'light', activeViewMode: 'admin' });
    useAuthStore.setState({
      isAuthenticated: true,
      isLoading: false,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      activeRoleCode: 'admin_hr',
      profile: {
        id: 'prof-test-hr',
        auth_user_id: 'auth-test-hr',
        full_name: 'Admin HR Pengujian',
        email: 'hr.test@example.invalid',
        institution_id: DEFAULT_INSTITUTIONS[0].id,
        preferred_language: 'id',
        preferred_theme: 'light',
        status: 'active',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      roles: [
        {
          id: 'role-test-hr',
          profile_id: 'prof-test-hr',
          role_id: 'admin_hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: DEFAULT_INSTITUTIONS[0].id,
          scope_type: 'institution',
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      assignedRoles: [
        {
          id: 'role-test-hr',
          profile_id: 'prof-test-hr',
          role_id: 'admin_hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: DEFAULT_INSTITUTIONS[0].id,
          scope_type: 'institution',
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('hydrates cached requests immediately without 0-count flash or spinner, and ignores hover/cursor/notification noise', async () => {
    localStorage.setItem('tibyan_leave_requests', JSON.stringify(SYNTHETIC_REQUESTS));

    const getLeaveSpy = vi
      .spyOn(leaveService, 'getLeaveRequests')
      .mockResolvedValue(SYNTHETIC_REQUESTS);
    vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);
    vi.spyOn(employeeService, 'getEmployees').mockResolvedValue([]);

    const { container } = render(
      <MemoryRouter>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    // 1. Synchronous hydration: Riwayat Cuti (Admin HR) must show 2 right away and never show blocking spinner
    expect(screen.queryByText(/Memuat data permohonan cuti/i)).toBeNull();
    expect(screen.getByText('Semua Permohonan Telah Diproses')).toBeInTheDocument();
    const historyBtn = screen.getByRole('button', { name: /Riwayat Cuti/i });
    expect(historyBtn).toHaveTextContent('2');

    await waitFor(() => {
      expect(getLeaveSpy).toHaveBeenCalledTimes(1);
    });

    // 2. Simulate cursor moving, hovering, focusing, scrolling, and clicking inside page content
    const mainHeading = screen.getByRole('heading', { name: /Persetujuan Cuti/i });
    const emptyCard = screen.getByText('Semua Permohonan Telah Diproses');
    fireEvent.mouseEnter(container.firstChild as HTMLElement);
    fireEvent.mouseMove(emptyCard);
    fireEvent.mouseOver(mainHeading);
    fireEvent.focus(window);
    fireEvent.scroll(window);

    // 3. Fire repeated unrelated notification events
    act(() => {
      window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
      window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
      window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
    });

    await new Promise((r) => setTimeout(r, 350));

    // Must NOT trigger additional leave fetches or show spinner or drop count to 0
    expect(getLeaveSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Memuat data permohonan cuti/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Riwayat Cuti/i })).toHaveTextContent('2');
  });

  it('performs silent background refresh on tibyan:leaves-updated without hiding content behind spinner or losing count on error', async () => {
    localStorage.setItem('tibyan_leave_requests', JSON.stringify(SYNTHETIC_REQUESTS));

    const getLeaveSpy = vi
      .spyOn(leaveService, 'getLeaveRequests')
      .mockResolvedValue(SYNTHETIC_REQUESTS);
    vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);
    vi.spyOn(employeeService, 'getEmployees').mockResolvedValue([]);

    render(
      <MemoryRouter>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(getLeaveSpy).toHaveBeenCalledTimes(1));

    // Simulate slow/failing subsequent leaves update
    let resolveDelayed!: (val: LeaveRequest[]) => void;
    getLeaveSpy.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelayed = resolve;
        })
    );

    act(() => {
      window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
      window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
    });

    await waitFor(() => expect(getLeaveSpy).toHaveBeenCalledTimes(2), { timeout: 1000 });

    // Even while background refresh is pending, existing UI & Riwayat Cuti 2 remain visible
    expect(screen.queryByText(/Memuat data permohonan cuti/i)).toBeNull();
    expect(screen.getByText('Semua Permohonan Telah Diproses')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Riwayat Cuti/i })).toHaveTextContent('2');

    // Now test rejected refresh does NOT wipe count to 0
    getLeaveSpy.mockRejectedValueOnce(new Error('Network glitch'));
    await act(async () => {
      resolveDelayed(SYNTHETIC_REQUESTS);
    });

    act(() => {
      window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
    });

    await waitFor(() => expect(getLeaveSpy).toHaveBeenCalledTimes(3), { timeout: 1000 });
    expect(screen.getByRole('button', { name: /Riwayat Cuti/i })).toHaveTextContent('2');
  });

  it('cloudSyncService.pullAllCloudConfigs does not dispatch duplicate events when remote configs are unchanged', async () => {
    const existingLeaves = SYNTHETIC_REQUESTS;
    const existingNotifs = [
      { id: 'n-test-1', title: 'Test', body: 'Body', created_at: '2026-11-10T08:00:00Z' },
    ];

    localStorage.setItem('tibyan_leave_requests', JSON.stringify(existingLeaves));
    localStorage.setItem('tibyan_notifications_store_v1', JSON.stringify(existingNotifs));

    vi.mocked(isSupabaseConfigured).mockReturnValue(true);
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockResolvedValue({
        data: [
          { key: 'shared_leave_requests_v1', value: existingLeaves },
          { key: 'shared_notifications_v1', value: existingNotifs },
        ],
        error: null,
      }),
    } as never);

    const leavesListener = vi.fn();
    const notifsListener = vi.fn();
    window.addEventListener('tibyan:leaves-updated', leavesListener);
    window.addEventListener('tibyan:notifications-updated', notifsListener);

    try {
      // Bypass module-level throttle window if needed by testing behavior after interval
      await new Promise((r) => setTimeout(r, 10));
      await cloudSyncService.pullAllCloudConfigs();
      expect(leavesListener).not.toHaveBeenCalled();
      expect(notifsListener).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('tibyan:leaves-updated', leavesListener);
      window.removeEventListener('tibyan:notifications-updated', notifsListener);
    }
  });
});
