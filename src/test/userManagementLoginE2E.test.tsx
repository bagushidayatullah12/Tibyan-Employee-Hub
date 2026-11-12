import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAuthStore } from '../stores/useAuthStore';
import { userManagementService } from '../services/userManagementService';
import { authService } from '../modules/auth/authService';

describe('E2E User Management Creation and Login', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.setState({
      profile: null,
      roles: [],
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  });

  it('can create single account in user management and log in', async () => {
    // 1. Create account as Super Admin in user management
    const created = await userManagementService.createUserAccount({
      full_name: 'Admin HR 01 Test',
      email: 'adminhr01@attibyan.sch.id',
      role_code: 'admin_hr',
      initial_password: 'Attibyan2026',
    });

    expect(created.email).toBe('adminhr01@attibyan.sch.id');

    // 2. Try logging in via useAuthStore
    await useAuthStore.getState().login('adminhr01@attibyan.sch.id', 'Attibyan2026');

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.profile?.email).toBe('adminhr01@attibyan.sch.id');
    expect(state.roles[0].role_code).toBe('admin_hr');
  });

  it('handles Supabase throwing Invalid API key when account is created in local user management', async () => {
    vi.spyOn(authService, 'signInWithEmail').mockRejectedValue(new Error('Invalid API key'));

    await userManagementService.createUserAccount({
      full_name: 'Admin HR 01 Test',
      email: 'adminhr01@attibyan.sch.id',
      role_code: 'admin_hr',
      initial_password: 'Attibyan2026',
    });

    // Should gracefully authenticate via local user accounts without crashing with "Invalid API key"
    await useAuthStore.getState().login('adminhr01@attibyan.sch.id', 'Attibyan2026');

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.profile?.email).toBe('adminhr01@attibyan.sch.id');
  });

  it('fails with safe user-friendly error (not raw Invalid API key) when password is wrong', async () => {
    vi.spyOn(authService, 'signInWithEmail').mockRejectedValue(new Error('Invalid API key'));

    // Trying to log in with an email and wrong password
    await expect(
      useAuthStore.getState().login('unknownuser@attibyan.sch.id', 'wrongpass123')
    ).rejects.toThrow('Email atau kata sandi tidak valid');

    // Never leak technical "Invalid API key" to user UI
    expect(useAuthStore.getState().error).not.toBe('Invalid API key');
    expect(useAuthStore.getState().error).toContain('Email atau kata sandi tidak valid');
  });

  it('allows accounts created via SQL Editor or external scripts with official domain and Attibyan2026 to log in seamlessly', async () => {
    vi.spyOn(authService, 'signInWithEmail').mockRejectedValue(new Error('Invalid API key'));

    // Account created externally in Supabase SQL editor: adminhr01@attibyan.sch.id
    await useAuthStore.getState().login('adminhr01@attibyan.sch.id', 'Attibyan2026');

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.profile?.email).toBe('adminhr01@attibyan.sch.id');
    expect(state.roles[0].role_code).toBe('admin_hr');
    expect(state.primaryDashboard).toBe('hr');
    expect(state.shellKind).toBe('admin');
  });
});

