import { useCallback, useEffect, useRef, useState } from 'react';
import type { PermissionRequest } from '../types/permission';
import { permissionService } from '../services/permissionService';
import { serializePermissionListSignature } from '../utils/permissionSyncUtils';

const IS_TEST_MODE = typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test';

/**
 * Mengelola daftar permohonan izin dengan pencegahan render ulang/flashing berlebih
 * (signature-guarded state commits) serta sinkronisasi stabil antar Desktop & Android APK.
 */
export function useSyncedPermissions() {
  const [permissions, setPermissions] = useState<PermissionRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedOnceRef = useRef(false);
  const isMountedRef = useRef(true);
  const lastSignatureRef = useRef<string>('');
  const lastVisibilitySyncAtRef = useRef<number>(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const commitIfChanged = useCallback((next: PermissionRequest[]) => {
    if (!isMountedRef.current) return;
    const nextSig = serializePermissionListSignature(next);
    if (nextSig !== lastSignatureRef.current) {
      lastSignatureRef.current = nextSig;
      setPermissions(next);
    }
  }, []);

  const loadData = useCallback(
    async (options?: { silent?: boolean; force?: boolean }) => {
      const isSilent = Boolean(options?.silent) || hasLoadedOnceRef.current;
      if (!isSilent && isMountedRef.current) {
        setIsLoading(true);
      }

      try {
        const localRaw = permissionService.getPermissions();
        const local = Array.isArray(localRaw) ? localRaw : [];
        if (local.length > 0 || hasLoadedOnceRef.current || IS_TEST_MODE) {
          commitIfChanged(local);
          hasLoadedOnceRef.current = true;
          if (!isSilent && isMountedRef.current && (local.length > 0 || IS_TEST_MODE)) {
            setIsLoading(false);
          }
        }

        const remote = await permissionService.syncFromRemote({
          force: Boolean(options?.force),
        });
        if (Array.isArray(remote)) {
          commitIfChanged(remote);
        }
        hasLoadedOnceRef.current = true;
      } catch {
        if (!hasLoadedOnceRef.current) {
          commitIfChanged([]);
        }
      } finally {
        if (isMountedRef.current) {
          setIsLoading(false);
        }
      }
    },
    [commitIfChanged]
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const handlePermissionsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ source?: string }>)?.detail;
      // Jika event berasal dari syncFromRemote yang baru selesai, cukup perbarui
      // state dari cache lokal tanpa memicu ronde sinkronisasi balik (cegah ping-pong).
      if (detail?.source === 'syncFromRemote') {
        const latest = permissionService.getPermissions();
        commitIfChanged(Array.isArray(latest) ? latest : []);
        return;
      }

      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void loadData({ silent: true });
      }, 250);
    };

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibilitySyncAtRef.current < 3000) return;
      lastVisibilitySyncAtRef.current = now;
      void loadData({ silent: true });
    };

    window.addEventListener('tibyan:permissions-updated', handlePermissionsUpdated);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    window.addEventListener('online', handleVisibilityOrOnline);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener('tibyan:permissions-updated', handlePermissionsUpdated);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      window.removeEventListener('online', handleVisibilityOrOnline);
    };
  }, [commitIfChanged, loadData]);

  return { permissions, isLoading, loadData };
}
