import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { DevRoleFixtureModal } from '../components/dev/DevRoleFixtureModal';
import { useAuthStore } from '../stores/useAuthStore';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import { ROLE_HIERARCHY } from '../modules/auth/scopeResolver';
import type { RoleCode } from '../types/auth';

describe('Tahap 7 — Seed, Demo Matrix, dan Environment Hygiene', () => {
  beforeEach(() => {
    useAuthStore.setState({
      profile: null,
      roles: [],
      activeInstitution: null,
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isLoading: false,
      error: null,
      isDemoSession: false,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  describe('1. Idempotent Seed SQL Verification', () => {
    const seedPath = path.resolve(__dirname, '../../supabase/seed.sql');
    let seedContent = '';

    beforeEach(() => {
      seedContent = fs.readFileSync(seedPath, 'utf-8');
    });

    it('contains both Ponpes At Tibyan institutions (Ikhwan & Akhwat) with ON CONFLICT', () => {
      expect(seedContent).toContain('11111111-1111-1111-1111-111111111111');
      expect(seedContent).toContain('Ponpes At Tibyan Ikhwan');
      expect(seedContent).toContain('22222222-2222-2222-2222-222222222222');
      expect(seedContent).toContain('Ponpes At Tibyan Akhwat');
      expect(seedContent).toMatch(/ON CONFLICT\s*\(\s*slug\s*\)\s*DO UPDATE/i);
    });

    it('seeds all 10 canonical roles from Matriks Hak Akses', () => {
      const requiredRoles: RoleCode[] = [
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

      for (const role of requiredRoles) {
        expect(seedContent).toContain(`'${role}'`);
        expect(ROLE_HIERARCHY[role]).toBeDefined();
      }
      expect(seedContent).toMatch(/ON CONFLICT\s*\(\s*code\s*\)\s*DO UPDATE/i);
    });

    it('seeds divisions and operational units for both branches with idempotency', () => {
      expect(seedContent).toContain('administrasi-ikhwan');
      expect(seedContent).toContain('akademik-ikhwan');
      expect(seedContent).toContain('pendidikan-ikhwan');
      expect(seedContent).toContain('administrasi-akhwat');
      expect(seedContent).toContain('unit-tu-hr-ikhwan');
      expect(seedContent).toContain('unit-tahfizh-ikhwan');
      expect(seedContent).toMatch(/ON CONFLICT\s*\(\s*institution_id,\s*slug\s*\)\s*DO UPDATE/i);
      expect(seedContent).toMatch(/ON CONFLICT\s*\(\s*division_id,\s*slug\s*\)\s*DO UPDATE/i);
    });

    it('seeds 12 canonical user profiles matching DEMO_USERS', () => {
      for (const demoUser of DEMO_USERS) {
        expect(seedContent).toContain(demoUser.profile.email);
        expect(seedContent).toContain(demoUser.profile.full_name);
      }
    });

    it('seeds role assignments with strict global, institution, division, and unit scopes', () => {
      // Global scope for Super Admin and Pembina (institution_id IS NULL)
      expect(seedContent).toMatch(/r_super,\s*NULL,\s*'global'/);
      expect(seedContent).toMatch(/r_pembina,\s*NULL,\s*'global'/);

      // Division scope for Kepala Divisi
      expect(seedContent).toMatch(/r_kadiv,\s*'11111111-1111-1111-1111-111111111111',\s*'division'/);

      // Unit scope for Kepala Unit
      expect(seedContent).toMatch(/r_kaunit,\s*'11111111-1111-1111-1111-111111111111',\s*'unit'/);
    });

    it('seeds sample employment contracts including expiry reminder alerts', () => {
      expect(seedContent).toContain('PKWT-IKH-2025-012');
      expect(seedContent).toContain("INTERVAL '25 days'"); // 1 month reminder alert
      expect(seedContent).toContain("INTERVAL '55 days'"); // 2 months reminder alert
      expect(seedContent).toContain('pkwtt'); // Permanent contract
    });

    it('seeds sample Solution P208 fingerprint devices for both campuses', () => {
      expect(seedContent).toContain('DEV-P208-IKHWAN');
      expect(seedContent).toContain('DEV-P208-AKHWAT');
      expect(seedContent).toContain('192.168.10.208');
      expect(seedContent).toContain('192.168.20.208');
      expect(seedContent).toContain('P208-FW-v2.1.04');
    });

    it('seeds Hijri payroll periods, paychecks, leave balances, performance, and announcements', () => {
      expect(seedContent).toContain('1447-10-IKH');
      expect(seedContent).toContain('Syawwal');
      expect(seedContent).toContain('PAY-144710-IKH-012');
      expect(seedContent).toContain('cuti_tahunan');
      expect(seedContent).toContain('Rubrik Evaluasi Pengajaran & Kepesantrenan');
      expect(seedContent).toContain('is_mandatory_read');
    });
  });

  describe('2. Environment Hygiene & Secret Leak Prevention', () => {
    const gitignorePath = path.resolve(__dirname, '../../.gitignore');
    const envExamplePath = path.resolve(__dirname, '../../.env.example');

    it('.gitignore comprehensively ignores .env, .env.*, secrets, build artifacts, and supabase temp', () => {
      const gitignore = fs.readFileSync(gitignorePath, 'utf-8');

      expect(gitignore).toContain('.env');
      expect(gitignore).toContain('.env.*');
      expect(gitignore).toContain('!.env.example');
      expect(gitignore).toContain('node_modules/');
      expect(gitignore).toContain('dist/');
      expect(gitignore).toContain('.supabase/');
      expect(gitignore).toContain('supabase/.temp/');
      expect(gitignore).toContain('supabase/.branches/');
      expect(gitignore).toContain('*.key');
      expect(gitignore).toContain('*.pem');
    });

    it('.env.example contains only public template variables and no secret keys', () => {
      const envExample = fs.readFileSync(envExamplePath, 'utf-8');

      expect(envExample).toContain('VITE_SUPABASE_URL');
      expect(envExample).toContain('VITE_SUPABASE_ANON_KEY');
      // Must not assign service_role keys or secrets
      expect(envExample).not.toMatch(/^\s*[^#\n]*service_role\s*=/im);
      expect(envExample).not.toMatch(/eyJh[A-Za-z0-9_-]{20,}/); // No real JWT secret tokens
      expect(envExample).not.toMatch(/password\s*=\s*['"][^'"]+['"]/i); // No passwords
    });
  });

  describe('3. Dev-Only Role Fixture Modal Component', () => {
    it('renders floating trigger and allows switching to any of the 10 demo roles in DEV mode', () => {
      render(<DevRoleFixtureModal />);

      // Trigger pill is visible in DEV
      const triggerBtn = screen.getByText('Dev Role Matrix');
      expect(triggerBtn).toBeInTheDocument();

      // Click trigger to open modal
      fireEvent.click(triggerBtn);

      // Modal is open with 10 roles title
      expect(screen.getByText('Dev Role & Scope Matrix Selector')).toBeInTheDocument();

      // Check presence of key role fixtures
      expect(screen.getByText('Super Admin')).toBeInTheDocument();
      expect(screen.getByText('Pembina Yayasan')).toBeInTheDocument();
      expect(screen.getByText('Admin HR — Ikhwan')).toBeInTheDocument();
      expect(screen.getByText('Admin Payroll')).toBeInTheDocument();
      expect(screen.getByText('Kepala Unit Diniyah & Tahfizh')).toBeInTheDocument();
      expect(screen.getByText('Pegawai Biasa (Guru Diniyah)')).toBeInTheDocument();

      // Select 'Admin Payroll' fixture
      const payrollUser = DEMO_USERS.find((u) => u.roleCode === 'admin_payroll')!;
      const selectBtn = screen.getByText('Admin Payroll').closest('div')?.parentElement?.parentElement?.querySelector('button');
      if (selectBtn) {
        fireEvent.click(selectBtn);
      } else {
        // Fallback: click card directly
        fireEvent.click(screen.getByText('Admin Payroll'));
      }

      // Verify that useAuthStore was updated to Admin Payroll mock session
      const state = useAuthStore.getState();
      expect(state.profile?.id).toBe(payrollUser.profile.id);
      expect(state.profile?.full_name).toBe('Ustadz Rahmat Hidayat, S.E.');
      expect(state.roles[0].role_code).toBe('admin_payroll');
      expect(state.isDemoSession).toBe(true);
    });

    it('filters fixtures by branch (Ikhwan, Akhwat, Semua)', () => {
      render(<DevRoleFixtureModal />);

      fireEvent.click(screen.getByText('Dev Role Matrix'));

      // Filter by Akhwat
      fireEvent.click(screen.getByText('Akhwat'));
      expect(screen.getByText('Admin HR — Akhwat')).toBeInTheDocument();
      expect(screen.getByText(/Ustadzah Siti Maryam/i)).toBeInTheDocument();
      expect(screen.queryByText('Admin HR — Ikhwan')).not.toBeInTheDocument();

      // Filter by Ikhwan
      fireEvent.click(screen.getByText('Ikhwan'));
      expect(screen.getByText('Admin HR — Ikhwan')).toBeInTheDocument();
      expect(screen.queryByText('Admin HR — Akhwat')).not.toBeInTheDocument();
    });
  });
});
