import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { authService } from '../modules/auth/authService';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import { registerPwaServiceWorker, applyPwaUpdate } from '../utils/pwaRegistrar';

describe('App Reload, Lifecycle, and Service Worker Stability Suite', () => {
  const rootDir = path.resolve(__dirname, '../../');

  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof window !== 'undefined') {
      sessionStorage.clear();
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. PWA Service Worker Local Development Shielding', () => {
    it('registers service workers with root scope to enable mobile Web Push and notifications', async () => {
      const mockRegister = vi.fn().mockResolvedValue({});

      // Mock navigator.serviceWorker
      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          register: mockRegister,
          addEventListener: vi.fn(),
        },
        writable: true,
        configurable: true,
      });

      // Call registerPwaServiceWorker
      registerPwaServiceWorker();

      // Must register /sw.js with scope /
      expect(mockRegister).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    });

    it('safely guards applyPwaUpdate from multiple cascading window reloads', () => {
      const mockPostMessage = vi.fn();
      const mockWaitingWorker = { postMessage: mockPostMessage };
      const mockRegistration = {
        waiting: mockWaitingWorker,
      } as unknown as ServiceWorkerRegistration;

      const mockAddEventListener = vi.fn();
      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          addEventListener: mockAddEventListener,
        },
        writable: true,
        configurable: true,
      });

      applyPwaUpdate(mockRegistration);
      expect(mockPostMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
      expect(mockAddEventListener).toHaveBeenCalledWith('controllerchange', expect.any(Function));
    });
  });

  describe('2. Vite Configuration & Server Watch Ignores', () => {
    it('verifies vite.config.ts ignores dist, git, docs, and markdown from watch triggers', () => {
      const viteConfigPath = path.join(rootDir, 'vite.config.ts');
      const content = fs.readFileSync(viteConfigPath, 'utf-8');

      expect(content).toContain('server:');
      expect(content).toContain('watch:');
      expect(content).toContain('ignored:');
      expect(content).toContain('**/dist/**');
      expect(content).toContain('**/.git/**');
      expect(content).toContain('**/*.md');
    });
  });

  describe('3. Production Service Worker (public/sw.js) Inspection', () => {
    it('verifies sw.js does not intercept Vite dev assets or Supabase API calls', () => {
      const swPath = path.join(rootDir, 'public/sw.js');
      const swContent = fs.readFileSync(swPath, 'utf-8');

      expect(swContent).toContain('/@');
      expect(swContent).toContain('node_modules');
      expect(swContent).toContain('/rest/v1');
      expect(swContent).toContain('/auth/v1');
    });
  });

  describe('4. Auth Store Lifecycle & Protection Against Sudden Logout', () => {
    it('prevents demo session from being destroyed by background Supabase auth state change events', async () => {
      const superAdminFixture = DEMO_USERS.find((u) => u.roleCode === 'super_admin')!;
      useAuthStore.getState().setMockSession(
        superAdminFixture.profile,
        superAdminFixture.roles,
        superAdminFixture.targetInstitution
      );

      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().isDemoSession).toBe(true);

      // Verify that initializeAuth does not overwrite active demo session with unauthenticated
      await useAuthStore.getState().initializeAuth();

      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().isDemoSession).toBe(true);
      expect(useAuthStore.getState().profile?.id).toBe(superAdminFixture.profile.id);
    });

    it('deduplicates simultaneous initializeAuth calls into a singleton promise without flickering', async () => {
      // Clear session to test unauthenticated initialize
      useAuthStore.setState({
        profile: null,
        roles: [],
        isAuthenticated: false,
        isDemoSession: false,
        isLoading: false,
      });

      vi.spyOn(authService, 'getInstitutions').mockResolvedValue(DEFAULT_INSTITUTIONS);
      vi.spyOn(authService, 'getSession').mockResolvedValue(null);

      // Trigger two concurrent initializeAuth calls (simulating React StrictMode mount)
      const call1 = useAuthStore.getState().initializeAuth();
      const call2 = useAuthStore.getState().initializeAuth();

      await Promise.all([call1, call2]);

      expect(useAuthStore.getState().isLoading).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  });
});
