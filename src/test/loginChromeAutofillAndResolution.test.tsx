import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LoginPage } from '../pages/auth/LoginPage';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { authService } from '../modules/auth/authService';
import {
  CANONICAL_SUPABASE_PROJECT_URL,
  saveActiveSupabaseConfig,
} from '../lib/supabase';
import { saveRememberedCredential } from '../utils/rememberedCredentials';
import {
  analyzeLoginIdentifier,
  buildProductionCandidateEmails,
  classifyAuthFailure,
  sanitizeLoginIdentifier,
} from '../utils/loginIdentifier';
import type { Profile, RoleAssignment } from '../types/auth';

const SAMPLE_VALID_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.sig_test_12345';

describe('Login Identifier Normalization, Chrome Autofill & Production Resolution', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    useUIStore.setState({ locale: 'id' });
    useAuthStore.setState({
      profile: null,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      institutions: DEFAULT_INSTITUTIONS,
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isDemoSession: false,
      isLoading: false,
      error: null,
    });
  });

  describe('1. Pure Identifier Sanitization & Candidate Builder', () => {
    it('strips invisible zero-width characters and accidental spaces inside emails', () => {
      expect(
        sanitizeLoginIdentifier(' \u200Bbagus. hidayatullah.040@attibyan. sch.id\uFEFF ')
      ).toBe('bagus.hidayatullah.040@attibyan.sch.id');
      expect(sanitizeLoginIdentifier('  username.pegawai  ')).toBe('username.pegawai');
    });

    it('detects truncated institute domains such as @attibyan.sc and dotless local parts', () => {
      const analysis = analyzeLoginIdentifier('bagushidayatullah.040@attibyan.sc');
      expect(analysis.hasAt).toBe(true);
      expect(analysis.domainPart).toBe('attibyan.sc');
      expect(analysis.incompleteDomainIssue).toBe('incomplete_institute_domain');
      expect(analysis.suggestedEmail).toBe('bagushidayatullah.040@attibyan.sch.id');
      expect(analysis.preferredDomain).toBe('attibyan.sch.id');
      expect(analysis.missingDotInCombinedLocalPart).toBe(true);

      const canonical = analyzeLoginIdentifier('bagus.hidayatullah.040@attibyan.sch.id');
      expect(canonical.incompleteDomainIssue).toBeNull();
      expect(canonical.missingDotInCombinedLocalPart).toBe(false);
    });

    it('prioritizes repaired @attibyan.sch.id for truncated domain and resolves both official domains for username', () => {
      const fromTruncated = buildProductionCandidateEmails('bagus.hidayatullah.040@attibyan.sc');
      expect(fromTruncated[0]).toBe('bagus.hidayatullah.040@attibyan.sch.id');
      expect(fromTruncated).toContain('bagus.hidayatullah.040@tibyan.sch.id');
      expect(fromTruncated).not.toContain('bagus.hidayatullah.040@attibyan.sc');

      const fromUsername = buildProductionCandidateEmails('bagus.hidayatullah.040', 'tibyan.sch.id');
      expect(fromUsername).toEqual([
        'bagus.hidayatullah.040@attibyan.sch.id',
        'bagus.hidayatullah.040@tibyan.sch.id',
      ]);

      const fromUnderscore = buildProductionCandidateEmails(
        'bagus_hidayatullah.040@attibyan.sch.id'
      );
      expect(fromUnderscore[0]).toBe('bagus_hidayatullah.040@attibyan.sch.id');
      expect(fromUnderscore).toContain('bagus.hidayatullah.040@attibyan.sch.id');
    });

    it('classifies timeouts, network failures, rate limits, and invalid autofill credentials accurately', () => {
      const analysis = analyzeLoginIdentifier('bagushidayatullah.040@attibyan.sc');

      const timeoutCls = classifyAuthFailure(
        new Error('Koneksi ke server Supabase batas waktu habis (Connection Timeout / Failed to fetch).'),
        analysis,
        'id'
      );
      expect(timeoutCls.category).toBe('timeout');
      expect(timeoutCls.isFatalStopLoop).toBe(true);
      expect(timeoutCls.userMessage).toContain('Timeout');

      const networkCls = classifyAuthFailure(new Error('Failed to fetch'), analysis, 'id');
      expect(networkCls.category).toBe('network');
      expect(networkCls.isFatalStopLoop).toBe(true);

      const rateLimitCls = classifyAuthFailure({ message: 'Too many requests', status: 429 }, analysis, 'id');
      expect(rateLimitCls.category).toBe('rate_limit');
      expect(rateLimitCls.isFatalStopLoop).toBe(true);

      const badCredsCls = classifyAuthFailure(
        new Error('Invalid login credentials'),
        analysis,
        'id'
      );
      expect(badCredsCls.category).toBe('invalid_credentials');
      expect(badCredsCls.isFatalStopLoop).toBe(false);
      expect(badCredsCls.userMessage).toContain('Email atau kata sandi tidak valid');
      expect(badCredsCls.userMessage).toContain('Chrome Autofill');
    });
  });

  describe('2. useAuthStore Supabase Login Resilience', () => {
    const liveProfile: Profile = {
      id: 'aaaaaaaa-0095-0000-0000-000000000095',
      auth_user_id: 'a0000000-0000-0000-0000-000000000095',
      institution_id: DEFAULT_INSTITUTIONS[0].id,
      employee_id: 'bbbbbbbb-0095-0000-0000-000000000095',
      full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
      email: 'bagus.hidayatullah.040@attibyan.sch.id',
      phone: null,
      avatar_url: null,
      status: 'active',
      preferred_language: 'id',
      preferred_theme: 'light',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    const liveRoles: RoleAssignment[] = [
      {
        id: 'ra-095',
        profile_id: liveProfile.id,
        role_id: 'role-super',
        role_code: 'super_admin',
        role_name: 'Super Admin',
        institution_id: null,
        scope_type: 'global',
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ];

    it('recovers truncated @attibyan.sc domain cleanly and authenticates via canonical @attibyan.sch.id', async () => {
      saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

      const signInSpy = vi.spyOn(authService, 'signInWithEmail').mockImplementation(async (emailArg) => {
        if (emailArg === 'bagus.hidayatullah.040@attibyan.sch.id') {
          return {
            user: {
              id: liveProfile.auth_user_id,
              email: liveProfile.email,
              user_metadata: { full_name: liveProfile.full_name },
            } as never,
            session: {} as never,
          };
        }
        throw new Error('Invalid login credentials');
      });

      vi.spyOn(authService, 'getInstitutions').mockResolvedValue(DEFAULT_INSTITUTIONS);
      vi.spyOn(authService, 'getProfileByAuthId').mockResolvedValue(liveProfile);
      vi.spyOn(authService, 'getRoleAssignments').mockResolvedValue(liveRoles);
      vi.spyOn(authService, 'logAudit').mockResolvedValue(undefined as never);

      await useAuthStore.getState().login('bagus.hidayatullah.040@attibyan.sc', 'Attibyan2026');

      expect(signInSpy).toHaveBeenCalledWith(
        'bagus.hidayatullah.040@attibyan.sch.id',
        'Attibyan2026'
      );
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().profile?.email).toBe('bagus.hidayatullah.040@attibyan.sch.id');
    });

    it('stops retrying immediately on Supabase timeout and reports timeout instead of invalid password', async () => {
      saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

      const signInSpy = vi
        .spyOn(authService, 'signInWithEmail')
        .mockRejectedValue(
          new Error('Koneksi ke server Supabase batas waktu habis (Connection Timeout / Failed to fetch).')
        );

      await expect(
        useAuthStore.getState().login('pegawai.satu.001@attibyan.sch.id', 'RahasiaSaya#2026')
      ).rejects.toThrow(/Timeout/i);

      // Should break candidate loop immediately rather than hanging across secondary domains
      expect(signInSpy).toHaveBeenCalledTimes(1);
      expect(useAuthStore.getState().error).toContain('Timeout');
    });

    it('surfaces Chrome Autofill & incomplete domain hint when Supabase returns Invalid login credentials', async () => {
      saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

      vi.spyOn(authService, 'signInWithEmail').mockRejectedValue(
        new Error('Invalid login credentials')
      );

      await expect(
        useAuthStore.getState().login('bagushidayatullah.040@attibyan.sc', 'RahasiaSaya#2026')
      ).rejects.toThrow(/Email atau kata sandi tidak valid.*Chrome Autofill/i);
    });
  });

  describe('3. LoginPage Chrome Autofill DOM Sync & Domain Helper UI', () => {
    it('submits DOM-only Chrome Autofill values cleanly without requiring synthetic React onChange and prevents vault overwrite', async () => {
      // Seed an older local remembered credential so async vault resolves after mount
      await saveRememberedCredential({
        identifier: 'akun.lama@tibyan.sch.id',
        resolvedEmail: 'akun.lama@tibyan.sch.id',
        password: 'OldPassword123',
        displayName: 'Akun Lama',
        roleCode: 'pegawai',
        roleCodes: ['pegawai'],
        roleName: 'Pegawai',
        branchName: 'Ponpes At Tibyan Ikhwan',
      });

      const loginMock = vi.fn(async () => {
        useAuthStore.setState({ isAuthenticated: true, isLoading: false, error: null });
      });
      useAuthStore.setState({ login: loginMock });

      render(
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div data-testid="post-login-home">Dashboard</div>} />
          </Routes>
        </MemoryRouter>
      );

      const emailInput = screen.getByLabelText(/Username atau Email Akun/i) as HTMLInputElement;
      const passwordInput = screen.getByLabelText(/^Kata Sandi$/i) as HTMLInputElement;
      const submitButton = screen.getByRole('button', { name: /Masuk Aplikasi/i });

      // Simulate Chrome Autofill setting DOM `.value` directly + CSS animation trigger WITHOUT calling onChange
      const nativeValueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      nativeValueSetter?.call(emailInput, ' \u200Bpegawai.baru.012@attibyan.sch.id ');
      nativeValueSetter?.call(passwordInput, 'Attibyan2026');

      const animEvt = new Event('animationstart', { bubbles: true }) as unknown as AnimationEvent;
      Object.defineProperty(animEvt, 'animationName', { value: 'nx-autofill-start' });
      emailInput.dispatchEvent(animEvt);

      // Button remains enabled so Chrome Autofill never gets stuck behind disabled CTA
      expect(submitButton).not.toBeDisabled();

      // Wait briefly for async vault load to settle and verify Chrome Autofill value is NOT overwritten
      await waitFor(
        () => {
          expect(screen.getByTestId('saved-credentials-panel')).toBeInTheDocument();
        },
        { timeout: 5000 }
      );
      expect(emailInput.value).toContain('pegawai.baru.012@attibyan.sch.id');

      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(loginMock).toHaveBeenCalledWith(
          'pegawai.baru.012@attibyan.sch.id',
          'Attibyan2026'
        );
      });
    });

    it('highlights truncated @attibyan.sc email cleanly, wraps full readout, and repairs in one tap', async () => {
      render(
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      );

      const emailInput = screen.getByLabelText(/Username atau Email Akun/i) as HTMLInputElement;
      fireEvent.change(emailInput, {
        target: { value: 'bagushidayatullah.040@attibyan.sc' },
      });

      const helper = await screen.findByTestId('incomplete-domain-helper');
      expect(helper).toBeInTheDocument();
      expect(screen.getByTestId('login-identifier-preview')).toHaveTextContent(
        'bagushidayatullah.040@attibyan.sc'
      );

      fireEvent.click(screen.getByTestId('fix-incomplete-domain-btn'));
      expect(emailInput.value).toBe('bagushidayatullah.040@attibyan.sch.id');
      expect(screen.queryByTestId('incomplete-domain-helper')).toBeNull();

      // One-tap clear button wipes email cleanly
      fireEvent.click(screen.getByTestId('clear-login-email-btn'));
      expect(emailInput.value).toBe('');
    });
  });
});
