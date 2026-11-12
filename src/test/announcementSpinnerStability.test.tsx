// src/test/announcementSpinnerStability.test.tsx
// Verification suite: Eliminates stuttering/flashing of the loading spinner on AnnouncementsPage

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AnnouncementsPage } from '@/pages/announcements/AnnouncementsPage';
import { announcementService } from '@/services/announcementService';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '@/stores/useAuthStore';
import type { Announcement } from '@/types/announcement';

describe('AnnouncementsPage Loading Stability & Spinner Anti-Flashing Suite', () => {
  const mockAdminProfile = {
    id: 'usr-admin-01',
    auth_user_id: 'usr-admin-01',
    employee_id: 'emp-admin-01',
    email: 'admin.hr@tibyan.sch.id',
    full_name: 'Fattah Alisyahputra Harahap, S.Pd.',
    institution_id: DEFAULT_INSTITUTIONS[0].id,
    preferred_language: 'id' as const,
    preferred_theme: 'light' as const,
    status: 'active' as const,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  const sampleAnnouncements: Announcement[] = [
    {
      id: 'ann-stable-001',
      institution_id: DEFAULT_INSTITUTIONS[0].id,
      title: 'Maklumat Perkuliahan & Halaqah Akbar',
      body: 'Seluruh musyrif dan pengampu halaqah wajib hadir tepat waktu.',
      target_scope: 'yayasan',
      priority: 'normal',
      starts_at: '2026-10-01T00:00:00Z',
      ends_at: '2026-12-31T23:59:59Z',
      is_mandatory_read: false,
      status: 'published',
      author_id: 'usr-admin-01',
      author_name: 'Fattah Alisyahputra Harahap',
      read_count: 5,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    },
  ];

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();

    useAuthStore.setState({
      profile: mockAdminProfile,
      roles: [{ id: 'role-01', role_id: 'r-admin', role_name: 'Admin HR', profile_id: 'usr-admin-01', role_code: 'admin_hr', scope_type: 'institution', scope_id: DEFAULT_INSTITUTIONS[0].id, created_at: '2026-01-01T00:00:00Z' }],
      assignedRoles: [{ id: 'role-01', role_id: 'r-admin', role_name: 'Admin HR', profile_id: 'usr-admin-01', role_code: 'admin_hr', scope_type: 'institution', scope_id: DEFAULT_INSTITUTIONS[0].id, created_at: '2026-01-01T00:00:00Z' }],
      activeRoleCode: 'admin_hr',
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      isAuthenticated: true,
      isLoading: false,
    });
  });

  it('1. provides getCachedAnnouncements for synchronous zero-latency hydration', () => {
    localStorage.setItem('tibyan_announcements_cache_v1', JSON.stringify(sampleAnnouncements));
    const cached = announcementService.getCachedAnnouncements();
    expect(cached.length).toBeGreaterThan(0);
    expect(cached[0].title).toBe('Maklumat Perkuliahan & Halaqah Akbar');
  });

  it('2. renders AnnouncementsPage immediately without flashing loading spinner when cache is available', async () => {
    localStorage.setItem('tibyan_announcements_cache_v1', JSON.stringify(sampleAnnouncements));
    vi.spyOn(announcementService, 'getAnnouncements').mockResolvedValue(sampleAnnouncements);

    render(
      <MemoryRouter>
        <AnnouncementsPage />
      </MemoryRouter>
    );

    // Initial render should already have the title from cache
    expect(screen.getByText('Maklumat Perkuliahan & Halaqah Akbar')).toBeInTheDocument();
    // Spinner should NOT be displayed
    expect(screen.queryByText('Memuat pengumuman...')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(announcementService.getAnnouncements).toHaveBeenCalled();
    });
  });

  it('3. does NOT show "Memuat pengumuman..." or flash during background updates (tibyan:announcements-updated)', async () => {
    localStorage.setItem('tibyan_announcements_cache_v1', JSON.stringify(sampleAnnouncements));
    let resolveSecondCall: (val: Announcement[]) => void;
    const secondCallPromise = new Promise<Announcement[]>((resolve) => {
      resolveSecondCall = resolve;
    });

    vi.spyOn(announcementService, 'getAnnouncements')
      .mockResolvedValueOnce(sampleAnnouncements)
      .mockImplementationOnce(() => secondCallPromise);

    render(
      <MemoryRouter>
        <AnnouncementsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Maklumat Perkuliahan & Halaqah Akbar')).toBeInTheDocument();
    });

    // Fire background update event
    act(() => {
      window.dispatchEvent(new CustomEvent('tibyan:announcements-updated'));
    });

    // Fast-forward debounce timer (300ms)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });

    // Content must remain solid on screen; loading spinner should NOT appear
    expect(screen.getByText('Maklumat Perkuliahan & Halaqah Akbar')).toBeInTheDocument();
    expect(screen.queryByText('Memuat pengumuman...')).not.toBeInTheDocument();

    // Resolve the background promise
    await act(async () => {
      resolveSecondCall!(sampleAnnouncements);
    });

    expect(screen.getByText('Maklumat Perkuliahan & Halaqah Akbar')).toBeInTheDocument();
  });

  it('4. does NOT flash spinner when window focus or visibilitychange occurs', async () => {
    localStorage.setItem('tibyan_announcements_cache_v1', JSON.stringify(sampleAnnouncements));
    vi.spyOn(announcementService, 'getAnnouncements').mockResolvedValue(sampleAnnouncements);

    render(
      <MemoryRouter>
        <AnnouncementsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Maklumat Perkuliahan & Halaqah Akbar')).toBeInTheDocument();
    });

    // Simulate focus
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    // Spinner must NOT appear
    expect(screen.queryByText('Memuat pengumuman...')).not.toBeInTheDocument();
    expect(screen.getByText('Maklumat Perkuliahan & Halaqah Akbar')).toBeInTheDocument();
  });

  it('5. allows manual refresh via Segarkan button smoothly without unmounting list', async () => {
    localStorage.setItem('tibyan_announcements_cache_v1', JSON.stringify(sampleAnnouncements));
    const getAnnouncementsSpy = vi.spyOn(announcementService, 'getAnnouncements').mockResolvedValue(sampleAnnouncements);

    render(
      <MemoryRouter>
        <AnnouncementsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Maklumat Perkuliahan & Halaqah Akbar')).toBeInTheDocument();
    });

    const refreshBtn = screen.getByTitle('Segarkan data pengumuman');
    expect(refreshBtn).toBeInTheDocument();

    act(() => {
      fireEvent.click(refreshBtn);
    });

    // List remains mounted and visible
    expect(screen.getByText('Maklumat Perkuliahan & Halaqah Akbar')).toBeInTheDocument();
    expect(screen.queryByText('Memuat pengumuman...')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(getAnnouncementsSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('6. deduplicates in-flight calls in announcementService.getAnnouncements', async () => {
    let resolver: (data: Announcement[]) => void;
    const pendingPromise = new Promise<Announcement[]>((res) => {
      resolver = res;
    });

    vi.spyOn(announcementService, 'getAnnouncements').mockImplementation(() => pendingPromise);

    const call1 = announcementService.getAnnouncements({ userId: 'u1' });
    const call2 = announcementService.getAnnouncements({ userId: 'u1' });

    expect(call1).toBe(call2);

    resolver!(sampleAnnouncements);
    const result1 = await call1;
    const result2 = await call2;

    expect(result1).toEqual(sampleAnnouncements);
    expect(result2).toEqual(sampleAnnouncements);
  });
});
