import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuditPage } from '../pages/audit/AuditPage';
import { auditService, getStoredAuditLogs } from '../modules/audit/auditService';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { supabase } from '../lib/supabase';

describe('AuditPage & AuditService Resilience & Logging', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    // Session as in user's screenshot: AMINAL FAHRI HARAHAP, S.Pd. (Admin HR)
    useAuthStore.setState({
      profile: {
        id: 'emp-037',
        auth_user_id: 'auth-aminal',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
        email: 'aminal.fahri@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'ra-hr-1',
          profile_id: 'emp-037',
          role_id: 'r-hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          created_at: new Date().toISOString(),
        },
      ],
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      institutions: DEFAULT_INSTITUTIONS,
      isAuthenticated: true,
    });
  });

  describe('auditService Fallback & Methods', () => {
    it('returns stored audit logs gracefully when Supabase throws error or is offline', async () => {
      // Force Supabase query rejection
      vi.spyOn(supabase, 'from').mockImplementationOnce(() => {
        throw new Error('Supabase network unreachable / timeout');
      });

      const logs = await auditService.getAuditLogs();
      expect(Array.isArray(logs)).toBe(true);
      expect(logs.length).toBeGreaterThan(0);
      expect(logs.some((l) => l.action === 'LOGIN_SUCCESS')).toBe(true);
      expect(logs.some((l) => l.entity_type === 'role_assignments')).toBe(true);
    });

    it('filters audit logs by action correctly', async () => {
      const logs = await auditService.getAuditLogs({ action: 'PAYCHECK_LOCK' });
      expect(logs.length).toBeGreaterThan(0);
      expect(logs.every((l) => l.action === 'PAYCHECK_LOCK')).toBe(true);
    });

    it('filters audit logs by entity_type correctly', async () => {
      const logs = await auditService.getAuditLogs({ entityType: 'employees' });
      expect(logs.length).toBeGreaterThan(0);
      expect(logs.every((l) => l.entity_type === 'employees')).toBe(true);
    });

    it('filters audit logs by search keyword across action, reason, and actor name', async () => {
      const logs = await auditService.getAuditLogs({ search: 'BSI' });
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0].reason).toContain('BSI');
    });

    it('appends audit log immutably via logAudit and persists to localStorage', async () => {
      const initialCount = getStoredAuditLogs().length;

      const newEntry = await auditService.logAudit({
        actor_id: 'emp-037',
        action: 'UPDATE',
        entity_type: 'settings',
        entity_id: 'set-system-01',
        before_json: { theme: 'light' },
        after_json: { theme: 'dark' },
        reason: 'Penggantian tema antarmuka oleh administrator',
        ip_address: '192.168.1.50',
      });

      expect(newEntry.id).toBeDefined();
      expect(newEntry.created_at).toBeDefined();

      const stored = getStoredAuditLogs();
      expect(stored.length).toBe(initialCount + 1);
      expect(stored[0].id).toBe(newEntry.id);
      expect(stored[0].reason).toBe('Penggantian tema antarmuka oleh administrator');
    });

    it('finds single audit log by ID correctly', async () => {
      const log = await auditService.getAuditLogById('aud-001');
      expect(log).not.toBeNull();
      expect(log?.id).toBe('aud-001');
      expect(log?.action).toBe('LOGIN_SUCCESS');
    });

    it('formats audit diff accurately between before and after JSON payloads', () => {
      const before = { status: 'draft', nominal: 1000000, updated_at: '2026-10-01' };
      const after = { status: 'locked', nominal: 1200000, updated_at: '2026-10-27' };

      const diffs = auditService.formatAuditDiff(before, after);
      // updated_at is ignored per design
      expect(diffs).toHaveLength(2);
      expect(diffs.find((d) => d.key === 'status')).toEqual({
        key: 'status',
        oldVal: 'draft',
        newVal: 'locked',
      });
      expect(diffs.find((d) => d.key === 'nominal')).toEqual({
        key: 'nominal',
        oldVal: 1000000,
        newVal: 1200000,
      });
    });
  });

  describe('AuditPage UI Component', () => {
    it('renders AuditPage successfully without "Gagal memuat rekam jejak audit." error banner', async () => {
      render(
        <MemoryRouter>
          <AuditPage />
        </MemoryRouter>
      );

      // Verify header is rendered
      expect(screen.getByText(/Riwayat Aktivitas/i)).toBeDefined();

      // Wait for table to load
      await waitFor(() => {
        expect(screen.queryByText(/Memuat riwayat rekam jejak audit.../i)).toBeNull();
      });

      // Verify NO error banner appears
      expect(screen.queryByText(/Gagal memuat rekam jejak audit/i)).toBeNull();

      // Verify records are loaded into the table
      expect(screen.getByText(/Riwayat Log Aktivitas/i)).toBeDefined();
      expect(screen.getAllByText(/LOGIN_SUCCESS/i).length).toBeGreaterThan(0);
    });

    it('opens and closes Diff Perubahan modal when clicking Diff button', async () => {
      render(
        <MemoryRouter>
          <AuditPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.queryByText(/Memuat riwayat rekam jejak audit.../i)).toBeNull();
      });

      // Find Diff buttons
      const diffButtons = screen.getAllByRole('button', { name: /diff/i });
      expect(diffButtons.length).toBeGreaterThan(0);

      // Click first Diff button
      fireEvent.click(diffButtons[0]);

      // Verify modal is open
      await waitFor(() => {
        expect(screen.getByText(/Detail Diff Perubahan Data/i)).toBeDefined();
      });

      // Close modal
      const closeButton = screen.getByRole('button', { name: /Tutup modal/i });
      fireEvent.click(closeButton);

      await waitFor(() => {
        expect(screen.queryByText(/Detail Diff Perubahan Data/i)).toBeNull();
      });
    });

    it('filters log rows when searching by keyword', async () => {
      render(
        <MemoryRouter>
          <AuditPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.queryByText(/Memuat riwayat rekam jejak audit.../i)).toBeNull();
      });

      const searchInput = screen.getByPlaceholderText(/Cari dalam audit log/i);
      fireEvent.change(searchInput, { target: { value: 'kurikulum' } });

      const searchButton = screen.getByRole('button', { name: /Cari Log/i });
      fireEvent.click(searchButton);

      await waitFor(() => {
        expect(screen.getByText(/kurikulum/i)).toBeDefined();
      });
    });
  });
});
